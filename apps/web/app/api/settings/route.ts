import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { z } from 'zod';
import { auth } from '@/auth';

const settingsSchema = z.object({
  timezone: z.string().min(1).optional(),
  kitDir: z.string().optional(),
  defaultYtPrivacy: z.enum(['private', 'unlisted', 'public']).optional(),
  youtubeSlotIst: z.string().min(1).optional(),
  instagramSlotIst: z.string().min(1).optional(),
  weekendSlotIst: z.string().min(1).optional(),
  alertsTelegramEnabled: z.boolean().optional(),
  alertsTelegramHandle: z.string().optional(),
  alertsEmailEnabled: z.boolean().optional(),
  alertsEmailAddress: z.string().optional(),
  autopilotEnabled: z.boolean().optional(),
  autopilotApproveFirst: z.boolean().optional(),
  autopilotMaxPerDay: z.number().int().min(1).max(20).optional(),
  missedJobPolicy: z.enum(['run_late', 'mark_failed']).optional(),
  missedGraceMinutes: z.number().int().min(1).max(1440).optional(),
});

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid settings payload' }, { status: 400 });
  }

  const updated = await prisma.appSetting.upsert({
    where: { id: 'default' },
    update: parsed.data,
    create: {
      id: 'default',
      ...parsed.data,
    },
  });

  return NextResponse.json(updated);
}
