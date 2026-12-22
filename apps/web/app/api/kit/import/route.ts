import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/auth';
import { importKitRender, resolveKitDir } from '@/lib/kit';

const importSchema = z.object({
  names: z.array(z.string().min(1)).min(1),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Select at least one kit reel to import.' },
      { status: 400 }
    );
  }

  const kitDir = await resolveKitDir();
  if (!kitDir) {
    return NextResponse.json(
      { error: 'KIT_DIR is not configured in .env or Settings.' },
      { status: 400 }
    );
  }

  const results = [];
  for (const name of parsed.data.names) {
    const res = await importKitRender({
      name,
      userId: session.user.id,
      kitDir,
    });
    results.push({ name, ...res });
  }

  return NextResponse.json({ imported: results });
}
