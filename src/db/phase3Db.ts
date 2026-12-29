import * as Crypto from 'expo-crypto';
import { getDatabase, getMessagesByIds } from './database';
import type {
  ComposeAttachment,
  ComposeDraft,
  EmailParticipant,
  MailMessage,
  MailPriorityLevel,
  MailSensitivityLevel,
  OutboxQueueItem,
} from '../types/mail';

let phase3TablesReady = false;

export async function ensurePhase3Tables(): Promise<void> {
  if (phase3TablesReady) return;
  const db = await getDatabase();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS local_drafts (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'new',
      to_json TEXT NOT NULL DEFAULT '[]',
      cc_json TEXT NOT NULL DEFAULT '[]',
      bcc_json TEXT NOT NULL DEFAULT '[]',
      subject TEXT NOT NULL DEFAULT '',
      body_text TEXT NOT NULL DEFAULT '',
      body_html TEXT NOT NULL DEFAULT '',
      quoted_html TEXT NOT NULL DEFAULT '',
      in_reply_to TEXT NOT NULL DEFAULT '',
      references_hdr TEXT NOT NULL DEFAULT '',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL
    );
  `);
  phase3TablesReady = true;
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeThreadSubj(subject: string): string {
  return subject
    .replace(/^((\s*(re|fwd|fw)\s*:\s*)+)/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function queryThreadMessages(
  accountId: string,
  threadKey: string,
  subjectHint?: string
): Promise<MailMessage[]> {
  const db = await getDatabase();
  // Fast indexed lookup by (account_id, thread_key) — ZERO full-table scan, ZERO N+1 loop!
  const directRows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM messages
     WHERE account_id = ? AND thread_key = ?
     ORDER BY received_at ASC
     LIMIT 60;`,
    [accountId, threadKey]
  );

  const idSet = new Set(directRows.map((r) => r.id));

  // Optional subject match strictly filtered in SQL via LIKE (not full-table scan!)
  const normHint = subjectHint ? normalizeThreadSubj(subjectHint) : '';
  if (normHint.length >= 4 && normHint !== '(no subject)' && normHint !== 'no subject') {
    const subjRows = await db.getAllAsync<{ id: string; subject: string }>(
      `SELECT id, subject FROM messages
       WHERE account_id = ? AND LOWER(subject) LIKE ?
       ORDER BY received_at ASC
       LIMIT 30;`,
      [accountId, `%${normHint}%`]
    );
    for (const r of subjRows) {
      if (normalizeThreadSubj(r.subject) === normHint) {
        idSet.add(r.id);
      }
    }
  }

  const ids = Array.from(idSet);
  if (ids.length === 0) return [];
  const loaded = await getMessagesByIds(ids);

  // Deduplicate cross-folder IMAP/Gmail copies (e.g. INBOX + [Gmail]/All Mail + [Gmail]/Important)
  // while preserving genuinely distinct replies in a thread!
  const rankCopy = (m: MailMessage): number => {
    let score = 0;
    if ((m.folderName || '').toUpperCase() === 'INBOX') score += 100;
    if (m.bodyLoaded) score += 40;
    if (m.textHtml && m.textHtml.length > 0) score += 20;
    if (m.textPlain && m.textPlain.length > 0) score += 10;
    return score;
  };

  const dedupByMsgId = new Map<string, MailMessage>();
  const dedupByFingerprint = new Map<string, MailMessage>();
  const pickBetter = (prev: MailMessage, next: MailMessage): MailMessage =>
    rankCopy(next) > rankCopy(prev) ? next : prev;

  for (const m of loaded) {
    const cleanMid = (m.messageId || '').trim().replace(/^<|>$/g, '').toLowerCase();
    const timeBucket = Math.floor((m.receivedAt || 0) / 5000);
    const snipHead = (m.snippet || m.textPlain || '').replace(/\s+/g, ' ').trim().slice(0, 64).toLowerCase();
    const fp = `${(m.fromEmail || '').trim().toLowerCase()}|${timeBucket}|${normalizeThreadSubj(m.subject || '')}|${snipHead}`;

    if (cleanMid) {
      const prev = dedupByMsgId.get(cleanMid);
      const winner = prev ? pickBetter(prev, m) : m;
      dedupByMsgId.set(cleanMid, winner);
      const prevFp = dedupByFingerprint.get(fp);
      dedupByFingerprint.set(fp, prevFp ? pickBetter(prevFp, winner) : winner);
    } else {
      const prevFp = dedupByFingerprint.get(fp);
      dedupByFingerprint.set(fp, prevFp ? pickBetter(prevFp, m) : m);
    }
  }

  const uniqueMap = new Map<string, MailMessage>();
  for (const m of dedupByFingerprint.values()) {
    uniqueMap.set(m.id, m);
  }
  return Array.from(uniqueMap.values()).sort((a, b) => a.receivedAt - b.receivedAt);
}

export async function purgeEmptyLocalDrafts(): Promise<void> {
  await ensurePhase3Tables();
  const db = await getDatabase();
  await db.runAsync(
    `DELETE FROM local_drafts
     WHERE to_json = '[]'
       AND cc_json = '[]'
       AND bcc_json = '[]'
       AND TRIM(subject) = ''
       AND TRIM(body_text) = ''
       AND attachments_json = '[]';`
  );
}

export async function markAttachmentDownloaded(
  attachmentId: string,
  localPath: string,
  userOpened = true
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE attachments SET local_path = ?, downloaded = 1, user_opened = CASE WHEN ? = 1 THEN 1 ELSE user_opened END WHERE id = ?;',
    [localPath, userOpened ? 1 : 0, attachmentId]
  );
}

export async function upsertLocalDraft(draft: ComposeDraft): Promise<void> {
  await ensurePhase3Tables();
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO local_drafts (
      id, account_id, mode, to_json, cc_json, bcc_json,
      subject, body_text, body_html, quoted_html,
      in_reply_to, references_hdr, attachments_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      account_id = excluded.account_id,
      to_json = excluded.to_json,
      cc_json = excluded.cc_json,
      bcc_json = excluded.bcc_json,
      subject = excluded.subject,
      body_text = excluded.body_text,
      body_html = excluded.body_html,
      quoted_html = excluded.quoted_html,
      attachments_json = excluded.attachments_json,
      updated_at = excluded.updated_at;`,
    [
      draft.id,
      draft.accountId,
      draft.mode,
      JSON.stringify(draft.to),
      JSON.stringify(draft.cc),
      JSON.stringify(draft.bcc),
      draft.subject,
      draft.bodyText,
      draft.bodyHtml,
      draft.quotedHtml,
      draft.inReplyTo,
      draft.referencesHdr,
      JSON.stringify(draft.attachments),
      Date.now(),
    ]
  );
}

export async function listLocalDrafts(): Promise<ComposeDraft[]> {
  await ensurePhase3Tables();
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    account_id: string;
    mode: string;
    to_json: string;
    cc_json: string;
    bcc_json: string;
    subject: string;
    body_text: string;
    body_html: string;
    quoted_html: string;
    in_reply_to: string;
    references_hdr: string;
    attachments_json: string;
    updated_at: number;
  }>('SELECT * FROM local_drafts ORDER BY updated_at DESC;');

  return rows.map((r) => ({
    id: r.id,
    accountId: r.account_id,
    mode: (r.mode as ComposeDraft['mode']) || 'new',
    to: safeJson<string[]>(r.to_json, []),
    cc: safeJson<string[]>(r.cc_json, []),
    bcc: safeJson<string[]>(r.bcc_json, []),
    subject: r.subject,
    bodyText: r.body_text,
    bodyHtml: r.body_html,
    quotedHtml: r.quoted_html,
    inReplyTo: r.in_reply_to,
    referencesHdr: r.references_hdr,
    attachments: safeJson<ComposeAttachment[]>(r.attachments_json, []),
    updatedAt: r.updated_at,
  }));
}

export async function deleteLocalDraft(draftId: string): Promise<void> {
  await ensurePhase3Tables();
  const db = await getDatabase();
  await db.runAsync('DELETE FROM local_drafts WHERE id = ?;', [draftId]);
}

export async function enqueueOutboxItem(params: {
  accountId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  textBody: string;
  htmlBody: string;
  attachments: ComposeAttachment[];
  inReplyTo: string;
  referencesHdr: string;
  scheduledAt: number | null;
  priority?: MailPriorityLevel;
  sensitivity?: MailSensitivityLevel;
}): Promise<OutboxQueueItem> {
  const db = await getDatabase();
  const id = Crypto.randomUUID();
  const now = Date.now();
  const status: OutboxQueueItem['status'] =
    params.scheduledAt && params.scheduledAt > now ? 'scheduled' : 'pending';

  await db.runAsync(
    `INSERT INTO outbox_queue (
      id, account_id, to_json, cc_json, bcc_json,
      subject, text_body, html_body, attachments_json,
      in_reply_to, references_hdr, scheduled_at, status, retry_count, created_at, priority, sensitivity
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?);`,
    [
      id,
      params.accountId,
      JSON.stringify(params.to),
      JSON.stringify(params.cc),
      JSON.stringify(params.bcc),
      params.subject,
      params.textBody,
      params.htmlBody,
      JSON.stringify(params.attachments),
      params.inReplyTo,
      params.referencesHdr,
      params.scheduledAt,
      status,
      now,
      params.priority ?? 'normal',
      params.sensitivity ?? 'normal',
    ]
  );

  return {
    id,
    accountId: params.accountId,
    to: params.to,
    cc: params.cc,
    bcc: params.bcc,
    subject: params.subject,
    textBody: params.textBody,
    htmlBody: params.htmlBody,
    attachments: params.attachments,
    inReplyTo: params.inReplyTo,
    referencesHdr: params.referencesHdr,
    scheduledAt: params.scheduledAt,
    status,
    retryCount: 0,
    lastError: null,
    createdAt: now,
    priority: params.priority ?? 'normal',
    sensitivity: params.sensitivity ?? 'normal',
  };
}

export async function listOutboxQueue(): Promise<OutboxQueueItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    account_id: string;
    to_json: string;
    cc_json: string;
    bcc_json: string;
    subject: string;
    text_body: string;
    html_body: string;
    attachments_json: string;
    in_reply_to: string;
    references_hdr: string;
    scheduled_at: number | null;
    status: string;
    retry_count: number;
    last_error: string | null;
    created_at: number;
    priority?: string | null;
    sensitivity?: string | null;
  }>('SELECT * FROM outbox_queue ORDER BY created_at DESC;');

  return rows.map((r) => ({
    id: r.id,
    accountId: r.account_id,
    to: safeJson<string[]>(r.to_json, []),
    cc: safeJson<string[]>(r.cc_json, []),
    bcc: safeJson<string[]>(r.bcc_json, []),
    subject: r.subject,
    textBody: r.text_body,
    htmlBody: r.html_body,
    attachments: safeJson<ComposeAttachment[]>(r.attachments_json, []),
    inReplyTo: r.in_reply_to,
    referencesHdr: r.references_hdr,
    scheduledAt: r.scheduled_at,
    status: (r.status as OutboxQueueItem['status']) || 'pending',
    retryCount: r.retry_count,
    lastError: r.last_error,
    createdAt: r.created_at,
    priority: (r.priority as MailPriorityLevel) || 'normal',
    sensitivity: (r.sensitivity as MailSensitivityLevel) || 'normal',
  }));
}

export async function updateOutboxItemState(
  id: string,
  status: OutboxQueueItem['status'],
  lastError: string | null,
  incrementRetry = false
): Promise<void> {
  const db = await getDatabase();
  if (incrementRetry) {
    await db.runAsync(
      'UPDATE outbox_queue SET status = ?, last_error = ?, retry_count = retry_count + 1 WHERE id = ?;',
      [status, lastError, id]
    );
  } else {
    await db.runAsync('UPDATE outbox_queue SET status = ?, last_error = ? WHERE id = ?;', [
      status,
      lastError,
      id,
    ]);
  }
}

export async function deleteOutboxItem(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM outbox_queue WHERE id = ?;', [id]);
}

export async function getRecentRecipients(search: string, limit = 15): Promise<EmailParticipant[]> {
  const db = await getDatabase();
  const cleanTerm = search.trim().toLowerCase();
  const term = `%${cleanTerm}%`;
  const rows = await db.getAllAsync<{
    from_name: string;
    from_email: string;
    to_json: string;
    cc_json: string;
  }>(
    `SELECT from_name, from_email, to_json, cc_json
     FROM messages
     WHERE LOWER(from_email) LIKE ?
        OR LOWER(from_name) LIKE ?
        OR LOWER(to_json) LIKE ?
        OR LOWER(cc_json) LIKE ?
     ORDER BY received_at DESC
     LIMIT 80;`,
    [term, term, term, term]
  );

  const seen = new Set<string>();
  const list: EmailParticipant[] = [];
  const consider = (name: string, email: string) => {
    const e = (email || '').trim().toLowerCase();
    if (!e || !e.includes('@') || seen.has(e)) return;
    const n = (name || '').trim();
    if (!cleanTerm || e.includes(cleanTerm) || n.toLowerCase().includes(cleanTerm)) {
      seen.add(e);
      list.push({ name: n || e, email: e });
    }
  };

  for (const r of rows) {
    consider(r.from_name, r.from_email);
    try {
      const toArr = JSON.parse(r.to_json || '[]') as EmailParticipant[];
      if (Array.isArray(toArr)) {
        for (const p of toArr) consider(p?.name ?? '', p?.email ?? '');
      }
    } catch {
      // Ignore malformed json
    }
    try {
      const ccArr = JSON.parse(r.cc_json || '[]') as EmailParticipant[];
      if (Array.isArray(ccArr)) {
        for (const p of ccArr) consider(p?.name ?? '', p?.email ?? '');
      }
    } catch {
      // Ignore malformed json
    }
    if (list.length >= limit) break;
  }
  return list;
}

export async function getSettingValue(key: string, fallback: string): Promise<string> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?;',
    [key]
  );
  return row?.value ?? fallback;
}

export async function setSettingValue(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [key, value]
  );
}



