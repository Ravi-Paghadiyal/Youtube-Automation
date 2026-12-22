import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

interface CliOptions {
  filePath?: string;
  videoUrl?: string;
  caption: string;
  shareToFeed: boolean;
  help: boolean;
}

interface QuotaResponse {
  data?: Array<{
    config?: {
      quota_total?: number;
      quota_duration?: number;
    };
    quota_usage?: number;
  }>;
}

interface ContainerCreateResponse {
  id?: string;
  uri?: string;
}

interface ContainerStatusResponse {
  id?: string;
  status_code?: 'EXPIRED' | 'ERROR' | 'FINISHED' | 'IN_PROGRESS' | 'PUBLISHED' | string;
  status?: string;
}

interface PublishResponse {
  id?: string;
}

interface MediaDetailsResponse {
  id?: string;
  permalink?: string;
}

function printUsage(): void {
  console.log(`Usage:
  npx tsx scripts/spike/instagram-reel.ts --file "<path-to-reel.mp4>" [--caption "My caption"] [--share-to-feed true|false]
  npx tsx scripts/spike/instagram-reel.ts --url "https://example.com/reel.mp4" [--caption "My caption"]

Options:
  --file <path>           Local MP4/MOV file uploaded via Meta resumable upload (falls back to SPIKE_VIDEO_PATH)
  --url <https-url>       Public HTTPS video URL (falls back to SPIKE_VIDEO_URL)
  --caption <text>        Reel caption, max 2200 chars (default: "AutoPost Phase 0 Spike Reel")
  --share-to-feed <bool>  Also share Reel to main profile grid (default: true)
  --help                  Show this help message`);
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    filePath: process.env.SPIKE_VIDEO_PATH?.trim() || undefined,
    videoUrl: process.env.SPIKE_VIDEO_URL?.trim() || undefined,
    caption: 'AutoPost Phase 0 Spike Reel',
    shareToFeed: true,
    help: false,
  };

  let explicitSource = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      return options;
    }
    if (arg === '--file' || arg === '-f') {
      options.filePath = argv[++i];
      if (!explicitSource) {
        options.videoUrl = undefined;
      }
      explicitSource = true;
    } else if (arg === '--url' || arg === '-u') {
      options.videoUrl = argv[++i];
      if (!explicitSource) {
        options.filePath = undefined;
      }
      explicitSource = true;
    } else if (arg === '--caption' || arg === '-c') {
      options.caption = argv[++i] ?? options.caption;
    } else if (arg === '--share-to-feed') {
      const val = (argv[++i] ?? '').toLowerCase();
      if (val !== 'true' && val !== 'false') {
        throw new Error(`Invalid --share-to-feed value "${val}". Expected true or false.`);
      }
      options.shareToFeed = val === 'true';
    } else if (!arg.startsWith('-') && !explicitSource) {
      options.filePath = arg;
      options.videoUrl = undefined;
      explicitSource = true;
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

async function graphRequest<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { ...init, headers });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!response.ok) {
    const detail = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
    throw new Error(`Graph API ${response.status} ${response.statusText}: ${detail}`);
  }

  return parsed as T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  if (options.filePath && options.videoUrl) {
    throw new Error('Specify either --file or --url, not both.');
  }
  if (!options.filePath && !options.videoUrl) {
    printUsage();
    throw new Error(
      'No video source specified. Pass --file "<path>" or --url "<https-url>", or set SPIKE_VIDEO_PATH / SPIKE_VIDEO_URL in .env.'
    );
  }

  const igUserId = getRequiredEnv('IG_USER_ID');
  if (!/^\d+$/.test(igUserId)) {
    throw new Error('IG_USER_ID must be a numeric Instagram Business/Creator user ID.');
  }

  const accessToken = getRequiredEnv('IG_ACCESS_TOKEN');
  const graphVersion = process.env.IG_GRAPH_VERSION?.trim() || 'v27.0';
  if (!/^v\d+\.\d+$/.test(graphVersion)) {
    throw new Error(`Invalid IG_GRAPH_VERSION "${graphVersion}". Expected format like v27.0.`);
  }

  const baseUrl = `https://graph.facebook.com/${graphVersion}`;
  const caption = options.caption.trim().slice(0, 2200);

  // 1. Check 24h publishing quota before creating a container
  const quotaResp = await graphRequest<QuotaResponse>(
    `${baseUrl}/${igUserId}/content_publishing_limit?fields=config,quota_usage`,
    accessToken
  );
  const quotaEntry = quotaResp.data?.[0];
  const quotaUsed = quotaEntry?.quota_usage ?? 0;
  const quotaTotal = quotaEntry?.config?.quota_total;
  if (typeof quotaTotal === 'number') {
    console.log(`Instagram 24h publishing quota: ${quotaUsed}/${quotaTotal} used.`);
    if (quotaUsed >= quotaTotal) {
      throw new Error(`Instagram daily publishing limit reached (${quotaUsed}/${quotaTotal}).`);
    }
  }

  // 2. Create Reels container
  let container: ContainerCreateResponse;
  if (options.filePath) {
    const resolvedPath = path.resolve(options.filePath);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Video file not found: ${resolvedPath}`);
    }
    const stats = fs.statSync(resolvedPath);
    if (!stats.isFile() || stats.size === 0) {
      throw new Error(`Path is not a non-empty file: ${resolvedPath}`);
    }

    const fileSizeMb = (stats.size / (1024 * 1024)).toFixed(2);
    console.log(
      `Creating resumable Reels container for "${path.basename(resolvedPath)}" (${fileSizeMb} MB)...`
    );

    container = await graphRequest<ContainerCreateResponse>(`${baseUrl}/${igUserId}/media`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        media_type: 'REELS',
        upload_type: 'resumable',
        caption,
        share_to_feed: options.shareToFeed,
      }),
    });

    if (!container.id || !container.uri) {
      throw new Error(`Unexpected resumable container response: ${JSON.stringify(container)}`);
    }

    // Validate upload URI host before sending bearer/OAuth credentials
    const uploadUrl = new URL(container.uri);
    if (uploadUrl.protocol !== 'https:' || uploadUrl.hostname !== 'rupload.facebook.com') {
      throw new Error(`Unexpected upload URI host: ${uploadUrl.hostname}`);
    }

    console.log(`Container created (${container.id}). Uploading binary to Meta rupload...`);
    const fileBlob = await fs.openAsBlob(resolvedPath, { type: 'video/mp4' });
    const uploadResp = await fetch(uploadUrl.toString(), {
      method: 'POST',
      headers: {
        Authorization: `OAuth ${accessToken}`,
        offset: '0',
        file_size: String(stats.size),
        'Content-Type': 'video/mp4',
      },
      body: fileBlob,
    });

    const uploadText = await uploadResp.text();
    if (!uploadResp.ok) {
      throw new Error(`Resumable upload failed (${uploadResp.status}): ${uploadText}`);
    }
    console.log('Video binary uploaded. Waiting for Meta processing...');
  } else {
    const parsedUrl = new URL(options.videoUrl!);
    if (parsedUrl.protocol !== 'https:') {
      throw new Error('Instagram video_url must use HTTPS.');
    }

    console.log('Creating Reels container from public video_url...');
    container = await graphRequest<ContainerCreateResponse>(`${baseUrl}/${igUserId}/media`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        media_type: 'REELS',
        video_url: parsedUrl.toString(),
        caption,
        share_to_feed: options.shareToFeed,
      }),
    });

    if (!container.id) {
      throw new Error(`Unexpected container response: ${JSON.stringify(container)}`);
    }
    console.log(`Container created (${container.id}). Waiting for Meta processing...`);
  }

  const containerId = container.id;

  // 3. Poll container status until FINISHED
  const maxAttempts = 60;
  const pollIntervalMs = 5000;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const statusResp = await graphRequest<ContainerStatusResponse>(
      `${baseUrl}/${containerId}?fields=status_code,status`,
      accessToken
    );

    const statusCode = statusResp.status_code ?? 'UNKNOWN';
    console.log(`Container ${containerId} status [${attempt}/${maxAttempts}]: ${statusCode}`);

    if (statusCode === 'FINISHED') {
      break;
    }
    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      throw new Error(
        `Container processing failed (${statusCode}): ${statusResp.status ?? 'No additional detail'}`
      );
    }
    if (attempt === maxAttempts) {
      throw new Error(`Timed out waiting for container ${containerId} to finish processing.`);
    }

    await sleep(pollIntervalMs);
  }

  // 4. Publish container
  console.log(`Publishing container ${containerId}...`);
  const publishResp = await graphRequest<PublishResponse>(
    `${baseUrl}/${igUserId}/media_publish`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ creation_id: containerId }),
    }
  );

  if (!publishResp.id) {
    throw new Error('Instagram media_publish succeeded without returning a media id.');
  }

  // 5. Fetch permalink for confirmation
  const details = await graphRequest<MediaDetailsResponse>(
    `${baseUrl}/${publishResp.id}?fields=id,permalink`,
    accessToken
  );

  console.log('Instagram Reel published!');
  console.log(`Media ID:  ${publishResp.id}`);
  if (details.permalink) {
    console.log(`Permalink: ${details.permalink}`);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Instagram Reel publish failed: ${message}`);
  process.exit(1);
});
