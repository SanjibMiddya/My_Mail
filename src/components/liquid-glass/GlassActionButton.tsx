import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';
import type { PaletteName, WaveType } from './glass-wave-model';
import { fireLiquidWave, firePageGatherRipple } from './waveController';
import { GlassSwap } from './GlassSwap';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export type GlassActionState = 'idle' | 'pending' | 'success';

export interface GlassActionSweep {
  from?: WaveType;
  palette?: PaletteName;
  change?: () => unknown;
}

export interface GlassActionButtonProps {
  children: React.ReactNode;
  onAction: () => unknown;
  onActionError?: (error: unknown) => void;
  pendingLabel?: React.ReactNode;
  successLabel?: React.ReactNode;
  errorLabel?: React.ReactNode;
  resetAfter?: number;
  resetKey?: unknown;
  icon?: React.ReactNode;
  sweep?: boolean | GlassActionSweep;
  material?: 'clear' | 'tinted';
  surface?: GlassSurface | 'clear';
  size?: 'sm' | 'md' | 'lg';
  tint?: number;
  tintColor?: string;
  textColor?: string;
  groupId?: string;
  isDark?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const SIZES = {
  sm: { h: 34, pl: 16, gap: 9, iconSize: 15, fontSize: 13 },
  md: { h: 42, pl: 20, gap: 11, iconSize: 17, fontSize: 14 },
  lg: { h: 50, pl: 24, gap: 13, iconSize: 19, fontSize: 15 },
} as const;

const DROP_SPRING_OUT = { damping: 14, stiffness: 210, mass: 0.82 } as const;
const DROP_SPRING_IN = { damping: 18, stiffness: 260, mass: 0.76 } as const;

const ArrowIcon: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 12h14M11 5l7 7-7 7"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const SpinnerIcon: React.FC<{ size: number; color: string }> = ({ size, color }) => {
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = 0;
    spin.value = withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1, false);
  }, [spin]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  return (
    <Animated.View style={anim}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M21 12a9 9 0 1 1-6.22-8.56"
          stroke={color}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
};

const CheckDrawIcon: React.FC<{ size: number; color: string }> = ({ size, color }) => {
  const draw = useSharedValue(26);
  useEffect(() => {
    draw.value = 26;
    draw.value = withTiming(0, {
      duration: 420,
      easing: Easing.bezier(0.65, 0, 0.35, 1),
    });
  }, [draw]);

  const pathProps = useAnimatedProps(() => ({
    strokeDashoffset: draw.value,
  }));

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <AnimatedPath
        d="M4.5 12.75l6 6 9-13.5"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="26"
        animatedProps={pathProps}
      />
    </Svg>
  );
};

export const GlassActionButton: React.FC<GlassActionButtonProps> = ({
  children,
  onAction,
  onActionError,
  pendingLabel,
  successLabel,
  errorLabel,
  resetAfter = 0,
  resetKey,
  icon,
  sweep = false,
  material = 'tinted',
  surface,
  size = 'md',
  tint,
  tintColor,
  textColor,
  groupId = 'mail_settings',
  isDark = true,
  disabled = false,
  style,
}) => {
  const s = SIZES[size];
  const around = useGlassSurface(
    surface === 'clear' ? undefined : surface,
    tint === undefined ? DEFAULT_SURFACE : 'liquid'
  );
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [state, setState] = useState<GlassActionState>('idle');
  const [failed, setFailed] = useState(false);

  const runIdRef = useRef(0);
  const aliveRef = useRef(true);
  const lastResetKeyRef = useRef(resetKey);

  const apartSV = useSharedValue(1);
  const pulseSV = useSharedValue(0);
  const pressSV = useSharedValue(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const apart = state === 'idle';
    apartSV.value = withSpring(apart ? 1 : 0, apart ? DROP_SPRING_OUT : DROP_SPRING_IN);
  }, [apartSV, state]);

  useEffect(() => {
    if (state !== 'success' || !resetAfter) return;
    const t = setTimeout(() => {
      if (aliveRef.current) setState('idle');
    }, resetAfter);
    return () => clearTimeout(t);
  }, [state, resetAfter]);

  useEffect(() => {
    if (Object.is(lastResetKeyRef.current, resetKey)) return;
    lastResetKeyRef.current = resetKey;
    runIdRef.current += 1;
    setState('idle');
    setFailed(false);
  }, [resetKey]);

  const triggerSuccessPulse = useCallback(() => {
    pulseSV.value = withSequence(
      withSpring(1, { damping: 14, stiffness: 280 }),
      withTiming(1, { duration: 540 }),
      withSpring(0, { damping: 16, stiffness: 220 })
    );
  }, [pulseSV]);

  const handlePress = useCallback(() => {
    if (disabled || state !== 'idle') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const id = ++runIdRef.current;
    const isCurrent = () => aliveRef.current && id === runIdRef.current;

    setFailed(false);
    setState('pending');

    const sweepCfg: GlassActionSweep | null =
      sweep === true ? {} : sweep ? sweep : null;
    if (sweepCfg) {
      firePageGatherRipple();
    }

    const work = new Promise<unknown>((resolve) => resolve(onAction()));
    work.then(
      () => {
        if (!isCurrent()) return;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setState('success');
        triggerSuccessPulse();
        if (sweepCfg) {
          fireLiquidWave({
            type: sweepCfg.from ?? 'center',
            palette: sweepCfg.palette ?? 'colorful',
          });
          sweepCfg.change?.();
        }
      },
      (err: unknown) => {
        if (isCurrent()) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          setState('idle');
          setFailed(true);
        }
        onActionError?.(err);
      }
    );
  }, [disabled, onAction, onActionError, state, sweep, triggerSuccessPulse]);

  const label =
    state === 'pending'
      ? (pendingLabel ?? children)
      : state === 'success'
        ? (successLabel ?? children)
        : failed
          ? (errorLabel ?? children)
          : children;

  const baseFill =
    material === 'tinted'
      ? tintColor ?? (isDark ? '#18181B' : '#111827')
      : tintColor ?? (isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.72)');
  const inkColor =
    textColor ?? (material === 'tinted' ? '#FFFFFF' : isDark ? '#F8FAFC' : '#111827');
  const borderCol =
    material === 'tinted'
      ? 'rgba(255,255,255,0.22)'
      : isDark
        ? 'rgba(255,255,255,0.26)'
        : 'rgba(0,0,0,0.11)';

  const rootAnimStyle = useAnimatedStyle(() => {
    const scale = 1 + pressSV.value * 0.045 + pulseSV.value * 0.065;
    return {
      transform: [{ scale }],
    };
  });

  const dropletAnimStyle = useAnimatedStyle(() => {
    const tx = interpolate(apartSV.value, [0, 1], [-s.h * 0.88 - s.gap, 0]);
    const sx = 1 + Math.sin(apartSV.value * Math.PI) * 0.14;
    const sy = 1 - Math.sin(apartSV.value * Math.PI) * 0.08;
    return {
      transform: [{ translateX: tx }, { scaleX: sx }, { scaleY: sy }],
    };
  });

  const bodyPadRightStyle = useAnimatedStyle(() => ({
    width: interpolate(apartSV.value, [0, 1], [s.h * 0.92, s.pl * 0.85]),
  }));

  const bridgeAnimStyle = useAnimatedStyle(() => {
    const mid = Math.sin(Math.max(0, Math.min(1, apartSV.value)) * Math.PI);
    return {
      opacity: mid * 0.96,
      transform: [{ scaleY: 0.48 + mid * 0.52 }, { scaleX: 0.85 + apartSV.value * 0.35 }],
    };
  });

  const radius = s.h / 2;

  return (
    <Pressable
      disabled={disabled || state !== 'idle'}
      onPress={handlePress}
      onPressIn={() => {
        if (!disabled && state === 'idle') {
          pressSV.value = withSpring(1, { damping: 18, stiffness: 360 });
        }
      }}
      onPressOut={() => {
        pressSV.value = withSpring(0, { damping: 18, stiffness: 360 });
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || state !== 'idle', busy: state === 'pending' }}
      style={[styles.pressable, style]}
    >
      <Animated.View style={[styles.row, rootAnimStyle, { opacity: disabled ? 0.45 : 1 }]}>
        <View
          style={[
            styles.pill,
            {
              height: s.h,
              borderRadius: radius,
              paddingLeft: s.pl,
              backgroundColor: material === 'clear' && HAS_NATIVE_GLASS ? 'transparent' : baseFill,
              borderColor: borderCol,
              borderWidth: StyleSheet.hairlineWidth * 1.5,
            },
          ]}
        >
          {material === 'clear' && HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={radius}
              surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
              blurRadius={10}
              refraction={0.44}
              chromatic={0.14}
              edgeReflection={0.34}
              vibrancy={1.2}
              frost={tint ?? 0.25}
              tintColor={baseFill}
              style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
            />
          ) : (
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.03)', 'rgba(0,0,0,0.14)']}
              start={{ x: 0.15, y: 0 }}
              end={{ x: 0.85, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          )}

          <GlassSwap
            quick
            textStyle={{
              fontSize: s.fontSize,
              fontWeight: '600',
              color: inkColor,
              letterSpacing: -0.15,
            }}
          >
            {label}
          </GlassSwap>
          <Animated.View style={bodyPadRightStyle} />
        </View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.bridge,
            {
              width: s.gap + 14,
              height: s.h * 0.72,
              marginLeft: -7,
              marginRight: -7,
            },
            bridgeAnimStyle,
          ]}
        >
          <Svg width="100%" height="100%" viewBox="0 0 32 32" preserveAspectRatio="none">
            <Path
              d="M0,2 C10,10 22,10 32,2 L32,30 C22,22 10,22 0,30 Z"
              fill={baseFill}
            />
          </Svg>
        </Animated.View>

        <Animated.View
          style={[
            styles.droplet,
            {
              width: s.h,
              height: s.h,
              borderRadius: radius,
              marginLeft: s.gap,
              backgroundColor:
                state === 'idle'
                  ? material === 'clear' && HAS_NATIVE_GLASS
                    ? 'transparent'
                    : baseFill
                  : 'transparent',
              borderColor: state === 'idle' ? borderCol : 'transparent',
              borderWidth: state === 'idle' ? StyleSheet.hairlineWidth * 1.5 : 0,
            },
            dropletAnimStyle,
          ]}
        >
          {state === 'idle' && material === 'clear' && HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={radius}
              surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
              blurRadius={10}
              refraction={0.48}
              chromatic={0.16}
              edgeReflection={0.38}
              vibrancy={1.2}
              frost={tint ?? 0.25}
              tintColor={baseFill}
              style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
            />
          ) : state === 'idle' ? (
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(255,255,255,0.34)', 'rgba(255,255,255,0.03)', 'rgba(0,0,0,0.14)']}
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          <View pointerEvents="none" style={styles.iconCenter}>
            {state === 'pending' ? (
              <SpinnerIcon size={s.iconSize} color={inkColor} />
            ) : state === 'success' ? (
              <CheckDrawIcon size={s.iconSize} color={inkColor} />
            ) : (
              icon ?? <ArrowIcon size={s.iconSize} color={inkColor} />
            )}
          </View>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pressable: {
    alignSelf: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  bridge: {
    zIndex: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  droplet: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 2,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  iconCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default GlassActionButton;
