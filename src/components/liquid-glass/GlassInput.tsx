import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  isLiquidGlassMetaballAvailable,
  isLiquidGlassNativeAvailable,
  LiquidGlassMetaballView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_METABALL = isLiquidGlassMetaballAvailable();
const HAS_NATIVE = isLiquidGlassNativeAvailable();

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

const INPUT_H = { sm: 36, md: 44, lg: 48 } as const;

export const GlassInputError: React.FC<{
  message?: string;
  visible: boolean;
  isDark?: boolean;
}> = ({ message, visible, isDark = true }) => {
  const prog = useSharedValue<number>(0);

  useEffect(() => {
    prog.value = visible
      ? withSpring(1, { damping: 26, stiffness: 300, mass: 0.72 })
      : withTiming(0, { duration: 190, easing: Easing.out(Easing.quad) });
  }, [prog, visible]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: prog.value,
    transform: [
      { translateY: (1 - prog.value) * 8 },
      { scale: 0.94 + prog.value * 0.06 },
    ],
  }));

  if (!message) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.errPill,
        { backgroundColor: isDark ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.12)' },
        animStyle,
      ]}
    >
      <Text style={styles.errText}>{message}</Text>
    </Animated.View>
  );
};

export const GlassInput: React.FC<GlassInputProps> = ({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  start,
  end,
  clearable = true,
  invalid = false,
  errorMessage,
  errorHideAfter = 2200,
  size = 'md',
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
  placeholderTextColor,
  ...rest
}) => {
  const glassMode = useGlassStyleMode();
  const [innerVal, setInnerVal] = useState(defaultValue);
  const val = controlledValue !== undefined ? controlledValue : innerVal;
  const [hostW, setHostW] = useState(280);
  const [showError, setShowError] = useState(false);

  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const h = INPUT_H[size];
  const gap = 8;
  const hasClear = clearable && val.length > 0;

  const shakeX = useSharedValue<number>(0);
  const clearOp = useSharedValue<number>(hasClear ? 1 : 0);
  const marginRightSV = useSharedValue<number>(hasClear ? h + gap : 0);

  useEffect(() => {
    clearOp.value = withTiming(hasClear ? 1 : 0, { duration: 200 });
    marginRightSV.value = withTiming(hasClear ? h + gap : 0, { duration: 280, easing: Easing.out(Easing.cubic) });
  }, [clearOp, gap, h, hasClear, marginRightSV]);

  useEffect(() => {
    if (!invalid) {
      setShowError(false);
      return undefined;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setShowError(true);
    shakeX.value = withSequence(
      withTiming(-3.5, { duration: 40 }),
      withTiming(3.5, { duration: 40 }),
      withTiming(-2.5, { duration: 40 }),
      withTiming(2.5, { duration: 40 }),
      withTiming(0, { duration: 40 })
    );
    if (errorHideAfter > 0) {
      const t = setTimeout(() => setShowError(false), errorHideAfter);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [errorHideAfter, invalid, shakeX]);

  const handleChange = useCallback(
    (next: string) => {
      if (controlledValue === undefined) setInnerVal(next);
      onValueChange?.(next);
    },
    [controlledValue, onValueChange]
  );

  const handleClear = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    handleChange('');
  }, [handleChange]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 80) setHostW(w);
  }, []);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const inputWrapAnimStyle = useAnimatedStyle(() => ({
    marginRight: marginRightSV.value,
  }));

  const clearGlyphStyle = useAnimatedStyle(() => ({
    opacity: clearOp.value,
    transform: [{ scale: 0.65 + clearOp.value * 0.35 }],
  }));

  const useMetaball = HAS_METABALL && glassMode !== 'solid';
  const padV = 12;

  return (
    <View style={[styles.wrap, style]}>
      <Animated.View
        onLayout={onLayout}
        style={[
          styles.fieldStage,
          { height: h + padV * 2, marginVertical: -padV },
          shakeStyle,
        ]}
      >
        {useMetaball ? (
          <LiquidGlassMetaballView
            groupId={groupId}
            mode="pinch_right"
            isDark={isDark}
            surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
            primaryX={0}
            primaryY={padV}
            primaryW={hostW}
            primaryH={h}
            primaryRadius={h / 2}
            dropletGap={gap}
            smoothK={24}
            tintColorA={isDark ? '#121622' : '#FFFFFF'}
            tintAlphaA={isDark ? 0.38 : 0.14}
            active={hasClear}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[
              styles.fbRow,
              { height: h, width: hostW },
            ]}
          >
            <View
              style={{
                flex: 1,
                height: h,
                borderRadius: h / 2,
                overflow: 'hidden',
                backgroundColor: HAS_NATIVE ? 'transparent' : isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)',
              }}
            >
              {HAS_NATIVE ? (
                <AdaptiveNativeGlass
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={h / 2}
                  surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
            </View>
            {hasClear ? (
              <View
                style={{
                  width: h,
                  height: h,
                  marginLeft: gap,
                  borderRadius: h / 2,
                  backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
                }}
              />
            ) : null}
          </View>
        )}

        {/* Interactive TextInput + Clear Droplet Hitbox */}
        <View style={[styles.fgRow, { height: h, width: hostW }]}>
          <Animated.View
            style={[
              styles.inputBox,
              { height: h, flex: 1 },
              inputWrapAnimStyle,
            ]}
          >
            {start ? <View style={styles.addon}>{start}</View> : null}
            <TextInput
              value={val}
              onChangeText={handleChange}
              placeholderTextColor={
                placeholderTextColor ?? (isDark ? 'rgba(255,255,255,0.42)' : 'rgba(17,24,39,0.42)')
              }
              style={[styles.input, { color: isDark ? '#F8FAFC' : '#111827' }]}
              {...rest}
            />
            {end ? <View style={styles.addon}>{end}</View> : null}
          </Animated.View>

          {hasClear ? (
            <Pressable
              onPress={handleClear}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel="Clear"
              style={[styles.clearHit, { width: h, height: h, top: 0, right: 0 }]}
            >
              <Animated.View style={clearGlyphStyle}>
                <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M6 6l12 12M18 6L6 18"
                    stroke={isDark ? '#E2E8F0' : '#374151'}
                    strokeWidth={2.3}
                    strokeLinecap="round"
                  />
                </Svg>
              </Animated.View>
            </Pressable>
          ) : null}
        </View>
      </Animated.View>

      <GlassInputError message={errorMessage} visible={showError} isDark={isDark} />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  fieldStage: {
    justifyContent: 'center',
    position: 'relative',
  },
  fbRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
  },
  fgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 0,
  },
  addon: {
    marginHorizontal: 4,
  },
  clearHit: {
    position: 'absolute',
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errPill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  errText: {
    color: '#EF4444',
    fontSize: 12.5,
    fontWeight: '600',
  },
});

export default GlassInput;
