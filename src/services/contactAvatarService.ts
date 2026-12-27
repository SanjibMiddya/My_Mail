import * as Contacts from 'expo-contacts/legacy';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import { Image as ExpoImage } from 'expo-image';
import { Platform } from 'react-native';
import {
  loadAvatarDiskCacheDb,
  loadAiBrandIdentityCacheDb,
  loadBrandIconCacheDb,
  loadCustomSenderAvatars,
  loadFailedAvatarUrisDb,
  loadLinkedContactsDb,
  loadSenderAvatarWinnersDb,
  saveAiBrandIdentityCacheDb,
  saveAvatarDiskCacheDb,
  saveFailedAvatarUrisDb,
  saveLinkedContactsDb,
  saveBrandIconCacheDb,
  saveCustomSenderAvatar,
  saveSenderAvatarWinnersDb,
  type SavedAiBrandIdentity,
  type SavedAvatarWinner,
} from '../db/database';
import { runAiJsonPrompt } from './aiSummaryService';
import { bytesToBase64 } from '../utils/base64';
import { getCacheRootUri, writeBase64ToFile } from '../utils/fsBridge';
import { stripQuotedEmailReply } from '../utils/mailTextFormat';

export interface SyncedContactEntry {
  contactId: string;
  name: string;
  email: string;
  allEmails: string[];
  phones: Array<{ label: string; number: string; digits: string }>;
  company: string;
  jobTitle: string;
  birthday: string | null;
  note: string;
  addresses: string[];
  websites: string[];
  instantMessages: Array<{ service: string; username: string }>;
  photoUri: string | null;
  photoUris: string[];
}

export interface AvatarCandidate {
  uri: string;
  kind: 'custom' | 'contact' | 'profile' | 'brand_app' | 'brand_web';
}

export interface ContactsSyncDiagnostics {
  permissionStatus: string;
  totalContacts: number;
  withPhotos: number;
  withEmails: number;
  withPhones: number;
  lastSyncedAt: number | null;
  lastError: string | null;
}

const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'rediffmail.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'gmx.com',
  'mail.com',
  'zoho.com',
  'zohomail.in',
]);

const MAIL_RELAY_DOMAINS = new Set([
  'sendgrid.net',
  'amazonses.com',
  'mailgun.org',
  'mailchimp.com',
  'mandrillapp.com',
  'substack.com',
  'beehiiv.com',
  'mailerlite.com',
  'brevo.com',
  'sendinblue.com',
  'klaviyo.com',
  'hubspot.com',
  'zohocampaigns.com',
  'netcorecloud.net',
  'netcoresmartech.com',
  'smartechmail.com',
  'gupshup.io',
  'clevertap.com',
  'moengage.com',
  'webengage.com',
  'exacttarget.com',
  'salesforce.com',
  'sfmc-content.com',
  'pepipost.com',
  'falconide.com',
  'mailjet.com',
  'postmarkapp.com',
  'sparkpostmail.com',
  'elasticemail.com',
  'kaleyra.io',
  'mcsv.net',
  'rsgsv.net',
  'cmail19.com',
  'cmail20.com',
  'campaign-view.com',
  'constantcontact.com',
  'sendgrid.com',
]);

const MULTI_PART_TLDS = new Set([
  'co.in',
  'org.in',
  'net.in',
  'gov.in',
  'ac.in',
  'bank.in',
  'fin.in',
  'edu.in',
  'res.in',
  'nic.in',
  'mil.in',
  'com.in',
  'ind.in',
  'firm.in',
  'gen.in',
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'me.uk',
  'com.au',
  'co.jp',
  'com.sg',
  'com.br',
  'com.hk',
  'co.nz',
  'co.za',
  'com.mx',
  'com.my',
  'com.ph',
  'com.tr',
  'com.tw',
  'com.vn',
  'co.id',
  'co.kr',
]);

// Generic words that MUST NEVER trigger blind Play/App Store searches!
const GENERIC_BRAND_STEMS = new Set([
  'bank',
  'banking',
  'finance',
  'financial',
  'mail',
  'email',
  'info',
  'alert',
  'alerts',
  'notify',
  'support',
  'service',
  'services',
  'care',
  'help',
  'noreply',
  'online',
  'secure',
  'account',
  'accounts',
  'billing',
  'invoice',
  'news',
  'updates',
  'promo',
  'offers',
  'credit',
  'card',
  'cards',
  'loan',
  'loans',
  'pay',
  'payment',
  'payments',
  'india',
  'fin',
  'gov',
  'nic',
  'org',
  'net',
  'com',
  'app',
  'web',
  'portal',
]);

const MAIL_SUBDOMAIN_PREFIXES = new Set([
  'mail',
  'email',
  'e',
  'em',
  'alerts',
  'alert',
  'notify',
  'notifications',
  'info',
  'news',
  'mailer',
  'mg',
  'comms',
  'mkt',
  'marketing',
  'trans',
  'updates',
  'update',
  'noreply',
  'no-reply',
  'support',
  'care',
  'service',
  'services',
  'accounts',
  'account',
  'secure',
  'online',
  'netbanking',
  'cards',
  'billing',
]);

const BRAND_LOGO_DOMAIN_ALIASES: Record<string, string> = {
  slice: 'slice.bank.in',
  sliceit: 'slice.bank.in',
  kotak: 'kotak.com',
  kotak811: 'kotak.com',
  axisbank: 'axisbank.com',
  axis: 'axisbank.com',
  hdfcbank: 'hdfcbank.com',
  hdfc: 'hdfcbank.com',
  icicibank: 'icicibank.com',
  icici: 'icicibank.com',
  federal: 'federalbank.co.in',
  federalbank: 'federalbank.co.in',
  indusind: 'indusind.com',
  yesbank: 'yesbank.in',
  idfc: 'idfcfirstbank.com',
  idfcfirstbank: 'idfcfirstbank.com',
  rbl: 'rblbank.com',
  rblbank: 'rblbank.com',
  aubank: 'aubank.in',
  bandhan: 'bandhanbank.com',
  bandhanbank: 'bandhanbank.com',
  pnb: 'pnbindia.in',
  canarabank: 'canarabank.com',
  sbi: 'sbi.co.in',
  onlinesbi: 'sbi.co.in',
  shriramfinance: 'shriramfinance.in',
  shriram: 'shriramfinance.in',
  shriramgi: 'shriramgi.com',
  eulermotors: 'eulermotors.com',
  aboutmoney: 'aboutmoney.in',
  picsart: 'picsart.com',
  truecaller: 'truecaller.com',
  mpokket: 'mpokket.in',
  amazon: 'amazon.in',
  flipkart: 'flipkart.com',
  swiggy: 'swiggy.in',
  zomato: 'zomato.com',
  irctc: 'irctc.co.in',
  paytm: 'paytm.com',
  phonepe: 'phonepe.com',
  bajajfinserv: 'bajajfinserv.in',
  jio: 'jio.com',
  airtel: 'airtel.in',
  google: 'google.com',
  accountsgoogle: 'google.com',
  youtube: 'youtube.com',
  github: 'github.com',
  vercel: 'vercel.com',
  microsoft: 'microsoft.com',
  apple: 'apple.com',
  linkedin: 'linkedin.com',
  netflix: 'netflix.com',
  uber: 'uber.com',
  ola: 'olacabs.com',
  rapido: 'rapido.bike',
  uidai: 'uidai.gov.in',
  aadhaar: 'uidai.gov.in',
  aadhar: 'uidai.gov.in',
  nsdl: 'nsdl.co.in',
  cdsl: 'cdslindia.com',
  zerodha: 'zerodha.com',
  groww: 'groww.in',
  cred: 'cred.club',
  dominos: 'dominos.co.in',
  myntra: 'myntra.com',
  nykaa: 'nykaa.com',
  spotify: 'spotify.com',
  instagram: 'instagram.com',
  facebook: 'facebook.com',
  whatsapp: 'whatsapp.com',
  telegram: 'telegram.org',
  canva: 'canva.com',
  axisb: 'axisbank.com',
  axisbankin: 'axisbank.com',
  axisbankoffers: 'axisbank.com',
  axisbankltd: 'axisbank.com',
  sbicard: 'sbicard.com',
  kotakbank: 'kotak.com',
  supercell: 'supercell.com',
  scapia: 'scapia.cards',
  kbnbfc: 'kreditbee.in',
  kreditbee: 'kreditbee.in',
};

// Corporate publishers, game studios & developer platforms whose official corporate logo lives
// on their website — NEVER replace them with a single child game/app from Play Store (e.g. Supercell != Clash of Clans)!
const WEB_LOGO_FIRST_DOMAINS = new Set<string>([
  'supercell.com',
  'riotgames.com',
  'rockstargames.com',
  'ea.com',
  'ubisoft.com',
  'epicgames.com',
  'valvesoftware.com',
  'steampowered.com',
  'blizzard.com',
  'nintendo.com',
  'playstation.com',
  'github.com',
  'vercel.com',
  'cloudflare.com',
  'openai.com',
  'anthropic.com',
  'stripe.com',
]);

// Direct verified Google Play Store package IDs (Kotak intentionally uses live Play Store search for Kotak811!)
const BRAND_PLAY_STORE_PACKAGES: Record<string, string[]> = {
  'shriramfinance.in': ['com.shriram.myshriram', 'com.stfc.myshriram'],
  'shriramgi.com': ['com.sgi.shriramgeneralinsurance'],
  'truecaller.com': ['com.truecaller'],
  'axisbank.com': ['com.axis.mobile'],
  'hdfcbank.com': ['com.snapwork.hdfc'],
  'icicibank.com': ['com.csam.icici.bank.imobile'],
  'sbi.co.in': ['com.sbi.lotusintouch'],
  'uidai.gov.in': ['in.gov.uidai.mAadhaarPlus'],
  'picsart.com': ['com.picsart.studio'],
  'myntra.com': ['com.myntra.android'],
  'google.com': ['com.google.android.googlequicksearchbox'],
  'mpokket.in': ['com.mpokket.app'],
  'paytm.com': ['net.one97.paytm'],
  'phonepe.com': ['com.phonepe.app'],
  'swiggy.in': ['in.swiggy.android'],
  'zomato.com': ['com.application.zomato'],
  'flipkart.com': ['com.flipkart.android'],
  'amazon.in': ['in.amazon.mShop.android.shopping'],
  'irctc.co.in': ['cris.org.in.prs.ima'],
  'bajajfinserv.in': ['org.altruist.BajajExperia'],
  'zerodha.com': ['com.zerodha.kite3'],
  'groww.in': ['com.nextbillion.groww'],
  'cred.club': ['com.dreamplug.androidapp'],
  'kreditbee.in': ['com.kreditbee.android'],
};

// Multi-store search terms (Play Store + App Store)
const BRAND_APP_SEARCH_HINTS: Record<string, string[]> = {
  'slice.bank.in': ['slice: UPI, credit, bank', 'slice bank'],
  'kotak.com': ['Kotak811', 'Kotak811 Mobile Banking'],
  'shriramfinance.in': ['Shriram HRMS', 'MyShriram'],
  'shriramgi.com': ['Shriram General Insurance', 'Shriram HRMS'],
  'truecaller.com': ['Truecaller'],
  'aboutmoney.in': ['About Money'],
  'eulermotors.com': ['Euler Motors', 'Euler Shepherd'],
  'axisbank.com': ['Axis Mobile', 'Axis Bank'],
  'hdfcbank.com': ['HDFC Bank MobileBanking'],
  'icicibank.com': ['iMobile Pay ICICI'],
  'sbi.co.in': ['YONO SBI'],
  'uidai.gov.in': ['mAadhaar'],
  'picsart.com': ['Picsart AI Photo Editor'],
  'mpokket.in': ['mPokket'],
  'irctc.co.in': ['IRCTC Rail Connect'],
  'bajajfinserv.in': ['Bajaj Finserv'],
  'cred.club': ['CRED'],
  'kreditbee.in': ['KreditBee'],
  'zerodha.com': ['Zerodha Kite'],
  'groww.in': ['Groww'],
  'google.com': ['Google'],
};

const DEPRECATED_BUNDLE_IDS = new Set([
  'com.msf.kbank.mobile',
  'com.shriram.one',
]);

const COMPOUND_ORG_SUFFIXES = [
  'finance',
  'financial',
  'motors',
  'motor',
  'bank',
  'banking',
  'electric',
  'insurance',
  'finserv',
  'capital',
  'credit',
  'auto',
  'mobility',
  'energy',
  'solar',
  'logistics',
  'express',
  'india',
  'group',
  'global',
  'digital',
  'tech',
  'technologies',
  'solutions',
  'services',
  'health',
  'care',
  'pay',
  'money',
  'mart',
  'store',
  'shop',
  'foods',
  'travels',
  'airlines',
  'housing',
  'infra',
  'power',
];

const AUTOMATED_LOCAL_PARTS =
  /(?:no-?reply|donotreply|alert|notif|support|info|care|service|help|billing|invoice|statement|update|promo|offer|marketing|newsletter|mailer|digest|security|account|verify|otp|training|hr|admin|team|desk|auto|system|robot|comms|hello|contact|orders?|dispatch|delivery|certificate|aware)/i;

const AUTOMATED_BRAND_WORDS =
  /(?:bank|finance|training|alerts?|notifications?|support|security|team|official|limited|ltd|pvt|inc|corp|google|truecaller|picsart|amazon|flipkart|swiggy|zomato|paytm|phonepe|irctc|airtel|jio|hdfc|icici|sbi|kotak|axis|bajaj|zerodha|groww|cred|github|vercel|apple|microsoft|netflix|uber|ola|rapido|canva|spotify|myntra|euler|motors|shriram|money|aadhaar|aadhar|uidai)/i;

const GENERIC_FIRST_TOKENS = new Set([
  'info',
  'team',
  'admin',
  'mail',
  'news',
  'alert',
  'alerts',
  'support',
  'service',
  'training',
  'office',
  'sales',
  'hello',
  'care',
  'help',
  'bank',
  'shriram',
  'kotak',
  'axis',
  'hdfc',
  'icici',
  'google',
  'noreply',
]);

const COLLEAGUE_HINT_TOKENS = new Set([
  'sfl',
  'shriram',
  'sf',
  'sgf',
  'howrah',
  'kolkata',
  'branch',
  'office',
  'work',
  'sir',
  'da',
  'di',
  'madam',
  'mam',
  'boss',
  'bm',
  'rm',
  'cm',
  're',
  'bh',
  'tl',
  'manager',
  'finance',
]);

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

let contactsSyncPromise: Promise<void> | null = null;
let contactsLoaded = false;
let dbCachesHydrated = false;
let dbHydrationPromise: Promise<void> | null = null;

const contactsByEmail = new Map<string, SyncedContactEntry>();
const contactsByPhone = new Map<string, SyncedContactEntry>();
const contactsByName = new Map<string, SyncedContactEntry>();
const contactsById = new Map<string, SyncedContactEntry>();
const linkedContactIdByEmail = new Map<string, string>();
let allIndexedContacts: Array<{ entry: SyncedContactEntry; tokens: string[] }> = [];
let allContactsList: SyncedContactEntry[] = [];
let allDeviceContactsUnique: SyncedContactEntry[] = [];

const failedAvatarUris = new Set<string>();
const verifiedLoadedUris = new Set<string>();
const gravatarHashCache = new Map<string, string>();
const customAvatarsByEmail = new Map<string, string>();
const storeIconByKey = new Map<string, string>(); // brandKey -> remote/official HD logo URL OR ''
const storeIconInFlight = new Map<string, Promise<string | null>>();
const aiBrandIdentityByKey = new Map<string, SavedAiBrandIdentity>(); // email/domain key -> AI brand resolution
const aiBrandIdentityInFlight = new Map<string, Promise<SavedAiBrandIdentity | null>>();
let aiBrandCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;

// Permanent local binary file cache (`remoteUrl` -> `file:///.../my_mail_avatars/<hash>.img`)
const diskUriByRemoteUrl = new Map<string, string>();
const diskDownloadInFlight = new Map<string, Promise<string | null>>();

// Persistent winning resolved avatar per sender email (`email` -> `{ uri, kind }`)
const winnerByEmail = new Map<string, SavedAvatarWinner>();

let brandCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
let diskCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
let winnerCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
let failedCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
let avatarDirReadyPromise: Promise<string> | null = null;

// Scoped listener bus (prevents global flicker storms!)
const globalListeners = new Set<() => void>();
const keyedListeners = new Map<string, Set<() => void>>();

let syncDiag: ContactsSyncDiagnostics = {
  permissionStatus: 'undetermined',
  totalContacts: 0,
  withPhotos: 0,
  withEmails: 0,
  withPhones: 0,
  lastSyncedAt: null,
  lastError: null,
};

function getPersistentAvatarDir(): string {
  const doc = FileSystem.documentDirectory;
  if (doc) {
    const base = doc.endsWith('/') ? doc : `${doc}/`;
    return `${base}my_mail_avatars/`;
  }
  const cache = FileSystem.cacheDirectory || getCacheRootUri();
  const base = cache.endsWith('/') ? cache : `${cache}/`;
  return `${base}my_mail_avatars/`;
}

async function ensurePersistentAvatarDir(): Promise<string> {
  if (!avatarDirReadyPromise) {
    avatarDirReadyPromise = (async () => {
      const dir = getPersistentAvatarDir();
      try {
        const info = await FileSystem.getInfoAsync(dir);
        if (!info.exists) {
          await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        }
      } catch {
        try {
          await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        } catch {
          // Ignore if already exists
        }
      }
      return dir;
    })();
  }
  return avatarDirReadyPromise;
}

export function hasSavedWinningAvatar(email: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  if (customAvatarsByEmail.has(clean)) return true;
  const win = winnerByEmail.get(clean);
  return Boolean(win?.uri && !failedAvatarUris.has(win.uri));
}

function scheduleFailedAvatarPersist(): void {
  if (failedCacheSaveTimer) clearTimeout(failedCacheSaveTimer);
  failedCacheSaveTimer = setTimeout(() => {
    const list = Array.from(failedAvatarUris).filter((u) => u.startsWith('http'));
    void saveFailedAvatarUrisDb(list).catch(() => {});
  }, 1200);
}

export function getContactsSyncDiagnostics(): ContactsSyncDiagnostics {
  return { ...syncDiag };
}

export function isAvatarUriVerifiedLoaded(uri: string | null | undefined): boolean {
  if (!uri) return false;
  if (uri.startsWith('file://') || uri.startsWith('content://')) return true;
  return verifiedLoadedUris.has(uri);
}

export function markAvatarUriLoaded(uri: string): void {
  if (uri) verifiedLoadedUris.add(uri);
}

export function clearFailedAvatarCache(): void {
  failedAvatarUris.clear();
  notifyGlobalListeners();
}

export async function refreshAllBrandLogoCaches(): Promise<void> {
  storeIconByKey.clear();
  aiBrandIdentityByKey.clear();
  diskUriByRemoteUrl.clear();
  winnerByEmail.clear();
  failedAvatarUris.clear();
  verifiedLoadedUris.clear();
  await Promise.all([
    saveBrandIconCacheDb({}).catch(() => {}),
    saveAiBrandIdentityCacheDb({}).catch(() => {}),
    saveAvatarDiskCacheDb({}).catch(() => {}),
    saveSenderAvatarWinnersDb({}).catch(() => {}),
    saveFailedAvatarUrisDb([]).catch(() => {}),
  ]);
  notifyGlobalListeners();
}

function scheduleAiBrandCachePersist(): void {
  if (aiBrandCacheSaveTimer) clearTimeout(aiBrandCacheSaveTimer);
  aiBrandCacheSaveTimer = setTimeout(() => {
    const obj: Record<string, SavedAiBrandIdentity> = {};
    for (const [k, v] of aiBrandIdentityByKey.entries()) {
      obj[k] = v;
    }
    void saveAiBrandIdentityCacheDb(obj).catch(() => {});
  }, 500);
}

function scheduleBrandIconCachePersist(): void {
  if (brandCacheSaveTimer) clearTimeout(brandCacheSaveTimer);
  brandCacheSaveTimer = setTimeout(() => {
    const obj: Record<string, string> = {};
    for (const [k, v] of storeIconByKey.entries()) {
      if (v) obj[k] = v;
    }
    void saveBrandIconCacheDb(obj).catch(() => {});
  }, 600);
}

function scheduleDiskCachePersist(): void {
  if (diskCacheSaveTimer) clearTimeout(diskCacheSaveTimer);
  diskCacheSaveTimer = setTimeout(() => {
    const obj: Record<string, string> = {};
    for (const [k, v] of diskUriByRemoteUrl.entries()) {
      if (v) obj[k] = v;
    }
    void saveAvatarDiskCacheDb(obj).catch(() => {});
  }, 250);
}

function scheduleWinnerCachePersist(): void {
  if (winnerCacheSaveTimer) clearTimeout(winnerCacheSaveTimer);
  winnerCacheSaveTimer = setTimeout(() => {
    const obj: Record<string, SavedAvatarWinner> = {};
    for (const [k, v] of winnerByEmail.entries()) {
      if (v?.uri) obj[k] = v;
    }
    void saveSenderAvatarWinnersDb(obj).catch(() => {});
  }, 250);
}

function notifyGlobalListeners(): void {
  for (const cb of globalListeners) {
    try {
      cb();
    } catch {
      // Ignore
    }
  }
  for (const set of keyedListeners.values()) {
    for (const cb of set) {
      try {
        cb();
      } catch {
        // Ignore
      }
    }
  }
}

function notifyKeyedListeners(key: string): void {
  const clean = key.trim().toLowerCase();
  const set = keyedListeners.get(clean);
  if (set) {
    for (const cb of set) {
      try {
        cb();
      } catch {
        // Ignore
      }
    }
  }
  for (const cb of globalListeners) {
    try {
      cb();
    } catch {
      // Ignore
    }
  }
}

export function subscribeContactAvatarUpdates(cb: () => void): () => void {
  globalListeners.add(cb);
  return () => {
    globalListeners.delete(cb);
  };
}

export function subscribeAvatarUpdatesForKeys(keys: string[], cb: () => void): () => void {
  const cleanKeys = Array.from(new Set(keys.map((k) => k.trim().toLowerCase()).filter(Boolean)));
  for (const k of cleanKeys) {
    let set = keyedListeners.get(k);
    if (!set) {
      set = new Set();
      keyedListeners.set(k, set);
    }
    set.add(cb);
  }
  return () => {
    for (const k of cleanKeys) {
      const set = keyedListeners.get(k);
      if (set) {
        set.delete(cb);
        if (set.size === 0) keyedListeners.delete(k);
      }
    }
  };
}

export function markAvatarUriFailed(uri: string): void {
  failedAvatarUris.add(uri);
  verifiedLoadedUris.delete(uri);
  if (uri.startsWith('http')) scheduleFailedAvatarPersist();
  // If a cached local file went missing on disk, evict it so remote URL reloads cleanly!
  if (uri.startsWith('file://')) {
    let changedDisk = false;
    for (const [remote, local] of diskUriByRemoteUrl.entries()) {
      if (local === uri) {
        diskUriByRemoteUrl.delete(remote);
        changedDisk = true;
      }
    }
    if (changedDisk) scheduleDiskCachePersist();

    let changedWin = false;
    for (const [em, win] of winnerByEmail.entries()) {
      if (win.uri === uri) {
        winnerByEmail.delete(em);
        changedWin = true;
      }
    }
    if (changedWin) scheduleWinnerCachePersist();
  }
}

/**
 * Downloads a remote avatar image ONCE and stores its binary permanently on local disk (`documentDirectory`).
 * Returns the local `file://` URI (instant Frame-0 load, 0 flicker, 100% offline!).
 */
export async function cacheRemoteAvatarToDisk(
  remoteUrl: string,
  notifyKey?: string
): Promise<string | null> {
  if (!remoteUrl || !remoteUrl.startsWith('http')) return null;
  const existing = diskUriByRemoteUrl.get(remoteUrl);
  if (existing && !failedAvatarUris.has(existing)) {
    return existing;
  }

  const running = diskDownloadInFlight.get(remoteUrl);
  if (running) return running;

  const task = (async (): Promise<string | null> => {
    try {
      const dir = await ensurePersistentAvatarDir();
      const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, remoteUrl);
      const destUri = `${dir}${hash}.img`;

      // Fast path: if file already exists on disk from a prior session, reuse immediately!
      try {
        const preInfo = await FileSystem.getInfoAsync(destUri);
        if (preInfo.exists && (preInfo.size ?? 0) >= 280) {
          diskUriByRemoteUrl.set(remoteUrl, destUri);
          verifiedLoadedUris.add(destUri);
          verifiedLoadedUris.add(remoteUrl);
          scheduleDiskCachePersist();
          return destUri;
        }
      } catch {
        // Proceed to download
      }

      // Primary native stream download (10x faster than JS ArrayBuffer/base64, creates file directly!)
      let saved = false;
      try {
        const dl = await FileSystem.downloadAsync(remoteUrl, destUri, {
          headers: {
            'Accept-Language': 'en-IN,en;q=0.9',
            'User-Agent':
              'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
          },
        });
        if (dl.status >= 200 && dl.status < 300) {
          const info = await FileSystem.getInfoAsync(destUri);
          if (info.exists && (info.size ?? 0) >= 280) {
            saved = true;
          } else {
            await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
          }
        } else {
          await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
        }
      } catch {
        // Fallback to fetch + writeBase64ToFile
      }

      if (!saved) {
        const resp = await fetchWithTimeout(remoteUrl, 7500);
        if (!resp || !resp.ok) return null;
        const ctype = (resp.headers.get('content-type') || '').toLowerCase();
        if (ctype && !ctype.includes('image') && !ctype.includes('octet-stream')) {
          return null;
        }
        const buf = await resp.arrayBuffer();
        if (!buf || buf.byteLength < 280) return null;
        const b64 = bytesToBase64(new Uint8Array(buf));
        await writeBase64ToFile(destUri, b64);
      }

      diskUriByRemoteUrl.set(remoteUrl, destUri);
      verifiedLoadedUris.add(destUri);
      verifiedLoadedUris.add(remoteUrl);
      scheduleDiskCachePersist();

      let upgradedWinner = false;
      for (const [em, win] of winnerByEmail.entries()) {
        if (win.uri === remoteUrl) {
          winnerByEmail.set(em, { ...win, uri: destUri });
          upgradedWinner = true;
        }
      }
      if (upgradedWinner) scheduleWinnerCachePersist();

      if (notifyKey) notifyKeyedListeners(notifyKey);
      return destUri;
    } catch {
      return null;
    }
  })().finally(() => {
    diskDownloadInFlight.delete(remoteUrl);
  });

  diskDownloadInFlight.set(remoteUrl, task);
  return task;
}

export function rememberWinningAvatar(
  email: string,
  uri: string,
  kind: AvatarCandidate['kind']
): void {
  const clean = (email || '').trim().toLowerCase();
  if (!clean || !uri) return;
  const preferredUri = diskUriByRemoteUrl.get(uri) ?? uri;
  const prev = winnerByEmail.get(clean);
  if (!prev || prev.uri !== preferredUri || prev.kind !== kind) {
    winnerByEmail.set(clean, { uri: preferredUri, kind });
    scheduleWinnerCachePersist();
  }
  verifiedLoadedUris.add(uri);
  verifiedLoadedUris.add(preferredUri);
  // Silently persist binary to local disk if this winner is still a remote http(s) URL
  if (uri.startsWith('http') && !diskUriByRemoteUrl.has(uri)) {
    void cacheRemoteAvatarToDisk(uri);
  }
}

export async function hydrateAvatarCachesFromDb(): Promise<void> {
  if (dbCachesHydrated) return;
  if (dbHydrationPromise) return dbHydrationPromise;

  dbHydrationPromise = (async () => {
    try {
      const [customs, brandMap, aiBrandMap, diskMap, winnersMap, linkedMap, failedList] = await Promise.all([
        loadCustomSenderAvatars(),
        loadBrandIconCacheDb(),
        loadAiBrandIdentityCacheDb(),
        loadAvatarDiskCacheDb(),
        loadSenderAvatarWinnersDb(),
        loadLinkedContactsDb(),
        loadFailedAvatarUrisDb(),
      ]);
      for (const [k, v] of Object.entries(aiBrandMap)) {
        if (v && typeof v.isBrand === 'boolean') {
          aiBrandIdentityByKey.set(k.toLowerCase(), v);
        }
      }
      for (const u of failedList) {
        if (u) failedAvatarUris.add(u);
      }
      for (const [em, cid] of Object.entries(linkedMap)) {
        if (em && cid) linkedContactIdByEmail.set(em.toLowerCase(), cid);
      }

      const prefetchTargets: string[] = [];

      for (const [k, v] of Object.entries(customs)) {
        if (k && v) {
          customAvatarsByEmail.set(k.toLowerCase(), v);
          verifiedLoadedUris.add(v);
          prefetchTargets.push(v);
        }
      }
      for (const [remote, local] of Object.entries(diskMap)) {
        if (remote && local) {
          diskUriByRemoteUrl.set(remote, local);
          verifiedLoadedUris.add(local);
          prefetchTargets.push(local);
        }
      }
      for (const [dom, url] of Object.entries(brandMap)) {
        if (dom && url) {
          storeIconByKey.set(dom.toLowerCase(), url);
          const local = diskUriByRemoteUrl.get(url);
          if (local) {
            verifiedLoadedUris.add(local);
          } else if (url.startsWith('http')) {
            // Silently cache any previously stored brand URL to local disk
            void cacheRemoteAvatarToDisk(url);
          }
        }
      }
      for (const [em, win] of Object.entries(winnersMap)) {
        if (em && win?.uri) {
          const resolvedUri = diskUriByRemoteUrl.get(win.uri) ?? win.uri;
          winnerByEmail.set(em.toLowerCase(), { uri: resolvedUri, kind: win.kind });
          if (resolvedUri.startsWith('file://')) {
            verifiedLoadedUris.add(resolvedUri);
            prefetchTargets.push(resolvedUri);
          }
        }
      }

      dbCachesHydrated = true;

      // Pre-warm Glide memory cache for instant 0ms Frame-0 paint!
      if (prefetchTargets.length > 0) {
        const uniqueWarm = Array.from(new Set(prefetchTargets)).slice(0, 60);
        void ExpoImage.prefetch(uniqueWarm, 'memory-disk').catch(() => {});
      }
    } catch {
      dbCachesHydrated = true;
    }
  })().finally(() => {
    dbHydrationPromise = null;
  });

  await dbHydrationPromise;
}

export async function setCustomSenderAvatar(email: string, uri: string | null): Promise<void> {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return;
  if (uri) {
    customAvatarsByEmail.set(clean, uri);
    failedAvatarUris.delete(uri);
    verifiedLoadedUris.add(uri);
    winnerByEmail.set(clean, { uri, kind: 'custom' });
    scheduleWinnerCachePersist();
  } else {
    customAvatarsByEmail.delete(clean);
    winnerByEmail.delete(clean);
    scheduleWinnerCachePersist();
  }
  await saveCustomSenderAvatar(clean, uri).catch(() => {});
  notifyKeyedListeners(`email:${clean}`);
}

export function getCustomSenderAvatar(email: string): string | null {
  const clean = (email || '').trim().toLowerCase();
  return clean ? (customAvatarsByEmail.get(clean) ?? null) : null;
}

function splitOrgStemWords(stem: string): { phrase: string; rootWord: string } {
  const clean = stem.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return { phrase: '', rootWord: '' };

  for (const suffix of COMPOUND_ORG_SUFFIXES) {
    if (clean.length > suffix.length + 2 && clean.endsWith(suffix)) {
      const prefix = clean.slice(0, clean.length - suffix.length);
      return { phrase: `${prefix} ${suffix}`, rootWord: prefix };
    }
  }
  return { phrase: clean, rootWord: clean };
}

function upgradePlayIconTo512(rawUrl: string): string {
  const clean = rawUrl.replace(/&amp;/g, '&').trim();
  const lastSlash = clean.lastIndexOf('/');
  const tail = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  if (tail.includes('=')) {
    return clean.replace(/=[a-zA-Z0-9_-]+$/, '=s512');
  }
  return `${clean}=s512`;
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'Accept-Language': 'en-IN,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPlayStoreIconByPackage(
  packageId: string,
  verifyTokens?: {
    compactStem: string;
    compactRoot: string;
    isDirectHint: boolean;
    mustContainToken?: string;
  }
): Promise<string | null> {
  const pkgLower = packageId.toLowerCase();
  if (DEPRECATED_BUNDLE_IDS.has(pkgLower)) return null;

  const resp = await fetchWithTimeout(
    `https://play.google.com/store/apps/details?id=${encodeURIComponent(packageId)}&gl=IN&hl=en`,
    6500
  );
  if (!resp || !resp.ok) return null;

  const html = await resp.text();
  const titleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const titleRaw = (titleMatch?.[1] ?? '').replace(/\s*-\s*Apps on Google Play$/i, '').trim();

  if (/\b(?:old|legacy|deprecated|discontinued|retired)\b/i.test(titleRaw)) {
    return null;
  }

  const titleCompact = titleRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
  const pkgCompact = pkgLower.replace(/[^a-z0-9]/g, '');

  if (verifyTokens?.mustContainToken) {
    const req = verifyTokens.mustContainToken.toLowerCase();
    if (!titleCompact.includes(req) && !pkgCompact.includes(req)) {
      return null;
    }
  }

  if (verifyTokens && !verifyTokens.isDirectHint) {
    // STRICT TITLE MATCH: NEVER let a publisher's package namespace (e.g. `com.supercell.clashofclans`)
    // hijack a company logo when the app's own title ("Clash of Clans") does NOT contain the brand ("Supercell")!
    const titleMatchesStem =
      verifyTokens.compactStem.length >= 3 && titleCompact.includes(verifyTokens.compactStem);
    const titleMatchesRoot =
      verifyTokens.compactRoot.length >= 3 && titleCompact.includes(verifyTokens.compactRoot);
    if (!titleMatchesStem && !titleMatchesRoot) {
      return null;
    }
  }

  const imgMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/play-lh\.googleusercontent\.com\/[^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["'](https:\/\/play-lh\.googleusercontent\.com\/[^"']+)["'][^>]+property=["']og:image["']/i);
  if (!imgMatch?.[1]) return null;

  return upgradePlayIconTo512(imgMatch[1]);
}

async function resolveFromGooglePlayStore(
  brandKey: string,
  searchTerms: string[],
  compactStem: string,
  compactRoot: string
): Promise<string | null> {
  const directPackages = BRAND_PLAY_STORE_PACKAGES[brandKey] ?? [];
  for (const pkg of directPackages) {
    const icon = await fetchPlayStoreIconByPackage(pkg, {
      compactStem,
      compactRoot,
      isDirectHint: true,
    });
    if (icon) return icon;
  }

  const seenPkgs = new Set<string>(directPackages.map((p) => p.toLowerCase()));
  // Enforce crisp flagship variant matching for Kotak811 & Shriram HRMS!
  const preferredToken = brandKey === 'kotak.com' ? '811' : undefined;

  for (const term of searchTerms.slice(0, 2)) {
    const resp = await fetchWithTimeout(
      `https://play.google.com/store/search?q=${encodeURIComponent(term)}&c=apps&gl=IN&hl=en`,
      6500
    );
    if (!resp || !resp.ok) continue;
    const html = await resp.text();

    const pkgMatches = html.matchAll(/\/store\/apps\/details\?id=([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)/g);
    const candidates: string[] = [];
    for (const m of pkgMatches) {
      const pkg = m[1];
      if (!pkg) continue;
      const low = pkg.toLowerCase();
      if (seenPkgs.has(low) || DEPRECATED_BUNDLE_IDS.has(low)) continue;
      seenPkgs.add(low);
      candidates.push(pkg);
      if (candidates.length >= 8) break;
    }

    const termTokens = term
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    candidates.sort((a, b) => {
      const aL = a.toLowerCase();
      const bL = b.toLowerCase();
      let aScore = termTokens.reduce((s, tok) => s + (aL.includes(tok) ? 2 : 0), 0);
      let bScore = termTokens.reduce((s, tok) => s + (bL.includes(tok) ? 2 : 0), 0);
      if (preferredToken) {
        if (aL.includes(preferredToken)) aScore += 6;
        if (bL.includes(preferredToken)) bScore += 6;
      }
      return bScore - aScore;
    });

    // Pass A: try matching with preferredToken (`811`) first — ALWAYS verify stem/root on search results!
    if (preferredToken) {
      for (const pkg of candidates.slice(0, 5)) {
        const icon = await fetchPlayStoreIconByPackage(pkg, {
          compactStem,
          compactRoot,
          isDirectHint: false,
          mustContainToken: preferredToken,
        });
        if (icon) return icon;
      }
    }

    // Pass B: fallback to top verified match on Play Store (MUST match brand stem/root!)
    for (const pkg of candidates.slice(0, 5)) {
      const icon = await fetchPlayStoreIconByPackage(pkg, {
        compactStem,
        compactRoot,
        isDirectHint: false,
      });
      if (icon) return icon;
    }
  }

  return null;
}

async function resolveFromAppleAppStore(
  brandKey: string,
  searchTerms: string[],
  compactStem: string,
  compactRoot: string
): Promise<string | null> {
  const nowMs = Date.now();
  const requiredWords = (BRAND_APP_SEARCH_HINTS[brandKey]?.[0] ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const pickBestArtwork = (
    results: Array<Record<string, unknown>>
  ): { url: string; score: number } | null => {
    let bestUrl: string | null = null;
    let bestScore = -1;

    for (const item of results) {
      const artwork = String(item.artworkUrl512 || item.artworkUrl100 || '');
      if (!artwork || !artwork.startsWith('http')) continue;

      const bundleId = String(item.bundleId || '').toLowerCase();
      if (DEPRECATED_BUNDLE_IDS.has(bundleId)) continue;

      const trackNameRaw = String(item.trackName || '');
      const trackNameL = trackNameRaw.toLowerCase();
      const descL = String(item.description || '').toLowerCase().slice(0, 320);

      if (
        /\b(?:old|legacy|deprecated|discontinued|retired)\b/i.test(trackNameRaw) ||
        /this\s+app\s+(?:will\s+be\s+)?(?:discontinued|retired|deprecated)|download\s+(?:the\s+)?new\s+(?:kotak|app)/i.test(
          descL
        )
      ) {
        continue;
      }

      const sellerUrl = String(item.sellerUrl || '').toLowerCase();
      const sellerNameRaw = String(item.sellerName || '').toLowerCase();
      const trackCompact = trackNameL.replace(/[^a-z0-9]/g, '');
      const sellerCompact = sellerNameRaw.replace(/[^a-z0-9]/g, '');
      const bundleCompact = bundleId.replace(/[^a-z0-9]/g, '');

      let matchScore = 0;
      if (!brandKey.startsWith('brand:') && sellerUrl.includes(brandKey)) matchScore += 14;
      else if (compactStem.length >= 4 && sellerUrl.includes(compactStem)) matchScore += 10;
      else if (compactRoot.length >= 4 && sellerUrl.includes(compactRoot)) matchScore += 6;

      if (compactStem.length >= 4 && sellerCompact.includes(compactStem)) matchScore += 10;
      else if (compactRoot.length >= 4 && sellerCompact.includes(compactRoot)) matchScore += 6;

      if (compactStem.length >= 4 && bundleCompact.includes(compactStem)) matchScore += 8;
      else if (compactRoot.length >= 4 && bundleCompact.includes(compactRoot)) matchScore += 5;

      if (compactStem.length >= 4 && trackCompact.includes(compactStem)) matchScore += 8;
      else if (compactRoot.length >= 4 && trackCompact.startsWith(compactRoot)) matchScore += 6;
      else if (compactRoot.length >= 4 && trackCompact.includes(compactRoot)) matchScore += 3;

      if (requiredWords.length > 0 && requiredWords.every((w) => trackNameL.includes(w))) {
        matchScore += 12;
      }

      if (matchScore < 6) continue;

      if (
        !requiredWords.includes('hrms') &&
        /\b(?:merchant|business|partner|agent|driver|lite|classic|corporate|wealth|securities|neo|pro|dealer|fleet)\b/i.test(
          trackNameL
        )
      ) {
        matchScore -= 4;
      }

      const relDate = Date.parse(String(item.currentVersionReleaseDate || ''));
      if (!Number.isNaN(relDate)) {
        const ageDays = (nowMs - relDate) / 86_400_000;
        if (ageDays <= 120) matchScore += 5;
        else if (ageDays <= 365) matchScore += 2;
        else if (ageDays > 730) matchScore -= 6;
      }

      const ratings = Number(item.userRatingCount || 0);
      if (ratings >= 50_000) matchScore += 5;
      else if (ratings >= 5_000) matchScore += 3;
      else if (ratings >= 500) matchScore += 1;

      if (matchScore > bestScore) {
        bestScore = matchScore;
        bestUrl = artwork.replace(/100x100bb\./, '512x512bb.');
      }
    }

    return bestUrl ? { url: bestUrl, score: bestScore } : null;
  };

  let overallBest: { url: string; score: number } | null = null;
  for (const term of searchTerms.slice(0, 2)) {
    for (const country of ['in', 'us']) {
      const resp = await fetchWithTimeout(
        `https://itunes.apple.com/search?term=${encodeURIComponent(
          term
        )}&country=${country}&entity=software&limit=8`,
        6000
      );
      if (!resp || !resp.ok) continue;
      try {
        const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
        const found = pickBestArtwork(json.results ?? []);
        if (found && (!overallBest || found.score > overallBest.score)) {
          overallBest = found;
        }
        if (overallBest && overallBest.score >= 16) break;
      } catch {
        // Ignore
      }
    }
    if (overallBest && overallBest.score >= 16) break;
  }

  return overallBest?.url ?? null;
}

async function probeValidImageUrl(url: string, timeoutMs = 5500): Promise<string | null> {
  if (!url || failedAvatarUris.has(url)) return null;
  const resp = await fetchWithTimeout(url, timeoutMs);
  if (!resp || !resp.ok) return null;
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('image/')) return null;
  const cl = Number(resp.headers.get('content-length') || '0');
  if (cl > 0 && cl < 350) return null; // Reject tiny 16px blank favicons
  return resp.url || url;
}

/**
 * Fetches the official corporate website logo (apple-touch-icon -> unavatar -> icon.horse -> Google FaviconV2 256px)
 * for publishers/studios/companies like Supercell, Riot Games, GitHub, Vercel so they ALWAYS get their own logo!
 */
async function resolveOfficialWebLogoAsync(domain: string): Promise<string | null> {
  const cleanDom = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!cleanDom || !cleanDom.includes('.')) return null;

  // 1) Check official website HTML for crisp high-res apple-touch-icon first
  try {
    const pageResp = await fetchWithTimeout(`https://${cleanDom}/`, 4500);
    if (pageResp && pageResp.ok) {
      const html = (await pageResp.text()).slice(0, 32_000);
      const touchMatches = Array.from(
        html.matchAll(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/gi)
      );
      for (const tm of touchMatches) {
        const hrefM = tm[0].match(/href=["']([^"']+)["']/i);
        const rawHref = hrefM?.[1]?.trim();
        if (!rawHref) continue;
        const absUrl = rawHref.startsWith('http')
          ? rawHref
          : rawHref.startsWith('//')
            ? `https:${rawHref}`
            : `https://${cleanDom}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;
        const ok = await probeValidImageUrl(absUrl, 4500);
        if (ok) return ok;
      }
    }
  } catch {
    // Non-fatal; proceed to fast logo CDN fallbacks
  }

  const cdnCandidates = [
    `https://unavatar.io/${encodeURIComponent(cleanDom)}?fallback=false`,
    `https://icon.horse/icon/${encodeURIComponent(cleanDom)}`,
    `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://www.${cleanDom}`)}&size=256`,
    `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${cleanDom}`)}&size=256`,
  ];

  for (const url of cdnCandidates) {
    const ok = await probeValidImageUrl(url, 4500);
    if (ok) return ok;
  }
  return null;
}

function makeAiIdentityCacheKey(cleanEmail: string, nameHint?: string): string {
  const host = extractActualEmailDomain(cleanEmail) ?? '';
  const normName = normalizeLookupName(nameHint || '').replace(/\s+/g, ' ').trim();
  if (!host || PERSONAL_EMAIL_DOMAINS.has(host) || MAIL_RELAY_DOMAINS.has(host)) {
    return `sender:${cleanEmail}|${normName}`;
  }
  // Share 1 single permanent AI lookup across the entire corporate domain (e.g. alerts@axisbank.com & offers@axisbank.com)!
  return `dom:${host}`;
}

function lookupCachedAiIdentity(cleanEmail: string, nameHint?: string): SavedAiBrandIdentity | null {
  const host = extractActualEmailDomain(cleanEmail) ?? '';
  const normName = normalizeLookupName(nameHint || '').replace(/\s+/g, ' ').trim();
  return (
    aiBrandIdentityByKey.get(`email:${cleanEmail}`) ??
    aiBrandIdentityByKey.get(makeAiIdentityCacheKey(cleanEmail, nameHint)) ??
    (host ? aiBrandIdentityByKey.get(`dom:${host}|${normName}`) : undefined) ??
    null
  );
}

/**
 * Real AI Brand & Avatar Classifier (powered by the user's configured Gemini / Groq / OpenAI key).
 * Cached permanently in SQLite `ai_brand_identity_v1` so every sender/domain is resolved by AI only ONCE!
 * Accurately distinguishes:
 *  - Bank/App brands sent from obscure mailer domains (e.g. "Axis Bank" -> axisbank.com + app_store "Axis Mobile")
 *  - Studios/Publishers with their own corporate logo (e.g. "Supercell" -> supercell.com + web_logo, NOT Clash of Clans!)
 *  - Real human contacts (isBrand: false -> keeps initials/contact photo)
 */
async function resolveBrandIdentityWithAi(
  cleanEmail: string,
  nameHint?: string
): Promise<SavedAiBrandIdentity | null> {
  const cacheKey = makeAiIdentityCacheKey(cleanEmail, nameHint);
  const cached = lookupCachedAiIdentity(cleanEmail, nameHint);
  if (cached) return cached;

  const inFlight = aiBrandIdentityInFlight.get(cacheKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<SavedAiBrandIdentity | null> => {
    const prompt = `Identify the email sender for avatar/logo lookup and return ONLY valid JSON:
{"isBrand":true,"brandName":"Supercell","officialDomain":"supercell.com","logoMode":"web_logo","appSearchQuery":""}
Rules:
- Sender Name: ${JSON.stringify(nameHint || '')}
- Sender Email: ${JSON.stringify(cleanEmail)}
- Set isBrand=false if this looks like a personal/human individual (e.g. colleague, friend, individual name).
- Set isBrand=true for companies, banks, services, apps, stores, airlines, game studios, or automated brand senders.
- officialDomain MUST be the brand's primary consumer website domain (e.g. "axisbank.com" for Axis Bank / Axis Alert, "supercell.com" for Supercell, "hdfcbank.com" for HDFC Bank, "scapia.cards" for Scapia).
- Set logoMode="web_logo" for game studios/publishers (Supercell, Riot Games, Rockstar, EA, Ubisoft), developer/SaaS/media/corporate sites whose own company logo is on their website (NEVER a single game or child app).
- Set logoMode="app_store" for consumer mobile apps & Indian banks/fintechs/e-commerce (Axis Bank, HDFC, Kotak811, Swiggy, Zomato, Paytm, Flipkart, Amazon, Scapia) and provide exact official Android app name in appSearchQuery (e.g. "Axis Mobile").`;

    const res = await runAiJsonPrompt(prompt, 9_000, 'low');
    if (!res?.text) return null;
    const raw = res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first < 0 || last <= first) return null;
    try {
      const parsed = JSON.parse(raw.slice(first, last + 1)) as Partial<SavedAiBrandIdentity>;
      const officialDomain = String(parsed.officialDomain ?? '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .split('/')[0] ?? '';
      const entry: SavedAiBrandIdentity = {
        isBrand: Boolean(parsed.isBrand),
        brandName: String(parsed.brandName ?? '').trim(),
        officialDomain: officialDomain.includes('.') ? officialDomain : '',
        logoMode: parsed.logoMode === 'web_logo' ? 'web_logo' : 'app_store',
        appSearchQuery: String(parsed.appSearchQuery ?? '').trim(),
        updatedAt: Date.now(),
      };
      aiBrandIdentityByKey.set(cacheKey, entry);
      if (cleanEmail) {
        aiBrandIdentityByKey.set(`email:${cleanEmail}`, entry);
      }
      scheduleAiBrandCachePersist();
      return entry;
    } catch {
      return null;
    }
  })().finally(() => {
    aiBrandIdentityInFlight.delete(cacheKey);
  });

  aiBrandIdentityInFlight.set(cacheKey, task);
  return task;
}

export async function resolveBrandIconAsync(
  email: string,
  nameHint?: string
): Promise<string | null> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return null;

  // Guard 0: User custom avatar or saved device contact photo -> ZERO AI, ZERO network!
  if (customAvatarsByEmail.has(cleanEmail)) return customAvatarsByEmail.get(cleanEmail) ?? null;
  const matchedContact = lookupSyncedContact(cleanEmail, nameHint);
  if (matchedContact && matchedContact.photoUris.length > 0) {
    return matchedContact.photoUris[0] ?? null;
  }

  const initialBrandKey = extractBrandLookupKey(cleanEmail, nameHint);
  const aiCached = lookupCachedAiIdentity(cleanEmail, nameHint);

  // Guard 1: Already resolved & persisted winning avatar on local disk/cache -> NEVER call AI again!
  const savedWin = winnerByEmail.get(cleanEmail);
  if (savedWin?.uri && !failedAvatarUris.has(savedWin.uri)) {
    const alreadyOnDisk = savedWin.uri.startsWith('file://') || savedWin.uri.startsWith('content://');
    const cachedBrandUrl = initialBrandKey ? storeIconByKey.get(initialBrandKey) : undefined;
    const needsUpgradeToApp = Boolean(cachedBrandUrl && savedWin.kind === 'brand_web');
    const isFinalBrandKind =
      savedWin.kind === 'custom' ||
      savedWin.kind === 'contact' ||
      savedWin.kind === 'brand_app' ||
      (savedWin.kind === 'brand_web' &&
        (Boolean(initialBrandKey && WEB_LOGO_FIRST_DOMAINS.has(initialBrandKey)) ||
          Boolean(aiCached)));
    if (isFinalBrandKind && !needsUpgradeToApp) {
      if (!alreadyOnDisk && savedWin.uri.startsWith('http') && !diskUriByRemoteUrl.has(savedWin.uri)) {
        void cacheRemoteAvatarToDisk(savedWin.uri, `email:${cleanEmail}`);
      }
      return savedWin.uri;
    }
  }

  // Guard 2: Brand key already resolved (hit OR negative miss) in SQLite/RAM -> ZERO AI!
  if (initialBrandKey) {
    const existing = storeIconByKey.get(initialBrandKey);
    if (existing !== undefined) {
      if (existing) {
        const localDisk =
          diskUriByRemoteUrl.get(existing) ??
          (await cacheRemoteAvatarToDisk(existing, `brand:${initialBrandKey}`)) ??
          existing;
        const kind: AvatarCandidate['kind'] = WEB_LOGO_FIRST_DOMAINS.has(initialBrandKey)
          ? 'brand_web'
          : 'brand_app';
        rememberWinningAvatar(cleanEmail, localDisk, kind);
        return existing;
      }
      // Negative cache hit (already checked & has no icon) -> skip repeat AI/network!
      return null;
    }
  }

  // Guard 3: AI already classified this sender as a human (not a brand) -> NEVER call AI again!
  if (aiCached && !aiCached.isBrand) {
    return null;
  }

  const flightKey = initialBrandKey || `ai:${cleanEmail}`;
  const running = storeIconInFlight.get(flightKey);
  if (running) return running;

  const task = (async (): Promise<string | null> => {
    let brandKey = initialBrandKey;
    let aiInfo: SavedAiBrandIdentity | null = aiCached;

    const hasHardcodedPackage = Boolean(brandKey && BRAND_PLAY_STORE_PACKAGES[brandKey]);
    const isKnownWebFirst = Boolean(brandKey && WEB_LOGO_FIRST_DOMAINS.has(brandKey));

    // Only invoke AI ONCE ever for truly unknown brands/domains not covered by built-in rules or saved cache!
    if (!hasHardcodedPackage && !isKnownWebFirst && !aiInfo) {
      const host = extractActualEmailDomain(cleanEmail) ?? '';
      const maybeBrand =
        isLikelyAutomatedOrBrandSender(cleanEmail, nameHint) ||
        (Boolean(host) && !PERSONAL_EMAIL_DOMAINS.has(host));
      if (maybeBrand) {
        aiInfo = await resolveBrandIdentityWithAi(cleanEmail, nameHint);
      }
    }

    if (aiInfo && !aiInfo.isBrand) {
      if (brandKey) storeIconByKey.set(brandKey, '');
      return null;
    }

    if (aiInfo?.officialDomain) {
      const mappedFromAi =
        BRAND_LOGO_DOMAIN_ALIASES[aiInfo.officialDomain.split('.')[0] ?? ''] ?? aiInfo.officialDomain;
      brandKey = mappedFromAi;
      const aiExisting = storeIconByKey.get(brandKey);
      if (aiExisting) {
        if (initialBrandKey && initialBrandKey !== brandKey) {
          storeIconByKey.set(initialBrandKey, aiExisting);
          scheduleBrandIconCachePersist();
        }
        const localDisk = (await cacheRemoteAvatarToDisk(aiExisting)) ?? aiExisting;
        const winKind: AvatarCandidate['kind'] =
          WEB_LOGO_FIRST_DOMAINS.has(brandKey) || aiInfo.logoMode === 'web_logo'
            ? 'brand_web'
            : 'brand_app';
        rememberWinningAvatar(cleanEmail, localDisk, winKind);
        notifyKeyedListeners(`brand:${brandKey}`);
        if (initialBrandKey) notifyKeyedListeners(`brand:${initialBrandKey}`);
        notifyKeyedListeners(`email:${cleanEmail}`);
        return aiExisting;
      }
    }

    if (!brandKey) return null;

    const preferWebLogo =
      WEB_LOGO_FIRST_DOMAINS.has(brandKey) || aiInfo?.logoMode === 'web_logo';

    let resolvedUrl: string | null = null;
    let resolvedKind: AvatarCandidate['kind'] = preferWebLogo ? 'brand_web' : 'brand_app';

    // Path A: Official Corporate / Studio / Publisher Website Logo FIRST (e.g. Supercell -> supercell.com logo, NEVER Clash of Clans!)
    if (preferWebLogo && !brandKey.startsWith('brand:')) {
      resolvedUrl = await resolveOfficialWebLogoAsync(brandKey);
      resolvedKind = 'brand_web';
    }

    // Path B: Google Play Store -> Apple App Store (with strict App Title verification!)
    if (!resolvedUrl && !preferWebLogo) {
      const isNameKey = brandKey.startsWith('brand:');
      const rawStem = isNameKey
        ? brandKey.slice(6)
        : (brandKey.split('.')[0] ?? '').toLowerCase();
      const { phrase: splitPhrase, rootWord } = splitOrgStemWords(rawStem);
      const aiTerms = [
        ...(aiInfo?.appSearchQuery ? [aiInfo.appSearchQuery] : []),
        ...(aiInfo?.brandName ? [aiInfo.brandName] : []),
      ];
      const searchTerms = Array.from(
        new Set(
          [
            ...(BRAND_APP_SEARCH_HINTS[brandKey] ?? []),
            ...aiTerms,
            isNameKey ? rawStem.replace(/-/g, ' ') : splitPhrase || rawStem,
            ...(rootWord && rootWord !== splitPhrase ? [rootWord] : []),
          ].filter(Boolean)
        )
      );
      const compactStem = (aiInfo?.brandName || rawStem).toLowerCase().replace(/[^a-z0-9]/g, '');
      const compactRoot = rootWord.replace(/[^a-z0-9]/g, '');
      const isGenericStem =
        GENERIC_BRAND_STEMS.has(compactStem) ||
        (compactStem.length < 3 && !BRAND_PLAY_STORE_PACKAGES[brandKey]);

      if (searchTerms.length > 0 && rawStem && !isGenericStem) {
        resolvedUrl = await resolveFromGooglePlayStore(brandKey, searchTerms, compactStem, compactRoot);
        if (!resolvedUrl) {
          resolvedUrl = await resolveFromAppleAppStore(brandKey, searchTerms, compactStem, compactRoot);
        }
        if (resolvedUrl) resolvedKind = 'brand_app';
      }
    }

    // Path C: Official Website Logo fallback if Play/App Store didn't have an exact title-verified app!
    if (!resolvedUrl && !brandKey.startsWith('brand:')) {
      resolvedUrl = await resolveOfficialWebLogoAsync(brandKey);
      if (resolvedUrl) resolvedKind = 'brand_web';
    }

    if (resolvedUrl) {
      storeIconByKey.set(brandKey, resolvedUrl);
      if (initialBrandKey && initialBrandKey !== brandKey) {
        storeIconByKey.set(initialBrandKey, resolvedUrl);
      }
      scheduleBrandIconCachePersist();

      // Permanently download binary image to local disk (`documentDirectory/my_mail_avatars/`) AND save as winner
      // so future launches load in 0ms offline with ZERO AI and ZERO network calls!
      const localDisk = (await cacheRemoteAvatarToDisk(resolvedUrl)) ?? resolvedUrl;
      rememberWinningAvatar(cleanEmail, localDisk, resolvedKind);

      notifyKeyedListeners(`brand:${brandKey}`);
      if (initialBrandKey && initialBrandKey !== brandKey) {
        notifyKeyedListeners(`brand:${initialBrandKey}`);
      }
      notifyKeyedListeners(`email:${cleanEmail}`);
      return resolvedUrl;
    }

    if (aiInfo || hasHardcodedPackage) {
      storeIconByKey.set(brandKey, '');
    }
    return null;
  })().finally(() => {
    storeIconInFlight.delete(flightKey);
  });

  storeIconInFlight.set(flightKey, task);
  return task;
}

export function normalizePhoneKey(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function extractPhoneNumbersFromText(text: string): string[] {
  if (!text) return [];
  const ownText = stripQuotedEmailReply(text).slice(0, 900);
  const out: string[] = [];
  const seen = new Set<string>();
  const labeledRe =
    /(?:ph(?:one)?|mob(?:ile)?|tel(?:ephone)?|cell|call|whatsapp|wa|contact|\b[mp])\s*[:.\-\/]?\s*(?:\+91[\s\-]?|0)?([6-9]\d{9})\b/gi;
  const intlRe = /\+91[\s\-]?([6-9]\d{9})\b/g;

  for (const re of [labeledRe, intlRe]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(ownText)) !== null) {
      const ten = m[1];
      if (ten && !seen.has(ten)) {
        seen.add(ten);
        out.push(ten);
        if (out.length >= 2) break;
      }
    }
    if (out.length >= 2) break;
  }
  return out;
}

export function formatWhatsAppNumber(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

function normalizeLookupName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/["'<>()\[\].,_-]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatContactBirthday(b?: Contacts.Date | null): string | null {
  if (!b) return null;
  const day = typeof b.day === 'number' ? b.day : null;
  const monthIdx = typeof b.month === 'number' ? b.month : null;
  const year = typeof b.year === 'number' && b.year > 1900 ? b.year : null;
  if (day === null || monthIdx === null) return null;
  const monthLabel = MONTH_NAMES[monthIdx] ?? MONTH_NAMES[monthIdx - 1] ?? '';
  if (!monthLabel) return null;
  return year ? `${day} ${monthLabel} ${year}` : `${day} ${monthLabel}`;
}

function photoUriQualityRank(uri: string): number {
  const u = (uri || '').toLowerCase();
  if (u.endsWith('/display_photo')) return 100;
  if (u.startsWith('file://') || u.startsWith('data:image/')) return 85;
  if (u.includes('raw')) return 80;
  if (u.endsWith('/photo')) return 10;
  return 40;
}

function mergeEntries(a: SyncedContactEntry, b: SyncedContactEntry): SyncedContactEntry {
  const allEmails = Array.from(new Set([...a.allEmails, ...b.allEmails].filter(Boolean)));
  const seenPhones = new Set<string>();
  const phones: Array<{ label: string; number: string; digits: string }> = [];
  for (const p of [...a.phones, ...b.phones]) {
    const k = p.digits || normalizePhoneKey(p.number);
    if (k && !seenPhones.has(k)) {
      seenPhones.add(k);
      phones.push(p);
    }
  }
  const photoUris = Array.from(new Set([...a.photoUris, ...b.photoUris].filter(Boolean))).sort(
    (u1, u2) => photoUriQualityRank(u2) - photoUriQualityRank(u1)
  );
  const addresses = Array.from(new Set([...a.addresses, ...b.addresses].filter(Boolean)));
  const websites = Array.from(new Set([...a.websites, ...b.websites].filter(Boolean)));
  const imSeen = new Set<string>();
  const instantMessages: Array<{ service: string; username: string }> = [];
  for (const im of [...a.instantMessages, ...b.instantMessages]) {
    const k = `${im.service}:${im.username}`.toLowerCase();
    if (im.username && !imSeen.has(k)) {
      imSeen.add(k);
      instantMessages.push(im);
    }
  }
  return {
    contactId: a.contactId || b.contactId,
    name: a.name || b.name,
    email: a.email || b.email,
    allEmails,
    phones,
    company: a.company || b.company,
    jobTitle: a.jobTitle || b.jobTitle,
    birthday: a.birthday || b.birthday,
    note: a.note || b.note,
    addresses,
    websites,
    instantMessages,
    photoUri: photoUris[0] ?? null,
    photoUris,
  };
}

export async function getEmailMd5Hash(email: string): Promise<string | null> {
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes('@')) return null;
  let hash = gravatarHashCache.get(clean);
  if (!hash) {
    try {
      hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, clean);
      gravatarHashCache.set(clean, hash);
    } catch {
      return null;
    }
  }
  return hash;
}

export async function getGravatarUrlForEmail(email: string): Promise<string | null> {
  const hash = await getEmailMd5Hash(email);
  if (!hash) return null;
  const uri = `https://www.gravatar.com/avatar/${hash}?s=640&d=404`;
  return failedAvatarUris.has(uri) ? null : uri;
}

export function getLibravatarUrlForEmail(email: string): string | null {
  const clean = email.trim().toLowerCase();
  const hash = gravatarHashCache.get(clean);
  if (!hash) return null;
  const uri = `https://seccdn.libravatar.org/avatar/${hash}?s=512&d=404`;
  return failedAvatarUris.has(uri) ? null : uri;
}

function mapRawContactToEntry(c: Contacts.ExistingContact): SyncedContactEntry {
  const displayName = (
    c.name ||
    [c.firstName, c.middleName, c.lastName].filter(Boolean).join(' ') ||
    ''
  ).trim();

  const rawPhones = (c.phoneNumbers ?? [])
    .filter((p) => Boolean(p.number?.trim() || p.digits?.trim()))
    .map((p) => {
      const num = (p.number || p.digits || '').trim();
      return {
        label: (p.label || 'mobile').toLowerCase(),
        number: num,
        digits: normalizePhoneKey(p.digits || num),
      };
    });

  const rawEmails = (c.emails ?? [])
    .map((em) => (em.email || '').trim().toLowerCase())
    .filter((em) => em.includes('@'));
  const uniqueEmails = Array.from(new Set(rawEmails));

  const photoUris: string[] = [];
  const addPhoto = (u?: string | null) => {
    if (u && !photoUris.includes(u)) photoUris.push(u);
  };
  // STRICT HD-FIRST ORDERING ON ANDROID:
  // 1) `/display_photo` (Full-resolution 720-1080px photo!)
  // 2) `rawImage` (Full-res raw URI / base64)
  // 3) `image` (ONLY non-thumbnail or fallback)
  // 4) `/photo` (96x96 Android thumbnail STRICTLY LAST!)
  if (c.id && Platform.OS === 'android') {
    const hasExplicitPhoto = Boolean(c.imageAvailable || c.image?.uri || c.rawImage?.uri);
    if (hasExplicitPhoto) {
      addPhoto(`content://com.android.contacts/contacts/${c.id}/display_photo`);
    }
  }
  if (c.rawImage?.uri) addPhoto(c.rawImage.uri);
  if (c.rawImage?.base64) {
    const b64 = c.rawImage.base64.startsWith('data:')
      ? c.rawImage.base64
      : `data:image/jpeg;base64,${c.rawImage.base64}`;
    addPhoto(b64);
  }
  if (c.image?.uri) addPhoto(c.image.uri);
  if (c.image?.base64) {
    const b64 = c.image.base64.startsWith('data:')
      ? c.image.base64
      : `data:image/jpeg;base64,${c.image.base64}`;
    addPhoto(b64);
  }
  if (c.id && Platform.OS === 'android') {
    const hasExplicitPhoto = Boolean(c.imageAvailable || c.image?.uri || c.rawImage?.uri);
    if (hasExplicitPhoto) {
      addPhoto(`content://com.android.contacts/contacts/${c.id}/photo`);
    }
  }
  photoUris.sort((u1, u2) => photoUriQualityRank(u2) - photoUriQualityRank(u1));

  const addresses = (c.addresses ?? [])
    .map((a) => [a.street, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(', '))
    .filter(Boolean);

  const websites = (c.urlAddresses ?? [])
    .map((u) => (u.url || '').trim())
    .filter(Boolean);

  const instantMessages = (c.instantMessageAddresses ?? [])
    .map((im) => ({
      service: (im.service || im.label || 'Chat').trim(),
      username: (im.username || '').trim(),
    }))
    .filter((im) => Boolean(im.username));

  const primaryEmail = uniqueEmails[0] ?? '';
  return {
    contactId: c.id ?? '',
    name: displayName || primaryEmail,
    email: primaryEmail,
    allEmails: uniqueEmails,
    phones: rawPhones,
    company: (c.company || '').trim(),
    jobTitle: (c.jobTitle || '').trim(),
    birthday: formatContactBirthday(c.birthday),
    note: (c.note || '').trim(),
    addresses,
    websites,
    instantMessages,
    photoUri: photoUris[0] ?? null,
    photoUris,
  };
}

async function fetchAllContactsRobust(): Promise<Contacts.ExistingContact[]> {
  const safeBulkFields: Contacts.Fields[] = [
    Contacts.Fields.Name,
    Contacts.Fields.FirstName,
    Contacts.Fields.LastName,
    Contacts.Fields.Emails,
    Contacts.Fields.PhoneNumbers,
    Contacts.Fields.Company,
    Contacts.Fields.JobTitle,
    Contacts.Fields.Birthday,
    Contacts.Fields.Addresses,
    Contacts.Fields.Note,
    Contacts.Fields.Image,
  ];
  const lightBulkFields: Contacts.Fields[] = [
    Contacts.Fields.Name,
    Contacts.Fields.Emails,
    Contacts.Fields.PhoneNumbers,
    Contacts.Fields.Image,
  ];

  // Try simplest zero-option call FIRST (never breaks on Android pageOffset/fields quirks!),
  // then progressively try explicit fields, large pageSize, and Expo 58 `Contact.getAll()`!
  const attempts: Array<() => Promise<Contacts.ExistingContact[]>> = [
    async () => (await Contacts.getContactsAsync()).data ?? [],
    async () => (await Contacts.getContactsAsync({ fields: safeBulkFields })).data ?? [],
    async () => (await Contacts.getContactsAsync({ fields: lightBulkFields })).data ?? [],
    async () => (await Contacts.getContactsAsync({ pageSize: 10000, pageOffset: 0 })).data ?? [],
    async () => {
      const anyC = Contacts as unknown as {
        Contact?: { getAll?: () => Promise<Array<Record<string, unknown>>> };
      };
      if (typeof anyC.Contact?.getAll !== 'function') return [];
      const list = await anyC.Contact.getAll();
      if (!Array.isArray(list) || list.length === 0) return [];
      const mapped: Contacts.ExistingContact[] = [];
      for (const item of list.slice(0, 1500)) {
        try {
          const detailsFn = item.getDetails as
            | ((f?: unknown[]) => Promise<Record<string, unknown>>)
            | undefined;
          const det = typeof detailsFn === 'function' ? await detailsFn() : item;
          mapped.push(det as unknown as Contacts.ExistingContact);
        } catch {
          // Skip unreadable item
        }
      }
      return mapped;
    },
  ];

  let bestRows: Contacts.ExistingContact[] = [];
  let lastErr: string | null = null;
  for (const run of attempts) {
    try {
      const rows = await run();
      if (rows.length > bestRows.length) {
        bestRows = rows;
      }
      if (bestRows.length > 0) {
        syncDiag = { ...syncDiag, lastError: null };
        return bestRows;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  syncDiag = { ...syncDiag, lastError: lastErr };
  return bestRows;
}

export async function syncDeviceContactsCache(force = false): Promise<SyncedContactEntry[]> {
  if (contactsLoaded && !force && contactsByName.size > 0) {
    return allContactsList;
  }
  if (contactsSyncPromise && !force) {
    await contactsSyncPromise;
    return allContactsList;
  }
  if (force) {
    failedAvatarUris.clear();
  }

  contactsSyncPromise = (async () => {
    try {
      let perm = await Contacts.getPermissionsAsync();
      if (perm.status !== 'granted') {
        perm = await Contacts.requestPermissionsAsync();
      }
      syncDiag = { ...syncDiag, permissionStatus: String(perm.status) };
      if (perm.status !== 'granted') {
        return;
      }

      const data = await fetchAllContactsRobust();
      if (data.length === 0) {
        syncDiag = {
          ...syncDiag,
          totalContacts: 0,
          withPhotos: 0,
          withEmails: 0,
          withPhones: 0,
          lastSyncedAt: Date.now(),
        };
        return;
      }

      const nextByEmail = new Map<string, SyncedContactEntry>();
      const nextByPhone = new Map<string, SyncedContactEntry>();
      const nextByName = new Map<string, SyncedContactEntry>();
      const nextById = new Map<string, SyncedContactEntry>();
      const nextIndexed: Array<{ entry: SyncedContactEntry; tokens: string[] }> = [];
      let photoCount = 0;

      for (const c of data) {
        const baseEntry = mapRawContactToEntry(c);
        if (baseEntry.photoUris.length > 0) photoCount += 1;

        if (baseEntry.contactId) {
          const prevId = nextById.get(baseEntry.contactId);
          nextById.set(baseEntry.contactId, prevId ? mergeEntries(prevId, baseEntry) : baseEntry);
        }

        const normName = normalizeLookupName(baseEntry.name);
        if (normName.length >= 2) {
          const existing = nextByName.get(normName);
          const merged = existing ? mergeEntries(existing, baseEntry) : baseEntry;
          nextByName.set(normName, merged);
        }

        for (const ph of baseEntry.phones) {
          if (ph.digits.length >= 7) {
            const prevP = nextByPhone.get(ph.digits);
            nextByPhone.set(ph.digits, prevP ? mergeEntries(prevP, baseEntry) : baseEntry);
          }
        }

        for (const em of baseEntry.allEmails) {
          const entryForEmail: SyncedContactEntry = {
            ...baseEntry,
            name: baseEntry.name || em,
            email: em,
          };
          const prev = nextByEmail.get(em);
          nextByEmail.set(em, prev ? mergeEntries(prev, entryForEmail) : entryForEmail);
        }
      }

      for (const [normName, entry] of nextByName.entries()) {
        let enriched = entry;
        for (const ph of enriched.phones) {
          const byPh = ph.digits ? nextByPhone.get(ph.digits) : undefined;
          if (byPh) enriched = mergeEntries(enriched, byPh);
        }
        for (const em of enriched.allEmails) {
          const byEm = nextByEmail.get(em);
          if (byEm) enriched = mergeEntries(enriched, byEm);
        }
        nextByName.set(normName, enriched);
        if (enriched.contactId) nextById.set(enriched.contactId, enriched);
        const tokens = normName.split(' ').filter((t) => t.length >= 1);
        if (tokens.length > 0) {
          nextIndexed.push({ entry: enriched, tokens });
        }
      }

      for (const [em, entry] of nextByEmail.entries()) {
        let enriched = entry;
        const norm = normalizeLookupName(entry.name);
        const byName = norm ? nextByName.get(norm) : undefined;
        if (byName) enriched = mergeEntries(enriched, byName);
        for (const ph of enriched.phones) {
          const byPh = ph.digits ? nextByPhone.get(ph.digits) : undefined;
          if (byPh) enriched = mergeEntries(enriched, byPh);
        }
        nextByEmail.set(em, enriched);
      }

      const prevPhotoCount = syncDiag.withPhotos;
      contactsByEmail.clear();
      for (const [k, v] of nextByEmail.entries()) contactsByEmail.set(k, v);
      contactsByPhone.clear();
      for (const [k, v] of nextByPhone.entries()) contactsByPhone.set(k, v);
      contactsByName.clear();
      for (const [k, v] of nextByName.entries()) contactsByName.set(k, v);
      contactsById.clear();
      for (const [k, v] of nextById.entries()) contactsById.set(k, v);
      allIndexedContacts = nextIndexed;
      allContactsList = Array.from(nextByEmail.values());
      allDeviceContactsUnique = Array.from(nextByName.values());
      contactsLoaded = true;
      syncDiag = {
        permissionStatus: 'granted',
        totalContacts: data.length,
        withPhotos: photoCount,
        withEmails: nextByEmail.size,
        withPhones: nextByPhone.size,
        lastSyncedAt: Date.now(),
        lastError: null,
      };
      // Only notify if contacts actually have photos (or forced refresh) to avoid unnecessary re-renders!
      if (photoCount > 0 || photoCount !== prevPhotoCount || force) {
        notifyKeyedListeners('contacts');
      }
    } catch (err) {
      syncDiag = {
        ...syncDiag,
        lastError: err instanceof Error ? err.message : String(err),
      };
    }
  })().finally(() => {
    contactsSyncPromise = null;
  });

  await contactsSyncPromise;
  return allContactsList;
}

export function searchSyncedDeviceContacts(term: string, limit = 12): SyncedContactEntry[] {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  const starts: SyncedContactEntry[] = [];
  const contains: SyncedContactEntry[] = [];

  for (const item of allContactsList) {
    const nameL = item.name.toLowerCase();
    const emailL = item.email;
    if (nameL.startsWith(q) || emailL.startsWith(q)) {
      starts.push(item);
    } else if (nameL.includes(q) || emailL.includes(q)) {
      contains.push(item);
    }
    if (starts.length + contains.length >= limit * 2) break;
  }

  return [...starts, ...contains].slice(0, limit);
}

function isEmailConflictForContact(entry: SyncedContactEntry, cleanEmail: string): boolean {
  if (!cleanEmail || !cleanEmail.includes('@')) return false;
  if (entry.allEmails.length === 0) return false;
  // HARD GUARD: If the saved device contact ALREADY belongs to a different email address
  // (e.g. Sanjib Sir has `sanjib.k@shriramfinance.in`), NEVER auto-match it to `sanjib.m@shriramfinance.me`!
  return !entry.allEmails.includes(cleanEmail);
}

function fuzzyMatchContactByTokens(
  rawName: string,
  cleanEmail = ''
): SyncedContactEntry | null {
  const norm = normalizeLookupName(rawName);
  if (!norm || norm.length < 3) return null;

  const exact = contactsByName.get(norm);
  if (exact && !isEmailConflictForContact(exact, cleanEmail)) return exact;

  const senderTokens = norm.split(' ').filter((t) => t.length >= 2);
  if (senderTokens.length === 0) return null;

  // Require full multi-token match (first + surname) — NEVER match on first name alone if surnames conflict!
  if (senderTokens.length >= 2) {
    let bestNoPhoto: SyncedContactEntry | null = null;
    for (const item of allIndexedContacts) {
      if (isEmailConflictForContact(item.entry, cleanEmail)) continue;
      const contactTokens = item.tokens.filter(
        (t) => t.length >= 2 && !/^\d+$/.test(t) && !COLLEAGUE_HINT_TOKENS.has(t)
      );
      if (contactTokens.length < 2) continue;
      const fullMatch =
        senderTokens.every((st) => contactTokens.some((ct) => ct === st || ct.startsWith(st))) &&
        contactTokens.every((ct) => senderTokens.some((st) => st === ct || st.startsWith(ct)));
      if (fullMatch) {
        if (item.entry.photoUris.length > 0) return item.entry;
        if (!bestNoPhoto) bestNoPhoto = item.entry;
      }
    }
    if (bestNoPhoto) return bestNoPhoto;
  }

  // Only allow unique first-name match if sender has NO surname AND contact has NO conflicting email/surname
  const firstTok = senderTokens[0] ?? '';
  if (senderTokens.length === 1 && firstTok.length >= 4 && !GENERIC_FIRST_TOKENS.has(firstTok)) {
    const firstMatches = allIndexedContacts.filter(
      (item) =>
        item.tokens.includes(firstTok) && !isEmailConflictForContact(item.entry, cleanEmail)
    );
    if (firstMatches.length === 1 && firstMatches[0]) {
      return firstMatches[0].entry;
    }
  }

  return null;
}

export function lookupSyncedContact(
  email: string,
  nameHint?: string,
  phoneHints?: string[]
): SyncedContactEntry | null {
  const cleanEmail = (email || '').trim().toLowerCase();
  let matched: SyncedContactEntry | null = null;

  // Priority 0: Explicit manual Contact link by user (`linked_contacts_v2`)
  if (cleanEmail) {
    const linkedId = linkedContactIdByEmail.get(cleanEmail);
    if (linkedId) {
      const byId = contactsById.get(linkedId);
      if (byId) return byId;
    }
    // Priority 1: Exact Email match in Device Contacts!
    matched = contactsByEmail.get(cleanEmail) ?? null;
    if (matched) return matched;
  }

  // Priority 2: Exact Phone match (ONLY if the phone-matched contact doesn't belong to a DIFFERENT email!)
  if (phoneHints && phoneHints.length > 0) {
    for (const rawPh of phoneHints) {
      const key = normalizePhoneKey(rawPh);
      if (key.length >= 10) {
        const byPh = contactsByPhone.get(key);
        if (byPh && !isEmailConflictForContact(byPh, cleanEmail)) {
          matched = matched ? mergeEntries(matched, byPh) : byPh;
        }
      }
    }
  }

  // Priority 3: Strict Full-Name match (NEVER matches across conflicting emails or conflicting surnames!)
  if (!matched && nameHint && !isLikelyAutomatedOrBrandSender(cleanEmail, nameHint)) {
    const byName = fuzzyMatchContactByTokens(nameHint, cleanEmail);
    if (byName) {
      matched = byName;
    }
  }

  return matched;
}

function absorbLiveContactIntoCache(
  entry: SyncedContactEntry,
  emailToBind?: string,
  persistManualLink = false
): SyncedContactEntry {
  let merged = entry;
  if (entry.contactId) {
    const prevId = contactsById.get(entry.contactId);
    if (prevId) merged = mergeEntries(merged, prevId);
    contactsById.set(entry.contactId, merged);
  }
  const norm = normalizeLookupName(merged.name);
  if (norm.length >= 2) {
    const prevN = contactsByName.get(norm);
    if (prevN) merged = mergeEntries(merged, prevN);
    contactsByName.set(norm, merged);
  }
  for (const ph of merged.phones) {
    if (ph.digits.length >= 7) {
      const prevP = contactsByPhone.get(ph.digits);
      contactsByPhone.set(ph.digits, prevP ? mergeEntries(prevP, merged) : merged);
    }
  }
  if (emailToBind) {
    const clean = emailToBind.trim().toLowerCase();
    if (clean) {
      // ONLY persist to `linked_contacts_v2` on EXPLICIT manual user link!
      if (persistManualLink && merged.contactId) {
        contactsByEmail.set(clean, { ...merged, email: merged.email || clean });
        linkedContactIdByEmail.set(clean, merged.contactId);
        const obj: Record<string, string> = {};
        for (const [k, v] of linkedContactIdByEmail.entries()) obj[k] = v;
        void saveLinkedContactsDb(obj).catch(() => {});
      }
      if (merged.photoUris.length > 0 && merged.photoUris[0]) {
        rememberWinningAvatar(clean, merged.photoUris[0], 'contact');
      }
      notifyKeyedListeners(`email:${clean}`);
    }
  }
  return merged;
}

/**
 * Fetches 100% of fields (ALL phone numbers, ALL emails, birthday, address, note, AND full-res RawImage/Image!)
 * for a single Android contact ID via `Contacts.getContactByIdAsync`.
 */
async function hydrateFullContactById(contactId: string): Promise<SyncedContactEntry | null> {
  if (!contactId) return null;
  const fullFields: Contacts.Fields[] = [
    Contacts.Fields.Name,
    Contacts.Fields.FirstName,
    Contacts.Fields.LastName,
    Contacts.Fields.Emails,
    Contacts.Fields.PhoneNumbers,
    Contacts.Fields.Company,
    Contacts.Fields.JobTitle,
    Contacts.Fields.Birthday,
    Contacts.Fields.Addresses,
    Contacts.Fields.Note,
    Contacts.Fields.UrlAddresses,
    Contacts.Fields.InstantMessageAddresses,
    Contacts.Fields.Image,
    Contacts.Fields.RawImage,
  ];
  for (const fields of [fullFields, undefined]) {
    try {
      const raw = await Contacts.getContactByIdAsync(contactId, fields);
      if (raw) {
        return mapRawContactToEntry(raw);
      }
    } catch {
      // Try lighter fallback without fields
    }
  }
  return null;
}

/**
 * High-precision live Android Contacts resolver for Contact Card:
 * 1) Checks explicit manual link + exact email + exact phone + strict full-name match
 * 2) NEVER auto-matches a contact that belongs to a DIFFERENT email (`isEmailConflictForContact`)!
 * 3) Hydrates ALL phone numbers, birthday, org, and full-res `/display_photo` via `getContactByIdAsync`!
 */
export async function resolveContactLiveAsync(
  email: string,
  nameHint?: string,
  phoneHints?: string[]
): Promise<SyncedContactEntry | null> {
  const cleanEmail = (email || '').trim().toLowerCase();
  let matched = lookupSyncedContact(cleanEmail, nameHint, phoneHints);

  const linkedId = cleanEmail ? linkedContactIdByEmail.get(cleanEmail) : undefined;
  if (!matched && linkedId) {
    const byId = await hydrateFullContactById(linkedId);
    if (byId) {
      return absorbLiveContactIntoCache(byId, cleanEmail, false);
    }
  }

  // Only do live native name lookup if still unmatched AND strictly verify email/phone/surname!
  if (!matched && nameHint && !isLikelyAutomatedOrBrandSender(cleanEmail, nameHint)) {
    try {
      const perm = await Contacts.getPermissionsAsync();
      if (perm.status === 'granted') {
        const norm = normalizeLookupName(nameHint);
        const tokens = norm.split(' ').filter((t) => t.length >= 2);
        const firstTok = tokens[0] ?? '';
        const lastTok = tokens.length >= 2 ? tokens[tokens.length - 1] ?? '' : '';
        if (firstTok.length >= 3 && !GENERIC_FIRST_TOKENS.has(firstTok)) {
          const directRes = await Contacts.getContactsAsync({
            name: firstTok,
            fields: [
              Contacts.Fields.Name,
              Contacts.Fields.Emails,
              Contacts.Fields.PhoneNumbers,
              Contacts.Fields.Company,
              Contacts.Fields.JobTitle,
              Contacts.Fields.Birthday,
              Contacts.Fields.Addresses,
              Contacts.Fields.Note,
              Contacts.Fields.Image,
            ],
          });
          const phoneKeys = new Set(
            (phoneHints ?? []).map((p) => normalizePhoneKey(p)).filter((d) => d.length >= 10)
          );
          let best: SyncedContactEntry | null = null;
          let bestScore = -1;

          for (const rawC of directRes.data ?? []) {
            const entry = mapRawContactToEntry(rawC);
            // HARD CONFLICT GUARD: skip contacts saved under a DIFFERENT email!
            if (isEmailConflictForContact(entry, cleanEmail)) continue;

            let score = 0;
            if (cleanEmail && entry.allEmails.includes(cleanEmail)) score += 30;
            if (entry.phones.some((p) => phoneKeys.has(p.digits))) score += 25;
            const cTokens = normalizeLookupName(entry.name).split(' ').filter(Boolean);
            const otherTokens = cTokens.filter((t) => t !== firstTok);
            if (lastTok && otherTokens.some((t) => t === lastTok || t.startsWith(lastTok.slice(0, 3)))) {
              score += 14;
            }

            // Require EITHER exact email (30), exact phone (25), OR matching full surname (14)!
            if (score >= 14 && score > bestScore) {
              bestScore = score;
              best = entry;
            }
          }
          if (best) matched = best;
        }
      }
    } catch {
      // Non-fatal
    }
  }

  if (matched?.contactId) {
    const full = await hydrateFullContactById(matched.contactId);
    if (full) {
      matched = mergeEntries(full, matched);
    }
    return absorbLiveContactIntoCache(matched, cleanEmail, false);
  }

  return matched;
}

export async function linkEmailToDeviceContact(
  email: string,
  entry: SyncedContactEntry
): Promise<SyncedContactEntry> {
  const clean = (email || '').trim().toLowerCase();
  let full = entry;
  if (entry.contactId) {
    const hydrated = await hydrateFullContactById(entry.contactId);
    if (hydrated) full = mergeEntries(hydrated, entry);
  }
  return absorbLiveContactIntoCache(full, clean, true);
}

export function isEmailManuallyLinked(email: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  return Boolean(clean && linkedContactIdByEmail.has(clean));
}

export async function unlinkEmailFromDeviceContact(email: string): Promise<void> {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return;
  linkedContactIdByEmail.delete(clean);
  contactsByEmail.delete(clean);
  if (winnerByEmail.get(clean)?.kind === 'contact') {
    winnerByEmail.delete(clean);
    scheduleWinnerCachePersist();
  }
  const obj: Record<string, string> = {};
  for (const [k, v] of linkedContactIdByEmail.entries()) obj[k] = v;
  await saveLinkedContactsDb(obj).catch(() => {});
  notifyKeyedListeners(`email:${clean}`);
}

export async function searchAllDeviceContactsForLinking(
  query: string,
  limit = 30
): Promise<SyncedContactEntry[]> {
  if (!contactsLoaded || allDeviceContactsUnique.length === 0) {
    await syncDeviceContactsCache(true).catch(() => []);
  }
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');

  // Build deduplicated pool across BOTH named contacts AND email-only contacts!
  const poolMap = new Map<string, SyncedContactEntry>();
  for (const item of [...allDeviceContactsUnique, ...allContactsList]) {
    const key = item.contactId || `${item.name.toLowerCase()}::${item.email}`;
    const prev = poolMap.get(key);
    poolMap.set(key, prev ? mergeEntries(prev, item) : item);
  }
  const pool = Array.from(poolMap.values());

  if (!q) {
    return pool.slice(0, limit);
  }

  const exactEmail: SyncedContactEntry[] = [];
  const starts: SyncedContactEntry[] = [];
  const contains: SyncedContactEntry[] = [];

  for (const item of pool) {
    const nameL = item.name.toLowerCase();
    const isExactEmail = item.allEmails.some((e) => e === q) || item.email === q;
    const isPartialEmail = item.allEmails.some((e) => e.includes(q)) || item.email.includes(q);
    const isPhoneMatch = qDigits.length >= 3 && item.phones.some((p) => p.digits.includes(qDigits));

    if (isExactEmail) {
      exactEmail.push(item);
    } else if (nameL.startsWith(q) || (q.includes('@') && isPartialEmail)) {
      starts.push(item);
    } else if (nameL.includes(q) || isPartialEmail || isPhoneMatch) {
      contains.push(item);
    }
  }

  const localRes = [...exactEmail, ...starts, ...contains].slice(0, limit);
  if (localRes.length > 0 || q.length < 2) {
    return localRes;
  }

  // Native fallback search if user typed a name not yet in bulk cache
  if (!q.includes('@')) {
    try {
      const nativeRes = await Contacts.getContactsAsync({
        name: query.trim(),
        fields: [
          Contacts.Fields.Name,
          Contacts.Fields.Emails,
          Contacts.Fields.PhoneNumbers,
          Contacts.Fields.Company,
          Contacts.Fields.Image,
        ],
      });
      return (nativeRes.data ?? []).slice(0, limit).map(mapRawContactToEntry);
    } catch {
      return [];
    }
  }

  return [];
}

export function extractActualEmailDomain(email: string): string | null {
  const clean = (email || '').trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx < 0) return null;
  const host = clean.slice(atIdx + 1).replace(/[^a-z0-9.-]/g, '');
  return host && host.includes('.') ? host : null;
}

export function isLikelyAutomatedOrBrandSender(email: string, nameHint?: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  const aiHit =
    aiBrandIdentityByKey.get(makeAiIdentityCacheKey(clean, nameHint)) ??
    aiBrandIdentityByKey.get(`email:${clean}`);
  if (aiHit) return aiHit.isBrand;
  const local = clean.split('@')[0] ?? '';
  if (AUTOMATED_LOCAL_PARTS.test(local)) return true;
  if (nameHint && AUTOMATED_BRAND_WORDS.test(nameHint)) return true;
  const normName = normalizeLookupName(nameHint || '');
  const words = normName.split(' ').filter(Boolean);
  if (words.length === 1 && clean.includes('@')) {
    const host = clean.split('@')[1] ?? '';
    if (host && !PERSONAL_EMAIL_DOMAINS.has(host)) return true;
  }
  return false;
}

export function extractBrandDomain(email: string, nameHint?: string): string | null {
  const clean = (email || '').trim().toLowerCase();

  // 0) Instant Frame-0 hit from persisted AI Brand Identity cache!
  const aiHit =
    aiBrandIdentityByKey.get(makeAiIdentityCacheKey(clean, nameHint)) ??
    aiBrandIdentityByKey.get(`email:${clean}`);
  if (aiHit) {
    if (!aiHit.isBrand) return null;
    if (aiHit.officialDomain) {
      const stem = aiHit.officialDomain.split('.')[0] ?? '';
      return BRAND_LOGO_DOMAIN_ALIASES[stem] ?? aiHit.officialDomain;
    }
  }

  // 1) Check display name against verified brand aliases when sender is a known brand/automated entity
  //    (fixes "Axis Bank" sending from third-party/obscure marketing domains like `axisb.com` or `netcoresmartech.com`!)
  const isAutomated = isLikelyAutomatedOrBrandSender(clean, nameHint);
  if (nameHint && isAutomated) {
    const normNameCompact = normalizeLookupName(nameHint).replace(/\s+/g, '');
    const nameWords = normalizeLookupName(nameHint).split(' ').filter(Boolean);
    // Exact word/compact match first (longest alias wins so `axisbank` beats `axis`)
    const aliasEntries = Object.entries(BRAND_LOGO_DOMAIN_ALIASES).sort(
      (a, b) => b[0].length - a[0].length
    );
    for (const [key, dom] of aliasEntries) {
      if (key.length >= 4 && (normNameCompact.includes(key) || nameWords.includes(key))) {
        return dom;
      }
    }
  }

  // 2) Domain extraction + fuzzy brand token alias normalization
  const atIdx = clean.lastIndexOf('@');
  if (atIdx >= 0) {
    const host = clean.slice(atIdx + 1).replace(/[^a-z0-9.-]/g, '');
    if (host && host.includes('.')) {
      let parts = host.split('.').filter(Boolean);
      while (parts.length > 2 && MAIL_SUBDOMAIN_PREFIXES.has(parts[0] ?? '')) {
        parts = parts.slice(1);
      }
      if (parts.length >= 2) {
        const lastTwo = parts.slice(-2).join('.');
        const isMultiPartTld = MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3;
        const root = isMultiPartTld ? parts.slice(-3).join('.') : lastTwo;
        const nonTldParts = parts.slice(0, parts.length - (isMultiPartTld ? 2 : 1));
        if (
          !PERSONAL_EMAIL_DOMAINS.has(host) &&
          !PERSONAL_EMAIL_DOMAINS.has(root) &&
          !MAIL_RELAY_DOMAINS.has(host) &&
          !MAIL_RELAY_DOMAINS.has(root)
        ) {
          for (const token of nonTldParts) {
            const exact = BRAND_LOGO_DOMAIN_ALIASES[token];
            if (exact) return exact;
          }
          const joinedTokens = nonTldParts.join('');
          const aliasEntries = Object.entries(BRAND_LOGO_DOMAIN_ALIASES).sort(
            (a, b) => b[0].length - a[0].length
          );
          for (const [key, dom] of aliasEntries) {
            if (key.length >= 5 && joinedTokens.includes(key)) {
              return dom;
            }
          }
          return root;
        }
      }
    }
  }
  return null;
}

export function extractBrandLookupKey(email: string, nameHint?: string): string | null {
  const dom = extractBrandDomain(email, nameHint);
  if (dom) return dom;

  if (nameHint && isLikelyAutomatedOrBrandSender(email, nameHint)) {
    const cleanName = normalizeLookupName(nameHint);
    const words = cleanName.split(' ').filter((w) => w.length >= 2);
    if (words.length >= 1 && words.length <= 3) {
      return `brand:${words.join('-')}`;
    }
  }
  return null;
}

export function buildAvatarCandidates(
  email: string,
  nameHint?: string,
  phoneHints?: string[]
): AvatarCandidate[] {
  const out: AvatarCandidate[] = [];
  const pushUnique = (uri: string | null | undefined, kind: AvatarCandidate['kind']) => {
    if (!uri || failedAvatarUris.has(uri)) return;
    // Automatically prefer permanent local `file://` disk copy if downloaded!
    const localFile = uri.startsWith('http') ? diskUriByRemoteUrl.get(uri) : undefined;
    if (localFile && !failedAvatarUris.has(localFile) && !out.some((c) => c.uri === localFile)) {
      out.push({ uri: localFile, kind });
    }
    if (!out.some((c) => c.uri === uri)) {
      out.push({ uri, kind });
    }
  };

  const cleanEmail = (email || '').trim().toLowerCase();

  // Tier 0: User-assigned local photo (persisted in SQLite)
  const customUri = customAvatarsByEmail.get(cleanEmail);
  if (customUri) {
    pushUnique(customUri, 'custom');
  }

  // Tier 1: Device Contacts Photos (Google Contacts + Phone Contacts — ALWAYS beats brand logos!)
  const contact = lookupSyncedContact(cleanEmail, nameHint, phoneHints);
  if (contact && contact.photoUris.length > 0) {
    for (const uri of contact.photoUris) {
      pushUnique(uri, 'contact');
    }
  }

  const isAutomated = isLikelyAutomatedOrBrandSender(cleanEmail, nameHint);

  // Tier 1.5: Persisted Winning Avatar from previous run (ZERO flicker on Frame 0!)
  const brandKey = extractBrandLookupKey(cleanEmail, nameHint);
  const storeUrl = brandKey ? storeIconByKey.get(brandKey) : undefined;
  const savedWin = winnerByEmail.get(cleanEmail);
  if (savedWin && !failedAvatarUris.has(savedWin.uri)) {
    // NEVER resurrect a stale cached 'contact' photo when no verified device contact matched!
    const staleGhostContact = contactsLoaded && savedWin.kind === 'contact' && !contact;
    const staleBrandOnHuman = !isAutomated && (savedWin.kind === 'brand_app' || savedWin.kind === 'brand_web');
    const upgradedToPlayStore = Boolean(storeUrl && savedWin.kind === 'brand_web');
    const wrongBrandApp = Boolean(storeUrl && savedWin.kind === 'brand_app' && savedWin.uri !== storeUrl && savedWin.uri !== diskUriByRemoteUrl.get(storeUrl));
    if (!staleGhostContact && !staleBrandOnHuman && !upgradedToPlayStore && !wrongBrandApp) {
      pushUnique(savedWin.uri, savedWin.kind);
    }
  }

  // Tier 2: Human Profile Photos (Gravatar 640px -> Unavatar email -> Libravatar)
  if (!isAutomated && cleanEmail.includes('@')) {
    const cachedHash = gravatarHashCache.get(cleanEmail);
    if (cachedHash) {
      pushUnique(`https://www.gravatar.com/avatar/${cachedHash}?s=640&d=404`, 'profile');
    }
    pushUnique(`https://unavatar.io/${encodeURIComponent(cleanEmail)}?fallback=false`, 'profile');
    if (cachedHash) {
      pushUnique(`https://seccdn.libravatar.org/avatar/${cachedHash}?s=512&d=404`, 'profile');
    }
  }

  // Tier 3: Official App Store / Play Store HD Logo ONLY for automated/brand senders (human colleagues get clean Apple Mail initials!)
  if (isAutomated && brandKey) {
    if (storeUrl) {
      pushUnique(storeUrl, 'brand_app');
    }
    if (!brandKey.startsWith('brand:')) {
      pushUnique(`https://unavatar.io/${encodeURIComponent(brandKey)}?fallback=false`, 'brand_web');
      pushUnique(`https://icon.horse/icon/${encodeURIComponent(brandKey)}`, 'brand_web');
      pushUnique(
        `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://www.${brandKey}`)}&size=256`,
        'brand_web'
      );
      pushUnique(
        `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${brandKey}`)}&size=256`,
        'brand_web'
      );
      pushUnique(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(brandKey)}&sz=256`, 'brand_web');
    }
  }

  return out;
}


