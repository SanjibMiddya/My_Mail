import { getDatabase, runSerializedTransaction, getSmartMailboxPreferences, listAccounts, listVipEmails, saveSmartMailboxPreferences } from './database';
import { getSettingValue, setSettingValue } from './phase3Db';
import type { MailCategory, SmartMailboxPreference } from '../types/mail';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../types/settings';

const SETTINGS_KEY = 'app_settings_v1';

export async function loadAppSettings(): Promise<AppSettings> {
  const raw = await getSettingValue(SETTINGS_KEY, '');
  if (!raw) {
    // Migrate legacy Phase 3 individual keys if present
    const undo = Number(await getSettingValue('undo_send_seconds', '10'));
    const privacy = await getSettingValue('block_remote_images', '1');
    return {
      ...DEFAULT_APP_SETTINGS,
      undoSendSeconds: undo === 20 || undo === 30 ? undo : 10,
      blockRemoteImages: privacy !== '0',
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_APP_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export async function saveAppSettings(next: AppSettings): Promise<void> {
  await setSettingValue(SETTINGS_KEY, JSON.stringify(next));
}

export async function setSenderCategoryOverride(
  senderEmail: string,
  category: MailCategory
): Promise<void> {
  const db = await getDatabase();
  const clean = senderEmail.trim().toLowerCase();
  await runSerializedTransaction(async (db) => {
    await db.runAsync(
      `INSERT INTO sender_overrides (sender_email, category, is_blocked, updated_at)
       VALUES (?, ?, 0, ?)
       ON CONFLICT(sender_email) DO UPDATE SET
         category = excluded.category,
         updated_at = excluded.updated_at;`,
      [clean, category, Date.now()]
    );
    await db.runAsync(
      'UPDATE messages SET category = ? WHERE LOWER(from_email) = ?;',
      [category, clean]
    );
  });
}

export async function setThreadMutedLocal(
  accountId: string,
  threadKey: string,
  muted: boolean
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE messages SET is_muted = ? WHERE account_id = ? AND thread_key = ?;',
    [muted ? 1 : 0, accountId, threadKey]
  );
}

export async function setThreadWatchedLocal(
  accountId: string,
  threadKey: string,
  watched: boolean
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE messages SET is_watched = ? WHERE account_id = ? AND thread_key = ?;',
    [watched ? 1 : 0, accountId, threadKey]
  );
}

export async function updateAccountSignature(
  accountId: string,
  signatureHtml: string
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE accounts SET signature_html = ? WHERE id = ?;', [
    signatureHtml,
    accountId,
  ]);
}

export interface StorageStats {
  totalMessages: number;
  cachedBodies: number;
  downloadedAttachments: number;
  pendingOutbox: number;
  vipCount: number;
  overrideCount: number;
}

export async function getStorageStats(): Promise<StorageStats> {
  const db = await getDatabase();
  const [msgs, bodies, atts, outbox, vips, overrides] = await Promise.all([
    db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM messages;'),
    db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM messages WHERE body_loaded = 1;'),
    db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM attachments WHERE downloaded = 1;'),
    db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM outbox_queue;'),
    db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM vip_senders;'),
    db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sender_overrides;'),
  ]);
  return {
    totalMessages: msgs?.cnt ?? 0,
    cachedBodies: bodies?.cnt ?? 0,
    downloadedAttachments: atts?.cnt ?? 0,
    pendingOutbox: outbox?.cnt ?? 0,
    vipCount: vips?.cnt ?? 0,
    overrideCount: overrides?.cnt ?? 0,
  };
}

export async function optimizeDatabaseMaintenance(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE attachments SET local_path = NULL, downloaded = 0;');
  await db.execAsync('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');
}

export interface SettingsBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  app: 'com.mail.my';
  settings: AppSettings;
  smartMailboxes: SmartMailboxPreference[];
  vipSenders: string[];
  senderOverrides: Array<{ sender_email: string; category: string | null; is_blocked: number }>;
  accountSignatures: Array<{ email: string; signatureHtml: string }>;
}

export async function exportSettingsBackupJson(): Promise<string> {
  const db = await getDatabase();
  const [settings, smartMailboxes, vipSenders, accounts, overrides] = await Promise.all([
    loadAppSettings(),
    getSmartMailboxPreferences(),
    listVipEmails(),
    listAccounts(),
    db.getAllAsync<{ sender_email: string; category: string | null; is_blocked: number }>(
      'SELECT sender_email, category, is_blocked FROM sender_overrides;'
    ),
  ]);

  const payload: SettingsBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'com.mail.my',
    settings,
    smartMailboxes,
    vipSenders,
    senderOverrides: overrides,
    accountSignatures: accounts.map((a) => ({
      email: a.email,
      signatureHtml: a.signatureHtml,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export async function importSettingsBackupJson(rawJson: string): Promise<AppSettings> {
  const parsed = JSON.parse(rawJson) as Partial<SettingsBackupPayload>;
  if (parsed.app !== 'com.mail.my' || !parsed.settings) {
    throw new Error('Invalid My Mail backup file.');
  }

  const mergedSettings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...parsed.settings };
  await saveAppSettings(mergedSettings);

  if (Array.isArray(parsed.smartMailboxes) && parsed.smartMailboxes.length > 0) {
    await saveSmartMailboxPreferences(parsed.smartMailboxes);
  }

  const db = await getDatabase();
  await runSerializedTransaction(async (db) => {
    if (Array.isArray(parsed.vipSenders)) {
      for (const email of parsed.vipSenders) {
        if (typeof email === 'string' && email.includes('@')) {
          await db.runAsync(
            'INSERT OR IGNORE INTO vip_senders (email, name, added_at) VALUES (?, ?, ?);',
            [email.toLowerCase(), email.toLowerCase(), Date.now()]
          );
        }
      }
    }
    if (Array.isArray(parsed.senderOverrides)) {
      for (const ov of parsed.senderOverrides) {
        if (ov.sender_email) {
          await db.runAsync(
            `INSERT INTO sender_overrides (sender_email, category, is_blocked, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(sender_email) DO UPDATE SET
               category = excluded.category,
               is_blocked = excluded.is_blocked,
               updated_at = excluded.updated_at;`,
            [ov.sender_email.toLowerCase(), ov.category, ov.is_blocked ? 1 : 0, Date.now()]
          );
        }
      }
    }
    if (Array.isArray(parsed.accountSignatures)) {
      for (const sig of parsed.accountSignatures) {
        if (sig.email) {
          await db.runAsync('UPDATE accounts SET signature_html = ? WHERE LOWER(email) = ?;', [
            sig.signatureHtml,
            sig.email.toLowerCase(),
          ]);
        }
      }
    }
  });

  return mergedSettings;
}

export async function listBlockedSenders(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ sender_email: string }>(
    'SELECT sender_email FROM sender_overrides WHERE is_blocked = 1 ORDER BY updated_at DESC;'
  );
  return rows.map((r) => r.sender_email);
}

export async function unblockSenderLocal(senderEmail: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE sender_overrides SET is_blocked = 0, updated_at = ? WHERE LOWER(sender_email) = ?;',
    [Date.now(), senderEmail.trim().toLowerCase()]
  );
}

export async function updateAllAccountsSignature(signatureHtml: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE accounts SET signature_html = ?;', [signatureHtml]);
}

export interface RecentMailAttachmentItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  localPath: string;
  isImage: boolean;
}

export async function listRecentDownloadedAttachments(
  limit = 24
): Promise<RecentMailAttachmentItem[]> {
  const db = await getDatabase();
  try {
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM attachments
       WHERE downloaded = 1
         AND user_opened = 1
         AND is_inline = 0
         AND local_path IS NOT NULL
         AND LOWER(file_name) NOT LIKE '%signature%'
         AND LOWER(file_name) NOT LIKE '%logo%'
       ORDER BY rowid DESC
       LIMIT ?;`,
      [limit]
    );
    const out: RecentMailAttachmentItem[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const localPath = String(r.local_path ?? '');
      if (!localPath || seen.has(localPath)) continue;
      seen.add(localPath);
      const fileName = String(r.file_name ?? r.filename ?? 'Attachment');
      const mimeType = String(r.mime_type ?? r.mimetype ?? 'application/octet-stream');
      const sizeBytes = Number(r.size_bytes ?? r.size ?? 0) || 0;
      const isImage =
        mimeType.toLowerCase().startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|heic)$/i.test(fileName);
      out.push({
        id: String(r.id ?? localPath),
        fileName,
        mimeType,
        sizeBytes,
        localPath,
        isImage,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export interface InboxAttachmentChip {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export async function listAttachmentPreviewsForMessages(
  messageIds: string[]
): Promise<Record<string, InboxAttachmentChip[]>> {
  const uniqueIds = Array.from(new Set(messageIds.filter(Boolean))).slice(0, 80);
  if (uniqueIds.length === 0) return {};
  const db = await getDatabase();
  const placeholders = uniqueIds.map(() => '?').join(', ');
  try {
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT id, message_id, file_name, mime_type, size_bytes
       FROM attachments
       WHERE message_id IN (${placeholders})
         AND is_inline = 0
         AND (content_id IS NULL OR content_id = '')
       ORDER BY part_index ASC;`,
      uniqueIds
    );
    const out: Record<string, InboxAttachmentChip[]> = {};
    for (const r of rows) {
      const mid = String(r.message_id ?? '');
      if (!mid) continue;
      const list = out[mid] ?? (out[mid] = []);
      if (list.length >= 4) continue;
      list.push({
        id: String(r.id ?? `${mid}_${list.length}`),
        fileName: String(r.file_name ?? 'Attachment'),
        mimeType: String(r.mime_type ?? 'application/octet-stream'),
        sizeBytes: Number(r.size_bytes ?? 0) || 0,
      });
    }
    return out;
  } catch {
    return {};
  }
}
