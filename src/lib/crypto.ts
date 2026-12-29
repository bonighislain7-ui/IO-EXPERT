/**
 * Utilitaires Web Crypto :
 * - Hachage PBKDF2-SHA256 pour mots de passe locaux et code confidentiel
 * - Chiffrement AES-GCM 256-bit pour les notes confidentielles stockées dans IndexedDB
 * Aucun mot de passe ni clé de chiffrement en clair n'est jamais stocké.
 */

const ITERATIONS = 120_000;
export const ENC_PREFIX = 'ENC:v1:';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function hashPassword(password: string): Promise<{
  hash: string;
  salt: string;
  iterations: number;
}> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    hash: bytesToBase64(new Uint8Array(derivedBits)),
    salt: bytesToBase64(saltBytes),
    iterations: ITERATIONS,
  };
}

export async function verifyPassword(
  password: string,
  expectedHash: string,
  salt: string,
  iterations: number
): Promise<boolean> {
  const encoder = new TextEncoder();
  const saltBytes = base64ToBytes(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const computed = bytesToBase64(new Uint8Array(derivedBits));
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

/** Dérive une clé AES-GCM 256-bit en mémoire uniquement à partir du code confidentiel. */
export async function deriveConfidentialKey(
  passcode: string,
  saltBase64: string,
  iterations: number
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const saltBytes = base64ToBytes(saltBase64);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptConfidentialText(
  plaintext: string,
  key: CryptoKey
): Promise<string> {
  const trimmed = plaintext ?? '';
  if (!trimmed) return '';
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(trimmed);
  const cipherBuffer = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, encoded);
  return `${ENC_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

export async function decryptConfidentialText(
  stored: string,
  key: CryptoKey | null
): Promise<{text: string; locked: boolean; error?: boolean}> {
  if (!stored) return {text: '', locked: false};
  if (!stored.startsWith(ENC_PREFIX)) {
    // Valeur enregistrée avant activation du chiffrement : affichée uniquement si déverrouillé
    return key ? {text: stored, locked: false} : {text: '', locked: true};
  }
  if (!key) return {text: '', locked: true};
  try {
    const rest = stored.slice(ENC_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep <= 0) return {text: '', locked: false, error: true};
    const iv = base64ToBytes(rest.slice(0, sep));
    const cipherBytes = base64ToBytes(rest.slice(sep + 1));
    const plainBuffer = await crypto.subtle.decrypt(
      {name: 'AES-GCM', iv: toArrayBuffer(iv)},
      key,
      toArrayBuffer(cipherBytes)
    );
    return {text: new TextDecoder().decode(plainBuffer), locked: false};
  } catch {
    return {text: '', locked: true, error: true};
  }
}

export function isEncryptedValue(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(ENC_PREFIX));
}

export function getOrCreateDeviceId(): string {
  const key = 'io_expert_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `dev-${crypto.randomUUID()}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `dev-ephemeral-${crypto.randomUUID()}`;
  }
}
