import { useEffect, useState } from 'react';
import { getDatabase } from '../db/database';

export type GlassPillPreset = 'A' | 'B' | 'C';
export type GlassStyleMode = 'solid' | 'blur' | 'liquid';

export const ACTIVE_GLASS_PRESET: GlassPillPreset = 'C';

export const GLASS_STYLE_LABELS: Record<GlassStyleMode, string> = {
  solid: 'Solid',
  blur: 'Blur',
  liquid: 'Liquid Glass',
};

const SETTING_KEY_GLASS_STYLE = 'glass_style_mode_v1';

let activeGlassStyle: GlassStyleMode = 'liquid';
let glassHydrated = false;
const glassListeners = new Set<() => void>();

function notifyGlassListeners(): void {
  for (const cb of glassListeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber error
    }
  }
}

export function getGlassStyleMode(): GlassStyleMode {
  return activeGlassStyle;
}

export async function hydrateGlassStyleFromDb(): Promise<GlassStyleMode> {
  if (glassHydrated) return activeGlassStyle;
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?;',
      [SETTING_KEY_GLASS_STYLE]
    );
    if (row?.value === 'solid' || row?.value === 'blur' || row?.value === 'liquid') {
      activeGlassStyle = row.value;
    }
    glassHydrated = true;
    notifyGlassListeners();
  } catch {
    // Keep default liquid
  }
  return activeGlassStyle;
}

export async function setGlassStyleMode(next: GlassStyleMode): Promise<void> {
  const clean: GlassStyleMode =
    next === 'solid' || next === 'blur' ? next : 'liquid';
  if (activeGlassStyle === clean && glassHydrated) return;
  activeGlassStyle = clean;
  glassHydrated = true;
  notifyGlassListeners();
  try {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
      [SETTING_KEY_GLASS_STYLE, clean]
    );
  } catch {
    // Ignore DB write error
  }
}

export function useGlassStyleMode(): GlassStyleMode {
  const [mode, setMode] = useState<GlassStyleMode>(activeGlassStyle);

  useEffect(() => {
    setMode(activeGlassStyle);
    const cb = () => setMode(activeGlassStyle);
    glassListeners.add(cb);
    if (!glassHydrated) {
      void hydrateGlassStyleFromDb();
    }
    return () => {
      glassListeners.delete(cb);
    };
  }, []);

  return mode;
}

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
  resolvedTintHex: string,
  mode: GlassStyleMode = activeGlassStyle
): PillGlassOptics {
  // Stop 1: Solid (High-contrast opaque surface — zero blur, zero refraction)
  if (mode === 'solid') {
    if (isTinted) {
      return {
        blurRadius: 0,
        refraction: 0,
        chromatic: 0,
        edgeReflection: 0,
        vibrancy: 1.0,
        frost: 0,
        tintColor: resolvedTintHex,
        tintAlpha: 1.0,
      };
    }
    return {
      blurRadius: 0,
      refraction: 0,
      chromatic: 0,
      edgeReflection: 0,
      vibrancy: 1.0,
      frost: 0,
      tintColor: isDark ? '#1C1C1E' : '#F2F2F7',
      tintAlpha: 1.0,
    };
  }

  // Stop 2: Blur (Classic Android hardware frosted blur — smooth blur, zero lensing/refraction)
  if (mode === 'blur') {
    if (isTinted) {
      return {
        blurRadius: 12.0,
        refraction: 0,
        chromatic: 0,
        edgeReflection: 0,
        vibrancy: 1.12,
        frost: 0.04,
        tintColor: resolvedTintHex,
        tintAlpha: 0.86,
      };
    }
    return {
      blurRadius: 12.0,
      refraction: 0,
      chromatic: 0,
      edgeReflection: 0,
      vibrancy: 1.10,
      frost: isDark ? 0.14 : 0.22,
      tintColor: isDark ? '#14161D' : '#F6F7FA',
      tintAlpha: isDark ? 0.56 : 0.44,
    };
  }

  // Stop 3: Liquid Glass (Custom Option C optical lensing + chromatic dispersion)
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
      blurRadius: isDark ? 4.0 : 3.0,
      refraction: isDark ? 1.38 : 1.72,
      chromatic: isDark ? 0.056 : 0.068,
      edgeReflection: isDark ? 0.055 : 0.085,
      vibrancy: isDark ? 1.26 : 1.36,
      frost: isDark ? 0.04 : 0.0,
      tintColor: isDark ? '#111520' : '#64748B',
      tintAlpha: isDark ? 0.42 : 0.075,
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
      frost: isDark ? 0.05 : 0.06,
      tintColor: isDark ? '#08090D' : '#64748B',
      tintAlpha: isDark ? 0.50 : 0.10,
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
    vibrancy: isDark ? 1.22 : 1.32,
    frost: isDark ? 0.04 : 0.0,
    tintColor: isDark ? '#06070B' : '#64748B',
    tintAlpha: isDark ? 0.46 : 0.06,
  };
}

export function getGlassSearchInk(isDark: boolean): string {
  return isDark ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.80)';
}

export function getMenuGlassOptics(
  isDark: boolean,
  mode: GlassStyleMode = activeGlassStyle
): PillGlassOptics {
  // Stop 1: Solid
  if (mode === 'solid') {
    return {
      blurRadius: 0,
      refraction: 0,
      chromatic: 0,
      edgeReflection: 0,
      vibrancy: 1.0,
      frost: 0,
      tintColor: isDark ? '#1C1C1E' : '#FFFFFF',
      tintAlpha: 1.0,
    };
  }

  // Stop 2: Blur (Android Blur)
  if (mode === 'blur') {
    return {
      blurRadius: 12.0,
      refraction: 0,
      chromatic: 0,
      edgeReflection: 0,
      vibrancy: 1.10,
      frost: isDark ? 0.16 : 0.26,
      tintColor: isDark ? '#161820' : '#F8F9FC',
      tintAlpha: isDark ? 0.62 : 0.52,
    };
  }

  // Stop 3: Liquid Glass
  if (ACTIVE_GLASS_PRESET === 'A') {
    return {
      blurRadius: isDark ? 4.5 : 3.2,
      refraction: isDark ? 1.65 : 1.95,
      chromatic: isDark ? 0.068 : 0.078,
      edgeReflection: isDark ? 0.07 : 0.09,
      vibrancy: isDark ? 1.28 : 1.38,
      frost: isDark ? 0.03 : 0.0,
      tintColor: isDark ? '#0E121B' : '#64748B',
      tintAlpha: isDark ? 0.40 : 0.075,
    };
  }
  if (ACTIVE_GLASS_PRESET === 'B') {
    return {
      blurRadius: 12.0,
      refraction: isDark ? 0.85 : 1.20,
      chromatic: isDark ? 0.032 : 0.045,
      edgeReflection: isDark ? 0.05 : 0.065,
      vibrancy: isDark ? 1.18 : 1.22,
      frost: isDark ? 0.10 : 0.08,
      tintColor: isDark ? '#121622' : '#64748B',
      tintAlpha: isDark ? 0.52 : 0.12,
    };
  }
  return {
    blurRadius: isDark ? 5.2 : 4.2,
    refraction: isDark ? 1.55 : 1.88,
    chromatic: isDark ? 0.062 : 0.074,
    edgeReflection: isDark ? 0.065 : 0.088,
    vibrancy: isDark ? 1.28 : 1.38,
    frost: isDark ? 0.04 : 0.0,
    tintColor: isDark ? '#111622' : '#64748B',
    tintAlpha: isDark ? 0.44 : 0.085,
  };
}
