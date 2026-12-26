import React, { useMemo, useState } from 'react';
import {
  useWindowDimensions,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { LiquidMorphMenu } from '../components/LiquidMorphMenu';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { SfMailIcon, type SfMailIconName } from '../components/SfMailIcons';
import { VipListModal } from '../components/VipListModal';
import { useShallow } from 'zustand/react/shallow';
import { useMailStore } from '../store/mailStore';
import { computeMailLayoutMetrics } from '../theme/layoutMetrics';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { MailFolder, MailboxFilter, SmartMailboxId } from '../types/mail';
import { getAccountMailboxTitle } from '../utils/accountDisplay';

interface SmartMeta {
  label: string;
  icon: SfMailIconName;
  tint: string;
}

const SMART_META: Record<SmartMailboxId, SmartMeta> = {
  all_inboxes: { label: 'All Inboxes', icon: 'tray-stack', tint: '#0A84FF' },
  vip: { label: 'VIP', icon: 'star', tint: '#FFCC00' },
  flagged: { label: 'Flagged', icon: 'flag', tint: '#FF9F0A' },
  unread: { label: 'Unread', icon: 'unread', tint: '#0A84FF' },
  attachments: { label: 'Attachments', icon: 'paperclip', tint: '#0A84FF' },
  to_cc: { label: 'To or CC', icon: 'at', tint: '#0A84FF' },
  remind_me: { label: 'Remind Me', icon: 'clock', tint: '#BF5AF2' },
  send_later: { label: 'Send Later', icon: 'paperplane', tint: '#0A84FF' },
};

function cleanFolderDisplayName(folder: MailFolder): string {
  if (folder.specialUse === 'inbox' || folder.name.toUpperCase() === 'INBOX') {
    return 'Inbox';
  }
  return folder.name;
}

function accurateFolderIcon(folder: MailFolder): SfMailIconName {
  const leaf = folder.name.trim().toLowerCase();
  if (leaf === 'inbox') return 'tray';
  if (leaf === 'sent' || leaf === 'sent items' || leaf === 'sent mail') return 'paperplane';
  if (leaf === 'drafts' || leaf === 'draft') return 'doc';
  if (leaf === 'archive' || leaf === 'all mail') return 'archive';
  if (leaf === 'trash' || leaf === 'deleted items' || leaf === 'bin') return 'trash';
  if (leaf === 'junk' || leaf === 'spam' || leaf === 'junk email') return 'junk';
  if (leaf === 'flagged' || leaf === 'starred') return 'flag';
  if (leaf === 'outbox') return 'paperplane';
  if (leaf === 'notes') return 'doc';
  return 'folder';
}

interface Props {
  theme: MailThemeTokens;
  hasMinimizedDrafts?: boolean;
  onSelectMailbox: (filter: MailboxFilter) => void;
  onAddAccount: () => void;
  onToggleTheme: () => void;
  onOpenSettings: (route?: 'root' | 'notifications') => void;
  onComposePress: () => void;
  appVersion?: string;
  updateAvailableVersion?: string | null;
  checkingUpdate?: boolean;
  onCheckUpdates?: () => void;
}

export const MailboxesScreen: React.FC<Props> = ({
  theme,
  hasMinimizedDrafts = false,
  onSelectMailbox,
  onAddAccount,
  onToggleTheme,
  onOpenSettings,
  onComposePress,
  appVersion = '1.0.0',
  updateAvailableVersion = null,
  checkingUpdate = false,
  onCheckUpdates,
}) => {
  const insets = useSafeAreaInsets();
  const winDims = useWindowDimensions();
  const metrics = useMemo(
    () => computeMailLayoutMetrics(winDims.width, winDims.height, insets, hasMinimizedDrafts),
    [winDims.width, winDims.height, insets, hasMinimizedDrafts]
  );
  const [editMode, setEditMode] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showVipModal, setShowVipModal] = useState(false);
  const [confirmRemoveAcc, setConfirmRemoveAcc] = useState<{ id: string; email: string } | null>(null);
  const [collapsedAccounts, setCollapsedAccounts] = useState<Record<string, boolean>>({});
  const scrollY = useSharedValue(0);

  const {
    accounts,
    vipEmails,
    foldersByAccount,
    smartPrefs,
    smartCounts,
    isSyncing,
    lastSyncLabel,
    syncError,
    triggerSync,
    toggleSmartMailboxVisible,
    moveSmartMailboxOrder,
    toggleVipSender,
    deleteAccountById,
  } = useMailStore(
    useShallow((s) => ({
      accounts: s.accounts,
      vipEmails: s.vipEmails,
      foldersByAccount: s.foldersByAccount,
      smartPrefs: s.smartPrefs,
      smartCounts: s.smartCounts,
      isSyncing: s.isSyncing,
      lastSyncLabel: s.lastSyncLabel,
      syncError: s.syncError,
      triggerSync: s.triggerSync,
      toggleSmartMailboxVisible: s.toggleSmartMailboxVisible,
      moveSmartMailboxOrder: s.moveSmartMailboxOrder,
      toggleVipSender: s.toggleVipSender,
      deleteAccountById: s.deleteAccountById,
    }))
  );

  const onScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      scrollY.value = ev.contentOffset.y;
    },
  });

  const compactHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [36, 66], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [36, 66], [5, 0], Extrapolation.CLAMP) },
    ],
  }));

  const largeHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 44], [1, 0], Extrapolation.CLAMP),
  }));

  const visibleSmartList = useMemo(() => (editMode ? smartPrefs : smartPrefs.filter((p) => p.visible)), [editMode, smartPrefs]);

  const toggleAccountCollapse = (accountId: string) => {
    void Haptics.selectionAsync();
    setCollapsedAccounts((prev) => ({ ...prev, [accountId]: !prev[accountId] }));
  };

  const confirmRemoveAccount = (accountId: string, email: string) => {
    void Haptics.selectionAsync();
    setConfirmRemoveAcc({ id: accountId, email });
  };

  const topHeaderHeight = metrics.topBarHeight;
  const glassInk = theme.textPrimary;

  return (
    <View style={[styles.root, { backgroundColor: theme.canvasGrouped }]}>
      <LiquidGlassBackdrop
        groupId="mail_boxes"
        style={[styles.root, { backgroundColor: theme.canvasGrouped }]}
      >
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          bounces
          contentContainerStyle={{
            paddingTop: metrics.listPaddingTop,
            paddingHorizontal: metrics.horizontalGutter,
            paddingBottom: metrics.listPaddingBottom,
          }}
          refreshControl={
            <RefreshControl
              refreshing={isSyncing}
              onRefresh={() => void triggerSync()}
              tintColor={theme.accentBlue}
              progressViewOffset={-320}
            />
          }
        >
          {/* Exact iOS 26 Mailboxes Large Title + Subtitle */}
          <Animated.View style={[styles.largeTitleBlock, largeHeaderStyle]}>
            <Text
              style={[
                styles.largeTitle,
                { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
              ]}
            >
              Mailboxes
            </Text>
            <Text
              style={[
                styles.largeSubtitle,
                { color: theme.textSecondary, fontFamily: SF_FONT.medium },
              ]}
            >
              {isSyncing ? 'Checking for Mail...' : lastSyncLabel}
            </Text>
          </Animated.View>

          {syncError ? (
            <View style={[styles.syncErrorBanner, { backgroundColor: 'rgba(255,69,58,0.14)' }]}>
              <Ionicons name="alert-circle" size={15} color={theme.destructiveRed} />
              <Text numberOfLines={2} style={{ flex: 1, fontSize: 12, fontWeight: '600', color: theme.destructiveRed }}>
                {syncError}
              </Text>
            </View>
          ) : null}

          {accounts.length === 0 && (
            <View style={[styles.emptyCard, { backgroundColor: theme.card }]}>
              <SfMailIcon name="tray" size={32} color={theme.accentBlue} />
              <Text
                style={[
                  styles.emptyTitle,
                  { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
                ]}
              >
                Welcome to Mail
              </Text>
              <Text
                style={[
                  styles.emptySub,
                  { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                ]}
              >
                Add an email account to start reading your inbox.
              </Text>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  onAddAccount();
                }}
                style={[styles.emptyCta, { backgroundColor: theme.accentBlue }]}
              >
                <Text style={[styles.emptyCtaText, { fontFamily: SF_FONT.semibold }]}>
                  Add Account
                </Text>
              </Pressable>
            </View>
          )}

          {/* Top Grouped Inset Card */}
          <View style={[styles.groupCard, { backgroundColor: theme.card }]}>
            {visibleSmartList.map((pref, idx) => {
              const meta = SMART_META[pref.id];
              const count = smartCounts[pref.id];
              const isAllInboxes = pref.id === 'all_inboxes';
              const showAccountShortcuts = !editMode && isAllInboxes && accounts.length > 0;
              const isLastSmart = idx === visibleSmartList.length - 1;

              return (
                <View key={pref.id}>
                  <Pressable
                    onPress={() => {
                      if (editMode) {
                        void Haptics.selectionAsync();
                        void toggleSmartMailboxVisible(pref.id);
                      } else {
                        void Haptics.selectionAsync();
                        onSelectMailbox({ kind: 'smart', smartId: pref.id, title: meta.label });
                      }
                    }}
                    style={({ pressed }) => [
                      styles.mailboxRow,
                      pressed && { backgroundColor: theme.cardPressed },
                    ]}
                  >
                    {editMode && (
                      <View
                        style={[
                          styles.editCheck,
                          {
                            borderColor: pref.visible ? theme.accentBlue : theme.textTertiary,
                            backgroundColor: pref.visible ? theme.accentBlue : 'transparent',
                          },
                        ]}
                      >
                        {pref.visible && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                      </View>
                    )}

                    <View style={styles.iconSlot}>
                      <SfMailIcon name={meta.icon} size={22.5} color={meta.tint} />
                    </View>

                    <Text
                      style={[
                        styles.mailboxLabel,
                        { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                      ]}
                    >
                      {meta.label}
                    </Text>

                    {editMode ? (
                      <View style={styles.reorderBtns}>
                        <Pressable
                          onPress={() => {
                            void Haptics.selectionAsync();
                            void moveSmartMailboxOrder(pref.id, 'up');
                          }}
                          style={styles.reorderIcon}
                        >
                          <SfMailIcon name="chevron-up" size={16} color={theme.textSecondary} />
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            void Haptics.selectionAsync();
                            void moveSmartMailboxOrder(pref.id, 'down');
                          }}
                          style={styles.reorderIcon}
                        >
                          <SfMailIcon name="chevron-down" size={16} color={theme.textSecondary} />
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        {pref.id === 'vip' && (
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              void Haptics.selectionAsync();
                              setShowVipModal(true);
                            }}
                            hitSlop={8}
                            style={{ paddingHorizontal: 4 }}
                          >
                            <Ionicons name="information-circle-outline" size={20} color={theme.accentBlue} />
                          </Pressable>
                        )}
                        {count > 0 && (
                          <Text
                            style={[
                              styles.mailboxCount,
                              { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                            ]}
                          >
                            {count}
                          </Text>
                        )}
                        <SfMailIcon name="chevron-forward" size={15.5} color={theme.textTertiary} />
                      </>
                    )}
                  </Pressable>

                  {(!isLastSmart || showAccountShortcuts) && (
                    <View
                      style={[
                        styles.indentedSeparator,
                        {
                          marginLeft: editMode ? 80 : 50,
                          backgroundColor: theme.separator,
                        },
                      ]}
                    />
                  )}

                  {/* Per-Account Quick Inbox Rows (`Shriram Finance`, `Gmail`) */}
                  {showAccountShortcuts &&
                    accounts.map((acc, aIdx) => {
                      const inboxFolder = (foldersByAccount[acc.id] ?? []).find(
                        (f) => f.specialUse === 'inbox' || f.name.toUpperCase() === 'INBOX'
                      );
                      const unread = inboxFolder?.unreadCount ?? 0;
                      const accLabel = getAccountMailboxTitle(acc, accounts);
                      const isLastShortcut = isLastSmart && aIdx === accounts.length - 1;
                      return (
                        <View key={`shortcut_${acc.id}`}>
                          <Pressable
                            onPress={() => {
                              void Haptics.selectionAsync();
                              onSelectMailbox({
                                kind: 'folder',
                                accountId: acc.id,
                                folderFullName: inboxFolder?.fullName ?? 'INBOX',
                                title: 'Inbox',
                              });
                            }}
                            style={({ pressed }) => [
                              styles.mailboxRow,
                              pressed && { backgroundColor: theme.cardPressed },
                            ]}
                          >
                            <View style={styles.iconSlot}>
                              <SfMailIcon name="tray" size={22.5} color={theme.accentBlue} />
                            </View>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.mailboxLabel,
                                { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                              ]}
                            >
                              {accLabel}
                            </Text>
                            {unread > 0 && (
                              <Text
                                style={[
                                  styles.mailboxCount,
                                  { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                                ]}
                              >
                                {unread}
                              </Text>
                            )}
                            <SfMailIcon name="chevron-forward" size={15.5} color={theme.textTertiary} />
                          </Pressable>
                          {!isLastShortcut && (
                            <View
                              style={[
                                styles.indentedSeparator,
                                { marginLeft: 50, backgroundColor: theme.separator },
                              ]}
                            />
                          )}
                        </View>
                      );
                    })}
                </View>
              );
            })}
          </View>

          {/* Per-Account Collapsible Folder Trees with Distinct Account Labels */}
          {accounts.map((acc) => {
            const folders = foldersByAccount[acc.id] ?? [];
            const collapsed = Boolean(collapsedAccounts[acc.id]);
            const accLabel = getAccountMailboxTitle(acc, accounts);

            return (
              <View key={acc.id} style={styles.accountSection}>
                <Pressable
                  onPress={() => toggleAccountCollapse(acc.id)}
                  style={styles.accountHeaderRow}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.accountTitle,
                      { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
                    ]}
                  >
                    {accLabel}
                  </Text>

                  <View style={styles.accountHeaderRight}>
                    {editMode && (
                      <Pressable
                        onPress={() => confirmRemoveAccount(acc.id, acc.email)}
                        style={{ paddingHorizontal: 8 }}
                      >
                        <SfMailIcon name="trash" size={17} color={theme.destructiveRed} />
                      </Pressable>
                    )}
                    <SfMailIcon
                      name={collapsed ? 'chevron-forward' : 'chevron-down'}
                      size={15}
                      color={theme.accentBlue}
                    />
                  </View>
                </Pressable>

                {!collapsed && (
                  <View style={[styles.groupCard, { backgroundColor: theme.card }]}>
                    {folders.length === 0 ? (
                      <View style={styles.mailboxRow}>
                        <Text
                          style={[
                            styles.mailboxCount,
                            { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                          ]}
                        >
                          Syncing folders...
                        </Text>
                      </View>
                    ) : (
                      folders.map((folder, fIdx) => {
                        const displayTitle = cleanFolderDisplayName(folder);
                        const isLast = fIdx === folders.length - 1;
                        return (
                          <View key={folder.id}>
                            <Pressable
                              onPress={() => {
                                void Haptics.selectionAsync();
                                onSelectMailbox({
                                  kind: 'folder',
                                  accountId: acc.id,
                                  folderFullName: folder.fullName,
                                  title: displayTitle,
                                });
                              }}
                              style={({ pressed }) => [
                                styles.mailboxRow,
                                pressed && { backgroundColor: theme.cardPressed },
                              ]}
                            >
                              <View style={styles.iconSlot}>
                                <SfMailIcon
                                  name={accurateFolderIcon(folder)}
                                  size={22.5}
                                  color={theme.accentBlue}
                                />
                              </View>
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.mailboxLabel,
                                  { color: theme.textPrimary, fontFamily: SF_FONT.regular },
                                ]}
                              >
                                {displayTitle}
                              </Text>
                              {folder.unreadCount > 0 && (
                                <Text
                                  style={[
                                    styles.mailboxCount,
                                    { color: theme.textSecondary, fontFamily: SF_FONT.regular },
                                  ]}
                                >
                                  {folder.unreadCount}
                                </Text>
                              )}
                              <SfMailIcon name="chevron-forward" size={15.5} color={theme.textTertiary} />
                            </Pressable>
                            {!isLast && (
                              <View
                                style={[
                                  styles.indentedSeparator,
                                  { marginLeft: 50, backgroundColor: theme.separator },
                                ]}
                              />
                            )}
                          </View>
                        );
                      })
                    )}
                  </View>
                )}
              </View>
            );
          })}

          {editMode && (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onAddAccount();
              }}
              style={({ pressed }) => [
                styles.addAccountBtn,
                { backgroundColor: pressed ? theme.cardPressed : theme.card },
              ]}
            >
              <Ionicons name="add-circle-outline" size={20} color={theme.accentBlue} />
              <Text
                style={[
                  styles.addAccountText,
                  { color: theme.accentBlue, fontFamily: SF_FONT.semibold },
                ]}
              >
                Add Account
              </Text>
            </Pressable>
          )}
          {!editMode && onCheckUpdates && (
            <View style={styles.updateFooterWrap}>
              <Pressable
                disabled={checkingUpdate}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onCheckUpdates();
                }}
                style={({ pressed }) => [
                  styles.updateFooterPill,
                  {
                    backgroundColor: pressed ? theme.cardPressed : theme.card,
                    borderColor: updateAvailableVersion
                      ? theme.accentBlue
                      : theme.separator,
                  },
                ]}
              >
                <Ionicons
                  name={
                    checkingUpdate
                      ? 'sync-outline'
                      : updateAvailableVersion
                        ? 'arrow-down-circle'
                        : 'sparkles-outline'
                  }
                  size={16}
                  color={theme.accentBlue}
                />
                <Text
                  style={[
                    styles.updateFooterText,
                    { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                  ]}
                >
                  {checkingUpdate
                    ? 'Checking for Updates...'
                    : updateAvailableVersion
                      ? `Update to v${updateAvailableVersion}`
                      : 'Check for Updates'}
                </Text>
              </Pressable>
              <Text style={[styles.updateFooterSub, { color: theme.textTertiary }]}>
                My Mail v{appVersion}
              </Text>
            </View>
          )}
        </Animated.ScrollView>
      </LiquidGlassBackdrop>

      <ProgressiveEdgeScrim theme={theme} edge="top" height={metrics.topEdgeBlurHeight} surfaceColor={theme.canvasGrouped} groupId="mail_boxes" />
      <ProgressiveEdgeScrim theme={theme} edge="bottom" height={metrics.bottomEdgeBlurHeight} surfaceColor={theme.canvasGrouped} groupId="mail_boxes" />

      {/* Strictly Centered Compact Title + Right Glass Controls */}
      <View
        pointerEvents="box-none"
        style={[styles.floatingTopBar, { paddingTop: insets.top + 6 }]}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.compactCenterAbs, { top: insets.top + 6 }, compactHeaderStyle]}
        >
          <Text
            style={[
              styles.compactTitleText,
              { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
            ]}
          >
            Mailboxes
          </Text>
          <Text
            style={[
              styles.compactSubText,
              { color: theme.textSecondary, fontFamily: SF_FONT.medium },
            ]}
          >
            {isSyncing ? 'Checking for Mail...' : lastSyncLabel}
          </Text>
        </Animated.View>

        <View style={{ width: 40 }} />

        <View style={styles.topRightGroup}>
          {editMode ? (
            <AppleGlassCapsule
              theme={theme}
              groupId="mail_boxes"
              borderRadius={20}
              active
              interactive
              onPress={() => setEditMode(false)}
              style={{ height: 40, paddingHorizontal: 18 }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={[styles.editBtnText, { color: '#FFFFFF', fontFamily: SF_FONT.semibold }]}>
                Done
              </Text>
            </AppleGlassCapsule>
          ) : (
            <AppleGlassCapsule
              theme={theme}
              groupId="mail_boxes"
              borderRadius={20}
              interactive
              onPress={() => setEditMode(true)}
              style={{ height: 40, paddingHorizontal: 18, minWidth: 68 }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={[styles.editBtnText, { color: glassInk, fontFamily: SF_FONT.semibold }]}>
                Edit
              </Text>
            </AppleGlassCapsule>
          )}

          <View style={{ width: 40, height: 40 }} />
        </View>
      </View>

      {/* Bottom-Right Floating Compose Liquid Glass Circle */}
      <View
        pointerEvents="box-none"
        style={[styles.floatingBottomRight, { bottom: metrics.dockBottomOffset }]}
      >
        <AppleGlassCircleButton
          theme={theme}
          groupId="mail_boxes"
          size={46}
          onPress={onComposePress}
        >
          <SfMailIcon name="compose" size={22.5} color={glassInk} />
        </AppleGlassCircleButton>
      </View>

      <IosGlassPopover
        visible={confirmRemoveAcc !== null}
        theme={theme}
        groupId="mail_boxes"
        title="Remove Account?"
        subtitle={`Remove ${confirmRemoveAcc?.email ?? ''} and its offline cache from My Mail?`}
        centered
        pillLayout
        onClose={() => setConfirmRemoveAcc(null)}
        items={[
          { id: 'cancel', label: 'Cancel', onPress: () => {} },
          {
            id: 'remove',
            label: 'Remove',
            destructive: true,
            onPress: () => {
              if (confirmRemoveAcc) void deleteAccountById(confirmRemoveAcc.id);
            },
          },
        ]}
      />

      <VipListModal
        visible={showVipModal}
        vipEmails={vipEmails}
        theme={theme}
        onToggleVip={toggleVipSender}
        onOpenSettings={() => onOpenSettings('notifications')}
        onClose={() => setShowVipModal(false)}
      />

      {/* Exact iOS 27 In-Place Liquid Morph Menu anchored at Top-Right `•••` */}
      <LiquidMorphMenu
        open={showMoreMenu}
        onToggle={setShowMoreMenu}
        theme={theme}
        groupId="mail_boxes"
        topOffset={metrics.topBarPaddingTop}
        rightOffset={14}
        expandedWidth={metrics.morphMenuCompactWidth}
        items={[
          {
            id: 'add_account',
            label: 'Add Account',
            icon: 'person-add-outline',
            onPress: onAddAccount,
          },
          {
            id: 'appearance',
            label: theme.mode === 'dark' ? 'Light Mode' : 'Dark Mode',
            icon: theme.mode === 'dark' ? 'sunny-outline' : 'moon-outline',
            onPress: onToggleTheme,
          },
          {
            id: 'settings',
            label: 'Mail Settings',
            icon: 'settings-outline',
            onPress: () => onOpenSettings('root'),
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  largeTitleBlock: { marginBottom: 14 },
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6 },
  largeSubtitle: { fontSize: 12.5, fontWeight: '500', marginTop: 1 },
  floatingTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compactCenterAbs: {
    position: 'absolute',
    left: 62,
    right: 142,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitleText: { fontSize: 16.5, fontWeight: '600', letterSpacing: -0.2 },
  compactSubText: { fontSize: 11, fontWeight: '500' },
  topRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doneBluePill: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnText: { fontSize: 15, fontWeight: '600' },
  emptyCard: {
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    marginBottom: 18,
    gap: 6,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 4 },
  emptySub: { fontSize: 14, textAlign: 'center' },
  emptyCta: {
    marginTop: 10,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  emptyCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  groupCard: { borderRadius: 20, overflow: 'hidden' },
  mailboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 46,
    gap: 12,
  },
  iconSlot: { width: 27, alignItems: 'center', justifyContent: 'center' },
  indentedSeparator: { height: StyleSheet.hairlineWidth },
  editCheck: {
    width: 21,
    height: 21,
    borderRadius: 10.5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mailboxLabel: { flex: 1, fontSize: 16.5, fontWeight: '400' },
  mailboxCount: { fontSize: 15.5, fontWeight: '400', marginRight: 2 },
  reorderBtns: { flexDirection: 'row', gap: 4 },
  reorderIcon: { padding: 4 },
  accountSection: { marginTop: 24 },
  accountHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 6,
  },
  accountHeaderRight: { flexDirection: 'row', alignItems: 'center' },
  accountTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2, flex: 1 },
  addAccountBtn: {
    marginTop: 18,
    borderRadius: 20,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addAccountText: { fontSize: 15.5, fontWeight: '600' },
  syncErrorBanner: {
    marginBottom: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  updateFooterWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 26,
    marginBottom: 8,
    gap: 6,
  },
  updateFooterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  updateFooterText: { fontSize: 14, fontWeight: '600' },
  updateFooterSub: { fontSize: 11.5 },
  floatingBottomRight: { position: 'absolute', right: 16 },
});




