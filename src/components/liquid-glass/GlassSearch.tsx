import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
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
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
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

export interface GlassSearchItem {
  value: string;
  label: string;
  subtitle?: string;
}

export interface GlassSearchLayer {
  value: string;
  label: string;
  badgeText?: string;
  icon?: React.ReactNode;
  items: readonly GlassSearchItem[];
}

export interface GlassSearchProps {
  layers: readonly GlassSearchLayer[];
  placeholder?: string;
  layersAfter?: number;
  onAction?: (item: GlassSearchItem, layer: GlassSearchLayer) => void;
  surface?: GlassSurface | 'clear';
  groupId?: string;
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const SearchGlyph: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={2.2} />
    <Path d="M20 20l-3.6-3.6" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>
);

const BudDroplet: React.FC<{
  layer: GlassSearchLayer;
  index: number;
  visible: boolean;
  active: boolean;
  isDark: boolean;
  groupId: string;
  surfaceMode: number;
  onPress: () => void;
}> = React.memo(({ layer, index, visible, active, isDark, groupId, surfaceMode, onPress }) => {
  const budSV = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    const delayMs = visible ? 40 + index * 55 : 0;
    budSV.value = withDelay(
      delayMs,
      withSpring(visible ? 1 : 0, {
        damping: visible ? 14 : 18,
        stiffness: visible ? 220 : 280,
        mass: 0.78,
      })
    );
  }, [budSV, index, visible]);

  const wrapStyle = useAnimatedStyle(() => ({
    width: interpolate(budSV.value, [0, 1], [0, 44]),
    marginLeft: interpolate(budSV.value, [0, 1], [0, 7]),
    opacity: interpolate(budSV.value, [0, 0.3, 1], [0, 0.75, 1]),
    transform: [
      { scale: interpolate(budSV.value, [0, 1], [0.42, 1]) },
      { translateX: interpolate(budSV.value, [0, 1], [-14, 0]) },
    ],
  }));

  const bg = active
    ? '#3291FF'
    : isDark
      ? 'rgba(38,40,48,0.82)'
      : 'rgba(255,255,255,0.86)';

  return (
    <Animated.View style={[styles.budSlot, wrapStyle]}>
      <Pressable
        disabled={!visible}
        onPress={onPress}
        style={[
          styles.budBtn,
          {
            backgroundColor: !active && HAS_NATIVE_GLASS ? 'transparent' : bg,
            borderColor: active
              ? '#60A5FA'
              : isDark
                ? 'rgba(255,255,255,0.22)'
                : 'rgba(0,0,0,0.12)',
          },
        ]}
      >
        {!active && HAS_NATIVE_GLASS ? (
          <NativeGlass
            groupId={groupId}
            isDark={isDark}
            cornerRadius={22}
            surfaceMode={surfaceMode}
            blurRadius={12}
            refraction={0.44}
            chromatic={0.14}
            edgeReflection={0.34}
            frost={isDark ? 0.36 : 0.48}
            tintColor={bg}
            style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
          />
        ) : null}
        {layer.icon ?? (
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: active ? '#FFFFFF' : isDark ? '#F1F5F9' : '#111827',
            }}
          >
            {layer.badgeText ?? layer.label.slice(0, 1).toUpperCase()}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
});

export const GlassSearch: React.FC<GlassSearchProps> = ({
  layers,
  placeholder = 'Search mail, people, files…',
  layersAfter = 420,
  onAction,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;
  const surfaceMode = surfaceModeToNativeInt(resolvedSurface);

  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [budsOut, setBudsOut] = useState(true);
  const [activeLayer, setActiveLayer] = useState<string | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const budLayers = useMemo(() => layers.slice(0, 4), [layers]);

  // Empty & idle -> bud layer droplets out; typing -> melt back in
  useEffect(() => {
    if (query.trim().length > 0) {
      setBudsOut(false);
      return undefined;
    }
    if (!focused) {
      setBudsOut(true);
      return undefined;
    }
    const t = setTimeout(() => setBudsOut(true), layersAfter);
    return () => clearTimeout(t);
  }, [focused, layersAfter, query]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && !activeLayer) return [];
    const out: Array<{ item: GlassSearchItem; layer: GlassSearchLayer }> = [];
    for (const layer of layers) {
      if (activeLayer && layer.value !== activeLayer) continue;
      for (const item of layer.items) {
        const hay = `${item.label} ${item.subtitle ?? ''}`.toLowerCase();
        if (!q || hay.includes(q)) {
          out.push({ item, layer });
        }
      }
    }
    return out.slice(0, 6);
  }, [activeLayer, layers, query]);

  const completion = useMemo(() => {
    const q = query.trim();
    const firstMatch = matches[0];
    if (!q || !firstMatch) return '';
    const top = firstMatch.item.label;
    if (top.toLowerCase().startsWith(q.toLowerCase()) && top.length > q.length) {
      return top.slice(q.length);
    }
    return '';
  }, [matches, query]);

  const openResults = matches.length > 0 || query.trim().length > 0;
  const resultsSV = useSharedValue(openResults ? 1 : 0);

  useEffect(() => {
    resultsSV.value = withSpring(openResults ? 1 : 0, {
      damping: 20,
      stiffness: 240,
      mass: 0.78,
    });
  }, [openResults, resultsSV]);

  const panelAnimStyle = useAnimatedStyle(() => ({
    opacity: resultsSV.value,
    maxHeight: interpolate(resultsSV.value, [0, 1], [0, 310]),
    marginTop: interpolate(resultsSV.value, [0, 1], [0, 8]),
  }));

  const handleSelectItem = useCallback(
    (item: GlassSearchItem, layer: GlassSearchLayer) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onAction?.(item, layer);
      setQuery('');
      setActiveLayer(null);
      inputRef.current?.blur();
    },
    [onAction]
  );

  const activeLayerObj = layers.find((l) => l.value === activeLayer) ?? null;
  const fillBg = isDark ? 'rgba(30,32,38,0.78)' : 'rgba(255,255,255,0.84)';
  const borderCol = focused
    ? '#3291FF'
    : isDark
      ? 'rgba(255,255,255,0.22)'
      : 'rgba(0,0,0,0.12)';
  const textColor = isDark ? '#F8FAFC' : '#111827';
  const mutedColor = isDark ? 'rgba(226,232,240,0.52)' : 'rgba(17,24,39,0.46)';

  return (
    <View style={[styles.wrap, style]}>
      {/* Search Bar + Budding Layer Droplets Row */}
      <View style={styles.topRow}>
        <Pressable
          onPress={() => inputRef.current?.focus()}
          style={[
            styles.bar,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
              borderColor: borderCol,
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={22}
              surfaceMode={surfaceMode}
              blurRadius={12}
              refraction={0.36}
              chromatic={0.12}
              edgeReflection={0.30}
              frost={isDark ? 0.38 : 0.50}
              tintColor={fillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
            />
          ) : (
            <LinearGradient
              pointerEvents="none"
              colors={
                isDark
                  ? ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.02)']
                  : ['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.55)']
              }
              style={StyleSheet.absoluteFill}
            />
          )}

          <SearchGlyph color={mutedColor} />

          {activeLayerObj ? (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setActiveLayer(null);
              }}
              style={styles.activeChip}
            >
              <Text style={styles.activeChipText}>{activeLayerObj.label} ×</Text>
            </Pressable>
          ) : null}

          <View style={styles.inputBox}>
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={placeholder}
              placeholderTextColor={mutedColor}
              style={[styles.input, { color: textColor }]}
            />
            {completion ? (
              <Text
                pointerEvents="none"
                numberOfLines={1}
                style={[styles.completionGhost, { color: mutedColor }]}
              >
                <Text style={{ color: 'transparent' }}>{query}</Text>
                {completion}
              </Text>
            ) : null}
          </View>
        </Pressable>

        {/* Up to 4 Budding Layer Droplets */}
        {budLayers.map((layer, idx) => (
          <BudDroplet
            key={layer.value}
            layer={layer}
            index={idx}
            visible={budsOut && !openResults}
            active={activeLayer === layer.value}
            isDark={isDark}
            groupId={groupId}
            surfaceMode={surfaceMode}
            onPress={() => {
              void Haptics.selectionAsync();
              setActiveLayer((cur) => (cur === layer.value ? null : layer.value));
              inputRef.current?.focus();
            }}
          />
        ))}
      </View>

      {/* Expanding Glass Results Sheet */}
      <Animated.View style={[styles.resultsOuter, panelAnimStyle]}>
        <View
          style={[
            styles.resultsCard,
            {
              backgroundColor: HAS_NATIVE_GLASS ? 'transparent' : fillBg,
              borderColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.10)',
            },
          ]}
        >
          {HAS_NATIVE_GLASS ? (
            <NativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={20}
              surfaceMode={surfaceMode}
              blurRadius={14}
              refraction={0.30}
              chromatic={0.08}
              edgeReflection={0.26}
              frost={isDark ? 0.46 : 0.58}
              tintColor={fillBg}
              style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
            />
          ) : null}

          {/* Layer Filter Chips */}
          <View style={styles.chipRow}>
            <Pressable
              onPress={() => setActiveLayer(null)}
              style={[
                styles.filterChip,
                {
                  backgroundColor:
                    activeLayer === null
                      ? '#3291FF'
                      : isDark
                        ? 'rgba(255,255,255,0.08)'
                        : 'rgba(0,0,0,0.06)',
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: '600',
                  color: activeLayer === null ? '#FFFFFF' : textColor,
                }}
              >
                All
              </Text>
            </Pressable>
            {layers.map((l) => {
              const sel = activeLayer === l.value;
              return (
                <Pressable
                  key={l.value}
                  onPress={() => setActiveLayer(sel ? null : l.value)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: sel
                        ? '#3291FF'
                        : isDark
                          ? 'rgba(255,255,255,0.08)'
                          : 'rgba(0,0,0,0.06)',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '600',
                      color: sel ? '#FFFFFF' : textColor,
                    }}
                  >
                    {l.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {matches.length === 0 ? (
            <Text style={[styles.emptyText, { color: mutedColor }]}>No matching items</Text>
          ) : (
            matches.map(({ item, layer }) => (
              <Pressable
                key={`${layer.value}:${item.value}`}
                onPress={() => handleSelectItem(item, layer)}
                style={[
                  styles.resultRow,
                  { borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.resultTitle, { color: textColor }]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  {item.subtitle ? (
                    <Text style={[styles.resultSub, { color: mutedColor }]} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.layerTag, { color: mutedColor }]}>{layer.label}</Text>
              </Pressable>
            ))
          )}
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bar: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.6,
  },
  activeChip: {
    backgroundColor: '#3291FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  activeChipText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  inputBox: {
    flex: 1,
    justifyContent: 'center',
  },
  input: {
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  completionGhost: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontSize: 14,
    fontWeight: '500',
  },
  budSlot: {
    overflow: 'visible',
    alignItems: 'center',
    justifyContent: 'center',
  },
  budBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  resultsOuter: {
    overflow: 'hidden',
  },
  resultsCard: {
    borderRadius: 20,
    padding: 10,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  emptyText: {
    fontSize: 12.5,
    textAlign: 'center',
    paddingVertical: 12,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  resultTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  resultSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  layerTag: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default GlassSearch;
