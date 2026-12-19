import { create } from 'zustand';
import { backend, isTauri, musicApi } from '../lib/api';
import {
  normalizePlaylistSummary,
  PlaylistSummary,
  Route,
  Track,
  UserProfile,
} from '../types/music';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface AppStore {
  upstreamChecked: boolean;
  upstreamConfigured: boolean;
  authChecked: boolean;
  profile: UserProfile | null;
  likedPlaylistId: number | null;
  likedIds: Set<number>;
  createdPlaylists: PlaylistSummary[];
  subscribedPlaylists: PlaylistSummary[];
  history: Route[];
  historyIndex: number;
  sidebarOpen: boolean;
  rightPanel: 'none' | 'lyrics' | 'queue';
  nowPlayingOpen: boolean;
  loginOpen: boolean;
  settingsOpen: boolean;
  eqOpen: boolean;
  commentsTrack: Track | null;
  addToPlaylistTrack: Track | null;
  searchHistory: string[];
  toasts: ToastItem[];
  libraryVersion: number;

  // Actions
  bootstrap: () => Promise<void>;
  setUpstreamConfigured: (configured: boolean) => void;
  refreshAccount: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  toggleLike: (trackId: number) => Promise<void>;
  logout: () => Promise<void>;
  navigate: (route: Route) => void;
  goBack: () => void;
  goForward: () => void;
  setSidebarOpen: (open: boolean) => void;
  setRightPanel: (panel: 'none' | 'lyrics' | 'queue') => void;
  setNowPlayingOpen: (open: boolean) => void;
  setLoginOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setEqOpen: (open: boolean) => void;
  setCommentsTrack: (track: Track | null) => void;
  setAddToPlaylistTrack: (track: Track | null) => void;
  addSearchHistory: (q: string) => void;
  clearSearchHistory: () => void;
  toast: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: number) => void;
  bumpLibraryVersion: () => void;
}

let toastSeq = 1;

function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem('kumone.searchHistory');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 20);
    }
  } catch {}
  return [];
}

export const useAppStore = create<AppStore>((set, get) => ({
  upstreamChecked: false,
  upstreamConfigured: false,
  authChecked: false,
  profile: null,
  likedPlaylistId: null,
  likedIds: new Set(),
  createdPlaylists: [],
  subscribedPlaylists: [],
  history: [{ page: 'home' }],
  historyIndex: 0,
  sidebarOpen: true,
  rightPanel: 'none',
  nowPlayingOpen: false,
  loginOpen: false,
  settingsOpen: false,
  eqOpen: false,
  commentsTrack: null,
  addToPlaylistTrack: null,
  searchHistory: loadSearchHistory(),
  toasts: [],
  libraryVersion: 0,

  bootstrap: async () => {
    if (!isTauri()) {
      set({ upstreamChecked: true, upstreamConfigured: true, authChecked: true });
      return;
    }
    try {
      const status = await backend.upstreamStatus();
      set({ upstreamChecked: true, upstreamConfigured: status.configured });
      if (status.configured) {
        await get().refreshAccount();
        void backend.refreshLogin().catch(() => {});
      } else {
        set({ authChecked: true });
      }
    } catch {
      set({ upstreamChecked: true, upstreamConfigured: false, authChecked: true });
    }
  },

  setUpstreamConfigured: (configured) => {
    set({ upstreamConfigured: configured, authChecked: true });
    if (configured) {
      void get().refreshAccount();
    } else {
      set({
        profile: null,
        likedPlaylistId: null,
        likedIds: new Set(),
        createdPlaylists: [],
        subscribedPlaylists: [],
      });
    }
  },

  refreshAccount: async () => {
    if (!isTauri()) return;
    try {
      const res = await backend.account();
      if (res.profile && res.profile.userId) {
        set({ profile: res.profile as UserProfile, authChecked: true });
        await get().refreshLibrary();
      } else {
        set({
          profile: null,
          likedPlaylistId: null,
          likedIds: new Set(),
          createdPlaylists: [],
          subscribedPlaylists: [],
          authChecked: true,
        });
      }
    } catch {
      set({ authChecked: true });
    }
  },

  refreshLibrary: async () => {
    const profile = get().profile;
    if (!profile || !isTauri()) return;
    try {
      const [playlistsRaw, likesRaw] = await Promise.all([
        musicApi.userPlaylists(profile.userId).catch(() => []),
        musicApi.likedTrackIDs(profile.userId).catch(() => []),
      ]);
      const all = (playlistsRaw as any[]).map(normalizePlaylistSummary);
      const liked = all.find((p) => p.specialType === 5 && p.creator?.userId === profile.userId);
      const created = all.filter((p) => p.creator?.userId === profile.userId && p.id !== liked?.id);
      const subscribed = all.filter((p) => p.creator?.userId !== profile.userId);
      set({
        likedPlaylistId: liked?.id ?? null,
        createdPlaylists: created,
        subscribedPlaylists: subscribed,
        likedIds: new Set((likesRaw as number[]) ?? []),
        libraryVersion: get().libraryVersion + 1,
      });
    } catch {}
  },

  toggleLike: async (trackId) => {
    const { profile, likedIds, toast } = get();
    if (!profile) {
      set({ loginOpen: true });
      return;
    }
    const willLike = !likedIds.has(trackId);
    const next = new Set(likedIds);
    if (willLike) next.add(trackId);
    else next.delete(trackId);
    set({ likedIds: next });
    try {
      await musicApi.likeTrack(trackId, willLike);
      toast(willLike ? '已添加到我喜欢的音乐' : '已取消喜欢', 'success');
    } catch (e: any) {
      set({ likedIds });
      toast(e?.message || '操作失败', 'error');
    }
  },

  logout: async () => {
    if (isTauri()) {
      await backend.logout().catch(() => {});
    }
    set({
      profile: null,
      likedPlaylistId: null,
      likedIds: new Set(),
      createdPlaylists: [],
      subscribedPlaylists: [],
      libraryVersion: get().libraryVersion + 1,
    });
    get().toast('已退出登录', 'info');
  },

  navigate: (route) => {
    const { history, historyIndex } = get();
    const cur = history[historyIndex];
    if (cur && JSON.stringify(cur) === JSON.stringify(route)) return;
    const next = history.slice(0, historyIndex + 1);
    next.push(route);
    set({ history: next, historyIndex: next.length - 1, nowPlayingOpen: false });
  },

  goBack: () => {
    const { historyIndex } = get();
    if (historyIndex > 0) set({ historyIndex: historyIndex - 1 });
  },

  goForward: () => {
    const { history, historyIndex } = get();
    if (historyIndex < history.length - 1) set({ historyIndex: historyIndex + 1 });
  },

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setRightPanel: (rightPanel) => set({ rightPanel }),
  setNowPlayingOpen: (nowPlayingOpen) => set({ nowPlayingOpen }),
  setLoginOpen: (loginOpen) => set({ loginOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setEqOpen: (eqOpen) => set({ eqOpen }),
  setCommentsTrack: (commentsTrack) => set({ commentsTrack }),
  setAddToPlaylistTrack: (addToPlaylistTrack) => set({ addToPlaylistTrack }),

  addSearchHistory: (q) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const next = [trimmed, ...get().searchHistory.filter((i) => i !== trimmed)].slice(0, 20);
    set({ searchHistory: next });
    try {
      localStorage.setItem('kumone.searchHistory', JSON.stringify(next));
    } catch {}
  },

  clearSearchHistory: () => {
    set({ searchHistory: [] });
    try {
      localStorage.removeItem('kumone.searchHistory');
    } catch {}
  },

  toast: (message, kind = 'info') => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
    setTimeout(() => get().dismissToast(id), 3200);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  bumpLibraryVersion: () => set((s) => ({ libraryVersion: s.libraryVersion + 1 })),
}));

export function currentRoute(state: Pick<AppStore, 'history' | 'historyIndex'>): Route {
  return state.history[state.historyIndex] ?? { page: 'home' };
}
