/**
 * Developer-level OAuth 2.0 Public Client IDs (PKCE — no client secret needed on Android).
 *
 * Leave empty to automatically hide OAuth console complexity and give users
 * a clean Email + App Password / Direct IMAP / Exchange EWS login flow.
 *
 * When you (the app developer) add your own public Client IDs here once,
 * ALL end-users will automatically see a 1-tap "Continue with Google" or
 * "Continue with Microsoft" button without ever touching any developer console.
 */
export const OAUTH_PUBLIC_CLIENTS = {
  googleAndroidClientId: '',
  microsoftClientId: '',
  microsoftTenantId: 'common',
} as const;

export function hasBuiltInGoogleOAuth(): boolean {
  return OAUTH_PUBLIC_CLIENTS.googleAndroidClientId.trim().length > 0;
}

export function hasBuiltInMicrosoftOAuth(): boolean {
  return OAUTH_PUBLIC_CLIENTS.microsoftClientId.trim().length > 0;
}
