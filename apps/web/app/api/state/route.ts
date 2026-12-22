import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { loadAppStateFromDb } from '@/lib/queries';

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const state = await loadAppStateFromDb();
  return NextResponse.json(state);
}
