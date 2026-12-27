import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SfMailIcon } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule } from './AppleMailGlass';
import { ProgressiveEdgeScrim } from './ProgressiveEdgeScrim';
import { IosCardSheet } from './IosCardSheet';
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

interface Props {
  visible: boolean;
  vipEmails: string[];
  theme: MailThemeTokens;
  onToggleVip: (email: string, name: string) => Promise<boolean>;
  onOpenSettings: () => void;
  onClose: () => void;
}

const VipListModalInner: React.FC<Props> = ({
  visible,
  vipEmails,
  theme,
  onToggleVip,
  onOpenSettings,
  onClose,
}) => {
  const [editMode, setEditMode] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newEmail, setNewEmail] = useState('');

  const handleAdd = async () => {
    const clean = newEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return;
    void Haptics.selectionAsync();
    await onToggleVip(clean, clean.split('@')[0] || clean);
    setNewEmail('');
    setAdding(false);
  };

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetGrouped}
      useModalLayer
      onDismiss={onClose}
    >
      <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
        <LiquidGlassBackdrop
          groupId="mail_vip"
          style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
        >
        <ScrollView overScrollMode="never" contentContainerStyle={[styles.body, { paddingTop: 68, paddingBottom: 44 }]}>
          {vipEmails.length === 0 && !adding ? (
            <Animated.View entering={FadeIn.duration(180)} style={styles.emptyWrap}>
              <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>VIP</Text>
              <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                Quickly access mail from important people in your VIP Mailbox.
              </Text>
              <Pressable onPress={() => setAdding(true)} style={{ marginTop: 12 }}>
                <Text style={[styles.linkText, { color: theme.accentBlue }]}>Add VIP</Text>
              </Pressable>
            </Animated.View>
          ) : (
            <>
              <Animated.View layout={LinearTransition.springify().damping(24).stiffness(300)} style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {vipEmails.map((em) => (
                  <View key={em}>
                    <View style={styles.row}>
                      <Text numberOfLines={1} style={[styles.rowText, { color: theme.textPrimary }]}>
                        {em}
                      </Text>
                      {editMode ? (
                        <Animated.View entering={ZoomIn.springify().damping(20).stiffness(360)}>
                        <Pressable
                          onPress={() => {
                            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            void onToggleVip(em, em);
                          }}
                          style={[styles.deletePill, { backgroundColor: theme.destructiveRed }]}
                        >
                          <Text style={styles.deleteText}>Delete</Text>
                        </Pressable>
                        </Animated.View>
                      ) : (
                        <SfMailIcon name="chevron-forward" size={16} color={theme.textTertiary} />
                      )}
                    </View>
                    <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                  </View>
                ))}

                {adding ? (
                  <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={styles.addRow}>
                    <TextInput
                      value={newEmail}
                      onChangeText={setNewEmail}
                      placeholder="name@example.com"
                      placeholderTextColor={theme.textTertiary}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoFocus
                      onSubmitEditing={() => void handleAdd()}
                      style={[styles.addInput, { color: theme.textPrimary }]}
                    />
                    <Pressable onPress={() => void handleAdd()}>
                      <Text style={[styles.linkText, { color: theme.accentBlue }]}>Add</Text>
                    </Pressable>
                  </Animated.View>
                ) : (
                  <Pressable onPress={() => setAdding(true)} style={styles.row}>
                    <Text style={[styles.linkText, { color: theme.accentBlue }]}>Add VIP</Text>
                  </Pressable>
                )}
              </Animated.View>

              <Pressable
                onPress={() => {
                  onClose();
                  onOpenSettings();
                }}
                style={[styles.alertsCard, { backgroundColor: theme.sheetCard }]}
              >
                <Text style={[styles.linkText, { color: theme.accentBlue }]}>VIP Alerts</Text>
              </Pressable>
              <Text style={[styles.footerHint, { color: theme.textSecondary }]}>
                Set custom alerts for new VIP mail in Notifications Settings.
              </Text>
            </>
          )}
        </ScrollView>
        </LiquidGlassBackdrop>
        <ProgressiveEdgeScrim theme={theme} edge="top" height={68} surfaceColor={theme.sheetGrouped} groupId="mail_vip" />
        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={48} surfaceColor={theme.sheetGrouped} groupId="mail_vip" />
        <View pointerEvents="box-none" style={styles.header}>
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_vip"
            borderRadius={18}
            interactive
            onPress={() => setEditMode((v) => !v)}
            style={{ height: 36, paddingHorizontal: 15 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[styles.pillText, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
              {editMode ? 'Cancel' : 'Edit'}
            </Text>
          </AppleGlassCapsule>

          <View pointerEvents="none" style={styles.titleAbs}>
            <Text style={[styles.title, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
              VIP List
            </Text>
          </View>

          <AppleGlassCapsule
            theme={theme}
            groupId="mail_vip"
            borderRadius={18}
            active
            interactive
            onPress={() => {
              setEditMode(false);
              onClose();
            }}
            style={{ height: 36, paddingHorizontal: 15 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[styles.pillText, { color: '#FFFFFF', fontFamily: SF_FONT.semibold }]}>
              Done
            </Text>
          </AppleGlassCapsule>
        </View>
      </View>
    </IosCardSheet>
  );
};

export const VipListModal = React.memo(VipListModalInner);

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    position: 'absolute',
    top: 4,
    left: 0,
    right: 0,
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 30,
  },
  titleAbs: {
    position: 'absolute',
    left: 88,
    right: 88,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtn: {
    height: 34,
    paddingHorizontal: 15,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 15, fontWeight: '600', includeFontPadding: false },
  title: { fontSize: 17, fontWeight: '600', includeFontPadding: false },
  body: { paddingHorizontal: 16, paddingTop: 14 },
  emptyWrap: {
    paddingTop: 120,
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 6,
  },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  emptySub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  card: { borderRadius: 16, overflow: 'hidden' },
  row: {
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowText: { fontSize: 16, flex: 1 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  deletePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  deleteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', includeFontPadding: false },
  addRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  addInput: { flex: 1, fontSize: 15.5 },
  linkText: { fontSize: 16, fontWeight: '500' },
  alertsCard: {
    marginTop: 22,
    borderRadius: 16,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerHint: {
    fontSize: 12.5,
    marginTop: 8,
    marginLeft: 12,
    lineHeight: 17,
  },
});



