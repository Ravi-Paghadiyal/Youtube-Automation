import { google } from 'googleapis';
import {
  computeTokenHealth,
  decryptToken,
  encryptToken,
  prisma,
  type SocialAccount,
} from '@autopost/db';
import { logger } from './logger.js';

export interface RefreshDeps {
  refreshYouTube?: (refreshToken: string) => Promise<{
    accessToken?: string | null;
    expiryDate?: number | null;
  }>;
  checkInstagram?: (
    externalId: string,
    accessToken: string,
    graphVersion: string
  ) => Promise<{ ok: boolean; statusCode: number; errorCode?: number; errorMessage?: string }>;
  now?: Date;
}

export function isInvalidGrantError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const maybeErr = err as {
    message?: string;
    response?: { data?: { error?: string; error_description?: string } };
  };
  if (maybeErr.response?.data?.error === 'invalid_grant') return true;
  const msg = `${maybeErr.message ?? ''} ${maybeErr.response?.data?.error_description ?? ''}`;
  return /invalid_grant/i.test(msg);
}

async function defaultRefreshYouTube(refreshToken: string) {
  const clientId = process.env.YT_CLIENT_ID?.trim();
  const clientSecret = process.env.YT_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.YT_REDIRECT_URI?.trim() ||
    'http://localhost:3000/api/oauth/youtube/callback';

  if (!clientId || !clientSecret) {
    throw new Error('YT_CLIENT_ID and YT_CLIENT_SECRET are not configured');
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  const { credentials } = await oauth2Client.refreshAccessToken();
  return {
    accessToken: credentials.access_token,
    expiryDate: credentials.expiry_date,
  };
}

async function defaultCheckInstagram(
  externalId: string,
  accessToken: string,
  graphVersion: string
) {
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${externalId}?fields=id,username`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string; code?: number };
  };
  return {
    ok: res.ok && !body.error,
    statusCode: res.status,
    errorCode: body.error?.code,
    errorMessage: body.error?.message,
  };
}

export async function refreshSingleAccount(
  account: SocialAccount,
  deps: RefreshDeps = {}
): Promise<SocialAccount> {
  const now = deps.now ?? new Date();

  if (account.platform === 'youtube') {
    if (!account.refreshTokenEnc) {
      return prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          status: 'reconnect_needed',
          lastError: 'Missing YouTube refresh token. Reconnect required.',
        },
      });
    }

    try {
      const refreshToken = decryptToken(account.refreshTokenEnc);
      const refreshFn = deps.refreshYouTube ?? defaultRefreshYouTube;
      const refreshed = await refreshFn(refreshToken);

      const nextAccessEnc = refreshed.accessToken
        ? encryptToken(refreshed.accessToken)
        : account.accessTokenEnc;
      const nextExpiresAt = refreshed.expiryDate
        ? new Date(refreshed.expiryDate)
        : account.expiresAt;

      const health = computeTokenHealth({
        platform: 'youtube',
        tokenType: account.tokenType,
        isTestingApp: account.isTestingApp,
        expiresAt: nextExpiresAt,
        refreshTokenExpiresAt: account.refreshTokenExpiresAt,
        now,
      });

      return prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          accessTokenEnc: nextAccessEnc,
          expiresAt: nextExpiresAt,
          lastRefreshedAt: now,
          lastError: null,
          status: health.status,
        },
      });
    } catch (err) {
      const invalidGrant = isInvalidGrantError(err);
      const message = invalidGrant
        ? 'YouTube refresh token expired or revoked (invalid_grant). Reconnect required.'
        : err instanceof Error
          ? err.message
          : 'YouTube token refresh failed';

      logger.warn({ accountId: account.id, invalidGrant }, 'YouTube refresh failed');

      return prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          status: invalidGrant ? 'reconnect_needed' : account.status,
          lastError: message,
          ...(invalidGrant ? { refreshTokenExpiresAt: now } : {}),
        },
      });
    }
  }

  // Instagram token check
  try {
    const token = decryptToken(account.accessTokenEnc);
    const graphVersion = (process.env.IG_GRAPH_VERSION ?? 'v27.0').trim();
    const checkFn = deps.checkInstagram ?? defaultCheckInstagram;
    const result = await checkFn(account.externalId, token, graphVersion);

    if (!result.ok) {
      const isRevoked =
        result.statusCode === 400 ||
        result.statusCode === 401 ||
        result.errorCode === 190;
      return prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          status: isRevoked ? 'reconnect_needed' : account.status,
          lastError: result.errorMessage || `Instagram check failed (${result.statusCode})`,
        },
      });
    }

    const health = computeTokenHealth({
      platform: 'instagram',
      tokenType: account.tokenType,
      isTestingApp: account.isTestingApp,
      expiresAt: account.expiresAt,
      refreshTokenExpiresAt: account.refreshTokenExpiresAt,
      now,
    });

    return prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        lastRefreshedAt: now,
        lastError: null,
        status: health.status,
      },
    });
  } catch (err) {
    logger.warn({ accountId: account.id }, 'Instagram health check error');
    return prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        lastError: err instanceof Error ? err.message : 'Instagram check failed',
      },
    });
  }
}

export async function runTokenRefreshCycle(deps: RefreshDeps = {}): Promise<{
  checked: number;
  reconnectNeeded: number;
}> {
  const accounts = await prisma.socialAccount.findMany();
  let reconnectNeeded = 0;

  for (const account of accounts) {
    const updated = await refreshSingleAccount(account, deps);
    if (updated.status === 'reconnect_needed') {
      reconnectNeeded += 1;
    }
  }

  logger.info(
    { checked: accounts.length, reconnectNeeded },
    'Completed token health refresh cycle'
  );
  return { checked: accounts.length, reconnectNeeded };
}
