import type { MailAccount } from '../types/mail';

function baseAccountLabel(acc: MailAccount): string {
  const email = acc.email.toLowerCase();
  const domain = email.split('@')[1] ?? '';

  if (acc.provider === 'gmail' || domain === 'gmail.com' || domain === 'googlemail.com') {
    return 'Gmail';
  }
  if (acc.provider === 'icloud' || domain === 'icloud.com' || domain === 'me.com' || domain === 'mac.com') {
    return 'iCloud';
  }
  if (acc.provider === 'yahoo' || domain.includes('yahoo.') || domain === 'ymail.com') {
    return 'Yahoo';
  }
  if (acc.provider === 'zoho' || domain.includes('zoho.')) {
    return 'Zoho Mail';
  }
  if (acc.provider === 'exchange_online' || domain === 'outlook.com' || domain === 'hotmail.com' || domain === 'live.com') {
    return 'Outlook';
  }

  // Known clean corporate domain prettification (e.g. shriramfinance.me -> Shriram Finance)
  const root = domain.split('.')[0] ?? '';
  if (root === 'shriramfinance') return 'Shriram Finance';
  if (root) {
    return root
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return acc.displayName || acc.email;
}

export function getAccountMailboxTitle(acc: MailAccount, allAccounts: MailAccount[]): string {
  const base = baseAccountLabel(acc);
  const duplicates = allAccounts.filter((other) => baseAccountLabel(other) === base);
  if (duplicates.length > 1) {
    const localPart = acc.email.split('@')[0] ?? acc.email;
    return `${base} (${localPart})`;
  }
  return base;
}
