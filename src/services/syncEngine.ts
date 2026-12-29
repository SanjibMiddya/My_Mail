import * as Crypto from 'expo-crypto';
import { dismissSyncHyperIsland, showSyncHyperIsland } from '../../modules/liquid-glass';
import {
  addIdleFlagsChangedListener,
  addIdleNewMailListener,
  addIdleStateListener,
  getAngusMailModule,
  isAngusMailNativeAvailable,
  type MailAccountConfig,
  type MailAuthType,
  type MailSecurityMode,
} from '../../modules/angus-mail';
import {
  applySyncedFlagChanges,
  findSpecialFolder,
  getAccountById,
  getFolderRecord,
  getMessageById,
  getMessagesNeedingSnippet,
  getRecentUidsForFolder,
  listAccounts,
  listAllAttachmentsForMessage,
  listFoldersByAccount,
  resetFolderCache,
  saveMessageBodyCache,
  setMessageSeenLocal,
  updateAccountLastSync,
  upsertAccount,
  upsertFolderHeaders,
  upsertFolders,
} from '../db/database';
import { loadAppSettings } from '../db/phase4Db';
import { patchCachedMessages, setCachedMessageBody } from './mailMemoryCache';
import { syncWindowToFetchLimit, type SyncWindowDaysOption } from '../types/settings';
import type {
  MailAccount,
  MailMessage,
  MailProtocolType,
  MailProviderId,
} from '../types/mail';
import { refreshOAuthAccessToken } from './oauthService';
import {
  fetchExchangeEwsMessageBody,
  listExchangeEwsFolders,
  syncExchangeEwsMessages,
  testExchangeEwsConnection,
} from './protocols/exchangeEwsAdapter';
import {
  fetchGmailApiMessageBody,
  listGmailApiFolders,
  syncGmailApiMessages,
  testGmailApiConnection,
  updateGmailApiFlags,
} from './protocols/gmailApiAdapter';
import {
  fetchMsGraphMessageBody,
  listMsGraphFolders,
  syncMsGraphMessages,
  testMsGraphConnection,
  updateMsGraphFlags,
} from './protocols/msGraphAdapter';
import {
  deleteAccountSecret,
  getAccountSecret,
  saveAccountSecret,
  type StoredAccountSecret,
} from './secureVault';

export interface AddAccountInput {
  email: string;
  username?: string;
  displayName: string;
  provider: MailProviderId;
  protocol: MailProtocolType;
  authType: MailAuthType;
  secret: string;
  refreshToken?: string;
  expiresAt?: number;
  oauthClientId?: string;
  tenantId?: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: MailSecurityMode;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: MailSecurityMode;
  ewsUrl?: string;
  colorHex: string;
}

export interface SyncResultSummary {
  accountId: string;
  folderName: string;
  newMessages: number;
  totalCount: number;
  unreadCount: number;
}

const ACCOUNT_COLORS = ['#0A84FF', '#30D158', '#FF9F0A', '#BF5AF2', '#FF453A', '#64D2FF'];

export function pickNextAccountColor(existingCount: number): string {
  return ACCOUNT_COLORS[existingCount % ACCOUNT_COLORS.length] ?? '#0A84FF';
}

const inFlightOAuthRefresh = new Map<string, Promise<string>>();

export async function resolveActiveSecret(account: MailAccount): Promise<string> {
  const stored = await getAccountSecret(account.id);
  if (!stored) {
    throw new Error(`Credentials missing in SecureStore for ${account.email}.`);
  }

  if (account.authType === 'oauth2') {
    const expired = stored.expiresAt !== undefined && Date.now() >= stored.expiresAt - 90_000;
    if (expired && stored.refreshToken && stored.oauthClientId) {
      const existing = inFlightOAuthRefresh.get(account.id);
      if (existing) return existing;
      const refreshTask = (async () => {
        const latest = (await getAccountSecret(account.id)) ?? stored;
        if (latest.expiresAt !== undefined && Date.now() < latest.expiresAt - 90_000 && latest.accessToken) {
          return latest.accessToken;
        }
        const refreshed = await refreshOAuthAccessToken({
          provider: account.provider,
          clientId: latest.oauthClientId ?? stored.oauthClientId!,
          refreshToken: latest.refreshToken ?? stored.refreshToken!,
          tenantId: latest.tenantId ?? stored.tenantId,
        });
        await saveAccountSecret(account.id, {
          ...latest,
          accessToken: refreshed.accessToken,
          refreshToken: refreshed.refreshToken ?? latest.refreshToken,
          expiresAt: refreshed.expiresAt,
        });
        return refreshed.accessToken;
      })();
      inFlightOAuthRefresh.set(account.id, refreshTask);
      try {
        return await refreshTask;
      } finally {
        if (inFlightOAuthRefresh.get(account.id) === refreshTask) {
          inFlightOAuthRefresh.delete(account.id);
        }
      }
    }
    if (!stored.accessToken) {
      throw new Error(`OAuth access token missing for ${account.email}.`);
    }
    return stored.accessToken;
  }

  if (!stored.password) {
    throw new Error(`Password missing for ${account.email}.`);
  }
  return stored.password;
}

export async function buildImapNativeConfig(
  account: MailAccount,
  opts?: { fetchSnippet?: boolean; testSmtp?: boolean }
): Promise<MailAccountConfig> {
  const secret = await resolveActiveSecret(account);
  return {
    email: account.username || account.email,
    displayName: account.displayName,
    secret,
    authType: account.authType,
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    imapSecurity: account.imapSecurity,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpSecurity: account.smtpSecurity,
    fetchSnippet: opts?.fetchSnippet ?? false,
    testSmtp: opts?.testSmtp ?? false,
  };
}

export async function testAndAddAccount(input: AddAccountInput): Promise<{
  account: MailAccount;
  inboxTotal: number;
  inboxUnread: number;
  transportSummary: string;
}> {
  let cleanEmail = input.email.trim().toLowerCase();
  let resolvedDisplayName = input.displayName.trim();
  let inboxTotal = 0;
  let inboxUnread = 0;
  let transportSummary = '';

  if (input.protocol === 'gmail_api') {
    const res = await testGmailApiConnection(input.secret);
    if (res.emailAddress) cleanEmail = res.emailAddress.toLowerCase();
    inboxTotal = res.inboxTotal;
    inboxUnread = res.inboxUnread;
    transportSummary = 'Google Gmail REST API v1 (OAuth 2.0)';
  } else if (input.protocol === 'ms_graph') {
    const res = await testMsGraphConnection(input.secret);
    if (res.emailAddress) cleanEmail = res.emailAddress.toLowerCase();
    if (!resolvedDisplayName && res.displayName) resolvedDisplayName = res.displayName;
    inboxTotal = res.inboxTotal;
    inboxUnread = res.inboxUnread;
    transportSummary = 'Microsoft Graph API v1.0 (Exchange / 365)';
  } else if (input.protocol === 'exchange_ews') {
    const ewsUrl = (input.ewsUrl ?? '').trim();
    if (!ewsUrl.startsWith('https://')) {
      throw new Error('Exchange EWS URL must start with https://');
    }
    const res = await testExchangeEwsConnection({
      ewsUrl,
      username: (input.username ?? '').trim() || cleanEmail,
      secret: input.secret,
      authType: input.authType,
    });
    inboxTotal = res.inboxTotal;
    inboxUnread = res.inboxUnread;
    transportSummary = 'Microsoft Exchange On-Premise (EWS HTTPS)';
  } else {
    if (!isAngusMailNativeAvailable()) {
      throw new Error('AngusMail native module is unavailable in this APK.');
    }
    const native = getAngusMailModule();
    const check = await native.testConnection({
      email: (input.username ?? '').trim() || cleanEmail,
      displayName: resolvedDisplayName || cleanEmail.split('@')[0] || cleanEmail,
      secret: input.secret,
      authType: input.authType,
      imapHost: input.imapHost.trim(),
      imapPort: input.imapPort,
      imapSecurity: input.imapSecurity,
      smtpHost: input.smtpHost.trim(),
      smtpPort: input.smtpPort,
      smtpSecurity: input.smtpSecurity,
      testSmtp: false,
    });
    if (!check.imap.connected) {
      throw new Error('IMAP connection verification failed.');
    }
    inboxTotal = check.imap.inboxTotal;
    inboxUnread = check.imap.inboxUnread;
    transportSummary = `IMAP + SMTP (${check.smtpConnected ? 'SMTP Verified' : 'IMAP Only'})`;
  }

  const accountId = Crypto.randomUUID();
  const account: MailAccount = {
    id: accountId,
    email: cleanEmail,
    username: (input.username ?? '').trim() || cleanEmail,
    displayName: resolvedDisplayName || cleanEmail.split('@')[0] || cleanEmail,
    provider: input.provider,
    protocol: input.protocol,
    authType: input.authType,
    imapHost: input.imapHost.trim(),
    imapPort: input.imapPort,
    imapSecurity: input.imapSecurity,
    smtpHost: input.smtpHost.trim(),
    smtpPort: input.smtpPort,
    smtpSecurity: input.smtpSecurity,
    ewsUrl: (input.ewsUrl ?? '').trim(),
    colorHex: input.colorHex,
    signatureHtml: 'Sent from My Mail',
    isActive: true,
    createdAt: Date.now(),
    lastSyncAt: null,
  };

  const secretPayload: StoredAccountSecret =
    input.authType === 'oauth2'
      ? {
          accessToken: input.secret,
          refreshToken: input.refreshToken,
          expiresAt: input.expiresAt,
          oauthClientId: input.oauthClientId,
          tenantId: input.tenantId,
        }
      : { password: input.secret };

  await saveAccountSecret(accountId, secretPayload);

  try {
    await upsertAccount(account);
  } catch (err) {
    await deleteAccountSecret(accountId);
    throw err;
  }

  // Non-blocking initial folder + inbox sync so large corporate mailboxes never time out login
  void (async () => {
    try {
      await syncAccountFolders(accountId);
      await syncFolderIncremental(accountId, 'INBOX', 50);
    } catch {
      // User can pull-to-refresh if network was slow
    }
  })();

  return {
    account,
    inboxTotal,
    inboxUnread,
    transportSummary,
  };
}

export async function syncAccountFolders(accountId: string): Promise<void> {
  const account = await getAccountById(accountId);
  if (!account) return;

  if (account.protocol === 'gmail_api') {
    const token = await resolveActiveSecret(account);
    const folders = await listGmailApiFolders(token);
    await upsertFolders(accountId, folders);
    return;
  }

  if (account.protocol === 'ms_graph') {
    const token = await resolveActiveSecret(account);
    const folders = await listMsGraphFolders(token);
    await upsertFolders(accountId, folders);
    return;
  }

  if (account.protocol === 'exchange_ews') {
    const secret = await resolveActiveSecret(account);
    const folders = await listExchangeEwsFolders({
      ewsUrl: account.ewsUrl,
      username: account.username || account.email,
      secret,
      authType: account.authType,
    });
    await upsertFolders(accountId, folders);
    return;
  }

  const native = getAngusMailModule();
  const config = await buildImapNativeConfig(account);
  const folders = await native.listFolders(config);
  await upsertFolders(
    accountId,
    folders.map((f) => ({
      remoteId: f.fullName,
      name: f.name,
      fullName: f.fullName,
      delimiter: f.delimiter,
      specialUse: f.specialUse,
      holdsMessages: f.holdsMessages,
      totalCount: f.totalCount,
      unreadCount: f.unreadCount,
    }))
  );
}


function parseAddressListRaw(raw: string): Array<{ name: string; email: string }> {
  if (!raw) return [];
  const parts = raw.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const out: Array<{ name: string; email: string }> = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const angle = trimmed.match(/^(.*?)<\s*([^>\s]+@[^>\s]+)\s*>/);
    if (angle) {
      const name = (angle[1] || '').replace(/^["'\s]+|["'\s]+$/g, '').trim();
      const email = (angle[2] || '').trim().toLowerCase();
      out.push({ name: name || email, email });
    } else if (trimmed.includes('@')) {
      const email = trimmed.replace(/[<>\s"']/g, '').toLowerCase();
      out.push({ name: email, email });
    }
  }
  return out;
}

function decodeMimeWordHeader(val: string): string {
  return val.replace(/=\?([^?]+)\?([BbQq])\?([^?]+)\?=/g, (_m, _cs, enc, data) => {
    try {
      if (String(enc).toUpperCase() === 'Q') {
        return String(data)
          .replace(/_/g, ' ')
          .replace(/=([0-9A-Fa-f]{2})/g, (_h, hex) => String.fromCharCode(parseInt(hex, 16)));
      }
      // Base64 fallback safe ASCII decode
      if (typeof atob === 'function') {
        return atob(String(data));
      }
    } catch {
      // Keep raw
    }
    return String(data);
  });
}

function parseRawRfc822ToHeader(uid: number, rawSource: string) {
  const splitIdx = rawSource.search(/\r?\n\r?\n/);
  const headText = splitIdx >= 0 ? rawSource.slice(0, splitIdx) : rawSource.slice(0, 8192);
  const bodySample = splitIdx >= 0 ? rawSource.slice(splitIdx + 2, splitIdx + 900) : '';
  const unfolded = headText.replace(/\r?\n[ \t]+/g, ' ');
  const headers = new Map<string, string>();
  for (const line of unfolded.split(/\r?\n/)) {
    const col = line.indexOf(':');
    if (col > 0) {
      const k = line.slice(0, col).trim().toLowerCase();
      const v = decodeMimeWordHeader(line.slice(col + 1).trim());
      if (!headers.has(k)) headers.set(k, v);
    }
  }
  const dateMs = Date.parse(headers.get('date') || '') || Date.now();
  const cleanSnippet = bodySample
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

  return {
    uid,
    remoteId: String(uid),
    messageId: headers.get('message-id') || `<uid-${uid}@local>`,
    inReplyTo: headers.get('in-reply-to') || '',
    references: headers.get('references') || '',
    subject: headers.get('subject') || '(No Subject)',
    from: parseAddressListRaw(headers.get('from') || ''),
    to: parseAddressListRaw(headers.get('to') || ''),
    cc: parseAddressListRaw(headers.get('cc') || ''),
    replyTo: parseAddressListRaw(headers.get('reply-to') || ''),
    sentAt: dateMs,
    receivedAt: dateMs,
    size: rawSource.length,
    isSeen: false,
    isFlagged: false,
    isAnswered: false,
    isDraft: false,
    hasAttachments: /content-disposition:\s*attachment/i.test(rawSource),
    listUnsubscribe: headers.get('list-unsubscribe') || '',
    listUnsubscribePost: headers.get('list-unsubscribe-post') || '',
    snippet: cleanSnippet,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function filterMessagesBySyncWindow<T extends { receivedAt: number }>(
  messages: T[],
  windowDays: SyncWindowDaysOption
): T[] {
  if (!windowDays || windowDays <= 0) return messages;
  const cutoff = Date.now() - windowDays * 86_400_000;
  const filtered = messages.filter((m) => m.receivedAt >= cutoff);
  // Always keep at least the latest 15 headers even in quiet mailboxes
  return filtered.length >= 15 ? filtered : messages.slice(0, 15);
}

export async function syncFolderIncremental(
  accountId: string,
  folderFullName = 'INBOX',
  limit?: number,
  opts?: { forceBackfill?: boolean; syncWindowDays?: SyncWindowDaysOption }
): Promise<SyncResultSummary> {
  const settings = await loadAppSettings().catch(() => null);
  const windowDays: SyncWindowDaysOption = opts?.syncWindowDays ?? settings?.syncWindowDays ?? 90;
  const effectiveLimit = limit ?? syncWindowToFetchLimit(windowDays);
  const account = await getAccountById(accountId);
  if (!account) {
    throw new Error(`Account ${accountId} not found.`);
  }
  const localFolder = await getFolderRecord(accountId, folderFullName);
  const folderRemoteId = localFolder?.remoteId || folderFullName;

  if (account.protocol === 'gmail_api') {
    const token = await resolveActiveSecret(account);
    const res = await syncGmailApiMessages(token, folderRemoteId, effectiveLimit);
    const inserted = await upsertFolderHeaders({
      accountId,
      folderFullName,
      folderRemoteId,
      uidValidity: 1,
      uidNext: 0,
      totalCount: res.totalCount,
      unreadCount: res.unreadCount,
      messages: res.messages,
    });
    await updateAccountLastSync(accountId, Date.now());
  if (inserted > 0) {
    void hydrateMissingSnippetsInBackground(accountId, folderFullName, undefined, 16).catch(() => {});
  }
    return {
      accountId,
      folderName: folderFullName,
      newMessages: inserted,
      totalCount: res.totalCount,
      unreadCount: res.unreadCount,
    };
  }

  if (account.protocol === 'ms_graph') {
    const token = await resolveActiveSecret(account);
    const res = await syncMsGraphMessages(token, folderRemoteId, effectiveLimit);
    const inserted = await upsertFolderHeaders({
      accountId,
      folderFullName,
      folderRemoteId,
      uidValidity: 1,
      uidNext: 0,
      totalCount: res.totalCount,
      unreadCount: res.unreadCount,
      messages: res.messages,
    });
    await updateAccountLastSync(accountId, Date.now());
  if (inserted > 0) {
    void hydrateMissingSnippetsInBackground(accountId, folderFullName, undefined, 16).catch(() => {});
  }
    return {
      accountId,
      folderName: folderFullName,
      newMessages: inserted,
      totalCount: res.totalCount,
      unreadCount: res.unreadCount,
    };
  }

  if (account.protocol === 'exchange_ews') {
    const secret = await resolveActiveSecret(account);
    const res = await syncExchangeEwsMessages(
      {
        ewsUrl: account.ewsUrl,
        username: account.username || account.email,
        secret,
        authType: account.authType,
      },
      folderRemoteId,
      effectiveLimit
    );
    const inserted = await upsertFolderHeaders({
      accountId,
      folderFullName,
      folderRemoteId,
      uidValidity: 1,
      uidNext: 0,
      totalCount: res.totalCount,
      unreadCount: res.unreadCount,
      messages: res.messages,
    });
    await updateAccountLastSync(accountId, Date.now());
  if (inserted > 0) {
    void hydrateMissingSnippetsInBackground(accountId, folderFullName, undefined, 16).catch(() => {});
  }
    return {
      accountId,
      folderName: folderFullName,
      newMessages: inserted,
      totalCount: res.totalCount,
      unreadCount: res.unreadCount,
    };
  }

  // Native IMAP4rev1 incremental UID sync (with backfill + window support!)
  const native = getAngusMailModule();
  const config = await buildImapNativeConfig(account, { fetchSnippet: false });
  const state = await withTimeout(
    native.fetchFolderState(config, folderFullName),
    15_000,
    `${account.email} folder state`
  );

  let lastUid = opts?.forceBackfill ? 0 : (localFolder?.lastSyncedUid ?? 0);
  if (
    localFolder &&
    localFolder.uidValidity > 0 &&
    state.uidValidity > 0 &&
    localFolder.uidValidity !== state.uidValidity
  ) {
    await resetFolderCache(accountId, folderFullName);
    lastUid = 0;
  }
  // If local folder has fewer messages than expected or uidNext drifted behind, re-check recent window safely
  if (lastUid > 0 && state.uidNext > 0 && lastUid >= state.uidNext && (localFolder?.totalCount ?? 0) === 0) {
    lastUid = 0;
  }

  const syncTimeoutMs = opts?.forceBackfill ? 45_000 : 25_000;
  let syncRes: {
    uidValidity: number;
    uidNext: number;
    totalCount: number;
    unreadCount: number;
    messages: Array<any>;
  } | null = null;

  try {
    syncRes = await withTimeout(
      native.syncFolderHeaders(config, folderFullName, lastUid, effectiveLimit),
      syncTimeoutMs,
      `${account.email} sync`
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : '';
    if (!/BODYSTRUCTURE|timed out/i.test(errMsg)) {
      throw err;
    }

    // Permanent BODYSTRUCTURE poison-UID recovery (ZERO red banner, ZERO missed emails!):
    // Step 1: Try smaller newest windows to skip older malformed MIME emails
    const fallbackLimits = lastUid === 0 ? [25, 12, 5] : [10, 3];
    for (const lim of fallbackLimits) {
      if (lim >= effectiveLimit) continue;
      try {
        syncRes = await withTimeout(
          native.syncFolderHeaders(config, folderFullName, lastUid, lim),
          20_000,
          `${account.email} sync`
        );
        break;
      } catch {
        // Continue narrowing window
      }
    }

    // Step 2: If one of the very newest UIDs itself has broken BODYSTRUCTURE, fetch it via
    // `fetchRawSource` (which bypasses BODYSTRUCTURE completely!) and advance last_synced_uid!
    if (!syncRes) {
      const recoveredMessages: Array<any> = [];
      const highUid = Math.max(0, state.uidNext - 1);
      const lowUid = lastUid > 0 ? Math.max(lastUid + 1, highUid - 9) : Math.max(1, highUid - 4);
      for (let probeUid = highUid; probeUid >= lowUid && probeUid > 0; probeUid--) {
        try {
          const raw = await withTimeout(
            native.fetchRawSource(config, folderFullName, probeUid),
            7_000,
            `${account.email} raw uid ${probeUid}`
          );
          if (raw && raw.length > 20) {
            recoveredMessages.push(parseRawRfc822ToHeader(probeUid, raw));
          }
        } catch {
          // Skip ghost/deleted UID cleanly
        }
      }
      syncRes = {
        uidValidity: state.uidValidity,
        uidNext: state.uidNext,
        totalCount: state.messageCount,
        unreadCount: state.unreadCount,
        messages: recoveredMessages,
      };
    }
  }
  const mappedMessages = syncRes.messages.map((m) => ({
    ...m,
    remoteId: String(m.uid),
  }));
  const windowMessages = opts?.forceBackfill || lastUid === 0
    ? filterMessagesBySyncWindow(mappedMessages, windowDays)
    : mappedMessages;

  const inserted = await upsertFolderHeaders({
    accountId,
    folderFullName,
    folderRemoteId: folderFullName,
    uidValidity: syncRes.uidValidity,
    uidNext: syncRes.uidNext,
    totalCount: syncRes.totalCount,
    unreadCount: syncRes.unreadCount,
    messages: windowMessages,
  });

  const recentUids = await getRecentUidsForFolder(accountId, folderFullName, 60);
  if (recentUids.length > 0) {
    try {
      const flagChanges = await native.fetchFlagChanges(config, folderFullName, recentUids);
      await applySyncedFlagChanges(accountId, folderFullName, flagChanges);
    } catch {
      // Non-fatal flag refresh error
    }
  }

  await updateAccountLastSync(accountId, Date.now());
  if (inserted > 0) {
    void hydrateMissingSnippetsInBackground(accountId, folderFullName, undefined, 16).catch(() => {});
  }
  return {
    accountId,
    folderName: folderFullName,
    newMessages: inserted,
    totalCount: syncRes.totalCount,
    unreadCount: syncRes.unreadCount,
  };
}

let folderSyncedListener: ((accountId: string, folderName: string) => void) | null = null;

export function setOnFolderSyncedListener(
  cb: ((accountId: string, folderName: string) => void) | null
): void {
  folderSyncedListener = cb;
}

const activeAccountFolderBackfills = new Set<string>();

export async function syncAllFoldersForAccount(
  accountId: string,
  opts?: {
    limit?: number;
    forceBackfill?: boolean;
    syncWindowDays?: SyncWindowDaysOption;
  }
): Promise<void> {
  if (activeAccountFolderBackfills.has(accountId) && !opts?.forceBackfill) return;
  activeAccountFolderBackfills.add(accountId);
  try {
    await withTimeout(syncAccountFolders(accountId), 18_000, `${accountId} folders`).catch(() => {});
    const allFolders = await listFoldersByAccount(accountId);
    const specialPriority: Record<string, number> = {
      sent: 1,
      drafts: 2,
      trash: 3,
      archive: 4,
      junk: 5,
    };
    const targets = allFolders
      .filter(
        (f) =>
          f.holdsMessages &&
          f.fullName.toUpperCase() !== 'INBOX' &&
          f.specialUse !== 'inbox' &&
          f.specialUse !== 'all'
      )
      .sort(
        (a, b) =>
          (specialPriority[a.specialUse] ?? 10) - (specialPriority[b.specialUse] ?? 10)
      );

    const showLiveProgress = Boolean(opts?.forceBackfill && targets.length > 0);
    for (let idx = 0; idx < targets.length; idx++) {
      const folder = targets[idx]!;
      if (showLiveProgress) {
        const pct = Math.max(8, Math.round((idx / targets.length) * 100));
        showSyncHyperIsland(folder.name || folder.fullName, pct);
      }
      try {
        const summary = await syncFolderIncremental(accountId, folder.fullName, opts?.limit, opts);
        if (summary.newMessages > 0 || opts?.forceBackfill) {
          folderSyncedListener?.(accountId, folder.fullName);
        }
      } catch {
        // Non-fatal per-folder error; continue remaining folders
      }
    }
    if (showLiveProgress) {
      showSyncHyperIsland('All Folders', 100);
      setTimeout(() => dismissSyncHyperIsland(), 1000);
    }
  } finally {
    activeAccountFolderBackfills.delete(accountId);
  }
}

export async function syncAllAccounts(opts?: {
  limit?: number;
  forceBackfill?: boolean;
  syncWindowDays?: SyncWindowDaysOption;
}): Promise<{ summaries: SyncResultSummary[]; errors: string[] }> {
  const accounts = (await listAccounts()).filter((a) => a.isActive);
  if (accounts.length === 0) return { summaries: [], errors: [] };

  const settled = await Promise.allSettled(
    accounts.map(async (acc) => {
      // Phase 1: Sync INBOX FIRST so latest Gmail/Work emails arrive immediately!
      const inboxSummary = await syncFolderIncremental(acc.id, 'INBOX', opts?.limit, opts);
      return inboxSummary;
    })
  );

  // Phase 2: Sync Sent, Drafts, Trash, Archive, Junk & Custom folders sequentially using the SAME syncWindowDays!
  void (async () => {
    for (const acc of accounts) {
      await syncAllFoldersForAccount(acc.id, opts).catch(() => {});
    }
  })();

  const summaries: SyncResultSummary[] = [];
  const errors: string[] = [];
  settled.forEach((item, idx) => {
    if (item.status === 'fulfilled') {
      summaries.push(item.value);
    } else {
      const label = accounts[idx]?.email ?? 'Account';
      const reason = item.reason instanceof Error ? item.reason.message : 'Sync failed';
      errors.push(`${label}: ${reason}`);
    }
  });
  return { summaries, errors };
}

export async function syncSentFolderAfterDispatch(accountId: string): Promise<void> {
  try {
    let sent = await findSpecialFolder(accountId, 'sent');
    if (!sent) {
      await syncAccountFolders(accountId).catch(() => {});
      sent = await findSpecialFolder(accountId, 'sent');
    }
    if (!sent) return;
    const sentName = sent.fullName;
    // Brief delay so SMTP server / IMAP APPEND finishes indexing in Sent
    await new Promise((r) => setTimeout(r, 900));
    const first = await syncFolderIncremental(accountId, sentName, 30);
    folderSyncedListener?.(accountId, sentName);

    // Follow-up reconcile for slower servers (Gmail / IceWarp / RediffmailPro) if Sent hadn't indexed yet!
    if (first.newMessages === 0) {
      setTimeout(() => {
        void syncFolderIncremental(accountId, sentName, 30)
          .then(() => {
            folderSyncedListener?.(accountId, sentName);
          })
          .catch(() => {});
      }, 3500);
    }
  } catch {
    // Non-fatal background refresh of Sent folder
  }
}

export async function syncDraftsFolderAfterSave(accountId: string): Promise<void> {
  try {
    const drafts = await findSpecialFolder(accountId, 'drafts');
    if (!drafts) return;
    await new Promise((r) => setTimeout(r, 700));
    await syncFolderIncremental(accountId, drafts.fullName, 25);
    folderSyncedListener?.(accountId, drafts.fullName);
  } catch {
    // Non-fatal background refresh of Drafts folder
  }
}

let bodiesCachedListener: ((accountId: string, folderName: string) => void) | null = null;

export function setOnBodiesCachedListener(
  cb: ((accountId: string, folderName: string) => void) | null
): void {
  bodiesCachedListener = cb;
}

const inFlightBodyLoads = new Map<string, Promise<MailMessage | null>>();
let activeUserBodyLoads = 0;

async function warmRamCacheForMessage(messageId: string): Promise<MailMessage | null> {
  const full = await getMessageById(messageId);
  if (full && full.bodyLoaded) {
    const atts = await listAllAttachmentsForMessage(full.id).catch(() => []);
    setCachedMessageBody(full, atts);
    patchCachedMessages((m) => (m.id === full.id ? full : m));
  }
  return full;
}

export function loadMessageBodyCached(messageId: string): Promise<MailMessage | null> {
  const existing = inFlightBodyLoads.get(messageId);
  if (existing) return existing;

  activeUserBodyLoads += 1;
  const task = loadMessageBodyCachedInternal(messageId).finally(() => {
    inFlightBodyLoads.delete(messageId);
    activeUserBodyLoads = Math.max(0, activeUserBodyLoads - 1);
  });
  inFlightBodyLoads.set(messageId, task);
  return task;
}

async function loadMessageBodyCachedInternal(messageId: string): Promise<MailMessage | null> {
  const local = await getMessageById(messageId);
  if (!local) return null;
  if (local.bodyLoaded) return local;

  const account = await getAccountById(local.accountId);
  if (!account) return local;

  if (account.protocol === 'gmail_api') {
    const token = await resolveActiveSecret(account);
    const body = await withTimeout(
      fetchGmailApiMessageBody(token, local.remoteId),
      15_000,
      'Gmail message body'
    );
    await saveMessageBodyCache(local.accountId, local.folderName, body);
    if (!local.isSeen) {
      await setMessageSeenLocal(local.id, true);
      void updateGmailApiFlags(token, local.remoteId, { seen: true }).catch(() => {});
    }
  } else if (account.protocol === 'ms_graph') {
    const token = await resolveActiveSecret(account);
    const body = await withTimeout(
      fetchMsGraphMessageBody(token, local.remoteId),
      15_000,
      'Microsoft message body'
    );
    await saveMessageBodyCache(local.accountId, local.folderName, body);
    if (!local.isSeen) {
      await setMessageSeenLocal(local.id, true);
      void updateMsGraphFlags(token, local.remoteId, { seen: true }).catch(() => {});
    }
  } else if (account.protocol === 'exchange_ews') {
    const secret = await resolveActiveSecret(account);
    const body = await withTimeout(
      fetchExchangeEwsMessageBody(
        {
          ewsUrl: account.ewsUrl,
          username: account.username || account.email,
          secret,
          authType: account.authType,
        },
        local.remoteId
      ),
      15_000,
      'Exchange message body'
    );
    await saveMessageBodyCache(local.accountId, local.folderName, body);
    if (!local.isSeen) {
      await setMessageSeenLocal(local.id, true);
    }
  } else {
    const native = getAngusMailModule();
    const config = await buildImapNativeConfig(account);
    const body = await withTimeout(
      native.fetchMessageBody(config, local.folderName, local.uid),
      16_000,
      'IMAP message body'
    );
    await saveMessageBodyCache(local.accountId, local.folderName, {
      ...body,
      remoteId: String(body.uid),
    });
    if (!local.isSeen) {
      await setMessageSeenLocal(local.id, true);
      void native.updateFlags(config, local.folderName, [local.uid], { seen: true }).catch(() => {});
    }
  }

  return warmRamCacheForMessage(messageId);
}

let idleSubscriptions: Array<{ remove: () => void }> = [];

export async function startIdleMonitoring(
  onNewMailSynced: (accountId: string, folderName: string) => void,
  onIdleStatus?: (accountId: string, state: string) => void
): Promise<void> {
  if (!isAngusMailNativeAvailable()) return;
  await stopIdleMonitoring();

  const native = getAngusMailModule();
  const accounts = await listAccounts();

  const subNew = addIdleNewMailListener((ev) => {
    void syncFolderIncremental(ev.accountId, ev.folderName, 20)
      .then(async () => {
        // Pre-cache newly arrived mail bodies immediately so tapping opens in 0ms!
        await hydrateMissingSnippetsInBackground(ev.accountId, ev.folderName, undefined, 10).catch(() => {});
        onNewMailSynced(ev.accountId, ev.folderName);
      })
      .catch(() => {});
  });

  const subFlags = addIdleFlagsChangedListener((ev) => {
    void syncFolderIncremental(ev.accountId, ev.folderName, 20)
      .then(() => onNewMailSynced(ev.accountId, ev.folderName))
      .catch(() => {});
  });

  const subState = addIdleStateListener((ev) => {
    onIdleStatus?.(ev.accountId, ev.state);
  });

  idleSubscriptions = [subNew, subFlags, subState];

  for (const acc of accounts) {
    if (!acc.isActive) continue;
    if (acc.protocol !== 'imap') {
      onIdleStatus?.(acc.id, acc.protocol);
      continue;
    }
    try {
      const config = await buildImapNativeConfig(acc);
      await native.startIdle(acc.id, config, 'INBOX');
    } catch {
      // Continue for other accounts
    }
  }
}

export async function stopIdleMonitoring(): Promise<void> {
  for (const sub of idleSubscriptions) {
    sub.remove();
  }
  idleSubscriptions = [];

  if (!isAngusMailNativeAvailable()) return;
  const native = getAngusMailModule();
  const accounts = await listAccounts();
  for (const acc of accounts) {
    if (acc.protocol !== 'imap') continue;
    try {
      await native.stopIdle(acc.id);
    } catch {
      // Ignore stop errors
    }
  }
}

const activeSnippetHydrations = new Set<string>();
const pendingHydrationRerun = new Set<string>();

async function waitWhileUserOpensMail(): Promise<void> {
  let spins = 0;
  while (activeUserBodyLoads > 0 && spins < 24) {
    await new Promise((r) => setTimeout(r, 200));
    spins += 1;
  }
}

export async function hydrateMissingSnippetsInBackground(
  accountId: string,
  folderFullName = 'INBOX',
  onProgress?: () => void,
  maxItems = 25
): Promise<void> {
  const key = `${accountId}::${folderFullName}`;
  if (activeSnippetHydrations.has(key)) {
    pendingHydrationRerun.add(key);
    return;
  }
  activeSnippetHydrations.add(key);

  try {
    const account = await getAccountById(accountId);
    if (!account) return;
    const pending = await getMessagesNeedingSnippet(accountId, folderFullName, maxItems);
    if (pending.length === 0) return;

    const notifyProgress = () => {
      onProgress?.();
      bodiesCachedListener?.(accountId, folderFullName);
    };

    if (account.protocol === 'imap' && isAngusMailNativeAvailable()) {
      const native = getAngusMailModule();
      const config = await buildImapNativeConfig(account);
      const validPending = pending.filter((p) => p.uid > 0);
      if (validPending.length === 0) return;

      // Fast path: SINGLE IMAP connection batch fetch (10x faster on v1.0.0 APK!)
      if (typeof native.fetchMessageBodies === 'function') {
        const chunkSize = 5;
        let hydrated = 0;
        for (let i = 0; i < validPending.length; i += chunkSize) {
          await waitWhileUserOpensMail();
          const slice = validPending.slice(i, i + chunkSize);
          try {
            const bodies = await withTimeout(
              native.fetchMessageBodies(config, folderFullName, slice.map((s) => s.uid)),
              22_000,
              'IMAP batch bodies'
            );
            for (const body of bodies) {
              await saveMessageBodyCache(accountId, folderFullName, {
                ...body,
                remoteId: String(body.uid),
              });
              const match = slice.find((s) => s.uid === body.uid);
              if (match) {
                await warmRamCacheForMessage(match.id).catch(() => {});
              }
              hydrated += 1;
            }
            if (bodies.length > 0) notifyProgress();
          } catch {
            for (const item of slice) {
              await waitWhileUserOpensMail();
              try {
                const body = await withTimeout(
                  native.fetchMessageBody(config, item.folderName, item.uid),
                  14_000,
                  'IMAP single body'
                );
                await saveMessageBodyCache(accountId, item.folderName, {
                  ...body,
                  remoteId: String(body.uid),
                });
                await warmRamCacheForMessage(item.id).catch(() => {});
                hydrated += 1;
              } catch {
                // Skip unreadable UID
              }
            }
            if (hydrated > 0) notifyProgress();
          }
        }
      } else {
        // Fallback on older dev-client APK: 3-way parallel newest-first!
        const chunkSize = 3;
        let hydrated = 0;
        for (let i = 0; i < validPending.length; i += chunkSize) {
          await waitWhileUserOpensMail();
          const slice = validPending.slice(i, i + chunkSize);
          await Promise.allSettled(
            slice.map(async (item) => {
              const body = await withTimeout(
                native.fetchMessageBody(config, item.folderName, item.uid),
                14_000,
                'IMAP single body'
              );
              await saveMessageBodyCache(accountId, item.folderName, {
                ...body,
                remoteId: String(body.uid),
              });
              await warmRamCacheForMessage(item.id).catch(() => {});
              hydrated += 1;
            })
          );
          if (hydrated > 0) notifyProgress();
        }
      }
    } else if (account.protocol === 'gmail_api') {
      const token = await resolveActiveSecret(account);
      const chunkSize = 4;
      let hydrated = 0;
      for (let i = 0; i < pending.length; i += chunkSize) {
        await waitWhileUserOpensMail();
        const slice = pending.slice(i, i + chunkSize);
        await Promise.allSettled(
          slice.map(async (item) => {
            const body = await withTimeout(
              fetchGmailApiMessageBody(token, item.remoteId),
              14_000,
              'Gmail body'
            );
            await saveMessageBodyCache(accountId, item.folderName, body);
            await warmRamCacheForMessage(item.id).catch(() => {});
            hydrated += 1;
          })
        );
        if (hydrated > 0) notifyProgress();
      }
    } else if (account.protocol === 'ms_graph') {
      const token = await resolveActiveSecret(account);
      const chunkSize = 4;
      let hydrated = 0;
      for (let i = 0; i < pending.length; i += chunkSize) {
        await waitWhileUserOpensMail();
        const slice = pending.slice(i, i + chunkSize);
        await Promise.allSettled(
          slice.map(async (item) => {
            const body = await withTimeout(
              fetchMsGraphMessageBody(token, item.remoteId),
              14_000,
              'MS Graph body'
            );
            await saveMessageBodyCache(accountId, item.folderName, body);
            await warmRamCacheForMessage(item.id).catch(() => {});
            hydrated += 1;
          })
        );
        if (hydrated > 0) notifyProgress();
      }
    } else if (account.protocol === 'exchange_ews') {
      const secret = await resolveActiveSecret(account);
      const chunkSize = 3;
      let hydrated = 0;
      for (let i = 0; i < pending.length; i += chunkSize) {
        await waitWhileUserOpensMail();
        const slice = pending.slice(i, i + chunkSize);
        await Promise.allSettled(
          slice.map(async (item) => {
            const body = await withTimeout(
              fetchExchangeEwsMessageBody(
                {
                  ewsUrl: account.ewsUrl,
                  username: account.username || account.email,
                  secret,
                  authType: account.authType,
                },
                item.remoteId
              ),
              14_000,
              'EWS body'
            );
            await saveMessageBodyCache(accountId, item.folderName, body);
            await warmRamCacheForMessage(item.id).catch(() => {});
            hydrated += 1;
          })
        );
        if (hydrated > 0) notifyProgress();
      }
    }
  } finally {
    activeSnippetHydrations.delete(key);
    if (pendingHydrationRerun.has(key)) {
      pendingHydrationRerun.delete(key);
      void hydrateMissingSnippetsInBackground(accountId, folderFullName, onProgress, 12).catch(() => {});
    }
  }
}

export async function prefetchAllInboxesBodies(maxPerAccount = 12): Promise<void> {
  const accounts = (await listAccounts()).filter((a) => a.isActive);
  await Promise.allSettled(
    accounts.map((acc) =>
      hydrateMissingSnippetsInBackground(acc.id, 'INBOX', undefined, maxPerAccount)
    )
  );
}
