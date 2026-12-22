import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { getStorageDriver } from '@autopost/storage';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      ok: true,
      db: 'connected',
      storage: getStorageDriver(),
    });
  } catch {
    return NextResponse.json({ ok: false, db: 'unavailable' }, { status: 503 });
  }
}
