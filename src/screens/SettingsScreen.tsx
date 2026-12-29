import { GlassStyleSlider } from '../components/GlassStyleSlider';
import { GLASS_STYLE_LABELS, setGlassStyleMode, useGlassStyleMode } from '../theme/glassPreset';
import { formatClockTime, formatHourLabel, setTimeFormatPreference, useTimeFormat } from '../utils/timeFormat';
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Sharing from 'expo-sharing';
import Animated, { Extrapolation, FadeIn, FadeOut, LinearTransition, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { SmoothAccordion } from '../components/SmoothAccordion';
import {
  isLiquidGlassNativeAvailable,
  isLiquidGlassV4Available,
  isLiquidGlassWaveAvailable,
  LiquidGlassBackdrop,
  LiquidGlassWaveOverlay,
  type WavePaletteName,
  type WaveType,
  dismissUndoSendHyperIsland,
  getLiveUpdateDiagnostics,
  hasDeferredAppIconNative,
  openLiveUpdateSettings,
  setNativeAppIconStyle,
  showUndoSendHyperIsland,
} from '../../modules/liquid-glass';
import { LiquidGlassLabModal } from '../components/liquid-glass/LiquidGlassLabModal';
import { useLiquidGlassWaveState } from '../components/liquid-glass/waveController';
import {
  getAngusMailEngineVersion,
  isAngusMailNativeAvailable,
} from '../../modules/angus-mail';
import {
  clearAppLockPin,
  getAppLockPin,
  saveAppLockPin,
} from '../components/AppLockOverlay';
import { AppleGlassCapsule } from '../components/AppleMailGlass';
import { IosCardSheet } from '../components/IosCardSheet';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { IosSwitch } from '../components/IosSwitch';
import { APP_ICON_PREVIEW_SOURCES } from '../constants/appIcons';
import { MailAttachmentPickerSheet } from '../components/MailAttachmentPickerSheet';
import { normalizeSignatureToHtml, RichSignatureEditor } from '../components/RichSignatureEditor';
import { SfMailIcon, type SfMailIconName } from '../components/SfMailIcons';
import {
  exportSettingsBackupJson,
  getStorageStats,
  importSettingsBackupJson,
  listBlockedSenders,
  optimizeDatabaseMaintenance,
  unblockSenderLocal,
  updateAccountSignature,
  updateAllAccountsSignature,
  type StorageStats,
} from '../db/phase4Db';
import {
  getBackgroundSyncStatusLabel,
  syncBackgroundTaskRegistration,
} from '../services/backgroundSync';
import {
  getContactsSyncDiagnostics,
  refreshAllBrandLogoCaches,
  syncDeviceContactsCache,
  type ContactsSyncDiagnostics,
} from '../services/contactAvatarService';
import { initializeNotifications } from '../services/notificationService';
import { protocolLabel } from '../services/providerPresets';
import { useShallow } from 'zustand/react/shallow';
import { useMailStore } from '../store/mailStore';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { isWithinQuietHours } from '../utils/notificationPolicy';
import {
  APP_ICON_STYLES,
  formatAppIconLabel,
  formatSyncWindowLabel,
  type AppIconStyleId,
  SYNC_WINDOW_OPTIONS,
  type AppSettings,
  LockTimeoutSeconds,
  PreviewLinesOption,
  SwipeActionType,
  type SyncWindowDaysOption,
  UndoSendSecondsOption,
} from '../types/settings';
import {
  clearAiSummaryCache,
  DEFAULT_AI_CONFIG,
  defaultModelForProvider,
  getAiApiKey,
  listAvailableGeminiModels,
  loadAiSummaryConfig,
  saveAiApiKey,
  saveAiSummaryConfig,
  testAiSummaryConnection,
  type AiProviderId,
  type AiSummaryConfig,
} from '../services/aiSummaryService';
import { getAccountMailboxTitle } from '../utils/accountDisplay';
import { encodeBase64Utf8 } from '../utils/base64';
import { getCacheRootUri, readFileAsUtf8, writeBase64ToFile } from '../utils/fsBridge';

export type SettingsRoute =
  | 'root'
  | 'accounts'
  | 'account_detail'
  | 'notifications'
  | 'fetch'
  | 'inbox_view'
  | 'preview'
  | 'time_format'
  | 'glass_style'
  | 'app_icon'
  | 'swipe'
  | 'swipe_left'
  | 'swipe_right'
  | 'privacy'
  | 'browser'
  | 'blocked'
  | 'undo'
  | 'signature'
  | 'default_account'
  | 'applock'
  | 'backup'
  | 'ai_summaries'
  | 'storage';

interface Props {
  visible: boolean;
  initialRoute?: SettingsRoute;
  focusAccountId?: string | null;
  parentRecession?: SharedValue<number>;
  theme: MailThemeTokens;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onChangeSyncWindow: (days: SyncWindowDaysOption, accountId?: string) => void;
  onAddAccount: () => void;
  onReplayWelcome?: () => void;
  appVersion?: string;
  updateAvailableVersion?: string | null;
  checkingUpdate?: boolean;
  onCheckUpdates?: () => void;
  onClose: () => void;
}

const SWIPE_LABELS: Record<SwipeActionType, string> = {
  toggle_seen: 'Mark as Read',
  flag: 'Flag',
  archive: 'Archive',
  trash: 'Trash',
  snooze: 'Remind Me',
};

const SWIPE_OPTIONS: SwipeActionType[] = ['toggle_seen', 'flag', 'archive', 'trash', 'snooze'];

const ROUTE_TITLES: Record<SettingsRoute, string> = {
  root: 'Mail',
  accounts: 'Mail Accounts',
  account_detail: 'Account',
  notifications: 'Notifications',
  fetch: 'Fetch New Data',
  inbox_view: 'Inbox View',
  preview: 'Preview',
  time_format: 'Time Format',
  glass_style: 'Glass Style',
  app_icon: 'App Icon',
  swipe: 'Swipe Options',
  swipe_left: 'Swipe Left',
  swipe_right: 'Swipe Right',
  privacy: 'Privacy Protection',
  browser: 'Default Browser',
  blocked: 'Blocked Senders',
  undo: 'Undo Send Delay',
  signature: 'Signature',
  default_account: 'Default Account',
  applock: 'App Lock',
  backup: 'Backup & Restore',
  ai_summaries: 'AI & OTP',
  storage: 'Storage & Engine',
};

function formatPreviewLabel(lines: PreviewLinesOption): string {
  if (lines === 0) return 'None';
  return lines === 1 ? '1 Line' : `${lines} Lines`;
}

function formatUndoLabel(sec: UndoSendSecondsOption): string {
  return sec === 0 ? 'Off' : `${sec} Seconds`;
}

function formatHour(h: number): string {
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${period}`;
}

export const SettingsScreen: React.FC<Props> = ({
  visible,
  initialRoute = 'root',
  focusAccountId = null,
  parentRecession,
  theme,
  settings,
  onUpdateSettings,
  onChangeSyncWindow,
  onAddAccount,
  onReplayWelcome,
  appVersion = '1.0.0',
  updateAvailableVersion = null,
  checkingUpdate = false,
  onCheckUpdates,
  onClose,
}) => {
  const timeFormat = useTimeFormat();
  const glassStyleMode = useGlassStyleMode();
  const {
    accounts,
    dbHealth,
    idleStatusByAccount,
    isSyncing,
    triggerSync,
    refreshLocalState,
    deleteAccountById,
  } = useMailStore(
    useShallow((s) => ({
      accounts: s.accounts,
      dbHealth: s.dbHealth,
      idleStatusByAccount: s.idleStatusByAccount,
      isSyncing: s.isSyncing,
      triggerSync: s.triggerSync,
      refreshLocalState: s.refreshLocalState,
      deleteAccountById: s.deleteAccountById,
    }))
  );

  const [routeStack, setRouteStack] = useState<SettingsRoute[]>(['root']);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(focusAccountId);
  const pageSlideX = useSharedValue(0);
  const settingsScrollY = useSharedValue(0);
  const onSettingsScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      settingsScrollY.value = ev.contentOffset.y;
    },
  });
  const rootCompactTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(settingsScrollY.value, [64, 108], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(settingsScrollY.value, [64, 108], [5, 0], Extrapolation.CLAMP) },
    ],
  }));
  const pageOpacity = useSharedValue(1);
  const pageAnimStyle = useAnimatedStyle(() => ({
    opacity: pageOpacity.value,
    transform: [{ translateX: pageSlideX.value }],
  }));
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [contactsDiag, setContactsDiag] = useState<ContactsSyncDiagnostics>(() => getContactsSyncDiagnostics());
  const [bgStatus, setBgStatus] = useState('Checking...');
  const [blockedSenders, setBlockedSenders] = useState<string[]>([]);
  const [aiConfig, setAiConfig] = useState<AiSummaryConfig>(DEFAULT_AI_CONFIG);
  const [aiApiKey, setAiApiKey] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [geminiModels, setGeminiModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);

  // Signature sub-page state (preserves full Rich HTML + embedded logo images!)
  const [sigMode, setSigMode] = useState<'all' | 'per_account'>('per_account');
  const [allSigDraft, setAllSigDraft] = useState('Sent from My Mail');
  const [perAccSigs, setPerAccSigs] = useState<Record<string, string>>({});
  const sigSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sigDirtyRef = useRef(false);

  // PIN creation modal & iOS Glass info/confirm popover
  const [showPinSheet, setShowPinSheet] = useState(false);
  const [pinSheetMode, setPinSheetMode] = useState<'set' | 'verify_disable'>('set');
  const [showRestorePicker, setShowRestorePicker] = useState(false);
  const [quietHourTarget, setQuietHourTarget] = useState<'start' | 'end' | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [notice, setNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [showGlassLab, setShowGlassLab] = useState(false);
  const [auroraEnabled, setAuroraEnabled] = useState(false);
  const [wavePalette, setWavePalette] = useState<WavePaletteName>('colorful');
  const [waveTrigger, setWaveTrigger] = useState<{ id: number; type: WaveType }>({ id: 0, type: 'vertical' });
  const [gatherTriggerId, setGatherTriggerId] = useState(0);
  const globalWave = useLiquidGlassWaveState();
  const [confirmRemoveAcc, setConfirmRemoveAcc] = useState<{ id: string; label: string } | null>(null);

  const currentRoute = routeStack[routeStack.length - 1] ?? 'root';
  const parentRoute = routeStack.length > 1 ? routeStack[routeStack.length - 2] : null;
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  // Initialize routeStack & diagnostics ONLY when Settings sheet opens/closes (NEVER on background sync!)
  useEffect(() => {
    if (!visible) {
      setRouteStack(['root']);
      return;
    }
    if (focusAccountId && initialRoute === 'account_detail') {
      setSelectedAccountId(focusAccountId);
      setRouteStack(['root', 'account_detail']);
    } else if (initialRoute && initialRoute !== 'root') {
      setRouteStack(['root', initialRoute]);
    } else {
      setRouteStack(['root']);
    }
    void Promise.all([
      getStorageStats(),
      getBackgroundSyncStatusLabel(),
      listBlockedSenders(),
      loadAiSummaryConfig(),
      getAiApiKey(),
    ]).then(([st, bg, blocked, aiCfg, savedKey]) => {
      setStats(st);
      setBgStatus(bg);
      setBlockedSenders(blocked);
      setAiConfig(aiCfg);
      setAiApiKey(savedKey);
      setContactsDiag(getContactsSyncDiagnostics());
    });

    const accList = accountsRef.current;
    const sigMap: Record<string, string> = {};
    for (const acc of accList) {
      sigMap[acc.id] = acc.signatureHtml || 'Sent from My Mail';
    }
    setPerAccSigs(sigMap);
    if (accList[0]) {
      setAllSigDraft(accList[0].signatureHtml || 'Sent from My Mail');
    }
    sigDirtyRef.current = false;
  }, [visible, initialRoute, focusAccountId]);

  // Keep signature drafts fresh if accounts change while not actively editing (ZERO route reset!)
  useEffect(() => {
    if (!visible || sigDirtyRef.current) return;
    const sigMap: Record<string, string> = {};
    for (const acc of accounts) {
      sigMap[acc.id] = acc.signatureHtml || 'Sent from My Mail';
    }
    setPerAccSigs(sigMap);
    if (accounts[0]) {
      setAllSigDraft(accounts[0].signatureHtml || 'Sent from My Mail');
    }
  }, [visible, accounts]);

  const pushRoute = (next: SettingsRoute) => {
    void Haptics.selectionAsync();
    settingsScrollY.value = 0;
    pageSlideX.value = 34;
    pageOpacity.value = 0.25;
    setRouteStack((prev) => [...prev, next]);
    pageSlideX.value = withSpring(0, { damping: 26, stiffness: 360, mass: 0.7 });
    pageOpacity.value = withTiming(1, { duration: 170 });
  };

  const flushSignaturesNow = async (
    modeOverride?: 'all' | 'per_account',
    allHtmlOverride?: string,
    perMapOverride?: Record<string, string>
  ) => {
    if (sigSaveTimerRef.current) {
      clearTimeout(sigSaveTimerRef.current);
      sigSaveTimerRef.current = null;
    }
    const mode = modeOverride ?? sigMode;
    const allVal = normalizeSignatureToHtml(allHtmlOverride ?? allSigDraft);
    const mapVal = perMapOverride ?? perAccSigs;
    if (mode === 'all') {
      await updateAllAccountsSignature(allVal);
    } else {
      for (const acc of accounts) {
        const html = normalizeSignatureToHtml(mapVal[acc.id] ?? acc.signatureHtml ?? '');
        await updateAccountSignature(acc.id, html);
      }
    }
    sigDirtyRef.current = false;
    await refreshLocalState();
  };

  const scheduleSignatureAutoSave = (
    mode: 'all' | 'per_account',
    nextAll: string,
    nextMap: Record<string, string>
  ) => {
    sigDirtyRef.current = true;
    if (sigSaveTimerRef.current) clearTimeout(sigSaveTimerRef.current);
    sigSaveTimerRef.current = setTimeout(() => {
      void flushSignaturesNow(mode, nextAll, nextMap);
    }, 320);
  };

  const handleCloseWithSave = () => {
    if (currentRoute === 'signature' || currentRoute === 'account_detail' || sigDirtyRef.current) {
      void flushSignaturesNow().finally(() => onClose());
    } else {
      onClose();
    }
  };

  const popRoute = () => {
    if (currentRoute === 'signature' || currentRoute === 'account_detail' || sigDirtyRef.current) {
      void flushSignaturesNow();
    }
    void Haptics.selectionAsync();
    settingsScrollY.value = 0;
    pageSlideX.value = -24;
    pageOpacity.value = 0.35;
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    pageSlideX.value = withSpring(0, { damping: 26, stiffness: 360, mass: 0.7 });
    pageOpacity.value = withTiming(1, { duration: 150 });
  };

  const patch = (partial: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...partial });
  };

  const toggleBiometric = async (val: boolean) => {
    if (val) {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        setNotice({
          title: 'Biometrics Unavailable',
          subtitle: 'Set up Fingerprint or Face Unlock in Android Settings first.',
        });
        return;
      }
      const auth = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Verify Biometrics to Enable Lock',
      });
      if (!auth.success) return;
    } else {
      const auth = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Verify Biometrics to Disable Lock',
      });
      if (!auth.success) return;
    }
    patch({ biometricLockEnabled: val });
  };

  const togglePin = async (val: boolean) => {
    if (val) {
      const existing = await getAppLockPin();
      if (!existing) {
        setPinDraft('');
        setPinSheetMode('set');
        setShowPinSheet(true);
        return;
      }
      patch({ pinLockEnabled: true });
    } else {
      const existing = await getAppLockPin();
      if (!existing) {
        patch({ pinLockEnabled: false });
        return;
      }
      setPinDraft('');
      setPinSheetMode('verify_disable');
      setShowPinSheet(true);
    }
  };

  const saveNewPin = async () => {
    if (!/^\d{4}$/.test(pinDraft)) {
      setNotice({ title: 'Invalid PIN', subtitle: 'Please enter exactly 4 digits.' });
      return;
    }
    if (pinSheetMode === 'verify_disable') {
      const existing = await getAppLockPin();
      if (existing && pinDraft !== existing) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        setPinDraft('');
        setNotice({ title: 'Incorrect PIN', subtitle: 'Enter your current 4-digit PIN to disable PIN Lock.' });
        return;
      }
      await clearAppLockPin();
      setShowPinSheet(false);
      patch({ pinLockEnabled: false });
      return;
    }
    await saveAppLockPin(pinDraft);
    setShowPinSheet(false);
    patch({ pinLockEnabled: true });
  };

  const toggleBackgroundSync = async (val: boolean) => {
    patch({ backgroundSyncEnabled: val });
    const res = await syncBackgroundTaskRegistration(val, settings.backgroundSyncMinutes);
    setBgStatus(res.statusText);
  };

  const selectBgInterval = async (minutes: 15 | 30 | 60) => {
    void Haptics.selectionAsync();
    patch({ backgroundSyncMinutes: minutes, backgroundSyncEnabled: true });
    const res = await syncBackgroundTaskRegistration(true, minutes);
    setBgStatus(res.statusText);
  };

  const [testingLiveUpdate, setTestingLiveUpdate] = useState(false);

  const handleTestLiveUpdates = () => {
    if (testingLiveUpdate) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setTestingLiveUpdate(true);
    let sec = 8;
    const ok = showUndoSendHyperIsland('Live Update Demo', sec, 8);
    const diag = getLiveUpdateDiagnostics();
    if (!ok || !diag.notificationsEnabled) {
      setTestingLiveUpdate(false);
      setNotice({
        title: 'Notifications Blocked',
        subtitle: 'Enable notifications for My Mail in Android Settings first.',
      });
      return;
    }
    if (diag.sdkInt >= 36 && !diag.canPostPromoted) {
      setNotice({
        title: 'Enable Live Updates Permission',
        subtitle: `API ${diag.sdkInt} detected, Promotable=${diag.hasPromotableCharacteristics ? 'YES' : 'NO'}, but Android "Live updates" permission is OFF for this app. Tap "Live Updates Permission" below to turn it ON!`,
      });
    } else {
      setNotice({
        title: 'Live Update Active (8s)',
        subtitle: `Go to Home Screen now to see the pill! (API ${diag.sdkInt} · Promoted=${diag.canPostPromoted ? 'ON' : 'OFF'} · Promotable=${diag.hasPromotableCharacteristics ? 'YES' : 'NO'})`,
      });
    }
    const timer = setInterval(() => {
      sec -= 1;
      if (sec <= 0) {
        clearInterval(timer);
        dismissUndoSendHyperIsland();
        setTestingLiveUpdate(false);
      } else {
        showUndoSendHyperIsland('Live Update Demo', sec, 8);
      }
    }, 1000);
  };

  const toggleNotifications = async (val: boolean) => {
    if (val) {
      const ok = await initializeNotifications();
      if (!ok) {
        setNotice({
          title: 'Permission Needed',
          subtitle: 'Enable notifications for My Mail in Android Settings.',
        });
        return;
      }
    }
    patch({ notificationsEnabled: val });
  };

  const handleExportBackup = async () => {
    void Haptics.selectionAsync();
    try {
      const json = await exportSettingsBackupJson();
      const destUri = `${getCacheRootUri()}my_mail_settings_backup_${Date.now()}.json`;
      await writeBase64ToFile(destUri, encodeBase64Utf8(json));
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(destUri, {
          mimeType: 'application/json',
          dialogTitle: 'Save My Mail Settings Backup',
        });
      } else {
        setNotice({ title: 'Backup Saved', subtitle: destUri });
      }
    } catch (err) {
      setNotice({
        title: 'Backup Error',
        subtitle: err instanceof Error ? err.message : 'Export failed.',
      });
    }
  };

  const handleImportBackup = () => {
    void Haptics.selectionAsync();
    setShowRestorePicker(true);
  };

  const handleRestoreFromPickedFile = async (items: Array<{ uri: string }>) => {
    const first = items[0];
    if (!first) return;
    try {
      const content = await readFileAsUtf8(first.uri, 500_000);
      const restored = await importSettingsBackupJson(content);
      onUpdateSettings(restored);
      await refreshLocalState();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNotice({
        title: 'Backup Restored',
        subtitle: 'Settings, VIP senders, category rules & signatures have been restored.',
      });
    } catch (err) {
      setNotice({
        title: 'Restore Failed',
        subtitle: err instanceof Error ? err.message : 'Invalid JSON backup file.',
      });
    }
  };

  const handleOptimizeDb = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await optimizeDatabaseMaintenance();
    const fresh = await getStorageStats();
    setStats(fresh);
    setNotice({
      title: 'Storage Optimized',
      subtitle: 'Attachment cache cleared and SQLite WAL database compacted.',
    });
  };

  const defaultAccount =
    accounts.find((a) => a.id === settings.defaultAccountId) ?? accounts[0] ?? null;
  const defaultAccountLabel = defaultAccount
    ? getAccountMailboxTitle(defaultAccount, accounts)
    : 'None';

  const appLockSummary =
    settings.biometricLockEnabled && settings.pinLockEnabled
      ? 'Biometrics & PIN'
      : settings.biometricLockEnabled
        ? 'Biometrics'
        : settings.pinLockEnabled
          ? 'PIN'
          : 'Off';

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetGrouped}
      parentRecession={parentRecession}
      onDismiss={handleCloseWithSave}
    >
      <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
        <LiquidGlassBackdrop
          groupId="mail_settings"
          style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
        >
        <Animated.View style={[styles.root, pageAnimStyle]}>
        <Animated.ScrollView
          overScrollMode="never"
          onScroll={onSettingsScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[styles.scrollPad, { paddingTop: 58 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
        >
          {/* ================= ROOT: iOS 26 MAIL SETTINGS ================= */}
          {currentRoute === 'root' && (
            <>
              {/* Hero Header Card (iOS 26 Apps → Mail style) */}
              <View style={[styles.heroCard, { backgroundColor: theme.sheetCard }]}>
                <Image
                  source={APP_ICON_PREVIEW_SOURCES[settings.appIconStyle ?? 'm3']}
                  style={styles.mailBadgeImg}
                  resizeMode="cover"
                />
                <Text
                  style={[
                    styles.heroName,
                    { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
                  ]}
                >
                  Mail
                </Text>
                <Text
                  style={[
                    styles.heroDesc,
                    { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                  ]}
                >
                  Manage accounts, notifications, message previews, swipe actions, and privacy.
                </Text>
              </View>

              {/* Section 1: Accounts, Notifications, Fetch New Data */}
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <NavRow
                  theme={theme}
                  badgeIcon="at"
                  badgeColor="#0A84FF"
                  label="Mail Accounts"
                  value={String(accounts.length)}
                  onPress={() => pushRoute('accounts')}
                />
                <NavRow
                  theme={theme}
                  badgeIcon="notifications"
                  badgeColor="#FF3B30"
                  label="Notifications"
                  value={settings.notificationsEnabled ? 'On' : 'Off'}
                  onPress={() => pushRoute('notifications')}
                />
                <NavRow
                  theme={theme}
                  badgeIcon="sync"
                  badgeColor="#34C759"
                  label="Fetch New Data"
                  value={
                    settings.backgroundSyncEnabled
                      ? `${settings.backgroundSyncMinutes}m`
                      : 'Manual'
                  }
                  onPress={() => pushRoute('fetch')}
                />
                <NavRow
                  theme={theme}
                  badgeIcon="sparkles"
                  badgeColor="#BF5AF2"
                  label="AI Summaries & OTP"
                  value={aiConfig.enabled || aiConfig.otpDetectionEnabled ? (aiApiKey ? aiConfig.provider.toUpperCase() : 'Local') : 'Off'}
                  onPress={() => pushRoute('ai_summaries')}
                  isLast
                />
              </View>

              {/* Section 2: MESSAGE LIST */}
              <SectionHeader theme={theme} text="MESSAGE LIST" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <NavRow
                  theme={theme}
                  label="Inbox View"
                  value={settings.inboxViewMode === 'list' ? 'List View' : 'Categories'}
                  onPress={() => pushRoute('inbox_view')}
                />
                <NavRow
                  theme={theme}
                  label="Preview"
                  value={formatPreviewLabel(settings.previewLines)}
                  onPress={() => pushRoute('preview')}
                />
                <SwitchRow
                  theme={theme}
                  label="Show To/Cc Labels"
                  value={settings.showToCcLabels}
                  onValueChange={(v) => patch({ showToCcLabels: v })}
                />
                <SwitchRow
                  theme={theme}
                  label="Show Contact Photos"
                  value={settings.showContactPhotos}
                  onValueChange={(v) => patch({ showContactPhotos: v })}
                />
                <SwitchRow
                  theme={theme}
                  label="Attachment Chips in Inbox"
                  subtitle="Show compact file pills directly under inbox rows"
                  value={Boolean(settings.showInboxAttachmentChips)}
                  onValueChange={(v) => patch({ showInboxAttachmentChips: v })}
                />
                <NavRow
                  theme={theme}
                  label="Glass Style"
                  value={GLASS_STYLE_LABELS[glassStyleMode]}
                  onPress={() => pushRoute('glass_style')}
                />
                <NavRow
                  theme={theme}
                  badgeIcon="sparkles"
                  badgeColor="#0A84FF"
                  label="Liquid Glass Studio"
                  value="24 Demos"
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setShowGlassLab(true);
                  }}
                />
                <NavRow
                  theme={theme}
                  label="App Icon"
                  value={formatAppIconLabel(settings.appIconStyle)}
                  onPress={() => pushRoute('app_icon')}
                />
                <NavRow
                  theme={theme}
                  label="Time Format"
                  value={timeFormat === '24h' ? '24-Hour' : '12-Hour'}
                  onPress={() => pushRoute('time_format')}
                />
                <NavRow
                  theme={theme}
                  label="Swipe Options"
                  value=""
                  onPress={() => pushRoute('swipe')}
                  isLast
                />
              </View>

              {/* Section 3: MESSAGES */}
              <SectionHeader theme={theme} text="MESSAGES" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <NavRow
                  theme={theme}
                  label="Privacy Protection"
                  value={settings.blockRemoteImages ? 'On' : 'Off'}
                  onPress={() => pushRoute('privacy')}
                />
                <SwitchRow
                  theme={theme}
                  label="Ask Before Deleting"
                  value={settings.askBeforeDeleting}
                  onValueChange={(v) => patch({ askBeforeDeleting: v })}
                />
                <NavRow
                  theme={theme}
                  label="Default Browser"
                  value={settings.defaultBrowser === 'in_app' ? 'In-App' : 'System'}
                  onPress={() => pushRoute('browser')}
                  isLast
                />
              </View>

              {/* Section 4: THREADING */}
              <SectionHeader theme={theme} text="THREADING" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <SwitchRow
                  theme={theme}
                  label="Organize by Thread"
                  value={settings.organizeByThread}
                  onValueChange={(v) => patch({ organizeByThread: v })}
                />
                <SwitchRow
                  theme={theme}
                  label="Most Recent Message on Top"
                  value={settings.threadOrder === 'newest_top'}
                  onValueChange={(v) =>
                    patch({ threadOrder: v ? 'newest_top' : 'oldest_top' })
                  }
                />
                <NavRow
                  theme={theme}
                  label="Blocked"
                  value={blockedSenders.length > 0 ? String(blockedSenders.length) : ''}
                  onPress={() => pushRoute('blocked')}
                  isLast
                />
              </View>

              {/* Section 5: COMPOSING */}
              <SectionHeader theme={theme} text="COMPOSING" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <NavRow
                  theme={theme}
                  label="Undo Send Delay"
                  value={formatUndoLabel(settings.undoSendSeconds)}
                  onPress={() => pushRoute('undo')}
                />
                <NavRow
                  theme={theme}
                  label="Signature"
                  value={accounts.length > 1 ? 'Per Account' : 'Edit'}
                  onPress={() => pushRoute('signature')}
                />
                <NavRow
                  theme={theme}
                  label="Default Account"
                  value={defaultAccountLabel}
                  onPress={() => pushRoute('default_account')}
                  isLast
                />
              </View>

              {/* Section 6: SECURITY & DATA */}
              <SectionHeader theme={theme} text="SECURITY & STORAGE" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <NavRow
                  theme={theme}
                  badgeIcon="lock-closed"
                  badgeColor="#5856D6"
                  label="App Lock"
                  value={appLockSummary}
                  onPress={() => pushRoute('applock')}
                />
                <NavRow
                  theme={theme}
                  badgeIcon="cloud-download"
                  badgeColor="#0A84FF"
                  label="Backup & Restore"
                  value="JSON"
                  onPress={() => pushRoute('backup')}
                />
                <NavRow
                  theme={theme}
                  badgeIcon="hardware-chip"
                  badgeColor="#8E8E93"
                  label="Storage & Engine"
                  value={`${stats?.totalMessages ?? 0} mails`}
                  onPress={() => pushRoute('storage')}
                  isLast={!onCheckUpdates}
                />
                {onCheckUpdates && (
                  <NavRow
                    theme={theme}
                    badgeIcon="arrow-down-circle"
                    badgeColor="#30D158"
                    label={checkingUpdate ? 'Checking for Updates...' : 'Software Update'}
                    value={
                      updateAvailableVersion
                        ? `v${updateAvailableVersion}`
                        : `v${appVersion}`
                    }
                    onPress={() => {
                      if (!checkingUpdate) {
                        void Haptics.selectionAsync();
                        onCheckUpdates();
                      }
                    }}
                    isLast
                  />
                )}
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: MAIL ACCOUNTS ================= */}
          {currentRoute === 'accounts' && (
            <>
              <SectionHeader theme={theme} text="ACCOUNTS" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {accounts.map((acc, idx) => {
                  const title = getAccountMailboxTitle(acc, accounts);
                  const live = idleStatusByAccount[acc.id] ?? protocolLabel(acc.protocol);
                  return (
                    <Pressable
            unstable_pressDelay={105}
                      key={acc.id}
                      onPress={() => {
                        setSelectedAccountId(acc.id);
                        pushRoute('account_detail');
                      }}
                      style={({ pressed }) => [
                        styles.row,
                        pressed && { backgroundColor: theme.sheetCardPressed },
                        idx < accounts.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: theme.separator,
                        },
                      ]}
                    >
                      <View style={[styles.accColorDot, { backgroundColor: acc.colorHex }]} />
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.rowLabel,
                            { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                          ]}
                        >
                          {title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.rowSub,
                            { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                          ]}
                        >
                          {acc.email} · {live}
                        </Text>
                      </View>
                      <SfMailIcon name="chevron-forward" size={15.5} color={theme.textTertiary} />
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onClose();
                    onAddAccount();
                  }}
                  style={[
                    styles.row,
                    accounts.length > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: theme.separator,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: theme.accentBlue, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    Add Account
                  </Text>
                </Pressable>
              </View>
            </>
          )}


          {/* ================= SUB-PAGE: ACCOUNT DETAIL (CONTEXTUAL SETTINGS) ================= */}
          {currentRoute === 'account_detail' && (() => {
            const focusedAcc = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0];
            if (!focusedAcc) return null;
            const accTitle = getAccountMailboxTitle(focusedAcc, accounts);
            const liveState = idleStatusByAccount[focusedAcc.id] ?? protocolLabel(focusedAcc.protocol);
            return (
              <>
                <SectionHeader theme={theme} text="ACCOUNT" />
                <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                  <InfoRow theme={theme} label="Mailbox" value={accTitle} />
                  <InfoRow theme={theme} label="Address" value={focusedAcc.email} />
                  <InfoRow theme={theme} label="Connection" value={liveState} isLast />
                </View>

                <SectionHeader theme={theme} text="SYNC & OFFLINE CACHE" />
                <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                  {SYNC_WINDOW_OPTIONS.map((opt, idx, arr) => (
                    <CheckRow
                      key={opt.days}
                      theme={theme}
                      label={opt.label}
                      checked={settings.syncWindowDays === opt.days}
                      isLast={idx === arr.length - 1}
                      onPress={() => onChangeSyncWindow(opt.days, focusedAcc.id)}
                    />
                  ))}
                </View>

                <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 14 }]}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      void triggerSync({ accountId: focusedAcc.id, forceBackfill: true, syncWindowDays: settings.syncWindowDays });
                    }}
                    style={styles.row}
                  >
                    <Text style={[styles.rowLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                      {isSyncing ? 'Syncing Account...' : `Sync ${accTitle} Now`}
                    </Text>
                  </Pressable>
                </View>

                <SectionHeader theme={theme} text={`${accTitle.toUpperCase()} SIGNATURE`} />
                <RichSignatureEditor
                  valueHtml={perAccSigs[focusedAcc.id] ?? ''}
                  theme={theme}
                  onChangeHtml={(nextHtml) => {
                    const updated = { ...perAccSigs, [focusedAcc.id]: nextHtml };
                    setPerAccSigs(updated);
                    scheduleSignatureAutoSave('per_account', allSigDraft, updated);
                  }}
                />

                <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 22 }]}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setConfirmRemoveAcc({ id: focusedAcc.id, label: focusedAcc.email });
                    }}
                    style={styles.row}
                  >
                    <Text style={[styles.rowLabel, { color: theme.destructiveRed, fontFamily: SF_FONT.semibold }]}>
                      Remove Account
                    </Text>
                  </Pressable>
                </View>
              </>
            );
          })()}

          {/* ================= SUB-PAGE: NOTIFICATIONS ================= */}
          {currentRoute === 'notifications' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <SwitchRow
                  theme={theme}
                  label="Allow Notifications"
                  value={settings.notificationsEnabled}
                  onValueChange={(v) => void toggleNotifications(v)}
                />
                <SwitchRow
                  theme={theme}
                  label="VIP Priority Alerts"
                  subtitle="High-priority sound for VIP senders"
                  value={settings.vipNotificationsPriority}
                  onValueChange={(v) => patch({ vipNotificationsPriority: v })}
                />
                <NavRow
                  theme={theme}
                  label="Test Android 16 Live Updates"
                  value={testingLiveUpdate ? 'Running (6s)...' : 'Preview'}
                  onPress={handleTestLiveUpdates}
                  isLast
                />
              </View>
              <FooterNote
                theme={theme}
                text="Shows a live 6-second countdown chip in the Android 16 status bar / Hyper Island. If it only appears in the shade, enable Live updates / Focus notifications in App Info -> Notifications."
              />

              <SectionHeader theme={theme} text="QUIET HOURS" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <SwitchRow
                  theme={theme}
                  label="Quiet Hours"
                  subtitle="Silence alerts during scheduled hours"
                  value={settings.quietHoursEnabled}
                  onValueChange={(v) => patch({ quietHoursEnabled: v })}
                  isLast={!settings.quietHoursEnabled}
                />
                <SmoothAccordion expanded={settings.quietHoursEnabled}>
                  <View>
                    <NavRow
                      theme={theme}
                      label="From"
                      value={formatHourLabel(settings.quietHoursStart, timeFormat)}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setQuietHourTarget('start');
                      }}
                    />
                    <NavRow
                      theme={theme}
                      label="To"
                      value={formatHourLabel(settings.quietHoursEnd, timeFormat)}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setQuietHourTarget('end');
                      }}
                    />
                    <SwitchRow
                      theme={theme}
                      label="Allow VIP During Quiet Hours"
                      subtitle={
                        isWithinQuietHours(settings.quietHoursStart, settings.quietHoursEnd)
                          ? 'Quiet Hours active right now'
                          : 'Alerts resume automatically after schedule'
                      }
                      value={settings.allowVipDuringQuietHours}
                      onValueChange={(v) => patch({ allowVipDuringQuietHours: v })}
                      isLast
                    />
                  </View>
                </SmoothAccordion>
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: FETCH NEW DATA ================= */}
          {currentRoute === 'fetch' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <SwitchRow
                  theme={theme}
                  label="Background Fetch (WorkManager)"
                  subtitle={bgStatus}
                  value={settings.backgroundSyncEnabled}
                  onValueChange={(v) => void toggleBackgroundSync(v)}
                  isLast
                />
              </View>

              <SectionHeader theme={theme} text="FETCH SCHEDULE" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {(
                  [
                    { val: 15, label: 'Every 15 Minutes' },
                    { val: 30, label: 'Every 30 Minutes' },
                    { val: 60, label: 'Hourly' },
                  ] as const
                ).map((opt, idx, arr) => (
                  <CheckRow
                    key={opt.val}
                    theme={theme}
                    label={opt.label}
                    checked={
                      settings.backgroundSyncEnabled &&
                      settings.backgroundSyncMinutes === opt.val
                    }
                    isLast={idx === arr.length - 1}
                    onPress={() => void selectBgInterval(opt.val)}
                  />
                ))}
              </View>
              <SectionHeader theme={theme} text="SYNC & CACHE WINDOW" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {SYNC_WINDOW_OPTIONS.map((opt, idx, arr) => (
                  <CheckRow
                    key={opt.days}
                    theme={theme}
                    label={opt.label}
                    checked={settings.syncWindowDays === opt.days}
                    isLast={idx === arr.length - 1}
                    onPress={() => onChangeSyncWindow(opt.days)}
                  />
                ))}
              </View>
              <FooterNote
                theme={theme}
                text={`Keeping ${formatSyncWindowLabel(settings.syncWindowDays)} cached locally enables instant search and offline viewing.`}
              />
            </>
          )}

          {/* ================= SUB-PAGE: INBOX VIEW (CATEGORIES / LIST VIEW) ================= */}
          {currentRoute === 'inbox_view' && (
            <>
              <SectionHeader theme={theme} text="INBOX LAYOUT" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <CheckRow
                  theme={theme}
                  label="Categories"
                  subtitle="Organize Inbox into Primary, Transactions, Updates, Promotions & All Mail"
                  checked={settings.inboxViewMode !== 'list'}
                  onPress={() => patch({ inboxViewMode: 'categories' })}
                />
                <CheckRow
                  theme={theme}
                  label="List View"
                  subtitle="Classic chronological list without category tabs"
                  checked={settings.inboxViewMode === 'list'}
                  isLast
                  onPress={() => patch({ inboxViewMode: 'list' })}
                />
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: PREVIEW LINES ================= */}
          {currentRoute === 'preview' && (
            <>
              <SectionHeader theme={theme} text="MESSAGE PREVIEW LENGTH" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {([0, 1, 2, 3] as PreviewLinesOption[]).map((n, idx, arr) => (
                  <CheckRow
                    key={n}
                    theme={theme}
                    label={formatPreviewLabel(n)}
                    checked={settings.previewLines === n}
                    isLast={idx === arr.length - 1}
                    onPress={() => patch({ previewLines: n })}
                  />
                ))}
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: TIME FORMAT ================= */}
          {currentRoute === 'glass_style' && (
            <>
              <SectionHeader theme={theme} text="SURFACE APPEARANCE" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <GlassStyleSlider
                  theme={theme}
                  value={glassStyleMode}
                  onChange={(next) => void setGlassStyleMode(next)}
                />
              </View>
              <Text style={{ fontSize: 12.5, lineHeight: 17, paddingHorizontal: 16, paddingTop: 8, color: theme.textSecondary }}>
                Solid gives crisp opaque surfaces, Blur uses classic Android frosted blur, and Liquid Glass enables full iOS 27 optical refraction.
              </Text>

              <SectionHeader theme={theme} text="LIQUID GLASS EFFECTS LAB (PHASE 1)" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <SwitchRow
                  theme={theme}
                  label="Ambient Aurora Rim"
                  subtitle="120Hz OKLab glowing border around Settings"
                  value={auroraEnabled}
                  onValueChange={(v) => {
                    if (!isLiquidGlassWaveAvailable()) {
                      setNotice({
                        title: 'New Dev APK Needed',
                        subtitle: 'Install the latest GitHub Actions Dev APK build to enable the native Android 13+ AGSL Wave, Aurora & Gather shaders.',
                      });
                      return;
                    }
                    setAuroraEnabled(v);
                  }}
                  isLast
                />
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingHorizontal: 2 }}>
                {([
                  { id: 'colorful', label: 'Colorful', hex: '#B428E6' },
                  { id: 'ocean', label: 'Ocean', hex: '#2878FF' },
                  { id: 'sunset', label: 'Sunset', hex: '#FF5A78' },
                  { id: 'green', label: 'Green', hex: '#00C46E' },
                  { id: 'mono', label: 'Mono', hex: '#94A3B8' },
                ] as ReadonlyArray<{ id: WavePaletteName; label: string; hex: string }>).map((p) => {
                  const active = wavePalette === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setWavePalette(p.id);
                      }}
                      style={{
                        paddingHorizontal: 13,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: active ? p.hex : theme.sheetCard,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: active ? p.hex : theme.separator,
                      }}
                    >
                      <Text style={{ fontSize: 13, fontFamily: SF_FONT.semibold, color: active ? '#FFFFFF' : theme.textPrimary }}>
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, paddingHorizontal: 2 }}>
                {([
                  { id: 'center', label: 'Ring Wave' },
                  { id: 'vertical', label: 'Vertical' },
                  { id: 'horizontal', label: 'Horizontal' },
                ] as ReadonlyArray<{ id: WaveType; label: string }>).map((wt) => (
                  <Pressable
                    key={wt.id}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      if (!isLiquidGlassWaveAvailable()) {
                        setNotice({
                          title: 'New Dev APK Needed',
                          subtitle: 'Push this commit & install the new GitHub Actions Dev APK to launch native 120Hz Distortion Waves.',
                        });
                        return;
                      }
                      setWaveTrigger((prev) => ({ id: prev.id + 1, type: wt.id }));
                    }}
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      borderRadius: 16,
                      alignItems: 'center',
                      backgroundColor: theme.accentBlue,
                    }}
                  >
                    <Text style={{ fontSize: 13.5, fontFamily: SF_FONT.semibold, color: '#FFFFFF' }}>
                      {wt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  if (!isLiquidGlassWaveAvailable()) {
                    setNotice({
                      title: 'New Dev APK Needed',
                      subtitle: 'Push this commit & install the new GitHub Actions Dev APK to test the Page Gather & Outward Ripple shader.',
                    });
                    return;
                  }
                  setGatherTriggerId((n) => n + 1);
                }}
                style={{
                  marginTop: 10,
                  marginHorizontal: 2,
                  paddingVertical: 12,
                  borderRadius: 16,
                  alignItems: 'center',
                  backgroundColor: theme.sheetCard,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.separator,
                }}
              >
                <Text style={{ fontSize: 13.5, fontFamily: SF_FONT.semibold, color: theme.accentBlue }}>
                  Test Page Gather + Outward Ripple
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setShowGlassLab(true);
                }}
                style={{
                  marginTop: 12,
                  paddingVertical: 13,
                  borderRadius: 16,
                  alignItems: 'center',
                  backgroundColor: theme.sheetCard,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.separator,
                }}
              >
                <Text style={{ fontSize: 14, fontFamily: SF_FONT.semibold, color: theme.accentBlue }}>
                  Open Liquid Glass Studio (All 24 Demos)
                </Text>
              </Pressable>

              {onReplayWelcome && (
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onReplayWelcome();
                  }}
                  style={{
                    marginTop: 10,
                    paddingVertical: 12,
                    borderRadius: 14,
                    alignItems: 'center',
                    backgroundColor: '#3291FF',
                  }}
                >
                  <Text style={{ fontSize: 13.5, fontFamily: SF_FONT.semibold, color: '#FFFFFF' }}>
                    Preview Welcome Page (Slide to Explore)
                  </Text>
                </Pressable>
              )}
            </>
          )}

          {currentRoute === 'app_icon' && (
            <>
              <SectionHeader theme={theme} text="HOME SCREEN APP ICON" />
              <View style={styles.iconGridWrap}>
                {APP_ICON_STYLES.map((opt) => {
                  const selected = (settings.appIconStyle ?? 'm3') === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        patch({ appIconStyle: opt.id });
                        if (!hasDeferredAppIconNative()) {
                          setNotice({
                            title: opt.name,
                            subtitle: 'Saved in Settings. Install the latest Dev APK from GitHub Actions so the bold icon updates cleanly when you leave the app (without closing it).',
                          });
                          return;
                        }
                        const switched = setNativeAppIconStyle(opt.id);
                        setNotice({
                          title: opt.name,
                          subtitle: switched
                            ? 'Saved! Keep using My Mail — your Home Screen icon will automatically switch as soon as you go to Home Screen or close the app.'
                            : 'Saved in Settings. Install the latest Dev APK build to switch the home screen launcher icon natively.',
                        });
                      }}
                      style={({ pressed }) => [
                        styles.iconChoiceCard,
                        {
                          backgroundColor: theme.sheetCard,
                          borderColor: selected ? theme.accentBlue : theme.separator,
                          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Image
                        source={APP_ICON_PREVIEW_SOURCES[opt.id]}
                        style={styles.iconChoiceImg}
                        resizeMode="cover"
                      />
                      <View style={styles.iconChoiceMeta}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.iconChoiceName,
                              { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                            ]}
                          >
                            {opt.name}
                          </Text>
                          {selected && <SfMailIcon name="checkmark" size={16} color={theme.accentBlue} />}
                        </View>



                        <Text
                          numberOfLines={2}
                          style={[
                            styles.iconChoiceSub,
                            { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                          ]}
                        >
                          {opt.code} · {opt.subtitle}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <FooterNote
                theme={theme}
                text="Choose your home screen launcher icon (M1–M4). Switching never closes the app — the new adaptive icon applies automatically when you go to the Home Screen or close My Mail."
              />
            </>
          )}

          {currentRoute === 'time_format' && (
            <>
              <SectionHeader theme={theme} text="CLOCK FORMAT" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <CheckRow
                  theme={theme}
                  label="12-Hour"
                  checked={timeFormat === '12h'}
                  onPress={() => void setTimeFormatPreference('12h')}
                />
                <CheckRow
                  theme={theme}
                  label="24-Hour"
                  checked={timeFormat === '24h'}
                  isLast
                  onPress={() => void setTimeFormatPreference('24h')}
                />
              </View>
              <Text style={{ fontSize: 12.5, lineHeight: 17, paddingHorizontal: 16, paddingTop: 8, color: theme.textSecondary }}>
                Applies immediately to sync status, inbox timestamps, message reader, replies, and Quiet Hours across the entire app.
              </Text>
            </>
          )}

          {/* ================= SUB-PAGE: SWIPE OPTIONS ================= */}
          {currentRoute === 'swipe' && (
            <>
              <SectionHeader theme={theme} text="SWIPE GESTURES" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <NavRow
                  theme={theme}
                  label="Swipe Left"
                  value={SWIPE_LABELS[settings.swipeLeftAction]}
                  onPress={() => pushRoute('swipe_left')}
                />
                <NavRow
                  theme={theme}
                  label="Swipe Right"
                  value={SWIPE_LABELS[settings.swipeRightAction]}
                  onPress={() => pushRoute('swipe_right')}
                  isLast
                />
              </View>
              <FooterNote
                theme={theme}
                text="Configure the full-swipe quick action when swiping across a message row."
              />
            </>
          )}

          {currentRoute === 'swipe_left' && (
            <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
              {SWIPE_OPTIONS.map((opt, idx, arr) => (
                <CheckRow
                  key={opt}
                  theme={theme}
                  label={SWIPE_LABELS[opt]}
                  checked={settings.swipeLeftAction === opt}
                  isLast={idx === arr.length - 1}
                  onPress={() => patch({ swipeLeftAction: opt })}
                />
              ))}
            </View>
          )}

          {currentRoute === 'swipe_right' && (
            <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
              {SWIPE_OPTIONS.map((opt, idx, arr) => (
                <CheckRow
                  key={opt}
                  theme={theme}
                  label={SWIPE_LABELS[opt]}
                  checked={settings.swipeRightAction === opt}
                  isLast={idx === arr.length - 1}
                  onPress={() => patch({ swipeRightAction: opt })}
                />
              ))}
            </View>
          )}

          {/* ================= SUB-PAGE: PRIVACY PROTECTION ================= */}
          {currentRoute === 'privacy' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <SwitchRow
                  theme={theme}
                  label="Protect Mail Activity"
                  value={settings.blockRemoteImages}
                  onValueChange={(v) => patch({ blockRemoteImages: v })}
                  isLast
                />
              </View>
              <FooterNote
                theme={theme}
                text="Mail Privacy Protection blocks remote images and tracking pixels by default so senders cannot see when you open an email or detect your IP address. You can load content for any email with one tap."
              />
            </>
          )}

          {/* ================= SUB-PAGE: DEFAULT BROWSER ================= */}
          {currentRoute === 'browser' && (
            <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
              <CheckRow
                theme={theme}
                label="In-App Browser"
                checked={settings.defaultBrowser === 'in_app'}
                onPress={() => patch({ defaultBrowser: 'in_app' })}
              />
              <CheckRow
                theme={theme}
                label="System Default Browser"
                checked={settings.defaultBrowser === 'system'}
                onPress={() => patch({ defaultBrowser: 'system' })}
                isLast
              />
            </View>
          )}

          {/* ================= SUB-PAGE: BLOCKED SENDERS ================= */}
          {currentRoute === 'blocked' && (
            <>
              <SectionHeader theme={theme} text="BLOCKED CONTACTS" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {blockedSenders.length === 0 ? (
                  <View style={styles.row}>
                    <Text
                      style={[
                        styles.rowLabel,
                        { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                      ]}
                    >
                      No blocked senders
                    </Text>
                  </View>
                ) : (
                  blockedSenders.map((em, idx) => (
                    <View
                      key={em}
                      style={[
                        styles.row,
                        idx < blockedSenders.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: theme.separator,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.rowLabel,
                          { color: theme.textPrimary, flex: 1, fontFamily: SF_FONT.regular },
                        ]}
                      >
                        {em}
                      </Text>
                      <Pressable
                        onPress={async () => {
                          void Haptics.selectionAsync();
                          await unblockSenderLocal(em);
                          setBlockedSenders((prev) => prev.filter((item) => item !== em));
                          await refreshLocalState();
                        }}
                      >
                        <Text
                          style={{
                            color: theme.accentBlue,
                            fontSize: 14.5,
                            fontWeight: '600',
                            fontFamily: SF_FONT.semibold,
                          }}
                        >
                          Unblock
                        </Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: UNDO SEND DELAY ================= */}
          {currentRoute === 'undo' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                {([0, 10, 20, 30] as UndoSendSecondsOption[]).map((sec, idx, arr) => (
                  <CheckRow
                    key={sec}
                    theme={theme}
                    label={formatUndoLabel(sec)}
                    checked={settings.undoSendSeconds === sec}
                    isLast={idx === arr.length - 1}
                    onPress={() => patch({ undoSendSeconds: sec })}
                  />
                ))}
              </View>
              <FooterNote
                theme={theme}
                text="Delay sending emails briefly so you can tap Undo Send right from the Inbox header if you spot a mistake."
              />
            </>
          )}

          {/* ================= SUB-PAGE: SIGNATURE ================= */}
          {currentRoute === 'signature' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <CheckRow
                  theme={theme}
                  label="All Accounts"
                  checked={sigMode === 'all'}
                  onPress={() => setSigMode('all')}
                />
                <CheckRow
                  theme={theme}
                  label="Per Account"
                  checked={sigMode === 'per_account'}
                  onPress={() => setSigMode('per_account')}
                  isLast
                />
              </View>

              {sigMode === 'all' ? (
                <>
                  <SectionHeader theme={theme} text="SHARED RICH SIGNATURE (TEXT, COLORS & LOGO)" />
                  <RichSignatureEditor
                    valueHtml={allSigDraft}
                    theme={theme}
                    onChangeHtml={(nextHtml) => {
                      setAllSigDraft(nextHtml);
                      scheduleSignatureAutoSave('all', nextHtml, perAccSigs);
                    }}
                  />
                </>
              ) : (
                accounts.map((acc) => (
                  <View key={acc.id}>
                    <SectionHeader
                      theme={theme}
                      text={`${getAccountMailboxTitle(acc, accounts).toUpperCase()} SIGNATURE`}
                    />
                    <RichSignatureEditor
                      valueHtml={perAccSigs[acc.id] ?? ''}
                      theme={theme}
                      onChangeHtml={(nextHtml) => {
                        const updated = { ...perAccSigs, [acc.id]: nextHtml };
                        setPerAccSigs(updated);
                        scheduleSignatureAutoSave('per_account', allSigDraft, updated);
                      }}
                    />
                  </View>
                ))
              )}

              <FooterNote
                theme={theme}
                text="Changes auto-save automatically and support bold, colors, links, and embedded company logos."
              />

              <AppleGlassCapsule
            useNativeBackdrop={false}
                theme={theme}
                groupId="mail_settings"
                borderRadius={24}
                active
                interactive
                onPress={() => {
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  void flushSignaturesNow().then(() => popRoute());
                }}
                containerStyle={{ marginTop: 18 }}
                style={{ height: 48 }}
                contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={[styles.primaryPillText, { fontFamily: SF_FONT.semibold }]}>
                  Save Signatures
                </Text>
              </AppleGlassCapsule>
            </>
          )}

          {/* ================= SUB-PAGE: DEFAULT ACCOUNT ================= */}
          {currentRoute === 'default_account' && (
            <>
              <SectionHeader theme={theme} text="SEND NEW MESSAGES FROM" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {accounts.map((acc, idx) => (
                  <CheckRow
                    key={acc.id}
                    theme={theme}
                    label={getAccountMailboxTitle(acc, accounts)}
                    subtitle={acc.email}
                    checked={(settings.defaultAccountId ?? accounts[0]?.id) === acc.id}
                    isLast={idx === accounts.length - 1}
                    onPress={() => patch({ defaultAccountId: acc.id })}
                  />
                ))}
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: APP LOCK ================= */}
          {currentRoute === 'applock' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <SwitchRow
                  theme={theme}
                  label="Biometric Lock"
                  subtitle="Fingerprint or Face Unlock"
                  value={settings.biometricLockEnabled}
                  onValueChange={(v) => void toggleBiometric(v)}
                />
                <SwitchRow
                  theme={theme}
                  label="4-Digit PIN Lock"
                  value={settings.pinLockEnabled}
                  onValueChange={(v) => void togglePin(v)}
                  isLast
                />
              </View>

              <SectionHeader theme={theme} text="REQUIRE LOCK" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {(
                  [
                    { val: 0, label: 'Immediately' },
                    { val: 60, label: 'After 1 Minute' },
                    { val: 300, label: 'After 5 Minutes' },
                  ] as Array<{ val: LockTimeoutSeconds; label: string }>
                ).map((opt, idx, arr) => (
                  <CheckRow
                    key={opt.val}
                    theme={theme}
                    label={opt.label}
                    checked={settings.lockTimeoutSeconds === opt.val}
                    isLast={idx === arr.length - 1}
                    onPress={() => patch({ lockTimeoutSeconds: opt.val })}
                  />
                ))}
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: BACKUP & RESTORE ================= */}
          {currentRoute === 'backup' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <Pressable
                  onPress={() => void handleExportBackup()}
                  style={[
                    styles.row,
                    { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator },
                  ]}
                >
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: theme.accentBlue, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    Export Settings Backup (JSON)
                  </Text>
                </Pressable>
                <Pressable onPress={handleImportBackup} style={styles.row}>
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: theme.accentBlue, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    Restore from Backup JSON
                  </Text>
                </Pressable>
              </View>
              <FooterNote
                theme={theme}
                text="Backs up preferences, VIP senders, category overrides, and signatures cleanly without exporting passwords."
              />
            </>
          )}

          {/* ================= SUB-PAGE: AI PRIORITY SUMMARIES (BYOK) ================= */}
          {currentRoute === 'ai_summaries' && (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <SwitchRow
                  theme={theme}
                  label="Priority Unread Summaries"
                  subtitle="Apple Intelligence style priority card at top of Inbox"
                  value={aiConfig.enabled}
                  onValueChange={(v) => {
                    const next = { ...aiConfig, enabled: v };
                    setAiConfig(next);
                    void saveAiSummaryConfig(next);
                  }}
                />
                <SwitchRow
                  theme={theme}
                  label="AI OTP Detection & Copy"
                  subtitle="Shows 1-tap 'OTP: 123456' copy button in Inbox & Notifications"
                  value={aiConfig.otpDetectionEnabled}
                  onValueChange={(v) => {
                    const next = { ...aiConfig, otpDetectionEnabled: v };
                    setAiConfig(next);
                    void saveAiSummaryConfig(next);
                  }}
                />
                <SwitchRow
                  theme={theme}
                  label="Auto-Delete Expired OTPs"
                  subtitle="Deletes OTP emails after stated validity time (or 1 hour default)"
                  value={aiConfig.autoDeleteExpiredOtps}
                  onValueChange={(v) => {
                    const next = { ...aiConfig, autoDeleteExpiredOtps: v };
                    setAiConfig(next);
                    void saveAiSummaryConfig(next);
                  }}
                  isLast
                />
              </View>

              <SectionHeader theme={theme} text="AI PROVIDER (BYOK)" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {(
                  [
                    { id: 'gemini', label: 'Google Gemini Flash (Free Tier)', sub: 'Google AI Studio · Auto-detects latest Flash model' },
                    { id: 'groq', label: 'Groq Cloud (Fast Free Tier)', sub: 'Llama 3.3 70B Versatile' },
                    { id: 'openai', label: 'OpenAI / Custom Compatible', sub: 'GPT-4o Mini or custom endpoint' },
                  ] as Array<{ id: AiProviderId; label: string; sub: string }>
                ).map((p, idx, arr) => (
                  <CheckRow
                    key={p.id}
                    theme={theme}
                    label={p.label}
                    subtitle={p.sub}
                    checked={aiConfig.provider === p.id}
                    isLast={idx === arr.length - 1}
                    onPress={() => {
                      const next: AiSummaryConfig = {
                        ...aiConfig,
                        provider: p.id,
                        model: defaultModelForProvider(p.id),
                      };
                      setAiConfig(next);
                      void saveAiSummaryConfig(next);
                    }}
                  />
                ))}
              </View>

              <SectionHeader theme={theme} text="API KEY & MODEL" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <View style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}>
                  <Text style={[styles.rowLabel, { color: theme.textPrimary, width: 76 }]}>API Key</Text>
                  <TextInput
                    value={aiApiKey}
                    onChangeText={(txt) => {
                      setAiApiKey(txt);
                      void saveAiApiKey(txt);
                    }}
                    placeholder="Paste your API key"
                    placeholderTextColor={theme.textTertiary}
                    secureTextEntry={!showAiKey}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={{ flex: 1, fontSize: 15, color: theme.textPrimary, fontFamily: SF_FONT.regular }}
                  />
                  <Pressable onPress={() => setShowAiKey((v) => !v)} hitSlop={8}>
                    <SfMailIcon
                      name={showAiKey ? 'eye-off-outline' : 'eye-outline'}
                      size={19}
                      color={theme.textSecondary}
                    />
                  </Pressable>
                </View>

                <View style={[styles.row, aiConfig.provider === 'openai' && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}>
                  <Text style={[styles.rowLabel, { color: theme.textPrimary, width: 76 }]}>Model</Text>
                  <TextInput
                    value={aiConfig.model}
                    onChangeText={(m) => {
                      const next = { ...aiConfig, model: m };
                      setAiConfig(next);
                      void saveAiSummaryConfig(next);
                    }}
                    placeholder={defaultModelForProvider(aiConfig.provider)}
                    placeholderTextColor={theme.textTertiary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={{ flex: 1, fontSize: 15, color: theme.textPrimary, fontFamily: SF_FONT.regular }}
                  />
                </View>

                {aiConfig.provider === 'openai' && (
                  <Animated.View entering={FadeIn.duration(170)} exiting={FadeOut.duration(130)} style={styles.row}>
                    <Text style={[styles.rowLabel, { color: theme.textPrimary, width: 76 }]}>Base URL</Text>
                    <TextInput
                      value={aiConfig.customBaseUrl}
                      onChangeText={(u) => {
                        const next = { ...aiConfig, customBaseUrl: u };
                        setAiConfig(next);
                        void saveAiSummaryConfig(next);
                      }}
                      placeholder="https://api.openai.com/v1/chat/completions"
                      placeholderTextColor={theme.textTertiary}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={{ flex: 1, fontSize: 14, color: theme.textPrimary, fontFamily: SF_FONT.regular }}
                    />
                  </Animated.View>
                )}
              </View>
              <FooterNote
                theme={theme}
                text="Your API key is encrypted locally in Android Keystore (Expo SecureStore). Unread summaries are cached in SQLite so each mail is only summarized once."
              />

              {aiConfig.provider === 'gemini' && geminiModels.length > 0 && (
                <>
                  <SectionHeader theme={theme} text="AVAILABLE GEMINI MODELS (YOUR KEY)" />
                  <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                    {geminiModels.slice(0, 8).map((mId, idx, arr) => (
                      <CheckRow
                        key={mId}
                        theme={theme}
                        label={mId}
                        checked={aiConfig.model === mId}
                        isLast={idx === arr.length - 1}
                        onPress={() => {
                          const next = { ...aiConfig, model: mId };
                          setAiConfig(next);
                          void saveAiSummaryConfig(next);
                        }}
                      />
                    ))}
                  </View>
                </>
              )}

              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 16 }]}>
                <Pressable
                  disabled={testingAi}
                  onPress={async () => {
                    void Haptics.selectionAsync();
                    await saveAiApiKey(aiApiKey);
                    await saveAiSummaryConfig(aiConfig);
                    setTestingAi(true);
                    const res = await testAiSummaryConnection();
                    setTestingAi(false);
                    if (res.resolvedModel && res.resolvedModel !== aiConfig.model) {
                      setAiConfig((prev) => ({ ...prev, model: res.resolvedModel! }));
                    }
                    setNotice({
                      title: res.ok ? 'AI Connected' : 'AI Connection Error',
                      subtitle: res.message,
                    });
                  }}
                  style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
                >
                  <Text style={[styles.rowLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                    {testingAi ? 'Testing & Auto-Detecting Model...' : 'Test AI Connection'}
                  </Text>
                </Pressable>
                {aiConfig.provider === 'gemini' && (
                  <Animated.View entering={FadeIn.duration(170)} exiting={FadeOut.duration(130)}>
                  <Pressable
                    disabled={fetchingModels}
                    onPress={async () => {
                      void Haptics.selectionAsync();
                      const key = aiApiKey.trim();
                      if (!key) {
                        setNotice({ title: 'API Key Missing', subtitle: 'Paste your Google AI Studio API key first.' });
                        return;
                      }
                      setFetchingModels(true);
                      const list = await listAvailableGeminiModels(key, aiConfig.customBaseUrl);
                      setFetchingModels(false);
                      setGeminiModels(list);
                      if (list.length === 0) {
                        setNotice({
                          title: 'No Models Found',
                          subtitle: 'Could not list models for this key. Check internet or API key validity.',
                        });
                      } else if (list[0]) {
                        const next = { ...aiConfig, model: list[0] };
                        setAiConfig(next);
                        void saveAiSummaryConfig(next);
                      }
                    }}
                    style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
                  >
                    <Text style={[styles.rowLabel, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                      {fetchingModels ? 'Fetching Models...' : 'Fetch Available Models for My Key'}
                    </Text>
                  </Pressable>
                  </Animated.View>
                )}
                <Pressable
                  onPress={async () => {
                    void Haptics.selectionAsync();
                    await clearAiSummaryCache();
                    setNotice({
                      title: 'Summary Cache Cleared',
                      subtitle: 'Unread inbox emails will be freshly summarized on your next view.',
                    });
                  }}
                  style={styles.row}
                >
                  <Text style={[styles.rowLabel, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                    Clear Cached AI Summaries
                  </Text>
                </Pressable>
              </View>
            </>
          )}

          {/* ================= SUB-PAGE: STORAGE & ENGINE ================= */}
          {currentRoute === 'storage' && (
            <>
              <SectionHeader theme={theme} text="NATIVE ENGINE STATUS" />
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <InfoRow
                  theme={theme}
                  label="AGSL Liquid Glass"
                  value={
                    isLiquidGlassNativeAvailable()
                      ? isLiquidGlassV4Available()
                        ? 'v4 Hardware'
                        : 'Active'
                      : 'Fallback'
                  }
                />
                <InfoRow
                  theme={theme}
                  label="AngusMail Engine"
                  value={
                    isAngusMailNativeAvailable()
                      ? `v${getAngusMailEngineVersion()} Ready`
                      : 'Unavailable'
                  }
                />
                <InfoRow
                  theme={theme}
                  label="SQLite WAL + FTS5"
                  value={`${dbHealth?.journalMode ?? '...'} · FTS5 ${dbHealth?.fts5Enabled ? 'ON' : 'OFF'}`}
                />
                <InfoRow
                  theme={theme}
                  label="Offline Mail Cache"
                  value={`${stats?.totalMessages ?? 0} mails · ${stats?.cachedBodies ?? 0} bodies`}
                />
                <InfoRow
                  theme={theme}
                  label="Attachments / Outbox"
                  value={`${stats?.downloadedAttachments ?? 0} files · ${stats?.pendingOutbox ?? 0} queued`}
                />
                <InfoRow
                  theme={theme}
                  label="IMAP IDLE Sockets"
                  value={`${Object.values(idleStatusByAccount).filter((s) => s === 'connected').length} live · API ${Platform.Version}`}
                />
                <InfoRow
                  theme={theme}
                  label="Contacts & Photos"
                  value={
                    contactsDiag.permissionStatus === 'granted'
                      ? `${contactsDiag.totalContacts} contacts · ${contactsDiag.withPhotos} photos`
                      : `Permission: ${contactsDiag.permissionStatus}`
                  }
                  isLast
                />
              </View>

              <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 18 }]}>
                <Pressable
                  onPress={async () => {
                    void Haptics.selectionAsync();
                    await syncDeviceContactsCache(true);
                    const freshDiag = getContactsSyncDiagnostics();
                    setContactsDiag(freshDiag);
                    setNotice({
                      title: 'Contacts Synced',
                      subtitle:
                        freshDiag.permissionStatus === 'granted'
                          ? `Loaded ${freshDiag.totalContacts} contacts (${freshDiag.withPhotos} photos, ${freshDiag.withEmails} emails, ${freshDiag.withPhones} phones).`
                          : `Contacts permission is "${freshDiag.permissionStatus}". Please allow Contacts permission for My Mail in Android Settings.`,
                    });
                  }}
                  style={[
                    styles.row,
                    { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator },
                  ]}
                >
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: theme.accentBlue, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    Sync Device Contacts & Photos Now
                  </Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    void Haptics.selectionAsync();
                    await refreshAllBrandLogoCaches();
                    setNotice({
                      title: 'Logo Cache Refreshed',
                      subtitle: 'Brand & sender icons will re-fetch cleanly from Google Play Store and save locally.',
                    });
                  }}
                  style={[
                    styles.row,
                    { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator },
                  ]}
                >
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: theme.accentBlue, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    Refresh Brand Logos & Avatar Cache
                  </Text>
                </Pressable>
                <Pressable onPress={() => void handleOptimizeDb()} style={styles.row}>
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: theme.accentBlue, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    Clear Attachment Cache & Compact Database
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </Animated.ScrollView>
        </Animated.View>
        </LiquidGlassBackdrop>
        <LiquidGlassWaveOverlay
          groupId="mail_settings"
          isDark={theme.mode === 'dark'}
          palette={globalWave.lastWave.id > 0 ? globalWave.lastWave.palette : wavePalette}
          waveType={globalWave.lastWave.id > 0 && waveTrigger.id === 0 ? globalWave.lastWave.type : waveTrigger.type}
          triggerId={waveTrigger.id + globalWave.lastWave.id}
          gatherTriggerId={gatherTriggerId + globalWave.lastGather.id}
          auroraEnabled={auroraEnabled || globalWave.auroraEnabled}
          cornerRadius={38}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />

        {/* Real AGSL Top & Bottom Progressive Blur + Option C Liquid Glass Top Bar */}
        <ProgressiveEdgeScrim theme={theme} edge="top" height={78} surfaceColor={theme.sheetGrouped} groupId="mail_settings" />
        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={68} surfaceColor={theme.sheetGrouped} groupId="mail_settings" />
        <View pointerEvents="box-none" style={styles.floatingTopBar}>
          {parentRoute ? (
            <AppleGlassCapsule
              theme={theme}
              groupId="mail_settings"
              borderRadius={18}
              interactive
              onPress={popRoute}
              style={{ height: 36, paddingHorizontal: 11, maxWidth: 108 }}
              contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
            >
              <SfMailIcon name="chevron-back" size={16} color={theme.accentBlue} />
              <Text
                numberOfLines={1}
                style={[
                  styles.backText,
                  { color: theme.accentBlue, fontFamily: SF_FONT.semibold, fontSize: 14 },
                ]}
              >
                {parentRoute === 'accounts' ? 'Accounts' : ROUTE_TITLES[parentRoute]}
              </Text>
            </AppleGlassCapsule>
          ) : (
            <View style={{ width: 72 }} />
          )}

          <View pointerEvents="none" style={styles.topTitleAbs}>
            {currentRoute === 'root' ? (
              <Animated.Text
                numberOfLines={1}
                style={[
                  styles.topTitle,
                  { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                  rootCompactTitleStyle,
                ]}
              >
                {ROUTE_TITLES.root}
              </Animated.Text>
            ) : (
              <Text
                numberOfLines={1}
                style={[
                  styles.topTitle,
                  { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                ]}
              >
                {currentRoute === 'account_detail' ? (accounts.find((a) => a.id === selectedAccountId) ? getAccountMailboxTitle(accounts.find((a) => a.id === selectedAccountId)!, accounts) : 'Account') : ROUTE_TITLES[currentRoute]}
              </Text>
            )}
          </View>

          <AppleGlassCapsule
            theme={theme}
            groupId="mail_settings"
            borderRadius={18}
            active
            interactive
            onPress={handleCloseWithSave}
            style={{ height: 36, paddingHorizontal: 16 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[styles.donePillText, { fontFamily: SF_FONT.semibold }]}>Done</Text>
          </AppleGlassCapsule>
        </View>

        {/* 1-Tap 24-Hour Quiet Hours Picker Card Sheet */}
        <IosCardSheet
          visible={quietHourTarget !== null}
          theme={theme}
          backgroundColor={theme.sheetGrouped}
          topOffsetExtra={170}
          useModalLayer
          onDismiss={() => setQuietHourTarget(null)}
        >
          <View style={{ flex: 1, padding: 16 }}>
            <Text
              style={{
                fontSize: 18,
                fontWeight: '700',
                color: theme.textPrimary,
                textAlign: 'center',
                marginBottom: 14,
                fontFamily: SF_FONT.displayBold,
              }}
            >
              {quietHourTarget === 'start' ? 'Quiet Hours Start' : 'Quiet Hours End'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
              {Array.from({ length: 24 }, (_, h) => {
                const selected =
                  quietHourTarget === 'start'
                    ? settings.quietHoursStart === h
                    : settings.quietHoursEnd === h;
                return (
                  <Pressable
                    key={h}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      if (quietHourTarget === 'start') patch({ quietHoursStart: h });
                      else patch({ quietHoursEnd: h });
                      setQuietHourTarget(null);
                    }}
                    style={{
                      width: '23%',
                      height: 40,
                      borderRadius: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? theme.accentBlue : theme.sheetCard,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '600',
                        color: selected ? '#FFFFFF' : theme.textPrimary,
                        fontFamily: SF_FONT.semibold,
                      }}
                    >
                      {formatHourLabel(h, timeFormat)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </IosCardSheet>

        {/* Set 4-Digit PIN inside true iOS Card Sheet */}
        <IosCardSheet
          visible={showPinSheet}
          theme={theme}
          backgroundColor={theme.sheetGrouped}
          topOffsetExtra={180}
          useModalLayer
          onDismiss={() => setShowPinSheet(false)}
        >
          <View style={styles.pinSheetBody}>
            <Text
              style={[
                styles.pinTitle,
                { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
              ]}
            >
              {pinSheetMode === 'verify_disable' ? 'Enter Current PIN to Disable' : 'Set 4-Digit App PIN'}
            </Text>
            <TextInput
              value={pinDraft}
              onChangeText={(t) => setPinDraft(t.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              placeholderTextColor={theme.textTertiary}
              keyboardType="number-pad"
              secureTextEntry
              autoFocus
              maxLength={4}
              style={[
                styles.pinInput,
                {
                  backgroundColor: theme.sheetCard,
                  color: theme.textPrimary,
                  fontFamily: SF_FONT.semibold,
                },
              ]}
            />
            <Pressable
              onPress={() => void saveNewPin()}
              style={[styles.primaryPill, { backgroundColor: theme.accentBlue }]}
            >
              <Text style={[styles.primaryPillText, { fontFamily: SF_FONT.semibold }]}>
                {pinSheetMode === 'verify_disable' ? 'Verify & Disable' : 'Save PIN'}
              </Text>
            </Pressable>
          </View>
        </IosCardSheet>

        {/* Universal Document Picker Card for Backup Restore */}
        <MailAttachmentPickerSheet
          visible={showRestorePicker}
          initialTab="documents"
          existingBytes={0}
          theme={theme}
          mode="document_only"
          title="Restore Backup"
          confirmLabel="Restore"
          allowMultiple={false}
          documentMimeTypes={['application/json', 'text/plain', '*/*']}
          onAttach={(picked) => void handleRestoreFromPickedFile(picked)}
          onClose={() => setShowRestorePicker(false)}
        />

        {/* iOS Glass Notice Popover */}
        <IosGlassPopover
          visible={notice !== null}
          theme={theme}
          title={notice?.title}
          subtitle={notice?.subtitle}
          centered
          onClose={() => setNotice(null)}
          items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
        />

        <LiquidGlassLabModal
          visible={showGlassLab}
          theme={theme}
          onClose={() => setShowGlassLab(false)}
          onReplayWelcome={onReplayWelcome}
        />

        {/* iOS Glass Confirm Account Removal */}
        <IosGlassPopover
          visible={confirmRemoveAcc !== null}
          theme={theme}
          title="Remove Account?"
          subtitle={`Remove ${confirmRemoveAcc?.label ?? ''} and its local cache from My Mail?`}
          centered
          onClose={() => setConfirmRemoveAcc(null)}
          items={[
            {
              id: 'remove',
              label: 'Delete Account',
              destructive: true,
              onPress: () => {
                if (confirmRemoveAcc) void deleteAccountById(confirmRemoveAcc.id);
              },
            },
            { id: 'cancel', label: 'Cancel', primary: true, onPress: () => {} },
          ]}
        />
      </View>
    </IosCardSheet>
  );
};

const SectionHeader: React.FC<{ theme: MailThemeTokens; text: string }> = ({ theme, text }) => (
  <Text
    style={[
      styles.secLabel,
      { color: theme.textSecondary, fontFamily: SF_FONT.medium },
    ]}
  >
    {text}
  </Text>
);

const FooterNote: React.FC<{ theme: MailThemeTokens; text: string }> = ({ theme, text }) => (
  <Text
    style={[
      styles.footerNote,
      { color: theme.textSecondary, fontFamily: SF_FONT.regular },
    ]}
  >
    {text}
  </Text>
);

const NavRow: React.FC<{
  theme: MailThemeTokens;
  label: string;
  value: string;
  badgeIcon?: SfMailIconName;
  badgeColor?: string;
  isLast?: boolean;
  onPress: () => void;
}> = ({ theme, label, value, badgeIcon, badgeColor, isLast, onPress }) => (
  <View>
    <Pressable
            unstable_pressDelay={105}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: theme.sheetCardPressed },
      ]}
    >
      {badgeIcon && (
        <View style={[styles.iosIconBadge, { backgroundColor: badgeColor ?? theme.accentBlue }]}>
          <SfMailIcon name={badgeIcon} size={18} color="#FFFFFF" />
        </View>
      )}
      <Text
        numberOfLines={1}
        style={[
          styles.rowLabel,
          { color: theme.textPrimary, fontFamily: SF_FONT.regular, flex: 1 },
        ]}
      >
        {label}
      </Text>
      <View style={styles.rowRight}>
        {value ? (
          <Text
            numberOfLines={1}
            style={[
              styles.rowValue,
              { color: theme.textSecondary, fontFamily: SF_FONT.regular },
            ]}
          >
            {value}
          </Text>
        ) : null}
        <SfMailIcon name="chevron-forward" size={15.5} color={theme.textTertiary} />
      </View>
    </Pressable>
    {!isLast && (
      <View
        style={[
          styles.indentedSep,
          {
            marginLeft: badgeIcon ? 56 : 16,
            backgroundColor: theme.separator,
          },
        ]}
      />
    )}
  </View>
);

const SwitchRow: React.FC<{
  theme: MailThemeTokens;
  label: string;
  subtitle?: string;
  value: boolean;
  isLast?: boolean;
  onValueChange: (val: boolean) => void;
}> = ({ theme, label, subtitle, value, isLast, onValueChange }) => (
  <View>
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text
          style={[
            styles.rowLabel,
            { color: theme.textPrimary, fontFamily: SF_FONT.regular },
          ]}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text
            style={[
              styles.rowSub,
              { color: theme.textSecondary, fontFamily: SF_FONT.regular },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <IosSwitch value={value} onValueChange={onValueChange} theme={theme} />
    </View>
    {!isLast && (
      <View style={[styles.indentedSep, { marginLeft: 16, backgroundColor: theme.separator }]} />
    )}
  </View>
);

const CheckRow: React.FC<{
  theme: MailThemeTokens;
  label: string;
  subtitle?: string;
  checked: boolean;
  isLast?: boolean;
  onPress: () => void;
}> = ({ theme, label, subtitle, checked, isLast, onPress }) => (
  <View>
    <Pressable
            unstable_pressDelay={105}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: theme.sheetCardPressed },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text
          style={[
            styles.rowLabel,
            { color: theme.textPrimary, fontFamily: SF_FONT.regular },
          ]}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text
            style={[
              styles.rowSub,
              { color: theme.textSecondary, fontFamily: SF_FONT.regular },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {checked && <SfMailIcon name="checkmark" size={20} color={theme.accentBlue} />}
    </Pressable>
    {!isLast && (
      <View style={[styles.indentedSep, { marginLeft: 16, backgroundColor: theme.separator }]} />
    )}
  </View>
);

const InfoRow: React.FC<{
  theme: MailThemeTokens;
  label: string;
  value: string;
  isLast?: boolean;
}> = ({ theme, label, value, isLast }) => (
  <View>
    <View style={styles.row}>
      <Text
        style={[
          styles.rowLabel,
          { color: theme.textPrimary, fontFamily: SF_FONT.regular },
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.rowValue,
          { color: theme.textSecondary, fontFamily: SF_FONT.regular },
        ]}
      >
        {value}
      </Text>
    </View>
    {!isLast && (
      <View style={[styles.indentedSep, { marginLeft: 16, backgroundColor: theme.separator }]} />
    )}
  </View>
);

const styles = StyleSheet.create({
  root: { flex: 1 },
  floatingTopBar: {
    position: 'absolute',
    top: 4,
    left: 0,
    right: 0,
    height: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 40,
  },
  topBar: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 82,
    maxWidth: 120,
    gap: 2,
    paddingVertical: 6,
  },
  backText: { fontSize: 16, fontWeight: '400', includeFontPadding: false },
  topTitleAbs: {
    position: 'absolute',
    left: 112,
    right: 112,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    includeFontPadding: false,
  },
  donePill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donePillText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600', includeFontPadding: false },
  scrollPad: { paddingHorizontal: 16, paddingBottom: 48 },
  heroCard: {
    marginTop: 14,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 6,
  },
  mailBadgeImg: {
    width: 58,
    height: 58,
    borderRadius: 15,
    marginBottom: 2,
  },
  iconGridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  iconChoiceCard: {
    width: '48%',
    borderRadius: 20,
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  iconChoiceImg: {
    width: 78,
    height: 78,
    borderRadius: 19,
  },
  iconChoiceMeta: {
    width: '100%',
    gap: 2,
  },
  iconChoiceName: {
    fontSize: 14.5,
    fontWeight: '600',
    flex: 1,
    includeFontPadding: false,
  },
  iconChoiceSub: {
    fontSize: 11.5,
    lineHeight: 15,
  },
  mailBadge: {
    width: 54,
    height: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  heroName: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3 },
  heroDesc: { fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  secLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    letterSpacing: 0.3,
    marginTop: 22,
    marginBottom: 7,
    marginLeft: 14,
    includeFontPadding: false,
  },
  footerNote: {
    fontSize: 12.5,
    lineHeight: 17.5,
    marginTop: 8,
    marginHorizontal: 14,
  },
  card: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  row: {
    overflow: 'visible',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  iosIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  rowLabel: { fontSize: 16, fontWeight: '400', includeFontPadding: false },
  rowSub: { fontSize: 12.5, marginTop: 2 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '50%' },
  rowValue: { fontSize: 15.5, fontWeight: '400' },
  indentedSep: { height: StyleSheet.hairlineWidth },
  sigEditor: {
    minHeight: 84,
    fontSize: 15.5,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  primaryPill: {
    marginTop: 18,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryPillText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', includeFontPadding: false },
  pinSheetBody: {
    padding: 20,
    gap: 14,
  },
  pinTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  pinInput: {
    borderRadius: 14,
    height: 52,
    fontSize: 24,
    textAlign: 'center',
    letterSpacing: 12,
  },
});




