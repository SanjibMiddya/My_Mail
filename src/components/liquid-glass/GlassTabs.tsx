import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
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

export interface GlassTabOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface GlassTabsProps<T extends string = string> {
  options: readonly GlassTabOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  orientation?: 'horizontal' | 'vertical';
  size?: 'sm' | 'md' | 'lg';
  surface?: GlassSurface | 'clear';
  accentColor?: string;
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const DIMS = {
  sm: { h: 30, px: 12, fontSize: 12.5 },
  md: { h: 34, px: 15, fontSize: 13.5 },
  lg: { h: 40, px: 18, fontSize: 14.5 },
} as const;

const CRISP_SPRING = { damping: 26, stiffness: 360, mass: 0.72 } as const;

export function GlassTabs<T extends string = string>({
  options,
  value,
  onValueChange,
  orientation = 'horizontal',
  size = 'md',
  surface,
  accentColor,
  groupId = 'mail_settings',
  isDark = true,
  style,
}: GlassTabsProps<T>) {
  const s = DIMS[size];
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [rects, setRects] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const rectsRef = useRef(rects);
  rectsRef.current = rects;

  const lensX = useSharedValue<number>(4);
  const lensY = useSharedValue<number>(4);
  const lensW = useSharedValue<number>(64);
  const lensH = useSharedValue<number>(s.h);
  const heldSV = useSharedValue<number>(0);
  const hasInit = useSharedValue<number>(0);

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
      lensX.value = withSpring(r.x, CRISP_SPRING);
      lensY.value = withSpring(r.y, CRISP_SPRING);
      lensW.value = withSpring(r.w, CRISP_SPRING);
      lensH.value = withSpring(r.h, CRISP_SPRING);
    }
  }, [hasInit, lensH, lensW, lensX, lensY, rects, value]);

  const selectAtPoint = useCallback(
    (px: number, py: number) => {
      const map = rectsRef.current;
      for (const opt of options) {
        if (opt.disabled) continue;
        const r = map[opt.value];
        if (!r) continue;
        const hit =
          orientation === 'vertical'
            ? py >= r.y - 2 && py <= r.y + r.h + 2
            : px >= r.x - 2 && px <= r.x + r.w + 2;
        if (hit) {
          if (opt.value !== value) {
            void Haptics.selectionAsync();
            onValueChange(opt.value);
          }
          break;
        }
      }
    },
    [onValueChange, options, orientation, value]
  );

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(6)
        .onBegin(() => {
          heldSV.value = withSpring(1, CRISP_SPRING);
        })
        .onUpdate((e) => {
          runOnJS(selectAtPoint)(e.x, e.y);
        })
        .onFinalize(() => {
          heldSV.value = withSpring(0, CRISP_SPRING);
        }),
    [heldSV, selectAtPoint]
  );

  const lensAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: lensX.value },
      { translateY: lensY.value },
      { scale: 1 + heldSV.value * 0.04 },
    ],
    width: lensW.value,
    height: lensH.value,
  }));

  const isVertical = orientation === 'vertical';
  const trackRadius = isVertical ? 18 : 999;
  const lensRadius = isVertical ? 14 : 999;
  const trackBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const lensBg = accentColor ?? (isDark ? 'rgba(255,255,255,0.20)' : '#FFFFFF');
  const activeText = accentColor ? '#FFFFFF' : isDark ? '#FFFFFF' : '#0A0A0A';
  const idleText = isDark ? 'rgba(226,232,240,0.62)' : 'rgba(17,24,39,0.56)';

  return (
    <GestureDetector gesture={dragGesture}>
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
          <AdaptiveNativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={trackRadius}
            surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
            style={[StyleSheet.absoluteFill, { borderRadius: trackRadius }]}
          />
        ) : null}

        {/* Sliding Luminous Crystal Lens Pill */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.lens,
            {
              borderRadius: lensRadius,
              backgroundColor: lensBg,
              borderColor: isDark ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.95)',
            },
            lensAnimStyle,
          ]}
        >
          {!accentColor && HAS_NATIVE_GLASS ? (
            <AdaptiveNativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={lensRadius}
              surfaceMode={3}
              blurRadius={0}
              liveTrack={true}
              style={[StyleSheet.absoluteFill, { borderRadius: lensRadius }]}
            />
          ) : null}
        </Animated.View>

        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <Pressable
              key={opt.value}
              disabled={opt.disabled}
              onLayout={onItemLayout(opt.value)}
              onPress={() => {
                if (opt.disabled || active) return;
                void Haptics.selectionAsync();
                onValueChange(opt.value);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active, disabled: opt.disabled }}
              style={[
                styles.seg,
                {
                  height: s.h,
                  paddingHorizontal: s.px,
                  opacity: opt.disabled ? 0.4 : 1,
                },
              ]}
            >
              {opt.icon ? <View style={styles.iconWrap}>{opt.icon}</View> : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  {
                    fontSize: s.fontSize,
                    color: active ? activeText : idleText,
                    fontWeight: active ? '700' : '600',
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  track: {
    padding: 4,
    position: 'relative',
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    overflow: 'hidden',
  },
  lens: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  seg: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    zIndex: 2,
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
