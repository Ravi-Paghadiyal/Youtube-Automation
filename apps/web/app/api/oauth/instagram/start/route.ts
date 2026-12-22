import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { buildInstagramAuthUrl } from '@/lib/oauth';

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  try {
    const state = crypto.randomBytes(24).toString('hex');
    const authUrl = buildInstagramAuthUrl(state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set('ig_oauth_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Meta OAuth config missing';
    const target = new URL('/accounts', request.url);
    target.searchParams.set('error', msg);
    return NextResponse.redirect(target);
  }
}
