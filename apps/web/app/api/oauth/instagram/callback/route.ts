import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { connectInstagramFromCode } from '@/lib/oauth';
import { logger } from '@/lib/logger';

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  const url = new URL(request.url);
  const errorParam = url.searchParams.get('error_description') || url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  const cookieStore = await cookies();
  const expectedState = cookieStore.get('ig_oauth_state')?.value;

  const redirectWithCleanup = (dest: URL) => {
    const res = NextResponse.redirect(dest);
    res.cookies.delete('ig_oauth_state');
    return res;
  };

  if (errorParam) {
    const target = new URL('/accounts', request.url);
    target.searchParams.set('error', `Meta OAuth denied: ${errorParam}`);
    return redirectWithCleanup(target);
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    const target = new URL('/accounts', request.url);
    target.searchParams.set('error', 'Invalid Meta OAuth state. Please try connecting again.');
    return redirectWithCleanup(target);
  }

  try {
    const count = await connectInstagramFromCode({
      userId: session.user.id,
      code,
    });
    const target = new URL('/accounts', request.url);
    target.searchParams.set('connected', `instagram:${count}`);
    return redirectWithCleanup(target);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Instagram connection failed';
    logger.warn({ err: msg }, 'Instagram OAuth callback failed');
    const target = new URL('/accounts', request.url);
    target.searchParams.set('error', msg);
    return redirectWithCleanup(target);
  }
}
