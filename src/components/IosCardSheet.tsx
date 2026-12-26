import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MailThemeTokens } from '../theme/tokens';

// Authentic critically-damped iOS UIPresentationController spring (silky open, zero wobble)
const IOS_SHEET_OPEN_SPRING = { damping: 32, stiffness: 380, mass: 0.92 } as const;
const IOS_SHEET_CLOSE_EASE = Easing.bezier(0.32, 0.72, 0, 1);

interface IosCardSheetProps {
  visible: boolean;
  theme: MailThemeTokens;
  backgroundColor?: string;
  topOffsetExtra?: number;
  showGrabber?: boolean;
  parentRecession?: SharedValue<number>;
  useModalLayer?: boolean;
  onDismiss: () => void;
  children: React.ReactNode;
}

export const IosCardSheet: React.FC<IosCardSheetProps> = ({
  visible,
  theme,
  backgroundColor,
  topOffsetExtra = 14,
  showGrabber = true,
  parentRecession,
  useModalLayer = false,
  onDismiss,
  children,
}) => {
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const mountedRef = useRef(visible);
  const wasVisibleRef = useRef(false);
  const dismissingRef = useRef(false);
  const screenHRef = useRef(screenH);
  screenHRef.current = screenH;

  const translateY = useSharedValue(visible ? 0 : screenH);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  const cardTop = Math.max(insets.top + topOffsetExtra, 46);
  const sheetBg = backgroundColor ?? theme.sheetSurface;

  const finishCloseUnmount = useCallback(() => {
    dismissingRef.current = false;
    mountedRef.current = false;
    setMounted(false);
  }, []);

  const notifyParentDismiss = useCallback(() => {
    dismissingRef.current = false;
    wasVisibleRef.current = false;
    mountedRef.current = false;
    setMounted(false);
    onDismiss();
  }, [onDismiss]);

  // Single-fire edge-triggered open/close animation:
  // NEVER re-runs when `mounted` flips `false -> true` or when Android keyboard resizes `screenH`!
  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      wasVisibleRef.current = true;
      dismissingRef.current = false;
      mountedRef.current = true;
      setMounted(true);
      translateY.value = screenHRef.current;
      backdropOpacity.value = 0;
      const raf = requestAnimationFrame(() => {
        translateY.value = withSpring(0, IOS_SHEET_OPEN_SPRING);
        backdropOpacity.value = withTiming(1, { duration: 240, easing: IOS_SHEET_CLOSE_EASE });
      });
      return () => cancelAnimationFrame(raf);
    }

    if (!visible && wasVisibleRef.current) {
      wasVisibleRef.current = false;
      if (mountedRef.current && !dismissingRef.current) {
        dismissingRef.current = true;
        backdropOpacity.value = withTiming(0, { duration: 200, easing: IOS_SHEET_CLOSE_EASE });
        if (parentRecession) {
          parentRecession.value = withTiming(0, { duration: 220, easing: IOS_SHEET_CLOSE_EASE });
        }
        translateY.value = withTiming(
          screenHRef.current,
          { duration: 240, easing: IOS_SHEET_CLOSE_EASE },
          (finished) => {
            if (finished) {
              runOnJS(finishCloseUnmount)();
            }
          }
        );
      }
    }
    return undefined;
  }, [visible, translateY, backdropOpacity, parentRecession, finishCloseUnmount]);

  const dismissAnimated = useCallback(() => {
    if (dismissingRef.current) return;
    dismissingRef.current = true;
    backdropOpacity.value = withTiming(0, { duration: 190, easing: IOS_SHEET_CLOSE_EASE });
    if (parentRecession) {
      parentRecession.value = withTiming(0, { duration: 220, easing: IOS_SHEET_CLOSE_EASE });
    }
    translateY.value = withTiming(
      screenH,
      { duration: 230, easing: IOS_SHEET_CLOSE_EASE },
      (finished) => {
        if (finished) {
          runOnJS(notifyParentDismiss)();
        }
      }
    );
  }, [screenH, backdropOpacity, parentRecession, translateY, notifyParentDismiss]);

  useEffect(() => {
    if (!visible || useModalLayer) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissAnimated();
      return true;
    });
    return () => sub.remove();
  }, [visible, useModalLayer, dismissAnimated]);

  const dragGesture = Gesture.Pan()
    .activeOffsetY([6, 999])
    .onUpdate((ev) => {
      const y = Math.max(0, ev.translationY);
      translateY.value = y;
      const frac = 1 - Math.min(1, y / (screenH * 0.65));
      backdropOpacity.value = frac;
      if (parentRecession) {
        parentRecession.value = frac;
      }
    })
    .onEnd((ev) => {
      if (ev.translationY > 100 || ev.velocityY > 620) {
        backdropOpacity.value = withTiming(0, { duration: 170, easing: IOS_SHEET_CLOSE_EASE });
        if (parentRecession) {
          parentRecession.value = withTiming(0, { duration: 200, easing: IOS_SHEET_CLOSE_EASE });
        }
        translateY.value = withTiming(
          screenH,
          { duration: 210, easing: IOS_SHEET_CLOSE_EASE },
          (finished) => {
            if (finished) {
              runOnJS(notifyParentDismiss)();
            }
          }
        );
      } else {
        translateY.value = withSpring(0, IOS_SHEET_OPEN_SPRING);
        backdropOpacity.value = withTiming(1, { duration: 180 });
        if (parentRecession) {
          parentRecession.value = withSpring(1, IOS_SHEET_OPEN_SPRING);
        }
      }
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!mounted) return null;

  const content = (
    <View style={styles.portalRoot} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={styles.backdropPress} onPress={dismissAnimated} />
      </Animated.View>

      <Animated.View
        style={[
          styles.cardShell,
          {
            top: cardTop,
            backgroundColor: sheetBg,
            borderColor:
              theme.mode === 'dark'
                ? 'rgba(255,255,255,0.20)'
                : 'rgba(0,0,0,0.08)',
          },
          cardStyle,
        ]}
      >
        {showGrabber && (
          <GestureDetector gesture={dragGesture}>
            <View style={styles.grabberZone}>
              <View
                style={[
                  styles.grabberPill,
                  {
                    backgroundColor:
                      theme.mode === 'dark'
                        ? 'rgba(255,255,255,0.32)'
                        : 'rgba(60,60,67,0.28)',
                  },
                ]}
              />
            </View>
          </GestureDetector>
        )}

        <View style={[styles.innerBody, { paddingBottom: insets.bottom }]}>
          {children}
        </View>
      </Animated.View>
    </View>
  );

  if (useModalLayer) {
    return (
      <Modal
        visible={mounted}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={dismissAnimated}
      >
        {content}
      </Modal>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  portalRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 900,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
  },
  backdropPress: {
    flex: 1,
  },
  cardShell: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderTopWidth: 1,
    overflow: 'hidden',
    boxShadow: '0px -10px 32px -4px rgba(0, 0, 0, 0.42)',
  },
  grabberZone: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 9,
    paddingBottom: 5,
  },
  grabberPill: {
    width: 38,
    height: 4.5,
    borderRadius: 2.5,
  },
  innerBody: {
    flex: 1,
  },
});
