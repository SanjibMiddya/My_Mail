import type { MailAttachment, MailCategory, MailMessage, MailboxFilter } from '../types/mail';

export interface CategoryBuckets {
  all: MailMessage[];
  primary: MailMessage[];
  transactions: MailMessage[];
  updates: MailMessage[];
  promotions: MailMessage[];
}

export interface CachedFolderEntry {
  key: string;
  buckets: CategoryBuckets;
  updatedAt: number;
}

export interface CachedBodyEntry {
  message: MailMessage;
  attachments: MailAttachment[];
  updatedAt: number;
}

const MAX_FOLDER_CACHE = 16;
const MAX_BODY_CACHE = 45;

const folderCache = new Map<string, CachedFolderEntry>();
const bodyCache = new Map<string, CachedBodyEntry>();

export function buildFilterCacheKey(filter: MailboxFilter, organizeByThread = true): string {
  const base =
    filter.kind === 'folder'
      ? `folder:${filter.accountId}:${filter.folderFullName}`
      : `smart:${filter.smartId}`;
  return `${base}:t${organizeByThread ? 1 : 0}`;
}

export function bucketizeMessages(rows: MailMessage[]): CategoryBuckets {
  const primary: MailMessage[] = [];
  const transactions: MailMessage[] = [];
  const updates: MailMessage[] = [];
  const promotions: MailMessage[] = [];

  for (const m of rows) {
    switch (m.category) {
      case 'transactions':
        transactions.push(m);
        break;
      case 'updates':
        updates.push(m);
        break;
      case 'promotions':
        promotions.push(m);
        break;
      case 'primary':
      default:
        primary.push(m);
        break;
    }
  }

  return { all: rows, primary, transactions, updates, promotions };
}

export function getCachedFolderBuckets(key: string): CategoryBuckets | null {
  const hit = folderCache.get(key);
  if (!hit) return null;
  // Touch LRU order
  folderCache.delete(key);
  folderCache.set(key, hit);
  return hit.buckets;
}

export function setCachedFolderMessages(key: string, rows: MailMessage[]): CategoryBuckets {
  const buckets = bucketizeMessages(rows);
  if (folderCache.has(key)) folderCache.delete(key);
  folderCache.set(key, { key, buckets, updatedAt: Date.now() });
  while (folderCache.size > MAX_FOLDER_CACHE) {
    const oldest = folderCache.keys().next().value;
    if (!oldest) break;
    folderCache.delete(oldest);
  }
  return buckets;
}

export function getCachedCategorySlice(
  key: string,
  category: MailCategory | 'all'
): MailMessage[] | null {
  const buckets = getCachedFolderBuckets(key);
  if (!buckets) return null;
  return buckets[category] ?? buckets.all;
}

/** Optimistically mutate cached folder rows across ALL cached folders in <1ms! */
export function patchCachedMessages(
  updater: (msg: MailMessage) => MailMessage | null
): void {
  for (const [k, entry] of folderCache.entries()) {
    let changed = false;
    const nextRows: MailMessage[] = [];
    for (const m of entry.buckets.all) {
      const res = updater(m);
      if (res === null) {
        changed = true;
      } else {
        if (res !== m) changed = true;
        nextRows.push(res);
      }
    }
    if (changed) {
      folderCache.set(k, {
        key: k,
        buckets: bucketizeMessages(nextRows),
        updatedAt: Date.now(),
      });
    }
  }
}

export function clearFolderMemoryCache(): void {
  folderCache.clear();
}

export function getCachedMessageBody(messageId: string): CachedBodyEntry | null {
  const hit = bodyCache.get(messageId);
  if (!hit) return null;
  bodyCache.delete(messageId);
  bodyCache.set(messageId, hit);
  return hit;
}

export function setCachedMessageBody(
  message: MailMessage,
  attachments: MailAttachment[]
): void {
  if (bodyCache.has(message.id)) bodyCache.delete(message.id);
  bodyCache.set(message.id, { message, attachments, updatedAt: Date.now() });
  while (bodyCache.size > MAX_BODY_CACHE) {
    const oldest = bodyCache.keys().next().value;
    if (!oldest) break;
    bodyCache.delete(oldest);
  }
}

export function invalidateCachedMessageBody(messageId: string): void {
  bodyCache.delete(messageId);
}

const webHeightCache = new Map<string, number>();

export function getCachedWebHeight(messageId: string): number | null {
  return webHeightCache.get(messageId) ?? null;
}

export function setCachedWebHeight(messageId: string, height: number): void {
  if (!messageId || !Number.isFinite(height) || height < 40) return;
  webHeightCache.set(messageId, height);
  if (webHeightCache.size > 200) {
    const oldest = webHeightCache.keys().next().value;
    if (oldest) webHeightCache.delete(oldest);
  }
}
