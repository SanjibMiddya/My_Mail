import React from 'react';
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

export interface GlassCardProps {
  children?: React.ReactNode;
  material?: 'clear' | 'tinted';
  surface?: GlassSurface | 'clear';
  tintAmount?: 'clear' | 'default' | 'tinted' | number;
  tintColor?: string;
  tint?: number;
  blur?: number;
  live?: boolean;
  borderRadius?: number;
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

const AMOUNT_MAP = { clear: 0, default: 0.5, tinted: 1 } as const;

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  material = 'clear',
  surface: ownSurface,
  tintAmount = 'default',
  tintColor,
  tint,
  blur: ownBlur,
  live = false,
  borderRadius = 28,
  groupId = 'mail_settings',
  isDark = true,
  style,
  contentStyle,
}) => {
  const around = useGlassSurface(
    ownSurface === 'clear' ? undefined : ownSurface,
    tint === undefined && ownBlur === undefined ? 'frosted' : 'liquid'
  );
  const surface: GlassSurface | 'clear' = ownSurface === 'clear' ? 'clear' : around;
  const amount = typeof tintAmount === 'number' ? tintAmount : AMOUNT_MAP[tintAmount];

  const fallbackBg =
    material === 'tinted'
      ? tintColor ?? '#0EA5E9'
      : tintColor ??
        (isDark
          ? `rgba(40,40,44,${(0.45 + amount * 0.25).toFixed(2)})`
          : `rgba(255,255,255,${(0.65 + amount * 0.22).toFixed(2)})`);

  const hairlineColor =
    material === 'tinted'
      ? 'rgba(255,255,255,0.34)'
      : isDark
        ? 'rgba(255,255,255,0.28)'
        : 'rgba(255,255,255,0.78)';

  return (
    <View style={[styles.clipWrap, { borderRadius, backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fallbackBg }, style]}>
      {HAS_NATIVE_GLASS ? (
        <AdaptiveNativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={borderRadius}
          surfaceMode={material === 'tinted' ? 0 : surfaceModeToNativeInt(surface)}
          blurRadius={ownBlur}
          liveTrack={live}
          tintColor={tintColor}
          tintAlpha={material === 'tinted' ? 0.84 : undefined}
          style={[StyleSheet.absoluteFill, { borderRadius }]}
        />
      ) : (
        <LinearGradient
          pointerEvents="none"
          colors={
            material === 'tinted'
              ? ['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.02)', 'rgba(0,0,0,0.14)']
              : isDark
                ? ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.02)', 'rgba(255,255,255,0.06)']
                : ['rgba(255,255,255,0.88)', 'rgba(255,255,255,0.42)', 'rgba(255,255,255,0.65)']
          }
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}

      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius,
            borderWidth: StyleSheet.hairlineWidth * 1.5,
            borderColor: hairlineColor,
          },
        ]}
      />

      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  clipWrap: {
    overflow: 'hidden',
    position: 'relative',
  },
  content: {
    padding: 18,
  },
});

export default GlassCard;
