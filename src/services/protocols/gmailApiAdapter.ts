import type {
  EmailParticipant,
  NormalizedFolderInput,
  NormalizedMessageBody,
  NormalizedMessageHeader,
  SpecialUseFolder,
} from '../../types/mail';
import { decodeBase64UrlUtf8, encodeBase64UrlUtf8 } from '../../utils/base64';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

async function gmailFetch<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Gmail API (${res.status}): ${body.slice(0, 180) || res.statusText}`);
  }
  return (await res.json()) as T;
}

function parseAddressHeader(raw: string): EmailParticipant[] {
  if (!raw.trim()) return [];
  return raw
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = entry.match(/^(?:"?([^"<]*)"?\s*)?<([^>]+)>$/);
      if (m) {
        return { name: (m[1] ?? '').trim(), email: (m[2] ?? '').trim().toLowerCase() };
      }
      return { name: '', email: entry.replace(/[<>]/g, '').trim().toLowerCase() };
    });
}

function mapGmailLabelSpecialUse(id: string): SpecialUseFolder {
  switch (id.toUpperCase()) {
    case 'INBOX':
      return 'inbox';
    case 'SENT':
      return 'sent';
    case 'DRAFT':
      return 'drafts';
    case 'TRASH':
      return 'trash';
    case 'SPAM':
      return 'junk';
    case 'STARRED':
      return 'flagged';
    default:
      return 'custom';
  }
}

export async function testGmailApiConnection(accessToken: string): Promise<{
  emailAddress: string;
  inboxTotal: number;
  inboxUnread: number;
}> {
  const profile = await gmailFetch<{ emailAddress: string; messagesTotal: number }>(
    accessToken,
    '/profile'
  );
  const inbox = await gmailFetch<{ messagesTotal?: number; messagesUnread?: number }>(
    accessToken,
    '/labels/INBOX'
  );
  return {
    emailAddress: profile.emailAddress,
    inboxTotal: inbox.messagesTotal ?? profile.messagesTotal ?? 0,
    inboxUnread: inbox.messagesUnread ?? 0,
  };
}

export async function listGmailApiFolders(
  accessToken: string
): Promise<NormalizedFolderInput[]> {
  const data = await gmailFetch<{
    labels?: Array<{ id: string; name: string; type?: string }>;
  }>(accessToken, '/labels');

  const labels = data.labels ?? [];
  const skip = new Set(['CHAT', 'UNREAD', 'CATEGORY_PERSONAL', 'CATEGORY_SOCIAL', 'CATEGORY_PROMOTIONS', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS', 'IMPORTANT']);
  const filtered = labels.filter((l) => !skip.has(l.id));

  const results: NormalizedFolderInput[] = [];
  for (const l of filtered.slice(0, 20)) {
    let total = 0;
    let unread = 0;
    try {
      const detail = await gmailFetch<{ messagesTotal?: number; messagesUnread?: number }>(
        accessToken,
        `/labels/${encodeURIComponent(l.id)}`
      );
      total = detail.messagesTotal ?? 0;
      unread = detail.messagesUnread ?? 0;
    } catch {
      // Non-fatal count error
    }

    const displayName =
      l.id === 'INBOX'
        ? 'Inbox'
        : l.id === 'SENT'
          ? 'Sent'
          : l.id === 'DRAFT'
            ? 'Drafts'
            : l.id === 'TRASH'
              ? 'Trash'
              : l.id === 'SPAM'
                ? 'Junk'
                : l.id === 'STARRED'
                  ? 'Starred'
                  : l.name;

    results.push({
      remoteId: l.id,
      name: displayName,
      fullName: l.id,
      delimiter: '/',
      specialUse: mapGmailLabelSpecialUse(l.id),
      holdsMessages: true,
      totalCount: total,
      unreadCount: unread,
    });
  }
  return results;
}

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
}

interface GmailMessageResource {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  sizeEstimate?: number;
  internalDate?: string;
  payload?: GmailPart;
}

function headerValue(headers: Array<{ name: string; value: string }> | undefined, key: string): string {
  if (!headers) return '';
  const hit = headers.find((h) => h.name.toLowerCase() === key.toLowerCase());
  return hit?.value ?? '';
}

function hasAttachmentParts(part: GmailPart | undefined): boolean {
  if (!part) return false;
  if (part.filename && part.filename.trim().length > 0 && part.body?.attachmentId) {
    return true;
  }
  return (part.parts ?? []).some((p) => hasAttachmentParts(p));
}

export async function syncGmailApiMessages(
  accessToken: string,
  labelId: string,
  limit = 40
): Promise<{ totalCount: number; unreadCount: number; messages: NormalizedMessageHeader[] }> {
  const safeLimit = Math.min(Math.max(limit, 1), 60);
  const labelInfo = await gmailFetch<{ messagesTotal?: number; messagesUnread?: number }>(
    accessToken,
    `/labels/${encodeURIComponent(labelId)}`
  );

  const list = await gmailFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    accessToken,
    `/messages?labelIds=${encodeURIComponent(labelId)}&maxResults=${safeLimit}`
  );

  const refs = list.messages ?? [];
  const records: NormalizedMessageHeader[] = [];

  const chunkSize = 8;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const batch = refs.slice(i, i + chunkSize);
    const fetched = await Promise.all(
      batch.map((item) =>
        gmailFetch<GmailMessageResource>(
          accessToken,
          `/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Reply-To&metadataHeaders=Message-ID&metadataHeaders=In-Reply-To&metadataHeaders=References&metadataHeaders=List-Unsubscribe&metadataHeaders=List-Unsubscribe-Post&metadataHeaders=Date`
        ).catch(() => null)
      )
    );

    for (const msg of fetched) {
      if (!msg) continue;
      const hdrs = msg.payload?.headers;
      const labels = new Set(msg.labelIds ?? []);
      const internalMs = Number(msg.internalDate) || Date.now();
      const dateStr = headerValue(hdrs, 'Date');
      const parsedDate = dateStr ? Date.parse(dateStr) : NaN;
      const sentMs = Number.isFinite(parsedDate) ? parsedDate : internalMs;

      records.push({
        remoteId: msg.id,
        uid: Math.floor(internalMs / 1000),
        threadHint: `gmail:${msg.threadId}`,
        messageId: headerValue(hdrs, 'Message-ID'),
        inReplyTo: headerValue(hdrs, 'In-Reply-To'),
        references: headerValue(hdrs, 'References'),
        subject: headerValue(hdrs, 'Subject') || '(No Subject)',
        from: parseAddressHeader(headerValue(hdrs, 'From')),
        to: parseAddressHeader(headerValue(hdrs, 'To')),
        cc: parseAddressHeader(headerValue(hdrs, 'Cc')),
        replyTo: parseAddressHeader(headerValue(hdrs, 'Reply-To')),
        sentAt: sentMs,
        receivedAt: internalMs,
        size: msg.sizeEstimate ?? 0,
        isSeen: !labels.has('UNREAD'),
        isFlagged: labels.has('STARRED'),
        isAnswered: false,
        isDraft: labels.has('DRAFT'),
        hasAttachments: hasAttachmentParts(msg.payload),
        listUnsubscribe: headerValue(hdrs, 'List-Unsubscribe'),
        listUnsubscribePost: headerValue(hdrs, 'List-Unsubscribe-Post'),
        snippet: msg.snippet ?? '',
      });
    }
  }

  return {
    totalCount: labelInfo.messagesTotal ?? records.length,
    unreadCount: labelInfo.messagesUnread ?? records.filter((r) => !r.isSeen).length,
    messages: records,
  };
}

export async function fetchGmailApiMessageBody(
  accessToken: string,
  remoteId: string
): Promise<NormalizedMessageBody> {
  const msg = await gmailFetch<GmailMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(remoteId)}?format=full`
  );

  let textPlain = '';
  let textHtml = '';
  const attachments: NormalizedMessageBody['attachments'] = [];
  const inlineImages: Record<string, string> = {};
  let partIdx = 0;

  const walk = (part: GmailPart | undefined) => {
    if (!part) return;
    if (part.parts && part.parts.length > 0) {
      for (const child of part.parts) walk(child);
      return;
    }

    const idx = partIdx++;
    const mime = (part.mimeType ?? 'application/octet-stream').toLowerCase();
    const cidRaw = headerValue(part.headers, 'Content-ID');
    const cid = cidRaw.trim().replace(/^<|>$/g, '');
    const disp = headerValue(part.headers, 'Content-Disposition').toLowerCase();

    if (mime === 'text/plain' && !part.filename && part.body?.data) {
      textPlain += (textPlain ? '\n' : '') + decodeBase64UrlUtf8(part.body.data);
      return;
    }
    if (mime === 'text/html' && !part.filename && part.body?.data) {
      textHtml += (textHtml ? '\n' : '') + decodeBase64UrlUtf8(part.body.data);
      return;
    }
    if (part.filename || part.body?.attachmentId) {
      attachments.push({
        partIndex: idx,
        remoteAttachmentId: part.body?.attachmentId,
        fileName: part.filename || `attachment_${idx}`,
        mimeType: mime,
        size: part.body?.size ?? 0,
        contentId: cid,
        isInline: disp.includes('inline') || cid.length > 0,
      });
    }
  };

  walk(msg.payload);

  const headers: Record<string, string> = {};
  for (const h of msg.payload?.headers ?? []) {
    if (!headers[h.name]) headers[h.name] = h.value;
  }

  return {
    remoteId: msg.id,
    uid: Math.floor((Number(msg.internalDate) || Date.now()) / 1000),
    subject: headers.Subject ?? headers.subject ?? '',
    textPlain,
    textHtml,
    snippet: msg.snippet ?? '',
    inlineImages,
    attachments,
    headers,
  };
}

export async function updateGmailApiFlags(
  accessToken: string,
  remoteId: string,
  flags: { seen?: boolean; flagged?: boolean }
): Promise<void> {
  const addLabelIds: string[] = [];
  const removeLabelIds: string[] = [];

  if (flags.seen === true) removeLabelIds.push('UNREAD');
  if (flags.seen === false) addLabelIds.push('UNREAD');
  if (flags.flagged === true) addLabelIds.push('STARRED');
  if (flags.flagged === false) removeLabelIds.push('STARRED');

  if (addLabelIds.length === 0 && removeLabelIds.length === 0) return;
  await gmailFetch(accessToken, `/messages/${encodeURIComponent(remoteId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ addLabelIds, removeLabelIds }),
  });
}

export async function sendGmailApiEmail(
  accessToken: string,
  payload: {
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    textBody: string;
    htmlBody?: string;
    inlineImages?: Array<{ contentId: string; fileName: string; mimeType: string; base64: string }>;
    attachments?: Array<{ fileName: string; mimeType: string; base64: string }>;
    priority?: 'high' | 'normal' | 'low';
    sensitivity?: 'normal' | 'personal' | 'private' | 'confidential';
  }
): Promise<{ messageId: string }> {
  const atts = payload.attachments ?? [];
  const inlineImgs = payload.inlineImages ?? [];
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const mixedBoundary = `mymail_mix_${uid}`;
  const relBoundary = `mymail_rel_${uid}`;
  const altBoundary = `mymail_alt_${uid}`;
  const hasHtml = Boolean(payload.htmlBody && payload.htmlBody.trim());

  const headers = [
    `To: ${payload.to.join(', ')}`,
    ...(payload.cc?.length ? [`Cc: ${payload.cc.join(', ')}`] : []),
    ...(payload.bcc?.length ? [`Bcc: ${payload.bcc.join(', ')}`] : []),
    `Subject: ${payload.subject}`,
    ...(payload.priority === 'high'
      ? ['X-Priority: 1', 'Importance: high', 'Priority: urgent']
      : payload.priority === 'low'
        ? ['X-Priority: 5', 'Importance: low', 'Priority: non-urgent']
        : []),
    ...(payload.sensitivity === 'personal'
      ? ['Sensitivity: Personal']
      : payload.sensitivity === 'private'
        ? ['Sensitivity: Private']
        : payload.sensitivity === 'confidential'
          ? ['Sensitivity: Company-Confidential']
          : []),
    'MIME-Version: 1.0',
  ];

  // Build HTML section: `multipart/related` when inline CID images exist, else plain `text/html`
  const buildHtmlSection = (): { contentTypeHeader: string; body: string } => {
    if (inlineImgs.length === 0) {
      return {
        contentTypeHeader: 'Content-Type: text/html; charset="UTF-8"',
        body: payload.htmlBody ?? '',
      };
    }
    const relParts: string[] = [
      [
        `--${relBoundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        '',
        payload.htmlBody ?? '',
      ].join('\r\n'),
    ];
    for (const img of inlineImgs) {
      const safeName = img.fileName.replace(/["\r\n]/g, '_');
      const wrappedB64 = img.base64.replace(/\s+/g, '').replace(/.{1,76}/g, '$&\r\n').trim();
      relParts.push(
        [
          `--${relBoundary}`,
          `Content-Type: ${img.mimeType || 'image/png'}; name="${safeName}"`,
          `Content-Disposition: inline; filename="${safeName}"`,
          `Content-ID: <${img.contentId}>`,
          'Content-Transfer-Encoding: base64',
          '',
          wrappedB64,
        ].join('\r\n')
      );
    }
    relParts.push(`--${relBoundary}--`);
    return {
      contentTypeHeader: `Content-Type: multipart/related; boundary="${relBoundary}"`,
      body: relParts.join('\r\n'),
    };
  };

  let mimeBody = '';
  if (atts.length === 0) {
    if (hasHtml) {
      const htmlSec = buildHtmlSection();
      headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
      mimeBody = [
        `--${altBoundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        '',
        payload.textBody,
        `--${altBoundary}`,
        htmlSec.contentTypeHeader,
        '',
        htmlSec.body,
        `--${altBoundary}--`,
      ].join('\r\n');
    } else {
      headers.push('Content-Type: text/plain; charset="UTF-8"');
      mimeBody = payload.textBody;
    }
  } else {
    headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);
    const parts: string[] = [];
    if (hasHtml) {
      const htmlSec = buildHtmlSection();
      parts.push(
        [
          `--${mixedBoundary}`,
          `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
          '',
          `--${altBoundary}`,
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          payload.textBody,
          `--${altBoundary}`,
          htmlSec.contentTypeHeader,
          '',
          htmlSec.body,
          `--${altBoundary}--`,
        ].join('\r\n')
      );
    } else {
      parts.push(
        [
          `--${mixedBoundary}`,
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          payload.textBody,
        ].join('\r\n')
      );
    }
    for (const att of atts) {
      const safeName = att.fileName.replace(/["\r\n]/g, '_');
      const wrappedB64 = att.base64.replace(/\s+/g, '').replace(/.{1,76}/g, '$&\r\n').trim();
      parts.push(
        [
          `--${mixedBoundary}`,
          `Content-Type: ${att.mimeType || 'application/octet-stream'}; name="${safeName}"`,
          `Content-Disposition: attachment; filename="${safeName}"`,
          'Content-Transfer-Encoding: base64',
          '',
          wrappedB64,
        ].join('\r\n')
      );
    }
    parts.push(`--${mixedBoundary}--`);
    mimeBody = parts.join('\r\n');
  }

  const raw = encodeBase64UrlUtf8(`${headers.join('\r\n')}\r\n\r\n${mimeBody}`);
  const res = await gmailFetch<{ id: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw }),
  });
  return { messageId: res.id };
}
