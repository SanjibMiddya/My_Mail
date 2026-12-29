import * as FileSystem from 'expo-file-system/legacy';
import { getAngusMailModule, isAngusMailNativeAvailable } from '../../modules/angus-mail';
import { dismissTransferHyperIsland, showTransferHyperIsland } from '../../modules/liquid-glass';
import { findSpecialFolder, getAccountById } from '../db/database';
import {
  deleteOutboxItem,
  enqueueOutboxItem,
  listOutboxQueue,
  markAttachmentDownloaded,
  updateOutboxItemState,
} from '../db/phase3Db';
import type { ComposeDraft, MailAttachment, MailMessage, MailPriorityLevel, MailSensitivityLevel } from '../types/mail';
import { getCacheRootUri, readFileAsBase64, sanitizeFileName, writeBase64ToFile } from '../utils/fsBridge';
import {
  downloadExchangeEwsAttachment,
  sendOrSaveExchangeEwsEmail,
} from './protocols/exchangeEwsAdapter';
import { sendGmailApiEmail } from './protocols/gmailApiAdapter';
import { sendMsGraphEmail } from './protocols/msGraphAdapter';
import { buildImapNativeConfig, resolveActiveSecret, syncDraftsFolderAfterSave, syncSentFolderAfterDispatch } from './syncEngine';

export interface InlineCidImage {
  contentId: string;
  fileName: string;
  mimeType: string;
  base64: string;
}

/**
 * Pass 50: Extract embedded `data:image/...;base64,...` (signature logos, inline pictures)
 * into RFC-2387 `cid:` attachments so Gmail, Outlook, IceWarp, RediffmailPro & Apple Mail
 * NEVER strip or break the sender's signature logo!
 */
export function extractInlineDataImages(htmlBody: string): {
  htmlBody: string;
  inlineImages: InlineCidImage[];
} {
  if (!htmlBody || !/data:image\//i.test(htmlBody)) {
    return { htmlBody, inlineImages: [] };
  }
  const inlineImages: InlineCidImage[] = [];
  const dedupeMap = new Map<string, string>();
  const stamp = Date.now().toString(36);
  let seq = 0;

  const rewritten = htmlBody.replace(
    /(src\s*=\s*["'])(data:(image\/[a-z0-9.+-]+);base64,([^"']+))(["'])/gi,
    (_full, prefix: string, _dataUri: string, rawMime: string, rawB64: string, suffix: string) => {
      const cleanB64 = rawB64.replace(/\s+/g, '');
      if (cleanB64.length < 16) return _full;
      const mimeLower = rawMime.toLowerCase() === 'image/jpg' ? 'image/jpeg' : rawMime.toLowerCase();
      const dedupeKey = `${mimeLower}:${cleanB64.slice(0, 64)}:${cleanB64.length}`;
      let cid = dedupeMap.get(dedupeKey);
      if (!cid) {
        seq += 1;
        const ext =
          mimeLower.includes('jpeg')
            ? 'jpg'
            : mimeLower.includes('gif')
              ? 'gif'
              : mimeLower.includes('webp')
                ? 'webp'
                : 'png';
        cid = `sig_logo_${stamp}_${seq}@mymail.local`;
        dedupeMap.set(dedupeKey, cid);
        inlineImages.push({
          contentId: cid,
          fileName: `signature_logo_${seq}.${ext}`,
          mimeType: mimeLower,
          base64: cleanB64,
        });
      }
      return `${prefix}cid:${cid}${suffix}`;
    }
  );

  return { htmlBody: rewritten, inlineImages };
}

export function composeDraftToHtml(draft: ComposeDraft, signatureHtml: string): {
  textBody: string;
  htmlBody: string;
} {
  const cleanText = draft.bodyText.trim();
  const rawHtml = draft.bodyHtml.trim();
  const bodyBlock = rawHtml
    ? rawHtml
    : cleanText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>');

  const sigBlock = signatureHtml.trim()
    ? `<br/><br/><div style="color:#8E8E93;font-size:13px;">${signatureHtml}</div>`
    : '';
  const quotedBlock = draft.quotedHtml.trim()
    ? `<br/><blockquote style="margin:12px 0 0 0;padding-left:12px;border-left:2px solid #8E8E93;color:#8E8E93;">${draft.quotedHtml}</blockquote>`
    : '';

  return {
    textBody: `${cleanText}${signatureHtml ? `\n\n--\n${signatureHtml.replace(/<[^>]+>/g, '')}` : ''}`,
    htmlBody: `<div style="font-family:-apple-system,BlinkMacSystemFont,Roboto,sans-serif;font-size:15px;line-height:1.5;">${bodyBlock}${sigBlock}${quotedBlock}</div>`,
  };
}

async function transmitRenderedEmail(params: {
  accountId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  textBody: string;
  htmlBody: string;
  attachments: ComposeDraft['attachments'];
  inReplyTo: string;
  referencesHdr: string;
  priority?: MailPriorityLevel;
  sensitivity?: MailSensitivityLevel;
}): Promise<void> {
  const account = await getAccountById(params.accountId);
  if (!account) {
    throw new Error('Selected sender account not found.');
  }

  if (account.protocol === 'gmail_api') {
    const token = await resolveActiveSecret(account);
    const encodedAtts: Array<{ fileName: string; mimeType: string; base64: string }> = [];
    for (const a of params.attachments) {
      try {
        const base64 = await readFileAsBase64(a.uri);
        encodedAtts.push({ fileName: a.fileName, mimeType: a.mimeType, base64 });
      } catch {
        // Skip unreadable attachment
      }
    }
    const extractedGmail = extractInlineDataImages(params.htmlBody);
    await sendGmailApiEmail(token, {
      to: params.to,
      cc: params.cc,
      bcc: params.bcc,
      subject: params.subject,
      textBody: params.textBody,
      htmlBody: extractedGmail.htmlBody,
      inlineImages: extractedGmail.inlineImages,
      attachments: encodedAtts,
      priority: params.priority,
      sensitivity: params.sensitivity,
    });
    return;
  }

  if (account.protocol === 'ms_graph') {
    const token = await resolveActiveSecret(account);
    const encodedAtts: Array<{ fileName: string; mimeType: string; base64: string }> = [];
    for (const a of params.attachments) {
      try {
        const base64 = await readFileAsBase64(a.uri);
        encodedAtts.push({ fileName: a.fileName, mimeType: a.mimeType, base64 });
      } catch {
        // Skip unreadable attachment
      }
    }
    const extractedGraph = extractInlineDataImages(params.htmlBody);
    await sendMsGraphEmail(token, {
      to: params.to,
      cc: params.cc,
      bcc: params.bcc,
      subject: params.subject,
      htmlBody: extractedGraph.htmlBody,
      inlineImages: extractedGraph.inlineImages,
      attachments: encodedAtts,
      priority: params.priority,
      sensitivity: params.sensitivity,
    });
    return;
  }

  if (account.protocol === 'exchange_ews') {
    const secret = await resolveActiveSecret(account);
    await sendOrSaveExchangeEwsEmail(
      {
        ewsUrl: account.ewsUrl,
        username: account.username || account.email,
        secret,
        authType: account.authType,
      },
      (() => {
        const extractedEws = extractInlineDataImages(params.htmlBody);
        return {
          to: params.to,
          cc: params.cc,
          bcc: params.bcc,
          subject: params.subject,
          htmlBody: extractedEws.htmlBody,
          inlineImages: extractedEws.inlineImages,
          attachments: params.attachments.map((a) => ({
            uri: a.uri,
            fileName: a.fileName,
            mimeType: a.mimeType,
          })),
          saveOnly: false,
          priority: params.priority,
          sensitivity: params.sensitivity,
        };
      })()
    );
    return;
  }

  if (!isAngusMailNativeAvailable()) {
    throw new Error('AngusMail native SMTP module is unavailable.');
  }
  const native = getAngusMailModule();
  const config = await buildImapNativeConfig(account);
  const sentFolder = await findSpecialFolder(account.id, 'sent');

  const smtpPayload: Parameters<typeof native.sendEmail>[1] & {
    priority?: MailPriorityLevel;
    sensitivity?: MailSensitivityLevel;
  } = {
    fromEmail: account.email,
    fromName: account.displayName,
    to: params.to,
    cc: params.cc,
    bcc: params.bcc,
    subject: params.subject,
    textBody: params.textBody,
    htmlBody: params.htmlBody,
    inReplyTo: params.inReplyTo,
    references: params.referencesHdr,
    priority: params.priority ?? 'normal',
    sensitivity: params.sensitivity ?? 'normal',
    appendToFolder:
      account.provider === 'gmail' ? '' : (sentFolder?.fullName ?? ''),
    attachments: params.attachments.map((a) => ({
      path: a.uri,
      fileName: a.fileName,
    })),
  };
  await native.sendEmail(config, smtpPayload);
}

export async function dispatchDraftNow(draft: ComposeDraft): Promise<{ sent: boolean; queued: boolean }> {
  const account = await getAccountById(draft.accountId);
  if (!account) {
    throw new Error('Selected sender account not found.');
  }
  const { textBody, htmlBody } = composeDraftToHtml(draft, account.signatureHtml);

  try {
    await transmitRenderedEmail({
      accountId: draft.accountId,
      to: draft.to,
      cc: draft.cc,
      bcc: draft.bcc,
      subject: draft.subject,
      textBody,
      htmlBody,
      attachments: draft.attachments,
      inReplyTo: draft.inReplyTo,
      referencesHdr: draft.referencesHdr,
      priority: draft.priority,
      sensitivity: draft.sensitivity,
    });
    void syncSentFolderAfterDispatch(draft.accountId);
    return { sent: true, queued: false };
  } catch (err) {
    // Offline-first resilience: persist ONCE to outbox_queue so it retries automatically
    await enqueueOutboxItem({
      accountId: draft.accountId,
      to: draft.to,
      cc: draft.cc,
      bcc: draft.bcc,
      subject: draft.subject,
      textBody,
      htmlBody,
      attachments: draft.attachments,
      inReplyTo: draft.inReplyTo,
      referencesHdr: draft.referencesHdr,
      scheduledAt: null,
      priority: draft.priority,
      sensitivity: draft.sensitivity,
    });
    throw err;
  }
}

export async function scheduleDraftSendLater(
  draft: ComposeDraft,
  scheduledAtMs: number
): Promise<void> {
  const account = await getAccountById(draft.accountId);
  const { textBody, htmlBody } = composeDraftToHtml(draft, account?.signatureHtml ?? '');
  await enqueueOutboxItem({
    accountId: draft.accountId,
    to: draft.to,
    cc: draft.cc,
    bcc: draft.bcc,
    subject: draft.subject,
    textBody,
    htmlBody,
    attachments: draft.attachments,
    inReplyTo: draft.inReplyTo,
    referencesHdr: draft.referencesHdr,
    scheduledAt: scheduledAtMs,
    priority: draft.priority,
    sensitivity: draft.sensitivity,
  });
}

export async function syncDraftToServer(draft: ComposeDraft): Promise<void> {
  const account = await getAccountById(draft.accountId);
  if (!account) return;
  const { textBody, htmlBody } = composeDraftToHtml(draft, account.signatureHtml);

  try {
    if (account.protocol === 'exchange_ews') {
      const secret = await resolveActiveSecret(account);
      await sendOrSaveExchangeEwsEmail(
        {
          ewsUrl: account.ewsUrl,
          username: account.username || account.email,
          secret,
          authType: account.authType,
        },
        {
          to: draft.to,
          cc: draft.cc,
          bcc: draft.bcc,
          subject: draft.subject,
          htmlBody,
          saveOnly: true,
        }
      );
      void syncDraftsFolderAfterSave(draft.accountId);
      return;
    }

    if (account.protocol === 'imap' && isAngusMailNativeAvailable()) {
      const draftsFolder = await findSpecialFolder(account.id, 'drafts');
      if (!draftsFolder) return;
      const native = getAngusMailModule();
      const config = await buildImapNativeConfig(account);
      await native.appendDraft(config, draftsFolder.fullName, {
        fromEmail: account.email,
        fromName: account.displayName,
        to: draft.to,
        cc: draft.cc,
        bcc: draft.bcc,
        subject: draft.subject,
        textBody,
        htmlBody,
        inReplyTo: draft.inReplyTo,
        references: draft.referencesHdr,
      });
      void syncDraftsFolderAfterSave(draft.accountId);
    }
  } catch {
    // Local draft already persisted in SQLite
  }
}

export async function flushDueOutboxQueue(): Promise<number> {
  const items = await listOutboxQueue();
  const now = Date.now();
  let sentCount = 0;

  for (const item of items) {
    if (item.status === 'sending') continue;
    if (item.retryCount >= 5) continue;
    if (item.scheduledAt !== null && item.scheduledAt > now) continue;

    const account = await getAccountById(item.accountId);
    if (!account) continue;

    await updateOutboxItemState(item.id, 'sending', null);
    try {
      // Transmit directly WITHOUT re-enqueuing duplicates or double-appending signature!
      await transmitRenderedEmail({
        accountId: item.accountId,
        to: item.to,
        cc: item.cc,
        bcc: item.bcc,
        subject: item.subject,
        textBody: item.textBody,
        htmlBody: item.htmlBody,
        attachments: item.attachments,
        inReplyTo: item.inReplyTo,
        referencesHdr: item.referencesHdr,
        priority: item.priority,
        sensitivity: item.sensitivity,
      });
      await deleteOutboxItem(item.id);
      sentCount += 1;
      void syncSentFolderAfterDispatch(item.accountId);
    } catch (err) {
      await updateOutboxItemState(
        item.id,
        'failed',
        err instanceof Error ? err.message : 'Send failed',
        true
      );
    }
  }
  return sentCount;
}

export async function downloadAttachmentFile(
  att: MailAttachment,
  opts?: { markUserOpened?: boolean }
): Promise<string> {
  const userOpened = opts?.markUserOpened ?? true;
  if (att.downloaded && att.localPath) {
    try {
      const info = await FileSystem.getInfoAsync(att.localPath);
      if (info.exists && (info.size ?? 0) > 0) {
        if (userOpened) {
          await markAttachmentDownloaded(att.id, att.localPath, true).catch(() => {});
        }
        return att.localPath;
      }
    } catch {
      // Stale path — re-download cleanly below
    }
  }

  const account = await getAccountById(att.accountId);
  if (!account) {
    throw new Error('Account not found for attachment.');
  }

  const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
  if (typeof att.sizeBytes === 'number' && att.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new Error('Attachment exceeds the 50 MB safety limit.');
  }
  const safeName = sanitizeFileName(att.fileName)
    .replace(/\.{2,}/g, '.')
    .replace(/[\x00-\x1f\\/:*?"<>|]/g, '_')
    .slice(0, 120) || 'attachment.bin';
  const rootBase = FileSystem.documentDirectory || getCacheRootUri();
  const baseSlash = rootBase.endsWith('/') ? rootBase : `${rootBase}/`;
  const dirUri = `${baseSlash}attachments/`;
  try {
    const dirInfo = await FileSystem.getInfoAsync(dirUri);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true });
    }
  } catch {
    // Ignore if already exists
  }
  const destUri = `${dirUri}${att.accountId.slice(0, 8)}_${att.uid}_${att.partIndex}_${safeName}`;

  let finalPath = destUri;
  showTransferHyperIsland(att.fileName || 'Attachment', 28, false);
  try {
  if (account.protocol === 'imap' && isAngusMailNativeAvailable()) {
    const native = getAngusMailModule();
    const config = await buildImapNativeConfig(account);
    const res = await native.downloadAttachment(
      config,
      att.folderName,
      att.uid,
      att.partIndex,
      destUri
    );
    finalPath = res.path.startsWith('file://') ? res.path : `file://${res.path}`;
  } else if (account.protocol === 'exchange_ews') {
    const secret = await resolveActiveSecret(account);
    finalPath = await downloadExchangeEwsAttachment(
      {
        ewsUrl: account.ewsUrl,
        username: account.username || account.email,
        secret,
        authType: account.authType,
      },
      att.remoteId,
      destUri
    );
  } else if (account.protocol === 'gmail_api') {
    const token = await resolveActiveSecret(account);
    const msgRemoteId = att.messageId.split('::')[2] ?? '';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    let res: Response;
    try {
      res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgRemoteId)}/attachments/${encodeURIComponent(att.remoteId)}`,
        { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal }
      );
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`Gmail attachment download failed (${res.status})`);
    const json = (await res.json()) as { data?: string };
    const stdB64 = (json.data ?? '').replace(/-/g, '+').replace(/_/g, '/');
    finalPath = await writeBase64ToFile(destUri, stdB64);
  } else if (account.protocol === 'ms_graph') {
    const token = await resolveActiveSecret(account);
    const msgRemoteId = att.messageId.split('::')[2] ?? '';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    let res: Response;
    try {
      res = await fetch(
        `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(msgRemoteId)}/attachments/${encodeURIComponent(att.remoteId)}`,
        { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal }
      );
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`Microsoft Graph attachment download failed (${res.status})`);
    const json = (await res.json()) as { contentBytes?: string };
    finalPath = await writeBase64ToFile(destUri, json.contentBytes ?? '');
  } else {
    throw new Error('Attachment download is unavailable for this account.');
  }

  showTransferHyperIsland(att.fileName || 'Attachment', 100, false);
  await markAttachmentDownloaded(att.id, finalPath, userOpened);
  return finalPath;
  } finally {
    setTimeout(() => dismissTransferHyperIsland(), 900);
  }
}

export async function fetchRawMessageSource(msg: MailMessage): Promise<string> {
  const account = await getAccountById(msg.accountId);
  if (account?.protocol === 'imap' && isAngusMailNativeAvailable() && msg.uid > 0) {
    const native = getAngusMailModule();
    const config = await buildImapNativeConfig(account);
    return native.fetchRawSource(config, msg.folderName, msg.uid);
  }
  const hdrLines = Object.entries(msg.headers).map(([k, v]) => `${k}: ${v}`);
  return `${hdrLines.join('\n')}\n\n${msg.textPlain || msg.textHtml}`;
}



