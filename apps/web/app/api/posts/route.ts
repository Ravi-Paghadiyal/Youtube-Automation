import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { z } from 'zod';
import { auth } from '@/auth';

const targetSchema = z.object({
  accountId: z.string().min(1),
  platform: z.enum(['youtube', 'instagram']),
  scheduledAtUtc: z.string().datetime(),
  status: z.enum(['draft', 'scheduled', 'uploading', 'processing', 'published', 'failed']),
  audioMode: z.enum(['original', 'mix', 'ig_library']).default('original'),
  musicTrackId: z.string().optional(),
  ytTitle: z.string().max(100).optional(),
  ytDescription: z.string().optional(),
  ytPrivacy: z.enum(['private', 'unlisted', 'public']).optional(),
  ytMadeForKids: z.boolean().optional(),
  ytSyntheticMedia: z.boolean().optional(),
  igCaption: z.string().max(2200).optional(),
  igShareToFeed: z.boolean().optional(),
});

const createPostSchema = z.object({
  mediaId: z.string().min(1),
  title: z.string().min(1),
  caption: z.string().default(''),
  hashtags: z.array(z.string()).default([]),
  targets: z.array(targetSchema).min(1),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid post payload', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const post = await prisma.post.create({
    data: {
      mediaId: parsed.data.mediaId,
      title: parsed.data.title,
      caption: parsed.data.caption,
      hashtags: parsed.data.hashtags,
      createdById: session.user.id,
      targets: {
        create: parsed.data.targets.map((t) => ({
          accountId: t.accountId,
          platform: t.platform,
          scheduledAt: new Date(t.scheduledAtUtc),
          status: t.status,
          audioMode: t.audioMode,
          musicTrackId: t.musicTrackId ?? null,
          optionsJson: {
            ytTitle: t.ytTitle,
            ytDescription: t.ytDescription,
            ytPrivacy: t.ytPrivacy,
            ytMadeForKids: t.ytMadeForKids,
            ytSyntheticMedia: t.ytSyntheticMedia,
            igCaption: t.igCaption,
            igShareToFeed: t.igShareToFeed,
          },
        })),
      },
    },
    include: { targets: true },
  });

  return NextResponse.json({ id: post.id });
}
