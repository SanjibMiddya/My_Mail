import React, { useCallback, useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGrad, Path, Rect, Stop } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { glassTokens } from './controls/glass/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export interface GlassCheckboxProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  description?: string;
  isDark?: boolean;
  color?: string;
  shape?: 'rounded' | 'circle';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  swell?: number;
  groupId?: string;
  style?: StyleProp<ViewStyle>;
}

const BOX_SIZES = { sm: 20, md: 24, lg: 30 } as const;
const CAP_RATIO = 1.2;

export const GlassCheckbox: React.FC<GlassCheckboxProps> = ({
  checked = false,
  onChange,
  label,
  description,
  isDark = true,
  color,
  shape = 'rounded',
  size = 'md',
  disabled = false,
  swell = 1.18,
  groupId = 'mail_settings',
  style,
}) => {
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;
  const box = BOX_SIZES[size];
  const radius = shape === 'circle' ? box / 2 : box * 0.3;
  const capSize = box * CAP_RATIO;
  const capRadius = shape === 'circle' ? capSize / 2 : radius * CAP_RATIO;

  const fillSV = useSharedValue(checked ? 1 : 0);
  const pressSV = useSharedValue(0);

  useEffect(() => {
    fillSV.value = withTiming(checked ? 1 : 0, {
      duration: 240,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [checked, fillSV]);

  const toggle = useCallback(() => {
    if (disabled) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange?.(!checked);
  }, [checked, disabled, onChange]);

  const capAnimStyle = useAnimatedStyle(() => {
    const sc = interpolate(pressSV.value, [0, 1], [1, swell]);
    return {
      transform: [{ scale: sc }],
    };
  });

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fillSV.value,
    transform: [{ scale: 0.72 + fillSV.value * 0.28 }],
  }));

  const checkPathProps = useAnimatedProps(() => ({
    strokeDashoffset: (1 - fillSV.value) * 90,
  }));

  return (
    <Pressable
      disabled={disabled}
      onPress={toggle}
      onPressIn={() => {
        if (!disabled) pressSV.value = withSpring(1, { damping: 15, stiffness: 360 });
      }}
      onPressOut={() => {
        pressSV.value = withSpring(0, { damping: 16, stiffness: 300 });
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      style={[styles.row, { opacity: disabled ? 0.42 : 1 }, style]}
    >
      <View style={[styles.boxWrap, { width: capSize, height: capSize }]}>
        <View
          style={[
            styles.well,
            {
              width: box,
              height: box,
              borderRadius: radius,
              backgroundColor: tokens.well,
              borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)',
            },
          ]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: radius, backgroundColor: accent },
              fillStyle,
            ]}
          />
          <Svg width={box} height={box} viewBox="0 0 100 100" fill="none">
            <AnimatedPath
              d="M23 52 L42 70 L79 30"
              stroke="#FFFFFF"
              strokeWidth={13}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="90"
              animatedProps={checkPathProps}
            />
          </Svg>
        </View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.cap,
            {
              width: capSize,
              height: capSize,
              borderRadius: capRadius,
            },
            capAnimStyle,
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={capRadius}
              surfaceMode={3}
              blurRadius={1}
              refraction={0.38}
              chromatic={0.14}
              edgeReflection={0.44}
              vibrancy={1.18}
              frost={0.04}
              causticStrength={0.10}
              tintColor="rgba(255,255,255,0.04)"
              style={[StyleSheet.absoluteFill, { borderRadius: capRadius }]}
            />
          ) : null}
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <SvgGrad id="cbRim" x1="0" y1="0" x2="0.4" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
                <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0.10" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.58" />
              </SvgGrad>
            </Defs>
            <Rect
              x="2.5"
              y="2.5"
              width="95"
              height="95"
              rx={shape === 'circle' ? 47.5 : 28}
              fill="rgba(255,255,255,0.05)"
              stroke="url(#cbRim)"
              strokeWidth="4"
            />
          </Svg>
        </Animated.View>
      </View>

      {label ? (
        <View style={styles.labelCol}>
          <Text style={[styles.label, { color: tokens.text }]}>{label}</Text>
          {description ? (
            <Text style={[styles.desc, { color: tokens.textMuted }]}>{description}</Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  boxWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  well: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    overflow: 'hidden',
  },
  cap: {
    position: 'absolute',
    overflow: 'hidden',
  },
  labelCol: {
    flexShrink: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  desc: {
    fontSize: 12,
    marginTop: 1,
  },
});

export default GlassCheckbox;
