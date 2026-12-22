'use client';

import * as React from 'react';
import {
  AlertTriangle,
  Lock,
  Music2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { Badge, PlatformBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { isTrackAllowedOnPlatform } from '@/lib/format';
import type { Platform } from '@/lib/types';

type UploadLicense = 'own' | 'licensed' | 'cc' | 'copyrighted';

function probeAudioFile(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const cleanup = () => URL.revokeObjectURL(url);
    audio.onloadedmetadata = () => {
      const dur = Math.max(1, Math.round(audio.duration || 60));
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(60);
    };
    audio.src = url;
  });
}

function uploadAudioWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (pct: number) => void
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
        reject(new Error(`Audio upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during audio upload'));
    xhr.send(file);
  });
}

export default function MusicLibraryPage() {
  const { music, refreshState, deleteMusic, showNotice } = useAppState();
  const [platformFilter, setPlatformFilter] = React.useState<'all' | Platform>(
    'all'
  );

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [audioFile, setAudioFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState('');
  const [artist, setArtist] = React.useState('');
  const [license, setLicense] = React.useState<UploadLicense>('own');
  const [attributionText, setAttributionText] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [progress, setProgress] = React.useState(0);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const filtered = music.filter((track) =>
    platformFilter === 'all'
      ? true
      : isTrackAllowedOnPlatform(track, platformFilter)
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setAudioFile(file);
    setUploadError(null);
    setProgress(0);
    if (file && !title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setUploadError('Choose an MP3, M4A, or WAV file.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    setProgress(0);

    try {
      const targetResp = await fetch('/api/music/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: audioFile.name,
          contentType: audioFile.type || 'audio/mpeg',
          sizeBytes: audioFile.size,
        }),
      });
      const targetData = (await targetResp.json()) as {
        storageKey?: string;
        uploadUrl?: string;
        contentType?: string;
        error?: string;
      };
      if (!targetResp.ok || !targetData.uploadUrl || !targetData.storageKey) {
        throw new Error(targetData.error || 'Failed to prepare audio upload URL');
      }

      const [durationSec] = await Promise.all([
        probeAudioFile(audioFile),
        uploadAudioWithProgress(
          targetData.uploadUrl,
          audioFile,
          targetData.contentType || 'audio/mpeg',
          setProgress
        ),
      ]);

      const createResp = await fetch('/api/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageKey: targetData.storageKey,
          title: title.trim() || audioFile.name,
          artist: artist.trim() || 'Unknown Artist',
          license,
          attributionText: attributionText.trim() || undefined,
          durationSec,
          notes: notes.trim() || undefined,
        }),
      });
      const createData = (await createResp.json()) as { error?: string };
      if (!createResp.ok) {
        throw new Error(createData.error || 'Failed to save track');
      }

      await refreshState();
      setUploadOpen(false);
      setAudioFile(null);
      setTitle('');
      setArtist('');
      setAttributionText('');
      setNotes('');
      setProgress(0);
      showNotice('Audio track uploaded to Music library.');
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
            Music library
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Upload audio tracks (MP3, M4A, WAV) for per-platform ffmpeg mixing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Badge className="bg-[#FF90E8] px-3 py-1.5 text-sm">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            License guard active
          </Badge>
          <Button variant="primary" onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload audio
          </Button>
        </div>
      </div>

      {/* Platform Filter */}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Filter tracks by cleared platform"
      >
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
        <Card className="p-6 space-y-2">
          <p className="font-display text-lg font-bold">No music tracks yet.</p>
          <p className="text-sm font-medium text-[#111111]/80">
            Click <strong>Upload audio</strong> to add an MP3, M4A, or WAV track.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filtered.map((track) => {
            const ytOk = isTrackAllowedOnPlatform(track, 'youtube');
            const igOk = isTrackAllowedOnPlatform(track, 'instagram');
            const isCopyrighted = track.licenseType === 'copyrighted';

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
                    variant="danger"
                    size="sm"
                    onClick={() => void deleteMusic(track.id)}
                    aria-label={`Delete ${track.title}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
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
                    {isCopyrighted && (
                      <Badge className="bg-[#FFD23F]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Content ID / mute risk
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

                  <audio
                    controls
                    preload="none"
                    src={`/api/music/${track.id}/file`}
                    className="w-full"
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Upload Audio Dialog */}
      <Dialog
        open={uploadOpen}
        onClose={() => {
          if (!uploading) setUploadOpen(false);
        }}
        title="Upload audio track"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {uploadError && (
            <div className="nb-chip bg-[#FF6B6B] px-3 py-2 text-xs font-bold">
              {uploadError}
            </div>
          )}

          <div>
            <Label htmlFor="audio-file" className="mb-1.5">
              Audio file (MP3, M4A, or WAV)
            </Label>
            <Input
              id="audio-file"
              type="file"
              accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav"
              onChange={handleFileChange}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="audio-title" className="mb-1.5">
                Title
              </Label>
              <Input
                id="audio-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="audio-artist" className="mb-1.5">
                Artist
              </Label>
              <Input
                id="audio-artist"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="e.g. Studio Original"
                required
              />
            </div>
          </div>

          <div>
            <Label htmlFor="audio-license" className="mb-1.5">
              License
            </Label>
            <Select
              id="audio-license"
              value={license}
              onChange={(e) => setLicense(e.target.value as UploadLicense)}
            >
              <option value="own">Own (original / generated)</option>
              <option value="licensed">Licensed (Epidemic, Artlist, etc.)</option>
              <option value="cc">Creative Commons (CC BY)</option>
              <option value="copyrighted">
                Copyrighted (allowed with Content ID / mute risk warning)
              </option>
            </Select>
          </div>

          {license === 'copyrighted' && (
            <div className="nb-chip flex items-center gap-2 bg-[#FFD23F] p-2.5 text-xs font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Content ID / mute risk: YouTube may claim revenue or block, and Instagram may mute copyrighted audio.
            </div>
          )}

          {license === 'cc' && (
            <div>
              <Label htmlFor="audio-credit" className="mb-1.5">
                Attribution text (auto-added to YouTube description)
              </Label>
              <Input
                id="audio-credit"
                value={attributionText}
                onChange={(e) => setAttributionText(e.target.value)}
                placeholder='Music: "Track" by Artist (CC BY 4.0)'
              />
            </div>
          )}

          <div>
            <Label htmlFor="audio-notes" className="mb-1.5">
              Notes (optional)
            </Label>
            <Input
              id="audio-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {uploading && (
            <div>
              <div className="mb-1 flex justify-between font-mono text-xs font-bold">
                <span>Uploading...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-4 w-full overflow-hidden border-[2px] border-[#111111] bg-[#FFF6E5] rounded-[6px]">
                <div
                  className="h-full bg-[#FFD23F]"
                  style={{ width: `${progress}%` }}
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
              {uploading ? 'Uploading...' : 'Upload audio'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
