import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import {
  decryptToken,
  encryptToken,
  hashPassword,
  verifyPassword,
} from '../src/crypto.js';
import { computeTokenHealth } from '../src/health.js';

const TEST_KEY = crypto.randomBytes(32).toString('hex');

describe('Token AES-256-GCM encryption', () => {
  it('encrypts and decrypts round-trip with random IVs', () => {
    const secret = 'ya29.test-refresh-token-value';
    const c1 = encryptToken(secret, TEST_KEY);
    const c2 = encryptToken(secret, TEST_KEY);

    expect(c1).not.toBe(secret);
    expect(c1).not.toBe(c2);
    expect(decryptToken(c1, TEST_KEY)).toBe(secret);
    expect(decryptToken(c2, TEST_KEY)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const enc = encryptToken('secret-token', TEST_KEY);
    const parts = enc.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptToken(parts.join(':'), TEST_KEY)).toThrow();
  });

  it('hashes and verifies admin passwords', () => {
    const hash = hashPassword('super-secure-pass');
    expect(verifyPassword('super-secure-pass', hash)).toBe(true);
    expect(verifyPassword('wrong-pass', hash)).toBe(false);
  });
});

describe('Token health calculation', () => {
  const now = new Date('2026-12-22T12:00:00.000Z');

  it('labels YouTube Testing mode refresh tokens with Testing mode suffix', () => {
    const fiveDaysLater = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
    const res = computeTokenHealth({
      platform: 'youtube',
      tokenType: 'oauth_refresh',
      isTestingApp: true,
      expiresAt: null,
      refreshTokenExpiresAt: fiveDaysLater,
      now,
    });
    expect(res.status).toBe('ok');
    expect(res.daysUntilExpiry).toBe(5);
    expect(res.expiryLabel).toBe('expires in 5 days (Testing mode)');
  });

  it('marks YouTube account expiring when <= 2 days left in Testing mode', () => {
    const oneDayLater = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
    const res = computeTokenHealth({
      platform: 'youtube',
      tokenType: 'oauth_refresh',
      isTestingApp: true,
      expiresAt: null,
      refreshTokenExpiresAt: oneDayLater,
      now,
    });
    expect(res.status).toBe('expiring');
    expect(res.expiryLabel).toBe('expires in 1 day (Testing mode)');
  });

  it('marks account reconnect_needed when statusOverride is reconnect_needed', () => {
    const res = computeTokenHealth({
      platform: 'youtube',
      tokenType: 'oauth_refresh',
      isTestingApp: true,
      expiresAt: null,
      refreshTokenExpiresAt: new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000),
      statusOverride: 'reconnect_needed',
      now,
    });
    expect(res.status).toBe('reconnect_needed');
  });

  it('treats Instagram Page tokens with null expiry as healthy / never expires', () => {
    const res = computeTokenHealth({
      platform: 'instagram',
      tokenType: 'page_token',
      isTestingApp: false,
      expiresAt: null,
      refreshTokenExpiresAt: null,
      now,
    });
    expect(res.status).toBe('ok');
    expect(res.daysUntilExpiry).toBeNull();
    expect(res.expiryLabel).toBe('Never expires (Page token)');
  });
});
