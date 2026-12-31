import { formatSyncUpdatedLabel } from '../utils/timeFormat';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { notifyIncomingMessages } from '../services/notificationService';
import { detectOtpsForMessagesBatch } from '../services/otpDetectionService';
import {
  DEFAULT_SMART_MAILBOXES,
  getDatabaseHealth,
  getMessageById,
  getSmartMailboxCounts,
  getSmartMailboxPreferences,
  listAccounts,
  listAttachmentsForMessage,
  listFoldersByAccount,
  listVipEmails,
  queryMessages,
  reclassifyHumanRepliesToPrimary,
  removeAccount,
  saveSmartMailboxPreferences,
  searchMessagesAdvanced,
  setSenderBlockedLocal,
  toggleVipSenderLocal,
  type DatabaseHealth,
} from '../db/database';
import {
  setSenderCategoryOverride,
  setThreadMutedLocal,
  setThreadWatchedLocal,
} from '../db/phase4Db';
import {
  buildFilterCacheKey,
  getCachedFolderBuckets,
  getCachedMessageBody,
  invalidateCachedMessageBody,
  patchCachedMessages,
  setCachedFolderMessages,
  setCachedMessageBody,
} from '../services/mailMemoryCache';
import { scheduleSnoozeReminderNotification } from '../services/notificationService';
import { deleteAccountSecret } from '../services/secureVault';
import {
  loadMessageBodyCached,
  setOnBodiesCachedListener,
  setOnFolderSyncedListener,
  startIdleMonitoring,
  stopIdleMonitoring,
  syncAllAccounts,
  syncAllFoldersForAccount,
  syncFolderIncremental,
} from '../services/syncEngine';
import {
  snoozeMessageUntil,
  syncArchiveMessage,
  syncMoveToFolder,
  syncSetFlagged,
  syncBatchSetSeen,
  syncSetSeen,
  syncTrashMessage,
} from '../services/triageActions';
import type {
  FlagColor,
  MailAccount,
  MailAttachment,
  MailCategory,
  MailFolder,
  MailMessage,
  MailboxFilter,
  SearchFilterTokens,
  SmartMailboxCounts,
  SmartMailboxId,
  SmartMailboxPreference,
} from '../types/mail';

interface MailStoreState {
  initialized: boolean;
  dbHealth: DatabaseHealth | null;
  accounts: MailAccount[];
  foldersByAccount: Record<string, MailFolder[]>;
  vipEmails: string[];
  smartPrefs: SmartMailboxPreference[];
  smartCounts: SmartMailboxCounts;
  activeFilter: MailboxFilter;
  activeCategory: MailCategory | 'all';
  unreadOnly: boolean;
  messages: MailMessage[];
  searchQuery: string;
  searchTokens: SearchFilterTokens;
  searchResults: MailMessage[];
  selectedMessage: MailMessage | null;
  selectedAttachments: MailAttachment[];
  loadingBody: boolean;
  loadingFolder: boolean;
  isSyncing: boolean;
  lastSyncLabel: string;
  syncError: string | null;
  idleStatusByAccount: Record<string, string>;

  bootstrap: () => Promise<void>;
  refreshLocalState: () => Promise<void>;
  setActiveFilter: (filter: MailboxFilter) => Promise<void>;
  setActiveCategory: (category: MailCategory | 'all') => Promise<void>;
  toggleUnreadOnly: () => Promise<void>;
  triggerSync: (opts?: { limit?: number; forceBackfill?: boolean; syncWindowDays?: 30 | 90 | 180 | 365 | 0; accountId?: string }) => Promise<void>;
  resumeForegroundSync: () => Promise<void>;
  runSearch: (query: string, nextTokens?: Partial<SearchFilterTokens>) => Promise<void>;
  clearSearch: () => void;
  openMessage: (messageId: string) => Promise<void>;
  closeMessage: () => void;

  toggleSmartMailboxVisible: (id: SmartMailboxId) => Promise<void>;
  moveSmartMailboxOrder: (id: SmartMailboxId, direction: 'up' | 'down') => Promise<void>;

  markSeen: (messages: MailMessage[], isSeen: boolean) => Promise<void>;
  setFlag: (messages: MailMessage[], isFlagged: boolean, color?: FlagColor) => Promise<void>;
  archiveMessages: (messages: MailMessage[]) => Promise<void>;
  trashMessages: (messages: MailMessage[]) => Promise<void>;
  moveMessagesTo: (messages: MailMessage[], targetFolderFullName: string) => Promise<void>;
  snoozeMessage: (message: MailMessage, untilMs: number | null) => Promise<void>;
  categorizeSender: (senderEmail: string, category: MailCategory) => Promise<void>;
  toggleMuteThread: (message: MailMessage) => Promise<void>;
  toggleWatchThread: (message: MailMessage) => Promise<void>;
  toggleVipSender: (email: string, name: string) => Promise<boolean>;
  blockSender: (email: string) => Promise<void>;
  deleteAccountById: (accountId: string) => Promise<void>;
}

const EMPTY_COUNTS: SmartMailboxCounts = {
  all_inboxes: 0,
  vip: 0,
  flagged: 0,
  unread: 0,
  attachments: 0,
  to_cc: 0,
  remind_me: 0,
  send_later: 0,
};

const DEFAULT_TOKENS: SearchFilterTokens = {
  unreadOnly: false,
  flaggedOnly: false,
  hasAttachments: false,
  scope: 'all',
  field: null,
};

const lastFolderAutoSyncTs = new Map<string, number>();
const staleFolderCacheKeys = new Set<string>();

function markAllOtherFoldersStale(activeKey?: string): void {
  staleFolderCacheKeys.add('*');
  if (activeKey) staleFolderCacheKeys.delete(activeKey);
}

function formatSyncTime(ts: number): string {
  return formatSyncUpdatedLabel(ts);
}

let inFlightLocalRefresh: Promise<void> | null = null;
let pendingLocalRefresh = false;

export const useMailStore = create<MailStoreState>((set, get) => ({
  initialized: false,
  dbHealth: null,
  accounts: [],
  foldersByAccount: {},
  vipEmails: [],
  smartPrefs: DEFAULT_SMART_MAILBOXES,
  smartCounts: EMPTY_COUNTS,
  activeFilter: { kind: 'smart', smartId: 'all_inboxes', title: 'All Inboxes' },
  activeCategory: 'all',
  unreadOnly: false,
  messages: [],
  searchQuery: '',
  searchTokens: DEFAULT_TOKENS,
  searchResults: [],
  selectedMessage: null,
  selectedAttachments: [],
  loadingBody: false,
  loadingFolder: false,
  isSyncing: false,
  lastSyncLabel: 'Updated Just Now',
  syncError: null,
  idleStatusByAccount: {},

  bootstrap: async () => {
    try {
      await reclassifyHumanRepliesToPrimary().catch(() => {});
      await get().refreshLocalState();
      set({ initialized: true });
      const { accounts } = get();
      if (accounts.length > 0) {
        // 0) Live-sync cached bodies from background prefetch into store (debounced 400ms)
        let cacheRefreshTimer: ReturnType<typeof setTimeout> | null = null;
        setOnBodiesCachedListener(() => {
          if (cacheRefreshTimer) clearTimeout(cacheRefreshTimer);
          cacheRefreshTimer = setTimeout(() => {
            void get().refreshLocalState().catch(() => {});
          }, 400);
        });

        let folderSyncRefreshTimer: ReturnType<typeof setTimeout> | null = null;
        setOnFolderSyncedListener((accountId, folderName) => {
          const syncedKey = buildFilterCacheKey(
            { kind: 'folder', accountId, folderFullName: folderName, title: folderName },
            true
          );
          staleFolderCacheKeys.add(syncedKey);
          if (folderSyncRefreshTimer) clearTimeout(folderSyncRefreshTimer);
          folderSyncRefreshTimer = setTimeout(() => {
            void get().refreshLocalState().catch(() => {});
          }, 250);
        });

        // 1) Pre-warm per-account INBOX RAM buckets so opening Shriram/Gmail from Mailboxes is 0ms!
        void Promise.allSettled(
          accounts.map(async (acc) => {
            const filter: MailboxFilter = {
              kind: 'folder',
              accountId: acc.id,
              folderFullName: 'INBOX',
              title: 'Inbox',
            };
            const rows = await queryMessages(filter, { category: 'all', limit: 250 });
            setCachedFolderMessages(buildFilterCacheKey(filter, true), rows);
          })
        );

        // 2) Start real-time IMAP IDLE listeners (with live OTP detection & notification!)
        const idleNotifiedIds = new Set<string>();
        void queryMessages(
          { kind: 'smart', smartId: 'unread', title: 'Unread' },
          { limit: 60 }
        )
          .then((existing) => {
            for (const m of existing) idleNotifiedIds.add(m.id);
          })
          .catch(() => {});

        void startIdleMonitoring(
          (accountId, folderName) => {
            void (async () => {
              await get().refreshLocalState();
              if (folderName.toUpperCase() === 'INBOX') {
                const unreadRows = await queryMessages(
                  { kind: 'folder', accountId, folderFullName: folderName, title: 'Inbox' },
                  { unreadOnly: true, limit: 20 }
                ).catch(() => []);
                const fresh = unreadRows.filter((m) => !idleNotifiedIds.has(m.id));
                for (const m of fresh) idleNotifiedIds.add(m.id);
                if (fresh.length > 0) {
                  await detectOtpsForMessagesBatch(fresh).catch(() => {});
                  if (AppState.currentState !== 'active') {
                    await notifyIncomingMessages(fresh).catch(() => {});
                  }
                }
              }
            })();
          },
          (accountId, state) => {
            set((prev) => ({
              idleStatusByAccount: {
                ...prev.idleStatusByAccount,
                [accountId]: state,
              },
            }));
          }
        );

        // 3) Auto-sync latest Gmail & Corporate mails on app open (fixes missed mails!)
        void get().triggerSync();
      }
    } catch (err) {
      set({
        initialized: true,
        syncError: err instanceof Error ? err.message : 'Database initialization failed',
      });
    }
  },

  refreshLocalState: async () => {
    if (inFlightLocalRefresh) {
      pendingLocalRefresh = true;
      return inFlightLocalRefresh;
    }
    const run = (async () => {
      do {
        pendingLocalRefresh = false;
        const [dbHealth, accounts, smartCounts, smartPrefs, vipEmails] = await Promise.all([
          getDatabaseHealth(),
          listAccounts(),
          getSmartMailboxCounts(),
          getSmartMailboxPreferences(),
          listVipEmails(),
        ]);

        const folderLists = await Promise.all(
          accounts.map(async (acc) => [acc.id, await listFoldersByAccount(acc.id)] as const)
        );
        const foldersByAccount: Record<string, MailFolder[]> = Object.fromEntries(folderLists);

    const { activeFilter, activeCategory, unreadOnly, searchQuery, searchTokens } = get();
    const allFolderRows = await queryMessages(activeFilter, {
      category: 'all',
      unreadOnly: false,
      limit: 250,
    });
    const buckets = setCachedFolderMessages(buildFilterCacheKey(activeFilter, true), allFolderRows);
    const catSlice = buckets[activeCategory] ?? buckets.all;
    const messages = unreadOnly ? catSlice.filter((m) => !m.isSeen) : catSlice;

    const hasSearch =
      searchQuery.trim().length > 0 ||
      searchTokens.unreadOnly ||
      searchTokens.flaggedOnly ||
      searchTokens.hasAttachments;
    const searchResults = hasSearch
      ? await searchMessagesAdvanced(searchQuery, searchTokens, activeFilter)
      : [];

    set({
      dbHealth,
      accounts,
      foldersByAccount,
      vipEmails,
      smartPrefs,
      smartCounts,
          messages,
          searchResults,
        });
      } while (pendingLocalRefresh);
    })();
    inFlightLocalRefresh = run;
    try {
      await run;
    } finally {
      if (inFlightLocalRefresh === run) inFlightLocalRefresh = null;
    }
  },

  setActiveFilter: async (filter) => {
    const prev = get().activeFilter;
    const filterChanged =
      prev.kind !== filter.kind ||
      (prev.kind === 'folder' &&
        filter.kind === 'folder' &&
        (prev.accountId !== filter.accountId || prev.folderFullName !== filter.folderFullName)) ||
      (prev.kind === 'smart' && filter.kind === 'smart' && prev.smartId !== filter.smartId);

    const { activeCategory, unreadOnly } = get();
    const cacheKey = buildFilterCacheKey(filter, true);
    const isCacheStale = staleFolderCacheKeys.has('*') || staleFolderCacheKeys.has(cacheKey);
    const cachedBuckets = isCacheStale ? null : getCachedFolderBuckets(cacheKey);
    const instantMessages = cachedBuckets
      ? unreadOnly
        ? (cachedBuckets[activeCategory] ?? cachedBuckets.all).filter((m) => !m.isSeen)
        : (cachedBuckets[activeCategory] ?? cachedBuckets.all)
      : null;

    set({
      activeFilter: filter,
      loadingFolder: instantMessages === null,
      ...(instantMessages !== null
        ? { messages: instantMessages }
        : filterChanged
          ? { messages: [] }
          : {}),
      syncError: null,
      searchQuery: '',
      searchTokens: DEFAULT_TOKENS,
      searchResults: [],
    });

    // Let Mailboxes -> Inbox 120Hz push spring glide first before hitting SQLite!
    await new Promise((r) => setTimeout(r, instantMessages !== null ? 220 : 40));
    if (buildFilterCacheKey(get().activeFilter, true) !== cacheKey) return;

    const allFolderRows = await queryMessages(filter, {
      category: 'all',
      unreadOnly: false,
      limit: 250,
    });
    const freshBuckets = setCachedFolderMessages(cacheKey, allFolderRows);
    staleFolderCacheKeys.delete(cacheKey);
    // Guard against stale async completion if user switched folders rapidly
    if (buildFilterCacheKey(get().activeFilter, true) === cacheKey) {
      const slice = freshBuckets[get().activeCategory] ?? freshBuckets.all;
      set({ messages: get().unreadOnly ? slice.filter((m) => !m.isSeen) : slice, loadingFolder: false });
    }

    // Auto-sync opened folder (Sent, Drafts, Trash, Archive, custom) in background so user NEVER has to manually refresh!
    if (filter.kind === 'folder') {
      const throttleKey = `${filter.accountId}::${filter.folderFullName}`;
      const lastTs = lastFolderAutoSyncTs.get(throttleKey) ?? 0;
      const now = Date.now();
      if (allFolderRows.length === 0 || now - lastTs > 12_000) {
        lastFolderAutoSyncTs.set(throttleKey, now);
        void syncFolderIncremental(filter.accountId, filter.folderFullName, 40)
          .then(async (summary) => {
            if (summary.newMessages > 0 || allFolderRows.length === 0) {
              staleFolderCacheKeys.add(cacheKey);
              await get().refreshLocalState().catch(() => {});
            }
          })
          .catch(() => {});
      }
    }
  },

  setActiveCategory: async (category) => {
    const { activeFilter, unreadOnly } = get();
    const cacheKey = buildFilterCacheKey(activeFilter, true);
    const cachedBuckets = getCachedFolderBuckets(cacheKey);
    if (cachedBuckets) {
      const slice = cachedBuckets[category] ?? cachedBuckets.all;
      set({
        activeCategory: category,
        messages: unreadOnly ? slice.filter((m) => !m.isSeen) : slice,
      });
      return;
    }
    set({ activeCategory: category });
    const allRows = await queryMessages(activeFilter, { category: 'all', limit: 250 });
    const fresh = setCachedFolderMessages(cacheKey, allRows);
    const slice = fresh[category] ?? fresh.all;
    set({ messages: unreadOnly ? slice.filter((m) => !m.isSeen) : slice });
  },

  toggleUnreadOnly: async () => {
    const next = !get().unreadOnly;
    set({ unreadOnly: next });
    const { activeFilter, activeCategory } = get();
    const messages = await queryMessages(activeFilter, {
      category: activeCategory,
      unreadOnly: next,
    });
    set({ messages });
  },

  triggerSync: async (opts) => {
    if (get().isSyncing && !opts?.forceBackfill) return;
    set({ isSyncing: true, syncError: null });

    // Safety guard: NEVER let `Checking for Mail...` stay stuck forever on flakey mobile data!
    const safetyTimer = setTimeout(() => {
      if (get().isSyncing) {
        set({ isSyncing: false });
      }
    }, 28_000);

    try {
      const { activeFilter, accounts } = get();
      if (accounts.length === 0) {
        set({ isSyncing: false });
        return;
      }

      let syncErrMsg: string | null = null;

      if (opts?.accountId) {
        await syncFolderIncremental(opts.accountId, 'INBOX', opts.limit, {
          forceBackfill: opts.forceBackfill,
          syncWindowDays: opts.syncWindowDays,
        });
        void syncAllFoldersForAccount(opts.accountId, {
          limit: opts.limit,
          forceBackfill: opts.forceBackfill,
          syncWindowDays: opts.syncWindowDays,
        }).catch(() => {});
      } else if (activeFilter.kind === 'folder' && !opts?.forceBackfill) {
        await syncFolderIncremental(
          activeFilter.accountId,
          activeFilter.folderFullName,
          opts?.limit,
          { forceBackfill: opts?.forceBackfill, syncWindowDays: opts?.syncWindowDays }
        );
      } else {
        const res = await syncAllAccounts({
          limit: opts?.limit,
          forceBackfill: opts?.forceBackfill,
          syncWindowDays: opts?.syncWindowDays,
        });
        if (res.errors.length > 0 && res.summaries.length === 0) {
          syncErrMsg = res.errors[0] ?? 'Sync failed';
        } else if (res.errors.length > 0) {
          syncErrMsg = res.errors.join(' · ');
        }
      }

      await get().refreshLocalState();
      set({
        isSyncing: false,
        syncError: syncErrMsg,
        lastSyncLabel: formatSyncTime(Date.now()),
      });
    } catch (err) {
      set({
        isSyncing: false,
        syncError: err instanceof Error ? err.message : 'Sync failed',
      });
    } finally {
      clearTimeout(safetyTimer);
    }
  },

  resumeForegroundSync: async () => {
    const { accounts } = get();
    if (accounts.length === 0) return;
    void startIdleMonitoring(
      () => {
        void get().refreshLocalState();
      },
      (accountId, state) => {
        set((prev) => ({
          idleStatusByAccount: {
            ...prev.idleStatusByAccount,
            [accountId]: state,
          },
        }));
      }
    ).catch(() => {});
    await get().triggerSync();
  },

  runSearch: async (query, nextTokens) => {
    const mergedTokens: SearchFilterTokens = {
      ...get().searchTokens,
      ...(nextTokens ?? {}),
    };
    set({ searchQuery: query, searchTokens: mergedTokens });

    const active =
      query.trim().length > 0 ||
      mergedTokens.unreadOnly ||
      mergedTokens.flaggedOnly ||
      mergedTokens.hasAttachments;
    if (!active) {
      set({ searchResults: [] });
      return;
    }

    try {
      const results = await searchMessagesAdvanced(query, mergedTokens, get().activeFilter);
      set({ searchResults: results });
    } catch {
      set({ searchResults: [] });
    }
  },

  clearSearch: () => {
    set({ searchQuery: '', searchTokens: DEFAULT_TOKENS, searchResults: [] });
  },

  openMessage: async (messageId) => {
    const ramHit = getCachedMessageBody(messageId);
    if (ramHit && ramHit.message.bodyLoaded) {
      set({
        selectedMessage: ramHit.message,
        selectedAttachments: ramHit.attachments,
        loadingBody: false,
      });
      if (!ramHit.message.isSeen) {
        void syncSetSeen(ramHit.message, true).then(() => get().refreshLocalState());
      }
      return;
    }

    let preview =
      get().messages.find((m) => m.id === messageId) ??
      get().searchResults.find((m) => m.id === messageId) ??
      null;
    if (!preview) {
      preview = await getMessageById(messageId).catch(() => null);
    }
    set({ selectedMessage: preview, selectedAttachments: [], loadingBody: !preview?.bodyLoaded });

    // Brief yield so Frame-1 slide animation starts smoothly before SQLite/IMAP body hydration!
    if (preview) {
      await new Promise((r) => setTimeout(r, 80));
      if (get().selectedMessage?.id !== messageId) return;
    }

    try {
      const wasUnread = preview ? !preview.isSeen : true;
      const full = await loadMessageBodyCached(messageId);
      const attachments = full ? await listAttachmentsForMessage(full.id) : [];
      if (full) {
        setCachedMessageBody(full, attachments);
        patchCachedMessages((m) => (m.id === full.id ? full : m));
      }
      set((state) => ({
        selectedMessage: full ?? preview,
        selectedAttachments: attachments,
        loadingBody: false,
        messages: full
          ? state.messages.map((m) => (m.id === full.id ? full : m))
          : state.messages,
      }));
      if (wasUnread || !preview?.bodyLoaded) {
        setTimeout(() => { void get().refreshLocalState(); }, 500);
      }
    } catch (err) {
      set({
        loadingBody: false,
        syncError: err instanceof Error ? err.message : 'Failed to load email body',
      });
    }
  },

  closeMessage: () => {
    set({ selectedMessage: null, selectedAttachments: [], loadingBody: false });
  },

  toggleSmartMailboxVisible: async (id) => {
    const updated = get().smartPrefs.map((p) =>
      p.id === id ? { ...p, visible: !p.visible } : p
    );
    set({ smartPrefs: updated });
    await saveSmartMailboxPreferences(updated);
  },

  moveSmartMailboxOrder: async (id, direction) => {
    const list = [...get().smartPrefs];
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return;
    const a = list[idx];
    const b = list[swapIdx];
    if (!a || !b) return;
    list[idx] = b;
    list[swapIdx] = a;
    set({ smartPrefs: list });
    await saveSmartMailboxPreferences(list);
  },

  markSeen: async (msgs, isSeen) => {
    if (msgs.length === 0) return;
    const ids = new Set(msgs.map((m) => m.id));
    const threadKeys = new Set(msgs.map((m) => `${m.accountId}::${m.threadKey}`));
    const matches = (m: MailMessage) =>
      ids.has(m.id) || threadKeys.has(`${m.accountId}::${m.threadKey}`);

    patchCachedMessages((m) => (matches(m) ? { ...m, isSeen } : m));
    // Optimistic frame-1 UI update across entire threads
    set((state) => ({
      messages: state.messages.map((m) => (matches(m) ? { ...m, isSeen } : m)),
      selectedMessage:
        state.selectedMessage && matches(state.selectedMessage)
          ? { ...state.selectedMessage, isSeen }
          : state.selectedMessage,
    }));
    await syncBatchSetSeen(msgs, isSeen);
    void get().refreshLocalState();
  },

  setFlag: async (msgs, isFlagged, color = 'orange') => {
    const ids = new Set(msgs.map((m) => m.id));
    set((state) => ({
      messages: state.messages.map((m) =>
        ids.has(m.id) ? { ...m, isFlagged, flagColor: color } : m
      ),
      selectedMessage:
        state.selectedMessage && ids.has(state.selectedMessage.id)
          ? { ...state.selectedMessage, isFlagged, flagColor: color }
          : state.selectedMessage,
    }));
    patchCachedMessages((m) => (ids.has(m.id) ? { ...m, isFlagged, flagColor: color } : m));
    await Promise.all(msgs.map((m) => syncSetFlagged(m, isFlagged, color)));
    void get().refreshLocalState();
  },

  archiveMessages: async (msgs) => {
    const ids = new Set(msgs.map((m) => m.id));
    set((state) => ({
      messages: state.messages.filter((m) => !ids.has(m.id)),
    }));
    patchCachedMessages((m) => (ids.has(m.id) ? null : m));
    for (const id of ids) invalidateCachedMessageBody(id);
    await Promise.all(msgs.map((m) => syncArchiveMessage(m)));
    markAllOtherFoldersStale(buildFilterCacheKey(get().activeFilter, true));
    void get().refreshLocalState();
  },

  trashMessages: async (msgs) => {
    const ids = new Set(msgs.map((m) => m.id));
    set((state) => ({
      messages: state.messages.filter((m) => !ids.has(m.id)),
    }));
    patchCachedMessages((m) => (ids.has(m.id) ? null : m));
    for (const id of ids) invalidateCachedMessageBody(id);
    await Promise.all(msgs.map((m) => syncTrashMessage(m)));
    markAllOtherFoldersStale(buildFilterCacheKey(get().activeFilter, true));
    void get().refreshLocalState();
  },

  moveMessagesTo: async (msgs, targetFolderFullName) => {
    const ids = new Set(msgs.map((m) => m.id));
    set((state) => ({
      messages: state.messages.filter((m) => !ids.has(m.id)),
    }));
    patchCachedMessages((m) => (ids.has(m.id) ? null : m));
    for (const id of ids) invalidateCachedMessageBody(id);
    await Promise.all(msgs.map((m) => syncMoveToFolder(m, targetFolderFullName)));
    markAllOtherFoldersStale(buildFilterCacheKey(get().activeFilter, true));
    void get().refreshLocalState();
  },

  snoozeMessage: async (msg, untilMs) => {
    await snoozeMessageUntil(msg, untilMs);
    if (untilMs && untilMs > Date.now()) {
      await scheduleSnoozeReminderNotification(msg, untilMs);
    }
    await get().refreshLocalState();
  },

  categorizeSender: async (senderEmail, category) => {
    await setSenderCategoryOverride(senderEmail, category);
    await get().refreshLocalState();
  },

  toggleMuteThread: async (msg) => {
    await setThreadMutedLocal(msg.accountId, msg.threadKey, !msg.isMuted);
    await get().refreshLocalState();
  },

  toggleWatchThread: async (msg) => {
    await setThreadWatchedLocal(msg.accountId, msg.threadKey, !msg.isWatched);
    await get().refreshLocalState();
  },

  toggleVipSender: async (email, name) => {
    const isNowVip = await toggleVipSenderLocal(email, name);
    await get().refreshLocalState();
    return isNowVip;
  },

  blockSender: async (email) => {
    await setSenderBlockedLocal(email, true);
    await get().refreshLocalState();
  },

  deleteAccountById: async (accountId) => {
    await stopIdleMonitoring();
    await removeAccount(accountId);
    await deleteAccountSecret(accountId);
    await get().refreshLocalState();
  },
}));



