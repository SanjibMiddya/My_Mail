import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import type { MailThemeTokens } from '../theme/tokens';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

function hexToRgbTriplet(hex: string, fallback: string): string {
  const clean = (hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `${r},${g},${b}`;
}

// Optical progressive blur bands (outer uses 5.5dp pillBlurNode, inner uses 12dp cardBlurNode).
const LIGHT_FEATHER_BANDS: ReadonlyArray<{ frac: number; blur: number; op: number }> = [
  { frac: 0.78, blur: 5.5, op: 0.28 },
  { frac: 0.44, blur: 12.0, op: 0.48 },
];
const DARK_FEATHER_BANDS: ReadonlyArray<{ frac: number; blur: number; op: number }> = [
  { frac: 0.72, blur: 5.5, op: 0.16 },
  { frac: 0.40, blur: 12.0, op: 0.30 },
];

interface Props {
  theme: MailThemeTokens;
  edge: 'top' | 'bottom';
  height: number;
  grouped?: boolean;
  surfaceColor?: string;
  bottomOffset?: number;
  groupId?: string;
}

export const ProgressiveEdgeScrim: React.FC<Props> = React.memo(
  ({ theme, edge, height, grouped = false, surfaceColor, bottomOffset = 0, groupId }) => {
    const isDark = theme.mode === 'dark';
    const resolvedHex = surfaceColor ?? (grouped ? theme.canvasGrouped : theme.canvas);
    const fallbackRgb = isDark ? '0,0,0' : grouped ? '242,242,247' : '255,255,255';
    const rgb = hexToRgbTriplet(resolvedHex, fallbackRgb);
    // Elevated dark 3D card sheets (`#1C1C1E`) use pure color-matched gradient so the top
    // edge NEVER gets a grey sheen band mismatched against the rest of the sheet!
    const isElevatedDarkSheet = isDark && resolvedHex.trim().toLowerCase() !== '#000000';
    const showNativeBlur = HAS_NATIVE_GLASS && Boolean(groupId) && !isElevatedDarkSheet;
    const featherBands = isDark ? DARK_FEATHER_BANDS : LIGHT_FEATHER_BANDS;

    const colors: [string, string, string, string, string, string, string, string] =
      edge === 'top'
        ? showNativeBlur
          ? [
              `rgba(${rgb}, 0.99)`,
              `rgba(${rgb}, 0.97)`,
              `rgba(${rgb}, 0.92)`,
              `rgba(${rgb}, 0.78)`,
              `rgba(${rgb}, 0.56)`,
              `rgba(${rgb}, 0.30)`,
              `rgba(${rgb}, 0.10)`,
              `rgba(${rgb}, 0.0)`,
            ]
          : [
              `rgba(${rgb}, 1.0)`,
              `rgba(${rgb}, 0.96)`,
              `rgba(${rgb}, 0.86)`,
              `rgba(${rgb}, 0.68)`,
              `rgba(${rgb}, 0.44)`,
              `rgba(${rgb}, 0.22)`,
              `rgba(${rgb}, 0.06)`,
              `rgba(${rgb}, 0.0)`,
            ]
        : [
            `rgba(${rgb}, 0.0)`,
            `rgba(${rgb}, 0.035)`,
            `rgba(${rgb}, 0.12)`,
            `rgba(${rgb}, 0.26)`,
            `rgba(${rgb}, 0.46)`,
            `rgba(${rgb}, 0.68)`,
            `rgba(${rgb}, 0.86)`,
            `rgba(${rgb}, 0.96)`,
          ];

    const locations: [number, number, number, number, number, number, number, number] =
      edge === 'top'
        ? [0, 0.16, 0.32, 0.48, 0.64, 0.78, 0.90, 1]
        : [0, 0.10, 0.22, 0.36, 0.52, 0.68, 0.84, 1];

    const counterTintHex = resolvedHex.startsWith('#')
      ? resolvedHex
      : isDark
        ? '#000000'
        : '#FFFFFF';

    return (
      <View
        pointerEvents="none"
        style={[
          styles.container,
          edge === 'top' ? styles.topEdge : { bottom: bottomOffset },
          { height },
        ]}
      >
        {showNativeBlur &&
          featherBands.map((band, idx) => (
            <View
              key={idx}
              style={[
                styles.blurClipWrap,
                edge === 'top' ? styles.topEdge : styles.bottomEdge,
                { height: Math.round(height * band.frac), opacity: band.op },
              ]}
            >
              <NativeGlassAny
                groupId={groupId}
                isDark={isDark}
                cornerRadius={0}
                blurRadius={band.blur}
                refraction={0}
                chromatic={0}
                edgeReflection={0}
                vibrancy={1.0}
                frost={0}
                tintColor={counterTintHex}
                tintAlpha={isDark ? 0.32 : 0.06}
                interactive={false}
                liveTrack={false}
                adaptiveContrast={false}
                style={styles.oversizedBlur}
              />
            </View>
          ))}

        <LinearGradient
          colors={colors}
          locations={locations}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  blurClipWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  oversizedBlur: {
    position: 'absolute',
    top: -24,
    bottom: -24,
    left: -24,
    right: -24,
  },
  topEdge: { top: 0 },
  bottomEdge: { bottom: 0 },
});

