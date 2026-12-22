import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

export const PUBLISH_QUEUE_NAME = 'publish';

const globalForQueue = globalThis as unknown as {
  publishQueue?: Queue;
  publishRedis?: Redis;
};

function getPublishQueue(): Queue {
  if (!globalForQueue.publishQueue) {
    const redisUrl = process.env.REDIS_URL?.trim() || 'redis://localhost:6379';
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    globalForQueue.publishRedis = connection;
    globalForQueue.publishQueue = new Queue(PUBLISH_QUEUE_NAME, { connection });
  }
  return globalForQueue.publishQueue;
}

export async function enqueuePublishTarget(targetId: string): Promise<void> {
  const queue = getPublishQueue();
  await queue.add(
    'publish-target',
    { targetId },
    {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 50,
      removeOnFail: 100,
    }
  );
}
