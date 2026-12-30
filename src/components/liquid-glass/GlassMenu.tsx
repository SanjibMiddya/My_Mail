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

export type GlassMenuEntry =
  | { type: 'label'; key: string; label: string }
  | { type: 'separator'; key: string }
  | {
      type: 'item';
      key: string;
      label: string;
      shortcut?: string;
      destructive?: boolean;
      disabled?: boolean;
      onSelect?: () => void;
    }
  | {
      type: 'checkbox';
      key: string;
      label: string;
      checked: boolean;
      onToggle: (next: boolean) => void;
    }
  | {
      type: 'submenu';
      key: string;
      label: string;
      items: readonly { key: string; label: string; onSelect?: () => void }[];
    };

export interface GlassMenuProps {
  trigger: (props: { open: boolean; onPress: () => void }) => React.ReactNode;
  entries: readonly GlassMenuEntry[];
  width?: number;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassMenu: React.FC<GlassMenuProps> = ({
  trigger,
  entries,
  width = 232,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const win = useWindowDimensions();
  const glassMode = useGlassStyleMode();
  const portal = useGlassPortal();

  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState(false);
  const [openSubKey, setOpenSubKey] = useState<string | null>(null);
  const [anchor, setAnchor] = useState({ x: 80, y: 260, w: 140, h: 48 });
  const [menuH, setMenuH] = useState(248);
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
    setOpenSubKey(null);
    const measureAndShow = (ox: number, oy: number) => {
      trigRef.current?.measureInWindow((x, y, w, h) => {
        if (w > 20 && h > 16) setAnchor({ x: x - ox, y: y - oy, w, h });
        setMounted(true);
        requestAnimationFrame(() => {
          setActive(true);
          contentOp.value = withDelay(65, withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) }));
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
    closeTimerRef.current = setTimeout(() => setMounted(false), 245);
  }, [contentOp]);

  const onMenuLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 40) setMenuH(h);
  }, []);

  const safeBottom = 138;
  const openAbove = win.height - safeBottom - (anchor.y + anchor.h) < menuH && anchor.y > menuH + 54;
  const left = Math.max(12, Math.min(win.width - width - 12, anchor.x + anchor.w * 0.5 - width * 0.5));
  const top = openAbove
    ? Math.max(54, anchor.y - menuH - 8)
    : Math.min(win.height - safeBottom - menuH, anchor.y + anchor.h + 8);

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: contentOp.value,
    transform: [{ scale: 1.04 - contentOp.value * 0.04 }],
  }));

  const useMetaball = HAS_METABALL && glassMode !== 'solid';

  return (
    <View style={style}>
      {/* Button transforms into the menu itself while open! */}
      <View ref={trigRef} collapsable={false} style={{ opacity: active && useMetaball ? 0 : 1 }}>
        {trigger({ open: mounted, onPress: handleOpen })}
      </View>

      <GlassOverlayPortal visible={mounted} onRequestClose={handleClose}>
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

          {/* Native 120Hz AGSL v7 Asymmetric Leading-Edge Menu Grow! */}
          {useMetaball ? (
            <LiquidGlassMetaballView
              groupId={groupId}
              mode="grow_morph"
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
              secondaryH={menuH}
              secondaryRadius={24}
              tintColorA={isDark ? '#151924' : '#FFFFFF'}
              tintAlphaA={isDark ? 0.62 : 0.54}
              active={active}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          <Animated.View
            onLayout={onMenuLayout}
            style={[
              styles.menu,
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
            {entries.map((entry) => {
              if (entry.type === 'label') {
                return (
                  <Text
                    key={entry.key}
                    style={[styles.groupLbl, { color: isDark ? 'rgba(255,255,255,0.46)' : 'rgba(17,24,39,0.48)' }]}
                  >
                    {entry.label}
                  </Text>
                );
              }
              if (entry.type === 'separator') {
                return (
                  <View
                    key={entry.key}
                    style={[styles.sep, { backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}
                  />
                );
              }
              if (entry.type === 'checkbox') {
                return (
                  <Pressable
                    key={entry.key}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      entry.onToggle(!entry.checked);
                    }}
                    style={styles.row}
                  >
                    <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: isDark ? '#F8FAFC' : '#111827' }}>
                      {entry.label}
                    </Text>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: entry.checked ? '#3291FF' : 'transparent' }}>
                      ✓
                    </Text>
                  </Pressable>
                );
              }
              if (entry.type === 'submenu') {
                const subOpen = openSubKey === entry.key;
                return (
                  <View key={entry.key}>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setOpenSubKey(subOpen ? null : entry.key);
                      }}
                      style={styles.row}
                    >
                      <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: isDark ? '#F8FAFC' : '#111827' }}>
                        {entry.label}
                      </Text>
                      <Text style={{ color: isDark ? '#94A3B8' : '#64748B', fontSize: 13 }}>
                        {subOpen ? '▾' : '▸'}
                      </Text>
                    </Pressable>
                    {subOpen ? (
                      <View style={styles.subBox}>
                        {entry.items.map((sub) => (
                          <Pressable
                            key={sub.key}
                            onPress={() => {
                              void Haptics.selectionAsync();
                              handleClose();
                              sub.onSelect?.();
                            }}
                            style={styles.subRow}
                          >
                            <Text style={{ fontSize: 13.5, color: isDark ? '#E2E8F0' : '#1E293B' }}>
                              {sub.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              }
              return (
                <Pressable
                  key={entry.key}
                  disabled={entry.disabled}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    handleClose();
                    entry.onSelect?.();
                  }}
                  style={[styles.row, entry.disabled && { opacity: 0.4 }]}
                >
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 14,
                      fontWeight: '500',
                      color: entry.destructive ? '#EF4444' : isDark ? '#F8FAFC' : '#111827',
                    }}
                  >
                    {entry.label}
                  </Text>
                  {entry.shortcut ? (
                    <Text style={{ fontSize: 12, color: isDark ? 'rgba(255,255,255,0.42)' : 'rgba(17,24,39,0.44)' }}>
                      {entry.shortcut}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </Animated.View>
        </View>
      </GlassOverlayPortal>
    </View>
  );
};

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    borderRadius: 24,
    padding: 6,
    overflow: 'hidden',
  },
  groupLbl: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 3,
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    gap: 8,
  },
  subBox: {
    paddingLeft: 14,
    paddingBottom: 4,
  },
  subRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
});

export default GlassMenu;
