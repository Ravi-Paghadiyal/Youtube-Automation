'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Instagram,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Youtube,
} from 'lucide-react';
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
import { formatDateTimeIst, formatSlot12 } from '@/lib/format';

function AccountsInner() {
  const searchParams = useSearchParams();
  const { accounts, refreshAccount, disconnectAccount, showNotice } =
    useAppState();

  React.useEffect(() => {
    const connected = searchParams.get('connected');
    const error = searchParams.get('error');
    if (connected) {
      showNotice(`Connected account(s): ${connected}`);
    } else if (error) {
      showNotice(`OAuth error: ${error}`);
    }
  }, [searchParams, showNotice]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Accounts
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Official OAuth connections, AES-256-GCM encrypted tokens, and daily quota.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <a
            href="/api/oauth/youtube/start"
            className="nb-btn inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#FF6B6B] px-4 py-2 text-sm font-bold text-[#111111]"
          >
            <Youtube className="h-4 w-4" aria-hidden="true" />
            <Plus className="h-4 w-4" aria-hidden="true" />
            Connect YouTube
          </a>
          <a
            href="/api/oauth/instagram/start"
            className="nb-btn inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#FF90E8] px-4 py-2 text-sm font-bold text-[#111111]"
          >
            <Instagram className="h-4 w-4" aria-hidden="true" />
            <Plus className="h-4 w-4" aria-hidden="true" />
            Connect Instagram
          </a>
        </div>
      </div>

      <div className="nb-card-sm flex items-start gap-3 bg-[#FFF6E5] p-4 text-sm font-medium">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">Token lifecycle & quota rules</p>
          <p className="mt-0.5 text-xs">
            YouTube refresh tokens expire after 7 days while the Google OAuth app is in Testing mode. Instagram uses a Facebook Page token derived from a 60-day long-lived User token (no fixed expiry unless revoked). Tokens are encrypted with AES-256-GCM in PostgreSQL.
          </p>
        </div>
      </div>

      {accounts.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No connected accounts yet</CardTitle>
            <CardDescription>
              Connect your YouTube channels and Instagram Professional accounts (linked to a Facebook Page) using the buttons above.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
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
                        {acc.expiryLabel}
                      </p>
                      {acc.expiresAtUtc && (
                        <p className="mt-0.5 font-mono text-[11px]">
                          {formatDateTimeIst(acc.expiresAtUtc)}
                        </p>
                      )}
                    </div>

                    <div className="nb-card-sm bg-[#FFF6E5] p-3">
                      <p className="text-xs font-bold uppercase">Default slot</p>
                      <p className="mt-1 font-mono text-sm font-bold">
                        {formatSlot12(acc.defaultSlotIst)}
                      </p>
                      <p className="mt-0.5 text-xs font-medium">
                        {acc.platform === 'instagram'
                          ? acc.tokenType === 'page_token'
                            ? 'Facebook Login (Page token)'
                            : 'Facebook Login (User token)'
                          : acc.isTestingApp
                            ? 'OAuth Testing (7d refresh)'
                            : 'OAuth Production'}
                      </p>
                    </div>
                  </div>

                  {acc.lastError && (
                    <div className="nb-chip bg-[#FF6B6B]/30 px-3 py-2 text-xs font-bold">
                      {acc.lastError}
                    </div>
                  )}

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
                      AES-256-GCM encrypted
                    </Badge>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void refreshAccount(acc.id)}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Check health
                      </Button>
                      <a
                        href={`/api/oauth/${acc.platform}/start`}
                        className="nb-btn inline-flex min-h-[44px] items-center gap-1.5 bg-[#FFD23F] px-3 py-1.5 text-sm font-bold"
                      >
                        Reconnect
                      </a>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => void disconnectAccount(acc.id)}
                        aria-label={`Disconnect ${acc.name}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AccountsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="nb-card p-6 font-display text-lg font-bold">
          Loading accounts...
        </div>
      }
    >
      <AccountsInner />
    </React.Suspense>
  );
}
