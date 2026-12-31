import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  isLiquidGlassMetaballAvailable,
  isLiquidGlassNativeAvailable,
  LiquidGlassMetaballView,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getMenuGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';

const HAS_METABALL = isLiquidGlassMetaballAvailable();
const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;

export interface ToolbarMorphMenuItem {
  id: string;
  label: string;
  icon?: SfMailIconName;
  destructive?: boolean;
  onPress: () => void;
}

interface LiquidToolbarMorphMenuProps {
  open: boolean;
  onClose: () => void;
  progressSV?: SharedValue<number>;
  onOverlayActiveChange?: (active: boolean) => void;
  theme: MailThemeTokens;
  groupId: string;
  collapsedWidth: number;
  collapsedHeight: number;
  collapsedRadius?: number;
  expandedWidth?: number;
  anchorBottom: number;
  anchorLeft: number;
  items: ToolbarMorphMenuItem[];
  collapsedIcons?: React.ReactNode;
}

const ROW_H = 48;
const PAD_V = 10;

const OPEN_EASE = Easing.bezier(0.18, 0.96, 0.26, 1.0);
const CLOSE_EASE = Easing.bezier(0.24, 0.92, 0.30, 1.0);

export const LiquidToolbarMorphMenu: React.FC<LiquidToolbarMorphMenuProps> = React.memo(
  ({
    open,
    onClose,
    progressSV,
    onOverlayActiveChange,
    theme,
    groupId,
    collapsedWidth,
    collapsedHeight,
    collapsedRadius,
    expandedWidth = 224,
    anchorBottom,
    anchorLeft,
    items,
    collapsedIcons,
  }) => {
    const win = useWindowDimensions();
    const glassStyleMode = useGlassStyleMode();
    const isDark = theme.mode === 'dark';
    const useMetaball = HAS_METABALL && glassStyleMode !== 'solid';

    const startR = collapsedRadius ?? collapsedHeight * 0.5;
    const expandedHeight = Math.max(collapsedHeight, items.length * ROW_H + PAD_V * 2);
    const pinchWidth = Math.max(94, Math.round(collapsedWidth * 0.78));

    const [rootSize, setRootSize] = useState({ w: win.width, h: win.height });
    const [mounted, setMounted] = useState(open);
    const [metaballActive, setMetaballActive] = useState(open);
    const [morphing, setMorphing] = useState(false);
    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const internalProgress = useSharedValue(open ? 1 : 0);
    const progress = progressSV ?? internalProgress;
    const isOpeningSV = useSharedValue(open ? 1 : 0);
    const metaContentOp = useSharedValue(open ? 1 : 0);

    const notifyOverlay = useCallback(
      (active: boolean) => {
        onOverlayActiveChange?.(active);
      },
      [onOverlayActiveChange]
    );

    const finishClose = useCallback(() => {
      setMorphing(false);
      setMounted(false);
      notifyOverlay(false);
    }, [notifyOverlay]);

    useEffect(() => {
      return () => {
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      };
    }, []);

    useEffect(() => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (open) {
        isOpeningSV.value = 1;
        setMounted(true);
        setMorphing(true);
        notifyOverlay(true);
        progress.value = withTiming(1, { duration: 340, easing: OPEN_EASE }, (done) => {
          if (done) runOnJS(setMorphing)(false);
        });
        if (useMetaball) {
          requestAnimationFrame(() => {
            setMetaballActive(true);
            metaContentOp.value = withDelay(
              60,
              withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) })
            );
          });
        }
      } else if (progress.value > 0.001 || mounted) {
        isOpeningSV.value = 0;
        setMorphing(true);
        setMetaballActive(false);
        metaContentOp.value = withTiming(0, { duration: 75, easing: Easing.in(Easing.quad) });
        progress.value = withTiming(0, { duration: 320, easing: CLOSE_EASE }, (done) => {
          if (done) runOnJS(finishClose)();
        });
        if (useMetaball) {
          closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null;
            finishClose();
          }, 340);
        }
      } else {
        setMorphing(false);
        setMounted(false);
        notifyOverlay(false);
      }
    }, [open, progress, isOpeningSV, metaContentOp, finishClose, notifyOverlay, useMetaball, mounted]);

    useEffect(() => {
      if (!open) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true;
      });
      return () => sub.remove();
    }, [open, onClose]);

    const handleRootLayout = useCallback((e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      const h = e.nativeEvent.layout.height;
      if (w > 100 && h > 100) {
        setRootSize((prev) =>
          Math.abs(prev.w - w) > 0.5 || Math.abs(prev.h - h) > 0.5 ? { w, h } : prev
        );
      }
    }, []);

    const rootVisibleStyle = useAnimatedStyle(() => ({
      opacity: progress.value > 0.004 ? 1 : 0,
    }));

    const backdropStyle = useAnimatedStyle(() => ({
      opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
    }));

    const morphBoxStyle = useAnimatedStyle(() => {
      const p = progress.value;
      const opening = isOpeningSV.value > 0.5;
      const arch = 4 * p * (1 - p);
      const w = opening
        ? interpolate(
            p,
            [0, 0.14, 0.55, 1],
            [collapsedWidth, Math.min(collapsedWidth, pinchWidth + 14), expandedWidth * 0.92, expandedWidth],
            Extrapolation.CLAMP
          )
        : interpolate(
            p,
            [0, 0.24, 0.48, 1],
            [collapsedWidth, pinchWidth, pinchWidth + 12, expandedWidth],
            Extrapolation.CLAMP
          );
      const h = opening
        ? interpolate(p, [0, 0.28, 1], [collapsedHeight, collapsedHeight + 44, expandedHeight], Extrapolation.CLAMP)
        : interpolate(p, [0, 0.22, 0.52, 1], [collapsedHeight, collapsedHeight + 8, collapsedHeight + 36, expandedHeight], Extrapolation.CLAMP);
      const r = Math.min(h * 0.5, interpolate(p, [0, 0.35, 1], [startR, 28, 30], Extrapolation.CLAMP));
      return {
        width: w,
        height: h,
        borderRadius: r,
        transform: [
          { scaleX: 1 - arch * (opening ? 0.012 : 0.015) },
          { scaleY: 1 + arch * (opening ? 0.020 : 0.016) },
        ],
      };
    });

    const morphClipStyle = useAnimatedStyle(() => {
      const p = progress.value;
      const opening = isOpeningSV.value > 0.5;
      const h = opening
        ? interpolate(p, [0, 0.28, 1], [collapsedHeight, collapsedHeight + 44, expandedHeight], Extrapolation.CLAMP)
        : interpolate(p, [0, 0.22, 0.52, 1], [collapsedHeight, collapsedHeight + 8, collapsedHeight + 36, expandedHeight], Extrapolation.CLAMP);
      const r = Math.min(h * 0.5, interpolate(p, [0, 0.35, 1], [startR, 28, 30], Extrapolation.CLAMP));
      return { borderRadius: r };
    });

    const morphGlowSheenStyle = useAnimatedStyle(() => {
      const p = progress.value;
      const arch = 4 * p * (1 - p);
      return { opacity: arch * (isDark ? 0.22 : 0.42) };
    });

    const collapsedGhostStyle = useAnimatedStyle(() => {
      const p = progress.value;
      const opening = isOpeningSV.value > 0.5;
      if (opening) {
        return {
          opacity: interpolate(p, [0, 0.24], [1, 0], Extrapolation.CLAMP),
          transform: [
            { scale: interpolate(p, [0, 0.26], [1, 1.5], Extrapolation.CLAMP) },
          ],
        };
      }
      return {
        opacity: interpolate(p, [0, 0.34, 0.54], [1, 0.92, 0], Extrapolation.CLAMP),
        transform: [
          { scale: interpolate(p, [0, 0.26, 0.52], [1, 1.32, 1.6], Extrapolation.CLAMP) },
        ],
      };
    });

    const menuListStyle = useAnimatedStyle(() => {
      if (useMetaball) {
        return {
          opacity: metaContentOp.value,
          transform: [
            { translateY: interpolate(metaContentOp.value, [0, 1], [10, 0], Extrapolation.CLAMP) },
            { scale: interpolate(metaContentOp.value, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
          ],
        };
      }
      const p = progress.value;
      const opening = isOpeningSV.value > 0.5;
      if (opening) {
        return {
          opacity: interpolate(p, [0.22, 0.60], [0, 1], Extrapolation.CLAMP),
          transform: [
            { scale: interpolate(p, [0.18, 1], [0.84, 1], Extrapolation.CLAMP) },
            { translateY: interpolate(p, [0.18, 1], [10, 0], Extrapolation.CLAMP) },
          ],
        };
      }
      return {
        opacity: interpolate(p, [0.56, 0.94], [0, 1], Extrapolation.CLAMP),
        transform: [
          { scale: interpolate(p, [0.52, 1], [0.86, 1], Extrapolation.CLAMP) },
          { translateY: interpolate(p, [0.52, 1], [6, 0], Extrapolation.CLAMP) },
        ],
      };
    });

    const optics = getMenuGlassOptics(isDark);

    // Exact pixel-aligned coordinates for AGSL `grow_morph` metaball from bottom toolbar pill
    const primaryX = anchorLeft;
    const primaryY = Math.max(0, rootSize.h - anchorBottom - collapsedHeight);
    const secondaryX = Math.max(12, Math.min(rootSize.w - expandedWidth - 12, anchorLeft));
    const secondaryY = Math.max(54, rootSize.h - anchorBottom - expandedHeight - 8);

    return (
      <Animated.View
        onLayout={handleRootLayout}
        pointerEvents={open || morphing ? 'box-none' : 'none'}
        style={[styles.overlayRoot, rootVisibleStyle]}
      >
        {/* Tap-outside dismiss backdrop */}
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[styles.dismissLayer, backdropStyle]}
        >
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              onClose();
            }}
            style={[
              styles.dismissFill,
              { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.18)' : 'rgba(0, 0, 0, 0.04)' },
            ]}
          />
        </Animated.View>

        {useMetaball ? (
          <>
            {mounted && (
              <LiquidGlassMetaballView
                groupId={groupId}
                mode="grow_morph"
                isDark={isDark}
                surfaceMode={glassStyleMode === 'blur' ? 1 : 0}
                primaryX={primaryX}
                primaryY={primaryY}
                primaryW={collapsedWidth}
                primaryH={collapsedHeight}
                primaryRadius={startR}
                secondaryX={secondaryX}
                secondaryY={secondaryY}
                secondaryW={expandedWidth}
                secondaryH={expandedHeight}
                secondaryRadius={28}
                tintColorA={isDark ? '#151924' : '#FFFFFF'}
                tintAlphaA={isDark ? 0.56 : 0.52}
                active={metaballActive}
                style={StyleSheet.absoluteFill}
              />
            )}

            <Animated.View
              pointerEvents={open ? 'auto' : 'none'}
              style={[
                styles.menuListWrap,
                {
                  left: secondaryX,
                  top: secondaryY,
                  width: expandedWidth,
                  height: expandedHeight,
                  borderRadius: 28,
                },
                menuListStyle,
              ]}
            >
              {items.map((item) => {
                const inkColor = item.destructive ? theme.destructiveRed : theme.textPrimary;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      setTimeout(() => item.onPress(), 60);
                    }}
                    style={({ pressed }) => [
                      styles.menuRow,
                      pressed && {
                        backgroundColor: isDark
                          ? 'rgba(255, 255, 255, 0.12)'
                          : 'rgba(15, 23, 42, 0.06)',
                      },
                    ]}
                  >
                    {item.icon ? (
                      <SfMailIcon name={item.icon} size={20} color={inkColor} />
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.menuLabel,
                        { color: inkColor, fontFamily: SF_FONT.medium },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Animated.View>
          </>
        ) : (
          <Animated.View
            pointerEvents={open ? 'auto' : 'none'}
            style={[
              styles.morphShadowOuter,
              {
                bottom: anchorBottom,
                left: anchorLeft,
                boxShadow: isDark
                  ? '0px 20px 46px -4px rgba(0, 0, 0, 0.84), 0px 6px 18px -2px rgba(0, 0, 0, 0.60)'
                  : '0px 18px 42px -4px rgba(15, 23, 42, 0.18), 0px 6px 14px -2px rgba(15, 23, 42, 0.10)',
              } as any,
              morphBoxStyle,
            ]}
          >
            <Animated.View
              style={[
                styles.morphGlassInner,
                {
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(15, 23, 42, 0.10)',
                  backgroundColor: HAS_NATIVE_GLASS
                    ? 'transparent'
                    : isDark
                      ? 'rgba(30, 34, 44, 0.96)'
                      : 'rgba(255, 255, 255, 0.97)',
                },
                morphClipStyle,
              ]}
            >
              {HAS_NATIVE_GLASS && (
                <NativeGlassAny
                  groupId={groupId}
                  isDark={isDark}
                  cornerRadius={28}
                  blurRadius={optics.blurRadius}
                  refraction={optics.refraction}
                  chromatic={optics.chromatic}
                  edgeReflection={optics.edgeReflection}
                  vibrancy={optics.vibrancy}
                  frost={optics.frost}
                  tintColor={optics.tintColor}
                  tintAlpha={optics.tintAlpha}
                  interactive={false}
                  liveTrack={morphing}
                  adaptiveContrast={false}
                  style={StyleSheet.absoluteFill}
                />
              )}

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.morphGlowOverlay,
                  { backgroundColor: isDark ? '#DCE8FF' : '#FFFFFF' },
                  morphGlowSheenStyle,
                ]}
              />

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.specularRim,
                  {
                    borderTopColor: isDark ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.98)',
                    borderLeftColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.78)',
                    borderRightColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.72)',
                    borderBottomColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.50)',
                  },
                  morphClipStyle,
                ]}
              />

              {collapsedIcons ? (
                <Animated.View
                  pointerEvents="none"
                  style={[styles.collapsedGhostWrap, { width: collapsedWidth }, collapsedGhostStyle]}
                >
                  {collapsedIcons}
                </Animated.View>
              ) : null}

              <Animated.View
                pointerEvents={open ? 'auto' : 'none'}
                style={[
                  styles.menuListWrap,
                  { width: expandedWidth, height: expandedHeight },
                  menuListStyle,
                ]}
              >
                {items.map((item) => {
                  const inkColor = item.destructive ? theme.destructiveRed : theme.textPrimary;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        onClose();
                        setTimeout(() => item.onPress(), 60);
                      }}
                      style={({ pressed }) => [
                        styles.menuRow,
                        pressed && {
                          backgroundColor: isDark
                            ? 'rgba(255, 255, 255, 0.12)'
                            : 'rgba(15, 23, 42, 0.06)',
                        },
                      ]}
                    >
                      {item.icon ? (
                        <SfMailIcon name={item.icon} size={20} color={inkColor} />
                      ) : null}
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.menuLabel,
                          { color: inkColor, fontFamily: SF_FONT.medium },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </Animated.View>
            </Animated.View>
          </Animated.View>
        )}
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 850,
  },
  dismissLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dismissFill: {
    flex: 1,
  },
  morphShadowOuter: {
    position: 'absolute',
  },
  morphGlassInner: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  morphGlowOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 0.9,
  },
  collapsedGhostWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuListWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingVertical: PAD_V,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  menuRow: {
    height: ROW_H,
    paddingHorizontal: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  menuLabel: {
    fontSize: 16.5,
    fontWeight: '500',
    flex: 1,
    letterSpacing: -0.2,
  },
});
