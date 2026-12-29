import { dismissUpdateHyperIsland, showUpdateHyperIsland } from '../../modules/liquid-glass';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SfMailIcon } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import {
  downloadReleaseApkInApp,
  getCurrentAppVersion,
  markReleaseDismissed,
  openInstallPermissionSettingsNative,
  triggerNativeApkInstall,
  type ApkDownloadProgress,
  type AppReleaseInfo,
} from '../services/appUpdateService';
import { getMenuGlassOptics } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { formatBytes } from '../utils/fsBridge';

const POPOVER_SPRING = { damping: 22, stiffness: 420, mass: 0.65 } as const;
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

interface Props {
  visible: boolean;
  release: AppReleaseInfo | null;
  autoStartDownload?: boolean;
  theme: MailThemeTokens;
  groupId: string;
  onClose: () => void;
}

type UpdatePhase = 'idle' | 'downloading' | 'installing' | 'needs_permission' | 'error';

const AppUpdateGlassModalInner: React.FC<Props> = ({
  visible,
  release,
  autoStartDownload = false,
  theme,
  groupId,
  onClose,
}) => {
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [progress, setProgress] = useState<ApkDownloadProgress>({
    receivedBytes: 0,
    totalBytes: 0,
    percent: 0,
  });
  const [downloadedUri, setDownloadedUri] = useState<string | null>(null);
  const lastIslandPctRef = useRef(-10);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [animatingEntry, setAnimatingEntry] = useState(false);

  const scale = useSharedValue(0.88);
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(10);
  const autoFiredRef = useRef(false);

  const isDark = theme.mode === 'dark';
  const menuOptics = getMenuGlassOptics(isDark);
  const currentVersion = getCurrentAppVersion();

  const runInstall = useCallback(async (apkUri: string) => {
    setPhase('installing');
    setErrorMsg(null);
    const res = await triggerNativeApkInstall(apkUri);
    if (res.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPhase('idle');
      return;
    }
    if (res.status === 'needs_permission') {
      setPhase('needs_permission');
      setErrorMsg(res.error ?? 'Allow My Mail to install app updates in Android Settings.');
      return;
    }
    setPhase('error');
    setErrorMsg(res.error ?? 'Could not launch Android installer.');
  }, []);

  const handleStartUpdate = useCallback(async () => {
    if (!release || phase === 'downloading' || phase === 'installing') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setErrorMsg(null);

    if (downloadedUri) {
      await runInstall(downloadedUri);
      return;
    }

    setPhase('downloading');
    setProgress({ receivedBytes: 0, totalBytes: release.apkSizeBytes, percent: 0 });
    lastIslandPctRef.current = 0;
    showUpdateHyperIsland(release.version, 0, 'Starting download...');

    try {
      const localUri = await downloadReleaseApkInApp(release, (p) => {
        setProgress(p);
        if (p.percent === 100 || p.percent - lastIslandPctRef.current >= 4) {
          lastIslandPctRef.current = p.percent;
          showUpdateHyperIsland(release.version, p.percent, `Downloading ${p.percent}%`);
        }
      });
      setDownloadedUri(localUri);
      showUpdateHyperIsland(release.version, 100, 'Ready to install');
      await runInstall(localUri);
      dismissUpdateHyperIsland();
    } catch (err) {
      dismissUpdateHyperIsland();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'Download failed. Please try again.');
    }
  }, [release, phase, downloadedUri, runInstall]);

  useEffect(() => {
    if (visible && release) {
      setAnimatingEntry(true);
      setPhase('idle');
      setErrorMsg(null);
      setDownloadedUri(null);
      autoFiredRef.current = false;
      scale.value = 0.88;
      opacity.value = 0;
      translateY.value = 12;
      scale.value = withSpring(1, POPOVER_SPRING);
      opacity.value = withTiming(1, { duration: 160 });
      translateY.value = withSpring(0, POPOVER_SPRING);
      const t = setTimeout(() => setAnimatingEntry(false), 280);
      return () => clearTimeout(t);
    }
    setAnimatingEntry(false);
    return undefined;
  }, [visible, release?.tagName, scale, opacity, translateY]);

  useEffect(() => {
    if (visible && release && autoStartDownload && !autoFiredRef.current) {
      autoFiredRef.current = true;
      const t = setTimeout(() => {
        void handleStartUpdate();
      }, 280);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [visible, release, autoStartDownload, handleStartUpdate]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'downloading') return true;
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, phase, onClose]);

  const animCardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { translateY: translateY.value }],
  }));

  if (!visible || !release) return null;

  const pillSurfaceBg = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(118,118,128,0.14)';
  const busy = phase === 'downloading' || phase === 'installing';

  return (
    <Pressable
      onPress={() => {
        if (!busy) {
          void markReleaseDismissed(release.tagName);
          onClose();
        }
      }}
      style={[
        styles.portalRoot,
        {
          backgroundColor: isDark ? 'rgba(0, 0, 0, 0.50)' : 'rgba(0, 0, 0, 0.22)',
        },
      ]}
    >
      <Animated.View
        style={[
          styles.glassCard,
          {
            backgroundColor: HAS_NATIVE_GLASS
              ? 'transparent'
              : isDark
                ? 'rgba(34, 34, 40, 0.96)'
                : 'rgba(255, 255, 255, 0.97)',
            borderColor: isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(0, 0, 0, 0.09)',
          },
          animCardStyle,
        ]}
      >
        {HAS_NATIVE_GLASS && (
          <NativeGlassAny
            groupId={groupId}
            isDark={isDark}
            cornerRadius={28}
            blurRadius={menuOptics.blurRadius}
            refraction={menuOptics.refraction}
            chromatic={menuOptics.chromatic}
            edgeReflection={menuOptics.edgeReflection}
            vibrancy={menuOptics.vibrancy}
            frost={menuOptics.frost}
            tintColor={menuOptics.tintColor}
            tintAlpha={menuOptics.tintAlpha}
            interactive={false}
            liveTrack={animatingEntry}
            adaptiveContrast={false}
            style={StyleSheet.absoluteFill}
          />
        )}

        <View
          pointerEvents="none"
          style={[
            styles.specularRim,
            {
              borderTopColor: isDark ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.96)',
              borderLeftColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.7)',
              borderRightColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.6)',
              borderBottomColor: 'transparent',
            },
          ]}
        />

        <Pressable onPress={(e) => e.stopPropagation()} style={styles.innerPad}>
          <View style={[styles.badgeIcon, { backgroundColor: 'rgba(10, 132, 255, 0.18)' }]}>
            <SfMailIcon name="sparkles" size={24} color={theme.accentBlue} />
          </View>

          <Text style={[styles.title, { color: theme.textPrimary, fontFamily: SF_FONT.displayBold }]}>
            Update Available
          </Text>

          <View style={styles.versionRow}>
            <View style={[styles.verPill, { backgroundColor: pillSurfaceBg }]}>
              <Text style={[styles.verText, { color: theme.textSecondary, fontFamily: SF_FONT.semibold }]}>
                v{currentVersion} → v{release.version}
              </Text>
            </View>
            {release.apkSizeBytes > 0 && (
              <Text style={[styles.sizeText, { color: theme.textSecondary, fontFamily: SF_FONT.medium }]}>
                {formatBytes(release.apkSizeBytes)}
              </Text>
            )}
          </View>

          <ScrollView
            style={[
              styles.notesBox,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
              },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.notesLabel, { color: theme.textSecondary, fontFamily: SF_FONT.semibold }]}>
              WHAT'S NEW
            </Text>
            <Text style={[styles.notesBody, { color: theme.textPrimary, fontFamily: SF_FONT.regular }]}>
              {release.notes}
            </Text>
          </ScrollView>

          {phase === 'downloading' && (
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} layout={LinearTransition.springify().damping(24).stiffness(300)} style={styles.progressWrap}>
              <View style={styles.progressTop}>
                <Text style={[styles.progressLabel, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                  Downloading Update...
                </Text>
                <Text style={[styles.progressPct, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                  {progress.percent}%
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: pillSurfaceBg }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: theme.accentBlue,
                      width: `${Math.max(4, Math.min(100, progress.percent))}%`,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.progressSub, { color: theme.textSecondary }]}>
                {formatBytes(progress.receivedBytes)}
                {progress.totalBytes > 0 ? ` / ${formatBytes(progress.totalBytes)}` : ''}
              </Text>
            </Animated.View>
          )}

          {phase === 'installing' && (
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={styles.statusRow}>
              <ActivityIndicator size="small" color={theme.accentBlue} />
              <Text style={[styles.statusText, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                Opening Android Installer...
              </Text>
            </Animated.View>
          )}

          {errorMsg && (
            <Animated.View
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(140)}
              style={[
                styles.errBox,
                {
                  backgroundColor:
                    phase === 'needs_permission'
                      ? 'rgba(255, 159, 10, 0.16)'
                      : 'rgba(255, 69, 58, 0.16)',
                },
              ]}
            >
              <Text
                style={[
                  styles.errText,
                  {
                    color:
                      phase === 'needs_permission' ? theme.flagOrange : theme.destructiveRed,
                    fontFamily: SF_FONT.medium,
                  },
                ]}
              >
                {errorMsg}
              </Text>
            </Animated.View>
          )}

          <View style={styles.btnRow}>
            <Pressable
              disabled={busy}
              onPress={() => {
                void Haptics.selectionAsync();
                void markReleaseDismissed(release.tagName);
                onClose();
              }}
              style={({ pressed }) => [
                styles.btnPill,
                { backgroundColor: pillSurfaceBg, opacity: busy ? 0.45 : pressed ? 0.78 : 1 },
              ]}
            >
              <Text style={[styles.btnText, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                Later
              </Text>
            </Pressable>

            {phase === 'needs_permission' ? (
              <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1 }}>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  openInstallPermissionSettingsNative();
                  setPhase('idle');
                  setErrorMsg(null);
                }}
                style={({ pressed }) => [
                  styles.btnPill,
                  { backgroundColor: theme.accentBlue, opacity: pressed ? 0.82 : 1 },
                ]}
              >
                <Text style={[styles.btnText, { color: '#FFFFFF', fontFamily: SF_FONT.semibold }]}>
                  Allow Install
                </Text>
              </Pressable>
              </Animated.View>
            ) : (
              <Pressable
                disabled={busy}
                onPress={() => void handleStartUpdate()}
                style={({ pressed }) => [
                  styles.btnPill,
                  { backgroundColor: theme.accentBlue, opacity: busy ? 0.6 : pressed ? 0.82 : 1 },
                ]}
              >
                <Text style={[styles.btnText, { color: '#FFFFFF', fontFamily: SF_FONT.semibold }]}>
                  {downloadedUri ? 'Install Now' : phase === 'error' ? 'Retry Update' : 'Update Now'}
                </Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      </Animated.View>
    </Pressable>
  );
};

export const AppUpdateGlassModal = React.memo(AppUpdateGlassModalInner);

const styles = StyleSheet.create({
  portalRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 980,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  glassCard: {
    width: '100%',
    maxWidth: 336,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0px 18px 42px -4px rgba(0, 0, 0, 0.44), 0px 4px 14px -2px rgba(0, 0, 0, 0.24)',
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 27.5,
    borderWidth: 0.75,
  },
  innerPad: {
    padding: 20,
    alignItems: 'center',
  },
  badgeIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 7,
    marginBottom: 14,
  },
  verPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verText: { fontSize: 12.5, fontWeight: '600', includeFontPadding: false },
  sizeText: { fontSize: 12.5 },
  notesBox: {
    width: '100%',
    maxHeight: 150,
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 14,
  },
  notesLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 5,
    includeFontPadding: false,
  },
  notesBody: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  progressWrap: {
    width: '100%',
    gap: 6,
    marginBottom: 14,
  },
  progressTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: { fontSize: 13, fontWeight: '600', includeFontPadding: false },
  progressPct: { fontSize: 13, fontWeight: '700' },
  progressTrack: {
    width: '100%',
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressSub: { fontSize: 11.5, textAlign: 'right' },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  statusText: { fontSize: 13.5 },
  errBox: {
    width: '100%',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  errText: { fontSize: 12.5, lineHeight: 17, textAlign: 'center' },
  btnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  btnPill: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  btnText: { fontSize: 15, fontWeight: '600', includeFontPadding: false },
});
