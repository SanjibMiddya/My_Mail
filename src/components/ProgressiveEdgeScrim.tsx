import { useGlassStyleMode } from '../theme/glassPreset';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  isLiquidGlassNativeAvailable,
  isLiquidGlassV5Available,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import type { MailThemeTokens } from '../theme/tokens';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const HAS_NATIVE_EDGE_FADE = isLiquidGlassV5Available();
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

// Legacy fallback feather (only used if running on an older APK with engineVersion < 5)
const LEGACY_FEATHER_BANDS: ReadonlyArray<{ frac: number; blur: number; op: number }> = [
  { frac: 0.72, blur: 5.0, op: 0.14 },
  { frac: 0.46, blur: 12.0, op: 0.30 },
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

/**
 * True Apple iOS 26 Continuous Progressive Edge Blur:
 * - On engineVersion >= 5 (Pass 37 APK): 1 single GPU pass using per-pixel AGSL `edgeFade`
 *   cubic S-curve (0 straight line, 0 grey box, 3x faster!).
 * - On older APKs (engineVersion < 5): falls back safely to soft 2-band feather + gradient
 *   so it NEVER draws an opaque sharp-edged rectangle.
 */
export const ProgressiveEdgeScrim: React.FC<Props> = React.memo(
  ({ theme, edge, height, grouped = false, surfaceColor, bottomOffset = 0, groupId }) => {
    const glassStyleMode = useGlassStyleMode();
    const isDark = theme.mode === 'dark';
    const resolvedHex = surfaceColor ?? (grouped ? theme.canvasGrouped : theme.canvas);
    const fallbackRgb = isDark ? '0,0,0' : grouped ? '242,242,247' : '255,255,255';
    const rgb = hexToRgbTriplet(resolvedHex, fallbackRgb);
    const showNativeBlur = HAS_NATIVE_GLASS && Boolean(groupId) && glassStyleMode !== 'solid';
    const useSinglePassEdgeFade = showNativeBlur && HAS_NATIVE_EDGE_FADE;

    const colors: [string, string, string, string, string, string, string, string] =
      edge === 'top'
        ? showNativeBlur
          ? isDark
            ? [
                `rgba(${rgb}, 0.98)`,
                `rgba(${rgb}, 0.94)`,
                `rgba(${rgb}, 0.86)`,
                `rgba(${rgb}, 0.72)`,
                `rgba(${rgb}, 0.50)`,
                `rgba(${rgb}, 0.26)`,
                `rgba(${rgb}, 0.08)`,
                `rgba(${rgb}, 0.0)`,
              ]
            : [
                `rgba(${rgb}, 0.96)`,
                `rgba(${rgb}, 0.90)`,
                `rgba(${rgb}, 0.80)`,
                `rgba(${rgb}, 0.64)`,
                `rgba(${rgb}, 0.42)`,
                `rgba(${rgb}, 0.20)`,
                `rgba(${rgb}, 0.06)`,
                `rgba(${rgb}, 0.0)`,
              ]
          : [
              `rgba(${rgb}, 1.0)`,
              `rgba(${rgb}, 0.92)`,
              `rgba(${rgb}, 0.78)`,
              `rgba(${rgb}, 0.58)`,
              `rgba(${rgb}, 0.36)`,
              `rgba(${rgb}, 0.16)`,
              `rgba(${rgb}, 0.04)`,
              `rgba(${rgb}, 0.0)`,
            ]
        : showNativeBlur
          ? isDark
            ? [
                `rgba(${rgb}, 0.0)`,
                `rgba(${rgb}, 0.015)`,
                `rgba(${rgb}, 0.07)`,
                `rgba(${rgb}, 0.18)`,
                `rgba(${rgb}, 0.36)`,
                `rgba(${rgb}, 0.56)`,
                `rgba(${rgb}, 0.76)`,
                `rgba(${rgb}, 0.90)`,
              ]
            : [
                `rgba(${rgb}, 0.0)`,
                `rgba(${rgb}, 0.01)`,
                `rgba(${rgb}, 0.06)`,
                `rgba(${rgb}, 0.16)`,
                `rgba(${rgb}, 0.32)`,
                `rgba(${rgb}, 0.52)`,
                `rgba(${rgb}, 0.72)`,
                `rgba(${rgb}, 0.88)`,
              ]
          : [
              `rgba(${rgb}, 0.0)`,
              `rgba(${rgb}, 0.04)`,
              `rgba(${rgb}, 0.14)`,
              `rgba(${rgb}, 0.30)`,
              `rgba(${rgb}, 0.50)`,
              `rgba(${rgb}, 0.72)`,
              `rgba(${rgb}, 0.88)`,
              `rgba(${rgb}, 0.98)`,
            ];

    const locations: [number, number, number, number, number, number, number, number] =
      edge === 'top'
        ? [0, 0.14, 0.28, 0.44, 0.60, 0.76, 0.90, 1]
        : [0, 0.10, 0.24, 0.40, 0.56, 0.72, 0.86, 1];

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
        {useSinglePassEdgeFade ? (
          <NativeGlassAny
            groupId={groupId}
            isDark={isDark}
            cornerRadius={0}
            blurRadius={5.0}
            refraction={0}
            chromatic={0}
            edgeReflection={0}
            vibrancy={1.0}
            frost={0}
            tintColor={counterTintHex}
            tintAlpha={0}
            edgeFade={edge === 'top' ? 1.0 : 2.0}
            interactive={false}
            liveTrack={false}
            adaptiveContrast={false}
            style={StyleSheet.absoluteFill}
          />
        ) : showNativeBlur ? (
          LEGACY_FEATHER_BANDS.map((band, idx) => (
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
                tintAlpha={isDark ? 0.28 : 0}
                interactive={false}
                liveTrack={false}
                adaptiveContrast={false}
                style={styles.oversizedBlur}
              />
            </View>
          ))
        ) : null}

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
    top: -20,
    bottom: -20,
    left: -20,
    right: -20,
  },
  topEdge: { top: 0 },
  bottomEdge: { bottom: 0 },
});
