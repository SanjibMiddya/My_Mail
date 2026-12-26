const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];

    const c0 = b0 >> 2;
    const c1 = ((b0 & 3) << 4) | ((b1 ?? 0) >> 4);
    const c2 = b1 !== undefined ? (((b1 & 15) << 2) | ((b2 ?? 0) >> 6)) : 64;
    const c3 = b2 !== undefined ? (b2 & 63) : 64;

    out += BASE64_CHARS[c0] ?? '';
    out += BASE64_CHARS[c1] ?? '';
    out += c2 === 64 ? '=' : (BASE64_CHARS[c2] ?? '');
    out += c3 === 64 ? '=' : (BASE64_CHARS[c3] ?? '');
  }
  return out;
}

export function utf8ToBytes(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++] ?? 0;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      out += String.fromCharCode(
        ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f)
      );
    } else {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      const b3 = bytes[i++] ?? 0;
      const cp =
        (((b0 & 0x07) << 18) |
          ((b1 & 0x3f) << 12) |
          ((b2 & 0x3f) << 6) |
          (b3 & 0x3f)) -
        0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

export function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const e0 = BASE64_CHARS.indexOf(clean[i] ?? 'A');
    const e1 = BASE64_CHARS.indexOf(clean[i + 1] ?? 'A');
    const e2 = i + 2 < clean.length ? BASE64_CHARS.indexOf(clean[i + 2] ?? 'A') : -1;
    const e3 = i + 3 < clean.length ? BASE64_CHARS.indexOf(clean[i + 3] ?? 'A') : -1;
    if (e0 < 0 || e1 < 0) break;
    out.push((e0 << 2) | (e1 >> 4));
    if (e2 >= 0) out.push(((e1 & 15) << 4) | (e2 >> 2));
    if (e3 >= 0 && e2 >= 0) out.push(((e2 & 3) << 6) | e3);
  }
  return new Uint8Array(out);
}

export function encodeBase64Utf8(str: string): string {
  return bytesToBase64(utf8ToBytes(str));
}

export function encodeBase64UrlUtf8(str: string): string {
  return encodeBase64Utf8(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeBase64UrlUtf8(str: string): string {
  if (!str) return '';
  try {
    return bytesToUtf8(base64ToBytes(str));
  } catch {
    return '';
  }
}
