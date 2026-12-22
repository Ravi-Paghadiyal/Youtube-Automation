'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CalendarClock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { PlatformBadge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  formatDateIstInput,
  formatDateTimeIst,
  istInputToUtcIso,
} from '@/lib/format';
import type { Platform, TargetStatus } from '@/lib/types';

const STATUS_FILTERS: Array<{ key: 'all' | TargetStatus; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'processing', label: 'Processing' },
  { key: 'published', label: 'Published' },
  { key: 'failed', label: 'Failed' },
  { key: 'draft', label: 'Draft' },
];

export default function PostsPage() {
  const {
    accounts,
    posts,
    retryTarget,
    rescheduleTarget,
    cancelTarget,
    deleteTarget,
  } = useAppState();
  const [statusFilter, setStatusFilter] = React.useState<'all' | TargetStatus>(
    'all'
  );
  const [platformFilter, setPlatformFilter] = React.useState<'all' | Platform>(
    'all'
  );
  const [search, setSearch] = React.useState('');
  const [editing, setEditing] = React.useState<{
    postId: string;
    targetId: string;
    title: string;
    istLocal: string;
  } | null>(null);

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const rows = posts.flatMap((post) =>
    post.targets.map((target) => ({ post, target }))
  );

  const filteredRows = rows.filter(({ post, target }) => {
    if (statusFilter !== 'all' && target.status !== statusFilter) return false;
    if (platformFilter !== 'all' && target.platform !== platformFilter)
      return false;
    if (
      search.trim() &&
      !post.title.toLowerCase().includes(search.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Posts</h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Every post target across YouTube and Instagram with retry and reschedule controls.
          </p>
        </div>

        <Link
          href="/new-post"
          className="nb-btn inline-flex min-h-[44px] items-center gap-2 bg-[#FFD23F] px-4 py-2 text-sm font-bold"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New post
        </Link>
      </div>

      {/* Filters */}
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <Button
              key={f.key}
              pill
              size="sm"
              variant={statusFilter === f.key ? 'primary' : 'secondary'}
              onClick={() => setStatusFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All platforms'],
                ['youtube', 'YouTube'],
                ['instagram', 'Instagram'],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                pill
                size="sm"
                variant={platformFilter === key ? 'blue' : 'secondary'}
                onClick={() => setPlatformFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Label htmlFor="posts-search" className="sr-only">
              Search posts by title
            </Label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              id="posts-search"
              placeholder="Search post title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      {/* Scrollable Table */}
      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-[3px] border-[#111111] bg-[#FFF6E5] font-display text-xs uppercase tracking-wide">
                <th className="px-4 py-3">Post</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Scheduled (IST)</th>
                <th className="px-4 py-3">Audio</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center font-bold">
                    No post targets match the current filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ post, target }) => {
                  const acc = accountById.get(target.accountId);
                  return (
                    <tr
                      key={target.id}
                      className="border-b-[2px] border-[#111111] last:border-b-0"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-display font-bold">{post.title}</p>
                        {target.error && (
                          <p className="mt-1 nb-chip inline-block bg-[#FF6B6B]/30 px-2 py-0.5 text-xs font-bold">
                            {target.error}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-col gap-1">
                          <PlatformBadge platform={target.platform} />
                          <span className="font-mono text-xs font-bold">
                            {acc?.handle ?? target.accountId}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <StatusBadge status={target.status} />
                      </td>
                      <td className="px-4 py-3.5 align-top font-mono text-xs font-bold">
                        {formatDateTimeIst(target.scheduledAtUtc)}
                      </td>
                      <td className="px-4 py-3.5 align-top font-mono text-xs font-bold uppercase">
                        {target.audioMode}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex justify-end gap-2">
                          {target.status === 'failed' && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => retryTarget(post.id, target.id)}
                            >
                              <RefreshCw className="h-4 w-4" aria-hidden="true" />
                              Retry
                            </Button>
                          )}
                          {target.status !== 'published' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setEditing({
                                  postId: post.id,
                                  targetId: target.id,
                                  title: post.title,
                                  istLocal: formatDateIstInput(
                                    target.scheduledAtUtc
                                  ),
                                })
                              }
                            >
                              <CalendarClock
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              Reschedule
                            </Button>
                          )}
                          {target.status !== 'published' &&
                            target.status !== 'draft' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void cancelTarget(post.id, target.id)}
                              >
                                Draft
                              </Button>
                            )}
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => void deleteTarget(target.id)}
                            aria-label={`Delete target for ${post.title}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          {target.permalink && (
                            <a
                              href={target.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#8BE28B] px-3 py-1.5 text-sm font-bold"
                            >
                              Open
                              <ArrowUpRight
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Reschedule: ${editing?.title ?? ''}`}
      >
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              rescheduleTarget(
                editing.postId,
                editing.targetId,
                istInputToUtcIso(editing.istLocal)
              );
              setEditing(null);
            }}
          >
            <div>
              <Label htmlFor="reschedule-ist" className="mb-1.5">
                New time (IST)
              </Label>
              <Input
                id="reschedule-ist"
                type="datetime-local"
                value={editing.istLocal}
                onChange={(e) =>
                  setEditing({ ...editing, istLocal: e.target.value })
                }
                className="font-mono"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save schedule
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
