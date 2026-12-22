import { computeTokenHealth, prisma } from '@autopost/db';
import {
  buildBestTimeHeatmap,
  computeAccountSlotRecommendation,
  pickComparisonSnapshots,
  type TargetMetricInput,
} from './best-time';
import type {
  AppSettings,
  DailyMetricPoint,
  HeatmapCell,
  MediaAsset,
  MusicTrack,
  PerAccountMetric,
  PostRecord,
  RecommendedSlotClientSummary,
  SocialAccount,
  TopPostMetric,
} from './types';

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'AP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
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

export interface HydratedState {
  accounts: SocialAccount[];
  media: MediaAsset[];
  posts: PostRecord[];
  music: MusicTrack[];
  settings: AppSettings;
  dailyMetrics: DailyMetricPoint[];
  heatmap: HeatmapCell[];
  topPosts: TopPostMetric[];
  perAccountMetrics: PerAccountMetric[];
  recommendedSlots: RecommendedSlotClientSummary[];
}

export async function loadAppStateFromDb(): Promise<HydratedState> {
  const todayPacific = getPacificDateKey();
  const todayUtc = getUtcDateKey();

  const [
    rawAccounts,
    rawMedia,
    rawPosts,
    rawMusic,
    rawSettings,
    rawQuota,
    rawHeatmap,
  ] = await Promise.all([
    prisma.socialAccount.findMany({ orderBy: [{ platform: 'asc' }, { createdAt: 'asc' }] }),
    prisma.mediaAsset.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.post.findMany({
      include: {
        targets: {
          include: {
            metrics: { orderBy: { hoursSincePublish: 'asc' } },
          },
          orderBy: { scheduledAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.musicTrack.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.appSetting.findUnique({ where: { id: 'default' } }),
    prisma.quotaUsage.findMany({
      where: { dateKey: { in: [todayPacific, todayUtc] } },
    }),
    prisma.audienceActivity.findMany(),
  ]);

  const ytQuotaRow = rawQuota.find(
    (q) => q.platform === 'youtube' && q.dateKey === todayPacific
  );
  const ytUnitsUsed = ytQuotaRow?.unitsUsed ?? 0;

  // Never serialize accessTokenEnc or refreshTokenEnc to client payloads
  const accounts: SocialAccount[] = rawAccounts.map((acc) => {
    const health = computeTokenHealth({
      platform: acc.platform,
      tokenType: acc.tokenType,
      isTestingApp: acc.isTestingApp,
      expiresAt: acc.expiresAt,
      refreshTokenExpiresAt: acc.refreshTokenExpiresAt,
      statusOverride: acc.status,
    });

    const igQuotaRow = rawQuota.find(
      (q) =>
        q.platform === 'instagram' &&
        q.dateKey === todayUtc &&
        q.projectOrAccountKey === acc.externalId
    );

    const displayExpiry = acc.refreshTokenExpiresAt ?? acc.expiresAt;

    return {
      id: acc.id,
      platform: acc.platform,
      externalId: acc.externalId,
      name: acc.name,
      handle: acc.handle,
      avatarUrl: acc.avatarUrl ?? undefined,
      avatarInitials: getInitials(acc.name),
      accentColor: acc.platform === 'youtube' ? '#FF6B6B' : '#FF90E8',
      status: health.status,
      tokenType: acc.tokenType,
      isTestingApp: acc.isTestingApp,
      expiresAtUtc: displayExpiry ? displayExpiry.toISOString() : null,
      daysUntilExpiry: health.daysUntilExpiry,
      expiryLabel: health.expiryLabel,
      lastError: acc.lastError ?? undefined,
      dailyQuotaUsed: acc.platform === 'youtube' ? ytUnitsUsed : igQuotaRow?.unitsUsed ?? 0,
      dailyQuotaLimit: acc.platform === 'youtube' ? 10000 : 50,
      quotaUnitLabel: acc.platform === 'youtube' ? 'units (shared)' : 'posts / 24h',
      defaultSlotIst: acc.defaultSlotIst,
    };
  });

  const media: MediaAsset[] = rawMedia.map((m) => {
    const copy = (m.suggestedCopyJson as MediaAsset['suggestedCopy'] | null) ?? {
      ytTitle: m.title.slice(0, 100),
      ytDescription: '',
      ytTags: [],
      igCaption: m.title,
      igHashtags: [],
    };

    return {
      id: m.id,
      title: m.title,
      source: m.source,
      kitReelName: m.kitReelName ?? undefined,
      durationSec: m.durationSec,
      width: m.width,
      height: m.height,
      sizeMb: Number(m.sizeBytes) / (1024 * 1024),
      createdAtUtc: m.createdAt.toISOString(),
      posterBg: m.source === 'kit' ? '#FFD23F' : '#7CC4FF',
      posterAccent: '#FFFFFF',
      hookLine: m.hookLine ?? m.title,
      suggestedCopy: copy,
    };
  });

  const posts: PostRecord[] = rawPosts.map((p) => ({
    id: p.id,
    mediaId: p.mediaId,
    title: p.title,
    caption: p.caption,
    hashtags: p.hashtags,
    createdAtUtc: p.createdAt.toISOString(),
    targets: p.targets.map((t) => {
      const opts = (t.optionsJson as Record<string, unknown> | null) ?? {};
      return {
        id: t.id,
        postId: t.postId,
        accountId: t.accountId,
        platform: t.platform,
        scheduledAtUtc: t.scheduledAt.toISOString(),
        status: t.status,
        platformVideoOrMediaId:
          t.platformVideoId ?? t.igMediaId ?? t.igContainerId ?? undefined,
        permalink: t.permalink ?? undefined,
        error: t.error ?? undefined,
        attempts: t.attempts,
        audioMode: t.audioMode,
        musicTrackId: t.musicTrackId ?? undefined,
        igAudioId: t.igAudioId ?? undefined,
        audioStartSec: t.audioStartSec,
        audioEndSec: t.audioEndSec ?? undefined,
        fadeInSec: t.fadeInSec,
        fadeOutSec: t.fadeOutSec,
        ducking: t.ducking,
        audioVolume: t.audioVolume,
        videoVolume: t.videoVolume,
        renderedVariantKey: t.renderedVariantKey ?? undefined,
        ytTitle: typeof opts.ytTitle === 'string' ? opts.ytTitle : undefined,
        ytDescription:
          typeof opts.ytDescription === 'string' ? opts.ytDescription : undefined,
        ytPrivacy:
          opts.ytPrivacy === 'private' ||
          opts.ytPrivacy === 'unlisted' ||
          opts.ytPrivacy === 'public'
            ? opts.ytPrivacy
            : undefined,
        ytMadeForKids:
          typeof opts.ytMadeForKids === 'boolean' ? opts.ytMadeForKids : undefined,
        ytSyntheticMedia:
          typeof opts.ytSyntheticMedia === 'boolean'
            ? opts.ytSyntheticMedia
            : undefined,
        igCaption: typeof opts.igCaption === 'string' ? opts.igCaption : undefined,
        igShareToFeed:
          typeof opts.igShareToFeed === 'boolean' ? opts.igShareToFeed : undefined,
      };
    }),
  }));

  const music: MusicTrack[] = rawMusic.map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    source: t.source,
    licenseType: t.licenseType,
    allowedPlatforms: t.allowedPlatforms,
    attributionText: t.attributionText ?? undefined,
    durationSec: t.durationSec,
    bpm: t.bpm,
    notes: t.notes ?? '',
  }));

  const settings: AppSettings = {
    timezone: rawSettings?.timezone ?? 'Asia/Kolkata',
    kitDir: rawSettings?.kitDir || process.env.KIT_DIR || '',
    defaultYtPrivacy:
      rawSettings?.defaultYtPrivacy === 'unlisted' ||
      rawSettings?.defaultYtPrivacy === 'public'
        ? rawSettings.defaultYtPrivacy
        : 'private',
    youtubeSlotIst: rawSettings?.youtubeSlotIst ?? '18:00',
    instagramSlotIst: rawSettings?.instagramSlotIst ?? '19:30',
    weekendSlotIst: rawSettings?.weekendSlotIst ?? '20:30',
    alertsTelegramEnabled: rawSettings?.alertsTelegramEnabled ?? false,
    alertsTelegramHandle: rawSettings?.alertsTelegramHandle ?? '',
    alertsEmailEnabled: rawSettings?.alertsEmailEnabled ?? false,
    alertsEmailAddress: rawSettings?.alertsEmailAddress ?? '',
    autopilotEnabled: rawSettings?.autopilotEnabled ?? false,
    autopilotApproveFirst: rawSettings?.autopilotApproveFirst ?? true,
    autopilotMaxPerDay: rawSettings?.autopilotMaxPerDay ?? 2,
    missedJobPolicy:
      rawSettings?.missedJobPolicy === 'mark_failed' ? 'mark_failed' : 'run_late',
    missedGraceMinutes: rawSettings?.missedGraceMinutes ?? 120,
  };

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const targetMetricInputs: TargetMetricInput[] = [];
  const topPosts: TopPostMetric[] = [];
  const accountAgg = new Map<string, PerAccountMetric>();

  for (const acc of accounts) {
    accountAgg.set(acc.id, {
      accountId: acc.id,
      accountName: acc.name,
      accountHandle: acc.handle,
      platform: acc.platform,
      publishedCount: 0,
      views: 0,
      reach: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
    });
  }

  const dailyBuckets = new Map<
    string,
    {
      sortTs: number;
      dateLabel: string;
      youtubeViews: number;
      instagramViews: number;
      likes: number;
      shares: number;
      byAccount: Record<string, { views: number; reach: number; likes: number; shares: number }>;
    }
  >();

  for (const post of rawPosts) {
    for (const target of post.targets) {
      const acc = accountById.get(target.accountId);
      const agg = accountAgg.get(target.accountId);
      if (target.status === 'published' && agg) {
        agg.publishedCount += 1;
      }

      if (target.metrics.length === 0) continue;

      targetMetricInputs.push({
        id: target.id,
        accountId: target.accountId,
        platform: target.platform,
        scheduledAt: target.scheduledAt,
        metrics: target.metrics,
      });

      const { latest, near24h, near72h } = pickComparisonSnapshots(target.metrics);
      const primary = latest ?? near72h ?? near24h;
      if (!primary) continue;

      if (agg) {
        agg.views += primary.views;
        agg.reach += primary.reach;
        agg.likes += primary.likes;
        agg.comments += primary.comments;
        agg.shares += primary.shares;
        agg.saves += primary.saves;
      }

      topPosts.push({
        postId: post.id,
        targetId: target.id,
        title: post.title,
        platform: target.platform,
        accountId: target.accountId,
        accountHandle: acc?.handle ?? target.accountId,
        scheduledAtUtc: target.scheduledAt.toISOString(),
        permalink: target.permalink ?? undefined,
        views: primary.views,
        reach: primary.reach,
        likes: primary.likes,
        comments: primary.comments,
        shares: primary.shares,
        saves: primary.saves,
        views24h: near24h ? near24h.views : null,
        hours24h: near24h ? near24h.hoursSincePublish : null,
        views72h: near72h ? near72h.views : null,
        hours72h: near72h ? near72h.hoursSincePublish : null,
      });

      const dateKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(target.scheduledAt);
      const dateLabel = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
      }).format(target.scheduledAt);

      const bucket = dailyBuckets.get(dateKey) ?? {
        sortTs: target.scheduledAt.getTime(),
        dateLabel,
        youtubeViews: 0,
        instagramViews: 0,
        likes: 0,
        shares: 0,
        byAccount: {},
      };

      if (target.platform === 'youtube') {
        bucket.youtubeViews += primary.views;
      } else {
        bucket.instagramViews += primary.views > 0 ? primary.views : primary.reach;
      }
      bucket.likes += primary.likes;
      bucket.shares += primary.shares;

      const prevAcc = bucket.byAccount[target.accountId] ?? {
        views: 0,
        reach: 0,
        likes: 0,
        shares: 0,
      };
      bucket.byAccount[target.accountId] = {
        views: prevAcc.views + primary.views,
        reach: prevAcc.reach + primary.reach,
        likes: prevAcc.likes + primary.likes,
        shares: prevAcc.shares + primary.shares,
      };

      dailyBuckets.set(dateKey, bucket);
    }
  }

  topPosts.sort((a, b) => b.views - a.views);

  const dailyMetrics: DailyMetricPoint[] = Array.from(dailyBuckets.values())
    .sort((a, b) => a.sortTs - b.sortTs)
    .slice(-30)
    .map((b) => ({
      dateLabel: b.dateLabel,
      youtubeViews: b.youtubeViews,
      instagramViews: b.instagramViews,
      likes: b.likes,
      shares: b.shares,
      byAccount: b.byAccount,
    }));

  const heatmap = buildBestTimeHeatmap({
    targets: targetMetricInputs,
    audienceActivity: rawHeatmap,
  });

  const recommendedSlots: RecommendedSlotClientSummary[] = accounts.map((acc) => {
    const scheduledCount = rawPosts.reduce(
      (sum, p) =>
        sum +
        p.targets.filter(
          (t) =>
            t.accountId === acc.id &&
            (t.status === 'scheduled' || t.status === 'published')
        ).length,
      0
    );
    return computeAccountSlotRecommendation({
      accountId: acc.id,
      accountHandle: acc.handle,
      platform: acc.platform,
      defaultSlotIst: acc.defaultSlotIst,
      targets: targetMetricInputs,
      scheduledCount,
    });
  });

  return {
    accounts,
    media,
    posts,
    music,
    settings,
    dailyMetrics,
    heatmap,
    topPosts: topPosts.slice(0, 20),
    perAccountMetrics: Array.from(accountAgg.values()),
    recommendedSlots,
  };
}
