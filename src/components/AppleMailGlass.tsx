import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGradient, Rect, Stop } from 'react-native-svg';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getPillGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import type { MailThemeTokens } from '../theme/tokens';

// Viscous water-drop surface-tension springs (zeta ~ 0.87 -> smooth heavy liquid settle, ZERO cheap wobble!)
const PRESS_SPRING = { damping: 28, stiffness: 360, mass: 0.74 } as const;
const RETURN_SPRING = { damping: 26, stiffness: 300, mass: 0.76 } as const;
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

export interface AppleGlassCapsuleProps {
  theme: MailThemeTokens;
  groupId?: string;
  useNativeBackdrop?: boolean;
  borderRadius?: number;
  blurRadius?: number;
  tintColor?: string;
  active?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  interactive?: boolean;
  liveTrack?: boolean;
  allowTouchLive?: boolean;
  posterSurface?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
}

export const AppleGlassCapsule: React.FC<AppleGlassCapsuleProps> = React.memo(
  ({
    theme,
    groupId = 'mail_inbox',
    useNativeBackdrop = true,
    borderRadius = 22,
    blurRadius,
    tintColor,
    active = false,
    containerStyle,
    style,
    contentStyle,
    interactive = true,
    liveTrack = false,
    allowTouchLive = true,
    posterSurface = false,
    onPress,
    onLongPress,
    disabled = false,
    children,
  }) => {
    const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
    const [dims, setDims] = useState({ w: 0, h: 0 });
    const [touchLive, setTouchLive] = useState(false);
    const liveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const pressProgress = useSharedValue(0);
    const pullX = useSharedValue(0);
    const pullY = useSharedValue(0);

    const isDark = theme.mode === 'dark';
    const renderNativeGlass = HAS_NATIVE_GLASS && useNativeBackdrop;
    const isTinted = active || Boolean(tintColor);
    const resolvedTintHex = tintColor ?? (active ? theme.accentBlue : '');

    useEffect(() => {
      return () => {
        if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
      };
    }, []);

    const beginLiveTrack = useCallback(() => {
      if (liveTimerRef.current) {
        clearTimeout(liveTimerRef.current);
        liveTimerRef.current = null;
      }
      setTouchLive(true);
    }, []);

    const endLiveTrack = useCallback(() => {
      if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
      liveTimerRef.current = setTimeout(() => {
        liveTimerRef.current = null;
        setTouchLive(false);
      }, 280);
    }, []);

    const firePress = useCallback(() => {
      if (disabled || !onPress) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onPress();
    }, [disabled, onPress]);

    const fireLongPress = useCallback(() => {
      if (disabled || !onLongPress) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onLongPress();
    }, [disabled, onLongPress]);

    const hasHandler = Boolean(onPress || onLongPress);

    const gesture = useMemo(() => {
      const tap = Gesture.Tap()
        .enabled(!disabled && Boolean(onPress))
        .maxDistance(16)
        .onBegin(() => {
          pressProgress.value = withSpring(1, PRESS_SPRING);
        })
        .onEnd((_, success) => {
          if (success) {
            runOnJS(firePress)();
          }
        })
        .onFinalize(() => {
          pressProgress.value = withSpring(0, RETURN_SPRING);
        });

      const longPress = Gesture.LongPress()
        .enabled(!disabled && Boolean(onLongPress))
        .minDuration(420)
        .maxDistance(14)
        .onStart(() => {
          runOnJS(fireLongPress)();
        });

      if (!interactive) {
        return onLongPress ? Gesture.Race(tap, longPress) : tap;
      }

      const pan = Gesture.Pan()
        .enabled(!disabled && hasHandler)
        .minDistance(8)
        .onBegin(() => {
          pressProgress.value = withSpring(1, PRESS_SPRING);
          if (allowTouchLive) runOnJS(beginLiveTrack)();
        })
        .onUpdate((e) => {
          // Viscous water-drop resistance (follows finger up to ~7dp smoothly)
          const resist = (d: number) => {
            const sign = d < 0 ? -1 : 1;
            const mag = Math.abs(d);
            return sign * (7 * (1 - Math.exp(-mag / 76)));
          };
          pullX.value = resist(e.translationX);
          pullY.value = resist(e.translationY);
        })
        .onEnd((e) => {
          const dist = Math.hypot(e.translationX, e.translationY);
          if (dist < 22 && onPress) {
            runOnJS(firePress)();
          }
        })
        .onFinalize(() => {
          pressProgress.value = withSpring(0, RETURN_SPRING);
          pullX.value = withSpring(0, RETURN_SPRING);
          pullY.value = withSpring(0, RETURN_SPRING);
          runOnJS(endLiveTrack)();
        });

      return onLongPress
        ? Gesture.Race(longPress, Gesture.Exclusive(tap, pan))
        : Gesture.Exclusive(tap, pan);
    }, [
      allowTouchLive,
      beginLiveTrack,
      disabled,
      endLiveTrack,
      fireLongPress,
      firePress,
      hasHandler,
      interactive,
      onLongPress,
      onPress,
      pressProgress,
      pullX,
      pullY,
    ]);

    // Memoized padding extraction so padding stays strictly INSIDE the glass lens (`contentLayer`)
    const { outerStyle, extractedPadding } = useMemo(() => {
      const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
      const {
        padding,
        paddingHorizontal,
        paddingVertical,
        paddingTop,
        paddingBottom,
        paddingLeft,
        paddingRight,
        paddingStart,
        paddingEnd,
        ...restOuter
      } = flat;
      const padObj: ViewStyle = {
        ...(padding !== undefined ? { padding } : {}),
        ...(paddingHorizontal !== undefined ? { paddingHorizontal } : {}),
        ...(paddingVertical !== undefined ? { paddingVertical } : {}),
        ...(paddingTop !== undefined ? { paddingTop } : {}),
        ...(paddingBottom !== undefined ? { paddingBottom } : {}),
        ...(paddingLeft !== undefined ? { paddingLeft } : {}),
        ...(paddingRight !== undefined ? { paddingRight } : {}),
        ...(paddingStart !== undefined ? { paddingStart } : {}),
        ...(paddingEnd !== undefined ? { paddingEnd } : {}),
      };
      return { outerStyle: restOuter, extractedPadding: padObj };
    }, [style]);

    const _glassStyleMode = useGlassStyleMode();
    void _glassStyleMode;
    const baseOptics = getPillGlassOptics(isDark, isTinted, resolvedTintHex);
    const optics =
      posterSurface && !isTinted
        ? isDark
          ? {
              blurRadius: 2.0,
              refraction: 1.58,
              chromatic: 0.068,
              edgeReflection: 0.085,
              vibrancy: 1.24,
              frost: 0.0,
              tintColor: '#040508',
              tintAlpha: 0.24,
            }
          : {
              blurRadius: 2.0,
              refraction: 1.54,
              chromatic: 0.066,
              edgeReflection: 0.085,
              vibrancy: 1.22,
              frost: 0.0,
              tintColor: '#FFFFFF',
              tintAlpha: 0.12,
            }
        : baseOptics;
    const resolvedBlur = blurRadius !== undefined ? blurRadius : optics.blurRadius;
    const radius =
      dims.w > 0 && dims.h > 0
        ? Math.min(borderRadius, dims.w / 2, dims.h / 2)
        : borderRadius;

    // Volume-preserving water-drop jelly stretch along pull vector + smooth optical swell
    const animStyle = useAnimatedStyle(() => {
      const baseScale = interpolate(pressProgress.value, [0, 1], [1, 1.048]);
      const ax = Math.min(1, Math.abs(pullX.value) / 7);
      const ay = Math.min(1, Math.abs(pullY.value) / 7);
      const stretchX = 1 + ax * 0.044 - ay * 0.024;
      const stretchY = 1 + ay * 0.044 - ax * 0.024;
      return {
        transform: [
          { translateX: pullX.value },
          { translateY: pullY.value },
          { scaleX: baseScale * stretchX },
          { scaleY: baseScale * stretchY },
        ],
      };
    });

    const innerGlowStyle = useAnimatedStyle(() => ({
      opacity: interpolate(
        pressProgress.value,
        [0, 1],
        [0, isTinted ? 0.24 : isDark ? 0.22 : 0.32]
      ),
    }));

    const handleLayout = (e: LayoutChangeEvent) => {
      const w = Math.round(e.nativeEvent.layout.width);
      const h = Math.round(e.nativeEvent.layout.height);
      if (w > 0 && h > 0 && (Math.abs(w - dims.w) > 0.5 || Math.abs(h - dims.h) > 0.5)) {
        setDims({ w, h });
      }
    };

    const fallbackDomeColors: [string, string, string, string] = isTinted
      ? [
          'rgba(255, 255, 255, 0.32)',
          'rgba(255, 255, 255, 0.06)',
          'rgba(0, 0, 0, 0.06)',
          'rgba(255, 255, 255, 0.16)',
        ]
      : isDark
        ? [
            'rgba(255, 255, 255, 0.14)',
            'rgba(255, 255, 255, 0.03)',
            'rgba(0, 0, 0, 0.08)',
            'rgba(255, 255, 255, 0.07)',
          ]
        : [
            'rgba(255, 255, 255, 0.86)',
            'rgba(255, 255, 255, 0.34)',
            'rgba(15, 23, 42, 0.02)',
            'rgba(255, 255, 255, 0.54)',
          ];

    const lensBg = isTinted
      ? renderNativeGlass
        ? 'transparent'
        : resolvedTintHex + 'EB'
      : renderNativeGlass
        ? 'transparent'
        : posterSurface
          ? isDark
            ? 'rgba(18, 18, 24, 0.56)'
            : 'rgba(255, 255, 255, 0.72)'
          : isDark
            ? 'rgba(38, 38, 44, 0.90)'
            : 'rgba(255, 255, 255, 0.94)';

    const hairlineBorderColor = isTinted
      ? isDark
        ? 'rgba(255, 255, 255, 0.34)'
        : 'rgba(255, 255, 255, 0.46)'
      : posterSurface
        ? isDark
          ? 'rgba(255, 255, 255, 0.26)'
          : 'rgba(15, 23, 42, 0.14)'
        : isDark
          ? 'rgba(255, 255, 255, 0.16)'
          : 'rgba(255, 255, 255, 0.55)';

    const boxShadowValue = posterSurface
      ? '0px 6px 16px -2px rgba(0, 0, 0, 0.28), 0px 2px 5px 0px rgba(0, 0, 0, 0.14)'
      : isTinted
        ? isDark
          ? '0px 12px 28px -3px rgba(10, 132, 255, 0.54), 0px 4px 12px -1px rgba(0, 0, 0, 0.62)'
          : '0px 10px 24px -3px rgba(0, 122, 255, 0.44), 0px 3px 9px -1px rgba(0, 80, 200, 0.22)'
        : isDark
          ? '0px 12px 28px -3px rgba(0, 0, 0, 0.86), 0px 4px 12px -1px rgba(0, 0, 0, 0.60)'
          : '0px 10px 26px -3px rgba(15, 23, 42, 0.22), 0px 3px 9px -1px rgba(15, 23, 42, 0.12)';

    const rimGradId = `lgRim_${uid}`;

    const elevatedShell = (
      <View
        style={[
          styles.elevationOuter,
          {
            borderRadius: radius,
            opacity: disabled ? 0.45 : 1,
            boxShadow: boxShadowValue,
          } as ViewStyle,
          outerStyle,
        ]}
      >
        <View
          onLayout={handleLayout}
          style={[
            styles.lensClip,
            {
              borderRadius: radius,
              backgroundColor: lensBg,
              borderCurve: 'continuous',
              borderWidth: 0.5,
              borderColor: hairlineBorderColor,
            },
          ]}
        >
          {/* Native AGSL GPU Refraction + Chromatic Dispersion + Live Tracking on Pull */}
          {renderNativeGlass ? (
            <NativeGlassAny
              groupId={groupId}
              isDark={isDark}
              cornerRadius={radius}
              blurRadius={resolvedBlur}
              refraction={optics.refraction}
              chromatic={optics.chromatic}
              edgeReflection={optics.edgeReflection}
              vibrancy={optics.vibrancy}
              frost={optics.frost}
              surfaceMode={_glassStyleMode === 'blur' ? 1 : 2}
              causticStrength={_glassStyleMode === 'liquid' ? (isDark ? 0.10 : 0.12) : 0}
              rimMirrorStrength={_glassStyleMode === 'liquid' ? (isDark ? 0.18 : 0.22) : 0}
              tintColor={optics.tintColor}
              tintAlpha={optics.tintAlpha}
              interactive={interactive}
              liveTrack={liveTrack || (allowTouchLive && touchLive)}
              adaptiveContrast={false}
              style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
            />
          ) : (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={fallbackDomeColors}
                locations={[0, 0.36, 0.74, 1]}
                start={{ x: 0.10, y: 0 }}
                end={{ x: 0.90, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
              />
              {dims.w > 4 && dims.h > 4 && (
                <Svg
                  pointerEvents="none"
                  width={dims.w}
                  height={dims.h}
                  style={StyleSheet.absoluteFill}
                >
                  <Defs>
                    <SvgGradient id={rimGradId} x1="0" y1="0" x2="1" y2="1">
                      <Stop
                        offset="0"
                        stopColor="#FFFFFF"
                        stopOpacity={isTinted ? '0.80' : isDark ? '0.46' : '0.96'}
                      />
                      <Stop
                        offset="0.50"
                        stopColor={isDark || isTinted ? '#FFFFFF' : '#94A3B8'}
                        stopOpacity={isTinted ? '0.20' : isDark ? '0.10' : '0.20'}
                      />
                      <Stop
                        offset="1"
                        stopColor={isDark || isTinted ? '#FFFFFF' : '#475569'}
                        stopOpacity={isTinted ? '0.38' : isDark ? '0.24' : '0.22'}
                      />
                    </SvgGradient>
                  </Defs>
                  <Rect
                    x={0.65}
                    y={0.65}
                    width={Math.max(1, dims.w - 1.3)}
                    height={Math.max(1, dims.h - 1.3)}
                    rx={Math.max(0, radius - 0.65)}
                    ry={Math.max(0, radius - 0.65)}
                    fill="none"
                    stroke={`url(#${rimGradId})`}
                    strokeWidth={1.1}
                  />
                </Svg>
              )}
            </>
          )}

          {/* Luminous Internal Touch Glow */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.touchGlowLayer,
              { borderRadius: radius },
              innerGlowStyle,
            ]}
          />

          {/* Foreground Icon / Label Content */}
          <View style={[styles.contentLayer, extractedPadding, contentStyle]}>{children}</View>
        </View>
      </View>
    );

    if (!hasHandler) {
      return containerStyle ? <View style={containerStyle}>{elevatedShell}</View> : elevatedShell;
    }

    return (
      <GestureDetector gesture={gesture}>
        <Animated.View
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          style={[containerStyle, animStyle]}
        >
          {elevatedShell}
        </Animated.View>
      </GestureDetector>
    );
  }
);

export interface AppleGlassCircleButtonProps {
  theme: MailThemeTokens;
  groupId?: string;
  useNativeBackdrop?: boolean;
  liveTrack?: boolean;
  allowTouchLive?: boolean;
  posterSurface?: boolean;
  size?: number;
  active?: boolean;
  tintColor?: string;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}

export const AppleGlassCircleButton: React.FC<AppleGlassCircleButtonProps> = React.memo(
  ({
    theme,
    groupId = 'mail_inbox',
    useNativeBackdrop = true,
    liveTrack = false,
    allowTouchLive = true,
    posterSurface = false,
    size = 42,
    active = false,
    tintColor,
    onPress,
    onLongPress,
    disabled = false,
    children,
  }) => (
    <AppleGlassCapsule
      theme={theme}
      groupId={groupId}
      useNativeBackdrop={useNativeBackdrop}
      liveTrack={liveTrack}
      allowTouchLive={allowTouchLive}
      posterSurface={posterSurface}
      borderRadius={size / 2}
      active={active}
      tintColor={tintColor}
      interactive
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      containerStyle={{ width: size, height: size }}
      style={{ width: size, height: size }}
      contentStyle={styles.centered}
    >
      {children}
    </AppleGlassCapsule>
  )
);

const styles = StyleSheet.create({
  elevationOuter: {
    backgroundColor: 'transparent',
    overflow: 'visible',
  },
  lensClip: {
    flex: 1,
    overflow: 'hidden',
  },
  touchGlowLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
  },
  contentLayer: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
});
