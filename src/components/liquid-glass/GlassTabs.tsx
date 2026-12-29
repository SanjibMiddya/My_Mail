import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export interface GlassTabOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

export interface GlassTabsProps<T extends string = string> {
  options: readonly GlassTabOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  orientation?: 'horizontal' | 'vertical';
  surface?: GlassSurface | 'clear';
  size?: 'sm' | 'md' | 'lg';
  accentColor?: string;
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const TAB_SIZES = {
  sm: { h: 30, px: 12, fontSize: 12.5 },
  md: { h: 36, px: 15, fontSize: 13.5 },
  lg: { h: 42, px: 18, fontSize: 14.5 },
} as const;

const SLIDE_SPRING = { damping: 20, stiffness: 280, mass: 0.72 } as const;

export function GlassTabs<T extends string>({
  options,
  value,
  onValueChange,
  orientation = 'horizontal',
  surface,
  size = 'md',
  accentColor,
  groupId = 'mail_settings',
  isDark = true,
  style,
}: GlassTabsProps<T>): React.ReactElement {
  const s = TAB_SIZES[size];
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [rects, setRects] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const lensX = useSharedValue(4);
  const lensY = useSharedValue(4);
  const lensW = useSharedValue(64);
  const lensH = useSharedValue<number>(s.h);
  const hasInit = useSharedValue(0);

  const onItemLayout = useCallback(
    (optVal: string) => (e: LayoutChangeEvent) => {
      const { x, y, width, height } = e.nativeEvent.layout;
      setRects((prev) => {
        const cur = prev[optVal];
        if (cur && Math.abs(cur.x - x) < 0.5 && Math.abs(cur.y - y) < 0.5 && Math.abs(cur.w - width) < 0.5) {
          return prev;
        }
        return { ...prev, [optVal]: { x, y, w: width, h: height } };
      });
    },
    []
  );

  useEffect(() => {
    const r = rects[value];
    if (!r) return;
    if (hasInit.value === 0) {
      hasInit.value = 1;
      lensX.value = r.x;
      lensY.value = r.y;
      lensW.value = r.w;
      lensH.value = r.h;
    } else {
      lensX.value = withSpring(r.x, SLIDE_SPRING);
      lensY.value = withSpring(r.y, SLIDE_SPRING);
      lensW.value = withSpring(r.w, SLIDE_SPRING);
      lensH.value = withSpring(r.h, SLIDE_SPRING);
    }
  }, [hasInit, lensH, lensW, lensX, lensY, rects, value]);

  const lensAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lensX.value }, { translateY: lensY.value }],
    width: lensW.value,
    height: lensH.value,
  }));

  const isVertical = orientation === 'vertical';
  const trackRadius = isVertical ? 18 : 999;
  const lensRadius = isVertical ? 14 : 999;
  const trackBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const lensBg = accentColor ?? (isDark ? 'rgba(255,255,255,0.20)' : '#FFFFFF');
  const activeText = accentColor ? '#FFFFFF' : isDark ? '#FFFFFF' : '#111827';
  const idleText = isDark ? 'rgba(226,232,240,0.68)' : 'rgba(17,24,39,0.58)';

  return (
    <View
      style={[
        styles.track,
        {
          flexDirection: isVertical ? 'column' : 'row',
          borderRadius: trackRadius,
          backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : trackBg,
          borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)',
        },
        style,
      ]}
    >
      {HAS_NATIVE_GLASS ? (
        <NativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={trackRadius}
          surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
          blurRadius={12}
          refraction={0.28}
          chromatic={0.08}
          edgeReflection={0.24}
          frost={isDark ? 0.34 : 0.44}
          tintColor={trackBg}
          style={[StyleSheet.absoluteFill, { borderRadius: trackRadius }]}
        />
      ) : null}

      {/* Sliding Liquid Glass Lens */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.lens,
          {
            borderRadius: lensRadius,
            backgroundColor: lensBg,
            borderColor: isDark ? 'rgba(255,255,255,0.34)' : 'rgba(0,0,0,0.06)',
          },
          lensAnimStyle,
        ]}
      >
        {!accentColor && HAS_NATIVE_GLASS ? (
          <NativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={lensRadius}
            surfaceMode={3}
            blurRadius={3}
            refraction={0.55}
            chromatic={0.18}
            edgeReflection={0.48}
            frost={isDark ? 0.14 : 0.32}
            causticStrength={0.12}
            tintColor={lensBg}
            style={[StyleSheet.absoluteFill, { borderRadius: lensRadius }]}
          />
        ) : null}
      </Animated.View>

      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onLayout={onItemLayout(opt.value)}
            onPress={() => {
              if (!selected) {
                void Haptics.selectionAsync();
                onValueChange(opt.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[
              styles.item,
              {
                height: s.h,
                paddingHorizontal: s.px,
                justifyContent: isVertical ? 'flex-start' : 'center',
              },
            ]}
          >
            {opt.icon ? <View style={styles.iconWrap}>{opt.icon}</View> : null}
            <Text
              style={[
                styles.label,
                {
                  fontSize: s.fontSize,
                  color: selected ? activeText : idleText,
                  fontWeight: selected ? '700' : '600',
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    padding: 4,
    position: 'relative',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    alignSelf: 'flex-start',
  },
  lens: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
    gap: 6,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    letterSpacing: -0.15,
  },
});

export default GlassTabs;
