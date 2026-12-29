import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const SWAP_EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

const SwapChar: React.FC<{
  char: string;
  index: number;
  animate: boolean;
  quick: boolean;
  textStyle?: StyleProp<TextStyle>;
}> = React.memo(({ char, index, animate, quick, textStyle }) => {
  const progress = useSharedValue(animate ? 0 : 1);

  useEffect(() => {
    if (!animate) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    const dur = quick ? 240 : 360;
    progress.value = withDelay(index * 10, withTiming(1, { duration: dur, easing: SWAP_EASE }));
  }, [animate, char, index, progress, quick]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * 3.5 },
      { scale: 0.94 + progress.value * 0.06 },
    ],
  }));

  return (
    <Animated.Text style={[textStyle, animStyle]}>
      {char}
    </Animated.Text>
  );
});

export interface GlassSwapProps {
  children?: React.ReactNode;
  quick?: boolean;
  textStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
}

export const GlassSwap: React.FC<GlassSwapProps> = ({
  children,
  quick = false,
  textStyle,
  style,
}) => {
  const isText = typeof children === 'string' || typeof children === 'number';
  const currentKey = isText ? String(children) : '__node__';
  const prevRef = useRef<string | null>(null);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (prevRef.current === null) {
      prevRef.current = currentKey;
      return;
    }
    if (prevRef.current !== currentKey) {
      prevRef.current = currentKey;
      setTurn((n) => n + 1);
    }
  }, [currentKey]);

  const nodeProgress = useSharedValue(1);
  useEffect(() => {
    if (turn === 0 || isText) return;
    nodeProgress.value = 0;
    nodeProgress.value = withTiming(1, { duration: quick ? 240 : 360, easing: SWAP_EASE });
  }, [turn, isText, nodeProgress, quick]);

  const nodeStyle = useAnimatedStyle(() => ({
    opacity: nodeProgress.value,
    transform: [{ translateY: (1 - nodeProgress.value) * 4 }],
  }));

  if (children === null || children === undefined || typeof children === 'boolean') {
    return null;
  }

  if (isText) {
    const str = String(children);
    const chars = Array.from(str);
    return (
      <View style={[styles.row, style]}>
        {chars.map((ch, i) => (
          <SwapChar
            key={`${turn}-${i}`}
            char={ch}
            index={i}
            animate={turn > 0}
            quick={quick}
            textStyle={textStyle}
          />
        ))}
      </View>
    );
  }

  return <Animated.View style={[styles.row, style, nodeStyle]}>{children}</Animated.View>;
};

// ---------------------------------------------------------------------------
// GlassCounter — Rolling 0-9 drum digits ported from glass-counter.tsx
// ---------------------------------------------------------------------------
const DIGIT_CELL_H = 18;
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const DrumColumn: React.FC<{
  digit: number;
  index: number;
  textStyle?: StyleProp<TextStyle>;
  cellHeight: number;
}> = React.memo(({ digit, index, textStyle, cellHeight }) => {
  const pos = useSharedValue(digit);
  const pop = useSharedValue(1);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      pos.value = digit;
      return;
    }
    pos.value = withDelay(
      Math.min(index * 28, 120),
      withSpring(digit, { damping: 22, stiffness: 280, mass: 0.72 })
    );
    pop.value = withSequence(
      withTiming(0.94, { duration: 70, easing: Easing.out(Easing.quad) }),
      withSpring(1.03, { damping: 14, stiffness: 320 }),
      withTiming(1, { duration: 160 })
    );
  }, [digit, index, pop, pos]);

  const stripStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -pos.value * cellHeight },
      { scale: pop.value },
    ],
  }));

  return (
    <View style={{ height: cellHeight, overflow: 'hidden' }}>
      <Animated.View style={stripStyle}>
        {DIGITS.map((d) => (
          <View key={d} style={{ height: cellHeight, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={[styles.digitText, textStyle, { lineHeight: cellHeight }]}>{d}</Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
});

export interface GlassCounterProps {
  value: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  textStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  cellHeight?: number;
}

export const GlassCounter: React.FC<GlassCounterProps> = ({
  value,
  suffix = '',
  prefix = '',
  decimals = 0,
  textStyle,
  style,
  cellHeight,
}) => {
  const resolvedCellHeight = useMemo(() => {
    if (cellHeight !== undefined) return cellHeight;
    const flat = StyleSheet.flatten(textStyle);
    const fs = typeof flat?.fontSize === 'number' ? flat.fontSize : 13;
    return Math.max(DIGIT_CELL_H, Math.ceil(fs * 1.24));
  }, [cellHeight, textStyle]);
  const formatted = useMemo(() => {
    const fixed = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
    return `${prefix}${fixed}${suffix}`;
  }, [value, decimals, prefix, suffix]);

  const chars = useMemo(() => Array.from(formatted), [formatted]);

  return (
    <View style={[styles.counterRow, style]}>
      {chars.map((ch, idx) => {
        if (ch >= '0' && ch <= '9') {
          return (
            <DrumColumn
              key={`d-${chars.length - idx}`}
              digit={Number(ch)}
              index={idx}
              textStyle={textStyle}
              cellHeight={resolvedCellHeight}
            />
          );
        }
        return (
          <Text key={`s-${idx}`} style={[styles.digitText, textStyle, { lineHeight: resolvedCellHeight }]}>
            {ch}
          </Text>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  digitText: {
    fontVariant: ['tabular-nums'],
    fontSize: 13,
    fontWeight: '600',
  },
});

export default GlassSwap;
