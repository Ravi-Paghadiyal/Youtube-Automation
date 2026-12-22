'use client';

import * as React from 'react';
import { Check, Pause, Play, Rewind, FastForward, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import type { MusicTrack } from '@/lib/types';

export interface AudioMixConfig {
  startSec: number;
  endSec: number;
  songVolume: number;
  videoVolume: number;
  fadeInSec: number;
  fadeOutSec: number;
  ducking: boolean;
}

interface AudioSegmentSelectorProps {
  idPrefix: string;
  videoSrc?: string;
  videoDurationSec: number;
  track: MusicTrack;
  value: AudioMixConfig;
  onChange: (next: AudioMixConfig) => void;
}

const BAR_COUNT = 88;

function formatSec(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function AudioSegmentSelector({
  idPrefix,
  videoSrc,
  videoDurationSec,
  track,
  value,
  onChange,
}: AudioSegmentSelectorProps) {
  const audioSrc = `/api/music/${track.id}/file`;
  const [peaks, setPeaks] = React.useState<number[]>(() =>
    Array.from({ length: BAR_COUNT }, (_, i) => 0.25 + ((i * 17) % 60) / 100)
  );
  const [audioDuration, setAudioDuration] = React.useState<number>(
    Math.max(1, track.durationSec)
  );
  const [decodedForSrc, setDecodedForSrc] = React.useState<string | null>(null);
  const decoding = decodedForSrc !== audioSrc;
  const [playing, setPlaying] = React.useState(false);
  const [dragMode, setDragMode] = React.useState<
    'start' | 'end' | 'window' | null
  >(null);

  // "Listen first" player: plays the whole song so the user can find the part by ear.
  const listenRef = React.useRef<HTMLAudioElement | null>(null);
  const [listening, setListening] = React.useState(false);
  const [listenTime, setListenTime] = React.useState(0);

  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const dragOriginRef = React.useRef<{
    clientX: number;
    startSec: number;
    endSec: number;
  } | null>(null);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const gainNodeRef = React.useRef<GainNode | null>(null);
  const sourceConnectedRef = React.useRef(false);

  // Decode real waveform peaks via Web Audio API when track changes
  React.useEffect(() => {
    let cancelled = false;

    async function decode() {
      try {
        const res = await fetch(audioSrc);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(buf);
          if (cancelled) return;
          const channel = decoded.getChannelData(0);
          const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT));
          const computed: number[] = [];
          for (let i = 0; i < BAR_COUNT; i += 1) {
            let max = 0;
            const start = i * blockSize;
            const end = Math.min(channel.length, start + blockSize);
            for (let j = start; j < end; j += 1) {
              const abs = Math.abs(channel[j]);
              if (abs > max) max = abs;
            }
            computed.push(Math.max(0.12, Math.min(1, max)));
          }
          setPeaks(computed);
          if (decoded.duration > 0) {
            // Round down to 0.1 s so the End field's max is never below a value we display.
            setAudioDuration(Math.floor(decoded.duration * 10) / 10);
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      } catch {
        // Keep deterministic fallback bars if audio file isn't decodable in current environment
      } finally {
        if (!cancelled) setDecodedForSrc(audioSrc);
      }
    }

    void decode();
    return () => {
      cancelled = true;
    };
  }, [audioSrc]);

  const stopPreview = React.useCallback(() => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setPlaying(false);
  }, []);

  const pauseListen = React.useCallback(() => {
    listenRef.current?.pause();
    setListening(false);
  }, []);

  const toggleListen = async () => {
    const el = listenRef.current;
    if (!el) return;
    if (listening) {
      pauseListen();
      return;
    }
    stopPreview();
    try {
      await el.play();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const seekListen = (sec: number) => {
    const el = listenRef.current;
    const clamped = Math.max(0, Math.min(audioDuration, sec));
    if (el) el.currentTime = clamped;
    setListenTime(clamped);
  };

  // Use the point the user is listening at as the start of the clip (clip length = video length).
  const useListenPointAsStart = () => {
    const start = Math.floor(Math.min(listenTime, Math.max(0, audioDuration - 1)) * 10) / 10;
    const end = Math.floor(Math.min(audioDuration, start + videoDurationSec) * 10) / 10;
    pauseListen();
    onChange({ ...value, startSec: start, endSec: end });
  };

  React.useEffect(() => {
    return () => {
      stopPreview();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopPreview]);

  // Synchronize song gain (volume + fade in/out) & stop song if shorter than video
  React.useEffect(() => {
    if (!playing) return;
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!audioEl) return;

    let rafId = 0;
    const clipLen = Math.max(0.1, value.endSec - value.startSec);

    const tick = () => {
      const elapsed = videoEl
        ? videoEl.currentTime
        : Math.max(0, audioEl.currentTime - value.startSec);

      if (videoEl) {
        videoEl.volume = Math.max(0, Math.min(1, value.videoVolume / 100));
      }

      if (elapsed >= clipLen) {
        if (!audioEl.paused) audioEl.pause();
      } else {
        let env = value.songVolume / 100;
        if (value.fadeInSec > 0 && elapsed < value.fadeInSec) {
          env *= elapsed / value.fadeInSec;
        }
        const fadeOutStart = Math.max(0, clipLen - value.fadeOutSec);
        if (value.fadeOutSec > 0 && elapsed > fadeOutStart) {
          env *= Math.max(0, (clipLen - elapsed) / value.fadeOutSec);
        }
        if (value.ducking && videoEl && !videoEl.paused && value.videoVolume > 0) {
          env *= 0.55;
        }

        if (gainNodeRef.current) {
          gainNodeRef.current.gain.value = Math.max(0, Math.min(1, env));
        } else {
          audioEl.volume = Math.max(0, Math.min(1, env));
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, value]);

  const togglePreview = async () => {
    if (playing) {
      stopPreview();
      return;
    }

    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!audioEl) return;
    pauseListen();

    try {
      if (!sourceConnectedRef.current && window.AudioContext) {
        const ctx = new AudioContext();
        const srcNode = ctx.createMediaElementSource(audioEl);
        const gainNode = ctx.createGain();
        srcNode.connect(gainNode);
        gainNode.connect(ctx.destination);
        audioCtxRef.current = ctx;
        gainNodeRef.current = gainNode;
        sourceConnectedRef.current = true;
      }
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
    } catch {
      // Fallback to HTMLAudioElement.volume if Web Audio node cannot attach
    }

    if (videoEl) {
      videoEl.currentTime = 0;
      videoEl.volume = Math.max(0, Math.min(1, value.videoVolume / 100));
    }
    audioEl.currentTime = Math.max(0, value.startSec);

    await Promise.all([
      videoEl ? videoEl.play().catch(() => {}) : Promise.resolve(),
      audioEl.play().catch(() => {}),
    ]);
    setPlaying(true);
  };

  const clientXToSeconds = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * audioDuration;
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragMode || !dragOriginRef.current) return;

    if (dragMode === 'start') {
      const nextStart = Math.max(
        0,
        Math.min(value.endSec - 1, clientXToSeconds(e.clientX))
      );
      onChange({ ...value, startSec: Number(nextStart.toFixed(1)) });
    } else if (dragMode === 'end') {
      const nextEnd = Math.min(
        audioDuration,
        Math.max(value.startSec + 1, clientXToSeconds(e.clientX))
      );
      onChange({ ...value, endSec: Number(nextEnd.toFixed(1)) });
    } else if (dragMode === 'window') {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const deltaSec =
        ((e.clientX - dragOriginRef.current.clientX) / Math.max(1, rect.width)) *
        audioDuration;
      const span = dragOriginRef.current.endSec - dragOriginRef.current.startSec;
      const nextStart = Math.max(
        0,
        Math.min(audioDuration - span, dragOriginRef.current.startSec + deltaSec)
      );
      onChange({
        ...value,
        startSec: Number(nextStart.toFixed(1)),
        endSec: Number((nextStart + span).toFixed(1)),
      });
    }
  };

  const handlePointerUp = (e?: React.PointerEvent<SVGSVGElement>) => {
    // A tap on the yellow selection (no real drag) means "listen from here", same as outside it.
    const origin = dragOriginRef.current;
    if (e && dragMode === 'window' && origin && Math.abs(e.clientX - origin.clientX) < 4) {
      seekListen(clientXToSeconds(e.clientX));
      if (!listening) void toggleListen();
    }
    setDragMode(null);
    dragOriginRef.current = null;
  };

  const startPct = (Math.max(0, value.startSec) / audioDuration) * 100;
  const endPct = (Math.min(audioDuration, value.endSec) / audioDuration) * 100;
  const selectedDuration = Math.max(0, value.endSec - value.startSec);
  // How much of the video actually gets the song (the mix stops with the video).
  const videoLen = Math.max(1, videoDurationSec);
  const coveredSec = Math.min(selectedDuration, videoLen);
  const coversWholeVideo = selectedDuration >= videoLen - 0.05;
  const songUsedEndSec = Math.min(value.endSec, value.startSec + videoLen);
  const usedEndPct = (Math.min(audioDuration, songUsedEndSec) / audioDuration) * 100;

  return (
    <div className="nb-card-sm space-y-4 bg-white p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-sm font-bold">
            Song part: {track.title}
          </p>
          <p className="font-mono text-xs font-bold text-[#111111]/75">
            {formatSec(value.startSec)} – {formatSec(value.endSec)} (
            {selectedDuration.toFixed(1)}s selected · video {videoDurationSec}s)
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={() => void togglePreview()}>
          {playing ? (
            <>
              <Pause className="h-4 w-4" aria-hidden="true" />
              Pause preview
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              Play video + song
            </>
          )}
        </Button>
      </div>

      {/* Synchronized Hidden/Compact Video + Audio Preview */}
      {videoSrc && (
        <div className="overflow-hidden border-[2px] border-[#111111] bg-[#111111] rounded-[6px]">
          <video
            ref={videoRef}
            playsInline
            src={videoSrc}
            onEnded={stopPreview}
            className="mx-auto max-h-56 w-auto"
          />
        </div>
      )}
      <audio ref={audioRef} preload="metadata" src={audioSrc} />

      {/* Step 1: listen to the song and pick the part by ear */}
      <div className="space-y-2 border-[2px] border-[#111111] bg-[#FFF6E5] p-3 rounded-[6px]">
        <p className="text-xs font-bold">
          1. Gaana suno · 2. Pasand wala part aate hi &quot;Yahan se shuru&quot; dabao
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void toggleListen()}>
            {listening ? (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" />
                Pause song
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                Play song
              </>
            )}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => seekListen(listenTime - 5)}
            aria-label="Back 5 seconds"
          >
            <Rewind className="h-4 w-4" aria-hidden="true" />
            5s
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => seekListen(listenTime + 5)}
            aria-label="Forward 5 seconds"
          >
            5s
            <FastForward className="h-4 w-4" aria-hidden="true" />
          </Button>
          <span className="font-mono text-sm font-bold">
            {formatClock(listenTime)} / {formatClock(audioDuration)}
          </span>
          <Button variant="primary" size="sm" onClick={useListenPointAsStart}>
            <Check className="h-4 w-4" aria-hidden="true" />
            Yahan se shuru
          </Button>
        </div>
        <p className="text-xs text-[#111111]/75">
          Tip: neeche waveform pe kahin bhi click karo, gaana wahin se bajega.
        </p>
      </div>
      <audio
        ref={listenRef}
        preload="metadata"
        src={audioSrc}
        onTimeUpdate={(e) => setListenTime(e.currentTarget.currentTime)}
        onPause={() => setListening(false)}
        onEnded={() => setListening(false)}
      />

      {/* Does the song cover the whole Short? */}
      <div
        className={`space-y-2 border-[2px] border-[#111111] p-3 rounded-[6px] ${
          coversWholeVideo ? 'bg-[#8BE28B]' : 'bg-[#FFD23F]'
        }`}
        role="status"
      >
        <p className="text-sm font-bold">
          {coversWholeVideo
            ? `✅ Gaana poori video pe chalega (0:00 se ${formatClock(videoLen)} tak)`
            : `⚠️ Gaana sirf ${formatClock(coveredSec)} tak chalega. Video ${formatClock(
                videoLen
              )} ki hai, aakhri ${formatClock(videoLen - coveredSec)} bina gaane ke.`}
        </p>
        <div className="flex items-center gap-2">
          <span className="w-12 text-xs font-bold">Video</span>
          <div className="relative h-5 flex-1 overflow-hidden border-[2px] border-[#111111] bg-white rounded-[4px]">
            <div
              className="absolute inset-y-0 left-0 bg-[#111111]"
              style={{ width: `${(coveredSec / videoLen) * 100}%` }}
            />
          </div>
          <span className="w-12 text-right font-mono text-xs font-bold">{formatClock(videoLen)}</span>
        </div>
        <p className="text-xs">
          Gaane ka hissa jo video mein jayega: {formatClock(value.startSec)} →{' '}
          {formatClock(songUsedEndSec)}
          {!coversWholeVideo && ' · poora cover karne ke liye "Yahan se shuru" dabao'}
        </p>
      </div>

      {/* Interactive Draggable Waveform */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold">
          <span>
            Ya handles khinch ke part chuno {decoding ? '(decoding waveform...)' : ''}
          </span>
        </div>

        <svg
          ref={svgRef}
          viewBox="0 0 880 96"
          className="h-24 w-full touch-none select-none border-[3px] border-[#111111] bg-[#FFF6E5] rounded-[8px]"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => handlePointerUp()}
          role="img"
          aria-label={`Waveform for ${track.title}`}
        >
          {/* Click anywhere on the waveform to listen from there */}
          <rect
            x={0}
            y={0}
            width={880}
            height={96}
            fill="transparent"
            className="cursor-pointer"
            onClick={(e) => {
              const sec = clientXToSeconds(e.clientX);
              seekListen(sec);
              if (!listening) void toggleListen();
            }}
          />

          {/* Selected window highlight */}
          <rect
            x={(startPct / 100) * 880}
            y={0}
            width={Math.max(4, ((endPct - startPct) / 100) * 880)}
            height={96}
            fill="#FFD23F"
            fillOpacity={0.55}
            className="cursor-grab"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragMode('window');
              dragOriginRef.current = {
                clientX: e.clientX,
                startSec: value.startSec,
                endSec: value.endSec,
              };
            }}
          />

          {/* Part of the selection past the video's end is not used: hatch it */}
          {value.endSec > songUsedEndSec + 0.05 && (
            <rect
              x={(usedEndPct / 100) * 880}
              y={0}
              width={Math.max(0, ((endPct - usedEndPct) / 100) * 880)}
              height={96}
              fill="#FFF6E5"
              fillOpacity={0.8}
              className="pointer-events-none"
            />
          )}

          {/* Waveform bars */}
          {peaks.map((amp, idx) => {
            const barWidth = 880 / BAR_COUNT;
            const x = idx * barWidth + 2;
            const h = Math.max(8, amp * 72);
            const y = (96 - h) / 2;
            const barSec = (idx / BAR_COUNT) * audioDuration;
            const inWindow = barSec >= value.startSec && barSec <= songUsedEndSec;
            return (
              <rect
                key={idx}
                x={x}
                y={y}
                width={Math.max(3, barWidth - 4)}
                height={h}
                rx={2}
                fill={inWindow ? '#111111' : '#11111144'}
                className="pointer-events-none"
              />
            );
          })}

          {/* Start Handle */}
          <g
            transform={`translate(${(startPct / 100) * 880}, 0)`}
            className="cursor-ew-resize"
            onPointerDown={(e) => {
              e.stopPropagation();
              svgRef.current?.setPointerCapture(e.pointerId);
              setDragMode('start');
              dragOriginRef.current = {
                clientX: e.clientX,
                startSec: value.startSec,
                endSec: value.endSec,
              };
            }}
          >
            <rect x={-7} y={0} width={14} height={96} fill="#7CC4FF" stroke="#111111" strokeWidth={2} />
            <line x1={0} y1={24} x2={0} y2={72} stroke="#111111" strokeWidth={2} />
          </g>

          {/* End Handle */}
          <g
            transform={`translate(${(endPct / 100) * 880}, 0)`}
            className="cursor-ew-resize"
            onPointerDown={(e) => {
              e.stopPropagation();
              svgRef.current?.setPointerCapture(e.pointerId);
              setDragMode('end');
              dragOriginRef.current = {
                clientX: e.clientX,
                startSec: value.startSec,
                endSec: value.endSec,
              };
            }}
          >
            <rect x={-7} y={0} width={14} height={96} fill="#FF90E8" stroke="#111111" strokeWidth={2} />
            <line x1={0} y1={24} x2={0} y2={72} stroke="#111111" strokeWidth={2} />
          </g>

          {/* Playhead of the listen player */}
          {(listening || listenTime > 0) && (
            <line
              x1={(Math.min(listenTime, audioDuration) / audioDuration) * 880}
              y1={0}
              x2={(Math.min(listenTime, audioDuration) / audioDuration) * 880}
              y2={96}
              stroke="#FF6B6B"
              strokeWidth={3}
              className="pointer-events-none"
            />
          )}
        </svg>
      </div>

      {/* Numeric Start / End + Fades */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <Label htmlFor={`${idPrefix}-start`} className="mb-1 text-xs">
            Start (sec)
          </Label>
          <Input
            id={`${idPrefix}-start`}
            type="number"
            min={0}
            max={Math.max(0, value.endSec - 0.5)}
            step={0.1}
            value={value.startSec}
            onChange={(e) =>
              onChange({
                ...value,
                startSec: Math.max(0, Math.min(value.endSec - 0.5, Number(e.target.value) || 0)),
              })
            }
            className="font-mono"
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-end`} className="mb-1 text-xs">
            End (sec)
          </Label>
          <Input
            id={`${idPrefix}-end`}
            type="number"
            min={value.startSec + 0.5}
            max={audioDuration}
            step={0.1}
            value={value.endSec}
            onChange={(e) =>
              onChange({
                ...value,
                endSec: Math.min(
                  audioDuration,
                  Math.max(value.startSec + 0.5, Number(e.target.value) || audioDuration)
                ),
              })
            }
            className="font-mono"
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-fade-in`} className="mb-1 text-xs">
            Fade in (sec)
          </Label>
          <Input
            id={`${idPrefix}-fade-in`}
            type="number"
            min={0}
            max={10}
            step={0.5}
            value={value.fadeInSec}
            onChange={(e) =>
              onChange({
                ...value,
                fadeInSec: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
              })
            }
            className="font-mono"
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-fade-out`} className="mb-1 text-xs">
            Fade out (sec)
          </Label>
          <Input
            id={`${idPrefix}-fade-out`}
            type="number"
            min={0}
            max={10}
            step={0.5}
            value={value.fadeOutSec}
            onChange={(e) =>
              onChange({
                ...value,
                fadeOutSec: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
              })
            }
            className="font-mono"
          />
        </div>
      </div>

      {/* Volume Sliders & Sidechain Ducking */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${idPrefix}-song-vol`} className="mb-1 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1">
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              Song volume
            </span>
            <span className="font-mono">{value.songVolume}%</span>
          </Label>
          <input
            id={`${idPrefix}-song-vol`}
            type="range"
            min={0}
            max={100}
            value={value.songVolume}
            onChange={(e) =>
              onChange({ ...value, songVolume: Number(e.target.value) })
            }
            className="min-h-[36px] w-full accent-[#111111]"
          />
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-voice-vol`} className="mb-1 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1">
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              Original voice volume
            </span>
            <span className="font-mono">{value.videoVolume}%</span>
          </Label>
          <input
            id={`${idPrefix}-voice-vol`}
            type="range"
            min={0}
            max={100}
            value={value.videoVolume}
            onChange={(e) =>
              onChange({ ...value, videoVolume: Number(e.target.value) })
            }
            className="min-h-[36px] w-full accent-[#111111]"
          />
        </div>
      </div>

      <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-bold">
        <input
          type="checkbox"
          checked={value.ducking}
          onChange={(e) => onChange({ ...value, ducking: e.target.checked })}
          className="h-5 w-5 accent-[#111111]"
        />
        Duck song under voice (ffmpeg sidechain compression + -14 LUFS loudnorm)
      </label>
    </div>
  );
}
