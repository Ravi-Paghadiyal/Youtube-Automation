import { config as loadEnv } from 'dotenv';
// The single .env file lives at the repo root (apps/worker/src -> ../../../.env).
loadEnv({ path: new URL('../../../.env', import.meta.url) });
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { runAnalyticsSyncCycle } from './analytics.js';
import { logger } from './logger.js';
import { publishTargetById } from './publish.js';
import { PUBLISH_MAX_ATTEMPTS, recoverScheduledTargets } from './recovery.js';
import { runTokenRefreshCycle } from './token-refresh.js';

export const TOKEN_QUEUE_NAME = 'token-health';
export const PUBLISH_QUEUE_NAME = 'publish';
export const METRICS_QUEUE_NAME = 'metrics';

async function startWorker() {
  const redisUrl = process.env.REDIS_URL?.trim() || 'redis://localhost:6379';
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

  const tokenQueue = new Queue(TOKEN_QUEUE_NAME, { connection });
  const publishQueue = new Queue(PUBLISH_QUEUE_NAME, { connection });
  const metricsQueue = new Queue(METRICS_QUEUE_NAME, { connection });

  const tokenWorker = new Worker(
    TOKEN_QUEUE_NAME,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, 'Running token refresh job');
      return runTokenRefreshCycle();
    },
    { connection }
  );

  const publishWorker = new Worker<{ targetId: string }>(
    PUBLISH_QUEUE_NAME,
    async (job) => {
      const attemptNumber = job.attemptsMade + 1;
      const maxAttempts = job.opts.attempts ?? PUBLISH_MAX_ATTEMPTS;
      logger.info(
        { jobId: job.id, targetId: job.data.targetId, attemptNumber, maxAttempts },
        'Processing publish target'
      );
      await publishTargetById(job.data.targetId, {
        attemptNumber,
        maxAttempts,
      });
    },
    { connection, concurrency: 2 }
  );

  const metricsWorker = new Worker(
    METRICS_QUEUE_NAME,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, 'Running analytics sync job');
      return runAnalyticsSyncCycle();
    },
    { connection }
  );

  tokenWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'Token refresh job failed');
  });

  publishWorker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, targetId: job?.data?.targetId, err: err.message },
      'Publish job failed'
    );
  });

  metricsWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'Analytics sync job failed');
  });

  // Re-queue any scheduled/missed targets after worker downtime
  await recoverScheduledTargets({ publishQueue });

  // Schedule repeatable token check every 6 hours + one startup check
  await tokenQueue.upsertJobScheduler(
    'token-health-schedule',
    { pattern: '0 */6 * * *' },
    { name: 'refresh-all-accounts' }
  );
  await tokenQueue.add('refresh-on-startup', {}, { removeOnComplete: 10, removeOnFail: 20 });

  // Schedule repeatable metrics sync every 6 hours + one startup check
  await metricsQueue.upsertJobScheduler(
    'metrics-sync-schedule',
    { pattern: '0 */6 * * *' },
    { name: 'sync-all-metrics' }
  );
  await metricsQueue.add('sync-on-startup', {}, { removeOnComplete: 10, removeOnFail: 20 });

  logger.info('AutoPost worker listening on token-health, publish, and metrics queues');

  const shutdown = async () => {
    await metricsWorker.close();
    await publishWorker.close();
    await tokenWorker.close();
    await metricsQueue.close();
    await publishQueue.close();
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
