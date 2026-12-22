import { describe, expect, it } from 'vitest';
import {
  buildBestTimeHeatmap,
  computeAccountSlotRecommendation,
  computeMedian,
  pickComparisonSnapshots,
  type TargetMetricInput,
} from '@/lib/best-time';

describe('Phase 8 best-time engine & snapshot comparisons', () => {
  it('computes median correctly for odd and even sample counts', () => {
    expect(computeMedian([])).toBe(0);
    expect(computeMedian([100, 900, 300])).toBe(300);
    expect(computeMedian([100, 200, 400, 1000])).toBe(300);
  });

  it('picks snapshots nearest 24h and 72h from irregular 6-hour snapshots', () => {
    const { latest, near24h, near72h } = pickComparisonSnapshots([
      { hoursSincePublish: 6, views: 200, reach: 150, likes: 12, comments: 1, shares: 2, saves: 1 },
      { hoursSincePublish: 25, views: 1450, reach: 1200, likes: 90, comments: 6, shares: 10, saves: 14 },
      { hoursSincePublish: 30, views: 1620, reach: 1320, likes: 98, comments: 7, shares: 12, saves: 16 },
      { hoursSincePublish: 69, views: 4100, reach: 3500, likes: 240, comments: 15, shares: 31, saves: 40 },
    ]);

    expect(near24h?.hoursSincePublish).toBe(25);
    expect(near24h?.views).toBe(1450);
    expect(near72h?.hoursSincePublish).toBe(69);
    expect(latest?.hoursSincePublish).toBe(69);
  });

  it('does not report a fresh snapshot as the 24h or 72h result', () => {
    const { latest, near24h, near72h } = pickComparisonSnapshots([
      { hoursSincePublish: 1, views: 2, reach: 0, likes: 1, comments: 0, shares: 0, saves: 0 },
    ]);
    expect(latest?.views).toBe(2);
    expect(near24h).toBeNull();
    expect(near72h).toBeNull();
  });

  it('builds heatmap purely from own post metrics when online_followers is empty (<100 followers)', () => {
    const targets: TargetMetricInput[] = [
      {
        id: 't1',
        accountId: 'acc-ig',
        platform: 'instagram',
        // 2026-12-21T14:00:00Z = Mon 19:30 IST
        scheduledAt: new Date('2026-12-21T14:00:00Z'),
        metrics: [
          { hoursSincePublish: 72, views: 5000, reach: 4200, likes: 300, comments: 20, shares: 40, saves: 50 },
        ],
      },
    ];

    const cells = buildBestTimeHeatmap({ targets, audienceActivity: [] });
    expect(cells.length).toBeGreaterThan(0);
    const mon19 = cells.find((c) => c.weekday === 0 && c.hourIst === 19);
    expect(mon19?.score).toBe(100);
  });

  it('locks top 2 median slots after 5+ posts each and injects ~20% explore slot in IST 12-hour AM/PM', () => {
    // Give 19:30 (14:00Z) and 20:30 (15:00Z) 5 posts each with high median views,
    // and 13:00 (07:30Z) 1 post (explore candidate).
    const targets: TargetMetricInput[] = [
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `a-${i}`,
        accountId: 'acc-1',
        platform: 'instagram' as const,
        scheduledAt: new Date(`2026-12-1${i + 1}T14:00:00Z`), // 19:30 IST
        metrics: [
          { hoursSincePublish: 72, views: 8000, reach: 7000, likes: 500, comments: 20, shares: 50, saves: 80 },
        ],
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `b-${i}`,
        accountId: 'acc-1',
        platform: 'instagram' as const,
        scheduledAt: new Date(`2026-12-1${i + 1}T15:00:00Z`), // 20:30 IST
        metrics: [
          { hoursSincePublish: 72, views: 6200, reach: 5400, likes: 380, comments: 15, shares: 35, saves: 60 },
        ],
      })),
      {
        id: 'c-0',
        accountId: 'acc-1',
        platform: 'instagram',
        scheduledAt: new Date('2026-12-11T07:30:00Z'), // 13:00 IST
        metrics: [
          { hoursSincePublish: 72, views: 1500, reach: 1200, likes: 80, comments: 4, shares: 5, saves: 10 },
        ],
      },
    ];

    const lockedTurn = computeAccountSlotRecommendation({
      accountId: 'acc-1',
      accountHandle: '@originkahani.in',
      platform: 'instagram',
      defaultSlotIst: '19:30',
      targets,
      scheduledCount: 10,
      now: new Date('2026-12-22T10:00:00Z'),
    });
    expect(lockedTurn.isExplore).toBe(false);
    expect(lockedTurn.label12).toBe('7:30 PM');

    // Every 5th scheduled slot (index % 5 === 4) triggers ~20% explore
    const exploreTurn = computeAccountSlotRecommendation({
      accountId: 'acc-1',
      accountHandle: '@originkahani.in',
      platform: 'instagram',
      defaultSlotIst: '19:30',
      targets,
      scheduledCount: 14,
      now: new Date('2026-12-22T10:00:00Z'),
    });
    expect(exploreTurn.isExplore).toBe(true);
    expect(exploreTurn.label12).toBe('1:00 PM');
  });
});
