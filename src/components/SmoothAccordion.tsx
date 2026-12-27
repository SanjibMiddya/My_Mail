import React, { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

interface SmoothAccordionProps {
  expanded: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Bulletproof Accordion (ZERO Reanimated 4 + Fabric opacity conflict, ZERO 0px lock!):
 * Uses clean normal-flow conditional mount with a single `FadeIn` entrance (NO competing
 * `useAnimatedStyle` opacity on the same View, NO `exiting` Fabric unmount crash!).
 */
export const SmoothAccordion: React.FC<SmoothAccordionProps> = React.memo(
  ({ expanded, style, children }) => {
    if (!expanded) return null;

    return (
      <Animated.View entering={FadeIn.duration(180)} style={style}>
        <View collapsable={false}>{children}</View>
      </Animated.View>
    );
  }
);

interface RotatingChevronProps {
  expanded: boolean;
  collapsedAngleDeg?: number;
  expandedAngleDeg?: number;
  children: React.ReactNode;
}

export const SmoothRotatingChevron: React.FC<RotatingChevronProps> = React.memo(
  ({ expanded, collapsedAngleDeg = -90, expandedAngleDeg = 0, children }) => {
    const rot = useSharedValue(expanded ? expandedAngleDeg : collapsedAngleDeg);

    useEffect(() => {
      rot.value = withSpring(expanded ? expandedAngleDeg : collapsedAngleDeg, {
        damping: 22,
        stiffness: 360,
        mass: 0.68,
      });
    }, [expanded, collapsedAngleDeg, expandedAngleDeg, rot]);

    const animStyle = useAnimatedStyle(() => ({
      transform: [{ rotate: `${rot.value}deg` }],
    }));

    return <Animated.View style={animStyle}>{children}</Animated.View>;
  }
);
