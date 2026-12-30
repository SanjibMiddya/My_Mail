import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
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

export interface GlassCarouselSlide {
  key: string;
  render: () => React.ReactNode;
}

export interface GlassCarouselProps {
  slides: readonly GlassCarouselSlide[];
  slideWidth?: number;
  slideHeight?: number;
  gap?: number;
  interval?: number;
  defaultPlaying?: boolean;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const SlideDot: React.FC<{
  active: boolean;
  playing: boolean;
  interval: number;
  isDark: boolean;
  onPress: () => void;
}> = React.memo(({ active, playing, interval, isDark, onPress }) => {
  const activeSV = useSharedValue(active ? 1 : 0);
  const progressSV = useSharedValue(0);

  useEffect(() => {
    activeSV.value = withSpring(active ? 1 : 0, { damping: 26, stiffness: 280 });
    if (active && playing && interval > 0) {
      progressSV.value = 0;
      progressSV.value = withTiming(1, { duration: interval });
    } else {
      progressSV.value = active ? 1 : 0;
    }
  }, [active, activeSV, interval, playing, progressSV]);

  const dotStyle = useAnimatedStyle(() => ({
    width: interpolate(activeSV.value, [0, 1], [7, 26]),
  }));

  const fillStyle = useAnimatedStyle(() => ({
    width: `${progressSV.value * 100}%`,
  }));

  return (
    <Pressable onPress={onPress} hitSlop={6}>
      <Animated.View
        style={[
          styles.dotTrack,
          { backgroundColor: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.18)' },
          dotStyle,
        ]}
      >
        <Animated.View
          style={[
            styles.dotFill,
            { backgroundColor: isDark ? '#FFFFFF' : '#111827' },
            fillStyle,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
});

export const GlassCarousel: React.FC<GlassCarouselProps> = ({
  slides,
  slideWidth = 232,
  slideHeight = 128,
  gap = 12,
  interval = 3200,
  defaultPlaying = false,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(defaultPlaying);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const stepSpan = slideWidth + gap;

  const goTo = useCallback(
    (next: number) => {
      const clamped = ((next % slides.length) + slides.length) % slides.length;
      setIndex(clamped);
      scrollRef.current?.scrollTo({ x: clamped * stepSpan, animated: true });
    },
    [slides.length, stepSpan]
  );

  useEffect(() => {
    if (!playing || interval <= 0 || slides.length <= 1) return undefined;
    const t = setInterval(() => {
      setIndex((cur) => {
        const next = (cur + 1) % slides.length;
        scrollRef.current?.scrollTo({ x: next * stepSpan, animated: true });
        return next;
      });
    }, interval);
    return () => clearInterval(t);
  }, [interval, playing, slides.length, stepSpan]);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const landed = Math.max(0, Math.min(slides.length - 1, Math.round(x / stepSpan)));
      if (landed !== index) {
        void Haptics.selectionAsync();
        setIndex(landed);
      }
    },
    [index, slides.length, stepSpan]
  );

  const pillBg = isDark ? 'rgba(34,36,42,0.78)' : 'rgba(255,255,255,0.84)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const borderCol = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.10)';

  return (
    <View style={[styles.wrap, style]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={stepSpan}
        snapToAlignment="start"
        onMomentumScrollEnd={onMomentumEnd}
        contentContainerStyle={{ gap, paddingHorizontal: 2 }}
      >
        {slides.map((s, i) => {
          const isCurrent = i === index;
          return (
            <View
              key={s.key}
              style={{
                width: slideWidth,
                height: slideHeight,
                transform: [{ scale: isCurrent ? 1 : 0.95 }],
                opacity: isCurrent ? 1 : 0.72,
              }}
            >
              {s.render()}
            </View>
          );
        })}
      </ScrollView>

      {/* Budding Play Droplet + Dot Indicator Glass Pill + Prev/Next */}
      <View style={styles.controlsRow}>
        {/* Budding Play / Pause Droplet */}
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setPlaying((p) => !p);
          }}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause carousel' : 'Play carousel'}
          style={[
            styles.circleBtn,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : pillBg,
              borderColor: borderCol,
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={17}
              surfaceMode={surfaceMode}
              blurRadius={10}
              refraction={0.44}
              frost={isDark ? 0.36 : 0.48}
              tintColor={pillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: 17 }]}
            />
          ) : null}
          {playing ? (
            <Svg width={13} height={13} viewBox="0 0 24 24" fill={ink}>
              <Rect x="6" y="5" width="4.2" height="14" rx="1.4" />
              <Rect x="13.8" y="5" width="4.2" height="14" rx="1.4" />
            </Svg>
          ) : (
            <Svg width={13} height={13} viewBox="0 0 24 24" fill={ink}>
              <Path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
            </Svg>
          )}
        </Pressable>

        {/* Dot Pill */}
        <View
          style={[
            styles.dotsPill,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : pillBg,
              borderColor: borderCol,
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={17}
              surfaceMode={surfaceMode}
              blurRadius={10}
              refraction={0.38}
              frost={isDark ? 0.36 : 0.48}
              tintColor={pillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: 17 }]}
            />
          ) : null}
          {slides.map((s, i) => (
            <SlideDot
              key={s.key}
              active={i === index}
              playing={playing}
              interval={interval}
              isDark={isDark}
              onPress={() => {
                void Haptics.selectionAsync();
                goTo(i);
              }}
            />
          ))}
        </View>

        {/* Next Arrow */}
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            goTo(index + 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Next slide"
          style={[
            styles.circleBtn,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : pillBg,
              borderColor: borderCol,
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={17}
              surfaceMode={surfaceMode}
              blurRadius={10}
              refraction={0.44}
              frost={isDark ? 0.36 : 0.48}
              tintColor={pillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: 17 }]}
            />
          ) : null}
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
            <Path
              d="M9 6l6 6-6 6"
              stroke={ink}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  circleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  dotsPill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  dotTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  dotFill: {
    height: '100%',
    borderRadius: 999,
  },
});

export default GlassCarousel;
