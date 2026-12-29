import React, { useEffect } from 'react';
import {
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

export interface GlassDialogAction {
  label: string;
  variant?: 'default' | 'primary' | 'destructive';
  onPress?: () => void;
}

export interface GlassDialogProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  alert?: boolean;
  actions?: readonly GlassDialogAction[];
  children?: React.ReactNode;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassDialog: React.FC<GlassDialogProps> = ({
  visible,
  onClose,
  title,
  description,
  alert = false,
  actions = [],
  children,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const surfaceMode = surfaceModeToNativeInt(surface === 'clear' ? 'clear' : around);

  const openSV = useSharedValue<number>(0);

  useEffect(() => {
    if (visible) {
      openSV.value = 0;
      openSV.value = withSpring(1, { damping: 18, stiffness: 280, mass: 0.78 });
    } else {
      openSV.value = withTiming(0, { duration: 160 });
    }
  }, [openSV, visible]);

  const scrimAnimStyle = useAnimatedStyle(() => ({
    opacity: openSV.value,
  }));

  const paneAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(openSV.value, [0, 0.35, 1], [0, 0.85, 1]),
    transform: [
      { scale: interpolate(openSV.value, [0, 1], [0.88, 1]) },
      { translateY: interpolate(openSV.value, [0, 1], [14, 0]) },
    ],
  }));

  const stackVertical = actions.length > 2;
  const paneBg = isDark ? 'rgba(32,34,40,0.88)' : 'rgba(255,255,255,0.92)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const muted = isDark ? 'rgba(226,232,240,0.68)' : 'rgba(17,24,39,0.62)';
  const radius = 32;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {
        if (!alert) onClose();
      }}
    >
      <View style={styles.root}>
        <Animated.View style={[styles.scrim, scrimAnimStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!alert) onClose();
            }}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.paneWrap,
            { maxWidth: alert ? 304 : 340 },
            paneAnimStyle,
            style,
          ]}
        >
          <View
            style={[
              styles.pane,
              {
                borderRadius: radius,
                backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : paneBg,
                borderColor: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.85)',
              },
            ]}
          >
            {HAS_NATIVE_GLASS ? (
              <NativeGlass
                groupId={groupId}
                isDark={isDark}
                cornerRadius={radius}
                surfaceMode={surfaceMode}
                blurRadius={18}
                refraction={0.34}
                chromatic={0.10}
                edgeReflection={0.34}
                vibrancy={1.28}
                frost={isDark ? 0.56 : 0.72}
                tintColor={paneBg}
                style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
              />
            ) : (
              <LinearGradient
                pointerEvents="none"
                colors={
                  isDark
                    ? ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.03)', 'rgba(0,0,0,0.16)']
                    : ['rgba(255,255,255,0.96)', 'rgba(255,255,255,0.75)']
                }
                style={StyleSheet.absoluteFill}
              />
            )}

            <View style={styles.body}>
              <Text style={[styles.title, { color: ink }]}>{title}</Text>
              {description ? (
                <Text style={[styles.desc, { color: muted }]}>{description}</Text>
              ) : null}
              {children ? <View style={styles.extra}>{children}</View> : null}
            </View>

            {actions.length > 0 ? (
              <View
                style={[
                  styles.footer,
                  { flexDirection: stackVertical ? 'column' : 'row' },
                ]}
              >
                {actions.map((act, idx) => {
                  const isPrimary = act.variant === 'primary';
                  const isDestructive = act.variant === 'destructive';
                  const btnBg = isPrimary
                    ? '#3291FF'
                    : isDestructive
                      ? '#EF4444'
                      : isDark
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(0,0,0,0.07)';
                  const btnText = isPrimary || isDestructive ? '#FFFFFF' : ink;
                  return (
                    <Pressable
                      key={`${act.label}-${idx}`}
                      onPress={() => {
                        void Haptics.impactAsync(
                          isDestructive
                            ? Haptics.ImpactFeedbackStyle.Medium
                            : Haptics.ImpactFeedbackStyle.Light
                        );
                        act.onPress?.();
                        onClose();
                      }}
                      style={[
                        styles.actionBtn,
                        !stackVertical && { flex: 1 },
                        { backgroundColor: btnBg },
                      ]}
                    >
                      <Text style={[styles.actionLabel, { color: btnText }]}>
                        {act.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.44)',
  },
  paneWrap: {
    width: '100%',
    elevation: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.34,
    shadowRadius: 30,
  },
  pane: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.6,
    padding: 16,
  },
  body: {
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 16,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  desc: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 6,
  },
  extra: {
    marginTop: 12,
  },
  footer: {
    gap: 10,
  },
  actionBtn: {
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  actionLabel: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
});

export default GlassDialog;
