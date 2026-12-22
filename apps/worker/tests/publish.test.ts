import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptToken, prisma } from '@autopost/db';
import { publishTargetById } from '../src/publish.js';

const TEST_KEY = crypto.randomBytes(32).toString('hex');

function makeBaseTarget(overrides: Record<string, unknown> = {}) {
  process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY;
  return {
    id: 'tgt-1',
    postId: 'post-1',
    accountId: 'acc-1',
    platform: 'youtube',
    optionsJson: {
      ytTitle: 'Chai Origin #Shorts',
      ytDescription: 'Short history',
      ytPrivacy: 'private',
      ytMadeForKids: false,
      ytSyntheticMedia: true,
    },
    scheduledAt: new Date('2026-12-22T14:00:00.000Z'),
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
    audioVolume: 100,
    videoVolume: 100,
    renderedVariantKey: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    post: {
      id: 'post-1',
      title: 'Chai Origin',
      caption: 'Chai caption',
      hashtags: ['#chai'],
      mediaId: 'media-1',
      createdById: 'user-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      media: {
        id: 'media-1',
        storageKey: 'uploads/chai.mp4',
        title: 'Chai Origin',
        sizeBytes: BigInt(1024),
        durationSec: 45,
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
      userId: 'user-1',
      platform: 'youtube',
      externalId: 'UC123',
      name: 'Origin Kahani',
      handle: '@originkahani',
      avatarUrl: null,
      accessTokenEnc: encryptToken('yt-access-tok'),
      refreshTokenEnc: encryptToken('yt-refresh-tok'),
      tokenType: 'oauth_refresh',
      isTestingApp: true,
      expiresAt: null,
      refreshTokenExpiresAt: new Date(Date.now() + 5 * 86400_000),
      lastRefreshedAt: null,
      lastError: null,
      status: 'ok',
      defaultSlotIst: '18:00',
      metadataJson: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  };
}

describe('Phase 3 idempotent publishers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uploads YouTube video with containsSyntheticMedia and saves video id', async () => {
    const target = makeBaseTarget();
    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    const updateSpy = vi
      .spyOn(prisma.postTarget, 'update')
      .mockResolvedValue(target as never);
    vi.spyOn(prisma.quotaUsage, 'findUnique').mockResolvedValue(null);
    const quotaSpy = vi
      .spyOn(prisma.quotaUsage, 'upsert')
      .mockResolvedValue({} as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const uploadYouTube = vi.fn().mockResolvedValue({ videoId: 'yt_abc123' });

    await publishTargetById('tgt-1', {
      getReadStream: async () => Readable.from(Buffer.from('video-bytes')),
      uploadYouTube,
    });

    expect(uploadYouTube).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Chai Origin #Shorts',
        privacyStatus: 'private',
        containsSyntheticMedia: true,
      })
    );
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platformVideoId: 'yt_abc123',
          permalink: 'https://youtu.be/yt_abc123',
          status: 'published',
        }),
      })
    );
    expect(quotaSpy).toHaveBeenCalled();
  });

  it('skips duplicate YouTube upload if platformVideoId is already saved', async () => {
    const target = makeBaseTarget({ platformVideoId: 'yt_existing_99' });
    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    const updateSpy = vi
      .spyOn(prisma.postTarget, 'update')
      .mockResolvedValue(target as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const uploadYouTube = vi.fn();
    await publishTargetById('tgt-1', { uploadYouTube });

    expect(uploadYouTube).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'published',
          permalink: 'https://youtu.be/yt_existing_99',
        }),
      })
    );
  });

  it('publishes Instagram Reel via rupload.facebook.com resumable upload without tokens in URLs', async () => {
    const target = makeBaseTarget({
      platform: 'instagram',
      optionsJson: { igCaption: 'Chai reel caption', igShareToFeed: true },
      account: {
        ...makeBaseTarget().account,
        platform: 'instagram',
        externalId: '17841400999',
        tokenType: 'page_token',
        accessTokenEnc: encryptToken('ig-page-secret-tok'),
        refreshTokenEnc: null,
      },
    });

    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    const updateSpy = vi
      .spyOn(prisma.postTarget, 'update')
      .mockResolvedValue(target as never);
    vi.spyOn(prisma.quotaUsage, 'upsert').mockResolvedValue({} as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const fetchMock = vi
      .fn()
      // 1. content_publishing_limit
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ config: { quota_total: 50 }, quota_usage: 1 }] }),
          { status: 200 }
        )
      )
      // 2. create resumable container
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'cont_111',
            uri: 'https://rupload.facebook.com/ig-api-upload/v27.0/cont_111',
          }),
          { status: 200 }
        )
      )
      // 3. rupload binary
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      // 4. status poll -> FINISHED
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'cont_111', status_code: 'FINISHED' }), {
          status: 200,
        })
      )
      // 5. media_publish
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'ig_media_222' }), { status: 200 })
      )
      // 6. permalink fetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'ig_media_222',
            permalink: 'https://www.instagram.com/reel/TEST123/',
          }),
          { status: 200 }
        )
      );

    await publishTargetById('tgt-1', {
      fetchFn: fetchMock as unknown as typeof fetch,
      getBlob: async () => ({
        sizeBytes: 12,
        blob: new Blob(['mp4-contents'], { type: 'video/mp4' }),
      }),
      pollIntervalMs: 0,
    });

    expect(fetchMock).toHaveBeenCalledTimes(6);

    // Confirm token never appears in any URL
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toContain('ig-page-secret-tok');
    }

    // Confirm rupload call used Authorization: OAuth and file_size headers
    const ruploadCall = fetchMock.mock.calls[2];
    expect(ruploadCall[0]).toBe('https://rupload.facebook.com/ig-api-upload/v27.0/cont_111');
    expect((ruploadCall[1]?.headers as Record<string, string>).Authorization).toBe(
      'OAuth ig-page-secret-tok'
    );

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          igContainerId: 'cont_111',
        }),
      })
    );
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          permalink: 'https://www.instagram.com/reel/TEST123/',
          status: 'published',
        }),
      })
    );
  });

  it('resumes Instagram publish from saved igContainerId without re-uploading binary', async () => {
    const base = makeBaseTarget();
    const target = makeBaseTarget({
      platform: 'instagram',
      igContainerId: 'cont_saved_77',
      account: {
        ...base.account,
        platform: 'instagram',
        externalId: '17841400999',
        accessTokenEnc: encryptToken('ig-page-secret-tok'),
        refreshTokenEnc: null,
      },
    });

    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    vi.spyOn(prisma.postTarget, 'update').mockResolvedValue(target as never);
    vi.spyOn(prisma.quotaUsage, 'upsert').mockResolvedValue({} as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const getBlob = vi.fn();
    const fetchMock = vi
      .fn()
      // 1. status poll
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'cont_saved_77', status_code: 'FINISHED' }), {
          status: 200,
        })
      )
      // 2. media_publish
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'ig_media_88' }), { status: 200 })
      )
      // 3. permalink
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'ig_media_88',
            permalink: 'https://www.instagram.com/reel/RESUMED/',
          }),
          { status: 200 }
        )
      );

    await publishTargetById('tgt-1', {
      fetchFn: fetchMock as unknown as typeof fetch,
      getBlob,
      pollIntervalMs: 0,
    });

    expect(getBlob).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('mixes per-target audio variant and caches renderedVariantKey before YouTube upload', async () => {
    const base = makeBaseTarget();
    const target = makeBaseTarget({
      audioMode: 'mix',
      musicTrackId: 'trk-01',
      audioStartSec: 12,
      audioEndSec: 42,
      fadeInSec: 1,
      fadeOutSec: 2,
      ducking: true,
      audioVolume: 30,
      videoVolume: 100,
      musicTrack: {
        id: 'trk-01',
        title: 'Monsoon Lanterns',
        artist: 'Studio',
        fileKey: 'music/monsoon.mp3',
        source: 'Own / Studio',
        licenseType: 'own',
        allowedPlatforms: ['youtube', 'instagram'],
        attributionText: null,
        durationSec: 65,
        bpm: 84,
        notes: null,
        createdAt: new Date(),
      },
      account: base.account,
    });

    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    const updateSpy = vi
      .spyOn(prisma.postTarget, 'update')
      .mockResolvedValue(target as never);
    vi.spyOn(prisma.quotaUsage, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.quotaUsage, 'upsert').mockResolvedValue({} as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const mixAudio = vi.fn().mockResolvedValue('variants/tgt-1.mp4');
    const getReadStream = vi
      .fn()
      .mockResolvedValue(Readable.from(Buffer.from('mixed-variant')));
    const uploadYouTube = vi.fn().mockResolvedValue({ videoId: 'yt_mixed_1' });

    await publishTargetById('tgt-1', {
      mixAudio,
      getReadStream,
      uploadYouTube,
    });

    expect(mixAudio).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: 'tgt-1',
        videoStorageKey: 'uploads/chai.mp4',
        audioStorageKey: 'music/monsoon.mp3',
        startSec: 12,
        endSec: 42,
        ducking: true,
      })
    );
    expect(getReadStream).toHaveBeenCalledWith('variants/tgt-1.mp4');
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ renderedVariantKey: 'variants/tgt-1.mp4' }),
      })
    );
  });

  it('sends audio_configuration when Instagram target uses ig_library mode', async () => {
    const base = makeBaseTarget();
    const target = makeBaseTarget({
      platform: 'instagram',
      audioMode: 'ig_library',
      igAudioId: '17901234567890',
      audioVolume: 25,
      videoVolume: 100,
      optionsJson: { igCaption: 'IG Audio API test', igShareToFeed: true },
      account: {
        ...base.account,
        platform: 'instagram',
        externalId: '17841400999',
        accessTokenEnc: encryptToken('ig-page-secret-tok'),
        refreshTokenEnc: null,
      },
    });

    vi.spyOn(prisma.postTarget, 'findUnique').mockResolvedValue(target as never);
    vi.spyOn(prisma.postTarget, 'update').mockResolvedValue(target as never);
    vi.spyOn(prisma.quotaUsage, 'upsert').mockResolvedValue({} as never);
    vi.spyOn(prisma.jobLog, 'create').mockResolvedValue({} as never);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ config: { quota_total: 50 }, quota_usage: 0 }] }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'cont_audio_1',
            uri: 'https://rupload.facebook.com/ig-api-upload/v27.0/cont_audio_1',
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'cont_audio_1', status_code: 'FINISHED' }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ig_med_1' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'ig_med_1', permalink: 'https://www.instagram.com/reel/A1/' }),
          { status: 200 }
        )
      );

    await publishTargetById('tgt-1', {
      fetchFn: fetchMock as unknown as typeof fetch,
      getBlob: async () => ({
        sizeBytes: 5,
        blob: new Blob(['bytes'], { type: 'video/mp4' }),
      }),
      pollIntervalMs: 0,
    });

    const containerCallBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(containerCallBody.audio_configuration).toEqual({
      audio_id: '17901234567890',
      audio_volume: 25,
      video_volume: 100,
    });
  });
});
