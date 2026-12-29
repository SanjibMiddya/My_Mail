import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import {
  canInstallPackagesNative,
  installApkNative,
  openInstallPermissionSettingsNative,
  type ApkInstallResult,
} from '../../modules/liquid-glass';
import { getSettingValue, setSettingValue } from '../db/phase3Db';

export const GITHUB_UPDATE_REPO = 'SanjibMiddya/My_Mail';

const KEY_LAST_NOTIFIED_TAG = 'app_update_last_notified_tag_v1';
const KEY_LAST_BG_CHECK_MS = 'app_update_last_bg_check_ms_v1';
const KEY_DISMISSED_TAG = 'app_update_dismissed_tag_v1';

export interface AppReleaseInfo {
  tagName: string;
  version: string;
  title: string;
  notes: string;
  publishedAt: string;
  apkDownloadUrl: string;
  apkName: string;
  apkSizeBytes: number;
  htmlUrl: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  hasUpdate: boolean;
  release: AppReleaseInfo | null;
  error?: string;
}

export function getCurrentAppVersion(): string {
  const v =
    Constants.expoConfig?.version ||
    (Constants as unknown as { manifest2?: { extra?: { expoClient?: { version?: string } } } })
      .manifest2?.extra?.expoClient?.version ||
    '1.0.0';
  return String(v).trim().replace(/^v/i, '');
}

function parseSemverParts(v: string): [number, number, number] {
  const clean = (v || '').trim().replace(/^v/i, '').split('-')[0] ?? '';
  const nums = clean.split('.').map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
}

export function isNewerVersion(remoteVersion: string, currentVersion: string): boolean {
  const r = parseSemverParts(remoteVersion);
  const c = parseSemverParts(currentVersion);
  if (r[0] !== c[0]) return r[0] > c[0];
  if (r[1] !== c[1]) return r[1] > c[1];
  return r[2] > c[2];
}

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GithubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  draft?: boolean;
  assets?: GithubAsset[];
}

const ALLOWED_APK_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function isTrustedGithubApkUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!ALLOWED_APK_HOSTS.has(host)) return false;
    if (host === 'github.com' && !u.pathname.startsWith(`/${GITHUB_UPDATE_REPO}/releases/download/`)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function mapGithubRelease(raw: GithubReleasePayload): AppReleaseInfo | null {
  const tagName = (raw.tag_name ?? '').trim();
  if (!tagName || raw.draft) return null;
  const assets = Array.isArray(raw.assets) ? raw.assets : [];
  const apkAsset =
    assets.find((a) => (a.name ?? '').toLowerCase().endsWith('.apk')) ??
    assets.find((a) => (a.browser_download_url ?? '').toLowerCase().includes('.apk')) ??
    null;

  if (!apkAsset?.browser_download_url || !isTrustedGithubApkUrl(apkAsset.browser_download_url)) return null;

  const cleanVersion = tagName.replace(/^v/i, '');
  const notesRaw = (raw.body ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^#+\s*/gm, '')
    .trim();

  return {
    tagName,
    version: cleanVersion,
    title: (raw.name ?? '').trim() || `My Mail v${cleanVersion}`,
    notes: notesRaw || 'Performance improvements, refinements, and bug fixes.',
    publishedAt: raw.published_at ?? '',
    apkDownloadUrl: apkAsset.browser_download_url,
    apkName: apkAsset.name || `MyMail-v${cleanVersion}.apk`,
    apkSizeBytes: Number(apkAsset.size ?? 0) || 0,
    htmlUrl: raw.html_url || `https://github.com/${GITHUB_UPDATE_REPO}/releases`,
  };
}

export async function checkForGithubAppUpdate(timeoutMs = 8000): Promise<UpdateCheckResult> {
  const currentVersion = getCurrentAppVersion();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `MyMail-Android/${currentVersion}`,
    };

    let rawRelease: GithubReleasePayload | null = null;
    const latestRes = await fetch(
      `https://api.github.com/repos/${GITHUB_UPDATE_REPO}/releases/latest`,
      { headers, signal: ctrl.signal }
    );
    if (latestRes.ok) {
      rawRelease = (await latestRes.json()) as GithubReleasePayload;
    } else if (latestRes.status === 404) {
      // No stable release yet — check recent releases list as fallback
      const listRes = await fetch(
        `https://api.github.com/repos/${GITHUB_UPDATE_REPO}/releases?per_page=5`,
        { headers, signal: ctrl.signal }
      );
      if (listRes.ok) {
        const arr = (await listRes.json()) as GithubReleasePayload[];
        rawRelease = arr.find((r) => !r.draft && (r.assets ?? []).some((a) => (a.name ?? '').toLowerCase().endsWith('.apk'))) ?? null;
      }
    } else {
      if (latestRes.status === 403 || latestRes.status === 429) {
        await markBackgroundUpdateChecked().catch(() => {});
      }
      return {
        currentVersion,
        hasUpdate: false,
        release: null,
        error: latestRes.status === 403 ? 'GitHub API rate limit reached — please retry later.' : `Update server returned HTTP ${latestRes.status}`,
      };
    }

    if (!rawRelease) {
      return { currentVersion, hasUpdate: false, release: null };
    }

    const mapped = mapGithubRelease(rawRelease);
    if (!mapped) {
      return { currentVersion, hasUpdate: false, release: null };
    }

    return {
      currentVersion,
      hasUpdate: isNewerVersion(mapped.version, currentVersion),
      release: mapped,
    };
  } catch (err) {
    return {
      currentVersion,
      hasUpdate: false,
      release: null,
      error: err instanceof Error ? err.message : 'Unable to reach update server.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function shouldAutoPromptRelease(tagName: string): Promise<boolean> {
  const dismissed = await getSettingValue(KEY_DISMISSED_TAG, '');
  if (!dismissed) return true;
  const [savedTag, tsStr] = dismissed.split('::');
  if (savedTag !== tagName) return true;
  const elapsed = Date.now() - (Number(tsStr) || 0);
  // Remind again after 12 hours if user tapped Later
  return elapsed > 12 * 60 * 60 * 1000;
}

export async function markReleaseDismissed(tagName: string): Promise<void> {
  await setSettingValue(KEY_DISMISSED_TAG, `${tagName}::${Date.now()}`);
}

export async function shouldNotifyReleaseInBackground(tagName: string): Promise<boolean> {
  const last = await getSettingValue(KEY_LAST_NOTIFIED_TAG, '');
  return last !== tagName;
}

export async function markReleaseNotified(tagName: string): Promise<void> {
  await setSettingValue(KEY_LAST_NOTIFIED_TAG, tagName);
}

export async function canRunBackgroundUpdateCheck(): Promise<boolean> {
  const lastMs = Number(await getSettingValue(KEY_LAST_BG_CHECK_MS, '0')) || 0;
  return Date.now() - lastMs >= 25 * 60 * 1000;
}

export async function markBackgroundUpdateChecked(): Promise<void> {
  await setSettingValue(KEY_LAST_BG_CHECK_MS, String(Date.now()));
}

export interface ApkDownloadProgress {
  receivedBytes: number;
  totalBytes: number;
  percent: number;
}

export async function downloadReleaseApkInApp(
  release: AppReleaseInfo,
  onProgress?: (p: ApkDownloadProgress) => void
): Promise<string> {
  if (!isTrustedGithubApkUrl(release.apkDownloadUrl)) {
    throw new Error('Blocked untrusted APK download URL.');
  }
  const root = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!root) {
    throw new Error('Local storage directory unavailable.');
  }
  const baseSlash = root.endsWith('/') ? root : `${root}/`;
  const dirUri = `${baseSlash}updates/`;
  const dirInfo = await FileSystem.getInfoAsync(dirUri).catch(() => ({ exists: false }));
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true });
  }

  const safeTag = release.version.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destUri = `${dirUri}MyMail_v${safeTag}.apk`;

  // Reuse if exact APK is already completely downloaded on disk!
  try {
    const existing = await FileSystem.getInfoAsync(destUri);
    if (
      existing.exists &&
      (existing.size ?? 0) > 100_000 &&
      (release.apkSizeBytes <= 0 || Math.abs((existing.size ?? 0) - release.apkSizeBytes) < 16_384)
    ) {
      onProgress?.({
        receivedBytes: existing.size ?? release.apkSizeBytes,
        totalBytes: existing.size ?? release.apkSizeBytes,
        percent: 100,
      });
      return destUri;
    }
  } catch {
    // Proceed to fresh download
  }

  const resumable = FileSystem.createDownloadResumable(
    release.apkDownloadUrl,
    destUri,
    {
      headers: {
        'User-Agent': `MyMail-Android/${getCurrentAppVersion()}`,
        Accept: 'application/octet-stream',
      },
    },
    (prog) => {
      const total = prog.totalBytesExpectedToWrite > 0
        ? prog.totalBytesExpectedToWrite
        : release.apkSizeBytes;
      const pct = total > 0 ? Math.min(100, Math.round((prog.totalBytesWritten / total) * 100)) : 0;
      onProgress?.({
        receivedBytes: prog.totalBytesWritten,
        totalBytes: total,
        percent: pct,
      });
    }
  );

  const result = await resumable.downloadAsync();
  if (!result || result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
    throw new Error(`APK download failed (HTTP ${result?.status ?? 'network'})`);
  }

  const finalInfo = await FileSystem.getInfoAsync(result.uri);
  if (!finalInfo.exists || (finalInfo.size ?? 0) < 100_000) {
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
    throw new Error('Downloaded APK appears incomplete. Please try again.');
  }

  onProgress?.({
    receivedBytes: finalInfo.size ?? release.apkSizeBytes,
    totalBytes: finalInfo.size ?? release.apkSizeBytes,
    percent: 100,
  });

  return result.uri;
}

export async function triggerNativeApkInstall(localApkUri: string): Promise<ApkInstallResult> {
  return installApkNative(localApkUri);
}

export { canInstallPackagesNative, openInstallPermissionSettingsNative };
