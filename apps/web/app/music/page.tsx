'use client';

import * as React from 'react';
import { Lock, Music2, Pause, Play, ShieldCheck } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { Badge, PlatformBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isTrackAllowedOnPlatform } from '@/lib/format';
import type { Platform } from '@/lib/types';

export default function MusicLibraryPage() {
  const { music } = useAppState();
  const [platformFilter, setPlatformFilter] = React.useState<'all' | Platform>(
    'all'
  );
  const [playingId, setPlayingId] = React.useState<string | null>(null);

  const filtered = music.filter((track) =>
    platformFilter === 'all'
      ? true
      : isTrackAllowedOnPlatform(track, platformFilter)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Music library
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            License-guarded tracks for ffmpeg mixing and Instagram Audio API attachment.
          </p>
        </div>

        <Badge className="bg-[#FF90E8] px-3 py-1.5 text-sm">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          License guard active
        </Badge>
      </div>

      {/* Platform Filter */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter tracks by cleared platform">
        {(
          [
            ['all', `All tracks (${music.length})`],
            ['youtube', 'Cleared for YouTube'],
            ['instagram', 'Cleared for Instagram'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            pill
            size="sm"
            variant={platformFilter === key ? 'primary' : 'secondary'}
            onClick={() => setPlatformFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card className="p-6">
          <p className="font-display text-lg font-bold">No music tracks seeded yet.</p>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Run <code className="font-mono font-bold">npm run db:seed</code> to populate the baseline licensed music catalog.
          </p>
        </Card>
      ) : (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {filtered.map((track) => {
          const isPlaying = playingId === track.id;
          const ytOk = isTrackAllowedOnPlatform(track, 'youtube');
          const igOk = isTrackAllowedOnPlatform(track, 'instagram');

          return (
            <Card key={track.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center border-[3px] border-[#111111] bg-[#FF90E8] rounded-[8px]">
                    <Music2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle>{track.title}</CardTitle>
                    <p className="text-xs font-bold text-[#111111]/80">
                      {track.artist} · {track.source}
                    </p>
                  </div>
                </div>
                <Button
                  variant={isPlaying ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setPlayingId(isPlaying ? null : track.id)}
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      Stop
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Preview
                    </>
                  )}
                </Button>
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {ytOk ? (
                    <PlatformBadge platform="youtube" />
                  ) : (
                    <Badge className="bg-[#FFF6E5]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      YouTube blocked
                    </Badge>
                  )}
                  {igOk ? (
                    <PlatformBadge platform="instagram" />
                  ) : (
                    <Badge className="bg-[#FFF6E5]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Instagram blocked
                    </Badge>
                  )}
                  <Badge className="bg-white font-mono">
                    {track.durationSec}s · {track.bpm} BPM
                  </Badge>
                </div>

                <p className="text-xs font-medium">{track.notes}</p>

                {track.attributionText && (
                  <div className="nb-card-sm bg-[#8BE28B]/45 p-2.5 text-xs font-bold">
                    Auto-credit: {track.attributionText}
                  </div>
                )}

                {isPlaying && (
                  <div className="nb-card-sm bg-[#FFD23F] p-2.5 font-mono text-xs font-bold">
                    Playing sample waveform preview (mock audio player — Phase 7 streams R2 / IG preview URL)...
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      )}
    </div>
  );
}
