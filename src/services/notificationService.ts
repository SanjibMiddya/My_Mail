import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Notifications from 'expo-notifications';
import { getMessageById, listVipEmails } from '../db/database';
import { loadAppSettings } from '../db/phase4Db';
import type { MailMessage } from '../types/mail';
import type { AppReleaseInfo } from './appUpdateService';
import { detectOtpForSingleMessage } from './otpDetectionService';
import { cleanEmailSnippet, formatSenderDisplayName } from '../utils/mailTextFormat';
import { evaluateNotificationPolicy } from '../utils/notificationPolicy';
import { syncArchiveMessage, syncSetSeen } from './triageActions';

export const CHANNEL_GENERAL = 'my_mail_general';
export const CHANNEL_VIP = 'my_mail_vip';
export const CHANNEL_REMINDERS = 'my_mail_reminders';
export const CHANNEL_UPDATES = 'my_mail_updates';
export const CATEGORY_MAIL_ACTIONS = 'MY_MAIL_ACTIONS_V2';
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

  // Clean 3-action mail notification (Delete removed!)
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
      identifier: 'REPLY',
      buttonTitle: 'Reply',
      options: { opensAppToForeground: true },
    },
  ]);

  return status === 'granted';
}

async function registerDynamicOtpNotificationCategory(otpCode: string): Promise<string> {
  const safeCode = otpCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 10);
  const categoryId = `MY_MAIL_OTP_${safeCode}`;
  await Notifications.setNotificationCategoryAsync(categoryId, [
    {
      identifier: 'COPY_OTP',
      buttonTitle: `OTP: ${safeCode}`,
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'ARCHIVE',
      buttonTitle: 'Archive',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'REPLY',
      buttonTitle: 'Reply',
      options: { opensAppToForeground: true },
    },
  ]);
  return categoryId;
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

    const otpRec = await detectOtpForSingleMessage(msg).catch(() => null);
    let categoryIdentifier = CATEGORY_MAIL_ACTIONS;
    if (otpRec?.otpCode) {
      try {
        categoryIdentifier = await registerDynamicOtpNotificationCategory(otpRec.otpCode);
      } catch {
        categoryIdentifier = CATEGORY_MAIL_ACTIONS;
      }
    }

    const useHighPriority = policy.priority === 'high' || Boolean(otpRec?.otpCode);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${isVip ? '★ ' : ''}${formatSenderDisplayName(msg.fromName, msg.fromEmail)}`,
        subtitle: msg.subject,
        body: cleanEmailSnippet(msg.snippet, msg.textPlain, '', msg.hasAttachments) || msg.subject,
        categoryIdentifier,
        data: {
          messageId: msg.id,
          accountId: msg.accountId,
          kind: 'incoming_mail',
          ...(otpRec?.otpCode ? { otpCode: otpRec.otpCode } : {}),
        },
        ...(Platform.OS === 'android'
          ? { channelId: useHighPriority ? CHANNEL_VIP : CHANNEL_GENERAL }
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
    // Non-fatal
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
    // Non-fatal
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
    const notifId = response.notification.request.identifier;
    const data = response.notification.request.content.data as
      | { kind?: string; messageId?: string; otpCode?: string; releaseJson?: string }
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
      if (actionId === 'COPY_OTP') {
        if (data?.otpCode) {
          await Clipboard.setStringAsync(data.otpCode).catch(() => {});
        }
        await Notifications.dismissNotificationAsync(notifId).catch(() => {});
        const msg = await getMessageById(messageId);
        if (msg) {
          await syncSetSeen(msg, true);
        }
        callbacks.onRefreshState();
        return;
      }

      const msg = await getMessageById(messageId);
      if (!msg) return;

      if (actionId === 'MARK_READ') {
        await Notifications.dismissNotificationAsync(notifId).catch(() => {});
        await syncSetSeen(msg, true);
        callbacks.onRefreshState();
      } else if (actionId === 'ARCHIVE') {
        await Notifications.dismissNotificationAsync(notifId).catch(() => {});
        await syncArchiveMessage(msg);
        callbacks.onRefreshState();
      } else if (actionId === 'REPLY') {
        callbacks.onReplyMessage(messageId);
      } else {
        callbacks.onOpenMessage(messageId);
      }
    })();
  });
}
