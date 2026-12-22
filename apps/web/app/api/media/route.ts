import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { assertSafeStorageKey, getObjectStat } from '@autopost/storage';
import { z } from 'zod';
import { auth } from '@/auth';

const createMediaSchema = z.object({
  storageKey: z.string().min(1),
  title: z.string().min(1).max(200),
  sizeBytes: z.number().int().positive(),
  durationSec: z.number().int().min(1).max(3600).default(30),
  width: z.number().int().min(1).max(4096).default(1080),
  height: z.number().int().min(1).max(4096).default(1920),
  hookLine: z.string().max(240).optional(),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createMediaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid media metadata', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const safeKey = assertSafeStorageKey(parsed.data.storageKey);
  const stat = await getObjectStat(safeKey).catch(() => null);
  if (!stat || stat.sizeBytes === 0) {
    return NextResponse.json(
      { error: 'Uploaded video file not found in storage' },
      { status: 400 }
    );
  }

  const title = parsed.data.title.trim();
  const created = await prisma.mediaAsset.create({
    data: {
      storageKey: safeKey,
      title,
      sizeBytes: BigInt(stat.sizeBytes),
      durationSec: parsed.data.durationSec,
      width: parsed.data.width,
      height: parsed.data.height,
      source: 'upload',
      hookLine: parsed.data.hookLine?.trim() || title,
      suggestedCopyJson: {
        ytTitle: title.slice(0, 100),
        ytDescription: '',
        ytTags: [],
        igCaption: title,
        igHashtags: [],
      },
    },
  });

  return NextResponse.json({ id: created.id });
}
