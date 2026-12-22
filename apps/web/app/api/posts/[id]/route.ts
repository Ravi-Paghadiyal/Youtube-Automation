import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { deleteStoredObject } from '@autopost/storage';
import { auth } from '@/auth';
import { removePublishTargetJob } from '@/lib/queue';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const post = await prisma.post.findFirst({
    where: { id, createdById: session.user.id },
    include: { targets: true },
  });
  if (!post) {
    return NextResponse.json({ error: 'Post not found' }, { status: 404 });
  }

  await Promise.all(
    post.targets.map((t) => removePublishTargetJob(t.id).catch(() => {}))
  );

  const variantKeys = post.targets
    .map((t) => t.renderedVariantKey)
    .filter((key): key is string => Boolean(key));

  await prisma.post.delete({ where: { id } });

  await Promise.all(
    variantKeys.map((key) => deleteStoredObject(key).catch(() => {}))
  );

  return NextResponse.json({ ok: true });
}
