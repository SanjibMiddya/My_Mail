import React, { type ComponentRef, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedKeyboard,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  Easing,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import {
  DEFAULT_INBOX_FILTERS,
  FiltersSheetModal,
  summarizeActiveFilters,
  type InboxFilterState,
} from '../components/FiltersSheetModal';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { LiquidMorphMenu } from '../components/LiquidMorphMenu';
import { MessagePeekModal } from '../components/MessagePeekModal';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { SfMailIcon } from '../components/SfMailIcons';
import { ContactCardSheetModal, type ContactCardTarget } from '../components/ContactCardSheetModal';
import { SwipeableMailRow } from '../components/SwipeableMailRow';
import { queryMessages } from '../db/database';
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
  icon: keyof typeof Ionicons.glyphMap;
  expandedWidth: number;
}> = [
  { id: 'primary', label: 'Primary', icon: 'person', expandedWidth: 108 },
  { id: 'transactions', label: 'Transactions', icon: 'cart', expandedWidth: 138 },
  { id: 'updates', label: 'Updates', icon: 'chatbubble-ellipses', expandedWidth: 112 },
  { id: 'promotions', label: 'Promotions', icon: 'megaphone', expandedWidth: 130 },
];

const CAT_SPRING = { damping: 22, stiffness: 380, mass: 0.68 } as const;

const AnimatedCategoryPill: React.FC<{
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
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
          <Ionicons name={icon} size={18} color={active ? activeFg : inactiveFg} />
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
  onOpenSettings: (accountId?: string | null) => void;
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
  const searchMorph = useSharedValue(0);
  const listSlideX = useSharedValue(0);
  const listOpacity = useSharedValue(1);
  const hydratedKeysRef = useRef<Set<string>>(new Set());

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
  }, [filterCacheKey, isSyncing, organizeByThread]);

  // Keep RAM buckets synced with optimistic triage mutations from store (<1ms!)
  useEffect(() => {
    const hit = getCachedFolderBuckets(filterCacheKey);
    if (hit) {
      setFolderBuckets(hit);
    }
  }, [messages, filterCacheKey]);

  const searchBarAnimStyle = useAnimatedStyle(() => {
    const liveKb = Math.max(animatedKeyboard.height.value, fallbackKbHeightSV.value);
    const restingBottom = Math.max(insets.bottom, 10) + 12;
    return {
      bottom: liveKb > 0 ? liveKb + 14 : restingBottom,
      opacity: interpolate(searchMorph.value, [0, 1], [0.4, 1], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(searchMorph.value, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
      ],
    };
  }, [insets.bottom]);

  const searchBottomScrimStyle = useAnimatedStyle(() => {
    const liveKb = Math.max(animatedKeyboard.height.value, fallbackKbHeightSV.value);
    return {
      bottom: liveKb > 0 ? liveKb : 0,
    };
  });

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

    // Collect EVERY (accountId, folderName) that actually has messages missing snippets (fixes Gmail in All Inboxes!)
    const targets: Array<{ accId: string; folderName: string; key: string }> = [];
    const seen = new Set<string>();
    for (const m of sourceList.slice(0, 35)) {
      if (m.bodyLoaded && m.snippet) continue;
      const key = `${m.accountId}::${m.folderName}`;
      if (hydratedKeysRef.current.has(key) || seen.has(key)) continue;
      seen.add(key);
      targets.push({ accId: m.accountId, folderName: m.folderName, key });
    }
    if (targets.length === 0) return;

    for (const t of targets) {
      hydratedKeysRef.current.add(t.key);
    }

    const timer = setTimeout(() => {
      void Promise.allSettled(
        targets.map((t) => hydrateMissingSnippetsInBackground(t.accId, t.folderName))
      ).then(() => {
        void refreshLocalState();
        void queryMessages(activeFilter, { category: 'all', limit: 250, organizeByThread })
          .then((fresh) => setFolderBuckets(setCachedFolderMessages(filterCacheKey, fresh)))
          .catch(() => {});
      });
    }, 700);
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

  const orderedVisibleIds = useMemo(
    () => displayedMessages.map((m) => m.id),
    [displayedMessages]
  );

  const displayTitle =
    activeFilter.title.toUpperCase() === 'INBOX' ? 'Inbox' : activeFilter.title;

  const accountSubtitle = useMemo(() => {
    if (isSyncing) return 'Checking for Mail...';
    if (activeFilter.kind === 'folder') {
      const acc = accounts.find((a) => a.id === activeFilter.accountId);
      const label = acc ? getAccountMailboxTitle(acc, accounts) : '';
      return label ? `${label} · ${lastSyncLabel}` : lastSyncLabel;
    }
    return lastSyncLabel;
  }, [isSyncing, activeFilter, accounts, lastSyncLabel]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      scrollY.value = ev.contentOffset.y;
    },
  });

  const compactHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [34, 62], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [34, 62], [4, 0], Extrapolation.CLAMP) },
    ],
  }));

  const largeTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 40], [1, 0], Extrapolation.CLAMP),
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
          break;
        case 'trash':
          if (askBeforeDeleting) {
            setPendingDeleteMsgs([item]);
          } else {
            void trashMessages([item]);
          }
          break;
        case 'snooze':
          setRemindTargetMsg(item);
          break;
      }
    },
    [markSeen, setFlag, archiveMessages, askBeforeDeleting, trashMessages]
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
    },
    [archiveMessages]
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
    () => displayedMessages.filter((m) => !m.isSeen),
    [displayedMessages]
  );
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
            <Pressable onPress={onCancelUndoSend} style={styles.undoInlineBtn}>
              <Ionicons name="arrow-undo" size={14} color={theme.accentBlue} />
              <Text
                style={[
                  styles.undoInlineText,
                  { color: theme.accentBlue, fontFamily: SF_FONT.semibold },
                ]}
              >
                Undo Send ({undoRemainingSec}s)
              </Text>
            </Pressable>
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

      {/* Search Mode Top Scope Switcher ONLY (`All Mailboxes | Current Mailbox`, while input pill floats at BOTTOM above keyboard!) */}
      {searchOpen && (
        <View style={styles.searchTopScope}>
          <View
            style={[
              styles.scopeSegment,
              {
                backgroundColor: isDark
                  ? 'rgba(255,255,255,0.10)'
                  : 'rgba(118,118,128,0.12)',
              },
            ]}
          >
            <Pressable
              onPress={() => void runSearch(searchQuery, { scope: 'all' })}
              style={[
                styles.scopeBtn,
                searchTokens.scope === 'all' && {
                  backgroundColor: isDark ? '#2C2C2E' : '#FFFFFF',
                },
              ]}
            >
              <Text
                style={[
                  styles.scopeLabel,
                  { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                ]}
              >
                All Mailboxes
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void runSearch(searchQuery, { scope: 'current' })}
              style={[
                styles.scopeBtn,
                searchTokens.scope === 'current' && {
                  backgroundColor: isDark ? '#2C2C2E' : '#FFFFFF',
                },
              ]}
            >
              <Text
                style={[
                  styles.scopeLabel,
                  { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                ]}
              >
                Current Mailbox
              </Text>
            </Pressable>
          </View>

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
        </View>
      )}

      {syncError && (
        <View style={[styles.errorBanner, { backgroundColor: 'rgba(255,69,58,0.14)' }]}>
          <Ionicons name="alert-circle" size={15} color={theme.destructiveRed} />
          <Text numberOfLines={2} style={[styles.errorText, { color: theme.destructiveRed }]}>
            {syncError}
          </Text>
        </View>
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
    <View style={[styles.root, { backgroundColor: theme.canvas }]}>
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
              refreshing={isSyncing}
              onRefresh={() => void triggerSync()}
              tintColor={theme.accentBlue}
              progressViewOffset={-320}
            />
          }
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={32}
          keyboardShouldPersistTaps="handled"
          overScrollMode="never"
          bounces
          ListHeaderComponent={listHeader}
          ListFooterComponent={
            !searchOpen && instantCat === 'all' && onCheckUpdates ? (
              <View style={styles.updateFooterWrap}>
                <Pressable
                  disabled={checkingUpdate}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onCheckUpdates();
                  }}
                  style={({ pressed }) => [
                    styles.updateFooterPill,
                    {
                      backgroundColor: isDark
                        ? pressed
                          ? 'rgba(255,255,255,0.14)'
                          : 'rgba(255,255,255,0.08)'
                        : pressed
                          ? 'rgba(118,118,128,0.18)'
                          : 'rgba(118,118,128,0.10)',
                      borderColor: updateAvailableVersion
                        ? theme.accentBlue
                        : isDark
                          ? 'rgba(255,255,255,0.12)'
                          : 'rgba(0,0,0,0.07)',
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      checkingUpdate
                        ? 'sync-outline'
                        : updateAvailableVersion
                          ? 'arrow-down-circle'
                          : 'sparkles-outline'
                    }
                    size={16}
                    color={theme.accentBlue}
                  />
                  <Text
                    style={[
                      styles.updateFooterText,
                      { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                    ]}
                  >
                    {checkingUpdate
                      ? 'Checking for Updates...'
                      : updateAvailableVersion
                        ? `Update to v${updateAvailableVersion}`
                        : 'Check for Updates'}
                  </Text>
                </Pressable>
                <Text
                  style={[
                    styles.updateFooterSub,
                    { color: theme.textTertiary, fontFamily: SF_FONT.regular },
                  ]}
                >
                  My Mail v{appVersion} · In-App Updater
                </Text>
              </View>
            ) : undefined
          }
          contentContainerStyle={{
            paddingTop: metrics.listPaddingTop,
            paddingBottom: searchOpen
              ? keyboardHeight + 96
              : metrics.listPaddingBottom,
          }}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              {searchOpen && !hasSearchQuery ? (
                <View style={styles.searchHintsWrap}>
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
        style={[styles.floatingTopBar, { paddingTop: insets.top + 6 }]}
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
            style={[styles.compactCenterAbs, { top: insets.top + 6 }, compactHeaderStyle]}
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
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_inbox"
            borderRadius={23}
            containerStyle={{ flex: 1 }}
            style={styles.activeSearchPill}
            contentStyle={styles.activeSearchContent}
          >
            <SfMailIcon name="search" size={19.5} color={searchGlassInk} />
            <TextInput
              value={searchQuery}
              onChangeText={(txt) => void runSearch(txt)}
              placeholder="Search"
              placeholderTextColor={searchGlassInk}
              style={[
                styles.bottomSearchInput,
                { color: theme.textPrimary, fontFamily: SF_FONT.regular },
              ]}
              autoFocus
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => void runSearch('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={theme.textTertiary} />
              </Pressable>
            )}
          </AppleGlassCapsule>
        </Animated.View>
      ) : editMode ? (
        <View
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
        </View>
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
                    onPress: () => void markSeen(unreadInCurrentView, true),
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
              if (remindTargetMsg) void snoozeMessage(remindTargetMsg, computeRemindPreset('1h'));
            },
          },
          {
            id: 'tonight',
            label: 'Remind Me Tonight (9:00 PM)',
            icon: 'moon-outline',
            onPress: () => {
              if (remindTargetMsg) void snoozeMessage(remindTargetMsg, computeRemindPreset('tonight'));
            },
          },
          {
            id: 'tomorrow',
            label: 'Remind Me Tomorrow (8:00 AM)',
            icon: 'sunny-outline',
            onPress: () => {
              if (remindTargetMsg) void snoozeMessage(remindTargetMsg, computeRemindPreset('tomorrow'));
            },
          },
          {
            id: 'next_week',
            label: 'Remind Me Next Week',
            icon: 'calendar-outline',
            onPress: () => {
              if (remindTargetMsg) void snoozeMessage(remindTargetMsg, computeRemindPreset('next_week'));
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

      <IosGlassPopover
        visible={pendingDeleteMsgs !== null}
        theme={theme}
        groupId="mail_inbox"
        title={
          pendingDeleteMsgs && pendingDeleteMsgs.length > 1
            ? `Trash ${pendingDeleteMsgs.length} Messages?`
            : 'Trash Message?'
        }
        subtitle="Moved messages can be recovered from Trash."
        centered
        onClose={() => setPendingDeleteMsgs(null)}
        items={[
          {
            id: 'confirm_trash',
            label: 'Trash Message',
            destructive: true,
            onPress: () => {
              if (pendingDeleteMsgs) {
                void trashMessages(pendingDeleteMsgs);
                exitEditMode();
              }
            },
          },
          {
            id: 'cancel_trash',
            label: 'Cancel',
            primary: true,
            onPress: () => {},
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
            setVipNotice({
              title: added ? 'Added to VIP' : 'Removed from VIP',
              subtitle: nm,
            });
          });
        }}
        onBlockSender={(em) => void blockSender(em)}
        onClose={() => setContactCardTarget(null)}
      />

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
              setVipNotice({
                title: added ? 'Added to VIP' : 'Removed from VIP',
                subtitle: peekMessage.fromName,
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
    left: 62,
    right: 148,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: { fontSize: 15.5, fontWeight: '600', letterSpacing: -0.2 },
  compactSub: { fontSize: 10.5, fontWeight: '500' },
  topRightCluster: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navPillText: { fontSize: 15, fontWeight: '600' },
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
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6 },
  largeSubtitle: { fontSize: 12.5, fontWeight: '500', marginTop: -1 },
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
  catActiveLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  searchTopScope: { gap: 10, paddingBottom: 6 },
  scopeSegment: { flexDirection: 'row', borderRadius: 999, padding: 3 },
  scopeBtn: { flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: 'center' },
  scopeLabel: { fontSize: 13.5, fontWeight: '600' },
  searchSectionTitle: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  searchHintsWrap: { width: '100%', paddingHorizontal: 20, marginTop: -70 },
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  activeSearchPill: { height: 46, paddingHorizontal: 14 },
  activeSearchContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bottomSearchInput: { flex: 1, fontSize: 16, paddingVertical: 0 },
  filteredByBlock: { flex: 1, justifyContent: 'center', paddingLeft: 2 },
  filteredByTop: { fontSize: 11, fontWeight: '600' },
  filteredByVal: { fontSize: 13.5, fontWeight: '600' },
  searchDockPill: { height: 46, paddingHorizontal: 16 },
  searchDockContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dockPrimary: { flex: 1, fontSize: 15.5, fontWeight: '400' },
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
  viewModeLabel: { fontSize: 12, fontWeight: '600' },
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
  updateFooterWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 22,
    paddingBottom: 14,
    gap: 7,
  },
  updateFooterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  updateFooterText: {
    fontSize: 14,
    fontWeight: '600',
  },
  updateFooterSub: {
    fontSize: 11.5,
  },
  aboutIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});




