import { formatMailListDate, useTimeFormat } from '../utils/timeFormat';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  LinearTransition,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SenderAvatar } from './SenderAvatar';
import { APPLE_FLAG_COLORS, SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { MailMessage } from '../types/mail';
import type { SwipeActionType } from '../types/settings';
import { cleanEmailSnippet, formatSenderDisplayName } from '../utils/mailTextFormat';

const SWIPE_SPRING = { damping: 24, stiffness: 320, mass: 0.72 } as const;
const RIGHT_REVEAL = 136;
const LEFT_REVEAL = 212;
const FULL_SWIPE_THRESHOLD = 175;

const AVATAR_PALETTE = [
  '#8E8E93',
  '#5E5CE6',
  '#0A84FF',
  '#30D158',
  '#FF9F0A',
  '#BF5AF2',
  '#FF375F',
  '#64D2FF',
];

function hashAvatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length] ?? '#8E8E93';
}

function initialsOf(name: string): string {
  const clean = name.replace(/["'<>]/g, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const a = parts[0]?.[0] ?? '';
  const b = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return (a + b).toUpperCase() || '?';
}

function formatAppleMailDate(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString([], { weekday: 'long' });
  }
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
}


function swipeActionMeta(
  action: SwipeActionType,
  isSeen: boolean,
  isFlagged: boolean,
  theme: MailThemeTokens,
  flagHex: string
): { icon: SfMailIconName; label: string; color: string } {
  switch (action) {
    case 'toggle_seen':
      return {
        icon: isSeen ? 'mail-unread' : 'mail-open',
        label: isSeen ? 'Unread' : 'Read',
        color: theme.accentBlue,
      };
    case 'flag':
      return {
        icon: 'flag',
        label: isFlagged ? 'Unflag' : 'Flag',
        color: flagHex,
      };
    case 'archive':
      return {
        icon: 'archive',
        label: 'Archive',
        color: theme.archivePurple,
      };
    case 'snooze':
      return {
        icon: 'time',
        label: 'Remind',
        color: '#5856D6',
      };
    case 'trash':
    default:
      return {
        icon: 'trash',
        label: 'Trash',
        color: theme.destructiveRed,
      };
  }
}

interface Props {
  message: MailMessage;
  theme: MailThemeTokens;
  isVip: boolean;
  showContactPhotos: boolean;
  previewLines: 0 | 1 | 2 | 3;
  toCcBadge?: 'To' | 'Cc' | null;
  otpCode?: string | null;
  attachmentChips?: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number }>;
  swipeRightAction?: SwipeActionType;
  swipeLeftAction?: SwipeActionType;
  editMode: boolean;
  selected: boolean;
  openRowId: string | null;
  onSwipeOpen: (id: string | null) => void;
  onPress: (msg: MailMessage) => void;
  onAvatarPress?: (msg: MailMessage) => void;
  onLongPress: (msg: MailMessage) => void;
  onToggleSeen: (msg: MailMessage) => void;
  onRemindPress: (msg: MailMessage) => void;
  onToggleFlag: (msg: MailMessage) => void;
  onArchive: (msg: MailMessage) => void;
  onTrash: (msg: MailMessage) => void;
  onMore: (msg: MailMessage) => void;
}

export const SwipeableMailRow: React.FC<Props> = React.memo(
  ({
    message,
    theme,
    isVip,
    showContactPhotos,
    previewLines,
    toCcBadge,
    otpCode,
    attachmentChips,
    swipeRightAction = 'toggle_seen',
    swipeLeftAction = 'trash',
    editMode,
    selected,
    openRowId,
    onSwipeOpen,
    onPress,
    onAvatarPress,
    onLongPress,
    onToggleSeen,
    onRemindPress,
    onToggleFlag,
    onArchive,
    onTrash,
    onMore,
  }) => {
    const { width: winWidth } = useWindowDimensions();
    const fullSwipePx = Math.max(175, Math.round((winWidth || 390) * 0.65));
    const translateX = useSharedValue(0);
    const startX = useSharedValue(0);
    const hapticArmed = useSharedValue(false);
    const rowPressed = useSharedValue(0);
    const [otpCopied, setOtpCopied] = useState(false);
    const pressHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearPressHighlight = useCallback(() => {
      if (pressHighlightTimerRef.current) {
        clearTimeout(pressHighlightTimerRef.current);
        pressHighlightTimerRef.current = null;
      }
      rowPressed.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
    }, [rowPressed]);
    useEffect(() => () => {
      if (pressHighlightTimerRef.current) clearTimeout(pressHighlightTimerRef.current);
    }, []);
    const timeFormat = useTimeFormat();

    const handleCopyOtpPill = useCallback(() => {
      if (!otpCode) return;
      void Clipboard.setStringAsync(otpCode);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setOtpCopied(true);
      setTimeout(() => setOtpCopied(false), 2000);
    }, [otpCode]);

    // Auto-close this row smoothly whenever another row is swiped open
    useEffect(() => {
      if (openRowId !== message.id && translateX.value !== 0) {
        translateX.value = withSpring(0, SWIPE_SPRING);
      }
    }, [openRowId, message.id, translateX]);

    const handleAvatarTap = useCallback(() => {
    onAvatarPress?.(message);
  }, [onAvatarPress, message]);

  const displaySender = useMemo(
      () => formatSenderDisplayName(message.fromName, message.fromEmail),
      [message.fromName, message.fromEmail]
    );
    const displaySnippet = useMemo(
      () => cleanEmailSnippet(message.snippet, message.textPlain, message.fromEmail, message.hasAttachments),
      [message.snippet, message.textPlain, message.fromEmail, message.hasAttachments]
    );
    const avatarBg = useMemo(
      () => hashAvatarColor(message.fromEmail || displaySender),
      [message.fromEmail, displaySender]
    );
    const flagHex = APPLE_FLAG_COLORS[message.flagColor]?.hex ?? theme.flagOrange;
    const rightPrimaryMeta = swipeActionMeta(
      swipeRightAction,
      message.isSeen,
      message.isFlagged,
      theme,
      flagHex
    );
    const leftPrimaryMeta = swipeActionMeta(
      swipeLeftAction,
      message.isSeen,
      message.isFlagged,
      theme,
      flagHex
    );

    const triggerLightHaptic = () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    };

    const triggerHeavyHaptic = () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    };

    const openRowIdRef = useRef(openRowId);
    openRowIdRef.current = openRowId;

    const notifyOpened = () => {
      onSwipeOpen(message.id);
    };

    const notifyClosed = () => {
      if (openRowIdRef.current === message.id) onSwipeOpen(null);
    };

    const closeRow = () => {
      translateX.value = withSpring(0, SWIPE_SPRING);
      notifyClosed();
    };

    const panGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(!editMode)
          .activeOffsetX([-12, 12])
          .failOffsetY([-10, 10])
          .onStart(() => {
            rowPressed.value = 0;
            runOnJS(clearPressHighlight)();
            startX.value = translateX.value;
            hapticArmed.value = false;
            runOnJS(notifyOpened)();
          })
          .onUpdate((e) => {
            const maxRight = Math.max(240, fullSwipePx + 36);
            const maxLeft = Math.max(270, fullSwipePx + 36);
            const next = Math.max(-maxLeft, Math.min(maxRight, startX.value + e.translationX));
            translateX.value = next;

            const crossedFull = Math.abs(next) >= fullSwipePx;
            if (crossedFull && !hapticArmed.value) {
              hapticArmed.value = true;
              runOnJS(triggerHeavyHaptic)();
            } else if (!crossedFull && hapticArmed.value) {
              hapticArmed.value = false;
            }
          })
          .onEnd((e) => {
            const x = translateX.value;
            if (x >= fullSwipePx || (x > 105 && e.velocityX > 760)) {
              translateX.value = withSpring(0, SWIPE_SPRING);
              runOnJS(notifyClosed)();
              runOnJS(triggerHeavyHaptic)();
              runOnJS(onToggleSeen)(message);
              return;
            }
            if (x <= -fullSwipePx || (x < -125 && e.velocityX < -760)) {
              translateX.value = withSpring(0, SWIPE_SPRING);
              runOnJS(notifyClosed)();
              runOnJS(triggerHeavyHaptic)();
              runOnJS(onTrash)(message);
              return;
            }
            if (x > 46) {
              translateX.value = withSpring(RIGHT_REVEAL, SWIPE_SPRING);
              return;
            }
            if (x < -56) {
              translateX.value = withSpring(-LEFT_REVEAL, SWIPE_SPRING);
              return;
            }
            translateX.value = withSpring(0, SWIPE_SPRING);
            runOnJS(notifyClosed)();
          }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [editMode, message, onToggleSeen, onTrash]
    );

    const rowStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: translateX.value }],
    }));

    const rowPressHighlightStyle = useAnimatedStyle(() => ({
      opacity: rowPressed.value,
    }));

    const leftSwipeScaleStyle = useAnimatedStyle(() => ({
      opacity: interpolate(translateX.value, [12, 72], [0, 1], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(translateX.value, [12, 95], [0.55, 1], Extrapolation.CLAMP) },
      ],
    }));

    const rightSwipeScaleStyle = useAnimatedStyle(() => ({
      opacity: interpolate(translateX.value, [-12, -85], [0, 1], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(translateX.value, [-12, -135], [0.55, 1], Extrapolation.CLAMP) },
      ],
    }));

    return (
      <View style={[styles.outerWrap, { backgroundColor: theme.canvas }]}>
        {/* iOS 26 Circular Floating Left-Swipe-Right Actions */}
        <Animated.View style={[styles.leftActionsWrap, leftSwipeScaleStyle]}>
          <Pressable
            onPress={() => {
              closeRow();
              void Haptics.selectionAsync();
              onToggleSeen(message);
            }}
            style={styles.circleActionCol}
          >
            <View style={[styles.swipeCircle, { backgroundColor: rightPrimaryMeta.color }]}>
              <SfMailIcon
                name={rightPrimaryMeta.icon}
                size={21}
                color="#FFFFFF"
              />
            </View>
            <Text style={[styles.circleCaption, { color: rightPrimaryMeta.color, fontFamily: SF_FONT.semibold }]}>
              {rightPrimaryMeta.label}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              closeRow();
              void Haptics.selectionAsync();
              onRemindPress(message);
            }}
            style={styles.circleActionCol}
          >
            <View style={[styles.swipeCircle, { backgroundColor: '#5856D6' }]}>
              <SfMailIcon name="time" size={21} color="#FFFFFF" />
            </View>
            <Text style={[styles.circleCaption, { color: '#5856D6', fontFamily: SF_FONT.semibold }]}>
              Remind
            </Text>
          </Pressable>
        </Animated.View>

        {/* iOS 26 Circular Floating Right-Swipe-Left Actions */}
        <Animated.View style={[styles.rightActionsWrap, rightSwipeScaleStyle]}>
          <Pressable
            onPress={() => {
              closeRow();
              void Haptics.selectionAsync();
              onMore(message);
            }}
            style={styles.circleActionCol}
          >
            <View style={[styles.swipeCircle, { backgroundColor: theme.swipeMore }]}>
              <SfMailIcon name="ellipsis-horizontal" size={21} color="#FFFFFF" />
            </View>
            <Text style={[styles.circleCaption, { color: theme.textSecondary, fontFamily: SF_FONT.semibold }]}>
              More
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              closeRow();
              void Haptics.selectionAsync();
              onToggleFlag(message);
            }}
            style={styles.circleActionCol}
          >
            <View style={[styles.swipeCircle, { backgroundColor: flagHex }]}>
              <SfMailIcon name="flag" size={20} color="#FFFFFF" />
            </View>
            <Text style={[styles.circleCaption, { color: flagHex, fontFamily: SF_FONT.semibold }]}>
              Flag
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              closeRow();
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onArchive(message);
            }}
            style={styles.circleActionCol}
          >
            <View style={[styles.swipeCircle, { backgroundColor: theme.archivePurple }]}>
              <SfMailIcon name="archive" size={20} color="#FFFFFF" />
            </View>
            <Text style={[styles.circleCaption, { color: theme.archivePurple, fontFamily: SF_FONT.semibold }]}>
              Archive
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              closeRow();
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onTrash(message);
            }}
            style={styles.circleActionCol}
          >
            <View style={[styles.swipeCircle, { backgroundColor: leftPrimaryMeta.color }]}>
              <SfMailIcon name={leftPrimaryMeta.icon} size={20} color="#FFFFFF" />
            </View>
            <Text style={[styles.circleCaption, { color: leftPrimaryMeta.color, fontFamily: SF_FONT.semibold }]}>
              {leftPrimaryMeta.label}
            </Text>
          </Pressable>
        </Animated.View>

        {/* Foreground Slide Row */}
        <GestureDetector gesture={panGesture}>
          <Animated.View
            style={[
              styles.rowSurface,
              {
                backgroundColor: selected
                  ? theme.mode === 'dark'
                    ? 'rgba(10, 132, 255, 0.16)'
                    : 'rgba(0, 122, 255, 0.10)'
                  : theme.canvas,
              },
              rowStyle,
            ]}
          >
            <Pressable
              android_ripple={undefined}
              onPressIn={() => {
                if (pressHighlightTimerRef.current) {
                  clearTimeout(pressHighlightTimerRef.current);
                  pressHighlightTimerRef.current = null;
                }
                rowPressed.value = 1;
              }}
              onPressOut={clearPressHighlight}
              onPress={() => {
                if (Math.abs(translateX.value) > 4) {
                  closeRow();
                  return;
                }
                if (openRowId) {
                  onSwipeOpen(null);
                  return;
                }
                onPress(message);
              }}
              onLongPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onLongPress(message);
              }}
              unstable_pressDelay={110}
              delayLongPress={340}
              style={styles.rowInner}
            >
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.pressPillBg,
                  { backgroundColor: theme.cardPressed },
                  rowPressHighlightStyle,
                ]}
              />
              {editMode ? (
                <Animated.View entering={FadeIn.duration(120)} style={styles.checkboxCol}>
                  <View
                    style={[
                      styles.checkboxCircle,
                      {
                        borderColor: selected ? theme.accentBlue : theme.textTertiary,
                        backgroundColor: selected ? theme.accentBlue : 'transparent',
                      },
                    ]}
                  >
                    {selected && <SfMailIcon name="checkmark" size={14} color="#FFFFFF" />}
                  </View>
                </Animated.View>
              ) : (
                <View style={[styles.unreadCol, { paddingTop: 17 }]}>
                  {isVip && !message.isSeen ? (
                    <SfMailIcon name="star" size={11} color="#FFCC00" />
                  ) : !message.isSeen ? (
                    <View style={[styles.unreadDot, { backgroundColor: theme.unreadDot }]} />
                  ) : isVip ? (
                    <SfMailIcon name="star" size={11} color="#FFCC00" />
                  ) : null}
                </View>
              )}

              {showContactPhotos && (
                <SenderAvatar
                  email={message.fromEmail}
                  name={displaySender}
                  size={40}
                  style={styles.avatarCircleWrap}
                  onPress={onAvatarPress ? handleAvatarTap : undefined}
                />
              )}

              <View style={[styles.contentCol, { borderBottomColor: theme.separator }]}>
                <View style={styles.topLine}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.senderText,
                      {
                        color: theme.textPrimary,
                        fontFamily: SF_FONT.semibold,
                        fontWeight: '600',
                      },
                    ]}
                  >
                    {displaySender}
                  </Text>

                  <View style={styles.metaRight}>
                    {message.isFlagged && (
                      <SfMailIcon name="flag" size={13.5} color={flagHex} />
                    )}
                    {message.hasAttachments && (
                      <SfMailIcon name="attach" size={16} color={theme.textTertiary} />
                    )}
                    {message.snoozedUntil && message.snoozedUntil > Date.now() ? (
                      <SfMailIcon name="time" size={12} color={theme.archivePurple} />
                    ) : null}
                    <Text style={[styles.dateText, { color: theme.textTertiary, fontFamily: SF_FONT.regular }]}>
                      {formatMailListDate(message.receivedAt, timeFormat)}
                    </Text>
                    {message.threadCount > 1 && (
                      <View
                        style={[
                          styles.threadBadgePill,
                          {
                            backgroundColor:
                              theme.mode === 'dark'
                                ? 'rgba(255,255,255,0.12)'
                                : 'rgba(118,118,128,0.14)',
                          },
                        ]}
                      >
                        <Text style={[styles.threadCountText, { color: theme.textSecondary, fontFamily: SF_FONT.semibold }]}>
                          {message.threadCount}
                        </Text>
                      </View>
                    )}
                    <SfMailIcon name="chevron-forward" size={13} color={theme.textQuaternary} />
                  </View>
                </View>

                <View style={styles.subjectLineRow}>
                  {toCcBadge ? (
                    <View
                      style={[
                        styles.toCcPill,
                        {
                          borderColor: theme.separator,
                          backgroundColor:
                            theme.mode === 'dark'
                              ? 'rgba(255,255,255,0.08)'
                              : 'rgba(118,118,128,0.10)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.toCcPillText,
                          { color: theme.textSecondary, fontFamily: SF_FONT.semibold },
                        ]}
                      >
                        {toCcBadge}
                      </Text>
                    </View>
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.subjectText,
                      {
                        flex: 1,
                        color: theme.textPrimary,
                        fontFamily: SF_FONT.regular,
                        fontWeight: '400',
                      },
                    ]}
                  >
                    {message.subject}
                  </Text>
                </View>

                {previewLines > 0 && displaySnippet.length > 0 && (
                  <Text
                    numberOfLines={previewLines}
                    style={[styles.snippetText, { color: theme.textTertiary, fontFamily: SF_FONT.regular }]}
                  >
                    {displaySnippet}
                  </Text>
                )}

                {otpCode ? (
                  <View style={styles.otpPillRow}>
                    <Pressable
                      onPress={(ev) => {
                        ev.stopPropagation();
                        handleCopyOtpPill();
                      }}
                      hitSlop={6}
                      style={({ pressed }) => [
                        styles.otpCopyPill,
                        {
                          backgroundColor: otpCopied
                            ? theme.mode === 'dark'
                              ? 'rgba(48, 209, 88, 0.20)'
                              : 'rgba(52, 199, 89, 0.16)'
                            : theme.mode === 'dark'
                              ? 'rgba(10, 132, 255, 0.16)'
                              : 'rgba(0, 122, 255, 0.11)',
                          borderColor: otpCopied
                            ? theme.successGreen
                            : theme.mode === 'dark'
                              ? 'rgba(10, 132, 255, 0.42)'
                              : 'rgba(0, 122, 255, 0.30)',
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <SfMailIcon
                        name={otpCopied ? 'checkmark' : 'copy-outline'}
                        size={13.5}
                        color={otpCopied ? theme.successGreen : theme.accentBlue}
                      />
                      <Text
                        style={[
                          styles.otpCopyText,
                          {
                            color: otpCopied ? theme.successGreen : theme.accentBlue,
                            fontFamily: SF_FONT.semibold,
                          },
                        ]}
                      >
                        {otpCopied ? `Copied: ${otpCode}` : `OTP: ${otpCode}`}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {attachmentChips && attachmentChips.length > 0 ? (
                  <View style={styles.attChipsRow}>
                    {attachmentChips.slice(0, 2).map((chip) => {
                      const lowerMime = (chip.mimeType || '').toLowerCase();
                      const isPdf = lowerMime === 'application/pdf' || /\.pdf$/i.test(chip.fileName);
                      const isImg = lowerMime.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic)$/i.test(chip.fileName);
                      const accent = isPdf ? '#FF453A' : isImg ? '#30D158' : theme.accentBlue;
                      return (
                        <View
                          key={chip.id}
                          style={[
                            styles.attChipPill,
                            {
                              backgroundColor:
                                theme.mode === 'dark'
                                  ? 'rgba(255,255,255,0.07)'
                                  : 'rgba(118,118,128,0.10)',
                              borderColor:
                                theme.mode === 'dark'
                                  ? 'rgba(255,255,255,0.12)'
                                  : 'rgba(0,0,0,0.08)',
                            },
                          ]}
                        >
                          <SfMailIcon
                            name={isImg ? 'images-outline' : 'document-text-outline'}
                            size={12.5}
                            color={accent}
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.attChipText,
                              { color: theme.textSecondary, fontFamily: SF_FONT.medium },
                            ]}
                          >
                            {chip.fileName}
                          </Text>
                        </View>
                      );
                    })}
                    {attachmentChips.length > 2 ? (
                      <View
                        style={[
                          styles.attChipOverflow,
                          {
                            backgroundColor:
                              theme.mode === 'dark'
                                ? 'rgba(255,255,255,0.08)'
                                : 'rgba(118,118,128,0.12)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.attChipText,
                            { color: theme.textSecondary, fontFamily: SF_FONT.semibold },
                          ]}
                        >
                          +{attachmentChips.length - 2}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </Pressable>
          </Animated.View>
        </GestureDetector>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  outerWrap: { position: 'relative', overflow: 'hidden' },
  leftActionsWrap: {
    position: 'absolute',
    left: 10,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rightActionsWrap: {
    position: 'absolute',
    right: 10,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  circleActionCol: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    width: 46,
  },
  swipeCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleCaption: { fontSize: 10.5, fontWeight: '600', includeFontPadding: false },
  rowSurface: { width: '100%' },
  pressPillBg: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    borderRadius: 0,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 16,
  },
  unreadCol: { width: 16, alignItems: 'center', paddingTop: 17 },
  unreadDot: { width: 10, height: 10, borderRadius: 5 },
  checkboxCol: {
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 20,
    paddingLeft: 8,
  },
  checkboxCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircleWrap: {
    marginTop: 12,
    marginRight: 11,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    marginRight: 11,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  contentCol: {
    flex: 1,
    paddingVertical: 11,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  senderText: {
    flex: 1,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.41,
    includeFontPadding: false,
  },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dateText: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.24,
    includeFontPadding: false,
  },
  threadBadgePill: {
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    borderRadius: 6,
    marginLeft: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadCountText: { fontSize: 13, fontWeight: '600', textAlign: 'center', includeFontPadding: false },
  subjectLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  toCcPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toCcPillText: { fontSize: 10, fontWeight: '600', includeFontPadding: false },
  subjectText: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.24,
    includeFontPadding: false,
  },
  snippetText: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.24,
    marginTop: 2,
    includeFontPadding: false,
  },
  otpPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  otpCopyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  attChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  attChipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    maxWidth: 142,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  attChipOverflow: {
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  attChipText: {
    fontSize: 11.5,
    includeFontPadding: false,
  },
  otpCopyText: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
});



