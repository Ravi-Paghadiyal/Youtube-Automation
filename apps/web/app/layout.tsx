import type { Metadata } from 'next';
import { Inter, Space_Grotesk, Space_Mono } from 'next/font/google';
import { auth } from '@/auth';
import { AppStateProvider, type HydratedClientState } from '@/components/app-state';
import { AppShell } from '@/components/layout/app-shell';
import { logger } from '@/lib/logger';
import { loadAppStateFromDb } from '@/lib/queries';
import './globals.css';

export const dynamic = 'force-dynamic';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-space-grotesk',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-inter',
});

const spaceMono = Space_Mono({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-space-mono',
});

export const metadata: Metadata = {
  title: 'AutoPost — YouTube & Instagram Scheduler',
  description:
    'Self-hosted neo-brutalist dashboard for scheduling Reels and Shorts to YouTube and Instagram.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let userEmail: string | null = null;
  let initialState: Partial<HydratedClientState> | undefined;

  try {
    const session = await auth();
    if (session?.user?.id) {
      userEmail = session.user.email ?? null;
      initialState = await loadAppStateFromDb();
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : 'db load failed' },
      'Unable to hydrate initial state from PostgreSQL'
    );
  }

  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${spaceMono.variable}`}
    >
      <body>
        <AppStateProvider initialState={initialState}>
          <AppShell userEmail={userEmail}>{children}</AppShell>
        </AppStateProvider>
      </body>
    </html>
  );
}
