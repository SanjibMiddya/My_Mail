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
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  isLiquidGlassMetaballAvailable,
  isLiquidGlassNativeAvailable,
  LiquidGlassMetaballView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { GlassOverlayPortal, useGlassPortal } from './GlassPortal';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_METABALL = isLiquidGlassMetaballAvailable();
const HAS_NATIVE = isLiquidGlassNativeAvailable();

export interface GlassDropdownItem {
  key: string;
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect?: () => void;
}

export interface GlassDropdownMenuProps {
  label: string;
  items: readonly GlassDropdownItem[];
  width?: number;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassDropdownMenu: React.FC<GlassDropdownMenuProps> = ({
  label,
  items,
  width = 216,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const win = useWindowDimensions();
  const glassMode = useGlassStyleMode();
  const portal = useGlassPortal();
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState(false);
  const [anchor, setAnchor] = useState({ x: 80, y: 260, w: 132, h: 46 });
  const [measuredH, setMeasuredH] = useState(0);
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
          contentOp.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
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
    contentOp.value = withTiming(0, { duration: 80, easing: Easing.in(Easing.quad) });
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setMounted(false), 265);
  }, [contentOp]);

  const estH = measuredH > 40 ? measuredH : items.length * 44 + 22;
  const safeBottom = 138;
  const openAbove = win.height - safeBottom - (anchor.y + anchor.h) < estH && anchor.y > estH + 54;
  const menuLeft = Math.max(12, Math.min(win.width - width - 12, anchor.x + anchor.w * 0.5 - width * 0.5));
  const menuTop = openAbove
    ? Math.max(54, anchor.y - estH - 12)
    : Math.min(win.height - safeBottom - estH, anchor.y + anchor.h + 12);

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: contentOp.value,
    transform: [{ translateY: (1 - contentOp.value) * (openAbove ? 8 : -8) }],
  }));

  const useMetaball = HAS_METABALL && glassMode !== 'solid';

  return (
    <View style={style}>
      <View ref={trigRef} collapsable={false}>
        <Pressable
          onPress={handleOpen}
          accessibilityRole="button"
          style={[
            styles.trigger,
            {
              opacity: active && useMetaball ? 0.01 : 1,
              borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.09)',
              backgroundColor: HAS_NATIVE ? 'transparent' : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.88)',
            },
          ]}
        >
          {HAS_NATIVE ? (
            <AdaptiveNativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={23}
              surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Text style={{ fontSize: 15, fontWeight: '600', color: isDark ? '#F8FAFC' : '#111827' }}>
            {label}
          </Text>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
            <Path
              d="M6 9l6 6 6-6"
              stroke={isDark ? '#CBD5E1' : '#475569'}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
      </View>

      <GlassOverlayPortal visible={mounted} onRequestClose={handleClose}>
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

          {useMetaball ? (
            <LiquidGlassMetaballView
              groupId={groupId}
              mode="neck_stretch"
              isDark={isDark}
              surfaceMode={1}
              primaryX={anchor.x}
              primaryY={anchor.y}
              primaryW={anchor.w}
              primaryH={anchor.h}
              primaryRadius={anchor.h / 2}
              secondaryX={menuLeft}
              secondaryY={menuTop}
              secondaryW={width}
              secondaryH={estH}
              secondaryRadius={24}
              smoothK={34}
              tintColorA={isDark ? '#141824' : '#FFFFFF'}
              tintAlphaA={isDark ? 0.54 : 0.44}
              tintColorB={isDark ? '#161A26' : '#FFFFFF'}
              tintAlphaB={isDark ? 0.62 : 0.54}
              active={active}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          {useMetaball ? (
            <Pressable
              onPress={handleClose}
              style={[
                styles.floatingTrig,
                { left: anchor.x, top: anchor.y, width: anchor.w, height: anchor.h },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '600', color: isDark ? '#F8FAFC' : '#111827' }}>
                {label}
              </Text>
            </Pressable>
          ) : null}

          <Animated.View
            onLayout={(e: LayoutChangeEvent) => {
              const h = Math.ceil(e.nativeEvent.layout.height);
              if (h > 40 && Math.abs(h - measuredH) > 1) setMeasuredH(h);
            }}
            style={[
              styles.menuBox,
              {
                left: menuLeft,
                top: menuTop,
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
            {items.map((item) => (
              <React.Fragment key={item.key}>
                {item.separatorBefore ? (
                  <View
                    style={[
                      styles.sep,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' },
                    ]}
                  />
                ) : null}
                <Pressable
                  disabled={item.disabled}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    handleClose();
                    item.onSelect?.();
                  }}
                  style={[styles.row, item.disabled && { opacity: 0.4 }]}
                >
                  <Text
                    style={{
                      fontSize: 14.5,
                      fontWeight: '500',
                      color: item.destructive ? '#EF4444' : isDark ? '#F8FAFC' : '#111827',
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              </React.Fragment>
            ))}
          </Animated.View>
        </View>
      </GlassOverlayPortal>
    </View>
  );
};

const styles = StyleSheet.create({
  trigger: {
    height: 46,
    borderRadius: 23,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  floatingTrig: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBox: {
    position: 'absolute',
    borderRadius: 24,
    padding: 6,
    overflow: 'hidden',
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 8,
  },
  row: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
});

export default GlassDropdownMenu;
