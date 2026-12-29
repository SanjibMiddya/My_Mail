import React, { useMemo } from 'react';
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

interface ParsedColor {
  hex: string;
  alpha: number;
  chroma: number;
}

function parseColorInput(input?: string): ParsedColor | null {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim();
  if (!s || s === 'transparent') return null;

  const rgbaMatch = s.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbaMatch[1])));
    const g = Math.max(0, Math.min(255, Number(rgbaMatch[2])));
    const b = Math.max(0, Math.min(255, Number(rgbaMatch[3])));
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbaMatch[4]))) : 1;
    const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    return { hex, alpha: a, chroma };
  }

  const hex6 = s.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const raw = hex6[1]!;
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    return { hex: `#${raw}`, alpha: 1, chroma };
  }

  const hex8 = s.match(/^#([0-9a-f]{8})$/i);
  if (hex8) {
    const raw = hex8[1]!;
    const a = parseInt(raw.slice(0, 2), 16) / 255;
    const r = parseInt(raw.slice(2, 4), 16);
    const g = parseInt(raw.slice(4, 6), 16);
    const b = parseInt(raw.slice(6, 8), 16);
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    return { hex: `#${raw.slice(2)}`, alpha: a, chroma };
  }

  return null;
}

/**
 * Calibrated native AGSL glass surface that:
 *  1) Obeys global `Settings -> Glass Style` (`solid` | `blur` | `liquid`),
 *  2) Normalizes any hex/rgba tintColor into clean `#RRGGBB` + `tintAlpha`,
 *  3) Applies Flagship Option C optical refraction & crystal rim constants,
 *  4) Guarantees 100% Fabric touch pass-through via `<View pointerEvents="none" collapsable={false}>`.
 */
export const AdaptiveNativeGlass: React.FC<AdaptiveNativeGlassProps> = ({
  isDark = true,
  cornerRadius = 20,
  surfaceMode = 2,
  blurRadius,
  refraction,
  chromatic,
  edgeReflection,
  vibrancy,
  frost,
  causticStrength,
  rimMirrorStrength,
  tintColor,
  tintAlpha,
  liveTrack,
  style,
  ...rest
}) => {
  const mode = useGlassStyleMode();
  const parsed = useMemo(() => parseColorInput(tintColor), [tintColor]);
  const isTintedJewel = Boolean(parsed && parsed.chroma > 0.22 && (tintAlpha ?? parsed.alpha) > 0.45);

  if (!HAS_NATIVE || mode === 'solid') {
    const solidBg = isTintedJewel && parsed
      ? parsed.hex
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
    const blurTintHex = isTintedJewel && parsed
      ? parsed.hex
      : isDark
        ? '#161820'
        : '#F6F7FA';
    const blurAlpha = isTintedJewel ? 0.84 : isDark ? 0.56 : 0.48;
    return (
      <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, style]}>
        <RawNativeGlass
          {...rest}
          isDark={isDark}
          cornerRadius={cornerRadius}
          surfaceMode={1}
          blurRadius={12}
          refraction={0}
          chromatic={0}
          edgeReflection={0.04}
          vibrancy={1.12}
          frost={isTintedJewel ? 0.04 : isDark ? 0.16 : 0.22}
          causticStrength={0}
          rimMirrorStrength={0}
          tintColor={blurTintHex}
          tintAlpha={blurAlpha}
          liveTrack={Boolean(liveTrack)}
          style={[StyleSheet.absoluteFill, { borderRadius: cornerRadius }]}
        />
      </View>
    );
  }

  // Flagship Liquid Glass Option C calibration per surfaceMode:
  // 3 = Crystal Clear Lens (Switch knob, Slider thumb, TabBar lens, Slide thumb, Clear card)
  // 0 = Pure Liquid Glass (Clear buttons, ButtonGroup, Badges)
  // 2 = Hybrid Glass (Crisp frost + bright directional rim)
  // 1 = Frosted Glass (Dialogs, Popovers, Menus, Frosted cards)
  let calBlur: number;
  let calRefract: number;
  let calChroma: number;
  let calReflect: number;
  let calVibrancy: number;
  let calFrost: number;
  let calCaustic: number;
  let calMirror: number;
  let calHex: string;
  let calAlpha: number;
  let calMode = surfaceMode;

  if (isTintedJewel && parsed) {
    calMode = 0;
    calBlur = 3.2;
    calRefract = 1.42;
    calChroma = 0.056;
    calReflect = 0.11;
    calVibrancy = 1.28;
    calFrost = 0.0;
    calCaustic = 0.13;
    calMirror = 0.20;
    calHex = parsed.hex;
    calAlpha = tintAlpha ?? Math.min(0.86, Math.max(0.76, parsed.alpha));
  } else if (surfaceMode >= 3) {
    // 1:1 full-resolution razor-sharp magnifying glass lens!
    calBlur = 0.0;
    calRefract = isDark ? 1.66 : 1.84;
    calChroma = 0.076;
    calReflect = 0.14;
    calVibrancy = isDark ? 1.30 : 1.36;
    calFrost = 0.0;
    calCaustic = 0.16;
    calMirror = 0.28;
    calHex = isDark ? '#111622' : '#FFFFFF';
    calAlpha = 0.0;
  } else if (surfaceMode === 1) {
    // Frosted surface (Dialog, Popover, Menu, Frosted Card)
    calBlur = 11.0;
    calRefract = isDark ? 1.28 : 1.48;
    calChroma = 0.048;
    calReflect = 0.095;
    calVibrancy = 1.22;
    calFrost = isDark ? 0.14 : 0.20;
    calCaustic = 0.09;
    calMirror = 0.16;
    calHex = isDark ? '#121622' : '#FFFFFF';
    calAlpha = isDark ? 0.50 : 0.44;
  } else if (surfaceMode === 0) {
    // Pure Liquid Glass (clear refraction with crisp optical rim)
    calBlur = isDark ? 2.6 : 1.8;
    calRefract = isDark ? 1.54 : 1.78;
    calChroma = 0.064;
    calReflect = 0.11;
    calVibrancy = isDark ? 1.28 : 1.36;
    calFrost = isDark ? 0.02 : 0.0;
    calCaustic = 0.14;
    calMirror = 0.24;
    calHex = isDark ? '#101522' : '#64748B';
    calAlpha = isDark ? 0.30 : 0.055;
  } else {
    // Default Hybrid Glass (balanced readability + unmistakable crystal rim bending)
    calBlur = isDark ? 4.0 : 3.0;
    calRefract = isDark ? 1.44 : 1.68;
    calChroma = 0.058;
    calReflect = 0.105;
    calVibrancy = isDark ? 1.26 : 1.34;
    calFrost = isDark ? 0.05 : 0.03;
    calCaustic = 0.12;
    calMirror = 0.22;
    calHex = isDark ? '#111622' : '#64748B';
    calAlpha = isDark ? 0.38 : 0.075;
  }

  // Respect explicit high-refraction overrides if caller deliberately tuned them
  const finalRefract = refraction !== undefined && refraction >= 1.0 ? refraction : calRefract;
  const finalBlur = blurRadius !== undefined && blurRadius === 0 ? 0 : calBlur;
  const finalTrack = liveTrack ?? surfaceMode >= 3;

  return (
    <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, style]}>
      <RawNativeGlass
        {...rest}
        isDark={isDark}
        cornerRadius={cornerRadius}
        surfaceMode={calMode}
        blurRadius={finalBlur}
        refraction={finalRefract}
        chromatic={chromatic !== undefined && chromatic <= 0.12 ? chromatic : calChroma}
        edgeReflection={edgeReflection !== undefined && edgeReflection <= 0.18 ? edgeReflection : calReflect}
        vibrancy={vibrancy !== undefined && vibrancy >= 1.15 ? vibrancy : calVibrancy}
        frost={frost !== undefined && frost <= 0.25 ? frost : calFrost}
        causticStrength={causticStrength ?? calCaustic}
        rimMirrorStrength={rimMirrorStrength ?? calMirror}
        tintColor={calHex}
        tintAlpha={calAlpha}
        liveTrack={finalTrack}
        style={[StyleSheet.absoluteFill, { borderRadius: cornerRadius }]}
      />
    </View>
  );
};

export default AdaptiveNativeGlass;
