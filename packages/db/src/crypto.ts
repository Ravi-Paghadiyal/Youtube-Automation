import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const KEY_BYTES = 32;
const TOKEN_PREFIX = 'v1';

export function parseEncryptionKey(rawKey?: string): Buffer {
  const keyStr = (rawKey ?? process.env.TOKEN_ENCRYPTION_KEY ?? '').trim();
  if (!keyStr) {
    throw new Error('TOKEN_ENCRYPTION_KEY is required');
  }

  let keyBuf: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(keyStr)) {
    keyBuf = Buffer.from(keyStr, 'hex');
  } else {
    keyBuf = Buffer.from(keyStr, 'base64');
  }

  if (keyBuf.length !== KEY_BYTES) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex chars or 44-char base64)'
    );
  }
  return keyBuf;
}

export function encryptToken(plaintext: string, rawKey?: string): string {
  const key = parseEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${TOKEN_PREFIX}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptToken(payload: string, rawKey?: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== TOKEN_PREFIX) {
    throw new Error('Invalid encrypted token format');
  }

  const key = parseEncryptionKey(rawKey);
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hexHash] = storedHash.split(':');
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}
