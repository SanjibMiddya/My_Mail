import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGrad, Path, Rect, Stop } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { GlassSwap } from './GlassSwap';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export type SlideConfirmState = 'idle' | 'pending' | 'success';

export interface GlassSlideToConfirmProps {
  children: string;
  pendingLabel?: string;
  successLabel?: string;
  onConfirm: () => unknown;
  onConfirmError?: (err: unknown) => void;
  resetAfter?: number;
  accentColor?: string;
  compact?: boolean;
  groupId?: string;
  isDark?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const SpinnerGlyph: React.FC<{ color: string }> = ({ color }) => {
  const rot = useSharedValue<number>(0);
  useEffect(() => {
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1, false);
  }, [rot]);
  const s = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={s}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Path d="M21 12a9 9 0 1 1-6.22-8.56" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
};

const CheckGlyph: React.FC<{ color: string }> = ({ color }) => {
  const dash = useSharedValue<number>(28);
  useEffect(() => {
    dash.value = 28;
    dash.value = withTiming(0, { duration: 420, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  }, [dash]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <AnimatedPath
        d="M5 13l4.5 4.5L19 8"
        stroke={color}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="28"
        animatedProps={props}
      />
    </Svg>
  );
};

export const GlassSlideToConfirm: React.FC<GlassSlideToConfirmProps> = ({
  children,
  pendingLabel = 'Confirming…',
  successLabel = 'Confirmed',
  onConfirm,
  onConfirmError,
  resetAfter = 2400,
  accentColor = '#3291FF',
  compact = false,
  groupId = 'mail_settings',
  isDark = true,
  disabled = false,
  style,
}) => {
  const trackH = compact ? 48 : 56;
  const pad = 4;
  const thumbW = compact ? 52 : 62;
  const thumbH = trackH - pad * 2;

  const [trackW, setTrackW] = useState(280);
  const [state, setState] = useState<SlideConfirmState>('idle');
  const aliveRef = useRef(true);

  const maxTravel = Math.max(20, trackW - thumbW - pad * 2);

  const slideX = useSharedValue<number>(0);
  const heldSV = useSharedValue<number>(0);
  const stretchSV = useSharedValue<number>(0);
  const shimmerSV = useSharedValue<number>(0);
  const confirmedLock = useSharedValue<number>(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Continuous shimmering light sweep across idle label
  useEffect(() => {
    shimmerSV.value = 0;
    shimmerSV.value = withRepeat(
      withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
      -1,
      false
    );
  }, [shimmerSV]);

  useEffect(() => {
    if (state !== 'success' || !resetAfter) return undefined;
    const t = setTimeout(() => {
      if (!aliveRef.current) return;
      setState('idle');
      confirmedLock.value = 0;
      slideX.value = withSpring(0, { damping: 16, stiffness: 200, mass: 0.85 });
    }, resetAfter);
    return () => clearTimeout(t);
  }, [confirmedLock, resetAfter, slideX, state]);

  const triggerConfirm = useCallback(() => {
    if (state !== 'idle') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setState('pending');
    const work = new Promise<unknown>((resolve) => resolve(onConfirm()));
    work.then(
      () => {
        if (!aliveRef.current) return;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setState('success');
      },
      (err: unknown) => {
        if (aliveRef.current) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          setState('idle');
          confirmedLock.value = 0;
          slideX.value = withSpring(0, { damping: 16, stiffness: 220 });
        }
        onConfirmError?.(err);
      }
    );
  }, [confirmedLock, onConfirm, onConfirmError, slideX, state]);

  const gesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(!disabled && state === 'idle')
      .minDistance(0)
      .onBegin(() => {
        if (confirmedLock.value === 1) return;
        heldSV.value = withSpring(1, { damping: 16, stiffness: 320 });
      })
      .onUpdate((e) => {
        if (confirmedLock.value === 1) return;
        // Soft rubber resistance against left wall
        const raw = e.translationX;
        const clamped =
          raw < 0
            ? raw * 0.14
            : Math.min(maxTravel, raw);
        slideX.value = clamped;
        stretchSV.value = Math.max(-0.08, Math.min(0.08, e.velocityX * 0.000045));

        if (clamped >= maxTravel * 0.92) {
          confirmedLock.value = 1;
          slideX.value = withSpring(maxTravel, { damping: 18, stiffness: 260 });
          heldSV.value = withSpring(0, { damping: 18, stiffness: 260 });
          stretchSV.value = withTiming(0, { duration: 150 });
          runOnJS(triggerConfirm)();
        }
      })
      .onFinalize(() => {
        heldSV.value = withSpring(0, { damping: 16, stiffness: 260 });
        stretchSV.value = withTiming(0, { duration: 160 });
        if (confirmedLock.value === 0) {
          slideX.value = withSpring(0, { damping: 16, stiffness: 220, mass: 0.8 });
        }
      });
  }, [confirmedLock, disabled, heldSV, maxTravel, slideX, state, stretchSV, triggerConfirm]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 80) setTrackW(w);
  }, []);

  const fillAnimStyle = useAnimatedStyle(() => {
    const w = Math.max(0, slideX.value + thumbW + pad);
    return {
      width: Math.min(trackW, w),
      opacity: interpolate(slideX.value, [0, 12, maxTravel], [0, 0.92, 1]),
    };
  });

  const thumbAnimStyle = useAnimatedStyle(() => {
    const absS = Math.abs(stretchSV.value);
    const grow = 1 + heldSV.value * 0.09;
    return {
      transform: [
        { translateX: slideX.value },
        { scaleX: grow * (1 + absS * 1.2) },
        { scaleY: grow * (1 - absS * 0.45) },
      ],
    };
  });

  const shimmerAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(shimmerSV.value, [0, 1], [-120, trackW + 60]) }],
  }));

  const labelFadeStyle = useAnimatedStyle(() => ({
    opacity:
      state === 'idle'
        ? interpolate(slideX.value, [0, maxTravel * 0.45], [1, 0.15])
        : 1,
  }));

  const trackBg =
    state === 'success'
      ? accentColor
      : isDark
        ? 'rgba(255,255,255,0.09)'
        : 'rgba(0,0,0,0.07)';
  const labelText =
    state === 'pending' ? pendingLabel : state === 'success' ? successLabel : children;
  const labelColor =
    state === 'success'
      ? '#FFFFFF'
      : isDark
        ? 'rgba(248,250,252,0.78)'
        : 'rgba(17,24,39,0.70)';

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={onLayout}
        accessibilityRole="button"
        style={[
          styles.track,
          {
            height: trackH,
            borderRadius: trackH / 2,
            backgroundColor: trackBg,
            borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.09)',
            opacity: disabled ? 0.45 : 1,
          },
          style,
        ]}
      >
        {/* Trailing colored fill behind the lens */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.fill,
            {
              borderRadius: trackH / 2,
              backgroundColor: accentColor,
            },
            fillAnimStyle,
          ]}
        />

        {/* Center label + shimmering light band */}
        <Animated.View pointerEvents="none" style={[styles.labelCenter, labelFadeStyle]}>
          <GlassSwap
            quick
            textStyle={{
              fontSize: compact ? 13 : 14,
              fontWeight: '700',
              color: labelColor,
              letterSpacing: -0.15,
            }}
          >
            {labelText}
          </GlassSwap>

          {state === 'idle' ? (
            <Animated.View style={[styles.shimmerBand, shimmerAnimStyle]}>
              <LinearGradient
                colors={['transparent', 'rgba(255,255,255,0.34)', 'transparent']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ) : null}
        </Animated.View>

        {/* Crystal Liquid Glass Lens Thumb */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: thumbW,
              height: thumbH,
              borderRadius: thumbH / 2,
              left: pad,
              top: pad,
            },
            thumbAnimStyle,
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={thumbH / 2}
              surfaceMode={3}
              blurRadius={2}
              refraction={0.66}
              chromatic={0.22}
              edgeReflection={0.58}
              vibrancy={1.28}
              frost={0.08}
              causticStrength={0.16}
              rimMirrorStrength={0.22}
              tintColor="rgba(255,255,255,0.14)"
              style={[StyleSheet.absoluteFill, { borderRadius: thumbH / 2 }]}
            />
          ) : null}

          <Svg width="100%" height="100%" viewBox="0 0 120 88" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgGrad id="stcRim" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.96" />
                <Stop offset="0.38" stopColor="#FFFFFF" stopOpacity="0.18" />
                <Stop offset="0.72" stopColor="#FFFFFF" stopOpacity="0.12" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.82" />
              </SvgGrad>
            </Defs>
            <Rect
              x="2"
              y="2"
              width="116"
              height="84"
              rx="42"
              fill={state === 'success' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.16)'}
              stroke="url(#stcRim)"
              strokeWidth="3.5"
            />
          </Svg>

          <View style={styles.thumbIcon}>
            {state === 'pending' ? (
              <SpinnerGlyph color="#FFFFFF" />
            ) : state === 'success' ? (
              <CheckGlyph color="#FFFFFF" />
            ) : (
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M9 6l6 6-6 6"
                  stroke={isDark ? '#FFFFFF' : '#111827'}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            )}
          </View>
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  track: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  labelCenter: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shimmerBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 96,
  },
  thumb: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
  },
  thumbIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default GlassSlideToConfirm;
