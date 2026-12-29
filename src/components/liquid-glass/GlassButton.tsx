import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import type { GlassTempo } from './engine-springs';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';
import { GlassSwap } from './GlassSwap';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

export type GlassButtonSize = 'sm' | 'md' | 'lg' | 'xl';
export type GlassMaterial = 'clear' | 'tinted';

export interface GlassButtonProps {
  children?: React.ReactNode;
  material?: GlassMaterial;
  surface?: GlassSurface | 'clear';
  size?: GlassButtonSize;
  icon?: React.ReactNode;
  iconPosition?: 'start' | 'end';
  tint?: number;
  tintColor?: string;
  textColor?: string;
  pull?: boolean;
  tempo?: GlassTempo;
  groupId?: string;
  isDark?: boolean;
  borderRadius?: number;
  disabled?: boolean;
  onPress?: () => unknown;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

const SIZE_MAP: Record<GlassButtonSize, { h: number; px: number; fontSize: number; gap: number }> = {
  sm: { h: 34, px: 16, fontSize: 13, gap: 6 },
  md: { h: 42, px: 20, fontSize: 14, gap: 8 },
  lg: { h: 48, px: 24, fontSize: 15, gap: 8 },
  xl: { h: 60, px: 30, fontSize: 17, gap: 10 },
};

const PRESS_SPRING = { damping: 20, stiffness: 360, mass: 0.72 } as const;
const RETURN_SPRING = { damping: 16, stiffness: 260, mass: 0.76 } as const;

export const GlassButton: React.FC<GlassButtonProps> = ({
  children,
  material = 'clear',
  surface,
  size = 'md',
  icon,
  iconPosition = 'end',
  tint,
  tintColor,
  textColor,
  pull = true,
  tempo = 'default',
  groupId = 'mail_settings',
  isDark = true,
  borderRadius = 999,
  disabled = false,
  onPress,
  style,
  textStyle,
}) => {
  const dims = SIZE_MAP[size];
  const [boxW, setBoxW] = useState(120);
  const [pending, setPending] = useState(false);

  const around = useGlassSurface(
    surface === 'clear' ? undefined : surface,
    tint === undefined ? DEFAULT_SURFACE : 'liquid'
  );
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const pressedSV = useSharedValue<number>(0);
  const pullX = useSharedValue<number>(0);
  const pullY = useSharedValue<number>(0);

  const isDisabled = disabled || pending;

  const firePress = useCallback(() => {
    if (isDisabled || !onPress) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const res = onPress();
      if (res && typeof (res as Promise<unknown>).then === 'function') {
        setPending(true);
        Promise.resolve(res).finally(() => setPending(false));
      }
    } catch {
      setPending(false);
    }
  }, [isDisabled, onPress]);

  // CRITICAL: Dedicated Gesture.Tap() guarantees 100% instant tap reliability on Android!
  // Gesture.Pan().minDistance(8) activates ONLY on intentional hold-and-drag pull!
  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .enabled(!isDisabled)
      .maxDistance(16)
      .onBegin(() => {
        pressedSV.value = withSpring(1, PRESS_SPRING);
      })
      .onEnd((_, success) => {
        if (success) {
          runOnJS(firePress)();
        }
      })
      .onFinalize(() => {
        pressedSV.value = withSpring(0, PRESS_SPRING);
      });

    if (!pull) return tap;

    const pan = Gesture.Pan()
      .enabled(!isDisabled)
      .minDistance(8)
      .onBegin(() => {
        pressedSV.value = withSpring(1, PRESS_SPRING);
      })
      .onUpdate((e) => {
        const resist = (d: number) => {
          const sign = d < 0 ? -1 : 1;
          const mag = Math.abs(d);
          return sign * (10 * (1 - Math.exp(-mag / 76)));
        };
        pullX.value = resist(e.translationX);
        pullY.value = resist(e.translationY);
      })
      .onEnd((e) => {
        const dist = Math.hypot(e.translationX, e.translationY);
        if (dist < 22) {
          runOnJS(firePress)();
        }
      })
      .onFinalize(() => {
        pressedSV.value = withSpring(0, PRESS_SPRING);
        pullX.value = withSpring(0, RETURN_SPRING);
        pullY.value = withSpring(0, RETURN_SPRING);
      });

    return Gesture.Exclusive(tap, pan);
  }, [firePress, isDisabled, pressedSV, pull, pullX, pullY]);

  // Smooth uniform optical swell (no awkward text-squashing wobble!)
  const maxGrow = Math.min(1.06, 1 + 8 / Math.max(boxW, 72));

  const containerAnimStyle = useAnimatedStyle(() => {
    const s = 1 + pressedSV.value * (maxGrow - 1);
    return {
      transform: [
        { translateX: pullX.value },
        { translateY: pullY.value },
        { scale: s },
      ],
    };
  });

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    setBoxW(e.nativeEvent.layout.width);
  }, []);

  const radius = Math.min(borderRadius, dims.h / 2);
  const resolvedTint =
    material === 'tinted'
      ? tintColor ?? '#3291FF'
      : tintColor ?? (isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.60)');
  const resolvedTextColor =
    textColor ?? (material === 'tinted' ? '#FFFFFF' : isDark ? '#F8FAFC' : '#111827');
  const borderCol =
    material === 'tinted'
      ? 'rgba(255,255,255,0.28)'
      : isDark
        ? 'rgba(255,255,255,0.22)'
        : 'rgba(0,0,0,0.10)';

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        onLayout={onLayout}
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled, busy: pending }}
        style={[
          styles.host,
          {
            height: dims.h,
            paddingHorizontal: dims.px,
            borderRadius: radius,
            opacity: isDisabled ? 0.45 : 1,
          },
          containerAnimStyle,
          style,
        ]}
      >
        {HAS_NATIVE_GLASS ? (
          <AdaptiveNativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={radius}
            surfaceMode={material === 'tinted' ? 0 : surfaceModeToNativeInt(resolvedSurface)}
            tintColor={resolvedTint}
            tintAlpha={material === 'tinted' ? 0.84 : undefined}
            liveTrack={pull}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: radius,
                backgroundColor: resolvedTint,
                borderWidth: StyleSheet.hairlineWidth * 1.5,
                borderColor: borderCol,
                overflow: 'hidden',
              },
            ]}
          >
            <LinearGradient
              colors={
                material === 'tinted'
                  ? ['rgba(255,255,255,0.32)', 'rgba(255,255,255,0.04)', 'rgba(0,0,0,0.12)']
                  : isDark
                    ? ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.03)', 'rgba(255,255,255,0.08)']
                    : ['rgba(255,255,255,0.85)', 'rgba(255,255,255,0.25)', 'rgba(255,255,255,0.45)']
              }
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
        )}

        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius,
              borderWidth: StyleSheet.hairlineWidth * 1.4,
              borderColor: borderCol,
            },
          ]}
        />

        <View pointerEvents="none" style={[styles.content, { gap: dims.gap }]}>
          {icon && iconPosition === 'start' ? (
            <GlassSwap quick={tempo === 'quick'}>{icon}</GlassSwap>
          ) : null}
          {children !== undefined && children !== null ? (
            <GlassSwap
              quick={tempo === 'quick'}
              textStyle={[
                styles.label,
                { fontSize: dims.fontSize, color: resolvedTextColor },
                textStyle,
              ]}
            >
              {children}
            </GlassSwap>
          ) : null}
          {icon && iconPosition === 'end' ? (
            <GlassSwap quick={tempo === 'quick'}>{icon}</GlassSwap>
          ) : null}
        </View>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  host: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontWeight: '600',
    letterSpacing: -0.15,
  },
});

export default GlassButton;
