import React, { useCallback, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGrad, Rect, Stop } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { glassTokens } from './controls/glass/tokens';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export interface GlassSwitchProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  description?: string;
  isDark?: boolean;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  labelSide?: 'left' | 'right';
  disabled?: boolean;
  lensScale?: number;
  knobBounce?: number;
  groupId?: string;
  style?: StyleProp<ViewStyle>;
}

const TRACK = { w: 137, h: 60 };
const KNOB = { w: 81, h: 51 };
const PAD = (TRACK.h - KNOB.h) / 2;
const HEIGHTS = { sm: 22, md: 28, lg: 36 } as const;

export const GlassSwitch: React.FC<GlassSwitchProps> = ({
  checked = false,
  onChange,
  label,
  description,
  isDark = true,
  color,
  size = 'md',
  labelSide = 'right',
  disabled = false,
  lensScale = 1.55,
  knobBounce = 0.3,
  groupId = 'mail_settings',
  style,
}) => {
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;

  const unit = HEIGHTS[size] / TRACK.h;
  const trackW = TRACK.w * unit;
  const trackH = TRACK.h * unit;
  const knobW = KNOB.w * unit;
  const knobH = KNOB.h * unit;
  const pad = PAD * unit;
  const travel = (TRACK.w - KNOB.w - PAD * 2) * unit;

  const pos = useSharedValue(checked ? 1 : 0);
  const press = useSharedValue(0);
  const startPos = useSharedValue(checked ? 1 : 0);
  const movedSV = useSharedValue(0);

  const damping = Math.max(10, 22 * (1 - knobBounce * 0.55));

  useEffect(() => {
    pos.value = withSpring(checked ? 1 : 0, { damping, stiffness: 260, mass: 0.72 });
  }, [checked, damping, pos]);

  const commit = useCallback(
    (next: boolean) => {
      if (disabled) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onChange?.(next);
    },
    [disabled, onChange]
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(!disabled)
      .minDistance(0)
      .onBegin(() => {
        movedSV.value = 0;
        startPos.value = pos.value;
        press.value = withSpring(1, { damping: 16, stiffness: 360, mass: 0.65 });
      })
      .onUpdate((e) => {
        if (Math.abs(e.translationX) > 3) {
          movedSV.value = 1;
        }
        const nextPos = Math.max(0, Math.min(1, startPos.value + e.translationX / Math.max(travel, 1)));
        pos.value = nextPos;
      })
      .onEnd((e) => {
        const flickRight = e.velocityX > 180;
        const flickLeft = e.velocityX < -180;
        let next: boolean;
        if (movedSV.value === 0) {
          next = !checked;
          press.value = withSequence(
            withTiming(1, { duration: 110 }),
            withSpring(0, { damping: 16, stiffness: 280 })
          );
        } else if (flickRight) {
          next = true;
        } else if (flickLeft) {
          next = false;
        } else {
          next = pos.value > 0.5;
        }
        pos.value = withSpring(next ? 1 : 0, { damping, stiffness: 260, mass: 0.72 });
        if (next !== checked) {
          runOnJS(commit)(next);
        }
      })
      .onFinalize(() => {
        if (movedSV.value === 1) {
          press.value = withSpring(0, { damping: 16, stiffness: 280 });
        }
      });
    return pan;
  }, [checked, commit, damping, disabled, movedSV, pos, press, startPos, travel]);

  const trackAnimStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(pos.value, [0, 1], [tokens.track, accent]),
  }));

  const knobWGlass = knobW * lensScale;
  const knobHGlass = knobH * lensScale;

  const knobAnimStyle = useAnimatedStyle(() => {
    const w = interpolate(press.value, [0, 1], [knobW, knobWGlass]);
    const h = interpolate(press.value, [0, 1], [knobH, knobHGlass]);
    const cx = pad + knobW / 2 + pos.value * travel;
    const cy = trackH / 2;
    return {
      width: w,
      height: h,
      borderRadius: h / 2,
      left: cx - w / 2,
      top: cy - h / 2,
    };
  });

  const restPillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 0.55, 1], [1, 0.25, 0]),
  }));

  const glassRimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 0.35, 1], [0, 0.75, 1]),
  }));

  const control = (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityRole="switch"
        accessibilityState={{ checked, disabled }}
        style={[
          styles.trackWrap,
          { width: trackW, height: trackH, opacity: disabled ? 0.42 : 1 },
        ]}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: trackH / 2 },
            trackAnimStyle,
          ]}
        />

        <Animated.View pointerEvents="none" style={[styles.knob, knobAnimStyle]}>
          {HAS_NATIVE_GLASS ? (
            <Animated.View style={[StyleSheet.absoluteFill, glassRimStyle]}>
              <NativeGlass
                groupId={groupId}
                isDark={isDark}
                cornerRadius={knobHGlass / 2}
                surfaceMode={3}
                blurRadius={2}
                refraction={0.62}
                chromatic={0.22}
                edgeReflection={0.55}
                vibrancy={1.25}
                frost={0.04}
                causticStrength={0.14}
                rimMirrorStrength={0.22}
                tintColor="rgba(255,255,255,0.06)"
                style={[StyleSheet.absoluteFill, { borderRadius: knobHGlass / 2 }]}
              />
            </Animated.View>
          ) : null}

          <Animated.View style={[StyleSheet.absoluteFill, glassRimStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 62" preserveAspectRatio="none">
              <Defs>
                <SvgGrad id="swRim" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
                  <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity="0.18" />
                  <Stop offset="0.72" stopColor="#FFFFFF" stopOpacity="0.12" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.82" />
                </SvgGrad>
              </Defs>
              <Rect
                x="1.5"
                y="1.5"
                width="97"
                height="59"
                rx="29.5"
                fill="rgba(255,255,255,0.10)"
                stroke="url(#swRim)"
                strokeWidth="3"
              />
            </Svg>
          </Animated.View>

          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              styles.restPill,
              { borderRadius: knobH / 2 },
              restPillStyle,
            ]}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );

  if (!label) {
    return <View style={[styles.inline, style]}>{control}</View>;
  }

  return (
    <View
      style={[
        styles.labeledRow,
        labelSide === 'left' ? styles.rowReverse : undefined,
        style,
      ]}
    >
      {control}
      <View style={styles.labelCol}>
        <Text style={[styles.labelText, { color: tokens.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.descText, { color: tokens.textMuted }]}>{description}</Text>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  inline: {
    alignSelf: 'flex-start',
  },
  labeledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowReverse: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    width: '100%',
  },
  labelCol: {
    flexShrink: 1,
  },
  labelText: {
    fontSize: 14,
    fontWeight: '600',
  },
  descText: {
    fontSize: 12,
    marginTop: 1,
  },
  trackWrap: {
    position: 'relative',
    overflow: 'visible',
    justifyContent: 'center',
  },
  knob: {
    position: 'absolute',
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
  },
  restPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.08)',
  },
});

export default GlassSwitch;
