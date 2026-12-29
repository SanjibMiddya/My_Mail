import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MailThemeTokens } from '../../theme/tokens';
import { GlassButton } from './GlassButton';
import { GlassCard } from './GlassCard';
import { GlassDialog } from './GlassDialog';
import { GlassDropdownMenu } from './GlassDropdownMenu';
import { GlassMenu, type GlassMenuEntry } from './GlassMenu';
import { GlassPopover } from './GlassPopover';
import { GlassSelect, type GlassSelectOption } from './GlassSelect';
import { GlassSlideToConfirm } from './GlassSlideToConfirm';
import { toast } from './GlassToast';

export interface Phase4OverlaysLabProps {
  theme: MailThemeTokens;
  groupId?: string;
}

const FOLDER_OPTIONS: readonly GlassSelectOption[] = [
  { value: 'primary', label: 'Primary Inbox', group: 'Smart Mailboxes' },
  { value: 'vip', label: 'VIP Priority', group: 'Smart Mailboxes' },
  { value: 'green_finance', label: 'Shriram Green Finance', group: 'Work Folders' },
  { value: 'ev_dealers', label: 'EV Dealers & DOs', group: 'Work Folders' },
  { value: 'travel', label: 'Kashmir & Ladakh 2027', group: 'Personal' },
];

export const Phase4OverlaysLab: React.FC<Phase4OverlaysLabProps> = ({
  theme,
  groupId = 'mail_settings',
}) => {
  const isDark = theme.mode === 'dark';
  const [dialogOpen, setDialogOpen] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<string | null>('primary');
  const [pinned, setPinned] = useState(true);
  const [muteThread, setMuteThread] = useState(false);

  const menuEntries = useMemo<readonly GlassMenuEntry[]>(
    () => [
      { type: 'label', key: 'hdr', label: 'MESSAGE OPTIONS' },
      {
        type: 'checkbox',
        key: 'pin',
        label: 'Pin to Top',
        checked: pinned,
        onToggle: (v) => {
          setPinned(v);
          toast.info(v ? 'Conversation pinned' : 'Conversation unpinned');
        },
      },
      {
        type: 'checkbox',
        key: 'mute',
        label: 'Mute Notifications',
        checked: muteThread,
        onToggle: (v) => {
          setMuteThread(v);
          toast(v ? 'Thread muted' : 'Alerts restored');
        },
      },
      { type: 'separator', key: 's1' },
      {
        type: 'submenu',
        key: 'move',
        label: 'Move to Folder',
        items: [
          { key: 'arch', label: 'Archive', onSelect: () => toast.success('Moved to Archive') },
          { key: 'vip', label: 'VIP Priority', onSelect: () => toast.success('Moved to VIP') },
        ],
      },
      { type: 'separator', key: 's2' },
      {
        type: 'item',
        key: 'del',
        label: 'Delete Conversation',
        destructive: true,
        onSelect: () => setAlertOpen(true),
      },
    ],
    [muteThread, pinned]
  );

  return (
    <View style={styles.root}>
      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
        OVERLAYS, MENUS, TOASTS & SLIDE LAB (PHASE 4)
      </Text>

      <GlassCard
        surface="hybrid"
        groupId={groupId}
        isDark={isDark}
        borderRadius={24}
        contentStyle={styles.cardPad}
      >
        {/* 1. GlassSlideToConfirm */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary }]}>
          SLIDE TO CONFIRM (REFRACTIVE LENS THUMB)
        </Text>
        <GlassSlideToConfirm
          pendingLabel="Archiving…"
          successLabel="Archived All"
          resetAfter={2200}
          groupId={groupId}
          isDark={isDark}
          onConfirm={() => new Promise((r) => setTimeout(r, 850))}
        >
          Slide to Archive Inbox
        </GlassSlideToConfirm>

        {/* 2. Stacked GlassToaster Triggers */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          STACKED GLASS TOASTS (+ PAGE GATHER RIPPLE)
        </Text>
        <View style={styles.rowWrap}>
          <GlassButton
            size="sm"
            material="tinted"
            tintColor="#10B981"
            groupId={groupId}
            isDark={isDark}
            onPress={() =>
              toast.success('Mail Sent', {
                description: 'Delivered to Howrah Branch Ops',
              })
            }
          >
            Success
          </GlassButton>
          <GlassButton
            size="sm"
            material="clear"
            groupId={groupId}
            isDark={isDark}
            onPress={() =>
              toast('Thread Archived', {
                description: 'Tap Undo to restore to Inbox',
                action: {
                  label: 'Undo',
                  onAction: () => toast.info('Restored to Inbox'),
                },
              })
            }
          >
            Undo Toast
          </GlassButton>
          <GlassButton
            size="sm"
            material="clear"
            groupId={groupId}
            isDark={isDark}
            onPress={() => {
              void toast.promise(new Promise((r) => setTimeout(r, 1100)), {
                loading: 'Syncing Gmail IMAP…',
                success: 'Inbox Up to Date',
                error: 'Sync Failed',
              });
            }}
          >
            Promise
          </GlassButton>
        </View>

        {/* 3. GlassSelect (Grouped & Searchable) */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS SELECT (GROUPED + SEARCH)
        </Text>
        <GlassSelect
          options={FOLDER_OPTIONS}
          value={selectedFolder}
          onValueChange={(v) => {
            setSelectedFolder(v);
            toast.info(`Switched mailbox: ${v}`);
          }}
          searchPlaceholder="Search mailboxes…"
          groupId={groupId}
          isDark={isDark}
        />

        {/* 4. Popover, Menu, Dropdown & Dialogs */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          POPOVER, MENU, DROPDOWN & DIALOGS
        </Text>
        <View style={styles.rowWrap}>
          <GlassPopover
            title="Snooze Message"
            description="Choose when this email should return to top of Inbox."
            groupId={groupId}
            isDark={isDark}
            trigger={({ onPress }) => (
              <GlassButton size="sm" groupId={groupId} isDark={isDark} onPress={onPress}>
                Popover
              </GlassButton>
            )}
          >
            {({ close }) => (
              <View style={{ gap: 6 }}>
                {['In 1 Hour', 'Tomorrow · 9:00 AM', 'Next Monday'].map((opt) => (
                  <Pressable
                    key={opt}
                    onPress={() => {
                      toast.success('Snoozed', { description: opt });
                      close();
                    }}
                    style={[
                      styles.popChoice,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.08)'
                          : 'rgba(0,0,0,0.05)',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '600', color: theme.textPrimary }}>
                      {opt}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </GlassPopover>

          <GlassMenu
            entries={menuEntries}
            groupId={groupId}
            isDark={isDark}
            trigger={({ onPress }) => (
              <GlassButton size="sm" groupId={groupId} isDark={isDark} onPress={onPress}>
                Glass Menu
              </GlassButton>
            )}
          />

          <GlassDropdownMenu
            label="Dropdown"
            groupId={groupId}
            isDark={isDark}
            items={[
              { key: 'read', label: 'Mark as Read', onSelect: () => toast.info('Marked as Read') },
              { key: 'star', label: 'Add VIP Star', onSelect: () => toast.success('Starred') },
              {
                key: 'trash',
                label: 'Move to Trash',
                destructive: true,
                separatorBefore: true,
                onSelect: () => toast.error('Moved to Trash'),
              },
            ]}
          />

          <GlassButton
            size="sm"
            material="tinted"
            tintColor="#2563EB"
            groupId={groupId}
            isDark={isDark}
            onPress={() => setDialogOpen(true)}
          >
            Dialog
          </GlassButton>
        </View>
      </GlassCard>

      {/* Standard GlassDialog */}
      <GlassDialog
        visible={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Liquid Glass Dialog"
        description="Frosted iOS 27 modal sheet with Apple HIG capsule buttons and optical backdrop refraction."
        groupId={groupId}
        isDark={isDark}
        actions={[
          { label: 'Cancel', variant: 'default' },
          {
            label: 'Confirm',
            variant: 'primary',
            onPress: () => toast.success('Dialog Confirmed'),
          },
        ]}
      />

      {/* Alert Destructive GlassDialog */}
      <GlassDialog
        visible={alertOpen}
        onClose={() => setAlertOpen(false)}
        alert
        title="Delete Conversation?"
        description="This action permanently deletes all messages in the selected thread."
        groupId={groupId}
        isDark={isDark}
        actions={[
          { label: 'Cancel', variant: 'default' },
          {
            label: 'Delete',
            variant: 'destructive',
            onPress: () => toast.error('Conversation deleted'),
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    marginTop: 18,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.45,
    marginLeft: 14,
    marginBottom: 8,
  },
  cardPad: {
    padding: 15,
  },
  miniLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 8,
    marginLeft: 2,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  popChoice: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
});

export default Phase4OverlaysLab;
