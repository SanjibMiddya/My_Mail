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
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export type GlassButtonGroupSize = 'sm' | 'md' | 'lg';
export type GlassButtonGroupOrientation = 'horizontal' | 'vertical';

interface GroupCtx {
  size: GlassButtonGroupSize;
  orientation: GlassButtonGroupOrientation;
  isDark: boolean;
  onItemPressIn: () => void;
  onItemPressOut: () => void;
}

const ButtonGroupContext = createContext<GroupCtx>({
  size: 'md',
  orientation: 'horizontal',
  isDark: true,
  onItemPressIn: () => {},
  onItemPressOut: () => {},
});

const GROUP_SIZES = {
  sm: { h: 34, px: 12, fontSize: 12.5 },
  md: { h: 40, px: 15, fontSize: 13.5 },
  lg: { h: 48, px: 18, fontSize: 14.5 },
} as const;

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

  const scaleSV = useSharedValue(1);

  const onItemPressIn = () => {
    scaleSV.value = withSpring(1.04, { damping: 16, stiffness: 340, mass: 0.7 });
  };
  const onItemPressOut = () => {
    scaleSV.value = withSpring(1, { damping: 16, stiffness: 320, mass: 0.7 });
  };

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleSV.value }],
  }));

  const isVertical = orientation === 'vertical';
  const radius = isVertical ? 20 : 999;
  const fillBg = tintColor ?? (isDark ? 'rgba(34,36,42,0.74)' : 'rgba(255,255,255,0.80)');

  return (
    <ButtonGroupContext.Provider
      value={{ size, orientation, isDark, onItemPressIn, onItemPressOut }}
    >
      <Animated.View
        style={[
          styles.group,
          {
            flexDirection: isVertical ? 'column' : 'row',
            borderRadius: radius,
            backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
            borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.10)',
          },
          animStyle,
          style,
        ]}
      >
        {HAS_NATIVE_GLASS ? (
          <NativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={radius}
            surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
            blurRadius={12}
            refraction={0.40}
            chromatic={0.14}
            edgeReflection={0.34}
            vibrancy={1.2}
            frost={isDark ? 0.34 : 0.46}
            tintColor={fillBg}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          />
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={
              isDark
                ? ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.03)']
                : ['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.52)']
            }
            style={StyleSheet.absoluteFill}
          />
        )}
        {children}
      </Animated.View>
    </ButtonGroupContext.Provider>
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
  const { size, isDark, onItemPressIn, onItemPressOut } = useContext(ButtonGroupContext);
  const s = GROUP_SIZES[size];
  const [revealed, setRevealed] = useState(false);

  const ink = active
    ? '#3291FF'
    : isDark
      ? '#F8FAFC'
      : '#111827';

  return (
    <Pressable
      disabled={disabled}
      onPressIn={() => {
        onItemPressIn();
        if (reveal) setRevealed(true);
      }}
      onPressOut={() => {
        onItemPressOut();
        if (reveal) setTimeout(() => setRevealed(false), 1100);
      }}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      style={[
        styles.item,
        {
          height: s.h,
          paddingHorizontal: s.px,
          opacity: disabled ? 0.4 : 1,
          backgroundColor: active
            ? isDark
              ? 'rgba(50,145,255,0.18)'
              : 'rgba(50,145,255,0.12)'
            : 'transparent',
        },
        style,
      ]}
    >
      {icon}
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text style={[styles.itemText, { fontSize: s.fontSize, color: ink }]}>{children}</Text>
      ) : (
        children
      )}
      {reveal && revealed ? (
        <Text style={[styles.itemText, { fontSize: s.fontSize, color: ink }]}>{reveal}</Text>
      ) : null}
    </Pressable>
  );
};

export const GlassButtonGroupSeparator: React.FC = () => {
  const { orientation, isDark } = useContext(ButtonGroupContext);
  const bg = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.10)';
  return (
    <View
      style={
        orientation === 'vertical'
          ? { height: StyleSheet.hairlineWidth, width: '78%', alignSelf: 'center', backgroundColor: bg }
          : { width: StyleSheet.hairlineWidth, height: '56%', alignSelf: 'center', backgroundColor: bg }
      }
    />
  );
};

const styles = StyleSheet.create({
  group: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  itemText: {
    fontWeight: '600',
    letterSpacing: -0.15,
  },
});

export default GlassButtonGroup;
