import { reformatUpdatedLabel, useTimeFormat } from '../utils/timeFormat';
import React, { type ComponentRef, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  useWindowDimensions,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  LinearTransition,
  interpolate,
  interpolateColor,
  useAnimatedKeyboard,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  Easing,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dismissOtpHyperIsland, LiquidGlassBackdrop, showOtpHyperIsland } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import {
  DEFAULT_INBOX_FILTERS,
  FiltersSheetModal,
  summarizeActiveFilters,
  type InboxFilterState,
} from '../components/FiltersSheetModal';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { GlassDialog, GlassInput, GlassTabBar, GlassTabs, toast } from '../components/liquid-glass';
import { LiquidMorphMenu } from '../components/LiquidMorphMenu';
import { MessagePeekModal } from '../components/MessagePeekModal';
import { PrioritySummaryCard, type PrioritySummaryRow } from '../components/PrioritySummaryCard';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { SmoothSegmentedControl } from '../components/SmoothSegmentedControl';
import {
  getAiApiKey,
  loadAiSummaryCache,
  loadAiSummaryConfig,
  subscribeAiSettingsChanged,
  summarizeUnreadMessagesBatch,
  type CachedMailSummary,
} from '../services/aiSummaryService';
import {
  detectOtpsForMessagesBatch,
  getCachedOtpSnapshot,
  type OtpRecord,
} from '../services/otpDetectionService';
import { SfMailIcon, type SfMailIconName } from '../components/SfMailIcons';
import { ContactCardSheetModal, type ContactCardTarget } from '../components/ContactCardSheetModal';
import { SwipeableMailRow } from '../components/SwipeableMailRow';
import { queryMessages } from '../db/database';
import { listAttachmentPreviewsForMessages, type InboxAttachmentChip } from '../db/phase4Db';
import {
  buildFilterCacheKey,
  getCachedFolderBuckets,
  setCachedFolderMessages,
  type CategoryBuckets,
} from '../services/mailMemoryCache';
import { hydrateMissingSnippetsInBackground } from '../services/syncEngine';
import { useShallow } from 'zustand/react/shallow';
import { useMailStore } from '../store/mailStore';
import { computeMailLayoutMetrics } from '../theme/layoutMetrics';
import { getGlassSearchInk } from '../theme/glassPreset';
import { APPLE_CATEGORY_COLORS, SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { ComposeMode, MailCategory, MailMessage } from '../types/mail';
import { SYNC_WINDOW_OPTIONS, type InboxViewModeOption, type PreviewLinesOption, type SwipeActionType, type SyncWindowDaysOption } from '../types/settings';
import { getAccountMailboxTitle } from '../utils/accountDisplay';
import { formatSenderDisplayName } from '../utils/mailTextFormat';

const APPLE_CATEGORIES: Array<{
  id: MailCategory;
  label: string;
  icon: SfMailIconName;
  expandedWidth: number;
}> = [
  { id: 'primary', label: 'Primary', icon: 'person', expandedWidth: 108 },
  { id: 'transactions', label: 'Transactions', icon: 'cart', expandedWidth: 138 },
  { id: 'updates', label: 'Updates', icon: 'chatbubble-ellipses', expandedWidth: 112 },
  { id: 'promotions', label: 'Promotions', icon: 'megaphone', expandedWidth: 130 },
];

const CAT_SPRING = { damping: 33, stiffness: 380, mass: 0.68 } as const;

const AnimatedCategoryPill: React.FC<{
  label: string;
  icon: SfMailIconName;
  active: boolean;
  activeBg: string;
  inactiveBg: string;
  activeFg: string;
  inactiveFg: string;
  expandedWidth: number;
  onPress: () => void;
}> = React.memo(
  ({
    label,
    icon,
    active,
    activeBg,
    inactiveBg,
    activeFg,
    inactiveFg,
    expandedWidth,
    onPress,
  }) => {
    const progress = useSharedValue(active ? 1 : 0);

    useEffect(() => {
      progress.value = withSpring(active ? 1 : 0, CAT_SPRING);
    }, [active, progress]);

    const pillAnimStyle = useAnimatedStyle(() => ({
      width: interpolate(progress.value, [0, 1], [50, expandedWidth], Extrapolation.CLAMP),
      backgroundColor: interpolateColor(progress.value, [0, 1], [inactiveBg, activeBg]),
    }));

    const labelAnimStyle = useAnimatedStyle(() => ({
      opacity: interpolate(progress.value, [0.35, 0.95], [0, 1], Extrapolation.CLAMP),
      maxWidth: interpolate(progress.value, [0, 1], [0, expandedWidth - 40], Extrapolation.CLAMP),
      marginLeft: interpolate(progress.value, [0, 1], [0, 6], Extrapolation.CLAMP),
    }));

    return (
      <Pressable onPress={onPress}>
        <Animated.View style={[styles.catPillAnimated, pillAnimStyle]}>
          <SfMailIcon name={icon} size={18} color={active ? activeFg : inactiveFg} />
          <Animated.View style={[styles.catLabelClip, labelAnimStyle]}>
            <Text
              numberOfLines={1}
              style={[
                styles.catActiveLabel,
                { color: activeFg, fontFamily: SF_FONT.semibold },
              ]}
            >
              {label}
            </Text>
          </Animated.View>
        </Animated.View>
      </Pressable>
    );
  }
);

function computeRemindPreset(preset: '1h' | 'tonight' | 'tomorrow' | 'next_week'): number {
  const now = new Date();
  if (preset === '1h') return now.getTime() + 60 * 60 * 1000;
  if (preset === 'tonight') {
    const d = new Date(now);
    d.setHours(21, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (preset === 'tomorrow') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d.getTime();
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 7);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

interface Props {
  theme: MailThemeTokens;
  swipeRightAction: SwipeActionType;
  swipeLeftAction: SwipeActionType;
  inboxViewMode: InboxViewModeOption;
  previewLines: PreviewLinesOption;
  showToCcLabels: boolean;
  showContactPhotosSetting: boolean;
  showInboxAttachmentChips?: boolean;
  askBeforeDeleting: boolean;
  organizeByThread: boolean;
  syncWindowDays: SyncWindowDaysOption;
  onChangeSyncWindow: (days: SyncWindowDaysOption) => void;
  undoRemainingSec: number;
  hasMinimizedDrafts: boolean;
  onCancelUndoSend: () => void;
  onBackToMailboxes: () => void;
  onOpenMessage: (messageId: string, orderedIds: string[]) => void;
  onReplyMessage?: (msg: MailMessage, mode: ComposeMode) => void;
  onComposePress: (toEmail?: string) => void;
  onOpenSettings: (accountId?: string | null, route?: 'root' | 'account_detail' | 'ai_summaries') => void;
  onToggleTheme: () => void;
  appVersion?: string;
  updateAvailableVersion?: string | null;
  checkingUpdate?: boolean;
  onCheckUpdates?: () => void;
}

export const InboxScreen: React.FC<Props> = ({
  theme,
  swipeRightAction,
  swipeLeftAction,
  inboxViewMode,
  previewLines,
  showToCcLabels,
  showContactPhotosSetting,
  showInboxAttachmentChips = false,
  askBeforeDeleting,
  organizeByThread,
  syncWindowDays,
  onChangeSyncWindow,
  undoRemainingSec,
  hasMinimizedDrafts,
  onCancelUndoSend,
  onBackToMailboxes,
  onOpenMessage,
  onReplyMessage,
  onComposePress,
  onOpenSettings,
  onToggleTheme,
  appVersion = '1.0.0',
  updateAvailableVersion = null,
  checkingUpdate = false,
  onCheckUpdates,
}) => {
  const insets = useSafeAreaInsets();
  const timeFormat = useTimeFormat();
  const winDims = useWindowDimensions();
  const metrics = useMemo(
    () => computeMailLayoutMetrics(winDims.width, winDims.height, insets, hasMinimizedDrafts),
    [winDims.width, winDims.height, insets, hasMinimizedDrafts]
  );
  const catScrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrollY = useSharedValue(0);
  const animatedKeyboard = useAnimatedKeyboard({
    isStatusBarTranslucentAndroid: true,
    isNavigationBarTranslucentAndroid: true,
  });
  const fallbackKbHeightSV = useSharedValue(0);
  const rootHeightSV = useSharedValue(winDims.height);
  const searchMorph = useSharedValue(0);
  const listSlideX = useSharedValue(0);
  const pullOffsetY = useSharedValue(0);
  const listOpacity = useSharedValue(1);
  const hydratedMsgIdsRef = useRef<Set<string>>(new Set());

  const [editMode, setEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchOpen, setSearchOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [pendingDeleteMsgs, setPendingDeleteMsgs] = useState<MailMessage[] | null>(null);
  const [vipNotice, setVipNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [showViewPopover, setShowViewPopover] = useState(false);
  const [showSyncWindowPopover, setShowSyncWindowPopover] = useState(false);
  const [showFiltersSheet, setShowFiltersSheet] = useState(false);
  const [filterOn, setFilterOn] = useState(false);
  const [filterState, setFilterState] = useState<InboxFilterState>({
    ...DEFAULT_INBOX_FILTERS,
    unread: true,
  });
  const [openSwipeRowId, setOpenSwipeRowId] = useState<string | null>(null);
  const [remindTargetMsg, setRemindTargetMsg] = useState<MailMessage | null>(null);
  const [peekMessage, setPeekMessage] = useState<MailMessage | null>(null);
  const [contactCardTarget, setContactCardTarget] = useState<ContactCardTarget | null>(null);
  const [folderBuckets, setFolderBuckets] = useState<CategoryBuckets | null>(null);
  const [instantCat, setInstantCat] = useState<MailCategory | 'all'>('all');
  const [renderedCat, setRenderedCat] = useState<MailCategory | 'all'>('all');
  const [aiSummaries, setAiSummaries] = useState<Record<string, CachedMailSummary>>({});
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiMaxItems, setAiMaxItems] = useState(4);
  const [aiHasKey, setAiHasKey] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const lastIslandOtpRef = useRef<string | null>(null);
  const [otpByMsgId, setOtpByMsgId] = useState<Record<string, OtpRecord>>(() =>
    getCachedOtpSnapshot()
  );
  const [attChipsByMsgId, setAttChipsByMsgId] = useState<Record<string, InboxAttachmentChip[]>>({});

  const {
    accounts,
    activeFilter,
    activeCategory,
    messages,
    vipEmails,
    foldersByAccount,
    searchQuery,
    searchTokens,
    searchResults,
    isSyncing,
    loadingFolder,
    lastSyncLabel,
    syncError,
    refreshLocalState,
    setActiveCategory,
    triggerSync,
    runSearch,
    clearSearch,
    markSeen,
    setFlag,
    archiveMessages,
    trashMessages,
    moveMessagesTo,
    snoozeMessage,
    categorizeSender,
    toggleMuteThread,
    toggleWatchThread,
    toggleVipSender,
    blockSender,
  } = useMailStore(
    useShallow((s) => ({
      accounts: s.accounts,
      activeFilter: s.activeFilter,
      activeCategory: s.activeCategory,
      messages: s.messages,
      vipEmails: s.vipEmails,
      foldersByAccount: s.foldersByAccount,
      searchQuery: s.searchQuery,
      searchTokens: s.searchTokens,
      searchResults: s.searchResults,
      isSyncing: s.isSyncing,
      loadingFolder: s.loadingFolder,
      lastSyncLabel: s.lastSyncLabel,
      syncError: s.syncError,
      refreshLocalState: s.refreshLocalState,
      setActiveCategory: s.setActiveCategory,
      triggerSync: s.triggerSync,
      runSearch: s.runSearch,
      clearSearch: s.clearSearch,
      markSeen: s.markSeen,
      setFlag: s.setFlag,
      archiveMessages: s.archiveMessages,
      trashMessages: s.trashMessages,
      moveMessagesTo: s.moveMessagesTo,
      snoozeMessage: s.snoozeMessage,
      categorizeSender: s.categorizeSender,
      toggleMuteThread: s.toggleMuteThread,
      toggleWatchThread: s.toggleWatchThread,
      toggleVipSender: s.toggleVipSender,
      blockSender: s.blockSender,
    }))
  );

  useEffect(() => {
    searchMorph.value = withSpring(searchOpen ? 1 : 0, {
      damping: 24,
      stiffness: 420,
      mass: 0.75,
    });
  }, [searchOpen, searchMorph]);

  // Pre-bucketed RAM cache key for O(1) 0ms category & folder switching!
  const filterCacheKey = buildFilterCacheKey(activeFilter, organizeByThread);

  // Frame-0 hydrate from RAM cache if available, otherwise clear stale folder immediately
  useEffect(() => {
    setFolderBuckets(getCachedFolderBuckets(filterCacheKey));
  }, [filterCacheKey]);

  useEffect(() => {
    const ramHit = getCachedFolderBuckets(filterCacheKey);
    if (ramHit && organizeByThread) {
      setFolderBuckets(ramHit);
      return;
    }
    let active = true;
    void queryMessages(activeFilter, { category: 'all', limit: 250, organizeByThread })
      .then((allRows) => {
        const buckets = setCachedFolderMessages(filterCacheKey, allRows);
        if (active) setFolderBuckets(buckets);
      })
      .catch(() => {
        if (active) setFolderBuckets(getCachedFolderBuckets(filterCacheKey));
      });
    return () => {
      active = false;
    };
  }, [filterCacheKey, organizeByThread]);

  // Keep RAM buckets synced with optimistic triage mutations from store (<1ms!)
  useEffect(() => {
    const hit = getCachedFolderBuckets(filterCacheKey);
    if (hit) {
      setFolderBuckets(hit);
    }
  }, [messages, filterCacheKey]);

  const searchBarAnimStyle = useAnimatedStyle(() => {
    const liveKb = Math.max(animatedKeyboard.height.value, fallbackKbHeightSV.value);
    // Avoid double-lifting on Android when `adjustResize` already shrank our root container!
    const shrunk = Math.max(0, winDims.height - rootHeightSV.value);
    const extraKb = liveKb > 0 ? Math.max(0, liveKb - shrunk) : 0;
    const restingBottom = hasMinimizedDrafts ? 12 : Math.max(insets.bottom, 10) + 12;
    return {
      bottom: liveKb > 0 ? extraKb + 12 : restingBottom,
      opacity: interpolate(searchMorph.value, [0, 1], [0.4, 1], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(searchMorph.value, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
      ],
    };
  }, [insets.bottom, winDims.height, hasMinimizedDrafts]);

  const searchBottomScrimStyle = useAnimatedStyle(() => {
    const liveKb = Math.max(animatedKeyboard.height.value, fallbackKbHeightSV.value);
    const shrunk = Math.max(0, winDims.height - rootHeightSV.value);
    const extraKb = liveKb > 0 ? Math.max(0, liveKb - shrunk) : 0;
    return {
      bottom: liveKb > 0 ? extraKb : 0,
    };
  }, [winDims.height]);



  const [manualRefreshing, setManualRefreshing] = useState(false);
  const handleManualRefresh = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setManualRefreshing(true);
    setTimeout(() => setManualRefreshing(false), 120);
    void triggerSync();
  }, [triggerSync]);

  const listTransitionStyle = useAnimatedStyle(() => ({
    opacity: listOpacity.value,
    transform: [{ translateX: listSlideX.value }],
  }));

  // Track keyboard height cleanly for bottom-floating iOS 26 Search pill (`077`)
  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEv, (e) => {
      const fromCoord =
        typeof e.endCoordinates?.screenY === 'number' && e.endCoordinates.screenY > 0
          ? Math.max(0, winDims.height - e.endCoordinates.screenY)
          : 0;
      const reported = e.endCoordinates?.height ?? 0;
      // On Android edge-to-edge, add gesture-bar safety if `reported` excludes nav inset
      const effectiveH = Math.max(reported, fromCoord);
      fallbackKbHeightSV.value = effectiveH;
      setKeyboardHeight(effectiveH);
    });
    const subHide = Keyboard.addListener(hideEv, () => {
      fallbackKbHeightSV.value = 0;
      setKeyboardHeight(0);
    });
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  useEffect(() => {
    const sourceList = folderBuckets?.all ?? messages;
    if (sourceList.length === 0) return;

    // Track individual unloaded message IDs (NEVER permanently skip a folder when new mails arrive!)
    const targets: Array<{ accId: string; folderName: string; key: string }> = [];
    const seen = new Set<string>();
    const newMsgIds: string[] = [];
    for (const m of sourceList.slice(0, 25)) {
      if (m.bodyLoaded && m.snippet) continue;
      if (hydratedMsgIdsRef.current.has(m.id)) continue;
      newMsgIds.push(m.id);
      const key = `${m.accountId}::${m.folderName}`;
      if (!seen.has(key)) {
        seen.add(key);
        targets.push({ accId: m.accountId, folderName: m.folderName, key });
      }
    }
    if (targets.length === 0) return;

    for (const mid of newMsgIds) {
      hydratedMsgIdsRef.current.add(mid);
    }
    if (hydratedMsgIdsRef.current.size > 300) {
      hydratedMsgIdsRef.current.clear();
    }

    const timer = setTimeout(() => {
      void Promise.allSettled(
        targets.map((t) => hydrateMissingSnippetsInBackground(t.accId, t.folderName, undefined, 16))
      ).then(() => {
        void refreshLocalState();
        void queryMessages(activeFilter, { category: 'all', limit: 250, organizeByThread })
          .then((fresh) => setFolderBuckets(setCachedFolderMessages(filterCacheKey, fresh)))
          .catch(() => {});
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [activeFilter, filterCacheKey, folderBuckets, messages, organizeByThread, refreshLocalState]);

  const vipSet = useMemo(() => new Set(vipEmails), [vipEmails]);
  const accountEmailSet = useMemo(
    () => new Set(accounts.map((a) => a.email.toLowerCase())),
    [accounts]
  );

  const hasSearchQuery =
    searchQuery.trim().length > 0 ||
    searchTokens.unreadOnly ||
    searchTokens.flaggedOnly ||
    searchTokens.hasAttachments;

  const isInboxLike =
    activeFilter.kind === 'smart'
      ? activeFilter.smartId === 'all_inboxes'
      : activeFilter.folderFullName.toUpperCase() === 'INBOX';

  const categoryBaseMessages = useMemo(() => {
    if (!isInboxLike || inboxViewMode === 'list' || !folderBuckets) {
      return messages;
    }
    return folderBuckets[renderedCat] ?? folderBuckets.all;
  }, [isInboxLike, inboxViewMode, folderBuckets, messages, renderedCat]);

  const displayedMessages = useMemo(() => {
    // In Search mode, NEVER apply inbox unread filter — show search results or empty suggestions
    if (searchOpen) {
      return hasSearchQuery ? searchResults : [];
    }
    if (!filterOn) return categoryBaseMessages;

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    return categoryBaseMessages.filter((m) => {
      if (filterState.unread && m.isSeen) return false;
      if (filterState.flagged && !m.isFlagged) return false;
      if (filterState.attachmentsOnly && !m.hasAttachments) return false;
      if (filterState.vipOnly && !vipSet.has(m.fromEmail.toLowerCase())) return false;
      if (filterState.todayOnly && m.receivedAt < todayMs) return false;
      if (
        filterState.toMe &&
        !m.toList.some((p) => accountEmailSet.has(p.email.toLowerCase()))
      ) {
        return false;
      }
      if (
        filterState.ccMe &&
        !m.ccList.some((p) => accountEmailSet.has(p.email.toLowerCase()))
      ) {
        return false;
      }
      return true;
    });
  }, [searchOpen, hasSearchQuery, searchResults, categoryBaseMessages, filterOn, filterState, vipSet, accountEmailSet]);

  const attCandidateKey = useMemo(
    () =>
      showInboxAttachmentChips
        ? displayedMessages
            .filter((m) => m.hasAttachments)
            .slice(0, 45)
            .map((m) => m.id)
            .join('|')
        : '',
    [showInboxAttachmentChips, displayedMessages]
  );

  useEffect(() => {
    if (!showInboxAttachmentChips || !attCandidateKey) {
      setAttChipsByMsgId({});
      return;
    }
    let active = true;
    const ids = attCandidateKey.split('|').filter(Boolean);
    void listAttachmentPreviewsForMessages(ids)
      .then((map) => {
        if (active) setAttChipsByMsgId(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showInboxAttachmentChips, attCandidateKey]);

  const orderedVisibleIds = useMemo(
    () => displayedMessages.map((m) => m.id),
    [displayedMessages]
  );

  const displayTitle =
    activeFilter.title.toUpperCase() === 'INBOX' ? 'Inbox' : activeFilter.title;

  const accountSubtitle = useMemo(() => {
    if (isSyncing) return 'Checking for Mail...';
    return reformatUpdatedLabel(lastSyncLabel, timeFormat);
  }, [isSyncing, lastSyncLabel, timeFormat]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      scrollY.value = ev.contentOffset.y;
    },
  });

  const compactHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [18, 44], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [18, 44], [4, 0], Extrapolation.CLAMP) },
    ],
  }));

  const largeTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 44], [1, 0], Extrapolation.CLAMP),
  }));

  const orderedVisibleIdsRef = useRef<string[]>([]);
  orderedVisibleIdsRef.current = orderedVisibleIds;

  const executeSwipeAction = useCallback(
    (item: MailMessage, action: SwipeActionType) => {
      switch (action) {
        case 'toggle_seen':
          void markSeen([item], !item.isSeen);
          break;
        case 'flag':
          void setFlag([item], !item.isFlagged, item.flagColor);
          break;
        case 'archive':
          void archiveMessages([item]);
          toast('Archived', {
            description: item.subject || item.fromName || 'Conversation archived',
            action: {
              label: 'Undo',
              onAction: () => {
                void moveMessagesTo([item], 'INBOX');
                toast.info('Restored to Inbox');
              },
            },
          });
          break;
        case 'trash':
          if (askBeforeDeleting) {
            setPendingDeleteMsgs([item]);
          } else {
            void trashMessages([item]);
            toast('Moved to Trash', {
              description: item.subject || item.fromName || 'Conversation trashed',
              action: {
                label: 'Undo',
                onAction: () => {
                  void moveMessagesTo([item], 'INBOX');
                  toast.info('Restored to Inbox');
                },
              },
            });
          }
          break;
        case 'snooze':
          setRemindTargetMsg(item);
          break;
      }
    },
    [markSeen, setFlag, archiveMessages, askBeforeDeleting, trashMessages, moveMessagesTo]
  );

  const handleRowPress = useCallback(
    (item: MailMessage) => {
      if (editMode) {
        void Haptics.selectionAsync();
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(item.id)) next.delete(item.id);
          else next.add(item.id);
          return next;
        });
      } else {
        onOpenMessage(item.id, orderedVisibleIdsRef.current);
      }
    },
    [editMode, onOpenMessage]
  );

  const handleRowLongPress = useCallback(
    (item: MailMessage) => {
      if (!editMode) setPeekMessage(item);
    },
    [editMode]
  );

  const handleRowToggleSeen = useCallback(
    (item: MailMessage) => executeSwipeAction(item, swipeRightAction),
    [executeSwipeAction, swipeRightAction]
  );

  const handleRowRemind = useCallback((item: MailMessage) => {
    setRemindTargetMsg(item);
  }, []);

  const handleRowToggleFlag = useCallback(
    (item: MailMessage) => {
      void setFlag([item], !item.isFlagged, item.flagColor);
    },
    [setFlag]
  );

  const handleRowArchive = useCallback(
    (item: MailMessage) => {
      void archiveMessages([item]);
      toast('Archived', {
        description: item.subject || item.fromName || 'Conversation archived',
        action: {
          label: 'Undo',
          onAction: () => {
            void moveMessagesTo([item], 'INBOX');
            toast.info('Restored to Inbox');
          },
        },
      });
    },
    [archiveMessages, moveMessagesTo]
  );

  const handleRowTrash = useCallback(
    (item: MailMessage) => executeSwipeAction(item, swipeLeftAction),
    [executeSwipeAction, swipeLeftAction]
  );

  const handleRowMore = useCallback((item: MailMessage) => {
    setPeekMessage(item);
  }, []);

  const handleRowAvatarPress = useCallback((m: MailMessage) => {
    setContactCardTarget({
      name: formatSenderDisplayName(m.fromName, m.fromEmail),
      email: m.fromEmail,
    });
  }, []);

  const handleTapCategory = (catId: MailCategory | 'all') => {
    void Haptics.selectionAsync();
    const nextCat = catId !== 'all' && instantCat === catId ? 'all' : catId;
    if (nextCat === instantCat) return;

    const order: Array<MailCategory | 'all'> = ['all', 'primary', 'transactions', 'updates', 'promotions'];
    const prevIdx = order.indexOf(instantCat);
    const nextIdx = order.indexOf(nextCat);
    const slideDir = nextIdx >= prevIdx ? 1 : -1;

    // Silky iOS directional slide + fade on mail list while category pill springs on UI thread!
    listSlideX.value = slideDir * 18;
    listOpacity.value = 0.55;
    listSlideX.value = withTiming(0, { duration: 165, easing: Easing.out(Easing.cubic) });
    listOpacity.value = withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) });

    setInstantCat(nextCat);
    if (catScrollRef.current) {
      if (nextCat === 'all' || nextCat === 'primary') {
        catScrollRef.current.scrollTo({ x: 0, animated: true });
      } else if (nextCat === 'promotions') {
        catScrollRef.current.scrollToEnd({ animated: true });
      }
    }
    setRenderedCat(nextCat);
    if (!folderBuckets) {
      void setActiveCategory(nextCat);
    }
  };



  const toggleSelectRow = (id: string) => {
    void Haptics.selectionAsync();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    void Haptics.selectionAsync();
    if (selectedIds.size === displayedMessages.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedMessages.map((m) => m.id)));
    }
  };

  const exitEditMode = () => {
    setEditMode(false);
    setSelectedIds(new Set());
  };

  const selectedMessageObjects = useMemo(
    () => displayedMessages.filter((m) => selectedIds.has(m.id)),
    [displayedMessages, selectedIds]
  );

  const handleBulkAction = async (kind: 'read' | 'flag' | 'archive' | 'trash') => {
    if (selectedMessageObjects.length === 0) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (kind === 'read') {
      const anyUnread = selectedMessageObjects.some((m) => !m.isSeen);
      await markSeen(selectedMessageObjects, anyUnread);
    } else if (kind === 'flag') {
      const anyUnflagged = selectedMessageObjects.some((m) => !m.isFlagged);
      await setFlag(selectedMessageObjects, anyUnflagged, 'orange');
    } else if (kind === 'archive') {
      await archiveMessages(selectedMessageObjects);
    } else if (kind === 'trash') {
      if (askBeforeDeleting) {
        setPendingDeleteMsgs(selectedMessageObjects);
        return;
      }
      await trashMessages(selectedMessageObjects);
    }
    exitEditMode();
  };

  const topHeaderHeight = metrics.topBarHeight;
  const showCategories = inboxViewMode === 'categories' && !searchOpen && isInboxLike;

  const isDark = theme.mode === 'dark';
  const glassInk = theme.textPrimary;
  const searchGlassInk = getGlassSearchInk(isDark);
  const activeFilterSummary = summarizeActiveFilters(filterState) || 'Unread';
  const activeAccountObj = useMemo(
    () =>
      activeFilter.kind === 'folder'
        ? accounts.find((a) => a.id === activeFilter.accountId) ?? null
        : null,
    [activeFilter, accounts]
  );
  const contextualSettingsLabel = useMemo(() => {
    if (!activeAccountObj) return 'Mail Settings';
    const shortName = getAccountMailboxTitle(activeAccountObj, accounts).split(' ')[0] || 'Account';
    return `${shortName} Settings`;
  }, [activeAccountObj, accounts]);
  const unreadInCurrentView = useMemo(
    () =>
      displayedMessages
        .filter((m) => !m.isSeen)
        .sort((a, b) => (b.receivedAt || 0) - (a.receivedAt || 0)),
    [displayedMessages]
  );

  const unreadSignatureKey = useMemo(
    () =>
      unreadInCurrentView
        .slice(0, 5)
        .map((m) => m.id)
        .join('|'),
    [unreadInCurrentView]
  );

  const unreadRef = useRef<MailMessage[]>(unreadInCurrentView);
  unreadRef.current = unreadInCurrentView;
  const displayedRef = useRef<MailMessage[]>(displayedMessages);
  displayedRef.current = displayedMessages;
  const vipSetRef = useRef<Set<string>>(vipSet);
  vipSetRef.current = vipSet;

  const runPrioritySummaries = useCallback(async (forceRefresh = false) => {
    const [cfg, key, cached] = await Promise.all([
      loadAiSummaryConfig(),
      getAiApiKey(),
      loadAiSummaryCache(),
    ]);
    setAiEnabled(cfg.enabled);
    setAiMaxItems(5);
    setAiHasKey(Boolean(key));
    if (Object.keys(cached).length > 0) {
      setAiSummaries(cached);
    }
    const list = unreadRef.current;
    if (!cfg.enabled || list.length === 0) return;
    setAiLoading(true);
    try {
      const res = await summarizeUnreadMessagesBatch(list, vipSetRef.current, { forceRefresh });
      setAiSummaries(res.summaries);
      setAiError(res.error ?? null);
    } finally {
      setAiLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isInboxLike || searchOpen || (instantCat !== 'all' && instantCat !== 'primary')) return;
    const t = setTimeout(() => {
      void runPrioritySummaries(false);
    }, 320);
    return () => clearTimeout(t);
  }, [isInboxLike, searchOpen, instantCat, unreadSignatureKey, runPrioritySummaries]);

  const visibleOtpKey = useMemo(
    () =>
      displayedMessages
        .slice(0, 25)
        .map((m) => `${m.id}:${m.bodyLoaded ? 1 : 0}`)
        .join('|'),
    [displayedMessages]
  );

  useEffect(() => {
    if (!isInboxLike || !visibleOtpKey) return;
    let active = true;
    const t = setTimeout(() => {
      void detectOtpsForMessagesBatch(displayedRef.current.slice(0, 25))
        .then((map) => {
          if (!active) return;
          setOtpByMsgId(map);
          const nowMs = Date.now();
          const freshUnreadOtp = displayedRef.current
            .filter((m) => !m.isSeen)
            .map((m) => ({ msg: m, rec: map[m.id] }))
            .find((x) => x.rec && x.rec.otpCode && x.rec.expiresAt > nowMs);
          if (freshUnreadOtp && freshUnreadOtp.rec) {
            const sig = `${freshUnreadOtp.msg.id}:${freshUnreadOtp.rec.otpCode}`;
            if (lastIslandOtpRef.current !== sig) {
              lastIslandOtpRef.current = sig;
              showOtpHyperIsland(
                freshUnreadOtp.msg.fromName || freshUnreadOtp.msg.fromEmail || 'My Mail',
                freshUnreadOtp.rec.otpCode,
                freshUnreadOtp.rec.expiresAt
              );
            }
          } else if (lastIslandOtpRef.current !== null) {
            lastIslandOtpRef.current = null;
            dismissOtpHyperIsland();
          }
        })
        .catch(() => {});
    }, 240);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [isInboxLike, visibleOtpKey]);

  // Live-refresh AI Summaries & OTPs the instant user saves API key or toggles settings!
  useEffect(() => {
    return subscribeAiSettingsChanged(() => {
      void runPrioritySummaries(true);
      if (displayedRef.current.length > 0) {
        void detectOtpsForMessagesBatch(displayedRef.current.slice(0, 25), { forceRecheck: true })
          .then((map) => setOtpByMsgId(map))
          .catch(() => {});
      }
    });
  }, [runPrioritySummaries]);

  const prioritySummaryRows = useMemo<PrioritySummaryRow[]>(() => {
    if (!aiEnabled || !isInboxLike || searchOpen || filterOn) return [];
    if (instantCat !== 'all' && instantCat !== 'primary') return [];
    // Strict LIFO: most recent 5 unread emails, newest first!
    const lifoLimit = Math.min(Math.max(aiMaxItems || 5, 1), 5);
    const out: PrioritySummaryRow[] = [];
    for (const msg of unreadInCurrentView) {
      const sum = aiSummaries[msg.id];
      if (!sum) continue;
      out.push({ message: msg, summary: sum });
      if (out.length >= lifoLimit) break;
    }
    return out;
  }, [aiEnabled, isInboxLike, searchOpen, filterOn, instantCat, unreadInCurrentView, aiSummaries, aiMaxItems]);
  const bottomDockOffset = metrics.dockBottomOffset;

  const listHeader = (
    <View style={styles.listHeaderWrap}>
      {!searchOpen && (
        <Animated.View style={[styles.largeTitleRow, largeTitleStyle]}>
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={[
                styles.largeTitle,
                { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
              ]}
            >
              {displayTitle}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.largeSubtitle,
                { color: theme.textSecondary, fontFamily: SF_FONT.medium },
              ]}
            >
              {accountSubtitle}
            </Text>
          </View>

          {undoRemainingSec > 0 && (
            <Animated.View entering={FadeIn.duration(180)}>
            <Pressable onPress={onCancelUndoSend} style={styles.undoInlineBtn}>
              <SfMailIcon name="arrow-undo" size={14} color={theme.accentBlue} />
              <Text
                style={[
                  styles.undoInlineText,
                  { color: theme.accentBlue, fontFamily: SF_FONT.semibold },
                ]}
              >
                Undo Send ({undoRemainingSec}s)
              </Text>
            </Pressable>
            </Animated.View>
          )}
        </Animated.View>
      )}

      {showCategories && (
        <ScrollView
          ref={catScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoryScrollBleed}
          contentContainerStyle={styles.categoryScrollContent}
        >
          <AnimatedCategoryPill
            label="All Mail"
            icon="mail"
            active={instantCat === 'all'}
            activeBg={isDark ? '#FFFFFF' : '#1C1C1E'}
            inactiveBg={isDark ? 'rgba(255,255,255,0.11)' : 'rgba(118,118,128,0.12)'}
            activeFg={isDark ? '#000000' : '#FFFFFF'}
            inactiveFg={theme.textSecondary}
            expandedWidth={108}
            onPress={() => handleTapCategory('all')}
          />

          {APPLE_CATEGORIES.map((cat) => (
            <AnimatedCategoryPill
              key={cat.id}
              label={cat.label}
              icon={cat.icon}
              active={instantCat === cat.id}
              activeBg={APPLE_CATEGORY_COLORS[cat.id]}
              inactiveBg={isDark ? 'rgba(255,255,255,0.11)' : 'rgba(118,118,128,0.12)'}
              activeFg="#FFFFFF"
              inactiveFg={theme.textSecondary}
              expandedWidth={cat.expandedWidth}
              onPress={() => handleTapCategory(cat.id)}
            />
          ))}
        </ScrollView>
      )}

      {!searchOpen && !editMode && isInboxLike && (instantCat === 'all' || instantCat === 'primary') && (
                <PrioritySummaryCard
          theme={theme}
          items={prioritySummaryRows}
          loading={aiLoading}
          hasApiKey={aiHasKey}
          aiError={aiError}
          onOpenMessage={(id) => onOpenMessage(id, orderedVisibleIdsRef.current)}
          onRefresh={() => void runPrioritySummaries(true)}
          onConfigureAi={() => onOpenSettings(null, 'ai_summaries')}
        />
      )}

      {/* Search Mode Top Scope Switcher ONLY (`All Mailboxes | Current Mailbox`, while input pill floats at BOTTOM above keyboard!) */}
      {searchOpen && (
        <Animated.View entering={FadeIn.duration(180)} style={styles.searchTopScope}>
          <GlassTabs
            value={searchTokens.scope}
            onValueChange={(scope) => void runSearch(searchQuery, { scope })}
            options={[
              { value: 'all', label: 'All Mailboxes' },
              { value: 'current', label: 'Current Mailbox' },
            ]}
            size="md"
            groupId="mail_inbox"
            isDark={isDark}
            style={{ alignSelf: 'center' }}
          />

          {hasSearchQuery && (
            <Text
              style={[
                styles.searchSectionTitle,
                { color: theme.textSecondary, fontFamily: SF_FONT.semibold },
              ]}
            >
              Top Results ({displayedMessages.length})
            </Text>
          )}
        </Animated.View>
      )}

      {syncError && (
        <Animated.View entering={FadeIn.duration(180)} style={[styles.errorBanner, { backgroundColor: 'rgba(255,69,58,0.14)' }]}>
          <SfMailIcon name="alert-circle" size={15} color={theme.destructiveRed} />
          <Text numberOfLines={2} style={[styles.errorText, { color: theme.destructiveRed }]}>
            {syncError}
          </Text>
        </Animated.View>
      )}
    </View>
  );

  const keyExtractor = useCallback((item: MailMessage) => item.id, []);

  const renderMailItem = useCallback(
    ({ item }: { item: MailMessage }) => {
      let toCcBadge: 'To' | 'Cc' | null = null;
      if (showToCcLabels) {
        if (item.toList.some((p) => accountEmailSet.has(p.email.toLowerCase()))) {
          toCcBadge = 'To';
        } else if (item.ccList.some((p) => accountEmailSet.has(p.email.toLowerCase()))) {
          toCcBadge = 'Cc';
        }
      }
      return (
                <SwipeableMailRow
          message={item}
          theme={theme}
          isVip={vipSet.has(item.fromEmail.toLowerCase())}
          showContactPhotos={showContactPhotosSetting}
          previewLines={previewLines}
          toCcBadge={toCcBadge}
          otpCode={otpByMsgId[item.id]?.otpCode ?? null}
          attachmentChips={showInboxAttachmentChips ? attChipsByMsgId[item.id] : undefined}
          swipeRightAction={swipeRightAction}
          swipeLeftAction={swipeLeftAction}
          editMode={editMode}
          selected={selectedIds.has(item.id)}
          openRowId={openSwipeRowId}
          onSwipeOpen={setOpenSwipeRowId}
          onPress={handleRowPress}
          onAvatarPress={handleRowAvatarPress}
          onLongPress={handleRowLongPress}
          onToggleSeen={handleRowToggleSeen}
          onRemindPress={handleRowRemind}
          onToggleFlag={handleRowToggleFlag}
          onArchive={handleRowArchive}
          onTrash={handleRowTrash}
          onMore={handleRowMore}
        />
      );
    },
    [
      showToCcLabels,
      accountEmailSet,
      theme,
      vipSet,
      showContactPhotosSetting,
      previewLines,
      otpByMsgId,
      showInboxAttachmentChips,
      attChipsByMsgId,
      swipeRightAction,
      swipeLeftAction,
      editMode,
      selectedIds,
      openSwipeRowId,
      handleRowPress,
      handleRowAvatarPress,
      handleRowLongPress,
      handleRowToggleSeen,
      handleRowRemind,
      handleRowToggleFlag,
      handleRowArchive,
      handleRowTrash,
      handleRowMore,
    ]
  );

  return (
    <View
      onLayout={(ev) => {
        const h = ev.nativeEvent.layout.height;
        if (h > 100) rootHeightSV.value = h;
      }}
      style={[styles.root, { backgroundColor: theme.canvas }]}
    >
      <LiquidGlassBackdrop
        groupId="mail_inbox"
        style={[styles.root, { backgroundColor: theme.canvas }]}
      >
        <Animated.View style={[styles.root, listTransitionStyle]}>
        <Animated.FlatList
          data={displayedMessages}
          keyExtractor={keyExtractor}
          onScroll={onScroll}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={manualRefreshing}
              onRefresh={handleManualRefresh}
              colors={['transparent']}
              progressBackgroundColor="transparent"
              tintColor="transparent"
              progressViewOffset={-1000}
            />
          }
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          updateCellsBatchingPeriod={32}
          keyboardShouldPersistTaps="handled"
          decelerationRate={0.998}
          overScrollMode="never"
          bounces
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            paddingTop: metrics.listPaddingTop,
            paddingBottom: searchOpen
              ? keyboardHeight + 148
              : metrics.listPaddingBottom,
          }}
          ListEmptyComponent={
            <View style={[styles.emptyWrap, searchOpen && !hasSearchQuery && { paddingTop: 28 }]}>
              {searchOpen && !hasSearchQuery ? (
                <Animated.View entering={FadeIn.duration(180)} style={styles.searchHintsWrap}>
                  <Text
                    style={[
                      styles.hintHeader,
                      { color: theme.textSecondary, fontFamily: SF_FONT.semibold },
                    ]}
                  >
                    Suggestions
                  </Text>
                  <Pressable
                    onPress={() => void runSearch('', { unreadOnly: true })}
                    style={[styles.hintRow, { borderBottomColor: theme.separator }]}
                  >
                    <SfMailIcon name="unread" size={17} color={theme.accentBlue} />
                    <Text
                      style={[
                        styles.hintText,
                        { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                      ]}
                    >
                      Unread Messages
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void runSearch('', { hasAttachments: true })}
                    style={[styles.hintRow, { borderBottomColor: theme.separator }]}
                  >
                    <SfMailIcon name="paperclip" size={17} color={theme.accentBlue} />
                    <Text
                      style={[
                        styles.hintText,
                        { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                      ]}
                    >
                      Messages with Attachments
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void runSearch('', { flaggedOnly: true })}
                    style={styles.hintRow}
                  >
                    <SfMailIcon name="flag" size={17} color={theme.flagOrange} />
                    <Text
                      style={[
                        styles.hintText,
                        { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                      ]}
                    >
                      Flagged Messages
                    </Text>
                  </Pressable>
                </Animated.View>
              ) : !searchOpen && !filterOn && (isSyncing || loadingFolder) ? (
                <View style={{ alignItems: 'center', gap: 10 }}>
                  <ActivityIndicator size="small" color={theme.accentBlue} />
                  <Text
                    style={[
                      styles.emptyTitle,
                      { color: theme.textSecondary, fontFamily: SF_FONT.medium, fontSize: 15 },
                    ]}
                  >
                    {loadingFolder ? 'Loading Mail...' : 'Checking for Mail...'}
                  </Text>
                </View>
              ) : (
                <View style={{ alignItems: 'center', gap: 10 }}>
                  <Text
                    style={[
                      styles.emptyTitle,
                      { color: theme.textSecondary, fontFamily: SF_FONT.semibold },
                    ]}
                  >
                    {searchOpen
                      ? 'No Results'
                      : filterOn
                        ? `No ${activeFilterSummary} Mail`
                        : 'No Mail'}
                  </Text>
                  {filterOn && showCategories && instantCat !== 'all' && (
                    <AppleGlassCapsule
            useNativeBackdrop={false}
                      theme={theme}
                      groupId="mail_inbox"
                      borderRadius={18}
                      interactive
                      onPress={() => handleTapCategory('all')}
                      style={{ height: 36, paddingHorizontal: 16 }}
                      contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: theme.accentBlue, fontSize: 14, fontWeight: '600', fontFamily: SF_FONT.semibold }}>
                        Check All Categories
                      </Text>
                    </AppleGlassCapsule>
                  )}
                </View>
              )}
            </View>
          }
          renderItem={renderMailItem}
        />
        </Animated.View>
      </LiquidGlassBackdrop>

      <ProgressiveEdgeScrim theme={theme} edge="top" height={metrics.topEdgeBlurHeight} surfaceColor={theme.canvas} groupId="mail_inbox" />
      {searchOpen ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { position: 'absolute', left: 0, right: 0, height: 82 },
            searchBottomScrimStyle,
          ]}
        >
          <ProgressiveEdgeScrim
            theme={theme}
            edge="bottom"
            height={82}
            surfaceColor={theme.canvas}
            groupId="mail_inbox"
          />
        </Animated.View>
      ) : (
        <ProgressiveEdgeScrim
          theme={theme}
          edge="bottom"
          height={metrics.bottomEdgeBlurHeight}
          surfaceColor={theme.canvas}
          groupId="mail_inbox"
        />
      )}

      {/* Exact iOS 26 Floating Top Bar */}
      <View
        pointerEvents="box-none"
        style={[styles.floatingTopBar, { paddingTop: metrics.topBarPaddingTop }]}
      >
        {editMode ? (
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_inbox"
            borderRadius={20}
            interactive
            onPress={toggleSelectAll}
            style={{ height: 40, paddingHorizontal: 14 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[styles.navPillText, { color: glassInk, fontFamily: SF_FONT.semibold }]}>
              {selectedIds.size === displayedMessages.length ? 'Deselect' : 'Select All'}
            </Text>
          </AppleGlassCapsule>
        ) : searchOpen ? (
          <View style={{ width: 40 }} />
        ) : (
          <AppleGlassCircleButton
            theme={theme}
            groupId="mail_inbox"
            size={40}
            onPress={onBackToMailboxes}
          >
            <SfMailIcon name="chevron-back" size={22.5} color={glassInk} />
          </AppleGlassCircleButton>
        )}

        {!searchOpen && (
          <Animated.View
            pointerEvents="none"
            style={[styles.compactCenterAbs, editMode ? styles.compactCenterAbsEdit : null, { top: metrics.topBarPaddingTop }, compactHeaderStyle]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.compactTitle,
                { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
              ]}
            >
              {editMode ? `${selectedIds.size} Selected` : displayTitle}
            </Text>
            {!editMode && (
              <Text
                numberOfLines={1}
                style={[
                  styles.compactSub,
                  { color: theme.textSecondary, fontFamily: SF_FONT.medium },
                ]}
              >
                {accountSubtitle}
              </Text>
            )}
          </Animated.View>
        )}

        <View style={styles.topRightCluster}>
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_inbox"
            borderRadius={20}
            interactive
            onPress={() => {
              if (searchOpen) {
                Keyboard.dismiss();
                fallbackKbHeightSV.value = 0;
                setKeyboardHeight(0);
                setSearchOpen(false);
                clearSearch();
              } else if (editMode) {
                exitEditMode();
              } else {
                setEditMode(true);
              }
            }}
            style={{ height: 40, paddingHorizontal: 18, minWidth: 74 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[styles.navPillText, { color: glassInk, fontFamily: SF_FONT.semibold }]}>
              {searchOpen ? 'Cancel' : editMode ? 'Done' : 'Select'}
            </Text>
          </AppleGlassCapsule>

          {/* 40px spacer reserved for the Top-Right In-Place LiquidMorphMenu */}
          {!editMode && !searchOpen && isInboxLike && (
            <View style={{ width: 40, height: 40 }} />
          )}
        </View>
      </View>

      {/* Bottom Floating Dock: Search Mode (above keyboard!) vs Edit Bulk Bar vs Standard Dock */}
      {searchOpen ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.floatingSearchBottomWrap, searchBarAnimStyle]}
        >
          <GlassTabBar<'to' | 'from' | 'subject' | 'body'>
            compact
            allowDeselect
            groupId="mail_inbox"
            isDark={isDark}
            accentColor={theme.accentBlue}
            value={searchTokens.field ?? null}
            onValueChange={(field) => void runSearch(searchQuery, { field })}
            onDeselect={() => void runSearch(searchQuery, { field: null })}
            items={[
              {
                value: 'to',
                label: 'To',
                icon: (_active, color) => <SfMailIcon name="paperplane" size={14} color={color} />,
              },
              {
                value: 'from',
                label: 'From',
                icon: (_active, color) => <SfMailIcon name="person" size={14} color={color} />,
              },
              {
                value: 'subject',
                label: 'Subject',
                icon: (_active, color) => <SfMailIcon name="doc" size={14} color={color} />,
              },
              {
                value: 'body',
                label: 'Body',
                icon: (_active, color) => <SfMailIcon name="mail" size={14} color={color} />,
              },
            ]}
          />
          <GlassInput
            size="lg"
            groupId="mail_inbox"
            isDark={isDark}
            value={searchQuery}
            onValueChange={(nextTxt) => void runSearch(nextTxt)}
            placeholder={
              searchTokens.field === 'to'
                ? 'Search To…'
                : searchTokens.field === 'from'
                  ? 'Search From…'
                  : searchTokens.field === 'subject'
                    ? 'Search Subject…'
                    : searchTokens.field === 'body'
                      ? 'Search Body…'
                      : 'Search'
            }
            placeholderTextColor={searchGlassInk}
            start={<SfMailIcon name="search" size={19} color={searchGlassInk} />}
            clearable
            autoFocus
            returnKeyType="search"
          />
        </Animated.View>
      ) : editMode ? (
        <Animated.View
          entering={FadeIn.duration(170)}
          exiting={FadeOut.duration(140)}
          pointerEvents="box-none"
          style={[styles.floatingBottomDock, { paddingBottom: bottomDockOffset }]}
        >
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_inbox"
            borderRadius={26}
            containerStyle={{ flex: 1 }}
            style={styles.bulkBar}
            contentStyle={styles.bulkBarContent}
          >
            <Pressable
              onPress={() => void handleBulkAction('read')}
              style={styles.bulkBtn}
              disabled={selectedIds.size === 0}
            >
              <Text
                style={[
                  styles.bulkActionText,
                  {
                    color: selectedIds.size > 0 ? theme.accentBlue : theme.textTertiary,
                    fontFamily: SF_FONT.semibold,
                  },
                ]}
              >
                Mark
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleBulkAction('archive')}
              style={styles.bulkBtn}
              disabled={selectedIds.size === 0}
            >
              <Text
                style={[
                  styles.bulkActionText,
                  {
                    color: selectedIds.size > 0 ? theme.accentBlue : theme.textTertiary,
                    fontFamily: SF_FONT.semibold,
                  },
                ]}
              >
                Archive
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleBulkAction('trash')}
              style={styles.bulkBtn}
              disabled={selectedIds.size === 0}
            >
              <Text
                style={[
                  styles.bulkActionText,
                  {
                    color: selectedIds.size > 0 ? theme.destructiveRed : theme.textTertiary,
                    fontFamily: SF_FONT.semibold,
                  },
                ]}
              >
                Trash
              </Text>
            </Pressable>
          </AppleGlassCapsule>
        </Animated.View>
      ) : (
        <View
          pointerEvents="box-none"
          style={[styles.floatingBottomDock, { paddingBottom: bottomDockOffset }]}
        >
          {/* Left: Authentic SF Symbol 3-Line Filter Circle */}
          <AppleGlassCircleButton
            theme={theme}
            groupId="mail_inbox"
            size={46}
            active={filterOn}
            onPress={() => {
                        setFilterOn((v) => !v);
            }}
            onLongPress={() => setShowFiltersSheet(true)}
          >
            <SfMailIcon
              name="filter"
              size={22}
              color={filterOn ? '#FFFFFF' : glassInk}
            />
          </AppleGlassCircleButton>

          {filterOn ? (
            <>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setShowFiltersSheet(true);
                }}
                style={styles.filteredByBlock}
              >
                <Text
                  style={[
                    styles.filteredByTop,
                    { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                  ]}
                >
                  Filtered by
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.filteredByVal,
                      { color: theme.accentBlue, fontFamily: SF_FONT.semibold, flexShrink: 1 },
                    ]}
                  >
                    {activeFilterSummary}
                  </Text>
                  <SfMailIcon name="chevron-down" size={13} color={theme.accentBlue} />
                </View>
              </Pressable>

              <AppleGlassCircleButton
                theme={theme}
                groupId="mail_inbox"
                size={46}
                onPress={() => setSearchOpen(true)}
              >
                <SfMailIcon name="search" size={21.5} color={glassInk} />
              </AppleGlassCircleButton>
            </>
          ) : (
            <AppleGlassCapsule
              theme={theme}
              groupId="mail_inbox"
              borderRadius={23}
              interactive
              onPress={() => setSearchOpen(true)}
              onLongPress={() => void triggerSync()}
              containerStyle={{ flex: 1 }}
              style={styles.searchDockPill}
              contentStyle={styles.searchDockContent}
            >
<SfMailIcon name="search" size={19.5} color={searchGlassInk} />
              <Text
                numberOfLines={1}
                style={[
                  styles.dockPrimary,
                  { color: searchGlassInk, fontFamily: SF_FONT.medium },
                ]}
              >
                Search
              </Text>
            </AppleGlassCapsule>
          )}

          {/* Right: Authentic SF Symbol Compose Circle */}
          <AppleGlassCircleButton
            theme={theme}
            groupId="mail_inbox"
            size={46}
            onPress={() => onComposePress()}
          >
            <SfMailIcon name="compose" size={22.5} color={glassInk} />
          </AppleGlassCircleButton>
        </View>
      )}

      {/* Ultra-Compact iOS 26/27 Liquid Morph Menu for Top-Right `•••` */}
      {!editMode && !searchOpen && isInboxLike && (
        <LiquidMorphMenu
          open={showViewPopover}
          onToggle={setShowViewPopover}
          theme={theme}
          groupId="mail_inbox"
          topOffset={metrics.topBarPaddingTop}
          rightOffset={14}
          expandedWidth={metrics.morphMenuCompactWidth}
          items={[
            ...(unreadInCurrentView.length > 0
              ? [
                  {
                    id: 'mark_all_read',
                    label: 'Mark All Read',
                    icon: 'mail-open-outline' as const,
                    onPress: () => { void markSeen(unreadInCurrentView, true); toast.success('Marked All as Read'); },
                  },
                ]
              : []),

            {
              id: 'sync_window',
              label: 'Sync',
              icon: 'sync-outline',
              onPress: () => setShowSyncWindowPopover(true),
            },
            {
              id: 'theme',
              label: isDark ? 'Light Mode' : 'Dark Mode',
              icon: isDark ? 'sunny-outline' : 'moon-outline',
              onPress: onToggleTheme,
            },
            {
              id: 'settings',
              label: contextualSettingsLabel,
              icon: 'settings-outline',
              onPress: () => onOpenSettings(activeAccountObj?.id ?? null),
            },
          ]}
        />
      )}

      {/* Clean iOS Checkmark Selector for `Sync` (`1 Month`, `3 Months`, `6 Months`, `1 Year`, `All Mail`) */}
      <IosGlassPopover
        visible={showSyncWindowPopover}
        theme={theme}
        groupId="mail_inbox"
        title="Sync Mail"
        subtitle="Select how much mail history to sync and keep cached offline."
        centered
        alignLeft
        onClose={() => setShowSyncWindowPopover(false)}
        items={SYNC_WINDOW_OPTIONS.map((opt) => ({
          id: `sync_${opt.days}`,
          label: opt.label,
          icon: syncWindowDays === opt.days ? 'checkmark' : undefined,
          primary: syncWindowDays === opt.days,
          onPress: () => onChangeSyncWindow(opt.days),
        }))}
      />

      {/* Authentic iOS 26 `Remind Me` Popover on Swipe Remind (`037`) */}
      <IosGlassPopover
        visible={remindTargetMsg !== null}
        theme={theme}
        groupId="mail_inbox"
        title="Remind Me"
        subtitle={remindTargetMsg?.subject}
        centered
        onClose={() => setRemindTargetMsg(null)}
        items={[
          {
            id: '1h',
            label: 'Remind Me in 1 Hour',
            icon: 'time-outline',
            onPress: () => {
              if (remindTargetMsg) { void snoozeMessage(remindTargetMsg, computeRemindPreset('1h')); toast.success('Reminder Set', { description: 'In 1 Hour' }); }
            },
          },
          {
            id: 'tonight',
            label: 'Remind Me Tonight (9:00 PM)',
            icon: 'moon-outline',
            onPress: () => {
              if (remindTargetMsg) { void snoozeMessage(remindTargetMsg, computeRemindPreset('tonight')); toast.success('Reminder Set', { description: 'Tonight (9:00 PM)' }); }
            },
          },
          {
            id: 'tomorrow',
            label: 'Remind Me Tomorrow (8:00 AM)',
            icon: 'sunny-outline',
            onPress: () => {
              if (remindTargetMsg) { void snoozeMessage(remindTargetMsg, computeRemindPreset('tomorrow')); toast.success('Reminder Set', { description: 'Tomorrow (8:00 AM)' }); }
            },
          },
          {
            id: 'next_week',
            label: 'Remind Me Next Week',
            icon: 'calendar-outline',
            onPress: () => {
              if (remindTargetMsg) { void snoozeMessage(remindTargetMsg, computeRemindPreset('next_week')); toast.success('Reminder Set', { description: 'Next Week' }); }
            },
          },
          ...(remindTargetMsg?.snoozedUntil
            ? [
                {
                  id: 'clear',
                  label: 'Remove Reminder',
                  destructive: true,
                  onPress: () => {
                    if (remindTargetMsg) void snoozeMessage(remindTargetMsg, null);
                  },
                },
              ]
            : []),
        ]}
      />

      <GlassDialog
        visible={pendingDeleteMsgs !== null}
        onClose={() => setPendingDeleteMsgs(null)}
        alert
        groupId="mail_inbox"
        isDark={isDark}
        title={(() => {
          const inTrash =
            pendingDeleteMsgs?.[0] &&
            /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
              pendingDeleteMsgs[0].folderName.trim()
            );
          if (pendingDeleteMsgs && pendingDeleteMsgs.length > 1) {
            return inTrash
              ? `Delete ${pendingDeleteMsgs.length} Messages?`
              : `Trash ${pendingDeleteMsgs.length} Messages?`;
          }
          return inTrash ? 'Delete Permanently?' : 'Trash Message?';
        })()}
        description={
          pendingDeleteMsgs?.[0] &&
          /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
            pendingDeleteMsgs[0].folderName.trim()
          )
            ? 'This action cannot be undone.'
            : 'Moved messages can be recovered from Trash.'
        }
        actions={[
          { label: 'Cancel', variant: 'default' },
          {
            label:
              pendingDeleteMsgs?.[0] &&
              /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
                pendingDeleteMsgs[0].folderName.trim()
              )
                ? 'Delete'
                : 'Trash',
            variant: 'destructive',
            onPress: () => {
              if (pendingDeleteMsgs) {
                const count = pendingDeleteMsgs.length;
                const copy = [...pendingDeleteMsgs];
                void trashMessages(copy);
                exitEditMode();
                toast(count > 1 ? `Trashed ${count} Messages` : 'Moved to Trash', {
                  action: {
                    label: 'Undo',
                    onAction: () => {
                      void moveMessagesTo(copy, 'INBOX');
                      toast.info('Restored to Inbox');
                    },
                  },
                });
              }
            },
          },
        ]}
      />

      <IosGlassPopover
        visible={vipNotice !== null}
        theme={theme}
        groupId="mail_inbox"
        title={vipNotice?.title}
        subtitle={vipNotice?.subtitle}
        centered
        onClose={() => setVipNotice(null)}
        items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
      />

      <FiltersSheetModal
        visible={showFiltersSheet}
        filters={filterState}
        theme={theme}
        onChange={(next) => {
          setFilterState(next);
          const any =
            next.unread ||
            next.flagged ||
            next.toMe ||
            next.ccMe ||
            next.attachmentsOnly ||
            next.vipOnly ||
            next.todayOnly;
          setFilterOn(any);
        }}
        onClose={() => setShowFiltersSheet(false)}
      />

      {contactCardTarget !== null && (
        <ContactCardSheetModal
          visible={contactCardTarget !== null}
          contact={contactCardTarget}
          theme={theme}
          isVip={contactCardTarget ? vipSet.has(contactCardTarget.email.toLowerCase()) : false}
          onComposeTo={(toEm) => onComposePress(toEm)}
          onSearchSender={(em) => {
            setSearchOpen(true);
            void runSearch(`From:${em}`);
          }}
          onToggleVip={(em, nm) => {
            void toggleVipSender(em, nm).then((added) => {
              toast.success(added ? 'Added to VIP' : 'Removed from VIP', {
                description: nm,
              });
            });
          }}
          onBlockSender={(em) => void blockSender(em)}
          onClose={() => setContactCardTarget(null)}
        />
      )}

      {peekMessage !== null && (
        <MessagePeekModal
          visible={peekMessage !== null}
          message={peekMessage}
          theme={theme}
          groupId="mail_inbox"
          isVip={peekMessage ? vipSet.has(peekMessage.fromEmail.toLowerCase()) : false}
          accountFolders={peekMessage ? (foldersByAccount[peekMessage.accountId] ?? []) : []}
          onClose={() => setPeekMessage(null)}
          onOpen={() => {
            if (peekMessage) onOpenMessage(peekMessage.id, orderedVisibleIds);
          }}
          onReplyMode={(mode) => {
            if (peekMessage && onReplyMessage) onReplyMessage(peekMessage, mode);
          }}
          onToggleSeen={() => {
            if (peekMessage) void markSeen([peekMessage], !peekMessage.isSeen);
          }}
          onSetFlag={(isFlagged, color) => {
            if (peekMessage) void setFlag([peekMessage], isFlagged, color);
          }}
          onSnooze={(untilMs) => {
            if (peekMessage) void snoozeMessage(peekMessage, untilMs);
          }}
          onMoveTo={(folderFullName) => {
            if (peekMessage) void moveMessagesTo([peekMessage], folderFullName);
          }}
          onCategorizeSender={(cat) => {
            if (peekMessage) void categorizeSender(peekMessage.fromEmail, cat);
          }}
          onToggleMute={() => {
            if (peekMessage) void toggleMuteThread(peekMessage);
          }}
          onToggleWatch={() => {
            if (peekMessage) void toggleWatchThread(peekMessage);
          }}
          onToggleVip={() => {
            if (peekMessage) {
              void toggleVipSender(peekMessage.fromEmail, peekMessage.fromName).then((added) => {
                toast.success(added ? 'Added to VIP' : 'Removed from VIP', {
                  description: peekMessage.fromName,
                });
              });
            }
          }}
          onArchive={() => {
            if (peekMessage) void archiveMessages([peekMessage]);
          }}
          onTrash={() => {
            if (peekMessage) {
              if (askBeforeDeleting) setPendingDeleteMsgs([peekMessage]);
              else void trashMessages([peekMessage]);
            }
          }}
          onBlockSender={() => {
            if (peekMessage) void blockSender(peekMessage.fromEmail);
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  pullSpinnerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 4,
  },
  floatingTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compactCenterAbs: {
    position: 'absolute',
    left: 132,
    right: 132,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCenterAbsEdit: {
    left: 112,
    right: 112,
  },
  compactTitle: { fontSize: 17, fontWeight: '600', lineHeight: 22, letterSpacing: -0.41, includeFontPadding: false },
  compactSub: { fontSize: 10.5, fontWeight: '500', includeFontPadding: false },
  topRightCluster: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navPillText: { fontSize: 15, fontWeight: '600', includeFontPadding: false },
  listHeaderWrap: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 6,
  },
  largeTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  largeTitle: { fontSize: 34, fontWeight: '700', lineHeight: 41, letterSpacing: -0.4, includeFontPadding: false },
  largeSubtitle: { fontSize: 13, fontWeight: '500', letterSpacing: -0.08, marginTop: 1, includeFontPadding: false },
  undoInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  undoInlineText: { fontSize: 14, fontWeight: '600' },
  categoryScrollBleed: {
    marginHorizontal: -16,
  },
  categoryScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  slidingActiveCatPill: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 36,
    borderRadius: 999,
  },
  catPillAnimated: {
    height: 36,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  catLabelClip: {
    overflow: 'hidden',
  },
  catPill: {
    height: 36,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  catPillActive: { paddingHorizontal: 16, minWidth: 108 },
  catPillIconOnly: { width: 54 },
  catActiveLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', includeFontPadding: false },
  searchTopScope: { gap: 10, paddingBottom: 6 },
  scopeBtn: { flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: 'center' },
  scopeLabel: { fontSize: 13.5, fontWeight: '600', includeFontPadding: false },
  searchSectionTitle: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  searchHintsWrap: { width: '100%', paddingHorizontal: 20 },
  hintHeader: { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  hintText: { fontSize: 15.5 },
  errorBanner: {
    marginTop: 6,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: { flex: 1, fontSize: 12, fontWeight: '600' },
  emptyWrap: { paddingTop: 110, alignItems: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '600' },
  floatingBottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  floatingSearchBottomWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
  },
  activeSearchPill: { height: 46, paddingHorizontal: 14 },
  activeSearchContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bottomSearchInput: { flex: 1, fontSize: 16, paddingVertical: 0 },
  filteredByBlock: { flex: 1, justifyContent: 'center', paddingLeft: 2 },
  filteredByTop: { fontSize: 11, fontWeight: '600' },
  filteredByVal: { fontSize: 13.5, fontWeight: '600' },
  searchDockPill: { height: 46, paddingHorizontal: 16 },
  searchDockContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dockPrimary: { flex: 1, fontSize: 15.5, fontWeight: '400', includeFontPadding: false },
  bulkBar: { height: 50, paddingHorizontal: 12 },
  bulkBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  bulkBtn: { paddingHorizontal: 16, paddingVertical: 8 },
  bulkActionText: { fontSize: 16, fontWeight: '600' },
  popoverBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.20)' },
  popoverCard: {
    position: 'absolute',
    right: 14,
    width: 248,
    borderRadius: 20,
    borderWidth: 0.75,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.30,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  viewModeRow: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  viewModeTile: { flex: 1, alignItems: 'center', gap: 5 },
  miniPreviewBox: {
    width: '100%',
    height: 44,
    borderRadius: 11,
    borderWidth: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewModeCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewModeLabel: { fontSize: 12, fontWeight: '600', includeFontPadding: false },
  popoverActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  popoverActionRowLast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  popoverActionText: { fontSize: 15.5, fontWeight: '500', flex: 1 },
  aboutTopBar: {
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  aboutTitle: { fontSize: 28, fontWeight: '700' },
  aboutCloseCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aboutCard: {
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  aboutIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});




