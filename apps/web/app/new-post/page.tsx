'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, Check, Clock, Music2, Search, Send } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import {
  AudioSegmentSelector,
  type AudioMixConfig,
} from '@/components/audio-segment-selector';
import { Badge, HealthBadge, PlatformBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import {
  INSTAGRAM_CAPTION_MAX,
  isTrackAllowedOnPlatform,
  formatSlot12,
  istInputToUtcIso,
  nextSlotIstInput,
  YOUTUBE_DAILY_UPLOADS_MAX,
  YOUTUBE_TITLE_MAX,
  YOUTUBE_UNITS_PER_UPLOAD,
} from '@/lib/format';
import type { AudioMode, MediaAsset, MusicTrack } from '@/lib/types';

interface IgAudioSearchResult {
  audioId: string;
  title: string;
  artist: string;
  durationSec: number;
}

function defaultMixConfig(
  video: MediaAsset | undefined,
  track: MusicTrack | undefined
): AudioMixConfig {
  const videoDur = video?.durationSec ?? 30;
  const trackDur = track?.durationSec ?? 60;
  return {
    startSec: 0,
    endSec: Math.min(videoDur, trackDur),
    songVolume: 35,
    videoVolume: 100,
    fadeInSec: 1,
    fadeOutSec: 1.5,
    ducking: true,
  };
}

function ComposerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    accounts,
    media,
    music,
    settings,
    recommendedSlots,
    createPost,
    showNotice,
  } = useAppState();
  const slotIst = settings.instagramSlotIst || '19:30';

  const initialMediaId = searchParams.get('mediaId');
  const [selectedMediaId, setSelectedMediaId] = React.useState<string>(
    initialMediaId && media.some((m) => m.id === initialMediaId)
      ? initialMediaId
      : media[0]?.id ?? ''
  );

  const selectedMedia =
    media.find((m) => m.id === selectedMediaId) ?? media[0];

  const [selectedAccountIds, setSelectedAccountIds] = React.useState<string[]>(() => {
    const firstYt = accounts.find((a) => a.platform === 'youtube')?.id;
    const firstIg = accounts.find((a) => a.platform === 'instagram')?.id;
    return [firstYt, firstIg].filter((id): id is string => Boolean(id));
  });

  const [ytTitle, setYtTitle] = React.useState(
    selectedMedia?.suggestedCopy.ytTitle ?? ''
  );
  const [ytDescription, setYtDescription] = React.useState(
    selectedMedia?.suggestedCopy.ytDescription ?? ''
  );
  const [ytTags, setYtTags] = React.useState(
    selectedMedia?.suggestedCopy.ytTags.join(', ') ?? ''
  );
  const [ytPrivacy, setYtPrivacy] = React.useState<'private' | 'unlisted' | 'public'>('private');
  const [ytCategoryId, setYtCategoryId] = React.useState('1'); // Film & Animation
  const [ytMadeForKids, setYtMadeForKids] = React.useState(false);
  const [ytSynthetic, setYtSynthetic] = React.useState(
    selectedMedia?.suggestedCopy.ytSyntheticMedia ?? true
  );

  const [igCaption, setIgCaption] = React.useState(
    selectedMedia?.suggestedCopy.igCaption ?? ''
  );
  const [igHashtags, setIgHashtags] = React.useState(
    selectedMedia?.suggestedCopy.igHashtags.join(' ') ?? ''
  );
  const [igCoverFrame, setIgCoverFrame] = React.useState('00:02');
  const [igShareToFeed, setIgShareToFeed] = React.useState(true);

  // Per-platform independent audio state
  const firstYtTrack = music.find((t) => isTrackAllowedOnPlatform(t, 'youtube')) ?? music[0];
  const firstIgTrack = music.find((t) => isTrackAllowedOnPlatform(t, 'instagram')) ?? music[0];

  const [ytAudioMode, setYtAudioMode] = React.useState<AudioMode>('original');
  const [ytTrackId, setYtTrackId] = React.useState<string>(firstYtTrack?.id ?? '');
  const [ytMix, setYtMix] = React.useState<AudioMixConfig>(() =>
    defaultMixConfig(selectedMedia, firstYtTrack)
  );

  const [igAudioMode, setIgAudioMode] = React.useState<AudioMode>('original');
  const [igTrackId, setIgTrackId] = React.useState<string>(firstIgTrack?.id ?? '');
  const [igMix, setIgMix] = React.useState<AudioMixConfig>(() =>
    defaultMixConfig(selectedMedia, firstIgTrack)
  );

  // Instagram Audio API search state
  const [igAudioQuery, setIgAudioQuery] = React.useState('');
  const [igAudioResults, setIgAudioResults] = React.useState<IgAudioSearchResult[]>([]);
  const [igSelectedAudioId, setIgSelectedAudioId] = React.useState('');
  const [igApiSearching, setIgApiSearching] = React.useState(false);
  const [igApiError, setIgApiError] = React.useState<string | null>(null);

  const [scheduleMode, setScheduleMode] = React.useState<
    'now' | 'custom' | 'next_slot'
  >('now');
  const [customIst, setCustomIst] = React.useState(() => nextSlotIstInput(slotIst));
  const [submitting, setSubmitting] = React.useState(false);

  const ytTrack = music.find((t) => t.id === ytTrackId);
  const igTrack = music.find((t) => t.id === igTrackId);

  const handleSelectMedia = (id: string) => {
    setSelectedMediaId(id);
    const asset = media.find((m) => m.id === id);
    if (!asset) return;
    setYtTitle(asset.suggestedCopy.ytTitle);
    setYtDescription(asset.suggestedCopy.ytDescription);
    setYtTags(asset.suggestedCopy.ytTags.join(', '));
    setYtSynthetic(asset.suggestedCopy.ytSyntheticMedia ?? true);
    setIgCaption(asset.suggestedCopy.igCaption);
    setIgHashtags(asset.suggestedCopy.igHashtags.join(' '));
    setYtMix(defaultMixConfig(asset, ytTrack));
    setIgMix(defaultMixConfig(asset, igTrack));
  };

  const handleYtTrackChange = (trackId: string) => {
    setYtTrackId(trackId);
    const nextTrack = music.find((t) => t.id === trackId);
    setYtMix((prev) => ({
      ...prev,
      startSec: 0,
      endSec: Math.min(
        selectedMedia?.durationSec ?? 30,
        nextTrack?.durationSec ?? 60
      ),
    }));
  };

  const handleIgTrackChange = (trackId: string) => {
    setIgTrackId(trackId);
    const nextTrack = music.find((t) => t.id === trackId);
    setIgMix((prev) => ({
      ...prev,
      startSec: 0,
      endSec: Math.min(
        selectedMedia?.durationSec ?? 30,
        nextTrack?.durationSec ?? 60
      ),
    }));
  };

  const toggleAccount = (accountId: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId)
        ? prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
  };

  const selectedAccounts = accounts.filter((a) =>
    selectedAccountIds.includes(a.id)
  );
  const hasYouTube = selectedAccounts.some((a) => a.platform === 'youtube');
  const hasInstagram = selectedAccounts.some((a) => a.platform === 'instagram');
  const firstIgAccount = selectedAccounts.find((a) => a.platform === 'instagram');

  const ytTrackBlocked =
    hasYouTube &&
    ytAudioMode === 'mix' &&
    ytTrack &&
    !isTrackAllowedOnPlatform(ytTrack, 'youtube');
  const igTrackBlocked =
    hasInstagram &&
    igAudioMode === 'mix' &&
    igTrack &&
    !isTrackAllowedOnPlatform(igTrack, 'instagram');

  const ytSelectedCount = selectedAccounts.filter(
    (a) => a.platform === 'youtube'
  ).length;
  const ytPrimary = accounts.find((a) => a.platform === 'youtube');
  const ytUploadsUsed = Math.round(
    (ytPrimary?.dailyQuotaUsed ?? 0) / YOUTUBE_UNITS_PER_UPLOAD
  );
  const ytQuotaExceeded =
    ytUploadsUsed + ytSelectedCount > YOUTUBE_DAILY_UPLOADS_MAX;

  const handleSearchIgAudio = async () => {
    setIgApiSearching(true);
    setIgApiError(null);
    try {
      const qs = new URLSearchParams();
      if (firstIgAccount) qs.set('accountId', firstIgAccount.id);
      if (igAudioQuery.trim()) qs.set('q', igAudioQuery.trim());
      const res = await fetch(`/api/instagram/audio?${qs.toString()}`);
      const data = (await res.json()) as {
        tracks?: IgAudioSearchResult[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to search Instagram Audio API');
      }
      setIgAudioResults(data.tracks ?? []);
      if (data.tracks?.[0]?.audioId) {
        setIgSelectedAudioId(data.tracks[0].audioId);
      }
    } catch (err) {
      setIgApiError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setIgApiSearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMedia) {
      showNotice('Upload a video in Library before creating a post.');
      return;
    }
    if (selectedAccounts.length === 0) {
      showNotice('Select at least one YouTube or Instagram account.');
      return;
    }
    if (ytTrackBlocked || igTrackBlocked) {
      showNotice('Blocked by license guard: choose a track cleared for the target platform.');
      return;
    }
    if (ytQuotaExceeded) {
      showNotice('YouTube daily quota limit (6 uploads/day) exceeded.');
      return;
    }

    const fallbackBestSlot =
      recommendedSlots.find((s) => selectedAccountIds.includes(s.accountId)) ??
      recommendedSlots[0];
    const fallbackUtcIso =
      scheduleMode === 'now'
        ? new Date().toISOString()
        : scheduleMode === 'next_slot'
          ? fallbackBestSlot?.utcIso ?? istInputToUtcIso(nextSlotIstInput(slotIst))
          : istInputToUtcIso(customIst);

    const creditLine =
      ytAudioMode === 'mix' && ytTrack?.attributionText
        ? `\n\n${ytTrack.attributionText}`
        : '';

    setSubmitting(true);
    try {
      const ok = await createPost({
        mediaId: selectedMedia.id,
        title: selectedMedia.title,
        caption: igCaption,
        hashtags: igHashtags.split(/\s+/).filter(Boolean),
        targets: selectedAccounts.map((acc) => {
          const accRecommendedUtc =
            scheduleMode === 'next_slot'
              ? recommendedSlots.find((s) => s.accountId === acc.id)?.utcIso ??
                fallbackUtcIso
              : fallbackUtcIso;

          if (acc.platform === 'youtube') {
            return {
              accountId: acc.id,
              platform: 'youtube',
              scheduledAtUtc: accRecommendedUtc,
              status: scheduleMode === 'now' ? 'uploading' : 'scheduled',
              publishNow: scheduleMode === 'now',
              audioMode: ytAudioMode,
              musicTrackId: ytAudioMode === 'mix' ? ytTrackId || undefined : undefined,
              audioStartSec: ytMix.startSec,
              audioEndSec: ytMix.endSec,
              fadeInSec: ytMix.fadeInSec,
              fadeOutSec: ytMix.fadeOutSec,
              ducking: ytMix.ducking,
              audioVolume: ytMix.songVolume,
              videoVolume: ytMix.videoVolume,
              ytTitle: ytTitle.slice(0, YOUTUBE_TITLE_MAX),
              ytDescription: `${ytDescription}${creditLine}`,
              ytTags: ytTags
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
              ytPrivacy,
              ytMadeForKids,
              ytSyntheticMedia: ytSynthetic,
              ytCategoryId,
            };
          }

          return {
            accountId: acc.id,
            platform: 'instagram',
            scheduledAtUtc: accRecommendedUtc,
            status: scheduleMode === 'now' ? 'uploading' : 'scheduled',
            publishNow: scheduleMode === 'now',
            audioMode: igAudioMode,
            musicTrackId: igAudioMode === 'mix' ? igTrackId || undefined : undefined,
            igAudioId:
              igAudioMode === 'ig_library'
                ? igSelectedAudioId || undefined
                : undefined,
            audioStartSec: igMix.startSec,
            audioEndSec: igMix.endSec,
            fadeInSec: igMix.fadeInSec,
            fadeOutSec: igMix.fadeOutSec,
            ducking: igMix.ducking,
            audioVolume: igMix.songVolume,
            videoVolume: igMix.videoVolume,
            igCaption: igCaption.slice(0, INSTAGRAM_CAPTION_MAX),
            igShareToFeed,
          };
        }),
      });

      if (ok) {
        router.push('/posts');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const videoFileUrl = selectedMedia
    ? `/api/media/${selectedMedia.id}/file`
    : undefined;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            New post
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Pick a reel, customize copy and song clips independently per platform, and publish.
          </p>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={
            submitting ||
            !selectedMedia ||
            Boolean(ytTrackBlocked || igTrackBlocked || ytQuotaExceeded)
          }
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {submitting
            ? 'Queuing...'
            : scheduleMode === 'now'
              ? 'Post now'
              : 'Schedule post'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Video + Accounts + Scheduling */}
        <div className="space-y-6 xl:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>1. Pick video</CardTitle>
              <Badge className="bg-[#FFF6E5] font-mono">9:16 Reels / Shorts</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              {media.length === 0 ? (
                <div className="nb-card-sm space-y-3 bg-[#FFF6E5] p-3.5 text-sm">
                  <p className="font-bold">No videos in library yet.</p>
                  <Link
                    href="/library"
                    className="nb-btn inline-flex min-h-[44px] items-center gap-2 bg-[#FFD23F] px-3 py-1.5 text-xs font-bold"
                  >
                    Upload video in Library
                  </Link>
                </div>
              ) : (
                <div>
                  <Label htmlFor="video-select" className="mb-1.5">
                    Media asset
                  </Label>
                  <Select
                    id="video-select"
                    value={selectedMediaId}
                    onChange={(e) => handleSelectMedia(e.target.value)}
                  >
                    {media.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.durationSec}s · {m.source})
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {selectedMedia && (
                <div className="nb-card-sm flex items-center gap-4 bg-[#FFF6E5] p-3">
                  <div
                    className="flex h-24 w-14 shrink-0 items-end border-[2px] border-[#111111] rounded-[6px] p-1.5 font-mono text-[10px] font-bold"
                    style={{ backgroundColor: selectedMedia.posterBg }}
                  >
                    {selectedMedia.durationSec}s
                  </div>
                  <div className="min-w-0 space-y-1 text-xs">
                    <p className="font-display text-sm font-bold">
                      {selectedMedia.title}
                    </p>
                    <p className="font-medium">{selectedMedia.hookLine}</p>
                    <p className="font-mono font-bold">
                      {selectedMedia.width}×{selectedMedia.height} ·{' '}
                      {selectedMedia.sizeMb.toFixed(1)} MB
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>2. Target accounts</CardTitle>
                <CardDescription>
                  YouTube quota shared ({ytUploadsUsed}/{YOUTUBE_DAILY_UPLOADS_MAX} used today).
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {accounts.map((acc) => {
                const checked = selectedAccountIds.includes(acc.id);
                return (
                  <label
                    key={acc.id}
                    className={`nb-card-sm flex min-h-[52px] cursor-pointer items-center justify-between gap-3 p-3 ${
                      checked ? 'bg-[#FFD23F]/45' : 'bg-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAccount(acc.id)}
                        className="h-5 w-5 accent-[#111111]"
                      />
                      <span>
                        <span className="block font-display text-sm font-bold">
                          {acc.name}
                        </span>
                        <span className="font-mono text-xs font-bold text-[#111111]/75">
                          {acc.handle}
                        </span>
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <PlatformBadge platform={acc.platform} />
                      <HealthBadge health={acc.status} />
                    </span>
                  </label>
                );
              })}

              {ytQuotaExceeded && (
                <div className="nb-chip flex items-center gap-2 bg-[#FF6B6B] p-2.5 text-xs font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Refused: adding {ytSelectedCount} YouTube uploads exceeds the 6/day project quota.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>3. Schedule (IST)</CardTitle>
              <Badge className="bg-[#7CC4FF]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Asia/Kolkata
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              {(() => {
                const activeRec =
                  recommendedSlots.find((s) =>
                    selectedAccountIds.includes(s.accountId)
                  ) ?? recommendedSlots[0];
                const nextSlotText = activeRec
                  ? `Next slot ${activeRec.label12}${activeRec.isExplore ? ' (Explore)' : ''}`
                  : `Next slot ${formatSlot12(slotIst)}`;
                return (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(
                      [
                        ['now', 'Post now'],
                        ['next_slot', nextSlotText],
                        ['custom', 'Pick date & time'],
                      ] as const
                    ).map(([mode, label]) => (
                      <Button
                        key={mode}
                        variant={scheduleMode === mode ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => setScheduleMode(mode)}
                      >
                        {scheduleMode === mode && (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        )}
                        {label}
                      </Button>
                    ))}
                  </div>
                );
              })()}

              {scheduleMode === 'custom' && (
                <div>
                  <Label htmlFor="schedule-ist" className="mb-1.5">
                    Publish time (IST)
                  </Label>
                  <Input
                    id="schedule-ist"
                    type="datetime-local"
                    value={customIst}
                    onChange={(e) => setCustomIst(e.target.value)}
                    className="font-mono"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Platform Fields + Per-Platform Audio */}
        <div className="space-y-6 xl:col-span-7">
          {hasYouTube && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <PlatformBadge platform="youtube" />
                  <CardTitle>YouTube Shorts options</CardTitle>
                </div>
                <span className="font-mono text-xs font-bold">
                  {ytTitle.length}/{YOUTUBE_TITLE_MAX}
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="yt-title" className="mb-1.5">
                    Title (max {YOUTUBE_TITLE_MAX} chars)
                  </Label>
                  <Input
                    id="yt-title"
                    maxLength={YOUTUBE_TITLE_MAX}
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="yt-desc" className="mb-1.5">
                    Description
                  </Label>
                  <Textarea
                    id="yt-desc"
                    rows={3}
                    value={ytDescription}
                    onChange={(e) => setYtDescription(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="yt-tags" className="mb-1.5">
                      Tags (comma separated)
                    </Label>
                    <Input
                      id="yt-tags"
                      value={ytTags}
                      onChange={(e) => setYtTags(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="yt-privacy" className="mb-1.5">
                      Privacy status
                    </Label>
                    <Select
                      id="yt-privacy"
                      value={ytPrivacy}
                      onChange={(e) =>
                        setYtPrivacy(
                          e.target.value as 'private' | 'unlisted' | 'public'
                        )
                      }
                    >
                      <option value="private">Private (pre-audit safe)</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="public">Public (requires YT audit)</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="yt-category" className="mb-1.5">
                      Category
                    </Label>
                    <Select
                      id="yt-category"
                      value={ytCategoryId}
                      onChange={(e) => setYtCategoryId(e.target.value)}
                    >
                      <option value="1">Film &amp; Animation</option>
                      <option value="24">Entertainment</option>
                      <option value="27">Education</option>
                      <option value="22">People &amp; Blogs</option>
                      <option value="25">News &amp; Politics</option>
                      <option value="23">Comedy</option>
                      <option value="10">Music</option>
                      <option value="20">Gaming</option>
                      <option value="17">Sports</option>
                      <option value="26">Howto &amp; Style</option>
                      <option value="28">Science &amp; Technology</option>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 pt-1 text-sm font-bold">
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={ytMadeForKids}
                      onChange={(e) => setYtMadeForKids(e.target.checked)}
                      className="h-5 w-5 accent-[#111111]"
                    />
                    Made for kids
                  </label>
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={ytSynthetic}
                      onChange={(e) => setYtSynthetic(e.target.checked)}
                      className="h-5 w-5 accent-[#111111]"
                    />
                    Altered / synthetic content label
                  </label>
                </div>

                {/* YouTube Audio */}
                <div className="nb-card-sm space-y-3 bg-[#FFF6E5] p-3.5">
                  <div className="flex items-center gap-2 font-display text-sm font-bold">
                    <Music2 className="h-4 w-4" aria-hidden="true" />
                    YouTube Audio (independent mix)
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="yt-audio-mode" className="mb-1">
                        Mode
                      </Label>
                      <Select
                        id="yt-audio-mode"
                        value={ytAudioMode}
                        onChange={(e) =>
                          setYtAudioMode(e.target.value as AudioMode)
                        }
                      >
                        <option value="original">Keep video audio</option>
                        <option value="mix">Mix a library track (ffmpeg)</option>
                      </Select>
                    </div>
                    {ytAudioMode === 'mix' && (
                      <div>
                        <Label htmlFor="yt-track" className="mb-1">
                          Library track
                        </Label>
                        <Select
                          id="yt-track"
                          value={ytTrackId}
                          onChange={(e) => handleYtTrackChange(e.target.value)}
                        >
                          {music.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.title} ({t.source})
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </div>

                  {ytAudioMode === 'mix' && ytTrack?.licenseType === 'copyrighted' && (
                    <p className="nb-chip flex items-center gap-1.5 bg-[#FFD23F] px-2.5 py-1.5 text-xs font-bold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Content ID / mute risk: copyrighted audio may be claimed or blocked.
                    </p>
                  )}

                  {ytTrackBlocked && (
                    <p className="nb-chip bg-[#FF6B6B] px-2.5 py-1.5 text-xs font-bold">
                      License guard: &ldquo;{ytTrack?.title}&rdquo; is not cleared for YouTube.
                    </p>
                  )}

                  {ytAudioMode === 'mix' &&
                    !ytTrackBlocked &&
                    ytTrack?.attributionText && (
                      <p className="nb-chip bg-[#8BE28B] px-2.5 py-1.5 text-xs font-bold">
                        CC BY credit auto-appended: {ytTrack.attributionText}
                      </p>
                    )}

                  {ytAudioMode === 'mix' && ytTrack && !ytTrackBlocked && (
                    <AudioSegmentSelector
                      idPrefix="yt"
                      videoSrc={videoFileUrl}
                      videoDurationSec={selectedMedia?.durationSec ?? 30}
                      track={ytTrack}
                      value={ytMix}
                      onChange={setYtMix}
                    />
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {hasInstagram && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <PlatformBadge platform="instagram" />
                  <CardTitle>Instagram Reels options</CardTitle>
                </div>
                <span className="font-mono text-xs font-bold">
                  {igCaption.length}/{INSTAGRAM_CAPTION_MAX}
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="ig-caption" className="mb-1.5">
                    Caption (max {INSTAGRAM_CAPTION_MAX} chars)
                  </Label>
                  <Textarea
                    id="ig-caption"
                    rows={3}
                    maxLength={INSTAGRAM_CAPTION_MAX}
                    value={igCaption}
                    onChange={(e) => setIgCaption(e.target.value)}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="ig-hashtags" className="mb-1.5">
                      Hashtags
                    </Label>
                    <Input
                      id="ig-hashtags"
                      value={igHashtags}
                      onChange={(e) => setIgHashtags(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="ig-cover" className="mb-1.5">
                      Cover frame offset
                    </Label>
                    <Select
                      id="ig-cover"
                      value={igCoverFrame}
                      onChange={(e) => setIgCoverFrame(e.target.value)}
                    >
                      <option value="00:00">00:00 (Opening hook)</option>
                      <option value="00:02">00:02 (2 sec mark)</option>
                      <option value="00:05">00:05 (5 sec mark)</option>
                    </Select>
                  </div>
                </div>

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={igShareToFeed}
                    onChange={(e) => setIgShareToFeed(e.target.checked)}
                    className="h-5 w-5 accent-[#111111]"
                  />
                  Share Reel to main profile grid
                </label>

                {/* Instagram Audio */}
                <div className="nb-card-sm space-y-3 bg-[#FFF6E5] p-3.5">
                  <div className="flex items-center gap-2 font-display text-sm font-bold">
                    <Music2 className="h-4 w-4" aria-hidden="true" />
                    Instagram Audio (independent from YouTube)
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="ig-audio-mode" className="mb-1">
                        Mode
                      </Label>
                      <Select
                        id="ig-audio-mode"
                        value={igAudioMode}
                        onChange={(e) =>
                          setIgAudioMode(e.target.value as AudioMode)
                        }
                      >
                        <option value="original">Keep video audio</option>
                        <option value="mix">Mix a library track (ffmpeg)</option>
                        <option value="ig_library">
                          Attach Instagram Audio API track
                        </option>
                      </Select>
                    </div>
                    {igAudioMode === 'mix' && (
                      <div>
                        <Label htmlFor="ig-track" className="mb-1">
                          Library track
                        </Label>
                        <Select
                          id="ig-track"
                          value={igTrackId}
                          onChange={(e) => handleIgTrackChange(e.target.value)}
                        >
                          {music.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.title} ({t.source})
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </div>

                  {igAudioMode === 'mix' && igTrack?.licenseType === 'copyrighted' && (
                    <p className="nb-chip flex items-center gap-1.5 bg-[#FFD23F] px-2.5 py-1.5 text-xs font-bold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Content ID / mute risk: Instagram may mute or block copyrighted tracks.
                    </p>
                  )}

                  {igTrackBlocked && (
                    <p className="nb-chip bg-[#FF6B6B] px-2.5 py-1.5 text-xs font-bold">
                      License guard: &ldquo;{igTrack?.title}&rdquo; is not cleared for Instagram.
                    </p>
                  )}

                  {igAudioMode === 'mix' && igTrack && !igTrackBlocked && (
                    <AudioSegmentSelector
                      idPrefix="ig"
                      videoSrc={videoFileUrl}
                      videoDurationSec={selectedMedia?.durationSec ?? 30}
                      track={igTrack}
                      value={igMix}
                      onChange={setIgMix}
                    />
                  )}

                  {igAudioMode === 'ig_library' && (
                    <div className="nb-card-sm space-y-3 bg-white p-3">
                      <p className="text-xs font-medium text-[#111111]/85">
                        Note: Meta&rsquo;s Audio API attaches a track via{' '}
                        <code className="font-mono font-bold">audio_configuration</code>{' '}
                        (supports <code className="font-mono">audio_volume</code> &amp;{' '}
                        <code className="font-mono">video_volume</code>, but does not allow picking a custom song start offset). Use{' '}
                        <strong>Mix a library track</strong> above if you need a custom start–end clip.
                      </p>

                      <div className="flex flex-wrap gap-2">
                        <Input
                          aria-label="Search Instagram Audio API"
                          placeholder="Search IG Audio (leave blank for trending)..."
                          value={igAudioQuery}
                          onChange={(e) => setIgAudioQuery(e.target.value)}
                          className="flex-1"
                        />
                        <Button
                          variant="pink"
                          size="sm"
                          disabled={igApiSearching}
                          onClick={() => void handleSearchIgAudio()}
                        >
                          <Search className="h-4 w-4" aria-hidden="true" />
                          {igApiSearching ? 'Searching...' : 'Search IG Audio'}
                        </Button>
                      </div>

                      {igApiError && (
                        <p className="nb-chip bg-[#FF6B6B] px-2.5 py-1.5 text-xs font-bold">
                          {igApiError}
                        </p>
                      )}

                      {igAudioResults.length > 0 && (
                        <div>
                          <Label htmlFor="ig-api-track" className="mb-1 text-xs">
                            Select Instagram library track
                          </Label>
                          <Select
                            id="ig-api-track"
                            value={igSelectedAudioId}
                            onChange={(e) => setIgSelectedAudioId(e.target.value)}
                          >
                            {igAudioResults.map((r) => (
                              <option key={r.audioId} value={r.audioId}>
                                {r.title} — {r.artist} ({r.durationSec}s)
                              </option>
                            ))}
                          </Select>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <Label htmlFor="ig-api-song-vol" className="mb-1 text-xs">
                            IG audio_volume ({igMix.songVolume}%)
                          </Label>
                          <input
                            id="ig-api-song-vol"
                            type="range"
                            min={0}
                            max={100}
                            value={igMix.songVolume}
                            onChange={(e) =>
                              setIgMix({
                                ...igMix,
                                songVolume: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#111111]"
                          />
                        </div>
                        <div>
                          <Label htmlFor="ig-api-vid-vol" className="mb-1 text-xs">
                            IG video_volume ({igMix.videoVolume}%)
                          </Label>
                          <input
                            id="ig-api-vid-vol"
                            type="range"
                            min={0}
                            max={100}
                            value={igMix.videoVolume}
                            onChange={(e) =>
                              setIgMix({
                                ...igMix,
                                videoVolume: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#111111]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </form>
  );
}

export default function NewPostPage() {
  return (
    <React.Suspense
      fallback={
        <div className="nb-card p-6 font-display text-lg font-bold">
          Loading composer...
        </div>
      }
    >
      <ComposerInner />
    </React.Suspense>
  );
}
