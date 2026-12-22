'use client';

import * as React from 'react';
import type {
  AppSettings,
  DailyMetricPoint,
  HeatmapCell,
  MediaAsset,
  MusicTrack,
  PostRecord,
  PostTarget,
  SocialAccount,
} from '@/lib/types';

export interface HydratedClientState {
  accounts: SocialAccount[];
  media: MediaAsset[];
  posts: PostRecord[];
  music: MusicTrack[];
  settings: AppSettings;
  dailyMetrics: DailyMetricPoint[];
  heatmap: HeatmapCell[];
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  timezone: 'Asia/Kolkata',
  kitDir: '',
  defaultYtPrivacy: 'private',
  youtubeSlotIst: '18:00',
  instagramSlotIst: '19:30',
  weekendSlotIst: '20:30',
  alertsTelegramEnabled: false,
  alertsTelegramHandle: '',
  alertsEmailEnabled: false,
  alertsEmailAddress: '',
  autopilotEnabled: false,
  autopilotApproveFirst: true,
  missedJobPolicy: 'run_late',
};

export interface CreatePostInput {
  mediaId: string;
  title: string;
  caption: string;
  hashtags: string[];
  targets: Array<Omit<PostTarget, 'id' | 'postId' | 'attempts'>>;
}

interface AppStateContextValue {
  accounts: SocialAccount[];
  media: MediaAsset[];
  posts: PostRecord[];
  music: MusicTrack[];
  settings: AppSettings;
  dailyMetrics: DailyMetricPoint[];
  heatmap: HeatmapCell[];
  notice: string | null;
  clearNotice: () => void;
  showNotice: (msg: string) => void;
  refreshState: () => Promise<void>;
  importFromKit: () => void;
  retryTarget: (postId: string, targetId: string) => Promise<void>;
  rescheduleTarget: (
    postId: string,
    targetId: string,
    newUtcIso: string
  ) => Promise<void>;
  cancelTarget: (postId: string, targetId: string) => Promise<void>;
  createPost: (input: CreatePostInput) => Promise<void>;
  refreshAccount: (accountId: string) => Promise<void>;
  disconnectAccount: (accountId: string) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const AppStateContext = React.createContext<AppStateContextValue | null>(null);

export function AppStateProvider({
  children,
  initialState,
}: {
  children: React.ReactNode;
  initialState?: Partial<HydratedClientState>;
}) {
  const [accounts, setAccounts] = React.useState<SocialAccount[]>(
    initialState?.accounts ?? []
  );
  const [media, setMedia] = React.useState<MediaAsset[]>(
    initialState?.media ?? []
  );
  const [posts, setPosts] = React.useState<PostRecord[]>(
    initialState?.posts ?? []
  );
  const [music, setMusic] = React.useState<MusicTrack[]>(
    initialState?.music ?? []
  );
  const [settings, setSettings] = React.useState<AppSettings>(
    initialState?.settings ?? DEFAULT_APP_SETTINGS
  );
  const [dailyMetrics, setDailyMetrics] = React.useState<DailyMetricPoint[]>(
    initialState?.dailyMetrics ?? []
  );
  const [heatmap, setHeatmap] = React.useState<HeatmapCell[]>(
    initialState?.heatmap ?? []
  );
  const [notice, setNotice] = React.useState<string | null>(null);

  const showNotice = React.useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  const clearNotice = React.useCallback(() => {
    setNotice(null);
  }, []);

  const refreshState = React.useCallback(async () => {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as HydratedClientState;
    setAccounts(data.accounts);
    setMedia(data.media);
    setPosts(data.posts);
    setMusic(data.music);
    setSettings(data.settings);
    setDailyMetrics(data.dailyMetrics);
    setHeatmap(data.heatmap);
  }, []);

  const importFromKit = React.useCallback(() => {
    setNotice(
      'Kit render import is scheduled for Phase 6 (reads KIT_DIR renders into PostgreSQL & R2).'
    );
  }, []);

  const retryTarget = React.useCallback(
    async (_postId: string, targetId: string) => {
      const res = await fetch(`/api/posts/targets/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry' }),
      });
      if (!res.ok) {
        setNotice('Failed to queue retry.');
        return;
      }
      await refreshState();
      setNotice('Retry saved in database.');
    },
    [refreshState]
  );

  const rescheduleTarget = React.useCallback(
    async (_postId: string, targetId: string, newUtcIso: string) => {
      const res = await fetch(`/api/posts/targets/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reschedule', scheduledAtUtc: newUtcIso }),
      });
      if (!res.ok) {
        setNotice('Failed to update schedule.');
        return;
      }
      await refreshState();
      setNotice('Schedule updated in PostgreSQL (stored in UTC, shown in IST).');
    },
    [refreshState]
  );

  const cancelTarget = React.useCallback(
    async (_postId: string, targetId: string) => {
      const res = await fetch(`/api/posts/targets/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' }),
      });
      if (!res.ok) {
        setNotice('Failed to move target to Draft.');
        return;
      }
      await refreshState();
      setNotice('Target moved back to Draft.');
    },
    [refreshState]
  );

  const createPost = React.useCallback(
    async (input: CreatePostInput) => {
      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        setNotice('Failed to save post.');
        return;
      }
      await refreshState();
      setNotice(`Saved "${input.title}" to database.`);
    },
    [refreshState]
  );

  const refreshAccount = React.useCallback(
    async (accountId: string) => {
      const res = await fetch(`/api/accounts/${accountId}/refresh`, {
        method: 'POST',
      });
      if (!res.ok) {
        setNotice('Failed to refresh token health.');
        return;
      }
      const data = (await res.json()) as { status?: string; lastError?: string };
      await refreshState();
      if (data.status === 'reconnect_needed') {
        setNotice(data.lastError || 'Account requires OAuth reconnect.');
      } else {
        setNotice('Token health verified.');
      }
    },
    [refreshState]
  );

  const disconnectAccount = React.useCallback(
    async (accountId: string) => {
      const res = await fetch(`/api/accounts/${accountId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setNotice('Failed to disconnect account.');
        return;
      }
      await refreshState();
      setNotice('Account disconnected.');
    },
    [refreshState]
  );

  const updateSettings = React.useCallback(
    async (patch: Partial<AppSettings>) => {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        setNotice('Failed to save settings.');
        return;
      }
      await refreshState();
      setNotice('Settings saved to PostgreSQL.');
    },
    [refreshState]
  );

  const value = React.useMemo<AppStateContextValue>(
    () => ({
      accounts,
      media,
      posts,
      music,
      settings,
      dailyMetrics,
      heatmap,
      notice,
      clearNotice,
      showNotice,
      refreshState,
      importFromKit,
      retryTarget,
      rescheduleTarget,
      cancelTarget,
      createPost,
      refreshAccount,
      disconnectAccount,
      updateSettings,
    }),
    [
      accounts,
      media,
      posts,
      music,
      settings,
      dailyMetrics,
      heatmap,
      notice,
      clearNotice,
      showNotice,
      refreshState,
      importFromKit,
      retryTarget,
      rescheduleTarget,
      cancelTarget,
      createPost,
      refreshAccount,
      disconnectAccount,
      updateSettings,
    ]
  );

  return (
    <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = React.useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return ctx;
}
