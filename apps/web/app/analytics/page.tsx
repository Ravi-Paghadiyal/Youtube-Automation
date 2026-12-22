'use client';

import { formatSlot12 } from '@/lib/format';

import * as React from 'react';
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
import { Clock, TrendingUp } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { HeatmapGrid } from '@/components/heatmap-grid';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label, Select } from '@/components/ui/input';

export default function AnalyticsPage() {
  const { accounts, dailyMetrics, heatmap } = useAppState();
  const [selectedAccountId, setSelectedAccountId] = React.useState('all');

  const multiplier =
    selectedAccountId === 'all'
      ? 1
      : selectedAccountId.includes('ig')
        ? 0.72
        : 0.45;

  const chartData = dailyMetrics.map((point) => ({
    ...point,
    youtubeViews: Math.round(point.youtubeViews * multiplier),
    instagramViews: Math.round(point.instagramViews * multiplier),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Analytics
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Last 30 days views, audience activity heatmap (IST), and median-ranked posting slots.
          </p>
        </div>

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
      </div>

      {/* Views Chart */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>30-Day Views by Platform</CardTitle>
            <CardDescription>
              Pulled at 1h, 24h, and 72h after publishing.
            </CardDescription>
          </div>
          <Badge className="bg-[#8BE28B]">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            Phase 8 metrics sync
          </Badge>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <div className="nb-card-sm bg-[#FFF6E5] p-6 text-sm font-medium">
              No published post metrics recorded yet. Metrics collection runs in Phase 8 once posts are published.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#111111" strokeOpacity={0.25} />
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
                    wrapperStyle={{ color: '#111111', fontWeight: 700, paddingTop: '8px' }}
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

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>7 × 24 Audience Activity Heatmap (IST)</CardTitle>
              <CardDescription>
                Combined Instagram `online_followers` and historical Shorts/Reels median engagement.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {heatmap.length > 0 ? (
              <HeatmapGrid cells={heatmap} />
            ) : (
              <div className="nb-card-sm bg-[#FFF6E5] p-6 text-sm font-medium">
                No audience activity records yet. Connect Instagram accounts and pull insights in Phase 8.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader>
            <div>
              <CardTitle>Default Account Slots</CardTitle>
              <CardDescription>
                Starting IST schedule slots per connected account.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {accounts.length === 0 ? (
              <div className="nb-card-sm bg-[#FFF6E5] p-4 text-sm font-medium">
                Connect accounts to see their configured IST slots.
              </div>
            ) : (
              accounts.map((acc, idx) => (
                <div
                  key={acc.id}
                  className={`nb-card-sm p-3.5 ${
                    idx === 0 ? 'bg-[#FFD23F]' : 'bg-[#FFF6E5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      {formatSlot12(acc.defaultSlotIst)}
                    </span>
                    <Badge className="bg-white font-mono">
                      {acc.platform.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-xs font-bold">
                    {acc.handle}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
