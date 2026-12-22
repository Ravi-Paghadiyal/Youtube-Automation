import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type StorageDriver = 'local' | 'r2';

export function getStorageDriver(): StorageDriver {
  const raw = (process.env.STORAGE_DRIVER ?? 'local').trim().toLowerCase();
  if (raw === 'r2') return 'r2';
  return 'local';
}

export function findRepoRoot(startDir = process.cwd()): string {
  let current = path.resolve(startDir);
  for (let i = 0; i < 6; i += 1) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
          workspaces?: unknown;
        };
        if (pkg.workspaces) {
          return current;
        }
      } catch {
        // ignore malformed package.json while walking up
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir);
}

export function resolveLocalUploadDir(): string {
  const configured = process.env.LOCAL_UPLOAD_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.join(findRepoRoot(), 'uploads');
}

export function assertSafeStorageKey(key: string): string {
  const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !normalized ||
    normalized.includes('..') ||
    normalized.includes('\0') ||
    path.isAbsolute(normalized)
  ) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return normalized;
}

export function getLocalFilePath(storageKey: string): string {
  const safeKey = assertSafeStorageKey(storageKey);
  const baseDir = resolveLocalUploadDir();
  const fullPath = path.resolve(baseDir, safeKey);
  if (!fullPath.startsWith(`${baseDir}${path.sep}`) && fullPath !== baseDir) {
    throw new Error('Storage key escapes local upload directory');
  }
  return fullPath;
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
}

export function getR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? '';
  const bucket = process.env.R2_BUCKET?.trim() ?? '';
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  if (!accessKeyId || !secretAccessKey || !bucket || !endpoint) {
    throw new Error(
      'R2 storage requires R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET'
    );
  }

  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint };
}

export function createR2Client(cfg = getR2Config()): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

export async function createPresignedUploadUrl(params: {
  storageKey: string;
  contentType: string;
  expiresInSec?: number;
}): Promise<string> {
  const safeKey = assertSafeStorageKey(params.storageKey);
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  const command = new PutObjectCommand({
    Bucket: cfg.bucket,
    Key: safeKey,
    ContentType: params.contentType,
  });
  return getSignedUrl(client, command, {
    expiresIn: params.expiresInSec ?? 900,
  });
}

export async function createPresignedReadUrl(params: {
  storageKey: string;
  expiresInSec?: number;
}): Promise<string> {
  const safeKey = assertSafeStorageKey(params.storageKey);
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  const command = new GetObjectCommand({
    Bucket: cfg.bucket,
    Key: safeKey,
  });
  return getSignedUrl(client, command, {
    expiresIn: params.expiresInSec ?? 3600,
  });
}

export async function saveLocalFileFromStream(
  storageKey: string,
  stream: Readable
): Promise<number> {
  const filePath = getLocalFilePath(storageKey);
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(filePath);
    stream.on('error', reject);
    out.on('error', reject);
    out.on('finish', () => resolve());
    stream.pipe(out);
  });
  const stat = await fsp.stat(filePath);
  return stat.size;
}

export async function saveLocalFileFromBuffer(
  storageKey: string,
  data: Buffer
): Promise<number> {
  const filePath = getLocalFilePath(storageKey);
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, data);
  return data.byteLength;
}

export async function getObjectStat(
  storageKey: string
): Promise<{ sizeBytes: number }> {
  const safeKey = assertSafeStorageKey(storageKey);
  if (getStorageDriver() === 'local') {
    const stat = await fsp.stat(getLocalFilePath(safeKey));
    return { sizeBytes: stat.size };
  }
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  const head = await client.send(
    new HeadObjectCommand({ Bucket: cfg.bucket, Key: safeKey })
  );
  return { sizeBytes: Number(head.ContentLength ?? 0) };
}

export async function getObjectReadStream(
  storageKey: string
): Promise<Readable> {
  const safeKey = assertSafeStorageKey(storageKey);
  if (getStorageDriver() === 'local') {
    return fs.createReadStream(getLocalFilePath(safeKey));
  }
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  const resp = await client.send(
    new GetObjectCommand({ Bucket: cfg.bucket, Key: safeKey })
  );
  if (!resp.Body) {
    throw new Error(`Empty R2 object body for ${safeKey}`);
  }
  return resp.Body as Readable;
}

export async function getObjectBlob(
  storageKey: string,
  mimeType = 'video/mp4'
): Promise<{ sizeBytes: number; blob: Blob }> {
  const safeKey = assertSafeStorageKey(storageKey);
  if (getStorageDriver() === 'local') {
    const filePath = getLocalFilePath(safeKey);
    const stat = await fsp.stat(filePath);
    const blob = await fs.openAsBlob(filePath, { type: mimeType });
    return { sizeBytes: stat.size, blob };
  }
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  const resp = await client.send(
    new GetObjectCommand({ Bucket: cfg.bucket, Key: safeKey })
  );
  if (!resp.Body) {
    throw new Error(`Empty R2 object body for ${safeKey}`);
  }
  const bytes = await resp.Body.transformToByteArray();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return {
    sizeBytes: copy.byteLength,
    blob: new Blob([copy.buffer], { type: mimeType }),
  };
}

export function getLocalByteRangeStream(
  storageKey: string,
  start: number,
  end: number
): Readable {
  const filePath = getLocalFilePath(storageKey);
  return fs.createReadStream(filePath, { start, end });
}

export async function deleteStoredObject(storageKey: string): Promise<void> {
  const safeKey = assertSafeStorageKey(storageKey);
  if (getStorageDriver() === 'local') {
    const filePath = getLocalFilePath(safeKey);
    await fsp.rm(filePath, { force: true });
    return;
  }
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  await client.send(
    new DeleteObjectCommand({ Bucket: cfg.bucket, Key: safeKey })
  );
}

export async function downloadObjectToFile(
  storageKey: string,
  destPath: string
): Promise<void> {
  const safeKey = assertSafeStorageKey(storageKey);
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  if (getStorageDriver() === 'local') {
    await fsp.copyFile(getLocalFilePath(safeKey), destPath);
    return;
  }
  const stream = await getObjectReadStream(safeKey);
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    stream.on('error', reject);
    out.on('error', reject);
    out.on('finish', () => resolve());
    stream.pipe(out);
  });
}

export async function uploadObjectFromFile(
  storageKey: string,
  srcPath: string,
  contentType = 'video/mp4'
): Promise<number> {
  const safeKey = assertSafeStorageKey(storageKey);
  const stat = await fsp.stat(srcPath);
  if (getStorageDriver() === 'local') {
    const destPath = getLocalFilePath(safeKey);
    await fsp.mkdir(path.dirname(destPath), { recursive: true });
    await fsp.copyFile(srcPath, destPath);
    return stat.size;
  }
  const cfg = getR2Config();
  const client = createR2Client(cfg);
  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: safeKey,
      Body: fs.createReadStream(srcPath),
      ContentType: contentType,
      ContentLength: stat.size,
    })
  );
  return stat.size;
}
