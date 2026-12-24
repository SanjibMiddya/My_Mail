import React, { useCallback, useId, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGrad, Rect as SvgRect, Stop } from 'react-native-svg';
import { isLiquidGlassNativeAvailable, LiquidGlassSurface } from '../../modules/liquid-glass';

const PRESS_SPRING = { damping: 18, stiffness: 360, mass: 0.65 } as const;
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

/**
 * Active Segmented Tab Slider (`Media | Docs | Links`) — Frame-0 Guaranteed Glowing White Pill!
 * Uses native RN hardware `boxShadow` (outer white bloom + continuous inner edge depth) instead of
 * a Skia TextureView Canvas so it NEVER blanks out alongside other Skia canvases on Android!
 */
export const WhiteGlowPill: React.FC<{
  width: number;
  height: number;
  borderRadius?: number;
  intensity?: number;
}> = React.memo(({ width, height, borderRadius, intensity = 1 }) => {
  if (width < 4 || height < 4) return null;
  const r = borderRadius !== undefined ? Math.min(borderRadius, width / 2, height / 2) : Math.min(width, height) / 2;
  const outerA = Math.min(0.55, 0.36 * intensity).toFixed(2);
  const innerA1 = Math.min(0.60, 0.38 * intensity).toFixed(2);
  const innerA2 = Math.min(0.35, 0.18 * intensity).toFixed(2);

  return (
    <View
      pointerEvents="none"
      style={[
        {
          width,
          height,
          borderRadius: r,
          backgroundColor: '#FBFBFD',
          boxShadow: `0px 0px 14px 2px rgba(255, 255, 255, ${outerA}), inset 0px 0px 10px 1px rgba(8, 10, 16, ${innerA1}), inset 0px 1px 4px 0px rgba(8, 10, 16, ${innerA2})`,
        } as any,
      ]}
    />
  );
});

/**
 * Behind-Icon Inner + Outer Luminous White Glow (matches Partner Sheet Media/Docs/Links tab glow!):
 * 100% synchronous RN hardware `boxShadow` — NEVER blanks out, ALWAYS sits behind icons & text!
 */
const SheetTapGlow: React.FC<{
  width: number;
  height: number;
  borderRadius: number;
  isDark?: boolean;
}> = React.memo(({ width, height, borderRadius, isDark = true }) => {
  if (width < 4 || height < 4) return null;
  const r = Math.min(borderRadius, width / 2, height / 2);

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: r,
          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.50)',
          borderWidth: 1.15,
          borderColor: isDark ? 'rgba(255, 255, 255, 0.62)' : 'rgba(15, 23, 42, 0.22)',
          boxShadow: isDark
            ? '0px 0px 16px 3px rgba(255, 255, 255, 0.36), inset 0px 0px 12px 2px rgba(255, 255, 255, 0.72)'
            : '0px 0px 14px 2px rgba(15, 23, 42, 0.14), inset 0px 0px 10px 2px rgba(255, 255, 255, 0.92)',
        } as any,
      ]}
    />
  );
});

export interface SheetGlowPressableProps {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number;
  borderRadius?: number;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Tap-only Behind-Content Inner + Outer White Glow wrapper for interactive rows/options inside iOS sheets.
 */
export const SheetGlowPressable: React.FC<SheetGlowPressableProps> = React.memo(({
  onPress,
  onLongPress,
  disabled = false,
  hitSlop,
  borderRadius = 16,
  isDark = true,
  style,
  children,
}) => {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [glowMounted, setGlowMounted] = useState(false);
  const glowOp = useSharedValue(0);
  const pressScale = useSharedValue(1);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const nw = Math.round(width);
    const nh = Math.round(height);
    if (nw > 4 && nh > 4 && (nw !== size.w || nh !== size.h)) {
      setSize({ w: nw, h: nh });
    }
  }, [size.w, size.h]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    setGlowMounted(true);
    glowOp.value = withTiming(1, { duration: 80 });
    pressScale.value = withSpring(0.96, PRESS_SPRING);
  }, [disabled, glowOp, pressScale]);

  const handlePressOut = useCallback(() => {
    glowOp.value = withTiming(0, { duration: 220 });
    pressScale.value = withSpring(1, PRESS_SPRING);
  }, [glowOp, pressScale]);

  const wrapAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const glowAnimStyle = useAnimatedStyle(() => ({
    opacity: glowOp.value,
  }));

  return (
    <Animated.View style={[wrapAnimStyle, { overflow: 'visible' }]}>
      <Pressable
        disabled={disabled}
        hitSlop={hitSlop}
        onLayout={onLayout}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[style, { overflow: 'visible' }]}
      >
        {glowMounted && size.w > 4 && size.h > 4 ? (
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { zIndex: 0, overflow: 'visible' }, glowAnimStyle]}
          >
            <SheetTapGlow width={size.w} height={size.h} borderRadius={borderRadius} isDark={isDark} />
          </Animated.View>
        ) : null}

        {children}
      </Pressable>
    </Animated.View>
  );
});

export interface IosSheetGlassButtonProps {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number;
  width?: number;
  height?: number;
  borderRadius?: number;
  isDark?: boolean;
  /** Dedicated `LiquidGlassBackdrop` groupId for this sheet (ZERO chat bleed, 100% TRUE native Liquid Glass!) */
  groupId?: string;
  liveTrack?: boolean;
  tintColor?: string;
  tintAlpha?: number;
  /** Optional custom rim accent color (e.g. Emerald `#25D366` for ORIG pill) */
  accentRimColor?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Pure Apple iOS 26/27 Liquid Glass Button (v23):
 * - Layer 0 (`zIndex: 0`): Native GPU `<LiquidGlassSurface>` at crystal-clear Apple glass params
 * - Layer 1 (`zIndex: 1`): Synchronous SVG continuous diagonal Fresnel specular rim + crystal optical sheen
 *   (auto-adapts cleanly for BOTH dark obsidian AND pure white light-backdrop posters — ZERO muddy grey!)
 * - Layer 2 (`zIndex: 2`): Behind-icon luminous INNER + OUTER white tap glow (`SheetTapGlow`)
 * - Layer 3 (`zIndex: 3`): Crisp colorful icons & labels ALWAYS cleanly centered on top!
 */
export const IosSheetGlassButton: React.FC<IosSheetGlassButtonProps> = React.memo(({
  onPress,
  onLongPress,
  disabled = false,
  hitSlop,
  width,
  height,
  borderRadius = 18,
  isDark = true,
  groupId,
  liveTrack = false,
  tintColor = '',
  tintAlpha = 0,
  accentRimColor,
  style,
  children,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [size, setSize] = useState({ w: width || 0, h: height || 0 });
  const [glowMounted, setGlowMounted] = useState(false);
  const glowOp = useSharedValue(0);
  const pressScale = useSharedValue(1);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: mw, height: mh } = e.nativeEvent.layout;
    const nw = Math.round(mw);
    const nh = Math.round(mh);
    if (nw > 4 && nh > 4 && (nw !== size.w || nh !== size.h)) {
      setSize({ w: nw, h: nh });
    }
  }, [size.w, size.h]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    setGlowMounted(true);
    glowOp.value = withTiming(1, { duration: 75 });
    pressScale.value = withSpring(0.94, PRESS_SPRING);
  }, [disabled, glowOp, pressScale]);

  const handlePressOut = useCallback(() => {
    glowOp.value = withTiming(0, { duration: 220 });
    pressScale.value = withSpring(1, PRESS_SPRING);
  }, [glowOp, pressScale]);

  const wrapAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const glowAnimStyle = useAnimatedStyle(() => ({
    opacity: glowOp.value,
  }));

  const bw = size.w;
  const bh = size.h;
  const r = bw > 0 && bh > 0 ? Math.min(borderRadius, bw / 2, bh / 2) : borderRadius;
  const useNativeGlass = Boolean(HAS_NATIVE_GLASS && groupId);
  const rimCol = accentRimColor || (isDark ? '#FFFFFF' : '#94A3B8');

  const hostShadowStyle: any = {
    borderRadius: r,
    backgroundColor: 'transparent',
    boxShadow: isDark
      ? '0px 10px 26px -3px rgba(0, 0, 0, 0.78), 0px 3px 10px -1px rgba(0, 0, 0, 0.56)'
      : '0px 6px 18px -2px rgba(15, 23, 42, 0.16), 0px 2px 6px -1px rgba(15, 23, 42, 0.09)',
  };

  const fillGradId = `ocsLgFill_${uid}`;
  const rimGradId = `ocsLgRim_${uid}`;

  return (
    <Animated.View style={[wrapAnimStyle, { overflow: 'visible' }]}>
      <Pressable
        disabled={disabled}
        hitSlop={hitSlop}
        onLayout={onLayout}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.glassBtnBase,
          width ? { width } : null,
          height ? { height } : null,
          hostShadowStyle,
          style,
          { overflow: 'visible' },
        ]}
      >
        {/* LAYER 0 (zIndex: 0): Crystal-Clear Native GPU LiquidGlassSurface */}
        {useNativeGlass ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: 'hidden', zIndex: 0 }]}>
            <LiquidGlassSurface
              pointerEvents="none"
              groupId={groupId}
              isDark={isDark}
              cornerRadius={r}
              blurRadius={7.2}
              refraction={1.06}
              chromatic={0.048}
              edgeReflection={0.08}
              vibrancy={isDark ? 1.28 : 1.16}
              frost={isDark ? 0.08 : 0.10}
              tintColor={tintColor}
              tintAlpha={tintAlpha}
              liveTrack={liveTrack}
              interactive={false}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        {/* LAYER 1 (zIndex: 1): Continuous Apple iOS 27 Diagonal Fresnel Specular Glass Rim + Crystal Optical Fill */}
        {bw > 4 && bh > 4 ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1, overflow: 'hidden', borderRadius: r }]}>
            <Svg width={bw} height={bh} style={StyleSheet.absoluteFill}>
              <Defs>
                <SvgGrad id={fillGradId} x1="0.08" y1="0.0" x2="0.92" y2="1.0">
                  <Stop offset="0.00" stopColor="#FFFFFF" stopOpacity={isDark ? (useNativeGlass ? 0.11 : 0.16) : (useNativeGlass ? 0.56 : 0.88)} />
                  <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity={isDark ? (useNativeGlass ? 0.025 : 0.06) : (useNativeGlass ? 0.24 : 0.62)} />
                  <Stop offset="0.74" stopColor={isDark ? '#000000' : '#E2E8F0'} stopOpacity={isDark ? (useNativeGlass ? 0.04 : 0.12) : (useNativeGlass ? 0.18 : 0.42)} />
                  <Stop offset="1.00" stopColor="#FFFFFF" stopOpacity={isDark ? (useNativeGlass ? 0.06 : 0.10) : (useNativeGlass ? 0.44 : 0.78)} />
                </SvgGrad>

                <SvgGrad id={rimGradId} x1="0.0" y1="0.0" x2="1.0" y2="1.0">
                  <Stop offset="0.00" stopColor={isDark ? rimCol : '#FFFFFF'} stopOpacity={accentRimColor ? 0.92 : (isDark ? 0.54 : 0.98)} />
                  <Stop offset="0.28" stopColor={rimCol} stopOpacity={accentRimColor ? 0.46 : (isDark ? 0.16 : 0.34)} />
                  <Stop offset="0.52" stopColor={rimCol} stopOpacity={accentRimColor ? 0.24 : (isDark ? 0.05 : 0.16)} />
                  <Stop offset="0.78" stopColor={rimCol} stopOpacity={accentRimColor ? 0.42 : (isDark ? 0.14 : 0.32)} />
                  <Stop offset="1.00" stopColor={isDark ? rimCol : '#64748B'} stopOpacity={accentRimColor ? 0.80 : (isDark ? 0.38 : 0.46)} />
                </SvgGrad>
              </Defs>

              <SvgRect
                x={0.5}
                y={0.5}
                width={Math.max(1, bw - 1)}
                height={Math.max(1, bh - 1)}
                rx={Math.max(0, r - 0.5)}
                ry={Math.max(0, r - 0.5)}
                fill={`url(#${fillGradId})`}
              />

              <SvgRect
                x={0.65}
                y={0.65}
                width={Math.max(1, bw - 1.3)}
                height={Math.max(1, bh - 1.3)}
                rx={Math.max(0, r - 0.65)}
                ry={Math.max(0, r - 0.65)}
                fill="none"
                stroke={`url(#${rimGradId})`}
                strokeWidth={accentRimColor ? 1.3 : 1.1}
              />
            </Svg>
          </View>
        ) : null}

        {/* LAYER 2 (zIndex: 2, STRICTLY BEHIND ICONS): Luminous Inner + Outer White Glow on Tap! */}
        {glowMounted && bw > 4 && bh > 4 ? (
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { zIndex: 2, overflow: 'visible' }, glowAnimStyle]}
          >
            <SheetTapGlow width={bw} height={bh} borderRadius={r} isDark={isDark} />
          </Animated.View>
        ) : null}

        {/* LAYER 3 (zIndex: 3, ALWAYS ON TOP): Crisp Colorful Icon / Label! */}
        <View pointerEvents="box-none" style={styles.iconLayer}>
          {children}
        </View>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  glassBtnBase: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLayer: {
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
