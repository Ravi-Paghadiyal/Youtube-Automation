import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

export const PUBLISH_QUEUE_NAME = 'publish';
export const METRICS_QUEUE_NAME = 'metrics';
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
  metricsQueue?: Queue;
};

export function publishJobId(targetId: string): string {
  return `publish-${targetId}`;
}

function getRedisConnection(): Redis {
  if (!globalForQueue.publishRedis) {
    const redisUrl = process.env.REDIS_URL?.trim() || 'redis://localhost:6379';
    globalForQueue.publishRedis = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
    });
  }
  return globalForQueue.publishRedis;
}

function getPublishQueue(): Queue {
  if (!globalForQueue.publishQueue) {
    globalForQueue.publishQueue = new Queue(PUBLISH_QUEUE_NAME, {
      connection: getRedisConnection(),
    });
  }
  return globalForQueue.publishQueue;
}

function getMetricsQueue(): Queue {
  if (!globalForQueue.metricsQueue) {
    globalForQueue.metricsQueue = new Queue(METRICS_QUEUE_NAME, {
      connection: getRedisConnection(),
    });
  }
  return globalForQueue.metricsQueue;
}

export async function enqueueMetricsSync(): Promise<void> {
  const queue = getMetricsQueue();
  const jobId = `metrics-manual-${Date.now()}`;
  await queue.add(
    'sync-metrics',
    { triggeredAt: new Date().toISOString() },
    {
      jobId,
      removeOnComplete: true,
      removeOnFail: 20,
    }
  );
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
