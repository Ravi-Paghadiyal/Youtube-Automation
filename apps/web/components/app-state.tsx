'use client';

import * as React from 'react';
import {
  MOCK_ACCOUNTS,
  MOCK_MEDIA,
  MOCK_MUSIC,
  MOCK_POSTS,
  MOCK_SETTINGS,
} from '@/mock';
import type {
  AppSettings,
  MediaAsset,
  MusicTrack,
  PostRecord,
  PostTarget,
  SocialAccount,
} from '@/lib/types';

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
  notice: string | null;
  clearNotice: () => void;
  showNotice: (msg: string) => void;
  importFromKit: () => MediaAsset;
  retryTarget: (postId: string, targetId: string) => void;
  rescheduleTarget: (postId: string, targetId: string, newUtcIso: string) => void;
  cancelTarget: (postId: string, targetId: string) => void;
  createPost: (input: CreatePostInput) => PostRecord;
  reconnectAccount: (accountId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const AppStateContext = React.createContext<AppStateContextValue | null>(null);

const KIT_IMPORT_POOL: Array<Omit<MediaAsset, 'id' | 'createdAtUtc'>> = [
  {
    title: 'How Mumbai’s Dabbawalas Never Miss a Tiffin',
    source: 'kit',
    kitReelName: 'dabbawala-1890',
    durationSec: 56,
    width: 1080,
    height: 1920,
    sizeMb: 86.2,
    posterBg: '#FFD23F',
    posterAccent: '#7CC4FF',
    hookLine: 'Zero GPS, zero app, 99.9999% accuracy since 1890...',
    suggestedCopy: {
      ytTitle: 'The 1890 Coding System Behind Mumbai Dabbawalas #Shorts',
      ytDescription:
        'How color-coded dabba lids built a Six Sigma logistics network in Mumbai.',
      ytTags: ['mumbai', 'dabbawala', 'logistics', 'shorts'],
      igCaption:
        'Bina app aur bina GPS ke 2 lakh tiffin roz time par kaise pahunchte hain? 1890 ki story.',
      igHashtags: ['#mumbai', '#dabbawala', '#originstory', '#india'],
    },
  },
  {
    title: 'Why Cricket Balls Are Red & White',
    source: 'kit',
    kitReelName: 'cricket-ball-color',
    durationSec: 47,
    width: 1080,
    height: 1920,
    sizeMb: 71.4,
    posterBg: '#FF6B6B',
    posterAccent: '#FFF6E5',
    hookLine: '1977 ki ek raat ne white ball ko birth diya...',
    suggestedCopy: {
      ytTitle: 'Why Test Matches Use Red Balls & ODIs Use White #Shorts',
      ytDescription: 'The floodlight problem of 1977 that changed cricket forever.',
      ytTags: ['cricket', 'sports', 'history', 'shorts'],
      igCaption:
        'Floodlights ke neeche red ball dikhti nahi thi — tab aayi iconic white leather ball.',
      igHashtags: ['#cricket', '#sportsfacts', '#originstory', '#reels'],
    },
  },
];

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = React.useState<SocialAccount[]>(MOCK_ACCOUNTS);
  const [media, setMedia] = React.useState<MediaAsset[]>(MOCK_MEDIA);
  const [posts, setPosts] = React.useState<PostRecord[]>(MOCK_POSTS);
  const [music] = React.useState<MusicTrack[]>(MOCK_MUSIC);
  const [settings, setSettings] = React.useState<AppSettings>(MOCK_SETTINGS);
  const [notice, setNotice] = React.useState<string | null>(null);
  const kitCounterRef = React.useRef(0);

  const showNotice = React.useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  const clearNotice = React.useCallback(() => {
    setNotice(null);
  }, []);

  const importFromKit = React.useCallback(() => {
    const template = KIT_IMPORT_POOL[kitCounterRef.current % KIT_IMPORT_POOL.length];
    kitCounterRef.current += 1;
    const newAsset: MediaAsset = {
      ...template,
      id: `media-kit-${Date.now()}-${kitCounterRef.current}`,
      createdAtUtc: new Date().toISOString(),
    };
    setMedia((prev) => [newAsset, ...prev]);
    setNotice(
      `Imported "${newAsset.title}" from origin-paper-kit (${newAsset.kitReelName}).`
    );
    return newAsset;
  }, []);

  const retryTarget = React.useCallback((postId: string, targetId: string) => {
    setPosts((prev) =>
      prev.map((post) =>
        post.id !== postId
          ? post
          : {
              ...post,
              targets: post.targets.map((tgt) =>
                tgt.id !== targetId
                  ? tgt
                  : {
                      ...tgt,
                      status: 'processing',
                      error: undefined,
                      attempts: tgt.attempts + 1,
                    }
              ),
            }
      )
    );
    setNotice('Retry queued from last saved platform step (idempotent resume).');
  }, []);

  const rescheduleTarget = React.useCallback(
    (postId: string, targetId: string, newUtcIso: string) => {
      setPosts((prev) =>
        prev.map((post) =>
          post.id !== postId
            ? post
            : {
                ...post,
                targets: post.targets.map((tgt) =>
                  tgt.id !== targetId
                    ? tgt
                    : {
                        ...tgt,
                        scheduledAtUtc: newUtcIso,
                        status: tgt.status === 'draft' ? 'scheduled' : tgt.status,
                      }
                ),
              }
        )
      );
      setNotice('Schedule time updated (stored in UTC, shown in IST).');
    },
    []
  );

  const cancelTarget = React.useCallback((postId: string, targetId: string) => {
    setPosts((prev) =>
      prev.map((post) =>
        post.id !== postId
          ? post
          : {
              ...post,
              targets: post.targets.map((tgt) =>
                tgt.id !== targetId ? tgt : { ...tgt, status: 'draft' }
              ),
            }
      )
    );
    setNotice('Target moved back to Draft.');
  }, []);

  const createPost = React.useCallback((input: CreatePostInput) => {
    const postId = `post-${Date.now()}`;
    const newPost: PostRecord = {
      id: postId,
      mediaId: input.mediaId,
      title: input.title,
      caption: input.caption,
      hashtags: input.hashtags,
      createdAtUtc: new Date().toISOString(),
      targets: input.targets.map((t, idx) => ({
        ...t,
        id: `tgt-${postId}-${idx}`,
        postId,
        attempts: 0,
      })),
    };
    setPosts((prev) => [newPost, ...prev]);
    setNotice(
      `Queued "${newPost.title}" for ${newPost.targets.length} account(s) (sample state).`
    );
    return newPost;
  }, []);

  const reconnectAccount = React.useCallback((accountId: string) => {
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id !== accountId
          ? acc
          : {
              ...acc,
              status: 'ok',
              daysUntilExpiry: acc.platform === 'instagram' ? 60 : 7,
            }
      )
    );
    setNotice('OAuth reconnect simulated — token health marked Healthy.');
  }, []);

  const updateSettings = React.useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    setNotice('Settings saved in session state.');
  }, []);

  const value = React.useMemo<AppStateContextValue>(
    () => ({
      accounts,
      media,
      posts,
      music,
      settings,
      notice,
      clearNotice,
      showNotice,
      importFromKit,
      retryTarget,
      rescheduleTarget,
      cancelTarget,
      createPost,
      reconnectAccount,
      updateSettings,
    }),
    [
      accounts,
      media,
      posts,
      music,
      settings,
      notice,
      clearNotice,
      showNotice,
      importFromKit,
      retryTarget,
      rescheduleTarget,
      cancelTarget,
      createPost,
      reconnectAccount,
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
