import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AppStateProvider } from '@/components/app-state';
import { AppShell } from '@/components/layout/app-shell';
import DashboardPage from '@/app/page';
import {
  formatDateTimeIst,
  INSTAGRAM_CAPTION_MAX,
  isTrackAllowedOnPlatform,
  istInputToUtcIso,
  YOUTUBE_TITLE_MAX,
  formatSlot12,
  nextSlotIstInput,
} from '@/lib/format';
import {
  MOCK_ACCOUNTS,
  MOCK_DAILY_METRICS,
  MOCK_HEATMAP,
  MOCK_MEDIA,
  MOCK_MUSIC,
  MOCK_POSTS,
  MOCK_SETTINGS,
} from '@/mock';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

vi.mock('next-auth/react', () => ({
  signOut: vi.fn(),
}));

describe('Phase 1 helpers & mock invariants', () => {
  it('converts IST input to UTC ISO and formats back in IST', () => {
    const utcIso = istInputToUtcIso('2026-12-22T19:30');
    expect(utcIso).toBe('2026-12-22T14:00:00.000Z');
    expect(formatDateTimeIst(utcIso)).toContain('7:30 PM');
  });

  it('shows slot times in 12-hour AM/PM', () => {
    expect(formatSlot12('19:30')).toBe('7:30 PM');
    expect(formatSlot12('00:15')).toBe('12:15 AM');
    expect(formatSlot12('12:00')).toBe('12:00 PM');
  });

  it('picks the next upcoming IST slot (today, or tomorrow once passed)', () => {
    // 18:00 IST on 22 Dec -> 19:30 the same day
    expect(nextSlotIstInput('19:30', new Date('2026-12-22T12:30:00Z'))).toBe('2026-12-22T19:30');
    // 20:00 IST on 31 Dec -> 19:30 on 1 Jan
    expect(nextSlotIstInput('19:30', new Date('2026-12-31T14:30:00Z'))).toBe('2027-01-01T19:30');
  });

  it('enforces music license guard per platform', () => {
    const ytOnly = MOCK_MUSIC.find((t) => t.licenseType === 'youtube_standard');
    const metaOnly = MOCK_MUSIC.find(
      (t) => t.licenseType === 'meta_sound_collection'
    );
    const ccBy = MOCK_MUSIC.find((t) => t.licenseType === 'youtube_cc_by');

    expect(ytOnly).toBeDefined();
    expect(metaOnly).toBeDefined();
    expect(ccBy).toBeDefined();

    expect(isTrackAllowedOnPlatform(ytOnly!, 'youtube')).toBe(true);
    expect(isTrackAllowedOnPlatform(ytOnly!, 'instagram')).toBe(false);

    expect(isTrackAllowedOnPlatform(metaOnly!, 'instagram')).toBe(true);
    expect(isTrackAllowedOnPlatform(metaOnly!, 'youtube')).toBe(false);

    expect(isTrackAllowedOnPlatform(ccBy!, 'youtube')).toBe(true);
    expect(isTrackAllowedOnPlatform(ccBy!, 'instagram')).toBe(true);
  });

  it('keeps sample copy within YouTube and Instagram character limits', () => {
    expect(MOCK_ACCOUNTS.length).toBeGreaterThanOrEqual(4);
    for (const item of MOCK_MEDIA) {
      expect(item.suggestedCopy.ytTitle.length).toBeLessThanOrEqual(
        YOUTUBE_TITLE_MAX
      );
      expect(item.suggestedCopy.igCaption.length).toBeLessThanOrEqual(
        INSTAGRAM_CAPTION_MAX
      );
    }
  });
});

describe('Dashboard UI', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders required Dashboard actions, Accounts health with Testing mode, and Best times slot', () => {
    render(
      <AppStateProvider
        initialState={{
          accounts: MOCK_ACCOUNTS,
          media: MOCK_MEDIA,
          posts: MOCK_POSTS,
          music: MOCK_MUSIC,
          settings: MOCK_SETTINGS,
          dailyMetrics: MOCK_DAILY_METRICS,
          heatmap: MOCK_HEATMAP,
        }}
      >
        <AppShell userEmail="admin@autopost.local">
          <DashboardPage />
        </AppShell>
      </AppStateProvider>
    );

    expect(
      screen.getByRole('button', { name: /Import from kit/i })
    ).toBeInTheDocument();
    const newPostLinks = screen.getAllByRole('link', { name: /New post/i });
    expect(newPostLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of newPostLinks) {
      expect(link).toHaveAttribute('href', '/new-post');
    }

    expect(screen.getByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
    expect(screen.getByText(/expires in 6 days \(Testing mode\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Never expires \(Page token\)/i)).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'Best times' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Suggested next slot: today 19:30/i)
    ).toBeInTheDocument();

    const metricsSection = screen.getByLabelText('Key metrics');
    expect(metricsSection.querySelector('.bg-\\[\\#7CC4FF\\]')).toBeInTheDocument();
    expect(metricsSection.querySelector('.bg-\\[\\#8BE28B\\]')).toBeInTheDocument();
    expect(metricsSection.querySelector('.bg-\\[\\#FF6B6B\\]')).toBeInTheDocument();
    expect(metricsSection.querySelector('.bg-\\[\\#FFD23F\\]')).toBeInTheDocument();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ kitDir: '', renders: [] }),
      }))
    );

    fireEvent.click(screen.getByRole('button', { name: /Import from kit/i }));
    expect(
      screen.getByRole('dialog', { name: /Import from origin-paper-kit/i })
    ).toBeInTheDocument();
  });
});
