import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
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

const HAS_NATIVE_CONTROL = isLiquidGlassControlAvailable();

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

const SIZES = {
  sm: { w: 46, h: 24, padH: 14, padV: 12 },
  md: { w: 56, h: 30, padH: 16, padV: 14 },
  lg: { w: 66, h: 36, padH: 18, padV: 16 },
} as const;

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
  groupId = 'mail_settings',
  style,
}) => {
  const mode = useGlassStyleMode();
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;
  const s = SIZES[size];
  const hostW = s.w + s.padH * 2;
  const hostH = s.h + s.padV * 2;

  const [isPressed, setIsPressed] = useState(false);
  const [scrubVal, setScrubVal] = useState<number | null>(null);
  const [stretch, setStretch] = useState(0);

  const toggle = useCallback(() => {
    if (disabled) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange?.(!checked);
  }, [checked, disabled, onChange]);

  const commitDrag = useCallback(
    (finalFrac: number) => {
      setIsPressed(false);
      setScrubVal(null);
      setStretch(0);
      if (disabled) return;
      const next = finalFrac >= 0.5;
      if (next !== checked) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onChange?.(next);
      }
    },
    [checked, disabled, onChange]
  );

  const updateDrag = useCallback(
    (tx: number, vx: number) => {
      const start = checked ? 1 : 0;
      const frac = Math.max(0, Math.min(1, start + tx / Math.max(s.w - s.h, 16)));
      setScrubVal(frac);
      setStretch(Math.max(-1, Math.min(1, vx / 900)));
    },
    [checked, s.h, s.w]
  );

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .enabled(!disabled)
      .maxDistance(14)
      .onEnd((_, ok) => {
        if (ok) runOnJS(toggle)();
      });

    const pan = Gesture.Pan()
      .enabled(!disabled)
      .minDistance(6)
      .onBegin(() => {
        runOnJS(setIsPressed)(true);
      })
      .onUpdate((e) => {
        runOnJS(updateDrag)(e.translationX, e.velocityX);
      })
      .onEnd((e) => {
        const start = checked ? 1 : 0;
        const frac = Math.max(0, Math.min(1, start + e.translationX / Math.max(s.w - s.h, 16)));
        runOnJS(commitDrag)(frac);
      })
      .onFinalize((_, ok) => {
        if (!ok) {
          runOnJS(setIsPressed)(false);
          runOnJS(setScrubVal)(null);
          runOnJS(setStretch)(0);
        }
      });

    return Gesture.Exclusive(tap, pan);
  }, [checked, commitDrag, disabled, s.h, s.w, toggle, updateDrag]);

  const useNative = HAS_NATIVE_CONTROL && mode !== 'solid';
  const displayVal = scrubVal !== null ? scrubVal : checked ? 1 : 0;

  const trackEl = (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityRole="switch"
        accessibilityState={{ checked, disabled }}
        style={[
          styles.controlBox,
          {
            width: hostW,
            height: hostH,
            marginHorizontal: -s.padH + 2,
            marginVertical: -s.padV + 4,
          },
        ]}
      >
        {useNative ? (
          <LiquidGlassControlView
            groupId={groupId}
            controlType="switch"
            isDark={isDark}
            accentColor={accent}
            trackWidth={s.w}
            trackHeight={s.h}
            value={displayVal}
            directScrub={scrubVal !== null}
            pressed={isPressed}
            stretch={stretch}
            restFrost={1.0}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View
            style={{
              width: s.w,
              height: s.h,
              borderRadius: s.h / 2,
              backgroundColor: checked ? accent : isDark ? '#3A3D45' : '#D1D5DB',
              padding: 3,
              justifyContent: 'center',
              alignItems: checked ? 'flex-end' : 'flex-start',
            }}
          >
            <View
              style={{
                width: s.h - 6,
                height: s.h - 6,
                borderRadius: (s.h - 6) / 2,
                backgroundColor: '#FFFFFF',
              }}
            />
          </View>
        )}
      </View>
    </GestureDetector>
  );

  const labelEl = label ? (
    <GestureDetector
      gesture={Gesture.Tap()
        .enabled(!disabled)
        .onEnd((_, ok) => {
          if (ok) runOnJS(toggle)();
        })}
    >
      <View style={styles.labelCol}>
        <Text style={[styles.label, { color: tokens.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.desc, { color: tokens.textMuted }]}>{description}</Text>
        ) : null}
      </View>
    </GestureDetector>
  ) : null;

  return (
    <View style={[styles.row, { opacity: disabled ? 0.45 : 1 }, style]}>
      {labelSide === 'left' && labelEl}
      {trackEl}
      {labelSide === 'right' && labelEl}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  controlBox: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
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

export default GlassSwitch;
