import { isSafeExternalUrl } from '../utils/htmlSanitizer';
import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { getAccountById } from '../db/database';
import type { MailMessage } from '../types/mail';
import type { BrowserMode } from '../types/settings';
import { dispatchDraftNow } from './mailDispatchService';

export interface ParsedUnsubscribeInfo {
  httpUrl: string | null;
  mailtoAddress: string | null;
  mailtoSubject: string;
  supportsOneClickPost: boolean;
}

export function parseListUnsubscribe(msg: MailMessage): ParsedUnsubscribeInfo | null {
  const raw = (msg.listUnsubscribe || msg.headers['List-Unsubscribe'] || '').trim();
  if (!raw) return null;

  const postHdr = (msg.listUnsubscribePost || msg.headers['List-Unsubscribe-Post'] || '').toLowerCase();
  const matches = Array.from(raw.matchAll(/<([^>]+)>/g)).map((m) => (m[1] ?? '').trim());
  const candidates = matches.length > 0 ? matches : raw.split(',').map((s) => s.trim());

  let httpUrl: string | null = null;
  let mailtoAddress: string | null = null;
  let mailtoSubject = 'Unsubscribe';

  for (const item of candidates) {
    if (/^https?:\/\//i.test(item) && !httpUrl) {
      httpUrl = item;
    } else if (/^mailto:/i.test(item) && !mailtoAddress) {
      const stripped = item.replace(/^mailto:/i, '');
      const [addr, query] = stripped.split('?');
      if (addr) mailtoAddress = decodeURIComponent(addr);
      if (query) {
        const subjMatch = query.match(/(?:^|&)subject=([^&]+)/i);
        if (subjMatch?.[1]) {
          mailtoSubject = decodeURIComponent(subjMatch[1].replace(/\+/g, ' '));
        }
      }
    }
  }

  if (!httpUrl && !mailtoAddress) return null;

  return {
    httpUrl,
    mailtoAddress,
    mailtoSubject,
    supportsOneClickPost: Boolean(httpUrl && postHdr.includes('list-unsubscribe=one-click')),
  };
}

export async function executeUnsubscribe(
  msg: MailMessage,
  info: ParsedUnsubscribeInfo,
  browserMode: BrowserMode
): Promise<string> {
  // 1. RFC 8058 True One-Click HTTP POST
  if (info.supportsOneClickPost && info.httpUrl) {
    try {
      const res = await fetch(info.httpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'List-Unsubscribe=One-Click',
      });
      if (res.ok || res.status === 202 || res.status === 204) {
        return 'Unsubscribed automatically via RFC 8058 One-Click.';
      }
    } catch {
      // Fall through to browser or mailto
    }
  }

  // 2. Mailto automated unsubscribe dispatch
  if (info.mailtoAddress) {
    const account = await getAccountById(msg.accountId);
    if (account) {
      await dispatchDraftNow({
        id: `unsub_${Date.now()}`,
        accountId: account.id,
        mode: 'new',
        to: [info.mailtoAddress],
        cc: [],
        bcc: [],
        subject: info.mailtoSubject || 'Unsubscribe',
        bodyText: 'Please unsubscribe me from this mailing list.',
        bodyHtml: '',
        quotedHtml: '',
        inReplyTo: '',
        referencesHdr: '',
        attachments: [],
        updatedAt: Date.now(),
      });
      return `Sent unsubscribe request to ${info.mailtoAddress}.`;
    }
  }

  // 3. Fallback: open HTTP unsubscribe page
  if (info.httpUrl) {
    if (browserMode === 'in_app') {
      await WebBrowser.openBrowserAsync(info.httpUrl);
    } else {
      if (!isSafeExternalUrl(info.httpUrl, { allowHttp: true, blockPrivateIps: true })) {
    throw new Error('Blocked unsafe unsubscribe URL.');
  }
  await Linking.openURL(info.httpUrl);
    }
    return 'Opened mailing list unsubscribe page.';
  }

  throw new Error('No valid unsubscribe endpoint found.');
}
