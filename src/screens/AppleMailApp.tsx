import { getAngusMailModule, isAngusMailNativeAvailable } from '../../modules/angus-mail';
import { hydrateGlassStyleFromDb } from '../theme/glassPreset';
import { formatDateTimeFull, hydrateTimeFormatFromDb } from '../utils/timeFormat';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Appearance,
  AppState,
  BackHandler,
  useWindowDimensions,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  Easing,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { applyPendingNativeAppIconStyle, dismissUndoSendHyperIsland, LiquidGlassWaveOverlay, showUndoSendHyperIsland } from '../../modules/liquid-glass';
import { fireLiquidWave, GlassToaster, toast, useLiquidGlassWaveState } from '../components/liquid-glass';
import { AppLockOverlay } from '../components/AppLockOverlay';
import { AppUpdateGlassModal } from '../components/AppUpdateGlassModal';
import { DraftCardDeckModal } from '../components/DraftCardDeckModal';
import { IosCardSheet } from '../components/IosCardSheet';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { getDatabase, getMessageById } from '../db/database';
import {
  deleteLocalDraft,
  listLocalDrafts,
  upsertLocalDraft,
} from '../db/phase3Db';
import { loadAppSettings, saveAppSettings } from '../db/phase4Db';
import { syncBackgroundTaskRegistration } from '../services/backgroundSync';
import { hydrateAvatarCachesFromDb, syncDeviceContactsCache } from '../services/contactAvatarService';
import { hydrateOtpCacheFromDb, purgeExpiredOtpMessages } from '../services/otpDetectionService';
import {
  dispatchDraftNow,
  downloadAttachmentFile,
  flushDueOutboxQueue,
  scheduleDraftSendLater,
  syncDraftToServer,
} from '../services/mailDispatchService';
import {
  checkForGithubAppUpdate,
  getCurrentAppVersion,
  markReleaseNotified,
  shouldAutoPromptRelease,
  shouldNotifyReleaseInBackground,
  type AppReleaseInfo,
} from '../services/appUpdateService';
import {
  attachNotificationActionListener,
  consumeInitialUpdateNotification,
  initializeNotifications,
  notifyAppUpdateAvailable,
} from '../services/notificationService';
import { useShallow } from 'zustand/react/shallow';
import { useMailStore } from '../store/mailStore';
import { computeMailLayoutMetrics } from '../theme/layoutMetrics';
import { APPLE_MAIL_THEMES, SF_FONT, type MailThemeMode } from '../theme/tokens';
import type {
  ComposeAttachment,
  ComposeDraft,
  ComposeMode,
  MailAttachment,
  MailMessage,
  MailboxFilter,
  PendingUndoSend,
} from '../types/mail';
import { DEFAULT_APP_SETTINGS, type AppSettings, type SyncWindowDaysOption } from '../types/settings';
import { formatSenderDisplayName } from '../utils/mailTextFormat';
import { AccountOnboardingScreen } from './AccountOnboardingScreen';
import { ComposeSheetModal } from './ComposeSheetModal';
import { InboxScreen } from './InboxScreen';
import { MailboxesScreen } from './MailboxesScreen';
import { SettingsScreen, type SettingsRoute } from './SettingsScreen';
import { ThreadReaderModal } from './ThreadReaderModal';
import { WelcomeGlassScreen } from './WelcomeGlassScreen';

const IOS_NAV_SPRING = { damping: 38, stiffness: 420, mass: 1, overshootClamping: true } as const;

function useKeepMounted(active: boolean, delayMs = 260): boolean {
  const [keep, setKeep] = useState(active);
  useEffect(() => {
    if (active) {
      setKeep(true);
      return undefined;
    }
    const t = setTimeout(() => setKeep(false), delayMs);
    return () => clearTimeout(t);
  }, [active, delayMs]);
  return active || keep;
}

export const AppleMailApp: React.FC = () => {
  const insets = useSafeAreaInsets();
  const winDims = useWindowDimensions();
  const screenW = winDims.width;
  const hookSystemScheme = useColorScheme();
  const [liveSystemScheme, setLiveSystemScheme] = useState<MailThemeMode>(() => {
    const initial = Appearance.getColorScheme() ?? hookSystemScheme;
    return initial === 'dark' ? 'dark' : 'light';
  });
  const lastSystemSchemeRef = useRef<MailThemeMode>(liveSystemScheme);
  const [overrideMode, setOverrideMode] = useState<MailThemeMode | null>(null);

  const syncSystemScheme = useCallback((rawScheme: string | null | undefined) => {
    if (rawScheme !== 'light' && rawScheme !== 'dark') return;
    if (rawScheme !== lastSystemSchemeRef.current) {
      lastSystemSchemeRef.current = rawScheme;
      setLiveSystemScheme(rawScheme);
      // Phone system theme changed -> immediately sync app & clear any old manual override!
      setOverrideMode(null);
    }
  }, []);

  useEffect(() => {
    syncSystemScheme(hookSystemScheme);
  }, [hookSystemScheme, syncSystemScheme]);

  useEffect(() => {
    syncSystemScheme(Appearance.getColorScheme());
    const t = setTimeout(() => syncSystemScheme(Appearance.getColorScheme()), 160);
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      syncSystemScheme(colorScheme);
    });
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [syncSystemScheme]);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxEverMounted, setInboxEverMounted] = useState(false);
  const [bootResolved, setBootResolved] = useState(false);
  const launchOpacity = useSharedValue(0);
  const [avatarCacheReady, setAvatarCacheReady] = useState(false);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [showWelcomePage, setShowWelcomePage] = useState(false);
  const renderAddAccountSheet = useKeepMounted(showAddAccount, 270);
  const [showSettings, setShowSettings] = useState(false);
  const renderSettingsSheet = useKeepMounted(showSettings, 270);
  const [settingsRoute, setSettingsRoute] = useState<SettingsRoute>('root');
  const [settingsAccountId, setSettingsAccountId] = useState<string | null>(null);

  // Authentic iOS Navigation Stack Animation (`0` = Mailboxes, `1` = Inbox)
  const navProgress = useSharedValue(0);
  // Authentic iOS Horizontal Parallax Stack for Thread Reader (`0` = closed, `1` = open)
  const readerProgress = useSharedValue(0);
  const [renderedReaderMsg, setRenderedReaderMsg] = useState<MailMessage | null>(null);
  const [forwardAttPrompt, setForwardAttPrompt] = useState<{
    count: number;
    onChoose: (includeAtts: boolean) => void;
  } | null>(null);
  const [appNotice, setAppNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [availableRelease, setAvailableRelease] = useState<AppReleaseInfo | null>(null);
  const [showUpdatePopup, setShowUpdatePopup] = useState(false);
  const [autoStartUpdateDownload, setAutoStartUpdateDownload] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const appVersion = useMemo(() => getCurrentAppVersion(), []);
  // Single source of truth for iOS Card Sheet background recession (ZERO stuck-shrink bugs!)
  const sheetRecession = useSharedValue(0);
  // Smooth iOS 26 Minimized Compose Dock lift (`4311.webp`: lifts entire glass dock + progressive blur!)
  const draftDockProgress = useSharedValue(0);

  // Settings & Security Lock State
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [isLocked, setIsLocked] = useState(false);
  const globalWave = useLiquidGlassWaveState();
  const backgroundedAtRef = useRef<number | null>(null);

  // Multi-Draft Stack + Minimizable Sheet
  const [openDrafts, setOpenDrafts] = useState<ComposeDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const renderComposeSheet = useKeepMounted(activeDraftId !== null, 270);
  const [showDraftStackPicker, setShowDraftStackPicker] = useState(false);
  const [readerListIds, setReaderListIds] = useState<string[]>([]);

  // Undo Send Countdown State
  const [pendingUndo, setPendingUndo] = useState<PendingUndoSend | null>(null);
  const [undoRemainingSec, setUndoRemainingSec] = useState(0);
  const undoTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activeMode: MailThemeMode = overrideMode ?? liveSystemScheme;
  const isDark = activeMode === 'dark';
  const handleToggleTheme = useCallback(() => {
    const nextMode: MailThemeMode = isDark ? 'light' : 'dark';
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fireLiquidWave({
      type: 'vertical',
      palette: nextMode === 'dark' ? 'ocean' : 'sunset',
    });
    setOverrideMode(nextMode === liveSystemScheme ? null : nextMode);
  }, [isDark, liveSystemScheme]);
  const theme = APPLE_MAIL_THEMES[activeMode];

  const {
    initialized,
    accounts,
    activeFilter,
    foldersByAccount,
    messages,
    selectedMessage,
    bootstrap,
    refreshLocalState,
    triggerSync,
    resumeForegroundSync,
    setActiveFilter,
    openMessage,
    closeMessage,
    markSeen,
    setFlag,
    archiveMessages,
    trashMessages,
    moveMessagesTo,
    categorizeSender,
    blockSender,
  } = useMailStore(
    useShallow((s) => ({
      initialized: s.initialized,
      accounts: s.accounts,
      activeFilter: s.activeFilter,
      foldersByAccount: s.foldersByAccount,
      messages: s.messages,
      selectedMessage: s.selectedMessage,
      bootstrap: s.bootstrap,
      refreshLocalState: s.refreshLocalState,
      triggerSync: s.triggerSync,
      resumeForegroundSync: s.resumeForegroundSync,
      setActiveFilter: s.setActiveFilter,
      openMessage: s.openMessage,
      closeMessage: s.closeMessage,
      markSeen: s.markSeen,
      setFlag: s.setFlag,
      archiveMessages: s.archiveMessages,
      trashMessages: s.trashMessages,
      moveMessagesTo: s.moveMessagesTo,
      categorizeSender: s.categorizeSender,
      blockSender: s.blockSender,
    }))
  );

  const popToMailboxes = useCallback(() => {
    setInboxOpen(false);
    navProgress.value = withSpring(0, IOS_NAV_SPRING);
  }, [navProgress]);

  const pushToInbox = useCallback(
    (filter: MailboxFilter) => {
      setInboxEverMounted(true);
      setInboxOpen(true);
      navProgress.value = withSpring(1, IOS_NAV_SPRING);
      void setActiveFilter(filter);
    },
    [navProgress, setActiveFilter]
  );

  // Drive true iOS right-to-left horizontal parallax push/pop whenever a message is opened/closed
  const prevSelectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedMessage) {
      setRenderedReaderMsg(selectedMessage);
      if (prevSelectedIdRef.current !== selectedMessage.id) {
        prevSelectedIdRef.current = selectedMessage.id;
        readerProgress.value = withSpring(1, IOS_NAV_SPRING);
      }
    } else if (prevSelectedIdRef.current !== null) {
      prevSelectedIdRef.current = null;
      readerProgress.value = withSpring(0, IOS_NAV_SPRING, (finished) => {
        if (finished) {
          runOnJS(setRenderedReaderMsg)(null);
        }
      });
    }
  }, [selectedMessage, readerProgress]);

  const dismissReaderAnimated = useCallback(() => {
    readerProgress.value = withSpring(0, IOS_NAV_SPRING, (finished) => {
      if (finished) {
        runOnJS(closeMessage)();
        runOnJS(setRenderedReaderMsg)(null);
      }
    });
  }, [readerProgress, closeMessage]);

  // Android hardware back button smoothly pops Reader -> Inbox -> Mailboxes
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showWelcomePage) return true;
      if (selectedMessage || renderedReaderMsg) {
        dismissReaderAnimated();
        return true;
      }
      if (inboxOpen) {
        popToMailboxes();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [showWelcomePage, selectedMessage, renderedReaderMsg, dismissReaderAnimated, inboxOpen, popToMailboxes]);

  // Dedicated 22px left-edge swipe-back gesture (NEVER interferes with SwipeableMailRow!)
  const edgeSwipeBack = Gesture.Pan()
    .enabled(inboxOpen && renderedReaderMsg === null)
    .activeOffsetX([18, 999])
    .failOffsetY([-14, 14])
    .onUpdate((ev) => {
      const frac = 1 - Math.max(0, Math.min(1, ev.translationX / screenW));
      navProgress.value = frac;
    })
    .onEnd((ev) => {
      if (navProgress.value < 0.68 || ev.velocityX > 450) {
        navProgress.value = withSpring(0, IOS_NAV_SPRING, (finished) => {
          if (finished) runOnJS(setInboxOpen)(false);
        });
      } else {
        navProgress.value = withSpring(1, IOS_NAV_SPRING);
      }
    });

  const mailboxesParallaxStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          navProgress.value,
          [0, 1],
          [0, -screenW * 0.28],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const mailboxesDimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(navProgress.value, [0, 1], [0, 0.14], Extrapolation.CLAMP),
  }));

  const readerEdgeSwipeBack = Gesture.Pan()
    .enabled(renderedReaderMsg !== null)
    .activeOffsetX([10, 999])
    .failOffsetY([-20, 20])
    .onUpdate((ev) => {
      const frac = 1 - Math.max(0, Math.min(1, ev.translationX / screenW));
      readerProgress.value = frac;
    })
    .onEnd((ev) => {
      if (readerProgress.value < 0.68 || ev.velocityX > 450) {
        readerProgress.value = withSpring(0, IOS_NAV_SPRING, (finished) => {
          if (finished) {
            runOnJS(closeMessage)();
            runOnJS(setRenderedReaderMsg)(null);
          }
        });
      } else {
        readerProgress.value = withSpring(1, IOS_NAV_SPRING);
      }
    });

  const inboxSlideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          interpolate(navProgress.value, [0, 1], [screenW, 0], Extrapolation.CLAMP) +
          interpolate(readerProgress.value, [0, 1], [0, -screenW * 0.28], Extrapolation.CLAMP),
      },
    ],
  }));

  const inboxDimForReaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(readerProgress.value, [0, 1], [0, 0.14], Extrapolation.CLAMP),
  }));

  const readerSlideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          readerProgress.value,
          [0, 1],
          [screenW, 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const minimizedDraftBarH = Math.max(insets.bottom, 10) + 46;

  const launchRevealStyle = useAnimatedStyle(() => ({
    opacity: launchOpacity.value,
  }), []);

  const rootCardRecessionStyle = useAnimatedStyle(() => {
    const topRadius = interpolate(sheetRecession.value, [0, 1], [0, 26], Extrapolation.CLAMP);
    const botRadius = Math.max(
      topRadius,
      interpolate(draftDockProgress.value, [0, 1], [0, 20], Extrapolation.CLAMP)
    );
    // Border & dim haze apply ONLY when a modal card sheet recedes the stage — NEVER for minimized draft bar!
    const sheetActive = sheetRecession.value > 0.02;
    return {
      marginBottom: interpolate(
        draftDockProgress.value,
        [0, 1],
        [0, minimizedDraftBarH + 8],
        Extrapolation.CLAMP
      ),
      transform: [
        {
          scale: interpolate(sheetRecession.value, [0, 1], [1, 0.925], Extrapolation.CLAMP),
        },
        {
          translateY: interpolate(
            sheetRecession.value,
            [0, 1],
            [0, Math.max(Math.round(insets.top * 0.44), 12)],
            Extrapolation.CLAMP
          ),
        },
      ],
      borderTopLeftRadius: topRadius,
      borderTopRightRadius: topRadius,
      borderBottomLeftRadius: botRadius,
      borderBottomRightRadius: botRadius,
      borderWidth: sheetActive ? 1 : 0,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.08)',
    };
  });

  const stageElevationTintStyle = useAnimatedStyle(() => ({
    opacity: isDark ? interpolate(sheetRecession.value, [0, 1], [0, 0.055], Extrapolation.CLAMP) : 0,
  }));

  const minimizedDockAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(draftDockProgress.value, [0, 0.45, 1], [0, 0.85, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(
          draftDockProgress.value,
          [0, 1],
          [minimizedDraftBarH + 24, 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  // Zero-flash startup: determine initial screen synchronously once SQLite bootstrap completes
  useEffect(() => {
    if (initialized && avatarCacheReady && !bootResolved) {
      if (accounts.length > 0) {
        navProgress.value = 1;
        setInboxEverMounted(true);
        setInboxOpen(true);
      }
      setBootResolved(true);
    }
  }, [initialized, avatarCacheReady, bootResolved, accounts.length, navProgress]);

  useEffect(() => {
    if (initialized && bootResolved) {
      launchOpacity.value = withTiming(1, {
        duration: 160,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [initialized, bootResolved, launchOpacity]);

  useEffect(() => {
    void (async () => {
      try {
        // Hydrate SQLite avatar disk cache + winners immediately (0ms blocking delay!) and sync device contacts in background
        void syncDeviceContactsCache().catch(() => {});
        void hydrateTimeFormatFromDb().catch(() => {});
        void hydrateGlassStyleFromDb().catch(() => {});
        await Promise.all([
          hydrateAvatarCachesFromDb()
            .catch(() => {})
            .finally(() => setAvatarCacheReady(true)),
          bootstrap(),
        ]);
        const [savedDrafts, loadedSettings] = await Promise.all([
          listLocalDrafts().catch(() => [] as ComposeDraft[]),
          loadAppSettings().catch(() => DEFAULT_APP_SETTINGS),
        ]);
        setOpenDrafts(savedDrafts);
        setSettings(loadedSettings);
        try {
          const db = await getDatabase();
          const seenRow = await db.getFirstAsync<{ value: string }>(
            'SELECT value FROM app_settings WHERE key = ?;',
            ['welcome_glass_seen_v1']
          );
          if (!seenRow?.value && useMailStore.getState().accounts.length > 0) {
            setInboxEverMounted(true);
            setInboxOpen(true);
            navProgress.value = 1;
            setShowWelcomePage(true);
            if (useMailStore.getState().messages.length === 0) {
              void triggerSync().catch(() => {});
            }
          }
        } catch {
          // Non-fatal
        }

        if (loadedSettings.biometricLockEnabled || loadedSettings.pinLockEnabled) {
          setIsLocked(true);
        }
        if (loadedSettings.notificationsEnabled) {
          void initializeNotifications().catch(() => {});
        }
        if (loadedSettings.backgroundSyncEnabled) {
          void syncBackgroundTaskRegistration(
            true,
            loadedSettings.backgroundSyncMinutes
          ).catch(() => {});
        }

        await hydrateOtpCacheFromDb().catch(() => {});
        const [sent, purgedOtps] = await Promise.all([
          flushDueOutboxQueue().catch(() => 0),
          purgeExpiredOtpMessages().catch(() => 0),
        ]);
        if (sent > 0 || purgedOtps > 0) {
          await refreshLocalState().catch(() => {});
        }
      } catch {
        // Non-fatal init error
      }
    })();
  }, [bootstrap, refreshLocalState]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        applyPendingNativeAppIconStyle();
      }
      const lockEnabled = settings.biometricLockEnabled || settings.pinLockEnabled;
      if (nextState === 'background' || nextState === 'inactive') {
        if (backgroundedAtRef.current === null) {
          backgroundedAtRef.current = Date.now();
        }
      } else if (nextState === 'active') {
        syncSystemScheme(Appearance.getColorScheme());
        setTimeout(() => syncSystemScheme(Appearance.getColorScheme()), 180);
        const elapsedSec =
          backgroundedAtRef.current !== null
            ? (Date.now() - backgroundedAtRef.current) / 1000
            : 0;
        if (lockEnabled && backgroundedAtRef.current !== null && elapsedSec >= settings.lockTimeoutSeconds) {
          setIsLocked(true);
        }
        void syncDeviceContactsCache().catch(() => {});
        void purgeExpiredOtpMessages()
          .then((purged) => {
            if (purged > 0) void refreshLocalState().catch(() => {});
          })
          .catch(() => {});
        if (elapsedSec >= 20) {
          void resumeForegroundSync().catch(() => {});
        }
        backgroundedAtRef.current = null;
      }
    });
    return () => sub.remove();
  }, [settings.biometricLockEnabled, settings.pinLockEnabled, settings.lockTimeoutSeconds, resumeForegroundSync, syncSystemScheme]);

  const handleTriggerUpdateFromNotification = useCallback((rel: AppReleaseInfo | null) => {
    if (rel) {
      setAvailableRelease(rel);
      setAutoStartUpdateDownload(true);
      setShowUpdatePopup(true);
      return;
    }
    void checkForGithubAppUpdate(8000).then((res) => {
      if (res.hasUpdate && res.release) {
        setAvailableRelease(res.release);
        setAutoStartUpdateDownload(true);
        setShowUpdatePopup(true);
      }
    });
  }, []);

  const handleManualCheckUpdates = useCallback(async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const res = await checkForGithubAppUpdate(9000);
      if (res.error) {
        setAppNotice({
          title: 'Update Check Failed',
          subtitle: res.error,
        });
        return;
      }
      if (res.hasUpdate && res.release) {
        setAvailableRelease(res.release);
        setAutoStartUpdateDownload(false);
        setShowUpdatePopup(true);
      } else {
        toast.success("You're Up to Date", {
          description: `My Mail v${res.currentVersion} is the latest version.`,
        });
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, [checkingUpdate]);

  // Silent update check on app launch -> Liquid Glass Popup + one-time premium notification!
  useEffect(() => {
    if (!bootResolved) return;
    const timer = setTimeout(() => {
      void (async () => {
        const res = await checkForGithubAppUpdate(8000);
        if (res.hasUpdate && res.release) {
          setAvailableRelease(res.release);
          if (await shouldNotifyReleaseInBackground(res.release.tagName)) {
            await markReleaseNotified(res.release.tagName);
            void notifyAppUpdateAvailable(res.release);
          }
          if (await shouldAutoPromptRelease(res.release.tagName)) {
            setAutoStartUpdateDownload(false);
            setShowUpdatePopup(true);
          }
        }
      })();
    }, 1800);
    return () => clearTimeout(timer);
  }, [bootResolved]);

  // Handle cold-launch from tapping an App Update notification!
  useEffect(() => {
    if (!bootResolved) return;
    void consumeInitialUpdateNotification(handleTriggerUpdateFromNotification);
  }, [bootResolved, handleTriggerUpdateFromNotification]);

  useEffect(() => {
    const sub = attachNotificationActionListener({
      onOpenMessage: (msgId) => {
        void openMessage(msgId).catch(() => {});
      },
      onReplyMessage: (msgId) => {
        void getMessageById(msgId)
          .then((m) => {
            if (m) void handleReplyAction(m, 'reply', []);
          })
          .catch(() => {});
      },
      onRefreshState: () => {
        void refreshLocalState().catch(() => {});
      },
      onTriggerAppUpdate: handleTriggerUpdateFromNotification,
    });
    return () => sub.remove();
  }, [openMessage, refreshLocalState, handleTriggerUpdateFromNotification]);

  useEffect(() => {
    const handleMailtoUrl = (url: string | null) => {
      if (!url || !url.toLowerCase().startsWith('mailto:')) return;
      if (accounts.length === 0) return;
      const stripped = url.replace(/^mailto:/i, '');
      const [addrPart, queryPart] = stripped.split('?');
      const toAddr = addrPart ? decodeURIComponent(addrPart).trim() : '';
      let subj = '';
      let body = '';
      if (queryPart) {
        const sm = queryPart.match(/(?:^|&)subject=([^&]+)/i);
        const bm = queryPart.match(/(?:^|&)body=([^&]+)/i);
        if (sm?.[1]) subj = decodeURIComponent(sm[1].replace(/\+/g, ' '));
        if (bm?.[1]) body = decodeURIComponent(bm[1].replace(/\+/g, ' '));
      }
      const draft: ComposeDraft = {
        id: Crypto.randomUUID(),
        accountId: (accounts.find((a) => a.id === settings.defaultAccountId)?.id ?? accounts[0]!.id),
        mode: 'new',
        to: toAddr ? [toAddr] : [],
        cc: [],
        bcc: [],
        subject: subj,
        bodyText: body,
        bodyHtml: '',
        quotedHtml: '',
        inReplyTo: '',
        referencesHdr: '',
        attachments: [],
        updatedAt: Date.now(),
      };
      setOpenDrafts((prev) => [draft, ...prev]);
      setActiveDraftId(draft.id);
    };

    void Linking.getInitialURL()
      .then(handleMailtoUrl)
      .catch(() => {});
    const sub = Linking.addEventListener('url', (ev) => handleMailtoUrl(ev.url));
    return () => sub.remove();
  }, [accounts]);

  // Android Native Share Sheet receiver (`ACTION_SEND` / `ACTION_SEND_MULTIPLE` from Gallery, Files, WhatsApp, PDF viewers)
  useEffect(() => {
    if (accounts.length === 0 || !isAngusMailNativeAvailable()) return undefined;

    type NativeShareFile = { uri?: string; fileName?: string; mimeType?: string; sizeBytes?: number };
    type NativeSharePayload = { subject?: string; text?: string; to?: string[]; files?: NativeShareFile[] };

    const openDraftFromShare = (payload: NativeSharePayload | null | undefined) => {
      if (!payload) return;
      const sharedFiles = Array.isArray(payload.files) ? payload.files : [];
      const sharedText = typeof payload.text === 'string' ? payload.text : '';
      const sharedSubj = typeof payload.subject === 'string' ? payload.subject : '';
      const sharedTo = Array.isArray(payload.to)
        ? payload.to.filter((x): x is string => typeof x === 'string' && x.includes('@'))
        : [];
      if (!sharedText.trim() && !sharedSubj.trim() && sharedTo.length === 0 && sharedFiles.length === 0) {
        return;
      }

      const attachments: ComposeAttachment[] = sharedFiles
        .filter((f) => typeof f.uri === 'string' && f.uri.length > 0)
        .map((f) => {
          const mime = f.mimeType || 'application/octet-stream';
          return {
            id: Crypto.randomUUID(),
            uri: f.uri!,
            fileName: f.fileName || 'attachment',
            mimeType: mime,
            sizeBytes: typeof f.sizeBytes === 'number' ? f.sizeBytes : 0,
            isImage: mime.startsWith('image/'),
          };
        });

      const targetAcc = accounts.find((a) => a.id === settings.defaultAccountId) ?? accounts[0];
      if (!targetAcc) return;
      const fresh: ComposeDraft = {
        id: Crypto.randomUUID(),
        accountId: targetAcc.id,
        mode: 'new',
        to: sharedTo,
        cc: [],
        bcc: [],
        subject: sharedSubj,
        bodyText: sharedText,
        bodyHtml: '',
        quotedHtml: '',
        inReplyTo: '',
        referencesHdr: '',
        attachments,
        updatedAt: Date.now(),
      };
      setOpenDrafts((prev) => [fresh, ...prev]);
      setActiveDraftId(fresh.id);
      void upsertLocalDraft(fresh).catch(() => {});
    };

    const nativeAny = getAngusMailModule() as unknown as Record<string, any>;
    const checkPendingShare = () => {
      if (typeof nativeAny?.consumePendingShareIntent === 'function') {
        void Promise.resolve(nativeAny.consumePendingShareIntent())
          .then((res) => openDraftFromShare(res as NativeSharePayload | null))
          .catch(() => {});
      }
    };

    checkPendingShare();
    const shareSub =
      typeof nativeAny?.addListener === 'function'
        ? (nativeAny.addListener('onShareIntentReceived', (ev: NativeSharePayload) => {
            openDraftFromShare(ev);
          }) as { remove?: () => void } | null)
        : null;
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') checkPendingShare();
    });

    return () => {
      shareSub?.remove?.();
      appSub.remove();
    };
  }, [accounts, settings.defaultAccountId]);

  useEffect(() => {
    const id = setInterval(() => {
      void Promise.all([
        flushDueOutboxQueue().catch(() => 0),
        purgeExpiredOtpMessages().catch(() => 0),
      ])
        .then(([sent, purged]) => {
          if (sent > 0 || purged > 0) void refreshLocalState().catch(() => {});
        })
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(id);
  }, [refreshLocalState]);

  const activeDraft = useMemo(
    () => openDrafts.find((d) => d.id === activeDraftId) ?? null,
    [openDrafts, activeDraftId]
  );

  const anyCardSheetOpen = showAddAccount || activeDraft !== null || showSettings;

  useEffect(() => {
    sheetRecession.value = withSpring(anyCardSheetOpen ? 1 : 0, {
      damping: 28,
      stiffness: 320,
      mass: 0.82,
    });
  }, [anyCardSheetOpen, sheetRecession]);

  const hasMinimizedDraftsNow = activeDraftId === null && openDrafts.length > 0;
  useEffect(() => {
    draftDockProgress.value = withSpring(hasMinimizedDraftsNow ? 1 : 0, {
      damping: 30,
      stiffness: 360,
      mass: 0.85,
    });
  }, [hasMinimizedDraftsNow, draftDockProgress]);

  const _layoutMetrics = useMemo(
    () =>
      computeMailLayoutMetrics(
        winDims.width,
        winDims.height,
        insets,
        activeDraftId === null && openDrafts.length > 0
      ),
    [winDims.width, winDims.height, insets, activeDraftId, openDrafts.length]
  );

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    void saveAppSettings(next).catch(() => {});
  };

  const openSettingsAt = useCallback((route: SettingsRoute = 'root', accountId: string | null = null) => {
    setSettingsRoute(route);
    setSettingsAccountId(accountId);
    setShowSettings(true);
  }, []);

  const handleChangeSyncWindow = useCallback(
    (days: SyncWindowDaysOption, accountId?: string) => {
      const next = { ...settings, syncWindowDays: days };
      setSettings(next);
      void saveAppSettings(next).catch(() => {});
      void triggerSync({
        forceBackfill: true,
        syncWindowDays: days,
        accountId,
      });
    },
    [settings, triggerSync]
  );

  const openNewCompose = (prefillTo?: string) => {
    if (accounts.length === 0) {
      setShowAddAccount(true);
      return;
    }
    void Haptics.selectionAsync();
    const cleanTo = typeof prefillTo === 'string' && prefillTo.includes('@') ? [prefillTo.trim()] : [];
    const fresh: ComposeDraft = {
      id: Crypto.randomUUID(),
      accountId: (accounts.find((a) => a.id === settings.defaultAccountId)?.id ?? accounts[0]!.id),
      mode: 'new',
      to: cleanTo,
      cc: [],
      bcc: [],
      subject: '',
      bodyText: '',
      bodyHtml: '',
      quotedHtml: '',
      inReplyTo: '',
      referencesHdr: '',
      attachments: [],
      updatedAt: Date.now(),
    };
    setOpenDrafts((prev) => [fresh, ...prev]);
    setActiveDraftId(fresh.id);
    void upsertLocalDraft(fresh).catch(() => {});
  };

  const handleReplyAction = async (
    msg: MailMessage,
    mode: ComposeMode,
    originalAttachments: MailAttachment[]
  ) => {
    const myAcc = accounts.find((a) => a.id === msg.accountId) ?? accounts[0];
    if (!myAcc) return;

    const myEmail = myAcc.email.toLowerCase();
    const replyTarget = msg.replyToList[0]?.email || msg.fromEmail;

    let to: string[] = [];
    let cc: string[] = [];
    let subject = msg.subject;

    if (mode === 'reply') {
      to = replyTarget ? [replyTarget] : [];
      if (!/^re:/i.test(subject)) subject = `Re: ${subject}`;
    } else if (mode === 'reply_all') {
      to = replyTarget ? [replyTarget] : [];
      const others = [...msg.toList, ...msg.ccList]
        .map((p) => p.email.toLowerCase())
        .filter((e) => e && e !== myEmail && !to.includes(e));
      cc = Array.from(new Set(others));
      if (!/^re:/i.test(subject)) subject = `Re: ${subject}`;
    } else if (mode === 'forward') {
      if (!/^fwd?:/i.test(subject)) subject = `Fwd: ${subject}`;
    }

    const quotedHtml = `<div>On ${formatDateTimeFull(msg.receivedAt)}, ${msg.fromName} &lt;${msg.fromEmail}&gt; wrote:</div><br/>${msg.textHtml || msg.textPlain.replace(/\n/g, '<br/>')}`;

    const attachOriginal = async (includeAtts: boolean) => {
      const forwardedAtts: ComposeAttachment[] = [];
      if (includeAtts) {
        for (const att of originalAttachments) {
          try {
            const uri = await downloadAttachmentFile(att);
            forwardedAtts.push({
              id: Crypto.randomUUID(),
              uri,
              fileName: att.fileName,
              mimeType: att.mimeType,
              sizeBytes: att.sizeBytes,
              isImage: att.mimeType.startsWith('image/'),
            });
          } catch {
            // Skip failed attachment
          }
        }
      }

      const nextDraft: ComposeDraft = {
        id: Crypto.randomUUID(),
        accountId: myAcc.id,
        mode,
        to,
        cc,
        bcc: [],
        subject,
        bodyText: '',
        bodyHtml: '',
        quotedHtml,
        inReplyTo: mode === 'forward' ? '' : msg.messageId,
        referencesHdr:
          mode === 'forward'
            ? ''
            : `${msg.referencesHdr} ${msg.messageId}`.trim(),
        attachments: forwardedAtts,
        updatedAt: Date.now(),
      };
      closeMessage();
      setOpenDrafts((prev) => [nextDraft, ...prev]);
      setActiveDraftId(nextDraft.id);
      void upsertLocalDraft(nextDraft).catch(() => {});
    };

    if (mode === 'forward' && originalAttachments.length > 0) {
      setForwardAttPrompt({
        count: originalAttachments.length,
        onChoose: (includeAtts) => {
          void attachOriginal(includeAtts);
        },
      });
    } else {
      await attachOriginal(false);
    }
  };

  const handleUpdateDraft = (updated: ComposeDraft) => {
    setOpenDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    void upsertLocalDraft(updated).catch(() => {});
  };

  const handleDiscardDraft = (draftId: string) => {
    setOpenDrafts((prev) => prev.filter((d) => d.id !== draftId));
    if (activeDraftId === draftId) setActiveDraftId(null);
    void deleteLocalDraft(draftId).catch(() => {});
  };

  const handleSaveDraftAndClose = (draft: ComposeDraft) => {
    setActiveDraftId(null);
    void upsertLocalDraft(draft).catch(() => {});
    void syncDraftToServer(draft).catch(() => {});
  };

  const clearUndoInterval = () => {
    if (undoTimerRef.current) {
      clearInterval(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const executeDispatch = async (draft: ComposeDraft, scheduledAt: number | null) => {
    try {
      if (scheduledAt && scheduledAt > Date.now()) {
        await scheduleDraftSendLater(draft, scheduledAt);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast.success('Email Scheduled', { description: draft.to[0] || draft.subject || 'Queued for later' });
        fireLiquidWave({ type: 'center', palette: 'ocean' });
        await refreshLocalState();
      } else {
        await dispatchDraftNow(draft);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast.success('Email Sent', { description: draft.to[0] || draft.subject || 'Delivered' });
        fireLiquidWave({ type: 'center', palette: 'ocean' });
        await refreshLocalState();
      }
      await deleteLocalDraft(draft.id);
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAppNotice({
        title: 'Queued in Outbox',
        subtitle: `${err instanceof Error ? err.message : 'Network error'}\nSaved in Outbox and will retry automatically.`,
      });
      await refreshLocalState().catch(() => {});
    }
  };

  const handleSendWithUndo = (draft: ComposeDraft, scheduledAt: number | null) => {
    setActiveDraftId(null);
    setOpenDrafts((prev) => prev.filter((d) => d.id !== draft.id));

    if (scheduledAt && scheduledAt > Date.now()) {
      void executeDispatch(draft, scheduledAt);
      return;
    }

    if (pendingUndo) {
      clearUndoInterval();
      void executeDispatch(pendingUndo.draft, pendingUndo.scheduledAt);
    }

    const delaySec = settings.undoSendSeconds;
    if (delaySec === 0) {
      void executeDispatch(draft, null);
      return;
    }
    const executeAt = Date.now() + delaySec * 1000;
    const job: PendingUndoSend = {
      jobId: Crypto.randomUUID(),
      draft,
      scheduledAt: null,
      executeAt,
      totalSeconds: delaySec,
    };
    setPendingUndo(job);
    setUndoRemainingSec(delaySec);
    const recipientLabel = draft.to[0] || 'Email';
    let lastIslandSec: number = delaySec;
    showUndoSendHyperIsland(recipientLabel, delaySec, delaySec);

    clearUndoInterval();
    undoTimerRef.current = setInterval(() => {
      const rem = Math.ceil((executeAt - Date.now()) / 1000);
      if (rem <= 0) {
        clearUndoInterval();
        dismissUndoSendHyperIsland();
        setPendingUndo(null);
        setUndoRemainingSec(0);
        void executeDispatch(draft, null);
      } else {
        setUndoRemainingSec(rem);
        if (rem !== lastIslandSec) {
          lastIslandSec = rem;
          showUndoSendHyperIsland(recipientLabel, rem, delaySec);
        }
      }
    }, 250);
  };

  const handleCancelUndoSend = () => {
    if (!pendingUndo) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    clearUndoInterval();
    dismissUndoSendHyperIsland();
    const restored = pendingUndo.draft;
    setPendingUndo(null);
    setUndoRemainingSec(0);
    setOpenDrafts((prev) => [restored, ...prev.filter((d) => d.id !== restored.id)]);
    setActiveDraftId(restored.id);
    toast.info('Send Cancelled', { description: 'Draft restored to Compose' });
  };

  if (!initialized || !bootResolved) {
    return (
      <View style={[styles.root, { backgroundColor: isDark ? '#000000' : '#FFFFFF' }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </View>
    );
  }

  const minimizedDrafts = activeDraftId === null ? openDrafts : [];
  const activeGlassGroup = inboxOpen ? 'mail_inbox' : 'mail_boxes';

  return (
    <View style={[styles.root, { backgroundColor: anyCardSheetOpen || isDark ? '#000000' : '#FFFFFF' }]}>
      <StatusBar style={isDark || anyCardSheetOpen ? 'light' : 'dark'} />

      <Animated.View style={[styles.recedeStage, { backgroundColor: theme.canvas }, rootCardRecessionStyle, launchRevealStyle]}>
      {/* Layer 1: Mailboxes Root Screen (always mounted for 120fps iOS Parallax Push/Pop) */}
      <Animated.View style={[styles.root, mailboxesParallaxStyle]}>
        <MailboxesScreen
          theme={theme}
          hasMinimizedDrafts={minimizedDrafts.length > 0}
          onSelectMailbox={pushToInbox}
          onAddAccount={() => setShowAddAccount(true)}
          onToggleTheme={handleToggleTheme}
          onOpenSettings={(route, accId) => openSettingsAt(route ?? 'root', accId ?? null)}
          onComposePress={() => openNewCompose()}
          appVersion={appVersion}
          updateAvailableVersion={availableRelease?.version ?? null}
          checkingUpdate={checkingUpdate}
          onCheckUpdates={() => void handleManualCheckUpdates()}
        />
        <Animated.View
          pointerEvents="none"
          style={[styles.dimOverlay, mailboxesDimStyle]}
        />
      </Animated.View>

      {/* Layer 2: Inbox Screen (NO outer Pan wrapper — SwipeableMailRow works 100% freely!) */}
      {inboxEverMounted && (
        <Animated.View
          pointerEvents={inboxOpen ? 'auto' : 'none'}
          style={[styles.inboxOverlay, inboxSlideStyle]}
        >
          <InboxScreen
            theme={theme}
            swipeRightAction={settings.swipeRightAction}
            swipeLeftAction={settings.swipeLeftAction}
            inboxViewMode={settings.inboxViewMode ?? 'categories'}
            previewLines={settings.previewLines}
            showToCcLabels={settings.showToCcLabels}
            showContactPhotosSetting={settings.showContactPhotos}
            showInboxAttachmentChips={Boolean(settings.showInboxAttachmentChips)}
            askBeforeDeleting={settings.askBeforeDeleting}
            organizeByThread={settings.organizeByThread}
            syncWindowDays={settings.syncWindowDays}
            onChangeSyncWindow={(days) => handleChangeSyncWindow(days)}
            undoRemainingSec={pendingUndo ? undoRemainingSec : 0}
            hasMinimizedDrafts={minimizedDrafts.length > 0}
            onCancelUndoSend={handleCancelUndoSend}
            onBackToMailboxes={popToMailboxes}
            onOpenMessage={(id, orderedIds) => {
              const storeNow = useMailStore.getState();
              const instantHit =
                storeNow.messages.find((m) => m.id === id) ??
                storeNow.searchResults.find((m) => m.id === id) ??
                null;
              if (instantHit) {
                prevSelectedIdRef.current = id;
                setRenderedReaderMsg(instantHit);
              }
              readerProgress.value = withSpring(1, IOS_NAV_SPRING);
              setReaderListIds(orderedIds);
              void openMessage(id).catch(() => {});
            }}
            onReplyMessage={(msg, mode) => void handleReplyAction(msg, mode, [])}
            onComposePress={openNewCompose}
            onOpenSettings={(accId, route) =>
              openSettingsAt(route ?? (accId ? 'account_detail' : 'root'), accId ?? null)
            }
            onToggleTheme={handleToggleTheme}
            appVersion={appVersion}
            updateAvailableVersion={availableRelease?.version ?? null}
            checkingUpdate={checkingUpdate}
            onCheckUpdates={() => void handleManualCheckUpdates()}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.dimOverlay, inboxDimForReaderStyle]}
          />
          <GestureDetector gesture={edgeSwipeBack}>
            <View style={styles.leftEdgeSwipeZone} />
          </GestureDetector>
        </Animated.View>
      )}

      {/* Layer 3: Full-Bleed Apple Mail Thread Reader (True iOS Right-to-Left Parallax Push + Edge Swipe-Back!) */}
      {renderedReaderMsg && (
        <Animated.View style={[styles.inboxOverlay, readerSlideStyle]}>
          <ThreadReaderModal
            visible={selectedMessage !== null}
            initialMessage={renderedReaderMsg}
            theme={theme}
            blockRemoteDefault={settings.blockRemoteImages}
            askBeforeDeleting={settings.askBeforeDeleting}
            accountFolders={foldersByAccount[renderedReaderMsg.accountId] ?? []}
            threadOrder={settings.threadOrder}
            defaultBrowser={settings.defaultBrowser}
            hasPrevMessage={readerListIds.indexOf(renderedReaderMsg.id) > 0}
            hasNextMessage={
              readerListIds.indexOf(renderedReaderMsg.id) >= 0 &&
              readerListIds.indexOf(renderedReaderMsg.id) < readerListIds.length - 1
            }
            onNavigatePrev={() => {
              const idx = readerListIds.indexOf(renderedReaderMsg.id);
              if (idx > 0 && readerListIds[idx - 1]) {
                void openMessage(readerListIds[idx - 1]!).catch(() => {});
              }
            }}
            onNavigateNext={() => {
              const idx = readerListIds.indexOf(renderedReaderMsg.id);
              if (idx >= 0 && idx < readerListIds.length - 1 && readerListIds[idx + 1]) {
                void openMessage(readerListIds[idx + 1]!).catch(() => {});
              }
            }}
            onComposeNew={() => openNewCompose()}
            onMoveToFolder={(msg, folderFullName) => void moveMessagesTo([msg], folderFullName)}
            onCategorizeSender={(em, cat) => void categorizeSender(em, cat)}
            onBlockSender={(em) => void blockSender(em)}
            onClose={dismissReaderAnimated}
            onReplyAction={(msg, mode, atts) => void handleReplyAction(msg, mode, atts)}
            onToggleSeen={(msg) => void markSeen([msg], !msg.isSeen)}
            onToggleFlag={(msg) => void setFlag([msg], !msg.isFlagged, msg.flagColor)}
            onArchive={(msg) => void archiveMessages([msg])}
            onTrash={(msg) => void trashMessages([msg])}
          />
          <GestureDetector gesture={readerEdgeSwipeBack}>
            <View style={styles.readerEdgeSwipeZone} />
          </GestureDetector>
        </Animated.View>
      )}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: '#FFFFFF', zIndex: 55 },
          stageElevationTintStyle,
        ]}
      />
      </Animated.View>

      {/* Exact iOS 26 Animated Minimized Compose Sheet Bar (`4311.webp`: Subject or New Message) */}
      <Animated.View
        pointerEvents={minimizedDrafts.length > 0 ? 'auto' : 'none'}
        style={[
          styles.dockedDraftWrap,
          minimizedDockAnimStyle,
        ]}
      >
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            if (minimizedDrafts.length === 1 && minimizedDrafts[0]) {
              setActiveDraftId(minimizedDrafts[0].id);
            } else if (minimizedDrafts.length > 1) {
              setShowDraftStackPicker(true);
            }
          }}
          onLongPress={() => {
            if (minimizedDrafts.length > 0) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowDraftStackPicker(true);
            }
          }}
          style={[
            styles.dockedDraftBar,
            {
              paddingBottom: Math.max(insets.bottom, 12),
              minHeight: minimizedDraftBarH,
              backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
              borderTopColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.08)',
              borderLeftColor: isDark ? 'rgba(255,255,255,0.14)' : 'transparent',
              borderRightColor: isDark ? 'rgba(255,255,255,0.14)' : 'transparent',
              borderTopWidth: 1,
              borderLeftWidth: isDark ? StyleSheet.hairlineWidth : 0,
              borderRightWidth: isDark ? StyleSheet.hairlineWidth : 0,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.dockedDraftText,
              { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
            ]}
          >
            {minimizedDrafts.length === 1
              ? minimizedDrafts[0]?.subject.trim() || 'New Message'
              : minimizedDrafts.length > 1
                ? `${minimizedDrafts.length} Drafts`
                : 'New Message'}
          </Text>
        </Pressable>
      </Animated.View>

      {/* Exact iOS 26 3D Stacked Draft Card Deck (`4242.webp`) */}
      <DraftCardDeckModal
        visible={showDraftStackPicker}
        drafts={openDrafts}
        accounts={accounts}
        inboxTitle={activeFilter.title.toUpperCase() === 'INBOX' ? 'Inbox' : activeFilter.title}
        latestPreviewSender={messages[0] ? formatSenderDisplayName(messages[0].fromName, messages[0].fromEmail) : undefined}
        latestPreviewSubject={messages[0]?.subject}
        theme={theme}
        onSelectDraft={(id) => {
          setShowDraftStackPicker(false);
          setActiveDraftId(id);
        }}
        onDiscardDraft={handleDiscardDraft}
        onComposeNew={openNewCompose}
        onCloseToInbox={() => setShowDraftStackPicker(false)}
      />

      {/* Authentic iOS 26 Card Sheet for Add Account */}
      {renderAddAccountSheet && (
        <IosCardSheet
          visible={showAddAccount}
          theme={theme}
          backgroundColor={theme.sheetGrouped}
          parentRecession={sheetRecession}
          onDismiss={() => setShowAddAccount(false)}
        >
          <AccountOnboardingScreen
            theme={theme}
            existingAccountCount={accounts.length}
            onCancel={() => setShowAddAccount(false)}
            onSuccess={() => {
              void (async () => {
                await bootstrap().catch(() => {});
                setShowAddAccount(false);
                setInboxEverMounted(true);
                setInboxOpen(true);
                navProgress.value = 1;
                setShowWelcomePage(true);
                // Immediately fetch emails in background so Inbox is ALREADY populated when the wave opens!
                void triggerSync().catch(() => {});
              })();
            }}
          />
        </IosCardSheet>
      )}

      {/* iOS 26 Glass Dialog: Forward With or Without Attachments */}
      <IosGlassPopover
        visible={forwardAttPrompt !== null}
        theme={theme}
        title="Include Attachments?"
        subtitle={
          forwardAttPrompt
            ? `This email has ${forwardAttPrompt.count} attachment(s).`
            : ''
        }
        centered
        pillLayout
        onClose={() => setForwardAttPrompt(null)}
        items={[
          {
            id: 'include',
            label: 'Include',
            primary: true,
            onPress: () => forwardAttPrompt?.onChoose(true),
          },
          {
            id: 'without',
            label: 'Without',
            onPress: () => forwardAttPrompt?.onChoose(false),
          },
        ]}
      />

      {/* iOS 26 Option C Liquid Glass In-App Update Popup */}
      {showUpdatePopup && (
        <AppUpdateGlassModal
          visible={showUpdatePopup}
          release={availableRelease}
          autoStartDownload={autoStartUpdateDownload}
          theme={theme}
          groupId={activeGlassGroup}
          onClose={() => {
            setShowUpdatePopup(false);
            setAutoStartUpdateDownload(false);
          }}
        />
      )}

      {/* iOS 26 Glass Notice Popover */}
      <IosGlassPopover
        visible={appNotice !== null}
        theme={theme}
        groupId={activeGlassGroup}
        title={appNotice?.title}
        subtitle={appNotice?.subtitle}
        centered
        pillLayout
        onClose={() => setAppNotice(null)}
        items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
      />

      {/* Full Minimizable Apple Mail Compose Sheet */}
      {renderComposeSheet && (
        <ComposeSheetModal
          visible={activeDraft !== null}
          parentRecession={sheetRecession}
          draft={activeDraft}
          accounts={accounts}
          theme={theme}
          onChangeDraft={handleUpdateDraft}
          onMinimize={() => setActiveDraftId(null)}
          onDiscard={handleDiscardDraft}
          onSaveDraftAndClose={handleSaveDraftAndClose}
          onSend={handleSendWithUndo}
        />
      )}

      {/* Settings Screen (Next pass will sculpt its options & UI separately) */}
      {renderSettingsSheet && (
        <SettingsScreen
          visible={showSettings}
          initialRoute={settingsRoute}
          focusAccountId={settingsAccountId}
          parentRecession={sheetRecession}
          theme={theme}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onChangeSyncWindow={handleChangeSyncWindow}
          onAddAccount={() => setShowAddAccount(true)}
          onReplayWelcome={() => { setShowSettings(false); setInboxEverMounted(true); setInboxOpen(true); navProgress.value = 1; setShowWelcomePage(true); }}
          appVersion={appVersion}
          updateAvailableVersion={availableRelease?.version ?? null}
          checkingUpdate={checkingUpdate}
          onCheckUpdates={() => void handleManualCheckUpdates()}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Global 120Hz Liquid Glass Wave / Aurora / Gather Overlay (yields when Settings sheet is open) */}
      {!showSettings && !showWelcomePage && (
        <LiquidGlassWaveOverlay
          groupId={activeGlassGroup}
          isDark={isDark}
          palette={globalWave.lastWave.id > 0 ? globalWave.lastWave.palette : globalWave.auroraPalette}
          waveType={globalWave.lastWave.type}
          triggerId={globalWave.lastWave.id}
          gatherTriggerId={globalWave.lastGather.id}
          auroraEnabled={globalWave.auroraEnabled}
          cornerRadius={38}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
      )}

      {/* Global Stacked Liquid Glass Toaster (floats above Inbox, Reader, Compose & Settings) */}
      <GlassToaster
        groupId={showSettings ? 'mail_settings' : activeGlassGroup}
        isDark={isDark}
        topOffset={Math.max(insets.top + 10, 52)}
      />

      {/* Post-Login Liquid Glass Welcome Page ("Slide to explore" -> Radial AGSL Wave Reveal into live Inbox!) */}
      {showWelcomePage && (
        <WelcomeGlassScreen
          visible={showWelcomePage}
          theme={theme}
          accountEmail={accounts[0]?.email ?? null}
          accountName={accounts[0]?.displayName ?? null}
          appVersion={appVersion}
          onPrepareInbox={async () => {
            const st = useMailStore.getState();
            if (st.messages.length > 0) return;
            if (!st.isSyncing) {
              void triggerSync().catch(() => {});
            }
            // Wait smoothly up to 2.8s during the "Opening" spinner for first batch of emails to land
            const deadline = Date.now() + 2800;
            while (Date.now() < deadline) {
              const cur = useMailStore.getState();
              if (cur.messages.length > 0 || !cur.isSyncing) break;
              await new Promise((r) => setTimeout(r, 120));
            }
          }}
          onToggleTheme={handleToggleTheme}
          onEnterInbox={() => {
            setShowWelcomePage(false);
            setInboxEverMounted(true);
            setInboxOpen(true);
            navProgress.value = 1;
            void (async () => {
              try {
                const db = await getDatabase();
                await db.runAsync(
                  `INSERT INTO app_settings (key, value) VALUES (?, ?)
                   ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
                  ['welcome_glass_seen_v1', '1']
                );
              } catch {
                // Ignore
              }
            })();
          }}
        />
      )}

      {/* Biometric / PIN Lock Overlay */}
      {isLocked && (
        <AppLockOverlay
          visible={isLocked}
          theme={theme}
          groupId={activeGlassGroup}
          biometricEnabled={settings.biometricLockEnabled}
          pinEnabled={settings.pinLockEnabled}
          onUnlock={() => setIsLocked(false)}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  recedeStage: { flex: 1, overflow: 'hidden' },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  inboxOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    boxShadow: '-8px 0px 26px -4px rgba(0, 0, 0, 0.48)',
  },
  minimizedDraftWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  minimizedContainer: {
    width: '100%',
    maxWidth: 350,
  },
  minimizedPill: {
    height: 42,
    paddingHorizontal: 16,
  },
  minimizedContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  minimizedTitle: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  undoPill: {
    height: 46,
    paddingHorizontal: 18,
  },
  undoContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  undoLabel: { fontSize: 14, fontWeight: '600', includeFontPadding: false },
  undoBtn: { paddingVertical: 6, paddingHorizontal: 10 },
  undoBtnText: { fontSize: 15, fontWeight: '700', includeFontPadding: false },
  draftStackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  diagBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  diagCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 8,
  },
  diagTitle: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  leftEdgeSwipeZone: {
    position: 'absolute',
    left: 0,
    top: 64,
    bottom: 64,
    width: 28,
    zIndex: 50,
  },
  readerEdgeSwipeZone: {
    position: 'absolute',
    left: 0,
    top: 64,
    bottom: 64,
    width: 28,
    zIndex: 50,
  },
  dockedDraftWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 80,
  },
  dockedDraftBar: {
    width: '100%',
    paddingTop: 14,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: StyleSheet.hairlineWidth,
    boxShadow: '0px -6px 20px -4px rgba(0, 0, 0, 0.30)',
  },
  dockedDraftText: {
    fontSize: 16.5,
    fontWeight: '600',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
});



