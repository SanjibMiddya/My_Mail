import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();

export interface GlassBadgeProps {
  children: string;
  color?: string;
  textColor?: string;
  dotColor?: string;
  speed?: number;
  tint?: number;
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassBadge: React.FC<GlassBadgeProps> = ({
  children,
  color = '#3291FF',
  textColor = '#FFFFFF',
  dotColor,
  speed = 0.38,
  tint = 0.82,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const [itemW, setItemW] = useState(66);
  const shift = useSharedValue<number>(0);

  useEffect(() => {
    const duration = Math.max(1500, Math.round(1000 / Math.max(speed, 0.1)));
    shift.value = 0;
    shift.value = withRepeat(
      withTiming(-itemW, { duration, easing: Easing.linear }),
      -1,
      false
    );
  }, [itemW, shift, speed]);

  const trackAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shift.value }],
  }));

  const onMeasureItem = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 24 && Math.abs(w - itemW) > 0.5) {
      setItemW(w);
    }
  };

  const sepColor = dotColor ?? textColor;

  return (
    <View style={[styles.badge, { backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : color }, style]}>
      {HAS_NATIVE_GLASS ? (
        <AdaptiveNativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={11}
          surfaceMode={0}
          tintColor={color}
          tintAlpha={tint}
          style={[StyleSheet.absoluteFill, { borderRadius: 11 }]}
        />
      ) : null}

      <View pointerEvents="none" style={styles.marqueeClip}>
        <Animated.View style={[styles.marqueeTrack, trackAnimStyle]}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              onLayout={i === 0 ? onMeasureItem : undefined}
              style={styles.marqueeItem}
            >
              <Text style={[styles.text, { color: textColor }]} numberOfLines={1}>
                {children}
              </Text>
              <View style={[styles.dot, { backgroundColor: sepColor }]} />
            </View>
          ))}
        </Animated.View>
      </View>

      {/* Curved Glass Top/Bottom Specular Meniscus */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255,255,255,0.44)',
          'rgba(255,255,255,0.04)',
          'rgba(0,0,0,0.10)',
          'rgba(255,255,255,0.28)',
        ]}
        locations={[0, 0.34, 0.74, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.rim} />
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    height: 22,
    width: 68,
    borderRadius: 11,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  marqueeClip: {
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    width: '100%',
  },
  marqueeTrack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  marqueeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 66,
    justifyContent: 'space-between',
    paddingRight: 14,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    paddingHorizontal: 14,
  },
  dot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 0.5,
    opacity: 0.9,
  },
  rim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    borderColor: 'rgba(255,255,255,0.46)',
  },
});

export default GlassBadge;
