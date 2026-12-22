import { prisma } from '@autopost/db';
import {
  YOUTUBE_DAILY_UNITS_MAX,
  YOUTUBE_DAILY_UPLOADS_MAX,
  YOUTUBE_UNITS_PER_UPLOAD,
} from './format';

export const INSTAGRAM_DAILY_POSTS_MAX = 50;

export function getPacificDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getUtcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function assertQuotaAvailable(params: {
  youtubeTargetCount?: number;
  youtubeTargetDates?: Date[];
  instagramExternalIds: string[];
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const targetDates =
    params.youtubeTargetDates && params.youtubeTargetDates.length > 0
      ? params.youtubeTargetDates
      : Array.from(
          { length: params.youtubeTargetCount ?? 0 },
          () => new Date()
        );

  if (targetDates.length > 0) {
    const countsByPacificDate = new Map<string, number>();
    for (const dt of targetDates) {
      const key = getPacificDateKey(dt);
      countsByPacificDate.set(key, (countsByPacificDate.get(key) ?? 0) + 1);
    }

    const pendingScheduledYt = await prisma.postTarget.findMany({
      where: {
        platform: 'youtube',
        status: { in: ['scheduled', 'uploading', 'processing'] },
      },
      select: { scheduledAt: true },
    });

    const pendingByPacificDate = new Map<string, number>();
    for (const row of pendingScheduledYt) {
      const key = getPacificDateKey(row.scheduledAt);
      pendingByPacificDate.set(key, (pendingByPacificDate.get(key) ?? 0) + 1);
    }

    for (const [pacificDate, addingCount] of countsByPacificDate.entries()) {
      const ytQuota = await prisma.quotaUsage.findUnique({
        where: {
          dateKey_platform_projectOrAccountKey: {
            dateKey: pacificDate,
            platform: 'youtube',
            projectOrAccountKey: 'default-project',
          },
        },
      });
      const usedUnits = ytQuota?.unitsUsed ?? 0;
      const pendingUnits =
        (pendingByPacificDate.get(pacificDate) ?? 0) * YOUTUBE_UNITS_PER_UPLOAD;
      const neededUnits = addingCount * YOUTUBE_UNITS_PER_UPLOAD;

      if (usedUnits + pendingUnits + neededUnits > YOUTUBE_DAILY_UNITS_MAX) {
        const reservedUploads = Math.floor(
          (usedUnits + pendingUnits) / YOUTUBE_UNITS_PER_UPLOAD
        );
        return {
          ok: false,
          reason: `YouTube daily project quota limit reached for ${pacificDate} (${reservedUploads}/${YOUTUBE_DAILY_UPLOADS_MAX} uploads used or scheduled). Resets at midnight Pacific.`,
        };
      }
    }
  }

  if (params.instagramExternalIds.length > 0) {
    const utcDate = getUtcDateKey();
    for (const externalId of params.instagramExternalIds) {
      const igQuota = await prisma.quotaUsage.findUnique({
        where: {
          dateKey_platform_projectOrAccountKey: {
            dateKey: utcDate,
            platform: 'instagram',
            projectOrAccountKey: externalId,
          },
        },
      });
      const usedPosts = igQuota?.unitsUsed ?? 0;
      if (usedPosts + 1 > INSTAGRAM_DAILY_POSTS_MAX) {
        return {
          ok: false,
          reason: `Instagram 24h limit reached (${usedPosts}/${INSTAGRAM_DAILY_POSTS_MAX}) for account ${externalId}.`,
        };
      }
    }
  }

  return { ok: true };
}
