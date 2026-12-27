import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import type { CachedMailSummary } from '../services/aiSummaryService';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { MailMessage } from '../types/mail';
import { formatSenderDisplayName } from '../utils/mailTextFormat';
import { SenderAvatar } from './SenderAvatar';
import { SfMailIcon } from './SfMailIcons';
import { SmoothRotatingChevron } from './SmoothAccordion';

export interface PrioritySummaryRow {
  message: MailMessage;
  summary: CachedMailSummary;
}

interface Props {
  theme: MailThemeTokens;
  items: PrioritySummaryRow[];
  loading: boolean;
  hasApiKey: boolean;
  aiError?: string | null;
  onOpenMessage: (messageId: string) => void;
  onRefresh: () => void;
  onConfigureAi: () => void;
}

const EXPAND_SPRING = { damping: 26, stiffness: 320, mass: 0.78 } as const;

const AppleIntelligenceRing: React.FC<{ size?: number; spinning?: boolean }> = ({
  size = 18,
  spinning = false,
}) => {
  const spin = useSharedValue(0);

  useEffect(() => {
    if (spinning) {
      spin.value = 0;
      spin.value = withRepeat(
        withTiming(360, { duration: 1200, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(spin);
      spin.value = withTiming(0, { duration: 220 });
    }
    return () => cancelAnimation(spin);
  }, [spinning, spin]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  return (
    <Animated.View style={spinStyle}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Defs>
          <SvgGrad id="aiRing1" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FF9F0A" />
            <Stop offset="0.34" stopColor="#FF375F" />
            <Stop offset="0.68" stopColor="#AF52DE" />
            <Stop offset="1" stopColor="#0A84FF" />
          </SvgGrad>
        </Defs>
        <Circle cx={12} cy={12} r={8.2} stroke="url(#aiRing1)" strokeWidth={2.5} fill="none" />
        <Circle cx={12} cy={12} r={4.2} stroke="url(#aiRing1)" strokeWidth={1.3} fill="none" opacity={0.55} />
      </Svg>
    </Animated.View>
  );
};

const InlineSummaryGlyph: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={15} height={12} viewBox="0 0 18 14" style={{ marginBottom: -1 }}>
    <Path d="M2.5 2.5L3.3 4.5L5.3 5.3L3.3 6.1L2.5 8.1L1.7 6.1L0 5.3L1.7 4.5Z" fill={color} />
    <Line x1={7} y1={3.5} x2={16.5} y2={3.5} stroke={color} strokeWidth={1.55} strokeLinecap="round" />
    <Line x1={7} y1={7.2} x2={15.2} y2={7.2} stroke={color} strokeWidth={1.55} strokeLinecap="round" />
    <Line x1={4} y1={10.9} x2={12.8} y2={10.9} stroke={color} strokeWidth={1.55} strokeLinecap="round" />
  </Svg>
);

const AiInnerGlowOverlay: React.FC<{ isDark: boolean; subtle?: boolean }> = ({
  isDark,
  subtle = false,
}) => {
  const pulse = useSharedValue(0);
  const drift = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1150, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.25, { duration: 1150, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    drift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 2400, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(drift);
    };
  }, [pulse, drift]);

  const rimGlowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], subtle ? [0.22, 0.56] : [0.42, 0.94]),
  }));

  const orbLeftStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], subtle ? [0.14, 0.30] : [0.28, 0.58]),
    transform: [
      { translateX: interpolate(drift.value, [0, 1], [-18, 28]) },
      { scale: interpolate(pulse.value, [0, 1], [0.92, 1.14]) },
    ],
  }));

  const orbRightStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], subtle ? [0.14, 0.30] : [0.28, 0.56]),
    transform: [
      { translateX: interpolate(drift.value, [0, 1], [20, -26]) },
      { scale: interpolate(pulse.value, [0, 1], [1.10, 0.90]) },
    ],
  }));

  const innerFrameInset = 1.5;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.glowOrbLeft, orbLeftStyle]}>
        <LinearGradient
          colors={
            isDark
              ? ['rgba(255, 159, 10, 0.42)', 'rgba(255, 55, 95, 0.30)', 'rgba(175, 82, 222, 0.0)']
              : ['rgba(255, 149, 0, 0.24)', 'rgba(255, 55, 95, 0.20)', 'rgba(175, 82, 222, 0.0)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View style={[styles.glowOrbRight, orbRightStyle]}>
        <LinearGradient
          colors={
            isDark
              ? ['rgba(10, 132, 255, 0.44)', 'rgba(175, 82, 222, 0.32)', 'rgba(100, 210, 255, 0.0)']
              : ['rgba(10, 132, 255, 0.24)', 'rgba(175, 82, 222, 0.20)', 'rgba(90, 200, 250, 0.0)']
          }
          start={{ x: 1, y: 1 }}
          end={{ x: 0, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View style={[styles.innerRimGlowWrap, rimGlowStyle]}>
        <LinearGradient
          colors={['#FF9F0A', '#FF375F', '#AF52DE', '#0A84FF', '#64D2FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.innerRimMask,
            {
              top: innerFrameInset,
              right: innerFrameInset,
              bottom: innerFrameInset,
              left: innerFrameInset,
              borderRadius: 20.5,
              backgroundColor: isDark ? '#15151B' : '#FBF9FD',
              opacity: subtle ? 0.88 : 0.90,
            },
          ]}
        />
      </Animated.View>
    </View>
  );
};

const GlowSkeletonRows: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const shimmer = useSharedValue(0);

  useEffect(() => {
    shimmer.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 920, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.35, { duration: 920, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(shimmer);
  }, [shimmer]);

  const barStyle = useAnimatedStyle(() => ({
    opacity: shimmer.value,
  }));

  const barBg = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(118, 118, 128, 0.14)';
  const accentBg = isDark ? 'rgba(175, 82, 222, 0.20)' : 'rgba(175, 82, 222, 0.13)';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(60, 60, 67, 0.08)';

  return (
    <View style={styles.skeletonWrap}>
      {[0, 1].map((idx) => (
        <View key={idx}>
          <View style={styles.itemRow}>
            <Animated.View
              style={[
                styles.skelAvatar,
                { backgroundColor: idx === 0 ? accentBg : barBg },
                barStyle,
              ]}
            />
            <View style={styles.skelLines}>
              <Animated.View
                style={[
                  styles.skelLineLong,
                  {
                    width: idx === 0 ? '82%' : '74%',
                    backgroundColor: barBg,
                  },
                  barStyle,
                ]}
              />
              <Animated.View
                style={[
                  styles.skelLineShort,
                  {
                    width: idx === 0 ? '56%' : '48%',
                    backgroundColor: idx === 0 ? accentBg : barBg,
                  },
                  barStyle,
                ]}
              />
            </View>
          </View>
          {idx === 0 && <View style={[styles.rowSep, { backgroundColor: dividerColor }]} />}
        </View>
      ))}
    </View>
  );
};

export const PrioritySummaryCard: React.FC<Props> = React.memo(
  ({ theme, items, loading, hasApiKey, aiError, onOpenMessage, onRefresh, onConfigureAi }) => {
    const [collapsed, setCollapsed] = useState(false);
    const [measuredBodyH, setMeasuredBodyH] = useState(0);
    const bodyHeightSV = useSharedValue(0);
    const bodyOpacitySV = useSharedValue(1);
    const isMeasuredSV = useSharedValue(0);
    const isDark = theme.mode === 'dark';

    const hasBodyContent = items.length > 0 || loading;

    const handleBodyLayout = (ev: LayoutChangeEvent) => {
      const h = Math.ceil(ev.nativeEvent.layout.height);
      // Only lock height measurement once REAL content (> 28px) is laid out -> ZERO 0px/4px collapse trap!
      if (h <= 28) return;
      if (Math.abs(h - measuredBodyH) >= 2) {
        setMeasuredBodyH(h);
        if (isMeasuredSV.value === 0) {
          isMeasuredSV.value = 1;
          bodyHeightSV.value = collapsed ? 0 : h;
          bodyOpacitySV.value = collapsed ? 0 : 1;
        } else if (!collapsed) {
          bodyHeightSV.value = withSpring(h, EXPAND_SPRING);
        }
      }
    };

    useEffect(() => {
      if (measuredBodyH <= 28) return;
      if (collapsed) {
        bodyOpacitySV.value = withTiming(0, { duration: 150, easing: Easing.out(Easing.cubic) });
        bodyHeightSV.value = withTiming(0, { duration: 210, easing: Easing.bezier(0.25, 0.9, 0.35, 1) });
      } else {
        bodyOpacitySV.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
        bodyHeightSV.value = withSpring(measuredBodyH, EXPAND_SPRING);
      }
    }, [collapsed, measuredBodyH, bodyHeightSV, bodyOpacitySV]);

    const bodyClipStyle = useAnimatedStyle(() => {
      if (isMeasuredSV.value === 0) {
        return collapsed
          ? { height: 0, opacity: 0, overflow: 'hidden' as const }
          : { opacity: 1 };
      }
      return {
        height: bodyHeightSV.value,
        opacity: bodyOpacitySV.value,
        overflow: 'hidden' as const,
      };
    });

    const bodyInnerSlideStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: interpolate(bodyOpacitySV.value, [0, 1], [-8, 0]) }],
    }));

    if (!hasBodyContent) return null;

    const gradColors: [string, string, string, string] = isDark
      ? [
          'rgba(255, 149, 0, 0.16)',
          'rgba(255, 55, 95, 0.17)',
          'rgba(175, 82, 222, 0.16)',
          'rgba(10, 132, 255, 0.15)',
        ]
      : ['#FCEEE3', '#FBE0EC', '#EDE2FB', '#DFEEFD'];

    const borderColor = isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(175, 82, 222, 0.14)';
    const dividerColor = isDark
      ? 'rgba(255, 255, 255, 0.09)'
      : 'rgba(60, 60, 67, 0.10)';
    const baseSurface = isDark ? '#15151B' : '#FFFFFF';
    const subtleInk = isDark ? 'rgba(235,235,245,0.62)' : 'rgba(60,60,67,0.58)';

    return (
      <Animated.View
        entering={FadeIn.duration(220)}
        style={[
          styles.cardOuter,
          {
            backgroundColor: baseSurface,
            borderColor,
          },
        ]}
      >
        {loading && <AiInnerGlowOverlay isDark={isDark} subtle={items.length > 0} />}

        <LinearGradient
          pointerEvents="none"
          colors={gradColors}
          locations={[0, 0.36, 0.72, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Top Header */}
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              setCollapsed((v) => !v);
            }}
            hitSlop={8}
            style={[styles.headerLeft, { flex: 1 }]}
          >
            <AppleIntelligenceRing size={17} spinning={loading} />
            <Text
              style={[
                styles.priorityTitle,
                {
                  color: isDark ? 'rgba(235,235,245,0.74)' : 'rgba(60,60,67,0.70)',
                  fontFamily: SF_FONT.semibold,
                },
              ]}
            >
              {loading && items.length === 0
                ? 'SUMMARIZING...'
                : `PRIORITY${items.length > 0 ? ` · ${items.length}` : ''}`}
            </Text>
            <SmoothRotatingChevron expanded={!collapsed} collapsedAngleDeg={-90} expandedAngleDeg={0}>
              <SfMailIcon name="chevron-down" size={13.5} color={subtleInk} />
            </SmoothRotatingChevron>
          </Pressable>

          <View style={styles.headerRight}>
            {!loading && (
              <>
                {!hasApiKey ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onConfigureAi();
                    }}
                    style={[
                      styles.setupChip,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.10)'
                          : 'rgba(255,255,255,0.78)',
                      },
                    ]}
                  >
                    <SfMailIcon name="sparkles" size={11} color={theme.accentBlue} />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '600',
                        color: theme.accentBlue,
                        fontFamily: SF_FONT.semibold,
                      }}
                    >
                      Add AI Key
                    </Text>
                  </Pressable>
                ) : aiError ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onRefresh();
                    }}
                    style={[
                      styles.setupChip,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,159,10,0.18)'
                          : 'rgba(255,149,0,0.14)',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '600',
                        color: '#FF9F0A',
                        fontFamily: SF_FONT.semibold,
                      }}
                    >
                      Retry AI
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onRefresh();
                  }}
                  hitSlop={8}
                  style={{ padding: 2 }}
                >
                  <SfMailIcon name="refresh-outline" size={15} color={subtleInk} />
                </Pressable>
              </>
            )}
          </View>
        </View>

        {/* Silky 120Hz Spring Expand/Collapse Container (measures real height > 28px cleanly!) */}
        <Animated.View style={bodyClipStyle} pointerEvents={collapsed ? 'none' : 'auto'}>
          <Animated.View
            onLayout={handleBodyLayout}
            style={[
              measuredBodyH > 28 ? styles.bodyInnerAbs : styles.bodyInnerMeasure,
              bodyInnerSlideStyle,
            ]}
          >
            {loading && items.length === 0 ? (
              <GlowSkeletonRows isDark={isDark} />
            ) : items.length > 0 ? (
              <View style={styles.rowsContainer}>
                {aiError ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.aiErrCaption, { color: subtleInk, fontFamily: SF_FONT.regular }]}
                  >
                    Local fallback ({aiError.replace(/\s+/g, ' ').slice(0, 64)})
                  </Text>
                ) : null}
                {items.map((row, idx) => {
                  const sender = formatSenderDisplayName(row.message.fromName, row.message.fromEmail);
                  const isLast = idx === items.length - 1;
                  return (
                    <View key={row.message.id}>
                      <Pressable
                        onPress={() => {
                          void Haptics.selectionAsync();
                          onOpenMessage(row.message.id);
                        }}
                        style={({ pressed }) => [
                          styles.itemRow,
                          pressed && {
                            backgroundColor: isDark
                              ? 'rgba(255,255,255,0.06)'
                              : 'rgba(0,0,0,0.04)',
                          },
                        ]}
                      >
                        <SenderAvatar
                          email={row.message.fromEmail}
                          name={sender}
                          size={36}
                        />
                        <View style={styles.itemTextWrap}>
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.summaryLine,
                              { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                            ]}
                          >
                            <Text style={{ fontWeight: '700', fontFamily: SF_FONT.semibold }}>
                              {sender}
                            </Text>
                            {'  '}
                            <InlineSummaryGlyph color={subtleInk} />
                            {' '}
                            {row.summary.summary}
                          </Text>
                        </View>
                      </Pressable>
                      {!isLast && (
                        <View style={[styles.rowSep, { backgroundColor: dividerColor }]} />
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  cardOuter: {
    marginTop: 8,
    marginBottom: 8,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  bodyInnerMeasure: {
    width: '100%',
  },
  bodyInnerAbs: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  innerRimGlowWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 22,
    overflow: 'hidden',
  },
  innerRimMask: {
    position: 'absolute',
  },
  glowOrbLeft: {
    position: 'absolute',
    top: -18,
    left: -18,
    width: 170,
    height: 150,
    borderRadius: 85,
    overflow: 'hidden',
  },
  glowOrbRight: {
    position: 'absolute',
    bottom: -24,
    right: -18,
    width: 185,
    height: 150,
    borderRadius: 92,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  priorityTitle: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.7,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  setupChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  skeletonWrap: {
    minHeight: 116,
    justifyContent: 'center',
    paddingBottom: 6,
  },
  skelAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  skelLines: {
    flex: 1,
    gap: 7,
    justifyContent: 'center',
  },
  skelLineLong: {
    height: 11,
    borderRadius: 5.5,
  },
  skelLineShort: {
    height: 10,
    borderRadius: 5,
  },
  rowsContainer: {
    paddingBottom: 6,
  },
  aiErrCaption: {
    fontSize: 11,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 9.5,
  },
  itemTextWrap: {
    flex: 1,
  },
  summaryLine: {
    fontSize: 14.5,
    lineHeight: 19.5,
  },
  rowSep: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 61,
    marginRight: 14,
  },
});
