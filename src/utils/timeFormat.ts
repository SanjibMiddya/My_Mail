import { useEffect, useState } from 'react';
import { getDatabase } from '../db/database';

export type TimeFormatPreference = '12h' | '24h';

const SETTING_KEY_TIME_FORMAT = 'time_format_pref_v1';

let activeTimeFormat: TimeFormatPreference = '12h';
let hydrated = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber error
    }
  }
}

export function getTimeFormatPreference(): TimeFormatPreference {
  return activeTimeFormat;
}

export async function hydrateTimeFormatFromDb(): Promise<TimeFormatPreference> {
  if (hydrated) return activeTimeFormat;
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?;',
      [SETTING_KEY_TIME_FORMAT]
    );
    if (row?.value === '12h' || row?.value === '24h') {
      activeTimeFormat = row.value;
    }
    hydrated = true;
    notifyListeners();
  } catch {
    // Keep default 12h
  }
  return activeTimeFormat;
}

export async function setTimeFormatPreference(next: TimeFormatPreference): Promise<void> {
  const clean: TimeFormatPreference = next === '24h' ? '24h' : '12h';
  activeTimeFormat = clean;
  hydrated = true;
  notifyListeners();
  try {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
      [SETTING_KEY_TIME_FORMAT, clean]
    );
  } catch {
    // Ignore DB write error
  }
}

export function useTimeFormat(): TimeFormatPreference {
  const [fmt, setFmt] = useState<TimeFormatPreference>(activeTimeFormat);

  useEffect(() => {
    setFmt(activeTimeFormat);
    const cb = () => setFmt(activeTimeFormat);
    listeners.add(cb);
    if (!hydrated) {
      void hydrateTimeFormatFromDb();
    }
    return () => {
      listeners.delete(cb);
    };
  }, []);

  return fmt;
}

export function formatClockTime(
  ms: number,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  if (fmt === '24h') {
    return `${hours.toString().padStart(2, '0')}:${minutes}`;
  }
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${minutes} ${period}`;
}

export function formatSyncUpdatedLabel(
  ts: number,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  return `Updated ${formatClockTime(ts, fmt)}`;
}

export function reformatUpdatedLabel(
  label: string,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  const trimmed = (label || '').trim();
  const m = trimmed.match(/^Updated\s+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return trimmed;
  let hh = parseInt(m[1]!, 10);
  const mm = m[2]!;
  const mer = (m[3] || '').toUpperCase();
  if (mer === 'PM' && hh < 12) hh += 12;
  else if (mer === 'AM' && hh === 12) hh = 0;
  if (hh < 0 || hh > 23) return trimmed;
  if (fmt === '24h') {
    return `Updated ${hh.toString().padStart(2, '0')}:${mm}`;
  }
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `Updated ${h12}:${mm} ${period}`;
}

export function formatMailListDate(
  ms: number,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return formatClockTime(ms, fmt);
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString([], { weekday: 'long' });
  }
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function formatDateTimeShort(
  ms: number,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  return `${datePart}, ${formatClockTime(ms, fmt)}`;
}

export function formatDateTimeFull(
  ms: number,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  return `${datePart}, ${formatClockTime(ms, fmt)}`;
}

export function formatHourLabel(
  h: number,
  fmt: TimeFormatPreference = activeTimeFormat
): string {
  const safeH = ((h % 24) + 24) % 24;
  if (fmt === '24h') {
    return `${safeH.toString().padStart(2, '0')}:00`;
  }
  const period = safeH >= 12 ? 'PM' : 'AM';
  const h12 = safeH % 12 === 0 ? 12 : safeH % 12;
  return `${h12}:00 ${period}`;
}
