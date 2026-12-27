import React, { useEffect, useState } from 'react';
import { BackHandler, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getMenuGlassOptics } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

const POPOVER_SPRING = { damping: 22, stiffness: 420, mass: 0.65 } as const;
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
  /** Pass parent screen's LiquidGlassBackdrop groupId (`mail_inbox`, `mail_boxes`, `mail_reader`) for TRUE native Option C GPU Liquid Glass! */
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
  const scale = useSharedValue(0.90);
  const opacity = useSharedValue(0);
  const backdropOpacity = useSharedValue(0);
  const translateY = useSharedValue(-6);
  const [mounted, setMounted] = useState(visible);
  const [animatingEntry, setAnimatingEntry] = useState(false);

  const useInlineNativeGlass = Boolean(HAS_NATIVE_GLASS && groupId);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setAnimatingEntry(true);
      scale.value = 0.90;
      opacity.value = 0;
      backdropOpacity.value = 0;
      translateY.value = anchorBottom !== undefined ? 12 : centered ? 8 : -6;
      scale.value = withSpring(1, POPOVER_SPRING);
      opacity.value = withTiming(1, { duration: 150 });
      backdropOpacity.value = withTiming(1, { duration: 150 });
      translateY.value = withSpring(0, POPOVER_SPRING);
      const t = setTimeout(() => setAnimatingEntry(false), 260);
      return () => clearTimeout(t);
    }
    if (mounted) {
      setAnimatingEntry(true);
      scale.value = withTiming(0.92, { duration: 135 });
      opacity.value = withTiming(0, { duration: 135 });
      backdropOpacity.value = withTiming(0, { duration: 140 });
      translateY.value = withTiming(anchorBottom !== undefined ? 8 : -4, { duration: 135 });
      const t = setTimeout(() => {
        setAnimatingEntry(false);
        setMounted(false);
      }, 150);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [visible, mounted, centered, anchorBottom, scale, opacity, backdropOpacity, translateY]);

  useEffect(() => {
    if (!visible || !useInlineNativeGlass) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, useInlineNativeGlass, onClose]);

  const animCardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { translateY: translateY.value }],
  }));

  const animBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  if (!mounted) return null;
  const isDark = theme.mode === 'dark';
  const menuOptics = getMenuGlassOptics(isDark);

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
  const rowSepColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

  const overlayContent = (
    <Animated.View
      style={[
        { flex: 1 },
        useInlineNativeGlass && styles.inlinePortalRoot,
        animBackdropStyle,
      ]}
    >
    <Pressable
      style={[
        styles.backdrop,
        {
          backgroundColor: centered
            ? isDark
              ? 'rgba(0, 0, 0, 0.44)'
              : 'rgba(0, 0, 0, 0.18)'
            : isDark
              ? 'rgba(0, 0, 0, 0.28)'
              : 'transparent',
        },
        centered && styles.centeredBackdrop,
        useInlineNativeGlass && styles.inlinePortalRoot,
      ]}
      onPress={onClose}
    >
      <Animated.View
        style={[
          styles.glassShadowOuter,
          cardPositionStyle,
          {
            boxShadow: isDark
              ? '0px 18px 40px -4px rgba(0, 0, 0, 0.72), 0px 4px 14px -2px rgba(0, 0, 0, 0.45)'
              : '0px 16px 36px -4px rgba(15, 23, 42, 0.24), 0px 4px 12px -1px rgba(15, 23, 42, 0.12)',
          } as any,
          animCardStyle,
        ]}
      >
      <View
        style={[
          styles.glassCard,
          {
            backgroundColor: useInlineNativeGlass
              ? 'transparent'
              : isDark
                ? 'rgba(38, 38, 44, 0.94)'
                : 'rgba(255, 255, 255, 0.96)',
            borderColor: isDark
              ? 'rgba(255, 255, 255, 0.18)'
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
            tintColor={menuOptics.tintColor}
            tintAlpha={menuOptics.tintAlpha}
            interactive={false}
            liveTrack={animatingEntry}
            adaptiveContrast={false}
            style={StyleSheet.absoluteFill}
          />
        )}

        {useInlineNativeGlass && !isDark && (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(255, 255, 255, 0.72)' },
            ]}
          />
        )}

        {/* Specular top rim glint */}
        <View
          pointerEvents="none"
          style={[
            styles.specularRim,
            {
              borderTopColor: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.55)',
              borderLeftColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.34)',
              borderRightColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.26)',
              borderBottomColor: 'transparent',
            },
          ]}
        />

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
                          ? 'rgba(255,255,255,0.10)'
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
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 23.5,
    borderWidth: 0.75,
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

