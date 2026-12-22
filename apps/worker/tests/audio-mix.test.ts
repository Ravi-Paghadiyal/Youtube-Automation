import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildFfmpegMixArgs, mixVideoWithMusic } from '../src/audio-mix.js';

describe('Phase 7 ffmpeg mixer', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    delete process.env.FFMPEG_PATH;
    delete process.env.FFPROBE_PATH;
    delete process.env.STORAGE_DRIVER;
    delete process.env.LOCAL_UPLOAD_DIR;
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('builds ffmpeg args with -ss/-t, fade-out at song end, sidechain ducking, and -14 LUFS loudnorm', () => {
    const args = buildFfmpegMixArgs({
      videoPath: 'in.mp4',
      audioPath: 'song.mp3',
      outputPath: 'out.mp4',
      hasVideoAudio: true,
      videoDurationSec: 45,
      startSec: 10,
      endSec: 25, // 15s clip (shorter than 45s video)
      songVolume: 35,
      videoVolume: 100,
      fadeInSec: 1,
      fadeOutSec: 2,
      ducking: true,
    });

    expect(args).toContain('-ss');
    expect(args).toContain('10.000');
    expect(args).toContain('-t');
    expect(args).toContain('15.000');
    expect(args).toContain('copy'); // -c:v copy

    const filterIdx = args.indexOf('-filter_complex');
    const filter = args[filterIdx + 1];
    expect(filter).toContain('afade=t=in:st=0:d=1.000');
    expect(filter).toContain('afade=t=out:st=13.000:d=2.000');
    expect(filter).toContain('apad=whole_dur=45.000');
    expect(filter).toContain('sidechaincompress');
    expect(filter).toContain('amix=inputs=2:duration=first');
    expect(filter).toContain('loudnorm=I=-14:TP=-1.5:LRA=11');
  });

  it('mixes song alone without amix/sidechain when source video has no audio track', () => {
    const args = buildFfmpegMixArgs({
      videoPath: 'silent.mp4',
      audioPath: 'song.mp3',
      outputPath: 'out.mp4',
      hasVideoAudio: false,
      videoDurationSec: 30,
      startSec: 5,
      endSec: 25,
      songVolume: 80,
      videoVolume: 100,
      fadeInSec: 1,
      fadeOutSec: 1.5,
      ducking: true,
    });

    const filter = args[args.indexOf('-filter_complex') + 1];
    expect(filter).toContain('[1:a]');
    expect(filter).toContain('loudnorm=I=-14:TP=-1.5:LRA=11');
    expect(filter).not.toContain('sidechaincompress');
    expect(filter).not.toContain('amix');
  });

  it('fails cleanly with a clear ffmpeg not found error when binary is missing', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'autopost-mix-test-'));
    tempDirs.push(dir);
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_UPLOAD_DIR = dir;
    process.env.FFMPEG_PATH = path.join(dir, 'nonexistent-ffmpeg.exe');
    process.env.FFPROBE_PATH = path.join(dir, 'nonexistent-ffprobe.exe');

    await fs.mkdir(path.join(dir, 'uploads'), { recursive: true });
    await fs.mkdir(path.join(dir, 'music'), { recursive: true });
    await fs.writeFile(path.join(dir, 'uploads', 'vid.mp4'), 'video');
    await fs.writeFile(path.join(dir, 'music', 'song.mp3'), 'audio');

    await expect(
      mixVideoWithMusic({
        targetId: 'tgt-missing-ffmpeg',
        videoStorageKey: 'uploads/vid.mp4',
        audioStorageKey: 'music/song.mp3',
        startSec: 0,
        endSec: 10,
        songVolume: 35,
        videoVolume: 100,
        fadeInSec: 1,
        fadeOutSec: 1,
        ducking: true,
        fallbackDurationSec: 10,
      })
    ).rejects.toThrow(/not found/i);
  });
});
