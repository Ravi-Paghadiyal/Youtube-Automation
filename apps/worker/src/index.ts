import { config as loadEnv } from 'dotenv';
// The single .env file lives at the repo root (apps/worker/src -> ../../../.env).
loadEnv({ path: new URL('../../../.env', import.meta.url) });
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { logger } from './logger.js';
import { runTokenRefreshCycle } from './token-refresh.js';

export const TOKEN_QUEUE_NAME = 'token-health';

async function startWorker() {
  const redisUrl = process.env.REDIS_URL?.trim() || 'redis://localhost:6379';
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

  const tokenQueue = new Queue(TOKEN_QUEUE_NAME, { connection });

  const worker = new Worker(
    TOKEN_QUEUE_NAME,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, 'Running token refresh job');
      return runTokenRefreshCycle();
    },
    { connection }
  );

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, err: err.message },
      'Token refresh job failed'
    );
  });

  // Schedule repeatable check every 6 hours + trigger one immediate check on startup
  await tokenQueue.upsertJobScheduler(
    'token-health-schedule',
    { pattern: '0 */6 * * *' },
    { name: 'refresh-all-accounts' }
  );
  await tokenQueue.add('refresh-on-startup', {}, { removeOnComplete: 10, removeOnFail: 20 });

  logger.info('AutoPost worker listening for token health jobs');

  const shutdown = async () => {
    await worker.close();
    await tokenQueue.close();
    await connection.quit();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startWorker().catch((err) => {
  logger.error({ err: err instanceof Error ? err.message : String(err) }, 'Worker startup failed');
  process.exit(1);
});
