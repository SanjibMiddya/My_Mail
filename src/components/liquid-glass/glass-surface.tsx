import React, { createContext, useContext, type ReactNode } from 'react';

export type Rgb = [number, number, number];
export type GlassSurface = 'liquid' | 'frosted' | 'hybrid';

export interface GlassLook {
  amount?: number;
  color?: string;
  adaptive?: boolean;
}

export const DEFAULT_SURFACE: GlassSurface = 'hybrid';

const SurfaceContext = createContext<GlassSurface | null>(null);

export function GlassSurfaceProvider({
  surface,
  children,
}: {
  surface: GlassSurface;
  children?: ReactNode;
}): React.ReactElement {
  return <SurfaceContext.Provider value={surface}>{children}</SurfaceContext.Provider>;
}

export function useGlassSurface(
  own?: GlassSurface,
  otherwise: GlassSurface = 'liquid'
): GlassSurface {
  const around = useContext(SurfaceContext);
  return own ?? around ?? otherwise;
}

export const FROSTED = {
  frost: 10,
  light: {
    gamma: 1.4,
    lift: 128 / 255,
    gain: 0.55,
    curve: 0.06,
    saturation: 1.2,
    shine: 0.198,
    sheen: 0.099,
    hairline: 0.38,
    hairlineCap: 0.3,
  },
  dark: {
    gamma: 0.8,
    lift: 30 / 255,
    gain: 0.83,
    curve: 0.405,
    saturation: 1.3,
    shine: 0.275,
    sheen: 0.0825,
    hairline: 0.46,
    hairlineCap: 0,
  },
  shadow: {
    control: { y: 7, sigma: 2.2, alpha: 0.012 },
    panel: { y: 8, sigma: 12, alpha: 0.06 },
    floating: { y: 8, sigma: 24, alpha: 0.12 },
    floatingDark: { y: 8, sigma: 24, alpha: 0.18 },
  },
} as const;

export const CLEAR = {
  bezel: 0.36,
  pull: 1.3,
  split: 0.22,
  light: { shine: 0.165, sheen: 0.099, hairline: 0.34, hairlineCap: 0.3 },
  dark: { shine: 0.22, sheen: 0.0825, hairline: 0.34, hairlineCap: 0 },
} as const;

export const HYBRID = {
  follow: 1,
  shine: 1.5,
  dark: { gain: 0.62, curve: 0.34 },
} as const;

export const PANEL_DARK = {
  controls: { color: '#333333', rgb: [0.2, 0.2, 0.2] as Rgb, tint: 0.7 },
  liquid: { color: '#000000', rgb: [0, 0, 0] as Rgb, tint: 0.6 },
} as const;

export function labelsOn(color: Rgb, alpha: number): 'light' | 'dark' | null {
  if (alpha < 0.45) return null;
  const luma = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
  return luma < 0.52 ? 'light' : luma > 0.78 ? 'dark' : null;
}

export function surfaceModeToNativeInt(surface: GlassSurface | 'clear'): number {
  if (surface === 'frosted') return 1;
  if (surface === 'hybrid') return 2;
  if (surface === 'clear') return 3;
  return 0;
}
