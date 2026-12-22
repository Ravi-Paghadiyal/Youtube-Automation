import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: 'connected' });
  } catch {
    return NextResponse.json({ ok: false, db: 'unavailable' }, { status: 503 });
  }
}
