import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { prisma } from '@autopost/db';
import { deleteStoredObject, uploadObjectFromFile } from '@autopost/storage';
import { computeAccountSlotRecommendation } from './best-time';
import { istInputToUtcIso, YOUTUBE_TITLE_MAX } from './format';
import { logger } from './logger';
import { schedulePublishTarget } from './queue';
import { assertQuotaAvailable } from './quota';

const execFileAsync = promisify(execFile);

export interface KitScriptJson {
  title?: string;
  lines?: Array<{ text?: string }>;
  post?: {
    caption?: string;
    hashtags?: string[];
    yt?: {
      title?: string;
      description?: string;
    };
  };
}

export interface KitRenderItem {
  name: string;
  title: string;
  hookLine: string;
  sizeBytes: number;
  mtimeMs: number;
  fingerprint: string;
  importStatus: 'new' | 'updated';
  hasScript: boolean;
  suggestedCopy: {
    ytTitle: string;
    ytDescription: string;
    ytTags: string[];
    ytSyntheticMedia: boolean;
    igCaption: string;
    igHashtags: string[];
  };
}

export function assertValidKitName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || !/^[a-zA-Z0-9._-]+$/.test(trimmed) || trimmed.includes('..')) {
    throw new Error(`Invalid kit reel name: "${name}"`);
  }
  return trimmed;
}

export async function resolveKitDir(): Promise<string> {
  const envDir = process.env.KIT_DIR?.trim();
  if (envDir) return envDir;
  const settings = await prisma.appSetting.findUnique({ where: { id: 'default' } });
  return settings?.kitDir?.trim() || '';
}

async function probeVideoMetadata(
  filePath: string
): Promise<{ durationSec: number; width: number; height: number }> {
  const ffprobe = process.env.FFPROBE_PATH?.trim() || 'ffprobe';
  try {
    const { stdout } = await execFileAsync(ffprobe, [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:format=duration',
      '-of',
      'json',
      filePath,
    ]);
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const stream = parsed.streams?.[0];
    const durationSec = Math.max(
      1,
      Math.round(Number(parsed.format?.duration ?? 55))
    );
    return {
      durationSec,
      width: stream?.width || 1080,
      height: stream?.height || 1920,
    };
  } catch {
    return { durationSec: 55, width: 1080, height: 1920 };
  }
}

async function readKitMetadata(kitDir: string, name: string) {
  const safeName = assertValidKitName(name);
  const mp4Path = path.join(kitDir, 'rendered', safeName, `${safeName}.mp4`);
  const scriptPath = path.join(kitDir, 'reels', safeName, 'script.json');

  const stat = await fs.stat(mp4Path);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Rendered MP4 not found for "${safeName}"`);
  }

  let script: KitScriptJson | null = null;
  try {
    const raw = await fs.readFile(scriptPath, 'utf8');
    script = JSON.parse(raw) as KitScriptJson;
  } catch {
    script = null;
  }

  const hashtags = (script?.post?.hashtags ?? [])
    .map((h) => h.trim())
    .filter(Boolean);
  const cleanTags = hashtags.map((h) => h.replace(/^#/, ''));
  const title =
    script?.post?.yt?.title?.trim() ||
    script?.title?.trim() ||
    safeName;
  const igCaption = script?.post?.caption?.trim() || title;
  const ytDescription =
    script?.post?.yt?.description?.trim() || igCaption;
  const hookLine =
    (script?.lines ?? [])
      .slice(0, 3)
      .map((l) => l.text?.trim())
      .filter(Boolean)
      .join(' ') || title;

  const fingerprint = `${stat.size}:${Math.round(stat.mtimeMs)}`;

  return {
    name: safeName,
    mp4Path,
    sizeBytes: stat.size,
    mtimeMs: Math.round(stat.mtimeMs),
    fingerprint,
    hasScript: Boolean(script),
    title,
    hookLine,
    suggestedCopy: {
      ytTitle: title.slice(0, YOUTUBE_TITLE_MAX),
      ytDescription,
      ytTags: cleanTags,
      ytSyntheticMedia: true,
      igCaption,
      igHashtags: hashtags,
    },
  };
}

export async function scanKitRenders(kitDir: string): Promise<KitRenderItem[]> {
  if (!kitDir) return [];
  const renderedDir = path.join(kitDir, 'rendered');

  let entries;
  try {
    entries = await fs.readdir(renderedDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const existingKitAssets = await prisma.mediaAsset.findMany({
    where: { source: 'kit', kitReelName: { not: null } },
    select: { kitReelName: true, checksum: true },
  });
  const existingByName = new Map(
    existingKitAssets.map((a) => [a.kitReelName!, a.checksum])
  );

  const items: KitRenderItem[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const meta = await readKitMetadata(kitDir, entry.name);
      const existingFingerprint = existingByName.get(meta.name);
      if (existingFingerprint && existingFingerprint === meta.fingerprint) {
        continue; // Already imported with matching size + mtime
      }

      items.push({
        name: meta.name,
        title: meta.title,
        hookLine: meta.hookLine,
        sizeBytes: meta.sizeBytes,
        mtimeMs: meta.mtimeMs,
        fingerprint: meta.fingerprint,
        importStatus: existingFingerprint ? 'updated' : 'new',
        hasScript: meta.hasScript,
        suggestedCopy: meta.suggestedCopy,
      });
    } catch {
      // Skip folders without a valid rendered/<name>/<name>.mp4
    }
  }

  return items.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

const IST_OFFSET_MS = 330 * 60 * 1000;

function istDateKey(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
}

async function findNextFreeSlotUtc(params: {
  accountId: string;
  platform: 'youtube' | 'instagram';
  preferredHhmm: string;
  maxPerDay: number;
  now?: Date;
}): Promise<Date | null> {
  const now = params.now ?? new Date();
  const existingTargets = await prisma.postTarget.findMany({
    where: {
      accountId: params.accountId,
      status: { in: ['draft', 'scheduled', 'uploading', 'processing', 'published'] },
      scheduledAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) },
    },
    select: { scheduledAt: true },
  });

  const countByIstDay = new Map<string, number>();
  for (const t of existingTargets) {
    const key = istDateKey(t.scheduledAt);
    countByIstDay.set(key, (countByIstDay.get(key) ?? 0) + 1);
  }

  const [hStr = '19', mStr = '30'] = params.preferredHhmm.split(':');
  const hh = Number(hStr);
  const mm = Number(mStr);

  for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
    const istNow = new Date(now.getTime() + IST_OFFSET_MS);
    const candidateIst = new Date(
      Date.UTC(
        istNow.getUTCFullYear(),
        istNow.getUTCMonth(),
        istNow.getUTCDate() + dayOffset,
        hh,
        mm
      )
    );
    const pad = (n: number) => String(n).padStart(2, '0');
    const istInput = `${candidateIst.getUTCFullYear()}-${pad(
      candidateIst.getUTCMonth() + 1
    )}-${pad(candidateIst.getUTCDate())}T${pad(hh)}:${pad(mm)}`;
    const utcDate = new Date(istInputToUtcIso(istInput));
    if (utcDate.getTime() <= now.getTime() + 60_000) continue;

    const dayKey = istDateKey(utcDate);
    if ((countByIstDay.get(dayKey) ?? 0) >= params.maxPerDay) {
      continue;
    }

    const slotOccupied = existingTargets.some(
      (t) => Math.abs(t.scheduledAt.getTime() - utcDate.getTime()) < 30 * 60_000
    );
    if (slotOccupied) continue;

    return utcDate;
  }

  return null;
}

export async function runAutopilotForImportedMedia(params: {
  mediaId: string;
  userId: string;
  meta: Awaited<ReturnType<typeof readKitMetadata>>;
}): Promise<{ createdTargets: number; status: 'draft' | 'scheduled' | 'skipped' }> {
  const settings = await prisma.appSetting.findUnique({ where: { id: 'default' } });
  if (!settings?.autopilotEnabled) {
    return { createdTargets: 0, status: 'skipped' };
  }

  const accounts = await prisma.socialAccount.findMany({
    where: {
      userId: params.userId,
      status: { not: 'reconnect_needed' },
    },
    orderBy: [{ platform: 'asc' }, { createdAt: 'asc' }],
  });
  if (accounts.length === 0) {
    return { createdTargets: 0, status: 'skipped' };
  }

  const publishedWithMetrics = await prisma.postTarget.findMany({
    where: { status: 'published' },
    include: { metrics: true },
  });

  const targetStatus = settings.autopilotApproveFirst ? 'draft' : 'scheduled';
  const maxPerDay = Math.max(1, settings.autopilotMaxPerDay || 2);

  const plannedTargets: Array<{
    account: (typeof accounts)[number];
    scheduledAt: Date;
  }> = [];

  for (const acc of accounts) {
    const rec = computeAccountSlotRecommendation({
      accountId: acc.id,
      accountHandle: acc.handle,
      platform: acc.platform,
      defaultSlotIst: acc.defaultSlotIst,
      targets: publishedWithMetrics,
    });

    const freeSlot = await findNextFreeSlotUtc({
      accountId: acc.id,
      platform: acc.platform,
      preferredHhmm: rec.hhmm,
      maxPerDay,
    });
    if (!freeSlot) continue;

    const quotaOk = await assertQuotaAvailable({
      youtubeTargetDates: acc.platform === 'youtube' ? [freeSlot] : [],
      instagramExternalIds: acc.platform === 'instagram' ? [acc.externalId] : [],
    });
    if (!quotaOk.ok) {
      logger.warn({ accountId: acc.id, reason: quotaOk.reason }, 'Autopilot skipped account due to quota');
      continue;
    }

    plannedTargets.push({ account: acc, scheduledAt: freeSlot });
  }

  if (plannedTargets.length === 0) {
    return { createdTargets: 0, status: 'skipped' };
  }

  const post = await prisma.post.create({
    data: {
      mediaId: params.mediaId,
      title: params.meta.title,
      caption: params.meta.suggestedCopy.igCaption,
      hashtags: params.meta.suggestedCopy.igHashtags,
      createdById: params.userId,
      targets: {
        create: plannedTargets.map(({ account, scheduledAt }) => ({
          accountId: account.id,
          platform: account.platform,
          scheduledAt,
          status: targetStatus,
          currentStep: targetStatus === 'scheduled' ? 'scheduled' : null,
          audioMode: 'original',
          optionsJson:
            account.platform === 'youtube'
              ? {
                  ytTitle: params.meta.suggestedCopy.ytTitle,
                  ytDescription: params.meta.suggestedCopy.ytDescription,
                  ytTags: params.meta.suggestedCopy.ytTags,
                  ytPrivacy: settings.defaultYtPrivacy || 'private',
                  ytMadeForKids: false,
                  ytSyntheticMedia: true,
                  ytCategoryId: '1',
                }
              : {
                  igCaption: `${params.meta.suggestedCopy.igCaption}${
                    params.meta.suggestedCopy.igHashtags.length
                      ? `\n\n${params.meta.suggestedCopy.igHashtags.join(' ')}`
                      : ''
                  }`.slice(0, 2200),
                  igShareToFeed: true,
                },
        })),
      },
    },
    include: { targets: true },
  });

  if (targetStatus === 'scheduled') {
    for (const tgt of post.targets) {
      await schedulePublishTarget(tgt.id, tgt.scheduledAt).catch((err) => {
        logger.error({ targetId: tgt.id, err: String(err) }, 'Autopilot enqueue failed');
      });
    }
  }

  return { createdTargets: post.targets.length, status: targetStatus };
}

export async function importKitRender(params: {
  name: string;
  userId: string;
  kitDir: string;
}): Promise<{
  mediaId: string;
  status: 'imported' | 'updated';
  autopilot: { createdTargets: number; status: 'draft' | 'scheduled' | 'skipped' };
}> {
  const meta = await readKitMetadata(params.kitDir, params.name);
  const videoProbe = await probeVideoMetadata(meta.mp4Path);
  const storageKey = `uploads/kit-${Date.now()}-${meta.name}.mp4`;

  await uploadObjectFromFile(storageKey, meta.mp4Path, 'video/mp4');

  const existing = await prisma.mediaAsset.findFirst({
    where: { source: 'kit', kitReelName: meta.name },
  });

  let mediaId: string;
  let importResult: 'imported' | 'updated';

  if (existing) {
    const updated = await prisma.mediaAsset.update({
      where: { id: existing.id },
      data: {
        storageKey,
        title: meta.title,
        sizeBytes: BigInt(meta.sizeBytes),
        durationSec: videoProbe.durationSec,
        width: videoProbe.width,
        height: videoProbe.height,
        checksum: meta.fingerprint,
        hookLine: meta.hookLine,
        suggestedCopyJson: meta.suggestedCopy,
      },
    });
    if (existing.storageKey !== storageKey) {
      await deleteStoredObject(existing.storageKey).catch(() => {});
    }
    mediaId = updated.id;
    importResult = 'updated';
  } else {
    const created = await prisma.mediaAsset.create({
      data: {
        storageKey,
        title: meta.title,
        sizeBytes: BigInt(meta.sizeBytes),
        durationSec: videoProbe.durationSec,
        width: videoProbe.width,
        height: videoProbe.height,
        checksum: meta.fingerprint,
        source: 'kit',
        kitReelName: meta.name,
        hookLine: meta.hookLine,
        suggestedCopyJson: meta.suggestedCopy,
      },
    });
    mediaId = created.id;
    importResult = 'imported';
  }

  const autopilot = await runAutopilotForImportedMedia({
    mediaId,
    userId: params.userId,
    meta,
  });

  return { mediaId, status: importResult, autopilot };
}
