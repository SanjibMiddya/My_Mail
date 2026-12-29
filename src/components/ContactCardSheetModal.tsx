import { isSafeExternalUrl } from '../utils/htmlSanitizer';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SfMailIcon } from './SfMailIcons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Extrapolation, FadeIn, FadeOut, LinearTransition, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { getSenderMailStats, type SenderMailStats } from '../db/database';
import {
  buildAvatarCandidates,
  extractActualEmailDomain,
  formatWhatsAppNumber,
  getContactsSyncDiagnostics,
  getCustomSenderAvatar,
  getGravatarUrlForEmail,
  isEmailManuallyLinked,
  linkEmailToDeviceContact,
  lookupSyncedContact,
  markAvatarUriFailed,
  normalizePhoneKey,
  resolveBrandIconAsync,
  resolveContactLiveAsync,
  searchAllDeviceContactsForLinking,
  setCustomSenderAvatar,
  syncDeviceContactsCache,
  unlinkEmailFromDeviceContact,
  type AvatarCandidate,
  type SyncedContactEntry,
} from '../services/contactAvatarService';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { formatSenderDisplayName } from '../utils/mailTextFormat';
import { AppleGlassCapsule, AppleGlassCircleButton } from './AppleMailGlass';
import { IosCardSheet } from './IosCardSheet';
import { MailAttachmentPickerSheet } from './MailAttachmentPickerSheet';
import { ProgressiveEdgeScrim } from './ProgressiveEdgeScrim';
import { hashAvatarColor, initialsOf } from './SenderAvatar';

export interface ContactCardTarget {
  name: string;
  email: string;
}

interface Props {
  visible: boolean;
  contact: ContactCardTarget | null;
  theme: MailThemeTokens;
  isVip: boolean;
  onComposeTo: (email: string) => void;
  onSearchSender?: (email: string) => void;
  onToggleVip?: (email: string, name: string) => void;
  onBlockSender?: (email: string) => void;
  onClose: () => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const POSTER_HEIGHT = 420;
const CONTACT_GLASS_GROUP = 'mail_contact_card';
const CONTACT_LINK_GLASS_GROUP = 'mail_contact_link';

// Single CONSTANT bokeh radius (`16`) with 8 ultra-gentle alpha steps strictly inside the bottom 160px
// underneath the pure 16-stop `sheetBg` cosine gradient -> ZERO concentric ghost outlines or stepped layers!
const PROGRESSIVE_BLUR_BANDS = [
  { height: 160, blur: 16, opacity: 0.025 },
  { height: 142, blur: 16, opacity: 0.035 },
  { height: 124, blur: 16, opacity: 0.050 },
  { height: 106, blur: 16, opacity: 0.070 },
  { height: 88, blur: 16, opacity: 0.095 },
  { height: 70, blur: 16, opacity: 0.130 },
  { height: 52, blur: 16, opacity: 0.175 },
  { height: 34, blur: 16, opacity: 0.230 },
] as const;

const ContactCardSheetModalInner: React.FC<Props> = ({
  visible,
  contact,
  theme,
  isVip,
  onComposeTo,
  onSearchSender,
  onToggleVip,
  onBlockSender,
  onClose,
}) => {
  const [deviceInfo, setDeviceInfo] = useState<SyncedContactEntry | null>(null);
  const [mailStats, setMailStats] = useState<SenderMailStats | null>(null);
  const [gravatarUri, setGravatarUri] = useState<string | null>(null);
  const [customTick, setCustomTick] = useState(0);
  const [posterIdx, setPosterIdx] = useState(0);
  const [copiedBanner, setCopiedBanner] = useState(false);
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [linkQuery, setLinkQuery] = useState('');
  const [linkResults, setLinkResults] = useState<SyncedContactEntry[]>([]);
  const [glassLiveTrack, setGlassLiveTrack] = useState(false);
  const [posterIsLowRes, setPosterIsLowRes] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const lastContactRef = React.useRef<ContactCardTarget | null>(contact);
  if (contact) {
    lastContactRef.current = contact;
  }
  const activeContact = contact ?? lastContactRef.current;
  const posterScrollY = useSharedValue(0);
  const onPosterScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      posterScrollY.value = ev.contentOffset.y;
    },
  });
  const topScrimAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(posterScrollY.value, [8, 56], [0, 1], Extrapolation.CLAMP),
  }));

  const isDark = theme.mode === 'dark';
  const email = (activeContact?.email ?? '').trim().toLowerCase();
  const formattedFallbackName = activeContact
    ? formatSenderDisplayName(activeContact.name, activeContact.email)
    : 'Contact';
  const displayName = (deviceInfo?.name || formattedFallbackName || email || 'Contact').trim();

  useEffect(() => {
    if (!visible || !contact) return;
    let active = true;
    setCopiedBanner(false);
    setShowPhotoPicker(false);
    setShowLinkPicker(false);
    setPosterIdx(0);
    setPosterIsLowRes(false);
    setPosterLoaded(false);
    posterScrollY.value = 0;
    setGlassLiveTrack(true);
    const settleTimer = setTimeout(() => setGlassLiveTrack(false), 380);
    setMailStats(null);

    const initialHit = lookupSyncedContact(contact.email, contact.name);
    setDeviceInfo(initialHit);

    void (async () => {
      const [statsRes] = await Promise.all([
        contact.email ? getSenderMailStats(contact.email).catch(() => null) : Promise.resolve(null),
        syncDeviceContactsCache(false).catch(() => []),
        contact.email
          ? getGravatarUrlForEmail(contact.email).then((u) => {
              if (active) setGravatarUri(u);
            })
          : Promise.resolve(),
        contact.email
          ? resolveBrandIconAsync(contact.email, contact.name).then((found) => {
              if (active && found) setCustomTick((t) => t + 1);
            })
          : Promise.resolve(),
      ]);
      if (!active) return;
      if (statsRes) setMailStats(statsRes);

      // Live native Android ContactsProvider query + `getContactByIdAsync` full hydration!
      const liveResolved = await resolveContactLiveAsync(
        contact.email,
        contact.name,
        statsRes?.extractedPhones
      ).catch(() => null);
      if (!active) return;
      if (liveResolved) {
        setDeviceInfo(liveResolved);
        setCustomTick((t) => t + 1);
      }
    })();

    return () => {
      active = false;
      clearTimeout(settleTimer);
    };
  }, [visible, contact?.email, contact?.name]);

  // Search Android Contacts live inside the Link Contact sheet
  useEffect(() => {
    if (!showLinkPicker) return;
    let active = true;
    void searchAllDeviceContactsForLinking(linkQuery, 30).then((rows) => {
      if (active) setLinkResults(rows);
    });
    return () => {
      active = false;
    };
  }, [showLinkPicker, linkQuery]);

  const posterCandidates: AvatarCandidate[] = useMemo(() => {
    if (!activeContact) return [];
    const base = buildAvatarCandidates(email, displayName, mailStats?.extractedPhones);
    const out: AvatarCandidate[] = [...base];
    // Prepend live-resolved device contact photos at highest priority (after custom photo!)
    if (deviceInfo && deviceInfo.photoUris.length > 0) {
      const insertAt = out[0]?.kind === 'custom' ? 1 : 0;
      const toAdd: AvatarCandidate[] = [];
      for (const uri of deviceInfo.photoUris) {
        if (uri && !out.some((c) => c.uri === uri)) {
          toAdd.push({ uri, kind: 'contact' });
        }
      }
      if (toAdd.length > 0) {
        out.splice(insertAt, 0, ...toAdd);
      }
    }
    if (gravatarUri && !out.some((c) => c.uri === gravatarUri)) {
      const firstBrand = out.findIndex(
        (c) => c.kind === 'brand_app' || c.kind === 'brand_web'
      );
      if (firstBrand >= 0) {
        out.splice(firstBrand, 0, { uri: gravatarUri, kind: 'profile' });
      } else {
        out.push({ uri: gravatarUri, kind: 'profile' });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeContact, email, displayName, deviceInfo, mailStats?.extractedPhones, gravatarUri, customTick]);

  useEffect(() => {
    setPosterIdx(0);
    setPosterIsLowRes(false);
    setPosterLoaded(false);
  }, [email, deviceInfo?.photoUri, customTick]);

  // Merge ALL Device Contact phone numbers + email-signature phone numbers cleanly (BEFORE any early return!)
  const mergedPhones = useMemo(() => {
    const out: Array<{ label: string; number: string; digits: string }> = [];
    const seen = new Set<string>();
    for (const p of deviceInfo?.phones ?? []) {
      const d = p.digits || normalizePhoneKey(p.number);
      if (d && !seen.has(d)) {
        seen.add(d);
        out.push({ label: p.label || 'mobile', number: p.number, digits: d });
      }
    }
    // Only fall back to email-signature phone extraction when NO saved Device Contact phone exists!
    if (out.length === 0) {
      for (const raw of mailStats?.extractedPhones ?? []) {
        const d = normalizePhoneKey(raw);
        if (d && !seen.has(d)) {
          seen.add(d);
          out.push({ label: 'from email', number: raw, digits: d });
        }
      }
    }
    return out;
  }, [deviceInfo?.phones, mailStats?.extractedPhones]);

  if (!activeContact) {
    return null;
  }

  const activePoster = posterCandidates[posterIdx] ?? null;
  const posterAccent = hashAvatarColor(email || displayName);
  const sheetBg = theme.sheetGrouped;
  const contactsDiag = getContactsSyncDiagnostics();
  const hasCustomPhoto = Boolean(getCustomSenderAvatar(email));

  const actualDomain = extractActualEmailDomain(email);
  const subtitleText =
    [deviceInfo?.jobTitle, deviceInfo?.company].filter(Boolean).join(' · ') ||
    actualDomain ||
    email;

  const primaryPhone = mergedPhones[0]?.number ?? null;
  const allEmails = Array.from(
    new Set([email, ...(deviceInfo?.allEmails ?? [])].filter(Boolean))
  );

  // Adaptive ink for top Liquid Glass controls (100% legible in BOTH Light Mode & Dark Mode!)
  const posterControlInk = theme.textPrimary;

  const handleCopy = (val: string) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void Clipboard.setStringAsync(val);
    setCopiedBanner(true);
    setTimeout(() => setCopiedBanner(false), 1800);
  };

  const handleCall = (num: string) => {
    void Haptics.selectionAsync();
    const cleaned = num.replace(/[^\d+]/g, '');
    if (cleaned) {
      void Linking.openURL(`tel:${cleaned}`).catch(() => {});
    }
  };

  const handleWhatsApp = (num: string) => {
    void Haptics.selectionAsync();
    const waDigits = formatWhatsAppNumber(num);
    if (waDigits.length >= 10) {
      void Linking.openURL(`https://wa.me/${waDigits}`).catch(() => {});
    }
  };

  const handleOpenMap = (addr: string) => {
    void Haptics.selectionAsync();
    void Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(addr)}`).catch(() => {});
  };

  const handleOpenUrl = (rawUrl: string) => {
    void Haptics.selectionAsync();
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    if (isSafeExternalUrl(url, { allowHttp: true, allowMailtoTel: true, blockPrivateIps: true })) {
      void Linking.openURL(url).catch(() => {});
    }
  };

  const isBrandApp = activePoster?.kind === 'brand_app';
  const isBrandWeb = activePoster?.kind === 'brand_web';
  const isBrandPoster = isBrandApp || isBrandWeb;
  const hasPhotoPoster = Boolean(activePoster && !isBrandPoster);
  const uriLooksLowRes = Boolean(
    activePoster?.uri && activePoster.uri.toLowerCase().endsWith('/photo')
  );
  const effectiveLowRes = posterIsLowRes || uriLooksLowRes;


  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={sheetBg}
      topOffsetExtra={34}
      showGrabber={false}
      onDismiss={onClose}
    >
      <View style={[styles.root, { backgroundColor: sheetBg }]}>
        <LiquidGlassBackdrop
          groupId={CONTACT_GLASS_GROUP}
          style={[styles.root, { backgroundColor: sheetBg }]}
        >
          <Animated.ScrollView
            overScrollMode="never"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onPosterScroll}
            onScrollBeginDrag={() => setGlassLiveTrack(true)}
            onMomentumScrollEnd={() => setGlassLiveTrack(false)}
            onScrollEndDrag={() => setTimeout(() => setGlassLiveTrack(false), 260)}
            contentContainerStyle={styles.scrollBody}
          >
            {/* FULL-BLEED iOS 18/26 CONTACT POSTER WITH SEAMLESS 16-STEP OPTICAL BLUR + TONAL COLOR GRADING */}
            <View style={[styles.posterHero, { height: POSTER_HEIGHT }]}>
              {hasPhotoPoster && activePoster ? (
                <>
                  {effectiveLowRes ? (
                    <>
                      {/* Crisp Circular Avatar Mode for low-res 96px Android contact thumbnails (ZERO stretch flash!) */}
                      <LinearGradient
                        colors={
                          isDark
                            ? [hexToRgba(posterAccent, 0.48), hexToRgba(posterAccent, 0.20), sheetBg]
                            : [hexToRgba(posterAccent, 0.30), hexToRgba(posterAccent, 0.12), sheetBg]
                        }
                        locations={[0, 0.50, 1]}
                        style={StyleSheet.absoluteFill}
                      />
                      <ExpoImage
                        source={{ uri: activePoster.uri }}
                        cachePolicy="memory-disk"
                        contentFit="cover"
                        blurRadius={28}
                        style={[StyleSheet.absoluteFill, { opacity: isDark ? 0.34 : 0.22 }]}
                      />
                      <View style={styles.brandCenterWrap}>
                        <View style={[styles.lowResAvatarRing, { backgroundColor: posterAccent }]}>
                          <Text
                            style={{
                              position: 'absolute',
                              color: '#FFFFFF',
                              fontSize: 44,
                              fontWeight: '700',
                              fontFamily: SF_FONT.displayBold,
                            }}
                          >
                            {initialsOf(displayName)}
                          </Text>
                          <ExpoImage
                            source={{ uri: activePoster.uri }}
                            cachePolicy="memory-disk"
                            contentFit="cover"
                            onError={() => {
                              markAvatarUriFailed(activePoster.uri);
                              setPosterIsLowRes(false);
                              setPosterLoaded(false);
                              setPosterIdx((i) => i + 1);
                            }}
                            style={{ width: 124, height: 124, borderRadius: 62 }}
                          />
                        </View>
                      </View>
                    </>
                  ) : (
                    <>
                      {/* Instant Frame-0 Color + Initials Backdrop underneath (ZERO blank black flash while decoding!) */}
                      {!posterLoaded && (
                        <>
                          <LinearGradient
                            colors={
                              isDark
                                ? [hexToRgba(posterAccent, 0.72), hexToRgba(posterAccent, 0.34), sheetBg]
                                : [hexToRgba(posterAccent, 0.48), hexToRgba(posterAccent, 0.20), sheetBg]
                            }
                            locations={[0, 0.56, 1]}
                            style={StyleSheet.absoluteFill}
                          />
                          <View style={styles.monogramCenter}>
                            <Text style={[styles.monogramText, { fontFamily: SF_FONT.displayBold }]}>
                              {initialsOf(displayName)}
                            </Text>
                          </View>
                        </>
                      )}
                      {/* Base Razor-Sharp HD Portrait (hidden until verified >180px -> ZERO blurry stretch jump!) */}
                      <ExpoImage
                        source={{ uri: activePoster.uri }}
                        cachePolicy="memory-disk"
                        contentFit="cover"
                        contentPosition="top"
                        onLoad={(ev) => {
                          const w = ev.source?.width ?? 0;
                          const h = ev.source?.height ?? 0;
                          if (w > 0 && h > 0 && Math.max(w, h) <= 180) {
                            setPosterIsLowRes(true);
                            return;
                          }
                          setPosterLoaded(true);
                          setGlassLiveTrack(true);
                          setTimeout(() => setGlassLiveTrack(false), 350);
                        }}
                        onError={() => {
                          markAvatarUriFailed(activePoster.uri);
                          setPosterLoaded(false);
                          setPosterIdx((i) => i + 1);
                        }}
                        style={[StyleSheet.absoluteFill, { opacity: posterLoaded ? 1 : 0 }]}
                      />

                      {/* Gentle Constant-Radius Bokeh Fade strictly inside bottom 160px */}
                      {posterLoaded &&
                        PROGRESSIVE_BLUR_BANDS.map((band) => (
                          <View
                            key={band.height}
                            pointerEvents="none"
                            style={[styles.blurBandWrap, { height: band.height }]}
                          >
                            <ExpoImage
                              source={{ uri: activePoster.uri }}
                              cachePolicy="memory-disk"
                              contentFit="cover"
                              contentPosition="top"
                              blurRadius={band.blur}
                              style={[styles.blurBandImg, { height: POSTER_HEIGHT, opacity: band.opacity }]}
                            />
                          </View>
                        ))}
                    </>
                  )}

                  {/* Pure Single-Tone 16-Stop Cosine S-Curve Melt (ZERO dark stripe, ZERO banding!) */}
                  <LinearGradient
                    pointerEvents="none"
                    colors={[
                      hexToRgba(sheetBg, 0.000),
                      hexToRgba(sheetBg, 0.006),
                      hexToRgba(sheetBg, 0.018),
                      hexToRgba(sheetBg, 0.040),
                      hexToRgba(sheetBg, 0.075),
                      hexToRgba(sheetBg, 0.125),
                      hexToRgba(sheetBg, 0.195),
                      hexToRgba(sheetBg, 0.285),
                      hexToRgba(sheetBg, 0.390),
                      hexToRgba(sheetBg, 0.505),
                      hexToRgba(sheetBg, 0.625),
                      hexToRgba(sheetBg, 0.740),
                      hexToRgba(sheetBg, 0.840),
                      hexToRgba(sheetBg, 0.920),
                      hexToRgba(sheetBg, 0.975),
                      sheetBg,
                    ]}
                    locations={[
                      0.00, 0.07, 0.14, 0.21, 0.28, 0.35, 0.42, 0.49,
                      0.56, 0.63, 0.70, 0.77, 0.84, 0.90, 0.96, 1.00,
                    ]}
                    style={styles.bottomBlendGrad}
                  />
                </>
              ) : isBrandPoster && activePoster ? (
                <>
                  <LinearGradient
                    colors={
                      isDark
                        ? [
                            hexToRgba(posterAccent, 0.44),
                            hexToRgba(posterAccent, 0.26),
                            hexToRgba(posterAccent, 0.10),
                            sheetBg,
                          ]
                        : [
                            hexToRgba(posterAccent, 0.28),
                            hexToRgba(posterAccent, 0.15),
                            hexToRgba(posterAccent, 0.05),
                            sheetBg,
                          ]
                    }
                    locations={[0, 0.36, 0.70, 1]}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <ExpoImage
                    source={{ uri: activePoster.uri }}
                    cachePolicy="memory-disk"
                    contentFit="cover"
                    blurRadius={32}
                    style={[StyleSheet.absoluteFill, { opacity: isDark ? 0.32 : 0.18 }]}
                  />
                  <View style={styles.brandCenterWrap}>
                    <View
                      style={[
                        styles.brandHeroBadge,
                        {
                          backgroundColor: isBrandWeb ? '#FFFFFF' : 'transparent',
                        },
                      ]}
                    >
                      <ExpoImage
                        source={{ uri: activePoster.uri }}
                        cachePolicy="memory-disk"
                        contentFit={isBrandWeb ? 'contain' : 'cover'}
                        onError={() => {
                          markAvatarUriFailed(activePoster.uri);
                          setPosterIdx((i) => i + 1);
                        }}
                        style={
                          isBrandWeb
                            ? { width: 88, height: 88, borderRadius: 16 }
                            : { width: 108, height: 108, borderRadius: 26 }
                        }
                      />
                    </View>
                  </View>
                  <LinearGradient
                    pointerEvents="none"
                    colors={[
                      hexToRgba(sheetBg, 0.00),
                      hexToRgba(sheetBg, 0.18),
                      hexToRgba(sheetBg, 0.56),
                      hexToRgba(sheetBg, 0.88),
                      sheetBg,
                    ]}
                    locations={[0, 0.35, 0.65, 0.86, 1]}
                    style={styles.bottomBlendGrad}
                  />
                </>
              ) : (
                <>
                  <LinearGradient
                    colors={
                      isDark
                        ? [
                            hexToRgba(posterAccent, 0.92),
                            hexToRgba(posterAccent, 0.78),
                            hexToRgba(posterAccent, 0.58),
                            hexToRgba(posterAccent, 0.36),
                            hexToRgba(posterAccent, 0.18),
                            hexToRgba(posterAccent, 0.06),
                            sheetBg,
                          ]
                        : [
                            hexToRgba(posterAccent, 0.72),
                            hexToRgba(posterAccent, 0.56),
                            hexToRgba(posterAccent, 0.38),
                            hexToRgba(posterAccent, 0.22),
                            hexToRgba(posterAccent, 0.10),
                            hexToRgba(posterAccent, 0.03),
                            sheetBg,
                          ]
                    }
                    locations={[0, 0.18, 0.38, 0.58, 0.76, 0.90, 1]}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.monogramCenter}>
                    <Text style={[styles.monogramText, { fontFamily: SF_FONT.displayBold }]}>
                      {initialsOf(displayName)}
                    </Text>
                  </View>
                </>
              )}

              {/* Contact Name & Actual Domain / Organization seamlessly above Quick Actions */}
              <View style={styles.posterTextBlock}>
                <Text
                  numberOfLines={2}
                  style={[
                    styles.heroName,
                    {
                      color: theme.textPrimary,
                      fontFamily: SF_FONT.displayBold,
                      textShadowColor: isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(255, 255, 255, 0.65)',
                    },
                  ]}
                >
                  {displayName}
                </Text>
                {subtitleText ? (
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.heroSub,
                      { color: theme.textSecondary, fontFamily: SF_FONT.medium },
                    ]}
                  >
                    {subtitleText}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* SHEET BODY CARDS */}
            <View style={styles.bodyPad}>
              {/* Quick Action Tiles (Mail, Call, WhatsApp, All Mail, VIP) */}
              <View style={styles.quickRow}>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onClose();
                    onComposeTo(email);
                  }}
                  style={({ pressed }) => [
                    styles.quickTile,
                    { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                  ]}
                >
                  <SfMailIcon name="mail" size={21} color={theme.accentBlue} />
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.quickLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                    Mail
                  </Text>
                </Pressable>

                <Pressable
                  disabled={!primaryPhone}
                  onPress={() => {
                    if (primaryPhone) handleCall(primaryPhone);
                  }}
                  style={({ pressed }) => [
                    styles.quickTile,
                    {
                      backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard,
                      opacity: primaryPhone ? 1 : 0.4,
                    },
                  ]}
                >
                  <SfMailIcon name="call" size={21} color={theme.accentBlue} />
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.quickLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                    Call
                  </Text>
                </Pressable>

                <Pressable
                  disabled={!primaryPhone}
                  onPress={() => {
                    if (primaryPhone) handleWhatsApp(primaryPhone);
                  }}
                  style={({ pressed }) => [
                    styles.quickTile,
                    {
                      backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard,
                      opacity: primaryPhone ? 1 : 0.4,
                    },
                  ]}
                >
                  <SfMailIcon name="logo-whatsapp" size={21} color="#25D366" />
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.quickLabel, { color: '#25D366', fontFamily: SF_FONT.semibold }]}>
                    WhatsApp
                  </Text>
                </Pressable>

                {onSearchSender && (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onSearchSender(email);
                    }}
                    style={({ pressed }) => [
                      styles.quickTile,
                      { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                    ]}
                  >
                    <SfMailIcon name="search" size={21} color={theme.accentBlue} />
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.quickLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                      All Mail
                    </Text>
                  </Pressable>
                )}

                {onToggleVip && (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onToggleVip(email, displayName);
                    }}
                    style={({ pressed }) => [
                      styles.quickTile,
                      { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                    ]}
                  >
                    <SfMailIcon
                      name={isVip ? 'star' : 'star-outline'}
                      size={21}
                      color={isVip ? '#FFCC00' : theme.accentBlue}
                    />
                    <Text
                      style={[
                        styles.quickLabel,
                        { color: isVip ? '#FFCC00' : theme.accentBlue, fontFamily: SF_FONT.semibold },
                      ]}
                    >
                      VIP
                    </Text>
                  </Pressable>
                )}
              </View>

              {copiedBanner && (
                <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} layout={LinearTransition.springify().damping(24).stiffness(300)} style={[styles.copiedPill, { backgroundColor: 'rgba(48,209,88,0.16)' }]}>
                  <SfMailIcon name="checkmark-circle" size={16} color={theme.successGreen} />
                  <Text style={{ color: theme.successGreen, fontSize: 13, fontFamily: SF_FONT.semibold }}>
                    Copied to clipboard
                  </Text>
                </Animated.View>
              )}

              {contactsDiag.permissionStatus !== 'granted' && (
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    void syncDeviceContactsCache(true).then(() =>
                      resolveContactLiveAsync(email, activeContact.name, mailStats?.extractedPhones)
                    ).then((hit) => {
                      if (hit) {
                        setDeviceInfo(hit);
                        setCustomTick((t) => t + 1);
                      }
                    });
                  }}
                  style={[styles.card, { backgroundColor: theme.sheetCard }]}
                >
                  <View style={styles.infoRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldTag, { color: theme.flagOrange }]}>
                        contacts access needed
                      </Text>
                      <Text style={[styles.fieldVal, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                        Allow Contacts Sync for Photos & Details
                      </Text>
                    </View>
                    <SfMailIcon name="sync-outline" size={19} color={theme.accentBlue} />
                  </View>
                </Pressable>
              )}

              {/* Phone Numbers + Direct WhatsApp Rows */}
              {mergedPhones.length > 0 && (
                <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                  {mergedPhones.map((ph, idx) => (
                    <View key={`${ph.digits}_${idx}`}>
                      <Pressable
                        onPress={() => handleCall(ph.number)}
                        onLongPress={() => handleCopy(ph.number)}
                        style={({ pressed }) => [
                          styles.infoRow,
                          pressed && { backgroundColor: theme.sheetCardPressed },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>
                            {ph.label}
                          </Text>
                          <Text
                            style={[styles.fieldVal, { color: theme.accentBlue, fontFamily: SF_FONT.regular }]}
                          >
                            {ph.number}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                          <Pressable onPress={() => handleWhatsApp(ph.number)} hitSlop={8}>
                            <SfMailIcon name="logo-whatsapp" size={20} color="#25D366" />
                          </Pressable>
                          <Pressable onPress={() => handleCall(ph.number)} hitSlop={8}>
                            <SfMailIcon name="call-outline" size={20} color={theme.accentBlue} />
                          </Pressable>
                        </View>
                      </Pressable>
                      {idx < mergedPhones.length - 1 && (
                        <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      )}
                    </View>
                  ))}
                </View>
              )}

              {/* All Email Addresses */}
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                {allEmails.map((em, idx) => (
                  <View key={em}>
                    <Pressable
                      onPress={() => handleCopy(em)}
                      style={({ pressed }) => [
                        styles.infoRow,
                        pressed && { backgroundColor: theme.sheetCardPressed },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>
                          {idx === 0 ? 'email' : 'other email'}
                        </Text>
                        <Text
                          selectable
                          style={[styles.fieldVal, { color: theme.accentBlue, fontFamily: SF_FONT.regular }]}
                        >
                          {em}
                        </Text>
                      </View>
                      <SfMailIcon name="copy-outline" size={18} color={theme.textTertiary} />
                    </Pressable>
                    {idx < allEmails.length - 1 && (
                      <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                    )}
                  </View>
                ))}
              </View>

              {/* Birthday, Organization, Address, Websites, IM & Notes from Device Contacts */}
              {deviceInfo &&
              (deviceInfo.birthday ||
                deviceInfo.company ||
                deviceInfo.jobTitle ||
                deviceInfo.addresses.length > 0 ||
                deviceInfo.websites.length > 0 ||
                deviceInfo.instantMessages.length > 0 ||
                deviceInfo.note) ? (
                <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                  {deviceInfo.birthday ? (
                    <View style={styles.infoRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>birthday</Text>
                        <Text style={[styles.fieldVal, { color: theme.textPrimary }]}>
                          {deviceInfo.birthday}
                        </Text>
                      </View>
                      <SfMailIcon name="gift-outline" size={19} color={theme.textTertiary} />
                    </View>
                  ) : null}

                  {(deviceInfo.company || deviceInfo.jobTitle) ? (
                    <>
                      {deviceInfo.birthday ? <View style={[styles.sep, { backgroundColor: theme.separator }]} /> : null}
                      <View style={styles.infoRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>organization</Text>
                          <Text style={[styles.fieldVal, { color: theme.textPrimary }]}>
                            {[deviceInfo.jobTitle, deviceInfo.company].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <SfMailIcon name="briefcase-outline" size={19} color={theme.textTertiary} />
                      </View>
                    </>
                  ) : null}

                  {deviceInfo.addresses.map((addr, aIdx) => (
                    <View key={`addr_${aIdx}`}>
                      {(deviceInfo.birthday || deviceInfo.company || deviceInfo.jobTitle || aIdx > 0) && (
                        <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      )}
                      <Pressable
                        onPress={() => handleOpenMap(addr)}
                        style={({ pressed }) => [
                          styles.infoRow,
                          pressed && { backgroundColor: theme.sheetCardPressed },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>address</Text>
                          <Text style={[styles.fieldVal, { color: theme.textPrimary }]}>{addr}</Text>
                        </View>
                        <SfMailIcon name="location-outline" size={19} color={theme.accentBlue} />
                      </Pressable>
                    </View>
                  ))}

                  {deviceInfo.websites.map((url, wIdx) => (
                    <View key={`web_${wIdx}`}>
                      <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      <Pressable
                        onPress={() => handleOpenUrl(url)}
                        style={({ pressed }) => [
                          styles.infoRow,
                          pressed && { backgroundColor: theme.sheetCardPressed },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>website</Text>
                          <Text numberOfLines={1} style={[styles.fieldVal, { color: theme.accentBlue }]}>
                            {url}
                          </Text>
                        </View>
                        <SfMailIcon name="globe-outline" size={18} color={theme.accentBlue} />
                      </Pressable>
                    </View>
                  ))}

                  {deviceInfo.instantMessages.map((im, imIdx) => (
                    <View key={`im_${imIdx}`}>
                      <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      <Pressable
                        onPress={() => handleCopy(im.username)}
                        style={styles.infoRow}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>
                            {im.service.toLowerCase()}
                          </Text>
                          <Text style={[styles.fieldVal, { color: theme.textPrimary }]}>
                            {im.username}
                          </Text>
                        </View>
                        <SfMailIcon name="chatbubble-outline" size={18} color={theme.textTertiary} />
                      </Pressable>
                    </View>
                  ))}

                  {deviceInfo.note ? (
                    <>
                      <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      <View style={styles.infoRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>notes</Text>
                          <Text style={[styles.fieldVal, { color: theme.textPrimary }]}>
                            {deviceInfo.note}
                          </Text>
                        </View>
                      </View>
                    </>
                  ) : null}
                </View>
              ) : null}

              {/* Mail Activity Card */}
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <View style={styles.infoRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fieldTag, { color: theme.textSecondary }]}>mail activity</Text>
                    <Text style={[styles.fieldVal, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                      {mailStats
                        ? `${mailStats.totalCount} message${mailStats.totalCount === 1 ? '' : 's'} · ${mailStats.unreadCount} unread`
                        : 'Loading activity...'}
                    </Text>
                    {mailStats?.latestSubject ? (
                      <Text
                        numberOfLines={1}
                        style={[styles.latestSub, { color: theme.textSecondary }]}
                      >
                        Latest: {mailStats.latestSubject}
                      </Text>
                    ) : null}
                  </View>
                  {mailStats?.latestAt ? (
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {new Date(mailStats.latestAt).toLocaleDateString([], {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </Text>
                  ) : null}
                </View>
              </View>

              {/* 1-Tap Link to Saved Phone Contact (for nicknames like "Sanjib Sir" / "Parimal Sir"!) */}
              <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setLinkQuery(formattedFallbackName.split(' ')[0] ?? '');
                    setShowLinkPicker(true);
                  }}
                  style={({ pressed }) => [
                    styles.infoRow,
                    pressed && { backgroundColor: theme.sheetCardPressed },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fieldVal, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                      {deviceInfo ? `Linked to "${deviceInfo.name}" · Change` : 'Link to Saved Phone Contact'}
                    </Text>
                  </View>
                  <SfMailIcon name="person-circle-outline" size={20} color={theme.accentBlue} />
                </Pressable>
                {isEmailManuallyLinked(email) && (
                  <>
                    <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        void unlinkEmailFromDeviceContact(email).then(() => {
                          setDeviceInfo(null);
                          setCustomTick((t) => t + 1);
                        });
                      }}
                      style={({ pressed }) => [
                        styles.infoRow,
                        pressed && { backgroundColor: theme.sheetCardPressed },
                      ]}
                    >
                      <Text style={[styles.fieldVal, { color: theme.flagOrange, fontFamily: SF_FONT.medium }]}>
                        Unlink Phone Contact
                      </Text>
                      <SfMailIcon name="unlink-outline" size={18} color={theme.flagOrange} />
                    </Pressable>
                  </>
                )}
                {hasCustomPhoto && (
                  <>
                    <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        void setCustomSenderAvatar(email, null).then(() => setCustomTick((t) => t + 1));
                      }}
                      style={({ pressed }) => [
                        styles.infoRow,
                        pressed && { backgroundColor: theme.sheetCardPressed },
                      ]}
                    >
                      <Text style={[styles.fieldVal, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                        Remove Custom Photo
                      </Text>
                      <SfMailIcon name="refresh-outline" size={18} color={theme.accentBlue} />
                    </Pressable>
                  </>
                )}
              </View>

              {/* Block Contact Danger Row */}
              {onBlockSender && (
                <View style={[styles.card, { backgroundColor: theme.sheetCard }]}>
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      onClose();
                      onBlockSender(email);
                    }}
                    style={({ pressed }) => [
                      styles.infoRow,
                      pressed && { backgroundColor: theme.sheetCardPressed },
                    ]}
                  >
                    <Text
                      style={[
                        styles.fieldVal,
                        { color: theme.destructiveRed, fontFamily: SF_FONT.semibold },
                      ]}
                    >
                      Block this Contact
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          </Animated.ScrollView>
        </LiquidGlassBackdrop>

        {/* Smooth Bottom Progressive Blur + Scroll-Driven Top Progressive Blur (exact Inbox parity!) */}
        <ProgressiveEdgeScrim
          theme={theme}
          edge="bottom"
          height={74}
          surfaceColor={sheetBg}
          groupId={CONTACT_GLASS_GROUP}
        />
        <Animated.View pointerEvents="none" style={[styles.topScrimWrap, topScrimAnimStyle]}>
          <ProgressiveEdgeScrim
            theme={theme}
            edge="top"
            height={82}
            surfaceColor={sheetBg}
            groupId={CONTACT_GLASS_GROUP}
          />
        </Animated.View>

        {/* Real Option C Crystal AGSL Liquid Glass Top Overlay */}
        <View pointerEvents="box-none" style={styles.floatingTopOverlay}>
          <View
            style={[
              styles.floatingGrabber,
              { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.55)' : 'rgba(60, 60, 67, 0.32)' },
            ]}
          />
          <View style={styles.floatingHeaderBar}>
            <AppleGlassCapsule
              theme={theme}
              groupId={CONTACT_GLASS_GROUP}
              liveTrack={glassLiveTrack}
              borderRadius={18}
              interactive={false}
              style={{
                height: 34,
                paddingHorizontal: 14,
                backgroundColor:
                  hasPhotoPoster && posterLoaded && !effectiveLowRes
                    ? 'rgba(0, 0, 0, 0.36)'
                    : undefined,
              }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text
                style={[
                  styles.badgeText,
                  {
                    color: hasPhotoPoster && posterLoaded && !effectiveLowRes ? '#FFFFFF' : posterControlInk,
                    fontFamily: SF_FONT.semibold,
                  },
                ]}
              >
                {deviceInfo ? 'Saved Contact' : 'Sender Details'}
              </Text>
            </AppleGlassCapsule>

            <View style={styles.topRightActions}>
              <AppleGlassCircleButton
                theme={theme}
                groupId={CONTACT_GLASS_GROUP}
                liveTrack={glassLiveTrack}
                size={36}
                onPress={() => setShowPhotoPicker(true)}
              >
                <SfMailIcon name="camera-outline" size={18} color={posterControlInk} />
              </AppleGlassCircleButton>
              <AppleGlassCircleButton
                theme={theme}
                groupId={CONTACT_GLASS_GROUP}
                liveTrack={glassLiveTrack}
                size={36}
                onPress={onClose}
              >
                <SfMailIcon name="close" size={20} color={posterControlInk} />
              </AppleGlassCircleButton>
            </View>
          </View>
        </View>

        {/* In-App Photo Picker Sheet */}
        <MailAttachmentPickerSheet
          visible={showPhotoPicker}
          initialTab="media"
          existingBytes={0}
          theme={theme}
          mode="image_only"
          title="Contact Photo"
          confirmLabel="Set Photo"
          allowMultiple={false}
          onAttach={(picked) => {
            const first = picked[0];
            if (first?.uri) {
              void setCustomSenderAvatar(email, first.uri).then(() => {
                setCustomTick((t) => t + 1);
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              });
            }
          }}
          onClose={() => setShowPhotoPicker(false)}
        />

        {/* In-App Device Contacts Linker Sheet (Inline Main-Window AGSL Option C Liquid Glass + Bottom Progressive Blur!) */}
        <IosCardSheet
          visible={showLinkPicker}
          theme={theme}
          backgroundColor={theme.sheetGrouped}
          topOffsetExtra={90}
          onDismiss={() => setShowLinkPicker(false)}
        >
          <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
            <LiquidGlassBackdrop
              groupId={CONTACT_LINK_GLASS_GROUP}
              style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
            >
            <View style={styles.root}>
            <View style={[styles.linkHeader, { borderBottomColor: theme.separator }]}>
              <Text style={[styles.linkTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                Link Phone Contact
              </Text>
              <View style={{ width: 34 }} />
            </View>
            <View style={{ padding: 14, gap: 10 }}>
              <TextInput
                value={linkQuery}
                onChangeText={setLinkQuery}
                placeholder="Search by name, phone, or email..."
                placeholderTextColor={theme.textTertiary}
                autoFocus
                style={[
                  styles.linkSearchInput,
                  { backgroundColor: theme.sheetCard, color: theme.textPrimary, fontFamily: SF_FONT.regular },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {email ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setLinkQuery(email);
                    }}
                    style={[
                      styles.quickFilterChip,
                      { backgroundColor: linkQuery.toLowerCase() === email ? theme.accentBlue : theme.sheetCard },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 12.5,
                        fontFamily: SF_FONT.medium,
                        color: linkQuery.toLowerCase() === email ? '#FFFFFF' : theme.accentBlue,
                      }}
                    >
                      {email}
                    </Text>
                  </Pressable>
                ) : null}
                {formattedFallbackName.split(' ')[0] ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setLinkQuery(formattedFallbackName.split(' ')[0] ?? '');
                    }}
                    style={[
                      styles.quickFilterChip,
                      {
                        backgroundColor:
                          linkQuery.toLowerCase() === (formattedFallbackName.split(' ')[0] ?? '').toLowerCase()
                            ? theme.accentBlue
                            : theme.sheetCard,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontFamily: SF_FONT.medium,
                        color:
                          linkQuery.toLowerCase() === (formattedFallbackName.split(' ')[0] ?? '').toLowerCase()
                            ? '#FFFFFF'
                            : theme.accentBlue,
                      }}
                    >
                      {formattedFallbackName.split(' ')[0]}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
            <FlatList
              data={linkResults}
              keyExtractor={(c, idx) => `${c.contactId || c.name}_${idx}`}
              overScrollMode="never"
              keyboardShouldPersistTaps="handled"
              initialNumToRender={14}
              maxToRenderPerBatch={12}
              contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 76 }}
              ListEmptyComponent={
                <View style={[styles.card, { backgroundColor: theme.sheetCard, padding: 16, gap: 10 }]}>
                  <Text style={{ color: theme.textPrimary, fontSize: 14.5, fontFamily: SF_FONT.medium }}>
                    No matching contacts found ({contactsDiag.totalContacts} synced).
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
                    Status: {contactsDiag.permissionStatus}
                    {contactsDiag.lastError ? ` · Error: ${contactsDiag.lastError}` : ''}
                    {contactsDiag.totalContacts === 0
                      ? '\nOn Xiaomi / HyperOS: open App Permissions → Contacts and set to "Always allow" (not "Return blank info").'
                      : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        void syncDeviceContactsCache(true).then(() =>
                          searchAllDeviceContactsForLinking(linkQuery, 30)
                        ).then((rows) => {
                          setLinkResults(rows);
                          setCustomTick((t) => t + 1);
                        });
                      }}
                      style={[styles.diagActionBtn, { backgroundColor: theme.accentBlue }]}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontFamily: SF_FONT.semibold }}>
                        Retry Sync
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        void Linking.openSettings().catch(() => {});
                      }}
                      style={[styles.diagActionBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' }]}
                    >
                      <Text style={{ color: theme.textPrimary, fontSize: 13.5, fontFamily: SF_FONT.semibold }}>
                        App Permissions
                      </Text>
                    </Pressable>
                  </View>
                </View>
              }
              renderItem={({ item: c, index: idx }) => (
                <View
                  style={{
                    backgroundColor: theme.sheetCard,
                    borderTopLeftRadius: idx === 0 ? 18 : 0,
                    borderTopRightRadius: idx === 0 ? 18 : 0,
                    borderBottomLeftRadius: idx === linkResults.length - 1 ? 18 : 0,
                    borderBottomRightRadius: idx === linkResults.length - 1 ? 18 : 0,
                    overflow: 'hidden',
                  }}
                >
                  <Pressable
                    onPress={() => {
                      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      setShowLinkPicker(false);
                      void linkEmailToDeviceContact(email, c).then((full) => {
                        setDeviceInfo(full);
                        setCustomTick((t) => t + 1);
                      });
                    }}
                    style={({ pressed }) => [
                      styles.infoRow,
                      pressed && { backgroundColor: theme.sheetCardPressed },
                    ]}
                  >
                    {c.photoUri ? (
                      <ExpoImage
                        source={{ uri: c.photoUri }}
                        cachePolicy="memory-disk"
                        style={{ width: 38, height: 38, borderRadius: 19 }}
                        contentFit="cover"
                      />
                    ) : (
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: hashAvatarColor(c.name),
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                          {initialsOf(c.name)}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={[styles.fieldVal, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                        {c.name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 12.5, color: theme.textSecondary }}>
                        {c.phones.length > 0
                          ? `${c.phones[0]!.number}${c.phones.length > 1 ? ` · +${c.phones.length - 1} more` : ''}`
                          : c.email || 'Saved Contact'}
                      </Text>
                    </View>
                    <SfMailIcon name="link-outline" size={18} color={theme.accentBlue} />
                  </Pressable>
                  {idx < linkResults.length - 1 && (
                    <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                  )}
                </View>
              )}
            />
            </View>
            </LiquidGlassBackdrop>
            <ProgressiveEdgeScrim
              theme={theme}
              edge="bottom"
              height={68}
              surfaceColor={theme.sheetGrouped}
              groupId={CONTACT_LINK_GLASS_GROUP}
            />
            <View pointerEvents="box-none" style={styles.linkFloatingClose}>
              <AppleGlassCircleButton
                theme={theme}
                groupId={CONTACT_LINK_GLASS_GROUP}
                size={34}
                onPress={() => setShowLinkPicker(false)}
              >
                <SfMailIcon name="close" size={18} color={theme.textPrimary} />
              </AppleGlassCircleButton>
            </View>
          </View>
        </IosCardSheet>
      </View>
    </IosCardSheet>
  );
};

export const ContactCardSheetModal = React.memo(ContactCardSheetModalInner);

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollBody: {
    paddingBottom: 86,
  },
  posterHero: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  blurBandWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  blurBandImg: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  topScrimWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 82,
    zIndex: 20,
  },
  brandCenterWrap: {
    position: 'absolute',
    top: 108,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  lowResAvatarRing: {
    width: 130,
    height: 130,
    borderRadius: 65,
    padding: 3,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 12px 28px -4px rgba(0, 0, 0, 0.36)',
  },
  linkFloatingClose: {
    position: 'absolute',
    top: 9,
    right: 16,
    zIndex: 40,
  },
  brandHeroBadge: {
    width: 108,
    height: 108,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    boxShadow: '0px 12px 28px -4px rgba(0, 0, 0, 0.34)',
  },
  monogramCenter: {
    position: 'absolute',
    top: 96,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  monogramText: {
    fontSize: 92,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.94)',
    letterSpacing: -2,
  },
  bottomBlendGrad: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 248,
  },
  posterTextBlock: {
    paddingHorizontal: 20,
    paddingBottom: 18,
    alignItems: 'center',
    gap: 3,
  },
  heroName: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  heroSub: {
    fontSize: 14.5,
    textAlign: 'center',
  },
  floatingTopOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
  },
  floatingGrabber: {
    alignSelf: 'center',
    marginTop: 9,
    width: 38,
    height: 4.5,
    borderRadius: 2.5,
  },
  floatingHeaderBar: {
    paddingHorizontal: 14,
    paddingTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '600',
    includeFontPadding: false,
  },
  bodyPad: {
    paddingHorizontal: 16,
    gap: 13,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 7,
  },
  quickTile: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickLabel: { fontSize: 10.5, fontWeight: '600', letterSpacing: -0.2, textAlign: 'center', includeFontPadding: false },
  copiedPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  card: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  infoRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fieldTag: {
    fontSize: 12,
    marginBottom: 2,
    textTransform: 'lowercase',
  },
  fieldVal: {
    fontSize: 15.5,
    lineHeight: 21,
  },
  latestSub: {
    fontSize: 12.5,
    marginTop: 3,
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  linkHeader: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  linkTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  linkSearchInput: {
    height: 44,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15.5,
  },
  quickFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: '100%',
  },
  diagActionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});


