import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  isLiquidGlassMetaballAvailable,
  isLiquidGlassNativeAvailable,
  LiquidGlassMetaballView,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getMenuGlassOptics, getPillGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';

const HAS_METABALL = isLiquidGlassMetaballAvailable();
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

const PILL_SLIDE_SPRING = { damping: 26, stiffness: 440, mass: 0.55 } as const;
const PILL_OPACITY_SPRING = { damping: 24, stiffness: 400, mass: 0.55 } as const;
const PRESS_SPRING = { damping: 28, stiffness: 360, mass: 0.74 } as const;
const RETURN_SPRING = { damping: 26, stiffness: 300, mass: 0.76 } as const;
const FALLBACK_OPEN_EASE = Easing.bezier(0.18, 0.96, 0.26, 1.0);
const FALLBACK_CLOSE_EASE = Easing.bezier(0.28, 0.90, 0.34, 1.0);

export interface LiquidMorphMenuItem {
  id: string;
  label: string;
  icon: SfMailIconName;
  destructive?: boolean;
  onPress: () => void;
}

interface Props {
  open: boolean;
  onToggle: (next: boolean) => void;
  theme: MailThemeTokens;
  groupId: string;
  topOffset: number;
  rightOffset?: number;
  expandedWidth?: number;
  headerContent?: React.ReactNode;
  headerHeight?: number;
  items: LiquidMorphMenuItem[];
}

const ROW_HEIGHT = 40;
const LIST_PAD_V = 5;
const BTN_SIZE = 40;

const LiquidMorphMenuInner: React.FC<Props> = ({
  open,
  onToggle,
  theme,
  groupId,
  topOffset,
  rightOffset = 14,
  expandedWidth = 214,
  headerContent,
  headerHeight = 0,
  items,
}) => {
  const win = useWindowDimensions();
  const glassStyleMode = useGlassStyleMode();
  const isDark = theme.mode === 'dark';
  const useMetaball = HAS_METABALL && glassStyleMode !== 'solid';

  const [rootSize, setRootSize] = useState({ w: win.width, h: win.height });
  const [mounted, setMounted] = useState(open);
  const [metaballActive, setMetaballActive] = useState(open);
  const [measuredHeaderH, setMeasuredHeaderH] = useState(headerHeight);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firedGuardRef = useRef(false);

  const contentOp = useSharedValue(open ? 1 : 0);
  const backdropOp = useSharedValue(open ? 1 : 0);
  const fallbackProg = useSharedValue(open ? 1 : 0);
  const collapsedPress = useSharedValue(0);
  const pullX = useSharedValue(0);
  const pullY = useSharedValue(0);
  const activeIndex = useSharedValue(-1);
  const pillY = useSharedValue(0);

  const effectiveHeaderH = headerContent ? Math.max(measuredHeaderH, headerHeight) : 0;
  const expandedHeight = effectiveHeaderH + items.length * ROW_HEIGHT + LIST_PAD_V * 2 + 2;

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      firedGuardRef.current = false;
      collapsedPress.value = 0;
      pullX.value = 0;
      pullY.value = 0;
      activeIndex.value = -1;
      setMounted(true);
      backdropOp.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) });
      if (useMetaball) {
        requestAnimationFrame(() => {
          setMetaballActive(true);
          contentOp.value = withDelay(
            65,
            withTiming(1, { duration: 210, easing: Easing.out(Easing.cubic) })
          );
        });
      } else {
        setMetaballActive(true);
        fallbackProg.value = withTiming(1, { duration: 320, easing: FALLBACK_OPEN_EASE });
        contentOp.value = withDelay(
          55,
          withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) })
        );
      }
      return undefined;
    }

    activeIndex.value = -1;
    setMetaballActive(false);
    contentOp.value = withTiming(0, { duration: 75, easing: Easing.in(Easing.quad) });
    backdropOp.value = withTiming(0, { duration: 190, easing: Easing.in(Easing.quad) });
    if (!useMetaball) {
      fallbackProg.value = withTiming(0, { duration: 250, easing: FALLBACK_CLOSE_EASE });
    }
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setMounted(false);
    }, 265);
    return undefined;
  }, [
    activeIndex,
    backdropOp,
    collapsedPress,
    contentOp,
    fallbackProg,
    open,
    pullX,
    pullY,
    useMetaball,
  ]);

  const handleRootLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    const h = e.nativeEvent.layout.height;
    if (w > 100 && h > 100) {
      setRootSize((prev) =>
        Math.abs(prev.w - w) > 0.5 || Math.abs(prev.h - h) > 0.5 ? { w, h } : prev
      );
    }
  }, []);

  const fireTickHaptic = useCallback(() => {
    void Haptics.selectionAsync();
  }, []);

  const executeRowAction = useCallback(
    (idx: number) => {
      if (firedGuardRef.current) return;
      if (idx >= 0 && idx < items.length) {
        const chosen = items[idx];
        if (chosen) {
          firedGuardRef.current = true;
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
          }
          activeIndex.value = -1;
          contentOp.value = 0;
          backdropOp.value = 0;
          fallbackProg.value = 0;
          setMetaballActive(false);
          setMounted(false);
          onToggle(false);
          chosen.onPress();
        }
      }
    },
    [activeIndex, backdropOp, contentOp, fallbackProg, items, onToggle]
  );

  // Instant reliable TAP + continuous finger-drag selection inside the morphed droplet menu
  const tapGesture = Gesture.Tap()
    .maxDistance(10)
    .onBegin((e) => {
      const yRel = e.y - LIST_PAD_V;
      if (yRel >= 0 && yRel < items.length * ROW_HEIGHT) {
        const idx = Math.min(items.length - 1, Math.max(0, Math.floor(yRel / ROW_HEIGHT)));
        activeIndex.value = idx;
        pillY.value = idx * ROW_HEIGHT;
      }
    })
    .onEnd((e, success) => {
      const yRel = e.y - LIST_PAD_V;
      activeIndex.value = -1;
      if (success && yRel >= 0 && yRel < items.length * ROW_HEIGHT) {
        const idx = Math.min(items.length - 1, Math.max(0, Math.floor(yRel / ROW_HEIGHT)));
        runOnJS(executeRowAction)(idx);
      }
    });

  const dragGesture = Gesture.Pan()
    .minDistance(6)
    .onStart((e) => {
      const yRel = e.y - LIST_PAD_V;
      if (yRel >= 0 && yRel < items.length * ROW_HEIGHT) {
        const idx = Math.min(items.length - 1, Math.max(0, Math.floor(yRel / ROW_HEIGHT)));
        activeIndex.value = idx;
        pillY.value = idx * ROW_HEIGHT;
        runOnJS(fireTickHaptic)();
      }
    })
    .onUpdate((e) => {
      const yRel = e.y - LIST_PAD_V;
      const inBounds =
        e.x >= -18 &&
        e.x <= expandedWidth + 18 &&
        yRel >= 0 &&
        yRel < items.length * ROW_HEIGHT;
      if (!inBounds) {
        activeIndex.value = -1;
        return;
      }
      const idx = Math.min(items.length - 1, Math.max(0, Math.floor(yRel / ROW_HEIGHT)));
      if (idx !== activeIndex.value) {
        activeIndex.value = idx;
        pillY.value = withSpring(idx * ROW_HEIGHT, PILL_SLIDE_SPRING);
        runOnJS(fireTickHaptic)();
      }
    })
    .onEnd(() => {
      const chosen = activeIndex.value;
      activeIndex.value = -1;
      if (chosen >= 0) {
        runOnJS(executeRowAction)(chosen);
      }
    })
    .onFinalize(() => {
      activeIndex.value = -1;
    });

  const composedMenuGesture = Gesture.Simultaneous(tapGesture, dragGesture);

  const openFromTrigger = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onToggle(true);
  }, [onToggle]);

  // Water-drop jelly pull on the collapsed `•••` trigger button
  const triggerGesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(16)
      .onBegin(() => {
        collapsedPress.value = withSpring(1, PRESS_SPRING);
      })
      .onEnd((_, ok) => {
        if (ok) runOnJS(openFromTrigger)();
      })
      .onFinalize(() => {
        collapsedPress.value = withSpring(0, RETURN_SPRING);
      });

    const pan = Gesture.Pan()
      .minDistance(7)
      .onBegin(() => {
        collapsedPress.value = withSpring(1, PRESS_SPRING);
      })
      .onUpdate((e) => {
        const resist = (d: number) => {
          const s = d < 0 ? -1 : 1;
          return s * (6 * (1 - Math.exp(-Math.abs(d) / 72)));
        };
        pullX.value = resist(e.translationX);
        pullY.value = resist(e.translationY);
      })
      .onEnd((e) => {
        if (Math.hypot(e.translationX, e.translationY) < 24) {
          runOnJS(openFromTrigger)();
        }
      })
      .onFinalize(() => {
        collapsedPress.value = withSpring(0, RETURN_SPRING);
        pullX.value = withSpring(0, RETURN_SPRING);
        pullY.value = withSpring(0, RETURN_SPRING);
      });

    return Gesture.Exclusive(tap, pan);
  }, [collapsedPress, openFromTrigger, pullX, pullY]);

  // Exact root-space geometry for 0.0px pixel-aligned AGSL `grow_morph` metaball
  const primaryX = Math.max(12, rootSize.w - rightOffset - BTN_SIZE);
  const primaryY = topOffset;
  const secondaryX = Math.max(12, rootSize.w - rightOffset - expandedWidth);
  const secondaryY = Math.min(
    topOffset + BTN_SIZE + 8,
    Math.max(54, rootSize.h - 90 - expandedHeight)
  );

  const triggerAnimStyle = useAnimatedStyle(() => {
    const s = interpolate(collapsedPress.value, [0, 1], [1, 1.06]);
    const ax = Math.min(1, Math.abs(pullX.value) / 6);
    const ay = Math.min(1, Math.abs(pullY.value) / 6);
    return {
      transform: [
        { translateX: pullX.value },
        { translateY: pullY.value },
        { scaleX: s * (1 + ax * 0.045 - ay * 0.025) },
        { scaleY: s * (1 + ay * 0.045 - ax * 0.025) },
      ],
    };
  });

  const collapsedGlowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapsedPress.value, [0, 1], [0, isDark ? 0.24 : 0.34]),
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOp.value,
  }));

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: contentOp.value,
    transform: [
      { translateY: interpolate(contentOp.value, [0, 1], [-8, 0], Extrapolation.CLAMP) },
      { scale: interpolate(contentOp.value, [0, 1], [0.95, 1], Extrapolation.CLAMP) },
    ],
  }));

  const fallbackShellStyle = useAnimatedStyle(() => ({
    width: interpolate(fallbackProg.value, [0, 1], [BTN_SIZE, expandedWidth], Extrapolation.CLAMP),
    height: interpolate(fallbackProg.value, [0, 1], [BTN_SIZE, expandedHeight], Extrapolation.CLAMP),
    borderRadius: interpolate(fallbackProg.value, [0, 1], [20, 24], Extrapolation.CLAMP),
  }));

  const slidingHoverStyle = useAnimatedStyle(() => ({
    opacity: withSpring(activeIndex.value >= 0 ? 1 : 0, PILL_OPACITY_SPRING),
    transform: [{ translateY: pillY.value }],
  }));

  const glassInk = theme.textPrimary;
  const collapsedOptics = getPillGlassOptics(isDark, false, '');
  const expandedOptics = getMenuGlassOptics(isDark);

  return (
    <View
      pointerEvents="box-none"
      onLayout={handleRootLayout}
      style={styles.fullOverlayRoot}
    >
      {/* Collapsed `•••` Liquid Glass Button — transforms directly into the AGSL metaball while open! */}
      <View
        pointerEvents={mounted ? 'none' : 'box-none'}
        style={[
          styles.anchorWrap,
          { top: topOffset, right: rightOffset, opacity: mounted ? 0 : 1 },
        ]}
      >
        <GestureDetector gesture={triggerGesture}>
          <Animated.View
            style={[
              styles.collapsedShadow,
              {
                boxShadow: isDark
                  ? '0px 10px 26px -3px rgba(0, 0, 0, 0.80), 0px 3px 10px -1px rgba(0, 0, 0, 0.55)'
                  : '0px 10px 24px -3px rgba(15, 23, 42, 0.20), 0px 3px 8px -1px rgba(15, 23, 42, 0.11)',
              } as any,
              triggerAnimStyle,
            ]}
          >
            <View
              style={[
                styles.collapsedLens,
                {
                  borderColor: isDark
                    ? 'rgba(255, 255, 255, 0.19)'
                    : 'rgba(15, 23, 42, 0.12)',
                  backgroundColor: HAS_NATIVE_GLASS
                    ? 'transparent'
                    : isDark
                      ? 'rgba(38, 38, 44, 0.92)'
                      : 'rgba(255, 255, 255, 0.95)',
                },
              ]}
            >
              {HAS_NATIVE_GLASS && (
                <NativeGlassAny
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={20}
                  blurRadius={collapsedOptics.blurRadius}
                  refraction={collapsedOptics.refraction}
                  chromatic={collapsedOptics.chromatic}
                  edgeReflection={collapsedOptics.edgeReflection}
                  vibrancy={collapsedOptics.vibrancy}
                  frost={collapsedOptics.frost}
                  surfaceMode={glassStyleMode === 'blur' ? 1 : 0}
                  causticStrength={glassStyleMode === 'liquid' ? (isDark ? 0.10 : 0.12) : 0}
                  rimMirrorStrength={glassStyleMode === 'liquid' ? (isDark ? 0.18 : 0.22) : 0}
                  tintColor={collapsedOptics.tintColor}
                  tintAlpha={collapsedOptics.tintAlpha}
                  interactive
                  liveTrack={false}
                  adaptiveContrast={false}
                  style={StyleSheet.absoluteFill}
                />
              )}
              <Animated.View
                pointerEvents="none"
                style={[styles.collapsedGlow, collapsedGlowStyle]}
              />
              <SfMailIcon name="ellipsis" size={22} color={glassInk} />
            </View>
          </Animated.View>
        </GestureDetector>
      </View>

      {/* Expanded Native 120Hz AGSL Metaball Droplet Morph Overlay */}
      {mounted && (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <Animated.View
            pointerEvents={open ? 'auto' : 'none'}
            style={[styles.dismissBackdrop, backdropStyle]}
          >
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onToggle(false);
              }}
              style={[
                styles.dismissFill,
                { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.04)' },
              ]}
            />
          </Animated.View>

          {useMetaball ? (
            <LiquidGlassMetaballView
              groupId={groupId}
              mode="grow_morph"
              isDark={isDark}
              surfaceMode={glassStyleMode === 'blur' ? 1 : 0}
              primaryX={primaryX}
              primaryY={primaryY}
              primaryW={BTN_SIZE}
              primaryH={BTN_SIZE}
              primaryRadius={BTN_SIZE / 2}
              secondaryX={secondaryX}
              secondaryY={secondaryY}
              secondaryW={expandedWidth}
              secondaryH={expandedHeight}
              secondaryRadius={24}
              tintColorA={isDark ? '#151924' : '#FFFFFF'}
              tintAlphaA={isDark ? 0.56 : 0.52}
              active={metaballActive}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.fallbackShell,
                {
                  top: topOffset,
                  right: rightOffset,
                  borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.12)',
                  backgroundColor: isDark ? 'rgba(28, 30, 38, 0.96)' : 'rgba(255, 255, 255, 0.97)',
                },
                fallbackShellStyle,
              ]}
            >
              {HAS_NATIVE_GLASS && glassStyleMode !== 'solid' && (
                <NativeGlassAny
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={24}
                  blurRadius={expandedOptics.blurRadius}
                  refraction={expandedOptics.refraction}
                  chromatic={expandedOptics.chromatic}
                  edgeReflection={expandedOptics.edgeReflection}
                  vibrancy={expandedOptics.vibrancy}
                  frost={expandedOptics.frost}
                  tintColor={expandedOptics.tintColor}
                  tintAlpha={expandedOptics.tintAlpha}
                  interactive={false}
                  liveTrack
                  adaptiveContrast={false}
                  style={StyleSheet.absoluteFill}
                />
              )}
            </Animated.View>
          )}

          {/* Crisp Menu Content Floating Inside Morphed Liquid Droplet */}
          <Animated.View
            pointerEvents={open ? 'auto' : 'none'}
            style={[
              styles.expandedContentPos,
              {
                left: secondaryX,
                top: useMetaball ? secondaryY : topOffset,
                width: expandedWidth,
              },
              contentAnimStyle,
            ]}
          >
            {headerContent ? (
              <View
                onLayout={(ev) => {
                  const h = Math.ceil(ev.nativeEvent.layout.height);
                  if (h > 0 && Math.abs(h - measuredHeaderH) > 1) {
                    setMeasuredHeaderH(h);
                  }
                }}
              >
                {headerContent}
              </View>
            ) : null}

            <GestureDetector gesture={composedMenuGesture}>
              <View style={styles.itemsListWrap}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.slidingHoverPill,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255, 255, 255, 0.16)'
                        : 'rgba(0, 0, 0, 0.075)',
                    },
                    slidingHoverStyle,
                  ]}
                />

                {items.map((item, idx) => {
                  const ink = item.destructive ? theme.destructiveRed : theme.textPrimary;
                  const isLast = idx === items.length - 1;
                  return (
                    <View key={item.id}>
                      <View style={styles.menuRow}>
                        <SfMailIcon
                          name={item.icon}
                          size={19}
                          color={item.destructive ? theme.destructiveRed : theme.textSecondary}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.menuLabel,
                            { color: ink, fontFamily: SF_FONT.medium },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </View>
                      {!isLast && (
                        <View
                          style={[
                            styles.sep,
                            {
                              backgroundColor: isDark
                                ? 'rgba(255,255,255,0.12)'
                                : 'rgba(0,0,0,0.10)',
                            },
                          ]}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            </GestureDetector>
          </Animated.View>
        </View>
      )}
    </View>
  );
};

export const LiquidMorphMenu = React.memo(LiquidMorphMenuInner);

const styles = StyleSheet.create({
  fullOverlayRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 95,
  },
  dismissBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dismissFill: {
    flex: 1,
  },
  anchorWrap: {
    position: 'absolute',
    alignItems: 'flex-end',
  },
  collapsedShadow: {
    width: BTN_SIZE,
    height: BTN_SIZE,
    borderRadius: BTN_SIZE / 2,
    backgroundColor: 'transparent',
  },
  collapsedLens: {
    flex: 1,
    borderRadius: BTN_SIZE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
  },
  fallbackShell: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  expandedContentPos: {
    position: 'absolute',
    borderRadius: 24,
    overflow: 'hidden',
  },
  itemsListWrap: {
    position: 'relative',
    paddingVertical: LIST_PAD_V,
    paddingHorizontal: 6,
  },
  slidingHoverPill: {
    position: 'absolute',
    top: LIST_PAD_V,
    left: 6,
    right: 6,
    height: ROW_HEIGHT,
    borderRadius: 12,
  },
  menuRow: {
    height: ROW_HEIGHT,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  menuLabel: {
    fontSize: 14.5,
    fontWeight: '500',
    flex: 1,
    includeFontPadding: false,
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 38,
    marginRight: 10,
  },
});
