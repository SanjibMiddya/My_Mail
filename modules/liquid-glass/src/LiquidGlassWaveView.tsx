import React from 'react';
import { Platform, type ViewProps } from 'react-native';
import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';
import type { PaletteName, WaveType } from '../../../src/components/liquid-glass/glass-wave-model';

export type WavePaletteName = PaletteName;
export type { WaveType };

let NativeWaveView: React.ComponentType<any> | null = null;
let waveSupported = false;

if (Platform.OS === 'android') {
  try {
    const mod = requireNativeModule<{ isSupported?: boolean }>('LiquidGlassWave');
    if (mod?.isSupported) {
      NativeWaveView = requireNativeViewManager('LiquidGlassWave');
      waveSupported = Boolean(NativeWaveView);
    }
  } catch {
    NativeWaveView = null;
    waveSupported = false;
  }
}

export function isLiquidGlassWaveAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && waveSupported && NativeWaveView);
}

export interface LiquidGlassWaveOverlayProps extends ViewProps {
  groupId?: string;
  isDark?: boolean;
  palette?: WavePaletteName;
  waveType?: WaveType;
  triggerId?: number;
  gatherTriggerId?: number;
  gatherX?: number;
  gatherY?: number;
  auroraEnabled?: boolean;
  auroraIntensity?: number;
  cornerRadius?: number;
  sourceX?: number;
  sourceY?: number;
  sourceW?: number;
  sourceH?: number;
  revealMode?: boolean;
}

export const LiquidGlassWaveOverlay: React.FC<LiquidGlassWaveOverlayProps> = ({
  groupId = 'mail_settings',
  isDark = true,
  palette = 'colorful',
  waveType = 'vertical',
  triggerId = 0,
  gatherTriggerId = 0,
  gatherX = -1,
  gatherY = -1,
  auroraEnabled = false,
  auroraIntensity = 0.88,
  cornerRadius = 38,
  sourceX = -1,
  sourceY = -1,
  sourceW = 0,
  sourceH = 0,
  revealMode = false,
  style,
  ...rest
}) => {
  if (!NativeWaveView) return null;
  return (
    <NativeWaveView
      groupId={groupId}
      isDark={isDark}
      palette={palette}
      waveType={waveType}
      triggerId={triggerId}
      gatherTriggerId={gatherTriggerId}
      gatherX={gatherX}
      gatherY={gatherY}
      auroraEnabled={auroraEnabled}
      auroraIntensity={auroraIntensity}
      cornerRadius={cornerRadius}
      sourceX={sourceX}
      sourceY={sourceY}
      sourceW={sourceW}
      sourceH={sourceH}
      revealMode={revealMode}
      style={style}
      {...rest}
    />
  );
};
