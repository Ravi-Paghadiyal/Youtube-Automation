import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  downloadObjectToFile,
  uploadObjectFromFile,
} from '@autopost/storage';

export interface VideoProbeInfo {
  hasAudio: boolean;
  durationSec: number;
}

export interface MixArgsInput {
  videoPath: string;
  audioPath: string;
  outputPath: string;
  hasVideoAudio: boolean;
  videoDurationSec: number;
  startSec: number;
  endSec?: number | null;
  songVolume: number; // 0..100
  videoVolume: number; // 0..100
  fadeInSec: number;
  fadeOutSec: number;
  ducking: boolean;
}

export function getFfmpegPath(): string {
  return process.env.FFMPEG_PATH?.trim() || 'ffmpeg';
}

export function getFfprobePath(): string {
  return process.env.FFPROBE_PATH?.trim() || 'ffprobe';
}

function runProcess(
  bin: string,
  args: string[],
  toolLabel: 'ffmpeg' | 'ffprobe'
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(
          new Error(
            `${toolLabel} not found (set ${toolLabel.toUpperCase()}_PATH in .env or install ${toolLabel} on PATH)`
          )
        );
        return;
      }
      reject(err);
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(
          new Error(
            `${toolLabel} exited with code ${code}: ${stderr.slice(-500) || stdout}`
          )
        );
      }
    });
  });
}

export async function probeVideoStreamInfo(
  videoPath: string
): Promise<VideoProbeInfo> {
  const { stdout } = await runProcess(
    getFfprobePath(),
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:format=duration',
      '-of',
      'json',
      videoPath,
    ],
    'ffprobe'
  );

  const parsed = JSON.parse(stdout) as {
    streams?: Array<{ codec_type?: string }>;
    format?: { duration?: string };
  };

  const hasAudio = (parsed.streams ?? []).some(
    (s) => s.codec_type === 'audio'
  );
  const rawDuration = Number(parsed.format?.duration ?? 0);
  const durationSec =
    Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 30;

  return { hasAudio, durationSec };
}

export function buildFfmpegMixArgs(input: MixArgsInput): string[] {
  const startSec = Math.max(0, input.startSec);
  const requestedLen =
    typeof input.endSec === 'number' && input.endSec > startSec
      ? input.endSec - startSec
      : input.videoDurationSec;
  const clipDuration = Math.max(
    0.1,
    Math.min(input.videoDurationSec, requestedLen)
  );

  const songGain = Math.max(0, Math.min(2, input.songVolume / 100)).toFixed(3);
  const voiceGain = Math.max(0, Math.min(2, input.videoVolume / 100)).toFixed(3);

  const fadeIn = Math.max(0, Math.min(input.fadeInSec, clipDuration / 2));
  const fadeOut = Math.max(0, Math.min(input.fadeOutSec, clipDuration));
  const fadeOutStart = Math.max(0, clipDuration - fadeOut);

  const songFilters: string[] = [
    `volume=${songGain}`,
    'aresample=48000',
  ];
  if (fadeIn > 0) {
    songFilters.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  }
  if (fadeOut > 0) {
    songFilters.push(
      `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOut.toFixed(3)}`
    );
  }
  // Pad silent tail if the chosen song clip is shorter than the video (no looping)
  songFilters.push(`apad=whole_dur=${input.videoDurationSec.toFixed(3)}`);

  let filterComplex: string;
  if (!input.hasVideoAudio) {
    // Source video has no audio track: mix the song alone normalized to -14 LUFS
    filterComplex = `[1:a]${songFilters.join(',')},loudnorm=I=-14:TP=-1.5:LRA=11[aout]`;
  } else if (input.ducking) {
    filterComplex = [
      `[1:a]${songFilters.join(',')}[song]`,
      `[0:a]volume=${voiceGain},aresample=48000,asplit=2[voice][sc]`,
      `[song][sc]sidechaincompress=threshold=0.04:ratio=6:attack=25:release=250[ducked]`,
      `[voice][ducked]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`,
    ].join(';');
  } else {
    filterComplex = [
      `[1:a]${songFilters.join(',')}[song]`,
      `[0:a]volume=${voiceGain},aresample=48000[voice]`,
      `[voice][song]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`,
    ].join(';');
  }

  return [
    '-y',
    '-i',
    input.videoPath,
    '-ss',
    startSec.toFixed(3),
    '-t',
    clipDuration.toFixed(3),
    '-i',
    input.audioPath,
    '-filter_complex',
    filterComplex,
    '-map',
    '0:v:0',
    '-map',
    '[aout]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    '-shortest',
    input.outputPath,
  ];
}

export async function mixVideoWithMusic(params: {
  targetId: string;
  videoStorageKey: string;
  audioStorageKey: string;
  startSec: number;
  endSec?: number | null;
  songVolume: number;
  videoVolume: number;
  fadeInSec: number;
  fadeOutSec: number;
  ducking: boolean;
  fallbackDurationSec: number;
}): Promise<string> {
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'autopost-mix-'));
  const videoExt = path.extname(params.videoStorageKey) || '.mp4';
  const audioExt = path.extname(params.audioStorageKey) || '.mp3';

  const localVideo = path.join(tempDir, `source${videoExt}`);
  const localAudio = path.join(tempDir, `track${audioExt}`);
  const localOut = path.join(tempDir, `variant.mp4`);

  try {
    await downloadObjectToFile(params.videoStorageKey, localVideo);
    await downloadObjectToFile(params.audioStorageKey, localAudio);

    let probe: VideoProbeInfo;
    try {
      probe = await probeVideoStreamInfo(localVideo);
    } catch (err) {
      // If ffprobe isn't installed, let ffmpeg check below fail clearly or propagate ffprobe missing
      if (err instanceof Error && err.message.includes('ffprobe not found')) {
        throw new Error(
          'ffmpeg/ffprobe not found (set FFMPEG_PATH and FFPROBE_PATH in .env or install ffmpeg on PATH)'
        );
      }
      probe = { hasAudio: true, durationSec: params.fallbackDurationSec };
    }

    const args = buildFfmpegMixArgs({
      videoPath: localVideo,
      audioPath: localAudio,
      outputPath: localOut,
      hasVideoAudio: probe.hasAudio,
      videoDurationSec: probe.durationSec || params.fallbackDurationSec,
      startSec: params.startSec,
      endSec: params.endSec,
      songVolume: params.songVolume,
      videoVolume: params.videoVolume,
      fadeInSec: params.fadeInSec,
      fadeOutSec: params.fadeOutSec,
      ducking: params.ducking,
    });

    await runProcess(getFfmpegPath(), args, 'ffmpeg');

    const variantKey = `variants/${params.targetId}.mp4`;
    await uploadObjectFromFile(variantKey, localOut, 'video/mp4');
    return variantKey;
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
