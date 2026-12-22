import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

export const PUBLISH_QUEUE_NAME = 'publish';
export const PUBLISH_MAX_ATTEMPTS = 3;
export const PUBLISH_BACKOFF_MS = 5000;

export interface PublishQueueLike {
  getJob: (
    jobId: string
  ) => Promise<{
    id?: string;
    getState?: () => Promise<string>;
    remove: () => Promise<void>;
  } | null | undefined>;
  add: (
    name: string,
    data: { targetId: string },
    opts: {
      jobId: string;
      delay: number;
      attempts: number;
      backoff: { type: 'exponential'; delay: number };
      removeOnComplete: boolean;
      removeOnFail: boolean;
    }
  ) => Promise<unknown>;
}

const globalForQueue = globalThis as unknown as {
  publishQueue?: Queue;
  publishRedis?: Redis;
};

export function publishJobId(targetId: string): string {
  return `publish-${targetId}`;
}

function getPublishQueue(): Queue {
  if (!globalForQueue.publishQueue) {
    const redisUrl = process.env.REDIS_URL?.trim() || 'redis://localhost:6379';
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    globalForQueue.publishRedis = connection;
    globalForQueue.publishQueue = new Queue(PUBLISH_QUEUE_NAME, { connection });
  }
  return globalForQueue.publishQueue;
}

export async function schedulePublishTarget(
  targetId: string,
  scheduledAt: Date,
  queue: PublishQueueLike = getPublishQueue()
): Promise<{ jobId: string; delayMs: number }> {
  const jobId = publishJobId(targetId);
  const existing = await queue.getJob(jobId);
  if (existing) {
    const state = existing.getState ? await existing.getState() : 'unknown';
    if (state !== 'active') {
      await existing.remove();
    }
  }

  const delayMs = Math.max(0, scheduledAt.getTime() - Date.now());
  await queue.add(
    'publish-target',
    { targetId },
    {
      jobId,
      delay: delayMs,
      attempts: PUBLISH_MAX_ATTEMPTS,
      backoff: { type: 'exponential', delay: PUBLISH_BACKOFF_MS },
      removeOnComplete: true,
      removeOnFail: false,
    }
  );

  return { jobId, delayMs };
}

export async function removePublishTargetJob(
  targetId: string,
  queue: PublishQueueLike = getPublishQueue()
): Promise<boolean> {
  const jobId = publishJobId(targetId);
  const existing = await queue.getJob(jobId);
  if (!existing) return false;
  const state = existing.getState ? await existing.getState() : 'unknown';
  if (state !== 'active') {
    await existing.remove();
    return true;
  }
  return false;
}

export async function enqueuePublishTarget(targetId: string): Promise<void> {
  await schedulePublishTarget(targetId, new Date());
}
