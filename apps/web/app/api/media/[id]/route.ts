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
  const asset = await prisma.mediaAsset.findUnique({
    where: { id },
    include: {
      posts: {
        include: { targets: true },
      },
    },
  });
  if (!asset) {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  const variantKeys = asset.posts.flatMap((p) =>
    p.targets
      .map((t) => t.renderedVariantKey)
      .filter((key): key is string => Boolean(key))
  );

  await prisma.mediaAsset.delete({ where: { id } });

  await Promise.all([
    deleteStoredObject(asset.storageKey).catch(() => {}),
    ...variantKeys.map((key) => deleteStoredObject(key).catch(() => {})),
  ]);

  return NextResponse.json({ ok: true });
}
