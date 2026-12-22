import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptToken, prisma } from '@autopost/db';
import { publishTargetById } from '../src/publish.js';
import { recoverScheduledTargets, type RecoveryQueueLike } from '../src/recovery.js';

const TEST_KEY = crypto.randomBytes(32).toString('hex');

describe('Phase 4 worker retry backoff & startup recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps status processing on intermediate retry attempts and marks failed + alerts on final attempt', async () => {
    process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY;
    const target = {
      id: 'tgt-retry',
      postId: 'post-1',
      accountId: 'acc-1',
      platform: 'youtube',
      optionsJson: { ytTitle: 'Retry test' },
      scheduledAt: new Date(),
      status: 'uploading',
      currentStep: 'queued',
      platformVideoId: null,
      igContainerId: null,
      igMediaId: null,
      permalink: null,
      error: null,
      attempts: 0,
      audioMode: 'original',
      musicTrackId: null,
      igAudioId: null,
      audioStartSec: 0,
      audioEndSec: null,
      fadeInSec: 1,
      fadeOutSec: 1.5,
      ducking: true,
      audioVolume: 100,
      videoVolume: 100,
      renderedVariantKey: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      post: {
        id: 'post-1',
        title: 'Retry test',
        caption: '',
        hashtags: [],
        mediaId: 'm1',
        createdById: 'u1',
        createdAt: new Date(),
        updatedAt: new Date(),
        media: {
          id: 'm1',
          storageKey: 'uploads/v.mp4',
          title: 'Retry test',
          sizeBytes: BigInt(100),
          durationSec: 20,
          width: 1080,
          height: 1920,
          checksum: null,
          source: 'upload',
          kitReelName: null,
          hookLine: null,
          suggestedCopyJson: null,
          createdAt: new Date(),
        },
      },
      account: {
        id: 'acc-1',
        userId: 'u1',
        platform: 'youtube',
        externalId: 'UC1',
        name: 'YT',
        handle: '@yt',
        avatarUrl: null,
        accessTokenEnc: encryptToken('a'),
        refreshTokenEnc: encryptToken('r'),
        tokenType: 'oauth_refresh',
        isTestingApp: true,
        expiresAt: null,
        refreshTokenExpiresAt: null,
        lastRefreshedAt: null,
        lastError: null,
        status: 'ok',
        defaultSlotIst: '18:00',
        metadataJson: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    };

    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    const updateSpy = vi
      .spyOn(prisma.postTarget, 'update')
      .mockResolvedValue(target as never);
    vi.spyOn(prisma.quotaUsage, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);
    const sendAlert = vi.fn().mockResolvedValue(undefined);

    const failingUpload = async () => {
      throw new Error('Temporary 503 error');
    };

    // Attempt 1 of 3: stays processing (retrying), does not alert yet
    await expect(
      publishTargetById('tgt-retry', {
        getReadStream: async () => {
          const { Readable } = await import('node:stream');
          return Readable.from(Buffer.from('x'));
        },
        uploadYouTube: failingUpload,
        attemptNumber: 1,
        maxAttempts: 3,
        sendAlert,
      })
    ).rejects.toThrow('Temporary 503 error');

    expect(updateSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'processing',
          currentStep: 'retrying_1_of_3',
        }),
      })
    );
    expect(sendAlert).not.toHaveBeenCalled();

    // Attempt 3 of 3: marks failed and triggers alert
    await expect(
      publishTargetById('tgt-retry', {
        getReadStream: async () => {
          const { Readable } = await import('node:stream');
          return Readable.from(Buffer.from('x'));
        },
        uploadYouTube: failingUpload,
        attemptNumber: 3,
        maxAttempts: 3,
        sendAlert,
      })
    ).rejects.toThrow('Temporary 503 error');

    expect(updateSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          currentStep: 'failed',
        }),
      })
    );
    expect(sendAlert).toHaveBeenCalledTimes(1);
  });

  it('recovers future and within-grace missed targets, and marks >2h missed targets failed', async () => {
    const now = new Date('2026-12-22T14:00:00.000Z');
    const futureAt = new Date(now.getTime() + 60 * 60_000); // +1h
    const recentMissedAt = new Date(now.getTime() - 30 * 60_000); // -30m (<= 2h)
    const oldMissedAt = new Date(now.getTime() - 180 * 60_000); // -3h (> 2h)

    vi.spyOn(prisma.appSetting, 'findUnique').mockResolvedValue({
      id: 'default',
      timezone: 'Asia/Kolkata',
      kitDir: '',
      defaultYtPrivacy: 'private',
      youtubeSlotIst: '18:00',
      instagramSlotIst: '19:30',
      weekendSlotIst: '20:30',
      alertsTelegramEnabled: false,
      alertsTelegramHandle: '',
      alertsEmailEnabled: false,
      alertsEmailAddress: '',
      autopilotEnabled: false,
      autopilotApproveFirst: true,
      autopilotMaxPerDay: 2,
      missedJobPolicy: 'run_late',
      missedGraceMinutes: 120,
      updatedAt: now,
    });

    vi.spyOn(prisma.postTarget, 'findMany').mockResolvedValue([
      {
        id: 't-future',
        platform: 'youtube',
        scheduledAt: futureAt,
        status: 'scheduled',
        post: { title: 'Future Post' },
        account: { handle: '@yt' },
      },
      {
        id: 't-recent',
        platform: 'instagram',
        scheduledAt: recentMissedAt,
        status: 'scheduled',
        post: { title: 'Recent Missed Post' },
        account: { handle: '@ig' },
      },
      {
        id: 't-old',
        platform: 'instagram',
        scheduledAt: oldMissedAt,
        status: 'scheduled',
        post: { title: 'Old Missed Post' },
        account: { handle: '@ig' },
      },
    ] as never);

    const updateSpy = vi
      .spyOn(prisma.postTarget, 'update')
      .mockResolvedValue({} as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const added: Array<{ jobId: string; delay: number }> = [];
    const fakeQueue: RecoveryQueueLike = {
      getJob: vi.fn(async () => null),
      add: vi.fn(async (_name, _data, opts) => {
        added.push({ jobId: opts.jobId, delay: opts.delay });
        return {};
      }),
    };
    const sendAlert = vi.fn().mockResolvedValue(undefined);

    const result = await recoverScheduledTargets({
      publishQueue: fakeQueue,
      now,
      sendAlert,
    });

    expect(result).toEqual({
      requeuedFuture: 1,
      requeuedLate: 1,
      markedMissed: 1,
    });

    expect(added).toEqual([
      { jobId: 'publish-t-future', delay: 60 * 60_000 },
      { jobId: 'publish-t-recent', delay: 0 },
    ]);

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 't-old' },
        data: expect.objectContaining({
          status: 'failed',
          error: 'missed while worker was offline',
        }),
      })
    );
    expect(sendAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Old Missed Post',
        error: 'missed while worker was offline',
      })
    );
  });
});
