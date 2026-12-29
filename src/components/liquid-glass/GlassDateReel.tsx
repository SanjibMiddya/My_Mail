import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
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

export type GlassDateReelMode = 'datetime' | 'date' | 'time';

export interface GlassDateReelValue {
  month: number; // 0..11
  day: number; // 1..31
  year: number;
  hour: number; // 1..12
  minute: number; // 0..55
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
const ROW_H = 34;
const VISIBLE_ROWS = 5;
const WHEEL_H = ROW_H * VISIBLE_ROWS;
const PAD_V = ROW_H * 2;

const ReelColumn: React.FC<{
  options: readonly string[];
  selectedIndex: number;
  width: number;
  isDark: boolean;
  onSelectIndex: (idx: number) => void;
}> = React.memo(({ options, selectedIndex, width, isDark, onSelectIndex }) => {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastIdx = useRef(selectedIndex);
  const didInitScroll = useRef(false);

  useEffect(() => {
    if (!didInitScroll.current) return;
    if (lastIdx.current !== selectedIndex) {
      lastIdx.current = selectedIndex;
      scrollRef.current?.scrollTo({ y: selectedIndex * ROW_H, animated: true });
    }
  }, [selectedIndex]);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      const idx = Math.max(0, Math.min(options.length - 1, Math.round(y / ROW_H)));
      if (idx !== lastIdx.current) {
        lastIdx.current = idx;
        void Haptics.selectionAsync();
        onSelectIndex(idx);
      }
    },
    [onSelectIndex, options.length]
  );

  const ink = isDark ? '#F8FAFC' : '#111827';
  const dim = isDark ? 'rgba(226,232,240,0.34)' : 'rgba(17,24,39,0.30)';

  return (
    <View style={{ width, height: WHEEL_H, overflow: 'hidden' }}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        snapToInterval={ROW_H}
        decelerationRate="fast"
        onLayout={() => {
          if (!didInitScroll.current) {
            didInitScroll.current = true;
            scrollRef.current?.scrollTo({ y: selectedIndex * ROW_H, animated: false });
          }
        }}
        onMomentumScrollEnd={onMomentumEnd}
        contentContainerStyle={{ paddingVertical: PAD_V }}
      >
        {options.map((label, idx) => {
          const dist = Math.abs(idx - selectedIndex);
          const scale = dist === 0 ? 1 : dist === 1 ? 0.90 : 0.78;
          return (
            <View key={`${label}-${idx}`} style={[styles.cell, { height: ROW_H }]}>
              <Text
                style={[
                  styles.cellText,
                  {
                    color: dist === 0 ? ink : dim,
                    fontWeight: dist === 0 ? '700' : '500',
                    transform: [{ scale }],
                  },
                ]}
              >
                {label}
              </Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
});

export const GlassDateReel: React.FC<GlassDateReelProps> = ({
  value,
  onChange,
  mode = 'datetime',
  minuteStep = 5,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const days = useMemo(() => Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')), []);
  const years = useMemo(() => ['2025', '2026', '2027', '2028', '2029'], []);
  const hours = useMemo(() => Array.from({ length: 12 }, (_, i) => String(i + 1)), []);
  const minutes = useMemo(() => {
    const out: string[] = [];
    for (let m = 0; m < 60; m += Math.max(1, minuteStep)) {
      out.push(String(m).padStart(2, '0'));
    }
    return out;
  }, [minuteStep]);
  const meridiems = useMemo(() => ['AM', 'PM'] as const, []);

  const yearIdx = Math.max(0, years.indexOf(String(value.year)));
  const minIdx = Math.max(
    0,
    Math.min(minutes.length - 1, Math.round(value.minute / Math.max(1, minuteStep)))
  );

  const bandBg = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.06)';
  const outerBg = isDark ? 'rgba(26,28,34,0.72)' : 'rgba(255,255,255,0.78)';

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : outerBg,
          borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.09)',
        },
        style,
      ]}
    >
      {HAS_NATIVE_GLASS ? (
        <NativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={22}
          surfaceMode={surfaceMode}
          blurRadius={14}
          refraction={0.30}
          chromatic={0.08}
          edgeReflection={0.28}
          frost={isDark ? 0.40 : 0.52}
          tintColor={outerBg}
          style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
        />
      ) : null}

      {/* Center Selection Band across all reels */}
      <View
        pointerEvents="none"
        style={[
          styles.band,
          {
            top: PAD_V,
            height: ROW_H,
            backgroundColor: bandBg,
            borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.08)',
          },
        ]}
      />

      <View style={styles.reelsRow}>
        {mode !== 'time' ? (
          <>
            <ReelColumn
              options={MONTHS}
              selectedIndex={Math.max(0, Math.min(11, value.month))}
              width={52}
              isDark={isDark}
              onSelectIndex={(month) => onChange({ ...value, month })}
            />
            <ReelColumn
              options={days}
              selectedIndex={Math.max(0, Math.min(30, value.day - 1))}
              width={40}
              isDark={isDark}
              onSelectIndex={(idx) => onChange({ ...value, day: idx + 1 })}
            />
            <ReelColumn
              options={years}
              selectedIndex={yearIdx}
              width={56}
              isDark={isDark}
              onSelectIndex={(idx) => onChange({ ...value, year: Number(years[idx] ?? value.year) })}
            />
          </>
        ) : null}

        {mode !== 'date' ? (
          <>
            <ReelColumn
              options={hours}
              selectedIndex={Math.max(0, Math.min(11, value.hour - 1))}
              width={38}
              isDark={isDark}
              onSelectIndex={(idx) => onChange({ ...value, hour: idx + 1 })}
            />
            <ReelColumn
              options={minutes}
              selectedIndex={minIdx}
              width={40}
              isDark={isDark}
              onSelectIndex={(idx) => onChange({ ...value, minute: Number(minutes[idx] ?? value.minute) })}
            />
            <ReelColumn
              options={meridiems}
              selectedIndex={value.ampm === 'PM' ? 1 : 0}
              width={44}
              isDark={isDark}
              onSelectIndex={(idx) => onChange({ ...value, ampm: meridiems[idx] ?? 'AM' })}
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
    height: WHEEL_H,
    borderRadius: 22,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    justifyContent: 'center',
  },
  band: {
    position: 'absolute',
    left: 10,
    right: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth * 1.2,
  },
  reelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: {
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
});

export default GlassDateReel;
