export type SwipeActionType = 'toggle_seen' | 'flag' | 'archive' | 'trash' | 'snooze';
export type ThreadOrderMode = 'oldest_top' | 'newest_top';
export type BrowserMode = 'in_app' | 'system';
export type LockTimeoutSeconds = 0 | 60 | 300;
export type PreviewLinesOption = 0 | 1 | 2 | 3;
export type InboxViewModeOption = 'categories' | 'list';
export type AppIconStyleId = 'm1' | 'm2' | 'm3' | 'm4';

export const APP_ICON_STYLES: Array<{
  id: AppIconStyleId;
  code: string;
  name: string;
  subtitle: string;
}> = [
  { id: 'm1', code: 'M1', name: 'Obsidian Black', subtitle: 'Deep charcoal + white M-Envelope' },
  { id: 'm2', code: 'M2', name: 'Sapphire Frost', subtitle: 'Pearl glass + azure M-Envelope' },
  { id: 'm3', code: 'M3', name: 'Titanium White', subtitle: 'Matte pearl + obsidian M-Envelope' },
  { id: 'm4', code: 'M4', name: 'Liquid Onyx', subtitle: 'Obsidian glass + crystal M-Envelope' },
];

export function formatAppIconLabel(id?: AppIconStyleId): string {
  return APP_ICON_STYLES.find((x) => x.id === id)?.name ?? 'Obsidian Black';
}
export type UndoSendSecondsOption = 0 | 10 | 20 | 30;
/** Days of mail to sync & cache locally (`0` = All mail) */
export type SyncWindowDaysOption = 30 | 90 | 180 | 365 | 0;

export const SYNC_WINDOW_OPTIONS: Array<{
  days: SyncWindowDaysOption;
  label: string;
  shortLabel: string;
}> = [
  { days: 30, label: '1 Month', shortLabel: '1M' },
  { days: 90, label: '3 Months', shortLabel: '3M' },
  { days: 180, label: '6 Months', shortLabel: '6M' },
  { days: 365, label: '1 Year', shortLabel: '1Y' },
  { days: 0, label: 'All Mail', shortLabel: 'All' },
];

export function formatSyncWindowLabel(days: SyncWindowDaysOption): string {
  return SYNC_WINDOW_OPTIONS.find((o) => o.days === days)?.label ?? '3 Months';
}

export function formatSyncWindowShort(days: SyncWindowDaysOption): string {
  return SYNC_WINDOW_OPTIONS.find((o) => o.days === days)?.shortLabel ?? '3M';
}

export function syncWindowToFetchLimit(days: SyncWindowDaysOption): number {
  switch (days) {
    case 30:
      return 120;
    case 90:
      return 250;
    case 180:
      return 400;
    case 365:
      return 650;
    case 0:
    default:
      return 1000;
  }
}

export interface AppSettings {
  // Message List
  inboxViewMode: InboxViewModeOption;
  previewLines: PreviewLinesOption;
  showToCcLabels: boolean;
  showContactPhotos: boolean;
  showInboxAttachmentChips: boolean;
  appIconStyle: AppIconStyleId;
  swipeRightAction: SwipeActionType;
  swipeLeftAction: SwipeActionType;

  // Messages & Privacy
  blockRemoteImages: boolean;
  askBeforeDeleting: boolean;
  defaultBrowser: BrowserMode;

  // Threading
  organizeByThread: boolean;
  threadOrder: ThreadOrderMode;

  // Composing
  undoSendSeconds: UndoSendSecondsOption;
  defaultAccountId: string | null;

  // Notifications & Fetch New Data
  notificationsEnabled: boolean;
  vipNotificationsPriority: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: number; // 0..23
  quietHoursEnd: number;   // 0..23
  allowVipDuringQuietHours: boolean;
  backgroundSyncEnabled: boolean;
  backgroundSyncMinutes: 15 | 30 | 60;
  syncWindowDays: SyncWindowDaysOption;

  // Security & App Lock
  biometricLockEnabled: boolean;
  pinLockEnabled: boolean;
  lockTimeoutSeconds: LockTimeoutSeconds;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  inboxViewMode: 'categories',
  previewLines: 2,
  showToCcLabels: false,
  showContactPhotos: true,
  showInboxAttachmentChips: false,
  appIconStyle: 'm1',
  swipeRightAction: 'toggle_seen',
  swipeLeftAction: 'trash',

  blockRemoteImages: true,
  askBeforeDeleting: false,
  defaultBrowser: 'in_app',

  organizeByThread: true,
  threadOrder: 'oldest_top',

  undoSendSeconds: 10,
  defaultAccountId: null,

  notificationsEnabled: true,
  vipNotificationsPriority: true,
  quietHoursEnabled: false,
  quietHoursStart: 22,
  quietHoursEnd: 7,
  allowVipDuringQuietHours: true,
  backgroundSyncEnabled: true,
  backgroundSyncMinutes: 15,
  syncWindowDays: 90,

  biometricLockEnabled: false,
  pinLockEnabled: false,
  lockTimeoutSeconds: 0,
};
