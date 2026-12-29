import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgLinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import type { MailAuthType, MailSecurityMode } from '../../modules/angus-mail';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { SfMailIcon } from '../components/SfMailIcons';
import {
  hasBuiltInGoogleOAuth,
  hasBuiltInMicrosoftOAuth,
  OAUTH_PUBLIC_CLIENTS,
} from '../config/oauthClients';
import {
  getMailProviderPresets,
  getPresetById,
  protocolLabel,
  suggestHostsFromEmail,
  type MailProviderPreset,
} from '../services/providerPresets';
import { getOAuthRedirectUri, signInWithOAuthPKCE } from '../services/oauthService';
import { pickNextAccountColor, testAndAddAccount } from '../services/syncEngine';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SmoothAccordion, SmoothRotatingChevron } from '../components/SmoothAccordion';
import { SmoothSegmentedControl } from '../components/SmoothSegmentedControl';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { MailProtocolType, MailProviderId } from '../types/mail';

interface Props {
  theme: MailThemeTokens;
  existingAccountCount: number;
  onCancel?: () => void;
  onSuccess: () => void;
}

type OnboardingStep = 'email_entry' | 'provider_list' | 'credentials';

function detectProviderFromAddress(email: string): MailProviderId {
  const domain = email.split('@')[1]?.trim().toLowerCase() ?? '';
  if (domain === 'gmail.com' || domain === 'googlemail.com') return 'gmail';
  if (domain === 'icloud.com' || domain === 'me.com' || domain === 'mac.com') return 'icloud';
  if (domain.includes('yahoo.') || domain === 'ymail.com') return 'yahoo';
  if (domain === 'zoho.com' || domain === 'zoho.in') return 'zoho';
  if (domain === 'outlook.com' || domain === 'hotmail.com' || domain === 'live.com') return 'exchange_online';
  return 'custom';
}


const AppleProviderWordmark: React.FC<{ id: string; isDark: boolean }> = React.memo(({ id, isDark }) => {
  if (id === 'icloud') {
    return (
      <View style={styles.appleWordmarkRow}>
        <Svg width={40} height={28} viewBox="0 0 40 28">
          <Defs>
            <SvgLinearGradient id="icloudGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#66D0FF" />
              <Stop offset="1" stopColor="#1B8DF2" />
            </SvgLinearGradient>
          </Defs>
          <Path
            d="M11.2 24.5h18.4c4.3 0 7.4-3.1 7.4-7.1 0-3.6-2.6-6.5-6.1-7C29.8 5.2 25.4 1.8 20 1.8c-4.9 0-9.1 3.1-10.5 7.6C5.6 9.9 2.8 13.1 2.8 17c0 4.2 3.4 7.5 8.4 7.5z"
            fill="url(#icloudGrad)"
          />
        </Svg>
        <Text
          style={{
            fontSize: 27,
            fontWeight: '600',
            letterSpacing: -0.6,
            color: isDark ? '#FFFFFF' : '#000000',
            fontFamily: SF_FONT.displayBold,
          }}
        >
          iCloud
        </Text>
      </View>
    );
  }

  if (id === 'exchange_ews') {
    return (
      <View style={styles.appleWordmarkRow}>
        <Svg width={32} height={30} viewBox="0 0 32 30">
          <Defs>
            <SvgLinearGradient id="exchBack" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#28A8EA" />
              <Stop offset="1" stopColor="#0078D4" />
            </SvgLinearGradient>
          </Defs>
          {/* Right Exchange mail/directory card */}
          <Rect x={10} y={3} width={20} height={24} rx={3} fill="url(#exchBack)" />
          <Path d="M16 11h10M16 15.5h10M16 20h7" stroke="rgba(255,255,255,0.85)" strokeWidth={1.7} strokeLinecap="round" />
          {/* Left iconic Microsoft Exchange blue `E` tile */}
          <Rect x={1} y={7.5} width={15} height={15} rx={3} fill="#0364B8" />
          <SvgText x={8.5} y={19} fill="#FFFFFF" fontSize="11" fontWeight="800" textAnchor="middle">E</SvgText>
        </Svg>
        <Text
          style={{
            fontSize: 22,
            fontWeight: '400',
            letterSpacing: -0.35,
            color: isDark ? '#4DA3DB' : '#1E73A8',
            fontFamily: SF_FONT.regular,
          }}
        >
          Microsoft Exchange
        </Text>
      </View>
    );
  }

  if (id === 'gmail') {
    return (
      <View style={[styles.appleWordmarkRow, { gap: 0 }]}>
        <Text style={[styles.googleLetter, { color: '#4285F4' }]}>G</Text>
        <Text style={[styles.googleLetter, { color: '#EA4335' }]}>o</Text>
        <Text style={[styles.googleLetter, { color: '#FBBC05' }]}>o</Text>
        <Text style={[styles.googleLetter, { color: '#4285F4' }]}>g</Text>
        <Text style={[styles.googleLetter, { color: '#34A853' }]}>l</Text>
        <Text style={[styles.googleLetter, { color: '#EA4335' }]}>e</Text>
      </View>
    );
  }

  if (id === 'yahoo') {
    return (
      <View style={[styles.appleWordmarkRow, { gap: 0 }]}>
        <Text
          style={{
            fontSize: 31,
            fontWeight: '900',
            letterSpacing: -1.4,
            color: isDark ? '#9E5BFF' : '#6001D2',
            fontFamily: SF_FONT.displayBold,
          }}
        >
          yahoo
        </Text>
        <Text
          style={{
            fontSize: 31,
            fontWeight: '900',
            fontStyle: 'italic',
            color: isDark ? '#9E5BFF' : '#6001D2',
            transform: [{ rotate: '8deg' }],
            marginLeft: 1,
          }}
        >
          !
        </Text>
      </View>
    );
  }

  if (id === 'icewarp') {
    // Exact IceWarp Dual-Wave `W` Ribbon Logo (`4732.png`)!
    return (
      <View style={[styles.appleWordmarkRow, { gap: 11 }]}>
        <Svg width={48} height={24} viewBox="0 0 96 46">
          <Defs>
            <SvgLinearGradient id="iwArm1" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#6989FA" />
              <Stop offset="1" stopColor="#7A5CF4" />
            </SvgLinearGradient>
            <SvgLinearGradient id="iwArm2" x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0" stopColor="#6B4CE6" />
              <Stop offset="1" stopColor="#A674FC" />
            </SvgLinearGradient>
            <SvgLinearGradient id="iwArm3" x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0" stopColor="#1B8AF2" />
              <Stop offset="1" stopColor="#5CE6FF" />
            </SvgLinearGradient>
          </Defs>
          {/* Center rising violet wave ribbon (behind left arm) */}
          <Path
            d="M27 32 L42 13 C46 8, 54 9, 57 14 C59 17, 58 21, 55 24 L42 38 C37 42, 29 41, 26 37 C25 35, 26 33, 27 32 Z"
            fill="url(#iwArm2)"
          />
          {/* Left descending periwinkle-violet ribbon */}
          <Path
            d="M3 14 C7 8, 17 8, 22 14 L38 33 C42 38, 38 43, 30 43 C24 43, 19 40, 15 35 L3 20 C1 18, 1 16, 3 14 Z"
            fill="url(#iwArm1)"
          />
          {/* Right sweeping sky-to-cyan wave ribbon (clean diagonal gap!) */}
          <Path
            d="M52 34 L71 12 C76 7, 86 7, 92 12 C94 14, 94 17, 92 20 L76 38 C70 43, 60 43, 54 38 C51 36, 51 35, 52 34 Z"
            fill="url(#iwArm3)"
          />
        </Svg>
        <Text
          style={{
            fontSize: 26,
            fontWeight: '600',
            letterSpacing: -0.5,
            color: isDark ? '#FFFFFF' : '#262444',
            fontFamily: SF_FONT.semibold,
          }}
        >
          IceWarp
        </Text>
      </View>
    );
  }

  if (id === 'exchange_online') {
    return (
      <View style={styles.appleWordmarkRow}>
        <Svg width={32} height={30} viewBox="0 0 32 30">
          {/* Authentic Microsoft Outlook Layered Envelope + `O` Badge (NO crooked checkmark!) */}
          <Rect x={10} y={2.5} width={19.5} height={12} rx={2.5} fill="#0078D4" />
          <Rect x={10} y={11} width={19.5} height={16.5} rx={2.5} fill="#28A8EA" />
          <Path d="M10 12.5 L19.8 19.2 L29.5 12.5 L29.5 25 C29.5 26.4 28.4 27.5 27 27.5 L12.5 27.5 C11.1 27.5 10 26.4 10 25 Z" fill="#1490DF" />
          <Path d="M10.5 27 L19.8 20.4 L29 27 Z" fill="#50D9FF" opacity={0.85} />
          <Rect x={1} y={7.5} width={15} height={15} rx={3} fill="#0364B8" />
          <SvgText x={8.5} y={19} fill="#FFFFFF" fontSize="11" fontWeight="800" textAnchor="middle">O</SvgText>
        </Svg>
        <Text
          style={{
            fontSize: 23,
            fontWeight: '400',
            letterSpacing: -0.35,
            color: isDark ? '#4DA3DB' : '#1E73A8',
            fontFamily: SF_FONT.regular,
          }}
        >
          Outlook.com
        </Text>
      </View>
    );
  }

  if (id === 'zoho') {
    return (
      <View style={styles.appleWordmarkRow}>
        <Svg width={30} height={30} viewBox="0 0 24 24">
          <Rect x={1.5} y={2} width={9.6} height={9.6} rx={2} fill="#E42527" />
          <Rect x={12.9} y={2} width={9.6} height={9.6} rx={2} fill="#089949" />
          <Rect x={1.5} y={13} width={9.6} height={9.6} rx={2} fill="#226DB4" />
          <Rect x={12.9} y={13} width={9.6} height={9.6} rx={2} fill="#F9B21D" />
          <SvgText x={6.3} y={9.3} fill="#FFFFFF" fontSize="6.8" fontWeight="800" textAnchor="middle">Z</SvgText>
          <SvgText x={17.7} y={9.3} fill="#FFFFFF" fontSize="6.8" fontWeight="800" textAnchor="middle">O</SvgText>
          <SvgText x={6.3} y={20.3} fill="#FFFFFF" fontSize="6.8" fontWeight="800" textAnchor="middle">H</SvgText>
          <SvgText x={17.7} y={20.3} fill="#FFFFFF" fontSize="6.8" fontWeight="800" textAnchor="middle">O</SvgText>
        </Svg>
        <Text
          style={{
            fontSize: 23,
            fontWeight: '600',
            letterSpacing: -0.4,
            color: isDark ? '#FFFFFF' : '#1C1C1E',
            fontFamily: SF_FONT.semibold,
          }}
        >
          Zoho Mail
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.appleWordmarkRow}>
      <Svg width={30} height={30} viewBox="0 0 30 30">
        <Defs>
          <SvgLinearGradient id="appleMailGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#42A5F5" />
            <Stop offset="1" stopColor="#1D63DC" />
          </SvgLinearGradient>
        </Defs>
        <Rect x={1} y={1} width={28} height={28} rx={7.5} fill="url(#appleMailGrad)" />
        <Rect x={6} y={9} width={18} height={12} rx={2} fill="#FFFFFF" />
        <Path d="M6.8 9.8l8.2 6.4 8.2-6.4" stroke="#1D63DC" strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text
        style={{
          fontSize: 17.5,
          fontWeight: '500',
          letterSpacing: -0.2,
          color: isDark ? '#FFFFFF' : '#1C1C1E',
          fontFamily: SF_FONT.medium,
        }}
      >
        Other Mail Account
      </Text>
    </View>
  );
});

const APPLE_PROVIDER_ORDER: ReadonlyArray<
  | { kind: 'icewarp' }
  | { kind: 'preset'; id: MailProviderId }
> = [
  { kind: 'preset', id: 'icloud' },
  { kind: 'preset', id: 'exchange_ews' },
  { kind: 'preset', id: 'gmail' },
  { kind: 'preset', id: 'yahoo' },
  { kind: 'icewarp' },
  { kind: 'preset', id: 'exchange_online' },
  { kind: 'preset', id: 'zoho' },
  { kind: 'preset', id: 'custom' },
];

function isLikelyIceWarpEmail(addr: string): boolean {
  const domain = addr.split('@')[1]?.trim().toLowerCase() ?? '';
  if (!domain) return false;
  if (domain.includes('icewarp') || domain.includes('rediffmailpro')) {
    return true;
  }
  return false;
}

export const AccountOnboardingScreen: React.FC<Props> = ({
  theme,
  existingAccountCount,
  onCancel,
  onSuccess,
}) => {
  const presets = useMemo(() => getMailProviderPresets(), []);

  const [step, setStep] = useState<OnboardingStep>('email_entry');
  const [selectedProvider, setSelectedProvider] = useState<MailProviderId | null>(null);
  const [selectedBrandTitle, setSelectedBrandTitle] = useState<string | null>(null);
  const [protocol, setProtocol] = useState<MailProtocolType>('imap');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [customOauthClientId, setCustomOauthClientId] = useState('');
  const [tenantId, setTenantId] = useState('common');
  const [ewsUrl, setEwsUrl] = useState('');
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState('993');
  const [imapSecurity, setImapSecurity] = useState<MailSecurityMode>('ssl');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpSecurity, setSmtpSecurity] = useState<MailSecurityMode>('ssl');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [browserUrlNotice, setBrowserUrlNotice] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const preset: MailProviderPreset | null = useMemo(
    () => (selectedProvider ? getPresetById(selectedProvider) : null),
    [selectedProvider]
  );

  const isOAuthProtocol = protocol === 'gmail_api' || protocol === 'ms_graph';
  const isEwsProtocol = protocol === 'exchange_ews';
  const builtInClientId =
    protocol === 'gmail_api'
      ? OAUTH_PUBLIC_CLIENTS.googleAndroidClientId
      : protocol === 'ms_graph'
        ? OAUTH_PUBLIC_CLIENTS.microsoftClientId
        : '';
  const hasBuiltInOAuth =
    (protocol === 'gmail_api' && hasBuiltInGoogleOAuth()) ||
    (protocol === 'ms_graph' && hasBuiltInMicrosoftOAuth());

  const applyPreset = (p: MailProviderPreset, keepEmail = false, brandOverride?: string) => {
    void Haptics.selectionAsync();
    setSelectedProvider(p.id);
    setSelectedBrandTitle(brandOverride ?? null);
    setProtocol(p.defaultProtocol);
    setImapHost(p.imapHost);
    setImapPort(String(p.imapPort));
    setImapSecurity(p.imapSecurity);
    setSmtpHost(p.smtpHost);
    setSmtpPort(String(p.smtpPort));
    setSmtpSecurity(p.smtpSecurity);
    setEwsUrl(p.defaultEwsUrl);
    if (keepEmail && email.includes('@')) {
      const auto = suggestHostsFromEmail(email);
      if ((p.id === 'custom' || p.id === 'zoho') && auto.imapHost) {
        setImapHost(auto.imapHost);
        setSmtpHost(auto.smtpHost);
      } else if (p.id === 'exchange_ews' && auto.ewsUrl) {
        setEwsUrl(auto.ewsUrl);
      }
    }
    setShowAdvanced(false);
    setErrorMessage(null);
    setStatusMessage(null);
    setStep('credentials');
  };

  const applyIceWarpPreset = (keepEmail = true) => {
    const customBase = getPresetById('custom');
    if (!customBase) return;
    applyPreset(customBase, keepEmail, 'IceWarp Mail');
    setProtocol('imap');
    setImapPort('993');
    setImapSecurity('ssl');
    setSmtpPort('465');
    setSmtpSecurity('ssl');
    const trimmed = email.trim();
    if (trimmed.includes('@')) {
      const domain = trimmed.split('@')[1]?.trim().toLowerCase() ?? '';
      const auto = suggestHostsFromEmail(trimmed);
      setImapHost(auto.imapHost || (domain ? `mail.${domain}` : ''));
      setSmtpHost(auto.smtpHost || (domain ? `mail.${domain}` : ''));
    }
  };

  const handleEmailEntryNext = () => {
    const clean = email.trim();
    if (!clean || !clean.includes('@')) {
      setStep('provider_list');
      return;
    }
    if (isLikelyIceWarpEmail(clean)) {
      applyIceWarpPreset(true);
      return;
    }
    const detected = detectProviderFromAddress(clean);
    const p = getPresetById(detected);
    if (p) applyPreset(p, true);
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    if (val.includes('@') && val.includes('.')) {
      const suggestion = suggestHostsFromEmail(val);
      if (selectedProvider === 'custom' && !imapHost) {
        setImapHost(suggestion.imapHost);
        setSmtpHost(suggestion.smtpHost);
      } else if (selectedProvider === 'zoho' && suggestion.imapHost) {
        setImapHost(suggestion.imapHost);
        setSmtpHost(suggestion.smtpHost);
      } else if (selectedProvider === 'exchange_ews' && !ewsUrl && suggestion.ewsUrl) {
        setEwsUrl(suggestion.ewsUrl);
      }
    }
  };

  const handleOpenAppPasswordHelper = async () => {
    if (!preset?.appPasswordUrl) return;
    void Haptics.selectionAsync();
    try {
      await WebBrowser.openBrowserAsync(preset.appPasswordUrl);
    } catch {
      setBrowserUrlNotice(preset.appPasswordUrl);
    }
  };

  const handleConnect = async () => {
    if (!selectedProvider || !preset) return;
    const trimmedEmail = email.trim();
    if (!isOAuthProtocol && (!trimmedEmail || !trimmedEmail.includes('@'))) {
      setErrorMessage('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      let secret = password.replace(/\s+/g, '');
      if (selectedProvider !== 'gmail' && selectedProvider !== 'icloud' && selectedProvider !== 'yahoo') {
        secret = password;
      }
      let refreshToken: string | undefined;
      let expiresAt: number | undefined;
      const authType: MailAuthType = isOAuthProtocol ? 'oauth2' : 'password';
      const effectiveClientId = (builtInClientId || customOauthClientId).trim();

      if (isOAuthProtocol) {
        if (!effectiveClientId) {
          throw new Error('Switch to Direct Mail (App Password) for instant login without any console setup.');
        }
        setStatusMessage(`Opening secure ${protocolLabel(protocol)} sign-in...`);
        const tokenBundle = await signInWithOAuthPKCE({
          provider: selectedProvider,
          protocol,
          clientId: effectiveClientId,
          tenantId: protocol === 'ms_graph' ? tenantId : undefined,
          loginHint: trimmedEmail || undefined,
        });
        secret = tokenBundle.accessToken;
        refreshToken = tokenBundle.refreshToken;
        expiresAt = tokenBundle.expiresAt;
      } else {
        if (!secret.trim()) {
          throw new Error('Enter your password or App Password.');
        }
        const auto = suggestHostsFromEmail(trimmedEmail);
        const resolvedImap = imapHost.trim() || auto.imapHost;
        const resolvedEws = ewsUrl.trim() || auto.ewsUrl;

        if (protocol === 'imap' && !resolvedImap) {
          setShowAdvanced(true);
          throw new Error('Enter IMAP server host under Server Options.');
        }
        if (protocol === 'exchange_ews' && !resolvedEws.startsWith('https://')) {
          setShowAdvanced(true);
          throw new Error('Enter your Exchange HTTPS EWS URL under Server Options.');
        }
        if (!imapHost.trim() && resolvedImap) setImapHost(resolvedImap);
        if (!smtpHost.trim() && auto.smtpHost) setSmtpHost(auto.smtpHost);
        if (!ewsUrl.trim() && resolvedEws) setEwsUrl(resolvedEws);
      }

      const autoFallback = suggestHostsFromEmail(trimmedEmail);
      setStatusMessage('Signing in...');
      await testAndAddAccount({
        email: trimmedEmail,
        username: username.trim() || trimmedEmail,
        displayName: displayName.trim() || trimmedEmail.split('@')[0] || trimmedEmail,
        provider: selectedProvider,
        protocol,
        authType,
        secret,
        refreshToken,
        expiresAt,
        oauthClientId: isOAuthProtocol ? effectiveClientId : undefined,
        tenantId: protocol === 'ms_graph' ? tenantId.trim() || 'common' : undefined,
        imapHost: imapHost.trim() || autoFallback.imapHost,
        imapPort: Number(imapPort) || 993,
        imapSecurity,
        smtpHost: smtpHost.trim() || autoFallback.smtpHost,
        smtpPort: Number(smtpPort) || 465,
        smtpSecurity,
        ewsUrl: ewsUrl.trim() || autoFallback.ewsUrl,
        colorHex: pickNextAccountColor(existingAccountCount),
      });

      Keyboard.dismiss();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onSuccess();
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setErrorMessage(err instanceof Error ? err.message : 'Sign-in failed. Check email/password.');
    } finally {
      setSubmitting(false);
      setStatusMessage(null);
    }
  };

  const cycleSecurity = (
    current: MailSecurityMode,
    setter: (next: MailSecurityMode) => void
  ) => {
    void Haptics.selectionAsync();
    const order: MailSecurityMode[] = ['ssl', 'starttls', 'none'];
    const idx = order.indexOf(current);
    const next = order[(idx + 1) % order.length] ?? 'ssl';
    setter(next);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.sheetGrouped }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'android' ? 24 : 0}
    >
      <LiquidGlassBackdrop
        groupId="mail_onboarding"
        style={[styles.container, { backgroundColor: theme.sheetGrouped }]}
      >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={[styles.scrollContent, { paddingTop: 64 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* STEP 1: Exact iOS 26 Add Account Email Entry (`kaG-YzsZLNQ` [00:00:19]) */}
        {step === 'email_entry' && (
          <Animated.View entering={FadeIn.duration(200)} style={styles.emailEntryWrap}>
            <View style={[styles.mailAppIcon, { backgroundColor: '#0A84FF' }]}>
              <SfMailIcon name="mail" size={32} color="#FFFFFF" />
            </View>
            <Text style={[styles.entryHeroTitle, { color: theme.textPrimary }]}>
              Add Account
            </Text>

            <Text style={[styles.entryLabel, { color: theme.textPrimary }]}>
              Enter your email address
            </Text>

            <TextInput
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={handleEmailEntryNext}
              placeholder="user@example.com"
              underlineColorAndroid="transparent"
              placeholderTextColor={theme.textTertiary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              style={[
                styles.entryPillInput,
                { backgroundColor: theme.sheetCard, color: theme.textPrimary },
              ]}
            />

            <View style={styles.chooseFromListWrap}>
              <Text style={[styles.entryHint, { color: theme.textSecondary }]}>
                Sign in to your mail account provider or{' '}
              </Text>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setStep('provider_list');
                }}
              >
                <Text style={[styles.entryHintLink, { color: theme.accentBlue }]}>
                  choose from a list.
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                void WebBrowser.openBrowserAsync('https://github.com/SanjibMiddya/My_Mail/blob/main/SECURITY.md').catch(() => {});
              }}
              style={{ marginTop: 28, paddingVertical: 6 }}
            >
              <Text style={{ fontSize: 12, color: theme.textTertiary, textAlign: 'center' }}>
                Credentials stay encrypted on-device · Privacy & Security Policy
              </Text>
            </Pressable>
          </Animated.View>
        )}

        {/* STEP 2: Authentic Apple Mail `Choose your provider` Wordmark Card (IceWarp in place of Aol.) */}
        {step === 'provider_list' && (
          <>
            <Text style={[styles.appleSectionCaption, { color: theme.textSecondary, fontFamily: SF_FONT.medium }]}>
              Choose your provider
            </Text>

            <View style={[styles.appleProviderCard, { backgroundColor: theme.sheetCard }]}>
              {APPLE_PROVIDER_ORDER.map((entry, idx) => {
                const isLast = idx === APPLE_PROVIDER_ORDER.length - 1;
                const key = entry.kind === 'icewarp' ? 'icewarp' : entry.id;
                const handleSelect = () => {
                  if (entry.kind === 'icewarp') {
                    applyIceWarpPreset(true);
                  } else {
                    const p = presets.find((item) => item.id === entry.id) ?? getPresetById(entry.id);
                    if (p) applyPreset(p, true);
                  }
                };
                return (
                  <View key={key}>
                    <Pressable
                      onPress={handleSelect}
                      style={({ pressed }) => [
                        styles.appleProviderRow,
                        pressed && { backgroundColor: theme.sheetCardPressed },
                      ]}
                    >
                      <AppleProviderWordmark id={key} isDark={theme.mode === 'dark'} />
                    </Pressable>
                    {!isLast && (
                      <View
                        style={[
                          styles.appleProviderSep,
                          { backgroundColor: theme.separator },
                        ]}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* STEP 3: Credentials Form (with Show/Hide Password Eye Button) */}
        {step === 'credentials' && (
          <>
            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              SIGN IN
            </Text>
            <View style={[styles.groupedCard, { backgroundColor: theme.sheetCard }]}>
              <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Name</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your Name"
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.inputField, { color: theme.textPrimary }]}
                  autoCapitalize="words"
                />
              </View>

              <View
                style={[
                  styles.inputRow,
                  isOAuthProtocol && { borderBottomWidth: 0 },
                  { borderBottomColor: theme.separator },
                ]}
              >
                <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={handleEmailChange}
                  placeholder="name@example.com"
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.inputField, { color: theme.textPrimary }]}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              {!isOAuthProtocol && (
                <View style={styles.inputRowNoBorder}>
                  <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>
                    {preset?.appPasswordUrl ? 'App Pass' : 'Password'}
                  </Text>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder={
                      preset?.appPasswordUrl ? '16-character App Password' : 'Email Password'
                    }
                    placeholderTextColor={theme.textTertiary}
                    style={[styles.inputField, { color: theme.textPrimary }]}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowPassword((v) => !v);
                    }}
                    hitSlop={10}
                    style={{ paddingLeft: 8, paddingVertical: 6 }}
                  >
                    <SfMailIcon
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={theme.textSecondary}
                    />
                  </Pressable>
                </View>
              )}
            </View>

            {preset?.quickSteps ? (
              <Text style={[styles.helperNote, { color: theme.textSecondary }]}>
                {preset.quickSteps}
              </Text>
            ) : null}

            {!isOAuthProtocol && preset?.appPasswordUrl && (
              <Pressable
                onPress={() => void handleOpenAppPasswordHelper()}
                style={({ pressed }) => [
                  styles.helperPillBtn,
                  { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                ]}
              >
                <SfMailIcon name="open-outline" size={16} color={theme.accentBlue} />
                <Text style={[styles.helperPillText, { color: theme.accentBlue }]}>
                  Get {preset.label} App Password (1 Tap)
                </Text>
              </Pressable>
            )}

            {statusMessage && (
              <View style={[styles.banner, { backgroundColor: theme.sheetCard }]}>
                <ActivityIndicator size="small" color={theme.accentBlue} />
                <Text style={[styles.bannerText, { color: theme.textPrimary }]}>
                  {statusMessage}
                </Text>
              </View>
            )}

            {errorMessage && (
              <View
                style={[
                  styles.banner,
                  { backgroundColor: 'rgba(255, 69, 58, 0.16)' },
                ]}
              >
                <SfMailIcon name="alert-circle" size={18} color={theme.destructiveRed} />
                <Text style={[styles.bannerText, { color: theme.destructiveRed }]}>
                  {errorMessage}
                </Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleConnect()}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: theme.accentBlue,
                  opacity: submitting ? 0.6 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {submitting ? 'Signing In...' : 'Sign In'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setShowAdvanced((v) => !v);
              }}
              style={styles.advancedToggle}
            >
              <Text style={[styles.sectionHeader, { color: theme.textSecondary, marginBottom: 0 }]}>
                SERVER & PROTOCOL OPTIONS
              </Text>
              <SmoothRotatingChevron expanded={showAdvanced} collapsedAngleDeg={0} expandedAngleDeg={180}>
                <SfMailIcon
                  name="chevron-down"
                  size={16}
                  color={theme.textSecondary}
                />
              </SmoothRotatingChevron>
            </Pressable>

            <SmoothAccordion expanded={showAdvanced}>
              <View style={{ marginTop: 10, gap: 12 }}>
                {preset && preset.supportedProtocols.length > 1 && (
                  <SmoothSegmentedControl
                    options={preset.supportedProtocols.map((proto) => ({
                      id: proto,
                      label: protocolLabel(proto),
                    }))}
                    selectedId={protocol}
                    onSelect={(proto) => {
                      setProtocol(proto);
                      setErrorMessage(null);
                    }}
                    trackBg={theme.sheetCard}
                    activeBg={theme.accentBlue}
                    activeTextColor="#FFFFFF"
                    inactiveTextColor={theme.textSecondary}
                    borderRadius={12}
                    height={38}
                  />
                )}

                {isOAuthProtocol && !hasBuiltInOAuth && (
                  <View style={[styles.groupedCard, { backgroundColor: theme.sheetCard }]}>
                    <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                      <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Client ID</Text>
                      <TextInput
                        value={customOauthClientId}
                        onChangeText={setCustomOauthClientId}
                        placeholder="Optional OAuth Client ID"
                        placeholderTextColor={theme.textTertiary}
                        style={[styles.inputField, { color: theme.textPrimary }]}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                    {protocol === 'ms_graph' && (
                      <View style={styles.inputRowNoBorder}>
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Tenant ID</Text>
                        <TextInput
                          value={tenantId}
                          onChangeText={setTenantId}
                          placeholder="common"
                          placeholderTextColor={theme.textTertiary}
                          style={[styles.inputField, { color: theme.textPrimary }]}
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </View>
                    )}
                    <Text style={[styles.redirectNote, { color: theme.textTertiary }]}>
                      Redirect URI: {getOAuthRedirectUri()}
                    </Text>
                  </View>
                )}

                {isEwsProtocol && (
                  <View style={[styles.groupedCard, { backgroundColor: theme.sheetCard }]}>
                    <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                      <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Username</Text>
                      <TextInput
                        value={username}
                        onChangeText={setUsername}
                        placeholder="Optional DOMAIN\\user"
                        placeholderTextColor={theme.textTertiary}
                        style={[styles.inputField, { color: theme.textPrimary }]}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                    <View style={styles.inputRowNoBorder}>
                      <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>EWS URL</Text>
                      <TextInput
                        value={ewsUrl}
                        onChangeText={setEwsUrl}
                        placeholder="https://mail.company.com/EWS/Exchange.asmx"
                        placeholderTextColor={theme.textTertiary}
                        style={[styles.inputField, { color: theme.textPrimary }]}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                  </View>
                )}

                {protocol === 'imap' && (
                  <>
                    <View style={[styles.groupedCard, { backgroundColor: theme.sheetCard }]}>
                      <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>IMAP Host</Text>
                        <TextInput
                          value={imapHost}
                          onChangeText={setImapHost}
                          placeholder="imap.company.com"
                          placeholderTextColor={theme.textTertiary}
                          style={[styles.inputField, { color: theme.textPrimary }]}
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </View>
                      <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>IMAP Port</Text>
                        <TextInput
                          value={imapPort}
                          onChangeText={setImapPort}
                          keyboardType="number-pad"
                          style={[styles.inputField, { color: theme.textPrimary }]}
                        />
                      </View>
                      <Pressable
                        onPress={() => cycleSecurity(imapSecurity, setImapSecurity)}
                        style={styles.inputRowNoBorder}
                      >
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>IMAP TLS</Text>
                        <Text style={[styles.securityPill, { color: theme.accentBlue }]}>
                          {imapSecurity.toUpperCase()}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={[styles.groupedCard, { backgroundColor: theme.sheetCard }]}>
                      <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>SMTP Host</Text>
                        <TextInput
                          value={smtpHost}
                          onChangeText={setSmtpHost}
                          placeholder="smtp.company.com"
                          placeholderTextColor={theme.textTertiary}
                          style={[styles.inputField, { color: theme.textPrimary }]}
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </View>
                      <View style={[styles.inputRow, { borderBottomColor: theme.separator }]}>
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>SMTP Port</Text>
                        <TextInput
                          value={smtpPort}
                          onChangeText={setSmtpPort}
                          keyboardType="number-pad"
                          style={[styles.inputField, { color: theme.textPrimary }]}
                        />
                      </View>
                      <Pressable
                        onPress={() => cycleSecurity(smtpSecurity, setSmtpSecurity)}
                        style={styles.inputRowNoBorder}
                      >
                        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>SMTP TLS</Text>
                        <Text style={[styles.securityPill, { color: theme.accentBlue }]}>
                          {smtpSecurity.toUpperCase()}
                        </Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </View>
            </SmoothAccordion>
          </>
        )}
      </ScrollView>
      </LiquidGlassBackdrop>

      {/* Real Option C Progressive Top & Bottom Blur matching sheet surface seamlessly! */}
      <ProgressiveEdgeScrim theme={theme} edge="top" height={72} surfaceColor={theme.sheetGrouped} groupId="mail_onboarding" />
      <ProgressiveEdgeScrim theme={theme} edge="bottom" height={56} surfaceColor={theme.sheetGrouped} groupId="mail_onboarding" />
      <View pointerEvents="box-none" style={styles.floatingTopBar}>
        {step === 'email_entry' ? (
          onCancel ? (
            <AppleGlassCircleButton
              theme={theme}
              groupId="mail_onboarding"
              size={36}
              onPress={() => {
                Keyboard.dismiss();
                onCancel();
              }}
            >
              <SfMailIcon name="close" size={19} color={theme.textPrimary} />
            </AppleGlassCircleButton>
          ) : (
            <View style={{ width: 36 }} />
          )
        ) : (
          <AppleGlassCircleButton
            theme={theme}
            groupId="mail_onboarding"
            size={36}
            disabled={submitting}
            onPress={() => setStep(step === 'credentials' ? 'provider_list' : 'email_entry')}
          >
            <SfMailIcon name="chevron-back" size={19} color={theme.textPrimary} />
          </AppleGlassCircleButton>
        )}

        <View pointerEvents="none" style={styles.navTitleAbs}>
          <Text
            numberOfLines={1}
            style={[styles.navTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}
          >
            {step === 'provider_list'
              ? 'Add Account'
              : step === 'credentials'
                ? selectedBrandTitle || preset?.label.replace(' (Auto-Detect)', '') || 'Sign In'
                : ''}
          </Text>
        </View>

        {step === 'email_entry' ? (
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_onboarding"
            borderRadius={18}
            active={email.includes('@')}
            interactive
            onPress={handleEmailEntryNext}
            style={{ height: 36, paddingHorizontal: 16 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text
              style={[
                styles.nextPillText,
                {
                  color: email.includes('@') ? '#FFFFFF' : theme.accentBlue,
                  fontFamily: SF_FONT.semibold,
                },
              ]}
            >
              Next
            </Text>
          </AppleGlassCapsule>
        ) : step === 'credentials' ? (
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_onboarding"
            borderRadius={18}
            active
            interactive
            disabled={submitting}
            onPress={() => void handleConnect()}
            style={{ height: 36, paddingHorizontal: 16 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={[styles.nextPillText, { color: '#FFFFFF', fontFamily: SF_FONT.semibold }]}>
                Next
              </Text>
            )}
          </AppleGlassCapsule>
        ) : (
          <View style={{ width: 36 }} />
        )}
      </View>

      <IosGlassPopover
        visible={browserUrlNotice !== null}
        theme={theme}
        title="Open in Browser"
        subtitle={browserUrlNotice ?? ''}
        centered
        pillLayout
        onClose={() => setBrowserUrlNotice(null)}
        items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    height: 54,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  circleNavBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitleAbs: {
    position: 'absolute',
    left: 86,
    right: 86,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: { fontSize: 16.5, fontWeight: '600', textAlign: 'center', includeFontPadding: false },
  nextPillBtn: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextPillText: { fontSize: 15, fontWeight: '600', includeFontPadding: false },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 260,
  },
  emailEntryWrap: {
    paddingTop: 18,
    alignItems: 'center',
  },
  mailAppIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  entryHeroTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 26,
  },
  entryLabel: {
    alignSelf: 'flex-start',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 10,
    marginLeft: 4,
    includeFontPadding: false,
  },
  entryPillInput: {
    width: '100%',
    height: 50,
    borderRadius: 25,
    paddingHorizontal: 18,
    fontSize: 16,
    includeFontPadding: false,
  },
  chooseFromListWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignSelf: 'flex-start',
    marginTop: 12,
    marginLeft: 6,
  },
  entryHint: { fontSize: 13.5, lineHeight: 19 },
  entryHintLink: { fontSize: 13.5, fontWeight: '600', lineHeight: 19 },
  groupedCard: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  floatingTopBar: {
    position: 'absolute',
    top: 4,
    left: 0,
    right: 0,
    height: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 40,
  },
  appleSectionCaption: {
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 10,
    marginLeft: 6,
  },
  appleProviderCard: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  appleProviderRow: {
    minHeight: 62,
    paddingHorizontal: 18,
    paddingVertical: 11,
    justifyContent: 'center',
  },
  appleWordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleLetter: {
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  appleProviderSep: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 18,
  },
  providerRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  providerBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  providerBrandText: {
    fontSize: 16.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  providerSub: { fontSize: 12, marginTop: 2 },
  indentedDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 18,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentText: { fontSize: 12, fontWeight: '600', includeFontPadding: false },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 8,
    marginLeft: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inputRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    minHeight: 48,
  },
  inputLabel: {
    width: 88,
    fontSize: 15,
    fontWeight: '500',
  },
  inputField: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  securityPill: {
    fontSize: 14,
    fontWeight: '700',
  },
  helperNote: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 10,
    marginHorizontal: 6,
  },
  helperPillBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  helperPillText: { fontSize: 14.5, fontWeight: '600', includeFontPadding: false },
  redirectNote: { fontSize: 11, paddingHorizontal: 14, paddingVertical: 8 },
  advancedToggle: {
    marginTop: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  banner: {
    marginTop: 14,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  primaryButton: {
    marginTop: 20,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', includeFontPadding: false },
});



