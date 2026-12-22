'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderInput,
  Gauge,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { HeatmapGrid } from '@/components/heatmap-grid';
import {
  Badge,
  HealthBadge,
  PlatformBadge,
  StatusBadge,
} from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  formatDateTimeIst,
  YOUTUBE_DAILY_UNITS_MAX,
  YOUTUBE_DAILY_UPLOADS_MAX,
  YOUTUBE_UNITS_PER_UPLOAD,
} from '@/lib/format';

export default function DashboardPage() {
  const {
    accounts,
    posts,
    heatmap,
    recommendedSlots,
    importFromKit,
    retryTarget,
  } = useAppState();
  const topRecommendation = recommendedSlots[0];

  const allTargets = posts.flatMap((post) =>
    post.targets.map((target) => ({ post, target }))
  );

  const scheduledCount = allTargets.filter(
    ({ target }) =>
      target.status === 'scheduled' || target.status === 'processing'
  ).length;
  const publishedCount = allTargets.filter(
    ({ target }) => target.status === 'published'
  ).length;
  const failedCount = allTargets.filter(
    ({ target }) => target.status === 'failed'
  ).length;

  const ytPrimary = accounts.find((a) => a.platform === 'youtube');
  const ytUnitsUsed = ytPrimary?.dailyQuotaUsed ?? 0;
  const ytUploadsUsed = Math.round(ytUnitsUsed / YOUTUBE_UNITS_PER_UPLOAD);

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const queueItems = [...allTargets]
    .sort(
      (a, b) =>
        new Date(b.target.scheduledAtUtc).getTime() -
        new Date(a.target.scheduledAtUtc).getTime()
    )
    .slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Multi-account queue, token health, and IST best-time overview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={importFromKit}>
            <FolderInput className="h-4 w-4" aria-hidden="true" />
            Import from kit
          </Button>
          <Link
            href="/new-post"
            className="nb-btn inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#FFD23F] px-4 py-2 text-sm font-bold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New post
          </Link>
        </div>
      </div>

      {/* Stat Cards */}
      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Card className="bg-[#7CC4FF]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide">
                Scheduled & Active
              </p>
              <p className="mt-2 font-mono text-3xl font-bold">
                {scheduledCount}
              </p>
            </div>
            <CalendarClock className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xs font-bold">Queued across YT & IG (IST)</p>
        </Card>

        <Card className="bg-[#8BE28B]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide">
                Published
              </p>
              <p className="mt-2 font-mono text-3xl font-bold">
                {publishedCount}
              </p>
            </div>
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xs font-bold">Verified with platform IDs</p>
        </Card>

        <Card className="bg-[#FF6B6B]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide">
                Failed Targets
              </p>
              <p className="mt-2 font-mono text-3xl font-bold">{failedCount}</p>
            </div>
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xs font-bold">
            {failedCount > 0 ? 'Action needed — retry available' : 'All clear'}
          </p>
        </Card>

        <Card className="bg-[#FFD23F]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide">
                YouTube Daily Quota
              </p>
              <p className="mt-2 font-mono text-3xl font-bold">
                {ytUploadsUsed}/{YOUTUBE_DAILY_UPLOADS_MAX}
              </p>
            </div>
            <Gauge className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xs font-bold">
            {ytUnitsUsed.toLocaleString('en-IN')} /{' '}
            {YOUTUBE_DAILY_UNITS_MAX.toLocaleString('en-IN')} units
          </p>
        </Card>
      </section>

      {/* Main Grid: Queue + Accounts + Best times */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Queue Card */}
        <Card className="xl:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Recent & Upcoming Queue</CardTitle>
              <CardDescription>
                Per-account publish status with idempotent retry support.
              </CardDescription>
            </div>
            <Link
              href="/posts"
              className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-white px-3 py-1.5 text-sm font-bold"
            >
              View all
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </CardHeader>

          <CardContent className="space-y-3">
            {queueItems.length === 0 ? (
              <div className="nb-card-sm bg-[#FFF6E5] p-5 text-sm font-medium">
                <p className="font-display font-bold">No posts queued yet.</p>
                <p className="mt-1">
                  Connect your accounts on the Accounts page, then upload or schedule in Phase 3+.
                </p>
              </div>
            ) : (
              queueItems.map(({ post, target }) => {
                const acc = accountById.get(target.accountId);
                return (
                  <div
                    key={target.id}
                    className="nb-card-sm flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <PlatformBadge platform={target.platform} />
                        <StatusBadge status={target.status} />
                        <span className="font-mono text-xs font-bold">
                          {acc?.handle ?? target.accountId}
                        </span>
                      </div>
                      <p className="truncate font-display text-base font-bold">
                        {post.title}
                      </p>
                      <p className="font-mono text-xs font-bold text-[#111111]/75">
                        {formatDateTimeIst(target.scheduledAtUtc)}
                      </p>
                      {target.error && (
                        <p className="nb-chip bg-[#FF6B6B]/25 px-2 py-1 text-xs font-bold">
                          {target.error}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {target.status === 'failed' && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void retryTarget(post.id, target.id)}
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          Retry
                        </Button>
                      )}
                      {target.permalink && (
                        <a
                          href={target.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#8BE28B] px-3 py-1.5 text-sm font-bold"
                        >
                          Open
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Right Column: Accounts + Best times */}
        <div className="space-y-6 xl:col-span-5">
          {/* Accounts Card */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Accounts</CardTitle>
                <CardDescription>
                  Token health and expiry per connected channel.
                </CardDescription>
              </div>
              <Link
                href="/accounts"
                className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-white px-3 py-1.5 text-sm font-bold"
              >
                Manage
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardHeader>

            <CardContent className="space-y-3">
              {accounts.length === 0 ? (
                <div className="nb-card-sm space-y-3 bg-[#FFF6E5] p-4 text-sm">
                  <p className="font-bold">No channels connected yet.</p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="/api/oauth/youtube/start"
                      className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#FF6B6B] px-3 py-1.5 text-xs font-bold"
                    >
                      Connect YouTube
                    </a>
                    <a
                      href="/api/oauth/instagram/start"
                      className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#FF90E8] px-3 py-1.5 text-xs font-bold"
                    >
                      Connect Instagram
                    </a>
                  </div>
                </div>
              ) : (
                accounts.map((account) => (
                  <div
                    key={account.id}
                    className="nb-card-sm flex flex-wrap items-center justify-between gap-3 p-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <PlatformBadge platform={account.platform} />
                        <HealthBadge health={account.status} />
                      </div>
                      <p className="font-display text-sm font-bold">
                        {account.name}{' '}
                        <span className="font-mono text-xs font-bold text-[#111111]/75">
                          {account.handle}
                        </span>
                      </p>
                      <p className="font-mono text-xs font-bold text-[#111111]/80">
                        {account.expiryLabel}
                      </p>
                    </div>

                    {account.status !== 'ok' && (
                      <a
                        href={`/api/oauth/${account.platform}/start`}
                        className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#FFD23F] px-3 py-1.5 text-sm font-bold"
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Reconnect
                      </a>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Best times Card */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Best times</CardTitle>
                <CardDescription>
                  Audience activity heatmap (IST, last 30 days).
                </CardDescription>
              </div>
              <Link
                href="/analytics"
                className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-white px-3 py-1.5 text-sm font-bold"
              >
                Full view
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="nb-card-sm flex flex-wrap items-center justify-between gap-3 bg-[#FFD23F] p-3">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-display text-sm font-bold">
                    {topRecommendation
                      ? `Suggested next slot: ${topRecommendation.istLabel} (${topRecommendation.accountHandle})`
                      : 'Suggested next slot: today 19:30'}
                  </span>
                </div>
                <Badge className="bg-white font-mono">
                  {topRecommendation?.isExplore ? 'EXPLORE · IST' : 'IST'}
                </Badge>
              </div>

              {heatmap.length > 0 ? (
                <HeatmapGrid cells={heatmap} compact />
              ) : (
                <p className="nb-card-sm bg-[#FFF6E5] p-3 text-xs font-medium">
                  No metrics synced yet. Publish posts or run a sync in Analytics to populate the 7 × 24 IST heatmap.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
