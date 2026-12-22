'use client';

import * as React from 'react';
import Link from 'next/link';
import { Eye, Film, FolderInput, Plus, Trash2, Upload } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { formatDateTimeIst } from '@/lib/format';
import type { MediaAsset } from '@/lib/types';
import { cn } from '@/lib/utils';

type SourceFilter = 'all' | 'kit' | 'upload';

function probeVideoFile(
  file: File
): Promise<{ durationSec: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';

    const cleanup = () => URL.revokeObjectURL(objectUrl);

    video.onloadedmetadata = () => {
      const durationSec = Math.max(1, Math.round(video.duration || 30));
      const width = video.videoWidth || 1080;
      const height = video.videoHeight || 1920;
      cleanup();
      resolve({ durationSec, width, height });
    };

    video.onerror = () => {
      cleanup();
      resolve({ durationSec: 30, width: 1080, height: 1920 });
    };

    video.src = objectUrl;
  });
}

function uploadWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during video upload'));
    xhr.send(file);
  });
}

export default function LibraryPage() {
  const { media, importFromKit, refreshState, deleteMedia, showNotice } =
    useAppState();
  const [filter, setFilter] = React.useState<SourceFilter>('all');
  const [previewItem, setPreviewItem] = React.useState<MediaAsset | null>(null);
  const [uploadOpen, setUploadOpen] = React.useState(false);

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = React.useState('');
  const [uploadProgress, setUploadProgress] = React.useState<number>(0);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const filtered = media.filter((item) =>
    filter === 'all' ? true : item.source === filter
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setUploadError(null);
    setUploadProgress(0);
    if (file && !uploadTitle.trim()) {
      setUploadTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Choose an MP4 or MOV video file.');
      return;
    }

    const contentType =
      selectedFile.type === 'video/quicktime' ||
      selectedFile.name.toLowerCase().endsWith('.mov')
        ? 'video/quicktime'
        : 'video/mp4';

    setUploading(true);
    setUploadError(null);
    setUploadProgress(0);

    try {
      const targetResp = await fetch('/api/media/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: selectedFile.name,
          contentType,
          sizeBytes: selectedFile.size,
        }),
      });
      const targetData = (await targetResp.json()) as {
        storageKey?: string;
        uploadUrl?: string;
        error?: string;
      };
      if (!targetResp.ok || !targetData.uploadUrl || !targetData.storageKey) {
        throw new Error(targetData.error || 'Failed to prepare upload URL');
      }

      const [meta] = await Promise.all([
        probeVideoFile(selectedFile),
        uploadWithProgress(
          targetData.uploadUrl,
          selectedFile,
          contentType,
          setUploadProgress
        ),
      ]);

      const saveResp = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageKey: targetData.storageKey,
          title: uploadTitle.trim() || selectedFile.name,
          sizeBytes: selectedFile.size,
          durationSec: meta.durationSec,
          width: meta.width,
          height: meta.height,
        }),
      });
      const saveData = (await saveResp.json()) as { error?: string };
      if (!saveResp.ok) {
        throw new Error(saveData.error || 'Failed to save media record');
      }

      await refreshState();
      setUploadOpen(false);
      setSelectedFile(null);
      setUploadTitle('');
      setUploadProgress(0);
      showNotice('Video uploaded and added to Library.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Library
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Upload 9:16 vertical videos for YouTube Shorts and Instagram Reels.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={importFromKit}>
            <FolderInput className="h-4 w-4" aria-hidden="true" />
            Import from kit
          </Button>
          <Button variant="primary" onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload video
          </Button>
        </div>
      </div>

      {/* Filter Pills */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filter media by source"
      >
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
        <Card className="space-y-3">
          <p className="font-display text-lg font-bold">No videos in library yet.</p>
          <p className="text-sm font-medium text-[#111111]/80">
            Click <strong>Upload video</strong> above to store an MP4/MOV file and preview or publish it.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between p-4">
              <div>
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

                  <div className="nb-card-sm bg-white p-3">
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
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    if (window.confirm(`Delete "${item.title}"? The video file is removed for good.`)) {
                      void deleteMedia(item.id);
                    }
                  }}
                  aria-label={`Delete ${item.title}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Upload Video Dialog */}
      <Dialog
        open={uploadOpen}
        onClose={() => {
          if (!uploading) setUploadOpen(false);
        }}
        title="Upload video"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {uploadError && (
            <div className="nb-chip bg-[#FF6B6B] px-3 py-2 text-xs font-bold">
              {uploadError}
            </div>
          )}

          <div>
            <Label htmlFor="media-file" className="mb-1.5">
              Video file (MP4 or MOV, max 512 MB)
            </Label>
            <Input
              id="media-file"
              type="file"
              accept="video/mp4,video/quicktime,.mp4,.mov"
              onChange={handleFileChange}
              required
            />
          </div>

          <div>
            <Label htmlFor="media-title" className="mb-1.5">
              Title
            </Label>
            <Input
              id="media-title"
              placeholder="e.g. Chai Origin Story 9:16"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              required
            />
          </div>

          {uploading && (
            <div>
              <div className="mb-1 flex justify-between font-mono text-xs font-bold">
                <span>Uploading...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-4 w-full overflow-hidden border-[2px] border-[#111111] bg-[#FFF6E5] rounded-[6px]">
                <div
                  className="h-full bg-[#FFD23F]"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={uploading}
              onClick={() => setUploadOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={uploading}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              {uploading ? 'Uploading...' : 'Upload'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Real Video Preview Dialog */}
      <Dialog
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title ?? 'Video preview'}
      >
        {previewItem && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[240px_1fr]">
              <div className="overflow-hidden border-[3px] border-[#111111] bg-[#111111] rounded-[8px]">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={`/api/media/${previewItem.id}/file`}
                  className="aspect-[9/16] w-full object-contain"
                />
              </div>

              <div className="space-y-3 text-sm">
                <div className="nb-card-sm bg-[#FFF6E5] p-3">
                  <p className="font-mono text-xs font-bold uppercase">
                    Video specs
                  </p>
                  <p className="mt-1 font-mono text-xs font-bold">
                    {previewItem.width}×{previewItem.height} · {previewItem.durationSec}s ·{' '}
                    {previewItem.sizeMb.toFixed(1)} MB
                  </p>
                </div>

                <div className="nb-card-sm bg-[#FFF6E5] p-3">
                  <p className="font-mono text-xs font-bold uppercase">
                    Default YouTube title
                  </p>
                  <p className="mt-1 font-bold">
                    {previewItem.suggestedCopy.ytTitle}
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
