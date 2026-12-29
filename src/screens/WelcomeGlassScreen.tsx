import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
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
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Path, Rect, Stop } from 'react-native-svg';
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
  /** Optional async preloader run during the "Opening" spinner so Inbox is already populated before reveal. */
  onPrepareInbox?: () => Promise<void>;
  onToggleTheme: () => void;
  onEnterInbox: () => void;
}

const TRACK_H = 96;
const THUMB_PAD = 8;
const THUMB_SIZE = 80;

// ---------------------------------------------------------------------------
// Per-character luminous shimmer ("Slide to explore")
// ---------------------------------------------------------------------------
const ShimmerChar: React.FC<{
  char: string;
  index: number;
  total: number;
  shimmerSV: SharedValue<number>;
  isDark: boolean;
}> = React.memo(({ char, index, total, shimmerSV, isDark }) => {
  const dimCol = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(17,24,39,0.36)';
  const litCol = isDark ? 'rgba(255,255,255,0.96)' : 'rgba(17,24,39,0.94)';
  const norm = index / Math.max(1, total - 1);

  const charStyle = useAnimatedStyle(() => {
    const head = shimmerSV.value * 1.5 - 0.25;
    const dist = Math.abs(norm - head);
    const glow = Math.max(0, 1 - dist / 0.22);
    const eased = glow * glow * (3 - 2 * glow);
    return {
      color: interpolateColor(eased, [0, 1], [dimCol, litCol]),
    };
  });

  return (
    <Animated.Text style={[styles.shimmerChar, charStyle]}>
      {char}
    </Animated.Text>
  );
});

const RotatingSpinner: React.FC<{ color: string }> = ({ color }) => {
  const rot = useSharedValue<number>(0);
  useEffect(() => {
    rot.value = 0;
    rot.value = withRepeat(
      withTiming(360, { duration: 780, easing: Easing.linear }),
      -1,
      false
    );
  }, [rot]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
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
    dash.value = withTiming(0, {
      duration: 380,
      easing: Easing.bezier(0.65, 0, 0.35, 1),
    });
  }, [dash]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: dash.value,
  }));

  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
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
  const [passThroughTouch, setPassThroughTouch] = useState(false);
  const [themeWaveId, setThemeWaveId] = useState(0);
  const [revealWave, setRevealWave] = useState<{
    id: number;
    x: number;
    y: number;
  }>({ id: 0, x: winW * 0.76, y: winH * 0.66 });

  const thumbAnchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const aliveRef = useRef(true);
  const touchedRef = useRef(false);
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

  // Core 120Hz Shared Values
  const slideX = useSharedValue<number>(0);
  const heldSV = useSharedValue<number>(0);
  const stretchSV = useSharedValue<number>(0);
  const hintNudgeSV = useSharedValue<number>(0);
  const shimmerSV = useSharedValue<number>(0);
  const collapseSV = useSharedValue<number>(0); // 0 = full track, 1 = collapsed ring around right thumb
  const successSV = useSharedValue<number>(0);  // 0 = white spinner disc, 1 = Apple Blue checkmark
  const pageLeanSV = useSharedValue<number>(0); // 0 = flat, 1 = full inward lean towards thumb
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

  // Reset cleanly each time Welcome screen opens
  useEffect(() => {
    if (!visible) {
      clearScheduled();
      return;
    }
    clearScheduled();
    setSlideState('idle');
    setBackdropHidden(false);
    setPassThroughTouch(false);
    touchedRef.current = false;
    lockedSV.value = 0;
    slideX.value = 0;
    heldSV.value = 0;
    stretchSV.value = 0;
    collapseSV.value = 0;
    successSV.value = 0;
    pageLeanSV.value = 0;
    fallbackRevealSV.value = 0;
    enterHeroSV.value = 0;
    enterHeroSV.value = withDelay(
      60,
      withTiming(1, { duration: 540, easing: Easing.out(Easing.cubic) })
    );
  }, [
    visible,
    clearScheduled,
    collapseSV,
    enterHeroSV,
    fallbackRevealSV,
    heldSV,
    lockedSV,
    pageLeanSV,
    slideX,
    stretchSV,
    successSV,
  ]);

  // Continuous luminous shimmer loop across "Slide to explore"
  useEffect(() => {
    if (!visible) return;
    shimmerSV.value = 0;
    shimmerSV.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.ease) }),
        withDelay(650, withTiming(0, { duration: 0 }))
      ),
      -1,
      false
    );
  }, [shimmerSV, visible]);

  // Idle gentle thumb nudge every 4.2s until touched
  useEffect(() => {
    if (!visible || slideState !== 'idle') return undefined;
    const id = setInterval(() => {
      if (touchedRef.current) return;
      hintNudgeSV.value = withSequence(
        withTiming(7, { duration: 240, easing: Easing.out(Easing.quad) }),
        withSpring(0, { damping: 14, stiffness: 220 })
      );
    }, 4200);
    return () => clearInterval(id);
  }, [hintNudgeSV, slideState, visible]);

  const beginOpeningSequence = useCallback(() => {
    if (slideState !== 'idle') return;
    touchedRef.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setSlideState('pending');

    // 1. Collapse track from left into circular ring around right thumb + lean page deeper
    collapseSV.value = withSpring(1, { damping: 20, stiffness: 220, mass: 0.82 });
    pageLeanSV.value = withTiming(0.82, {
      duration: 580,
      easing: Easing.out(Easing.cubic),
    });

    // 2. Wait for BOTH minimum smooth spinner beat (660ms) AND Inbox email pre-sync readiness!
    const minBeat = new Promise<void>((resolve) => {
      schedule(resolve, 660);
    });
    const prepWork = onPrepareInbox
      ? Promise.race([
          onPrepareInbox().catch(() => {}),
          new Promise<void>((resolve) => {
            schedule(resolve, 3200);
          }),
        ])
      : Promise.resolve();

    void Promise.all([minBeat, prepWork]).then(() => {
      if (!aliveRef.current) return;
      // 3. Morph thumb into vibrant Apple Blue + self-drawing check + peak strike lean
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSlideState('success');
      successSV.value = withSpring(1, { damping: 16, stiffness: 260, mass: 0.72 });
      pageLeanSV.value = withTiming(1.0, {
        duration: 380,
        easing: Easing.out(Easing.cubic),
      });

      // 4. Hold the LANDING_TURN beat (480ms) so blue checkmark shines, then fire radial wave reveal!
      schedule(() => {
        setSlideState('revealing');

        const launchReveal = (cx: number, cy: number) => {
          if (!aliveRef.current) return;
          if (isLiquidGlassWaveAvailable()) {
            setRevealWave((prev) => ({
              id: prev.id + 1,
              x: cx - 40,
              y: cy - 40,
            }));
            // Wait 95ms so native `post { fireWave() }` has captured the frozen Welcome snapshot
            // before hiding the static Welcome backdrop underneath!
            schedule(() => setBackdropHidden(true), 95);
            // Let user interact with Inbox as soon as the wave front crosses screen (~980ms)
            schedule(() => setPassThroughTouch(true), 980);
            // Unmount cleanly ONLY AFTER the 2450ms edge aurora rim has faded out to 0%
            schedule(() => onEnterInbox(), 2550);
          } else {
            // Graceful fallback for Android < 13
            setPassThroughTouch(true);
            fallbackRevealSV.value = withTiming(1, {
              duration: 520,
              easing: Easing.inOut(Easing.cubic),
            });
            schedule(() => onEnterInbox(), 540);
          }
        };

        const node = thumbAnchorRef.current;
        if (node && typeof node.measureInWindow === 'function') {
          node.measureInWindow((x, y, w, h) => {
            if (w > 10 && h > 10) {
              launchReveal(x + w * 0.5, y + h * 0.5);
            } else {
              launchReveal(winW * 0.76, winH * 0.65);
            }
          });
        } else {
          launchReveal(winW * 0.76, winH * 0.65);
        }
      }, 480);
    });
  }, [
    collapseSV,
    fallbackRevealSV,
    onEnterInbox,
    onPrepareInbox,
    pageLeanSV,
    schedule,
    slideState,
    successSV,
    winH,
    winW,
  ]);

  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(slideState === 'idle')
      .minDistance(0)
      .onBegin(() => {
        if (lockedSV.value === 1) return;
        heldSV.value = withSpring(1, { damping: 16, stiffness: 320, mass: 0.7 });
      })
      .onUpdate((e) => {
        if (lockedSV.value === 1) return;
        const raw = e.translationX;
        const clamped = raw < 0 ? raw * 0.14 : Math.min(maxTravel, raw);
        slideX.value = clamped;
        const frac = Math.max(0, Math.min(1, clamped / Math.max(1, maxTravel)));
        pageLeanSV.value = frac * 0.34;
        stretchSV.value = Math.max(-0.14, Math.min(0.14, e.velocityX * 0.000055));

        if (clamped >= maxTravel * 0.90) {
          lockedSV.value = 1;
          slideX.value = withSpring(maxTravel, { damping: 20, stiffness: 260 });
          heldSV.value = withSpring(0, { damping: 18, stiffness: 260 });
          stretchSV.value = withTiming(0, { duration: 150 });
          runOnJS(beginOpeningSequence)();
        }
      })
      .onEnd((e) => {
        if (lockedSV.value === 1) return;
        const frac = slideX.value / Math.max(1, maxTravel);
        if (frac >= 0.86 || (e.velocityX > 480 && frac >= 0.45)) {
          lockedSV.value = 1;
          slideX.value = withSpring(maxTravel, { damping: 20, stiffness: 260 });
          heldSV.value = withSpring(0, { damping: 18, stiffness: 260 });
          stretchSV.value = withTiming(0, { duration: 150 });
          runOnJS(beginOpeningSequence)();
        }
      })
      .onFinalize(() => {
        heldSV.value = withSpring(0, { damping: 16, stiffness: 260 });
        stretchSV.value = withTiming(0, { duration: 160 });
        if (lockedSV.value === 0) {
          slideX.value = withSpring(0, { damping: 15, stiffness: 210, mass: 0.82 });
          pageLeanSV.value = withSpring(0, { damping: 18, stiffness: 220 });
        }
      });
  }, [
    beginOpeningSequence,
    heldSV,
    lockedSV,
    maxTravel,
    pageLeanSV,
    slideState,
    slideX,
    stretchSV,
  ]);

  const heroStageAnimStyle = useAnimatedStyle(() => {
    const lean = pageLeanSV.value;
    const sc = interpolate(lean, [0, 1], [1, 0.962], Extrapolation.CLAMP);
    const tx = interpolate(lean, [0, 1], [0, 8], Extrapolation.CLAMP);
    const ty = interpolate(lean, [0, 1], [0, 10], Extrapolation.CLAMP);
    const rotDeg = interpolate(lean, [0, 1], [0, -2.1], Extrapolation.CLAMP);
    return {
      opacity: enterHeroSV.value,
      transform: [
        { translateY: (1 - enterHeroSV.value) * 18 + ty },
        { translateX: tx },
        { scale: sc },
        { rotateZ: `${rotDeg}deg` },
      ],
    };
  });

  const trackCollapseAnimStyle = useAnimatedStyle(() => {
    const leftInset = interpolate(collapseSV.value, [0, 1], [0, maxTravel]);
    const borderOp = interpolate(collapseSV.value, [0, 0.85, 1], [1, 0.5, 0]);
    return {
      left: leftInset,
      opacity: interpolate(collapseSV.value, [0, 0.9, 1], [1, 0.85, 0.16]),
      borderColor: isDark
        ? `rgba(255,255,255,${(0.11 * borderOp).toFixed(3)})`
        : `rgba(0,0,0,${(0.07 * borderOp).toFixed(3)})`,
    };
  });

  const idleLabelAnimStyle = useAnimatedStyle(() => {
    const dragFade = interpolate(slideX.value, [0, maxTravel * 0.45], [1, 0], Extrapolation.CLAMP);
    const collFade = interpolate(collapseSV.value, [0, 0.25], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: Math.min(dragFade, collFade),
    };
  });

  const openingLabelAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapseSV.value, [0.35, 0.95], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(collapseSV.value, [0.35, 1], [14, 0], Extrapolation.CLAMP) },
    ],
  }));

  const thumbAnimStyle = useAnimatedStyle(() => {
    const absS = Math.abs(stretchSV.value);
    const holdGrow = 1 + heldSV.value * 0.12;
    const successPop = 1 + Math.sin(successSV.value * Math.PI) * 0.09;
    return {
      transform: [
        { translateX: slideX.value + hintNudgeSV.value },
        { scaleX: holdGrow * successPop * (1 + absS * 1.25) },
        { scaleY: holdGrow * successPop * (1 - absS * 0.55) },
      ],
    };
  });

  const thumbSolidFillStyle = useAnimatedStyle(() => {
    const whiteOp = interpolate(collapseSV.value, [0, 0.7, 1], [0, 0.82, 1], Extrapolation.CLAMP);
    const bg = interpolateColor(
      successSV.value,
      [0, 1],
      [isDark ? '#F2F4F8' : '#FFFFFF', '#3291FF']
    );
    return {
      opacity: whiteOp,
      backgroundColor: bg,
    };
  });

  const fallbackRootStyle = useAnimatedStyle(() => ({
    opacity: 1 - fallbackRevealSV.value,
    transform: [{ scale: 1 + fallbackRevealSV.value * 0.08 }],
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

  const cleanName = accountName?.trim()
    ? accountName.trim().split(/\s+/)[0]
    : null;
  const subtitleText = accountEmail
    ? cleanName
      ? `Welcome back, ${cleanName} · ${accountEmail}`
      : `Signed in as ${accountEmail}`
    : 'Optical liquid glass mail for Android.';

  return (
    <Animated.View
      pointerEvents={passThroughTouch ? 'none' : 'auto'}
      style={[styles.overlayRoot, fallbackRootStyle]}
    >
      {/* Static Welcome Page inside its own Backdrop Group so AGSL Wave captures & wipes it cleanly! */}
      <View
        pointerEvents={backdropHidden ? 'none' : 'auto'}
        style={[
          StyleSheet.absoluteFill,
          { opacity: backdropHidden ? 0 : 1 },
        ]}
      >
        <LiquidGlassBackdrop
          groupId="mail_welcome"
          style={[styles.canvas, { backgroundColor: bgHex }]}
        >
          {/* Dedicated sibling backdrop for the 80x80 crystal thumb so !isDescendantOf(backdrop) is TRUE! */}
          <LiquidGlassBackdrop
            groupId="mail_welcome_bg"
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: bgHex }]}
          >
            <View style={[styles.railVert, { left: railInset, backgroundColor: railColor }]} />
            <View style={[styles.railVert, { right: railInset, backgroundColor: railColor }]} />
          </LiquidGlassBackdrop>
          {/* Architectural Full-Height Hairline Rails */}
          <View
            pointerEvents="none"
            style={[styles.railVert, { left: railInset, backgroundColor: railColor }]}
          />
          <View
            pointerEvents="none"
            style={[styles.railVert, { right: railInset, backgroundColor: railColor }]}
          />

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
                <Text
                  style={[
                    styles.brandName,
                    { color: primaryText, fontFamily: SF_FONT.displayBold },
                  ]}
                >
                  My Mail
                </Text>
                <Text
                  style={[
                    styles.brandVersion,
                    { color: mutedText, fontFamily: SF_FONT.medium },
                  ]}
                >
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

            <View
              pointerEvents="none"
              style={[
                styles.reticle,
                {
                  left: railInset - 3,
                  bottom: -3.5,
                  backgroundColor: reticleBg,
                  borderColor: reticleBorder,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.reticle,
                {
                  right: railInset - 3,
                  bottom: -3.5,
                  backgroundColor: reticleBg,
                  borderColor: reticleBorder,
                },
              ]}
            />
          </View>

          {/* Center Hero Stage */}
          <Animated.View style={[styles.heroCenter, heroStageAnimStyle]}>
            <Text
              style={[
                styles.heroTitle,
                { color: primaryText, fontFamily: SF_FONT.displayBold },
              ]}
            >
              {'Mail that\nbends the glass.'}
            </Text>

            <Text
              numberOfLines={2}
              style={[
                styles.heroSubtitle,
                { color: mutedText, fontFamily: SF_FONT.regular },
              ]}
            >
              {subtitleText}
            </Text>

            {/* Giant 96px Bare GlassSlideToConfirm */}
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
                      },
                      trackCollapseAnimStyle,
                    ]}
                  />

                  <Animated.View
                    pointerEvents="none"
                    style={[styles.idleLabelRow, idleLabelAnimStyle]}
                  >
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
                    style={[
                      styles.openingLabelWrap,
                      { right: THUMB_SIZE + THUMB_PAD + 20 },
                      openingLabelAnimStyle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.openingText,
                        { color: primaryText, fontFamily: SF_FONT.medium },
                      ]}
                    >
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
                      },
                      thumbAnimStyle,
                    ]}
                  >
                    {slideState === 'idle' ? (
                      <AdaptiveNativeGlass
                        groupId="mail_welcome_bg"
                        isDark={isDark}
                        liveTrack={true}
                        cornerRadius={THUMB_SIZE / 2}
                        surfaceMode={3}
                        blurRadius={2}
                        refraction={0.72}
                        chromatic={0.24}
                        edgeReflection={0.62}
                        vibrancy={1.30}
                        frost={0.05}
                        causticStrength={0.16}
                        rimMirrorStrength={0.22}
                        tintColor={isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.45)'}
                        style={[StyleSheet.absoluteFill, { borderRadius: THUMB_SIZE / 2 }]}
                      />
                    ) : null}

                    <Animated.View
                      style={[
                        StyleSheet.absoluteFill,
                        { borderRadius: THUMB_SIZE / 2 },
                        thumbSolidFillStyle,
                      ]}
                    />

                    <Svg
                      width="100%"
                      height="100%"
                      viewBox="0 0 100 100"
                      style={StyleSheet.absoluteFill}
                    >
                      <Defs>
                        <SvgGrad id="welRim" x1="0" y1="0" x2="0.2" y2="1">
                          <Stop
                            offset="0"
                            stopColor="#FFFFFF"
                            stopOpacity={isDark ? '0.88' : '0.96'}
                          />
                          <Stop offset="0.38" stopColor="#FFFFFF" stopOpacity="0.16" />
                          <Stop offset="0.72" stopColor="#FFFFFF" stopOpacity="0.10" />
                          <Stop
                            offset="1"
                            stopColor={isDark ? '#FFFFFF' : '#94A3B8'}
                            stopOpacity={isDark ? '0.62' : '0.35'}
                          />
                        </SvgGrad>
                      </Defs>
                      <Rect
                        x="2"
                        y="2"
                        width="96"
                        height="96"
                        rx="48"
                        fill={
                          slideState === 'idle'
                            ? isDark
                              ? 'rgba(255,255,255,0.08)'
                              : 'rgba(255,255,255,0.52)'
                            : 'transparent'
                        }
                        stroke="url(#welRim)"
                        strokeWidth="2.8"
                      />
                    </Svg>

                    <View style={styles.thumbIconBox}>
                      {slideState === 'pending' ? (
                        <RotatingSpinner color="#111827" />
                      ) : slideState === 'success' || slideState === 'revealing' ? (
                        <SelfDrawingCheck color="#FFFFFF" />
                      ) : (
                        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M9.5 6.5l5.5 5.5-5.5 5.5"
                            stroke={primaryText}
                            strokeWidth={2.2}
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

          {/* Bottom Architectural Hairline Footer with Corner Reticles */}
          <View
            pointerEvents="none"
            style={[
              styles.bottomRail,
              {
                height: Math.max(insets.bottom, 16) + 28,
                borderTopColor: railColor,
              },
            ]}
          >
            <View
              style={[
                styles.reticle,
                {
                  left: railInset - 3,
                  top: -3.5,
                  backgroundColor: reticleBg,
                  borderColor: reticleBorder,
                },
              ]}
            />
            <View
              style={[
                styles.reticle,
                {
                  right: railInset - 3,
                  top: -3.5,
                  backgroundColor: reticleBg,
                  borderColor: reticleBorder,
                },
              ]}
            />
          </View>
        </LiquidGlassBackdrop>
      </View>

      {/* Native 120Hz AGSL Vertical Theme-Toggle Wave */}
      <LiquidGlassWaveOverlay
        groupId="mail_welcome"
        isDark={isDark}
        palette={isDark ? 'ocean' : 'colorful'}
        waveType="vertical"
        triggerId={themeWaveId}
        revealMode={false}
        cornerRadius={38}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />

      {/* Native 120Hz AGSL TRUE RADIAL MASKED WAVE REVEAL (Wipes Welcome -> Live Inbox!) */}
      <LiquidGlassWaveOverlay
        groupId="mail_welcome"
        isDark={isDark}
        palette="ocean"
        waveType="center"
        triggerId={revealWave.id}
        revealMode={true}
        sourceX={revealWave.x}
        sourceY={revealWave.y}
        sourceW={80}
        sourceH={80}
        cornerRadius={38}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 920,
  },
  canvas: {
    flex: 1,
    position: 'relative',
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
    paddingHorizontal: 26,
    paddingBottom: 28,
  },
  heroTitle: {
    fontSize: 44,
    lineHeight: 47,
    letterSpacing: -1.35,
    textAlign: 'center',
    fontWeight: '700',
  },
  heroSubtitle: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.15,
    textAlign: 'center',
    marginTop: 16,
    maxWidth: 300,
  },
  slideWrap: {
    marginTop: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideHost: {
    position: 'relative',
    justifyContent: 'center',
    overflow: 'visible',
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
    fontSize: 17.5,
    fontWeight: '500',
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
    fontSize: 17,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  thumb: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
  },
  thumbIconBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRail: {
    borderTopWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
});

export default WelcomeGlassScreen;
