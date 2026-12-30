import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import { runOnJS } from 'react-native-reanimated';
import {
  isLiquidGlassControlAvailable,
  LiquidGlassControlView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { glassTokens } from './controls/glass/tokens';
import { GlassCounter } from './GlassSwap';

const HAS_NATIVE_CONTROL = isLiquidGlassControlAvailable();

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

const TRACK_HEIGHTS = { sm: 8, md: 12, lg: 16, xl: 22 } as const;
const PAD_H = 30;
const HOST_H = 54;

export const GlassRangeSlider: React.FC<GlassRangeSliderProps> = ({
  value = 50,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  suffix = '%',
  isDark = true,
  color,
  size = 'md',
  showValue = true,
  restFrost = 1,
  groupId = 'mail_settings',
  style,
}) => {
  const mode = useGlassStyleMode();
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;
  const trackH = TRACK_HEIGHTS[size];

  const [hostW, setHostW] = useState(280);
  const trackW = Math.max(80, hostW - PAD_H * 2);

  const [isPressed, setIsPressed] = useState(false);
  const [scrubFrac, setScrubFrac] = useState<number | null>(null);
  const [stretch, setStretch] = useState(0);
  const lastEmittedRef = useRef<number>(value);

  const normFromValue = useCallback(
    (v: number) => Math.max(0, Math.min(1, (v - min) / Math.max(max - min, 0.0001))),
    [max, min]
  );

  const emitFraction = useCallback(
    (f: number, haptic = false) => {
      const clamped = Math.max(0, Math.min(1, f));
      const raw = min + clamped * (max - min);
      const stepped = Math.max(min, Math.min(max, Math.round(raw / step) * step));
      if (stepped !== lastEmittedRef.current) {
        lastEmittedRef.current = stepped;
        if (haptic) void Haptics.selectionAsync();
        onChange?.(stepped);
      }
    },
    [max, min, onChange, step]
  );

  const handleTapAtX = useCallback(
    (x: number) => {
      const f = Math.max(0, Math.min(1, (x - PAD_H) / Math.max(trackW, 1)));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      emitFraction(f, false);
    },
    [emitFraction, trackW]
  );

  const handleDragAtX = useCallback(
    (x: number, vx: number) => {
      const f = Math.max(0, Math.min(1, (x - PAD_H) / Math.max(trackW, 1)));
      setScrubFrac(f);
      setStretch(Math.max(-1, Math.min(1, vx / 1200)));
      emitFraction(f, false);
    },
    [emitFraction, trackW]
  );

  const handleEnd = useCallback(() => {
    setIsPressed(false);
    setScrubFrac(null);
    setStretch(0);
  }, []);

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(12)
      .onEnd((e, ok) => {
        if (ok) runOnJS(handleTapAtX)(e.x);
      });

    const pan = Gesture.Pan()
      .minDistance(3)
      .onBegin((e) => {
        runOnJS(setIsPressed)(true);
        runOnJS(handleDragAtX)(e.x, 0);
      })
      .onUpdate((e) => {
        runOnJS(handleDragAtX)(e.x, e.velocityX);
      })
      .onFinalize(() => {
        runOnJS(handleEnd)();
      });

    return Gesture.Exclusive(tap, pan);
  }, [handleDragAtX, handleEnd, handleTapAtX]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 80) setHostW(w);
  }, []);

  const displayFrac = scrubFrac !== null ? scrubFrac : normFromValue(value);
  const useNative = HAS_NATIVE_CONTROL && mode !== 'solid';

  return (
    <View style={[styles.wrap, style]}>
      {label || showValue ? (
        <View style={styles.header}>
          <Text style={[styles.label, { color: tokens.text }]}>{label ?? ''}</Text>
          {showValue ? (
            <GlassCounter
              value={Math.round(min + displayFrac * (max - min))}
              suffix={suffix}
              textStyle={{ fontSize: 13.5, fontWeight: '700', color: tokens.textMuted }}
            />
          ) : null}
        </View>
      ) : null}

      <GestureDetector gesture={gesture}>
        <View
          onLayout={onLayout}
          accessibilityRole="adjustable"
          style={[styles.trackHost, { height: HOST_H, marginHorizontal: -PAD_H }]}
        >
          {useNative ? (
            <LiquidGlassControlView
              groupId={groupId}
              controlType="slider"
              isDark={isDark}
              accentColor={accent}
              trackWidth={trackW}
              trackHeight={trackH}
              value={displayFrac}
              directScrub={scrubFrac !== null}
              pressed={isPressed}
              stretch={stretch}
              restFrost={restFrost}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View
              style={{
                width: trackW,
                height: trackH,
                borderRadius: trackH / 2,
                backgroundColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.10)',
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: `${Math.round(displayFrac * 100)}%`,
                  height: '100%',
                  backgroundColor: accent,
                }}
              />
            </View>
          )}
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
    marginBottom: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  trackHost: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
});

export default GlassRangeSlider;
