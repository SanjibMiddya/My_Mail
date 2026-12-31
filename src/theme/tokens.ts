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

export const APPLE_TYPOGRAPHY = {
  largeTitle: {
    fontFamily: SF_FONT_FAMILIES.displayBold,
    fontSize: 34,
    fontWeight: '700' as const,
    lineHeight: 41,
    letterSpacing: -0.4,
    includeFontPadding: false,
  },
  inlineTitle: {
    fontFamily: SF_FONT_FAMILIES.semibold,
    fontSize: 17,
    fontWeight: '600' as const,
    lineHeight: 22,
    letterSpacing: -0.41,
    includeFontPadding: false,
  },
  sender: {
    fontFamily: SF_FONT_FAMILIES.semibold,
    fontSize: 17,
    fontWeight: '600' as const,
    lineHeight: 22,
    letterSpacing: -0.41,
    includeFontPadding: false,
  },
  body: {
    fontFamily: SF_FONT_FAMILIES.regular,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 20,
    letterSpacing: -0.24,
    includeFontPadding: false,
  },
  pill: {
    fontFamily: SF_FONT_FAMILIES.medium,
    fontSize: 13,
    fontWeight: '500' as const,
    letterSpacing: -0.08,
    includeFontPadding: false,
  },
} as const;

export const APPLE_PHYSICS = {
  navSpring: {
    damping: 38,
    stiffness: 420,
    mass: 1,
    overshootClamping: true,
  },
  peekSpring: {
    damping: 24,
    stiffness: 350,
    mass: 0.8,
  },
  scrollDecelerationRate: 0.998,
  edgeSwipeVelocity: 450,
  navDimOpacity: 0.14,
  fullSwipeWidthRatio: 0.65,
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
  textQuaternary: string;
  accentBlue: string;
  unreadDot: string;
  flagOrange: string;
  destructiveRed: string;
  archivePurple: string;
  swipeMore: string;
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
    canvasGrouped: '#1C1C1E',
    card: '#1C1C1E',
    cardElevated: '#2C2C2E',
    cardPressed: '#2C2C2E',
    sheetSurface: '#2C2C2E',
    sheetGrouped: '#1C1C1E',
    sheetCard: '#2C2C2E',
    sheetCardPressed: '#3A3A3C',
    separator: 'rgba(84, 84, 88, 0.65)',
    textPrimary: '#FFFFFF',
    textSecondary: '#8E8E93',
    textTertiary: '#8E8E93',
    textQuaternary: 'rgba(235, 235, 245, 0.30)',
    accentBlue: '#0A84FF',
    unreadDot: '#0A84FF',
    flagOrange: '#FF9F0A',
    destructiveRed: '#FF453A',
    archivePurple: '#FF9F0A',
    swipeMore: '#636366',
    successGreen: '#30D158',
    glassTint: 'rgba(28, 28, 30, 0.72)',
    glassTintHex: '#1C1C1E',
    glassTintAlpha: 0.72,
    glassFillTop: 'rgba(255, 255, 255, 0.12)',
    glassFillBottom: 'rgba(255, 255, 255, 0.03)',
    glassBorder: 'rgba(255, 255, 255, 0.16)',
    glassOuterRing: 'rgba(255, 255, 255, 0.16)',
    glassRimTop: 'rgba(255, 255, 255, 0.16)',
    glassRimBottom: 'rgba(255, 255, 255, 0.06)',
  },
  light: {
    mode: 'light',
    canvas: '#FFFFFF',
    canvasGrouped: '#F2F2F7',
    card: '#FFFFFF',
    cardElevated: '#FFFFFF',
    cardPressed: '#E5E5EA',
    sheetSurface: '#FFFFFF',
    sheetGrouped: '#F2F2F7',
    sheetCard: '#FFFFFF',
    sheetCardPressed: '#E5E5EA',
    separator: 'rgba(60, 60, 67, 0.29)',
    textPrimary: '#000000',
    textSecondary: '#8E8E93',
    textTertiary: '#8E8E93',
    textQuaternary: 'rgba(60, 60, 67, 0.30)',
    accentBlue: '#007AFF',
    unreadDot: '#007AFF',
    flagOrange: '#FF9500',
    destructiveRed: '#FF3B30',
    archivePurple: '#FF9500',
    swipeMore: '#8E8E93',
    successGreen: '#34C759',
    glassTint: 'rgba(255, 255, 255, 0.72)',
    glassTintHex: '#FFFFFF',
    glassTintAlpha: 0.72,
    glassFillTop: 'rgba(255, 255, 255, 0.72)',
    glassFillBottom: 'rgba(245, 245, 248, 0.48)',
    glassBorder: 'rgba(255, 255, 255, 0.55)',
    glassOuterRing: 'rgba(60, 60, 67, 0.12)',
    glassRimTop: 'rgba(255, 255, 255, 0.55)',
    glassRimBottom: 'rgba(60, 60, 67, 0.10)',
  },
};

export const AppleTheme = APPLE_MAIL_THEMES;
