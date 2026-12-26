import type { FlagColor } from '../types/mail';
import { SF_FONT_FAMILIES } from './sfProFonts';

export type MailThemeMode = 'dark' | 'light';

export const SF_FONT = SF_FONT_FAMILIES;

export const APPLE_FLAG_COLORS: Record<FlagColor, { label: string; hex: string }> = {
  orange: { label: 'Orange', hex: '#FF9F0A' },
  red: { label: 'Red', hex: '#FF453A' },
  purple: { label: 'Purple', hex: '#BF5AF2' },
  blue: { label: 'Blue', hex: '#0A84FF' },
  yellow: { label: 'Yellow', hex: '#FFD60A' },
  green: { label: 'Green', hex: '#30D158' },
  grey: { label: 'Grey', hex: '#8E8E93' },
};

export const APPLE_CATEGORY_COLORS = {
  primary: '#0A84FF',
  transactions: '#30D158',
  updates: '#5E5CE6',
  promotions: '#FF375F',
  all: '#636366',
} as const;

export interface MailThemeTokens {
  mode: MailThemeMode;
  canvas: string;
  canvasGrouped: string;
  card: string;
  cardElevated: string;
  cardPressed: string;
  sheetSurface: string;
  sheetGrouped: string;
  sheetCard: string;
  sheetCardPressed: string;
  separator: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  accentBlue: string;
  unreadDot: string;
  flagOrange: string;
  destructiveRed: string;
  archivePurple: string;
  successGreen: string;
  glassTint: string;
  glassTintHex: string;
  glassTintAlpha: number;
  glassFillTop: string;
  glassFillBottom: string;
  glassBorder: string;
  glassOuterRing: string;
  glassRimTop: string;
  glassRimBottom: string;
}

export const APPLE_MAIL_THEMES: Record<MailThemeMode, MailThemeTokens> = {
  dark: {
    mode: 'dark',
    canvas: '#000000',
    canvasGrouped: '#000000',
    card: '#1C1C1E',
    cardElevated: '#262629',
    cardPressed: '#2C2C2E',
    sheetSurface: '#1C1C1E',
    sheetGrouped: '#1C1C1E',
    sheetCard: '#2C2C2E',
    sheetCardPressed: '#3A3A3C',
    separator: 'rgba(84, 84, 88, 0.50)',
    textPrimary: '#FFFFFF',
    textSecondary: 'rgba(235, 235, 245, 0.62)',
    textTertiary: 'rgba(235, 235, 245, 0.36)',
    accentBlue: '#0A84FF',
    unreadDot: '#0A84FF',
    flagOrange: '#FF9F0A',
    destructiveRed: '#FF453A',
    archivePurple: '#AF52DE',
    successGreen: '#30D158',
    glassTint: 'rgba(34, 34, 38, 0.78)',
    glassTintHex: '#1C1C1E',
    glassTintAlpha: 0.22,
    glassFillTop: 'rgba(255, 255, 255, 0.10)',
    glassFillBottom: 'rgba(255, 255, 255, 0.02)',
    glassBorder: 'rgba(255, 255, 255, 0.16)',
    glassOuterRing: 'rgba(255, 255, 255, 0.18)',
    glassRimTop: 'rgba(255, 255, 255, 0.26)',
    glassRimBottom: 'rgba(255, 255, 255, 0.05)',
  },
  light: {
    mode: 'light',
    // Exact iOS 26 Apple Mail: Pure #FFFFFF for Inbox/Reader/Compose, #F2F2F7 for Mailboxes/Settings/Filters
    canvas: '#FFFFFF',
    canvasGrouped: '#F2F2F7',
    card: '#FFFFFF',
    cardElevated: '#FFFFFF',
    cardPressed: '#E5E5EA',
    sheetSurface: '#FFFFFF',
    sheetGrouped: '#F2F2F7',
    sheetCard: '#FFFFFF',
    sheetCardPressed: '#E5E5EA',
    separator: 'rgba(60, 60, 67, 0.22)',
    textPrimary: '#000000',
    textSecondary: 'rgba(60, 60, 67, 0.60)',
    textTertiary: 'rgba(60, 60, 67, 0.36)',
    accentBlue: '#007AFF',
    unreadDot: '#007AFF',
    flagOrange: '#FF9500',
    destructiveRed: '#FF3B30',
    archivePurple: '#AF52DE',
    successGreen: '#34C759',
    glassTint: 'rgba(250, 250, 252, 0.86)',
    glassTintHex: '#FFFFFF',
    glassTintAlpha: 0.32,
    glassFillTop: 'rgba(255, 255, 255, 0.72)',
    glassFillBottom: 'rgba(245, 245, 248, 0.42)',
    glassBorder: 'rgba(0, 0, 0, 0.08)',
    glassOuterRing: 'rgba(0, 0, 0, 0.09)',
    glassRimTop: 'rgba(255, 255, 255, 0.96)',
    glassRimBottom: 'rgba(0, 0, 0, 0.09)',
  },
};


