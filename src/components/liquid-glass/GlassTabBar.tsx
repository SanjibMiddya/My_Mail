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
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGrad, Rect, Stop } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';
import { createTabBarMotion, type TabSlot } from './glass-tab-bar-motion';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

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

const BAR_HEIGHT = 60;
const BAR_PAD = 4;

export function GlassTabBar<T extends string>({
  items,
  value,
  onValueChange,
  surface,
  accentColor = '#3291FF',
  groupId = 'mail_settings',
  isDark = true,
  style,
}: GlassTabBarProps<T>): React.ReactElement {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const selectedIndex = Math.max(0, items.findIndex((i) => i.value === value));
  const [barW, setBarW] = useState(300);
  const [overIdx, setOverIdx] = useState(selectedIndex);

  const slots = useMemo<TabSlot[]>(() => {
    const n = Math.max(1, items.length);
    const innerW = Math.max(40, barW - BAR_PAD * 2);
    const slotW = innerW / n;
    return items.map((item, idx) => ({
      x: BAR_PAD + slotW * (idx + 0.5),
      w: slotW,
      off: item.disabled,
    }));
  }, [barW, items]);

  const motionRef = useRef<ReturnType<typeof createTabBarMotion> | null>(null);
  if (!motionRef.current) {
    motionRef.current = createTabBarMotion({ w: barW, h: BAR_HEIGHT, slots }, selectedIndex);
  }

  const barX = useSharedValue(0);
  const barY = useSharedValue(0);
  const barSx = useSharedValue(1);
  const barSy = useSharedValue(1);

  const lensX = useSharedValue(slots[selectedIndex]?.x ?? barW / 2);
  const lensW = useSharedValue(slots[selectedIndex]?.w ?? 80);
  const lensGrow = useSharedValue(0);
  const lensSy = useSharedValue(1);
  const lensUp = useSharedValue(0);

  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  const startLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();
    const tick = (now: number) => {
      const m = motionRef.current;
      if (!m) {
        rafRef.current = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;
      const frame = m.step(dt);
      barX.value = frame.bar.x;
      barY.value = frame.bar.y;
      barSx.value = frame.bar.sx;
      barSy.value = frame.bar.sy;
      lensX.value = frame.lens.x;
      lensW.value = frame.lens.w;
      lensGrow.value = frame.lens.grow;
      lensSy.value = frame.lens.sy;
      lensUp.value = frame.up;

      if (frame.moving) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [barSx, barSy, barX, barY, lensGrow, lensSy, lensUp, lensW, lensX]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    const m = motionRef.current;
    if (!m) return;
    m.layout({ w: barW, h: BAR_HEIGHT, slots });
    startLoop();
  }, [barW, slots, startLoop]);

  useEffect(() => {
    const m = motionRef.current;
    if (!m) return;
    m.select(selectedIndex);
    setOverIdx(selectedIndex);
    startLoop();
  }, [selectedIndex, startLoop]);

  const onPressJS = useCallback(
    (x: number, y: number) => {
      const m = motionRef.current;
      if (!m) return;
      if (m.press({ x, y })) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setOverIdx(m.over);
        startLoop();
      }
    },
    [startLoop]
  );

  const onMoveJS = useCallback(
    (x: number, y: number) => {
      const m = motionRef.current;
      if (!m) return;
      const prevOver = m.over;
      m.move({ x, y });
      if (m.over !== prevOver) {
        void Haptics.selectionAsync();
        setOverIdx(m.over);
      }
      startLoop();
    },
    [startLoop]
  );

  const onReleaseJS = useCallback(
    (choose: boolean) => {
      const m = motionRef.current;
      if (!m) return;
      const landed = m.release(choose);
      setOverIdx(landed);
      startLoop();
      const targetItem = items[landed];
      if (targetItem && targetItem.value !== value) {
        onValueChange(targetItem.value);
      }
    },
    [items, onValueChange, startLoop, value]
  );

  const onTapJS = useCallback(
    (x: number) => {
      if (barW <= 0 || items.length === 0) return;
      const idx = Math.max(0, Math.min(items.length - 1, Math.floor((x / barW) * items.length)));
      const target = items[idx];
      if (!target || target.disabled) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setOverIdx(idx);
      motionRef.current?.select(idx);
      startLoop();
      if (target.value !== value) {
        onValueChange(target.value);
      }
    },
    [barW, items, onValueChange, startLoop, value]
  );

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(14)
      .onEnd((e, ok) => {
        if (ok) runOnJS(onTapJS)(e.x);
      });

    const pan = Gesture.Pan()
      .minDistance(6)
      .onBegin((e) => {
        runOnJS(onPressJS)(e.x, e.y);
      })
      .onUpdate((e) => {
        runOnJS(onMoveJS)(e.x, e.y);
      })
      .onEnd(() => {
        runOnJS(onReleaseJS)(true);
      })
      .onFinalize((_, success) => {
        if (!success) {
          runOnJS(onReleaseJS)(false);
        }
      });

    return Gesture.Exclusive(tap, pan);
  }, [onMoveJS, onPressJS, onReleaseJS, onTapJS]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 40) setBarW(w);
  }, []);

  const barAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: barX.value },
      { translateY: barY.value },
      { scaleX: barSx.value },
      { scaleY: barSy.value },
    ],
  }));

  const lensAnimStyle = useAnimatedStyle(() => {
    const h = (BAR_HEIGHT - BAR_PAD * 2 + lensGrow.value) * lensSy.value;
    const w = Math.max(36, lensW.value);
    return {
      width: w,
      height: h,
      borderRadius: h / 2,
      left: lensX.value - w / 2,
      top: BAR_HEIGHT / 2 - h / 2,
    };
  });

  const restPillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(lensUp.value, [0, 0.7, 1], [1, 0.25, 0.08]),
  }));

  const liftedRimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(lensUp.value, [0, 0.35, 1], [0, 0.72, 1]),
  }));

  const barBg = isDark ? 'rgba(28,30,36,0.78)' : 'rgba(255,255,255,0.82)';
  const restPillBg = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)';
  const mutedText = isDark ? 'rgba(226,232,240,0.65)' : 'rgba(17,24,39,0.58)';

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        onLayout={onLayout}
        accessibilityRole="tablist"
        style={[styles.barOuter, barAnimStyle, style]}
      >
        {/* Main Floating Glass Capsule */}
        <View
          pointerEvents="none"
          style={[
            styles.barBg,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : barBg,
              borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.10)',
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={BAR_HEIGHT / 2}
              surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
              blurRadius={16}
              refraction={0.34}
              chromatic={0.12}
              edgeReflection={0.32}
              vibrancy={1.25}
              frost={isDark ? 0.38 : 0.50}
              tintColor={barBg}
              style={[StyleSheet.absoluteFill, { borderRadius: BAR_HEIGHT / 2 }]}
            />
          ) : null}
        </View>

        {/* Lifted Crystal Magnifying Lens (drags & stretches along bar) */}
        <Animated.View pointerEvents="none" style={[styles.lensWrap, lensAnimStyle]}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: restPillBg, borderRadius: 999 },
              restPillStyle,
            ]}
          />
          {HAS_NATIVE_GLASS ? (
            <Animated.View style={[StyleSheet.absoluteFill, liftedRimStyle]}>
              <NativeGlass
                groupId={groupId}
                isDark={isDark}
                cornerRadius={38}
                surfaceMode={3}
                blurRadius={2}
                refraction={0.65}
                chromatic={0.22}
                edgeReflection={0.56}
                vibrancy={1.28}
                frost={0.04}
                causticStrength={0.16}
                rimMirrorStrength={0.22}
                tintColor="rgba(255,255,255,0.06)"
                style={[StyleSheet.absoluteFill, { borderRadius: 38 }]}
              />
            </Animated.View>
          ) : null}
          <Animated.View style={[StyleSheet.absoluteFill, liftedRimStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 120 68" preserveAspectRatio="none">
              <Defs>
                <SvgGrad id="tbRim" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.52" />
                  <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity="0.16" />
                  <Stop offset="0.72" stopColor="#FFFFFF" stopOpacity="0.10" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.34" />
                </SvgGrad>
              </Defs>
              <Rect
                x="1.5"
                y="1.5"
                width="117"
                height="65"
                rx="32.5"
                fill="rgba(255,255,255,0.09)"
                stroke="url(#tbRim)"
                strokeWidth="1.2"
              />
            </Svg>
          </Animated.View>
        </Animated.View>

        {/* Tab Slots */}
        <View pointerEvents="none" style={styles.slotsRow}>
          {items.map((item, idx) => {
            const active = idx === overIdx;
            const col = active ? accentColor : mutedText;
            return (
              <View key={item.value} style={[styles.slot, { opacity: item.disabled ? 0.4 : 1 }]}>
                {item.icon(active, col)}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.slotLabel,
                    { color: col, fontWeight: active ? '700' : '600' },
                  ]}
                >
                  {item.label}
                </Text>
              </View>
            );
          })}
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  barOuter: {
    width: '100%',
    height: BAR_HEIGHT,
    position: 'relative',
    overflow: 'visible',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
  },
  barBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: BAR_HEIGHT / 2,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.6,
  },
  lensWrap: {
    position: 'absolute',
    overflow: 'hidden',
    zIndex: 1,
  },
  slotsRow: {
    flex: 1,
    flexDirection: 'row',
    padding: BAR_PAD,
    zIndex: 2,
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  slotLabel: {
    fontSize: 10.5,
    letterSpacing: -0.1,
  },
});

export default GlassTabBar;
