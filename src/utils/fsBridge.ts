import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { base64ToBytes, bytesToBase64 } from './base64';
import type { ImageResizePreset } from '../types/mail';

interface LegacyFsShape {
  cacheDirectory?: string | null;
  documentDirectory?: string | null;
  EncodingType?: { Base64?: string; UTF8?: string };
  makeDirectoryAsync?: (uri: string, opts?: { intermediates?: boolean }) => Promise<void>;
  writeAsStringAsync?: (
    uri: string,
    contents: string,
    opts?: { encoding?: string }
  ) => Promise<void>;
  readAsStringAsync?: (uri: string, opts?: { encoding?: string }) => Promise<string>;
  getInfoAsync?: (uri: string) => Promise<{ exists: boolean; size?: number }>;
  copyAsync?: (opts: { from: string; to: string }) => Promise<void>;
}

interface NewFsShape {
  Paths?: { cache?: { uri?: string }; document?: { uri?: string } };
  File?: new (uri: string) => {
    exists?: boolean;
    size?: number;
    text?: () => Promise<string>;
    bytes?: () => Promise<Uint8Array>;
    write?: (data: string | Uint8Array) => void;
    create?: (opts?: { intermediates?: boolean; overwrite?: boolean }) => void;
  };
  Directory?: new (uri: string) => {
    exists?: boolean;
    create?: (opts?: { intermediates?: boolean; idempotent?: boolean }) => void;
  };
}

function getFsModules(): { modern: NewFsShape | null; legacy: LegacyFsShape | null } {
  let modern: NewFsShape | null = null;
  let legacy: LegacyFsShape | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    modern = require('expo-file-system') as NewFsShape;
  } catch {
    modern = null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    legacy = require('expo-file-system/legacy') as LegacyFsShape;
  } catch {
    legacy = modern as unknown as LegacyFsShape | null;
  }
  return { modern, legacy };
}

export function getCacheRootUri(): string {
  const { modern, legacy } = getFsModules();
  const raw =
    modern?.Paths?.cache?.uri ??
    legacy?.cacheDirectory ??
    modern?.Paths?.document?.uri ??
    legacy?.documentDirectory ??
    (Platform.OS === 'android' ? `file:///data/user/0/${Constants.expoConfig?.android?.package ?? 'com.mail.my'}/cache/` : 'file:///tmp/');
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export async function ensureDir(dirUri: string): Promise<void> {
  const { modern, legacy } = getFsModules();
  if (legacy?.makeDirectoryAsync) {
    try {
      await legacy.makeDirectoryAsync(dirUri, { intermediates: true });
      return;
    } catch {
      // Fallback to modern API
    }
  }
  if (modern?.Directory) {
    try {
      const dir = new modern.Directory(dirUri);
      dir.create?.({ intermediates: true, idempotent: true });
    } catch {
      // Ignore if exists
    }
  }
}

export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
  return cleaned.slice(0, 100) || `file_${Date.now()}`;
}

export async function writeBase64ToFile(destUri: string, base64Data: string): Promise<string> {
  const { modern, legacy } = getFsModules();
  const dir = destUri.slice(0, destUri.lastIndexOf('/') + 1);
  if (dir) await ensureDir(dir);

  if (legacy?.writeAsStringAsync) {
    await legacy.writeAsStringAsync(destUri, base64Data, {
      encoding: legacy.EncodingType?.Base64 ?? 'base64',
    });
    return destUri;
  }
  if (modern?.File) {
    const f = new modern.File(destUri);
    f.create?.({ intermediates: true, overwrite: true });
    f.write?.(base64ToBytes(base64Data));
    return destUri;
  }
  throw new Error('FileSystem write unavailable');
}

export async function readFileAsBase64(uri: string): Promise<string> {
  const { modern, legacy } = getFsModules();
  if (legacy?.readAsStringAsync) {
    return legacy.readAsStringAsync(uri, {
      encoding: legacy.EncodingType?.Base64 ?? 'base64',
    });
  }
  if (modern?.File) {
    const f = new modern.File(uri);
    if (f.bytes) {
      const bytes = await f.bytes();
      return bytesToBase64(bytes);
    }
  }
  throw new Error('FileSystem readBase64 unavailable');
}

export async function readFileAsUtf8(uri: string, maxChars = 80_000): Promise<string> {
  const { modern, legacy } = getFsModules();
  if (legacy?.readAsStringAsync) {
    const txt = await legacy.readAsStringAsync(uri, {
      encoding: legacy.EncodingType?.UTF8 ?? 'utf8',
    });
    return txt.slice(0, maxChars);
  }
  if (modern?.File) {
    const f = new modern.File(uri);
    if (f.text) {
      const txt = await f.text();
      return txt.slice(0, maxChars);
    }
  }
  return '';
}

export async function getLocalFileSize(uri: string): Promise<number> {
  const { modern, legacy } = getFsModules();
  if (legacy?.getInfoAsync) {
    try {
      const info = await legacy.getInfoAsync(uri);
      return info.exists && typeof info.size === 'number' ? info.size : 0;
    } catch {
      return 0;
    }
  }
  if (modern?.File) {
    try {
      const f = new modern.File(uri);
      return typeof f.size === 'number' ? f.size : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function resizeImageForAttachment(
  uri: string,
  preset: ImageResizePreset
): Promise<{ uri: string; sizeBytes: number }> {
  if (preset === 'actual') {
    const sz = await getLocalFileSize(uri);
    return { uri, sizeBytes: sz };
  }

  const targetWidth = preset === 'small' ? 640 : preset === 'medium' ? 1280 : 2048;
  const compress = preset === 'small' ? 0.65 : preset === 'medium' ? 0.78 : 0.88;

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const manip = require('expo-image-manipulator') as {
      manipulateAsync?: (
        src: string,
        actions: Array<{ resize: { width: number } }>,
        opts: { compress: number; format: string }
      ) => Promise<{ uri: string }>;
      ImageManipulator?: {
        manipulate: (src: string) => {
          resize: (dims: { width: number }) => {
            renderAsync: () => Promise<{
              saveAsync: (opts: { compress: number; format: string }) => Promise<{ uri: string }>;
            }>;
          };
        };
      };
      SaveFormat?: { JPEG?: string };
    };

    const format = manip.SaveFormat?.JPEG ?? 'jpeg';
    if (manip.ImageManipulator?.manipulate) {
      const rendered = await manip.ImageManipulator.manipulate(uri)
        .resize({ width: targetWidth })
        .renderAsync();
      const saved = await rendered.saveAsync({ compress, format });
      const sz = await getLocalFileSize(saved.uri);
      return { uri: saved.uri, sizeBytes: sz };
    }
    if (manip.manipulateAsync) {
      const saved = await manip.manipulateAsync(uri, [{ resize: { width: targetWidth } }], {
        compress,
        format,
      });
      const sz = await getLocalFileSize(saved.uri);
      return { uri: saved.uri, sizeBytes: sz };
    }
  } catch {
    // Fallback to original image if manipulator fails
  }

  const fallbackSize = await getLocalFileSize(uri);
  return { uri, sizeBytes: fallbackSize };
}

