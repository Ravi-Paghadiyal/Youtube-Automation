import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { resolveKitDir, scanKitRenders } from '@/lib/kit';

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const kitDir = await resolveKitDir();
  if (!kitDir) {
    return NextResponse.json({
      kitDir: '',
      renders: [],
      message: 'KIT_DIR is not configured in .env or Settings.',
    });
  }

  const renders = await scanKitRenders(kitDir);
  return NextResponse.json({ kitDir, renders });
}
