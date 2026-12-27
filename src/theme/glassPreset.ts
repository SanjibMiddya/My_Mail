export type GlassPillPreset = 'A' | 'B' | 'C';

/**
 * Active Liquid Glass Pill Preset:
 * - 'A' = Option A: Clear Optical Liquid Glass (`blurRadius = 0`, high refraction)
 * - 'B' = Option B: Deep Frosted Glass Pill (`blurRadius = 12`, heavy `cardBlurNode`)
 * - 'C' = Option C: Balanced 3D Liquid Glass (Deep Obsidian Dark + Luminous Pearly Crystal Light + Rich Sapphire Blue)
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
        refraction: 1.32,
        chromatic: 0.048,
        edgeReflection: 0.06,
        vibrancy: isDark ? 1.26 : 1.24,
        frost: 0.0,
        tintColor: resolvedTintHex,
        tintAlpha: isDark ? 0.86 : 0.88,
      };
    }
    return {
      blurRadius: isDark ? 4.2 : 4.0,
      refraction: isDark ? 1.28 : 1.44,
      chromatic: isDark ? 0.048 : 0.052,
      edgeReflection: isDark ? 0.038 : 0.068,
      vibrancy: isDark ? 1.22 : 1.22,
      // Light Mode uses airy pearly white `#F5F7FB` (NOT dark `#0F172A` mud!) so pills NEVER look greyish/kalche on white!
      frost: isDark ? 0.04 : 0.12,
      tintColor: isDark ? '#06080D' : '#F5F7FB',
      tintAlpha: isDark ? 0.54 : 0.36,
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
      tintColor: isDark ? '#08090D' : '#F5F7FB',
      tintAlpha: isDark ? 0.52 : 0.38,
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
    frost: isDark ? 0.05 : 0.08,
    tintColor: isDark ? '#06070B' : '#F5F7FB',
    tintAlpha: isDark ? 0.54 : 0.28,
  };
}

export function getGlassSearchInk(isDark: boolean): string {
  return isDark ? 'rgba(255, 255, 255, 0.86)' : 'rgba(0, 0, 0, 0.78)';
}

export function getMenuGlassOptics(isDark: boolean): PillGlassOptics {
  if (ACTIVE_GLASS_PRESET === 'A') {
    return {
      blurRadius: isDark ? 11.0 : 11.5,
      refraction: isDark ? 1.22 : 1.22,
      chromatic: isDark ? 0.048 : 0.046,
      edgeReflection: isDark ? 0.05 : 0.058,
      vibrancy: isDark ? 1.2 : 1.20,
      frost: isDark ? 0.08 : 0.12,
      tintColor: isDark ? '#0A0B0F' : '#F8FAFC',
      tintAlpha: isDark ? 0.54 : 0.28,
    };
  }
  if (ACTIVE_GLASS_PRESET === 'B') {
    return {
      blurRadius: 12.0,
      refraction: isDark ? 0.72 : 1.05,
      chromatic: isDark ? 0.025 : 0.036,
      edgeReflection: isDark ? 0.045 : 0.052,
      vibrancy: isDark ? 1.16 : 1.18,
      frost: isDark ? 0.12 : 0.16,
      tintColor: isDark ? '#0C0D12' : '#F8FAFC',
      tintAlpha: isDark ? 0.56 : 0.34,
    };
  }
  // Option C Menu:
  // Dark Mode  -> Deep Obsidian 3D Liquid Glass (preserved untouched!)
  // Light Mode -> `cardBlurNode` (`blurRadius: 11.5` = 0.25x heavy blur!) + airy `#F8FAFC`
  //               Paired with subtle pearly readability veil inside `LiquidMorphMenu` & `IosGlassPopover`
  //               so menu text stays 100% razor-sharp even directly over dark inbox text!
  return {
    blurRadius: isDark ? 11.0 : 11.5,
    refraction: isDark ? 1.04 : 1.18,
    chromatic: isDark ? 0.042 : 0.044,
    edgeReflection: isDark ? 0.045 : 0.058,
    vibrancy: isDark ? 1.2 : 1.20,
    frost: isDark ? 0.08 : 0.12,
    tintColor: isDark ? '#0A0B0F' : '#F8FAFC',
    tintAlpha: isDark ? 0.56 : 0.28,
  };
}
