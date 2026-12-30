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

export interface GlassTabBarItem<T extends string = string> {
  value: T;
  label: string;
  icon: (active: boolean, color: string) => React.ReactNode;
  disabled?: boolean;
}

export interface GlassTabBarProps<T extends string = string> {
  items: readonly GlassTabBarItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  surface?: GlassSurface | 'clear';
  accentColor?: string;
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const BAR_HEIGHT = 64;
const BAR_PAD = 5;
const CRISP_SPRING = { damping: 28, stiffness: 360, mass: 0.76 } as const;

export function GlassTabBar<T extends string = string>({
  items,
  value,
  onValueChange,
  surface,
  accentColor,
  groupId = 'mail_settings',
  isDark = true,
  style,
}: GlassTabBarProps<T>) {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [barW, setBarW] = useState(0);
  const hasSnappedRef = useRef(false);
  const selectedIndex = Math.max(
    0,
    items.findIndex((i) => i.value === value)
  );
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const count = Math.max(1, items.length);
  const innerW = Math.max(40, (barW > 0 ? barW : 320) - BAR_PAD * 2);
  const slotW = innerW / count;
  const lensH = BAR_HEIGHT - BAR_PAD * 2;

  const lensX = useSharedValue<number>(BAR_PAD + selectedIndex * slotW);
  const liftedSV = useSharedValue<number>(0);

  // Sync lens strictly to selectedIndex (snap immediately on first measured layout!)
  useEffect(() => {
    if (barW <= 0) return;
    const targetX = BAR_PAD + selectedIndex * slotW;
    if (!hasSnappedRef.current) {
      hasSnappedRef.current = true;
      lensX.value = targetX;
    } else if (dragIdx === null) {
      lensX.value = withSpring(targetX, CRISP_SPRING);
    }
  }, [barW, dragIdx, lensX, selectedIndex, slotW]);

  const commitIndex = useCallback(
    (idx: number) => {
      setDragIdx(null);
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      const target = items[clamped];
      if (!target || target.disabled) {
        lensX.value = withSpring(BAR_PAD + selectedIndex * slotW, CRISP_SPRING);
        return;
      }
      lensX.value = withSpring(BAR_PAD + clamped * slotW, CRISP_SPRING);
      if (target.value !== value) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onValueChange(target.value);
      }
    },
    [items, lensX, onValueChange, selectedIndex, slotW, value]
  );

  const updateDragIdx = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      setDragIdx((prev) => {
        if (prev !== clamped) {
          void Haptics.selectionAsync();
          return clamped;
        }
        return prev;
      });
    },
    [items.length]
  );

  const cancelDrag = useCallback(() => {
    setDragIdx(null);
    lensX.value = withSpring(BAR_PAD + selectedIndex * slotW, CRISP_SPRING);
  }, [lensX, selectedIndex, slotW]);

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(14)
      .onEnd((e, ok) => {
        if (!ok) return;
        const idx = Math.max(0, Math.min(count - 1, Math.floor((e.x - BAR_PAD) / Math.max(slotW, 1))));
        runOnJS(commitIndex)(idx);
      });

    const pan = Gesture.Pan()
      .minDistance(5)
      .onBegin((e) => {
        liftedSV.value = withSpring(1, CRISP_SPRING);
        const clampedX = Math.max(BAR_PAD, Math.min(BAR_PAD + (count - 1) * slotW, e.x - slotW * 0.5));
        lensX.value = withSpring(clampedX, CRISP_SPRING);
        const idx = Math.max(0, Math.min(count - 1, Math.floor((e.x - BAR_PAD) / Math.max(slotW, 1))));
        runOnJS(updateDragIdx)(idx);
      })
      .onUpdate((e) => {
        const clampedX = Math.max(BAR_PAD, Math.min(BAR_PAD + (count - 1) * slotW, e.x - slotW * 0.5));
        lensX.value = clampedX;
        const idx = Math.max(0, Math.min(count - 1, Math.floor((e.x - BAR_PAD) / Math.max(slotW, 1))));
        runOnJS(updateDragIdx)(idx);
      })
      .onEnd((e) => {
        liftedSV.value = withSpring(0, CRISP_SPRING);
        const idx = Math.max(0, Math.min(count - 1, Math.floor((e.x - BAR_PAD) / Math.max(slotW, 1))));
        runOnJS(commitIndex)(idx);
      })
      .onFinalize((_, ok) => {
        liftedSV.value = withSpring(0, CRISP_SPRING);
        if (!ok) runOnJS(cancelDrag)();
      });

    return Gesture.Exclusive(tap, pan);
  }, [cancelDrag, commitIndex, count, lensX, liftedSV, slotW, updateDragIdx]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 60 && Math.abs(w - barW) > 0.5) setBarW(w);
  }, [barW]);

  const lensAnimStyle = useAnimatedStyle(() => {
    const s = 1 + liftedSV.value * 0.04;
    return {
      width: slotW,
      height: lensH,
      transform: [{ translateX: lensX.value }, { scale: s }],
    };
  });

  const activeVisualIdx = dragIdx !== null ? dragIdx : selectedIndex;
  const accent = accentColor ?? (isDark ? '#38BDF8' : '#007AFF');
  const muted = isDark ? 'rgba(226,232,240,0.66)' : 'rgba(17,24,39,0.56)';

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={onLayout}
        accessibilityRole="tablist"
        style={[
          styles.bar,
          {
            borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.09)',
            backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : isDark ? 'rgba(22,24,30,0.88)' : 'rgba(255,255,255,0.90)',
          },
          style,
        ]}
      >
        {HAS_NATIVE_GLASS ? (
          <AdaptiveNativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={BAR_HEIGHT / 2}
            surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        {barW > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.lens,
              {
                top: BAR_PAD,
                left: 0,
                borderRadius: lensH / 2,
                backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.86)',
                borderColor: isDark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.95)',
              },
              lensAnimStyle,
            ]}
          >
            {HAS_NATIVE_GLASS ? (
              <AdaptiveNativeGlass
                groupId={groupId}
                isDark={isDark}
                cornerRadius={lensH / 2}
                surfaceMode={3}
                blurRadius={0}
                liveTrack={true}
                style={[StyleSheet.absoluteFill, { borderRadius: lensH / 2 }]}
              />
            ) : null}
          </Animated.View>
        ) : null}

        <View pointerEvents="none" style={styles.row}>
          {items.map((item, idx) => {
            const active = idx === activeVisualIdx;
            const col = active ? accent : muted;
            return (
              <View key={item.value} style={[styles.item, item.disabled && { opacity: 0.4 }]}>
                {item.icon(active, col)}
                <Text style={[styles.lbl, { color: col, fontWeight: active ? '700' : '600' }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    padding: BAR_PAD,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    position: 'relative',
  },
  lens: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  item: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  lbl: {
    fontSize: 11,
    letterSpacing: -0.1,
  },
});

export default GlassTabBar;
