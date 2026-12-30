import React, { useCallback, useEffect, useMemo, useRef } from 'react';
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
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { type GlassSurface } from './glass-surface';

export type GlassDateReelMode = 'datetime' | 'date' | 'time';

export interface GlassDateReelValue {
  month: number; // 0..11
  day: number;   // 1..31
  year: number;
  hour: number;  // 1..12
  minute: number;// 0..59
  ampm: 'AM' | 'PM';
}

export interface GlassDateReelProps {
  value: GlassDateReelValue;
  onChange: (next: GlassDateReelValue) => void;
  mode?: GlassDateReelMode;
  minuteStep?: number;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

// EXACT constants from official liquid-glass-main/src/components/liquid-glass/glass-date-reel.tsx!
const ROW_H = 36;
const ANGLE = (20 * Math.PI) / 180;
const DRUM_R = 3.36 * ROW_H; // 120.96px
const CAM_D = 4.0 * ROW_H;   // 144.0px
const FADE_EXP = 1.5;
const VISIBLE_H = ROW_H * 5; // 180px drum window
const SNAP_SPRING = { damping: 28, stiffness: 320, mass: 0.78 } as const;

const DrumRow: React.FC<{
  label: string;
  index: number;
  posSV: SharedValue<number>;
  isDark: boolean;
}> = React.memo(({ label, index, posSV, isDark }) => {
  const animStyle = useAnimatedStyle(() => {
    const diff = index - posSV.value;
    const theta = diff * ANGLE;
    if (Math.abs(theta) >= Math.PI * 0.48) {
      return { opacity: 0, transform: [{ translateY: 0 }, { scaleX: 0 }, { scaleY: 0 }] };
    }
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const p = CAM_D / (CAM_D + DRUM_R * (1 - cos));
    const ty = DRUM_R * sin;
    const op = Math.pow(Math.max(0, cos), FADE_EXP);
    return {
      opacity: op,
      transform: [
        { translateY: ty },
        { scaleX: p },
        { scaleY: p * cos },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.drumItem, animStyle]}>
      <Text
        numberOfLines={1}
        style={[
          styles.drumText,
          { color: isDark ? '#F8FAFC' : '#0F172A' },
        ]}
      >
        {label}
      </Text>
    </Animated.View>
  );
});

const DrumColumn: React.FC<{
  items: readonly string[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  width: number;
  isDark: boolean;
}> = ({ items, selectedIndex, onSelect, width, isDark }) => {
  const count = items.length;
  const maxIdx = Math.max(0, count - 1);
  const posSV = useSharedValue<number>(Math.max(0, Math.min(maxIdx, selectedIndex)));
  const startPos = useSharedValue<number>(selectedIndex);
  const lastHaptic = useSharedValue<number>(selectedIndex);
  const countRef = useRef(count);
  countRef.current = count;

  useEffect(() => {
    const clamped = Math.max(0, Math.min(maxIdx, selectedIndex));
    if (Math.abs(posSV.value - clamped) > 0.01) {
      posSV.value = withSpring(clamped, SNAP_SPRING);
    }
    lastHaptic.value = clamped;
  }, [lastHaptic, maxIdx, posSV, selectedIndex]);

  const fireTick = useCallback(() => {
    void Haptics.selectionAsync();
  }, []);

  const commit = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(countRef.current - 1, Math.round(idx)));
      onSelect(clamped);
    },
    [onSelect]
  );

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(10)
      .onEnd((e, ok) => {
        if (!ok) return;
        const centerY = VISIBLE_H * 0.5;
        const deltaRows = Math.round((e.y - centerY) / ROW_H);
        if (deltaRows === 0) return;
        const next = Math.max(0, Math.min(maxIdx, Math.round(posSV.value) + deltaRows));
        posSV.value = withSpring(next, SNAP_SPRING);
        runOnJS(fireTick)();
        runOnJS(commit)(next);
      });

    const pan = Gesture.Pan()
      .minDistance(3)
      .onBegin(() => {
        startPos.value = posSV.value;
      })
      .onUpdate((e) => {
        const raw = startPos.value - e.translationY / 40;
        // Soft rubber resistance past ends
        let next = raw;
        if (raw < 0) next = raw * 0.35;
        else if (raw > maxIdx) next = maxIdx + (raw - maxIdx) * 0.35;
        posSV.value = next;

        const rounded = Math.max(0, Math.min(maxIdx, Math.round(next)));
        if (rounded !== lastHaptic.value) {
          lastHaptic.value = rounded;
          runOnJS(fireTick)();
        }
      })
      .onEnd((e) => {
        const velRows = -e.velocityY / 44;
        const projected = posSV.value + velRows * 0.14;
        const target = Math.max(0, Math.min(maxIdx, Math.round(projected)));
        if (Math.abs(velRows) > 2.5 && target !== Math.round(posSV.value)) {
          posSV.value = withDecay(
            {
              velocity: velRows,
              deceleration: 0.992,
              clamp: [0, maxIdx],
            },
            () => {
              const snapped = Math.max(0, Math.min(maxIdx, Math.round(posSV.value)));
              posSV.value = withSpring(snapped, SNAP_SPRING);
              runOnJS(commit)(snapped);
            }
          );
        } else {
          posSV.value = withSpring(target, SNAP_SPRING);
          runOnJS(commit)(target);
        }
      });

    return Gesture.Exclusive(tap, pan);
  }, [commit, fireTick, lastHaptic, maxIdx, posSV, startPos]);

  // Only render a crisp local window of rows around the current value? Actually all items <= 60 is super cheap in Reanimated,
  // and for years (15 items) / months (12) / days (31) / hours (12) / mins (12-60) / ampm (2) it stays 120Hz!
  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.colWrap, { width, height: VISIBLE_H }]}>
        {items.map((lbl, idx) => (
          <DrumRow
            key={`${idx}-${lbl}`}
            label={lbl}
            index={idx}
            posSV={posSV}
            isDark={isDark}
          />
        ))}
      </View>
    </GestureDetector>
  );
};

export const GlassDateReel: React.FC<GlassDateReelProps> = ({
  value,
  onChange,
  mode = 'datetime',
  minuteStep = 5,
  isDark = true,
  style,
}) => {
  const days = useMemo(() => {
    const maxDay = new Date(value.year, value.month + 1, 0).getDate();
    return Array.from({ length: maxDay }, (_, i) => String(i + 1));
  }, [value.month, value.year]);

  const years = useMemo(() => {
    const start = Math.min(value.year - 2, 2024);
    return Array.from({ length: 12 }, (_, i) => String(start + i));
  }, [value.year]);

  const hours = useMemo(() => Array.from({ length: 12 }, (_, i) => String(i + 1)), []);

  const minutes = useMemo(() => {
    const step = Math.max(1, minuteStep);
    const arr: string[] = [];
    for (let m = 0; m < 60; m += step) {
      arr.push(String(m).padStart(2, '0'));
    }
    return arr;
  }, [minuteStep]);

  const ampmItems = useMemo(() => ['AM', 'PM'] as const, []);

  const showDate = mode === 'datetime' || mode === 'date';
  const showTime = mode === 'datetime' || mode === 'time';

  const yearIdx = Math.max(0, years.indexOf(String(value.year)));
  const minIdx = Math.max(0, Math.min(minutes.length - 1, Math.round(value.minute / Math.max(1, minuteStep))));
  const dayIdx = Math.max(0, Math.min(days.length - 1, value.day - 1));

  return (
    <View style={[styles.container, style]}>
      {/* Flat crisp selection band across all wheels (matches website DATE_REEL!) */}
      <View
        pointerEvents="none"
        style={[
          styles.band,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.055)',
          },
        ]}
      />

      <View style={styles.columnsRow}>
        {showDate ? (
          <>
            <DrumColumn
              items={MONTHS}
              selectedIndex={value.month}
              width={mode === 'date' ? 84 : 58}
              isDark={isDark}
              onSelect={(idx) => onChange({ ...value, month: idx })}
            />
            <DrumColumn
              items={days}
              selectedIndex={dayIdx}
              width={mode === 'date' ? 66 : 44}
              isDark={isDark}
              onSelect={(idx) => onChange({ ...value, day: idx + 1 })}
            />
            <DrumColumn
              items={years}
              selectedIndex={yearIdx}
              width={mode === 'date' ? 86 : 64}
              isDark={isDark}
              onSelect={(idx) => onChange({ ...value, year: Number(years[idx] ?? value.year) })}
            />
          </>
        ) : null}

        {showTime ? (
          <>
            <DrumColumn
              items={hours}
              selectedIndex={Math.max(0, Math.min(11, value.hour - 1))}
              width={mode === 'time' ? 72 : 42}
              isDark={isDark}
              onSelect={(idx) => onChange({ ...value, hour: idx + 1 })}
            />
            <DrumColumn
              items={minutes}
              selectedIndex={minIdx}
              width={mode === 'time' ? 72 : 44}
              isDark={isDark}
              onSelect={(idx) => onChange({ ...value, minute: Number(minutes[idx] ?? 0) })}
            />
            <DrumColumn
              items={ampmItems}
              selectedIndex={value.ampm === 'PM' ? 1 : 0}
              width={mode === 'time' ? 72 : 46}
              isDark={isDark}
              onSelect={(idx) => onChange({ ...value, ampm: idx === 1 ? 'PM' : 'AM' })}
            />
          </>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: VISIBLE_H,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  band: {
    position: 'absolute',
    left: 6,
    right: 6,
    top: (VISIBLE_H - ROW_H) * 0.5,
    height: ROW_H,
    borderRadius: 11,
  },
  columnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  colWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  drumItem: {
    position: 'absolute',
    height: ROW_H,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drumText: {
    fontSize: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.25,
  },
});

export default GlassDateReel;
