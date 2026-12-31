import * as FileSystem from 'expo-file-system/legacy';
import * as SQLite from 'expo-sqlite';
import type {
  EmailParticipant,
  FlagColor,
  MailAccount,
  MailAttachment,
  MailCategory,
  MailFolder,
  MailMessage,
  MailProtocolType,
  MailProviderId,
  MailboxFilter,
  NormalizedFolderInput,
  NormalizedMessageBody,
  NormalizedMessageHeader,
  SearchFilterTokens,
  SmartMailboxCounts,
  SmartMailboxPreference,
  SpecialUseFolder,
} from '../types/mail';
import { classifyMessageCategory } from '../services/classifier';
import { stripQuotedEmailReply } from '../utils/mailTextFormat';

const DB_NAME = 'my_mail_v2.db';
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export const DEFAULT_SMART_MAILBOXES: SmartMailboxPreference[] = [
  { id: 'all_inboxes', visible: true },
  { id: 'vip', visible: true },
  { id: 'flagged', visible: true },
  { id: 'unread', visible: true },
  { id: 'attachments', visible: true },
  { id: 'to_cc', visible: true },
  { id: 'remind_me', visible: true },
  { id: 'send_later', visible: true },
];

export interface DatabaseHealth {
  journalMode: string;
  fts5Enabled: boolean;
  accountCount: number;
  messageCount: number;
}


let dbTxQueue: Promise<unknown> = Promise.resolve();

/**
 * Serializes all SQLite write transactions through a single FIFO queue so concurrent
 * multi-account syncs (`Shriram` + `Gmail` + snippet hydration + triage) NEVER collide with
 * `"cannot start a transaction within a transaction"`.
 */
export function runSerializedTransaction<T>(
  task: (db: SQLite.SQLiteDatabase) => Promise<T>
): Promise<T> {
  const next = dbTxQueue.then(async () => {
    const db = await getDatabase();
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
    return result;
  });
  dbTxQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = initDatabase();
  }
  return dbPromise;
}

async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL DEFAULT '',
      provider TEXT NOT NULL,
      protocol TEXT NOT NULL DEFAULT 'imap',
      auth_type TEXT NOT NULL,
      imap_host TEXT NOT NULL DEFAULT '',
      imap_port INTEGER NOT NULL DEFAULT 993,
      imap_security TEXT NOT NULL DEFAULT 'ssl',
      smtp_host TEXT NOT NULL DEFAULT '',
      smtp_port INTEGER NOT NULL DEFAULT 465,
      smtp_security TEXT NOT NULL DEFAULT 'ssl',
      ews_url TEXT NOT NULL DEFAULT '',
      color_hex TEXT NOT NULL DEFAULT '#0A84FF',
      signature_html TEXT NOT NULL DEFAULT 'Sent from My Mail',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      last_sync_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL,
      remote_id TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      delimiter TEXT NOT NULL DEFAULT '/',
      special_use TEXT NOT NULL DEFAULT 'custom',
      holds_messages INTEGER NOT NULL DEFAULT 1,
      uid_validity INTEGER NOT NULL DEFAULT -1,
      uid_next INTEGER NOT NULL DEFAULT -1,
      last_synced_uid INTEGER NOT NULL DEFAULT 0,
      total_count INTEGER NOT NULL DEFAULT 0,
      unread_count INTEGER NOT NULL DEFAULT 0,
      synced_at INTEGER,
      UNIQUE(account_id, full_name),
      FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_folders_account
      ON folders(account_id, special_use);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL,
      folder_id TEXT NOT NULL,
      folder_name TEXT NOT NULL,
      remote_id TEXT NOT NULL,
      uid INTEGER NOT NULL DEFAULT 0,
      thread_key TEXT NOT NULL,
      message_id TEXT NOT NULL DEFAULT '',
      in_reply_to TEXT NOT NULL DEFAULT '',
      references_hdr TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      from_name TEXT NOT NULL DEFAULT '',
      from_email TEXT NOT NULL DEFAULT '',
      to_json TEXT NOT NULL DEFAULT '[]',
      cc_json TEXT NOT NULL DEFAULT '[]',
      reply_to_json TEXT NOT NULL DEFAULT '[]',
      snippet TEXT NOT NULL DEFAULT '',
      text_plain TEXT NOT NULL DEFAULT '',
      text_html TEXT NOT NULL DEFAULT '',
      body_loaded INTEGER NOT NULL DEFAULT 0,
      sent_at INTEGER NOT NULL,
      received_at INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      is_seen INTEGER NOT NULL DEFAULT 0,
      is_flagged INTEGER NOT NULL DEFAULT 0,
      flag_color TEXT NOT NULL DEFAULT 'orange',
      is_answered INTEGER NOT NULL DEFAULT 0,
      is_draft INTEGER NOT NULL DEFAULT 0,
      has_attachments INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT 'primary',
      list_unsubscribe TEXT NOT NULL DEFAULT '',
      list_unsubscribe_post TEXT NOT NULL DEFAULT '',
      snoozed_until INTEGER,
      is_muted INTEGER NOT NULL DEFAULT 0,
      is_watched INTEGER NOT NULL DEFAULT 0,
      headers_json TEXT NOT NULL DEFAULT '{}',
      inline_images_json TEXT NOT NULL DEFAULT '{}',
      UNIQUE(account_id, folder_name, remote_id),
      FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE,
      FOREIGN KEY(folder_id) REFERENCES folders(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_folder_date
      ON messages(account_id, folder_name, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_thread
      ON messages(account_id, thread_key, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_thread_mid
      ON messages(account_id, thread_key, message_id, from_email, received_at);
    CREATE INDEX IF NOT EXISTS idx_messages_flags
      ON messages(is_seen, is_flagged, has_attachments, category);

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY NOT NULL,
      message_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      folder_name TEXT NOT NULL,
      remote_id TEXT NOT NULL DEFAULT '',
      uid INTEGER NOT NULL DEFAULT 0,
      part_index INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      content_id TEXT NOT NULL DEFAULT '',
      is_inline INTEGER NOT NULL DEFAULT 0,
      local_path TEXT,
      downloaded INTEGER NOT NULL DEFAULT 0,
      UNIQUE(message_id, part_index),
      FOREIGN KEY(message_id) REFERENCES messages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS outbox_queue (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL,
      to_json TEXT NOT NULL,
      cc_json TEXT NOT NULL DEFAULT '[]',
      bcc_json TEXT NOT NULL DEFAULT '[]',
      subject TEXT NOT NULL DEFAULT '',
      text_body TEXT NOT NULL DEFAULT '',
      html_body TEXT NOT NULL DEFAULT '',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      in_reply_to TEXT NOT NULL DEFAULT '',
      references_hdr TEXT NOT NULL DEFAULT '',
      scheduled_at INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vip_senders (
      email TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      added_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sender_overrides (
      sender_email TEXT PRIMARY KEY NOT NULL,
      category TEXT,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      message_row_id UNINDEXED,
      subject,
      from_name,
      from_email,
      snippet,
      text_plain,
      tokenize = 'unicode61'
    );
  `);

  try {
    await db.execAsync('ALTER TABLE attachments ADD COLUMN user_opened INTEGER NOT NULL DEFAULT 0;');
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync("ALTER TABLE outbox_queue ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal';");
  } catch {
    // Column already exists
  }
  try {
    await db.execAsync("ALTER TABLE outbox_queue ADD COLUMN sensitivity TEXT NOT NULL DEFAULT 'normal';");
  } catch {
    // Column already exists
  }
  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_messages_from_email ON messages(from_email);
    CREATE INDEX IF NOT EXISTS idx_messages_folder_seen ON messages(folder_name, is_seen);
    CREATE INDEX IF NOT EXISTS idx_messages_snooze ON messages(snoozed_until);
  `);

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS otp_records (
      message_id TEXT PRIMARY KEY NOT NULL,
      otp_code TEXT NOT NULL,
      validity_minutes INTEGER NOT NULL DEFAULT 60,
      expires_at INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'local',
      detected_at INTEGER NOT NULL,
      FOREIGN KEY(message_id) REFERENCES messages(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_otp_expires
      ON otp_records(expires_at);
  `);

  return db;
}

export async function getSmartMailboxPreferences(): Promise<SmartMailboxPreference[]> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'smart_mailboxes_v1';"
  );
  if (!row) return DEFAULT_SMART_MAILBOXES;
  try {
    const parsed = JSON.parse(row.value) as SmartMailboxPreference[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_SMART_MAILBOXES;
}

export async function saveSmartMailboxPreferences(
  prefs: SmartMailboxPreference[]
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('smart_mailboxes_v1', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(prefs)]
  );
}

export async function getDatabaseHealth(): Promise<DatabaseHealth> {
  const db = await getDatabase();
  const modeRow = await db.getFirstAsync<{ journal_mode?: string }>('PRAGMA journal_mode;');
  const accRow = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM accounts;');
  const msgRow = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM messages;');
  let fts5Enabled = false;
  try {
    await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM messages_fts;');
    fts5Enabled = true;
  } catch {
    fts5Enabled = false;
  }
  return {
    journalMode: (modeRow?.journal_mode ?? 'unknown').toUpperCase(),
    fts5Enabled,
    accountCount: accRow?.cnt ?? 0,
    messageCount: msgRow?.cnt ?? 0,
  };
}

export function makeFolderId(accountId: string, fullName: string): string {
  return `${accountId}::${fullName}`;
}

export function makeMessageRowId(accountId: string, folderName: string, remoteId: string): string {
  return `${accountId}::${folderName}::${remoteId}`;
}

function normalizeSubjectForThread(subject: string): string {
  return subject
    .replace(/^((\s*(re|fwd|fw)\s*:\s*)+)/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function computeThreadKey(rec: NormalizedMessageHeader): string {
  if (rec.threadHint && rec.threadHint.trim()) return rec.threadHint.trim();
  const refs = rec.references
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith('<') && s.endsWith('>'));
  if (refs[0]) return `ref:${refs[0]}`;
  if (rec.inReplyTo.trim()) return `ref:${rec.inReplyTo.trim()}`;
  const normSubj = normalizeSubjectForThread(rec.subject);
  if (normSubj.length >= 3) return `subj:${normSubj}`;
  if (rec.messageId.trim()) return `mid:${rec.messageId.trim()}`;
  return `rem:${rec.remoteId}`;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface AccountRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  provider: string;
  protocol: string;
  auth_type: string;
  imap_host: string;
  imap_port: number;
  imap_security: string;
  smtp_host: string;
  smtp_port: number;
  smtp_security: string;
  ews_url: string;
  color_hex: string;
  signature_html: string;
  is_active: number;
  created_at: number;
  last_sync_at: number | null;
}

function mapAccountRow(row: AccountRow): MailAccount {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    provider: row.provider as MailProviderId,
    protocol: (row.protocol as MailProtocolType) || 'imap',
    authType: row.auth_type as MailAccount['authType'],
    imapHost: row.imap_host,
    imapPort: row.imap_port,
    imapSecurity: row.imap_security as MailAccount['imapSecurity'],
    smtpHost: row.smtp_host,
    smtpPort: row.smtp_port,
    smtpSecurity: row.smtp_security as MailAccount['smtpSecurity'],
    ewsUrl: row.ews_url,
    colorHex: row.color_hex,
    signatureHtml: row.signature_html,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    lastSyncAt: row.last_sync_at,
  };
}

export async function listAccounts(): Promise<MailAccount[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<AccountRow>(
    'SELECT * FROM accounts ORDER BY created_at ASC;'
  );
  return rows.map(mapAccountRow);
}

export async function getAccountById(accountId: string): Promise<MailAccount | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<AccountRow>(
    'SELECT * FROM accounts WHERE id = ?;',
    [accountId]
  );
  return row ? mapAccountRow(row) : null;
}

export async function upsertAccount(account: MailAccount): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO accounts (
      id, email, username, display_name, provider, protocol, auth_type,
      imap_host, imap_port, imap_security,
      smtp_host, smtp_port, smtp_security, ews_url,
      color_hex, signature_html, is_active, created_at, last_sync_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      email = excluded.email,
      username = excluded.username,
      display_name = excluded.display_name,
      provider = excluded.provider,
      protocol = excluded.protocol,
      auth_type = excluded.auth_type,
      imap_host = excluded.imap_host,
      imap_port = excluded.imap_port,
      imap_security = excluded.imap_security,
      smtp_host = excluded.smtp_host,
      smtp_port = excluded.smtp_port,
      smtp_security = excluded.smtp_security,
      ews_url = excluded.ews_url,
      color_hex = excluded.color_hex,
      signature_html = excluded.signature_html,
      is_active = excluded.is_active,
      last_sync_at = excluded.last_sync_at;`,
    [
      account.id,
      account.email.toLowerCase(),
      account.username,
      account.displayName,
      account.provider,
      account.protocol,
      account.authType,
      account.imapHost,
      account.imapPort,
      account.imapSecurity,
      account.smtpHost,
      account.smtpPort,
      account.smtpSecurity,
      account.ewsUrl,
      account.colorHex,
      account.signatureHtml,
      account.isActive ? 1 : 0,
      account.createdAt,
      account.lastSyncAt,
    ]
  );
}

export async function updateAccountLastSync(accountId: string, timestamp: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE accounts SET last_sync_at = ? WHERE id = ?;', [timestamp, accountId]);
}

export async function removeAccount(accountId: string): Promise<void> {
  const db = await getDatabase();
  const attPaths = await db
    .getAllAsync<{ local_path: string }>(
      'SELECT local_path FROM attachments WHERE account_id = ? AND local_path IS NOT NULL AND local_path != "";',
      [accountId]
    )
    .catch(() => []);
  await runSerializedTransaction(async (db) => {
    await db.runAsync(
      'DELETE FROM messages_fts WHERE message_row_id IN (SELECT id FROM messages WHERE account_id = ?);',
      [accountId]
    );
    await db.runAsync('DELETE FROM accounts WHERE id = ?;', [accountId]);
  });
  for (const row of attPaths) {
    if (row.local_path) {
      await FileSystem.deleteAsync(row.local_path, { idempotent: true }).catch(() => {});
    }
  }
}

interface FolderRow {
  id: string;
  account_id: string;
  remote_id: string;
  name: string;
  full_name: string;
  delimiter: string;
  special_use: string;
  holds_messages: number;
  uid_validity: number;
  uid_next: number;
  last_synced_uid: number;
  total_count: number;
  unread_count: number;
  synced_at: number | null;
}

function mapFolderRow(r: FolderRow): MailFolder {
  return {
    id: r.id,
    accountId: r.account_id,
    remoteId: r.remote_id,
    name: r.name,
    fullName: r.full_name,
    delimiter: r.delimiter,
    specialUse: r.special_use as SpecialUseFolder,
    holdsMessages: r.holds_messages === 1,
    uidValidity: r.uid_validity,
    uidNext: r.uid_next,
    lastSyncedUid: r.last_synced_uid,
    totalCount: r.total_count,
    unreadCount: r.unread_count,
    syncedAt: r.synced_at,
  };
}

export async function upsertFolders(
  accountId: string,
  folders: NormalizedFolderInput[]
): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await runSerializedTransaction(async (db) => {
    for (const f of folders) {
      const id = makeFolderId(accountId, f.fullName);
      await db.runAsync(
        `INSERT INTO folders (
          id, account_id, remote_id, name, full_name, delimiter, special_use,
          holds_messages, total_count, unread_count, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id, full_name) DO UPDATE SET
          remote_id = excluded.remote_id,
          name = excluded.name,
          delimiter = excluded.delimiter,
          special_use = excluded.special_use,
          holds_messages = excluded.holds_messages,
          total_count = excluded.total_count,
          unread_count = excluded.unread_count,
          synced_at = excluded.synced_at;`,
        [
          id,
          accountId,
          f.remoteId || f.fullName,
          f.name,
          f.fullName,
          f.delimiter || '/',
          f.specialUse,
          f.holdsMessages ? 1 : 0,
          f.totalCount,
          f.unreadCount,
          now,
        ]
      );
    }
  });
}

export async function listFoldersByAccount(accountId: string): Promise<MailFolder[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<FolderRow>(
    `SELECT * FROM folders
     WHERE account_id = ?
     ORDER BY
       CASE special_use
         WHEN 'inbox' THEN 1
         WHEN 'drafts' THEN 2
         WHEN 'sent' THEN 3
         WHEN 'archive' THEN 4
         WHEN 'junk' THEN 5
         WHEN 'trash' THEN 6
         WHEN 'all' THEN 7
         ELSE 8
       END,
       full_name ASC;`,
    [accountId]
  );
  return rows.map(mapFolderRow);
}

export async function getFolderRecord(
  accountId: string,
  folderFullName: string
): Promise<MailFolder | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FolderRow>(
    'SELECT * FROM folders WHERE account_id = ? AND full_name = ?;',
    [accountId, folderFullName]
  );
  return row ? mapFolderRow(row) : null;
}

export async function findSpecialFolder(
  accountId: string,
  specialUse: SpecialUseFolder
): Promise<MailFolder | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FolderRow>(
    'SELECT * FROM folders WHERE account_id = ? AND special_use = ? LIMIT 1;',
    [accountId, specialUse]
  );
  return row ? mapFolderRow(row) : null;
}

export async function resetFolderCache(
  accountId: string,
  folderFullName: string
): Promise<void> {
  const db = await getDatabase();
  await runSerializedTransaction(async (db) => {
    await db.runAsync(
      'DELETE FROM messages_fts WHERE message_row_id IN (SELECT id FROM messages WHERE account_id = ? AND folder_name = ?);',
      [accountId, folderFullName]
    );
    await db.runAsync(
      'DELETE FROM messages WHERE account_id = ? AND folder_name = ?;',
      [accountId, folderFullName]
    );
    await db.runAsync(
      'UPDATE folders SET last_synced_uid = 0, uid_validity = -1 WHERE account_id = ? AND full_name = ?;',
      [accountId, folderFullName]
    );
  });
}

export async function upsertFolderHeaders(params: {
  accountId: string;
  folderFullName: string;
  folderRemoteId?: string;
  uidValidity: number;
  uidNext: number;
  totalCount: number;
  unreadCount: number;
  messages: NormalizedMessageHeader[];
}): Promise<number> {
  const db = await getDatabase();
  const folderId = makeFolderId(params.accountId, params.folderFullName);
  const now = Date.now();

  const overrideRows = await db.getAllAsync<{ sender_email: string; category: string | null }>(
    'SELECT sender_email, category FROM sender_overrides;'
  );
  const overrideMap = new Map<string, MailCategory>();
  for (const r of overrideRows) {
    if (r.category) {
      overrideMap.set(r.sender_email.toLowerCase(), r.category as MailCategory);
    }
  }

  let maxUid = 0;

  await runSerializedTransaction(async (db) => {
    await db.runAsync(
      `INSERT OR IGNORE INTO folders (
        id, account_id, remote_id, name, full_name, delimiter, special_use, holds_messages
      ) VALUES (?, ?, ?, ?, ?, '/', ?, 1);`,
      [
        folderId,
        params.accountId,
        params.folderRemoteId || params.folderFullName,
        params.folderFullName,
        params.folderFullName,
        params.folderFullName.toUpperCase() === 'INBOX' ? 'inbox' : 'custom',
      ]
    );

    for (const rec of params.messages) {
      if (rec.uid > maxUid) maxUid = rec.uid;
      const rowId = makeMessageRowId(params.accountId, params.folderFullName, rec.remoteId);
      const primaryFrom = rec.from[0] ?? { name: '', email: '' };
      const fromEmail = primaryFrom.email.toLowerCase();
      const fromName = primaryFrom.name || primaryFrom.email || 'Unknown Sender';
      const threadKey = computeThreadKey(rec);
      const category = classifyMessageCategory({
        fromEmail,
        subject: rec.subject,
        snippet: rec.snippet,
        listUnsubscribe: rec.listUnsubscribe,
        overrideCategory: overrideMap.get(fromEmail) ?? null,
      });

      await db.runAsync(
        `INSERT INTO messages (
          id, account_id, folder_id, folder_name, remote_id, uid, thread_key,
          message_id, in_reply_to, references_hdr, subject,
          from_name, from_email, to_json, cc_json, reply_to_json,
          snippet, text_plain, text_html, body_loaded,
          sent_at, received_at, size_bytes,
          is_seen, is_flagged, is_answered, is_draft,
          has_attachments, category, list_unsubscribe, list_unsubscribe_post
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id, folder_name, remote_id) DO UPDATE SET
          subject = excluded.subject,
          from_name = excluded.from_name,
          from_email = excluded.from_email,
          snippet = CASE WHEN excluded.snippet != '' THEN excluded.snippet ELSE messages.snippet END,
          is_seen = excluded.is_seen,
          is_flagged = excluded.is_flagged,
          is_answered = excluded.is_answered,
          is_draft = excluded.is_draft,
          has_attachments = CASE WHEN excluded.has_attachments = 1 THEN 1 ELSE messages.has_attachments END;`,
        [
          rowId,
          params.accountId,
          folderId,
          params.folderFullName,
          rec.remoteId,
          rec.uid,
          threadKey,
          rec.messageId,
          rec.inReplyTo,
          rec.references,
          rec.subject || '(No Subject)',
          fromName,
          fromEmail,
          JSON.stringify(rec.to),
          JSON.stringify(rec.cc),
          JSON.stringify(rec.replyTo),
          rec.snippet,
          rec.textPlain ?? '',
          rec.textHtml ?? '',
          rec.bodyLoaded ? 1 : 0,
          Math.round(rec.sentAt),
          Math.round(rec.receivedAt),
          rec.size,
          rec.isSeen ? 1 : 0,
          rec.isFlagged ? 1 : 0,
          rec.isAnswered ? 1 : 0,
          rec.isDraft ? 1 : 0,
          rec.hasAttachments ? 1 : 0,
          category,
          rec.listUnsubscribe,
          rec.listUnsubscribePost,
        ]
      );

      await db.runAsync('DELETE FROM messages_fts WHERE message_row_id = ?;', [rowId]);
      await db.runAsync(
        `INSERT INTO messages_fts (message_row_id, subject, from_name, from_email, snippet, text_plain)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [rowId, rec.subject || '', fromName, fromEmail, rec.snippet || '', rec.textPlain ?? '']
      );
    }

    await db.runAsync(
      `UPDATE folders
       SET uid_validity = ?,
           uid_next = ?,
           last_synced_uid = MAX(last_synced_uid, ?),
           total_count = ?,
           unread_count = ?,
           synced_at = ?
       WHERE account_id = ? AND full_name = ?;`,
      [
        params.uidValidity,
        params.uidNext,
        maxUid,
        params.totalCount,
        params.unreadCount,
        now,
        params.accountId,
        params.folderFullName,
      ]
    );
  });

  return params.messages.length;
}

export async function applySyncedFlagChanges(
  accountId: string,
  folderFullName: string,
  changes: Array<{
    uid: number;
    isSeen: boolean;
    isFlagged: boolean;
    isAnswered: boolean;
    isDeleted: boolean;
  }>
): Promise<void> {
  if (changes.length === 0) return;
  const db = await getDatabase();
  await runSerializedTransaction(async (db) => {
    for (const c of changes) {
      const rowId = makeMessageRowId(accountId, folderFullName, String(c.uid));
      if (c.isDeleted) {
        await db.runAsync('DELETE FROM messages_fts WHERE message_row_id = ?;', [rowId]);
        await db.runAsync('DELETE FROM messages WHERE id = ?;', [rowId]);
      } else {
        await db.runAsync(
          `UPDATE messages
           SET is_seen = ?, is_flagged = ?, is_answered = ?
           WHERE id = ?;`,
          [c.isSeen ? 1 : 0, c.isFlagged ? 1 : 0, c.isAnswered ? 1 : 0, rowId]
        );
      }
    }
  });
}

export async function getRecentUidsForFolder(
  accountId: string,
  folderFullName: string,
  limit = 80
): Promise<number[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ uid: number }>(
    `SELECT uid FROM messages
     WHERE account_id = ? AND folder_name = ? AND uid > 0
     ORDER BY received_at DESC
     LIMIT ?;`,
    [accountId, folderFullName, limit]
  );
  return rows.map((r) => r.uid);
}

export async function saveMessageBodyCache(
  accountId: string,
  folderFullName: string,
  body: NormalizedMessageBody
): Promise<void> {
  const db = await getDatabase();
  const rowId = makeMessageRowId(accountId, folderFullName, body.remoteId);
  const nonInlineAttachments = body.attachments.filter((a) => !a.isInline);

  await runSerializedTransaction(async (db) => {
    await db.runAsync(
      `UPDATE messages
       SET snippet = CASE WHEN ? != '' THEN ? ELSE snippet END,
           text_plain = ?,
           text_html = ?,
           body_loaded = 1,
           has_attachments = CASE WHEN ? > 0 THEN 1 ELSE has_attachments END,
           headers_json = ?,
           inline_images_json = ?
       WHERE id = ?;`,
      [
        body.snippet,
        body.snippet,
        body.textPlain,
        body.textHtml,
        nonInlineAttachments.length,
        JSON.stringify(body.headers),
        JSON.stringify(body.inlineImages),
        rowId,
      ]
    );

    const existing = await db.getFirstAsync<{
      subject: string;
      from_name: string;
      from_email: string;
    }>('SELECT subject, from_name, from_email FROM messages WHERE id = ?;', [rowId]);

    if (existing) {
      await db.runAsync('DELETE FROM messages_fts WHERE message_row_id = ?;', [rowId]);
      await db.runAsync(
        `INSERT INTO messages_fts (message_row_id, subject, from_name, from_email, snippet, text_plain)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [
          rowId,
          existing.subject,
          existing.from_name,
          existing.from_email,
          body.snippet,
          body.textPlain.slice(0, 20_000),
        ]
      );
    }

    if (existing) for (const att of body.attachments) {
      const attId = `${rowId}::part_${att.partIndex}`;
      await db.runAsync(
        `INSERT INTO attachments (
          id, message_id, account_id, folder_name, remote_id, uid, part_index,
          file_name, mime_type, size_bytes, content_id, is_inline
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(message_id, part_index) DO UPDATE SET
          file_name = excluded.file_name,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes;`,
        [
          attId,
          rowId,
          accountId,
          folderFullName,
          att.remoteAttachmentId ?? body.remoteId,
          body.uid,
          att.partIndex,
          att.fileName,
          att.mimeType,
          att.size,
          att.contentId,
          att.isInline ? 1 : 0,
        ]
      );
    }
  });
}

interface MessageRow {
  id: string;
  account_id: string;
  folder_id: string;
  folder_name: string;
  remote_id: string;
  uid: number;
  thread_key: string;
  thread_count?: number;
  message_id: string;
  in_reply_to: string;
  references_hdr: string;
  subject: string;
  from_name: string;
  from_email: string;
  to_json: string;
  cc_json: string;
  reply_to_json: string;
  snippet: string;
  text_plain: string;
  text_html: string;
  body_loaded: number;
  sent_at: number;
  received_at: number;
  size_bytes: number;
  is_seen: number;
  is_flagged: number;
  flag_color: string;
  is_answered: number;
  is_draft: number;
  has_attachments: number;
  category: string;
  list_unsubscribe: string;
  list_unsubscribe_post: string;
  snoozed_until: number | null;
  is_muted: number;
  is_watched: number;
  headers_json: string;
  inline_images_json: string;
}

function mapMessageRow(r: MessageRow): MailMessage {
  return {
    id: r.id,
    accountId: r.account_id,
    folderId: r.folder_id,
    folderName: r.folder_name,
    remoteId: r.remote_id,
    uid: r.uid,
    threadKey: r.thread_key,
    threadCount: r.thread_count ?? 1,
    messageId: r.message_id,
    inReplyTo: r.in_reply_to,
    referencesHdr: r.references_hdr,
    subject: r.subject,
    fromName: r.from_name,
    fromEmail: r.from_email,
    toList: safeParseJson<EmailParticipant[]>(r.to_json, []),
    ccList: safeParseJson<EmailParticipant[]>(r.cc_json, []),
    replyToList: safeParseJson<EmailParticipant[]>(r.reply_to_json, []),
    snippet: r.snippet,
    textPlain: r.text_plain,
    textHtml: r.text_html,
    bodyLoaded: r.body_loaded === 1,
    sentAt: r.sent_at,
    receivedAt: r.received_at,
    sizeBytes: r.size_bytes,
    isSeen: r.is_seen === 1,
    isFlagged: r.is_flagged === 1,
    flagColor: (r.flag_color as FlagColor) || 'orange',
    isAnswered: r.is_answered === 1,
    isDraft: r.is_draft === 1,
    hasAttachments: r.has_attachments === 1,
    category: (r.category as MailCategory) || 'primary',
    listUnsubscribe: r.list_unsubscribe,
    listUnsubscribePost: r.list_unsubscribe_post,
    snoozedUntil: r.snoozed_until,
    isMuted: r.is_muted === 1,
    isWatched: r.is_watched === 1,
    headers: safeParseJson<Record<string, string>>(r.headers_json, {}),
    inlineImages: safeParseJson<Record<string, string>>(r.inline_images_json, {}),
  };
}

export async function queryMessages(
  filter: MailboxFilter,
  options?: {
    category?: MailCategory | 'all';
    unreadOnly?: boolean;
    limit?: number;
    organizeByThread?: boolean;
  }
): Promise<MailMessage[]> {
  const db = await getDatabase();
  const limit = options?.limit ?? 150;
  const whereParts: string[] = [
    'm.from_email NOT IN (SELECT sender_email FROM sender_overrides WHERE is_blocked = 1)',
  ];
  const params: (string | number)[] = [];

  if (filter.kind === 'folder') {
    whereParts.push('m.account_id = ? AND m.folder_name = ?');
    params.push(filter.accountId, filter.folderFullName);
  } else {
    switch (filter.smartId) {
      case 'all_inboxes':
        whereParts.push("UPPER(m.folder_name) = 'INBOX' AND (m.snoozed_until IS NULL OR m.snoozed_until <= ?)");
        params.push(Date.now());
        break;
      case 'unread':
        whereParts.push("UPPER(m.folder_name) = 'INBOX' AND m.is_seen = 0");
        break;
      case 'flagged':
        whereParts.push('m.is_flagged = 1');
        break;
      case 'attachments':
        whereParts.push('m.has_attachments = 1');
        break;
      case 'vip':
        whereParts.push('m.from_email IN (SELECT email FROM vip_senders)');
        break;
      case 'to_cc':
        whereParts.push("UPPER(m.folder_name) = 'INBOX' AND (m.to_json LIKE '%' || (SELECT email FROM accounts WHERE id = m.account_id) || '%' OR m.cc_json LIKE '%' || (SELECT email FROM accounts WHERE id = m.account_id) || '%')");
        break;
      case 'remind_me':
        whereParts.push('m.snoozed_until IS NOT NULL AND m.snoozed_until > ?');
        params.push(Date.now());
        break;
      case 'send_later':
        return [];
    }
  }

  if (options?.category && options.category !== 'all') {
    whereParts.push('m.category = ?');
    params.push(options.category);
  }
  if (options?.unreadOnly) {
    whereParts.push('m.is_seen = 0');
  }

  const whereClause = `WHERE ${whereParts.join(' AND ')}`;
  params.push(limit * 2);

  const rows = await db.getAllAsync<MessageRow>(
    `SELECT
       m.id, m.account_id, m.folder_id, m.folder_name, m.remote_id, m.uid,
       m.thread_key, m.message_id, m.in_reply_to, m.references_hdr,
       m.subject, m.from_name, m.from_email, m.to_json, m.cc_json, m.reply_to_json,
       m.snippet, SUBSTR(m.text_plain, 1, 1800) AS text_plain, '' AS text_html,
       m.body_loaded, m.sent_at, m.received_at, m.size_bytes,
       m.is_seen, m.is_flagged, m.flag_color, m.is_answered, m.is_draft,
       m.has_attachments, m.category, m.list_unsubscribe, m.list_unsubscribe_post,
       m.snoozed_until, m.is_muted, m.is_watched,
       '{}' AS headers_json, '{}' AS inline_images_json,
       (SELECT COUNT(*) FROM messages m2 WHERE m2.account_id = m.account_id AND m2.thread_key = m.thread_key) AS thread_count
     FROM messages m
     ${whereClause}
     ORDER BY m.received_at DESC
     LIMIT ?;`,
    params
  );

  // Respect user's `Organize by Thread` setting cleanly!
  if (options?.organizeByThread === false) {
    return rows.slice(0, limit).map((r) => ({ ...mapMessageRow(r), threadCount: 1 }));
  }

  // Authentic Apple Mail thread collapsing: keep latest message per (account_id, thread_key)
  // while preserving unread state if ANY message in that thread is unread.
  const seenThreads = new Map<string, MailMessage>();
  const grouped: MailMessage[] = [];
  for (const r of rows) {
    const mapped = mapMessageRow(r);
    const key = `${mapped.accountId}::${mapped.threadKey}`;
    const existing = seenThreads.get(key);
    if (!existing) {
      seenThreads.set(key, mapped);
      grouped.push(mapped);
    } else {
      if (!mapped.isSeen && existing.isSeen) {
        existing.isSeen = false;
      }
      if (mapped.isFlagged && !existing.isFlagged) {
        existing.isFlagged = true;
      }
      if (mapped.hasAttachments && !existing.hasAttachments) {
        existing.hasAttachments = true;
      }
      if (!existing.snippet && mapped.snippet) {
        existing.snippet = mapped.snippet;
      }
    }
    if (grouped.length >= limit) break;
  }
  return grouped;
}

export async function getMessagesNeedingSnippet(
  accountId: string,
  folderFullName: string,
  limit = 18
): Promise<Array<{ id: string; uid: number; remoteId: string; folderName: string }>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    uid: number;
    remote_id: string;
    folder_name: string;
  }>(
    `SELECT id, uid, remote_id, folder_name
     FROM messages
     WHERE account_id = ? AND folder_name = ? AND (snippet = '' OR body_loaded = 0)
     ORDER BY received_at DESC
     LIMIT ?;`,
    [accountId, folderFullName, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    uid: r.uid,
    remoteId: r.remote_id,
    folderName: r.folder_name,
  }));
}

export async function getMessageById(id: string): Promise<MailMessage | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<MessageRow>(
    `SELECT m.*,
       (SELECT COUNT(DISTINCT CASE WHEN TRIM(m2.message_id) != '' THEN LOWER(TRIM(m2.message_id)) ELSE (LOWER(m2.from_email) || '|' || CAST(m2.received_at / 5000 AS INTEGER) || '|' || LOWER(TRIM(m2.subject))) END) FROM messages m2 WHERE m2.account_id = m.account_id AND m2.thread_key = m.thread_key) AS thread_count
     FROM messages m WHERE m.id = ?;`,
    [id]
  );
  return row ? mapMessageRow(row) : null;
}

export async function getMessagesByIds(ids: string[]): Promise<MailMessage[]> {
  if (ids.length === 0) return [];
  const db = await getDatabase();
  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.getAllAsync<MessageRow>(
    `SELECT m.*,
       (SELECT COUNT(DISTINCT CASE WHEN TRIM(m2.message_id) != '' THEN LOWER(TRIM(m2.message_id)) ELSE (LOWER(m2.from_email) || '|' || CAST(m2.received_at / 5000 AS INTEGER) || '|' || LOWER(TRIM(m2.subject))) END) FROM messages m2 WHERE m2.account_id = m.account_id AND m2.thread_key = m.thread_key) AS thread_count
     FROM messages m WHERE m.id IN (${placeholders});`,
    ids
  );
  return rows.map(mapMessageRow);
}

export async function listAttachmentsForMessage(messageId: string): Promise<MailAttachment[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    message_id: string;
    account_id: string;
    folder_name: string;
    remote_id: string;
    uid: number;
    part_index: number;
    file_name: string;
    mime_type: string;
    size_bytes: number;
    content_id: string;
    is_inline: number;
    local_path: string | null;
    downloaded: number;
  }>('SELECT * FROM attachments WHERE message_id = ? AND is_inline = 0 ORDER BY part_index ASC;', [
    messageId,
  ]);
  return rows.map((r) => ({
    id: r.id,
    messageId: r.message_id,
    accountId: r.account_id,
    folderName: r.folder_name,
    remoteId: r.remote_id,
    uid: r.uid,
    partIndex: r.part_index,
    fileName: r.file_name,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    contentId: r.content_id,
    isInline: r.is_inline === 1,
    localPath: r.local_path,
    downloaded: r.downloaded === 1,
  }));
}

export async function searchMessagesAdvanced(
  rawQuery: string,
  tokens: SearchFilterTokens,
  currentFilter?: MailboxFilter,
  limit = 80
): Promise<MailMessage[]> {
  const db = await getDatabase();
  const trimmed = rawQuery.trim();
  const whereParts: string[] = [];
  const params: (string | number)[] = [];

  // Parse inline Apple Mail prefixes like To:alex From:john Subject:invoice
  let toTerm = '';
  let fromTerm = '';
  let subjectTerm = '';
  const freeTerms: string[] = [];

  for (const part of trimmed.split(/\s+/).filter(Boolean)) {
    const lower = part.toLowerCase();
    if (lower.startsWith('to:') && part.length > 3) {
      toTerm = part.slice(3);
    } else if (lower.startsWith('from:') && part.length > 5) {
      fromTerm = part.slice(5);
    } else if (lower.startsWith('subject:') && part.length > 8) {
      subjectTerm = part.slice(8);
    } else {
      freeTerms.push(part);
    }
  }

  if (tokens.unreadOnly) whereParts.push('m.is_seen = 0');
  if (tokens.flaggedOnly) whereParts.push('m.is_flagged = 1');
  if (tokens.hasAttachments) whereParts.push('m.has_attachments = 1');
  if (toTerm) {
    const tLike = `%${toTerm.toLowerCase()}%`;
    whereParts.push('(LOWER(m.to_json) LIKE ? OR LOWER(m.cc_json) LIKE ?)');
    params.push(tLike, tLike);
  }
  if (fromTerm) {
    whereParts.push('(LOWER(m.from_name) LIKE ? OR LOWER(m.from_email) LIKE ?)');
    params.push(`%${fromTerm.toLowerCase()}%`, `%${fromTerm.toLowerCase()}%`);
  }
  if (subjectTerm) {
    whereParts.push('LOWER(m.subject) LIKE ?');
    params.push(`%${subjectTerm.toLowerCase()}%`);
  }

  // Targeted GlassTabBar field filter (`To`, `From`, `Subject`, `Body`)
  const fieldFilter = tokens.field ?? null;
  if (fieldFilter && freeTerms.length > 0) {
    for (const term of freeTerms) {
      const like = `%${term.toLowerCase()}%`;
      if (fieldFilter === 'to') {
        whereParts.push('(LOWER(m.to_json) LIKE ? OR LOWER(m.cc_json) LIKE ?)');
        params.push(like, like);
      } else if (fieldFilter === 'from') {
        whereParts.push('(LOWER(m.from_name) LIKE ? OR LOWER(m.from_email) LIKE ?)');
        params.push(like, like);
      } else if (fieldFilter === 'subject') {
        whereParts.push('LOWER(m.subject) LIKE ?');
        params.push(like);
      } else if (fieldFilter === 'body') {
        whereParts.push('(LOWER(m.text_plain) LIKE ? OR LOWER(m.snippet) LIKE ?)');
        params.push(like, like);
      }
    }
    freeTerms.length = 0;
  }
  if (tokens.scope === 'current' && currentFilter?.kind === 'folder') {
    whereParts.push('m.account_id = ? AND m.folder_name = ?');
    params.push(currentFilter.accountId, currentFilter.folderFullName);
  }

  const ftsQuery = freeTerms
    .join(' ')
    .replace(/['"*()[\]{}:^~]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length > 0)
    .map((tok) => `${tok}*`)
    .join(' AND ');

  const collapseByThread = (rawRows: MessageRow[]): MailMessage[] => {
    const seenThreads = new Map<string, MailMessage>();
    const grouped: MailMessage[] = [];
    for (const r of rawRows) {
      const mapped = mapMessageRow(r);
      const key = `${mapped.accountId}::${mapped.threadKey}`;
      const existing = seenThreads.get(key);
      if (!existing) {
        seenThreads.set(key, mapped);
        grouped.push(mapped);
      } else {
        if (!mapped.isSeen && existing.isSeen) existing.isSeen = false;
        if (mapped.isFlagged && !existing.isFlagged) existing.isFlagged = true;
        if (mapped.hasAttachments && !existing.hasAttachments) existing.hasAttachments = true;
        if (!existing.snippet && mapped.snippet) existing.snippet = mapped.snippet;
      }
      if (grouped.length >= limit) break;
    }
    return grouped;
  };

  if (ftsQuery) {
    const extraWhere = whereParts.length > 0 ? `AND ${whereParts.join(' AND ')}` : '';
    const rows = await db.getAllAsync<MessageRow>(
      `SELECT m.*,
         (SELECT COUNT(DISTINCT CASE WHEN TRIM(m2.message_id) != '' THEN LOWER(TRIM(m2.message_id)) ELSE (LOWER(m2.from_email) || '|' || CAST(m2.received_at / 5000 AS INTEGER) || '|' || LOWER(TRIM(m2.subject))) END) FROM messages m2 WHERE m2.account_id = m.account_id AND m2.thread_key = m.thread_key) AS thread_count
       FROM messages_fts f
       INNER JOIN messages m ON m.id = f.message_row_id
       WHERE messages_fts MATCH ? ${extraWhere}
       ORDER BY m.received_at DESC
       LIMIT ?;`,
      [ftsQuery, ...params, limit * 2]
    );
    return collapseByThread(rows);
  }

  if (whereParts.length === 0) return [];
  const rows = await db.getAllAsync<MessageRow>(
    `SELECT m.*,
       (SELECT COUNT(DISTINCT CASE WHEN TRIM(m2.message_id) != '' THEN LOWER(TRIM(m2.message_id)) ELSE (LOWER(m2.from_email) || '|' || CAST(m2.received_at / 5000 AS INTEGER) || '|' || LOWER(TRIM(m2.subject))) END) FROM messages m2 WHERE m2.account_id = m.account_id AND m2.thread_key = m.thread_key) AS thread_count
     FROM messages m
     WHERE ${whereParts.join(' AND ')}
     ORDER BY m.received_at DESC
     LIMIT ?;`,
    [...params, limit * 2]
  );
  return collapseByThread(rows);
}

export async function getSmartMailboxCounts(): Promise<SmartMailboxCounts> {
  const db = await getDatabase();
  const now = Date.now();
  const [inboxFolders, localInboxRows, vip, flagged, attachments, toCc, remindMe, sendLater] =
    await Promise.all([
      db.getAllAsync<{ account_id: string; unread_count: number }>(
        "SELECT account_id, unread_count FROM folders WHERE special_use = 'inbox' OR UPPER(name) = 'INBOX' OR UPPER(full_name) = 'INBOX';"
      ),
      db.getAllAsync<{ account_id: string; cnt: number }>(
        "SELECT account_id, COUNT(*) AS cnt FROM messages WHERE UPPER(folder_name) = 'INBOX' AND is_seen = 0 AND (snoozed_until IS NULL OR snoozed_until <= ?) GROUP BY account_id;",
        [now]
      ),
      db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM messages WHERE from_email IN (SELECT email FROM vip_senders) AND is_seen = 0;'
      ),
      db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM messages WHERE is_flagged = 1;'
      ),
      db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM messages WHERE has_attachments = 1;'
      ),
      db.getFirstAsync<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM messages m INNER JOIN accounts a ON a.id = m.account_id WHERE UPPER(m.folder_name) = 'INBOX' AND m.is_seen = 0 AND (INSTR(LOWER(m.to_json), LOWER(a.email)) > 0 OR INSTR(LOWER(m.cc_json), LOWER(a.email)) > 0);"
      ),
      db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM messages WHERE snoozed_until IS NOT NULL AND snoozed_until > ?;',
        [now]
      ),
      db.getFirstAsync<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM outbox_queue WHERE status = 'scheduled';"
      ),
    ]);

  // Mathematically consistent per-account Inbox Unread reconciliation:
  // `All Inboxes` ALWAYS equals the exact sum of every account's Inbox unread count!
  const localByAcc = new Map<string, number>();
  for (const r of localInboxRows) {
    localByAcc.set(r.account_id, r.cnt ?? 0);
  }
  const folderByAcc = new Map<string, number>();
  for (const f of inboxFolders) {
    const prev = folderByAcc.get(f.account_id) ?? 0;
    folderByAcc.set(f.account_id, Math.max(prev, f.unread_count ?? 0));
  }
  const allAccIds = new Set<string>([...localByAcc.keys(), ...folderByAcc.keys()]);
  let totalInboxUnread = 0;
  for (const accId of allAccIds) {
    const folderVal = folderByAcc.get(accId);
    const localVal = localByAcc.get(accId) ?? 0;
    totalInboxUnread += folderVal !== undefined ? Math.max(folderVal, localVal) : localVal;
  }

  return {
    all_inboxes: totalInboxUnread,
    vip: vip?.cnt ?? 0,
    flagged: flagged?.cnt ?? 0,
    unread: totalInboxUnread,
    attachments: attachments?.cnt ?? 0,
    to_cc: toCc?.cnt ?? 0,
    remind_me: remindMe?.cnt ?? 0,
    send_later: sendLater?.cnt ?? 0,
  };
}

export async function listVipEmails(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ email: string }>('SELECT email FROM vip_senders;');
  return rows.map((r) => r.email.toLowerCase());
}

export async function toggleVipSenderLocal(email: string, name: string): Promise<boolean> {
  const db = await getDatabase();
  const clean = email.trim().toLowerCase();
  const existing = await db.getFirstAsync<{ email: string }>(
    'SELECT email FROM vip_senders WHERE email = ?;',
    [clean]
  );
  if (existing) {
    await db.runAsync('DELETE FROM vip_senders WHERE email = ?;', [clean]);
    return false;
  }
  await db.runAsync('INSERT INTO vip_senders (email, name, added_at) VALUES (?, ?, ?);', [
    clean,
    name,
    Date.now(),
  ]);
  return true;
}

export async function setMessageSeenLocal(messageId: string, isSeen: boolean): Promise<void> {
  const db = await getDatabase();
  const prev = await db.getFirstAsync<{ account_id: string; folder_name: string; is_seen: number }>(
    'SELECT account_id, folder_name, is_seen FROM messages WHERE id = ?;',
    [messageId]
  );
  await db.runAsync('UPDATE messages SET is_seen = ? WHERE id = ?;', [isSeen ? 1 : 0, messageId]);
  if (prev && (prev.is_seen === 1) !== isSeen) {
    const delta = isSeen ? -1 : 1;
    await db.runAsync(
      'UPDATE folders SET unread_count = MAX(0, unread_count + ?) WHERE account_id = ? AND full_name = ?;',
      [delta, prev.account_id, prev.folder_name]
    );
  }
}

export async function setMessageFlaggedLocal(
  messageId: string,
  isFlagged: boolean,
  flagColor: FlagColor = 'orange'
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE messages SET is_flagged = ?, flag_color = ? WHERE id = ?;', [
    isFlagged ? 1 : 0,
    flagColor,
    messageId,
  ]);
}

export async function setMessageSnoozeLocal(
  messageId: string,
  snoozedUntil: number | null
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE messages SET snoozed_until = ? WHERE id = ?;', [
    snoozedUntil,
    messageId,
  ]);
}

export async function setSenderBlockedLocal(senderEmail: string, blocked: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO sender_overrides (sender_email, is_blocked, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(sender_email) DO UPDATE SET
       is_blocked = excluded.is_blocked,
       updated_at = excluded.updated_at;`,
    [senderEmail.trim().toLowerCase(), blocked ? 1 : 0, Date.now()]
  );
}

export async function moveMessageLocal(
  messageId: string,
  targetFolderFullName: string
): Promise<void> {
  const db = await getDatabase();
  const msg = await getMessageById(messageId);
  if (!msg) return;
  const targetFolderId = makeFolderId(msg.accountId, targetFolderFullName);
  const newRowId = makeMessageRowId(msg.accountId, targetFolderFullName, msg.remoteId);

  await runSerializedTransaction(async (db) => {
    await db.runAsync(
      `INSERT OR IGNORE INTO folders (id, account_id, remote_id, name, full_name, delimiter, special_use, holds_messages)
       VALUES (?, ?, ?, ?, ?, '/', 'custom', 1);`,
      [targetFolderId, msg.accountId, targetFolderFullName, targetFolderFullName, targetFolderFullName]
    );
    if (newRowId === messageId) {
      await db.runAsync(
        'UPDATE messages SET folder_id = ?, folder_name = ? WHERE id = ?;',
        [targetFolderId, targetFolderFullName, messageId]
      );
      return;
    }
    await db.runAsync('DELETE FROM messages_fts WHERE message_row_id = ?;', [messageId]);
    await db.runAsync('DELETE FROM messages_fts WHERE message_row_id = ?;', [newRowId]);
    await db.runAsync('DELETE FROM messages WHERE id = ?;', [newRowId]);
    // Insert copied parent row FIRST so child rows in `attachments` & `otp_records` can migrate with PRAGMA foreign_keys=ON!
    await db.runAsync(
      `INSERT OR REPLACE INTO messages (
        id, account_id, folder_id, folder_name, remote_id, uid, thread_key,
        message_id, in_reply_to, references_hdr, subject,
        from_name, from_email, to_json, cc_json, reply_to_json,
        snippet, text_plain, text_html, body_loaded,
        sent_at, received_at, size_bytes,
        is_seen, is_flagged, flag_color, is_answered, is_draft,
        has_attachments, category, list_unsubscribe, list_unsubscribe_post,
        snoozed_until, is_muted, is_watched, headers_json, inline_images_json
      )
      SELECT
        ?, account_id, ?, ?, remote_id, uid, thread_key,
        message_id, in_reply_to, references_hdr, subject,
        from_name, from_email, to_json, cc_json, reply_to_json,
        snippet, text_plain, text_html, body_loaded,
        sent_at, received_at, size_bytes,
        is_seen, is_flagged, flag_color, is_answered, is_draft,
        has_attachments, category, list_unsubscribe, list_unsubscribe_post,
        snoozed_until, is_muted, is_watched, headers_json, inline_images_json
      FROM messages WHERE id = ?;`,
      [newRowId, targetFolderId, targetFolderFullName, messageId]
    );
    await db.runAsync(
      `UPDATE OR REPLACE attachments
       SET id = ? || '::part_' || part_index, message_id = ?, folder_name = ?
       WHERE message_id = ?;`,
      [newRowId, newRowId, targetFolderFullName, messageId]
    );
    await db.runAsync(
      'UPDATE OR IGNORE otp_records SET message_id = ? WHERE message_id = ?;',
      [newRowId, messageId]
    );
    await db.runAsync('DELETE FROM messages WHERE id = ?;', [messageId]);
    await db.runAsync(
      `INSERT INTO messages_fts (message_row_id, subject, from_name, from_email, snippet, text_plain)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [newRowId, msg.subject, msg.fromName, msg.fromEmail, msg.snippet, msg.textPlain]
    );
    if (!msg.isSeen && msg.folderName !== targetFolderFullName) {
      await db.runAsync(
        'UPDATE folders SET unread_count = MAX(0, unread_count - 1) WHERE account_id = ? AND full_name = ?;',
        [msg.accountId, msg.folderName]
      );
      await db.runAsync(
        'UPDATE folders SET unread_count = unread_count + 1 WHERE account_id = ? AND full_name = ?;',
        [msg.accountId, targetFolderFullName]
      );
    }
  });
}

export async function deleteMessageLocal(messageId: string): Promise<void> {
  const db = await getDatabase();
  const prev = await db.getFirstAsync<{ account_id: string; folder_name: string; is_seen: number }>(
    'SELECT account_id, folder_name, is_seen FROM messages WHERE id = ?;',
    [messageId]
  );
  await runSerializedTransaction(async (db) => {
    await db.runAsync('DELETE FROM messages_fts WHERE message_row_id = ?;', [messageId]);
    await db.runAsync('DELETE FROM messages WHERE id = ?;', [messageId]);
    if (prev && prev.is_seen === 0) {
      await db.runAsync(
        'UPDATE folders SET unread_count = MAX(0, unread_count - 1) WHERE account_id = ? AND full_name = ?;',
        [prev.account_id, prev.folder_name]
      );
    }
  });
}

export async function listAllAttachmentsForMessage(messageId: string): Promise<MailAttachment[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    message_id: string;
    account_id: string;
    folder_name: string;
    remote_id: string;
    uid: number;
    part_index: number;
    file_name: string;
    mime_type: string;
    size_bytes: number;
    content_id: string;
    is_inline: number;
    local_path: string | null;
    downloaded: number;
  }>('SELECT * FROM attachments WHERE message_id = ? ORDER BY part_index ASC;', [messageId]);
  return rows.map((r) => ({
    id: r.id,
    messageId: r.message_id,
    accountId: r.account_id,
    folderName: r.folder_name,
    remoteId: r.remote_id,
    uid: r.uid,
    partIndex: r.part_index,
    fileName: r.file_name,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    contentId: r.content_id,
    isInline: r.is_inline === 1,
    localPath: r.local_path,
    downloaded: r.downloaded === 1,
  }));
}

export async function reclassifyHumanRepliesToPrimary(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE messages
     SET category = 'primary'
     WHERE category = 'transactions'
       AND (
         LOWER(TRIM(subject)) LIKE 're:%'
         OR LOWER(TRIM(subject)) LIKE 'fw:%'
         OR LOWER(TRIM(subject)) LIKE 'fwd:%'
         OR LOWER(TRIM(subject)) LIKE 're[%'
         OR LOWER(TRIM(subject)) LIKE 'fw[%'
       )
       AND LOWER(from_email) NOT LIKE '%noreply%'
       AND LOWER(from_email) NOT LIKE '%no-reply%'
       AND LOWER(from_email) NOT LIKE '%alert%'
       AND LOWER(from_email) NOT LIKE '%notification%'
       AND list_unsubscribe = ''
       AND from_email NOT IN (SELECT sender_email FROM sender_overrides WHERE category IS NOT NULL);`
  );
}

export interface AffectedRemoteMessage {
  accountId: string;
  folderName: string;
  uid: number;
  remoteId: string;
}

export async function setThreadsSeenLocal(
  items: Array<{ id: string; accountId: string; folderName: string; threadKey: string }>,
  isSeen: boolean
): Promise<AffectedRemoteMessage[]> {
  if (items.length === 0) return [];
  const seenInt = isSeen ? 1 : 0;

  return runSerializedTransaction(async (db) => {
    const affected: AffectedRemoteMessage[] = [];
    const seenRowIds = new Set<string>();
    const touchedFolders = new Map<string, { accountId: string; folderName: string }>();
    const processedThreads = new Set<string>();

    for (const item of items) {
      const tKey = `${item.accountId}::${item.threadKey}`;
      if (item.threadKey && !processedThreads.has(tKey)) {
        processedThreads.add(tKey);
        const rows = await db.getAllAsync<{
          id: string;
          account_id: string;
          folder_name: string;
          uid: number;
          remote_id: string;
        }>(
          `SELECT id, account_id, folder_name, uid, remote_id
           FROM messages
           WHERE account_id = ? AND thread_key = ? AND is_seen != ?;`,
          [item.accountId, item.threadKey, seenInt]
        );
        for (const r of rows) {
          if (!seenRowIds.has(r.id)) {
            seenRowIds.add(r.id);
            affected.push({
              accountId: r.account_id,
              folderName: r.folder_name,
              uid: r.uid,
              remoteId: r.remote_id,
            });
            touchedFolders.set(`${r.account_id}::${r.folder_name}`, {
              accountId: r.account_id,
              folderName: r.folder_name,
            });
          }
        }
        await db.runAsync(
          'UPDATE messages SET is_seen = ? WHERE account_id = ? AND thread_key = ?;',
          [seenInt, item.accountId, item.threadKey]
        );
      } else if (!seenRowIds.has(item.id)) {
        const r = await db.getFirstAsync<{
          id: string;
          account_id: string;
          folder_name: string;
          uid: number;
          remote_id: string;
        }>(
          'SELECT id, account_id, folder_name, uid, remote_id FROM messages WHERE id = ?;',
          [item.id]
        );
        if (r) {
          seenRowIds.add(r.id);
          affected.push({
            accountId: r.account_id,
            folderName: r.folder_name,
            uid: r.uid,
            remoteId: r.remote_id,
          });
          touchedFolders.set(`${r.account_id}::${r.folder_name}`, {
            accountId: r.account_id,
            folderName: r.folder_name,
          });
        }
        await db.runAsync('UPDATE messages SET is_seen = ? WHERE id = ?;', [seenInt, item.id]);
      }
    }

    // Recompute exact unread_count for every touched folder so Mailboxes & All Inboxes stay 100% accurate!
    for (const f of touchedFolders.values()) {
      const cntRow = await db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM messages WHERE account_id = ? AND folder_name = ? AND is_seen = 0;',
        [f.accountId, f.folderName]
      );
      await db.runAsync(
        'UPDATE folders SET unread_count = ? WHERE account_id = ? AND full_name = ?;',
        [cntRow?.cnt ?? 0, f.accountId, f.folderName]
      );
    }

    return affected;
  });
}

export interface SenderMailStats {
  totalCount: number;
  unreadCount: number;
  latestAt: number | null;
  latestSubject: string;
  extractedPhones: string[];
}

export async function getSenderMailStats(email: string): Promise<SenderMailStats> {
  const db = await getDatabase();
  const clean = email.trim().toLowerCase();
  if (!clean) {
    return { totalCount: 0, unreadCount: 0, latestAt: null, latestSubject: '', extractedPhones: [] };
  }
  const [agg, latest, recentSamples] = await Promise.all([
    db.getFirstAsync<{ total: number; unread: number }>(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN is_seen = 0 THEN 1 ELSE 0 END) AS unread
       FROM messages
       WHERE LOWER(from_email) = ? OR LOWER(to_json) LIKE ?;`,
      [clean, `%${clean}%`]
    ),
    db.getFirstAsync<{ received_at: number; subject: string }>(
      `SELECT received_at, subject
       FROM messages
       WHERE LOWER(from_email) = ? OR LOWER(to_json) LIKE ?
       ORDER BY received_at DESC
       LIMIT 1;`,
      [clean, `%${clean}%`]
    ),
    db.getAllAsync<{ snippet: string; text_plain: string }>(
      `SELECT snippet, text_plain
       FROM messages
       WHERE LOWER(from_email) = ?
       ORDER BY received_at DESC
       LIMIT 6;`,
      [clean]
    ),
  ]);

  const phoneSet = new Set<string>();
  const seenKeys = new Set<string>();
  const labeledPhoneRe =
    /(?:ph(?:one)?|mob(?:ile)?|tel(?:ephone)?|cell|call|whatsapp|wa|contact|\b[mp])\s*[:.\-\/]?\s*(?:\+91[\s\-]?|0)?([6-9]\d{9})\b/gi;
  const intlPhoneRe = /\+91[\s\-]?([6-9]\d{9})\b/g;

  for (const row of recentSamples) {
    const ownBody = stripQuotedEmailReply(row.text_plain || '').slice(0, 1000);
    const ownSnip = stripQuotedEmailReply(row.snippet || '').slice(0, 350);
    const blob = `${ownBody} ${ownSnip}`;
    for (const re of [labeledPhoneRe, intlPhoneRe]) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(blob)) !== null) {
        const ten = m[1];
        if (ten && !seenKeys.has(ten)) {
          seenKeys.add(ten);
          phoneSet.add(`+91 ${ten.slice(0, 5)} ${ten.slice(5)}`);
        }
        if (phoneSet.size >= 2) break;
      }
      if (phoneSet.size >= 2) break;
    }
    if (phoneSet.size >= 2) break;
  }

  return {
    totalCount: agg?.total ?? 0,
    unreadCount: agg?.unread ?? 0,
    latestAt: latest?.received_at ?? null,
    latestSubject: latest?.subject ?? '',
    extractedPhones: Array.from(phoneSet),
  };
}

export async function loadCustomSenderAvatars(): Promise<Record<string, string>> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'custom_sender_avatars_v1';"
  );
  if (!row) return {};
  return safeParseJson<Record<string, string>>(row.value, {});
}

export async function saveCustomSenderAvatar(email: string, uri: string | null): Promise<void> {
  const db = await getDatabase();
  const clean = email.trim().toLowerCase();
  if (!clean) return;
  const current = await loadCustomSenderAvatars();
  if (uri) {
    current[clean] = uri;
  } else {
    delete current[clean];
  }
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('custom_sender_avatars_v1', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(current)]
  );
}

export async function loadBrandIconCacheDb(): Promise<Record<string, string>> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'brand_icon_cache_v9';"
  );
  if (!row) return {};
  return safeParseJson<Record<string, string>>(row.value, {});
}

export async function saveBrandIconCacheDb(map: Record<string, string>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('brand_icon_cache_v9', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(map)]
  );
}

export interface SavedAvatarWinner {
  uri: string;
  kind: 'custom' | 'contact' | 'profile' | 'brand_app' | 'brand_web';
}

export async function loadAvatarDiskCacheDb(): Promise<Record<string, string>> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'avatar_disk_cache_v1';"
  );
  if (!row) return {};
  return safeParseJson<Record<string, string>>(row.value, {});
}

export async function saveAvatarDiskCacheDb(map: Record<string, string>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('avatar_disk_cache_v1', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(map)]
  );
}

export async function loadSenderAvatarWinnersDb(): Promise<Record<string, SavedAvatarWinner>> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'sender_avatar_winners_v7';"
  );
  if (!row) return {};
  return safeParseJson<Record<string, SavedAvatarWinner>>(row.value, {});
}

export async function saveSenderAvatarWinnersDb(
  map: Record<string, SavedAvatarWinner>
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('sender_avatar_winners_v7', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(map)]
  );
}

export async function loadLinkedContactsDb(): Promise<Record<string, string>> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'linked_contacts_v2';"
  );
  if (!row) return {};
  return safeParseJson<Record<string, string>>(row.value, {});
}

export async function saveLinkedContactsDb(map: Record<string, string>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('linked_contacts_v2', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(map)]
  );
}

export async function loadFailedAvatarUrisDb(): Promise<string[]> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'failed_avatars_v1';"
  );
  if (!row) return [];
  const parsed = safeParseJson<string[]>(row.value, []);
  return Array.isArray(parsed) ? parsed : [];
}

export async function saveFailedAvatarUrisDb(uris: string[]): Promise<void> {
  const db = await getDatabase();
  // Cap at latest 600 failed URIs to keep app_settings lightweight
  const trimmed = uris.slice(-600);
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('failed_avatars_v1', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(trimmed)]
  );
}

export interface SavedAiBrandIdentity {
  isBrand: boolean;
  brandName: string;
  officialDomain: string;
  logoMode: 'app_store' | 'web_logo';
  appSearchQuery: string;
  updatedAt: number;
}

export async function loadAiBrandIdentityCacheDb(): Promise<Record<string, SavedAiBrandIdentity>> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'ai_brand_identity_v1';"
  );
  if (!row) return {};
  return safeParseJson<Record<string, SavedAiBrandIdentity>>(row.value, {});
}

export async function saveAiBrandIdentityCacheDb(
  map: Record<string, SavedAiBrandIdentity>
): Promise<void> {
  const db = await getDatabase();
  const entries = Object.entries(map)
    .sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0))
    .slice(0, 400);
  const trimmed: Record<string, SavedAiBrandIdentity> = {};
  for (const [k, v] of entries) trimmed[k] = v;
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES ('ai_brand_identity_v1', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [JSON.stringify(trimmed)]
  );
}

