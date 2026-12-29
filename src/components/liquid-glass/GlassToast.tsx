import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { firePageGatherRipple } from './waveController';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlass = AdaptiveNativeGlass;

export type GlassToastType = 'default' | 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface GlassToastAction {
  label: string;
  onAction: () => void;
}

export interface GlassToastItem {
  id: number;
  type: GlassToastType;
  title: string;
  description?: string;
  action?: GlassToastAction;
  duration: number;
}

export interface GlassToastOptions {
  type?: GlassToastType;
  description?: string;
  action?: GlassToastAction;
  duration?: number;
  gather?: boolean;
}

let toastSeq = 0;
let queue: GlassToastItem[] = [];
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit(): void {
  for (const cb of listeners) {
    try { cb(); } catch {}
  }
}

export function dismissToast(id: number): void {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
  const next = queue.filter((x) => x.id !== id);
  if (next.length !== queue.length) {
    queue = next;
    emit();
  }
}

export function clearAllToasts(): void {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  if (queue.length > 0) {
    queue = [];
    emit();
  }
}

function scheduleDismiss(id: number, duration: number): void {
  const prev = timers.get(id);
  if (prev) clearTimeout(prev);
  if (duration > 0) {
    timers.set(
      id,
      setTimeout(() => dismissToast(id), duration)
    );
  }
}

function pushToast(title: string, opts?: GlassToastOptions): number {
  const id = ++toastSeq;
  const type = opts?.type ?? 'default';
  const duration = opts?.duration ?? (type === 'loading' ? 0 : 4200);
  const item: GlassToastItem = {
    id,
    type,
    title,
    description: opts?.description,
    action: opts?.action,
    duration,
  };
  queue = [item, ...queue].slice(0, 8);
  if (opts?.gather !== false) {
    firePageGatherRipple();
  }
  scheduleDismiss(id, duration);
  emit();
  return id;
}

function updateToast(id: number, patch: Partial<Omit<GlassToastItem, 'id'>>): void {
  queue = queue.map((it) => (it.id === id ? { ...it, ...patch } : it));
  if (patch.duration !== undefined) {
    scheduleDismiss(id, patch.duration);
  }
  emit();
}

export interface GlassToastFn {
  (title: string, opts?: GlassToastOptions): number;
  success: (title: string, opts?: Omit<GlassToastOptions, 'type'>) => number;
  error: (title: string, opts?: Omit<GlassToastOptions, 'type'>) => number;
  warning: (title: string, opts?: Omit<GlassToastOptions, 'type'>) => number;
  info: (title: string, opts?: Omit<GlassToastOptions, 'type'>) => number;
  dismiss: (id: number) => void;
  clear: () => void;
  promise: <T>(
    p: Promise<T>,
    labels: { loading: string; success: string; error: string }
  ) => Promise<T>;
}

export const toast: GlassToastFn = Object.assign(
  (title: string, opts?: GlassToastOptions) => pushToast(title, opts),
  {
    success: (title: string, opts?: Omit<GlassToastOptions, 'type'>) =>
      pushToast(title, { ...opts, type: 'success' }),
    error: (title: string, opts?: Omit<GlassToastOptions, 'type'>) =>
      pushToast(title, { ...opts, type: 'error' }),
    warning: (title: string, opts?: Omit<GlassToastOptions, 'type'>) =>
      pushToast(title, { ...opts, type: 'warning' }),
    info: (title: string, opts?: Omit<GlassToastOptions, 'type'>) =>
      pushToast(title, { ...opts, type: 'info' }),
    dismiss: dismissToast,
    clear: clearAllToasts,
    promise: <T,>(
      p: Promise<T>,
      labels: { loading: string; success: string; error: string }
    ): Promise<T> => {
      const id = pushToast(labels.loading, { type: 'loading', duration: 0 });
      return p.then(
        (res) => {
          updateToast(id, { type: 'success', title: labels.success, duration: 3600 });
          return res;
        },
        (err) => {
          updateToast(id, { type: 'error', title: labels.error, duration: 4200 });
          throw err;
        }
      );
    },
  }
);

const ToastTypeGlyph: React.FC<{ type: GlassToastType }> = ({ type }) => {
  if (type === 'success') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} fill="#10B981" />
        <Path d="M8 12.4l2.6 2.6L16.4 9.2" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (type === 'error') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} fill="#EF4444" />
        <Path d="M9 9l6 6M15 9l-6 6" stroke="#FFFFFF" strokeWidth={2.3} strokeLinecap="round" />
      </Svg>
    );
  }
  if (type === 'warning') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} fill="#F59E0B" />
        <Path d="M12 8v5M12 16.2h.01" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} fill="#3291FF" />
      <Path d="M12 10.5v5.5M12 7.5h.01" stroke="#FFFFFF" strokeWidth={2.3} strokeLinecap="round" />
    </Svg>
  );
};

const ToastCard: React.FC<{
  item: GlassToastItem;
  index: number;
  expanded: boolean;
  isDark: boolean;
  groupId: string;
  onExpandToggle: () => void;
}> = React.memo(({ item, index, expanded, isDark, groupId, onExpandToggle }) => {
  const dragX = useSharedValue<number>(0);
  const enterSV = useSharedValue<number>(0);

  useEffect(() => {
    enterSV.value = withSpring(1, { damping: 18, stiffness: 280, mass: 0.72 });
  }, [enterSV]);

  const dismissJS = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    dismissToast(item.id);
  };

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-10, 10])
        .onUpdate((e) => {
          dragX.value = e.translationX;
        })
        .onEnd((e) => {
          if (Math.abs(e.translationX) > 78 || Math.abs(e.velocityX) > 520) {
            const target = e.translationX >= 0 ? 360 : -360;
            dragX.value = withTiming(target, { duration: 180 }, () => {
              runOnJS(dismissJS)();
            });
          } else {
            dragX.value = withSpring(0, { damping: 18, stiffness: 260 });
          }
        }),
    [dragX]
  );

  const depthScale = expanded ? 1 : Math.max(0.88, 1 - index * 0.05);
  const stackOffset = expanded ? 0 : index * 9;

  const animStyle = useAnimatedStyle(() => ({
    opacity: enterSV.value * (expanded ? 1 : Math.max(0.55, 1 - index * 0.2)),
    transform: [
      { translateX: dragX.value },
      { translateY: (1 - enterSV.value) * -18 + stackOffset },
      { scale: depthScale },
    ],
  }));

  const bg = isDark ? 'rgba(28,30,36,0.88)' : 'rgba(255,255,255,0.92)';
  const ink = isDark ? '#F8FAFC' : '#111827';
  const muted = isDark ? 'rgba(226,232,240,0.65)' : 'rgba(17,24,39,0.58)';

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          styles.toastOuter,
          !expanded && index > 0 ? styles.stackedAbsolute : styles.expandedGap,
          { zIndex: 20 - index },
          animStyle,
        ]}
      >
        <Pressable
          onPress={onExpandToggle}
          style={[
            styles.toastCard,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : bg,
              borderColor: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.10)',
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={20}
              surfaceMode={2}
              blurRadius={16}
              refraction={0.34}
              chromatic={0.10}
              edgeReflection={0.34}
              frost={isDark ? 0.54 : 0.70}
              tintColor={bg}
              style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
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

          <ToastTypeGlyph type={item.type} />
          <View style={styles.toastTextCol}>
            <Text style={[styles.toastTitle, { color: ink }]} numberOfLines={1}>
              {item.title}
            </Text>
            {item.description ? (
              <Text style={[styles.toastDesc, { color: muted }]} numberOfLines={2}>
                {item.description}
              </Text>
            ) : null}
          </View>

          {item.action ? (
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                item.action?.onAction();
                dismissToast(item.id);
              }}
              style={styles.toastActionBtn}
            >
              <Text style={styles.toastActionText}>{item.action.label}</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => dismissToast(item.id)}
            hitSlop={8}
            style={styles.closeBtn}
          >
            <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
              <Path d="M7 7l10 10M17 7L7 17" stroke={muted} strokeWidth={2.4} strokeLinecap="round" />
            </Svg>
          </Pressable>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
});

export interface GlassToasterProps {
  maxVisible?: number;
  groupId?: string;
  isDark?: boolean;
  topOffset?: number;
  style?: StyleProp<ViewStyle>;
}

export const GlassToaster: React.FC<GlassToasterProps> = ({
  maxVisible = 3,
  groupId = 'mail_settings',
  isDark = true,
  topOffset = 58,
  style,
}) => {
  const [items, setItems] = useState<GlassToastItem[]>(queue);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const sync = () => {
      setItems([...queue]);
      if (queue.length <= 1) setExpanded(false);
    };
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  if (items.length === 0) return null;

  const visible = expanded ? items : items.slice(0, maxVisible);
  const pillBg = isDark ? 'rgba(30,32,38,0.88)' : 'rgba(255,255,255,0.92)';
  const ink = isDark ? '#F8FAFC' : '#111827';

  return (
    <View pointerEvents="box-none" style={[styles.toasterWrap, { top: topOffset }, style]}>
      {expanded && items.length > 1 ? (
        <View style={styles.headerBar}>
          <Pressable
            onPress={() => setExpanded(false)}
            style={[styles.headerPill, { backgroundColor: pillBg }]}
          >
            <Text style={[styles.headerPillText, { color: ink }]}>Show less</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              clearAllToasts();
            }}
            style={[styles.headerPill, { backgroundColor: pillBg }]}
          >
            <Text style={[styles.headerPillText, { color: '#EF4444' }]}>Clear all</Text>
          </Pressable>
        </View>
      ) : null}

      <View pointerEvents="box-none" style={styles.stackBox}>
        {visible.map((item, idx) => (
          <ToastCard
            key={item.id}
            item={item}
            index={idx}
            expanded={expanded}
            isDark={isDark}
            groupId={groupId}
            onExpandToggle={() => {
              if (items.length > 1) {
                void Haptics.selectionAsync();
                setExpanded((e) => !e);
              }
            }}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  toasterWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 999,
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  headerPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  headerPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stackBox: {
    position: 'relative',
  },
  toastOuter: {
    width: '100%',
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
  },
  stackedAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  expandedGap: {
    marginBottom: 8,
  },
  toastCard: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  toastTextCol: {
    flex: 1,
  },
  toastTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  toastDesc: {
    fontSize: 12,
    marginTop: 1,
  },
  toastActionBtn: {
    backgroundColor: '#3291FF',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  toastActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
});

export default GlassToaster;
