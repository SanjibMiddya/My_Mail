import type { MailSecurityMode } from '../../modules/angus-mail';
import { hasBuiltInGoogleOAuth, hasBuiltInMicrosoftOAuth } from '../config/oauthClients';
import type { MailProtocolType, MailProviderId } from '../types/mail';

export interface MailProviderPreset {
  id: MailProviderId;
  label: string;
  subtitle: string;
  badgeColor: string;
  defaultProtocol: MailProtocolType;
  supportedProtocols: MailProtocolType[];
  imapHost: string;
  imapPort: number;
  imapSecurity: MailSecurityMode;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: MailSecurityMode;
  defaultEwsUrl: string;
  appPasswordUrl?: string;
  quickSteps: string;
}

export function getMailProviderPresets(): MailProviderPreset[] {
  return [
    {
      id: 'gmail',
      label: 'Google (Gmail)',
      subtitle: hasBuiltInGoogleOAuth()
        ? '1-Tap Google Sign-In or App Password'
        : 'Simple Email + Google App Password (Zero setup)',
      badgeColor: '#EA4335',
      defaultProtocol: hasBuiltInGoogleOAuth() ? 'gmail_api' : 'imap',
      supportedProtocols: hasBuiltInGoogleOAuth() ? ['gmail_api', 'imap'] : ['imap', 'gmail_api'],
      imapHost: 'imap.gmail.com',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecurity: 'ssl',
      defaultEwsUrl: '',
      appPasswordUrl: 'https://myaccount.google.com/apppasswords',
      quickSteps:
        'Tap "Get App Password" below -> type "My Mail" -> copy the 16-letter code and paste it here. Works instantly with zero console setup.',
    },
    {
      id: 'exchange_online',
      label: 'Microsoft Exchange / 365 / Outlook',
      subtitle: hasBuiltInMicrosoftOAuth()
        ? '1-Tap Microsoft Sign-In (Exchange Online / Outlook)'
        : 'Outlook.com, Hotmail, Office 365 (No MDM)',
      badgeColor: '#0A84FF',
      defaultProtocol: hasBuiltInMicrosoftOAuth() ? 'ms_graph' : 'imap',
      supportedProtocols: hasBuiltInMicrosoftOAuth() ? ['ms_graph', 'imap'] : ['imap', 'ms_graph'],
      imapHost: 'outlook.office365.com',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: 'smtp.office365.com',
      smtpPort: 587,
      smtpSecurity: 'starttls',
      defaultEwsUrl: 'https://outlook.office365.com/EWS/Exchange.asmx',
      appPasswordUrl: 'https://account.live.com/proofs/manage/additional',
      quickSteps:
        'Enter your Microsoft/Outlook email & password (or App Password if 2FA is on). Supports both personal Outlook and work Microsoft 365.',
    },
    {
      id: 'exchange_ews',
      label: 'Microsoft Exchange (Corporate Server)',
      subtitle: 'Work Exchange EWS without Intune / MDM',
      badgeColor: '#0078D4',
      defaultProtocol: 'exchange_ews',
      supportedProtocols: ['exchange_ews', 'imap'],
      imapHost: '',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: '',
      smtpPort: 587,
      smtpSecurity: 'starttls',
      defaultEwsUrl: '',
      quickSteps:
        'Type your work email & password — My Mail auto-guesses your Exchange EWS URL, or adjust it in Advanced Settings if your IT uses a custom host.',
    },
    {
      id: 'icloud',
      label: 'iCloud Mail',
      subtitle: 'icloud.com, me.com, mac.com',
      badgeColor: '#5AC8FA',
      defaultProtocol: 'imap',
      supportedProtocols: ['imap'],
      imapHost: 'imap.mail.me.com',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: 'smtp.mail.me.com',
      smtpPort: 587,
      smtpSecurity: 'starttls',
      defaultEwsUrl: '',
      appPasswordUrl: 'https://appleid.apple.com/account/manage',
      quickSteps:
        'Tap "Get App Password" -> Sign-In and Security -> App-Specific Passwords -> generate one for My Mail.',
    },
    {
      id: 'yahoo',
      label: 'Yahoo Mail',
      subtitle: 'yahoo.com, ymail.com, yahoo.co.in',
      badgeColor: '#AF52DE',
      defaultProtocol: 'imap',
      supportedProtocols: ['imap'],
      imapHost: 'imap.mail.yahoo.com',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: 'smtp.mail.yahoo.com',
      smtpPort: 465,
      smtpSecurity: 'ssl',
      defaultEwsUrl: '',
      appPasswordUrl: 'https://login.yahoo.com/myaccount/security/',
      quickSteps:
        'Tap "Get App Password" -> Account Security -> Generate app password -> paste here.',
    },
    {
      id: 'zoho',
      label: 'Zoho Mail',
      subtitle: 'zoho.in, zoho.com & Zoho Workplace',
      badgeColor: '#30D158',
      defaultProtocol: 'imap',
      supportedProtocols: ['imap'],
      imapHost: 'imap.zoho.in',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: 'smtp.zoho.in',
      smtpPort: 465,
      smtpSecurity: 'ssl',
      defaultEwsUrl: '',
      appPasswordUrl: 'https://accounts.zoho.in/home#security/security_pwd',
      quickSteps:
        'Enter your Zoho email and password (or App Password if MFA is enabled). Automatically detects zoho.in vs zoho.com.',
    },
    {
      id: 'custom',
      label: 'Other / Work Mail (Auto-Detect)',
      subtitle: 'Zimbra, cPanel, Fastmail, Company Domain',
      badgeColor: '#FF9F0A',
      defaultProtocol: 'imap',
      supportedProtocols: ['imap', 'exchange_ews'],
      imapHost: '',
      imapPort: 993,
      imapSecurity: 'ssl',
      smtpHost: '',
      smtpPort: 587,
      smtpSecurity: 'starttls',
      defaultEwsUrl: '',
      quickSteps:
        'Just enter your work email & password. Server hosts auto-fill from your domain, and you can tweak IMAP/SMTP ports anytime under Server Settings.',
    },
  ];
}

export function protocolLabel(protocol: MailProtocolType): string {
  switch (protocol) {
    case 'gmail_api':
      return 'Google OAuth';
    case 'ms_graph':
      return 'Microsoft OAuth';
    case 'exchange_ews':
      return 'Exchange EWS';
    case 'imap':
      return 'Direct Mail';
  }
}

export function getPresetById(id: MailProviderId): MailProviderPreset {
  const list = getMailProviderPresets();
  const found = list.find((p) => p.id === id);
  return found ?? list[list.length - 1]!;
}

export function suggestHostsFromEmail(email: string): {
  imapHost: string;
  smtpHost: string;
  ewsUrl: string;
} {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return { imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com', ewsUrl: '' };
  }
  if (domain === 'zoho.com') {
    return { imapHost: 'imap.zoho.com', smtpHost: 'smtp.zoho.com', ewsUrl: '' };
  }
  if (domain === 'zoho.in' || domain === 'zohomail.in') {
    return { imapHost: 'imap.zoho.in', smtpHost: 'smtp.zoho.in', ewsUrl: '' };
  }
  if (
    domain === 'shriramfinance.me' ||
    domain === 'shriramfinance.in' ||
    domain === 'shriramgi.com' ||
    domain === 'shriram.com'
  ) {
    return {
      imapHost: 'shriramfinance.icewarpcloud.in',
      smtpHost: 'shriramfinance.icewarpcloud.in',
      ewsUrl: '',
    };
  }
  if (domain.includes('.')) {
    return {
      imapHost: `mail.${domain}`,
      smtpHost: `mail.${domain}`,
      ewsUrl: `https://mail.${domain}/EWS/Exchange.asmx`,
    };
  }
  return { imapHost: '', smtpHost: '', ewsUrl: '' };
}



