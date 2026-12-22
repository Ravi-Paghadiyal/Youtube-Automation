import { NextResponse } from 'next/server';
import { decryptToken, prisma } from '@autopost/db';
import { auth } from '@/auth';
import { getGraphVersion } from '@/lib/oauth';

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const accountId = url.searchParams.get('accountId')?.trim();
  const q = url.searchParams.get('q')?.trim() ?? '';

  const account = accountId
    ? await prisma.socialAccount.findFirst({
        where: { id: accountId, userId: session.user.id, platform: 'instagram' },
      })
    : await prisma.socialAccount.findFirst({
        where: { userId: session.user.id, platform: 'instagram' },
      });

  if (!account) {
    return NextResponse.json(
      { error: 'Connect an Instagram account (Facebook Login) first to search IG Audio.' },
      { status: 400 }
    );
  }

  const token = decryptToken(account.accessTokenEnc);
  const graphVersion = getGraphVersion();
  const params = new URLSearchParams({
    audio_type: 'music',
    user_id: account.externalId,
  });
  if (q) {
    params.set('q', q);
  }

  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/ig_audio?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      audio_id?: string;
      id?: string;
      title?: string;
      display_artist?: string;
      duration_in_ms?: number;
    }>;
    error?: { message?: string };
  };

  if (!res.ok || data.error) {
    return NextResponse.json(
      {
        error:
          data.error?.message ||
          `Instagram Audio API returned HTTP ${res.status}`,
      },
      { status: res.status >= 400 ? res.status : 502 }
    );
  }

  const tracks = (data.data ?? []).map((item) => ({
    audioId: item.audio_id || item.id || '',
    title: item.title || 'Untitled track',
    artist: item.display_artist || 'Unknown artist',
    durationSec: item.duration_in_ms ? Math.round(item.duration_in_ms / 1000) : 0,
  }));

  return NextResponse.json({ tracks });
}
