import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image as ExpoImage, type ImageLoadEventData } from 'expo-image';
import * as Haptics from 'expo-haptics';
import {
  buildAvatarCandidates,
  extractBrandLookupKey,
  getGravatarUrlForEmail,
  getLibravatarUrlForEmail,
  hasSavedWinningAvatar,
  isAvatarUriVerifiedLoaded,
  isLikelyAutomatedOrBrandSender,
  markAvatarUriFailed,
  markAvatarUriLoaded,
  rememberWinningAvatar,
  resolveBrandIconAsync,
  subscribeAvatarUpdatesForKeys,
  type AvatarCandidate,
} from '../services/contactAvatarService';
import { SF_FONT } from '../theme/tokens';

const AVATAR_PALETTE = [
  '#8E8E93',
  '#5E5CE6',
  '#0A84FF',
  '#30D158',
  '#FF9F0A',
  '#BF5AF2',
  '#FF375F',
  '#64D2FF',
];

export function hashAvatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length] ?? '#8E8E93';
}

export function initialsOf(name: string): string {
  // Strip parenthesized tags `(5903)`, `(FM)`, brackets & punctuation so we NEVER output `S(`!
  const clean = (name || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/["'<>,._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const alphaWords = clean
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z\u0980-\u09FF]/g, ''))
    .filter((w) => w.length > 0);
  if (alphaWords.length === 0) {
    const firstAlnum = (name || '').match(/[A-Za-z0-9]/);
    return (firstAlnum?.[0] ?? '?').toUpperCase();
  }
  const a = alphaWords[0]?.[0] ?? '';
  const b = alphaWords.length > 1 ? alphaWords[alphaWords.length - 1]?.[0] ?? '' : '';
  return (a + b).toUpperCase() || '?';
}

interface Props {
  email: string;
  name: string;
  size?: number;
  phoneHints?: string[];
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}

export const SenderAvatar: React.FC<Props> = React.memo(
  ({ email, name, size = 40, phoneHints, style, onPress }) => {
    const cleanEmail = (email || '').trim().toLowerCase();
    const brandKey = useMemo(() => extractBrandLookupKey(cleanEmail, name), [cleanEmail, name]);
    const phoneKey = phoneHints && phoneHints.length > 0 ? phoneHints.join(',') : '';

    const [updateTick, setUpdateTick] = useState(0);
    const [gravatarUri, setGravatarUri] = useState<string | null>(null);
    const [candidateIdx, setCandidateIdx] = useState(0);
    const [mediumBrandFallback, setMediumBrandFallback] = useState<string | null>(null);
    const [loadedUri, setLoadedUri] = useState<string | null>(null);
    const prevSenderRef = useRef<string>(cleanEmail);
    const prevTopUriRef = useRef<string | null>(null);

    // Subscribe ONLY to keys relevant to THIS avatar (eliminates cross-row flicker storms!)
    useEffect(() => {
      const keys: string[] = [];
      if (cleanEmail) keys.push(`email:${cleanEmail}`);
      if (brandKey) keys.push(`brand:${brandKey}`);
      // Only subscribe to `contacts` if this is a human sender (automated brands never need contact-sync re-renders!)
      if (!isLikelyAutomatedOrBrandSender(cleanEmail, name)) {
        keys.push('contacts');
      }
      if (keys.length === 0) return undefined;
      return subscribeAvatarUpdatesForKeys(keys, () => setUpdateTick((t) => t + 1));
    }, [cleanEmail, brandKey, name]);

    useEffect(() => {
      let active = true;
      setGravatarUri(null);
      if (cleanEmail && cleanEmail.includes('@')) {
        // NEVER probe Gravatar if automated sender OR already has a saved winning local/cached avatar!
        // (Eliminates the #1 cold-boot flicker where Gravatar hijacked candidates[0] 15ms after mount!)
        if (
          !isLikelyAutomatedOrBrandSender(cleanEmail, name) &&
          !hasSavedWinningAvatar(cleanEmail)
        ) {
          void getGravatarUrlForEmail(cleanEmail).then((uri) => {
            if (active && uri) setGravatarUri(uri);
          });
        }
        void resolveBrandIconAsync(cleanEmail, name);
      }
      return () => {
        active = false;
      };
    }, [cleanEmail, name]);

    const candidates: AvatarCandidate[] = useMemo(() => {
      const base = buildAvatarCandidates(cleanEmail, name, phoneHints);
      // If we already have a verified top winner (custom, contact, or local disk file),
      // NEVER prepend unverified Gravatar/Libravatar ahead of it!
      const topIsVerified =
        base.length > 0 &&
        (base[0]!.kind === 'custom' ||
          base[0]!.kind === 'contact' ||
          isAvatarUriVerifiedLoaded(base[0]!.uri));

      const extras: AvatarCandidate[] = [];
      if (!topIsVerified && gravatarUri && !base.some((c) => c.uri === gravatarUri)) {
        extras.push({ uri: gravatarUri, kind: 'profile' });
      }
      const libra = !topIsVerified ? getLibravatarUrlForEmail(cleanEmail) : null;
      if (libra && !base.some((c) => c.uri === libra)) {
        extras.push({ uri: libra, kind: 'profile' });
      }
      if (extras.length > 0) {
        const firstBrandIdx = base.findIndex(
          (c) => c.kind === 'brand_app' || c.kind === 'brand_web'
        );
        if (firstBrandIdx >= 0) {
          return [...base.slice(0, firstBrandIdx), ...extras, ...base.slice(firstBrandIdx)];
        }
        return [...base, ...extras];
      }
      return base;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cleanEmail, name, phoneKey, updateTick, gravatarUri]);

    const topUri = candidates[0]?.uri ?? null;
    useEffect(() => {
      const senderChanged = prevSenderRef.current !== cleanEmail;
      if (senderChanged) {
        prevSenderRef.current = cleanEmail;
        prevTopUriRef.current = topUri;
        setCandidateIdx(0);
        setMediumBrandFallback(null);
        setLoadedUri(null);
      } else if (prevTopUriRef.current !== topUri) {
        prevTopUriRef.current = topUri;
        setCandidateIdx(0);
        setMediumBrandFallback(null);
      }
    }, [cleanEmail, topUri]);

    const current = candidates[candidateIdx] ?? null;
    const activeUri = current?.uri ?? mediumBrandFallback;
    const activeKind: AvatarCandidate['kind'] | null = current
      ? current.kind
      : mediumBrandFallback
        ? 'brand_web'
        : null;

    const bg = useMemo(() => hashAvatarColor(cleanEmail || name), [cleanEmail, name]);
    const radius = size / 2;
    const fontSize = Math.max(12, Math.round(size * 0.38));

    const advanceCandidate = (failedUri: string, markPermanent: boolean) => {
      if (markPermanent) markAvatarUriFailed(failedUri);
      setCandidateIdx((prev) => prev + 1);
    };

    const handleLoad = (ev: ImageLoadEventData, item: AvatarCandidate | null, uri: string) => {
      const w = ev.source?.width ?? 0;
      const h = ev.source?.height ?? 0;
      const minDim = Math.min(w, h);

      if (w < 18 || h < 18) {
        if (item) advanceCandidate(item.uri, true);
        return;
      }

      if (item && item.kind === 'brand_web') {
        if (
          minDim <= 20 &&
          (item.uri.includes('google.com/s2/favicons') ||
            item.uri.includes('gstatic.com/faviconV2') ||
            item.uri.includes('icon.horse'))
        ) {
          advanceCandidate(item.uri, true);
          return;
        }

        if (minDim < 64 && candidateIdx < candidates.length - 1) {
          if (!mediumBrandFallback) {
            setMediumBrandFallback(item.uri);
          }
          advanceCandidate(item.uri, false);
          return;
        }
      }

      markAvatarUriLoaded(uri);
      if (cleanEmail && activeKind) {
        rememberWinningAvatar(cleanEmail, uri, activeKind);
      }
      setLoadedUri(uri);
    };

    const isWebLogo = activeKind === 'brand_web';
    const isLocallyCached = isAvatarUriVerifiedLoaded(activeUri);
    const isImageReady = Boolean(activeUri && (isLocallyCached || loadedUri === activeUri));
    const webLogoSize = Math.round(size * 0.88);

    const visual = (
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: isImageReady
              ? isWebLogo
                ? '#FFFFFF'
                : 'transparent'
              : bg,
          },
          !onPress ? style : undefined,
        ]}
      >
        {!isImageReady && (
          <Text style={[styles.initials, { fontSize, fontFamily: SF_FONT.semibold }]}>
            {initialsOf(name)}
          </Text>
        )}

        {activeUri && activeKind ? (
          <ExpoImage
            source={{ uri: activeUri }}
            cachePolicy="memory-disk"
            transition={isLocallyCached ? 0 : 80}
            onError={() => {
              if (current) advanceCandidate(current.uri, true);
              else setMediumBrandFallback(null);
            }}
            onLoad={(ev) => handleLoad(ev, current, activeUri)}
            style={
              isWebLogo
                ? {
                    position: 'absolute',
                    width: webLogoSize,
                    height: webLogoSize,
                    borderRadius: Math.round(size * 0.14),
                    opacity: isImageReady ? 1 : 0,
                  }
                : {
                    position: 'absolute',
                    width: size,
                    height: size,
                    borderRadius: radius,
                    opacity: isImageReady ? 1 : 0,
                  }
            }
            contentFit={isWebLogo ? 'contain' : 'cover'}
          />
        ) : null}
      </View>
    );

    if (!onPress) {
      return visual;
    }

    return (
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          void Haptics.selectionAsync();
          onPress();
        }}
        hitSlop={4}
        style={style}
      >
        {visual}
      </Pressable>
    );
  }
);

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    color: '#FFFFFF',
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
