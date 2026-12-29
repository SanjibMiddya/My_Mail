/**
 * Pass 59: Security Sanitizer & External URL Validator for Email WebViews, PDF Export & Links.
 */

const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0)$/i;

export function escapeHtmlText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeExternalUrl(
  raw: string,
  opts?: { allowHttp?: boolean; allowMailtoTel?: boolean; blockPrivateIps?: boolean }
): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('mailto:') || lower.startsWith('tel:')) {
    return Boolean(opts?.allowMailtoTel);
  }
  if (!lower.startsWith('https://') && !(opts?.allowHttp && lower.startsWith('http://'))) {
    return false;
  }
  try {
    const u = new URL(trimmed);
    const proto = u.protocol.toLowerCase();
    if (proto !== 'https:' && !(opts?.allowHttp && proto === 'http:')) return false;
    if (opts?.blockPrivateIps !== false && PRIVATE_HOST_RE.test(u.hostname)) {
      return false;
    }
    return Boolean(u.hostname && u.hostname.includes('.'));
  } catch {
    return false;
  }
}

export function sanitizeEmailHtml(raw: string): string {
  if (!raw) return '';
  let html = String(raw);

  // 1. Strip dangerous paired blocks completely
  html = html.replace(
    /<\s*(script|iframe|object|embed|applet|frame|frameset|noembed|noscript|template)\b[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // 2. Strip dangerous standalone/unclosed tags
  html = html.replace(
    /<\s*\/?\s*(script|iframe|object|embed|applet|base|meta|form|input|button|textarea|select|frame|frameset|link)\b[^>]*>/gi,
    ''
  );
  // 3. Strip inline event handler attributes (onload=, onerror=, onclick=, etc.)
  html = html.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // 4. Neutralize javascript:, vbscript:, file:, and non-image data: URIs
  html = html.replace(
    /\b(href|src|xlink:href|action|formaction|poster|background)\s*=\s*(["'])\s*(?:javascript|vbscript|file|livescript|mocha)\s*:[\s\S]*?\2/gi,
    '$1=$2#$2'
  );
  html = html.replace(
    /\b(href|src|xlink:href|action|formaction)\s*=\s*(?:javascript|vbscript|file)\s*:[^\s>]+/gi,
    '$1="#"'
  );
  html = html.replace(
    /\b(href|src|xlink:href)\s*=\s*(["'])\s*data:(?!image\/(?:png|jpe?g|gif|webp|bmp);base64,)[\s\S]*?\2/gi,
    '$1=$2#$2'
  );

  // 5. Strip CSS expression() / javascript: url() / @import
  html = html.replace(/expression\s*\([^)]*\)/gi, '');
  html = html.replace(/url\s*\(\s*["']?\s*(?:javascript|vbscript|file|data:(?!image\/))[^)]*\)/gi, 'none');
  html = html.replace(/@import\b[^;]+;?/gi, '');

  return html;
}
