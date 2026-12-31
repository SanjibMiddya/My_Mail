import { useEffect, useState } from 'react';
import type { PaletteName, WaveType } from './glass-wave-model';

export interface LiquidWaveRequest {
  id: number;
  type: WaveType;
  palette: PaletteName;
  sourceX?: number;
  sourceY?: number;
  sourceW?: number;
  sourceH?: number;
}

export interface LiquidGatherRequest {
  id: number;
  x?: number;
  y?: number;
}

export interface LiquidWaveState {
  auroraEnabled: boolean;
  auroraPalette: PaletteName;
  lastWave: LiquidWaveRequest;
  lastGather: LiquidGatherRequest;
}

let waveSeq = 0;
let gatherSeq = 0;
let state: LiquidWaveState = {
  auroraEnabled: false,
  auroraPalette: 'colorful',
  lastWave: { id: 0, type: 'vertical', palette: 'colorful' },
  lastGather: { id: 0 },
};
const listeners = new Set<() => void>();

function emit(): void {
  for (const cb of listeners) {
    try { cb(); } catch {}
  }
}

export function fireLiquidWave(opts?: {
  type?: WaveType;
  palette?: PaletteName;
  source?: { x: number; y: number; w: number; h: number };
}): number {
  waveSeq += 1;
  const palette = opts?.palette ?? state.auroraPalette;
  state = {
    ...state,
    lastWave: {
      id: waveSeq,
      type: opts?.type ?? 'vertical',
      palette,
      ...(opts?.source
        ? {
            sourceX: opts.source.x,
            sourceY: opts.source.y,
            sourceW: opts.source.w,
            sourceH: opts.source.h,
          }
        : {}),
    },
  };
  emit();
  return waveSeq;
}

export function firePageGatherRipple(opts?: { x?: number; y?: number }): number {
  gatherSeq += 1;
  state = {
    ...state,
    lastGather: {
      id: gatherSeq,
      ...(opts?.x !== undefined ? { x: opts.x } : {}),
      ...(opts?.y !== undefined ? { y: opts.y } : {}),
    },
  };
  emit();
  return gatherSeq;
}

export function setAuroraEnabled(enabled: boolean): void {
  if (state.auroraEnabled === enabled) return;
  state = { ...state, auroraEnabled: enabled };
  emit();
}

export function setAuroraPalette(palette: PaletteName): void {
  if (state.auroraPalette === palette && state.lastWave.palette === palette) return;
  state = {
    ...state,
    auroraPalette: palette,
    lastWave: { ...state.lastWave, palette },
  };
  emit();
}

export function useLiquidGlassWaveState(): LiquidWaveState {
  const [snap, setSnap] = useState<LiquidWaveState>(state);
  useEffect(() => {
    setSnap(state);
    const cb = () => setSnap(state);
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  }, []);
  return snap;
}
