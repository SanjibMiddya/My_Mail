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

interface SmoothAccordionProps {
  expanded: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

const ACCORDION_EASE = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Bulletproof 120Hz Smooth Height Accordion (ZERO Reanimated 4 + Fabric conflict, ZERO 0px lock):
 * - Measures real content height via `onLayout` in an unclipped inner container.
 * - Smoothly animates height `0 <-> measuredH`, opacity `0 <-> 1`, and subtle `-6 -> 0` slide
 *   with critically-damped Apple timing (ZERO `entering`/`exiting` collision!).
 */
export const SmoothAccordion: React.FC<SmoothAccordionProps> = React.memo(
  ({ expanded, style, children }) => {
    const [measuredH, setMeasuredH] = useState(0);
    const hasMeasuredSV = useSharedValue(0);
    const contentHeightSV = useSharedValue(0);
    const progressSV = useSharedValue(expanded ? 1 : 0);

    const handleInnerLayout = (ev: LayoutChangeEvent) => {
      const h = Math.ceil(ev.nativeEvent.layout.height);
      if (h <= 2) return;
      if (Math.abs(h - measuredH) >= 2) {
        setMeasuredH(h);
        if (hasMeasuredSV.value === 0) {
          hasMeasuredSV.value = 1;
          contentHeightSV.value = h;
          progressSV.value = expanded ? 1 : 0;
        } else {
          contentHeightSV.value = withTiming(h, { duration: 220, easing: ACCORDION_EASE });
        }
      }
    };

    useEffect(() => {
      progressSV.value = withTiming(expanded ? 1 : 0, {
        duration: expanded ? 280 : 220,
        easing: ACCORDION_EASE,
      });
    }, [expanded, progressSV]);

    const outerClipStyle = useAnimatedStyle(() => {
      if (hasMeasuredSV.value === 0) {
        return expanded
          ? { opacity: 1, overflow: 'hidden' as const }
          : { height: 0, opacity: 0, overflow: 'hidden' as const };
      }
      return {
        height: contentHeightSV.value * progressSV.value,
        opacity: interpolate(progressSV.value, [0, 0.35, 1], [0, 0.45, 1]),
        overflow: 'hidden' as const,
      };
    });

    const innerSlideStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: interpolate(progressSV.value, [0, 1], [-8, 0]) }],
    }));

    return (
      <Animated.View
        pointerEvents={expanded ? 'auto' : 'none'}
        style={[style, outerClipStyle]}
      >
        <Animated.View
          collapsable={false}
          onLayout={handleInnerLayout}
          style={[measuredH > 2 ? styles.innerAbs : styles.innerFlow, innerSlideStyle]}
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
        damping: 26,
        stiffness: 340,
        mass: 0.72,
      });
    }, [expanded, collapsedAngleDeg, expandedAngleDeg, rot]);

    const animStyle = useAnimatedStyle(() => ({
      transform: [{ rotate: `${rot.value}deg` }],
    }));

    return <Animated.View style={animStyle}>{children}</Animated.View>;
  }
);

const styles = StyleSheet.create({
  innerFlow: {
    width: '100%',
  },
  innerAbs: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
