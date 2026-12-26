import type { AppSettings } from '../types/settings';

export function isWithinQuietHours(
  startHour: number,
  endHour: number,
  date: Date = new Date()
): boolean {
  const h = date.getHours();
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return h >= startHour && h < endHour;
  }
  // Overnight span (e.g. 22:00 -> 07:00)
  return h >= startHour || h < endHour;
}

export function evaluateNotificationPolicy(params: {
  settings: AppSettings;
  isVipSender: boolean;
  now?: Date;
}): { shouldNotify: boolean; priority: 'high' | 'default' | 'silent' } {
  const { settings, isVipSender, now = new Date() } = params;
  if (!settings.notificationsEnabled) {
    return { shouldNotify: false, priority: 'silent' };
  }
  if (
    settings.quietHoursEnabled &&
    isWithinQuietHours(settings.quietHoursStart, settings.quietHoursEnd, now)
  ) {
    if (isVipSender && settings.allowVipDuringQuietHours) {
      return {
        shouldNotify: true,
        priority: settings.vipNotificationsPriority ? 'high' : 'default',
      };
    }
    return { shouldNotify: false, priority: 'silent' };
  }
  if (isVipSender && settings.vipNotificationsPriority) {
    return { shouldNotify: true, priority: 'high' };
  }
  return { shouldNotify: true, priority: 'default' };
}
