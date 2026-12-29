import Constants from 'expo-constants';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import type { MailProtocolType, MailProviderId } from '../types/mail';

WebBrowser.maybeCompleteAuthSession();

export interface OAuthTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

function getDiscovery(
  provider: MailProviderId,
  tenantId?: string
): AuthSession.DiscoveryDocument | null {
  if (provider === 'gmail') {
    return {
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
      revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
    };
  }
  if (provider === 'exchange_online' || provider === 'exchange_ews') {
    const tenant = (tenantId ?? '').trim() || 'common';
    return {
      authorizationEndpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
      tokenEndpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    };
  }
  return null;
}

function getScopes(provider: MailProviderId, protocol: MailProtocolType): string[] {
  if (provider === 'gmail') {
    return protocol === 'gmail_api'
      ? [
          'https://www.googleapis.com/auth/gmail.modify',
          'https://www.googleapis.com/auth/gmail.send',
          'https://www.googleapis.com/auth/gmail.labels',
          'email',
          'profile',
        ]
      : ['https://mail.google.com/', 'email', 'profile'];
  }
  if (provider === 'exchange_online' || provider === 'exchange_ews') {
    return protocol === 'ms_graph'
      ? [
          'https://graph.microsoft.com/Mail.ReadWrite',
          'https://graph.microsoft.com/Mail.Send',
          'https://graph.microsoft.com/User.Read',
          'offline_access',
          'openid',
          'email',
        ]
      : [
          'https://outlook.office.com/IMAP.AccessAsUser.All',
          'https://outlook.office.com/SMTP.Send',
          'offline_access',
          'openid',
          'email',
        ];
  }
  return [];
}

export function getOAuthRedirectUri(): string {
  const rawScheme = Constants.expoConfig?.scheme;
  const activeScheme =
    (Array.isArray(rawScheme) ? rawScheme[0] : rawScheme)?.trim() || 'mymail';
  return AuthSession.makeRedirectUri({
    scheme: activeScheme,
    path: 'oauth',
  });
}

export async function signInWithOAuthPKCE(params: {
  provider: MailProviderId;
  protocol: MailProtocolType;
  clientId: string;
  tenantId?: string;
  loginHint?: string;
}): Promise<OAuthTokenBundle> {
  const discovery = getDiscovery(params.provider, params.tenantId);
  const scopes = getScopes(params.provider, params.protocol);
  if (!discovery || scopes.length === 0) {
    throw new Error(`OAuth 2.0 is not configured for ${params.provider}.`);
  }

  const cleanClientId = params.clientId.trim();
  if (!cleanClientId) {
    throw new Error(
      'Enter your OAuth 2.0 Client ID (Google Cloud or Azure App Registration), or switch to IMAP / App Password.'
    );
  }

  const redirectUri = getOAuthRedirectUri();
  const extraParams: Record<string, string> =
    params.provider === 'gmail'
      ? { access_type: 'offline', prompt: 'consent' }
      : { prompt: 'select_account' };

  if (params.loginHint && params.loginHint.trim()) {
    extraParams.login_hint = params.loginHint.trim();
  }

  const request = new AuthSession.AuthRequest({
    clientId: cleanClientId,
    scopes,
    redirectUri,
    usePKCE: true,
    extraParams,
  });

  const result = await request.promptAsync(discovery);
  if (result.type !== 'success' || !result.params.code) {
    if (result.type === 'cancel' || result.type === 'dismiss') {
      throw new Error('OAuth sign-in was canceled.');
    }
    throw new Error(
      result.type === 'error'
        ? result.error?.message ?? 'OAuth authentication failed.'
        : 'OAuth sign-in did not return an authorization code.'
    );
  }

  const tokenResult = await AuthSession.exchangeCodeAsync(
    {
      clientId: cleanClientId,
      code: result.params.code,
      redirectUri,
      extraParams: request.codeVerifier
        ? { code_verifier: request.codeVerifier }
        : undefined,
    },
    discovery
  );

  const expiresAt = tokenResult.expiresIn
    ? Date.now() + tokenResult.expiresIn * 1000 - 60_000
    : undefined;

  return {
    accessToken: tokenResult.accessToken,
    refreshToken: tokenResult.refreshToken,
    expiresAt,
  };
}

export async function refreshOAuthAccessToken(params: {
  provider: MailProviderId;
  clientId: string;
  refreshToken: string;
  tenantId?: string;
}): Promise<OAuthTokenBundle> {
  const discovery = getDiscovery(params.provider, params.tenantId);
  if (!discovery) {
    throw new Error(`OAuth refresh is unavailable for ${params.provider}.`);
  }

  const tokenResult = await AuthSession.refreshAsync(
    {
      clientId: params.clientId,
      refreshToken: params.refreshToken,
    },
    discovery
  );

  const expiresAt = tokenResult.expiresIn
    ? Date.now() + tokenResult.expiresIn * 1000 - 60_000
    : undefined;

  return {
    accessToken: tokenResult.accessToken,
    refreshToken: tokenResult.refreshToken ?? params.refreshToken,
    expiresAt,
  };
}
