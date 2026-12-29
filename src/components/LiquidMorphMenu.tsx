import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getMenuGlassOptics, getPillGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';

const MORPH_SPRING = { damping: 28, stiffness: 360, mass: 0.72 } as const;
const PILL_SLIDE_SPRING = { damping: 24, stiffness: 460, mass: 0.5 } as const;
const PILL_OPACITY_SPRING = { damping: 22, stiffness: 420, mass: 0.55 } as const;
const TACTILE_SPRING = { damping: 28, stiffness: 450, mass: 0.6 } as const;
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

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
  const progress = useSharedValue(open ? 1 : 0);
  const collapsedPress = useSharedValue(0);
  const activeIndex = useSharedValue(-1);
  const pillY = useSharedValue(0);

  const [renderedOpen, setRenderedOpen] = useState(open);
  const [isMorphing, setIsMorphing] = useState(false);
  const [measuredHeaderH, setMeasuredHeaderH] = useState(headerHeight);
  const firedGuardRef = useRef(false);

  const effectiveHeaderH = headerContent ? Math.max(measuredHeaderH, headerHeight) : 0;
  // Exact mathematical height: measured header + rows + top/bottom list padding + 2px optical safety
  const expandedHeight = effectiveHeaderH + items.length * ROW_HEIGHT + LIST_PAD_V * 2 + 2;
  const isDark = theme.mode === 'dark';

  useEffect(() => {
    if (open) {
      firedGuardRef.current = false;
      collapsedPress.value = 0;
      setRenderedOpen(true);
      setIsMorphing(true);
      activeIndex.value = -1;
      progress.value = withSpring(1, MORPH_SPRING);
      const settle = setTimeout(() => setIsMorphing(false), 460);
      return () => clearTimeout(settle);
    }
    collapsedPress.value = 0;
    activeIndex.value = -1;
    setIsMorphing(true);
    progress.value = withSpring(0, MORPH_SPRING);
    const t = setTimeout(() => {
      setIsMorphing(false);
      setRenderedOpen(false);
    }, 260);
    return () => clearTimeout(t);
  }, [open, progress, activeIndex, collapsedPress]);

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
          // Snap menu closed IMMEDIATELY so it NEVER ghosts behind an opening/closing Card Sheet!
          activeIndex.value = -1;
          progress.value = 0;
          setIsMorphing(false);
          setRenderedOpen(false);
          onToggle(false);
          chosen.onPress();
        }
      }
    },
    [items, onToggle, activeIndex, progress]
  );

  // Instant reliable TAP gesture (handles normal single taps with 0 missed touches!)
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

  // Continuous finger-drag gesture (activates once finger slides >= 6px)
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

  const morphOuterStyle = useAnimatedStyle(() => {
    const tapScale = open ? 1 : interpolate(collapsedPress.value, [0, 1], [1, 1.07]);
    return {
      width: interpolate(progress.value, [0, 1], [40, expandedWidth], Extrapolation.CLAMP),
      height: interpolate(progress.value, [0, 1], [40, expandedHeight], Extrapolation.CLAMP),
      borderRadius: interpolate(progress.value, [0, 1], [20, 24], Extrapolation.CLAMP),
      transform: [{ scale: tapScale }],
    };
  });

  const collapsedIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.14], [1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(progress.value, [0, 0.14], [1, 0.65], Extrapolation.CLAMP) },
    ],
  }));

  const collapsedGlowStyle = useAnimatedStyle(() => ({
    opacity: open ? 0 : interpolate(collapsedPress.value, [0, 1], [0, isDark ? 0.25 : 0.35]),
  }));

  const expandedContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.10, 0.52], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(progress.value, [0.10, 0.72], [-6, 0], Extrapolation.CLAMP) },
    ],
  }));

  const slidingHoverStyle = useAnimatedStyle(() => ({
    opacity: withSpring(activeIndex.value >= 0 ? 1 : 0, PILL_OPACITY_SPRING),
    transform: [{ translateY: pillY.value }],
  }));

  const glassInk = theme.textPrimary;
  const _glassStyleMode = useGlassStyleMode(); void _glassStyleMode;
  const collapsedOptics = getPillGlassOptics(isDark, false, '');
  const expandedOptics = getMenuGlassOptics(isDark);

  return (
    <>
      {renderedOpen && (
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onToggle(false);
          }}
          style={[styles.dismissBackdrop, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.28)' : 'transparent' }]}
        />
      )}

      <View
        pointerEvents="box-none"
        style={[styles.anchorWrap, { top: topOffset, right: rightOffset }]}
      >
        {/* Outer 3D Elevated Shadow Shell (NO overflow:hidden!) */}
        <Animated.View
          style={[
            styles.outerShadowShell,
            {
              boxShadow: open
                ? isDark
                  ? '0px 20px 48px -4px rgba(0, 0, 0, 0.90), 0px 6px 18px -2px rgba(0, 0, 0, 0.70)'
                  : '0px 18px 42px -4px rgba(15, 23, 42, 0.24), 0px 6px 16px -2px rgba(15, 23, 42, 0.14)'
                : isDark
                  ? '0px 10px 26px -3px rgba(0, 0, 0, 0.80), 0px 3px 10px -1px rgba(0, 0, 0, 0.55)'
                  : '0px 10px 24px -3px rgba(15, 23, 42, 0.20), 0px 3px 8px -1px rgba(15, 23, 42, 0.11)',
            } as any,
            morphOuterStyle,
          ]}
        >
          {/* Inner Optical Clipped Glass Lens */}
          <View
            style={[
              styles.glassShell,
              {
                borderRadius: open ? 24 : 20,
                borderColor: open
                  ? isDark
                    ? 'rgba(255, 255, 255, 0.24)'
                    : 'rgba(15, 23, 42, 0.14)'
                  : isDark
                    ? 'rgba(255, 255, 255, 0.19)'
                    : 'rgba(15, 23, 42, 0.12)',
                backgroundColor: HAS_NATIVE_GLASS
                  ? 'transparent'
                  : isDark
                    ? 'rgba(34, 34, 40, 0.96)'
                    : 'rgba(255, 255, 255, 0.97)',
              },
            ]}
          >
            {HAS_NATIVE_GLASS && (
              <NativeGlassAny
                groupId={groupId}
                isDark={isDark}
                cornerRadius={open ? 24 : 20}
                blurRadius={open ? expandedOptics.blurRadius : collapsedOptics.blurRadius}
                refraction={open ? expandedOptics.refraction : collapsedOptics.refraction}
                chromatic={open ? expandedOptics.chromatic : collapsedOptics.chromatic}
                edgeReflection={open ? expandedOptics.edgeReflection : collapsedOptics.edgeReflection}
                vibrancy={open ? expandedOptics.vibrancy : collapsedOptics.vibrancy}
                frost={open ? expandedOptics.frost : collapsedOptics.frost}
                surfaceMode={_glassStyleMode === 'blur' ? 1 : 0}
                causticStrength={_glassStyleMode === 'liquid' ? (isDark ? 0.09 : 0.11) : 0}
                rimMirrorStrength={_glassStyleMode === 'liquid' ? (isDark ? 0.16 : 0.20) : 0}
                tintColor={open ? expandedOptics.tintColor : collapsedOptics.tintColor}
                tintAlpha={open ? expandedOptics.tintAlpha : collapsedOptics.tintAlpha}
                interactive={!open}
                liveTrack={isMorphing}
                adaptiveContrast={false}
                style={StyleSheet.absoluteFill}
              />
            )}
{/* Exact `IosGlassPopover` 0.75px specular rim (ZERO milky gradient wash!) */}
            {renderedOpen && <View
              pointerEvents="none"
              style={[
                styles.innerRim,
                {
                  borderRadius: open ? 23.5 : 19.5,
                  borderTopColor: isDark
                    ? 'rgba(255, 255, 255, 0.38)'
                    : 'rgba(255, 255, 255, 0.55)',
                  borderLeftColor: isDark
                    ? 'rgba(255, 255, 255, 0.10)'
                    : 'rgba(255, 255, 255, 0.34)',
                  borderRightColor: isDark
                    ? 'rgba(255, 255, 255, 0.06)'
                    : 'rgba(255, 255, 255, 0.26)',
                  borderBottomColor: 'transparent',
                },
              ]}
            />}

            {/* Tactile Touch Glow on Collapsed `•••` */}
            <Animated.View
              pointerEvents="none"
              style={[styles.collapsedGlow, collapsedGlowStyle]}
            />

            {/* Collapsed 40x40 `•••` Button Hitbox */}
            {!open && (
              <Pressable
                onPressIn={() => {
                  collapsedPress.value = withSpring(1, TACTILE_SPRING);
                }}
                onPressOut={() => {
                  collapsedPress.value = withSpring(0, TACTILE_SPRING);
                }}
                onPress={() => {
                  collapsedPress.value = 0;
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onToggle(true);
                }}
                style={styles.collapsedHit}
              >
                <Animated.View style={collapsedIconStyle}>
                  <SfMailIcon name="ellipsis" size={22} color={glassInk} />
                </Animated.View>
              </Pressable>
            )}

            {/* Expanded Morphed Liquid Menu Content */}
            {renderedOpen && (
              <Animated.View
                pointerEvents={open ? 'auto' : 'none'}
                style={[styles.expandedWrap, expandedContentStyle]}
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
                                { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)' },
                              ]}
                            />
                          )}
                        </View>
                      );
                    })}
                  </View>
                </GestureDetector>
              </Animated.View>
            )}
          </View>
        </Animated.View>
      </View>
    </>
  );
};

export const LiquidMorphMenu = React.memo(LiquidMorphMenuInner);

const styles = StyleSheet.create({
  dismissBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 85,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
  },
  anchorWrap: {
    position: 'absolute',
    zIndex: 95,
    alignItems: 'flex-end',
  },
  outerShadowShell: {
    backgroundColor: 'transparent',
  },
  glassShell: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  innerRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 0.75,
  },
  collapsedGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
  },
  collapsedHit: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedWrap: {
    flex: 1,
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



