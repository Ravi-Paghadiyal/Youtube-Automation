import { describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { encryptToken, prisma } from '@autopost/db';
import { refreshSingleAccount } from '../src/token-refresh.js';

describe('Worker token refresh', () => {
  it('marks YouTube account reconnect_needed when refresh fails with invalid_grant', async () => {
    process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    const encRefresh = encryptToken('fake-refresh-token');

    const updateSpy = vi
      .spyOn(prisma.socialAccount, 'update')
      .mockImplementation((async (args: {
        data: { lastError?: string | null; status?: 'ok' | 'expiring' | 'reconnect_needed' };
      }) => ({
        id: 'acc-1',
        userId: 'user-1',
        platform: 'youtube',
        externalId: 'UC123',
        name: 'Test YT',
        handle: '@testyt',
        avatarUrl: null,
        accessTokenEnc: encryptToken('old-access'),
        refreshTokenEnc: encRefresh,
        tokenType: 'oauth_refresh',
        isTestingApp: true,
        expiresAt: null,
        refreshTokenExpiresAt: new Date(),
        lastRefreshedAt: null,
        lastError: args.data.lastError ?? null,
        status: args.data.status ?? 'reconnect_needed',
        defaultSlotIst: '18:00',
        metadataJson: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })) as never);

    const account = {
      id: 'acc-1',
      userId: 'user-1',
      platform: 'youtube' as const,
      externalId: 'UC123',
      name: 'Test YT',
      handle: '@testyt',
      avatarUrl: null,
      accessTokenEnc: encryptToken('old-access'),
      refreshTokenEnc: encRefresh,
      tokenType: 'oauth_refresh',
      isTestingApp: true,
      expiresAt: null,
      refreshTokenExpiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      lastRefreshedAt: null,
      lastError: null,
      status: 'ok' as const,
      defaultSlotIst: '18:00',
      metadataJson: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const updated = await refreshSingleAccount(account, {
      refreshYouTube: async () => {
        const err = new Error('invalid_grant: Token has been expired or revoked.');
        throw err;
      },
    });

    expect(updated.status).toBe('reconnect_needed');
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'acc-1' },
        data: expect.objectContaining({
          status: 'reconnect_needed',
        }),
      })
    );

    updateSpy.mockRestore();
  });

  it('marks Instagram account reconnect_needed on Meta OAuth error 190', async () => {
    process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    const encAccess = encryptToken('fake-page-token');

    const updateSpy = vi
      .spyOn(prisma.socialAccount, 'update')
      .mockImplementation((async (args: {
        data: { lastError?: string | null; status?: 'ok' | 'expiring' | 'reconnect_needed' };
      }) => ({
        id: 'acc-ig',
        userId: 'user-1',
        platform: 'instagram',
        externalId: '17841400',
        name: 'Test IG',
        handle: '@testig',
        avatarUrl: null,
        accessTokenEnc: encAccess,
        refreshTokenEnc: null,
        tokenType: 'page_token',
        isTestingApp: false,
        expiresAt: null,
        refreshTokenExpiresAt: null,
        lastRefreshedAt: null,
        lastError: args.data.lastError ?? null,
        status: args.data.status ?? 'reconnect_needed',
        defaultSlotIst: '19:30',
        metadataJson: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })) as never);

    const account = {
      id: 'acc-ig',
      userId: 'user-1',
      platform: 'instagram' as const,
      externalId: '17841400',
      name: 'Test IG',
      handle: '@testig',
      avatarUrl: null,
      accessTokenEnc: encAccess,
      refreshTokenEnc: null,
      tokenType: 'page_token',
      isTestingApp: false,
      expiresAt: null,
      refreshTokenExpiresAt: null,
      lastRefreshedAt: null,
      lastError: null,
      status: 'ok' as const,
      defaultSlotIst: '19:30',
      metadataJson: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const updated = await refreshSingleAccount(account, {
      checkInstagram: async () => ({
        ok: false,
        statusCode: 400,
        errorCode: 190,
        errorMessage: 'Error validating access token',
      }),
    });

    expect(updated.status).toBe('reconnect_needed');
    updateSpy.mockRestore();
  });
});
