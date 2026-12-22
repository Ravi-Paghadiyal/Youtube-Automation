import { describe, expect, it, vi } from 'vitest';
import {
  publishJobId,
  removePublishTargetJob,
  schedulePublishTarget,
  type PublishQueueLike,
} from '@/lib/queue';

describe('Phase 4 BullMQ job lifecycle', () => {
  it('removes existing completed/failed/delayed job before re-adding on reschedule and retry', async () => {
    const removedStates: string[] = [];
    const addedCalls: Array<{
      name: string;
      data: { targetId: string };
      opts: {
        jobId: string;
        delay: number;
        attempts: number;
        removeOnComplete: boolean;
        removeOnFail: boolean;
      };
    }> = [];

    let currentState: string | null = null;

    const fakeQueue: PublishQueueLike = {
      getJob: vi.fn(async (jobId: string) => {
        if (!currentState) return null;
        return {
          id: jobId,
          getState: async () => currentState!,
          remove: vi.fn(async () => {
            removedStates.push(currentState!);
            currentState = null;
          }),
        };
      }),
      add: vi.fn(async (name, data, opts) => {
        addedCalls.push({ name, data, opts });
        currentState = opts.delay > 0 ? 'delayed' : 'waiting';
        return { id: opts.jobId };
      }),
    };

    // 1. Initial schedule 1 hour from now
    const future1 = new Date(Date.now() + 60 * 60 * 1000);
    await schedulePublishTarget('tgt-42', future1, fakeQueue);
    expect(addedCalls).toHaveLength(1);
    expect(addedCalls[0].opts.jobId).toBe(publishJobId('tgt-42'));
    expect(addedCalls[0].opts.attempts).toBe(3);
    expect(addedCalls[0].opts.removeOnComplete).toBe(true);
    expect(addedCalls[0].opts.removeOnFail).toBe(false);
    expect(addedCalls[0].opts.delay).toBeGreaterThan(3_500_000);

    // 2. Reschedule to 2 hours from now (must remove existing delayed job first)
    const future2 = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await schedulePublishTarget('tgt-42', future2, fakeQueue);
    expect(removedStates).toEqual(['delayed']);
    expect(addedCalls).toHaveLength(2);
    expect(addedCalls[1].opts.delay).toBeGreaterThan(7_000_000);

    // 3. Simulate failed job still sitting in Redis, then Retry (must remove failed job first)
    currentState = 'failed';
    await schedulePublishTarget('tgt-42', new Date(), fakeQueue);
    expect(removedStates).toEqual(['delayed', 'failed']);
    expect(addedCalls).toHaveLength(3);
    expect(addedCalls[2].opts.delay).toBe(0);

    // 4. Simulate completed job still sitting in Redis, then re-schedule
    currentState = 'completed';
    await schedulePublishTarget('tgt-42', future1, fakeQueue);
    expect(removedStates).toEqual(['delayed', 'failed', 'completed']);
    expect(addedCalls).toHaveLength(4);

    // 5. Cancel / move to draft removes pending job
    const removed = await removePublishTargetJob('tgt-42', fakeQueue);
    expect(removed).toBe(true);
    expect(currentState).toBeNull();
  });
});
