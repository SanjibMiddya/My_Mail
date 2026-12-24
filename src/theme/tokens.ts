export type MailThemeMode = 'dark' | 'light';

export interface MailThemeTokens {
  mode: MailThemeMode;
  canvas: string;
  card: string;
  cardPressed: string;
  separator: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  accentBlue: string;
  unreadDot: string;
  flagOrange: string;
  destructiveRed: string;
  glassTint: string;
  glassBorder: string;
}

export const APPLE_MAIL_THEMES: Record<MailThemeMode, MailThemeTokens> = {
  dark: {
    mode: 'dark',
    canvas: '#000000',
    card: '#1C1C1E',
    cardPressed: '#2C2C2E',
    separator: 'rgba(84, 84, 88, 0.65)',
    textPrimary: '#FFFFFF',
    textSecondary: 'rgba(235, 235, 245, 0.60)',
    textTertiary: 'rgba(235, 235, 245, 0.35)',
    accentBlue: '#0A84FF',
    unreadDot: '#0A84FF',
    flagOrange: '#FF9F0A',
    destructiveRed: '#FF453A',
    glassTint: 'rgba(28, 28, 30, 0.72)',
    glassBorder: 'rgba(255, 255, 255, 0.14)',
  },
  light: {
    mode: 'light',
    canvas: '#F2F2F7',
    card: '#FFFFFF',
    cardPressed: '#E5E5EA',
    separator: 'rgba(60, 60, 67, 0.22)',
    textPrimary: '#000000',
    textSecondary: 'rgba(60, 60, 67, 0.60)',
    textTertiary: 'rgba(60, 60, 67, 0.35)',
    accentBlue: '#007AFF',
    unreadDot: '#007AFF',
    flagOrange: '#FF9500',
    destructiveRed: '#FF3B30',
    glassTint: 'rgba(255, 255, 255, 0.76)',
    glassBorder: 'rgba(0, 0, 0, 0.08)',
  },
};
