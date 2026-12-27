import React, { useEffect, useState } from 'react';
import { StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const ACCORDION_SPRING = { damping: 26, stiffness: 340, mass: 0.72 } as const;

interface SmoothAccordionProps {
  expanded: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * 100% UI-Thread Safe Spring Accordion:
 * Uses `hasMeasuredSV` (SharedValue) instead of React `.current` ref inside `useAnimatedStyle`,
 * so dynamic content like AI Priority Summary cards ALWAYS opens and closes smoothly on tap!
 */
export const SmoothAccordion: React.FC<SmoothAccordionProps> = React.memo(
  ({ expanded, style, children }) => {
    const [measuredH, setMeasuredH] = useState(0);
    const hasMeasuredSV = useSharedValue(0);
    const progress = useSharedValue(expanded ? 1 : 0);
    const heightSV = useSharedValue(0);

    const handleContentLayout = (ev: LayoutChangeEvent) => {
      const h = Math.ceil(ev.nativeEvent.layout.height);
      if (h <= 0) return;
      if (hasMeasuredSV.value === 0) {
        hasMeasuredSV.value = 1;
        setMeasuredH(h);
        heightSV.value = expanded ? h : 0;
        progress.value = expanded ? 1 : 0;
        return;
      }
      if (Math.abs(h - measuredH) >= 1) {
        setMeasuredH(h);
        if (expanded) {
          heightSV.value = withSpring(h, ACCORDION_SPRING);
        }
      }
    };

    useEffect(() => {
      if (measuredH <= 0) return;
      if (expanded) {
        progress.value = withTiming(1, {
          duration: 210,
          easing: Easing.out(Easing.cubic),
        });
        heightSV.value = withSpring(measuredH, ACCORDION_SPRING);
      } else {
        progress.value = withTiming(0, {
          duration: 165,
          easing: Easing.inOut(Easing.cubic),
        });
        heightSV.value = withTiming(0, {
          duration: 200,
          easing: Easing.bezier(0.25, 0.9, 0.35, 1),
        });
      }
    }, [expanded, measuredH, heightSV, progress]);

    const outerAnimStyle = useAnimatedStyle(() => {
      if (hasMeasuredSV.value === 0) {
        return expanded ? { opacity: 1 } : { height: 0, opacity: 0, overflow: 'hidden' as const };
      }
      return {
        height: heightSV.value,
        opacity: interpolate(progress.value, [0, 0.25, 1], [0, 0.65, 1]),
        overflow: 'hidden' as const,
      };
    });

    const innerAnimStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: interpolate(progress.value, [0, 1], [-6, 0]) }],
    }));

    return (
      <Animated.View style={[style, outerAnimStyle]}>
        <Animated.View
          onLayout={handleContentLayout}
          style={[
            measuredH > 0 ? styles.absoluteInner : styles.measuringInner,
            innerAnimStyle,
          ]}
        >
          {children}
        </Animated.View>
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

const styles = StyleSheet.create({
  measuringInner: {
    width: '100%',
  },
  absoluteInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
