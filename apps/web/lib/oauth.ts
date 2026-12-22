import { google } from 'googleapis';
import {
  computeTokenHealth,
  decryptToken,
  encryptToken,
  prisma,
  type SocialAccount,
} from '@autopost/db';
import { logger } from './logger';

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
];

const INSTAGRAM_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_show_list',
  'pages_read_engagement',
  'business_management',
];

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function getGraphVersion(): string {
  const version = (process.env.IG_GRAPH_VERSION ?? 'v27.0').trim();
  if (!/^v\d+\.\d+$/.test(version)) {
    return 'v27.0';
  }
  return version;
}

export function getYouTubeRedirectUri(): string {
  return (
    process.env.YT_REDIRECT_URI?.trim() ||
    'http://localhost:3000/api/oauth/youtube/callback'
  );
}

export function getMetaRedirectUri(): string {
  return (
    process.env.META_REDIRECT_URI?.trim() ||
    'http://localhost:3000/api/oauth/instagram/callback'
  );
}

export function createYouTubeOAuthClient() {
  const clientId = process.env.YT_CLIENT_ID?.trim();
  const clientSecret = process.env.YT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('YT_CLIENT_ID and YT_CLIENT_SECRET must be set in .env');
  }
  return new google.auth.OAuth2(clientId, clientSecret, getYouTubeRedirectUri());
}

export function buildYouTubeAuthUrl(state: string): string {
  const oauth2Client = createYouTubeOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent select_account',
    scope: YOUTUBE_SCOPES,
    state,
  });
}

export function buildInstagramAuthUrl(state: string): string {
  const appId = process.env.META_APP_ID?.trim();
  if (!appId) {
    throw new Error('META_APP_ID must be set in .env');
  }
  const graphVersion = getGraphVersion();
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: getMetaRedirectUri(),
    state,
    response_type: 'code',
    auth_type: 'rerequest',
    scope: INSTAGRAM_SCOPES.join(','),
  });
  return `https://www.facebook.com/${graphVersion}/dialog/oauth?${params.toString()}`;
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

export async function connectYouTubeFromCode(params: {
  userId: string;
  code: string;
}): Promise<number> {
  const oauth2Client = createYouTubeOAuthClient();
  const { tokens } = await oauth2Client.getToken(params.code);
  if (!tokens.access_token) {
    throw new Error('Google OAuth did not return an access token');
  }

  oauth2Client.setCredentials(tokens);
  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  const channelResp = await youtube.channels.list({
    part: ['snippet'],
    mine: true,
  });

  const channels = channelResp.data.items ?? [];
  if (channels.length === 0) {
    throw new Error('No YouTube channel found on the selected Google account');
  }

  const now = new Date();
  const isTestingApp = process.env.YT_OAUTH_TESTING !== 'false';
  const accessTokenEnc = encryptToken(tokens.access_token);
  const expiresAt = tokens.expiry_date ? new Date(tokens.expiry_date) : null;

  let upserted = 0;
  for (const ch of channels) {
    if (!ch.id) continue;
    const existing = await prisma.socialAccount.findUnique({
      where: {
        platform_externalId: {
          platform: 'youtube',
          externalId: ch.id,
        },
      },
    });

    const refreshTokenEnc = tokens.refresh_token
      ? encryptToken(tokens.refresh_token)
      : existing?.refreshTokenEnc ?? null;

    const refreshTokenExpiresAt = isTestingApp
      ? tokens.refresh_token
        ? new Date(now.getTime() + SEVEN_DAYS_MS)
        : existing?.refreshTokenExpiresAt ?? new Date(now.getTime() + SEVEN_DAYS_MS)
      : null;

    const title = ch.snippet?.title?.trim() || 'YouTube Channel';
    const rawHandle = ch.snippet?.customUrl?.trim() || title;
    const handle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
    const avatarUrl = ch.snippet?.thumbnails?.default?.url ?? null;

    await prisma.socialAccount.upsert({
      where: {
        platform_externalId: {
          platform: 'youtube',
          externalId: ch.id,
        },
      },
      update: {
        userId: params.userId,
        name: title,
        handle,
        avatarUrl,
        accessTokenEnc,
        refreshTokenEnc,
        tokenType: 'oauth_refresh',
        isTestingApp,
        expiresAt,
        refreshTokenExpiresAt,
        lastRefreshedAt: now,
        lastError: null,
        status: 'ok',
      },
      create: {
        userId: params.userId,
        platform: 'youtube',
        externalId: ch.id,
        name: title,
        handle,
        avatarUrl,
        accessTokenEnc,
        refreshTokenEnc,
        tokenType: 'oauth_refresh',
        isTestingApp,
        expiresAt,
        refreshTokenExpiresAt,
        lastRefreshedAt: now,
        status: 'ok',
        defaultSlotIst: '18:00',
      },
    });
    upserted += 1;
  }

  logger.info({ upserted }, 'Connected YouTube channel(s)');
  return upserted;
}

interface MetaTokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  error?: { message?: string; code?: number };
}

interface MetaAccountsResponse {
  data?: Array<{
    id: string;
    name: string;
    access_token?: string;
    instagram_business_account?: {
      id: string;
      username?: string;
      name?: string;
      profile_picture_url?: string;
    };
  }>;
  error?: { message?: string; code?: number };
}

async function postMetaForm<T>(url: string, bodyParams: Record<string, string>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(bodyParams).toString(),
  });
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || `Meta OAuth HTTP ${res.status}`);
  }
  return data;
}

export async function connectInstagramFromCode(params: {
  userId: string;
  code: string;
}): Promise<number> {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    throw new Error('META_APP_ID and META_APP_SECRET must be set in .env');
  }

  const graphVersion = getGraphVersion();
  const tokenEndpoint = `https://graph.facebook.com/${graphVersion}/oauth/access_token`;

  // 1. Exchange code for short-lived User access token via POST body (never in URL)
  const shortLived = await postMetaForm<MetaTokenResponse>(tokenEndpoint, {
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: getMetaRedirectUri(),
    code: params.code,
  });
  if (!shortLived.access_token) {
    throw new Error('Meta OAuth did not return a user access token');
  }

  // 2. Exchange short-lived User token for 60-day long-lived User token via POST body
  const longLived = await postMetaForm<MetaTokenResponse>(tokenEndpoint, {
    grant_type: 'fb_exchange_token',
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortLived.access_token,
  });
  const longLivedUserToken = longLived.access_token || shortLived.access_token;
  const userTokenExpiresAt = longLived.expires_in
    ? new Date(Date.now() + longLived.expires_in * 1000)
    : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);

  // 3. Query connected Facebook Pages and their linked Instagram Professional accounts
  // Tokens are passed in Authorization header, never in URL
  const pagesUrl = `https://graph.facebook.com/${graphVersion}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}`;
  const pagesResp = await fetch(pagesUrl, {
    headers: { Authorization: `Bearer ${longLivedUserToken}` },
  });
  const pagesData = (await pagesResp.json()) as MetaAccountsResponse;
  if (!pagesResp.ok || pagesData.error) {
    throw new Error(
      pagesData.error?.message || `Failed to list Facebook Pages (${pagesResp.status})`
    );
  }

  const igPages = (pagesData.data ?? []).filter(
    (page) => page.instagram_business_account?.id
  );
  if (igPages.length === 0) {
    throw new Error(
      'No Instagram Professional (Business/Creator) account linked to a Facebook Page was returned.'
    );
  }

  const now = new Date();
  let upserted = 0;

  for (const page of igPages) {
    const ig = page.instagram_business_account!;
    // Page access tokens derived from a long-lived user token do not expire (expires_at = null)
    const hasPageToken = Boolean(page.access_token);
    const chosenToken = page.access_token || longLivedUserToken;
    const tokenType = hasPageToken ? 'page_token' : 'user_token';
    const expiresAt = hasPageToken ? null : userTokenExpiresAt;

    const handleRaw = ig.username || ig.name || ig.id;
    const handle = handleRaw.startsWith('@') ? handleRaw : `@${handleRaw}`;
    const displayName = ig.name || ig.username || page.name;

    await prisma.socialAccount.upsert({
      where: {
        platform_externalId: {
          platform: 'instagram',
          externalId: ig.id,
        },
      },
      update: {
        userId: params.userId,
        name: displayName,
        handle,
        avatarUrl: ig.profile_picture_url ?? null,
        accessTokenEnc: encryptToken(chosenToken),
        refreshTokenEnc: encryptToken(longLivedUserToken),
        tokenType,
        isTestingApp: false,
        expiresAt,
        lastRefreshedAt: now,
        lastError: null,
        status: 'ok',
        metadataJson: {
          pageId: page.id,
          pageName: page.name,
          loginPath: 'facebook_login',
        },
      },
      create: {
        userId: params.userId,
        platform: 'instagram',
        externalId: ig.id,
        name: displayName,
        handle,
        avatarUrl: ig.profile_picture_url ?? null,
        accessTokenEnc: encryptToken(chosenToken),
        refreshTokenEnc: encryptToken(longLivedUserToken),
        tokenType,
        isTestingApp: false,
        expiresAt,
        lastRefreshedAt: now,
        status: 'ok',
        defaultSlotIst: '19:30',
        metadataJson: {
          pageId: page.id,
          pageName: page.name,
          loginPath: 'facebook_login',
        },
      },
    });
    upserted += 1;
  }

  logger.info({ upserted }, 'Connected Instagram account(s) via Facebook Login');
  return upserted;
}

export async function refreshAccountHealth(account: SocialAccount): Promise<SocialAccount> {
  const now = new Date();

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
      const oauth2Client = createYouTubeOAuthClient();
      const refreshToken = decryptToken(account.refreshTokenEnc);
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const { credentials } = await oauth2Client.refreshAccessToken();

      const nextAccessEnc = credentials.access_token
        ? encryptToken(credentials.access_token)
        : account.accessTokenEnc;
      const nextExpiresAt = credentials.expiry_date
        ? new Date(credentials.expiry_date)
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

      logger.warn({ accountId: account.id, invalidGrant }, 'YouTube token refresh failed');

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

  // Instagram token verification (tokens always passed in Authorization header)
  try {
    const token = decryptToken(account.accessTokenEnc);
    const graphVersion = getGraphVersion();
    const res = await fetch(
      `https://graph.facebook.com/${graphVersion}/${account.externalId}?fields=id,username`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = (await res.json()) as {
      id?: string;
      error?: { message?: string; code?: number };
    };

    if (!res.ok || data.error) {
      const code = data.error?.code;
      const isRevoked = res.status === 400 || res.status === 401 || code === 190;
      return prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          status: isRevoked ? 'reconnect_needed' : account.status,
          lastError: data.error?.message || `Instagram token check failed (${res.status})`,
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
    return prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        lastError: err instanceof Error ? err.message : 'Instagram health check error',
      },
    });
  }
}
