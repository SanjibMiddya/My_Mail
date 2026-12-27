import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SF_FONT } from '../theme/tokens';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';

const SEG_SPRING = { damping: 24, stiffness: 360, mass: 0.72 } as const;

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  icon?: SfMailIconName;
}

interface Props<T extends string> {
  options: ReadonlyArray<SegmentOption<T>>;
  selectedId: T;
  onSelect: (id: T) => void;
  trackBg: string;
  activeBg: string;
  activeTextColor: string;
  inactiveTextColor: string;
  activeIconColor?: string;
  borderRadius?: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export function SmoothSegmentedControl<T extends string>({
  options,
  selectedId,
  onSelect,
  trackBg,
  activeBg,
  activeTextColor,
  inactiveTextColor,
  activeIconColor,
  borderRadius = 12,
  height = 38,
  style,
}: Props<T>): React.ReactElement {
  const [trackW, setTrackW] = useState(0);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === selectedId)
  );
  const indicatorX = useSharedValue(0);
  const pad = 3;
  const count = Math.max(1, options.length);
  const pillW = trackW > pad * 2 ? (trackW - pad * 2) / count : 0;

  useEffect(() => {
    if (pillW > 0) {
      indicatorX.value = withSpring(activeIndex * pillW, SEG_SPRING);
    }
  }, [activeIndex, pillW, indicatorX]);

  const handleLayout = (ev: LayoutChangeEvent) => {
    const w = ev.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackW) > 0.5) {
      setTrackW(w);
      const nextPillW = (w - pad * 2) / count;
      indicatorX.value = activeIndex * nextPillW;
    }
  };

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
  }));

  const innerRadius = Math.max(6, borderRadius - 3);

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.track,
        {
          backgroundColor: trackBg,
          borderRadius,
          height,
          padding: pad,
        },
        style,
      ]}
    >
      {pillW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingPill,
            {
              width: pillW,
              height: height - pad * 2,
              top: pad,
              left: pad,
              borderRadius: innerRadius,
              backgroundColor: activeBg,
            },
            pillAnimStyle,
          ]}
        />
      )}
      {options.map((opt) => {
        const isActive = opt.id === selectedId;
        return (
          <Pressable
            key={opt.id}
            onPress={() => {
              if (!isActive) {
                void Haptics.selectionAsync();
                onSelect(opt.id);
              }
            }}
            style={[styles.btn, { borderRadius: innerRadius }]}
          >
            {opt.icon ? (
              <SfMailIcon
                name={opt.icon}
                size={15}
                color={isActive ? (activeIconColor ?? activeTextColor) : inactiveTextColor}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: isActive ? activeTextColor : inactiveTextColor,
                  fontFamily: SF_FONT.semibold,
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  slidingPill: {
    position: 'absolute',
    boxShadow: '0px 2px 6px -1px rgba(0, 0, 0, 0.16)',
  },
  btn: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    zIndex: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
