import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import {
  createPresignedReadUrl,
  getLocalByteRangeStream,
  getObjectReadStream,
  getObjectStat,
  getStorageDriver,
} from '@autopost/storage';
import { auth } from '@/auth';

function getAudioMime(fileKey: string): string {
  const lower = fileKey.toLowerCase();
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  return 'audio/mpeg';
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const track = await prisma.musicTrack.findUnique({ where: { id } });
  if (!track) {
    return NextResponse.json({ error: 'Track not found' }, { status: 404 });
  }

  if (getStorageDriver() === 'r2') {
    const url = await createPresignedReadUrl({
      storageKey: track.fileKey,
      expiresInSec: 3600,
    });
    return NextResponse.redirect(url);
  }

  const stat = await getObjectStat(track.fileKey).catch(() => null);
  if (!stat) {
    return NextResponse.json(
      { error: 'Audio file not present in local storage' },
      { status: 404 }
    );
  }

  const contentType = getAudioMime(track.fileKey);
  const total = stat.sizeBytes;
  const rangeHeader = request.headers.get('range');

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${total}` },
      });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
    if (start > end || start >= total) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${total}` },
      });
    }

    const nodeStream = getLocalByteRangeStream(track.fileKey, start, end);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 206,
      headers: {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Content-Type': contentType,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const nodeStream = await getObjectReadStream(track.fileKey);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(total),
      'Content-Type': contentType,
      'Cache-Control': 'private, no-store',
    },
  });
}
