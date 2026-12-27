import { decodeHtmlEntities } from './htmlEntities';

const PRESERVE_ACRONYMS = new Set([
  'KYC', 'HR', 'IT', 'OTP', 'HDFC', 'SBI', 'ICICI', 'SFL', 'CRIF', 'EMI',
  'NOC', 'RC', 'GST', 'PAN', 'UIDAI', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'NACH',
  'ECS', 'EV', 'AI', 'UI', 'API', 'PDF', 'VIP', 'ATM', 'RBI', 'IRDAI', 'SGIC',
]);

function toSmartTitleWord(word: string): string {
  const clean = word.trim();
  if (!clean) return '';
  const upper = clean.toUpperCase();
  if (PRESERVE_ACRONYMS.has(upper)) return upper;
  if (clean.length <= 2 && /^[A-Z]+$/.test(clean)) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

function titleCasePhrase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) =>
      tok
        .split('-')
        .map((part) => toSmartTitleWord(part))
        .join('-')
    )
    .join(' ');
}

function formatBrandFromDomain(domain: string): string {
  const clean = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!clean) return '';
  if (clean.includes('shriramfinance')) return 'Shriram Finance';
  if (clean.includes('shriramgi')) return 'Shriram General Insurance';
  if (clean.includes('gmail')) return 'Gmail';
  if (clean.includes('google')) return 'Google';
  if (clean.includes('outlook') || clean.includes('hotmail') || clean.includes('live.com')) {
    return 'Outlook';
  }
  const core = clean.split('.')[0] ?? clean;
  return titleCasePhrase(core.replace(/[_-]+/g, ' '));
}

export function formatSenderDisplayName(fromName: string, fromEmail: string): string {
  const rawName = decodeHtmlEntities((fromName || '').replace(/^["'\s]+|["'\s]+$/g, '').trim());
  const rawEmail = (fromEmail || '').trim();

  if (!rawName || rawName.includes('@')) {
    const addr = rawName.includes('@') ? rawName : rawEmail;
    const [local = '', domain = ''] = addr.split('@');
    const localParts = local
      .replace(/[+].*$/, '')
      .split(/[._-]+/)
      .filter((p) => p.length > 0 && !/^\d+$/.test(p));

    const genericRole = new Set([
      'training', 'info', 'support', 'noreply', 'no-reply', 'donotreply',
      'admin', 'alerts', 'alert', 'notifications', 'notification', 'mailer',
      'communications', 'hr', 'helpdesk', 'care', 'customercare', 'billing', 'accounts',
    ]);

    if (localParts.length === 1 && genericRole.has(localParts[0]!.toLowerCase()) && domain) {
      const role = toSmartTitleWord(localParts[0]!);
      const brand = formatBrandFromDomain(domain);
      return brand ? `${role} · ${brand}` : role;
    }

    if (localParts.length > 0) {
      return localParts.map(toSmartTitleWord).join(' ');
    }
    return rawEmail || 'Unknown Sender';
  }

  const letters = rawName.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) {
    return titleCasePhrase(rawName);
  }

  return rawName;
}

export function formatRecipientClean(name: string, email: string): string {
  const formatted = formatSenderDisplayName(name, email);
  return formatted || email;
}

export function stripQuotedEmailReply(raw: string): string {
  if (!raw) return '';
  const text = raw.replace(/\r\n/g, '\n');
  const markers: RegExp[] = [
    /\n\s*On\s+[^\n]{8,120}\s+wrote\s*:/i,
    /\n\s*-{2,}\s*(?:Original Message|Forwarded message)\s*-{2,}/i,
    /\n\s*_{6,}\s*\n/,
    /\n\s*From\s*:[^\n]+\n\s*(?:Sent|Date)\s*:/i,
    /\n\s*Begin forwarded message\s*:/i,
  ];
  let cut = text.length;
  for (const re of markers) {
    const m = re.exec(text);
    if (m && m.index >= 0 && m.index < cut) {
      cut = m.index;
    }
  }
  return text.slice(0, cut).trim();
}

function stripCssAndHtmlNoise(input: string): string {
  let out = decodeHtmlEntities(input)
    .replace(/[\u00AD\u034F\u200B-\u200F\u200A\u2060\uFEFF]/g, ' ')
    .replace(/\r\n/g, '\n');

  // Remove HTML style/script/head/comment blocks & raw tags
  out = out
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, ' ')
    .replace(/<\/?(?:td|th|tr|div|p|br|li|h[1-6])\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  // Remove MSO DPI prefix ("96 *{box-sizing:...}") + @media/@font-face/@import blocks
  out = out
    .replace(/\b(?:72|96)\s*(?=[*.#a-zA-Z\[][^{\n]{0,60}\{)/g, ' ')
    .replace(/@(?:media|font-face|keyframes|-webkit-keyframes|supports|import)[^{;]*(\{[^{}]*(\{[^{}]*\}[^{}]*)*\}|;)/gi, ' ');

  // Strip complete CSS rule blocks (`*{box-sizing:border-box}`, `body{margin:0;padding:0}`, `a[x-apple-data-detectors]{...}`)
  let prev = '';
  for (let pass = 0; pass < 4 && out !== prev; pass++) {
    prev = out;
    out = out.replace(
      /(?:^|[\s;}])(?:[*.#]?[a-zA-Z_][\w\-.*#:\[\]="',\s>+~()]*|\*)\s*\{[^{}]*:[^{}]*\}/g,
      ' '
    );
  }

  // Strip trailing truncated CSS selector/rule at end of snippet (e.g. `a[x-apple-data-dete...` or `body{margin:0;padd`)
  out = out
    .replace(/(?:^|\s)(?:[*.#]?[a-zA-Z_][\w\-.*#:\[\]="',>+~]*)\s*\{[^{}]*$/g, ' ')
    .replace(/(?:^|\s)[a-zA-Z*#.][\w-]*\[x-apple-[^\s]*$/gi, ' ')
    .replace(/(?:^|\s)@(?:media|font-face|import)[^\n]*$/gi, ' ');

  return out
    .replace(/\[?CAUTION:?\s*This email originated from outside[^.\n]*\.?\]?/gi, ' ')
    .replace(/EXTERNAL EMAIL:?\s*Do not click links[^.\n]*\.?/gi, ' ')
    .replace(/-{2,}\s*(?:Forwarded message|Original Message)\s*-{2,}/gi, ' ')
    .replace(
      /^\s*From\s*:[\s\S]*?(?:Subject\s*:[^\n]{0,120}|\n|$)/i,
      (match) => (/\b(?:Sent|Date|To)\s*:/i.test(match) ? ' ' : match)
    )
    .replace(/On\s+[A-Z][a-z]{2},\s+[^:\n]{8,90}\s+wrote:\s*/gi, ' ')
    .replace(/^[>\s]+/gm, '')
    .replace(/(?:CONFIDENTIALITY\s+NOTICE|DISCLAIMER|PRIVILEGED\s*&\s*CONFIDENTIAL)\s*:?[\s\S]*$/i, ' ')
    .replace(/(?:This\s+e-?mail(?:\s+message)?(?:\s+and\s+any\s+(?:files|attachments)[\s\S]{0,120})?|(?:inten)?ded\s+solely\s+for\s+the\s+addressee)[\s\S]*$/i, ' ')
    .replace(/If\s+you\s+are\s+not\s+the\s+intended\s+recipient[\s\S]*$/i, ' ')
    .replace(/^\s*(?:72|96)\s+(?=[A-Za-z])/, '')
    .replace(/\bframe\s+\d{4,}(?:\s+\d+)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanEmailSnippet(
  snippet: string,
  textPlain?: string,
  fallbackEmail?: string,
  hasAttachments?: boolean
): string {
  const candidates = [snippet || '', textPlain || ''].filter((s) => s.trim().length > 0);
  for (const raw of candidates) {
    const cleaned = stripCssAndHtmlNoise(raw);
    if (cleaned.length >= 3 && !/^[0-9\s{};:._-]+$/.test(cleaned)) {
      return cleaned;
    }
  }
  if (hasAttachments) return 'Attachment';
  return fallbackEmail || '';
}

