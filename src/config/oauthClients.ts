/**
 * Developer-level OAuth 2.0 Public Client IDs (PKCE — no client secret needed on Android).
 * Injected cleanly at build time via EXPO_PUBLIC_* env vars / GitHub Secrets.
 */
export const OAUTH_PUBLIC_CLIENTS = {
  googleAndroidClientId: (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '').trim(),
  microsoftClientId: (process.env.EXPO_PUBLIC_MS_CLIENT_ID ?? '').trim(),
  microsoftTenantId: (process.env.EXPO_PUBLIC_MS_TENANT_ID ?? 'common').trim() || 'common',
} as const;

export function hasBuiltInGoogleOAuth(): boolean {
  return OAUTH_PUBLIC_CLIENTS.googleAndroidClientId.length > 0;
}

export function hasBuiltInMicrosoftOAuth(): boolean {
  return OAUTH_PUBLIC_CLIENTS.microsoftClientId.length > 0;
}
