import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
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

export type GlassAccordionVariant = 'pills' | 'tiles';

interface AccCtx {
  variant: GlassAccordionVariant;
  openValues: readonly string[];
  toggle: (val: string) => void;
  surface: GlassSurface | 'clear';
  groupId: string;
  isDark: boolean;
}

const AccordionCtx = createContext<AccCtx>({
  variant: 'tiles',
  openValues: [],
  toggle: () => {},
  surface: 'hybrid',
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
  const [openValues, setOpenValues] = useState<string[]>([...defaultValue]);
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const toggle = (val: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpenValues((prev) => {
      const exists = prev.includes(val);
      if (exists) return prev.filter((v) => v !== val);
      return multiple ? [...prev, val] : [val];
    });
  };

  return (
    <AccordionCtx.Provider
      value={{
        variant,
        openValues,
        toggle,
        surface: resolvedSurface,
        groupId,
        isDark,
      }}
    >
      <View
        style={[
          styles.list,
          { gap: variant === 'pills' ? 10 : 6 },
          style,
        ]}
      >
        {children}
      </View>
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
  const { variant, openValues, toggle, surface, groupId, isDark } = useContext(AccordionCtx);
  const open = openValues.includes(value);
  const rotSV = useSharedValue<number>(open ? 1 : 0);

  useEffect(() => {
    rotSV.value = withSpring(open ? 1 : 0, { damping: 26, stiffness: 320 });
  }, [open, rotSV]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotSV.value * 180}deg` }],
  }));

  const isPillClosed = variant === 'pills' && !open;
  const radius = variant === 'pills' ? (open ? 24 : 23) : open ? 20 : 16;

  return (
    <View
      style={[
        styles.tile,
        isPillClosed ? styles.pillClosed : styles.stretchBox,
        {
          borderRadius: radius,
          marginVertical: variant === 'tiles' && open ? 4 : 0,
          borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)',
          backgroundColor: HAS_NATIVE_GLASS
            ? 'transparent'
            : isDark
              ? 'rgba(255,255,255,0.08)'
              : 'rgba(255,255,255,0.88)',
        },
      ]}
    >
      {HAS_NATIVE_GLASS ? (
        <AdaptiveNativeGlass
          groupId={groupId}
          isDark={isDark}
          cornerRadius={radius}
          surfaceMode={1}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      ) : null}

      <Pressable
        onPress={() => toggle(value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={[
          styles.trigger,
          isPillClosed && styles.pillTrigger,
        ]}
      >
        <View style={isPillClosed ? styles.pillTextWrap : styles.tileTextWrap}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: isDark ? '#F8FAFC' : '#111827' }]}
          >
            {title}
          </Text>
          {subtitle && !isPillClosed ? (
            <Text
              numberOfLines={1}
              style={[styles.sub, { color: isDark ? 'rgba(255,255,255,0.52)' : 'rgba(17,24,39,0.55)' }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {variant === 'tiles' || open ? (
          <Animated.View style={chevronStyle}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path
                d="M6 9l6 6 6-6"
                stroke={isDark ? '#CBD5E1' : '#475569'}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>
        ) : (
          <View style={styles.plusDot}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: isDark ? '#E2E8F0' : '#334155', lineHeight: 17 }}>
              +
            </Text>
          </View>
        )}
      </Pressable>

      {open ? (
        <Animated.View entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic))} style={styles.body}>
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  list: {
    width: '100%',
  },
  tile: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    position: 'relative',
  },
  pillClosed: {
    alignSelf: 'flex-start',
  },
  stretchBox: {
    alignSelf: 'stretch',
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
  },
  pillTrigger: {
    height: 46,
    paddingVertical: 0,
    paddingHorizontal: 18,
    gap: 10,
  },
  tileTextWrap: {
    flex: 1,
  },
  pillTextWrap: {
    flexShrink: 0,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  sub: {
    fontSize: 12,
    marginTop: 1,
  },
  plusDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(148,163,184,0.18)',
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 15,
    paddingTop: 2,
  },
});

export default GlassAccordion;
