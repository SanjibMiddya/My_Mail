import * as TaskManager from 'expo-task-manager';
import { queryMessages } from '../db/database';
import { loadAppSettings } from '../db/phase4Db';
import { flushDueOutboxQueue } from './mailDispatchService';
import {
  canRunBackgroundUpdateCheck,
  checkForGithubAppUpdate,
  markBackgroundUpdateChecked,
  markReleaseNotified,
  shouldNotifyReleaseInBackground,
} from './appUpdateService';
import { notifyAppUpdateAvailable, notifyIncomingMessages } from './notificationService';
import { purgeExpiredOtpMessages } from './otpDetectionService';
import { prefetchAllInboxesBodies, syncAllAccounts } from './syncEngine';

export const MY_MAIL_BG_SYNC_TASK = 'MY_MAIL_WORKMANAGER_SYNC_V1';

interface BackgroundTaskModuleShape {
  BackgroundTaskResult?: { Success?: number; Failed?: number };
  registerTaskAsync?: (
    taskName: string,
    options?: { minimumInterval?: number }
  ) => Promise<void>;
  unregisterTaskAsync?: (taskName: string) => Promise<void>;
  getStatusAsync?: () => Promise<number>;
}

function getBgTaskModule(): BackgroundTaskModuleShape | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-background-task') as BackgroundTaskModuleShape;
  } catch {
    return null;
  }
}

// Define top-level background task for Android WorkManager
if (!TaskManager.isTaskDefined(MY_MAIL_BG_SYNC_TASK)) {
  TaskManager.defineTask(MY_MAIL_BG_SYNC_TASK, async () => {
    const bgMod = getBgTaskModule();
    const SUCCESS = bgMod?.BackgroundTaskResult?.Success ?? 1;
    const FAILED = bgMod?.BackgroundTaskResult?.Failed ?? 2;

    try {
      const settings = await loadAppSettings();
      if (!settings.backgroundSyncEnabled) {
        return SUCCESS;
      }

      const beforeUnread = await queryMessages(
        { kind: 'smart', smartId: 'unread', title: 'Unread' },
        { limit: 40 }
      );
      const beforeIds = new Set(beforeUnread.map((m) => m.id));

      await flushDueOutboxQueue();
      await purgeExpiredOtpMessages().catch(() => 0);
      await syncAllAccounts();
      await prefetchAllInboxesBodies(10).catch(() => {});

      const afterUnread = await queryMessages(
        { kind: 'smart', smartId: 'unread', title: 'Unread' },
        { limit: 40 }
      );
      const newlyArrived = afterUnread.filter((m) => !beforeIds.has(m.id));
      if (newlyArrived.length > 0) {
        await notifyIncomingMessages(newlyArrived);
      }

      // Check GitHub Releases silently in background and push a premium notification on new release!
      try {
        if (await canRunBackgroundUpdateCheck()) {
          await markBackgroundUpdateChecked();
          const upd = await checkForGithubAppUpdate(7000);
          if (upd.hasUpdate && upd.release) {
            if (await shouldNotifyReleaseInBackground(upd.release.tagName)) {
              await markReleaseNotified(upd.release.tagName);
              await notifyAppUpdateAvailable(upd.release);
            }
          }
        }
      } catch {
        // Non-fatal update check failure
      }
      return SUCCESS;
    } catch {
      return FAILED;
    }
  });
}

export async function syncBackgroundTaskRegistration(
  enabled: boolean,
  intervalMinutes: 15 | 30 | 60
): Promise<{ registered: boolean; statusText: string }> {
  const bgMod = getBgTaskModule();
  if (!bgMod?.registerTaskAsync || !bgMod?.unregisterTaskAsync) {
    return { registered: false, statusText: 'Unavailable in this runtime' };
  }

  try {
    const already = await TaskManager.isTaskRegisteredAsync(MY_MAIL_BG_SYNC_TASK);
    if (!enabled) {
      if (already) {
        await bgMod.unregisterTaskAsync(MY_MAIL_BG_SYNC_TASK);
      }
      return { registered: false, statusText: 'Disabled' };
    }

    await bgMod.registerTaskAsync(MY_MAIL_BG_SYNC_TASK, {
      minimumInterval: Math.max(15, intervalMinutes),
    });
    return {
      registered: true,
      statusText: `WorkManager Active (every ${intervalMinutes}m)`,
    };
  } catch (err) {
    return {
      registered: false,
      statusText: err instanceof Error ? err.message : 'Registration error',
    };
  }
}

export async function getBackgroundSyncStatusLabel(): Promise<string> {
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(MY_MAIL_BG_SYNC_TASK);
    return registered ? 'WorkManager Registered' : 'Paused';
  } catch {
    return 'Idle';
  }
}

