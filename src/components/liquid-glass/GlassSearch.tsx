import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  isLiquidGlassMetaballAvailable,
  isLiquidGlassNativeAvailable,
  LiquidGlassMetaballView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { AdaptiveNativeGlass } from './AdaptiveNativeGlass';
import {
  DEFAULT_SURFACE,
  surfaceModeToNativeInt,
  useGlassSurface,
  type GlassSurface,
} from './glass-surface';

const HAS_METABALL = isLiquidGlassMetaballAvailable();
const HAS_NATIVE = isLiquidGlassNativeAvailable();

export interface GlassSearchItem {
  value: string;
  label: string;
  subtitle?: string;
}

export interface GlassSearchLayer {
  value: string;
  label: string;
  badgeText: string;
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

const BAR_H = 48;
const DROP_GAP = 7;

export const GlassSearch: React.FC<GlassSearchProps> = ({
  layers,
  placeholder = 'Search',
  layersAfter = 900,
  onAction,
  surface,
  groupId = 'mail_settings',
  isDark = true,
  style,
}) => {
  const glassMode = useGlassStyleMode();
  const around = useGlassSurface(surface === 'clear' ? undefined : surface, DEFAULT_SURFACE);
  const resolvedSurface: GlassSurface | 'clear' = surface === 'clear' ? 'clear' : around;

  const [hostW, setHostW] = useState(320);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeLayer, setActiveLayer] = useState<string | null>(null);
  const [budded, setBudded] = useState(true);

  const visibleLayers = useMemo(() => layers.slice(0, 4), [layers]);
  const nDrops = visibleLayers.length;

  useEffect(() => {
    if (query.trim().length > 0) {
      setBudded(false);
      return undefined;
    }
    if (focused) {
      const id = setTimeout(() => setBudded(true), layersAfter);
      return () => clearTimeout(id);
    }
    setBudded(true);
    return undefined;
  }, [focused, layersAfter, query]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: Array<{ item: GlassSearchItem; layer: GlassSearchLayer }> = [];
    for (const layer of layers) {
      if (activeLayer && layer.value !== activeLayer) continue;
      for (const item of layer.items) {
        if (
          item.label.toLowerCase().includes(q) ||
          (item.subtitle && item.subtitle.toLowerCase().includes(q))
        ) {
          out.push({ item, layer });
        }
      }
    }
    return out.slice(0, 6);
  }, [activeLayer, layers, query]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 120) setHostW(w);
  }, []);

  const showDroplets = budded && query.trim().length === 0 && nDrops > 0;
  const dropsSpace = showDroplets ? nDrops * (BAR_H + DROP_GAP) : 0;
  const dropsMarginSV = useSharedValue<number>(dropsSpace);
  useEffect(() => {
    dropsMarginSV.value = withTiming(dropsSpace, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [dropsMarginSV, dropsSpace]);
  const inputMarginAnimStyle = useAnimatedStyle(() => ({ marginRight: dropsMarginSV.value }));
  const useMetaball = HAS_METABALL && glassMode !== 'solid';
  const padV = 12;

  return (
    <View style={[styles.wrap, style]}>
      <View
        onLayout={onLayout}
        style={[styles.barStage, { height: BAR_H + padV * 2, marginVertical: -padV }]}
      >
        {useMetaball ? (
          <LiquidGlassMetaballView
            groupId={groupId}
            mode="bud_row"
            isDark={isDark}
            surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
            primaryX={0}
            primaryY={padV}
            primaryW={hostW}
            primaryH={BAR_H}
            primaryRadius={BAR_H / 2}
            dropletCount={nDrops}
            dropletGap={DROP_GAP}
            smoothK={24}
            tintColorA={isDark ? '#121622' : '#FFFFFF'}
            tintAlphaA={isDark ? 0.38 : 0.14}
            active={showDroplets}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View pointerEvents="none" style={[styles.fbRow, { width: hostW, height: BAR_H }]}>
            <View
              style={{
                flex: 1,
                height: BAR_H,
                borderRadius: BAR_H / 2,
                overflow: 'hidden',
                backgroundColor: HAS_NATIVE ? 'transparent' : isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)',
              }}
            >
              {HAS_NATIVE ? (
                <AdaptiveNativeGlass
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={BAR_H / 2}
                  surfaceMode={surfaceModeToNativeInt(resolvedSurface)}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
            </View>
            {showDroplets
              ? visibleLayers.map((l) => (
                  <View
                    key={l.value}
                    style={{
                      width: BAR_H,
                      height: BAR_H,
                      marginLeft: DROP_GAP,
                      borderRadius: BAR_H / 2,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)',
                    }}
                  />
                ))
              : null}
          </View>
        )}

        {/* Foreground Input + Droplet Buttons */}
        <View style={[styles.fgRow, { width: hostW, height: BAR_H }]}>
          <Animated.View style={[styles.inputBox, { flex: 1 }, inputMarginAnimStyle]}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Circle cx={11} cy={11} r={7} stroke={isDark ? '#94A3B8' : '#64748B'} strokeWidth={2} />
              <Path d="M20 20l-3.6-3.6" stroke={isDark ? '#94A3B8' : '#64748B'} strokeWidth={2} strokeLinecap="round" />
            </Svg>
            {activeLayer ? (
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setActiveLayer(null);
                }}
                style={styles.layerChip}
              >
                <Text style={styles.layerChipTxt}>
                  {layers.find((l) => l.value === activeLayer)?.label ?? activeLayer} ×
                </Text>
              </Pressable>
            ) : null}
            <TextInput
              value={query}
              onChangeText={setQuery}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={placeholder}
              placeholderTextColor={isDark ? 'rgba(255,255,255,0.44)' : 'rgba(17,24,39,0.44)'}
              style={[styles.input, { color: isDark ? '#F8FAFC' : '#111827' }]}
            />
          </Animated.View>

          {showDroplets ? (
            <View style={[styles.dropsOverlay, { gap: DROP_GAP }]}>
              {visibleLayers.map((layer) => {
                const isSel = activeLayer === layer.value;
                return (
                  <Pressable
                    key={layer.value}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setActiveLayer((cur) => (cur === layer.value ? null : layer.value));
                    }}
                    style={[
                      styles.dropHit,
                      isSel && { backgroundColor: 'rgba(50,145,255,0.28)' },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13.5,
                        fontWeight: '800',
                        color: isSel ? '#3291FF' : isDark ? '#E2E8F0' : '#1E293B',
                      }}
                    >
                      {layer.badgeText}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>

      {/* Growing Frosted Results Drawer */}
      {results.length > 0 ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(120)}
          style={[
            styles.resultsBox,
            {
              borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)',
              backgroundColor: HAS_NATIVE ? 'transparent' : isDark ? 'rgba(24,26,32,0.92)' : 'rgba(255,255,255,0.95)',
            },
          ]}
        >
          {HAS_NATIVE ? (
            <AdaptiveNativeGlass
              groupId={groupId}
              isDark={isDark}
              cornerRadius={22}
              surfaceMode={1}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          {results.map(({ item, layer }) => (
            <Pressable
              key={`${layer.value}-${item.value}`}
              onPress={() => {
                void Haptics.selectionAsync();
                onAction?.(item, layer);
                setQuery('');
              }}
              style={styles.resRow}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: isDark ? '#F8FAFC' : '#111827' }}>
                  {item.label}
                </Text>
                {item.subtitle ? (
                  <Text style={{ fontSize: 12, color: isDark ? 'rgba(255,255,255,0.55)' : 'rgba(17,24,39,0.55)' }}>
                    {item.subtitle}
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#3291FF' }}>{layer.label}</Text>
            </Pressable>
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  barStage: {
    justifyContent: 'center',
    position: 'relative',
  },
  fbRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
  },
  fgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  inputBox: {
    height: BAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 0,
  },
  layerChip: {
    backgroundColor: 'rgba(50,145,255,0.20)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  layerChipTxt: {
    color: '#3291FF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  dropsOverlay: {
    position: 'absolute',
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropHit: {
    width: BAR_H,
    height: BAR_H,
    borderRadius: BAR_H / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultsBox: {
    marginTop: 8,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    paddingVertical: 6,
  },
  resRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
});

export default GlassSearch;
