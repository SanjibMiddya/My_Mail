export type GlassPillPreset = 'A' | 'B' | 'C';

/**
 * Active Liquid Glass Pill Preset (instant Fast-Refresh toggle via Termux commands):
 * - 'A' = Option A: Clear Optical Liquid Glass (`blurRadius = 0`, high refraction)
 * - 'B' = Option B: Deep Frosted Glass Pill (`blurRadius = 12`, heavy `cardBlurNode`)
 * - 'C' = Option C: Balanced Liquid Hybrid (Deep Obsidian Dark + Crystal Refractive Light!)
 */
export const ACTIVE_GLASS_PRESET: GlassPillPreset = 'C';

export interface PillGlassOptics {
  blurRadius: number;
  refraction: number;
  chromatic: number;
  edgeReflection: number;
  vibrancy: number;
  frost: number;
  tintColor: string;
  tintAlpha: number;
}

export function getPillGlassOptics(
  isDark: boolean,
  isTinted: boolean,
  resolvedTintHex: string
): PillGlassOptics {
  if (ACTIVE_GLASS_PRESET === 'C') {
    if (isTinted) {
      return {
        blurRadius: 3.5,
        refraction: 1.16,
        chromatic: 0.04,
        edgeReflection: 0.035,
        vibrancy: isDark ? 1.22 : 1.18,
        frost: 0.04,
        tintColor: resolvedTintHex,
        tintAlpha: 0.74,
      };
    }
    return {
      blurRadius: isDark ? 4.0 : 3.2,
      refraction: isDark ? 1.18 : 1.30,
      chromatic: isDark ? 0.044 : 0.052,
      edgeReflection: isDark ? 0.025 : 0.045,
      vibrancy: isDark ? 1.18 : 1.22,
      frost: isDark ? 0.02 : 0.03,
      tintColor: isDark ? '#040508' : '#FFFFFF',
      tintAlpha: isDark ? 0.56 : 0.12,
    };
  }

  if (ACTIVE_GLASS_PRESET === 'B') {
    if (isTinted) {
      return {
        blurRadius: 12.0,
        refraction: 1.35,
        chromatic: 0.04,
        edgeReflection: 0.08,
        vibrancy: isDark ? 1.2 : 1.16,
        frost: 0.06,
        tintColor: resolvedTintHex,
        tintAlpha: 0.72,
      };
    }
    return {
      blurRadius: 12.0,
      refraction: 1.4,
      chromatic: 0.04,
      edgeReflection: 0.07,
      vibrancy: isDark ? 1.16 : 1.14,
      frost: isDark ? 0.05 : 0.14,
      tintColor: isDark ? '#08090D' : '#FFFFFF',
      tintAlpha: isDark ? 0.52 : 0.24,
    };
  }

  if (isTinted) {
    return {
      blurRadius: 0,
      refraction: 1.75,
      chromatic: 0.055,
      edgeReflection: 0.1,
      vibrancy: isDark ? 1.24 : 1.18,
      frost: 0.05,
      tintColor: resolvedTintHex,
      tintAlpha: 0.72,
    };
  }
  return {
    blurRadius: 0,
    refraction: 2.0,
    chromatic: 0.075,
    edgeReflection: 0.09,
    vibrancy: isDark ? 1.22 : 1.2,
    frost: isDark ? 0.06 : 0.08,
    tintColor: isDark ? '#06070B' : '#FFFFFF',
    tintAlpha: isDark ? 0.54 : 0.18,
  };
}

export function getGlassSearchInk(isDark: boolean): string {
  return isDark ? 'rgba(255, 255, 255, 0.86)' : 'rgba(0, 0, 0, 0.74)';
}

export function getMenuGlassOptics(isDark: boolean): PillGlassOptics {
  if (ACTIVE_GLASS_PRESET === 'A') {
    return {
      blurRadius: isDark ? 10.0 : 4.0,
      refraction: isDark ? 1.22 : 1.48,
      chromatic: isDark ? 0.048 : 0.064,
      edgeReflection: isDark ? 0.05 : 0.075,
      vibrancy: isDark ? 1.2 : 1.24,
      frost: isDark ? 0.08 : 0.03,
      tintColor: isDark ? '#0A0B0F' : '#FFFFFF',
      tintAlpha: isDark ? 0.54 : 0.12,
    };
  }
  if (ACTIVE_GLASS_PRESET === 'B') {
    return {
      blurRadius: 12.0,
      refraction: 0.72,
      chromatic: 0.025,
      edgeReflection: 0.045,
      vibrancy: isDark ? 1.16 : 1.16,
      frost: isDark ? 0.12 : 0.16,
      tintColor: isDark ? '#0C0D12' : '#FFFFFF',
      tintAlpha: isDark ? 0.56 : 0.28,
    };
  }
  // Option C Menu:
  // Dark Mode  -> Deep Obsidian Liquid Glass (`4740.png`)
  // Light Mode -> True Crystal Refractive iOS 26/27 Liquid Glass (ZERO solid white washout!)
  return {
    blurRadius: isDark ? 11.0 : 5.0,
    refraction: isDark ? 0.94 : 1.38,
    chromatic: isDark ? 0.038 : 0.056,
    edgeReflection: isDark ? 0.035 : 0.065,
    vibrancy: isDark ? 1.18 : 1.22,
    frost: isDark ? 0.08 : 0.04,
    tintColor: isDark ? '#0A0B0F' : '#FFFFFF',
    tintAlpha: isDark ? 0.52 : 0.15,
  };
}
