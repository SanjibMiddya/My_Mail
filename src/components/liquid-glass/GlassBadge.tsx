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
const NativeGlass = AdaptiveNativeGlass;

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
  speed = 0.4,
  tint = 0.82,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const [itemW, setItemW] = useState(44);
  const shift = useSharedValue(0);

  useEffect(() => {
    const duration = Math.max(800, Math.round(1000 / Math.max(speed, 0.08)));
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
    if (w > 8 && Math.abs(w - itemW) > 0.5) {
      setItemW(w);
    }
  };

  const sepColor = dotColor ?? textColor;

  return (
    <View style={[styles.badge, { backgroundColor: color }, style]}>
      {HAS_NATIVE_GLASS ? (
        <NativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={11}
          surfaceMode={0}
          blurRadius={4}
          refraction={0.42}
          chromatic={0.14}
          edgeReflection={0.48}
          frost={tint}
          tintColor={color}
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
              <Text style={[styles.text, { color: textColor }]}>{children}</Text>
              <View style={[styles.dot, { backgroundColor: sepColor }]} />
            </View>
          ))}
        </Animated.View>
      </View>

      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255,255,255,0.52)',
          'rgba(255,255,255,0.08)',
          'rgba(0,0,0,0.08)',
          'rgba(255,255,255,0.34)',
        ]}
        locations={[0, 0.35, 0.72, 1]}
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
    width: 66,
    borderRadius: 11,
    overflow: 'hidden',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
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
    letterSpacing: -0.1,
    paddingHorizontal: 5,
  },
  dot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 1,
    marginRight: 2,
  },
  rim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    borderColor: 'rgba(255,255,255,0.48)',
  },
});

export default GlassBadge;
