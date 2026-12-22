import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppStateProvider } from '@/components/app-state';
import MusicLibraryPage from '@/app/music/page';
import { isTrackAllowedOnPlatform } from '@/lib/format';
import type { MusicTrack } from '@/lib/types';

vi.mock('next/navigation', () => ({
  usePathname: () => '/music',
}));

describe('Phase 7 Music library & copyrighted warning', () => {
  it('allows copyrighted tracks on both platforms while displaying Content ID / mute risk badge', () => {
    const copyrightedTrack: MusicTrack = {
      id: 'trk-copy',
      title: 'Bollywood Hook Sample',
      artist: 'Film Label',
      source: 'Copyrighted audio',
      licenseType: 'copyrighted',
      allowedPlatforms: ['youtube', 'instagram'],
      durationSec: 45,
      bpm: 110,
      notes: 'Content ID / mute risk on YouTube and Instagram.',
    };

    expect(isTrackAllowedOnPlatform(copyrightedTrack, 'youtube')).toBe(true);
    expect(isTrackAllowedOnPlatform(copyrightedTrack, 'instagram')).toBe(true);

    render(
      <AppStateProvider initialState={{ music: [copyrightedTrack] }}>
        <MusicLibraryPage />
      </AppStateProvider>
    );

    expect(screen.getByText('Bollywood Hook Sample')).toBeInTheDocument();
    expect(screen.getByText('Content ID / mute risk')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload audio/i })).toBeInTheDocument();
  });
});
