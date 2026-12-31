import type { MailAuthType, MailSecurityMode } from '../../modules/angus-mail';

export type MailProviderId =
  | 'gmail'
  | 'exchange_online'
  | 'exchange_ews'
  | 'icloud'
  | 'yahoo'
  | 'zoho'
  | 'custom';

export type MailProtocolType =
  | 'gmail_api'
  | 'ms_graph'
  | 'exchange_ews'
  | 'imap';

export type MailCategory = 'primary' | 'transactions' | 'updates' | 'promotions';

export type FlagColor =
  | 'orange'
  | 'red'
  | 'purple'
  | 'blue'
  | 'yellow'
  | 'green'
  | 'grey';

export type SmartMailboxId =
  | 'all_inboxes'
  | 'vip'
  | 'flagged'
  | 'unread'
  | 'attachments'
  | 'to_cc'
  | 'remind_me'
  | 'send_later';

export interface SmartMailboxPreference {
  id: SmartMailboxId;
  visible: boolean;
}

export type SpecialUseFolder =
  | 'inbox'
  | 'sent'
  | 'drafts'
  | 'trash'
  | 'junk'
  | 'archive'
  | 'all'
  | 'flagged'
  | 'custom';

export interface MailAccount {
  id: string;
  email: string;
  username: string;
  displayName: string;
  provider: MailProviderId;
  protocol: MailProtocolType;
  authType: MailAuthType;
  imapHost: string;
  imapPort: number;
  imapSecurity: MailSecurityMode;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: MailSecurityMode;
  ewsUrl: string;
  colorHex: string;
  signatureHtml: string;
  isActive: boolean;
  createdAt: number;
  lastSyncAt: number | null;
}

export interface MailFolder {
  id: string;
  accountId: string;
  remoteId: string;
  name: string;
  fullName: string;
  delimiter: string;
  specialUse: SpecialUseFolder;
  holdsMessages: boolean;
  uidValidity: number;
  uidNext: number;
  lastSyncedUid: number;
  totalCount: number;
  unreadCount: number;
  syncedAt: number | null;
}

export interface EmailParticipant {
  name: string;
  email: string;
}

export interface MailMessage {
  id: string;
  accountId: string;
  folderId: string;
  folderName: string;
  remoteId: string;
  uid: number;
  threadKey: string;
  threadCount: number;
  messageId: string;
  inReplyTo: string;
  referencesHdr: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  toList: EmailParticipant[];
  ccList: EmailParticipant[];
  replyToList: EmailParticipant[];
  snippet: string;
  textPlain: string;
  textHtml: string;
  bodyLoaded: boolean;
  sentAt: number;
  receivedAt: number;
  sizeBytes: number;
  isSeen: boolean;
  isFlagged: boolean;
  flagColor: FlagColor;
  isAnswered: boolean;
  isDraft: boolean;
  hasAttachments: boolean;
  category: MailCategory;
  listUnsubscribe: string;
  listUnsubscribePost: string;
  snoozedUntil: number | null;
  isMuted: boolean;
  isWatched: boolean;
  headers: Record<string, string>;
  inlineImages: Record<string, string>;
}

export interface MailAttachment {
  id: string;
  messageId: string;
  accountId: string;
  folderName: string;
  remoteId: string;
  uid: number;
  partIndex: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentId: string;
  isInline: boolean;
  localPath: string | null;
  downloaded: boolean;
}

export interface SmartMailboxCounts {
  all_inboxes: number;
  vip: number;
  flagged: number;
  unread: number;
  attachments: number;
  to_cc: number;
  remind_me: number;
  send_later: number;
}

export type MailboxFilter =
  | { kind: 'smart'; smartId: SmartMailboxId; title: string }
  | { kind: 'folder'; accountId: string; folderFullName: string; title: string };

export type SearchFieldFilter = 'to' | 'from' | 'subject' | 'body';

export interface SearchFilterTokens {
  unreadOnly: boolean;
  flaggedOnly: boolean;
  hasAttachments: boolean;
  scope: 'all' | 'current';
  field?: SearchFieldFilter | null;
}

export interface NormalizedFolderInput {
  remoteId: string;
  name: string;
  fullName: string;
  delimiter: string;
  specialUse: SpecialUseFolder;
  holdsMessages: boolean;
  totalCount: number;
  unreadCount: number;
}

export interface NormalizedMessageHeader {
  remoteId: string;
  uid: number;
  threadHint?: string;
  messageId: string;
  inReplyTo: string;
  references: string;
  subject: string;
  from: EmailParticipant[];
  to: EmailParticipant[];
  cc: EmailParticipant[];
  replyTo: EmailParticipant[];
  sentAt: number;
  receivedAt: number;
  size: number;
  isSeen: boolean;
  isFlagged: boolean;
  isAnswered: boolean;
  isDraft: boolean;
  hasAttachments: boolean;
  listUnsubscribe: string;
  listUnsubscribePost: string;
  snippet: string;
  textPlain?: string;
  textHtml?: string;
  bodyLoaded?: boolean;
}

export interface NormalizedMessageBody {
  remoteId: string;
  uid: number;
  subject: string;
  textPlain: string;
  textHtml: string;
  snippet: string;
  inlineImages: Record<string, string>;
  attachments: Array<{
    partIndex: number;
    remoteAttachmentId?: string;
    fileName: string;
    mimeType: string;
    size: number;
    contentId: string;
    isInline: boolean;
  }>;
  headers: Record<string, string>;
}

export type ComposeMode = 'new' | 'reply' | 'reply_all' | 'forward';
export type MailPriorityLevel = 'high' | 'normal' | 'low';
export type MailSensitivityLevel = 'normal' | 'personal' | 'private' | 'confidential';
export type ImageResizePreset = 'small' | 'medium' | 'large' | 'actual';

export interface ComposeAttachment {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
  isLoading?: boolean;
}

export interface ComposeDraft {
  id: string;
  accountId: string;
  mode: ComposeMode;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  quotedHtml: string;
  inReplyTo: string;
  referencesHdr: string;
  attachments: ComposeAttachment[];
  priority?: MailPriorityLevel;
  sensitivity?: MailSensitivityLevel;
  updatedAt: number;
}

export interface OutboxQueueItem {
  id: string;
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
  status: 'pending' | 'scheduled' | 'sending' | 'failed';
  retryCount: number;
  lastError: string | null;
  createdAt: number;
}

export interface PendingUndoSend {
  jobId: string;
  draft: ComposeDraft;
  scheduledAt: number | null;
  executeAt: number;
  totalSeconds: number;
}
