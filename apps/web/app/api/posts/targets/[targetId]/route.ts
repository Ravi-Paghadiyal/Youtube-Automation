import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { deleteStoredObject } from '@autopost/storage';
import { z } from 'zod';
import { auth } from '@/auth';
import {
  removePublishTargetJob,
  schedulePublishTarget,
} from '@/lib/queue';

const patchTargetSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('retry') }),
  z.object({ action: z.literal('cancel') }),
  z.object({
    action: z.literal('reschedule'),
    scheduledAtUtc: z.string().datetime(),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ targetId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { targetId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchTargetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid target update' }, { status: 400 });
  }

  const existing = await prisma.postTarget.findFirst({
    where: { id: targetId, post: { createdById: session.user.id } },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Target not found' }, { status: 404 });
  }

  if (existing.status === 'published') {
    return NextResponse.json(
      { error: 'Published targets cannot be modified' },
      { status: 400 }
    );
  }

  if (parsed.data.action === 'retry') {
    await prisma.postTarget.update({
      where: { id: targetId },
      data: {
        status: 'uploading',
        currentStep: 'retry_queued',
        error: null,
      },
    });
    await schedulePublishTarget(targetId, new Date());
  } else if (parsed.data.action === 'cancel') {
    await removePublishTargetJob(targetId);
    await prisma.postTarget.update({
      where: { id: targetId },
      data: { status: 'draft', currentStep: null },
    });
  } else {
    const nextDate = new Date(parsed.data.scheduledAtUtc);
    await prisma.postTarget.update({
      where: { id: targetId },
      data: {
        scheduledAt: nextDate,
        status: 'scheduled',
        currentStep: 'scheduled',
        error: null,
      },
    });
    await schedulePublishTarget(targetId, nextDate);
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ targetId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { targetId } = await context.params;
  const existing = await prisma.postTarget.findFirst({
    where: { id: targetId, post: { createdById: session.user.id } },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Target not found' }, { status: 404 });
  }

  await removePublishTargetJob(targetId).catch(() => {});
  await prisma.postTarget.delete({ where: { id: targetId } });

  if (existing.renderedVariantKey) {
    await deleteStoredObject(existing.renderedVariantKey).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}
