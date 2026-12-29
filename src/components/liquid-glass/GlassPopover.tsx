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
  from = 'bottom',
  width = 248,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const anchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState({ x: 24, y: 200, w: 120, h: 40 });
  const openSV = useSharedValue<number>(0);

  const handleOpen = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const node = anchorRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        if (w > 0 && h > 0) {
          setAnchorRect({ x, y, w, h });
        }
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
      openSV.value = withSpring(1, { damping: 18, stiffness: 290, mass: 0.74 });
    }
  }, [open, openSV]);

  const win = Dimensions.get('window');
  const left = Math.max(14, Math.min(win.width - width - 14, anchorRect.x + anchorRect.w / 2 - width / 2));
  const preferTop = from === 'top' || anchorRect.y > win.height * 0.64;
  const top = preferTop
    ? Math.max(48, anchorRect.y - 196)
    : Math.min(win.height - 220, anchorRect.y + anchorRect.h + 10);

  const popAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(openSV.value, [0, 0.3, 1], [0, 0.85, 1]),
    transform: [
      { translateY: interpolate(openSV.value, [0, 1], [preferTop ? 12 : -12, 0]) },
      { scale: interpolate(openSV.value, [0, 1], [0.86, 1]) },
    ],
  }));

  const fillBg = isDark ? 'rgba(30,32,38,0.88)' : 'rgba(255,255,255,0.92)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const muted = isDark ? 'rgba(226,232,240,0.62)' : 'rgba(17,24,39,0.58)';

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

          <Animated.View style={[styles.popWrap, { left, top, width }, popAnimStyle]}>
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
                  cornerRadius={24}
                  surfaceMode={surfaceMode}
                  blurRadius={16}
                  refraction={0.36}
                  chromatic={0.12}
                  edgeReflection={0.34}
                  frost={isDark ? 0.52 : 0.68}
                  tintColor={fillBg}
                  style={[StyleSheet.absoluteFill, { borderRadius: 24 }]}
                />
              ) : (
                <LinearGradient
                  pointerEvents="none"
                  colors={
                    isDark
                      ? ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.03)']
                      : ['rgba(255,255,255,0.96)', 'rgba(255,255,255,0.78)']
                  }
                  style={StyleSheet.absoluteFill}
                />
              )}

              {title ? <Text style={[styles.title, { color: ink }]}>{title}</Text> : null}
              {description ? (
                <Text style={[styles.desc, { color: muted }]}>{description}</Text>
              ) : null}
              <View style={styles.content}>{children({ close: handleClose })}</View>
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
  popWrap: {
    position: 'absolute',
    elevation: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
  },
  card: {
    borderRadius: 24,
    padding: 14,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  desc: {
    fontSize: 12,
    lineHeight: 16.5,
    marginTop: 2,
    marginBottom: 8,
  },
  content: {
    marginTop: 4,
  },
});

export default GlassPopover;
