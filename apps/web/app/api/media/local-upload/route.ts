import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { NextResponse } from 'next/server';
import {
  assertSafeStorageKey,
  getStorageDriver,
  saveLocalFileFromStream,
} from '@autopost/storage';
import { auth } from '@/auth';

export async function PUT(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (getStorageDriver() !== 'local') {
    return NextResponse.json(
      { error: 'Local upload route is only active when STORAGE_DRIVER=local' },
      { status: 400 }
    );
  }

  const url = new URL(request.url);
  const rawKey = url.searchParams.get('key') ?? '';
  let safeKey: string;
  try {
    safeKey = assertSafeStorageKey(rawKey);
    if (!safeKey.startsWith('uploads/') && !safeKey.startsWith('music/')) {
      throw new Error('Must upload into uploads/ or music/ prefix');
    }
  } catch {
    return NextResponse.json({ error: 'Invalid upload key' }, { status: 400 });
  }

  if (!request.body) {
    return NextResponse.json({ error: 'Missing request body' }, { status: 400 });
  }

  const nodeStream = Readable.fromWeb(request.body as unknown as NodeWebReadableStream);
  const sizeBytes = await saveLocalFileFromStream(safeKey, nodeStream);

  return NextResponse.json({ ok: true, storageKey: safeKey, sizeBytes });
}
