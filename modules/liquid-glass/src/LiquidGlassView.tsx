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
        interactive={interactive}
        {...v4Props}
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
