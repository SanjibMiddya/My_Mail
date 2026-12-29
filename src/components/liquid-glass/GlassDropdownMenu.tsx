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

export interface GlassDropdownItem {
  key: string;
  label: string;
  destructive?: boolean;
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
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ x: 20, y: 180, w: 112, h: 38 });
  const openSV = useSharedValue<number>(0);

  const handleOpen = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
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
    openSV.value = withTiming(0, { duration: 150 });
    setTimeout(() => setOpen(false), 140);
  }, [openSV]);

  useEffect(() => {
    if (open) {
      openSV.value = 0;
      openSV.value = withSpring(1, { damping: 16, stiffness: 270, mass: 0.78 });
    }
  }, [open, openSV]);

  const win = Dimensions.get('window');
  const left = Math.max(12, Math.min(win.width - width - 12, anchor.x));
  const top = Math.min(win.height - 230, anchor.y + anchor.h + 8);
  const neckLeft = Math.max(18, Math.min(width - 44, anchor.x + anchor.w / 2 - left - 16));

  const listAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(openSV.value, [0, 0.25, 1], [0, 0.85, 1]),
    transform: [
      { translateY: interpolate(openSV.value, [0, 1], [-14, 0]) },
      { scaleY: interpolate(openSV.value, [0, 1], [0.76, 1]) },
      { scaleX: interpolate(openSV.value, [0, 1], [0.92, 1]) },
    ],
  }));

  const neckAnimStyle = useAnimatedStyle(() => {
    const mid = Math.sin(Math.max(0, Math.min(1, openSV.value)) * Math.PI);
    return {
      opacity: mid * 0.92,
      transform: [{ scaleX: 0.65 + mid * 0.45 }],
    };
  });

  const fillBg = isDark ? 'rgba(30,32,38,0.88)' : 'rgba(255,255,255,0.92)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const sepCol = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';

  return (
    <View ref={triggerRef} collapsable={false} style={style}>
      <Pressable
        onPress={handleOpen}
        style={[
          styles.trigger,
          {
            backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
            borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.10)',
          },
        ]}
      >
        {HAS_NATIVE_GLASS ? (
          <NativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={19}
            surfaceMode={surfaceMode}
            blurRadius={12}
            refraction={0.40}
            frost={isDark ? 0.36 : 0.48}
            tintColor={fillBg}
            style={[StyleSheet.absoluteFill, { borderRadius: 19 }]}
          />
        ) : null}
        <Text style={[styles.triggerText, { color: ink }]}>{label}</Text>
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
          <Path
            d="M6 9l6 6 6-6"
            stroke={ink}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Pressable>

      <Modal
        transparent
        visible={open}
        animationType="none"
        statusBarTranslucent
        onRequestClose={handleClose}
      >
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

          {/* Gooey liquid neck connecting trigger & dropdown mid-morph */}
          <Animated.View
            pointerEvents="none"
            style={[styles.neck, { left: left + neckLeft, top: top - 11 }, neckAnimStyle]}
          >
            <Svg width={32} height={14} viewBox="0 0 32 14" preserveAspectRatio="none">
              <Path d="M2,0 C10,5 22,5 30,0 L26,14 C20,10 12,10 6,14 Z" fill={fillBg} />
            </Svg>
          </Animated.View>

          <Animated.View style={[styles.listWrap, { left, top, width }, listAnimStyle]}>
            <View
              style={[
                styles.listCard,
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
              ) : null}

              {items.map((it) => (
                <View key={it.key}>
                  {it.separatorBefore ? (
                    <View style={[styles.sep, { backgroundColor: sepCol }]} />
                  ) : null}
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(
                        it.destructive
                          ? Haptics.ImpactFeedbackStyle.Medium
                          : Haptics.ImpactFeedbackStyle.Light
                      );
                      it.onSelect?.();
                      handleClose();
                    }}
                    style={styles.row}
                  >
                    <Text
                      style={[
                        styles.rowText,
                        { color: it.destructive ? '#EF4444' : ink },
                      ]}
                    >
                      {it.label}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  trigger: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    alignSelf: 'flex-start',
  },
  triggerText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  modalRoot: {
    flex: 1,
  },
  neck: {
    position: 'absolute',
    zIndex: 1,
  },
  listWrap: {
    position: 'absolute',
    zIndex: 2,
    elevation: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 22,
  },
  listCard: {
    borderRadius: 22,
    padding: 6,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  row: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  rowText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 10,
  },
});

export default GlassDropdownMenu;
