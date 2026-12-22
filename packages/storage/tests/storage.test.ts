import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertSafeStorageKey,
  createPresignedUploadUrl,
  deleteStoredObject,
  getObjectBlob,
  getObjectStat,
  saveLocalFileFromBuffer,
} from '../src/index.js';

describe('@autopost/storage', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    delete process.env.STORAGE_DRIVER;
    delete process.env.LOCAL_UPLOAD_DIR;
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects path traversal storage keys', () => {
    expect(() => assertSafeStorageKey('../secret.txt')).toThrow();
    expect(() => assertSafeStorageKey('uploads/../../etc/passwd')).toThrow();
    expect(assertSafeStorageKey('/uploads/reel-1.mp4')).toBe('uploads/reel-1.mp4');
  });

  it('writes, reads, stats, and deletes files in local storage driver', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'autopost-storage-'));
    tempDirs.push(dir);
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_UPLOAD_DIR = dir;

    const payload = Buffer.from('fake-mp4-binary-payload');
    const size = await saveLocalFileFromBuffer('uploads/test-reel.mp4', payload);
    expect(size).toBe(payload.byteLength);

    const stat = await getObjectStat('uploads/test-reel.mp4');
    expect(stat.sizeBytes).toBe(payload.byteLength);

    const { blob, sizeBytes } = await getObjectBlob('uploads/test-reel.mp4');
    expect(sizeBytes).toBe(payload.byteLength);
    expect(await blob.text()).toBe('fake-mp4-binary-payload');

    await deleteStoredObject('uploads/test-reel.mp4');
    await expect(getObjectStat('uploads/test-reel.mp4')).rejects.toThrow();
  });

  it('generates an R2 presigned PUT URL when R2 credentials are configured', async () => {
    process.env.R2_ACCOUNT_ID = 'acc123';
    process.env.R2_ACCESS_KEY_ID = 'key123';
    process.env.R2_SECRET_ACCESS_KEY = 'secret123';
    process.env.R2_BUCKET = 'autopost-media';

    const url = await createPresignedUploadUrl({
      storageKey: 'uploads/sample.mp4',
      contentType: 'video/mp4',
    });
    expect(url).toContain('acc123.r2.cloudflarestorage.com');
    expect(url).toContain('uploads/sample.mp4');
    expect(url).toContain('X-Amz-Signature=');
  });
});
