import React, { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient as SvgGrad, Path, Rect, Stop } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { MailThemeTokens } from '../theme/tokens';

interface IosSwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  theme: MailThemeTokens;
  disabled?: boolean;
}

const TRACK_W = 60;
const TRACK_H = 30;
const THUMB_W_REST = 36;
const THUMB_H_REST = 26;
const THUMB_W_GLASS = 52;
const THUMB_H_GLASS = 38;
const PAD = 2;
const TRAVEL = TRACK_W - THUMB_W_REST - PAD * 2; // 20px

const APPLE_EASE = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * 1000% Exact `video_3.mp4` (iOS 27 Beta 2) Liquid Glass Toggle Switch:
 * - Resting: wide solid crisp white pill (`36x26`) inside `60x30` rounded pill track.
 * - On Quick Tap: guaranteed unmistakable crystal Liquid Glass bloom (`withSequence`) while sliding!
 * - On Hold / Drag: thumb expands HUGE (`52x38`, overflowing `4px` above/below AND extending past
 *   the curved green/grey track tip!) with a 100% CRYSTAL-CLEAR center (`0%` milky haze) + glossy
 *   curved white refractive top & bottom meniscus highlights + crisp glass perimeter rim (`Svg`)!
 */
export const IosSwitch: React.FC<IosSwitchProps> = React.memo(
  ({ value, onValueChange, theme, disabled = false }) => {
    const isDark = theme.mode === 'dark';
    const progress = useSharedValue(value ? 1 : 0);
    const glassLift = useSharedValue(0);
    const dragStretch = useSharedValue(0);
    const dragStartProgress = useSharedValue(value ? 1 : 0);
    const didPanSV = useSharedValue(0);

    useEffect(() => {
      progress.value = withTiming(value ? 1 : 0, { duration: 230, easing: APPLE_EASE });
    }, [value, progress]);

    const commitToggle = useCallback(
      (nextVal: boolean) => {
        if (disabled) return;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (nextVal !== value) {
          onValueChange(nextVal);
        }
      },
      [disabled, onValueChange, value]
    );

    // Single Tap: guaranteed visible iOS 27 Beta 2 Liquid Glass bloom (`video_3.mp4` 00:22->00:24)!
    const tapGesture = useMemo(
      () =>
        Gesture.Tap()
          .enabled(!disabled)
          .onBegin(() => {
            didPanSV.value = 0;
            glassLift.value = withTiming(1, { duration: 115, easing: APPLE_EASE });
          })
          .onEnd((_ev, success) => {
            if (success) {
              const next = progress.value < 0.5 ? 1 : 0;
              progress.value = withTiming(next, { duration: 240, easing: APPLE_EASE });
              glassLift.value = withSequence(
                withTiming(1, { duration: 120, easing: APPLE_EASE }),
                withTiming(0, { duration: 210, easing: APPLE_EASE })
              );
              runOnJS(commitToggle)(next === 1);
            } else if (didPanSV.value === 0) {
              glassLift.value = withTiming(0, { duration: 180, easing: APPLE_EASE });
            }
          }),
      [commitToggle, disabled, didPanSV, glassLift, progress]
    );

    // Hold + Horizontal Drag: live 1:1 crystal glass droplet sliding over the green/grey track (`video_3.mp4` 00:03->00:19)!
    const panGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(!disabled)
          .activeOffsetX([-3, 3])
          .failOffsetY([-14, 14])
          .onBegin(() => {
            dragStartProgress.value = progress.value;
            glassLift.value = withTiming(1, { duration: 115, easing: APPLE_EASE });
          })
          .onStart(() => {
            didPanSV.value = 1;
            glassLift.value = withTiming(1, { duration: 115, easing: APPLE_EASE });
          })
          .onUpdate((ev) => {
            const raw = dragStartProgress.value + ev.translationX / (TRAVEL + 6);
            const clamped = Math.max(0, Math.min(1, raw));
            progress.value = clamped;
            const speedStretch = Math.min(1, Math.abs(ev.velocityX) / 520);
            dragStretch.value = withTiming(speedStretch, { duration: 80 });
          })
          .onEnd(() => {
            const snap = progress.value >= 0.5 ? 1 : 0;
            progress.value = withTiming(snap, { duration: 210, easing: APPLE_EASE });
            dragStretch.value = withTiming(0, { duration: 150 });
            glassLift.value = withTiming(0, { duration: 210, easing: APPLE_EASE });
            runOnJS(commitToggle)(snap === 1);
          })
          .onFinalize(() => {
            dragStretch.value = withTiming(0, { duration: 150 });
            if (didPanSV.value === 1) {
              glassLift.value = withTiming(0, { duration: 200, easing: APPLE_EASE });
              didPanSV.value = 0;
            }
          }),
      [commitToggle, disabled, didPanSV, dragStartProgress, dragStretch, glassLift, progress]
    );

    const combinedGesture = useMemo(
      () => Gesture.Race(panGesture, tapGesture),
      [panGesture, tapGesture]
    );

    const offTrack = isDark ? '#48484C' : '#B8B8BE';
    const onTrack = isDark ? '#30D158' : '#34C759';

    const trackStyle = useAnimatedStyle(() => ({
      backgroundColor: interpolateColor(progress.value, [0, 1], [offTrack, onTrack]),
    }));

    // Oversized glass droplet extends slightly past left/right track ends when active (`video_3.mp4` 00:04->00:05)!
    const thumbOuterStyle = useAnimatedStyle(() => {
      const lift = glassLift.value;
      const w = interpolate(lift, [0, 1], [THUMB_W_REST, THUMB_W_GLASS]) + dragStretch.value * 3.5;
      const h = interpolate(lift, [0, 1], [THUMB_H_REST, THUMB_H_GLASS]) - dragStretch.value * 1.5;
      // Add +/-3px overhang at OFF/ON stops while lifted so the curved green/grey track tip sits cleanly INSIDE the glass lens!
      const overhang = interpolate(progress.value, [0, 0.5, 1], [-3, 0, 3]) * lift;
      const restLeft = PAD + progress.value * TRAVEL;
      const centerX = restLeft + THUMB_W_REST * 0.5 + overhang;
      const left = centerX - w * 0.5;
      const top = (TRACK_H - h) * 0.5;
      return {
        width: w,
        height: h,
        borderRadius: h * 0.5,
        transform: [{ translateX: left }, { translateY: top }],
      };
    });

    // Resting solid white pill fades completely out (`1 -> 0`) so center of lens is 100% CRYSTAL CLEAR!
    const solidWhitePillStyle = useAnimatedStyle(() => ({
      opacity: interpolate(glassLift.value, [0, 0.65, 1], [1, 0.08, 0]),
    }));

    // Refractive Liquid Glass specular meniscus & crisp double-rim fades cleanly in (`0 -> 1`)!
    const crystalLensStyle = useAnimatedStyle(() => ({
      opacity: glassLift.value,
    }));

    return (
      <GestureDetector gesture={combinedGesture}>
        <View
          accessibilityRole="switch"
          accessibilityState={{ checked: value, disabled }}
          style={[styles.hitWrap, { opacity: disabled ? 0.45 : 1 }]}
        >
          {/* Vivid Rounded Track Pill */}
          <Animated.View style={[styles.track, trackStyle]} />

          {/* Floating Oversized Thumb (`overflow: 'visible'`) */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumbShadowWrap,
              {
                boxShadow: isDark
                  ? '0px 4px 14px rgba(0, 0, 0, 0.55), 0px 1px 3px rgba(0, 0, 0, 0.35)'
                  : '0px 5px 14px rgba(15, 23, 42, 0.20), 0px 1px 3px rgba(15, 23, 42, 0.12)',
              } as any,
              thumbOuterStyle,
            ]}
          >
            {/* Layer 1: Solid Pure White Resting Pill (0% haze when glassLift = 1!) */}
            <Animated.View
              style={[
                styles.solidPill,
                { backgroundColor: isDark ? '#F7F8FA' : '#FFFFFF' },
                solidWhitePillStyle,
              ]}
            />

            {/* Layer 2: 100% Exact `video_3.mp4` Crystal-Clear Liquid Glass Lens Overlay (SVG specular arcs + rim!) */}
            <Animated.View style={[styles.crystalSvgWrap, crystalLensStyle]}>
              <Svg width="100%" height="100%" viewBox="0 0 52 38" preserveAspectRatio="none">
                <Defs>
                  {/* Top glossy white refractive meniscus (bright white rim -> 0% crystal clear center!) */}
                  <SvgGrad id="lgTopArc" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity={isDark ? '0.92' : '0.98'} />
                    <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={isDark ? '0.32' : '0.52'} />
                    <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                  </SvgGrad>
                  {/* Bottom glossy white refractive bounce meniscus */}
                  <SvgGrad id="lgBotArc" x1="0" y1="1" x2="0" y2="0">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity={isDark ? '0.88' : '0.96'} />
                    <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={isDark ? '0.26' : '0.46'} />
                    <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                  </SvgGrad>
                  {/* Crisp refractive perimeter rim */}
                  <SvgGrad id="lgRimStroke" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity={isDark ? '0.90' : '0.95'} />
                    <Stop offset="0.5" stopColor={isDark ? '#D0D6E4' : '#7C8798'} stopOpacity={isDark ? '0.55' : '0.45'} />
                    <Stop offset="1" stopColor="#FFFFFF" stopOpacity={isDark ? '0.85' : '0.92'} />
                  </SvgGrad>
                </Defs>

                {/* Top curved white refractive meniscus band (leaves center 100% clear!) */}
                <Path
                  d="M 19 1.5 L 33 1.5 C 42 1.5 48.5 6.8 49.8 11.5 C 46 8.2 40 6.8 33 6.8 L 19 6.8 C 12 6.8 6 8.2 2.2 11.5 C 3.5 6.8 10 1.5 19 1.5 Z"
                  fill="url(#lgTopArc)"
                />
                {/* Bottom curved white refractive meniscus band */}
                <Path
                  d="M 19 36.5 L 33 36.5 C 42 36.5 48.5 31.2 49.8 26.5 C 46 29.8 40 31.2 33 31.2 L 19 31.2 C 12 31.2 6 29.8 2.2 26.5 C 3.5 31.2 10 36.5 19 36.5 Z"
                  fill="url(#lgBotArc)"
                />
                {/* Subtle inner optical refraction bevel */}
                <Rect
                  x={1.6}
                  y={1.6}
                  width={48.8}
                  height={34.8}
                  rx={17.4}
                  ry={17.4}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity={isDark ? 0.36 : 0.72}
                  strokeWidth={1.1}
                />
                {/* Crisp outer refractive glass boundary */}
                <Rect
                  x={0.75}
                  y={0.75}
                  width={50.5}
                  height={36.5}
                  rx={18.25}
                  ry={18.25}
                  fill="none"
                  stroke="url(#lgRimStroke)"
                  strokeWidth={1.25}
                />
              </Svg>
            </Animated.View>
          </Animated.View>
        </View>
      </GestureDetector>
    );
  }
);

const styles = StyleSheet.create({
  hitWrap: {
    width: TRACK_W,
    height: TRACK_H,
    position: 'relative',
    overflow: 'visible',
    justifyContent: 'center',
  },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
  },
  thumbShadowWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
  solidPill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 19,
  },
  crystalSvgWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});
