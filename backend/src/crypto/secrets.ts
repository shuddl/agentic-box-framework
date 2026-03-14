/**
 * Crypto helpers for encrypting/decrypting user secrets (e.g. API keys).
 *
 * Uses AES-256-GCM via the Web Crypto API. The encryption key is derived by
 * SHA-256-hashing the SECRETS_ENCRYPTION_KEY environment variable so that any
 * arbitrary-length passphrase becomes a valid 256-bit AES key.
 *
 * These functions depend only on the Web Crypto API and standard globals
 * (TextEncoder, btoa, atob) — no Node.js or Cloudflare-specific APIs beyond
 * the `Env` type for accessing the encryption key binding.
 */

import type { AppEnv } from '../env';

/** Minimal subset of AppEnv required by the crypto helpers. */
type Env = Pick<AppEnv, 'SECRETS_ENCRYPTION_KEY'>;

export async function encryptSecret(
  plaintext: string,
  env: Env
): Promise<{ ciphertext: string; iv: string }> {
  const key = await importSecretsKey(env);
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBytes }, key, encoded);
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(ivBytes),
  };
}

export async function decryptSecret(
  ciphertext: string,
  iv: string,
  env: Env
): Promise<string> {
  const key = await importSecretsKey(env);
  const cipherBytes = base64ToBytes(ciphertext);
  const ivBytes = base64ToBytes(iv);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, key, cipherBytes);
  return new TextDecoder().decode(decrypted);
}

export async function importSecretsKey(env: Env): Promise<CryptoKey> {
  if (!env.SECRETS_ENCRYPTION_KEY) {
    throw new Error('Missing SECRETS_ENCRYPTION_KEY');
  }
  const raw = new TextEncoder().encode(env.SECRETS_ENCRYPTION_KEY);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function base64ToBytes(input: string): Uint8Array {
  const binary = atob(input);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
