import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getMenuGlassOptics, getPillGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

const OPEN_EASE = Easing.bezier(0.18, 0.96, 0.28, 1.0);
const CLOSE_EASE = Easing.bezier(0.32, 0.94, 0.42, 1.0);
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

export interface GlassPopoverItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: SfMailIconName;
  destructive?: boolean;
  primary?: boolean;
  onPress: () => void;
}

interface PopoverProps {
  visible: boolean;
  theme: MailThemeTokens;
  groupId?: string;
  title?: string;
  subtitle?: string;
  anchorTop?: number;
  anchorBottom?: number;
  anchorLeft?: number;
  anchorRight?: number;
  compactWidth?: number;
  centered?: boolean;
  pillLayout?: boolean;
  alignLeft?: boolean;
  items: GlassPopoverItem[];
  onClose: () => void;
}

const IosGlassPopoverInner: React.FC<PopoverProps> = ({
  visible,
  theme,
  groupId,
  title,
  subtitle,
  anchorTop,
  anchorBottom,
  anchorLeft,
  anchorRight,
  compactWidth = 244,
  centered = false,
  pillLayout = false,
  alignLeft = false,
  items,
  onClose,
}) => {
  const _glassStyleMode = useGlassStyleMode();
  void _glassStyleMode;

  const useInlineNativeGlass = Boolean(HAS_NATIVE_GLASS && groupId);
  // Pre-mount anchored menus (Reply, Paperclip) so native LiquidGlassSurface is ALREADY warm -> 0ms stall, silky 120Hz bloom!
  const keepPreMounted = useInlineNativeGlass && !centered;

  const progress = useSharedValue(visible ? 1 : 0);
  const [mounted, setMounted] = useState(visible || keepPreMounted);
  const [animating, setAnimating] = useState(false);
  const mountedRef = useRef(visible || keepPreMounted);

  const finishClose = useCallback(() => {
    setAnimating(false);
    if (!keepPreMounted) {
      mountedRef.current = false;
      setMounted(false);
    }
  }, [keepPreMounted]);

  useEffect(() => {
    if (visible) {
      setAnimating(true);
      if (!mountedRef.current) {
        mountedRef.current = true;
        progress.value = 0;
        setMounted(true);
        let raf2 = 0;
        const raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(() => {
            progress.value = withTiming(1, { duration: 290, easing: OPEN_EASE }, (done) => {
              if (done) runOnJS(setAnimating)(false);
            });
          });
        });
        return () => {
          cancelAnimationFrame(raf1);
          if (raf2) cancelAnimationFrame(raf2);
        };
      }
      // Pre-mounted: starts animating on Frame 1 with ZERO native view init delay!
      progress.value = withTiming(1, { duration: 290, easing: OPEN_EASE }, (done) => {
        if (done) runOnJS(setAnimating)(false);
      });
      return undefined;
    }

    if (mountedRef.current && progress.value > 0.001) {
      setAnimating(true);
      progress.value = withTiming(0, { duration: 200, easing: CLOSE_EASE }, (done) => {
        if (done) runOnJS(finishClose)();
      });
    } else {
      setAnimating(false);
    }
    return undefined;
  }, [visible, progress, finishClose]);

  useEffect(() => {
    if (!visible || !useInlineNativeGlass) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, useInlineNativeGlass, onClose]);

  const startY = anchorBottom !== undefined ? 24 : centered ? 14 : -14;
  const startX = !centered && anchorLeft !== undefined ? -16 : !centered && anchorRight !== undefined ? 16 : 0;

  const animCardStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [0, 0.35, 1], [0, 0.92, 1], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(p, [0, 1], [startX, 0], Extrapolation.CLAMP) },
        { translateY: interpolate(p, [0, 1], [startY, 0], Extrapolation.CLAMP) },
        { scale: interpolate(p, [0, 1], [0.68, 1], Extrapolation.CLAMP) },
      ],
    };
  }, [startX, startY]);

  const animBackdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value > 0.004 ? interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP) : 0,
  }), []);

  if (!mounted && !keepPreMounted) return null;

  const isDark = theme.mode === 'dark';
  const baseOptics = centered
    ? getMenuGlassOptics(isDark)
    : getPillGlassOptics(isDark, false, '');

  // Match bottom pill's luminous crystal refraction & rim reflection on larger menu cards
  const isLiquidMode = baseOptics.refraction > 0;
  const menuOptics = !centered && isLiquidMode
    ? {
        ...baseOptics,
        blurRadius: isDark ? 4.2 : 3.2,
        refraction: isDark ? 1.62 : 1.88,
        chromatic: isDark ? 0.062 : 0.072,
        edgeReflection: isDark ? 0.11 : 0.125,
        vibrancy: isDark ? 1.32 : 1.38,
        frost: isDark ? 0.03 : 0.0,
        tintColor: isDark ? '#161B29' : '#64748B',
        tintAlpha: isDark ? 0.36 : 0.075,
      }
    : baseOptics;

  const cardPositionStyle = centered
    ? styles.centeredCard
    : {
        position: 'absolute' as const,
        ...(anchorBottom !== undefined
          ? { bottom: anchorBottom }
          : { top: anchorTop ?? 98 }),
        ...(anchorLeft !== undefined ? { left: anchorLeft } : {}),
        ...(anchorRight !== undefined ? { right: anchorRight } : {}),
        width: compactWidth,
      };

  const pillSurfaceBg = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(118,118,128,0.14)';
  const rowSepColor = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const interactiveNow = visible || animating;

  const overlayContent = (
    <Animated.View
      pointerEvents={interactiveNow ? 'box-none' : 'none'}
      style={[
        { flex: 1 },
        useInlineNativeGlass && styles.inlinePortalRoot,
        animBackdropStyle,
      ]}
    >
      <Pressable
        pointerEvents={visible ? 'auto' : 'none'}
        style={[
          styles.backdrop,
          {
            backgroundColor: centered
              ? isDark
                ? 'rgba(0, 0, 0, 0.44)'
                : 'rgba(0, 0, 0, 0.18)'
              : 'transparent',
          },
          centered && styles.centeredBackdrop,
          useInlineNativeGlass && styles.inlinePortalRoot,
        ]}
        onPress={onClose}
      >
        <Animated.View
          pointerEvents={visible ? 'auto' : 'none'}
          style={[
            styles.glassShadowOuter,
            cardPositionStyle,
            {
              boxShadow: isDark
                ? '0px 18px 44px -4px rgba(0, 0, 0, 0.85), 0px 6px 16px -2px rgba(0, 0, 0, 0.60)'
                : '0px 16px 38px -4px rgba(15, 23, 42, 0.22), 0px 5px 14px -2px rgba(15, 23, 42, 0.12)',
            } as any,
            animCardStyle,
          ]}
        >
          {/* Single crisp 1px glass rim matching bottom pill (NO double grey border!) */}
          <View
            style={[
              styles.glassCard,
              {
                backgroundColor: useInlineNativeGlass
                  ? 'transparent'
                  : isDark
                    ? 'rgba(24, 28, 38, 0.95)'
                    : 'rgba(255, 255, 255, 0.96)',
                borderColor: isDark
                  ? 'rgba(255, 255, 255, 0.28)'
                  : 'rgba(15, 23, 42, 0.14)',
              },
            ]}
          >
            {useInlineNativeGlass && (
              <NativeGlassAny
                groupId={groupId}
                isDark={isDark}
                cornerRadius={24}
                blurRadius={menuOptics.blurRadius}
                refraction={menuOptics.refraction}
                chromatic={menuOptics.chromatic}
                edgeReflection={menuOptics.edgeReflection}
                vibrancy={menuOptics.vibrancy}
                frost={menuOptics.frost}
                surfaceMode={_glassStyleMode === 'blur' ? 1 : 2}
                causticStrength={_glassStyleMode === 'liquid' ? (isDark ? 0.10 : 0.12) : 0}
                rimMirrorStrength={_glassStyleMode === 'liquid' ? (isDark ? 0.19 : 0.22) : 0}
                tintColor={menuOptics.tintColor}
                tintAlpha={menuOptics.tintAlpha}
                interactive={false}
                liveTrack={animating && groupId !== 'mail_reader'}
                adaptiveContrast={false}
                style={StyleSheet.absoluteFill}
              />
            )}

            <Pressable onPress={(e) => e.stopPropagation()}>
              {(title || subtitle) && (
                <View
                  style={[
                    styles.headerBlock,
                    !pillLayout && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: rowSepColor,
                    },
                  ]}
                >
                  {title ? (
                    <Text
                      style={[
                        styles.title,
                        { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                      ]}
                    >
                      {title}
                    </Text>
                  ) : null}
                  {subtitle ? (
                    <Text
                      style={[
                        styles.subtitle,
                        { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                      ]}
                    >
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
              )}

              {pillLayout ? (
                <View
                  style={[
                    styles.pillFooter,
                    items.length === 2 ? styles.pillRowTwo : styles.pillColStack,
                  ]}
                >
                  {items.map((item) => {
                    const bg = item.primary
                      ? theme.accentBlue
                      : item.destructive
                        ? isDark
                          ? 'rgba(255, 69, 58, 0.22)'
                          : 'rgba(255, 59, 48, 0.12)'
                        : pillSurfaceBg;
                    const txtColor = item.primary
                      ? '#FFFFFF'
                      : item.destructive
                        ? theme.destructiveRed
                        : theme.textPrimary;

                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          onClose();
                          item.onPress();
                        }}
                        style={({ pressed }) => [
                          styles.pillBtn,
                          items.length === 2 && { flex: 1 },
                          { backgroundColor: bg, opacity: pressed ? 0.78 : 1 },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.80}
                          style={[
                            styles.pillBtnText,
                            { color: txtColor, fontFamily: SF_FONT.semibold, textAlign: 'center' },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                (() => {
                  const hasAnyIcon = items.some((it) => Boolean(it.icon));
                  return items.map((item, idx) => {
                    const isLast = idx === items.length - 1;
                    const ink = item.destructive
                      ? theme.destructiveRed
                      : item.primary
                        ? theme.accentBlue
                        : theme.textPrimary;
                    const isLeftAligned = alignLeft || hasAnyIcon || Boolean(item.subtitle);

                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          onClose();
                          item.onPress();
                        }}
                        style={({ pressed }) => [
                          styles.row,
                          !hasAnyIcon && { justifyContent: 'center' },
                          pressed && {
                            backgroundColor: isDark
                              ? 'rgba(255,255,255,0.12)'
                              : 'rgba(0,0,0,0.06)',
                          },
                          !isLast && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: rowSepColor,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.rowLabel,
                              {
                                color: ink,
                                fontFamily: item.primary ? SF_FONT.semibold : SF_FONT.medium,
                                textAlign: isLeftAligned ? 'left' : 'center',
                              },
                            ]}
                          >
                            {item.label}
                          </Text>
                          {item.subtitle ? (
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.rowSubtitle,
                                {
                                  color: item.primary ? ink : theme.textSecondary,
                                  opacity: item.primary ? 0.82 : 1,
                                  fontFamily: SF_FONT.regular,
                                },
                              ]}
                            >
                              {item.subtitle}
                            </Text>
                          ) : null}
                        </View>
                        {hasAnyIcon && (
                          <View style={{ width: 22, alignItems: 'flex-end', justifyContent: 'center' }}>
                            {item.icon ? <SfMailIcon name={item.icon} size={20} color={ink} /> : null}
                          </View>
                        )}
                      </Pressable>
                    );
                  });
                })()
              )}
            </Pressable>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );

  if (useInlineNativeGlass) {
    return overlayContent;
  }

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      {overlayContent}
    </Modal>
  );
};

export const IosGlassPopover = React.memo(IosGlassPopoverInner);

const styles = StyleSheet.create({
  inlinePortalRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 960,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
  },
  centeredBackdrop: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  centeredCard: {
    width: '100%',
    maxWidth: 312,
  },
  glassShadowOuter: {
    borderRadius: 24,
    backgroundColor: 'transparent',
  },
  glassCard: {
    borderRadius: 24,
    borderWidth: 1.0,
    overflow: 'hidden',
  },
  headerBlock: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    alignItems: 'center',
    gap: 6,
  },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center', letterSpacing: -0.2, includeFontPadding: false },
  subtitle: { fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  row: {
    minHeight: 48,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowSubtitle: {
    fontSize: 13,
    marginTop: 1.5,
  },
  rowLabel: { fontSize: 16, fontWeight: '500', includeFontPadding: false },
  pillFooter: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 4,
    gap: 10,
  },
  pillRowTwo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pillColStack: {
    flexDirection: 'column',
  },
  pillBtn: {
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  pillBtnText: { fontSize: 15.5, fontWeight: '600', includeFontPadding: false },
});
