import { getPillGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  isLiquidGlassBridgeAvailable,
  LiquidGlassMorphBridge,
} from '../../modules/liquid-glass';
import type { MailThemeTokens } from '../theme/tokens';
import { AppleGlassCapsule, AppleGlassCircleButton } from './AppleMailGlass';
import { SfMailIcon } from './SfMailIcons';

const HAS_BRIDGE = isLiquidGlassBridgeAvailable();
const BRIDGE_SPRING = { damping: 26, stiffness: 260, mass: 0.85 } as const;

interface ReaderBridgeDockProps {
  theme: MailThemeTokens;
  groupId: string;
  glassInk: string;
  trashArmed: boolean;
  onToggleTrashArm: () => void;
  onConfirmTrash: () => void;
  onMovePress: () => void;
  onReplyPress: () => void;
  onReplyLongPress: () => void;
}

const PILL_W = 128;
const PILL_H = 46;
const BUBBLE_D = 46;
const SPLIT_GAP = 14;
const PAD_LEFT = 18;
const PAD_TOP = 6;

const ReaderLiquidBridgeDockInner: React.FC<ReaderBridgeDockProps> = ({
  theme,
  groupId,
  glassInk,
  trashArmed,
  onToggleTrashArm,
  onConfirmTrash,
  onMovePress,
  onReplyPress,
  onReplyLongPress,
}) => {
  const glassStyleMode = useGlassStyleMode();
  const isDark = theme.mode === 'dark';
  const pillOptics = getPillGlassOptics(isDark, false, '');
  const progressSV = useSharedValue(trashArmed ? 1 : 0);

  useEffect(() => {
    progressSV.value = withTiming(trashArmed ? 1 : 0, {
      duration: trashArmed ? 380 : 320,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [trashArmed, progressSV]);

  const totalW = PAD_LEFT + PILL_W + SPLIT_GAP + BUBBLE_D + 22;
  const totalH = PILL_H + 34;

  const startX = PAD_LEFT + PILL_W - BUBBLE_D;
  const endX = PAD_LEFT + (PILL_W - BUBBLE_D * 0.24) + SPLIT_GAP;

  const detachedTrashStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progressSV.value, [0, 1], [startX, endX]) },
    ],
  }));

  const cancelBadgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progressSV.value, [0.42, 0.85], [0, 1]),
    transform: [{ scale: interpolate(progressSV.value, [0.35, 1], [0.6, 1]) }],
  }));

  const fallbackDetachedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progressSV.value, [0, 0.35, 1], [0, 0.85, 1]),
    transform: [
      { translateX: interpolate(progressSV.value, [0, 1], [-44, 0]) },
      { scale: interpolate(progressSV.value, [0, 0.7, 1], [0.55, 1.06, 1]) },
    ],
  }));

  if (!HAS_BRIDGE || glassStyleMode !== 'liquid') {
    // Smooth Reanimated spring fallback until new Dev Client / Release APK is built with native AGSL Bridge
    return (
      <View style={styles.fallbackRow}>
        <AppleGlassCapsule
          theme={theme}
          groupId={groupId}
          allowTouchLive={false}
          borderRadius={23}
          style={{ height: 46, paddingHorizontal: 5 }}
          contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              onMovePress();
            }}
            style={styles.dockBtn}
          >
            <SfMailIcon name="folder" size={21} color={glassInk} />
          </Pressable>

          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              onReplyPress();
            }}
            onLongPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onReplyLongPress();
            }}
            style={styles.dockBtn}
          >
            <SfMailIcon name="reply" size={21.5} color={glassInk} />
          </Pressable>

          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onToggleTrashArm();
            }}
            style={styles.dockBtn}
          >
            <SfMailIcon
              name={trashArmed ? 'close' : 'trash'}
              size={20.5}
              color={trashArmed ? glassInk : theme.destructiveRed}
            />
          </Pressable>
        </AppleGlassCapsule>

        <Animated.View
          pointerEvents={trashArmed ? 'auto' : 'none'}
          style={fallbackDetachedStyle}
        >
          <AppleGlassCircleButton
            theme={theme}
            groupId={groupId}
            allowTouchLive={false}
            size={46}
            tintColor={theme.destructiveRed}
            onPress={onConfirmTrash}
          >
            <SfMailIcon name="trash" size={21} color="#FFFFFF" />
          </AppleGlassCircleButton>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={[styles.bridgeHost, { width: totalW, height: totalH, marginLeft: -PAD_LEFT, marginBottom: -22 }]}>
      <LiquidGlassMorphBridge
        groupId={groupId}
        isDark={isDark}
        expanded={trashArmed}
        pillWidth={PILL_W}
        pillHeight={PILL_H}
        bubbleSize={BUBBLE_D}
        splitGap={SPLIT_GAP}
        tintColorA={isDark ? pillOptics.tintColor : '#F4F7FC'}
        tintAlphaA={isDark ? Math.min(0.42, pillOptics.tintAlpha) : 0.10}
        tintColorB="#FF3B30"
        tintAlphaB={isDark ? 0.68 : 0.74}
        style={StyleSheet.absoluteFill}
      />

      <View
        pointerEvents="box-none"
        style={[
          styles.pillIconsRow,
          { left: PAD_LEFT + 7, top: PAD_TOP, height: PILL_H },
        ]}
      >
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onMovePress();
          }}
          style={styles.dockBtn}
        >
          <SfMailIcon name="folder" size={21} color={glassInk} />
        </Pressable>

        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onReplyPress();
          }}
          onLongPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onReplyLongPress();
          }}
          style={styles.dockBtn}
        >
          <SfMailIcon name="reply" size={21.5} color={glassInk} />
        </Pressable>

        {trashArmed && (
          <Animated.View style={cancelBadgeStyle}>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onToggleTrashArm();
              }}
              style={[styles.dockBtn, { width: 34 }]}
            >
              <SfMailIcon name="close" size={18} color={glassInk} />
            </Pressable>
          </Animated.View>
        )}
      </View>

      <Animated.View
        style={[
          styles.bubbleHitSlot,
          { top: PAD_TOP, width: BUBBLE_D, height: BUBBLE_D },
          detachedTrashStyle,
        ]}
      >
        <Pressable
          onPress={() => {
            if (trashArmed) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onConfirmTrash();
            } else {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onToggleTrashArm();
            }
          }}
          style={styles.bubblePress}
        >
          <SfMailIcon
            name="trash"
            size={20.5}
            color={trashArmed ? '#FFFFFF' : theme.destructiveRed}
          />
        </Pressable>
      </Animated.View>
    </View>
  );
};

export const ReaderLiquidBridgeDock = React.memo(ReaderLiquidBridgeDockInner);

const styles = StyleSheet.create({
  fallbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bridgeHost: {
    position: 'relative',
    overflow: 'visible',
  },
  pillIconsRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
  },
  dockBtn: {
    width: 38,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleHitSlot: {
    position: 'absolute',
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubblePress: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
