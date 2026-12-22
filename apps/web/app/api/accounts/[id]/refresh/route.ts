import { NextResponse } from 'next/server';
import { prisma } from '@autopost/db';
import { auth } from '@/auth';
import { refreshAccountHealth } from '@/lib/oauth';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const account = await prisma.socialAccount.findFirst({
    where: { id, userId: session.user.id },
  });
  if (!account) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }

  const updated = await refreshAccountHealth(account);
  return NextResponse.json({
    id: updated.id,
    status: updated.status,
    lastError: updated.lastError,
  });
}
