import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import type { MailThemeTokens } from '../theme/tokens';

const SWITCH_SPRING = { damping: 20, stiffness: 360, mass: 0.65 } as const;
const TRACK_W = 51;
const TRACK_H = 31;
const THUMB_SIZE = 27;
const TRAVEL = TRACK_W - THUMB_SIZE - 4;

interface Props {
  value: boolean;
  onValueChange: (next: boolean) => void;
  theme: MailThemeTokens;
  disabled?: boolean;
}

export const IosSwitch: React.FC<Props> = React.memo(
  ({ value, onValueChange, theme, disabled = false }) => {
    const progress = useSharedValue(value ? 1 : 0);
    const pressedScale = useSharedValue(1);

    useEffect(() => {
      progress.value = withSpring(value ? 1 : 0, SWITCH_SPRING);
    }, [value, progress]);

    const offTrackColor =
      theme.mode === 'dark' ? 'rgba(120, 120, 128, 0.36)' : 'rgba(120, 120, 128, 0.18)';
    const onTrackColor = theme.successGreen;

    const trackStyle = useAnimatedStyle(() => ({
      backgroundColor: interpolateColor(
        progress.value,
        [0, 1],
        [offTrackColor, onTrackColor]
      ),
    }));

    const thumbStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: progress.value * TRAVEL },
        { scaleX: pressedScale.value },
      ],
    }));

    return (
      <Pressable
        disabled={disabled}
        onPressIn={() => {
          pressedScale.value = withSpring(1.12, SWITCH_SPRING);
        }}
        onPressOut={() => {
          pressedScale.value = withSpring(1, SWITCH_SPRING);
        }}
        onPress={() => {
          void Haptics.selectionAsync();
          onValueChange(!value);
        }}
        hitSlop={6}
        style={{ opacity: disabled ? 0.45 : 1 }}
      >
        <Animated.View style={[styles.track, trackStyle]}>
          <Animated.View style={[styles.thumb, thumbStyle]} />
        </Animated.View>
      </Pressable>
    );
  }
);

const styles = StyleSheet.create({
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    padding: 2,
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 2px 5px 0px rgba(0, 0, 0, 0.22)',
  },
});


