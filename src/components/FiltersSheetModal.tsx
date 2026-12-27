import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SfMailIcon, type SfMailIconName } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from './AppleMailGlass';
import { ProgressiveEdgeScrim } from './ProgressiveEdgeScrim';
import { IosCardSheet } from './IosCardSheet';
import { IosSwitch } from './IosSwitch';
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated';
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

const FiltersSheetModalInner: React.FC<Props> = ({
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
        <LiquidGlassBackdrop
          groupId="mail_filters"
          style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
        >
        <ScrollView overScrollMode="never" contentContainerStyle={[styles.body, { paddingTop: 64 }]} showsVerticalScrollIndicator={false}>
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
        </LiquidGlassBackdrop>
        <ProgressiveEdgeScrim theme={theme} edge="top" height={68} surfaceColor={theme.sheetGrouped} groupId="mail_filters" />
        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={48} surfaceColor={theme.sheetGrouped} groupId="mail_filters" />
        <View pointerEvents="box-none" style={styles.header}>
          {summarizeActiveFilters(filters).length > 0 ? (
            <AppleGlassCapsule
              theme={theme}
              groupId="mail_filters"
              borderRadius={18}
              interactive
              onPress={() => onChange({ ...DEFAULT_INBOX_FILTERS })}
              style={{ height: 36, paddingHorizontal: 14 }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 14.5, fontWeight: '600', color: theme.accentBlue, fontFamily: SF_FONT.semibold, includeFontPadding: false }}>
                Clear
              </Text>
            </AppleGlassCapsule>
          ) : (
            <View style={{ width: 58 }} />
          )}
          <View pointerEvents="none" style={styles.titleAbs}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Filters</Text>
          </View>
          <AppleGlassCircleButton
            theme={theme}
            groupId="mail_filters"
            size={36}
            active
            onPress={onClose}
          >
            <SfMailIcon name="checkmark" size={20} color="#FFFFFF" />
          </AppleGlassCircleButton>
        </View>
      </View>
    </IosCardSheet>
  );
};

const CheckRow: React.FC<{
  theme: MailThemeTokens;
  icon: SfMailIconName;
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
      <SfMailIcon name={icon} size={19} color={iconColor} />
    </View>
    <Text style={[styles.rowText, { color: theme.textPrimary }]}>{label}</Text>
    {checked && (
      <Animated.View entering={ZoomIn.springify().damping(18).stiffness(380)} exiting={ZoomOut.duration(120)}>
        <SfMailIcon name="checkmark" size={20} color={theme.accentBlue} />
      </Animated.View>
    )}
  </Pressable>
);

const ToggleRow: React.FC<{
  theme: MailThemeTokens;
  icon: SfMailIconName;
  iconColor: string;
  label: string;
  value: boolean;
  onValueChange: () => void;
}> = ({ theme, icon, iconColor, label, value, onValueChange }) => (
  <View style={styles.row}>
    <View style={styles.iconBox}>
      <SfMailIcon name={icon} size={19} color={iconColor} />
    </View>
    <Text style={[styles.rowText, { color: theme.textPrimary }]}>{label}</Text>
    <IosSwitch
      value={value}
      onValueChange={onValueChange}
      theme={theme}
    />
  </View>
);

export const FiltersSheetModal = React.memo(FiltersSheetModalInner);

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
    left: 82,
    right: 82,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '600', fontFamily: SF_FONT.semibold, includeFontPadding: false },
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
    includeFontPadding: false,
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



