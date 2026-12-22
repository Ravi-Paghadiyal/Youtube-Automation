import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@autopost/db';
import {
  buildInstagramAuthUrl,
  buildYouTubeAuthUrl,
  connectInstagramFromCode,
  isInvalidGrantError,
} from '@/lib/oauth';

describe('Phase 2 OAuth helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds Google OAuth URL with offline access, consent, and select_account', () => {
    process.env.YT_CLIENT_ID = 'test-yt-client-id';
    process.env.YT_CLIENT_SECRET = 'test-yt-secret';
    process.env.YT_REDIRECT_URI = 'http://localhost:3000/api/oauth/youtube/callback';

    const url = new URL(buildYouTubeAuthUrl('state-123'));
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent select_account');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3000/api/oauth/youtube/callback'
    );
    expect(url.searchParams.get('state')).toBe('state-123');
  });

  it('builds Meta Facebook Login OAuth URL with instagram_content_publish', () => {
    process.env.META_APP_ID = '1234567890';
    process.env.META_REDIRECT_URI =
      'http://localhost:3000/api/oauth/instagram/callback';
    process.env.IG_GRAPH_VERSION = 'v27.0';

    const url = new URL(buildInstagramAuthUrl('meta-state-456'));
    expect(url.hostname).toBe('www.facebook.com');
    expect(url.pathname).toBe('/v27.0/dialog/oauth');
    expect(url.searchParams.get('scope')).toContain('instagram_content_publish');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3000/api/oauth/instagram/callback'
    );
  });

  it('stores non-expiring Page access token for Instagram without putting tokens in URLs', async () => {
    process.env.META_APP_ID = '1234567890';
    process.env.META_APP_SECRET = 'meta-secret-xyz';
    process.env.META_REDIRECT_URI =
      'http://localhost:3000/api/oauth/instagram/callback';
    process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');

    const fetchMock = vi
      .fn()
      // 1. short-lived token
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'short-user-tok' }), {
          status: 200,
        })
      )
      // 2. long-lived user token
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'long-user-tok', expires_in: 5184000 }),
          { status: 200 }
        )
      )
      // 3. /me/accounts with Page token and linked IG account
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'page-1',
                name: 'Origin Kahani Page',
                access_token: 'page-access-tok',
                instagram_business_account: {
                  id: '1784140000111',
                  username: 'originkahani.in',
                  name: 'Origin Kahani Reels',
                },
              },
            ],
          }),
          { status: 200 }
        )
      );

    vi.stubGlobal('fetch', fetchMock);

    const upsertSpy = vi
      .spyOn(prisma.socialAccount, 'upsert')
      .mockResolvedValue({} as never);

    const count = await connectInstagramFromCode({
      userId: 'user-admin-1',
      code: 'auth-code-999',
    });

    expect(count).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Verify no token or client_secret appears in any fetch URL
    for (const call of fetchMock.mock.calls) {
      const requestedUrl = String(call[0]);
      expect(requestedUrl).not.toContain('short-user-tok');
      expect(requestedUrl).not.toContain('long-user-tok');
      expect(requestedUrl).not.toContain('page-access-tok');
      expect(requestedUrl).not.toContain('meta-secret-xyz');
    }

    // Verify /me/accounts uses Authorization: Bearer header
    const accountsCallHeaders = fetchMock.mock.calls[2][1]?.headers as Record<
      string,
      string
    >;
    expect(accountsCallHeaders.Authorization).toBe('Bearer long-user-tok');

    // Verify Page token stored with expiresAt: null and tokenType: 'page_token'
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          platform: 'instagram',
          externalId: '1784140000111',
          tokenType: 'page_token',
          expiresAt: null,
          status: 'ok',
        }),
      })
    );
  });

  it('detects Google invalid_grant errors', () => {
    expect(isInvalidGrantError(new Error('invalid_grant'))).toBe(true);
    expect(
      isInvalidGrantError({ response: { data: { error: 'invalid_grant' } } })
    ).toBe(true);
    expect(isInvalidGrantError(new Error('network timeout'))).toBe(false);
  });
});
