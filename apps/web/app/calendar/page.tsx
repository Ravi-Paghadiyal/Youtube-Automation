'use client';

import * as React from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import type { EventClickArg, EventDropArg } from '@fullcalendar/core';
import { RefreshCw, Trash2 } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { PlatformBadge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { formatDateTimeIst } from '@/lib/format';
import type { TargetStatus } from '@/lib/types';

const EVENT_COLORS: Record<TargetStatus, string> = {
  draft: '#FFFFFF',
  scheduled: '#7CC4FF',
  uploading: '#FFD23F',
  processing: '#FFD23F',
  published: '#8BE28B',
  failed: '#FF6B6B',
};

export default function CalendarPage() {
  const { accounts, posts, rescheduleTarget, retryTarget, cancelTarget } =
    useAppState();
  const [selectedRef, setSelectedRef] = React.useState<{
    postId: string;
    targetId: string;
  } | null>(null);

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const events = posts.flatMap((post) =>
    post.targets.map((target) => {
      const acc = accountById.get(target.accountId);
      return {
        id: `${post.id}::${target.id}`,
        title: `${target.platform === 'youtube' ? 'YT' : 'IG'} ${acc?.handle ?? ''} · ${post.title}`,
        start: target.scheduledAtUtc,
        backgroundColor: EVENT_COLORS[target.status],
        borderColor: '#111111',
        textColor: '#111111',
        editable: target.status !== 'published',
        extendedProps: {
          postId: post.id,
          targetId: target.id,
        },
      };
    })
  );

  const handleEventDrop = (info: EventDropArg) => {
    const postId = String(info.event.extendedProps.postId);
    const targetId = String(info.event.extendedProps.targetId);
    if (!info.event.start) return;
    void rescheduleTarget(postId, targetId, info.event.start.toISOString());
  };

  const handleEventClick = (info: EventClickArg) => {
    const postId = String(info.event.extendedProps.postId);
    const targetId = String(info.event.extendedProps.targetId);
    setSelectedRef({ postId, targetId });
  };

  const selectedPost = selectedRef
    ? posts.find((p) => p.id === selectedRef.postId)
    : null;
  const selectedTarget =
    selectedPost && selectedRef
      ? selectedPost.targets.find((t) => t.id === selectedRef.targetId)
      : null;
  const selectedAccount = selectedTarget
    ? accountById.get(selectedTarget.accountId)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Calendar
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Week and month view in IST. Drag un-published posts to reschedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="nb-chip bg-[#7CC4FF] px-2.5 py-1">Scheduled</span>
          <span className="nb-chip bg-[#FFD23F] px-2.5 py-1">Processing</span>
          <span className="nb-chip bg-[#8BE28B] px-2.5 py-1">Published</span>
          <span className="nb-chip bg-[#FF6B6B] px-2.5 py-1">Failed</span>
          <span className="nb-chip bg-white px-2.5 py-1">Draft</span>
        </div>
      </div>

      <Card className="nb-calendar overflow-hidden">
        <div className="overflow-x-auto md:overflow-x-visible">
          <CardContent className="min-w-[640px] md:min-w-0">
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
              initialView="dayGridMonth"
              timeZone="Asia/Kolkata"
              headerToolbar={{
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek',
              }}
              buttonText={{
                today: 'Today',
                month: 'Month',
                week: 'Week',
              }}
              eventTimeFormat={{
                hour: 'numeric',
                minute: '2-digit',
                meridiem: 'short',
                hour12: true,
              }}
              slotLabelFormat={{
                hour: 'numeric',
                minute: '2-digit',
                meridiem: 'short',
                hour12: true,
              }}
              dayMaxEvents={3}
              events={events}
              editable
              eventDrop={handleEventDrop}
              eventClick={handleEventClick}
              height="auto"
            />
          </CardContent>
        </div>
      </Card>

      <Dialog
        open={Boolean(selectedPost && selectedTarget)}
        onClose={() => setSelectedRef(null)}
        title={selectedPost?.title ?? 'Post target'}
      >
        {selectedPost && selectedTarget && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={selectedTarget.platform} />
              <StatusBadge status={selectedTarget.status} />
              <span className="font-mono text-xs font-bold">
                {selectedAccount?.handle}
              </span>
            </div>

            <div className="nb-card-sm bg-[#FFF6E5] p-3.5 text-sm">
              <p className="font-mono text-xs font-bold">
                Scheduled: {formatDateTimeIst(selectedTarget.scheduledAtUtc)}
              </p>
              <p className="mt-2 font-medium">{selectedPost.caption}</p>
              {selectedTarget.error && (
                <p className="mt-2 nb-chip bg-[#FF6B6B] px-2.5 py-1.5 text-xs font-bold">
                  {selectedTarget.error}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              {selectedTarget.status === 'failed' && (
                <Button
                  variant="primary"
                  onClick={() => {
                    void retryTarget(selectedPost.id, selectedTarget.id);
                    setSelectedRef(null);
                  }}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Retry now
                </Button>
              )}
              {selectedTarget.status !== 'published' &&
                selectedTarget.status !== 'draft' && (
                  <Button
                    variant="danger"
                    onClick={() => {
                      void cancelTarget(selectedPost.id, selectedTarget.id);
                      setSelectedRef(null);
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Move to draft
                  </Button>
                )}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
