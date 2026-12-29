import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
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
import Svg, { Path } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { GlassOverlayPortal } from './GlassPortal';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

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
  placeholder = 'Select an option',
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
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [anchor, setAnchor] = useState({ x: 18, y: 200, w: 260, h: 42 });
  const openSV = useSharedValue<number>(0);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.group && o.group.toLowerCase().includes(q))
    );
  }, [options, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, GlassSelectOption[]>();
    for (const opt of filtered) {
      const g = opt.group ?? '';
      const arr = map.get(g) ?? [];
      arr.push(opt);
      map.set(g, arr);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleOpen = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setQuery('');
    const node = triggerRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        if (w > 0 && h > 0) setAnchor({ x, y, w, h });
        setOpen(true);
      });
    } else {
      setOpen(true);
    }
  }, []);

  const handleClose = useCallback(() => {
    openSV.value = withTiming(0, { duration: 145 });
    setTimeout(() => setOpen(false), 135);
  }, [openSV]);

  useEffect(() => {
    if (open) {
      openSV.value = 0;
      openSV.value = withSpring(1, { damping: 18, stiffness: 280, mass: 0.74 });
    }
  }, [open, openSV]);

  const win = Dimensions.get('window');
  const popW = Math.max(anchor.w, 236);
  const left = Math.max(12, Math.min(win.width - popW - 12, anchor.x));
  const estMenuH = searchPlaceholder ? 268 : 216;
  const spaceBelow = win.height - (anchor.y + anchor.h) - 24;
  const preferTop = spaceBelow < estMenuH && anchor.y > estMenuH + 36;
  const top = preferTop
    ? Math.max(48, anchor.y - estMenuH - 10)
    : Math.min(win.height - estMenuH - 20, anchor.y + anchor.h + 10);

  const animStyle = useAnimatedStyle(() => ({
    opacity: interpolate(openSV.value, [0, 0.3, 1], [0, 0.88, 1]),
    transform: [
      { translateY: interpolate(openSV.value, [0, 1], [preferTop ? 12 : -12, 0]) },
      { scale: interpolate(openSV.value, [0, 1], [0.90, 1]) },
    ],
  }));

  const fillBg = isDark ? 'rgba(30,32,38,0.88)' : 'rgba(255,255,255,0.94)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const muted = isDark ? 'rgba(226,232,240,0.52)' : 'rgba(17,24,39,0.48)';

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={[styles.fieldLabel, { color: muted }]}>{label}</Text> : null}

      <View ref={triggerRef} collapsable={false}>
        <Pressable
          onPress={handleOpen}
          style={[
            styles.trigger,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
              borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.11)',
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={21}
              surfaceMode={surfaceMode}
              blurRadius={12}
              refraction={0.36}
              frost={isDark ? 0.38 : 0.50}
              tintColor={fillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: 21 }]}
            />
          ) : null}
          <Text
            numberOfLines={1}
            style={[
              styles.triggerValue,
              { color: selectedOption ? ink : muted },
            ]}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </Text>
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
            <Path
              d="M7 10l5 5 5-5"
              stroke={muted}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
      </View>

      <GlassOverlayPortal visible={open} onRequestClose={handleClose}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

          <Animated.View style={[styles.popWrap, { left, top, width: popW }, animStyle]}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
                  borderColor: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.10)',
                },
              ]}
            >
              {HAS_NATIVE_GLASS ? (
                <NativeGlass
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={22}
                  surfaceMode={surfaceMode}
                  blurRadius={16}
                  refraction={0.34}
                  chromatic={0.10}
                  edgeReflection={0.32}
                  frost={isDark ? 0.56 : 0.72}
                  tintColor={fillBg}
                  style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
                />
              ) : null}

              {searchPlaceholder ? (
                <View
                  style={[
                    styles.searchBox,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255,255,255,0.08)'
                        : 'rgba(0,0,0,0.05)',
                    },
                  ]}
                >
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={searchPlaceholder}
                    placeholderTextColor={muted}
                    style={[styles.searchInput, { color: ink }]}
                  />
                </View>
              ) : null}

              <ScrollView style={styles.listScroll} keyboardShouldPersistTaps="handled">
                {grouped.length === 0 ? (
                  <Text style={[styles.empty, { color: muted }]}>{emptyText}</Text>
                ) : (
                  grouped.map(([groupName, groupOpts]) => (
                    <View key={groupName || '__root'}>
                      {groupName ? (
                        <Text style={[styles.groupTitle, { color: muted }]}>{groupName}</Text>
                      ) : null}
                      {groupOpts.map((opt) => {
                        const sel = opt.value === value;
                        return (
                          <Pressable
                            key={opt.value}
                            disabled={opt.disabled}
                            onPress={() => {
                              void Haptics.selectionAsync();
                              onValueChange(opt.value);
                              handleClose();
                            }}
                            style={[
                              styles.optRow,
                              sel && {
                                backgroundColor: isDark
                                  ? 'rgba(50,145,255,0.18)'
                                  : 'rgba(50,145,255,0.12)',
                              },
                              { opacity: opt.disabled ? 0.4 : 1 },
                            ]}
                          >
                            <Text
                              style={[
                                styles.optText,
                                {
                                  color: sel ? '#3291FF' : ink,
                                  fontWeight: sel ? '700' : '500',
                                },
                              ]}
                            >
                              {opt.label}
                            </Text>
                            {sel ? (
                              <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                                <Path
                                  d="M5 13l4 4L19 7"
                                  stroke="#3291FF"
                                  strokeWidth={2.6}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </Svg>
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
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
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 6,
    marginLeft: 4,
  },
  trigger: {
    height: 42,
    borderRadius: 21,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  triggerValue: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  modalRoot: {
    flex: 1,
  },
  popWrap: {
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
  },
  card: {
    borderRadius: 22,
    padding: 8,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  searchBox: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 6,
  },
  searchInput: {
    fontSize: 13.5,
    paddingVertical: 0,
  },
  listScroll: {
    maxHeight: 220,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 3,
  },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
  },
  optText: {
    fontSize: 13.5,
  },
  empty: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 14,
  },
});

export default GlassSelect;
