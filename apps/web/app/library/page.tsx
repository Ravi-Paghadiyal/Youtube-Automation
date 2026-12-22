'use client';

import * as React from 'react';
import Link from 'next/link';
import { Eye, Film, FolderInput, Plus } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { formatDateTimeIst } from '@/lib/format';
import type { MediaAsset } from '@/lib/types';
import { cn } from '@/lib/utils';

type SourceFilter = 'all' | 'kit' | 'upload';

export default function LibraryPage() {
  const { media, importFromKit } = useAppState();
  const [filter, setFilter] = React.useState<SourceFilter>('all');
  const [previewItem, setPreviewItem] = React.useState<MediaAsset | null>(null);

  const filtered = media.filter((item) =>
    filter === 'all' ? true : item.source === filter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Library
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Ready 9:16 vertical videos imported from origin-paper-kit or uploaded directly.
          </p>
        </div>

        <Button variant="primary" onClick={importFromKit}>
          <FolderInput className="h-4 w-4" aria-hidden="true" />
          Import from kit
        </Button>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter media by source">
        {(
          [
            ['all', `All (${media.length})`],
            ['kit', `Kit renders (${media.filter((m) => m.source === 'kit').length})`],
            ['upload', `Uploads (${media.filter((m) => m.source === 'upload').length})`],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            pill
            size="sm"
            variant={filter === key ? 'primary' : 'secondary'}
            onClick={() => setFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* 9:16 Video Grid */}
      {filtered.length === 0 ? (
        <Card>
          <p className="font-display text-lg font-bold">No videos in library yet.</p>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            R2 uploads arrive in Phase 3, and origin-paper-kit import arrives in Phase 6.
          </p>
        </Card>
      ) : (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((item) => (
          <Card key={item.id} className="flex flex-col justify-between p-4">
            <div>
              {/* 9:16 Visual Poster */}
              <div
                className="relative mb-4 flex aspect-[9/16] flex-col justify-between overflow-hidden border-[3px] border-[#111111] rounded-[8px] p-4"
                style={{ backgroundColor: item.posterBg }}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge className="bg-white">
                    {item.source === 'kit' ? 'Kit' : 'Upload'}
                  </Badge>
                  <Badge className="bg-[#111111] text-white font-mono">
                    0:{String(item.durationSec).padStart(2, '0')}
                  </Badge>
                </div>

                <div
                  className="nb-card-sm p-3"
                  style={{ backgroundColor: item.posterAccent === '#111111' ? '#FFFFFF' : item.posterAccent }}
                >
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase">
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.width}×{item.height}
                  </div>
                  <p className="font-display text-sm font-bold leading-snug">
                    {item.hookLine}
                  </p>
                </div>
              </div>

              <h2 className="font-display text-base font-bold leading-snug">
                {item.title}
              </h2>
              <p className="mt-1 font-mono text-xs font-bold text-[#111111]/75">
                {item.sizeMb.toFixed(1)} MB · {formatDateTimeIst(item.createdAtUtc)}
              </p>
              {item.kitReelName && (
                <p className="mt-1 font-mono text-xs font-bold">
                  kit: {item.kitReelName}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => setPreviewItem(item)}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                Preview
              </Button>
              <Link
                href={`/new-post?mediaId=${encodeURIComponent(item.id)}`}
                className={cn(
                  'nb-btn inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 bg-[#FFD23F] px-3 py-1.5 text-sm font-bold'
                )}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Use
              </Link>
            </div>
          </Card>
        ))}
      </div>
      )}

      <Dialog
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title ?? 'Video preview'}
      >
        {previewItem && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]">
              <div
                className="flex aspect-[9/16] flex-col justify-between border-[3px] border-[#111111] rounded-[8px] p-3"
                style={{ backgroundColor: previewItem.posterBg }}
              >
                <Badge className="w-fit bg-white font-mono">
                  {previewItem.width}×{previewItem.height}
                </Badge>
                <div className="nb-card-sm bg-white p-2.5 text-xs font-bold">
                  {previewItem.hookLine}
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div className="nb-card-sm bg-[#FFF6E5] p-3">
                  <p className="font-mono text-xs font-bold uppercase">
                    Suggested YouTube Copy
                  </p>
                  <p className="mt-1 font-bold">
                    {previewItem.suggestedCopy.ytTitle}
                  </p>
                  <p className="mt-1 text-xs">
                    {previewItem.suggestedCopy.ytDescription}
                  </p>
                </div>

                <div className="nb-card-sm bg-[#FFF6E5] p-3">
                  <p className="font-mono text-xs font-bold uppercase">
                    Suggested Instagram Copy
                  </p>
                  <p className="mt-1 text-xs">
                    {previewItem.suggestedCopy.igCaption}
                  </p>
                  <p className="mt-1 font-mono text-xs font-bold">
                    {previewItem.suggestedCopy.igHashtags.join(' ')}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Link
                href={`/new-post?mediaId=${encodeURIComponent(previewItem.id)}`}
                className="nb-btn inline-flex min-h-[44px] items-center gap-2 bg-[#FFD23F] px-4 py-2 text-sm font-bold"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Open in Composer
              </Link>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
