import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@autopost/db';
import { assertQuotaAvailable } from '@/lib/quota';

describe('Phase 3 quota checks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses YouTube publish when daily 6-upload project quota would be exceeded', async () => {
    vi.spyOn(prisma.quotaUsage, 'findUnique').mockResolvedValue({
      id: 'q1',
      dateKey: '2026-12-22',
      platform: 'youtube',
      projectOrAccountKey: 'default-project',
      unitsUsed: 9600,
      updatedAt: new Date(),
    });

    const result = await assertQuotaAvailable({
      youtubeTargetCount: 1,
      instagramExternalIds: [],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain('6/6 uploads used today');
    }
  });

  it('allows YouTube publish when within daily quota', async () => {
    vi.spyOn(prisma.quotaUsage, 'findUnique').mockResolvedValue({
      id: 'q1',
      dateKey: '2026-12-22',
      platform: 'youtube',
      projectOrAccountKey: 'default-project',
      unitsUsed: 3200,
      updatedAt: new Date(),
    });

    const result = await assertQuotaAvailable({
      youtubeTargetCount: 1,
      instagramExternalIds: [],
    });

    expect(result.ok).toBe(true);
  });
});
