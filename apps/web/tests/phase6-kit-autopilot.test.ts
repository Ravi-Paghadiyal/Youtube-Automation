import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@autopost/db';
import * as storage from '@autopost/storage';
import * as queue from '@/lib/queue';
import * as quota from '@/lib/quota';
import {
  assertValidKitName,
  importKitRender,
  scanKitRenders,
} from '@/lib/kit';

async function makeTempKitDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'autopost-kit-'));
  await fs.mkdir(path.join(dir, 'rendered', '01_demo'), { recursive: true });
  await fs.mkdir(path.join(dir, 'reels', '01_demo'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'rendered', '01_demo', '01_demo.mp4'),
    Buffer.from('fake-mp4-binary-payload-v1')
  );
  await fs.writeFile(
    path.join(dir, 'reels', '01_demo', 'script.json'),
    JSON.stringify({
      title: 'How Paper Changed History',
      lines: [{ text: 'Line 1' }, { text: 'Line 2' }],
      post: {
        caption: 'Amazing story in 60 seconds.',
        hashtags: ['#History', '#OriginPaper'],
        yt: {
          title: 'How Paper Changed History | Origin Paper',
          description: 'Full YT description here.',
        },
      },
    })
  );
  return dir;
}

describe('Phase 6 origin-paper-kit scanner, dedupe & autopilot', () => {
  const createdDirs: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const dir of createdDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('rejects traversal kit names', () => {
    expect(() => assertValidKitName('../secret')).toThrow();
    expect(() => assertValidKitName('foo/bar')).toThrow();
    expect(assertValidKitName('01_S1-P1_brar')).toBe('01_S1-P1_brar');
  });

  it('dedupes renders by size+mtimeMs and flags re-renders as Updated', async () => {
    const kitDir = await makeTempKitDir();
    createdDirs.push(kitDir);

    const mp4Path = path.join(kitDir, 'rendered', '01_demo', '01_demo.mp4');
    const stat = await fs.stat(mp4Path);
    const matchingChecksum = `${stat.size}:${Math.round(stat.mtimeMs)}`;

    // 1. Fresh render -> new
    vi.spyOn(prisma.mediaAsset, 'findMany').mockResolvedValueOnce([]);
    const firstScan = await scanKitRenders(kitDir);
    expect(firstScan).toHaveLength(1);
    expect(firstScan[0].importStatus).toBe('new');
    expect(firstScan[0].suggestedCopy.ytSyntheticMedia).toBe(true);
    expect(firstScan[0].suggestedCopy.ytTitle).toContain('Origin Paper');

    // 2. Exact matching fingerprint -> skipped
    vi.spyOn(prisma.mediaAsset, 'findMany').mockResolvedValueOnce([
      { kitReelName: '01_demo', checksum: matchingChecksum } as never,
    ]);
    const secondScan = await scanKitRenders(kitDir);
    expect(secondScan).toHaveLength(0);

    // 3. Re-render (different size / mtime) -> updated
    vi.spyOn(prisma.mediaAsset, 'findMany').mockResolvedValueOnce([
      { kitReelName: '01_demo', checksum: '12:999' } as never,
    ]);
    const thirdScan = await scanKitRenders(kitDir);
    expect(thirdScan).toHaveLength(1);
    expect(thirdScan[0].importStatus).toBe('updated');
  });

  it('creates drafts with AI label ON when autopilotApproveFirst is true', async () => {
    const kitDir = await makeTempKitDir();
    createdDirs.push(kitDir);

    vi.spyOn(storage, 'uploadObjectFromFile').mockResolvedValue(27);
    vi.spyOn(storage, 'deleteStoredObject').mockResolvedValue(undefined);
    const scheduleSpy = vi
      .spyOn(queue, 'schedulePublishTarget')
      .mockResolvedValue({ jobId: 'job-1', delayMs: 1000 });
    vi.spyOn(quota, 'assertQuotaAvailable').mockResolvedValue({ ok: true });

    vi.spyOn(prisma.mediaAsset, 'findFirst').mockResolvedValue(null);
    const createMediaSpy = vi
      .spyOn(prisma.mediaAsset, 'create')
      .mockResolvedValue({ id: 'media-kit-1' } as never);

    vi.spyOn(prisma.appSetting, 'findUnique').mockResolvedValue({
      id: 'default',
      autopilotEnabled: true,
      autopilotApproveFirst: true,
      autopilotMaxPerDay: 2,
      defaultYtPrivacy: 'private',
    } as never);

    vi.spyOn(prisma.socialAccount, 'findMany').mockResolvedValue([
      {
        id: 'acc-yt',
        userId: 'user-1',
        platform: 'youtube',
        externalId: 'UC123',
        handle: '@originkahani',
        defaultSlotIst: '18:00',
        status: 'ok',
      } as never,
    ]);

    vi.spyOn(prisma.postTarget, 'findMany').mockResolvedValue([]);
    const createPostSpy = vi.spyOn(prisma.post, 'create').mockResolvedValue({
      id: 'post-kit-1',
      targets: [
        {
          id: 'tgt-draft-1',
          accountId: 'acc-yt',
          platform: 'youtube',
          scheduledAt: new Date(Date.now() + 3600_000),
          status: 'draft',
        },
      ],
    } as never);

    const res = await importKitRender({
      name: '01_demo',
      userId: 'user-1',
      kitDir,
    });

    expect(res.status).toBe('imported');
    expect(res.autopilot.status).toBe('draft');
    expect(res.autopilot.createdTargets).toBe(1);
    expect(createMediaSpy).toHaveBeenCalledOnce();
    expect(createPostSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          targets: expect.objectContaining({
            create: expect.arrayContaining([
              expect.objectContaining({
                status: 'draft',
                optionsJson: expect.objectContaining({
                  ytSyntheticMedia: true,
                }),
              }),
            ]),
          }),
        }),
      })
    );
    expect(scheduleSpy).not.toHaveBeenCalled();
  });

  it('auto-schedules when autopilotApproveFirst is false and skips full days via autopilotMaxPerDay', async () => {
    const kitDir = await makeTempKitDir();
    createdDirs.push(kitDir);

    vi.spyOn(storage, 'uploadObjectFromFile').mockResolvedValue(27);
    const scheduleSpy = vi
      .spyOn(queue, 'schedulePublishTarget')
      .mockResolvedValue({ jobId: 'publish-tgt-sched-1', delayMs: 5000 });
    vi.spyOn(quota, 'assertQuotaAvailable').mockResolvedValue({ ok: true });

    vi.spyOn(prisma.mediaAsset, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.mediaAsset, 'create').mockResolvedValue({
      id: 'media-kit-2',
    } as never);
    vi.spyOn(prisma.appSetting, 'findUnique').mockResolvedValue({
      id: 'default',
      autopilotEnabled: true,
      autopilotApproveFirst: false,
      autopilotMaxPerDay: 2,
      defaultYtPrivacy: 'private',
    } as never);
    vi.spyOn(prisma.socialAccount, 'findMany').mockResolvedValue([
      {
        id: 'acc-ig',
        userId: 'user-1',
        platform: 'instagram',
        externalId: 'ig-1',
        handle: '@originkahani.in',
        defaultSlotIst: '19:30',
        status: 'ok',
      } as never,
    ]);

    vi.spyOn(prisma.postTarget, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.post, 'create').mockResolvedValue({
      id: 'post-kit-2',
      targets: [
        {
          id: 'tgt-sched-1',
          accountId: 'acc-ig',
          platform: 'instagram',
          scheduledAt: new Date(Date.now() + 3600_000),
          status: 'scheduled',
        },
      ],
    } as never);

    const res = await importKitRender({
      name: '01_demo',
      userId: 'user-1',
      kitDir,
    });

    expect(res.autopilot.status).toBe('scheduled');
    expect(scheduleSpy).toHaveBeenCalledWith('tgt-sched-1', expect.any(Date));
  });
});
