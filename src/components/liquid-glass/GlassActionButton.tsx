import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  isLiquidGlassMetaballAvailable,
  isLiquidGlassNativeAvailable,
  LiquidGlassMetaballView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';
import type { PaletteName, WaveType } from './glass-wave-model';
import { GlassSwap } from './GlassSwap';
import { fireLiquidWave } from './waveController';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HAS_METABALL = isLiquidGlassMetaballAvailable();
const HAS_NATIVE = isLiquidGlassNativeAvailable();

export type GlassActionState = 'idle' | 'pending' | 'success' | 'error';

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

const DIMS = {
  sm: { h: 36, px: 16, fontSize: 13.5, gap: 8 },
  md: { h: 44, px: 20, fontSize: 14.5, gap: 9 },
  lg: { h: 50, px: 24, fontSize: 15.5, gap: 10 },
} as const;

const SpinnerSvg: React.FC<{ color: string }> = ({ color }) => {
  const rot = useSharedValue<number>(0);
  useEffect(() => {
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 760, easing: Easing.linear }), -1, false);
  }, [rot]);
  const s = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={s}>
      <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
        <Path d="M21 12a9 9 0 1 1-6.22-8.56" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
};

const SelfDrawingCheck: React.FC<{ color: string }> = ({ color }) => {
  const dash = useSharedValue<number>(28);
  useEffect(() => {
    dash.value = 28;
    dash.value = withTiming(0, { duration: 380, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  }, [dash]);
  const p = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <AnimatedPath
        d="M5 13l4.5 4.5L19 8"
        stroke={color}
        strokeWidth={2.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="28"
        animatedProps={p}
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
  material = 'clear',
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
  const glassMode = useGlassStyleMode();
  const dims = DIMS[size];
  const around = useGlassSurface(
    surface === 'clear' ? undefined : surface,
    tint === undefined ? DEFAULT_SURFACE : 'liquid'
  );
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [state, setState] = useState<GlassActionState>('idle');
  const [pillW, setPillW] = useState(176);
  const aliveRef = useRef(true);
  const runIdRef = useRef(0);
  const firstResetRef = useRef(true);

  const merged = state === 'pending' || state === 'success';
  const dropShift = useSharedValue<number>(0);
  const scaleSV = useSharedValue<number>(1);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (firstResetRef.current) {
      firstResetRef.current = false;
      return;
    }
    runIdRef.current += 1;
    setState('idle');
  }, [resetKey]);

  useEffect(() => {
    dropShift.value = withSpring(merged ? 1 : 0, { damping: 18, stiffness: 260, mass: 0.8 });
    if (state === 'success') {
      scaleSV.value = withSpring(1.045, { damping: 14, stiffness: 320 }, () => {
        scaleSV.value = withSpring(1, { damping: 18, stiffness: 260 });
      });
    }
  }, [dropShift, merged, scaleSV, state]);

  useEffect(() => {
    if (state !== 'success' || !resetAfter) return undefined;
    const id = setTimeout(() => {
      if (aliveRef.current) setState('idle');
    }, resetAfter);
    return () => clearTimeout(id);
  }, [resetAfter, state]);

  const handlePress = useCallback(() => {
    if (disabled || state === 'pending' || state === 'success') return;
    const myRun = ++runIdRef.current;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setState('pending');

    Promise.resolve()
      .then(() => onAction())
      .then(
        () => {
          if (!aliveRef.current || runIdRef.current !== myRun) return;
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setState('success');
          if (sweep) {
            const opts: GlassActionSweep = typeof sweep === 'object' ? sweep : {};
            opts.change?.();
            fireLiquidWave({ type: opts.from ?? 'center', palette: opts.palette ?? 'ocean' });
          }
        },
        (err: unknown) => {
          if (!aliveRef.current || runIdRef.current !== myRun) return;
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          setState('error');
          onActionError?.(err);
        }
      );
  }, [disabled, onAction, onActionError, state, sweep]);

  const onPillLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 60) setPillW(w);
  }, []);

  const totalW = pillW + dims.gap + dims.h;
  const hostH = dims.h + 24;
  const resolvedTint =
    material === 'tinted'
      ? tintColor ?? '#0A6CFF'
      : isDark
        ? '#121622'
        : '#FFFFFF';
  const fg = textColor ?? (material === 'tinted' ? '#FFFFFF' : isDark ? '#F8FAFC' : '#111827');
  const activeLabel =
    state === 'pending'
      ? pendingLabel ?? children
      : state === 'success'
        ? successLabel ?? children
        : state === 'error'
          ? errorLabel ?? children
          : children;

  const wrapScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleSV.value }],
  }));

  const dropletGlyphStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -dropShift.value * (dims.gap + dims.h * 0.44) }],
  }));

  const useMetaball = HAS_METABALL && glassMode !== 'solid';

  return (
    <Pressable
      disabled={disabled || state === 'pending' || state === 'success'}
      onPress={handlePress}
      accessibilityRole="button"
      style={[{ opacity: disabled ? 0.45 : 1 }, style]}
    >
      <Animated.View
        style={[
          styles.stage,
          { width: totalW, height: hostH, marginVertical: -12 },
          wrapScaleStyle,
        ]}
      >
        {useMetaball ? (
          <LiquidGlassMetaballView
            groupId={groupId}
            mode="droplet_merge"
            isDark={isDark}
            surfaceMode={material === 'tinted' ? 0 : surfaceModeToNativeInt(resolvedSurface)}
            primaryW={pillW}
            primaryH={dims.h}
            primaryRadius={dims.h / 2}
            dropletGap={dims.gap}
            smoothK={28}
            tintColorA={resolvedTint}
            tintAlphaA={material === 'tinted' ? 0.86 : isDark ? 0.34 : 0.08}
            active={merged}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[
              styles.fbRow,
              { height: dims.h, gap: merged ? 0 : dims.gap },
            ]}
          >
            <View
              style={{
                width: merged ? pillW + dims.h * 0.4 : pillW,
                height: dims.h,
                borderRadius: dims.h / 2,
                overflow: 'hidden',
                backgroundColor: HAS_NATIVE ? 'transparent' : resolvedTint,
              }}
            >
              {HAS_NATIVE ? (
                <AdaptiveNativeGlass
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={dims.h / 2}
                  surfaceMode={material === 'tinted' ? 0 : surfaceModeToNativeInt(resolvedSurface)}
                  tintColor={resolvedTint}
                  tintAlpha={material === 'tinted' ? 0.86 : undefined}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
            </View>
            {!merged ? (
              <View
                style={{
                  width: dims.h,
                  height: dims.h,
                  borderRadius: dims.h / 2,
                  backgroundColor: resolvedTint,
                }}
              />
            ) : null}
          </View>
        )}

        {/* Foreground Label + Droplet/Spinner/Check Icon */}
        <View style={[styles.fgRow, { height: dims.h }]}>
          <View
            onLayout={onPillLayout}
            style={[styles.labelPill, { height: dims.h, paddingHorizontal: dims.px }]}
          >
            <GlassSwap textStyle={{ fontSize: dims.fontSize, fontWeight: '600', color: fg }}>
              {activeLabel}
            </GlassSwap>
          </View>

          <Animated.View
            style={[
              styles.dropIcon,
              { width: dims.h, height: dims.h, marginLeft: dims.gap },
              dropletGlyphStyle,
            ]}
          >
            {state === 'pending' ? (
              <SpinnerSvg color={fg} />
            ) : state === 'success' ? (
              <SelfDrawingCheck color={fg} />
            ) : (
              icon ?? (
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M5 12h14M13 6l6 6-6 6"
                    stroke={fg}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              )
            )}
          </Animated.View>
        </View>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  stage: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  fbRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
  },
  fgRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  labelPill: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default GlassActionButton;
