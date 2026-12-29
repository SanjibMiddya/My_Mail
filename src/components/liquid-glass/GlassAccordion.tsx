import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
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

export type GlassAccordionVariant = 'tiles' | 'pills';

interface AccCtx {
  openValues: readonly string[];
  toggle: (v: string) => void;
  variant: GlassAccordionVariant;
  surfaceMode: number;
  groupId: string;
  isDark: boolean;
}

const AccordionCtx = createContext<AccCtx>({
  openValues: [],
  toggle: () => {},
  variant: 'tiles',
  surfaceMode: 2,
  groupId: 'mail_settings',
  isDark: true,
});

export interface GlassAccordionProps {
  children?: React.ReactNode;
  variant?: GlassAccordionVariant;
  multiple?: boolean;
  defaultValue?: readonly string[];
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassAccordion: React.FC<GlassAccordionProps> = ({
  children,
  variant = 'tiles',
  multiple = false,
  defaultValue = [],
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);
  const [openValues, setOpenValues] = useState<string[]>([...defaultValue]);

  const toggle = (val: string) => {
    void Haptics.selectionAsync();
    setOpenValues((prev) => {
      const exists = prev.includes(val);
      if (exists) return prev.filter((x) => x !== val);
      return multiple ? [...prev, val] : [val];
    });
  };

  return (
    <AccordionCtx.Provider
      value={{ openValues, toggle, variant, surfaceMode, groupId, isDark }}
    >
      <View style={[styles.list, { gap: variant === 'pills' ? 10 : 6 }, style]}>{children}</View>
    </AccordionCtx.Provider>
  );
};

export interface GlassAccordionItemProps {
  value: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const GlassAccordionItem: React.FC<GlassAccordionItemProps> = ({
  value,
  title,
  subtitle,
  children,
}) => {
  const { openValues, toggle, variant, surfaceMode, groupId, isDark } = useContext(AccordionCtx);
  const open = openValues.includes(value);
  const [contentH, setContentH] = useState(56);
  const openSV = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    openSV.value = withSpring(open ? 1 : 0, {
      damping: 20,
      stiffness: 240,
      mass: 0.78,
    });
  }, [open, openSV]);

  const bodyAnimStyle = useAnimatedStyle(() => ({
    height: openSV.value * contentH,
    opacity: interpolate(openSV.value, [0, 0.35, 1], [0, 0.5, 1]),
  }));

  const chevAnimStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${openSV.value * 180}deg` }],
  }));

  const cardAnimStyle = useAnimatedStyle(() => {
    const mv = variant === 'tiles' ? openSV.value * 4 : 0;
    return {
      marginVertical: mv,
    };
  });

  const onBodyLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 4 && Math.abs(h - contentH) > 1) setContentH(h);
  };

  const radius = variant === 'pills' ? (open ? 24 : 999) : 18;
  const fillBg = isDark ? 'rgba(34,36,42,0.72)' : 'rgba(255,255,255,0.82)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const muted = isDark ? 'rgba(226,232,240,0.62)' : 'rgba(17,24,39,0.56)';

  return (
    <Animated.View
      style={[
        styles.tile,
        variant === 'pills' && !open ? { alignSelf: 'flex-start', paddingRight: 10 } : { alignSelf: 'stretch' },
        {
          borderRadius: radius,
          backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
          borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.09)',
        },
        cardAnimStyle,
      ]}
    >
      {HAS_NATIVE_GLASS ? (
        <NativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={radius}
          surfaceMode={surfaceMode}
          blurRadius={12}
          refraction={0.32}
          chromatic={0.08}
          edgeReflection={0.28}
          frost={isDark ? 0.38 : 0.50}
          tintColor={fillBg}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      ) : null}

      <Pressable
        onPress={() => toggle(value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.trigger}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: ink }]}>{title}</Text>
          {subtitle ? <Text style={[styles.sub, { color: muted }]}>{subtitle}</Text> : null}
        </View>
        <Animated.View style={chevAnimStyle}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
            <Path
              d="M6 9l6 6 6-6"
              stroke={muted}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>
      </Pressable>

      <Animated.View style={[styles.bodyClip, bodyAnimStyle]}>
        <View onLayout={onBodyLayout} style={styles.bodyMeasure}>
          {children}
        </View>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  list: {
    width: '100%',
  },
  tile: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
  },
  sub: {
    fontSize: 12,
    marginTop: 1,
  },
  bodyClip: {
    overflow: 'hidden',
  },
  bodyMeasure: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
});

export default GlassAccordion;
