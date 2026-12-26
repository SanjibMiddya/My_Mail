import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppleGlassCapsule } from './AppleMailGlass';
import { IosCardSheet } from './IosCardSheet';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

interface Props {
  visible: boolean;
  vipEmails: string[];
  theme: MailThemeTokens;
  onToggleVip: (email: string, name: string) => Promise<boolean>;
  onOpenSettings: () => void;
  onClose: () => void;
}

export const VipListModal: React.FC<Props> = ({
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
        <View style={styles.header}>
          <AppleGlassCapsule
            theme={theme}
            useNativeBackdrop={false}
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

          <Text style={[styles.title, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
            VIP List
          </Text>

          <AppleGlassCapsule
            theme={theme}
            useNativeBackdrop={false}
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

        <ScrollView overScrollMode="never" contentContainerStyle={styles.body}>
          {vipEmails.length === 0 && !adding ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>VIP</Text>
              <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                Quickly access mail from important people in your VIP Mailbox.
              </Text>
              <Pressable onPress={() => setAdding(true)} style={{ marginTop: 12 }}>
                <Text style={[styles.linkText, { color: theme.accentBlue }]}>Add VIP</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {vipEmails.map((em) => (
                  <View key={em}>
                    <View style={styles.row}>
                      <Text numberOfLines={1} style={[styles.rowText, { color: theme.textPrimary }]}>
                        {em}
                      </Text>
                      {editMode ? (
                        <Pressable
                          onPress={() => {
                            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            void onToggleVip(em, em);
                          }}
                          style={[styles.deletePill, { backgroundColor: theme.destructiveRed }]}
                        >
                          <Text style={styles.deleteText}>Delete</Text>
                        </Pressable>
                      ) : (
                        <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} />
                      )}
                    </View>
                    <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                  </View>
                ))}

                {adding ? (
                  <View style={styles.addRow}>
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
                  </View>
                ) : (
                  <Pressable onPress={() => setAdding(true)} style={styles.row}>
                    <Text style={[styles.linkText, { color: theme.accentBlue }]}>Add VIP</Text>
                  </Pressable>
                )}
              </View>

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
      </View>
    </IosCardSheet>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pillBtn: {
    height: 34,
    paddingHorizontal: 15,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 15, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600' },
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
  deleteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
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


