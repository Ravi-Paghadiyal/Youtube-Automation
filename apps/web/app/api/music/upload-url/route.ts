import crypto from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createPresignedUploadUrl,
  getStorageDriver,
} from '@autopost/storage';
import { auth } from '@/auth';

const uploadAudioSchema = z.object({
  filename: z.string().min(1).max(200),
  contentType: z.string().min(1).max(100),
  sizeBytes: z.number().int().positive().max(100 * 1024 * 1024),
});

function resolveAudioExtension(filename: string, contentType: string): {
  ext: '.mp3' | '.m4a' | '.wav';
  mime: string;
} | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp3') || contentType === 'audio/mpeg' || contentType === 'audio/mp3') {
    return { ext: '.mp3', mime: 'audio/mpeg' };
  }
  if (
    lower.endsWith('.m4a') ||
    contentType === 'audio/mp4' ||
    contentType === 'audio/x-m4a' ||
    contentType === 'audio/aac'
  ) {
    return { ext: '.m4a', mime: 'audio/mp4' };
  }
  if (
    lower.endsWith('.wav') ||
    contentType === 'audio/wav' ||
    contentType === 'audio/wave' ||
    contentType === 'audio/x-wav'
  ) {
    return { ext: '.wav', mime: 'audio/wav' };
  }
  return null;
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = uploadAudioSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Only MP3, M4A, or WAV files up to 100 MB are supported.' },
      { status: 400 }
    );
  }

  const resolved = resolveAudioExtension(parsed.data.filename, parsed.data.contentType);
  if (!resolved) {
    return NextResponse.json(
      { error: 'Unsupported audio format. Please upload MP3, M4A, or WAV.' },
      { status: 400 }
    );
  }

  const rawBase = path.basename(parsed.data.filename, path.extname(parsed.data.filename));
  const safeBase =
    rawBase.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) ||
    'track';
  const storageKey = `music/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeBase}${resolved.ext}`;

  const driver = getStorageDriver();
  if (driver === 'r2') {
    const uploadUrl = await createPresignedUploadUrl({
      storageKey,
      contentType: resolved.mime,
    });
    return NextResponse.json({
      driver,
      storageKey,
      uploadUrl,
      contentType: resolved.mime,
      method: 'PUT',
    });
  }

  return NextResponse.json({
    driver,
    storageKey,
    uploadUrl: `/api/media/local-upload?key=${encodeURIComponent(storageKey)}`,
    contentType: resolved.mime,
    method: 'PUT',
  });
}
