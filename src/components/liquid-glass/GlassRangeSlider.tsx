import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGrad, Rect, Stop } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { glassTokens } from './controls/glass/tokens';
import { GlassCounter } from './GlassSwap';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export interface GlassRangeSliderProps {
  value?: number;
  onChange?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  suffix?: string;
  isDark?: boolean;
  color?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showValue?: boolean;
  restFrost?: number;
  lensScale?: number;
  groupId?: string;
  style?: StyleProp<ViewStyle>;
}

const TRACK = 32;
const LENS = { w: 245, h: 120 };
const REST = { w: 132, h: 68 };
const TRACK_HEIGHTS = { sm: 8, md: 12, lg: 16, xl: 22 } as const;

export const GlassRangeSlider: React.FC<GlassRangeSliderProps> = ({
  value = 50,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  suffix = '',
  isDark = true,
  color,
  size = 'md',
  showValue = true,
  restFrost = 1,
  lensScale = 0.85,
  groupId = 'mail_settings',
  style,
}) => {
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;
  const [trackW, setTrackW] = useState(260);

  const unit = TRACK_HEIGHTS[size] / TRACK;
  const trackH = TRACK_HEIGHTS[size];
  const restW = REST.w * unit;
  const restH = REST.h * unit;
  const lensW = LENS.w * unit * Math.max(0.57, Math.min(1, lensScale));
  const lensH = LENS.h * unit * Math.max(0.57, Math.min(1, lensScale));
  const areaH = Math.max(restH + 10, 34);

  const fractionOf = (v: number) =>
    max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0;

  const frac = useSharedValue(fractionOf(value));
  const press = useSharedValue(0);
  const stretch = useSharedValue(0);
  const startFrac = useSharedValue(fractionOf(value));
  const lastStepVal = useSharedValue(value);

  useEffect(() => {
    if (press.value < 0.05) {
      frac.value = withSpring(fractionOf(value), { damping: 24, stiffness: 280, mass: 0.7 });
    }
  }, [value, min, max, frac, press]);

  const emitValue = useCallback(
    (nextVal: number, tick: boolean) => {
      if (tick) {
        void Haptics.selectionAsync();
      }
      onChange?.(nextVal);
    },
    [onChange]
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(0)
      .onBegin((e) => {
        press.value = withSpring(1, { damping: 16, stiffness: 320, mass: 0.68 });
        const tappedFrac = Math.max(0, Math.min(1, e.x / Math.max(trackW, 1)));
        const thumbCenterX = frac.value * trackW;
        if (Math.abs(e.x - thumbCenterX) > restW * 0.7) {
          frac.value = withSpring(tappedFrac, { damping: 22, stiffness: 300 });
          startFrac.value = tappedFrac;
          const raw = min + tappedFrac * (max - min);
          const snapped = Math.max(min, Math.min(max, Math.round((raw - min) / step) * step + min));
          lastStepVal.value = snapped;
          runOnJS(emitValue)(snapped, true);
        } else {
          startFrac.value = frac.value;
        }
      })
      .onUpdate((e) => {
        const nextF = Math.max(0, Math.min(1, startFrac.value + e.translationX / Math.max(trackW, 1)));
        frac.value = nextF;
        const vStretch = Math.max(-0.08, Math.min(0.08, e.velocityX * 0.000045));
        stretch.value = vStretch;

        const raw = min + nextF * (max - min);
        const snapped = Math.max(min, Math.min(max, Math.round((raw - min) / step) * step + min));
        if (snapped !== lastStepVal.value) {
          lastStepVal.value = snapped;
          runOnJS(emitValue)(snapped, true);
        }
      })
      .onFinalize(() => {
        press.value = withSpring(0, { damping: 16, stiffness: 280 });
        stretch.value = withTiming(0, { duration: 180 });
      });
    return pan;
  }, [emitValue, frac, lastStepVal, max, min, press, restW, startFrac, step, stretch, trackW]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackW(Math.max(60, e.nativeEvent.layout.width));
  }, []);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${frac.value * 100}%`,
  }));

  const thumbStyle = useAnimatedStyle(() => {
    const w = interpolate(press.value, [0, 1], [restW, lensW]);
    const h = interpolate(press.value, [0, 1], [restH, lensH]);
    const inset = (w / 2) * (1 - 0.35 * press.value);
    const rawCx = frac.value * trackW;
    const cx = Math.max(inset, Math.min(trackW - inset, rawCx));
    const absS = Math.abs(stretch.value);
    return {
      width: w,
      height: h,
      borderRadius: h / 2,
      left: cx - w / 2,
      top: areaH / 2 - h / 2,
      transform: [
        { scaleX: 1 + absS * 1.15 },
        { scaleY: 1 - absS * 0.5 },
      ],
    };
  });

  const restPillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 0.55, 1], [restFrost, restFrost * 0.2, 0]),
  }));

  const lensRimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 0.35, 1], [1 - restFrost, 0.78, 1]),
  }));

  return (
    <View style={[styles.wrap, style]}>
      {label || showValue ? (
        <View style={styles.header}>
          {label ? (
            <Text style={[styles.label, { color: tokens.text }]}>{label}</Text>
          ) : (
            <View />
          )}
          {showValue ? (
            <GlassCounter
              value={value}
              suffix={suffix}
              textStyle={{ color: tokens.textMuted, fontSize: 13, fontWeight: '600' }}
            />
          ) : null}
        </View>
      ) : null}

      <GestureDetector gesture={gesture}>
        <View onLayout={onLayout} style={[styles.trackArea, { height: areaH }]}>
          <View
            pointerEvents="none"
            style={[
              styles.track,
              {
                height: trackH,
                borderRadius: trackH / 2,
                backgroundColor: tokens.track,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.fill,
                {
                  borderRadius: trackH / 2,
                  backgroundColor: accent,
                },
                fillStyle,
              ]}
            />
          </View>

          <Animated.View pointerEvents="none" style={[styles.thumb, thumbStyle]}>
            {HAS_NATIVE_GLASS ? (
              <Animated.View style={[StyleSheet.absoluteFill, lensRimStyle]}>
                <NativeGlass
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={lensH / 2}
                  surfaceMode={3}
                  blurRadius={2}
                  refraction={0.65}
                  chromatic={0.22}
                  edgeReflection={0.56}
                  vibrancy={1.25}
                  frost={0.03}
                  causticStrength={0.14}
                  rimMirrorStrength={0.22}
                  tintColor="rgba(255,255,255,0.06)"
                  style={[StyleSheet.absoluteFill, { borderRadius: lensH / 2 }]}
                />
              </Animated.View>
            ) : null}

            <Animated.View style={[StyleSheet.absoluteFill, lensRimStyle]}>
              <Svg width="100%" height="100%" viewBox="0 0 120 60" preserveAspectRatio="none">
                <Defs>
                  <SvgGrad id="slRim" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.96" />
                    <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity="0.16" />
                    <Stop offset="0.7" stopColor="#FFFFFF" stopOpacity="0.10" />
                    <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.82" />
                  </SvgGrad>
                </Defs>
                <Rect
                  x="1.5"
                  y="1.5"
                  width="117"
                  height="57"
                  rx="28.5"
                  fill="rgba(255,255,255,0.08)"
                  stroke="url(#slRim)"
                  strokeWidth="3"
                />
              </Svg>
            </Animated.View>

            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                styles.restThumb,
                { borderRadius: restH / 2 },
                restPillStyle,
              ]}
            />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  trackArea: {
    width: '100%',
    justifyContent: 'center',
    overflow: 'visible',
  },
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
  thumb: {
    position: 'absolute',
    overflow: 'hidden',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
  },
  restThumb: {
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.08)',
  },
});

export default GlassRangeSlider;
