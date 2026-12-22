'use client';

import { Instagram, Plus, RefreshCw, ShieldAlert, Youtube } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import {
  Badge,
  HealthBadge,
  PlatformBadge,
} from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { formatDateTimeIst } from '@/lib/format';

export default function AccountsPage() {
  const { accounts, reconnectAccount, showNotice } = useAppState();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Accounts
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Official OAuth connections, token expiry health, and daily platform quota.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button
            variant="danger"
            onClick={() =>
              showNotice(
                'YouTube OAuth flow connects in Phase 2 (youtube.upload scope).'
              )
            }
          >
            <Youtube className="h-4 w-4" aria-hidden="true" />
            <Plus className="h-4 w-4" aria-hidden="true" />
            Connect YouTube
          </Button>
          <Button
            variant="pink"
            onClick={() =>
              showNotice(
                'Instagram via Facebook Login connects in Phase 2 (instagram_content_publish).'
              )
            }
          >
            <Instagram className="h-4 w-4" aria-hidden="true" />
            <Plus className="h-4 w-4" aria-hidden="true" />
            Connect Instagram
          </Button>
        </div>
      </div>

      <div className="nb-card-sm flex items-start gap-3 bg-[#FFF6E5] p-4 text-sm font-medium">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">
            Token storage & quota notes (from PLAN.md)
          </p>
          <p className="mt-0.5 text-xs">
            YouTube project quota (10,000 units/day ≈ 6 uploads) is shared across all connected YouTube channels. Instagram allows ~50 API posts per account per 24h via Facebook Login.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {accounts.map((acc) => {
          const pct = Math.min(
            100,
            Math.round((acc.dailyQuotaUsed / acc.dailyQuotaLimit) * 100)
          );
          return (
            <Card key={acc.id}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center border-[3px] border-[#111111] rounded-[8px] font-display text-base font-bold"
                    style={{ backgroundColor: acc.accentColor }}
                  >
                    {acc.avatarInitials}
                  </div>
                  <div>
                    <CardTitle>{acc.name}</CardTitle>
                    <CardDescription className="font-mono text-xs font-bold text-[#111111]">
                      {acc.handle} · {acc.externalId}
                    </CardDescription>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <PlatformBadge platform={acc.platform} />
                  <HealthBadge health={acc.status} />
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="nb-card-sm bg-[#FFF6E5] p-3">
                    <p className="text-xs font-bold uppercase">Token expiry</p>
                    <p className="mt-1 font-mono text-sm font-bold">
                      {acc.daysUntilExpiry > 0
                        ? `${acc.daysUntilExpiry} days left`
                        : 'Expired'}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px]">
                      {formatDateTimeIst(acc.expiresAtUtc)}
                    </p>
                  </div>

                  <div className="nb-card-sm bg-[#FFF6E5] p-3">
                    <p className="text-xs font-bold uppercase">Default slot</p>
                    <p className="mt-1 font-mono text-sm font-bold">
                      {acc.defaultSlotIst} IST
                    </p>
                    <p className="mt-0.5 text-xs font-medium">
                      {acc.platform === 'instagram'
                        ? 'Facebook Login (Audio API ready)'
                        : 'OAuth Testing (7d refresh)'}
                    </p>
                  </div>
                </div>

                {/* Quota Meter */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                    <span>Daily quota used</span>
                    <span className="font-mono">
                      {acc.dailyQuotaUsed.toLocaleString('en-IN')} /{' '}
                      {acc.dailyQuotaLimit.toLocaleString('en-IN')}{' '}
                      {acc.quotaUnitLabel}
                    </span>
                  </div>
                  <div className="h-4 w-full overflow-hidden border-[2px] border-[#111111] bg-[#FFF6E5] rounded-[6px]">
                    <div
                      className="h-full border-r-[2px] border-[#111111] bg-[#FFD23F]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Badge className="bg-white font-mono">
                    AES-256-GCM encrypted in Phase 2
                  </Badge>
                  <Button
                    variant={acc.status === 'ok' ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() => reconnectAccount(acc.id)}
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Reconnect
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
