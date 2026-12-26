import type { FontSource } from 'expo-font';

export const SF_PRO_FONT_ASSETS: Record<string, FontSource> = {
  'SFProText-Regular': require('../../assets/fonts/SF-Pro-Text-Regular.otf') as FontSource,
  'SFProText-Medium': require('../../assets/fonts/SF-Pro-Text-Medium.otf') as FontSource,
  'SFProText-Semibold': require('../../assets/fonts/SF-Pro-Text-Semibold.otf') as FontSource,
  'SFProText-Bold': require('../../assets/fonts/SF-Pro-Text-Bold.otf') as FontSource,
  'SFProDisplay-Semibold': require('../../assets/fonts/SF-Pro-Display-Semibold.otf') as FontSource,
  'SFProDisplay-Bold': require('../../assets/fonts/SF-Pro-Display-Bold.otf') as FontSource,
};

export const SF_FONT_FAMILIES = {
  regular: 'SFProText-Regular' as string | undefined,
  medium: 'SFProText-Medium' as string | undefined,
  semibold: 'SFProText-Semibold' as string | undefined,
  bold: 'SFProText-Bold' as string | undefined,
  displaySemibold: 'SFProDisplay-Semibold' as string | undefined,
  displayBold: 'SFProDisplay-Bold' as string | undefined,
} as const;
