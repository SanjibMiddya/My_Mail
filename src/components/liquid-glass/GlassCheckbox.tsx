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
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { glassTokens } from './controls/glass/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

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
const CAP_RATIO = 1.24;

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
  swell = 1.16,
  groupId = 'mail_settings',
  style,
}) => {
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;
  const box = BOX_SIZES[size];
  const radius = shape === 'circle' ? box / 2 : box * 0.32;
  const capSize = Math.round(box * CAP_RATIO);
  const capRadius = shape === 'circle' ? capSize / 2 : Math.round(radius * CAP_RATIO);

  const fillSV = useSharedValue<number>(checked ? 1 : 0);
  const pressSV = useSharedValue<number>(0);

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
        if (!disabled) pressSV.value = withSpring(1, { damping: 16, stiffness: 360 });
      }}
      onPressOut={() => {
        pressSV.value = withSpring(0, { damping: 16, stiffness: 300 });
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      style={[styles.row, { opacity: disabled ? 0.42 : 1 }, style]}
    >
      <Animated.View style={[styles.boxWrap, { width: capSize, height: capSize }, capAnimStyle]}>
        {/* Layer 1: Native AGSL Clear Glass Lens BEHIND well (refracts grid around the overhanging cap!) */}
        {HAS_NATIVE_GLASS ? (
          <AdaptiveNativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={capRadius}
            surfaceMode={3}
            blurRadius={0}
            liveTrack={false}
            style={[StyleSheet.absoluteFill, { borderRadius: capRadius }]}
          />
        ) : null}

        {/* Layer 2: Inner Checkbox Well + Vibrant Accent Fill + Self-Drawing White Checkmark */}
        <View
          style={[
            styles.well,
            {
              width: box,
              height: box,
              borderRadius: radius,
              backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
              borderColor: checked
                ? accent
                : isDark
                  ? 'rgba(255,255,255,0.24)'
                  : 'rgba(0,0,0,0.18)',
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

        {/* Layer 3: Translucent Optical Glass Dome Sheen + Specular Hairline Rim ON TOP */}
        <View
          pointerEvents="none"
          style={[
            styles.capOverlay,
            {
              borderRadius: capRadius,
              borderColor: isDark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.82)',
            },
          ]}
        >
          <LinearGradient
            colors={[
              'rgba(255,255,255,0.38)',
              'rgba(255,255,255,0.04)',
              'rgba(0,0,0,0.05)',
              'rgba(255,255,255,0.24)',
            ]}
            locations={[0, 0.36, 0.72, 1]}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </Animated.View>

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
    gap: 12,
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
  capOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1,
    overflow: 'hidden',
  },
  labelCol: {
    flexShrink: 1,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
  desc: {
    fontSize: 12,
    marginTop: 1,
  },
});

export default GlassCheckbox;
