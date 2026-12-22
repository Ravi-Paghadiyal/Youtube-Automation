import type { DailyMetricPoint, HeatmapCell } from '@/lib/types';

export const MOCK_DAILY_METRICS: DailyMetricPoint[] = [
  { dateLabel: '24 Nov', youtubeViews: 1420, instagramViews: 3180, likes: 310, shares: 48 },
  { dateLabel: '28 Nov', youtubeViews: 1890, instagramViews: 4200, likes: 425, shares: 64 },
  { dateLabel: '02 Dec', youtubeViews: 2310, instagramViews: 5120, likes: 512, shares: 81 },
  { dateLabel: '06 Dec', youtubeViews: 1980, instagramViews: 4650, likes: 470, shares: 73 },
  { dateLabel: '10 Dec', youtubeViews: 3120, instagramViews: 6890, likes: 740, shares: 118 },
  { dateLabel: '14 Dec', youtubeViews: 2840, instagramViews: 6150, likes: 660, shares: 94 },
  { dateLabel: '18 Dec', youtubeViews: 3690, instagramViews: 8420, likes: 890, shares: 142 },
  { dateLabel: '22 Dec', youtubeViews: 4150, instagramViews: 9310, likes: 980, shares: 168 },
];

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Focus window hours displayed on compact & full heatmaps (IST)
export const HEATMAP_HOURS_IST = [9, 12, 13, 15, 18, 19, 20, 21, 22];

export const MOCK_HEATMAP: HeatmapCell[] = WEEKDAY_LABELS.flatMap((_, weekday) =>
  HEATMAP_HOURS_IST.map((hourIst) => {
    let base = 24;
    if (hourIst === 19) base = 86;
    else if (hourIst === 20) base = weekday >= 4 ? 92 : 76;
    else if (hourIst === 18) base = 71;
    else if (hourIst === 13) base = 58;
    else if (hourIst === 21) base = 63;
    else if (hourIst === 12) base = 47;

    const jitter = ((weekday * 7 + hourIst * 3) % 13) - 4;
    const score = Math.max(10, Math.min(99, base + jitter));
    return { weekday, hourIst, score };
  })
);

export const SUGGESTED_SLOTS_IST = [
  { label: 'Today 19:30 IST', account: '@originkahani.in', medianViews: '8.4k median' },
  { label: 'Tomorrow 12:30 IST', account: '@chaibytes', medianViews: '3.7k median' },
  { label: 'Saturday 20:30 IST', account: '@kathapaper', medianViews: '6.9k median' },
];
