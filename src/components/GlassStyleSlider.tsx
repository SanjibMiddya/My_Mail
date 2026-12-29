import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassBackdrop,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getPillGlassOptics, type GlassStyleMode } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

interface GlassStyleSliderProps {
  theme: MailThemeTokens;
  value: GlassStyleMode;
  onChange: (next: GlassStyleMode) => void;
}

const STOPS: ReadonlyArray<{ mode: GlassStyleMode; label: string; desc: string }> = [
  { mode: 'solid', label: 'Solid', desc: 'Crisp opaque surfaces · Best contrast & battery' },
  { mode: 'blur', label: 'Blur', desc: 'Classic Android frosted blur · Balanced' },
  { mode: 'liquid', label: 'Liquid Glass', desc: 'iOS 27 optical lensing & refraction' },
];

const PILL_W = 152;
const PILL_H = 46;
const PILL_R = 23;
const PREVIEW_H = 124;

const THUMB_W_REST = 36;
const THUMB_H_REST = 22;
const THUMB_W_DRAG = 50;
const THUMB_H_DRAG = 30;
const APPLE_EASE = Easing.bezier(0.22, 1, 0.36, 1);
const PILL_RETURN_SPRING = { damping: 24, stiffness: 250, mass: 0.85 } as const;

function modeToIndex(m: GlassStyleMode): number {
  if (m === 'solid') return 0;
  if (m === 'blur') return 1;
  return 2;
}

function indexToMode(idx: number): GlassStyleMode {
  if (idx <= 0) return 'solid';
  if (idx === 1) return 'blur';
  return 'liquid';
}

/**
 * Dynamic Split-Reactive Draggable `Drag Me` Preview Pill + iOS 27 Liquid Glass 3-Stop Slider:
 * - Drag `Drag Me` anywhere inside the Dark/Light split preview box; release to glide smoothly back to center.
 * - Real-time per-pixel Dark/Light split: whatever portion sits over Dark renders Dark-mode glass + white text,
 *   and whatever portion sits over Light renders Light-mode glass + dark text (even mid-letter across the seam!).
 */
export const GlassStyleSlider: React.FC<GlassStyleSliderProps> = React.memo(
  ({ theme, value, onChange }) => {
    const isDark = theme.mode === 'dark';
    const currentIdx = modeToIndex(value);

    // --- Preview Box & Draggable Split-Reactive `Drag Me` Pill State ---
    const boxWidthSV = useSharedValue(320);
    const boxHeightSV = useSharedValue(PREVIEW_H);
    const pillTx = useSharedValue(0);
    const pillTy = useSharedValue(0);
    const pillLifted = useSharedValue(0);

    const [trackingGlass, setTrackingGlass] = useState(false);
    const trackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const beginGlassTracking = useCallback(() => {
      if (trackTimerRef.current) {
        clearTimeout(trackTimerRef.current);
        trackTimerRef.current = null;
      }
      setTrackingGlass(true);
      void Haptics.selectionAsync();
    }, []);

    const endGlassTrackingDelayed = useCallback(() => {
      if (trackTimerRef.current) clearTimeout(trackTimerRef.current);
      // Keep live native backdrop refraction active while pill springs back home!
      trackTimerRef.current = setTimeout(() => {
        trackTimerRef.current = null;
        setTrackingGlass(false);
      }, 420);
    }, []);

    useEffect(
      () => () => {
        if (trackTimerRef.current) clearTimeout(trackTimerRef.current);
      },
      []
    );

    const handlePreviewLayout = (ev: LayoutChangeEvent) => {
      const { width, height } = ev.nativeEvent.layout;
      if (width > 80) boxWidthSV.value = width;
      if (height > 60) boxHeightSV.value = height;
    };

    const pillDragGesture = useMemo(
      () =>
        Gesture.Pan()
          .minDistance(1)
          .shouldCancelWhenOutside(false)
          .onBegin(() => {
            pillLifted.value = withTiming(1, { duration: 130, easing: APPLE_EASE });
            runOnJS(beginGlassTracking)();
          })
          .onUpdate((ev) => {
            const maxX = Math.max(16, (boxWidthSV.value - PILL_W) * 0.5 - 6);
            const maxY = Math.max(8, (boxHeightSV.value - PILL_H) * 0.5 - 6);
            // Smooth clamping inside preview bounds
            pillTx.value = Math.max(-maxX, Math.min(maxX, ev.translationX));
            pillTy.value = Math.max(-maxY, Math.min(maxY, ev.translationY));
          })
          .onEnd(() => {
            pillLifted.value = withTiming(0, { duration: 180, easing: APPLE_EASE });
            pillTx.value = withSpring(0, PILL_RETURN_SPRING);
            pillTy.value = withSpring(0, PILL_RETURN_SPRING);
            runOnJS(endGlassTrackingDelayed)();
          })
          .onFinalize(() => {
            pillLifted.value = withTiming(0, { duration: 180, easing: APPLE_EASE });
            pillTx.value = withSpring(0, PILL_RETURN_SPRING);
            pillTy.value = withSpring(0, PILL_RETURN_SPRING);
            runOnJS(endGlassTrackingDelayed)();
          }),
      [beginGlassTracking, boxHeightSV, boxWidthSV, endGlassTrackingDelayed, pillLifted, pillTx, pillTy]
    );

    // Outer pill translation + subtle lift scale while dragging
    const pillShellStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: pillTx.value },
        { translateY: pillTy.value },
        { scale: interpolate(pillLifted.value, [0, 1], [1, 1.045], Extrapolation.CLAMP) },
      ],
    }));

    // Exact Dark/Light seam inside pill coordinates: `splitLocalX = clamp(PILL_W / 2 - pillTx, 0, PILL_W)`
    const darkHalfClipStyle = useAnimatedStyle(() => {
      const splitX = Math.max(0, Math.min(PILL_W, PILL_W * 0.5 - pillTx.value));
      return {
        width: splitX,
      };
    });

    const lightHalfClipStyle = useAnimatedStyle(() => {
      const splitX = Math.max(0, Math.min(PILL_W, PILL_W * 0.5 - pillTx.value));
      return {
        left: splitX,
        width: PILL_W - splitX,
      };
    });

    const lightInnerCounterShiftStyle = useAnimatedStyle(() => {
      const splitX = Math.max(0, Math.min(PILL_W, PILL_W * 0.5 - pillTx.value));
      return {
        transform: [{ translateX: -splitX }],
      };
    });

    // --- 3-Stop Blue Slider State (kept exact!) ---
    const trackWidthSV = useSharedValue(230);
    const ratioSV = useSharedValue(currentIdx / 2);
    const dragStartRatioSV = useSharedValue(currentIdx / 2);
    const activeStopSV = useSharedValue(currentIdx);
    const draggingSV = useSharedValue(0);

    useEffect(() => {
      const idx = modeToIndex(value);
      activeStopSV.value = idx;
      ratioSV.value = withTiming(idx / 2, { duration: 220, easing: APPLE_EASE });
    }, [value, activeStopSV, ratioSV]);

    const commitStop = useCallback(
      (idx: number) => {
        const nextMode = indexToMode(idx);
        void Haptics.selectionAsync();
        onChange(nextMode);
      },
      [onChange]
    );

    const handleTrackLayout = (ev: LayoutChangeEvent) => {
      const w = ev.nativeEvent.layout.width;
      if (w > 40) {
        trackWidthSV.value = w;
      }
    };

    const panGesture = useMemo(
      () =>
        Gesture.Pan()
          .activeOffsetX([-4, 4])
          .failOffsetY([-14, 14])
          .onBegin(() => {
            draggingSV.value = withTiming(1, { duration: 140, easing: APPLE_EASE });
            dragStartRatioSV.value = ratioSV.value;
          })
          .onUpdate((ev) => {
            const usable = Math.max(1, trackWidthSV.value - THUMB_W_REST);
            const nextRatio = Math.max(0, Math.min(1, dragStartRatioSV.value + ev.translationX / usable));
            ratioSV.value = nextRatio;
            const nearest = Math.round(nextRatio * 2);
            if (nearest !== activeStopSV.value) {
              activeStopSV.value = nearest;
              runOnJS(commitStop)(nearest);
            }
          })
          .onEnd(() => {
            const nearest = Math.round(ratioSV.value * 2);
            activeStopSV.value = nearest;
            ratioSV.value = withTiming(nearest / 2, { duration: 200, easing: APPLE_EASE });
            draggingSV.value = withTiming(0, { duration: 200, easing: APPLE_EASE });
            runOnJS(commitStop)(nearest);
          })
          .onFinalize(() => {
            draggingSV.value = withTiming(0, { duration: 200, easing: APPLE_EASE });
          }),
      [activeStopSV, commitStop, dragStartRatioSV, draggingSV, ratioSV, trackWidthSV]
    );

    const fillStyle = useAnimatedStyle(() => {
      const usable = Math.max(1, trackWidthSV.value - THUMB_W_REST);
      return {
        width: THUMB_W_REST * 0.5 + ratioSV.value * usable,
      };
    });

    const thumbOuterStyle = useAnimatedStyle(() => {
      const usable = Math.max(1, trackWidthSV.value - THUMB_W_REST);
      const w = interpolate(draggingSV.value, [0, 1], [THUMB_W_REST, THUMB_W_DRAG]);
      const h = interpolate(draggingSV.value, [0, 1], [THUMB_H_REST, THUMB_H_DRAG]);
      const centerX = THUMB_W_REST * 0.5 + ratioSV.value * usable;
      return {
        width: w,
        height: h,
        borderRadius: h * 0.5,
        transform: [
          { translateX: centerX - w * 0.5 },
          { translateY: (36 - h) * 0.5 },
        ],
      };
    });

    const thumbGlassBodyStyle = useAnimatedStyle(() => ({
      borderRadius: interpolate(draggingSV.value, [0, 1], [THUMB_H_REST * 0.5, THUMB_H_DRAG * 0.5]),
      backgroundColor: interpolateColor(
        draggingSV.value,
        [0, 1],
        [
          isDark ? 'rgba(255, 255, 255, 0.96)' : '#FFFFFF',
          isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.14)',
        ]
      ),
      borderColor: interpolateColor(
        draggingSV.value,
        [0, 1],
        [
          isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(15, 23, 42, 0.10)',
          isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.24)',
        ]
      ),
    }));

    const thumbSpecularStyle = useAnimatedStyle(() => ({
      opacity: draggingSV.value,
    }));

    const activeMeta = STOPS[currentIdx] ?? STOPS[2]!;
    const darkOptics = getPillGlassOptics(true, false, '', value);
    const lightOptics = getPillGlassOptics(false, false, '', value);
    const useNativeLayer = HAS_NATIVE_GLASS && value !== 'solid';

    return (
      <View style={styles.wrap}>
        {/* Split Dark / Light Preview Box with Draggable Dynamic Split-Reactive `Drag Me` Pill */}
        <View
          onLayout={handlePreviewLayout}
          style={[
            styles.previewBox,
            { borderColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)' },
          ]}
        >
          <LiquidGlassBackdrop
            groupId="glass_style_preview"
            style={StyleSheet.absoluteFill}
          >
            <View style={styles.splitCanvas}>
              {/* Left Half: Dark Canvas (Image 1 crisp look, rich text across full width) */}
              <View style={styles.halfDark}>
                <Text numberOfLines={1} style={styles.darkSampleBold}>Inbox · 9:41 AM</Text>
                <Text numberOfLines={1} style={styles.darkSampleSub}>Welcome to My Mail</Text>
                <Text numberOfLines={1} style={styles.darkSampleBlue}>Liquid Refraction</Text>
              </View>
              {/* Right Half: Light Canvas (Image 1 crisp look, rich text across full width) */}
              <View style={styles.halfLight}>
                <Text numberOfLines={1} style={styles.lightSampleBold}>All Mail · New</Text>
                <Text numberOfLines={1} style={styles.lightSampleSub}>Crystal Optics UI</Text>
                <Text numberOfLines={1} style={styles.lightSampleBlue}>iOS 27 Preview</Text>
              </View>
            </View>
          </LiquidGlassBackdrop>

          {/* Draggable Dynamic `Drag Me` Pill — splits Dark/Light Glass & Text per-pixel at the seam! */}
          <GestureDetector gesture={pillDragGesture}>
            <Animated.View
              style={[
                styles.dragPillShadowOuter,
                {
                  boxShadow:
                    '0px 10px 26px -2px rgba(0, 0, 0, 0.34), 0px 3px 10px -1px rgba(0, 0, 0, 0.18)',
                } as any,
                pillShellStyle,
              ]}
            >
              <View style={styles.dragPillClipShell}>
                {/* DARK MODE SLICE (exactly `0 .. splitLocalX`) */}
                <Animated.View pointerEvents="none" style={[styles.halfClipLayer, { left: 0 }, darkHalfClipStyle]}>
                  <View
                    style={[
                      styles.fullPillSurface,
                      {
                        backgroundColor: useNativeLayer
                          ? 'transparent'
                          : value === 'solid'
                            ? '#1C1C1E'
                            : 'rgba(22, 26, 36, 0.80)',
                      },
                    ]}
                  >
                    {useNativeLayer && (
                      <NativeGlassAny
                        groupId="glass_style_preview"
                        isDark={true}
                        cornerRadius={PILL_R}
                        blurRadius={darkOptics.blurRadius}
                        refraction={darkOptics.refraction}
                        chromatic={darkOptics.chromatic}
                        edgeReflection={darkOptics.edgeReflection}
                        vibrancy={darkOptics.vibrancy}
                        frost={darkOptics.frost}
                        tintColor={darkOptics.tintColor}
                        tintAlpha={darkOptics.tintAlpha}
                        interactive={false}
                        liveTrack={trackingGlass}
                        adaptiveContrast={false}
                        style={StyleSheet.absoluteFill}
                      />
                    )}
                    {/* Dark Mode Specular Rim */}
                    <View
                      style={[
                        styles.pillRimOverlay,
                        {
                          borderColor:
                            value === 'liquid'
                              ? 'rgba(255, 255, 255, 0.28)'
                              : 'rgba(255, 255, 255, 0.14)',
                          borderTopColor:
                            value === 'liquid'
                              ? 'rgba(255, 255, 255, 0.44)'
                              : 'rgba(255, 255, 255, 0.20)',
                        },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.dragMeLabel,
                        { color: '#FFFFFF', fontFamily: SF_FONT.semibold },
                      ]}
                    >
                      Drag Me
                    </Text>
                  </View>
                </Animated.View>

                {/* LIGHT MODE SLICE (exactly `splitLocalX .. PILL_W`, counter-shifted to align pixel-for-pixel!) */}
                <Animated.View pointerEvents="none" style={[styles.halfClipLayer, lightHalfClipStyle]}>
                  <Animated.View
                    style={[
                      styles.fullPillSurface,
                      {
                        backgroundColor: useNativeLayer
                          ? 'transparent'
                          : value === 'solid'
                            ? '#FFFFFF'
                            : 'rgba(246, 248, 252, 0.78)',
                      },
                      lightInnerCounterShiftStyle,
                    ]}
                  >
                    {useNativeLayer && (
                      <NativeGlassAny
                        groupId="glass_style_preview"
                        isDark={false}
                        cornerRadius={PILL_R}
                        blurRadius={lightOptics.blurRadius}
                        refraction={lightOptics.refraction}
                        chromatic={lightOptics.chromatic}
                        edgeReflection={lightOptics.edgeReflection}
                        vibrancy={lightOptics.vibrancy}
                        frost={lightOptics.frost}
                        tintColor={lightOptics.tintColor}
                        tintAlpha={lightOptics.tintAlpha}
                        interactive={false}
                        liveTrack={trackingGlass}
                        adaptiveContrast={false}
                        style={StyleSheet.absoluteFill}
                      />
                    )}
                    {/* Light Mode Specular Rim */}
                    <View
                      style={[
                        styles.pillRimOverlay,
                        {
                          borderColor:
                            value === 'liquid'
                              ? 'rgba(15, 23, 42, 0.15)'
                              : 'rgba(15, 23, 42, 0.12)',
                          borderTopColor:
                            value === 'liquid'
                              ? 'rgba(255, 255, 255, 0.96)'
                              : 'rgba(255, 255, 255, 0.85)',
                        },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.dragMeLabel,
                        { color: '#111827', fontFamily: SF_FONT.semibold },
                      ]}
                    >
                      Drag Me
                    </Text>
                  </Animated.View>
                </Animated.View>
              </View>
            </Animated.View>
          </GestureDetector>
        </View>

        {/* iOS 27 Interactive Liquid Glass Blue Slider Row (Untouched!) */}
        <View style={styles.sliderRow}>
          <Pressable hitSlop={10} onPress={() => commitStop(0)} style={styles.endIconBtn}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Rect x={3.5} y={4.5} width={11.5} height={11.5} rx={3} fill={currentIdx === 0 ? theme.accentBlue : theme.textSecondary} opacity={0.45} />
              <Rect x={8.5} y={8.5} width={11.5} height={11.5} rx={3} fill={currentIdx === 0 ? theme.accentBlue : theme.textSecondary} />
            </Svg>
          </Pressable>

          <View style={styles.trackColumn}>
            <GestureDetector gesture={panGesture}>
              <View style={styles.sliderZone} onLayout={handleTrackLayout}>
                <View
                  style={[
                    styles.trackRail,
                    { backgroundColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(60,60,67,0.16)' },
                  ]}
                >
                  <Animated.View
                    style={[styles.trackFill, { backgroundColor: theme.accentBlue }, fillStyle]}
                  />
                </View>

                <View style={styles.stopTapOverlay} pointerEvents="box-none">
                  {STOPS.map((stop, idx) => (
                    <Pressable
                      key={stop.mode}
                      hitSlop={10}
                      onPress={() => commitStop(idx)}
                      style={styles.stopTapZone}
                    />
                  ))}
                </View>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.thumbShadowWrap,
                    {
                      boxShadow: isDark
                        ? '0px 4px 12px rgba(0,0,0,0.52), 0px 1px 3px rgba(0,0,0,0.32)'
                        : '0px 4px 12px rgba(15,23,42,0.18), 0px 1px 3px rgba(15,23,42,0.10)',
                    } as any,
                    thumbOuterStyle,
                  ]}
                >
                  <Animated.View style={[styles.thumbLensCore, thumbGlassBodyStyle]}>
                    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, thumbSpecularStyle]}>
                      <LinearGradient
                        colors={
                          isDark
                            ? ['rgba(255,255,255,0.68)', 'rgba(255,255,255,0.02)', 'rgba(255,255,255,0.02)', 'rgba(255,255,255,0.52)']
                            : ['rgba(255,255,255,0.95)', 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.88)']
                        }
                        locations={[0, 0.28, 0.72, 1]}
                        start={{ x: 0.5, y: 0 }}
                        end={{ x: 0.5, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                    </Animated.View>
                  </Animated.View>
                </Animated.View>
              </View>
            </GestureDetector>

            <View style={styles.microDotsRow} pointerEvents="none">
              {STOPS.map((stop, idx) => (
                <View
                  key={stop.mode}
                  style={[
                    styles.microDot,
                    {
                      backgroundColor:
                        idx === currentIdx
                          ? theme.accentBlue
                          : isDark
                            ? 'rgba(255,255,255,0.28)'
                            : 'rgba(60,60,67,0.24)',
                    },
                  ]}
                />
              ))}
            </View>
          </View>

          <Pressable hitSlop={10} onPress={() => commitStop(2)} style={styles.endIconBtn}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Rect x={3.5} y={4.5} width={11.5} height={11.5} rx={3} stroke={currentIdx === 2 ? theme.accentBlue : theme.textSecondary} strokeWidth={1.7} fill="none" />
              <Rect x={8.5} y={8.5} width={11.5} height={11.5} rx={3} stroke={currentIdx === 2 ? theme.accentBlue : theme.textSecondary} strokeWidth={1.7} fill={theme.sheetCard} />
            </Svg>
          </Pressable>
        </View>

        <View style={styles.labelsRow}>
          {STOPS.map((stop, idx) => {
            const active = idx === currentIdx;
            return (
              <Pressable
                key={stop.mode}
                hitSlop={8}
                onPress={() => commitStop(idx)}
                style={[
                  styles.labelBtn,
                  idx === 0 && { alignItems: 'flex-start' },
                  idx === 1 && { alignItems: 'center' },
                  idx === 2 && { alignItems: 'flex-end' },
                ]}
              >
                <Text
                  style={[
                    styles.stopLabel,
                    {
                      color: active ? theme.accentBlue : theme.textSecondary,
                      fontFamily: active ? SF_FONT.semibold : SF_FONT.medium,
                    },
                  ]}
                >
                  {stop.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text
          style={[
            styles.descText,
            { color: theme.textSecondary, fontFamily: SF_FONT.regular },
          ]}
        >
          {activeMeta.desc}
        </Text>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  previewBox: {
    height: PREVIEW_H,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  splitCanvas: {
    flex: 1,
    flexDirection: 'row',
  },
  halfDark: {
    flex: 1,
    backgroundColor: '#080B12',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 6,
    overflow: 'hidden',
  },
  halfLight: {
    flex: 1,
    backgroundColor: '#F4F6FA',
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    gap: 6,
    overflow: 'hidden',
  },
  darkSampleBold: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  darkSampleSub: { fontSize: 12.5, color: 'rgba(235, 235, 245, 0.78)' },
  darkSampleBlue: { fontSize: 12.5, fontWeight: '600', color: '#38BDF8' },
  lightSampleBold: { fontSize: 13.5, fontWeight: '700', color: '#111827' },
  lightSampleSub: { fontSize: 12.5, color: 'rgba(17, 24, 39, 0.74)' },
  lightSampleBlue: { fontSize: 12.5, fontWeight: '600', color: '#007AFF' },
  dragPillShadowOuter: {
    width: PILL_W,
    height: PILL_H,
    borderRadius: PILL_R,
  },
  dragPillClipShell: {
    width: PILL_W,
    height: PILL_H,
    borderRadius: PILL_R,
    overflow: 'hidden',
    position: 'relative',
  },
  halfClipLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  fullPillSurface: {
    width: PILL_W,
    height: PILL_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillRimOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: PILL_R,
    borderWidth: 1.0,
  },
  dragMeLabel: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  endIconBtn: {
    width: 24,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackColumn: {
    flex: 1,
  },
  sliderZone: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  trackRail: {
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
  },
  trackFill: {
    height: 5,
    borderRadius: 2.5,
  },
  stopTapOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stopTapZone: {
    width: 44,
    height: 36,
  },
  thumbShadowWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  thumbLensCore: {
    flex: 1,
    borderWidth: 1.0,
    overflow: 'hidden',
  },
  microDotsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 1,
  },
  microDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  labelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 4,
  },
  labelBtn: {
    flex: 1,
  },
  stopLabel: {
    fontSize: 12.5,
  },
  descText: {
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
});
