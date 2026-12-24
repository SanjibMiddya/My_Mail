import React, { useId, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGrad, Rect as SvgRect, Stop } from 'react-native-svg';
import {
  ContrastChangeEvent,
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { SheetGlowPressable } from './WhiteGlowPill';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

/**
 * Pure Apple iOS 26/27 Liquid Glass Shell (Calibrated 1:1 with ChatHeader's GlassSurface.tsx):
 * - Layer 0 (zIndex: 0, clipped): Native GPU <LiquidGlassSurface> at crystal-clear optical lensing
 *   (`blurRadius=5.0`, `refraction=2.10`, `chromatic=0.085`, `edgeReflection=0.09`,
 *   `vibrancy=1.32/1.24`, `frost=0.02/0.08`, `tintAlpha=0`) — ZERO muddy/grey wash!
 * - Layer 1 (zIndex: 1, clipped): Ultra-thin Apple diagonal Fresnel specular rim (no opaque grey fill!)
 * - Layer 2 (zIndex: 2, overflow visible): Unclipped children + luminous behind-icon/text white tap glow
 */
export const PureLiquidGlassShell: React.FC<{
  width?: number;
  height?: number;
  borderRadius: number;
  isDark: boolean;
  groupId: string;
  liveTrack?: boolean;
  adaptiveContrast?: boolean;
  overrideLightBg?: boolean;
  onContrastChange?: (isLightBg: boolean, luma: number) => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = React.memo(({
  width,
  height,
  borderRadius,
  isDark,
  groupId,
  liveTrack = true,
  adaptiveContrast = true,
  overrideLightBg,
  onContrastChange,
  style,
  children,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [size, setSize] = useState({ w: width || 0, h: height || 0 });
  const [sampledLightBg, setSampledLightBg] = useState(!isDark);

  const isLightBg = overrideLightBg !== undefined ? overrideLightBg : sampledLightBg;
  const enableNativeSample = adaptiveContrast && overrideLightBg === undefined;

  const handleContrast = (ev: ContrastChangeEvent) => {
    const light = Boolean(ev?.nativeEvent?.isLight);
    const luma = Number(ev?.nativeEvent?.luma ?? (light ? 0.85 : 0.15));
    setSampledLightBg((prev) => (prev === light ? prev : light));
    onContrastChange?.(light, luma);
  };

  const bw = size.w;
  const bh = size.h;
  const r = Math.min(borderRadius, bw > 0 ? bw / 2 : borderRadius, bh > 0 ? bh / 2 : borderRadius);
  const effectiveDarkGlass = !isLightBg;
  const fillGradId = `plgFill_${uid}`;
  const rimGradId = `plgRim_${uid}`;

  return (
    <View
      onLayout={(e) => {
        const nw = Math.round(e.nativeEvent.layout.width);
        const nh = Math.round(e.nativeEvent.layout.height);
        if (nw > 4 && nh > 4 && (nw !== size.w || nh !== size.h)) {
          setSize({ w: nw, h: nh });
        }
      }}
      style={[
        {
          width,
          height,
          borderRadius: r,
          overflow: 'visible',
          position: 'relative',
          backgroundColor: HAS_NATIVE_GLASS
            ? 'transparent'
            : (effectiveDarkGlass ? 'rgba(22, 26, 34, 0.56)' : 'rgba(255, 255, 255, 0.72)'),
          boxShadow: effectiveDarkGlass
            ? '0px 12px 28px -2px rgba(0, 0, 0, 0.84), 0px 4px 12px -1px rgba(0, 0, 0, 0.64)'
            : '0px 10px 24px -2px rgba(15, 23, 42, 0.22), 0px 3px 10px -1px rgba(15, 23, 42, 0.12)',
        } as any,
        style,
      ]}
    >
      {/* Layer 0: Crystal-Clear Native GPU LiquidGlassSurface (Exact ChatHeader GlassSurface recipe!) */}
      {HAS_NATIVE_GLASS ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: 'hidden', zIndex: 0 }]}>
          <LiquidGlassSurface
            pointerEvents="none"
            groupId={groupId}
            isDark={effectiveDarkGlass}
            cornerRadius={r}
            blurRadius={5.0}
            refraction={2.10}
            chromatic={0.085}
            edgeReflection={0.09}
            vibrancy={effectiveDarkGlass ? 1.32 : 1.24}
            frost={effectiveDarkGlass ? 0.02 : 0.08}
            tintColor=""
            tintAlpha={0}
            liveTrack={liveTrack}
            adaptiveContrast={enableNativeSample}
            onContrastChange={enableNativeSample ? handleContrast : undefined}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}

      {/* Layer 1: Ultra-crisp Apple Continuous Diagonal Fresnel Specular Rim (crystal-clear center!) */}
      {bw > 4 && bh > 4 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: 'hidden', zIndex: 1 }]}>
          <Svg width={bw} height={bh} style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgGrad id={fillGradId} x1="0.06" y1="0.0" x2="0.94" y2="1.0">
                <Stop offset="0.00" stopColor="#FFFFFF" stopOpacity={effectiveDarkGlass ? 0.14 : 0.34} />
                <Stop offset="0.38" stopColor="#FFFFFF" stopOpacity={effectiveDarkGlass ? 0.02 : 0.08} />
                <Stop offset="0.76" stopColor="#FFFFFF" stopOpacity={0} />
                <Stop offset="1.00" stopColor="#FFFFFF" stopOpacity={effectiveDarkGlass ? 0.08 : 0.22} />
              </SvgGrad>
              <SvgGrad id={rimGradId} x1="0.0" y1="0.0" x2="1.0" y2="1.0">
                <Stop offset="0.00" stopColor="#FFFFFF" stopOpacity={effectiveDarkGlass ? 0.68 : 0.96} />
                <Stop offset="0.28" stopColor="#FFFFFF" stopOpacity={effectiveDarkGlass ? 0.22 : 0.42} />
                <Stop offset="0.52" stopColor={effectiveDarkGlass ? '#FFFFFF' : '#94A3B8'} stopOpacity={effectiveDarkGlass ? 0.08 : 0.22} />
                <Stop offset="0.78" stopColor="#FFFFFF" stopOpacity={effectiveDarkGlass ? 0.20 : 0.46} />
                <Stop offset="1.00" stopColor={effectiveDarkGlass ? '#FFFFFF' : '#64748B'} stopOpacity={effectiveDarkGlass ? 0.52 : 0.55} />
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
              x={0.6}
              y={0.6}
              width={Math.max(1, bw - 1.2)}
              height={Math.max(1, bh - 1.2)}
              rx={Math.max(0, r - 0.6)}
              ry={Math.max(0, r - 0.6)}
              fill="none"
              stroke={`url(#${rimGradId})`}
              strokeWidth={1.15}
            />
          </Svg>
        </View>
      ) : null}

      {/* Layer 2: Unclipped Content Layer */}
      <View style={styles.contentLayer} pointerEvents="box-none">
        {children}
      </View>
    </View>
  );
});

/**
 * Circular Pure Liquid Glass Button with:
 * - Instant deterministic `overrideLightBg` OR real-time `adaptiveContrast`
 * - Behind-icon luminous white tap glow (`SheetGlowPressable`)
 */
export const PureLiquidGlassCircleButton: React.FC<{
  size?: number;
  isDark: boolean;
  groupId: string;
  liveTrack?: boolean;
  adaptiveContrast?: boolean;
  overrideLightBg?: boolean;
  onPress: () => void;
  renderIcon: (iconColor: string, isLightBg: boolean) => React.ReactNode;
}> = React.memo(({
  size = 42,
  isDark,
  groupId,
  liveTrack = true,
  adaptiveContrast = true,
  overrideLightBg,
  onPress,
  renderIcon,
}) => {
  const [sampledLightBg, setSampledLightBg] = useState(!isDark);
  const isLightBg = overrideLightBg !== undefined ? overrideLightBg : sampledLightBg;
  const iconColor = (adaptiveContrast || overrideLightBg !== undefined)
    ? (isLightBg ? '#111B21' : '#FFFFFF')
    : (isDark ? '#FFFFFF' : '#111B21');

  return (
    <PureLiquidGlassShell
      width={size}
      height={size}
      borderRadius={size / 2}
      isDark={isDark}
      groupId={groupId}
      liveTrack={liveTrack}
      adaptiveContrast={adaptiveContrast}
      overrideLightBg={overrideLightBg}
      onContrastChange={(light) => setSampledLightBg(light)}
    >
      <SheetGlowPressable
        onPress={onPress}
        borderRadius={size / 2}
        isDark={!isLightBg}
        style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      >
        <View style={{ zIndex: 2 }}>{renderIcon(iconColor, isLightBg)}</View>
      </SheetGlowPressable>
    </PureLiquidGlassShell>
  );
});

/**
 * True Multi-Stage GPU Progressive Dark Blur Header Backdrop:
 * 5 overlapping native GPU blur bands (22 -> 1.8) + soft dark atmospheric gradient dissolve.
 */
export const ProgressiveTopBlurHeader: React.FC<{
  groupId: string;
  height: number;
  isDark: boolean;
}> = React.memo(({ groupId, height, isDark }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const bands = [
    { frac: 0.44, blur: 22, op: 0.96 },
    { frac: 0.60, blur: 15, op: 0.80 },
    { frac: 0.74, blur: 9.5, op: 0.56 },
    { frac: 0.88, blur: 4.8, op: 0.32 },
    { frac: 1.00, blur: 1.8, op: 0.14 },
  ];

  return (
    <View pointerEvents="none" style={[styles.progWrap, { height }]}>
      {HAS_NATIVE_GLASS &&
        bands.map((b, idx) => (
          <View
            key={idx}
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: Math.round(height * b.frac),
              opacity: b.op,
              overflow: 'hidden',
            }}
          >
            <LiquidGlassSurface
              pointerEvents="none"
              groupId={groupId}
              isDark={isDark}
              cornerRadius={0}
              blurRadius={b.blur}
              refraction={0}
              chromatic={0}
              edgeReflection={0}
              vibrancy={1.0}
              frost={0}
              tintColor=""
              tintAlpha={0}
              liveTrack
              style={StyleSheet.absoluteFill}
            />
          </View>
        ))}

      <Svg width="100%" height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGrad id={`ptb_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={isDark ? 0.72 : 0.46} />
            <Stop offset="0.42" stopColor="#000000" stopOpacity={isDark ? 0.40 : 0.22} />
            <Stop offset="0.74" stopColor="#000000" stopOpacity={isDark ? 0.14 : 0.06} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </SvgGrad>
        </Defs>
        <SvgRect x="0" y="0" width="100%" height="100%" fill={`url(#ptb_${uid})`} />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  contentLayer: {
    flex: 1,
    zIndex: 2,
    overflow: 'visible',
  },
  progWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 18,
    overflow: 'hidden',
  },
});
