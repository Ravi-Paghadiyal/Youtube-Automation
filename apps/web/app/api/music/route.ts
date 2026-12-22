import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { assertSafeStorageKey, getObjectStat } from '@autopost/storage';
import { z } from 'zod';
import { auth } from '@/auth';

const createMusicSchema = z.object({
  storageKey: z.string().min(1),
  title: z.string().min(1).max(160),
  artist: z.string().min(1).max(120),
  license: z.enum(['own', 'licensed', 'cc', 'copyrighted']),
  attributionText: z.string().max(400).optional(),
  durationSec: z.number().int().min(1).max(3600).default(60),
  bpm: z.number().int().min(30).max(240).default(90),
  notes: z.string().max(400).optional(),
});

const LICENSE_MAP = {
  own: {
    licenseType: 'own',
    source: 'Own / Studio',
    defaultNotes: 'Cleared for YouTube and Instagram.',
  },
  licensed: {
    licenseType: 'paid_library',
    source: 'Licensed library',
    defaultNotes: 'Cleared under paid license terms.',
  },
  cc: {
    licenseType: 'youtube_cc_by',
    source: 'Creative Commons (CC BY)',
    defaultNotes: 'Requires attribution credit in description.',
  },
  copyrighted: {
    licenseType: 'copyrighted',
    source: 'Copyrighted audio',
    defaultNotes: 'Content ID / mute risk on YouTube and Instagram.',
  },
} as const;

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createMusicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid music metadata', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const safeKey = assertSafeStorageKey(parsed.data.storageKey);
  if (!safeKey.startsWith('music/')) {
    return NextResponse.json({ error: 'Invalid music storage key' }, { status: 400 });
  }

  const stat = await getObjectStat(safeKey).catch(() => null);
  if (!stat || stat.sizeBytes === 0) {
    return NextResponse.json(
      { error: 'Uploaded audio file not found in storage' },
      { status: 400 }
    );
  }

  const meta = LICENSE_MAP[parsed.data.license];
  const created = await prisma.musicTrack.create({
    data: {
      title: parsed.data.title.trim(),
      artist: parsed.data.artist.trim(),
      fileKey: safeKey,
      source: meta.source,
      licenseType: meta.licenseType,
      allowedPlatforms: ['youtube', 'instagram'],
      attributionText: parsed.data.attributionText?.trim() || null,
      durationSec: parsed.data.durationSec,
      bpm: parsed.data.bpm,
      notes: parsed.data.notes?.trim() || meta.defaultNotes,
    },
  });

  return NextResponse.json({ id: created.id });
}
