import React from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';

let nativeModule: { isSupported?: boolean; engineVersion?: number } | null = null;
let NativeBackdropView: React.ComponentType<any> | null = null;
let NativeSurfaceView: React.ComponentType<any> | null = null;

if (Platform.OS === 'android') {
  try {
    nativeModule = requireNativeModule('LiquidGlassSurface');
    if (nativeModule?.isSupported) {
      NativeBackdropView = requireNativeViewManager('LiquidGlassBackdrop');
      NativeSurfaceView = requireNativeViewManager('LiquidGlassSurface');
    }
  } catch {
    nativeModule = null;
    NativeBackdropView = null;
    NativeSurfaceView = null;
  }
}

export function isLiquidGlassNativeAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && nativeModule?.isSupported && NativeBackdropView && NativeSurfaceView);
}

export function isLiquidGlassV4Available(): boolean {
  return Boolean(isLiquidGlassNativeAvailable() && (nativeModule?.engineVersion ?? 0) >= 4);
}

export function isLiquidGlassV5Available(): boolean {
  return Boolean(isLiquidGlassNativeAvailable() && (nativeModule?.engineVersion ?? 0) >= 5);
}

export function isLiquidGlassV6Available(): boolean {
  return Boolean(isLiquidGlassNativeAvailable() && (nativeModule?.engineVersion ?? 0) >= 6);
}

export function isLiquidGlassV7Available(): boolean {
  return Boolean(isLiquidGlassNativeAvailable() && (nativeModule?.engineVersion ?? 0) >= 7);
}

export interface LiquidGlassBackdropProps extends ViewProps {
  groupId?: string;
  children?: React.ReactNode;
}

export const LiquidGlassBackdrop: React.FC<LiquidGlassBackdropProps> = ({
  groupId = 'chat',
  style,
  children,
  ...rest
}) => {
  if (NativeBackdropView) {
    return (
      <NativeBackdropView groupId={groupId} style={style} {...rest}>
        {children}
      </NativeBackdropView>
    );
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
};

export interface ContrastChangeEvent {
  nativeEvent: {
    isLight: boolean;
    luma: number;
  };
}

export interface LiquidGlassSurfaceProps extends ViewProps {
  groupId?: string;
  isDark?: boolean;
  cornerRadius?: number;
  blurRadius?: number;
  refraction?: number;
  chromatic?: number;
  edgeReflection?: number;
  vibrancy?: number;
  frost?: number;
  tintColor?: string;
  tintAlpha?: number;
  edgeFade?: number;
  surfaceMode?: number;
  causticStrength?: number;
  rimMirrorStrength?: number;
  lightDirX?: number;
  lightDirY?: number;
  interactive?: boolean;
  liveTrack?: boolean;
  adaptiveContrast?: boolean;
  sampleInsetLeft?: number;
  sampleInsetRight?: number;
  onContrastChange?: (event: ContrastChangeEvent) => void;
  touchX?: number;
  touchY?: number;
  touchActive?: boolean;
  children?: React.ReactNode;
}

export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  groupId = 'chat',
  isDark = true,
  cornerRadius = 24,
  blurRadius = 6.4,
  refraction = 0.96,
  chromatic = 0.044,
  edgeReflection = 0.06,
  vibrancy = 1.26,
  frost = 0.14,
  tintColor = '',
  tintAlpha = 0,
  edgeFade = 0,
  surfaceMode = 0,
  causticStrength = 0.08,
  rimMirrorStrength = 0.14,
  lightDirX = -0.36,
  lightDirY = -0.93,
  interactive = false,
  liveTrack = false,
  adaptiveContrast = false,
  onContrastChange,
  touchX = 0,
  touchY = 0,
  touchActive = false,
  style,
  children,
  ...rest
}) => {
  if (NativeSurfaceView) {
    const v4Props = isLiquidGlassV4Available()
      ? { liveTrack, adaptiveContrast, onContrastChange, touchX, touchY, touchActive }
      : {};
    const v6Props = isLiquidGlassV6Available()
      ? { surfaceMode, causticStrength, rimMirrorStrength, lightDirX, lightDirY }
      : {};
    return (
      <NativeSurfaceView
        groupId={groupId}
        isDark={isDark}
        cornerRadius={cornerRadius}
        blurRadius={blurRadius}
        refraction={refraction}
        chromatic={chromatic}
        edgeReflection={edgeReflection}
        vibrancy={vibrancy}
        frost={frost}
        tintColor={tintColor}
        tintAlpha={tintAlpha}
        edgeFade={edgeFade}
        interactive={interactive}
        {...v4Props}
        {...v6Props}
        style={style}
        {...rest}
      >
        {children}
      </NativeSurfaceView>
    );
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
};

let NativeMorphBridgeView: React.ComponentType<any> | null = null;
if (Platform.OS === 'android') {
  try {
    const bm = requireNativeModule<{ isSupported?: boolean }>('LiquidGlassMorphBridge');
    if (bm?.isSupported) {
      NativeMorphBridgeView = requireNativeViewManager('LiquidGlassMorphBridge');
    }
  } catch {
    NativeMorphBridgeView = null;
  }
}

export function isLiquidGlassBridgeAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && NativeMorphBridgeView);
}

export interface LiquidGlassMorphBridgeProps extends ViewProps {
  groupId?: string;
  isDark?: boolean;
  expanded?: boolean;
  progress?: number;
  pillWidth: number;
  pillHeight?: number;
  bubbleSize?: number;
  splitGap?: number;
  tintColorA?: string;
  tintAlphaA?: number;
  tintColorB?: string;
  tintAlphaB?: number;
  children?: React.ReactNode;
}

export const LiquidGlassMorphBridge: React.FC<LiquidGlassMorphBridgeProps> = ({
  groupId = 'mail_reader',
  isDark = true,
  expanded = false,
  progress,
  pillWidth,
  pillHeight = 46,
  bubbleSize = 46,
  splitGap = 14,
  tintColorA = '',
  tintAlphaA = 0.16,
  tintColorB = '#FF3B30',
  tintAlphaB = 0.68,
  style,
  children,
  ...rest
}) => {
  if (NativeMorphBridgeView) {
    return (
      <NativeMorphBridgeView
        groupId={groupId}
        isDark={isDark}
        expanded={expanded}
        {...(progress !== undefined ? { progress } : {})}
        pillWidth={pillWidth}
        pillHeight={pillHeight}
        bubbleSize={bubbleSize}
        splitGap={splitGap}
        tintColorA={tintColorA}
        tintAlphaA={tintAlphaA}
        tintColorB={tintColorB}
        tintAlphaB={tintAlphaB}
        style={style}
        {...rest}
      >
        {children}
      </NativeMorphBridgeView>
    );
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
};
