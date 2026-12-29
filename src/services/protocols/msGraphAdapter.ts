import type {
  EmailParticipant,
  NormalizedFolderInput,
  NormalizedMessageBody,
  NormalizedMessageHeader,
  SpecialUseFolder,
} from '../../types/mail';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

async function graphFetch<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GRAPH_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Microsoft Graph (${res.status}): ${body.slice(0, 180) || res.statusText}`);
  }
  if (res.status === 204 || res.status === 202) {
    return {} as T;
  }
  return (await res.json()) as T;
}

function mapGraphFolderSpecialUse(displayName: string): SpecialUseFolder {
  const lower = displayName.toLowerCase();
  if (lower === 'inbox') return 'inbox';
  if (lower.includes('sent')) return 'sent';
  if (lower.includes('draft')) return 'drafts';
  if (lower.includes('deleted') || lower.includes('trash')) return 'trash';
  if (lower.includes('junk') || lower.includes('spam')) return 'junk';
  if (lower.includes('archive')) return 'archive';
  return 'custom';
}

interface GraphEmailAddr {
  emailAddress?: { name?: string; address?: string };
}

function mapParticipants(list?: GraphEmailAddr[]): EmailParticipant[] {
  return (list ?? [])
    .map((item) => ({
      name: item.emailAddress?.name ?? '',
      email: (item.emailAddress?.address ?? '').toLowerCase(),
    }))
    .filter((p) => p.email.length > 0);
}

export async function testMsGraphConnection(accessToken: string): Promise<{
  emailAddress: string;
  displayName: string;
  inboxTotal: number;
  inboxUnread: number;
}> {
  const me = await graphFetch<{
    mail?: string;
    userPrincipalName?: string;
    displayName?: string;
  }>(accessToken, '/me?$select=mail,userPrincipalName,displayName');

  const inbox = await graphFetch<{ totalItemCount?: number; unreadItemCount?: number }>(
    accessToken,
    '/me/mailFolders/inbox?$select=totalItemCount,unreadItemCount'
  );

  return {
    emailAddress: (me.mail || me.userPrincipalName || '').toLowerCase(),
    displayName: me.displayName || '',
    inboxTotal: inbox.totalItemCount ?? 0,
    inboxUnread: inbox.unreadItemCount ?? 0,
  };
}

export async function listMsGraphFolders(
  accessToken: string
): Promise<NormalizedFolderInput[]> {
  const data = await graphFetch<{
    value?: Array<{
      id: string;
      displayName: string;
      totalItemCount?: number;
      unreadItemCount?: number;
    }>;
  }>(accessToken, '/me/mailFolders?$top=30');

  return (data.value ?? []).map((f) => {
    const specialUse = mapGraphFolderSpecialUse(f.displayName);
    return {
      remoteId: f.id,
      name: f.displayName,
      fullName: specialUse === 'inbox' ? 'INBOX' : f.displayName,
      delimiter: '/',
      specialUse,
      holdsMessages: true,
      totalCount: f.totalItemCount ?? 0,
      unreadCount: f.unreadItemCount ?? 0,
    };
  });
}

interface GraphMessage {
  id: string;
  conversationId?: string;
  internetMessageId?: string;
  subject?: string;
  bodyPreview?: string;
  body?: { contentType?: string; content?: string };
  from?: GraphEmailAddr;
  toRecipients?: GraphEmailAddr[];
  ccRecipients?: GraphEmailAddr[];
  replyTo?: GraphEmailAddr[];
  sentDateTime?: string;
  receivedDateTime?: string;
  isRead?: boolean;
  isDraft?: boolean;
  hasAttachments?: boolean;
  flag?: { flagStatus?: string };
  internetMessageHeaders?: Array<{ name: string; value: string }>;
}

export async function syncMsGraphMessages(
  accessToken: string,
  folderRemoteId: string,
  limit = 45
): Promise<{ totalCount: number; unreadCount: number; messages: NormalizedMessageHeader[] }> {
  const safeLimit = Math.min(Math.max(limit, 1), 60);
  const folderPath =
    folderRemoteId.toUpperCase() === 'INBOX'
      ? 'inbox'
      : encodeURIComponent(folderRemoteId);

  const folderMeta = await graphFetch<{ totalItemCount?: number; unreadItemCount?: number }>(
    accessToken,
    `/me/mailFolders/${folderPath}?$select=totalItemCount,unreadItemCount`
  );

  const data = await graphFetch<{ value?: GraphMessage[] }>(
    accessToken,
    `/me/mailFolders/${folderPath}/messages?$top=${safeLimit}&$orderby=receivedDateTime desc&$select=id,conversationId,internetMessageId,subject,bodyPreview,from,toRecipients,ccRecipients,replyTo,sentDateTime,receivedDateTime,isRead,isDraft,hasAttachments,flag`
  );

  const messages: NormalizedMessageHeader[] = (data.value ?? []).map((m) => {
    const recMs = m.receivedDateTime ? Date.parse(m.receivedDateTime) : Date.now();
    const sentMs = m.sentDateTime ? Date.parse(m.sentDateTime) : recMs;
    const fromArr = m.from ? mapParticipants([m.from]) : [];
    return {
      remoteId: m.id,
      uid: Math.floor((Number.isFinite(recMs) ? recMs : Date.now()) / 1000),
      threadHint: m.conversationId ? `graph:${m.conversationId}` : undefined,
      messageId: m.internetMessageId ?? '',
      inReplyTo: '',
      references: '',
      subject: m.subject || '(No Subject)',
      from: fromArr,
      to: mapParticipants(m.toRecipients),
      cc: mapParticipants(m.ccRecipients),
      replyTo: mapParticipants(m.replyTo),
      sentAt: Number.isFinite(sentMs) ? sentMs : Date.now(),
      receivedAt: Number.isFinite(recMs) ? recMs : Date.now(),
      size: 0,
      isSeen: Boolean(m.isRead),
      isFlagged: m.flag?.flagStatus === 'flagged',
      isAnswered: false,
      isDraft: Boolean(m.isDraft),
      hasAttachments: Boolean(m.hasAttachments),
      listUnsubscribe: '',
      listUnsubscribePost: '',
      snippet: m.bodyPreview ?? '',
    };
  });

  return {
    totalCount: folderMeta.totalItemCount ?? messages.length,
    unreadCount: folderMeta.unreadItemCount ?? messages.filter((m) => !m.isSeen).length,
    messages,
  };
}

export async function fetchMsGraphMessageBody(
  accessToken: string,
  remoteId: string
): Promise<NormalizedMessageBody> {
  const msg = await graphFetch<GraphMessage>(
    accessToken,
    `/me/messages/${encodeURIComponent(remoteId)}?$select=id,subject,bodyPreview,body,receivedDateTime,hasAttachments,internetMessageHeaders`
  );

  const isHtml = (msg.body?.contentType ?? '').toLowerCase() === 'html';
  const textHtml = isHtml ? (msg.body?.content ?? '') : '';
  const textPlain = !isHtml ? (msg.body?.content ?? '') : (msg.bodyPreview ?? '');

  const attachments: NormalizedMessageBody['attachments'] = [];
  const inlineImages: Record<string, string> = {};

  if (msg.hasAttachments) {
    try {
      const attRes = await graphFetch<{
        value?: Array<{
          id: string;
          name?: string;
          contentType?: string;
          size?: number;
          contentId?: string;
          isInline?: boolean;
          contentBytes?: string;
        }>;
      }>(accessToken, `/me/messages/${encodeURIComponent(remoteId)}/attachments`);

      (attRes.value ?? []).forEach((att, idx) => {
        const mime = (att.contentType ?? 'application/octet-stream').toLowerCase();
        if (att.isInline && att.contentId && att.contentBytes && mime.startsWith('image/')) {
          inlineImages[att.contentId] = `data:${mime};base64,${att.contentBytes}`;
        }
        attachments.push({
          partIndex: idx,
          remoteAttachmentId: att.id,
          fileName: att.name || `attachment_${idx}`,
          mimeType: mime,
          size: att.size ?? 0,
          contentId: att.contentId ?? '',
          isInline: Boolean(att.isInline),
        });
      });
    } catch {
      // Non-fatal attachment metadata failure
    }
  }

  const headers: Record<string, string> = {};
  for (const h of msg.internetMessageHeaders ?? []) {
    if (!headers[h.name]) headers[h.name] = h.value;
  }

  const recMs = msg.receivedDateTime ? Date.parse(msg.receivedDateTime) : Date.now();
  return {
    remoteId: msg.id,
    uid: Math.floor((Number.isFinite(recMs) ? recMs : Date.now()) / 1000),
    subject: msg.subject ?? '',
    textPlain,
    textHtml,
    snippet: msg.bodyPreview ?? '',
    inlineImages,
    attachments,
    headers,
  };
}

export async function updateMsGraphFlags(
  accessToken: string,
  remoteId: string,
  flags: { seen?: boolean; flagged?: boolean }
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (flags.seen !== undefined) body.isRead = flags.seen;
  if (flags.flagged !== undefined) {
    body.flag = { flagStatus: flags.flagged ? 'flagged' : 'notFlagged' };
  }
  if (Object.keys(body).length === 0) return;

  await graphFetch(accessToken, `/me/messages/${encodeURIComponent(remoteId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export async function sendMsGraphEmail(
  accessToken: string,
  payload: {
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    htmlBody: string;
    inlineImages?: Array<{ contentId: string; fileName: string; mimeType: string; base64: string }>;
    attachments?: Array<{ fileName: string; mimeType: string; base64: string }>;
    priority?: 'high' | 'normal' | 'low';
    sensitivity?: 'normal' | 'personal' | 'private' | 'confidential';
  }
): Promise<void> {
  const mapRec = (arr?: string[]) =>
    (arr ?? []).map((address) => ({ emailAddress: { address } }));

  const graphAtts: Array<Record<string, unknown>> = [
    ...(payload.inlineImages ?? []).map((img) => ({
      '@odata.type': '#microsoft.graph.fileAttachment',
      name: img.fileName,
      contentType: img.mimeType || 'image/png',
      contentBytes: img.base64,
      isInline: true,
      contentId: img.contentId,
    })),
    ...(payload.attachments ?? []).map((a) => ({
      '@odata.type': '#microsoft.graph.fileAttachment',
      name: a.fileName,
      contentType: a.mimeType || 'application/octet-stream',
      contentBytes: a.base64,
      isInline: false,
    })),
  ];

  await graphFetch(accessToken, '/me/sendMail', {
    method: 'POST',
    body: JSON.stringify({
      message: {
        subject: payload.subject,
        ...(payload.priority && payload.priority !== 'normal' ? { importance: payload.priority } : {}),
        ...(payload.sensitivity && payload.sensitivity !== 'normal'
          ? {
              internetMessageHeaders: [
                {
                  name: 'Sensitivity',
                  value:
                    payload.sensitivity === 'confidential'
                      ? 'Company-Confidential'
                      : payload.sensitivity === 'private'
                        ? 'Private'
                        : 'Personal',
                },
              ],
            }
          : {}),
        body: { contentType: 'HTML', content: payload.htmlBody },
        toRecipients: mapRec(payload.to),
        ccRecipients: mapRec(payload.cc),
        bccRecipients: mapRec(payload.bcc),
        ...(graphAtts.length > 0 ? { attachments: graphAtts } : {}),
      },
      saveToSentItems: true,
    }),
  });
}

