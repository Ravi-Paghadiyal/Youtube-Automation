import type { Readable } from 'node:stream';
import { google, type youtube_v3 } from 'googleapis';
import {
  decryptToken,
  encryptToken,
  prisma,
  type MediaAsset,
  type MusicTrack,
  type Post,
  type PostTarget,
  type SocialAccount,
} from '@autopost/db';
import {
  getObjectBlob,
  getObjectReadStream,
  getObjectStat,
} from '@autopost/storage';
import { mixVideoWithMusic } from './audio-mix.js';
import { sendFailureAlert, type FailureAlertPayload } from './alerts.js';
import { logger } from './logger.js';
import { isInvalidGrantError } from './token-refresh.js';

const YOUTUBE_UNITS_PER_UPLOAD = 1600;
const YOUTUBE_DAILY_UNITS_MAX = 10000;

export interface PublishTargetWithRelations extends PostTarget {
  post: Post & { media: MediaAsset };
  account: SocialAccount;
  musicTrack?: MusicTrack | null;
}

export interface YouTubeUploadParams {
  accessToken: string;
  refreshToken: string;
  title: string;
  description: string;
  tags?: string[];
  privacyStatus: 'private' | 'unlisted' | 'public';
  madeForKids: boolean;
  containsSyntheticMedia: boolean;
  categoryId?: string;
  stream: Readable;
}

export interface PublishDeps {
  uploadYouTube?: (params: YouTubeUploadParams) => Promise<{
    videoId: string;
    newAccessToken?: string;
    newExpiryDate?: number;
  }>;
  mixAudio?: typeof mixVideoWithMusic;
  getStat?: typeof getObjectStat;
  getReadStream?: (storageKey: string) => Promise<Readable>;
  getBlob?: (
    storageKey: string,
    mimeType?: string
  ) => Promise<{ sizeBytes: number; blob: Blob }>;
  fetchFn?: typeof fetch;
  pollIntervalMs?: number;
  maxPollAttempts?: number;
  attemptNumber?: number;
  maxAttempts?: number;
  sendAlert?: (payload: FailureAlertPayload) => Promise<void>;
}

function getPacificDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function getUtcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function getGraphVersion(): string {
  const version = (process.env.IG_GRAPH_VERSION ?? 'v27.0').trim();
  return /^v\d+\.\d+$/.test(version) ? version : 'v27.0';
}

function formatSafeError(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const resp = (err as { response?: { status?: number; data?: unknown } }).response;
    if (resp?.data) {
      return `HTTP ${resp.status ?? 'error'}: ${JSON.stringify(resp.data)}`;
    }
    const msg = (err as { message?: string }).message;
    if (msg) return msg;
  }
  return String(err);
}

async function sleep(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function writeJobLog(params: {
  targetId: string;
  action: string;
  status: 'ok' | 'error';
  message: string;
}) {
  await prisma.jobLog.create({
    data: {
      targetId: params.targetId,
      action: params.action,
      status: params.status,
      message: params.message,
    },
  });
}

async function incrementQuota(params: {
  dateKey: string;
  platform: 'youtube' | 'instagram';
  key: string;
  units: number;
}) {
  await prisma.quotaUsage.upsert({
    where: {
      dateKey_platform_projectOrAccountKey: {
        dateKey: params.dateKey,
        platform: params.platform,
        projectOrAccountKey: params.key,
      },
    },
    update: {
      unitsUsed: { increment: params.units },
    },
    create: {
      dateKey: params.dateKey,
      platform: params.platform,
      projectOrAccountKey: params.key,
      unitsUsed: params.units,
    },
  });
}

async function resolveTargetVideoStorageKey(
  target: PublishTargetWithRelations,
  deps: PublishDeps
): Promise<string> {
  if (target.audioMode !== 'mix' || !target.musicTrack) {
    return target.post.media.storageKey;
  }

  // Reuse cached rendered variant if it still exists
  const statFn = deps.getStat ?? getObjectStat;
  if (target.renderedVariantKey) {
    const exists = await statFn(target.renderedVariantKey).catch(() => null);
    if (exists && exists.sizeBytes > 0) {
      return target.renderedVariantKey;
    }
  }

  await prisma.postTarget.update({
    where: { id: target.id },
    data: {
      status: 'processing',
      currentStep: 'audio_mixing',
    },
  });

  const mixFn = deps.mixAudio ?? mixVideoWithMusic;
  const variantKey = await mixFn({
    targetId: target.id,
    videoStorageKey: target.post.media.storageKey,
    audioStorageKey: target.musicTrack.fileKey,
    startSec: target.audioStartSec,
    endSec: target.audioEndSec,
    songVolume: target.audioVolume,
    videoVolume: target.videoVolume,
    fadeInSec: target.fadeInSec,
    fadeOutSec: target.fadeOutSec,
    ducking: target.ducking,
    fallbackDurationSec: target.post.media.durationSec,
  });

  await prisma.postTarget.update({
    where: { id: target.id },
    data: { renderedVariantKey: variantKey },
  });

  await writeJobLog({
    targetId: target.id,
    action: 'audio_mix',
    status: 'ok',
    message: `Mixed track "${target.musicTrack.title}" into ${variantKey}.`,
  });

  return variantKey;
}

async function defaultUploadYouTube(params: YouTubeUploadParams) {
  const clientId = process.env.YT_CLIENT_ID?.trim();
  const clientSecret = process.env.YT_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.YT_REDIRECT_URI?.trim() ||
    'http://localhost:3000/api/oauth/youtube/callback';

  if (!clientId || !clientSecret) {
    throw new Error('YT_CLIENT_ID and YT_CLIENT_SECRET must be set');
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials({
    access_token: params.accessToken,
    refresh_token: params.refreshToken,
  });

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  const statusBody: youtube_v3.Schema$VideoStatus & {
    containsSyntheticMedia?: boolean;
  } = {
    privacyStatus: params.privacyStatus,
    selfDeclaredMadeForKids: params.madeForKids,
    containsSyntheticMedia: params.containsSyntheticMedia,
  };

  const resp = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: params.title.slice(0, 100),
        description: params.description,
        tags: params.tags,
        categoryId: params.categoryId || '1',
      },
      status: statusBody,
    },
    media: {
      body: params.stream,
    },
  });

  const videoId = resp.data.id;
  if (!videoId) {
    throw new Error('YouTube API did not return a video ID');
  }

  return {
    videoId,
    newAccessToken: oauth2Client.credentials.access_token ?? undefined,
    newExpiryDate: oauth2Client.credentials.expiry_date ?? undefined,
  };
}

async function publishYouTubeTarget(
  target: PublishTargetWithRelations,
  deps: PublishDeps
): Promise<PublishTargetWithRelations['status']> {
  if (target.platformVideoId) {
    const permalink = target.permalink || `https://youtu.be/${target.platformVideoId}`;
    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        status: 'published',
        currentStep: 'yt_done',
        permalink,
        error: null,
      },
    });
    await writeJobLog({
      targetId: target.id,
      action: 'yt_resume',
      status: 'ok',
      message: `Resumed with saved YouTube video ID ${target.platformVideoId} (skipped duplicate upload).`,
    });
    return 'published';
  }

  if (!target.account.refreshTokenEnc) {
    throw new Error('YouTube account is missing refresh token. Reconnect required.');
  }

  const pacificDate = getPacificDateKey();
  const quotaRow = await prisma.quotaUsage.findUnique({
    where: {
      dateKey_platform_projectOrAccountKey: {
        dateKey: pacificDate,
        platform: 'youtube',
        projectOrAccountKey: 'default-project',
      },
    },
  });
  if ((quotaRow?.unitsUsed ?? 0) + YOUTUBE_UNITS_PER_UPLOAD > YOUTUBE_DAILY_UNITS_MAX) {
    throw new Error(
      `YouTube daily project quota exceeded (${quotaRow?.unitsUsed ?? 0}/${YOUTUBE_DAILY_UNITS_MAX} units).`
    );
  }

  const effectiveStorageKey = await resolveTargetVideoStorageKey(target, deps);

  await prisma.postTarget.update({
    where: { id: target.id },
    data: {
      status: 'uploading',
      currentStep: 'yt_uploading',
      attempts: { increment: 1 },
      error: null,
    },
  });

  const opts = (target.optionsJson as Record<string, unknown> | null) ?? {};
  const title =
    typeof opts.ytTitle === 'string' && opts.ytTitle.trim()
      ? opts.ytTitle.trim()
      : target.post.title;
  const description =
    typeof opts.ytDescription === 'string'
      ? opts.ytDescription
      : target.post.caption;
  const tags = Array.isArray(opts.ytTags)
    ? opts.ytTags.filter((x): x is string => typeof x === 'string')
    : undefined;
  const privacyStatus =
    opts.ytPrivacy === 'public' || opts.ytPrivacy === 'unlisted'
      ? opts.ytPrivacy
      : 'private';
  const madeForKids = Boolean(opts.ytMadeForKids);
  const containsSyntheticMedia = Boolean(opts.ytSyntheticMedia);
  const categoryId =
    typeof opts.ytCategoryId === 'string' && /^\d{1,3}$/.test(opts.ytCategoryId)
      ? opts.ytCategoryId
      : '1';

  const accessToken = decryptToken(target.account.accessTokenEnc);
  const refreshToken = decryptToken(target.account.refreshTokenEnc);
  const readStreamFn = deps.getReadStream ?? getObjectReadStream;
  const uploadFn = deps.uploadYouTube ?? defaultUploadYouTube;

  try {
    const stream = await readStreamFn(effectiveStorageKey);
    const result = await uploadFn({
      accessToken,
      refreshToken,
      title,
      description,
      tags,
      privacyStatus,
      madeForKids,
      containsSyntheticMedia,
      categoryId,
      stream,
    });

    if (result.newAccessToken) {
      await prisma.socialAccount.update({
        where: { id: target.account.id },
        data: {
          accessTokenEnc: encryptToken(result.newAccessToken),
          ...(result.newExpiryDate
            ? { expiresAt: new Date(result.newExpiryDate) }
            : {}),
          lastRefreshedAt: new Date(),
        },
      });
    }

    const permalink = `https://youtu.be/${result.videoId}`;
    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        platformVideoId: result.videoId,
        permalink,
        status: 'published',
        currentStep: 'yt_done',
        error: null,
      },
    });

    await incrementQuota({
      dateKey: pacificDate,
      platform: 'youtube',
      key: 'default-project',
      units: YOUTUBE_UNITS_PER_UPLOAD,
    });

    await writeJobLog({
      targetId: target.id,
      action: 'yt_insert',
      status: 'ok',
      message: `Uploaded YouTube video ${result.videoId} (${privacyStatus}).`,
    });

    return 'published';
  } catch (err) {
    if (isInvalidGrantError(err)) {
      await prisma.socialAccount.update({
        where: { id: target.account.id },
        data: {
          status: 'reconnect_needed',
          lastError: 'YouTube refresh token expired or revoked (invalid_grant). Reconnect required.',
        },
      });
    }
    throw err;
  }
}

async function igGraphRequest<T>(
  fetchFn: typeof fetch,
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetchFn(url, { ...init, headers });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    const detail = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
    throw new Error(`Instagram Graph API ${res.status}: ${detail}`);
  }
  return parsed as T;
}

async function publishInstagramTarget(
  target: PublishTargetWithRelations,
  deps: PublishDeps
): Promise<PublishTargetWithRelations['status']> {
  const fetchFn = deps.fetchFn ?? fetch;
  const graphVersion = getGraphVersion();
  const baseUrl = `https://graph.facebook.com/${graphVersion}`;
  const igUserId = target.account.externalId;
  const accessToken = decryptToken(target.account.accessTokenEnc);

  if (target.igMediaId) {
    let permalink = target.permalink;
    if (!permalink) {
      const details = await igGraphRequest<{ id?: string; permalink?: string }>(
        fetchFn,
        `${baseUrl}/${target.igMediaId}?fields=id,permalink`,
        accessToken
      );
      permalink = details.permalink ?? null;
    }

    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        permalink,
        status: 'published',
        currentStep: 'ig_done',
        error: null,
      },
    });
    await writeJobLog({
      targetId: target.id,
      action: 'ig_resume_media',
      status: 'ok',
      message: `Resumed from saved IG media ID ${target.igMediaId}.`,
    });
    return 'published';
  }

  await prisma.postTarget.update({
    where: { id: target.id },
    data: {
      attempts: { increment: 1 },
      error: null,
    },
  });

  const opts = (target.optionsJson as Record<string, unknown> | null) ?? {};
  const captionText =
    typeof opts.igCaption === 'string' && opts.igCaption.trim()
      ? opts.igCaption.trim()
      : target.post.caption;
  const hashtags = target.post.hashtags.length
    ? `\n\n${target.post.hashtags.join(' ')}`
    : '';
  const fullCaption = `${captionText}${hashtags}`.trim().slice(0, 2200);
  const shareToFeed =
    typeof opts.igShareToFeed === 'boolean' ? opts.igShareToFeed : true;

  let containerId = target.igContainerId;

  if (!containerId) {
    const quotaResp = await igGraphRequest<{
      data?: Array<{ config?: { quota_total?: number }; quota_usage?: number }>;
    }>(
      fetchFn,
      `${baseUrl}/${igUserId}/content_publishing_limit?fields=config,quota_usage`,
      accessToken
    );
    const entry = quotaResp.data?.[0];
    if (
      typeof entry?.config?.quota_total === 'number' &&
      (entry.quota_usage ?? 0) >= entry.config.quota_total
    ) {
      throw new Error(
        `Instagram 24h limit reached (${entry.quota_usage ?? 0}/${entry.config.quota_total}).`
      );
    }

    const effectiveStorageKey = await resolveTargetVideoStorageKey(target, deps);

    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        status: 'uploading',
        currentStep: 'ig_creating_container',
      },
    });

    const containerBody: Record<string, unknown> = {
      media_type: 'REELS',
      upload_type: 'resumable',
      caption: fullCaption,
      share_to_feed: shareToFeed,
    };

    if (target.audioMode === 'ig_library' && target.igAudioId) {
      containerBody.audio_configuration = {
        audio_id: target.igAudioId,
        audio_volume: target.audioVolume,
        video_volume: target.videoVolume,
      };
    }

    const container = await igGraphRequest<{ id?: string; uri?: string }>(
      fetchFn,
      `${baseUrl}/${igUserId}/media`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify(containerBody),
      }
    );

    if (!container.id || !container.uri) {
      throw new Error(
        `Unexpected Meta resumable container response: ${JSON.stringify(container)}`
      );
    }

    const uploadUrl = new URL(container.uri);
    if (
      uploadUrl.protocol !== 'https:' ||
      uploadUrl.hostname !== 'rupload.facebook.com'
    ) {
      throw new Error(`Unexpected Meta rupload host: ${uploadUrl.hostname}`);
    }

    containerId = container.id;
    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        igContainerId: containerId,
        currentStep: 'ig_uploading_binary',
      },
    });

    await writeJobLog({
      targetId: target.id,
      action: 'ig_create_container',
      status: 'ok',
      message: `Created resumable container ${containerId}.`,
    });

    const mimeType = effectiveStorageKey.toLowerCase().endsWith('.mov')
      ? 'video/quicktime'
      : 'video/mp4';
    const getBlobFn = deps.getBlob ?? getObjectBlob;
    const { sizeBytes, blob } = await getBlobFn(effectiveStorageKey, mimeType);

    const uploadResp = await fetchFn(uploadUrl.toString(), {
      method: 'POST',
      headers: {
        Authorization: `OAuth ${accessToken}`,
        offset: '0',
        file_size: String(sizeBytes),
        'Content-Type': mimeType,
      },
      body: blob,
    });

    const uploadText = await uploadResp.text();
    if (!uploadResp.ok) {
      throw new Error(`Meta rupload failed (${uploadResp.status}): ${uploadText}`);
    }

    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        status: 'processing',
        currentStep: 'ig_polling',
      },
    });
  } else {
    await prisma.postTarget.update({
      where: { id: target.id },
      data: {
        status: 'processing',
        currentStep: 'ig_polling',
      },
    });
  }

  const maxAttempts = deps.maxPollAttempts ?? 60;
  const pollMs = deps.pollIntervalMs ?? 5000;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const statusResp = await igGraphRequest<{
      id?: string;
      status_code?: string;
      status?: string;
    }>(
      fetchFn,
      `${baseUrl}/${containerId}?fields=status_code,status`,
      accessToken
    );

    const statusCode = statusResp.status_code ?? 'UNKNOWN';
    if (statusCode === 'FINISHED') {
      break;
    }
    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      throw new Error(
        `Instagram container ${containerId} failed (${statusCode}): ${statusResp.status ?? 'No detail'}`
      );
    }
    if (attempt === maxAttempts) {
      throw new Error(
        `Timed out waiting for Instagram container ${containerId} to finish processing.`
      );
    }
    await sleep(pollMs);
  }

  const published = await igGraphRequest<{ id?: string }>(
    fetchFn,
    `${baseUrl}/${igUserId}/media_publish`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ creation_id: containerId }),
    }
  );
  if (!published.id) {
    throw new Error('Instagram media_publish succeeded without returning a media ID.');
  }

  const igMediaId = published.id;
  await prisma.postTarget.update({
    where: { id: target.id },
    data: {
      igMediaId,
      currentStep: 'ig_fetching_permalink',
    },
  });

  const details = await igGraphRequest<{ id?: string; permalink?: string }>(
    fetchFn,
    `${baseUrl}/${igMediaId}?fields=id,permalink`,
    accessToken
  );

  await prisma.postTarget.update({
    where: { id: target.id },
    data: {
      permalink: details.permalink ?? null,
      status: 'published',
      currentStep: 'ig_done',
      error: null,
    },
  });

  await incrementQuota({
    dateKey: getUtcDateKey(),
    platform: 'instagram',
    key: igUserId,
    units: 1,
  });

  await writeJobLog({
    targetId: target.id,
    action: 'ig_publish',
    status: 'ok',
    message: `Published Instagram Reel ${igMediaId}.`,
  });

  return 'published';
}

export async function publishTargetById(
  targetId: string,
  deps: PublishDeps = {}
): Promise<void> {
  const target = await prisma.postTarget.findUnique({
    where: { id: targetId },
    include: {
      post: { include: { media: true } },
      account: true,
      musicTrack: true,
    },
  });

  if (!target) {
    logger.warn({ targetId }, 'Publish target not found');
    return;
  }

  if (target.status === 'published') {
    logger.info({ targetId }, 'Target already published; skipping duplicate run');
    return;
  }

  const attemptNumber = deps.attemptNumber ?? 1;
  const maxAttempts = deps.maxAttempts ?? 1;
  const alertFn = deps.sendAlert ?? sendFailureAlert;

  try {
    if (target.platform === 'youtube') {
      await publishYouTubeTarget(target, deps);
    } else {
      await publishInstagramTarget(target, deps);
    }
  } catch (err) {
    const safeMsg = formatSafeError(err);
    const isFinalAttempt = attemptNumber >= maxAttempts;

    logger.error(
      {
        targetId,
        platform: target.platform,
        attemptNumber,
        maxAttempts,
        isFinalAttempt,
        err: safeMsg,
      },
      'Publish attempt failed'
    );

    if (isFinalAttempt) {
      await prisma.postTarget.update({
        where: { id: target.id },
        data: {
          status: 'failed',
          currentStep: 'failed',
          error: safeMsg,
        },
      });

      await writeJobLog({
        targetId: target.id,
        action: target.platform === 'youtube' ? 'yt_publish' : 'ig_publish',
        status: 'error',
        message: safeMsg,
      });

      await alertFn({
        title: target.post.title,
        platform: target.platform,
        accountHandle: target.account.handle,
        error: safeMsg,
      });
    } else {
      await prisma.postTarget.update({
        where: { id: target.id },
        data: {
          status: 'processing',
          currentStep: `retrying_${attemptNumber}_of_${maxAttempts}`,
          error: `Attempt ${attemptNumber}/${maxAttempts} failed: ${safeMsg}`,
        },
      });

      await writeJobLog({
        targetId: target.id,
        action: target.platform === 'youtube' ? 'yt_retry' : 'ig_retry',
        status: 'error',
        message: `Attempt ${attemptNumber}/${maxAttempts}: ${safeMsg}`,
      });
    }

    throw err;
  }
}
