import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { z } from 'zod';
import { auth } from '@/auth';
import { logger } from '@/lib/logger';
import { schedulePublishTarget } from '@/lib/queue';
import { assertQuotaAvailable } from '@/lib/quota';

const targetSchema = z.object({
  accountId: z.string().min(1),
  platform: z.enum(['youtube', 'instagram']),
  scheduledAtUtc: z.string().datetime(),
  status: z.enum(['draft', 'scheduled', 'uploading', 'processing', 'published', 'failed']),
  publishNow: z.boolean().default(true),
  audioMode: z.enum(['original', 'mix', 'ig_library']).default('original'),
  musicTrackId: z.string().optional(),
  igAudioId: z.string().optional(),
  audioStartSec: z.number().min(0).default(0),
  audioEndSec: z.number().positive().optional(),
  fadeInSec: z.number().min(0).max(15).default(1),
  fadeOutSec: z.number().min(0).max(15).default(1.5),
  ducking: z.boolean().default(true),
  audioVolume: z.number().int().min(0).max(100).default(35),
  videoVolume: z.number().int().min(0).max(100).default(100),
  ytTitle: z.string().max(100).optional(),
  ytDescription: z.string().optional(),
  ytTags: z.array(z.string()).optional(),
  ytPrivacy: z.enum(['private', 'unlisted', 'public']).optional(),
  ytMadeForKids: z.boolean().optional(),
  ytSyntheticMedia: z.boolean().optional(),
  ytCategoryId: z.string().regex(/^\d{1,3}$/).optional(),
  igCaption: z.string().max(2200).optional(),
  igShareToFeed: z.boolean().optional(),
});

const createPostSchema = z.object({
  mediaId: z.string().min(1),
  title: z.string().min(1),
  caption: z.string().default(''),
  hashtags: z.array(z.string()).default([]),
  targets: z.array(targetSchema).min(1),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid post payload', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const accountIds = parsed.data.targets.map((t) => t.accountId);
  const accounts = await prisma.socialAccount.findMany({
    where: { id: { in: accountIds }, userId: session.user.id },
  });
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  if (accounts.length !== new Set(accountIds).size) {
    return NextResponse.json(
      { error: 'One or more target accounts were not found.' },
      { status: 400 }
    );
  }

  // Enforce music license guard per platform (copyrighted is allowed with warning)
  const trackIds = parsed.data.targets
    .map((t) => t.musicTrackId)
    .filter((id): id is string => Boolean(id));
  if (trackIds.length > 0) {
    const tracks = await prisma.musicTrack.findMany({
      where: { id: { in: trackIds } },
    });
    const trackById = new Map(tracks.map((t) => [t.id, t]));
    for (const target of parsed.data.targets) {
      if (!target.musicTrackId || target.audioMode !== 'mix') continue;
      const track = trackById.get(target.musicTrackId);
      if (!track || !track.allowedPlatforms.includes(target.platform)) {
        return NextResponse.json(
          {
            error: `License guard blocked track "${track?.title ?? target.musicTrackId}" for ${target.platform}.`,
          },
          { status: 400 }
        );
      }
    }
  }

  const ytTargetDates = parsed.data.targets
    .filter((t) => t.platform === 'youtube' && t.status !== 'draft')
    .map((t) => (t.publishNow ? new Date() : new Date(t.scheduledAtUtc)));
  const igExternalIds = parsed.data.targets
    .filter((t) => t.platform === 'instagram' && t.status !== 'draft')
    .map((t) => accountById.get(t.accountId)!.externalId);

  const quotaCheck = await assertQuotaAvailable({
    youtubeTargetDates: ytTargetDates,
    instagramExternalIds: igExternalIds,
  });
  if (!quotaCheck.ok) {
    return NextResponse.json({ error: quotaCheck.reason }, { status: 429 });
  }

  const post = await prisma.post.create({
    data: {
      mediaId: parsed.data.mediaId,
      title: parsed.data.title,
      caption: parsed.data.caption,
      hashtags: parsed.data.hashtags,
      createdById: session.user.id,
      targets: {
        create: parsed.data.targets.map((t) => {
          const isDraft = !t.publishNow && t.status === 'draft';
          const status = t.publishNow ? 'uploading' : isDraft ? 'draft' : 'scheduled';
          const currentStep = t.publishNow ? 'queued' : isDraft ? null : 'scheduled';
          return {
            accountId: t.accountId,
            platform: t.platform,
            scheduledAt: new Date(t.scheduledAtUtc),
            status,
            currentStep,
            audioMode: t.audioMode,
            musicTrackId: t.audioMode === 'mix' ? t.musicTrackId ?? null : null,
            igAudioId: t.audioMode === 'ig_library' ? t.igAudioId ?? null : null,
            audioStartSec: t.audioStartSec,
            audioEndSec: t.audioEndSec ?? null,
            fadeInSec: t.fadeInSec,
            fadeOutSec: t.fadeOutSec,
            ducking: t.ducking,
            audioVolume: t.audioVolume,
            videoVolume: t.videoVolume,
            optionsJson: {
              ytTitle: t.ytTitle,
              ytDescription: t.ytDescription,
              ytTags: t.ytTags,
              ytPrivacy: t.ytPrivacy,
              ytMadeForKids: t.ytMadeForKids,
              ytSyntheticMedia: t.ytSyntheticMedia,
              ytCategoryId: t.ytCategoryId,
              igCaption: t.igCaption,
              igShareToFeed: t.igShareToFeed,
            },
          };
        }),
      },
    },
    include: { targets: true },
  });

  for (let i = 0; i < post.targets.length; i += 1) {
    const dbTarget = post.targets[i];
    const reqTarget = parsed.data.targets[i];
    if (dbTarget.status === 'draft') continue;
    try {
      const fireAt = reqTarget?.publishNow ? new Date() : dbTarget.scheduledAt;
      await schedulePublishTarget(dbTarget.id, fireAt);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to enqueue publish job';
      logger.error({ targetId: dbTarget.id, err: msg }, 'Enqueue failed');
      await prisma.postTarget.update({
        where: { id: dbTarget.id },
        data: { status: 'failed', error: `Queue error: ${msg}` },
      });
    }
  }

  return NextResponse.json({ id: post.id });
}
