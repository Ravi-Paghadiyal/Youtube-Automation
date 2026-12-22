'use client';

import * as React from 'react';
import {
  ArrowUpRight,
  Clock,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppState } from '@/components/app-state';
import { HeatmapGrid } from '@/components/heatmap-grid';
import { Badge, PlatformBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label, Select } from '@/components/ui/input';
import { formatDateTimeIst } from '@/lib/format';

export default function AnalyticsPage() {
  const {
    accounts,
    dailyMetrics,
    heatmap,
    topPosts,
    perAccountMetrics,
    recommendedSlots,
    syncAnalytics,
  } = useAppState();
  const [selectedAccountId, setSelectedAccountId] = React.useState('all');
  const [syncing, setSyncing] = React.useState(false);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  const chartData = React.useMemo(() => {
    if (selectedAccountId === 'all' || !selectedAccount) {
      return dailyMetrics;
    }
    return dailyMetrics.map((point) => {
      const accStats = point.byAccount?.[selectedAccountId];
      if (!accStats) {
        return {
          ...point,
          youtubeViews: 0,
          instagramViews: 0,
          likes: 0,
          shares: 0,
        };
      }
      return {
        ...point,
        youtubeViews: selectedAccount.platform === 'youtube' ? accStats.views : 0,
        instagramViews:
          selectedAccount.platform === 'instagram'
            ? accStats.views > 0
              ? accStats.views
              : accStats.reach
            : 0,
        likes: accStats.likes,
        shares: accStats.shares,
      };
    });
  }, [dailyMetrics, selectedAccount, selectedAccountId]);

  const filteredTopPosts =
    selectedAccountId === 'all'
      ? topPosts
      : topPosts.filter((p) => p.accountId === selectedAccountId);

  const filteredAccountMetrics =
    selectedAccountId === 'all'
      ? perAccountMetrics
      : perAccountMetrics.filter((a) => a.accountId === selectedAccountId);

  const filteredSlots =
    selectedAccountId === 'all'
      ? recommendedSlots
      : recommendedSlots.filter((s) => s.accountId === selectedAccountId);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncAnalytics();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Analytics
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            6-hour metrics sync, nearest ~24h & ~72h snapshot comparisons, IST heatmap, and median best-time slots.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-64">
            <Label htmlFor="analytics-account" className="mb-1.5">
              Account filter
            </Label>
            <Select
              id="analytics-account"
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
            >
              <option value="all">All connected accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.handle})
                </option>
              ))}
            </Select>
          </div>

          <Button
            variant="primary"
            disabled={syncing}
            onClick={() => void handleSync()}
          >
            <RefreshCw
              className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncing ? 'Queuing sync...' : 'Sync metrics now'}
          </Button>
        </div>
      </div>

      {/* Per-account summary cards */}
      {filteredAccountMetrics.length > 0 && (
        <section
          aria-label="Per-account analytics summary"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {filteredAccountMetrics.map((item) => (
            <Card key={item.accountId} className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <PlatformBadge platform={item.platform} />
                <Badge className="bg-white font-mono">
                  {item.publishedCount} live
                </Badge>
              </div>
              <div>
                <p className="font-display text-sm font-bold truncate">
                  {item.accountName}
                </p>
                <p className="font-mono text-xs font-bold text-[#111111]/75">
                  {item.accountHandle}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs font-bold">
                <div className="nb-card-sm bg-[#FFF6E5] p-2">
                  <div className="text-[10px] uppercase">Views</div>
                  <div className="text-sm">{item.views.toLocaleString('en-IN')}</div>
                </div>
                <div className="nb-card-sm bg-[#FFF6E5] p-2">
                  <div className="text-[10px] uppercase">Likes</div>
                  <div className="text-sm">{item.likes.toLocaleString('en-IN')}</div>
                </div>
                <div className="nb-card-sm bg-[#FFF6E5] p-2">
                  <div className="text-[10px] uppercase">
                    {item.platform === 'instagram' ? 'Saves' : 'Cmts'}
                  </div>
                  <div className="text-sm">
                    {(item.platform === 'instagram'
                      ? item.saves
                      : item.comments
                    ).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </section>
      )}

      {/* Views Chart */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>30-Day Views by Platform</CardTitle>
            <CardDescription>
              Grouped in IST by publish date from the 6-hour worker sync.
            </CardDescription>
          </div>
          <Badge className="bg-[#8BE28B]">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            Live DB snapshots
          </Badge>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <div className="nb-card-sm bg-[#FFF6E5] p-6 text-sm font-medium">
              No published post metrics recorded yet. Publish a Short or Reel, then click <strong>Sync metrics now</strong> or wait for the 6-hour worker schedule.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#111111"
                    strokeOpacity={0.25}
                  />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fill: '#111111', fontSize: 12, fontWeight: 700 }}
                    axisLine={{ stroke: '#111111', strokeWidth: 2 }}
                  />
                  <YAxis
                    tick={{ fill: '#111111', fontSize: 12, fontWeight: 700 }}
                    axisLine={{ stroke: '#111111', strokeWidth: 2 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '3px solid #111111',
                      borderRadius: '8px',
                      boxShadow: '4px 4px 0 #111111',
                      fontWeight: 700,
                    }}
                  />
                  <Legend
                    iconType="square"
                    iconSize={14}
                    wrapperStyle={{
                      color: '#111111',
                      fontWeight: 700,
                      paddingTop: '8px',
                    }}
                    formatter={(value) => (
                      <span className="font-bold text-[#111111]">{value}</span>
                    )}
                  />
                  <Bar
                    dataKey="youtubeViews"
                    name="YouTube Views"
                    fill="#FF6B6B"
                    stroke="#111111"
                    strokeWidth={2}
                  />
                  <Bar
                    dataKey="instagramViews"
                    name="Instagram Views"
                    fill="#FF90E8"
                    stroke="#111111"
                    strokeWidth={2}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Top Posts Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Top Performing Posts</CardTitle>
            <CardDescription>
              Ranked by latest views, showing snapshots captured closest to ~24h and ~72h after publish.
            </CardDescription>
          </div>
          <Badge className="bg-[#FFD23F]">Nearest 24h / 72h</Badge>
        </CardHeader>
        <CardContent>
          {filteredTopPosts.length === 0 ? (
            <div className="nb-card-sm bg-[#FFF6E5] p-5 text-sm font-medium">
              No post snapshots collected yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-[3px] border-[#111111] font-mono text-xs uppercase">
                    <th className="py-2 pr-4">Post</th>
                    <th className="py-2 pr-4">Channel</th>
                    <th className="py-2 pr-4">Published (IST)</th>
                    <th className="py-2 pr-4">~24h Views</th>
                    <th className="py-2 pr-4">~72h Views</th>
                    <th className="py-2 pr-4">Latest Views</th>
                    <th className="py-2 pr-4">Likes / Shares</th>
                    <th className="py-2">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTopPosts.map((row) => (
                    <tr
                      key={row.targetId}
                      className="border-b-[2px] border-[#111111]/20 last:border-b-0"
                    >
                      <td className="py-3 pr-4 font-display font-bold">
                        {row.title}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <PlatformBadge platform={row.platform} />
                          <span className="font-mono text-xs font-bold">
                            {row.accountHandle}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs font-bold">
                        {formatDateTimeIst(row.scheduledAtUtc)}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs font-bold">
                        {row.views24h !== null
                          ? `${row.views24h.toLocaleString('en-IN')} (${row.hours24h}h)`
                          : '—'}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs font-bold">
                        {row.views72h !== null
                          ? `${row.views72h.toLocaleString('en-IN')} (${row.hours72h}h)`
                          : '—'}
                      </td>
                      <td className="py-3 pr-4 font-mono font-bold">
                        {row.views.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs font-bold">
                        {row.likes.toLocaleString('en-IN')} /{' '}
                        {row.shares.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3">
                        {row.permalink ? (
                          <a
                            href={row.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="nb-btn inline-flex min-h-[36px] items-center gap-1 bg-[#8BE28B] px-2.5 py-1 text-xs font-bold"
                          >
                            Open
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>7 × 24 Audience Activity Heatmap (IST)</CardTitle>
              <CardDescription>
                Uses your own median post results + Instagram <code className="font-mono">online_followers</code> (when 100+ followers are available; falls back silently otherwise).
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {heatmap.length > 0 ? (
              <HeatmapGrid cells={heatmap} />
            ) : (
              <div className="nb-card-sm bg-[#FFF6E5] p-6 text-sm font-medium">
                No heatmap cells yet. Publish posts across different IST slots and run a metrics sync to populate this grid.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Best-Time Engine Slots</CardTitle>
              <CardDescription>
                Median-ranked slots: locks top 2 once each has 5+ posts, reserving ~20% for explore slots (IST 12-hour).
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {filteredSlots.length === 0 ? (
              <div className="nb-card-sm bg-[#FFF6E5] p-4 text-sm font-medium">
                Connect accounts to see median-ranked IST slots.
              </div>
            ) : (
              filteredSlots.map((rec) => (
                <div key={rec.accountId} className="nb-card-sm bg-[#FFF6E5] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      Next: {rec.istLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        className={
                          rec.isExplore ? 'bg-[#7CC4FF]' : 'bg-[#FFD23F]'
                        }
                      >
                        {rec.isExplore ? (
                          <>
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            Explore ~20%
                          </>
                        ) : (
                          'Recommended'
                        )}
                      </Badge>
                      <PlatformBadge platform={rec.platform} />
                    </div>
                  </div>
                  <p className="font-mono text-xs font-bold">
                    {rec.accountHandle}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {rec.slots.map((slot) => (
                      <Badge
                        key={slot.hhmm}
                        className={
                          slot.role === 'locked'
                            ? 'bg-[#8BE28B] font-mono'
                            : slot.role === 'explore'
                              ? 'bg-[#7CC4FF] font-mono'
                              : 'bg-white font-mono'
                        }
                      >
                        {slot.label12} · med {slot.medianViews} ({slot.postCount})
                      </Badge>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
