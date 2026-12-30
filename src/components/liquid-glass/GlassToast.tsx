import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { isLiquidGlassNativeAvailable } from '../../../modules/liquid-glass';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import { firePageGatherRipple } from './waveController';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const CRISP_SPRING = { damping: 26, stiffness: 320, mass: 0.76 } as const;

export type GlassToastType = 'default' | 'success' | 'info' | 'warning' | 'error' | 'loading';

export interface GlassToastAction {
  label: string;
  onAction: () => unknown;
}

export interface GlassToastOptions {
  id?: string;
  description?: string;
  type?: GlassToastType;
  duration?: number;
  action?: GlassToastAction;
  gather?: boolean;
}

export type GlassToastItem = GlassToastRecord;

export interface GlassToastRecord {
  id: string;
  title: string;
  description?: string;
  type: GlassToastType;
  duration: number;
  action?: GlassToastAction;
  createdAt: number;
}

let seq = 1;
let records: GlassToastRecord[] = [];
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

function scheduleAutoDismiss(rec: GlassToastRecord) {
  const prev = timers.get(rec.id);
  if (prev) clearTimeout(prev);
  if (!Number.isFinite(rec.duration) || rec.duration <= 0 || rec.type === 'loading') return;
  const tid = setTimeout(() => dismissToast(rec.id), rec.duration);
  timers.set(rec.id, tid);
}

function addToast(title: string, opts: GlassToastOptions = {}): string {
  const id = opts.id ?? `gt_${seq++}`;
  const rec: GlassToastRecord = {
    id,
    title,
    description: opts.description,
    type: opts.type ?? 'default',
    duration: opts.duration ?? (opts.type === 'loading' ? Infinity : 4200),
    action: opts.action,
    createdAt: Date.now(),
  };
  records = [rec, ...records.filter((r) => r.id !== id)].slice(0, 8);
  scheduleAutoDismiss(rec);
  if (opts.gather !== false) {
    firePageGatherRipple();
  }
  notify();
  return id;
}

function updateToast(id: string, patch: Partial<GlassToastRecord>) {
  records = records.map((r) => {
    if (r.id !== id) return r;
    const next = { ...r, ...patch };
    scheduleAutoDismiss(next);
    return next;
  });
  notify();
}

export function dismissToast(id?: string) {
  if (!id) {
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    records = [];
    notify();
    return;
  }
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  records = records.filter((r) => r.id !== id);
  notify();
}

export function clearAllToasts(): void {
  dismissToast();
}

export const toast = Object.assign(
  (title: string, opts?: GlassToastOptions) => addToast(title, opts),
  {
    success: (title: string, opts?: GlassToastOptions) => addToast(title, { ...opts, type: 'success' }),
    info: (title: string, opts?: GlassToastOptions) => addToast(title, { ...opts, type: 'info' }),
    warning: (title: string, opts?: GlassToastOptions) => addToast(title, { ...opts, type: 'warning' }),
    error: (title: string, opts?: GlassToastOptions) => addToast(title, { ...opts, type: 'error' }),
    loading: (title: string, opts?: GlassToastOptions) => addToast(title, { ...opts, type: 'loading', duration: Infinity }),
    update: updateToast,
    dismiss: dismissToast,
    promise: <T,>(
      p: Promise<T>,
      msgs: { loading: string; success: string; error: string }
    ): Promise<T> => {
      const id = addToast(msgs.loading, { type: 'loading', duration: Infinity });
      return p.then(
        (val) => {
          updateToast(id, { title: msgs.success, type: 'success', duration: 3600 });
          return val;
        },
        (err) => {
          updateToast(id, { title: msgs.error, type: 'error', duration: 4200 });
          throw err;
        }
      );
    },
  }
);

const LoadingDot: React.FC<{ color: string }> = ({ color }) => {
  const rot = useSharedValue<number>(0);
  useEffect(() => {
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 780, easing: Easing.linear }), -1, false);
  }, [rot]);
  const s = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={s}>
      <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
        <Path d="M21 12a9 9 0 1 1-6.22-8.56" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
};

const ToastGlyph: React.FC<{ type: GlassToastType }> = ({ type }) => {
  if (type === 'loading') return <LoadingDot color="#3291FF" />;
  if (type === 'success') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={10} fill="#10B981" />
        <Path d="M7.5 12.5l3 3 6-6.5" stroke="#FFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (type === 'error') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={10} fill="#EF4444" />
        <Path d="M9 9l6 6M15 9l-6 6" stroke="#FFF" strokeWidth={2.4} strokeLinecap="round" />
      </Svg>
    );
  }
  if (type === 'warning') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={10} fill="#F59E0B" />
        <Path d="M12 7.5v5.5M12 16.5h.01" stroke="#FFF" strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={10} fill="#3291FF" />
      <Path d="M12 11v5.5M12 7.5h.01" stroke="#FFF" strokeWidth={2.5} strokeLinecap="round" />
    </Svg>
  );
};

const ToastCardRow: React.FC<{
  item: GlassToastRecord;
  index: number;
  expanded: boolean;
  canExpand: boolean;
  onExpand: () => void;
  groupId: string;
  isDark: boolean;
}> = ({ item, index, expanded, canExpand, onExpand, groupId, isDark }) => {
  const dragX = useSharedValue<number>(0);

  const onSwipeDismiss = useCallback(() => {
    void Haptics.selectionAsync();
    dismissToast(item.id);
  }, [item.id]);

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .onUpdate((e) => {
      dragX.value = e.translationX;
    })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 76 || Math.abs(e.velocityX) > 650) {
        dragX.value = withTiming(e.translationX >= 0 ? 340 : -340, { duration: 150 });
        runOnJS(onSwipeDismiss)();
      } else {
        dragX.value = withSpring(0, CRISP_SPRING);
      }
    });

  const depthScale = expanded ? 1 : 1 - index * 0.045;
  const depthY = expanded ? 0 : index * 9;
  const depthOp = expanded ? 1 : Math.max(0.55, 1 - index * 0.22);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: depthOp,
    transform: [
      { translateX: dragX.value },
      { translateY: depthY },
      { scale: depthScale },
    ],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(140)}
        style={[
          expanded ? styles.expandedSlot : styles.stackedSlot,
          { zIndex: 20 - index },
          cardStyle,
        ]}
      >
        <Pressable
          onPress={() => {
            if (!expanded && canExpand) {
              void Haptics.selectionAsync();
              onExpand();
            }
          }}
          style={[
            styles.card,
            {
              borderColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.09)',
              backgroundColor: HAS_NATIVE_GLASS
                ? 'transparent'
                : isDark
                  ? 'rgba(24,26,34,0.92)'
                  : 'rgba(255,255,255,0.96)',
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <AdaptiveNativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={22}
              surfaceMode={1}
              style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
            />
          ) : null}

          <ToastGlyph type={item.type} />
          <View style={styles.textCol}>
            <Text
              numberOfLines={1}
              style={[styles.title, { color: isDark ? '#F8FAFC' : '#0F172A' }]}
            >
              {item.title}
            </Text>
            {item.description ? (
              <Text
                numberOfLines={2}
                style={[styles.desc, { color: isDark ? 'rgba(255,255,255,0.62)' : 'rgba(15,23,42,0.60)' }]}
              >
                {item.description}
              </Text>
            ) : null}
          </View>

          {item.action ? (
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                void item.action?.onAction();
                dismissToast(item.id);
              }}
              style={[
                styles.actBtn,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)' },
              ]}
            >
              <Text style={[styles.actTxt, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                {item.action.label}
              </Text>
            </Pressable>
          ) : null}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
};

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
  topOffset = 68,
  style,
}) => {
  const [list, setList] = useState<GlassToastRecord[]>(records);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const sub = () => setList([...records]);
    listeners.add(sub);
    return () => {
      listeners.delete(sub);
    };
  }, []);

  useEffect(() => {
    if (list.length <= 1 && expanded) {
      setExpanded(false);
    }
  }, [expanded, list.length]);

  if (list.length === 0) return null;
  const visible = expanded ? list.slice(0, 5) : list.slice(0, maxVisible);

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: topOffset }, style]}>
      {expanded && list.length > 1 ? (
        <Animated.View entering={FadeIn.duration(160)} style={styles.headerRow}>
          <Text style={[styles.headerTitle, { color: isDark ? '#F8FAFC' : '#0F172A' }]}>
            Notifications
          </Text>
          <View style={styles.headerBtns}>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setExpanded(false);
              }}
              style={[
                styles.hdrPill,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)' },
              ]}
            >
              <Text style={[styles.hdrPillTxt, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                Show less
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                dismissToast();
              }}
              style={[
                styles.hdrPill,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)' },
              ]}
            >
              <Text style={[styles.hdrPillTxt, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                Clear
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      ) : null}

      <View pointerEvents="box-none" style={expanded ? styles.expandedWrap : styles.stackWrap}>
        {visible.map((item, idx) => (
          <ToastCardRow
            key={item.id}
            item={item}
            index={idx}
            expanded={expanded}
            canExpand={list.length > 1}
            onExpand={() => setExpanded(true)}
            groupId={groupId}
            isDark={isDark}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 960,
    alignItems: 'center',
  },
  headerRow: {
    width: '100%',
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  headerBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  hdrPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  hdrPillTxt: {
    fontSize: 12,
    fontWeight: '600',
  },
  stackWrap: {
    width: '100%',
    maxWidth: 360,
    position: 'relative',
    minHeight: 74,
  },
  expandedWrap: {
    width: '100%',
    maxWidth: 360,
    gap: 8,
  },
  stackedSlot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  expandedSlot: {
    width: '100%',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    gap: 10,
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  desc: {
    fontSize: 12,
    marginTop: 1,
  },
  actBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  actTxt: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});

export default GlassToaster;
