import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptToken, prisma } from '@autopost/db';
import {
  computeHoursSincePublish,
  runAnalyticsSyncCycle,
} from '../src/analytics.js';

const TEST_KEY = crypto.randomBytes(32).toString('hex');

describe('Phase 8 worker 6h analytics sync & online_followers fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes elapsed hours since publish cleanly', () => {
    const published = new Date('2026-12-20T14:00:00Z');
    const later = new Date('2026-12-21T20:15:00Z'); // 30.25h
    expect(computeHoursSincePublish(published, later)).toBe(30);
  });

  it('syncs YouTube & Instagram metrics with real hoursSincePublish and falls back silently when online_followers < 100', async () => {
    process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY;
    const now = new Date('2026-12-22T12:00:00Z');
    const publishedAt = new Date('2026-12-21T06:00:00Z'); // 30h ago

    const ytAccount = {
      id: 'acc-yt',
      platform: 'youtube',
      externalId: 'UC-1',
      accessTokenEnc: encryptToken('yt-access'),
      refreshTokenEnc: encryptToken('yt-refresh'),
      status: 'ok',
    };

    const igAccount = {
      id: 'acc-ig',
      platform: 'instagram',
      externalId: '17841400',
      accessTokenEnc: encryptToken('ig-page-token'),
      refreshTokenEnc: null,
      status: 'ok',
    };

    vi.spyOn(prisma.postTarget, 'findMany').mockResolvedValueOnce([
      {
        id: 'tgt-yt',
        accountId: 'acc-yt',
        platform: 'youtube',
        platformVideoId: 'yt-vid-1',
        igMediaId: null,
        scheduledAt: publishedAt,
        account: ytAccount,
      },
      {
        id: 'tgt-ig',
        accountId: 'acc-ig',
        platform: 'instagram',
        platformVideoId: null,
        igMediaId: 'ig-media-1',
        scheduledAt: publishedAt,
        account: igAccount,
      },
    ] as never);

    vi.spyOn(prisma.socialAccount, 'findMany').mockResolvedValueOnce([
      igAccount,
    ] as never);

    const metricUpsertSpy = vi
      .spyOn(prisma.metric, 'upsert')
      .mockResolvedValue({} as never);
    const audienceUpsertSpy = vi
      .spyOn(prisma.audienceActivity, 'upsert')
      .mockResolvedValue({} as never);

    const result = await runAnalyticsSyncCycle({
      now,
      fetchYouTubeStats: vi.fn(async () => [
        { videoId: 'yt-vid-1', views: 2400, likes: 180, comments: 14 },
      ]),
      fetchInstagramInsights: vi.fn(async () => ({
        views: 5100,
        reach: 4300,
        likes: 340,
        comments: 21,
        saves: 64,
        shares: 45,
      })),
      // Simulate Meta error / unavailable for accounts under 100 followers
      fetchInstagramOnlineFollowers: vi.fn(async () => {
        throw new Error('(#100) Not enough followers for online_followers');
      }),
    });

    expect(result.syncedTargets).toBe(2);
    expect(result.audienceRows).toBe(0);
    expect(audienceUpsertSpy).not.toHaveBeenCalled();

    expect(metricUpsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          targetId_hoursSincePublish: {
            targetId: 'tgt-yt',
            hoursSincePublish: 30,
          },
        },
        create: expect.objectContaining({
          targetId: 'tgt-yt',
          hoursSincePublish: 30,
          views: 2400,
          likes: 180,
          comments: 14,
        }),
      })
    );

    expect(metricUpsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          targetId_hoursSincePublish: {
            targetId: 'tgt-ig',
            hoursSincePublish: 30,
          },
        },
        create: expect.objectContaining({
          targetId: 'tgt-ig',
          hoursSincePublish: 30,
          views: 5100,
          reach: 4300,
          likes: 340,
          comments: 21,
          saves: 64,
          shares: 45,
        }),
      })
    );
  });

  it('upserts online_followers audience activity when available', async () => {
    process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY;
    const igAccount = {
      id: 'acc-ig',
      platform: 'instagram',
      externalId: '17841400',
      accessTokenEnc: encryptToken('ig-page-token'),
      refreshTokenEnc: null,
      status: 'ok',
    };

    vi.spyOn(prisma.postTarget, 'findMany').mockResolvedValueOnce([]);
    vi.spyOn(prisma.socialAccount, 'findMany').mockResolvedValueOnce([
      igAccount,
    ] as never);
    const audienceUpsertSpy = vi
      .spyOn(prisma.audienceActivity, 'upsert')
      .mockResolvedValue({} as never);

    const result = await runAnalyticsSyncCycle({
      fetchInstagramOnlineFollowers: vi.fn(async () => [
        { weekday: 0, hourIst: 19, value: 420 },
        { weekday: 0, hourIst: 20, value: 510 },
      ]),
    });

    expect(result.audienceRows).toBe(2);
    expect(audienceUpsertSpy).toHaveBeenCalledTimes(2);
  });
});
