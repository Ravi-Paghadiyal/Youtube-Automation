'use client';

import * as React from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock,
  Film,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Music2,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { ImportKitDialog } from '@/components/import-kit-dialog';
import { useAppState } from '@/components/app-state';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/library', label: 'Library', icon: Film },
  { href: '/new-post', label: 'New post', icon: Plus },
  { href: '/posts', label: 'Posts', icon: ListChecks },
  { href: '/accounts', label: 'Accounts', icon: Users },
  { href: '/music', label: 'Music library', icon: Music2 },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

export function AppShell({
  children,
  userEmail,
}: {
  children: React.ReactNode;
  userEmail?: string | null;
}) {
  const pathname = usePathname();
  const { notice, clearNotice, kitDialogOpen, closeKitDialog } = useAppState();
  const [openForPath, setOpenForPath] = React.useState<string | null>(null);
  const mobileOpen = openForPath === pathname;

  if (
    pathname === '/login' ||
    pathname === '/privacy' ||
    pathname === '/terms'
  ) {
    return <>{children}</>;
  }

  const navContent = (
    <div className="flex h-full flex-col justify-between gap-6">
      <div>
        <Link
          href="/"
          className="mb-6 flex items-center gap-3 border-[3px] border-[#111111] bg-[#FFD23F] px-3.5 py-3 shadow-[4px_4px_0_#111111] rounded-[10px]"
        >
          <span className="flex h-9 w-9 items-center justify-center border-[2px] border-[#111111] bg-white rounded-[6px] font-display text-lg font-bold">
            AP
          </span>
          <div>
            <div className="font-display text-lg font-bold leading-tight">
              AutoPost
            </div>
            <div className="font-mono text-[11px] font-bold uppercase tracking-wide">
              YT + IG Studio
            </div>
          </div>
        </Link>

        <nav aria-label="Main navigation" className="space-y-2">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'nb-btn flex min-h-[44px] items-center gap-3 px-3.5 py-2 text-sm font-bold',
                  isActive ? 'bg-[#FFD23F]' : 'bg-white hover:bg-[#FFF6E5]'
                )}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3">
        <div className="nb-card-sm bg-[#FFF6E5] p-3.5">
          <div className="flex items-center gap-2 font-mono text-xs font-bold">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>IST (Asia/Kolkata)</span>
          </div>
          {userEmail && (
            <p className="mt-1 truncate font-mono text-[11px] font-bold text-[#111111]/85">
              {userEmail}
            </p>
          )}
        </div>

        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          onClick={() => signOut({ callbackUrl: '/login' })}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FFF6E5] text-[#111111]">
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b-[3px] border-[#111111] bg-[#FFF6E5] px-4 py-3 lg:hidden">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center border-[3px] border-[#111111] bg-[#FFD23F] rounded-[8px] font-display text-base font-bold">
            AP
          </span>
          <span className="font-display text-lg font-bold">AutoPost</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/new-post"
            className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#FFD23F] px-3 py-2 text-sm font-bold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New post
          </Link>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setOpenForPath((prev) => (prev === pathname ? null : pathname))
            }
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-b-[3px] border-[#111111] bg-white p-4 lg:hidden">
          {navContent}
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r-[3px] border-[#111111] bg-white p-5 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
          {navContent}
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {notice && (
            <div
              role="status"
              className="nb-card-sm mb-6 flex items-center justify-between gap-3 bg-[#8BE28B] px-4 py-3"
            >
              <div className="flex items-center gap-2.5 text-sm font-bold">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={clearNotice}
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
          {children}
          <ImportKitDialog open={kitDialogOpen} onClose={closeKitDialog} />
        </main>
      </div>
    </div>
  );
}
