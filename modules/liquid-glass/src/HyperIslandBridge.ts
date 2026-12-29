import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

interface HyperIslandNativeModule {
  showUpdateHyperIsland?: (version: string, percent: number, statusText: string) => boolean;
  dismissUpdateHyperIsland?: () => boolean;
  showOtpHyperIsland?: (sender: string, otpCode: string, expiresAtMs: number) => boolean;
  dismissOtpHyperIsland?: () => boolean;
  setAppIconStyle?: (styleId: string) => boolean;
  getAppIconStyle?: () => string;
  applyPendingAppIconStyle?: () => boolean;
  showUndoSendHyperIsland?: (recipient: string, remainingSec: number, totalSec: number) => boolean;
  dismissUndoSendHyperIsland?: () => boolean;
  showTransferHyperIsland?: (fileName: string, percent: number, isUpload: boolean) => boolean;
  dismissTransferHyperIsland?: () => boolean;
  showSyncHyperIsland?: (folderName: string, percent: number) => boolean;
  dismissSyncHyperIsland?: () => boolean;
  getLiveUpdateDiagnostics?: () => Record<string, unknown>;
  openLiveUpdateSettings?: () => boolean;
}

let cachedMod: HyperIslandNativeModule | null | undefined;

function getHyperIslandNative(): HyperIslandNativeModule | null {
  if (Platform.OS !== 'android') return null;
  if (cachedMod !== undefined) return cachedMod;
  try {
    cachedMod = requireNativeModule('LiquidGlassBackdrop') as HyperIslandNativeModule;
  } catch {
    cachedMod = null;
  }
  return cachedMod;
}

export function showUpdateHyperIsland(version: string, percent: number, statusText: string): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.showUpdateHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.showUpdateHyperIsland(version, Math.round(percent), statusText));
  } catch {
    return false;
  }
}

export function dismissUpdateHyperIsland(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.dismissUpdateHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.dismissUpdateHyperIsland());
  } catch {
    return false;
  }
}

export function showOtpHyperIsland(sender: string, otpCode: string, expiresAtMs: number): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.showOtpHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.showOtpHyperIsland(sender, otpCode, expiresAtMs));
  } catch {
    return false;
  }
}

export function dismissOtpHyperIsland(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.dismissOtpHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.dismissOtpHyperIsland());
  } catch {
    return false;
  }
}

export function setNativeAppIconStyle(styleId: string): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.setAppIconStyle !== 'function') return false;
  try {
    return Boolean(mod.setAppIconStyle(styleId));
  } catch {
    return false;
  }
}

export function getNativeAppIconStyle(): string {
  const mod = getHyperIslandNative();
  if (typeof mod?.getAppIconStyle !== 'function') return 'm3';
  try {
    return mod.getAppIconStyle() || 'm3';
  } catch {
    return 'm3';
  }
}

export function showUndoSendHyperIsland(recipient: string, remainingSec: number, totalSec: number): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.showUndoSendHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.showUndoSendHyperIsland(recipient, Math.round(remainingSec), Math.round(totalSec)));
  } catch {
    return false;
  }
}

export function dismissUndoSendHyperIsland(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.dismissUndoSendHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.dismissUndoSendHyperIsland());
  } catch {
    return false;
  }
}

export function showTransferHyperIsland(fileName: string, percent: number, isUpload = false): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.showTransferHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.showTransferHyperIsland(fileName, Math.round(percent), isUpload));
  } catch {
    return false;
  }
}

export function dismissTransferHyperIsland(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.dismissTransferHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.dismissTransferHyperIsland());
  } catch {
    return false;
  }
}

export function showSyncHyperIsland(folderName: string, percent: number): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.showSyncHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.showSyncHyperIsland(folderName, Math.round(percent)));
  } catch {
    return false;
  }
}

export function dismissSyncHyperIsland(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.dismissSyncHyperIsland !== 'function') return false;
  try {
    return Boolean(mod.dismissSyncHyperIsland());
  } catch {
    return false;
  }
}

export function applyPendingNativeAppIconStyle(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.applyPendingAppIconStyle !== 'function') return false;
  try {
    return Boolean(mod.applyPendingAppIconStyle());
  } catch {
    return false;
  }
}

export interface LiveUpdateDiagnostics {
  sdkInt: number;
  notificationsEnabled: boolean;
  canPostPromoted: boolean;
  hasPromotableCharacteristics: boolean;
}

export function getLiveUpdateDiagnostics(): LiveUpdateDiagnostics {
  const mod = getHyperIslandNative();
  if (typeof mod?.getLiveUpdateDiagnostics !== 'function') {
    return {
      sdkInt: 0,
      notificationsEnabled: false,
      canPostPromoted: false,
      hasPromotableCharacteristics: false,
    };
  }
  try {
    const raw = mod.getLiveUpdateDiagnostics() ?? {};
    return {
      sdkInt: Number(raw.sdkInt ?? 0) || 0,
      notificationsEnabled: Boolean(raw.notificationsEnabled),
      canPostPromoted: Boolean(raw.canPostPromoted),
      hasPromotableCharacteristics: Boolean(raw.hasPromotableCharacteristics),
    };
  } catch {
    return {
      sdkInt: 0,
      notificationsEnabled: false,
      canPostPromoted: false,
      hasPromotableCharacteristics: false,
    };
  }
}

export function openLiveUpdateSettings(): boolean {
  const mod = getHyperIslandNative();
  if (typeof mod?.openLiveUpdateSettings !== 'function') return false;
  try {
    return Boolean(mod.openLiveUpdateSettings());
  } catch {
    return false;
  }
}

export function hasDeferredAppIconNative(): boolean {
  const mod = getHyperIslandNative();
  return typeof mod?.applyPendingAppIconStyle === 'function';
}
