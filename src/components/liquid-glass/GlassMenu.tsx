import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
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
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export type GlassMenuEntry =
  | { type: 'separator'; key: string }
  | { type: 'label'; key: string; label: string }
  | {
      type?: 'item';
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
  width = 236,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const anchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [openSubKey, setOpenSubKey] = useState<string | null>(null);
  const [anchorRect, setAnchorRect] = useState({ x: 24, y: 200, w: 110, h: 40 });
  const openSV = useSharedValue<number>(0);

  const handleOpen = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpenSubKey(null);
    const node = anchorRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        if (w > 0 && h > 0) setAnchorRect({ x, y, w, h });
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
      openSV.value = withSpring(1, { damping: 18, stiffness: 300, mass: 0.72 });
    }
  }, [open, openSV]);

  const win = Dimensions.get('window');
  const left = Math.max(12, Math.min(win.width - width - 12, anchorRect.x));
  const preferTop = anchorRect.y > win.height * 0.58;
  const top = preferTop
    ? Math.max(48, anchorRect.y - 240)
    : Math.min(win.height - 260, anchorRect.y + anchorRect.h + 8);

  const animStyle = useAnimatedStyle(() => ({
    opacity: interpolate(openSV.value, [0, 0.3, 1], [0, 0.86, 1]),
    transform: [
      { translateY: interpolate(openSV.value, [0, 1], [preferTop ? 10 : -10, 0]) },
      { scale: interpolate(openSV.value, [0, 1], [0.84, 1]) },
    ],
  }));

  const fillBg = isDark ? 'rgba(28,30,36,0.90)' : 'rgba(255,255,255,0.94)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const muted = isDark ? 'rgba(226,232,240,0.52)' : 'rgba(17,24,39,0.48)';
  const sepCol = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';

  return (
    <View ref={anchorRef} collapsable={false} style={style}>
      {trigger({ open, onPress: handleOpen })}

      <Modal
        transparent
        visible={open}
        animationType="none"
        statusBarTranslucent
        onRequestClose={handleClose}
      >
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

          <Animated.View style={[styles.menuWrap, { left, top, width }, animStyle]}>
            <View
              style={[
                styles.menuCard,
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
                  refraction={0.36}
                  chromatic={0.12}
                  edgeReflection={0.34}
                  frost={isDark ? 0.54 : 0.70}
                  tintColor={fillBg}
                  style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
                />
              ) : (
                <LinearGradient
                  pointerEvents="none"
                  colors={
                    isDark
                      ? ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.02)']
                      : ['rgba(255,255,255,0.96)', 'rgba(255,255,255,0.78)']
                  }
                  style={StyleSheet.absoluteFill}
                />
              )}

              {entries.map((entry) => {
                if (entry.type === 'separator') {
                  return <View key={entry.key} style={[styles.sep, { backgroundColor: sepCol }]} />;
                }
                if (entry.type === 'label') {
                  return (
                    <Text key={entry.key} style={[styles.groupLabel, { color: muted }]}>
                      {entry.label}
                    </Text>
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
                      <Text style={[styles.rowText, { color: ink }]}>{entry.label}</Text>
                      <View style={styles.checkSlot}>
                        {entry.checked ? (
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
                      </View>
                    </Pressable>
                  );
                }
                if (entry.type === 'submenu') {
                  const expanded = openSubKey === entry.key;
                  return (
                    <View key={entry.key}>
                      <Pressable
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setOpenSubKey(expanded ? null : entry.key);
                        }}
                        style={styles.row}
                      >
                        <Text style={[styles.rowText, { color: ink }]}>{entry.label}</Text>
                        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                          <Path
                            d={expanded ? 'M6 15l6-6 6 6' : 'M9 6l6 6-6 6'}
                            stroke={muted}
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      </Pressable>
                      {expanded ? (
                        <View
                          style={[
                            styles.subWrap,
                            {
                              backgroundColor: isDark
                                ? 'rgba(255,255,255,0.06)'
                                : 'rgba(0,0,0,0.04)',
                            },
                          ]}
                        >
                          {entry.items.map((sub) => (
                            <Pressable
                              key={sub.key}
                              onPress={() => {
                                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                sub.onSelect?.();
                                handleClose();
                              }}
                              style={styles.subRow}
                            >
                              <Text style={[styles.subText, { color: ink }]}>{sub.label}</Text>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  );
                }

                const textCol = entry.destructive ? '#EF4444' : ink;
                return (
                  <Pressable
                    key={entry.key}
                    disabled={entry.disabled}
                    onPress={() => {
                      void Haptics.impactAsync(
                        entry.destructive
                          ? Haptics.ImpactFeedbackStyle.Medium
                          : Haptics.ImpactFeedbackStyle.Light
                      );
                      entry.onSelect?.();
                      handleClose();
                    }}
                    style={[styles.row, { opacity: entry.disabled ? 0.4 : 1 }]}
                  >
                    <Text style={[styles.rowText, { color: textCol }]}>{entry.label}</Text>
                    {entry.shortcut ? (
                      <Text style={[styles.shortcut, { color: muted }]}>{entry.shortcut}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  menuWrap: {
    position: 'absolute',
    elevation: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 22,
  },
  menuCard: {
    borderRadius: 22,
    padding: 6,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  rowText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  shortcut: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  checkSlot: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 10,
  },
  subWrap: {
    borderRadius: 14,
    marginHorizontal: 6,
    marginBottom: 4,
    paddingVertical: 2,
  },
  subRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  subText: {
    fontSize: 13,
    fontWeight: '500',
  },
});

export default GlassMenu;
