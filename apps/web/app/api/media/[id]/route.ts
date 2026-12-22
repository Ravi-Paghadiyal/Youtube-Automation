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
  const asset = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!asset) {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  await prisma.mediaAsset.delete({ where: { id } });
  await deleteStoredObject(asset.storageKey).catch(() => {});

  return NextResponse.json({ ok: true });
}
