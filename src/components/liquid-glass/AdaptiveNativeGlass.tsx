import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';

const HAS_NATIVE = isLiquidGlassNativeAvailable();
const RawNativeGlass = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

export interface AdaptiveNativeGlassProps {
  groupId?: string;
  isDark?: boolean;
  cornerRadius?: number;
  surfaceMode?: number;
  blurRadius?: number;
  refraction?: number;
  chromatic?: number;
  edgeReflection?: number;
  vibrancy?: number;
  frost?: number;
  causticStrength?: number;
  rimMirrorStrength?: number;
  lightDirX?: number;
  lightDirY?: number;
  tintColor?: string;
  tintAlpha?: number;
  liveTrack?: boolean;
  style?: StyleProp<ViewStyle>;
  [key: string]: unknown;
}

export const AdaptiveNativeGlass: React.FC<AdaptiveNativeGlassProps> = ({
  isDark = true,
  cornerRadius = 20,
  surfaceMode = 0,
  blurRadius = 10,
  refraction = 0.4,
  chromatic = 0.12,
  edgeReflection = 0.3,
  vibrancy = 1.2,
  frost = 0.3,
  causticStrength = 0.08,
  rimMirrorStrength = 0.14,
  tintColor,
  style,
  ...rest
}) => {
  const mode = useGlassStyleMode();

  if (!HAS_NATIVE || mode === 'solid') {
    const isSolidHex =
      typeof tintColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(tintColor.trim());
    const solidBg = isSolidHex
      ? tintColor
      : isDark
        ? '#1C1C1E'
        : '#F2F2F7';
    return (
      <View
        pointerEvents="none"
        collapsable={false}
        style={[
          style,
          {
            backgroundColor: solidBg,
            borderRadius: cornerRadius,
          },
        ]}
      />
    );
  }

  if (mode === 'blur') {
    return (
      <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, style]}>
        <RawNativeGlass
          {...rest}
          isDark={isDark}
          cornerRadius={cornerRadius}
          surfaceMode={1}
          blurRadius={Math.max(10, blurRadius)}
          refraction={0}
          chromatic={0}
          edgeReflection={0.12}
          vibrancy={1.1}
          frost={Math.max(0.28, frost)}
          causticStrength={0}
          rimMirrorStrength={0}
          tintColor={tintColor}
          style={[StyleSheet.absoluteFill, { borderRadius: cornerRadius }]}
        />
      </View>
    );
  }

  return (
    <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, style]}>
      <RawNativeGlass
        {...rest}
        isDark={isDark}
        cornerRadius={cornerRadius}
        surfaceMode={surfaceMode}
        blurRadius={blurRadius}
        refraction={refraction}
        chromatic={chromatic}
        edgeReflection={edgeReflection}
        vibrancy={vibrancy}
        frost={frost}
        causticStrength={causticStrength}
        rimMirrorStrength={rimMirrorStrength}
        tintColor={tintColor}
        style={[StyleSheet.absoluteFill, { borderRadius: cornerRadius }]}
      />
    </View>
  );
};

export default AdaptiveNativeGlass;
