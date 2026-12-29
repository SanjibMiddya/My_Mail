import type {
  NormalizedFolderInput,
  NormalizedMessageBody,
  NormalizedMessageHeader,
  SpecialUseFolder,
} from '../../types/mail';
import { encodeBase64Utf8 } from '../../utils/base64';
import { readFileAsBase64, writeBase64ToFile } from '../../utils/fsBridge';

export interface EwsCredentials {
  ewsUrl: string;
  username: string;
  secret: string;
  authType: 'password' | 'oauth2';
}

function xmlEscape(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlUnescape(val: string): string {
  return val
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractTagText(xml: string, tagName: string): string {
  const re = new RegExp(
    `<(?:[a-z0-9_]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-z0-9_]+:)?${tagName}>`,
    'i'
  );
  const m = xml.match(re);
  return m ? xmlUnescape((m[1] ?? '').trim()) : '';
}

function extractBlocks(xml: string, tagName: string): string[] {
  const re = new RegExp(
    `<(?:[a-z0-9_]+:)?${tagName}(?:\\s[^>]*)?>[\\s\\S]*?<\\/(?:[a-z0-9_]+:)?${tagName}>`,
    'gi'
  );
  return xml.match(re) ?? [];
}

function extractAttr(xml: string, tagName: string, attrName: string): string {
  const re = new RegExp(`<(?:[a-z0-9_]+:)?${tagName}[^>]*\\s${attrName}="([^"]+)"`, 'i');
  const m = xml.match(re);
  return m ? xmlUnescape(m[1] ?? '') : '';
}

async function ewsSoapRequest(creds: EwsCredentials, soapBody: string): Promise<string> {
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages"
  xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"
  xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Header>
    <t:RequestServerVersion Version="Exchange2013_SP1" />
  </soap:Header>
  <soap:Body>${soapBody}</soap:Body>
</soap:Envelope>`;

  const authHeader =
    creds.authType === 'oauth2'
      ? `Bearer ${creds.secret}`
      : `Basic ${encodeBase64Utf8(`${creds.username}:${creds.secret}`)}`;

  const res = await fetch(creds.ewsUrl.trim(), {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'text/xml; charset=utf-8',
    },
    body: envelope,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Exchange EWS (${res.status}): ${extractTagText(text, 'MessageText') || res.statusText}`
    );
  }
  if (text.includes('ResponseClass="Error"')) {
    const errText = extractTagText(text, 'MessageText') || 'Exchange EWS returned an error';
    throw new Error(`Exchange EWS: ${errText}`);
  }
  return text;
}

function mapEwsSpecialUse(displayName: string): SpecialUseFolder {
  const lower = displayName.toLowerCase();
  if (lower === 'inbox') return 'inbox';
  if (lower.includes('sent')) return 'sent';
  if (lower.includes('draft')) return 'drafts';
  if (lower.includes('deleted') || lower.includes('trash')) return 'trash';
  if (lower.includes('junk') || lower.includes('spam')) return 'junk';
  if (lower.includes('archive')) return 'archive';
  return 'custom';
}

export async function testExchangeEwsConnection(creds: EwsCredentials): Promise<{
  inboxTotal: number;
  inboxUnread: number;
}> {
  const xml = await ewsSoapRequest(
    creds,
    `<m:GetFolder>
      <m:FolderShape><t:BaseShape>Default</t:BaseShape></m:FolderShape>
      <m:FolderIds><t:DistinguishedFolderId Id="inbox" /></m:FolderIds>
    </m:GetFolder>`
  );
  return {
    inboxTotal: Number(extractTagText(xml, 'TotalCount')) || 0,
    inboxUnread: Number(extractTagText(xml, 'UnreadCount')) || 0,
  };
}

export async function listExchangeEwsFolders(
  creds: EwsCredentials
): Promise<NormalizedFolderInput[]> {
  const xml = await ewsSoapRequest(
    creds,
    `<m:FindFolder Traversal="Shallow">
      <m:FolderShape><t:BaseShape>Default</t:BaseShape></m:FolderShape>
      <m:ParentFolderIds><t:DistinguishedFolderId Id="msgfolderroot" /></m:ParentFolderIds>
    </m:FindFolder>`
  );

  const blocks = extractBlocks(xml, 'Folder');
  return blocks
    .map((blk) => {
      const id = extractAttr(blk, 'FolderId', 'Id');
      const displayName = extractTagText(blk, 'DisplayName');
      const total = Number(extractTagText(blk, 'TotalCount')) || 0;
      const unread = Number(extractTagText(blk, 'UnreadCount')) || 0;
      const specialUse = mapEwsSpecialUse(displayName);
      return {
        remoteId: id || (specialUse === 'inbox' ? 'inbox' : displayName),
        name: displayName || 'Folder',
        fullName: specialUse === 'inbox' ? 'INBOX' : displayName,
        delimiter: '/',
        specialUse,
        holdsMessages: true,
        totalCount: total,
        unreadCount: unread,
      };
    })
    .filter((f) => f.name.length > 0);
}

export async function syncExchangeEwsMessages(
  creds: EwsCredentials,
  folderRemoteId: string,
  limit = 45
): Promise<{ totalCount: number; unreadCount: number; messages: NormalizedMessageHeader[] }> {
  const folderRefXml =
    folderRemoteId.toLowerCase() === 'inbox' || folderRemoteId.toUpperCase() === 'INBOX'
      ? '<t:DistinguishedFolderId Id="inbox" />'
      : `<t:FolderId Id="${xmlEscape(folderRemoteId)}" />`;

  const xml = await ewsSoapRequest(
    creds,
    `<m:FindItem Traversal="Shallow">
      <m:ItemShape>
        <t:BaseShape>Default</t:BaseShape>
        <t:AdditionalProperties>
          <t:FieldURI FieldURI="item:DateTimeReceived" />
          <t:FieldURI FieldURI="item:HasAttachments" />
          <t:FieldURI FieldURI="message:IsRead" />
          <t:FieldURI FieldURI="message:InternetMessageId" />
          <t:FieldURI FieldURI="item:ConversationId" />
        </t:AdditionalProperties>
      </m:ItemShape>
      <m:IndexedPageItemView MaxEntriesReturned="${Math.min(limit, 60)}" Offset="0" BasePoint="Beginning" />
      <m:SortOrder>
        <t:FieldOrder Order="Descending">
          <t:FieldURI FieldURI="item:DateTimeReceived" />
        </t:FieldOrder>
      </m:SortOrder>
      <m:ParentFolderIds>${folderRefXml}</m:ParentFolderIds>
    </m:FindItem>`
  );

  const msgBlocks = extractBlocks(xml, 'Message');
  const messages: NormalizedMessageHeader[] = msgBlocks.map((blk) => {
    const itemId = extractAttr(blk, 'ItemId', 'Id');
    const convId = extractAttr(blk, 'ConversationId', 'Id');
    const subject = extractTagText(blk, 'Subject') || '(No Subject)';
    const recStr = extractTagText(blk, 'DateTimeReceived');
    const sentStr = extractTagText(blk, 'DateTimeSent') || recStr;
    const recMs = recStr ? Date.parse(recStr) : Date.now();
    const sentMs = sentStr ? Date.parse(sentStr) : recMs;
    const fromBlock = extractBlocks(blk, 'From')[0] ?? '';
    const fromName = extractTagText(fromBlock, 'Name');
    const fromEmail = extractTagText(fromBlock, 'EmailAddress').toLowerCase();
    const isRead = extractTagText(blk, 'IsRead').toLowerCase() === 'true';
    const hasAttachments = extractTagText(blk, 'HasAttachments').toLowerCase() === 'true';
    const size = Number(extractTagText(blk, 'Size')) || 0;
    const internetMsgId = extractTagText(blk, 'InternetMessageId');

    return {
      remoteId: itemId,
      uid: Math.floor((Number.isFinite(recMs) ? recMs : Date.now()) / 1000),
      threadHint: convId ? `ews:${convId}` : undefined,
      messageId: internetMsgId,
      inReplyTo: '',
      references: '',
      subject,
      from: fromEmail ? [{ name: fromName, email: fromEmail }] : [],
      to: [],
      cc: [],
      replyTo: [],
      sentAt: Number.isFinite(sentMs) ? sentMs : Date.now(),
      receivedAt: Number.isFinite(recMs) ? recMs : Date.now(),
      size,
      isSeen: isRead,
      isFlagged: false,
      isAnswered: false,
      isDraft: false,
      hasAttachments,
      listUnsubscribe: '',
      listUnsubscribePost: '',
      snippet: '',
    };
  });

  return {
    totalCount: messages.length,
    unreadCount: messages.filter((m) => !m.isSeen).length,
    messages,
  };
}

export async function fetchExchangeEwsMessageBody(
  creds: EwsCredentials,
  itemId: string
): Promise<NormalizedMessageBody> {
  const xml = await ewsSoapRequest(
    creds,
    `<m:GetItem>
      <m:ItemShape>
        <t:BaseShape>AllProperties</t:BaseShape>
        <t:BodyType>HTML</t:BodyType>
      </m:ItemShape>
      <m:ItemIds><t:ItemId Id="${xmlEscape(itemId)}" /></m:ItemIds>
    </m:GetItem>`
  );

  const subject = extractTagText(xml, 'Subject');
  const body = extractTagText(xml, 'Body');
  const snippet = body
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);

  const attBlocks = extractBlocks(xml, 'FileAttachment');
  const attachments: NormalizedMessageBody['attachments'] = attBlocks.map((blk, idx) => ({
    partIndex: idx,
    remoteAttachmentId: extractAttr(blk, 'AttachmentId', 'Id'),
    fileName: extractTagText(blk, 'Name') || `attachment_${idx}`,
    mimeType: (extractTagText(blk, 'ContentType') || 'application/octet-stream').toLowerCase(),
    size: Number(extractTagText(blk, 'Size')) || 0,
    contentId: extractTagText(blk, 'ContentId'),
    isInline: extractTagText(blk, 'IsInline').toLowerCase() === 'true',
  }));

  const headers: Record<string, string> = {};
  for (const hBlk of extractBlocks(xml, 'InternetMessageHeader')) {
    const hName = extractAttr(hBlk, 'InternetMessageHeader', 'HeaderName');
    const hVal = extractTagText(hBlk, 'InternetMessageHeader');
    if (hName && !headers[hName]) {
      headers[hName] = hVal;
    }
  }

  return {
    remoteId: itemId,
    uid: Math.floor(Date.now() / 1000),
    subject,
    textPlain: snippet,
    textHtml: body,
    snippet,
    inlineImages: {},
    attachments,
    headers,
  };
}

export async function downloadExchangeEwsAttachment(
  creds: EwsCredentials,
  attachmentId: string,
  destUri: string
): Promise<string> {
  const xml = await ewsSoapRequest(
    creds,
    `<m:GetAttachment>
      <m:AttachmentIds><t:AttachmentId Id="${xmlEscape(attachmentId)}" /></m:AttachmentIds>
    </m:GetAttachment>`
  );
  const contentB64 = extractTagText(xml, 'Content');
  if (!contentB64) {
    throw new Error('Exchange EWS returned empty attachment content.');
  }
  return writeBase64ToFile(destUri, contentB64);
}

function buildRecipientsXml(tag: string, emails?: string[]): string {
  const valid = (emails ?? []).map((e) => e.trim()).filter(Boolean);
  if (valid.length === 0) return '';
  const items = valid
    .map((addr) => `<t:Mailbox><t:EmailAddress>${xmlEscape(addr)}</t:EmailAddress></t:Mailbox>`)
    .join('');
  return `<t:${tag}>${items}</t:${tag}>`;
}

export async function sendOrSaveExchangeEwsEmail(
  creds: EwsCredentials,
  payload: {
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    htmlBody: string;
    inlineImages?: Array<{ contentId: string; fileName: string; mimeType: string; base64: string }>;
    attachments?: Array<{ uri: string; fileName: string; mimeType: string }>;
    saveOnly?: boolean;
    priority?: 'high' | 'normal' | 'low';
    sensitivity?: 'normal' | 'personal' | 'private' | 'confidential';
  }
): Promise<{ itemId: string }> {
  const disposition = payload.saveOnly ? 'SaveOnly' : 'SendAndSaveCopy';
  const targetFolder = payload.saveOnly ? 'drafts' : 'sentitems';
  const hasAnyAtts = Boolean((payload.attachments?.length ?? 0) > 0 || (payload.inlineImages?.length ?? 0) > 0);

  const createXml = await ewsSoapRequest(
    creds,
    `<m:CreateItem MessageDisposition="${hasAnyAtts ? 'SaveOnly' : disposition}">
      <m:SavedItemFolderId><t:DistinguishedFolderId Id="${targetFolder}" /></m:SavedItemFolderId>
      <m:Items>
        <t:Message>
          <t:Subject>${xmlEscape(payload.subject)}</t:Subject>
          ${payload.sensitivity && payload.sensitivity !== 'normal' ? `<t:Sensitivity>${payload.sensitivity === 'confidential' ? 'Confidential' : payload.sensitivity === 'private' ? 'Private' : 'Personal'}</t:Sensitivity>` : ''}
          <t:Body BodyType="HTML">${xmlEscape(payload.htmlBody)}</t:Body>
          ${payload.priority && payload.priority !== 'normal' ? `<t:Importance>${payload.priority === 'high' ? 'High' : 'Low'}</t:Importance>` : ''}
          ${buildRecipientsXml('ToRecipients', payload.to)}
          ${buildRecipientsXml('CcRecipients', payload.cc)}
          ${buildRecipientsXml('BccRecipients', payload.bcc)}
        </t:Message>
      </m:Items>
    </m:CreateItem>`
  );

  const itemId = extractAttr(createXml, 'ItemId', 'Id');
  const changeKey = extractAttr(createXml, 'ItemId', 'ChangeKey');

  if (hasAnyAtts && itemId) {
    const attNodes: string[] = [];
    for (const img of payload.inlineImages ?? []) {
      attNodes.push(
        `<t:FileAttachment>
          <t:Name>${xmlEscape(img.fileName)}</t:Name>
          <t:ContentType>${xmlEscape(img.mimeType || 'image/png')}</t:ContentType>
          <t:ContentId>${xmlEscape(img.contentId)}</t:ContentId>
          <t:IsInline>true</t:IsInline>
          <t:Content>${img.base64}</t:Content>
        </t:FileAttachment>`
      );
    }
    for (const att of payload.attachments ?? []) {
      const b64 = await readFileAsBase64(att.uri);
      attNodes.push(
        `<t:FileAttachment>
          <t:Name>${xmlEscape(att.fileName)}</t:Name>
          <t:ContentType>${xmlEscape(att.mimeType || 'application/octet-stream')}</t:ContentType>
          <t:IsInline>false</t:IsInline>
          <t:Content>${b64}</t:Content>
        </t:FileAttachment>`
      );
    }

    const attXml = await ewsSoapRequest(
      creds,
      `<m:CreateAttachment>
        <m:ParentItemId Id="${xmlEscape(itemId)}" ${changeKey ? `ChangeKey="${xmlEscape(changeKey)}"` : ''} />
        <m:Attachments>${attNodes.join('')}</m:Attachments>
      </m:CreateAttachment>`
    );

    const updatedChangeKey = extractAttr(attXml, 'AttachmentId', 'RootItemChangeKey') || changeKey;

    if (!payload.saveOnly) {
      await ewsSoapRequest(
        creds,
        `<m:SendItem SaveItemToFolder="true">
          <m:ItemIds>
            <t:ItemId Id="${xmlEscape(itemId)}" ${updatedChangeKey ? `ChangeKey="${xmlEscape(updatedChangeKey)}"` : ''} />
          </m:ItemIds>
          <m:SavedItemFolderId><t:DistinguishedFolderId Id="sentitems" /></m:SavedItemFolderId>
        </m:SendItem>`
      );
    }
  }

  return { itemId };
}

export async function updateExchangeEwsSeen(
  creds: EwsCredentials,
  itemId: string,
  isSeen: boolean
): Promise<void> {
  await ewsSoapRequest(
    creds,
    `<m:UpdateItem MessageDisposition="SaveOnly" ConflictResolution="AlwaysOverwrite">
      <m:ItemChanges>
        <t:ItemChange>
          <t:ItemId Id="${xmlEscape(itemId)}" />
          <t:Updates>
            <t:SetItemField>
              <t:FieldURI FieldURI="message:IsRead" />
              <t:Message><t:IsRead>${isSeen ? 'true' : 'false'}</t:IsRead></t:Message>
            </t:SetItemField>
          </t:Updates>
        </t:ItemChange>
      </m:ItemChanges>
    </m:UpdateItem>`
  );
}
