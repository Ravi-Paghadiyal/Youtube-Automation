import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { deleteStoredObject } from '@autopost/storage';
import { auth } from '@/auth';

export async function DELETE(
  _request: Request,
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

  await prisma.musicTrack.delete({ where: { id } });
  await deleteStoredObject(track.fileKey).catch(() => {});

  return NextResponse.json({ ok: true });
}
