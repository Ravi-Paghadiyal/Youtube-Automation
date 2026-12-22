import { formatTimeIst, nextSlotIstInput, istInputToUtcIso, formatSlot12 } from './format';
import type { HeatmapCell, Platform } from './types';

export const FOCUS_HEATMAP_HOURS_IST = [9, 12, 13, 15, 18, 19, 20, 21, 22];

const CANDIDATE_SLOTS_IST: Record<Platform, string[]> = {
  instagram: ['19:30', '13:00', '20:30'],
  youtube: ['18:00', '12:30', '20:30'],
};

const IST_OFFSET_MS = 330 * 60 * 1000;

export interface MetricSnapshotLike {
  hoursSincePublish: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
}

export interface TargetMetricInput {
  id: string;
  accountId: string;
  platform: Platform;
  scheduledAt: Date;
  metrics: MetricSnapshotLike[];
}

export interface AudienceActivityInput {
  accountId: string;
  weekday: number; // 0=Mon..6=Sun
  hourIst: number; // 0..23
  value: number;
}

export interface SlotPerformance {
  hhmm: string;
  label12: string;
  medianViews: number;
  postCount: number;
  role: 'locked' | 'explore' | 'candidate';
}

export interface RecommendedSlotSummary {
  accountId: string;
  accountHandle: string;
  platform: Platform;
  hhmm: string;
  label12: string;
  utcIso: string;
  istLabel: string;
  isExplore: boolean;
  medianViews: number;
  slots: SlotPerformance[];
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return Math.round(sorted[mid]);
}

/**
 * Picks snapshots nearest to 24h and 72h (since the worker runs every 6h)
 * plus the latest available snapshot.
 */
export function pickComparisonSnapshots(metrics: MetricSnapshotLike[]): {
  latest: MetricSnapshotLike | null;
  near24h: MetricSnapshotLike | null;
  near72h: MetricSnapshotLike | null;
} {
  if (metrics.length === 0) {
    return { latest: null, near24h: null, near72h: null };
  }

  // A snapshot only counts as "~24h" / "~72h" when it was taken reasonably close to that age;
  // a 1-hour-old snapshot must not be shown as the 24h or 72h result.
  const WINDOW_24H: [number, number] = [12, 48];
  const WINDOW_72H: [number, number] = [48, 120];
  const inWindow = (h: number, [lo, hi]: [number, number]) => h >= lo && h <= hi;

  let latest = metrics[0];
  let near24h: MetricSnapshotLike | null = null;
  let near72h: MetricSnapshotLike | null = null;

  for (const m of metrics) {
    if (m.hoursSincePublish > latest.hoursSincePublish) {
      latest = m;
    }
    if (
      inWindow(m.hoursSincePublish, WINDOW_24H) &&
      (!near24h ||
        Math.abs(m.hoursSincePublish - 24) < Math.abs(near24h.hoursSincePublish - 24))
    ) {
      near24h = m;
    }
    if (
      inWindow(m.hoursSincePublish, WINDOW_72H) &&
      (!near72h ||
        Math.abs(m.hoursSincePublish - 72) < Math.abs(near72h.hoursSincePublish - 72))
    ) {
      near72h = m;
    }
  }

  return { latest, near24h, near72h };
}

export function getIstParts(date: Date): {
  weekday: number; // 0=Mon..6=Sun
  hourIst: number;
  minuteIst: number;
  hhmm: string;
} {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const jsDay = ist.getUTCDay(); // 0=Sun..6=Sat
  const weekday = jsDay === 0 ? 6 : jsDay - 1;
  const hourIst = ist.getUTCHours();
  const minuteIst = ist.getUTCMinutes();
  const hhmm = `${String(hourIst).padStart(2, '0')}:${minuteIst >= 30 ? '30' : '00'}`;
  return { weekday, hourIst, minuteIst, hhmm };
}

export function buildBestTimeHeatmap(params: {
  targets: TargetMetricInput[];
  audienceActivity: AudienceActivityInput[];
  accountId?: string;
}): HeatmapCell[] {
  const ownBuckets = new Map<string, number[]>();
  const scopedTargets = params.accountId
    ? params.targets.filter((t) => t.accountId === params.accountId)
    : params.targets;

  for (const target of scopedTargets) {
    const { near72h, latest } = pickComparisonSnapshots(target.metrics);
    const snap = near72h ?? latest;
    if (!snap) continue;
    const { weekday, hourIst } = getIstParts(target.scheduledAt);
    const key = `${weekday}-${hourIst}`;
    const arr = ownBuckets.get(key) ?? [];
    arr.push(snap.views);
    ownBuckets.set(key, arr);
  }

  const ownMedians = new Map<string, number>();
  let maxOwn = 0;
  for (const [key, values] of ownBuckets.entries()) {
    const med = computeMedian(values);
    ownMedians.set(key, med);
    if (med > maxOwn) maxOwn = med;
  }

  const audienceBuckets = new Map<string, number[]>();
  const scopedAudience = params.accountId
    ? params.audienceActivity.filter((a) => a.accountId === params.accountId)
    : params.audienceActivity;

  for (const row of scopedAudience) {
    const key = `${row.weekday}-${row.hourIst}`;
    const arr = audienceBuckets.get(key) ?? [];
    arr.push(row.value);
    audienceBuckets.set(key, arr);
  }

  let maxAudience = 0;
  const audienceAvg = new Map<string, number>();
  for (const [key, vals] of audienceBuckets.entries()) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    audienceAvg.set(key, avg);
    if (avg > maxAudience) maxAudience = avg;
  }

  if (maxOwn === 0 && maxAudience === 0) {
    return [];
  }

  const cells: HeatmapCell[] = [];
  for (let weekday = 0; weekday < 7; weekday += 1) {
    for (const hourIst of FOCUS_HEATMAP_HOURS_IST) {
      const key = `${weekday}-${hourIst}`;
      const ownNorm = maxOwn > 0 ? ((ownMedians.get(key) ?? 0) / maxOwn) * 100 : 0;
      const audNorm =
        maxAudience > 0 ? ((audienceAvg.get(key) ?? 0) / maxAudience) * 100 : 0;

      const score =
        maxOwn > 0 && maxAudience > 0
          ? Math.round(ownNorm * 0.7 + audNorm * 0.3)
          : Math.round(maxOwn > 0 ? ownNorm : audNorm);

      cells.push({ weekday, hourIst, score });
    }
  }

  return cells;
}

export function computeAccountSlotRecommendation(params: {
  accountId: string;
  accountHandle: string;
  platform: Platform;
  defaultSlotIst: string;
  targets: TargetMetricInput[];
  scheduledCount?: number;
  now?: Date;
}): RecommendedSlotSummary {
  const now = params.now ?? new Date();
  const candidates = Array.from(
    new Set([params.defaultSlotIst, ...CANDIDATE_SLOTS_IST[params.platform]])
  );

  const accountTargets = params.targets.filter(
    (t) => t.accountId === params.accountId
  );

  const slotViews = new Map<string, number[]>();
  for (const hhmm of candidates) {
    slotViews.set(hhmm, []);
  }

  for (const target of accountTargets) {
    const { near72h, near24h, latest } = pickComparisonSnapshots(target.metrics);
    const snap = near72h ?? near24h ?? latest;
    if (!snap) continue;
    const { hhmm } = getIstParts(target.scheduledAt);
    const arr = slotViews.get(hhmm) ?? [];
    arr.push(snap.views);
    slotViews.set(hhmm, arr);
  }

  const ranked = Array.from(slotViews.entries())
    .map(([hhmm, views]) => ({
      hhmm,
      label12: formatSlot12(hhmm),
      medianViews: computeMedian(views),
      postCount: views.length,
    }))
    .sort((a, b) => b.medianViews - a.medianViews || b.postCount - a.postCount);

  const slotsWithEnoughData = ranked.filter((s) => s.postCount >= 5);
  const hasLockedPair = slotsWithEnoughData.length >= 2;

  const lockedSet = new Set<string>(
    hasLockedPair
      ? [slotsWithEnoughData[0].hhmm, slotsWithEnoughData[1].hhmm]
      : []
  );

  // Explore slot: lowest-count candidate outside lockedSet (or 3rd ranked)
  const exploreCandidate =
    ranked
      .filter((s) => !lockedSet.has(s.hhmm))
      .sort((a, b) => a.postCount - b.postCount)[0] ?? ranked[0];

  const slots: SlotPerformance[] = ranked.map((s) => ({
    ...s,
    role: lockedSet.has(s.hhmm)
      ? 'locked'
      : s.hhmm === exploreCandidate?.hhmm
        ? 'explore'
        : 'candidate',
  }));

  const scheduledIdx = params.scheduledCount ?? accountTargets.length;
  // ~20% explore slot (every 5th post), or rotate least-tested candidate during warm-up
  const useExplore = hasLockedPair && scheduledIdx % 5 === 4;

  const chosen = useExplore
    ? exploreCandidate
    : hasLockedPair
      ? slotsWithEnoughData[scheduledIdx % 2]
      : ranked.find((s) => s.postCount < 5) ?? ranked[0];

  const chosenHhmm = chosen?.hhmm ?? params.defaultSlotIst;
  const istInput = nextSlotIstInput(chosenHhmm, now);
  const utcIso = istInputToUtcIso(istInput);

  const istDayLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(utcIso));

  const todayIstDay = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now);

  const prefix = istDayLabel === todayIstDay ? 'Today' : istDayLabel;
  const time12 = formatTimeIst(utcIso);

  return {
    accountId: params.accountId,
    accountHandle: params.accountHandle,
    platform: params.platform,
    hhmm: chosenHhmm,
    label12: formatSlot12(chosenHhmm),
    utcIso,
    istLabel: `${prefix} ${time12} IST`,
    isExplore: useExplore,
    medianViews: chosen?.medianViews ?? 0,
    slots,
  };
}
