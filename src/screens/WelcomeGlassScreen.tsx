import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  isLiquidGlassWaveAvailable,
  LiquidGlassBackdrop,
  LiquidGlassWaveOverlay,
} from '../../modules/liquid-glass';
import { AdaptiveNativeGlass } from '../components/liquid-glass/AdaptiveNativeGlass';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const MYMAIL_ICON_M3 = require('../../assets/app-icons/ic_mymail_m3.png');

type WelcomeSlideState = 'idle' | 'pending' | 'success' | 'revealing';

export interface WelcomeGlassScreenProps {
  visible: boolean;
  theme: MailThemeTokens;
  accountEmail?: string | null;
  accountName?: string | null;
  appVersion?: string;
  onPrepareInbox?: () => Promise<void>;
  onToggleTheme: () => void;
  onEnterInbox: () => void;
}

const TRACK_H = 88;
const THUMB_PAD = 6;
const THUMB_SIZE = TRACK_H - THUMB_PAD * 2; // 76px crystal thumb
const CRISP_SPRING = { damping: 28, stiffness: 320, mass: 0.8 } as const;

const ShimmerChar: React.FC<{
  char: string;
  index: number;
  total: number;
  shimmerSV: SharedValue<number>;
  isDark: boolean;
}> = React.memo(({ char, index, total, shimmerSV, isDark }) => {
  const dim = isDark ? 'rgba(255,255,255,0.36)' : 'rgba(17,24,39,0.38)';
  const lit = isDark ? 'rgba(255,255,255,0.96)' : 'rgba(17,24,39,0.94)';
  const norm = index / Math.max(1, total - 1);

  const charStyle = useAnimatedStyle(() => {
    const head = shimmerSV.value * 1.55 - 0.25;
    const dist = Math.abs(norm - head);
    const g = Math.max(0, 1 - dist / 0.22);
    const eased = g * g * (3 - 2 * g);
    return {
      color: interpolateColor(eased, [0, 1], [dim, lit]),
    };
  });

  return <Animated.Text style={[styles.shimmerChar, charStyle]}>{char}</Animated.Text>;
});

const RotatingSpinner: React.FC<{ color: string }> = ({ color }) => {
  const rot = useSharedValue<number>(0);
  useEffect(() => {
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 780, easing: Easing.linear }), -1, false);
  }, [rot]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path
          d="M20.5 12a8.5 8.5 0 1 1-5.88-8.08"
          stroke={color}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
};

const SelfDrawingCheck: React.FC<{ color: string }> = ({ color }) => {
  const dash = useSharedValue<number>(30);
  useEffect(() => {
    dash.value = 30;
    dash.value = withTiming(0, { duration: 360, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  }, [dash]);

  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));

  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <AnimatedPath
        d="M5.5 12.8l4.4 4.4L18.8 7.8"
        stroke={color}
        strokeWidth={2.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="30"
        animatedProps={animatedProps}
      />
    </Svg>
  );
};

const WelcomeHairlineGrid: React.FC<{ isDark: boolean; winW: number; winH: number }> = React.memo(
  ({ isDark, winW, winH }) => {
    const cell = 38;
    const cols = Math.ceil(winW / cell) + 1;
    const rows = Math.ceil((winH * 0.56) / cell);
    const gridTop = winH * 0.24;
    const lineRgb = isDark ? '255,255,255' : '0,0,0';

    return (
      <Svg width={winW} height={winH} style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: cols }, (_, c) => {
          const x = c * cell + (winW - (cols - 1) * cell) * 0.5;
          const dx = Math.abs((x - winW * 0.5) / (winW * 0.46));
          const op = Math.max(0, Math.min(1, (1 - dx) / 0.45)) * (isDark ? 0.12 : 0.09);
          if (op < 0.01) return null;
          return (
            <Path
              key={`v${c}`}
              d={`M${x} ${gridTop} V${gridTop + rows * cell}`}
              stroke={`rgba(${lineRgb},${op.toFixed(3)})`}
              strokeWidth={1}
            />
          );
        })}
        {Array.from({ length: rows + 1 }, (_, r) => {
          const y = gridTop + r * cell;
          const dy = Math.abs((y - (gridTop + rows * cell * 0.5)) / (rows * cell * 0.52));
          const op = Math.max(0, Math.min(1, (1 - dy) / 0.45)) * (isDark ? 0.12 : 0.09);
          if (op < 0.01) return null;
          return (
            <Path
              key={`h${r}`}
              d={`M18 ${y} H${winW - 18}`}
              stroke={`rgba(${lineRgb},${op.toFixed(3)})`}
              strokeWidth={1}
            />
          );
        })}
      </Svg>
    );
  }
);

export const WelcomeGlassScreen: React.FC<WelcomeGlassScreenProps> = ({
  visible,
  theme,
  accountEmail,
  accountName,
  appVersion = '1.0',
  onPrepareInbox,
  onToggleTheme,
  onEnterInbox,
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const isDark = theme.mode === 'dark';

  const railInset = 14;
  const trackMaxW = Math.min(winW - 56, 336);
  const maxTravel = Math.max(40, trackMaxW - THUMB_SIZE - THUMB_PAD * 2);

  const [slideState, setSlideState] = useState<WelcomeSlideState>('idle');
  const [backdropHidden, setBackdropHidden] = useState(false);
  const [themeWaveId, setThemeWaveId] = useState(0);
  const [revealWave, setRevealWave] = useState<{ id: number; x: number; y: number }>({
    id: 0,
    x: winW * 0.74,
    y: winH * 0.64,
  });

  const thumbAnchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const aliveRef = useRef(true);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      if (aliveRef.current) fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearScheduled = useCallback(() => {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
  }, []);

  const slideX = useSharedValue<number>(0);
  const heldSV = useSharedValue<number>(0);
  const shimmerSV = useSharedValue<number>(0);
  const collapseSV = useSharedValue<number>(0);
  const successSV = useSharedValue<number>(0);
  const fallbackRevealSV = useSharedValue<number>(0);
  const lockedSV = useSharedValue<number>(0);
  const enterHeroSV = useSharedValue<number>(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      clearScheduled();
    };
  }, [clearScheduled]);

  useEffect(() => {
    if (!visible) {
      clearScheduled();
      return;
    }
    clearScheduled();
    setSlideState('idle');
    setBackdropHidden(false);
    lockedSV.value = 0;
    slideX.value = 0;
    heldSV.value = 0;
    collapseSV.value = 0;
    successSV.value = 0;
    fallbackRevealSV.value = 0;
    enterHeroSV.value = 0;
    enterHeroSV.value = withDelay(50, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [visible, clearScheduled, collapseSV, enterHeroSV, fallbackRevealSV, heldSV, lockedSV, slideX, successSV]);

  useEffect(() => {
    if (!visible) return;
    shimmerSV.value = 0;
    shimmerSV.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.ease) }),
        withDelay(700, withTiming(0, { duration: 0 }))
      ),
      -1,
      false
    );
  }, [visible, shimmerSV]);

  const beginRevealWave = useCallback(() => {
    if (!aliveRef.current) return;
    setSlideState('revealing');

    const launchWithPos = (cx: number, cy: number) => {
      if (!aliveRef.current) return;
      if (isLiquidGlassWaveAvailable()) {
        setRevealWave((prev) => ({ id: prev.id + 1, x: cx, y: cy }));
        schedule(() => setBackdropHidden(true), 95);
        schedule(() => onEnterInbox(), 2400);
      } else {
        fallbackRevealSV.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
        schedule(() => onEnterInbox(), 440);
      }
    };

    const node = thumbAnchorRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        if (w > 10 && h > 10) {
          launchWithPos(x + w * 0.5, y + h * 0.5);
        } else {
          launchWithPos(winW * 0.74, winH * 0.64);
        }
      });
    } else {
      launchWithPos(winW * 0.74, winH * 0.64);
    }
  }, [fallbackRevealSV, onEnterInbox, schedule, winH, winW]);

  const handleSlideConfirmed = useCallback(() => {
    if (!aliveRef.current) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setSlideState('pending');
    collapseSV.value = withSpring(1, CRISP_SPRING);

    const minWait = new Promise<void>((r) => setTimeout(r, 640));
    const prep = onPrepareInbox ? onPrepareInbox().catch(() => undefined) : Promise.resolve();

    void Promise.all([minWait, prep]).then(() => {
      if (!aliveRef.current) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSlideState('success');
      successSV.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
      schedule(() => beginRevealWave(), 520);
    });
  }, [beginRevealWave, collapseSV, onPrepareInbox, schedule, successSV]);

  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(slideState === 'idle')
      .minDistance(0)
      .onBegin(() => {
        if (lockedSV.value === 1) return;
        heldSV.value = withSpring(1, CRISP_SPRING);
      })
      .onUpdate((e) => {
        if (lockedSV.value === 1) return;
        const clamped = e.translationX < 0 ? e.translationX * 0.12 : Math.min(maxTravel, e.translationX);
        slideX.value = clamped;
        if (clamped >= maxTravel * 0.88) {
          lockedSV.value = 1;
          slideX.value = withSpring(maxTravel, CRISP_SPRING);
          heldSV.value = withSpring(0, CRISP_SPRING);
          runOnJS(handleSlideConfirmed)();
        }
      })
      .onEnd((e) => {
        if (lockedSV.value === 1) return;
        heldSV.value = withSpring(0, CRISP_SPRING);
        if (e.translationX >= maxTravel * 0.85) {
          lockedSV.value = 1;
          slideX.value = withSpring(maxTravel, CRISP_SPRING);
          runOnJS(handleSlideConfirmed)();
        } else {
          slideX.value = withSpring(0, CRISP_SPRING);
        }
      })
      .onFinalize(() => {
        heldSV.value = withSpring(0, CRISP_SPRING);
        if (lockedSV.value === 0) {
          slideX.value = withSpring(0, CRISP_SPRING);
        }
      });
  }, [handleSlideConfirmed, heldSV, lockedSV, maxTravel, slideState, slideX]);

  const heroStageAnimStyle = useAnimatedStyle(() => ({
    opacity: enterHeroSV.value,
    transform: [{ translateY: (1 - enterHeroSV.value) * 14 }],
  }));

  const trackCollapseAnimStyle = useAnimatedStyle(() => ({
    left: interpolate(collapseSV.value, [0, 1], [0, maxTravel]),
    opacity: interpolate(collapseSV.value, [0, 0.9, 1], [1, 0.85, 0.16]),
  }));

  const idleLabelAnimStyle = useAnimatedStyle(() => ({
    opacity:
      interpolate(slideX.value, [0, maxTravel * 0.45], [1, 0], Extrapolation.CLAMP) *
      interpolate(collapseSV.value, [0, 0.25], [1, 0], Extrapolation.CLAMP),
  }));

  const openingLabelAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapseSV.value, [0.35, 0.95], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateX: interpolate(collapseSV.value, [0.35, 1], [14, 0], Extrapolation.CLAMP) }],
  }));

  // Uniform clean scale ONLY — ZERO rubber wobble!
  const thumbAnimStyle = useAnimatedStyle(() => {
    const holdGrow = 1 + heldSV.value * 0.06;
    return {
      transform: [{ translateX: slideX.value }, { scale: holdGrow }],
    };
  });

  const thumbSolidFillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapseSV.value, [0, 0.7, 1], [0, 0.86, 1], Extrapolation.CLAMP),
    backgroundColor: interpolateColor(successSV.value, [0, 1], [isDark ? '#F2F4F8' : '#FFFFFF', '#3291FF']),
  }));

  const fallbackRootStyle = useAnimatedStyle(() => ({
    opacity: 1 - fallbackRevealSV.value,
  }));

  const handleThemeFlip = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setThemeWaveId((n) => n + 1);
    onToggleTheme();
  }, [onToggleTheme]);

  const shimmerChars = useMemo(() => Array.from('Slide to explore'), []);

  if (!visible) return null;

  const bgHex = isDark ? '#0A0A0A' : '#FFFFFF';
  const railColor = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.085)';
  const reticleBg = isDark ? '#0A0A0A' : '#FFFFFF';
  const reticleBorder = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)';
  const primaryText = isDark ? '#FFFFFF' : '#0A0A0A';
  const mutedText = isDark ? 'rgba(255,255,255,0.52)' : 'rgba(17,24,39,0.55)';
  const trackBg = isDark ? 'rgba(255,255,255,0.085)' : 'rgba(0,0,0,0.055)';

  const cleanName = accountName?.trim() ? accountName.trim().split(/\s+/)[0] : null;
  const subtitleText = accountEmail
    ? cleanName
      ? `Welcome back, ${cleanName} · ${accountEmail}`
      : `Signed in as ${accountEmail}`
    : 'Optical liquid glass mail for Android.';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onEnterInbox}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[styles.root, fallbackRootStyle]}>
          {/* LAYER 1: Single Clean Sibling Backdrop (NO Nested Backdrops!) */}
          {!backdropHidden ? (
            <LiquidGlassBackdrop
              groupId="mail_welcome_bg"
              style={[StyleSheet.absoluteFill, { backgroundColor: bgHex }]}
            >
              <WelcomeHairlineGrid isDark={isDark} winW={winW} winH={winH} />
              <View pointerEvents="none" style={[styles.railVert, { left: railInset, backgroundColor: railColor }]} />
              <View pointerEvents="none" style={[styles.railVert, { right: railInset, backgroundColor: railColor }]} />
            </LiquidGlassBackdrop>
          ) : null}

          {/* LAYER 2: Foreground Welcome UI (Sibling ABOVE Backdrop -> 100% Real AGSL Thumb!) */}
          {!backdropHidden ? (
            <View style={styles.foreground}>
              {/* Top Minimalist Header Bar */}
              <View
                style={[
                  styles.topBar,
                  {
                    paddingTop: insets.top + 8,
                    paddingHorizontal: railInset + 14,
                    borderBottomColor: railColor,
                  },
                ]}
              >
                <View style={styles.brandRow}>
                  <Image source={MYMAIL_ICON_M3} style={styles.brandIcon} />
                  <View>
                    <Text style={[styles.brandName, { color: primaryText, fontFamily: SF_FONT.displayBold }]}>
                      My Mail
                    </Text>
                    <Text style={[styles.brandVersion, { color: mutedText, fontFamily: SF_FONT.medium }]}>
                      v{appVersion} · Liquid Glass
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={handleThemeFlip}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Toggle theme"
                  style={[
                    styles.headerIconBtn,
                    {
                      borderColor: railColor,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                    },
                  ]}
                >
                  {isDark ? (
                    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
                      <Circle cx={12} cy={12} r={4.2} stroke={primaryText} strokeWidth={2} />
                      <Path
                        d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"
                        stroke={primaryText}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    </Svg>
                  ) : (
                    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M20.2 14.8A8.2 8.2 0 1 1 9.2 3.8a6.4 6.4 0 0 0 11 11Z"
                        stroke={primaryText}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  )}
                </Pressable>

                <View pointerEvents="none" style={[styles.reticle, { left: railInset - 3, bottom: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
                <View pointerEvents="none" style={[styles.reticle, { right: railInset - 3, bottom: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
              </View>

              {/* Center Hero Stage */}
              <Animated.View style={[styles.heroCenter, heroStageAnimStyle]}>
                <Text style={[styles.heroTitle, { color: primaryText, fontFamily: SF_FONT.displayBold }]}>
                  {'Mail that\nbends the glass.'}
                </Text>

                <Text numberOfLines={2} style={[styles.heroSubtitle, { color: mutedText, fontFamily: SF_FONT.regular }]}>
                  {subtitleText}
                </Text>

                {/* Giant Bare Glass Slide to Explore */}
                <View style={[styles.slideWrap, { width: trackMaxW }]}>
                  <GestureDetector gesture={panGesture}>
                    <View style={[styles.slideHost, { width: trackMaxW, height: TRACK_H }]}>
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.bareTrack,
                          {
                            backgroundColor: trackBg,
                            borderRadius: TRACK_H / 2,
                            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)',
                          },
                          trackCollapseAnimStyle,
                        ]}
                      />

                      <Animated.View pointerEvents="none" style={[styles.idleLabelRow, idleLabelAnimStyle]}>
                        {shimmerChars.map((ch, idx) => (
                          <ShimmerChar
                            key={idx}
                            char={ch}
                            index={idx}
                            total={shimmerChars.length}
                            shimmerSV={shimmerSV}
                            isDark={isDark}
                          />
                        ))}
                      </Animated.View>

                      <Animated.View
                        pointerEvents="none"
                        style={[styles.openingLabelWrap, { right: THUMB_SIZE + THUMB_PAD + 20 }, openingLabelAnimStyle]}
                      >
                        <Text style={[styles.openingText, { color: primaryText, fontFamily: SF_FONT.medium }]}>
                          Opening
                        </Text>
                      </Animated.View>

                      <Animated.View
                        ref={thumbAnchorRef}
                        collapsable={false}
                        pointerEvents="none"
                        style={[
                          styles.thumb,
                          {
                            width: THUMB_SIZE,
                            height: THUMB_SIZE,
                            borderRadius: THUMB_SIZE / 2,
                            left: THUMB_PAD,
                            top: THUMB_PAD,
                            borderColor: isDark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.88)',
                          },
                          thumbAnimStyle,
                        ]}
                      >
                        {slideState === 'idle' ? (
                          <AdaptiveNativeGlass
                            groupId="mail_welcome_bg"
                            isDark={isDark}
                            cornerRadius={THUMB_SIZE / 2}
                            surfaceMode={3}
                            blurRadius={0}
                            liveTrack={true}
                            style={[StyleSheet.absoluteFill, { borderRadius: THUMB_SIZE / 2 }]}
                          />
                        ) : null}

                        <Animated.View
                          style={[StyleSheet.absoluteFill, { borderRadius: THUMB_SIZE / 2 }, thumbSolidFillStyle]}
                        />

                        <View style={styles.thumbGlyph}>
                          {slideState === 'pending' ? (
                            <RotatingSpinner color="#111827" />
                          ) : slideState === 'success' || slideState === 'revealing' ? (
                            <SelfDrawingCheck color="#FFFFFF" />
                          ) : (
                            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                              <Path
                                d="M9.5 6.5l5.5 5.5-5.5 5.5"
                                stroke={primaryText}
                                strokeWidth={2.4}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </Svg>
                          )}
                        </View>
                      </Animated.View>
                    </View>
                  </GestureDetector>
                </View>
              </Animated.View>

              {/* Minimalist Bottom Rail Footer */}
              <View
                style={[
                  styles.bottomBar,
                  {
                    paddingBottom: Math.max(insets.bottom, 16) + 8,
                    paddingHorizontal: railInset + 16,
                    borderTopColor: railColor,
                  },
                ]}
              >
                <View pointerEvents="none" style={[styles.reticle, { left: railInset - 3, top: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
                <View pointerEvents="none" style={[styles.reticle, { right: railInset - 3, top: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
                <Text style={[styles.footerText, { color: mutedText }]}>AGSL v7 Optical Engine</Text>
                <Pressable onPress={onEnterInbox} hitSlop={10}>
                  <Text style={[styles.footerSkip, { color: primaryText }]}>Skip ›</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* LAYER 3: Theme Flip Wave & Radial Reveal Wave */}
          <LiquidGlassWaveOverlay
            groupId="mail_welcome_bg"
            isDark={isDark}
            palette="colorful"
            waveType={revealWave.id > 0 ? 'center' : 'vertical'}
            triggerId={themeWaveId + revealWave.id * 100}
            sourceX={revealWave.id > 0 ? revealWave.x - 36 : -1}
            sourceY={revealWave.id > 0 ? revealWave.y - 36 : -1}
            sourceW={revealWave.id > 0 ? 72 : 0}
            sourceH={revealWave.id > 0 ? 72 : 0}
            revealMode={revealWave.id > 0}
            cornerRadius={26}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  foreground: {
    flex: 1,
    zIndex: 10,
  },
  railVert: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    zIndex: 4,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
    zIndex: 5,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
  },
  brandName: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.35,
    lineHeight: 19,
  },
  brandVersion: {
    fontSize: 11,
    marginTop: 1,
    letterSpacing: -0.1,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  reticle: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    zIndex: 8,
  },
  heroCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  heroTitle: {
    fontSize: 40,
    lineHeight: 45,
    fontWeight: '700',
    letterSpacing: -1.3,
    textAlign: 'center',
  },
  heroSubtitle: {
    fontSize: 14.5,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 14,
    maxWidth: 300,
  },
  slideWrap: {
    marginTop: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideHost: {
    position: 'relative',
    justifyContent: 'center',
  },
  bareTrack: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  idleLabelRow: {
    position: 'absolute',
    left: THUMB_SIZE + THUMB_PAD + 14,
    right: 22,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shimmerChar: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  openingLabelWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  openingText: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
  thumb: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.8,
  },
  thumbGlyph: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  footerText: {
    fontSize: 12,
    fontWeight: '600',
  },
  footerSkip: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});

export default WelcomeGlassScreen;
