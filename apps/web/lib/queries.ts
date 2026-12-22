import { computeTokenHealth, prisma } from '@autopost/db';
import type {
  AppSettings,
  DailyMetricPoint,
  HeatmapCell,
  MediaAsset,
  MusicTrack,
  PostRecord,
  SocialAccount,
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
    rawMetrics,
    rawHeatmap,
  ] = await Promise.all([
    prisma.socialAccount.findMany({ orderBy: [{ platform: 'asc' }, { createdAt: 'asc' }] }),
    prisma.mediaAsset.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.post.findMany({
      include: { targets: { orderBy: { scheduledAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.musicTrack.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.appSetting.findUnique({ where: { id: 'default' } }),
    prisma.quotaUsage.findMany({
      where: { dateKey: { in: [todayPacific, todayUtc] } },
    }),
    prisma.metric.findMany({ orderBy: { capturedAt: 'asc' }, take: 60 }),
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
    missedJobPolicy:
      rawSettings?.missedJobPolicy === 'mark_failed' ? 'mark_failed' : 'run_late',
    missedGraceMinutes: rawSettings?.missedGraceMinutes ?? 120,
  };

  const dailyMetrics: DailyMetricPoint[] = rawMetrics.map((m) => ({
    dateLabel: new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
    }).format(m.capturedAt),
    youtubeViews: m.views,
    instagramViews: m.reach,
    likes: m.likes,
    shares: m.shares,
  }));

  const heatmap: HeatmapCell[] = rawHeatmap.map((h) => ({
    weekday: h.weekday,
    hourIst: h.hourIst,
    score: h.value,
  }));

  return {
    accounts,
    media,
    posts,
    music,
    settings,
    dailyMetrics,
    heatmap,
  };
}
