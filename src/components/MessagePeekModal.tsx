import { formatDateTimeShort, useTimeFormat } from '../utils/timeFormat';
import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import {
  isLiquidGlassNativeAvailable,
  LiquidGlassSurface,
} from '../../modules/liquid-glass';
import { getMenuGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import { APPLE_FLAG_COLORS, SF_FONT, type MailThemeTokens } from '../theme/tokens';

const HAS_NATIVE_GLASS = isLiquidGlassNativeAvailable();
const NativeGlassAny = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;
import type { ComposeMode, FlagColor, MailCategory, MailFolder, MailMessage } from '../types/mail';
import { cleanEmailSnippet, formatSenderDisplayName } from '../utils/mailTextFormat';

type SubSheet = 'actions' | 'snooze' | 'move' | 'category';

interface Props {
  visible: boolean;
  message: MailMessage | null;
  theme: MailThemeTokens;
  groupId?: string;
  isVip: boolean;
  accountFolders: MailFolder[];
  onClose: () => void;
  onOpen: () => void;
  onReplyMode?: (mode: ComposeMode) => void;
  onToggleSeen: () => void;
  onSetFlag: (isFlagged: boolean, color: FlagColor) => void;
  onSnooze: (untilMs: number | null) => void;
  onMoveTo: (folderFullName: string) => void;
  onCategorizeSender: (category: MailCategory) => void;
  onToggleMute: () => void;
  onToggleWatch: () => void;
  onToggleVip: () => void;
  onArchive: () => void;
  onTrash: () => void;
  onBlockSender: () => void;
}

const FLAG_ORDER: FlagColor[] = ['orange', 'red', 'purple', 'blue', 'yellow', 'green', 'grey'];

function computeSnoozeTimestamp(preset: '1h' | 'tonight' | 'tomorrow' | 'next_week'): number {
  const now = new Date();
  if (preset === '1h') return now.getTime() + 60 * 60 * 1000;
  if (preset === 'tonight') {
    const d = new Date(now);
    d.setHours(21, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (preset === 'tomorrow') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d.getTime();
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 7);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

const MessagePeekModalInner: React.FC<Props> = ({
  visible,
  message,
  theme,
  groupId,
  isVip,
  accountFolders,
  onClose,
  onOpen,
  onReplyMode,
  onToggleSeen,
  onSetFlag,
  onSnooze,
  onMoveTo,
  onCategorizeSender,
  onToggleMute,
  onToggleWatch,
  onToggleVip,
  onArchive,
  onTrash,
  onBlockSender,
}) => {
  const timeFormat = useTimeFormat();
  const _glassStyleMode = useGlassStyleMode(); void _glassStyleMode;
  const [subSheet, setSubSheet] = useState<SubSheet>('actions');
  const [animatingEntry, setAnimatingEntry] = useState(false);
  const wasVisibleRef = React.useRef(false);
  const peekScale = useSharedValue(0.90);
  const peekOpacity = useSharedValue(0);

  const useInlineNativeGlass = Boolean(HAS_NATIVE_GLASS && groupId);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      wasVisibleRef.current = true;
      setAnimatingEntry(true);
      peekScale.value = 0.97;
      peekOpacity.value = 0;
      peekScale.value = withSequence(
        withSpring(1.02, { damping: 24, stiffness: 350 }),
        withSpring(1, { damping: 24, stiffness: 350 })
      );
      peekOpacity.value = withTiming(1, { duration: 160 });
      const t = setTimeout(() => setAnimatingEntry(false), 260);
      return () => clearTimeout(t);
    }
    if (!visible) {
      wasVisibleRef.current = false;
      setAnimatingEntry(false);
    }
    return undefined;
  }, [visible, peekScale, peekOpacity]);

  useEffect(() => {
    if (!visible || !useInlineNativeGlass) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSubSheet('actions');
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, useInlineNativeGlass, onClose]);

  const peekAnimStyle = useAnimatedStyle(() => ({
    opacity: peekOpacity.value,
    transform: [{ scale: peekScale.value }],
  }));

  if (!visible || !message) return null;

  const isDark = theme.mode === 'dark';
  const isAlreadyInTrash = Boolean(
    message &&
      (accountFolders.some(
        (f) => f.fullName.toLowerCase() === message.folderName.toLowerCase() && f.specialUse === 'trash'
      ) ||
        /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
          message.folderName.trim()
        ))
  );
  const menuOptics = getMenuGlassOptics(isDark);

  const handleClose = () => {
    setSubSheet('actions');
    onClose();
  };

  const peekOverlay = (
      <Pressable
        style={[styles.backdrop, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.48)' : 'rgba(0, 0, 0, 0.20)' }, useInlineNativeGlass && styles.inlinePortalRoot]}
        onPress={handleClose}
      >
        <Animated.View style={[styles.sheetContainer, peekAnimStyle]}>
        <Pressable
          style={styles.sheetContainer}
          onPress={(e) => e.stopPropagation()}
        >
          {/* iOS 26 Liquid Glass Peek Preview Card */}
          <Pressable
            onPress={() => {
              handleClose();
              onOpen();
            }}
            style={[
              styles.peekCard,
              {
                backgroundColor: useInlineNativeGlass ? 'transparent' : theme.card,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            {useInlineNativeGlass && (
              <NativeGlassAny
                groupId={groupId}
                isDark={isDark}
                cornerRadius={22}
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
            <View style={styles.peekHeader}>
              <Text numberOfLines={1} style={[styles.peekSender, { color: theme.textPrimary }]}>
                {formatSenderDisplayName(message.fromName, message.fromEmail)}
              </Text>
              <Text style={[styles.peekTime, { color: theme.textSecondary }]}>
                {formatDateTimeShort(message.receivedAt, timeFormat)}
              </Text>
            </View>
            <Text numberOfLines={2} style={[styles.peekSubject, { color: theme.textPrimary }]}>
              {message.subject}
            </Text>
            <Text numberOfLines={3} style={[styles.peekBody, { color: theme.textSecondary }]}>
              {cleanEmailSnippet(message.snippet, message.textPlain, message.fromEmail, message.hasAttachments)}
            </Text>
          </Pressable>

          {/* iOS 26 Option C Liquid Glass Context Menu Card */}
          <View
            style={[
              styles.menuCard,
              {
                backgroundColor: useInlineNativeGlass ? 'transparent' : theme.cardElevated,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            {useInlineNativeGlass && (
              <NativeGlassAny
                groupId={groupId}
                isDark={isDark}
                cornerRadius={22}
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
            {subSheet === 'actions' && (
              <Animated.ScrollView entering={FadeIn.duration(160)} overScrollMode="never" style={{ maxHeight: 410 }}>
                {/* 7 Apple Flag Colors Picker Row */}
                <View style={[styles.flagStrip, { borderBottomColor: theme.separator }]}>
                  <Text style={[styles.flagStripLabel, { color: theme.textSecondary }]}>
                    FLAG
                  </Text>
                  <View style={styles.flagDotsRow}>
                    {FLAG_ORDER.map((color) => {
                      const active = message.isFlagged && message.flagColor === color;
                      return (
                        <Pressable
                          key={color}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            onSetFlag(!active, color);
                            handleClose();
                          }}
                          style={[
                            styles.flagDotBtn,
                            {
                              backgroundColor: APPLE_FLAG_COLORS[color].hex,
                              borderWidth: active ? 2.5 : 0,
                              borderColor: theme.textPrimary,
                            },
                          ]}
                        >
                          {active && <SfMailIcon name="checkmark" size={12} color="#FFFFFF" />}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {onReplyMode && (
                  <>
                    <MenuRow
                      theme={theme}
                      icon="return-up-back-outline"
                      label="Reply"
                      onPress={() => {
                        handleClose();
                        onReplyMode('reply');
                      }}
                    />
                    <MenuRow
                      theme={theme}
                      icon="people-outline"
                      label="Reply All"
                      onPress={() => {
                        handleClose();
                        onReplyMode('reply_all');
                      }}
                    />
                    <MenuRow
                      theme={theme}
                      icon="arrow-redo-outline"
                      label="Forward"
                      onPress={() => {
                        handleClose();
                        onReplyMode('forward');
                      }}
                    />
                  </>
                )}
                <MenuRow
                  theme={theme}
                  icon={message.isSeen ? 'mail-unread-outline' : 'mail-open-outline'}
                  label={message.isSeen ? 'Mark as Unread' : 'Mark as Read'}
                  onPress={() => {
                    onToggleSeen();
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="time-outline"
                  label="Remind Me (Snooze)..."
                  onPress={() => setSubSheet('snooze')}
                />
                <MenuRow
                  theme={theme}
                  icon="layers-outline"
                  label={`Categorize Sender (${message.category})...`}
                  onPress={() => setSubSheet('category')}
                />
                <MenuRow
                  theme={theme}
                  icon="folder-outline"
                  label="Move Message..."
                  onPress={() => setSubSheet('move')}
                />
                <MenuRow
                  theme={theme}
                  icon={message.isWatched ? 'notifications' : 'notifications-outline'}
                  label={message.isWatched ? 'Stop Notify Me' : 'Notify Me (Watch Thread)'}
                  onPress={() => {
                    onToggleWatch();
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon={message.isMuted ? 'volume-high-outline' : 'volume-mute-outline'}
                  label={message.isMuted ? 'Unmute Thread' : 'Mute Thread'}
                  onPress={() => {
                    onToggleMute();
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon={isVip ? 'star' : 'star-outline'}
                  label={isVip ? 'Remove from VIP' : 'Add Sender to VIP'}
                  onPress={() => {
                    onToggleVip();
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="archive-outline"
                  label="Archive Message"
                  onPress={() => {
                    onArchive();
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="ban-outline"
                  label="Block Sender"
                  destructive
                  onPress={() => {
                    onBlockSender();
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="trash-outline"
                  label={isAlreadyInTrash ? 'Delete Permanently' : 'Move to Trash'}
                  destructive
                  isLast
                  onPress={() => {
                    onTrash();
                    handleClose();
                  }}
                />
              </Animated.ScrollView>
            )}

            {subSheet === 'category' && (
              <>
                <View style={[styles.subHeader, { borderBottomColor: theme.separator }]}>
                  <Pressable onPress={() => setSubSheet('actions')} hitSlop={8}>
                    <Text style={[styles.subBack, { color: theme.accentBlue }]}>Back</Text>
                  </Pressable>
                  <View pointerEvents="none" style={styles.subTitleAbs}>
                    <Text numberOfLines={1} style={[styles.subTitle, { color: theme.textPrimary }]}>
                      Categorize Sender
                    </Text>
                  </View>
                  <View style={{ width: 42 }} />
                </View>
                {(
                  [
                    { id: 'primary', label: 'Primary', icon: 'person-outline' },
                    { id: 'transactions', label: 'Transactions', icon: 'cart-outline' },
                    { id: 'updates', label: 'Updates', icon: 'chatbubble-ellipses-outline' },
                    { id: 'promotions', label: 'Promotions', icon: 'megaphone-outline' },
                  ] as const
                ).map((c, idx, arr) => (
                  <MenuRow
                    key={c.id}
                    theme={theme}
                    icon={c.icon}
                    label={`${c.label}${message.category === c.id ? ' ✓' : ''}`}
                    isLast={idx === arr.length - 1}
                    onPress={() => {
                      onCategorizeSender(c.id);
                      handleClose();
                    }}
                  />
                ))}
              </>
            )}

            {subSheet === 'snooze' && (
              <>
                <View style={[styles.subHeader, { borderBottomColor: theme.separator }]}>
                  <Pressable onPress={() => setSubSheet('actions')} hitSlop={8}>
                    <Text style={[styles.subBack, { color: theme.accentBlue }]}>Back</Text>
                  </Pressable>
                  <View pointerEvents="none" style={styles.subTitleAbs}>
                    <Text numberOfLines={1} style={[styles.subTitle, { color: theme.textPrimary }]}>
                      Remind Me
                    </Text>
                  </View>
                  <View style={{ width: 42 }} />
                </View>
                <MenuRow
                  theme={theme}
                  icon="time-outline"
                  label="Remind Me in 1 Hour"
                  onPress={() => {
                    onSnooze(computeSnoozeTimestamp('1h'));
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="moon-outline"
                  label="Remind Me Tonight (9:00 PM)"
                  onPress={() => {
                    onSnooze(computeSnoozeTimestamp('tonight'));
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="sunny-outline"
                  label="Remind Me Tomorrow (8:00 AM)"
                  onPress={() => {
                    onSnooze(computeSnoozeTimestamp('tomorrow'));
                    handleClose();
                  }}
                />
                <MenuRow
                  theme={theme}
                  icon="layers-outline"
                  label="Remind Me Next Week"
                  isLast={!message.snoozedUntil}
                  onPress={() => {
                    onSnooze(computeSnoozeTimestamp('next_week'));
                    handleClose();
                  }}
                />
                {message.snoozedUntil ? (
                  <MenuRow
                    theme={theme}
                    icon="close-circle"
                    label="Clear Reminder"
                    destructive
                    isLast
                    onPress={() => {
                      onSnooze(null);
                      handleClose();
                    }}
                  />
                ) : null}
              </>
            )}

            {subSheet === 'move' && (
              <>
                <View style={[styles.subHeader, { borderBottomColor: theme.separator }]}>
                  <Pressable onPress={() => setSubSheet('actions')} hitSlop={8}>
                    <Text style={[styles.subBack, { color: theme.accentBlue }]}>Back</Text>
                  </Pressable>
                  <View pointerEvents="none" style={styles.subTitleAbs}>
                    <Text numberOfLines={1} style={[styles.subTitle, { color: theme.textPrimary }]}>
                      Move to Folder
                    </Text>
                  </View>
                  <View style={{ width: 42 }} />
                </View>
                <ScrollView overScrollMode="never" style={{ maxHeight: 260 }}>
                  {accountFolders.map((folder, idx) => (
                    <MenuRow
                      key={folder.id}
                      theme={theme}
                      icon="folder-outline"
                      label={folder.name}
                      isLast={idx === accountFolders.length - 1}
                      onPress={() => {
                        onMoveTo(folder.fullName);
                        handleClose();
                      }}
                    />
                  ))}
                </ScrollView>
              </>
            )}
          </View>
        </Pressable>
        </Animated.View>
      </Pressable>
  );

  if (useInlineNativeGlass) {
    return peekOverlay;
  }

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={handleClose}
    >
      {peekOverlay}
    </Modal>
  );
};

interface MenuRowProps {
  theme: MailThemeTokens;
  icon: SfMailIconName;
  label: string;
  destructive?: boolean;
  isLast?: boolean;
  onPress: () => void;
}

const MenuRow: React.FC<MenuRowProps> = ({
  theme,
  icon,
  label,
  destructive = false,
  isLast = false,
  onPress,
}) => (
  <Pressable
    onPress={() => {
      void Haptics.selectionAsync();
      onPress();
    }}
    style={({ pressed }) => [
      styles.menuRow,
      pressed && { backgroundColor: theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)' },
      !isLast && {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.separator,
      },
    ]}
  >
    <Text
      style={[
        styles.menuRowLabel,
        { color: destructive ? theme.destructiveRed : theme.textPrimary },
      ]}
    >
      {label}
    </Text>
    <SfMailIcon
      name={icon}
      size={19}
      color={destructive ? theme.destructiveRed : theme.textSecondary}
    />
  </Pressable>
);

export const MessagePeekModal = React.memo(MessagePeekModalInner);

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
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  sheetContainer: { gap: 12 },
  peekCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 15,
    gap: 5,
    overflow: 'hidden',
    boxShadow: '0px 12px 30px -4px rgba(0, 0, 0, 0.36)',
  },
  peekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  peekSender: { fontSize: 16, fontWeight: '700', flex: 1, fontFamily: SF_FONT.bold },
  peekTime: { fontSize: 12 },
  peekSubject: { fontSize: 15, fontWeight: '600' },
  peekBody: { fontSize: 13.5, lineHeight: 19 },
  menuCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0px 14px 34px -4px rgba(0, 0, 0, 0.40)',
  },
  flagStrip: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flagStripLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, includeFontPadding: false },
  flagDotsRow: { flexDirection: 'row', gap: 10 },
  flagDotBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12.5,
  },
  menuRowLabel: { fontSize: 15.5, fontWeight: '500', fontFamily: SF_FONT.regular, includeFontPadding: false },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  subTitleAbs: {
    position: 'absolute',
    left: 64,
    right: 64,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subBack: { fontSize: 15, fontWeight: '500', includeFontPadding: false },
  subTitle: { fontSize: 15, fontWeight: '700', textAlign: 'center', includeFontPadding: false },
});



