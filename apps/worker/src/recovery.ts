import { prisma } from '@autopost/db';
import { sendFailureAlert, type FailureAlertPayload } from './alerts.js';
import { logger } from './logger.js';

export const PUBLISH_MAX_ATTEMPTS = 3;
export const PUBLISH_BACKOFF_MS = 5000;

export interface RecoveryQueueLike {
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

export async function recoverScheduledTargets(params: {
  publishQueue: RecoveryQueueLike;
  now?: Date;
  sendAlert?: (payload: FailureAlertPayload) => Promise<void>;
}): Promise<{
  requeuedFuture: number;
  requeuedLate: number;
  markedMissed: number;
}> {
  const now = params.now ?? new Date();
  const alertFn = params.sendAlert ?? sendFailureAlert;

  const setting = await prisma.appSetting.findUnique({ where: { id: 'default' } });
  const missedJobPolicy =
    setting?.missedJobPolicy === 'mark_failed' ? 'mark_failed' : 'run_late';
  const missedGraceMinutes =
    typeof setting?.missedGraceMinutes === 'number' && setting.missedGraceMinutes > 0
      ? setting.missedGraceMinutes
      : 120;

  const pendingTargets = await prisma.postTarget.findMany({
    where: {
      status: { in: ['scheduled', 'uploading', 'processing'] },
    },
    include: {
      post: true,
      account: true,
    },
  });

  let requeuedFuture = 0;
  let requeuedLate = 0;
  let markedMissed = 0;

  for (const target of pendingTargets) {
    const jobId = `publish-${target.id}`;
    const existing = await params.publishQueue.getJob(jobId);
    const existingState = existing?.getState ? await existing.getState() : null;

    if (existing && existingState === 'active') {
      continue;
    }

    if (target.scheduledAt.getTime() > now.getTime()) {
      // Future scheduled target: ensure a delayed BullMQ job exists
      if (!existing || existingState === 'failed' || existingState === 'completed') {
        if (existing) await existing.remove();
        const delay = Math.max(0, target.scheduledAt.getTime() - now.getTime());
        await params.publishQueue.add(
          'publish-target',
          { targetId: target.id },
          {
            jobId,
            delay,
            attempts: PUBLISH_MAX_ATTEMPTS,
            backoff: { type: 'exponential', delay: PUBLISH_BACKOFF_MS },
            removeOnComplete: true,
            removeOnFail: false,
          }
        );
        requeuedFuture += 1;
      }
      continue;
    }

    // Target is due or missed (scheduledAt <= now)
    const lateMinutes = (now.getTime() - target.scheduledAt.getTime()) / 60_000;
    const withinGraceWindow =
      missedJobPolicy === 'run_late' && lateMinutes <= missedGraceMinutes;

    if (withinGraceWindow) {
      if (existing && (existingState === 'failed' || existingState === 'completed')) {
        await existing.remove();
      }
      if (!existing || existingState === 'failed' || existingState === 'completed') {
        await params.publishQueue.add(
          'publish-target',
          { targetId: target.id },
          {
            jobId,
            delay: 0,
            attempts: PUBLISH_MAX_ATTEMPTS,
            backoff: { type: 'exponential', delay: PUBLISH_BACKOFF_MS },
            removeOnComplete: true,
            removeOnFail: false,
          }
        );
        requeuedLate += 1;
      }
    } else {
      if (existing) {
        await existing.remove();
      }
      const reason = 'missed while worker was offline';
      await prisma.postTarget.update({
        where: { id: target.id },
        data: {
          status: 'failed',
          currentStep: 'missed',
          error: reason,
        },
      });
      await prisma.jobLog.create({
        data: {
          targetId: target.id,
          action: 'recovery',
          status: 'error',
          message: reason,
        },
      });
      await alertFn({
        title: target.post.title,
        platform: target.platform,
        accountHandle: target.account.handle,
        error: reason,
      });
      markedMissed += 1;
    }
  }

  logger.info(
    { requeuedFuture, requeuedLate, markedMissed },
    'Completed startup target recovery'
  );
  return { requeuedFuture, requeuedLate, markedMissed };
}
