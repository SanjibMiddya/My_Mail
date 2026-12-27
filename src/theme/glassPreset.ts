export type GlassPillPreset = 'A' | 'B' | 'C';

/**
 * Active Liquid Glass Pill Preset:
 * - 'A' = Option A: Clear Optical Liquid Glass (`blurRadius = 0`, high refraction)
 * - 'B' = Option B: Deep Frosted Glass Pill (`blurRadius = 12`, heavy `cardBlurNode`)
 * - 'C' = Option C: Balanced 3D Liquid Hybrid (Deep Obsidian Dark + Crystal Translucent Light + Rich Sapphire Blue)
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
        blurRadius: 3.6,
        refraction: 1.30,
        chromatic: 0.045,
        edgeReflection: 0.055,
        vibrancy: isDark ? 1.26 : 1.24,
        frost: 0.0,
        tintColor: resolvedTintHex,
        tintAlpha: isDark ? 0.86 : 0.88,
      };
    }
    return {
      blurRadius: isDark ? 4.2 : 4.0,
      refraction: isDark ? 1.28 : 1.42,
      chromatic: isDark ? 0.048 : 0.048,
      edgeReflection: isDark ? 0.038 : 0.055,
      vibrancy: isDark ? 1.22 : 1.24,
      // Light Mode: clean luminous crystal glass over #FFFFFF (no dark mud, no opaque white slab!)
      frost: isDark ? 0.04 : 0.02,
      tintColor: isDark ? '#06080D' : '#EDF2FA',
      tintAlpha: isDark ? 0.52 : 0.14,
    };
  }

  if (ACTIVE_GLASS_PRESET === 'B') {
    if (isTinted) {
      return {
        blurRadius: 12.0,
        refraction: 1.35,
        chromatic: 0.04,
        edgeReflection: 0.08,
        vibrancy: isDark ? 1.2 : 1.18,
        frost: 0.02,
        tintColor: resolvedTintHex,
        tintAlpha: 0.86,
      };
    }
    return {
      blurRadius: 12.0,
      refraction: 1.4,
      chromatic: 0.04,
      edgeReflection: 0.07,
      vibrancy: isDark ? 1.16 : 1.18,
      frost: isDark ? 0.05 : 0.14,
      tintColor: isDark ? '#08090D' : '#FFFFFF',
      tintAlpha: isDark ? 0.52 : 0.30,
    };
  }

  if (isTinted) {
    return {
      blurRadius: 0,
      refraction: 1.75,
      chromatic: 0.055,
      edgeReflection: 0.1,
      vibrancy: isDark ? 1.24 : 1.22,
      frost: 0.0,
      tintColor: resolvedTintHex,
      tintAlpha: 0.86,
    };
  }
  return {
    blurRadius: 0,
    refraction: 2.0,
    chromatic: 0.075,
    edgeReflection: 0.09,
    vibrancy: isDark ? 1.22 : 1.22,
    frost: isDark ? 0.05 : 0.06,
    tintColor: isDark ? '#06070B' : '#FFFFFF',
    tintAlpha: isDark ? 0.54 : 0.18,
  };
}

export function getGlassSearchInk(isDark: boolean): string {
  return isDark ? 'rgba(255, 255, 255, 0.86)' : 'rgba(0, 0, 0, 0.78)';
}

export function getMenuGlassOptics(isDark: boolean): PillGlassOptics {
  if (ACTIVE_GLASS_PRESET === 'A') {
    return {
      blurRadius: isDark ? 11.0 : 11.5,
      refraction: isDark ? 1.22 : 1.28,
      chromatic: isDark ? 0.048 : 0.045,
      edgeReflection: isDark ? 0.05 : 0.055,
      vibrancy: isDark ? 1.2 : 1.18,
      frost: isDark ? 0.08 : 0.22,
      tintColor: isDark ? '#0A0B0F' : '#FFFFFF',
      tintAlpha: isDark ? 0.54 : 0.30,
    };
  }
  if (ACTIVE_GLASS_PRESET === 'B') {
    return {
      blurRadius: 12.0,
      refraction: isDark ? 0.72 : 1.05,
      chromatic: isDark ? 0.025 : 0.036,
      edgeReflection: isDark ? 0.045 : 0.052,
      vibrancy: isDark ? 1.16 : 1.16,
      frost: isDark ? 0.12 : 0.28,
      tintColor: isDark ? '#0C0D12' : '#FFFFFF',
      tintAlpha: isDark ? 0.56 : 0.38,
    };
  }
  // Option C Menu:
  // Dark Mode  -> Deep Obsidian 3D Liquid Glass (preserved untouched!)
  // Light Mode -> True 24dp frosted `cardBlurNode` (`blurRadius: 11.5`, `frost: 0.24`, `tintAlpha: 0.34`)
  //               NO opaque white overlay! Underlying colors softly glow through while text stays razor-sharp!
  return {
    blurRadius: isDark ? 11.0 : 11.5,
    refraction: isDark ? 1.04 : 1.40,
    chromatic: isDark ? 0.042 : 0.052,
    edgeReflection: isDark ? 0.045 : 0.062,
    vibrancy: isDark ? 1.2 : 1.28,
    // Light Mode menus: low frost + light cool crystal tint so colors & blur visibly shine through!
    frost: isDark ? 0.08 : 0.05,
    tintColor: isDark ? '#0A0B0F' : '#F2F6FC',
    tintAlpha: isDark ? 0.56 : 0.14,
  };
}
