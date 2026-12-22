'use client';

import * as React from 'react';
import type {
  AppSettings,
  DailyMetricPoint,
  HeatmapCell,
  MediaAsset,
  MusicTrack,
  PerAccountMetric,
  PostRecord,
  PostTarget,
  RecommendedSlotClientSummary,
  SocialAccount,
  TopPostMetric,
} from '@/lib/types';

export interface HydratedClientState {
  accounts: SocialAccount[];
  media: MediaAsset[];
  posts: PostRecord[];
  music: MusicTrack[];
  settings: AppSettings;
  dailyMetrics: DailyMetricPoint[];
  heatmap: HeatmapCell[];
  topPosts?: TopPostMetric[];
  perAccountMetrics?: PerAccountMetric[];
  recommendedSlots?: RecommendedSlotClientSummary[];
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
  autopilotMaxPerDay: 2,
  missedJobPolicy: 'run_late',
  missedGraceMinutes: 120,
};

export interface CreatePostInput {
  mediaId: string;
  title: string;
  caption: string;
  hashtags: string[];
  targets: Array<
    Omit<PostTarget, 'id' | 'postId' | 'attempts'> & {
      publishNow?: boolean;
      ytTags?: string[];
    }
  >;
}

interface AppStateContextValue {
  accounts: SocialAccount[];
  media: MediaAsset[];
  posts: PostRecord[];
  music: MusicTrack[];
  settings: AppSettings;
  dailyMetrics: DailyMetricPoint[];
  heatmap: HeatmapCell[];
  topPosts: TopPostMetric[];
  perAccountMetrics: PerAccountMetric[];
  recommendedSlots: RecommendedSlotClientSummary[];
  kitDialogOpen: boolean;
  openKitDialog: () => void;
  closeKitDialog: () => void;
  notice: string | null;
  clearNotice: () => void;
  showNotice: (msg: string) => void;
  refreshState: () => Promise<void>;
  importFromKit: () => void;
  syncAnalytics: () => Promise<void>;
  deleteMedia: (mediaId: string) => Promise<void>;
  deleteMusic: (trackId: string) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  deleteTarget: (targetId: string) => Promise<void>;
  retryTarget: (postId: string, targetId: string) => Promise<void>;
  rescheduleTarget: (
    postId: string,
    targetId: string,
    newUtcIso: string
  ) => Promise<void>;
  cancelTarget: (postId: string, targetId: string) => Promise<void>;
  createPost: (input: CreatePostInput) => Promise<boolean>;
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
  const [topPosts, setTopPosts] = React.useState<TopPostMetric[]>(
    initialState?.topPosts ?? []
  );
  const [perAccountMetrics, setPerAccountMetrics] = React.useState<
    PerAccountMetric[]
  >(initialState?.perAccountMetrics ?? []);
  const [recommendedSlots, setRecommendedSlots] = React.useState<
    RecommendedSlotClientSummary[]
  >(initialState?.recommendedSlots ?? []);
  const [kitDialogOpen, setKitDialogOpen] = React.useState(false);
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
    setTopPosts(data.topPosts ?? []);
    setPerAccountMetrics(data.perAccountMetrics ?? []);
    setRecommendedSlots(data.recommendedSlots ?? []);
  }, []);

  const hasActiveTargets = posts.some((p) =>
    p.targets.some((t) => t.status === 'uploading' || t.status === 'processing')
  );

  // A scheduled target whose time is due now or within 2 minutes is about to start.
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const hasDueSoonTargets = posts.some((p) =>
    p.targets.some(
      (t) =>
        t.status === 'scheduled' &&
        Boolean(t.scheduledAtUtc) &&
        new Date(t.scheduledAtUtc).getTime() - nowMs < 2 * 60 * 1000
    )
  );

  // Live updates without pressing F5: poll every 4 s while something is publishing or about to,
  // every 15 s otherwise. Pause while the tab is hidden and refresh as soon as it is shown again.
  const fastPoll = hasActiveTargets || hasDueSoonTargets;
  React.useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      setNowMs(Date.now());
      void refreshState();
    };
    const timer = setInterval(tick, fastPoll ? 4000 : 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [fastPoll, refreshState]);

  const openKitDialog = React.useCallback(() => {
    setKitDialogOpen(true);
  }, []);

  const closeKitDialog = React.useCallback(() => {
    setKitDialogOpen(false);
  }, []);

  const importFromKit = React.useCallback(() => {
    setKitDialogOpen(true);
  }, []);

  const syncAnalytics = React.useCallback(async () => {
    const res = await fetch('/api/analytics/sync', { method: 'POST' });
    if (!res.ok) {
      setNotice('Failed to queue analytics sync.');
      return;
    }
    setNotice('Metrics sync queued — results will appear shortly.');
    setTimeout(() => {
      void refreshState();
    }, 1500);
  }, [refreshState]);

  const deleteMedia = React.useCallback(
    async (mediaId: string) => {
      const res = await fetch(`/api/media/${mediaId}`, { method: 'DELETE' });
      if (!res.ok) {
        setNotice('Failed to delete video.');
        return;
      }
      await refreshState();
      setNotice('Video deleted from library and storage.');
    },
    [refreshState]
  );

  const deleteMusic = React.useCallback(
    async (trackId: string) => {
      const res = await fetch(`/api/music/${trackId}`, { method: 'DELETE' });
      if (!res.ok) {
        setNotice('Failed to delete audio track.');
        return;
      }
      await refreshState();
      setNotice('Audio track deleted from library and storage.');
    },
    [refreshState]
  );

  const deletePost = React.useCallback(
    async (postId: string) => {
      const res = await fetch(`/api/posts/${postId}`, { method: 'DELETE' });
      if (!res.ok) {
        setNotice('Failed to delete post.');
        return;
      }
      await refreshState();
      setNotice('Post and rendered audio variants deleted.');
    },
    [refreshState]
  );

  const deleteTarget = React.useCallback(
    async (targetId: string) => {
      const res = await fetch(`/api/posts/targets/${targetId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setNotice('Failed to delete target.');
        return;
      }
      await refreshState();
      setNotice('Target and rendered audio variant deleted.');
    },
    [refreshState]
  );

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
      setNotice('Retry queued from last saved platform step.');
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
    async (input: CreatePostInput): Promise<boolean> => {
      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setNotice(data.error || 'Failed to publish or save post.');
        return false;
      }
      await refreshState();
      setNotice(`Queued "${input.title}" for publishing.`);
      return true;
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
      topPosts,
      perAccountMetrics,
      recommendedSlots,
      kitDialogOpen,
      openKitDialog,
      closeKitDialog,
      notice,
      clearNotice,
      showNotice,
      refreshState,
      importFromKit,
      syncAnalytics,
      deleteMedia,
      deleteMusic,
      deletePost,
      deleteTarget,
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
      topPosts,
      perAccountMetrics,
      recommendedSlots,
      kitDialogOpen,
      openKitDialog,
      closeKitDialog,
      notice,
      clearNotice,
      showNotice,
      refreshState,
      importFromKit,
      syncAnalytics,
      deleteMedia,
      deleteMusic,
      deletePost,
      deleteTarget,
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
