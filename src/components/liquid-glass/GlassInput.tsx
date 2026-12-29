import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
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

export interface GlassInputProps extends Omit<TextInputProps, 'style'> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  start?: React.ReactNode;
  end?: React.ReactNode;
  clearable?: boolean;
  invalid?: boolean;
  errorMessage?: string;
  errorHideAfter?: number;
  size?: 'sm' | 'md' | 'lg';
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const INPUT_SIZES = {
  sm: { h: 36, px: 14, fontSize: 13.5, gap: 8 },
  md: { h: 44, px: 16, fontSize: 14.5, gap: 9 },
  lg: { h: 52, px: 18, fontSize: 15.5, gap: 10 },
} as const;

const ClearIcon: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7 7l10 10M17 7L7 17"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
    />
  </Svg>
);

export const GlassInputError: React.FC<{
  message?: string;
  visible: boolean;
  isDark?: boolean;
}> = ({ message, visible, isDark = true }) => {
  const showSV = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    showSV.value = withSpring(visible && Boolean(message) ? 1 : 0, {
      damping: 20,
      stiffness: 300,
      mass: 0.72,
    });
  }, [message, showSV, visible]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: showSV.value,
    transform: [
      { translateY: interpolate(showSV.value, [0, 1], [-8, 0]) },
      { scale: interpolate(showSV.value, [0, 1], [0.94, 1]) },
    ],
    maxHeight: interpolate(showSV.value, [0, 1], [0, 34]),
    marginTop: interpolate(showSV.value, [0, 1], [0, 6]),
  }));

  if (!message) return null;

  return (
    <Animated.View style={[styles.errorWrap, animStyle]}>
      <View
        style={[
          styles.errorPill,
          {
            backgroundColor: isDark ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.12)',
            borderColor: isDark ? 'rgba(248,113,113,0.45)' : 'rgba(220,38,38,0.35)',
          },
        ]}
      >
        <Text style={[styles.errorText, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
          {message}
        </Text>
      </View>
    </Animated.View>
  );
};

export const GlassInput: React.FC<GlassInputProps> = ({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  onChangeText,
  start,
  end,
  clearable = true,
  invalid = false,
  errorMessage,
  errorHideAfter = 2400,
  size = 'md',
  surface,
  groupId = 'mail_settings',
  isDark = true,
  placeholder,
  placeholderTextColor,
  style,
  ...rest
}) => {
  const s = INPUT_SIZES[size];
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const isControlled = controlledValue !== undefined;
  const text = isControlled ? controlledValue : uncontrolled;
  const [focused, setFocused] = useState(false);
  const [showError, setShowError] = useState(false);

  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const hasText = clearable && text.length > 0;

  // 1 = clear droplet pinched off to trailing side, 0 = melted inside field
  const dropSV = useSharedValue(hasText ? 1 : 0);
  const shakeX = useSharedValue(0);

  useEffect(() => {
    dropSV.value = withSpring(hasText ? 1 : 0, {
      damping: hasText ? 14 : 19,
      stiffness: hasText ? 220 : 280,
      mass: 0.78,
    });
  }, [dropSV, hasText]);

  useEffect(() => {
    if (!invalid) {
      setShowError(false);
      return;
    }
    setShowError(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    // Verbatim Lue Studio shake keyframes [0, -4, 4, -4, 4, 0]
    shakeX.value = withSequence(
      withTiming(-4, { duration: 40, easing: Easing.in(Easing.quad) }),
      withTiming(4, { duration: 40, easing: Easing.in(Easing.quad) }),
      withTiming(-4, { duration: 40, easing: Easing.in(Easing.quad) }),
      withTiming(4, { duration: 40, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: 40, easing: Easing.in(Easing.quad) })
    );
    if (errorHideAfter > 0) {
      const t = setTimeout(() => setShowError(false), errorHideAfter);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [invalid, errorHideAfter, shakeX]);

  const handleChange = useCallback(
    (next: string) => {
      if (!isControlled) setUncontrolled(next);
      onValueChange?.(next);
      onChangeText?.(next);
    },
    [isControlled, onChangeText, onValueChange]
  );

  const handleClear = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    handleChange('');
    inputRef.current?.focus();
  }, [handleChange]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const dropletWrapStyle = useAnimatedStyle(() => {
    const w = interpolate(dropSV.value, [0, 1], [0, s.h + s.gap]);
    return {
      width: w,
      opacity: interpolate(dropSV.value, [0, 0.25, 1], [0, 0.75, 1]),
    };
  });

  const dropletScaleStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(dropSV.value, [0, 1], [0.45, 1]) },
      { translateX: interpolate(dropSV.value, [0, 1], [-12, 0]) },
    ],
  }));

  const bridgeStyle = useAnimatedStyle(() => {
    const mid = Math.sin(Math.max(0, Math.min(1, dropSV.value)) * Math.PI);
    return {
      opacity: mid * 0.85,
      transform: [{ scaleY: 0.45 + mid * 0.55 }],
    };
  });

  const radius = s.h / 2;
  const fillBg = isDark ? 'rgba(34,36,42,0.72)' : 'rgba(255,255,255,0.78)';
  const borderCol = invalid
    ? '#EF4444'
    : focused
      ? '#3291FF'
      : isDark
        ? 'rgba(255,255,255,0.22)'
        : 'rgba(0,0,0,0.12)';
  const textColor = isDark ? '#F8FAFC' : '#111827';
  const mutedColor = isDark ? 'rgba(226,232,240,0.52)' : 'rgba(17,24,39,0.44)';

  return (
    <Animated.View style={[styles.wrap, shakeStyle, style]}>
      <View style={styles.row}>
        {/* Main Glass Field */}
        <Pressable
          onPress={() => inputRef.current?.focus()}
          style={[
            styles.field,
            {
              height: s.h,
              borderRadius: radius,
              paddingHorizontal: s.px,
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
              borderColor: borderCol,
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={radius}
              surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
              blurRadius={12}
              refraction={0.34}
              chromatic={0.10}
              edgeReflection={0.28}
              vibrancy={1.2}
              frost={isDark ? 0.36 : 0.48}
              tintColor={fillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
            />
          ) : (
            <LinearGradient
              pointerEvents="none"
              colors={
                isDark
                  ? ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.02)']
                  : ['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.55)']
              }
              style={StyleSheet.absoluteFill}
            />
          )}

          {start ? <View style={styles.adornStart}>{start}</View> : null}
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={handleChange}
            onFocus={(e) => {
              setFocused(true);
              rest.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              rest.onBlur?.(e);
            }}
            placeholder={placeholder}
            placeholderTextColor={placeholderTextColor ?? mutedColor}
            style={[styles.input, { fontSize: s.fontSize, color: textColor }]}
            {...rest}
          />
          {end ? <View style={styles.adornEnd}>{end}</View> : null}
        </Pressable>

        {/* Gooey Bridge during pinch-off */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.bridge,
            { width: s.gap + 10, height: s.h * 0.62, marginHorizontal: -5 },
            bridgeStyle,
          ]}
        >
          <Svg width="100%" height="100%" viewBox="0 0 24 24" preserveAspectRatio="none">
            <Path
              d="M0,2 C8,8 16,8 24,2 L24,22 C16,16 8,16 0,22 Z"
              fill={isDark ? 'rgba(48,52,60,0.85)' : 'rgba(255,255,255,0.88)'}
            />
          </Svg>
        </Animated.View>

        {/* Pinched-Off Clear Droplet */}
        <Animated.View style={[styles.dropSlot, dropletWrapStyle]}>
          <Animated.View style={dropletScaleStyle}>
            <Pressable
              disabled={!hasText}
              onPress={handleClear}
              accessibilityRole="button"
              accessibilityLabel="Clear text"
              style={[
                styles.clearDrop,
                {
                  width: s.h,
                  height: s.h,
                  borderRadius: radius,
                  marginLeft: s.gap,
                  backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
                  borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.12)',
                },
              ]}
            >
              {HAS_NATIVE_GLASS ? (
                <NativeGlass
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={radius}
                  surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
                  blurRadius={12}
                  refraction={0.44}
                  chromatic={0.14}
                  edgeReflection={0.34}
                  frost={isDark ? 0.36 : 0.48}
                  tintColor={fillBg}
                  style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
                />
              ) : null}
              <ClearIcon size={15} color={textColor} />
            </Pressable>
          </Animated.View>
        </Animated.View>
      </View>

      <GlassInputError message={errorMessage} visible={showError} isDark={isDark} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.6,
  },
  adornStart: {
    marginRight: 8,
  },
  adornEnd: {
    marginLeft: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 0,
    fontWeight: '500',
  },
  bridge: {
    zIndex: 0,
  },
  dropSlot: {
    overflow: 'visible',
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  clearDrop: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  errorWrap: {
    overflow: 'hidden',
    alignItems: 'flex-start',
  },
  errorPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
});

export default GlassInput;
