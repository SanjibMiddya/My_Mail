import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const nativeMod: any =
  Platform.OS === 'android' ? requireOptionalNativeModule('LiquidGlassBackdrop') : null;

export interface PdfRenderedPage {
  uri: string;
  width: number;
  height: number;
  pageIndex: number;
  pageCount: number;
}

export async function getPdfPageCount(uriStr: string): Promise<number> {
  if (!nativeMod || typeof nativeMod.getPdfPageCount !== 'function') {
    return 0;
  }
  try {
    return Number(await nativeMod.getPdfPageCount(uriStr)) || 0;
  } catch {
    return 0;
  }
}

export async function renderPdfPage(
  uriStr: string,
  pageIndex: number,
  targetWidth = 1080
): Promise<PdfRenderedPage | null> {
  if (!nativeMod || typeof nativeMod.renderPdfPage !== 'function') {
    return null;
  }
  try {
    const res = await nativeMod.renderPdfPage(uriStr, pageIndex, targetWidth);
    return res ?? null;
  } catch {
    return null;
  }
}

export function openMediaInDefaultViewer(uriStr: string, mimeType = '*/*'): boolean {
  if (!nativeMod || typeof nativeMod.openMediaInDefaultViewer !== 'function') {
    return false;
  }
  try {
    return Boolean(nativeMod.openMediaInDefaultViewer(uriStr, mimeType));
  } catch {
    return false;
  }
}
