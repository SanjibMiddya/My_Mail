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
  speed = 0.36,
  tint = 0.82,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const [itemW, setItemW] = useState(54);
  const shift = useSharedValue<number>(0);

  useEffect(() => {
    const duration = Math.max(1100, Math.round(1000 / Math.max(speed, 0.1)));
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
    if (w > 12 && Math.abs(w - itemW) > 0.5) {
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
          cornerRadius={12}
          surfaceMode={0}
          tintColor={color}
          tintAlpha={tint}
          style={[StyleSheet.absoluteFill, { borderRadius: 12 }]}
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
              <Text style={[styles.text, { color: textColor }]}>{children}</Text>
              <View style={[styles.dot, { backgroundColor: sepColor }]} />
            </View>
          ))}
        </Animated.View>
      </View>

      {/* Curved Glass Top Specular Meniscus */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255,255,255,0.42)',
          'rgba(255,255,255,0.06)',
          'rgba(0,0,0,0.08)',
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
    height: 24,
    width: 72,
    borderRadius: 12,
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
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.25,
    paddingHorizontal: 8,
  },
  dot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 1.75,
    opacity: 0.85,
  },
  rim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    borderColor: 'rgba(255,255,255,0.42)',
  },
});

export default GlassBadge;
