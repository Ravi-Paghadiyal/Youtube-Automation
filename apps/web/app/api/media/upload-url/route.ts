import crypto from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createPresignedUploadUrl,
  getStorageDriver,
} from '@autopost/storage';
import { auth } from '@/auth';

const uploadUrlSchema = z.object({
  filename: z.string().min(1).max(200),
  contentType: z.enum(['video/mp4', 'video/quicktime']),
  sizeBytes: z.number().int().positive().max(512 * 1024 * 1024),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = uploadUrlSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Only MP4 or MOV files up to 512 MB are supported.' },
      { status: 400 }
    );
  }

  const ext = parsed.data.contentType === 'video/quicktime' ? '.mov' : '.mp4';
  const rawBase = path.basename(parsed.data.filename, path.extname(parsed.data.filename));
  const safeBase =
    rawBase.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) ||
    'video';
  const storageKey = `uploads/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeBase}${ext}`;

  const driver = getStorageDriver();
  if (driver === 'r2') {
    const uploadUrl = await createPresignedUploadUrl({
      storageKey,
      contentType: parsed.data.contentType,
    });
    return NextResponse.json({
      driver,
      storageKey,
      uploadUrl,
      method: 'PUT',
    });
  }

  return NextResponse.json({
    driver,
    storageKey,
    uploadUrl: `/api/media/local-upload?key=${encodeURIComponent(storageKey)}`,
    method: 'PUT',
  });
}
