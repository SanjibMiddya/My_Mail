import { getAngusMailModule, isAngusMailNativeAvailable } from '../../modules/angus-mail';
import {
  deleteMessageLocal,
  findSpecialFolder,
  getAccountById,
  moveMessageLocal,
  setMessageFlaggedLocal,
  setThreadsSeenLocal,
  setMessageSnoozeLocal,
} from '../db/database';
import type { FlagColor, MailMessage } from '../types/mail';
import { updateExchangeEwsSeen } from './protocols/exchangeEwsAdapter';
import { updateGmailApiFlags } from './protocols/gmailApiAdapter';
import { updateMsGraphFlags } from './protocols/msGraphAdapter';
import { buildImapNativeConfig, resolveActiveSecret } from './syncEngine';

export async function syncBatchSetSeen(msgs: MailMessage[], isSeen: boolean): Promise<void> {
  if (msgs.length === 0) return;

  // 1) Atomically update EVERY message in EVERY affected thread locally (prevents snap-back!)
  const affected = await setThreadsSeenLocal(
    msgs.map((m) => ({
      id: m.id,
      accountId: m.accountId,
      folderName: m.folderName,
      threadKey: m.threadKey,
    })),
    isSeen
  );

  // 2) Batch remote flag sync per (accountId, folderName) — 1 IMAP socket per folder, ZERO storm!
  void (async () => {
    const byFolder = new Map<string, { accountId: string; folderName: string; uids: number[]; remoteIds: string[] }>();
    for (const item of affected) {
      const k = `${item.accountId}::${item.folderName}`;
      let bucket = byFolder.get(k);
      if (!bucket) {
        bucket = { accountId: item.accountId, folderName: item.folderName, uids: [], remoteIds: [] };
        byFolder.set(k, bucket);
      }
      if (item.uid > 0) bucket.uids.push(item.uid);
      if (item.remoteId) bucket.remoteIds.push(item.remoteId);
    }

    for (const group of byFolder.values()) {
      try {
        const account = await getAccountById(group.accountId);
        if (!account) continue;
        if (account.protocol === 'gmail_api') {
          const token = await resolveActiveSecret(account);
          for (const rid of group.remoteIds) {
            await updateGmailApiFlags(token, rid, { seen: isSeen }).catch(() => {});
          }
        } else if (account.protocol === 'ms_graph') {
          const token = await resolveActiveSecret(account);
          for (const rid of group.remoteIds) {
            await updateMsGraphFlags(token, rid, { seen: isSeen }).catch(() => {});
          }
        } else if (account.protocol === 'exchange_ews') {
          const secret = await resolveActiveSecret(account);
          for (const rid of group.remoteIds) {
            await updateExchangeEwsSeen(
              {
                ewsUrl: account.ewsUrl,
                username: account.username || account.email,
                secret,
                authType: account.authType,
              },
              rid,
              isSeen
            ).catch(() => {});
          }
        } else if (account.protocol === 'imap' && isAngusMailNativeAvailable() && group.uids.length > 0) {
          const native = getAngusMailModule();
          const config = await buildImapNativeConfig(account);
          const uniqueUids = Array.from(new Set(group.uids));
          for (let i = 0; i < uniqueUids.length; i += 100) {
            const chunk = uniqueUids.slice(i, i + 100);
            await native.updateFlags(config, group.folderName, chunk, { seen: isSeen });
          }
        }
      } catch {
        // Local update remains applied cleanly
      }
    }
  })();
}

export async function syncSetSeen(msg: MailMessage, isSeen: boolean): Promise<void> {
  await syncBatchSetSeen([msg], isSeen);
}

export async function syncSetFlagged(
  msg: MailMessage,
  isFlagged: boolean,
  flagColor: FlagColor = 'orange'
): Promise<void> {
  await setMessageFlaggedLocal(msg.id, isFlagged, flagColor);

  void (async () => {
    try {
      const account = await getAccountById(msg.accountId);
      if (!account) return;
      if (account.protocol === 'gmail_api') {
        const token = await resolveActiveSecret(account);
        await updateGmailApiFlags(token, msg.remoteId, { flagged: isFlagged });
      } else if (account.protocol === 'ms_graph') {
        const token = await resolveActiveSecret(account);
        await updateMsGraphFlags(token, msg.remoteId, { flagged: isFlagged });
      } else if (account.protocol === 'imap' && isAngusMailNativeAvailable() && msg.uid > 0) {
        const native = getAngusMailModule();
        const config = await buildImapNativeConfig(account);
        await native.updateFlags(config, msg.folderName, [msg.uid], { flagged: isFlagged });
      }
    } catch {
      // Non-fatal
    }
  })();
}

export async function syncMoveToFolder(
  msg: MailMessage,
  targetFolderFullName: string
): Promise<void> {
  await moveMessageLocal(msg.id, targetFolderFullName);

  void (async () => {
    try {
      const account = await getAccountById(msg.accountId);
      if (!account) return;
      if (account.protocol === 'imap' && isAngusMailNativeAvailable() && msg.uid > 0) {
        const native = getAngusMailModule();
        const config = await buildImapNativeConfig(account);
        await native.moveMessages(config, msg.folderName, targetFolderFullName, [msg.uid]);
      }
    } catch {
      // Non-fatal
    }
  })();
}

export async function syncArchiveMessage(msg: MailMessage): Promise<void> {
  const archiveFolder =
    (await findSpecialFolder(msg.accountId, 'archive')) ??
    (await findSpecialFolder(msg.accountId, 'all'));
  if (archiveFolder && archiveFolder.fullName !== msg.folderName) {
    await syncMoveToFolder(msg, archiveFolder.fullName);
  } else {
    await deleteMessageLocal(msg.id);
  }
}

export async function syncTrashMessage(msg: MailMessage): Promise<void> {
  const trashFolder = await findSpecialFolder(msg.accountId, 'trash');
  if (trashFolder && trashFolder.fullName !== msg.folderName) {
    await syncMoveToFolder(msg, trashFolder.fullName);
    return;
  }

  await deleteMessageLocal(msg.id);
  void (async () => {
    try {
      const account = await getAccountById(msg.accountId);
      if (!account) return;
      if (account.protocol === 'imap' && isAngusMailNativeAvailable() && msg.uid > 0) {
        const native = getAngusMailModule();
        const config = await buildImapNativeConfig(account);
        await native.deleteMessages(config, msg.folderName, [msg.uid], true);
      }
    } catch {
      // Non-fatal
    }
  })();
}

export async function snoozeMessageUntil(msg: MailMessage, untilMs: number | null): Promise<void> {
  await setMessageSnoozeLocal(msg.id, untilMs);
}
