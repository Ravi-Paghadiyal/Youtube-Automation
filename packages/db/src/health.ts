import type { AccountHealth, Platform } from '@prisma/client';

export interface TokenHealthInput {
  platform: Platform;
  tokenType: string;
  isTestingApp: boolean;
  expiresAt: Date | null;
  refreshTokenExpiresAt: Date | null;
  statusOverride?: AccountHealth | null;
  now?: Date;
}

export interface TokenHealthResult {
  status: AccountHealth;
  daysUntilExpiry: number | null;
  expiryLabel: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function computeTokenHealth(input: TokenHealthInput): TokenHealthResult {
  const now = input.now ?? new Date();

  if (input.statusOverride === 'reconnect_needed') {
    return {
      status: 'reconnect_needed',
      daysUntilExpiry: 0,
      expiryLabel: 'Reconnect required',
    };
  }

  // Facebook Page tokens derived from a long-lived user token have no fixed expiry
  if (
    input.platform === 'instagram' &&
    input.tokenType === 'page_token' &&
    !input.expiresAt
  ) {
    return {
      status: 'ok',
      daysUntilExpiry: null,
      expiryLabel: 'Never expires (Page token)',
    };
  }

  if (input.platform === 'youtube') {
    const targetExpiry = input.isTestingApp
      ? input.refreshTokenExpiresAt ?? input.expiresAt
      : input.refreshTokenExpiresAt ?? input.expiresAt;

    if (!targetExpiry) {
      return {
        status: 'ok',
        daysUntilExpiry: null,
        expiryLabel: input.isTestingApp ? 'Testing mode (7d window)' : 'Active',
      };
    }

    const diffMs = targetExpiry.getTime() - now.getTime();
    const days = Math.max(0, Math.ceil(diffMs / MS_PER_DAY));
    const suffix = input.isTestingApp ? ' (Testing mode)' : '';

    if (diffMs <= 0) {
      return {
        status: 'reconnect_needed',
        daysUntilExpiry: 0,
        expiryLabel: `Expired${suffix} — reconnect required`,
      };
    }
    if (days <= 2) {
      return {
        status: 'expiring',
        daysUntilExpiry: days,
        expiryLabel: `expires in ${days} ${days === 1 ? 'day' : 'days'}${suffix}`,
      };
    }
    return {
      status: 'ok',
      daysUntilExpiry: days,
      expiryLabel: `expires in ${days} days${suffix}`,
    };
  }

  // Instagram user token (60-day fallback if Page token unavailable)
  if (!input.expiresAt) {
    return {
      status: 'ok',
      daysUntilExpiry: null,
      expiryLabel: 'Active',
    };
  }

  const diffMs = input.expiresAt.getTime() - now.getTime();
  const days = Math.max(0, Math.ceil(diffMs / MS_PER_DAY));

  if (diffMs <= 0) {
    return {
      status: 'reconnect_needed',
      daysUntilExpiry: 0,
      expiryLabel: 'Token expired — reconnect required',
    };
  }
  if (days <= 7) {
    return {
      status: 'expiring',
      daysUntilExpiry: days,
      expiryLabel: `expires in ${days} ${days === 1 ? 'day' : 'days'}`,
    };
  }
  return {
    status: 'ok',
    daysUntilExpiry: days,
    expiryLabel: `expires in ${days} days`,
  };
}
