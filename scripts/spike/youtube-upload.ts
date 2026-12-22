import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';

interface CliOptions {
  filePath?: string;
  title: string;
  description: string;
  help: boolean;
}

function printUsage(): void {
  console.log(`Usage:
  npx tsx scripts/spike/youtube-upload.ts --file "<path-to-video.mp4>" [--title "My Title"] [--description "My description"]

Options:
  --file <path>         Path to local video file (falls back to SPIKE_VIDEO_PATH in .env)
  --title <text>        Video title, max 100 chars (default: "AutoPost Phase 0 Spike")
  --description <text>  Video description
  --help                Show this help message`);
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    filePath: process.env.SPIKE_VIDEO_PATH?.trim() || undefined,
    title: 'AutoPost Phase 0 Spike',
    description: 'Private upload test from AutoPost Phase 0 spike.',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      return options;
    }
    if (arg === '--file' || arg === '-f') {
      options.filePath = argv[++i];
    } else if (arg === '--title' || arg === '-t') {
      options.title = argv[++i] ?? options.title;
    } else if (arg === '--description' || arg === '-d') {
      options.description = argv[++i] ?? options.description;
    } else if (!arg.startsWith('-') && !options.filePath) {
      options.filePath = arg;
    } else {
      throw new Error(`Unknown or unexpected argument: ${arg}`);
    }
  }

  return options;
}

function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function formatSafeError(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const maybeResp = (err as { response?: { status?: number; data?: unknown } }).response;
    if (maybeResp?.data) {
      return `HTTP ${maybeResp.status ?? 'error'}: ${JSON.stringify(maybeResp.data)}`;
    }
    const maybeMessage = (err as { message?: string }).message;
    if (maybeMessage) {
      return maybeMessage;
    }
  }
  return String(err);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  if (!options.filePath) {
    printUsage();
    throw new Error('No video file specified. Pass --file "<path>" or set SPIKE_VIDEO_PATH in .env.');
  }

  const resolvedPath = path.resolve(options.filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Video file not found: ${resolvedPath}`);
  }
  const stats = fs.statSync(resolvedPath);
  if (!stats.isFile() || stats.size === 0) {
    throw new Error(`Path is not a non-empty file: ${resolvedPath}`);
  }

  const clientId = getRequiredEnv('YT_CLIENT_ID');
  const clientSecret = getRequiredEnv('YT_CLIENT_SECRET');
  const refreshToken = getRequiredEnv('YT_REFRESH_TOKEN');
  const redirectUri = process.env.YT_REDIRECT_URI?.trim() || 'https://developers.google.com/oauthplayground';

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });

  const title = options.title.trim().slice(0, 100);
  const fileSizeMb = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(`Uploading "${path.basename(resolvedPath)}" (${fileSizeMb} MB) to YouTube as private...`);

  let lastLoggedPercent = -1;
  const response = await youtube.videos.insert(
    {
      part: ['snippet', 'status'],
      requestBody: {
        snippet: {
          title,
          description: options.description,
          categoryId: '22',
        },
        status: {
          privacyStatus: 'private',
          selfDeclaredMadeForKids: false,
        },
      },
      media: {
        body: fs.createReadStream(resolvedPath),
      },
    },
    {
      onUploadProgress: (evt) => {
        if (!stats.size) return;
        const percent = Math.floor((evt.bytesRead / stats.size) * 100);
        if (percent >= lastLoggedPercent + 20 || percent === 100) {
          lastLoggedPercent = percent;
          console.log(`Upload progress: ${percent}%`);
        }
      },
    }
  );

  const videoId = response.data.id;
  if (!videoId) {
    throw new Error('YouTube API succeeded without returning a video id.');
  }

  console.log('YouTube private upload succeeded!');
  console.log(`Video ID: ${videoId}`);
  console.log(`Privacy:  ${response.data.status?.privacyStatus ?? 'private'}`);
  console.log(`URL:      https://youtu.be/${videoId}`);
}

main().catch((err) => {
  console.error(`YouTube upload failed: ${formatSafeError(err)}`);
  process.exit(1);
});
