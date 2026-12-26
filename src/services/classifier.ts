import type { MailCategory } from '../types/mail';

const TRANSACTION_KEYWORDS = [
  'receipt',
  'invoice',
  'order confirmed',
  'order #',
  'shipped',
  'out for delivery',
  'delivered',
  'payment received',
  'transaction alert',
  'card transaction',
  'debited',
  'credited',
  'amount debited',
  'amount credited',
  'transaction of rs',
  'transaction of inr',
  'upi',
  'bank statement',
  'otp',
  'verification code',
  'booking confirmed',
  'ticket',
  'itinerary',
  'emi',
  'loan',
  'disbursement',
  'sanction',
];

const PROMOTION_KEYWORDS = [
  'unsubscribe',
  '% off',
  'sale ends',
  'limited time',
  'flash sale',
  'exclusive offer',
  'promo code',
  'coupon',
  'cashback',
  'deal of the day',
  'shop now',
  'black friday',
  'festive offer',
];

const UPDATE_KEYWORDS = [
  'newsletter',
  'digest',
  'weekly update',
  'notification',
  'security alert',
  'new sign-in',
  'pull request',
  'github',
  'workflow',
  'policy update',
  'terms of service',
  'no-reply',
  'noreply',
];

export function classifyMessageCategory(params: {
  fromEmail: string;
  subject: string;
  snippet: string;
  listUnsubscribe: string;
  overrideCategory?: MailCategory | null;
}): MailCategory {
  if (params.overrideCategory) {
    return params.overrideCategory;
  }

  const email = params.fromEmail.toLowerCase();
  const subjTrim = params.subject.trim();
  const hay = `${params.subject} ${params.snippet}`.toLowerCase();
  const isAutomatedSender =
    email.includes('noreply') ||
    email.includes('no-reply') ||
    email.includes('alert') ||
    email.includes('notifications@') ||
    email.includes('updates@') ||
    email.includes('info@') ||
    email.includes('support@') ||
    email.includes('mailer') ||
    params.listUnsubscribe.trim().length > 0;

  // Human replies/forwards (`Re:`, `Fw:`, `Fwd:`) from real colleagues stay in Primary!
  if (/^(?:re|fw|fwd)\s*(?:\[\d+\])?\s*:/i.test(subjTrim) && !isAutomatedSender) {
    return 'primary';
  }

  if (TRANSACTION_KEYWORDS.some((kw) => hay.includes(kw))) {
    return 'transactions';
  }

  const hasUnsubscribe = params.listUnsubscribe.trim().length > 0;
  if (PROMOTION_KEYWORDS.some((kw) => hay.includes(kw))) {
    return 'promotions';
  }

  if (
    email.includes('noreply') ||
    email.includes('no-reply') ||
    email.includes('notifications@') ||
    email.includes('updates@') ||
    UPDATE_KEYWORDS.some((kw) => hay.includes(kw))
  ) {
    return hasUnsubscribe && hay.includes('offer') ? 'promotions' : 'updates';
  }

  if (hasUnsubscribe) {
    return 'updates';
  }

  return 'primary';
}


