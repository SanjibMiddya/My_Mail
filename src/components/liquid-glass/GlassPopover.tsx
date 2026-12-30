import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import {
  isLiquidGlassMetaballAvailable,
  LiquidGlassMetaballView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { GlassOverlayPortal, useGlassPortal } from './GlassPortal';
import { type GlassSurface } from './glass-surface';

const HAS_METABALL = isLiquidGlassMetaballAvailable();

export interface GlassPopoverProps {
  trigger: (props: { open: boolean; onPress: () => void }) => React.ReactNode;
  title?: string;
  description?: string;
  children: (helpers: { close: () => void }) => React.ReactNode;
  from?: 'bottom' | 'top';
  width?: number;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassPopover: React.FC<GlassPopoverProps> = ({
  trigger,
  title,
  description,
  children,
  width = 276,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const win = useWindowDimensions();
  const glassMode = useGlassStyleMode();
  const portal = useGlassPortal();

  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState(false);
  const [anchor, setAnchor] = useState({ x: 80, y: 280, w: 148, h: 48 });
  const [popH, setPopH] = useState(212);
  const trigRef = useRef<React.ComponentRef<typeof View>>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentOp = useSharedValue<number>(0);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleOpen = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const measureAndShow = (ox: number, oy: number) => {
      trigRef.current?.measureInWindow((x, y, w, h) => {
        if (w > 20 && h > 16) setAnchor({ x: x - ox, y: y - oy, w, h });
        setMounted(true);
        requestAnimationFrame(() => {
          setActive(true);
          contentOp.value = withDelay(70, withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) }));
        });
      });
    };
    const hostNode = portal?.hostRef.current;
    if (hostNode && typeof hostNode.measureInWindow === 'function') {
      hostNode.measureInWindow((hx, hy) => measureAndShow(hx, hy));
    } else {
      measureAndShow(0, 0);
    }
  }, [contentOp, portal]);

  const handleClose = useCallback(() => {
    setActive(false);
    contentOp.value = withTiming(0, { duration: 75, easing: Easing.in(Easing.quad) });
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setMounted(false), 235);
  }, [contentOp]);

  const onPopLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 40) setPopH(h);
  }, []);

  // Website Popover settles RIGHT AROUND the button (button in its middle!)
  const left = Math.max(14, Math.min(win.width - width - 14, anchor.x + anchor.w * 0.5 - width * 0.5));
  const top = Math.max(56, Math.min(win.height - popH - 138, anchor.y + anchor.h * 0.5 - popH * 0.5));

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: contentOp.value,
    transform: [{ scale: 0.94 + contentOp.value * 0.06 }],
  }));

  const useMetaball = HAS_METABALL && glassMode !== 'solid';

  return (
    <View style={style}>
      {/* Button hides while unfolded into popover (just like website!) */}
      <View ref={trigRef} collapsable={false} style={{ opacity: mounted ? 0 : 1 }}>
        {trigger({ open: mounted, onPress: handleOpen })}
      </View>

      <GlassOverlayPortal visible={mounted} onRequestClose={handleClose}>
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

          {/* Native 120Hz AGSL v7 Single-Body Unfold Morph (Trigger -> Popover Card!) */}
          {useMetaball ? (
            <LiquidGlassMetaballView
              groupId={groupId}
              mode="unfold_morph"
              isDark={isDark}
              surfaceMode={1}
              primaryX={anchor.x}
              primaryY={anchor.y}
              primaryW={anchor.w}
              primaryH={anchor.h}
              primaryRadius={anchor.h / 2}
              secondaryX={left}
              secondaryY={top}
              secondaryW={width}
              secondaryH={popH}
              secondaryRadius={26}
              tintColorA={isDark ? '#151924' : '#FFFFFF'}
              tintAlphaA={isDark ? 0.62 : 0.54}
              active={active}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          <Animated.View
            onLayout={onPopLayout}
            style={[
              styles.card,
              {
                left,
                top,
                width,
                backgroundColor: useMetaball
                  ? 'transparent'
                  : isDark
                    ? 'rgba(26,28,36,0.94)'
                    : 'rgba(255,255,255,0.96)',
              },
              contentAnimStyle,
            ]}
          >
            {title ? (
              <Text style={[styles.title, { color: isDark ? '#F8FAFC' : '#111827' }]}>{title}</Text>
            ) : null}
            {description ? (
              <Text style={[styles.desc, { color: isDark ? 'rgba(255,255,255,0.62)' : 'rgba(17,24,39,0.62)' }]}>
                {description}
              </Text>
            ) : null}
            <View style={{ marginTop: title || description ? 12 : 0 }}>
              {children({ close: handleClose })}
            </View>
          </Animated.View>
        </View>
      </GlassOverlayPortal>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    borderRadius: 26,
    padding: 18,
    overflow: 'hidden',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  desc: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
});

export default GlassPopover;
