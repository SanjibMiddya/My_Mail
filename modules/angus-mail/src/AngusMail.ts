import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

export type MailSecurityMode = 'ssl' | 'starttls' | 'none';
export type MailAuthType = 'password' | 'oauth2';

export interface MailAccountConfig {
  email: string;
  displayName?: string;
  secret: string;
  authType: MailAuthType;
  imapHost: string;
  imapPort: number;
  imapSecurity: MailSecurityMode;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: MailSecurityMode;
  testSmtp?: boolean;
  fetchSnippet?: boolean;
}

export interface MailAddress {
  name: string;
  email: string;
}

export interface MailFolderInfo {
  name: string;
  fullName: string;
  delimiter: string;
  attributes: string[];
  specialUse: 'inbox' | 'sent' | 'drafts' | 'trash' | 'junk' | 'archive' | 'all' | 'flagged' | 'custom';
  holdsMessages: boolean;
  totalCount: number;
  unreadCount: number;
}

export interface FolderSyncState {
  folderName: string;
  uidValidity: number;
  uidNext: number;
  messageCount: number;
  unreadCount: number;
}

export interface MailHeaderRecord {
  uid: number;
  messageId: string;
  inReplyTo: string;
  references: string;
  subject: string;
  from: MailAddress[];
  to: MailAddress[];
  cc: MailAddress[];
  replyTo: MailAddress[];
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
}

export interface SyncFolderHeadersResult {
  uidValidity: number;
  uidNext: number;
  totalCount: number;
  unreadCount: number;
  messages: MailHeaderRecord[];
}

export interface MailAttachmentMeta {
  partIndex: number;
  fileName: string;
  mimeType: string;
  size: number;
  contentId: string;
  isInline: boolean;
}

export interface MailBodyResult {
  uid: number;
  subject: string;
  textPlain: string;
  textHtml: string;
  snippet: string;
  inlineImages: Record<string, string>;
  attachments: MailAttachmentMeta[];
  headers: Record<string, string>;
}

export interface SendAttachmentInput {
  path: string;
  fileName?: string;
}

export interface SendEmailPayload {
  fromEmail?: string;
  fromName?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  textBody?: string;
  htmlBody?: string;
  inReplyTo?: string;
  references?: string;
  appendToFolder?: string;
  attachments?: SendAttachmentInput[];
}

export interface FlagUpdatePayload {
  seen?: boolean;
  flagged?: boolean;
  answered?: boolean;
  draft?: boolean;
  deleted?: boolean;
}

export interface IdleNewMailEvent {
  accountId: string;
  folderName: string;
  count: number;
  uids: number[];
}

export interface IdleFlagsChangedEvent {
  accountId: string;
  folderName: string;
  uid: number;
}

export interface IdleStateEvent {
  accountId: string;
  folderName: string;
  state: 'connecting' | 'connected' | 'reconnecting' | 'stopped';
  error: string | null;
}

interface NativeAngusMailModule {
  isSupported?: boolean;
  engineVersion?: number;
  testConnection(config: MailAccountConfig): Promise<{
    imap: { connected: boolean; inboxTotal: number; inboxUnread: number };
    smtpConnected: boolean;
  }>;
  listFolders(config: MailAccountConfig): Promise<MailFolderInfo[]>;
  fetchFolderState(config: MailAccountConfig, folderName: string): Promise<FolderSyncState>;
  syncFolderHeaders(
    config: MailAccountConfig,
    folderName: string,
    lastUid: number,
    limit: number
  ): Promise<SyncFolderHeadersResult>;
  fetchFlagChanges(
    config: MailAccountConfig,
    folderName: string,
    uids: number[]
  ): Promise<Array<{ uid: number; isSeen: boolean; isFlagged: boolean; isAnswered: boolean; isDeleted: boolean }>>;
  fetchMessageBody(config: MailAccountConfig, folderName: string, uid: number): Promise<MailBodyResult>;
  fetchMessageBodies?(config: MailAccountConfig, folderName: string, uids: number[]): Promise<MailBodyResult[]>;
  downloadAttachment(
    config: MailAccountConfig,
    folderName: string,
    uid: number,
    partIndex: number,
    destPath: string
  ): Promise<{ path: string; size: number; mimeType: string }>;
  fetchRawSource(config: MailAccountConfig, folderName: string, uid: number): Promise<string>;
  updateFlags(
    config: MailAccountConfig,
    folderName: string,
    uids: number[],
    flags: FlagUpdatePayload
  ): Promise<{ updated: number }>;
  moveMessages(
    config: MailAccountConfig,
    fromFolder: string,
    toFolder: string,
    uids: number[]
  ): Promise<{ moved: number }>;
  deleteMessages(
    config: MailAccountConfig,
    folderName: string,
    uids: number[],
    expunge: boolean
  ): Promise<{ deleted: number }>;
  sendEmail(
    config: MailAccountConfig,
    payload: SendEmailPayload
  ): Promise<{ sent: boolean; messageId: string }>;
  appendDraft(
    config: MailAccountConfig,
    draftsFolder: string,
    payload: SendEmailPayload
  ): Promise<{ saved: boolean; messageId: string }>;
  startIdle(
    accountId: string,
    config: MailAccountConfig,
    folderName: string
  ): Promise<{ started: boolean; accountId: string }>;
  stopIdle(accountId: string): Promise<{ stopped: boolean; accountId: string }>;
  addListener?: (eventName: string, listener: (event: any) => void) => { remove: () => void };
}

let nativeAngusMail: NativeAngusMailModule | null = null;

if (Platform.OS === 'android') {
  try {
    nativeAngusMail = requireNativeModule<NativeAngusMailModule>('AngusMail');
  } catch {
    nativeAngusMail = null;
  }
}

export function isAngusMailNativeAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && nativeAngusMail?.isSupported);
}

export function getAngusMailEngineVersion(): number {
  return nativeAngusMail?.engineVersion ?? 0;
}

export function getAngusMailModule(): NativeAngusMailModule {
  if (!nativeAngusMail) {
    throw new Error('AngusMail native module is not linked in this APK build.');
  }
  return nativeAngusMail;
}

export function addIdleNewMailListener(listener: (event: IdleNewMailEvent) => void): { remove: () => void } {
  if (!nativeAngusMail?.addListener) {
    return { remove: () => {} };
  }
  return nativeAngusMail.addListener('onIdleNewMail', listener);
}

export function addIdleFlagsChangedListener(listener: (event: IdleFlagsChangedEvent) => void): { remove: () => void } {
  if (!nativeAngusMail?.addListener) {
    return { remove: () => {} };
  }
  return nativeAngusMail.addListener('onIdleFlagsChanged', listener);
}

export function addIdleStateListener(listener: (event: IdleStateEvent) => void): { remove: () => void } {
  if (!nativeAngusMail?.addListener) {
    return { remove: () => {} };
  }
  return nativeAngusMail.addListener('onIdleState', listener);
}

