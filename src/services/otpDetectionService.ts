import { getDatabase, getMessageById } from '../db/database';
import type { MailMessage } from '../types/mail';
import { formatSenderDisplayName } from '../utils/mailTextFormat';
import {
  extractBestMessageText,
  getAiApiKey,
  loadAiSummaryConfig,
  runAiJsonPrompt,
} from './aiSummaryService';
import { syncTrashMessage } from './triageActions';

export interface OtpRecord {
  messageId: string;
  otpCode: string;
  validityMinutes: number;
  expiresAt: number;
  source: 'ai' | 'local';
  detectedAt: number;
}

const DEFAULT_OTP_VALIDITY_MINUTES = 60; // 1 hour default when no validity time is mentioned

const otpMemoryMap = new Map<string, OtpRecord>();
// Track `${msg.id}:${bodyLoaded ? 1 : 0}` so an unloaded header-only mail ALWAYS gets re-checked once full body arrives!
const checkedNonOtpKeys = new Set<string>();
const aiVerifiedKeys = new Set<string>();
let otpCacheHydrated = false;
let inFlightOtpBatch: Promise<Record<string, OtpRecord>> | null = null;
let inFlightPurge: Promise<number> | null = null;

const OTP_CONTEXT_RE =
  /\b(otp|one[\s-]?time[\s-]?(?:password|passcode|pin|code)|verification\s+code|security\s+code|login\s+code|sign[\s-]?in\s+code|auth(?:entication)?\s+code|2fa\s+code|mfa\s+code|passcode|confirm(?:ation)?\s+code|reset\s+code|verify\s+your\s+(?:email|account|login|identity)|temporary\s+(?:code|pin|password)|enter\s+(?:this|the)\s+(?:code|pin|otp)|use\s+(?:this|the)\s+(?:code|otp|pin)|supercell\s+id\s+login|log\s*in\s+to\s+[\w\s]{2,25}\s+with\s+your)\b/i;

const OTP_CANDIDATE_RE =
  /\b(otp|passcode|verification|verify|code|pin|2fa|two[\s-]?factor|authenticate|login|log\s*in|sign[\s-]?in|security\s+alert|confirm\s+your|supercell\s+id)\b/i;

const NON_OTP_PREFIX_RE =
  /(?:rs\.?|inr|₹|\$|€|£|order\s*#?|invoice\s*#?|policy\s*#?|loan\s*#?|case\s*#?|ticket\s*#?|ref(?:erence)?\s*#?|a\/c\s*#?|account\s*(?:no\.?|number)|mobile|phone|ph\.?|tel|fax|pin\s*code|zip|gstin|pan|frame)\s*[:.\-#]?\s*$/i;

function normalizeOtpToken(raw: string): string {
  // Collapse internal single space or hyphen used by Supercell (`123 456`) / Apple / banks (`123-456`)
  return raw.replace(/[\s-]+/g, '').trim().toUpperCase();
}

function isPlausibleOtpToken(rawToken: string): boolean {
  const clean = normalizeOtpToken(rawToken);
  if (clean.length < 4 || clean.length > 8) return false;
  if (!/^[A-Z0-9]+$/i.test(clean)) return false;
  if (!/\d/.test(clean)) return false;
  if (/^20[2-3]\d$/.test(clean)) return false;
  if (/^0+$/.test(clean)) return false;
  if (/[a-zA-Z]/.test(clean)) {
    if (/^\d+(?:min|mins|hr|hrs|sec|secs|pm|am|st|nd|rd|th|kb|mb|gb|rs)$/i.test(clean)) return false;
    if (/^(?:2fa|3ds|4g|5g|v\d+|sha\d+|utf8)$/i.test(clean)) return false;
    if (clean.length < 5) return false;
  }
  return true;
}

export function extractValidityMinutesFromText(rawText: string): number | null {
  if (!rawText) return null;
  const text = rawText.replace(/\s+/g, ' ');

  const patterns: Array<{ re: RegExp; unit: 'sec' | 'min' | 'hr' }> = [
    {
      re: /(?:valid(?:\s+only)?\s+(?:for|up\s+to)|expires?\s+(?:in|after)|expiring\s+in|active\s+for|within(?:\s+the\s+next)?|for\s+the\s+next|good\s+for)\s+(?:about\s+)?(\d{1,3})\s*(?:minutes?|mins?|m\b)/i,
      unit: 'min',
    },
    {
      re: /(?:valid(?:\s+only)?\s+(?:for|up\s+to)|expires?\s+(?:in|after)|expiring\s+in|active\s+for|within(?:\s+the\s+next)?|for\s+the\s+next|good\s+for)\s+(?:about\s+)?(\d{1,2})\s*(?:hours?|hrs?|hr\b)/i,
      unit: 'hr',
    },
    {
      re: /(?:valid(?:\s+only)?\s+(?:for|up\s+to)|expires?\s+(?:in|after)|expiring\s+in|active\s+for|within(?:\s+the\s+next)?|for\s+the\s+next)\s+(?:about\s+)?(\d{2,4})\s*(?:seconds?|secs?)/i,
      unit: 'sec',
    },
    {
      re: /(\d{1,3})[\s-]*(?:minutes?|mins?)\s*(?:validity|window|expiry|expiration)/i,
      unit: 'min',
    },
  ];

  for (const { re, unit } of patterns) {
    const m = re.exec(text);
    if (!m?.[1]) continue;
    const val = parseInt(m[1], 10);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (unit === 'sec') return Math.max(1, Math.ceil(val / 60));
    if (unit === 'hr') return Math.min(24 * 60, val * 60);
    return Math.min(24 * 60, val);
  }
  return null;
}

export function extractOtpHeuristic(msg: MailMessage): {
  otpCode: string;
  validityMinutes: number;
} | null {
  const folderUpper = (msg.folderName || '').toUpperCase();
  if (
    folderUpper.includes('SENT') ||
    folderUpper.includes('DRAFT') ||
    folderUpper.includes('TRASH') ||
    folderUpper.includes('BIN') ||
    folderUpper.includes('DELETED')
  ) {
    return null;
  }

  const subj = (msg.subject || '').trim();
  const bodyText = extractBestMessageText(msg, 2200);
  const combined = `${subj}  ${bodyText}`;

  if (!OTP_CONTEXT_RE.test(combined)) {
    return null;
  }

  // Ordered from strictest (explicitly labeled, including spaced `123 456` / `123-456`) to contextual proximity
  const codePatterns: RegExp[] = [
    // Explicit label + continuous OR spaced/hyphenated 6-digit code (e.g. Supercell `verification code: 482 916`)
    /(?:otp|one[\s-]?time[\s-]?(?:password|passcode|pin|code)|verification\s+code|security\s+code|login\s+code|sign[\s-]?in\s+code|auth(?:entication)?\s+code|passcode|confirm(?:ation)?\s+code|reset\s+code|access\s+code|following\s+code|below\s+code|this\s+code)\s*(?:is|[:=\-–—]|to\s+\w+\s+is)?\s*["'`*\[(]?\s*(\d{3}[\s-]\d{3}|[A-Z0-9]{4,8})\s*["'`*\])]?/gi,
    // "482916 is your OTP" or "482 916 is your verification code"
    /\b(\d{3}[\s-]\d{3}|[0-9]{4,8})\s+is\s+your\s+(?:[a-z]+\s+){0,4}(?:otp|one[\s-]?time|verification|security|login|sign[\s-]?in|passcode|code|pin)\b/gi,
    // Spaced 3+3 digit OTP anywhere in an OTP email (classic Supercell / Google / Apple style!)
    /(?:^|[\s:(\[])(\d{3}[\s-]\d{3})(?:$|[\s.)\].,!])/g,
    // Standalone 4-8 digit numeric code near OTP context
    /(?:^|[\s:(\[-])([0-9]{4,8})(?:$|[\s.)\].,!-])/g,
  ];

  for (let pIdx = 0; pIdx < codePatterns.length; pIdx++) {
    const re = codePatterns[pIdx]!;
    const haystack = pIdx === 3 ? combined.slice(0, 900) : combined;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(haystack)) !== null) {
      const rawCand = (m[1] ?? '').trim();
      if (!isPlausibleOtpToken(rawCand)) continue;
      const prefixSlice = haystack.slice(Math.max(0, m.index - 24), m.index);
      if (pIdx >= 2 && NON_OTP_PREFIX_RE.test(prefixSlice)) continue;
      if (pIdx === 3) {
        const windowSlice = haystack.slice(
          Math.max(0, m.index - 110),
          Math.min(haystack.length, m.index + rawCand.length + 110)
        );
        if (!OTP_CONTEXT_RE.test(windowSlice)) continue;
      }

      const validityMinutes =
        extractValidityMinutesFromText(combined) ?? DEFAULT_OTP_VALIDITY_MINUTES;
      return {
        otpCode: normalizeOtpToken(rawCand),
        validityMinutes,
      };
    }
  }

  return null;
}

export async function hydrateOtpCacheFromDb(): Promise<Record<string, OtpRecord>> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      message_id: string;
      otp_code: string;
      validity_minutes: number;
      expires_at: number;
      source: string;
      detected_at: number;
    }>('SELECT * FROM otp_records;');

    otpMemoryMap.clear();
    const out: Record<string, OtpRecord> = {};
    for (const r of rows) {
      const rec: OtpRecord = {
        messageId: r.message_id,
        otpCode: r.otp_code,
        validityMinutes: r.validity_minutes || DEFAULT_OTP_VALIDITY_MINUTES,
        expiresAt: r.expires_at,
        source: r.source === 'ai' ? 'ai' : 'local',
        detectedAt: r.detected_at,
      };
      otpMemoryMap.set(rec.messageId, rec);
      if (rec.source === 'ai') aiVerifiedKeys.add(`${rec.messageId}:1`);
      out[rec.messageId] = rec;
    }
    otpCacheHydrated = true;
    return out;
  } catch {
    return {};
  }
}

export function getCachedOtpSnapshot(): Record<string, OtpRecord> {
  const out: Record<string, OtpRecord> = {};
  for (const [k, v] of otpMemoryMap.entries()) {
    out[k] = v;
  }
  return out;
}

export function resetOtpDetectionMemory(): void {
  checkedNonOtpKeys.clear();
  aiVerifiedKeys.clear();
}

async function upsertOtpRecordDb(rec: OtpRecord): Promise<void> {
  otpMemoryMap.set(rec.messageId, rec);
  try {
    const db = await getDatabase();
    try { await db.runAsync(
      `INSERT INTO otp_records (
        message_id, otp_code, validity_minutes, expires_at, source, detected_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(message_id) DO UPDATE SET
        otp_code = excluded.otp_code,
        validity_minutes = excluded.validity_minutes,
        expires_at = excluded.expires_at,
        source = excluded.source,
        detected_at = excluded.detected_at;`,
      [
        rec.messageId,
        rec.otpCode,
        rec.validityMinutes,
        rec.expiresAt,
        rec.source,
        rec.detectedAt,
      ]
    ); } catch { /* Message may have been moved/deleted concurrently */ }
  } catch {
    // Non-fatal
  }
}

async function deleteOtpRecordDb(messageId: string): Promise<void> {
  otpMemoryMap.delete(messageId);
  try {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM otp_records WHERE message_id = ?;', [messageId]);
  } catch {
    // Non-fatal
  }
}

function buildAiOtpPrompt(
  items: Array<{ i: number; sender: string; subject: string; body: string }>
): string {
  return `You are an ultra-accurate OTP & verification code detector for an email app.
Analyze these emails and return ONLY valid JSON (no markdown, no commentary):
{"items":[{"i":0,"is_otp":true,"code":"482916","validity_minutes":10}]}
Strict rules:
- Set "is_otp": true ONLY if the email contains a one-time verification code, login OTP, 2FA code, passcode, or password reset code.
- Set "is_otp": false for order IDs, policy/loan/account numbers, invoices, phone numbers, tracking numbers, dates, or promotional coupon codes.
- "code" MUST contain the exact raw OTP characters with spaces/hyphens removed (e.g. "482 916" -> "482916"), NEVER masked with asterisks.
- "validity_minutes": extract exact validity duration in minutes if mentioned (e.g. "valid for 5 minutes" -> 5, "expires in 2 hours" -> 120, "90 seconds" -> 2). If NO validity time is mentioned, return 60.
Emails:
${JSON.stringify(items)}`;
}

function parseAiOtpJson(
  raw: string
): Array<{ i: number; is_otp?: boolean; code?: string; validity_minutes?: number }> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first < 0 || last <= first) return [];
  try {
    const parsed = JSON.parse(cleaned.slice(first, last + 1)) as {
      items?: Array<{ i: number; is_otp?: boolean; code?: string; validity_minutes?: number }>;
    };
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

function computeOtpExpiryMs(receivedAt: number, validityMinutes: number): number {
  const safeMin = Math.max(
    1,
    Math.min(24 * 60, Math.round(validityMinutes || DEFAULT_OTP_VALIDITY_MINUTES))
  );
  const baseMs = Number.isFinite(receivedAt) && receivedAt > 0 ? receivedAt : Date.now();
  return baseMs + safeMin * 60_000;
}

export async function detectOtpForSingleMessage(msg: MailMessage): Promise<OtpRecord | null> {
  if (!otpCacheHydrated) {
    await hydrateOtpCacheFromDb();
  }
  const cfg = await loadAiSummaryConfig();
  if (!cfg.otpDetectionEnabled) return null;

  const existing = otpMemoryMap.get(msg.id);
  if (existing) return existing;

  const stateKey = `${msg.id}:${msg.bodyLoaded ? 1 : 0}`;
  const heuristic = extractOtpHeuristic(msg);
  const subj = (msg.subject || '').trim();
  const body = extractBestMessageText(msg, 1200);
  const candidateText = `${subj} ${body}`;

  let bestRecord: OtpRecord | null = null;
  if (heuristic) {
    bestRecord = {
      messageId: msg.id,
      otpCode: heuristic.otpCode,
      validityMinutes: heuristic.validityMinutes,
      expiresAt: computeOtpExpiryMs(msg.receivedAt, heuristic.validityMinutes),
      source: 'local',
      detectedAt: Date.now(),
    };
    await upsertOtpRecordDb(bestRecord);
  }

  const apiKey = await getAiApiKey();
  if (apiKey && (heuristic || OTP_CANDIDATE_RE.test(candidateText))) {
    const aiRes = await runAiJsonPrompt(
      buildAiOtpPrompt([
        {
          i: 0,
          sender: formatSenderDisplayName(msg.fromName, msg.fromEmail),
          subject: subj.slice(0, 120),
          body: body.slice(0, 850),
        },
      ]),
      4_000
    );
    if (aiRes?.text) {
      const items = parseAiOtpJson(aiRes.text);
      const hit = items.find((it) => it.i === 0);
      if (hit) {
        aiVerifiedKeys.add(stateKey);
        if (hit.is_otp && hit.code && isPlausibleOtpToken(hit.code)) {
          const vMin =
            typeof hit.validity_minutes === 'number' && hit.validity_minutes > 0
              ? Math.max(1, Math.min(24 * 60, Math.round(hit.validity_minutes)))
              : extractValidityMinutesFromText(candidateText) ?? DEFAULT_OTP_VALIDITY_MINUTES;
          bestRecord = {
            messageId: msg.id,
            otpCode: normalizeOtpToken(hit.code),
            validityMinutes: vMin,
            expiresAt: computeOtpExpiryMs(msg.receivedAt, vMin),
            source: 'ai',
            detectedAt: Date.now(),
          };
          await upsertOtpRecordDb(bestRecord);
        } else if (hit.is_otp === false && msg.bodyLoaded) {
          checkedNonOtpKeys.add(stateKey);
          if (bestRecord) {
            await deleteOtpRecordDb(msg.id);
            bestRecord = null;
          }
        }
      }
    }
  } else if (!heuristic) {
    checkedNonOtpKeys.add(stateKey);
  }

  return bestRecord;
}

export async function detectOtpsForMessagesBatch(
  messages: MailMessage[],
  opts?: { forceRecheck?: boolean }
): Promise<Record<string, OtpRecord>> {
  if (!otpCacheHydrated) {
    await hydrateOtpCacheFromDb();
  }
  const cfg = await loadAiSummaryConfig();
  if (!cfg.otpDetectionEnabled || messages.length === 0) {
    return getCachedOtpSnapshot();
  }
  if (opts?.forceRecheck) {
    resetOtpDetectionMemory();
  }

  const inboxOnly = messages.filter((m) => (m.folderName || '').toUpperCase() === 'INBOX');
  const aiCandidates: MailMessage[] = [];

  for (const msg of inboxOnly.slice(0, 35)) {
    const stateKey = `${msg.id}:${msg.bodyLoaded ? 1 : 0}`;
    const existing = otpMemoryMap.get(msg.id);
    const subj = (msg.subject || '').trim();
    const bodyText = extractBestMessageText(msg, 1200);
    const blob = `${subj} ${bodyText}`;

    if (!existing && !checkedNonOtpKeys.has(stateKey)) {
      const hit = extractOtpHeuristic(msg);
      if (hit) {
        await upsertOtpRecordDb({
          messageId: msg.id,
          otpCode: hit.otpCode,
          validityMinutes: hit.validityMinutes,
          expiresAt: computeOtpExpiryMs(msg.receivedAt, hit.validityMinutes),
          source: 'local',
          detectedAt: Date.now(),
        });
      }
    }

    // Only send to AI once full body is loaded OR we already have a strong OTP candidate in snippet
    if (!aiVerifiedKeys.has(stateKey)) {
      if (otpMemoryMap.has(msg.id) || OTP_CANDIDATE_RE.test(blob)) {
        if (msg.bodyLoaded || otpMemoryMap.has(msg.id)) {
          aiCandidates.push(msg);
        }
      } else {
        checkedNonOtpKeys.add(stateKey);
      }
    }
  }

  const apiKey = await getAiApiKey();
  if (!apiKey || aiCandidates.length === 0) {
    return getCachedOtpSnapshot();
  }

  if (inFlightOtpBatch && !opts?.forceRecheck) {
    return inFlightOtpBatch;
  }

  const batch = aiCandidates.slice(0, 8);
  const work = (async () => {
    try {
      const promptItems = batch.map((m, idx) => ({
        i: idx,
        sender: formatSenderDisplayName(m.fromName, m.fromEmail),
        subject: (m.subject || '').slice(0, 120),
        body: extractBestMessageText(m, 900),
      }));

      const res = await runAiJsonPrompt(buildAiOtpPrompt(promptItems), 14_000);
      if (res?.text) {
        const items = parseAiOtpJson(res.text);
        const now = Date.now();
        for (const row of items) {
          const msg = batch[row.i];
          if (!msg) continue;
          const stateKey = `${msg.id}:${msg.bodyLoaded ? 1 : 0}`;
          aiVerifiedKeys.add(stateKey);
          if (row.is_otp && row.code && isPlausibleOtpToken(row.code)) {
            const fallbackVal =
              extractValidityMinutesFromText(`${msg.subject} ${extractBestMessageText(msg, 900)}`) ??
              DEFAULT_OTP_VALIDITY_MINUTES;
            const vMin =
              typeof row.validity_minutes === 'number' && row.validity_minutes > 0
                ? Math.max(1, Math.min(24 * 60, Math.round(row.validity_minutes)))
                : fallbackVal;
            await upsertOtpRecordDb({
              messageId: msg.id,
              otpCode: normalizeOtpToken(row.code),
              validityMinutes: vMin,
              expiresAt: computeOtpExpiryMs(msg.receivedAt, vMin),
              source: 'ai',
              detectedAt: now,
            });
          } else if (row.is_otp === false && msg.bodyLoaded) {
            checkedNonOtpKeys.add(stateKey);
            if (otpMemoryMap.has(msg.id)) {
              await deleteOtpRecordDb(msg.id);
            }
          }
        }
      }
    } catch {
      // Keep local heuristic matches intact on network error
    }
    return getCachedOtpSnapshot();
  })();

  inFlightOtpBatch = work;
  try {
    return await work;
  } finally {
    if (inFlightOtpBatch === work) inFlightOtpBatch = null;
  }
}

export async function purgeExpiredOtpMessages(): Promise<number> {
  if (inFlightPurge) return inFlightPurge;

  const work = (async () => {
    const cfg = await loadAiSummaryConfig();
    if (!cfg.otpDetectionEnabled || !cfg.autoDeleteExpiredOtps) return 0;

    const db = await getDatabase();
    const now = Date.now();
    const expiredRows = await db.getAllAsync<{ message_id: string }>(
      'SELECT message_id FROM otp_records WHERE expires_at <= ?;',
      [now]
    );
    if (expiredRows.length === 0) return 0;

    let deletedCount = 0;
    for (const row of expiredRows) {
      const msg = await getMessageById(row.message_id);
      await deleteOtpRecordDb(row.message_id);
      if (!msg) continue;
      if ((msg.folderName || '').toUpperCase() !== 'INBOX') continue;

      try {
        await syncTrashMessage(msg);
        deletedCount += 1;
      } catch {
        // Non-fatal
      }
    }
    return deletedCount;
  })();

  inFlightPurge = work;
  try {
    return await work;
  } finally {
    if (inFlightPurge === work) inFlightPurge = null;
  }
}
