import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppleGlassCapsule, AppleGlassCircleButton } from './AppleMailGlass';
import { IosCardSheet } from './IosCardSheet';
import { IosSwitch } from './IosSwitch';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';

export interface InboxFilterState {
  unread: boolean;
  flagged: boolean;
  toMe: boolean;
  ccMe: boolean;
  attachmentsOnly: boolean;
  vipOnly: boolean;
  todayOnly: boolean;
}

export const DEFAULT_INBOX_FILTERS: InboxFilterState = {
  unread: false,
  flagged: false,
  toMe: false,
  ccMe: false,
  attachmentsOnly: false,
  vipOnly: false,
  todayOnly: false,
};

export function summarizeActiveFilters(f: InboxFilterState): string {
  const parts: string[] = [];
  if (f.unread) parts.push('Unread');
  if (f.flagged) parts.push('Flagged');
  if (f.toMe) parts.push('To: Me');
  if (f.ccMe) parts.push('Cc: Me');
  if (f.attachmentsOnly) parts.push('Attachments');
  if (f.vipOnly) parts.push('VIP');
  if (f.todayOnly) parts.push('Today');
  return parts.join(', ');
}

interface Props {
  visible: boolean;
  filters: InboxFilterState;
  theme: MailThemeTokens;
  onChange: (next: InboxFilterState) => void;
  onClose: () => void;
}

export const FiltersSheetModal: React.FC<Props> = ({
  visible,
  filters,
  theme,
  onChange,
  onClose,
}) => {
  const toggle = (key: keyof InboxFilterState) => {
    void Haptics.selectionAsync();
    onChange({ ...filters, [key]: !filters[key] });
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
          {summarizeActiveFilters(filters).length > 0 ? (
            <AppleGlassCapsule
              theme={theme}
              useNativeBackdrop={false}
              borderRadius={18}
              interactive
              onPress={() => onChange({ ...DEFAULT_INBOX_FILTERS })}
              style={{ height: 36, paddingHorizontal: 14 }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 14.5, fontWeight: '600', color: theme.accentBlue, fontFamily: SF_FONT.semibold }}>
                Clear
              </Text>
            </AppleGlassCapsule>
          ) : (
            <View style={{ width: 58 }} />
          )}
          <Text style={[styles.title, { color: theme.textPrimary }]}>Filters</Text>
          <AppleGlassCircleButton
            theme={theme}
            useNativeBackdrop={false}
            size={36}
            active
            onPress={onClose}
          >
            <Ionicons name="checkmark" size={20} color="#FFFFFF" />
          </AppleGlassCircleButton>
        </View>

        <ScrollView overScrollMode="never" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={[styles.secLabel, { color: theme.textSecondary }]}>Include</Text>
          <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
            <CheckRow
              theme={theme}
              icon="mail-unread-outline"
              iconColor={theme.accentBlue}
              label="Unread"
              checked={filters.unread}
              onPress={() => toggle('unread')}
            />
            <View style={[styles.sep, { backgroundColor: theme.separator }]} />
            <CheckRow
              theme={theme}
              icon="flag"
              iconColor={theme.flagOrange}
              label="Flagged"
              checked={filters.flagged}
              onPress={() => toggle('flagged')}
            />
          </View>

          <Text style={[styles.secLabel, { color: theme.textSecondary }]}>Addressed</Text>
          <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
            <CheckRow
              theme={theme}
              icon="at-outline"
              iconColor={theme.textSecondary}
              label="To: Me"
              checked={filters.toMe}
              onPress={() => toggle('toMe')}
            />
            <View style={[styles.sep, { backgroundColor: theme.separator }]} />
            <CheckRow
              theme={theme}
              icon="people-outline"
              iconColor={theme.textSecondary}
              label="Cc: Me"
              checked={filters.ccMe}
              onPress={() => toggle('ccMe')}
            />
          </View>

          <View style={[styles.card, { backgroundColor: theme.sheetCard, marginTop: 22 }]}>
            <ToggleRow
              theme={theme}
              icon="attach-outline"
              iconColor={theme.accentBlue}
              label="Only Mail with Attachments"
              value={filters.attachmentsOnly}
              onValueChange={() => toggle('attachmentsOnly')}
            />
            <View style={[styles.sep, { backgroundColor: theme.separator }]} />
            <ToggleRow
              theme={theme}
              icon="star"
              iconColor={theme.accentBlue}
              label="Only from VIP"
              value={filters.vipOnly}
              onValueChange={() => toggle('vipOnly')}
            />
            <View style={[styles.sep, { backgroundColor: theme.separator }]} />
            <ToggleRow
              theme={theme}
              icon="calendar-outline"
              iconColor={theme.textSecondary}
              label="Only Mail Sent Today"
              value={filters.todayOnly}
              onValueChange={() => toggle('todayOnly')}
            />
          </View>
        </ScrollView>
      </View>
    </IosCardSheet>
  );
};

const CheckRow: React.FC<{
  theme: MailThemeTokens;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  checked: boolean;
  onPress: () => void;
}> = ({ theme, icon, iconColor, label, checked, onPress }) => (
  <Pressable
    onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.sheetCardPressed }]}
  >
    <View style={styles.iconBox}>
      <Ionicons name={icon} size={19} color={iconColor} />
    </View>
    <Text style={[styles.rowText, { color: theme.textPrimary }]}>{label}</Text>
    {checked && <Ionicons name="checkmark" size={20} color={theme.accentBlue} />}
  </Pressable>
);

const ToggleRow: React.FC<{
  theme: MailThemeTokens;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  value: boolean;
  onValueChange: () => void;
}> = ({ theme, icon, iconColor, label, value, onValueChange }) => (
  <View style={styles.row}>
    <View style={styles.iconBox}>
      <Ionicons name={icon} size={19} color={iconColor} />
    </View>
    <Text style={[styles.rowText, { color: theme.textPrimary }]}>{label}</Text>
    <IosSwitch
      value={value}
      onValueChange={onValueChange}
      theme={theme}
    />
  </View>
);

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 17, fontWeight: '600', fontFamily: SF_FONT.semibold },
  doneCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: 16, paddingBottom: 36 },
  secLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 8,
    marginLeft: 12,
  },
  card: { borderRadius: 16, overflow: 'hidden' },
  row: {
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: { width: 22, alignItems: 'center' },
  rowText: { flex: 1, fontSize: 16 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 48 },
});


