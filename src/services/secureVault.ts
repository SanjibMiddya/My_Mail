import * as SecureStore from 'expo-secure-store';

export interface StoredAccountSecret {
  password?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  oauthClientId?: string;
  tenantId?: string;
}

function secretKey(accountId: string): string {
  const safe = accountId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `mymail_cred_${safe}`;
}

export async function saveAccountSecret(
  accountId: string,
  secret: StoredAccountSecret
): Promise<void> {
  await SecureStore.setItemAsync(secretKey(accountId), JSON.stringify(secret), {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function getAccountSecret(
  accountId: string
): Promise<StoredAccountSecret | null> {
  const raw = await SecureStore.getItemAsync(secretKey(accountId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredAccountSecret;
  } catch {
    return null;
  }
}

export async function deleteAccountSecret(accountId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(secretKey(accountId));
  } catch {
    // Ignore if already removed
  }
}
