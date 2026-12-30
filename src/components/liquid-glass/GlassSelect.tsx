import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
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

export interface GlassSelectOption {
  value: string;
  label: string;
  group?: string;
  disabled?: boolean;
}

export interface GlassSelectProps {
  label?: string;
  placeholder?: string;
  options: readonly GlassSelectOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  searchPlaceholder?: string;
  emptyText?: string;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassSelect: React.FC<GlassSelectProps> = ({
  label,
  placeholder = 'Select…',
  options,
  value,
  onValueChange,
  searchPlaceholder,
  emptyText = 'No results',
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
  const [query, setQuery] = useState('');
  const [anchor, setAnchor] = useState({ x: 32, y: 260, w: 260, h: 48 });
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
    setQuery('');
    const measureAndShow = (ox: number, oy: number) => {
      trigRef.current?.measureInWindow((x, y, w, h) => {
        if (w > 20 && h > 16) {
          setAnchor({ x: x - ox, y: y - oy, w, h });
        }
        setMounted(true);
        requestAnimationFrame(() => {
          setActive(true);
          contentOp.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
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
    contentOp.value = withTiming(0, { duration: 85, easing: Easing.in(Easing.quad) });
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setMounted(false);
    }, 265);
  }, [contentOp]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.group && o.group.toLowerCase().includes(q))
    );
  }, [options, query]);

  const selectedLabel = options.find((o) => o.value === value)?.label;
  const menuW = Math.max(anchor.w, 220);
  const menuH = Math.min(264, Math.max(132, filtered.length * 44 + (searchPlaceholder ? 54 : 18)));
  const safeBottom = 138;
  const spaceBelow = win.height - safeBottom - (anchor.y + anchor.h);
  const openAbove = spaceBelow < menuH && anchor.y > menuH + 54;
  const menuLeft = Math.max(12, Math.min(win.width - menuW - 12, anchor.x));
  const menuTop = openAbove
    ? Math.max(54, anchor.y - menuH - 12)
    : Math.min(win.height - safeBottom - menuH, anchor.y + anchor.h + 12);

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: contentOp.value,
    transform: [{ translateY: (1 - contentOp.value) * (openAbove ? 8 : -8) }],
  }));

  const useMetaball = HAS_METABALL && glassMode !== 'solid';

  return (
    <View style={[styles.wrap, style]}>
      {label ? (
        <Text style={[styles.fieldLabel, { color: isDark ? '#E2E8F0' : '#334155' }]}>
          {label}
        </Text>
      ) : null}

      <View ref={trigRef} collapsable={false}>
        <Pressable
          onPress={handleOpen}
          accessibilityRole="button"
          style={[
            styles.trigger,
            {
              opacity: active && useMetaball ? 0.01 : 1,
              borderColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.09)',
              backgroundColor: HAS_NATIVE ? 'transparent' : isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.85)',
            },
          ]}
        >
          {HAS_NATIVE ? (
            <AdaptiveNativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={24}
              surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Text
            numberOfLines={1}
            style={[
              styles.triggerTxt,
              {
                color: selectedLabel
                  ? isDark
                    ? '#F8FAFC'
                    : '#111827'
                  : isDark
                    ? 'rgba(255,255,255,0.48)'
                    : 'rgba(17,24,39,0.48)',
              },
            ]}
          >
            {selectedLabel ?? placeholder}
          </Text>
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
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

          {/* Native 120Hz AGSL v7 Stretching & Snapping Liquid Neck! */}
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
              secondaryW={menuW}
              secondaryH={menuH}
              secondaryRadius={24}
              smoothK={34}
              tintColorA={isDark ? '#141824' : '#FFFFFF'}
              tintAlphaA={isDark ? 0.56 : 0.46}
              tintColorB={isDark ? '#161A26' : '#FFFFFF'}
              tintAlphaB={isDark ? 0.62 : 0.54}
              active={active}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          {/* Trigger label overlay while metaball draws the fused trigger */}
          {useMetaball ? (
            <Pressable
              onPress={handleClose}
              style={[
                styles.floatingTriggerHit,
                { left: anchor.x, top: anchor.y, width: anchor.w, height: anchor.h },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[styles.triggerTxt, { color: isDark ? '#F8FAFC' : '#111827' }]}
              >
                {selectedLabel ?? placeholder}
              </Text>
            </Pressable>
          ) : null}

          {/* List Content */}
          <Animated.View
            style={[
              styles.menuBox,
              {
                left: menuLeft,
                top: menuTop,
                width: menuW,
                height: menuH,
                backgroundColor: useMetaball
                  ? 'transparent'
                  : isDark
                    ? 'rgba(26,28,36,0.94)'
                    : 'rgba(255,255,255,0.96)',
              },
              contentAnimStyle,
            ]}
          >
            {searchPlaceholder ? (
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
                placeholderTextColor={isDark ? 'rgba(255,255,255,0.44)' : 'rgba(17,24,39,0.44)'}
                style={[
                  styles.searchInput,
                  {
                    color: isDark ? '#F8FAFC' : '#111827',
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
                  },
                ]}
              />
            ) : null}

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 6 }}>
              {filtered.length === 0 ? (
                <Text style={styles.emptyTxt}>{emptyText}</Text>
              ) : (
                filtered.map((opt, idx) => {
                  const prevGroup = idx > 0 ? filtered[idx - 1]?.group : undefined;
                  const showHeading = Boolean(opt.group && opt.group !== prevGroup);
                  const isSel = opt.value === value;
                  return (
                    <React.Fragment key={opt.value}>
                      {showHeading ? (
                        <Text
                          style={[
                            styles.groupHead,
                            { color: isDark ? 'rgba(255,255,255,0.46)' : 'rgba(17,24,39,0.48)' },
                          ]}
                        >
                          {opt.group}
                        </Text>
                      ) : null}
                      <Pressable
                        disabled={opt.disabled}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          onValueChange(opt.value);
                          handleClose();
                        }}
                        style={[
                          styles.optRow,
                          isSel && { backgroundColor: isDark ? 'rgba(50,145,255,0.22)' : 'rgba(50,145,255,0.12)' },
                          opt.disabled && { opacity: 0.4 },
                        ]}
                      >
                        <Text
                          style={{
                            flex: 1,
                            fontSize: 14,
                            fontWeight: isSel ? '700' : '500',
                            color: isSel ? '#3291FF' : isDark ? '#F8FAFC' : '#111827',
                          }}
                        >
                          {opt.label}
                        </Text>
                        {isSel ? <Text style={{ color: '#3291FF', fontWeight: '800' }}>✓</Text> : null}
                      </Pressable>
                    </React.Fragment>
                  );
                })
              )}
            </ScrollView>
          </Animated.View>
        </View>
      </GlassOverlayPortal>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
    marginLeft: 6,
  },
  trigger: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  floatingTriggerHit: {
    position: 'absolute',
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  triggerTxt: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  menuBox: {
    position: 'absolute',
    borderRadius: 24,
    overflow: 'hidden',
  },
  searchInput: {
    margin: 8,
    marginBottom: 4,
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 12,
    fontSize: 13.5,
  },
  groupHead: {
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 4,
  },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  emptyTxt: {
    textAlign: 'center',
    paddingVertical: 20,
    color: '#94A3B8',
    fontSize: 13,
  },
});

export default GlassSelect;
