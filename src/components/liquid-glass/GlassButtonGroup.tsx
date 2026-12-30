import React, { createContext, useContext, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

export type GlassButtonGroupOrientation = 'horizontal' | 'vertical';
export type GlassButtonGroupSize = 'sm' | 'md' | 'lg';

interface GroupCtx {
  size: GlassButtonGroupSize;
  orientation: GlassButtonGroupOrientation;
  isDark: boolean;
  onPressBegin: () => void;
  onPressEnd: () => void;
}

const Ctx = createContext<GroupCtx>({
  size: 'md',
  orientation: 'horizontal',
  isDark: true,
  onPressBegin: () => {},
  onPressEnd: () => {},
});

const DIMS = {
  sm: { h: 34, px: 12, fontSize: 13 },
  md: { h: 42, px: 16, fontSize: 14 },
  lg: { h: 48, px: 18, fontSize: 15 },
} as const;

const CRISP_SPRING = { damping: 28, stiffness: 360, mass: 0.72 } as const;

export interface GlassButtonGroupProps {
  children?: React.ReactNode;
  orientation?: GlassButtonGroupOrientation;
  size?: GlassButtonGroupSize;
  surface?: GlassSurface | 'clear';
  tintColor?: string;
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassButtonGroup: React.FC<GlassButtonGroupProps> = ({
  children,
  orientation = 'horizontal',
  size = 'md',
  surface,
  tintColor,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;
  const scaleSV = useSharedValue<number>(1);

  const onPressBegin = () => {
    scaleSV.value = withSpring(1.03, CRISP_SPRING);
  };
  const onPressEnd = () => {
    scaleSV.value = withSpring(1, CRISP_SPRING);
  };

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleSV.value }],
  }));

  const isVertical = orientation === 'vertical';
  const radius = isVertical ? 20 : 999;

  return (
    <Ctx.Provider value={{ size, orientation, isDark, onPressBegin, onPressEnd }}>
      <Animated.View
        accessibilityRole="toolbar"
        style={[
          styles.group,
          {
            flexDirection: isVertical ? 'column' : 'row',
            borderRadius: radius,
            borderColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.09)',
            backgroundColor: HAS_NATIVE_GLASS
              ? 'transparent'
              : tintColor ?? (isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.86)'),
          },
          animStyle,
          style,
        ]}
      >
        {HAS_NATIVE_GLASS ? (
          <AdaptiveNativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={radius}
            surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
            tintColor={tintColor}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          />
        ) : null}
        {children}
      </Animated.View>
    </Ctx.Provider>
  );
};

export interface GlassButtonGroupItemProps {
  children?: React.ReactNode;
  icon?: React.ReactNode;
  reveal?: string;
  active?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export const GlassButtonGroupItem: React.FC<GlassButtonGroupItemProps> = ({
  children,
  icon,
  reveal,
  active = false,
  disabled = false,
  onPress,
  style,
}) => {
  const { size, isDark, onPressBegin, onPressEnd } = useContext(Ctx);
  const d = DIMS[size];
  const [revealed, setRevealed] = useState(false);

  const handlePress = () => {
    if (disabled) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (reveal) {
      setRevealed(true);
      setTimeout(() => setRevealed(false), 1800);
    }
    onPress?.();
  };

  // Subtle neutral glass press/active tone (NEVER a clunky blue rectangle!)
  const fg = active
    ? isDark
      ? '#FFFFFF'
      : '#0A0A0A'
    : isDark
      ? 'rgba(241,245,249,0.80)'
      : 'rgba(17,24,39,0.74)';

  return (
    <Pressable
      disabled={disabled}
      onPress={handlePress}
      onPressIn={() => {
        if (!disabled) onPressBegin();
      }}
      onPressOut={onPressEnd}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      style={({ pressed }) => [
        styles.item,
        {
          height: d.h,
          paddingHorizontal: d.px,
          opacity: disabled ? 0.4 : 1,
          backgroundColor: pressed
            ? isDark
              ? 'rgba(255,255,255,0.14)'
              : 'rgba(0,0,0,0.06)'
            : active
              ? isDark
                ? 'rgba(255,255,255,0.10)'
                : 'rgba(0,0,0,0.045)'
              : 'transparent',
        },
        style,
      ]}
    >
      {icon ? <View>{icon}</View> : null}
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text style={[styles.itemText, { fontSize: d.fontSize, color: fg, fontWeight: active ? '700' : '600' }]}>
          {children}
        </Text>
      ) : (
        children
      )}
      {reveal && (revealed || active) ? (
        <Text style={[styles.itemText, { fontSize: d.fontSize, color: fg, fontWeight: '600', marginLeft: 5 }]}>
          {reveal}
        </Text>
      ) : null}
    </Pressable>
  );
};

export const GlassButtonGroupSeparator: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  const { orientation, isDark } = useContext(Ctx);
  const col = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
  return (
    <View
      style={[
        orientation === 'vertical'
          ? { height: StyleSheet.hairlineWidth, width: '74%', alignSelf: 'center', backgroundColor: col }
          : { width: StyleSheet.hairlineWidth, height: '54%', alignSelf: 'center', backgroundColor: col },
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  group: {
    overflow: 'hidden',
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    padding: 2,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    gap: 5,
  },
  itemText: {
    letterSpacing: -0.15,
  },
});

export default GlassButtonGroup;
