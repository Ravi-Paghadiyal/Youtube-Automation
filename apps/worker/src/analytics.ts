import { google } from 'googleapis';
import { decryptToken, prisma } from '@autopost/db';
import { logger } from './logger.js';

export interface YouTubeStatsItem {
  videoId: string;
  views: number;
  likes: number;
  comments: number;
}

export interface InstagramMediaInsights {
  views: number;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
}

export interface AnalyticsDeps {
  fetchYouTubeStats?: (params: {
    accessToken: string;
    refreshToken: string | null;
    videoIds: string[];
  }) => Promise<YouTubeStatsItem[]>;
  fetchInstagramInsights?: (params: {
    igMediaId: string;
    accessToken: string;
    graphVersion: string;
  }) => Promise<InstagramMediaInsights>;
  fetchInstagramOnlineFollowers?: (params: {
    igUserId: string;
    accessToken: string;
    graphVersion: string;
  }) => Promise<Array<{ weekday: number; hourIst: number; value: number }>>;
  now?: Date;
}

function getGraphVersion(): string {
  const version = (process.env.IG_GRAPH_VERSION ?? 'v27.0').trim();
  return /^v\d+\.\d+$/.test(version) ? version : 'v27.0';
}

async function defaultFetchYouTubeStats(params: {
  accessToken: string;
  refreshToken: string | null;
  videoIds: string[];
}): Promise<YouTubeStatsItem[]> {
  const clientId = process.env.YT_CLIENT_ID?.trim();
  const clientSecret = process.env.YT_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.YT_REDIRECT_URI?.trim() ||
    'http://localhost:3000/api/oauth/youtube/callback';

  if (!clientId || !clientSecret || params.videoIds.length === 0) {
    return [];
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials({
    access_token: params.accessToken,
    ...(params.refreshToken ? { refresh_token: params.refreshToken } : {}),
  });

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  const resp = await youtube.videos.list({
    part: ['statistics'],
    id: params.videoIds.slice(0, 50),
  });

  return (resp.data.items ?? [])
    .filter((item) => Boolean(item.id))
    .map((item) => ({
      videoId: item.id!,
      views: Number(item.statistics?.viewCount ?? 0),
      likes: Number(item.statistics?.likeCount ?? 0),
      comments: Number(item.statistics?.commentCount ?? 0),
    }));
}

async function defaultFetchInstagramInsights(params: {
  igMediaId: string;
  accessToken: string;
  graphVersion: string;
}): Promise<InstagramMediaInsights> {
  // Use current 2025/2026 non-deprecated metrics only (plays/impressions are deprecated)
  const url = `https://graph.facebook.com/${params.graphVersion}/${params.igMediaId}/insights?metric=views,reach,likes,comments,saved,shares`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${params.accessToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      name?: string;
      values?: Array<{ value?: number }>;
    }>;
    error?: { message?: string };
  };

  if (!res.ok || data.error) {
    throw new Error(
      data.error?.message || `Instagram insights HTTP ${res.status}`
    );
  }

  const map = new Map<string, number>();
  for (const metric of data.data ?? []) {
    if (!metric.name) continue;
    const val = metric.values?.[0]?.value ?? 0;
    map.set(metric.name, Number(val) || 0);
  }

  return {
    views: map.get('views') ?? 0,
    reach: map.get('reach') ?? 0,
    likes: map.get('likes') ?? 0,
    comments: map.get('comments') ?? 0,
    saves: map.get('saved') ?? 0,
    shares: map.get('shares') ?? 0,
  };
}

async function defaultFetchOnlineFollowers(params: {
  igUserId: string;
  accessToken: string;
  graphVersion: string;
}): Promise<Array<{ weekday: number; hourIst: number; value: number }>> {
  try {
    const url = `https://graph.facebook.com/${params.graphVersion}/${params.igUserId}/insights?metric=online_followers&period=lifetime`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        values?: Array<{ end_time?: string; value?: Record<string, number> }>;
      }>;
      error?: unknown;
    };
    if (json.error || !json.data?.[0]?.values?.length) {
      return [];
    }

    const out: Array<{ weekday: number; hourIst: number; value: number }> = [];
    for (const entry of json.data[0].values) {
      if (!entry.value || !entry.end_time) continue;
      const date = new Date(entry.end_time);
      const jsDay = date.getUTCDay();
      const weekday = jsDay === 0 ? 6 : jsDay - 1;
      for (const [hourStr, val] of Object.entries(entry.value)) {
        const utcHour = Number(hourStr);
        if (!Number.isFinite(utcHour)) continue;
        // Convert UTC hour (+5h30m rounded to nearest hour) to IST hour
        const istHour = (utcHour + 6) % 24;
        out.push({ weekday, hourIst: istHour, value: Number(val) || 0 });
      }
    }
    return out;
  } catch {
    // online_followers requires 100+ followers; silently fall back to own post metrics
    return [];
  }
}

export function computeHoursSincePublish(publishedAt: Date, now: Date): number {
  const diffMs = Math.max(0, now.getTime() - publishedAt.getTime());
  return Math.round(diffMs / 3_600_000);
}

export async function runAnalyticsSyncCycle(
  deps: AnalyticsDeps = {}
): Promise<{ syncedTargets: number; audienceRows: number }> {
  const now = deps.now ?? new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
  const graphVersion = getGraphVersion();

  const publishedTargets = await prisma.postTarget.findMany({
    where: {
      status: 'published',
      scheduledAt: { gte: thirtyDaysAgo },
    },
    include: { account: true },
  });

  let syncedTargets = 0;

  // 1. Batch YouTube targets per account (1 unit per videos.list call)
  const ytByAccount = new Map<string, typeof publishedTargets>();
  const igTargets: typeof publishedTargets = [];

  for (const target of publishedTargets) {
    if (target.platform === 'youtube' && target.platformVideoId) {
      const list = ytByAccount.get(target.accountId) ?? [];
      list.push(target);
      ytByAccount.set(target.accountId, list);
    } else if (target.platform === 'instagram' && target.igMediaId) {
      igTargets.push(target);
    }
  }

  const fetchYtFn = deps.fetchYouTubeStats ?? defaultFetchYouTubeStats;
  for (const targets of ytByAccount.values()) {
    const account = targets[0].account;
    try {
      const accessToken = decryptToken(account.accessTokenEnc);
      const refreshToken = account.refreshTokenEnc
        ? decryptToken(account.refreshTokenEnc)
        : null;
      const videoIds = targets
        .map((t) => t.platformVideoId!)
        .filter(Boolean);

      const stats = await fetchYtFn({ accessToken, refreshToken, videoIds });
      const statsById = new Map(stats.map((s) => [s.videoId, s]));

      for (const t of targets) {
        const stat = statsById.get(t.platformVideoId!);
        if (!stat) continue;
        const hoursSincePublish = computeHoursSincePublish(t.scheduledAt, now);
        await prisma.metric.upsert({
          where: {
            targetId_hoursSincePublish: {
              targetId: t.id,
              hoursSincePublish,
            },
          },
          update: {
            views: stat.views,
            likes: stat.likes,
            comments: stat.comments,
            capturedAt: now,
          },
          create: {
            targetId: t.id,
            hoursSincePublish,
            views: stat.views,
            likes: stat.likes,
            comments: stat.comments,
            capturedAt: now,
          },
        });
        syncedTargets += 1;
      }
    } catch (err) {
      logger.warn(
        {
          accountId: account.id,
          err: err instanceof Error ? err.message : String(err),
        },
        'YouTube analytics sync skipped for account'
      );
    }
  }

  // 2. Instagram media insights (views, reach, likes, comments, saves, shares)
  const fetchIgFn = deps.fetchInstagramInsights ?? defaultFetchInstagramInsights;
  for (const target of igTargets) {
    try {
      const accessToken = decryptToken(target.account.accessTokenEnc);
      const insights = await fetchIgFn({
        igMediaId: target.igMediaId!,
        accessToken,
        graphVersion,
      });
      const hoursSincePublish = computeHoursSincePublish(target.scheduledAt, now);

      await prisma.metric.upsert({
        where: {
          targetId_hoursSincePublish: {
            targetId: target.id,
            hoursSincePublish,
          },
        },
        update: {
          views: insights.views,
          reach: insights.reach,
          likes: insights.likes,
          comments: insights.comments,
          saves: insights.saves,
          shares: insights.shares,
          capturedAt: now,
        },
        create: {
          targetId: target.id,
          hoursSincePublish,
          views: insights.views,
          reach: insights.reach,
          likes: insights.likes,
          comments: insights.comments,
          saves: insights.saves,
          shares: insights.shares,
          capturedAt: now,
        },
      });
      syncedTargets += 1;
    } catch (err) {
      logger.warn(
        {
          targetId: target.id,
          err: err instanceof Error ? err.message : String(err),
        },
        'Instagram insights sync skipped for target'
      );
    }
  }

  // 3. Best-effort Instagram online_followers (needs 100+ followers; silently falls back if unavailable)
  const fetchFollowersFn =
    deps.fetchInstagramOnlineFollowers ?? defaultFetchOnlineFollowers;
  const igAccounts = await prisma.socialAccount.findMany({
    where: { platform: 'instagram', status: { not: 'reconnect_needed' } },
  });

  let audienceRows = 0;
  for (const acc of igAccounts) {
    try {
      const token = decryptToken(acc.accessTokenEnc);
      const rows = await fetchFollowersFn({
        igUserId: acc.externalId,
        accessToken: token,
        graphVersion,
      });
      for (const row of rows) {
        await prisma.audienceActivity.upsert({
          where: {
            accountId_weekday_hourIst: {
              accountId: acc.id,
              weekday: row.weekday,
              hourIst: row.hourIst,
            },
          },
          update: { value: row.value },
          create: {
            accountId: acc.id,
            weekday: row.weekday,
            hourIst: row.hourIst,
            value: row.value,
          },
        });
        audienceRows += 1;
      }
    } catch {
      // Silently fall back to own post results
    }
  }

  logger.info({ syncedTargets, audienceRows }, 'Completed 6h analytics sync');
  return { syncedTargets, audienceRows };
}
