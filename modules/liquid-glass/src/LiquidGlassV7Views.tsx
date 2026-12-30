import React from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';

let controlMod: { isSupported?: boolean } | null = null;
let NativeControlView: React.ComponentType<any> | null = null;

let metaballMod: { isSupported?: boolean } | null = null;
let NativeMetaballView: React.ComponentType<any> | null = null;

if (Platform.OS === 'android') {
  try {
    controlMod = requireNativeModule('LiquidGlassControl');
    if (controlMod?.isSupported) {
      NativeControlView = requireNativeViewManager('LiquidGlassControl');
    }
  } catch {
    controlMod = null;
    NativeControlView = null;
  }

  try {
    metaballMod = requireNativeModule('LiquidGlassMetaball');
    if (metaballMod?.isSupported) {
      NativeMetaballView = requireNativeViewManager('LiquidGlassMetaball');
    }
  } catch {
    metaballMod = null;
    NativeMetaballView = null;
  }
}

export function isLiquidGlassControlAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && controlMod?.isSupported && NativeControlView);
}

export function isLiquidGlassMetaballAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && metaballMod?.isSupported && NativeMetaballView);
}

export type LiquidGlassControlType = 'switch' | 'slider' | 'checkbox';

export interface LiquidGlassControlViewProps extends ViewProps {
  groupId?: string;
  controlType: LiquidGlassControlType;
  isDark?: boolean;
  accentColor?: string;
  shapeCircle?: boolean;
  trackWidth: number;
  trackHeight: number;
  restFrost?: number;
  value: number;
  directScrub?: boolean;
  pressed?: boolean;
  stretch?: number;
}

export const LiquidGlassControlView: React.FC<LiquidGlassControlViewProps> = ({
  groupId = 'mail_settings',
  controlType,
  isDark = true,
  accentColor = '#3291FF',
  shapeCircle = false,
  trackWidth,
  trackHeight,
  restFrost = 1.0,
  value,
  directScrub = false,
  pressed = false,
  stretch = 0,
  pointerEvents: _ignored,
  style,
  ...rest
}) => {
  if (!NativeControlView) return null;
  return (
    <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, style]}>
      <NativeControlView
        groupId={groupId}
        controlType={controlType}
        isDark={isDark}
        accentColor={accentColor}
        shapeCircle={shapeCircle}
        trackWidth={trackWidth}
        trackHeight={trackHeight}
        restFrost={restFrost}
        value={value}
        directScrub={directScrub}
        pressed={pressed}
        stretch={stretch}
        style={StyleSheet.absoluteFill}
        {...rest}
      />
    </View>
  );
};

export type LiquidGlassMetaballMode =
  | 'droplet_merge'
  | 'neck_stretch'
  | 'unfold_morph'
  | 'grow_morph'
  | 'pinch_right'
  | 'bud_row';

export interface LiquidGlassMetaballViewProps extends ViewProps {
  groupId?: string;
  mode: LiquidGlassMetaballMode;
  isDark?: boolean;
  surfaceMode?: number;
  refraction?: number;
  frost?: number;
  primaryX?: number;
  primaryY?: number;
  primaryW?: number;
  primaryH?: number;
  primaryRadius?: number;
  secondaryX?: number;
  secondaryY?: number;
  secondaryW?: number;
  secondaryH?: number;
  secondaryRadius?: number;
  dropletCount?: number;
  dropletGap?: number;
  smoothK?: number;
  tintColorA?: string;
  tintAlphaA?: number;
  tintColorB?: string;
  tintAlphaB?: number;
  active: boolean;
}

export const LiquidGlassMetaballView: React.FC<LiquidGlassMetaballViewProps> = ({
  groupId = 'mail_settings',
  mode,
  isDark = true,
  surfaceMode = 2,
  refraction = 1.48,
  frost = 0.08,
  primaryX = 0,
  primaryY = 0,
  primaryW = 120,
  primaryH = 48,
  primaryRadius = 24,
  secondaryX = 0,
  secondaryY = 0,
  secondaryW = 220,
  secondaryH = 200,
  secondaryRadius = 24,
  dropletCount = 1,
  dropletGap = 8,
  smoothK = 28,
  tintColorA = '',
  tintAlphaA = 0,
  tintColorB = '',
  tintAlphaB = 0,
  active,
  pointerEvents: _ignored,
  style,
  ...rest
}) => {
  if (!NativeMetaballView) return null;
  return (
    <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, style]}>
      <NativeMetaballView
        groupId={groupId}
        mode={mode}
        isDark={isDark}
        surfaceMode={surfaceMode}
        refraction={refraction}
        frost={frost}
        primaryX={primaryX}
        primaryY={primaryY}
        primaryW={primaryW}
        primaryH={primaryH}
        primaryRadius={primaryRadius}
        secondaryX={secondaryX}
        secondaryY={secondaryY}
        secondaryW={secondaryW}
        secondaryH={secondaryH}
        secondaryRadius={secondaryRadius}
        dropletCount={dropletCount}
        dropletGap={dropletGap}
        smoothK={smoothK}
        tintColorA={tintColorA}
        tintAlphaA={tintAlphaA}
        tintColorB={tintColorB}
        tintAlphaB={tintAlphaB}
        active={active}
        style={StyleSheet.absoluteFill}
        {...rest}
      />
    </View>
  );
};
