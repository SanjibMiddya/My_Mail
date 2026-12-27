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

export interface ApkInstallResult {
  ok: boolean;
  status: 'launched' | 'needs_permission' | 'missing_file' | 'file_provider_error' | 'unavailable' | 'error';
  error?: string;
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

export function canInstallPackagesNative(): boolean {
  if (!nativeMod || typeof nativeMod.canInstallPackages !== 'function') {
    return false;
  }
  try {
    return Boolean(nativeMod.canInstallPackages());
  } catch {
    return false;
  }
}

export function openInstallPermissionSettingsNative(): boolean {
  if (!nativeMod || typeof nativeMod.openInstallPermissionSettings !== 'function') {
    return false;
  }
  try {
    return Boolean(nativeMod.openInstallPermissionSettings());
  } catch {
    return false;
  }
}

export async function installApkNative(uriStr: string): Promise<ApkInstallResult> {
  if (!nativeMod || typeof nativeMod.installApk !== 'function') {
    return { ok: false, status: 'unavailable', error: 'Native APK installer requires the v1.0.0 APK build.' };
  }
  try {
    const res = await nativeMod.installApk(uriStr);
    return {
      ok: Boolean(res?.ok),
      status: (res?.status as ApkInstallResult['status']) ?? 'error',
      error: res?.error ? String(res.error) : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      error: err instanceof Error ? err.message : 'Installer launch failed',
    };
  }
}

export interface DeviceMediaPhoto {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  modifiedAt: number;
  width: number;
  height: number;
}

export interface DeviceDocumentItem {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  modifiedAt: number;
}

export function isNativeDeviceMediaBrowserAvailable(): boolean {
  return Boolean(nativeMod && typeof nativeMod.listDevicePhotos === 'function');
}

export async function listDevicePhotosNative(limit = 72): Promise<DeviceMediaPhoto[]> {
  if (!nativeMod || typeof nativeMod.listDevicePhotos !== 'function') {
    return [];
  }
  try {
    const rows = await nativeMod.listDevicePhotos(limit);
    return Array.isArray(rows) ? (rows as DeviceMediaPhoto[]) : [];
  } catch {
    return [];
  }
}

export async function listDeviceDocumentsNative(limit = 45): Promise<DeviceDocumentItem[]> {
  if (!nativeMod || typeof nativeMod.listDeviceDocuments !== 'function') {
    return [];
  }
  try {
    const rows = await nativeMod.listDeviceDocuments(limit);
    return Array.isArray(rows) ? (rows as DeviceDocumentItem[]) : [];
  } catch {
    return [];
  }
}
