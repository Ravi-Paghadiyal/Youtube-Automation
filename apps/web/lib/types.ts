export type Platform = 'youtube' | 'instagram';

export type AccountHealth = 'ok' | 'expiring' | 'reconnect_needed';

export type TargetStatus =
  | 'draft'
  | 'scheduled'
  | 'uploading'
  | 'processing'
  | 'published'
  | 'failed';

export type AudioMode = 'original' | 'mix' | 'ig_library';

export type LicenseType =
  | 'own'
  | 'paid_library'
  | 'youtube_standard'
  | 'youtube_cc_by'
  | 'meta_sound_collection'
  | 'ig_library'
  | 'copyrighted';

export interface SocialAccount {
  id: string;
  platform: Platform;
  externalId: string;
  name: string;
  handle: string;
  avatarUrl?: string;
  avatarInitials: string;
  accentColor: string;
  status: AccountHealth;
  tokenType: string;
  isTestingApp: boolean;
  expiresAtUtc: string | null;
  daysUntilExpiry: number | null;
  expiryLabel: string;
  lastError?: string;
  dailyQuotaUsed: number;
  dailyQuotaLimit: number;
  quotaUnitLabel: string;
  defaultSlotIst: string;
}

export interface MediaAsset {
  id: string;
  title: string;
  source: 'kit' | 'upload';
  kitReelName?: string;
  durationSec: number;
  width: number;
  height: number;
  sizeMb: number;
  createdAtUtc: string;
  posterBg: string;
  posterAccent: string;
  hookLine: string;
  suggestedCopy: {
    ytTitle: string;
    ytDescription: string;
    ytTags: string[];
    ytSyntheticMedia?: boolean;
    igCaption: string;
    igHashtags: string[];
  };
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  source: string;
  licenseType: LicenseType;
  allowedPlatforms: Platform[];
  attributionText?: string;
  durationSec: number;
  bpm: number;
  notes: string;
}

export interface PostTarget {
  id: string;
  postId: string;
  accountId: string;
  platform: Platform;
  scheduledAtUtc: string;
  status: TargetStatus;
  platformVideoOrMediaId?: string;
  permalink?: string;
  error?: string;
  attempts: number;
  audioMode: AudioMode;
  musicTrackId?: string;
  igAudioId?: string;
  audioStartSec?: number;
  audioEndSec?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  ducking?: boolean;
  audioVolume?: number;
  videoVolume?: number;
  renderedVariantKey?: string;
  ytTitle?: string;
  ytDescription?: string;
  ytPrivacy?: 'private' | 'unlisted' | 'public';
  ytMadeForKids?: boolean;
  ytSyntheticMedia?: boolean;
  ytCategoryId?: string;
  igCaption?: string;
  igShareToFeed?: boolean;
}

export interface PostRecord {
  id: string;
  mediaId: string;
  title: string;
  caption: string;
  hashtags: string[];
  createdAtUtc: string;
  targets: PostTarget[];
}

export interface DailyMetricPoint {
  dateLabel: string;
  youtubeViews: number;
  instagramViews: number;
  likes: number;
  shares: number;
  byAccount?: Record<string, { views: number; reach: number; likes: number; shares: number }>;
}

export interface TopPostMetric {
  postId: string;
  targetId: string;
  title: string;
  platform: Platform;
  accountId: string;
  accountHandle: string;
  scheduledAtUtc: string;
  permalink?: string;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  views24h: number | null;
  hours24h: number | null;
  views72h: number | null;
  hours72h: number | null;
}

export interface PerAccountMetric {
  accountId: string;
  accountName: string;
  accountHandle: string;
  platform: Platform;
  publishedCount: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
}

export interface RecommendedSlotClientSummary {
  accountId: string;
  accountHandle: string;
  platform: Platform;
  hhmm: string;
  label12: string;
  utcIso: string;
  istLabel: string;
  isExplore: boolean;
  medianViews: number;
  slots: Array<{
    hhmm: string;
    label12: string;
    medianViews: number;
    postCount: number;
    role: 'locked' | 'explore' | 'candidate';
  }>;
}

export interface HeatmapCell {
  weekday: number; // 0 = Mon .. 6 = Sun
  hourIst: number; // 0 .. 23
  score: number; // 0 .. 100
}

export interface AppSettings {
  timezone: string;
  kitDir: string;
  defaultYtPrivacy: 'private' | 'unlisted' | 'public';
  youtubeSlotIst: string;
  instagramSlotIst: string;
  weekendSlotIst: string;
  alertsTelegramEnabled: boolean;
  alertsTelegramHandle: string;
  alertsEmailEnabled: boolean;
  alertsEmailAddress: string;
  autopilotEnabled: boolean;
  autopilotApproveFirst: boolean;
  autopilotMaxPerDay: number;
  missedJobPolicy: 'run_late' | 'mark_failed';
  missedGraceMinutes: number;
}
