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
import Svg, { Path } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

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

const ShimmerLetter: React.FC<{
  char: string;
  index: number;
  total: number;
  shimmerSV: SharedValue<number>;
  isDark: boolean;
  fontSize: number;
}> = React.memo(({ char, index, total, shimmerSV, isDark, fontSize }) => {
  const dim = isDark ? 'rgba(255,255,255,0.40)' : 'rgba(17,24,39,0.42)';
  const lit = isDark ? 'rgba(255,255,255,0.96)' : 'rgba(17,24,39,0.94)';
  const norm = index / Math.max(1, total - 1);

  const anim = useAnimatedStyle(() => {
    const head = shimmerSV.value * 1.5 - 0.25;
    const dist = Math.abs(norm - head);
    const g = Math.max(0, 1 - dist / 0.22);
    const eased = g * g * (3 - 2 * g);
    return { color: interpolateColor(eased, [0, 1], [dim, lit]) };
  });

  return <Animated.Text style={[{ fontSize, fontWeight: '600', letterSpacing: -0.15 }, anim]}>{char}</Animated.Text>;
});

const SpinnerGlyph: React.FC<{ color: string }> = ({ color }) => {
  const rot = useSharedValue<number>(0);
  useEffect(() => {
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 780, easing: Easing.linear }), -1, false);
  }, [rot]);
  const s = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={s}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path d="M21 12a9 9 0 1 1-6.22-8.56" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
};

const CheckGlyph: React.FC<{ color: string }> = ({ color }) => {
  const dash = useSharedValue<number>(28);
  useEffect(() => {
    dash.value = 28;
    dash.value = withTiming(0, { duration: 400, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  }, [dash]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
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
  pendingLabel = 'Sending…',
  successLabel = 'Sent',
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
  const trackH = compact ? 52 : 62;
  const pad = 5;
  const thumbSize = trackH - pad * 2;

  const [trackW, setTrackW] = useState(300);
  const [state, setState] = useState<SlideConfirmState>('idle');
  const aliveRef = useRef(true);

  const maxTravel = Math.max(24, trackW - thumbSize - pad * 2);

  const slideX = useSharedValue<number>(0);
  const heldSV = useSharedValue<number>(0);
  const stretchSV = useSharedValue<number>(0);
  const shimmerSV = useSharedValue<number>(0);
  const collapseSV = useSharedValue<number>(0);
  const successSV = useSharedValue<number>(0);
  const confirmedLock = useSharedValue<number>(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    shimmerSV.value = 0;
    shimmerSV.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.ease) }),
        withDelay(600, withTiming(0, { duration: 0 }))
      ),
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
      successSV.value = withTiming(0, { duration: 220 });
      collapseSV.value = withSpring(0, { damping: 26, stiffness: 220 });
      slideX.value = withDelay(90, withSpring(0, { damping: 26, stiffness: 200, mass: 0.85 }));
    }, resetAfter);
    return () => clearTimeout(t);
  }, [collapseSV, confirmedLock, resetAfter, slideX, state, successSV]);

  const triggerConfirm = useCallback(() => {
    if (state !== 'idle') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setState('pending');
    successSV.value = 0;
    collapseSV.value = withSpring(1, { damping: 20, stiffness: 240, mass: 0.82 });

    const work = new Promise<unknown>((resolve) => resolve(onConfirm()));
    work.then(
      () => {
        if (!aliveRef.current) return;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setState('success');
        successSV.value = withSpring(1, { damping: 26, stiffness: 260, mass: 0.72 });
      },
      (err: unknown) => {
        if (aliveRef.current) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          setState('idle');
          confirmedLock.value = 0;
          collapseSV.value = withSpring(0, { damping: 26, stiffness: 220 });
          slideX.value = withSpring(0, { damping: 26, stiffness: 220 });
        }
        onConfirmError?.(err);
      }
    );
  }, [collapseSV, confirmedLock, onConfirm, onConfirmError, slideX, state, successSV]);

  const gesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(!disabled && state === 'idle')
      .minDistance(0)
      .onBegin(() => {
        if (confirmedLock.value === 1) return;
        heldSV.value = withSpring(1, { damping: 26, stiffness: 320 });
      })
      .onUpdate((e) => {
        if (confirmedLock.value === 1) return;
        const raw = e.translationX;
        const clamped = raw < 0 ? raw * 0.14 : Math.min(maxTravel, raw);
        slideX.value = clamped;
        stretchSV.value = Math.max(-0.10, Math.min(0.10, e.velocityX * 0.000045));

        if (clamped >= maxTravel * 0.90) {
          confirmedLock.value = 1;
          slideX.value = withSpring(maxTravel, { damping: 26, stiffness: 260 });
          heldSV.value = withSpring(0, { damping: 26, stiffness: 260 });
          stretchSV.value = withTiming(0, { duration: 150 });
          runOnJS(triggerConfirm)();
        }
      })
      .onFinalize(() => {
        heldSV.value = withSpring(0, { damping: 26, stiffness: 260 });
        stretchSV.value = withTiming(0, { duration: 160 });
        if (confirmedLock.value === 0) {
          slideX.value = withSpring(0, { damping: 26, stiffness: 220, mass: 0.8 });
        }
      });
  }, [confirmedLock, disabled, heldSV, maxTravel, slideX, state, stretchSV, triggerConfirm]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 80) setTrackW(w);
  }, []);

  const trackCollapseStyle = useAnimatedStyle(() => ({
    left: interpolate(collapseSV.value, [0, 1], [0, maxTravel]),
    opacity: interpolate(collapseSV.value, [0, 0.85, 1], [1, 0.8, 0.2]),
  }));

  const fillAnimStyle = useAnimatedStyle(() => {
    const w = Math.max(0, slideX.value + thumbSize + pad);
    const collapseFade = interpolate(collapseSV.value, [0, 0.45], [1, 0], Extrapolation.CLAMP);
    return {
      width: Math.min(trackW, w),
      opacity: interpolate(slideX.value, [0, 12, maxTravel], [0, 0.92, 1]) * collapseFade,
    };
  });

  const idleLabelFadeStyle = useAnimatedStyle(() => ({
    opacity:
      interpolate(slideX.value, [0, maxTravel * 0.42], [1, 0], Extrapolation.CLAMP) *
      interpolate(collapseSV.value, [0, 0.2], [1, 0], Extrapolation.CLAMP),
  }));

  const statusLabelAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapseSV.value, [0.4, 0.95], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateX: interpolate(collapseSV.value, [0.4, 1], [14, 0], Extrapolation.CLAMP) }],
  }));

  const thumbAnimStyle = useAnimatedStyle(() => {
    const absS = Math.abs(stretchSV.value);
    const grow = 1 + heldSV.value * 0.06;
    const pop = 1 + Math.sin(successSV.value * Math.PI) * 0.08;
    return {
      transform: [
        { translateX: slideX.value },
        { scale: grow },
      ],
    };
  });

  const thumbFillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapseSV.value, [0, 0.65, 1], [0, 0.85, 1], Extrapolation.CLAMP),
    backgroundColor: interpolateColor(successSV.value, [0, 1], [isDark ? '#F8FAFC' : '#FFFFFF', accentColor]),
  }));

  const chars = useMemo(() => Array.from(children), [children]);
  const trackBg = isDark ? 'rgba(255,255,255,0.085)' : 'rgba(0,0,0,0.065)';
  const statusText = state === 'success' ? successLabel : pendingLabel;

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={onLayout}
        accessibilityRole="button"
        style={[
          styles.host,
          { height: trackH, opacity: disabled ? 0.45 : 1 },
          style,
        ]}
      >
        {/* Collapsing Track Shell */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.trackShell,
            {
              borderRadius: trackH / 2,
              backgroundColor: trackBg,
              borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.09)',
            },
            trackCollapseStyle,
          ]}
        >
          <Animated.View
            style={[
              styles.fill,
              { borderRadius: trackH / 2, backgroundColor: accentColor },
              fillAnimStyle,
            ]}
          />
        </Animated.View>

        {/* Idle Shimmer Label */}
        <Animated.View
          pointerEvents="none"
          style={[styles.idleLabelRow, { left: thumbSize + pad + 10, right: 18 }, idleLabelFadeStyle]}
        >
          {chars.map((ch, idx) => (
            <ShimmerLetter
              key={idx}
              char={ch}
              index={idx}
              total={chars.length}
              shimmerSV={shimmerSV}
              isDark={isDark}
              fontSize={compact ? 14 : 15.5}
            />
          ))}
        </Animated.View>

        {/* Status Label ("Sending…" / "Sent") beside right-hand ring */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.statusWrap,
            { right: thumbSize + pad + 18 },
            statusLabelAnimStyle,
          ]}
        >
          <Text
            style={{
              fontSize: compact ? 14.5 : 16,
              fontWeight: '600',
              color: isDark ? '#F8FAFC' : '#111827',
              letterSpacing: -0.2,
            }}
          >
            {statusText}
          </Text>
        </Animated.View>

        {/* Crystal 1:1 AGSL Lens Thumb -> White Spinner -> Accent Checkmark */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
              left: pad,
              top: pad,
              backgroundColor: state === 'idle' ? (isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.72)') : 'transparent',
              borderColor: isDark ? 'rgba(255,255,255,0.44)' : 'rgba(255,255,255,0.94)',
            },
            thumbAnimStyle,
          ]}
        >
          {HAS_NATIVE_GLASS && state === 'idle' ? (
            <AdaptiveNativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={thumbSize / 2}
              surfaceMode={3}
              blurRadius={0}
              liveTrack={true}
              style={[StyleSheet.absoluteFill, { borderRadius: thumbSize / 2 }]}
            />
          ) : null}

          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: thumbSize / 2 },
              thumbFillStyle,
            ]}
          />

          <View style={styles.thumbIcon}>
            {state === 'pending' ? (
              <SpinnerGlyph color="#111827" />
            ) : state === 'success' ? (
              <CheckGlyph color="#FFFFFF" />
            ) : (
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M9.5 6.5l5.5 5.5-5.5 5.5"
                  stroke={isDark ? '#FFFFFF' : '#111827'}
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
  );
};

const styles = StyleSheet.create({
  host: {
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
    overflow: 'visible',
  },
  trackShell: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  idleLabelRow: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  thumb: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.8,
  },
  thumbIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default GlassSlideToConfirm;
