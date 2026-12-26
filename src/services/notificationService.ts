import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getMessageById, listVipEmails } from '../db/database';
import { loadAppSettings } from '../db/phase4Db';
import type { MailMessage } from '../types/mail';
import type { AppReleaseInfo } from './appUpdateService';
import { cleanEmailSnippet, formatSenderDisplayName } from '../utils/mailTextFormat';
import { evaluateNotificationPolicy } from '../utils/notificationPolicy';
import { syncArchiveMessage, syncSetSeen, syncTrashMessage } from './triageActions';

export const CHANNEL_GENERAL = 'my_mail_general';
export const CHANNEL_VIP = 'my_mail_vip';
export const CHANNEL_REMINDERS = 'my_mail_reminders';
export const CHANNEL_UPDATES = 'my_mail_updates';
export const CATEGORY_MAIL_ACTIONS = 'MY_MAIL_ACTIONS';
export const CATEGORY_APP_UPDATE = 'MY_MAIL_APP_UPDATE';

let configured = false;

export async function initializeNotifications(): Promise<boolean> {
  if (!configured) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
    configured = true;
  }

  const perms = await Notifications.getPermissionsAsync();
  let status = perms.status;
  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    status = req.status;
  }

  if (Platform.OS === 'android') {
    await Promise.all([
      Notifications.setNotificationChannelAsync(CHANNEL_GENERAL, {
        name: 'Mail Messages',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 180],
        lightColor: '#0A84FF',
      }),
      Notifications.setNotificationChannelAsync(CHANNEL_VIP, {
        name: 'VIP Senders (Priority)',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 220, 120, 220],
        lightColor: '#FFD60A',
      }),
      Notifications.setNotificationChannelAsync(CHANNEL_REMINDERS, {
        name: 'Remind Me Alerts',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250],
        lightColor: '#BF5AF2',
      }),
      Notifications.setNotificationChannelAsync(CHANNEL_UPDATES, {
        name: 'App Updates',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 160, 80, 160],
        lightColor: '#0A84FF',
      }),
    ]);
  }

  await Notifications.setNotificationCategoryAsync(CATEGORY_APP_UPDATE, [
    {
      identifier: 'UPDATE_NOW',
      buttonTitle: 'Update Now',
      options: { opensAppToForeground: true },
    },
  ]);

  await Notifications.setNotificationCategoryAsync(CATEGORY_MAIL_ACTIONS, [
    {
      identifier: 'MARK_READ',
      buttonTitle: 'Mark Read',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'ARCHIVE',
      buttonTitle: 'Archive',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'TRASH',
      buttonTitle: 'Delete',
      options: { isDestructive: true, opensAppToForeground: false },
    },
    {
      identifier: 'REPLY',
      buttonTitle: 'Reply',
      options: { opensAppToForeground: true },
    },
  ]);

  return status === 'granted';
}

export async function notifyIncomingMessages(messages: MailMessage[]): Promise<void> {
  if (messages.length === 0) return;
  const settings = await loadAppSettings();
  if (!settings.notificationsEnabled) return;

  const vipSet = new Set(await listVipEmails());

  for (const msg of messages.slice(0, 5)) {
    if (msg.isMuted) continue;
    const isVip = vipSet.has(msg.fromEmail.toLowerCase());
    const policy = evaluateNotificationPolicy({ settings, isVipSender: isVip });
    if (!policy.shouldNotify) {
      continue;
    }

    const useVipChannel = policy.priority === 'high';
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${isVip ? '★ ' : ''}${formatSenderDisplayName(msg.fromName, msg.fromEmail)}`,
        subtitle: msg.subject,
        body: cleanEmailSnippet(msg.snippet, msg.textPlain, '', msg.hasAttachments) || msg.subject,
        categoryIdentifier: CATEGORY_MAIL_ACTIONS,
        data: {
          messageId: msg.id,
          accountId: msg.accountId,
          kind: 'incoming_mail',
        },
        ...(Platform.OS === 'android'
          ? { channelId: useVipChannel ? CHANNEL_VIP : CHANNEL_GENERAL }
          : {}),
      },
      trigger: null,
    });
  }
}

export async function scheduleSnoozeReminderNotification(
  msg: MailMessage,
  triggerAtMs: number
): Promise<void> {
  if (triggerAtMs <= Date.now()) return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Remind Me: ${formatSenderDisplayName(msg.fromName, msg.fromEmail)}`,
        body: msg.subject,
        categoryIdentifier: CATEGORY_MAIL_ACTIONS,
        data: {
          messageId: msg.id,
          accountId: msg.accountId,
          kind: 'remind_me',
        },
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_REMINDERS } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(triggerAtMs),
      },
    });
  } catch {
    // Non-fatal if notification permission not granted
  }
}

export async function notifyAppUpdateAvailable(release: AppReleaseInfo): Promise<void> {
  try {
    await initializeNotifications();
    const shortNotes = release.notes.replace(/\n+/g, ' · ').slice(0, 130);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `My Mail v${release.version} Available`,
        subtitle: 'Tap to download & install in-app',
        body: shortNotes || 'A new version of My Mail is ready to install.',
        categoryIdentifier: CATEGORY_APP_UPDATE,
        data: {
          kind: 'app_update',
          releaseJson: JSON.stringify(release),
        },
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_UPDATES } : {}),
      },
      trigger: null,
    });
  } catch {
    // Non-fatal if notifications are disabled
  }
}

export async function consumeInitialUpdateNotification(
  onTriggerAppUpdate: (release: AppReleaseInfo | null) => void
): Promise<void> {
  try {
    const last = await Notifications.getLastNotificationResponseAsync();
    const data = last?.notification?.request?.content?.data as
      | { kind?: string; releaseJson?: string }
      | undefined;
    if (data?.kind === 'app_update') {
      let parsed: AppReleaseInfo | null = null;
      if (data.releaseJson) {
        try {
          parsed = JSON.parse(data.releaseJson) as AppReleaseInfo;
        } catch {
          parsed = null;
        }
      }
      onTriggerAppUpdate(parsed);
    }
  } catch {
    // Ignore
  }
}

export function attachNotificationActionListener(callbacks: {
  onOpenMessage: (messageId: string) => void;
  onReplyMessage: (messageId: string) => void;
  onRefreshState: () => void;
  onTriggerAppUpdate?: (release: AppReleaseInfo | null) => void;
}): { remove: () => void } {
  return Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as
      | { kind?: string; messageId?: string; releaseJson?: string }
      | undefined;

    if (data?.kind === 'app_update') {
      let parsed: AppReleaseInfo | null = null;
      if (data.releaseJson) {
        try {
          parsed = JSON.parse(data.releaseJson) as AppReleaseInfo;
        } catch {
          parsed = null;
        }
      }
      callbacks.onTriggerAppUpdate?.(parsed);
      return;
    }

    const messageId = data?.messageId;
    if (!messageId) return;

    const actionId = response.actionIdentifier;
    void (async () => {
      const msg = await getMessageById(messageId);
      if (!msg) return;

      if (actionId === 'MARK_READ') {
        await syncSetSeen(msg, true);
        callbacks.onRefreshState();
      } else if (actionId === 'ARCHIVE') {
        await syncArchiveMessage(msg);
        callbacks.onRefreshState();
      } else if (actionId === 'TRASH') {
        await syncTrashMessage(msg);
        callbacks.onRefreshState();
      } else if (actionId === 'REPLY') {
        callbacks.onReplyMessage(messageId);
      } else {
        callbacks.onOpenMessage(messageId);
      }
    })();
  });
}



