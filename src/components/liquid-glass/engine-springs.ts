// Zero-dependency spring, tempo & gather constants ported from liquid-glass-main (MIT)
export type Spring = { x: number; v: number };
export type GlassTempo = 'default' | 'quick';

export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));

export const QUICK = {
  stretch: { open: 2.12, close: 1.12 },
  morph: { open: 3.4, close: 2.08 },
  menu: { open: 0.4, close: 0.27 },
} as const;

export const GATHER = {
  span: 420,
  reach: 1.15,
  in: 360,
  release: 220,
  run: 1100,
  ramp: 140,
  ringIn: 120,
  peek: 0.08,
  tight: 28,
  pull: 0.16,
  falloff: 0.45,
  haze: 16,
  crest: 22,
  trough: 8,
  wake: 14,
  split: 2,
} as const;

let tempoNow: GlassTempo = 'default';
const tempoListeners = new Set<() => void>();

export const glassTempo = (): GlassTempo => tempoNow;

export function setGlassTempo(next: GlassTempo): void {
  if (tempoNow === next) return;
  tempoNow = next;
  for (const cb of tempoListeners) {
    try { cb(); } catch {}
  }
}

export function subscribeGlassTempo(cb: () => void): () => void {
  tempoListeners.add(cb);
  return () => { tempoListeners.delete(cb); };
}

export function stepSpring(
  s: Spring,
  target: number,
  { omega, zeta }: { omega: number; zeta: number },
  dt: number
): boolean {
  const d = s.x - target;
  if (zeta > 0.9995) {
    const b = s.v + omega * d;
    const e = Math.exp(-omega * dt);
    s.x = target + (d + b * dt) * e;
    s.v = (s.v - omega * b * dt) * e;
  } else {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const b = (s.v + zeta * omega * d) / wd;
    const e = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const x = (d * cos + b * sin) * e;
    s.x = target + x;
    s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
  }
  const scale = Math.max(1, Math.abs(target));
  const settled = Math.abs(s.x - target) < 5e-4 * scale && Math.abs(s.v) < 0.005 * scale;
  if (settled) {
    s.x = target;
    s.v = 0;
  }
  return !settled;
}
