import { create } from 'zustand';
import { backend, isTauri } from '../lib/api';
import { resolveDownloadableUrl } from '../lib/audioResolver';
import { Track } from '../types/music';
import { useAppStore } from './appStore';
import { useSettingsStore } from './settingsStore';

function buildFileStem(track: Track): string {
  const artist = track.artists.map((a) => a.name).filter(Boolean).join(' & ');
  return artist ? `${artist} - ${track.name}` : track.name;
}

function persistDownloadedTracks(map: Record<number, string>) {
  try {
    localStorage.setItem('kumone.downloads', JSON.stringify(map));
  } catch {}
  if (isTauri()) {
    void backend.saveStore('downloads', map).catch(() => {});
  }
}

export interface BatchDownloadState {
  visible: boolean;
  running: boolean;
  title: string;
  total: number;
  done: number;
  skipped: number;
  failed: number;
  currentTrackName: string;
  folderPath: string | null;
  subfolder: string | null;
  cancelled: boolean;
}

const IDLE_BATCH: BatchDownloadState = {
  visible: false,
  running: false,
  title: '',
  total: 0,
  done: 0,
  skipped: 0,
  failed: 0,
  currentTrackName: '',
  folderPath: null,
  subfolder: null,
  cancelled: false,
};

interface DownloadStore {
  downloadDir: string | null;
  activeTrackIds: Record<number, true>;
  downloadedTracks: Record<number, string>;
  batch: BatchDownloadState;
  hydrate: () => Promise<void>;
  refreshDownloadDir: () => Promise<string | null>;
  openDownloadFolder: (subfolder?: string | null) => Promise<void>;
  revealDownloadedTrack: (trackId: number) => Promise<void>;
  downloadTrack: (track: Track, opts?: { subfolder?: string; quiet?: boolean }) => Promise<'ok' | 'skipped' | 'failed'>;
  downloadPlaylist: (playlistName: string, tracks: Track[]) => Promise<void>;
  cancelBatch: () => void;
  dismissBatch: () => void;
}

let activeBatchAbort: AbortController | null = null;

export const useDownloadStore = create<DownloadStore>((set, get) => ({
  downloadDir: null,
  activeTrackIds: {},
  downloadedTracks: {},
  batch: IDLE_BATCH,

  hydrate: async () => {
    let loaded: Record<string, string> | null = null;
    if (isTauri()) {
      loaded = await backend.loadStore<Record<string, string>>('downloads').catch(() => null);
    }
    if (!loaded) {
      try {
        const raw = localStorage.getItem('kumone.downloads');
        if (raw) loaded = JSON.parse(raw);
      } catch {}
    }
    if (loaded && typeof loaded === 'object') {
      const normalized: Record<number, string> = {};
      for (const [k, v] of Object.entries(loaded)) {
        const id = Number(k);
        if (Number.isFinite(id) && typeof v === 'string' && v.trim()) {
          normalized[id] = v;
        }
      }
      set({ downloadedTracks: normalized });
    }
    await get().refreshDownloadDir();
  },

  refreshDownloadDir: async () => {
    if (!isTauri()) return null;
    try {
      const custom = useSettingsStore.getState().customDownloadDir || null;
      const dir = await backend.getDownloadDir(custom);
      set({ downloadDir: dir });
      return dir;
    } catch {
      return null;
    }
  },

  openDownloadFolder: async (subfolder) => {
    if (!isTauri()) return;
    try {
      const custom = useSettingsStore.getState().customDownloadDir || null;
      await backend.openDownloadDir(subfolder ?? null, custom);
    } catch (e: any) {
      useAppStore.getState().toast(typeof e === 'string' ? e : e?.message || '无法打开下载目录', 'error');
    }
  },

  revealDownloadedTrack: async (trackId) => {
    const app = useAppStore.getState();
    const path = get().downloadedTracks[trackId];
    if (!path || !isTauri()) {
      await get().openDownloadFolder(null);
      return;
    }
    try {
      const found = await backend.revealDownloadedFile(path);
      if (!found) {
        const next = { ...get().downloadedTracks };
        delete next[trackId];
        set({ downloadedTracks: next });
        persistDownloadedTracks(next);
        app.toast('本地文件已不存在，已重置下载状态，可重新下载', 'info');
      }
    } catch (e: any) {
      app.toast(typeof e === 'string' ? e : e?.message || '无法打开文件位置', 'error');
    }
  },

  downloadTrack: async (track, opts) => {
    const app = useAppStore.getState();
    if (!isTauri()) {
      app.toast('下载功能仅在桌面端可用', 'info');
      return 'failed';
    }
    if (get().activeTrackIds[track.id]) {
      if (!opts?.quiet) app.toast(`正在下载：${track.name}`, 'info');
      return 'skipped';
    }

    set((s) => ({ activeTrackIds: { ...s.activeTrackIds, [track.id]: true } }));
    try {
      if (!opts?.quiet) {
        app.toast(`开始下载：${track.name}`, 'info');
      }
      const resolved = await resolveDownloadableUrl(track, { timeoutMs: 10_000 });
      if (!resolved) {
        if (!opts?.quiet) app.toast(`下载失败（无可用音源）：${track.name}`, 'error');
        return 'failed';
      }
      const custom = useSettingsStore.getState().customDownloadDir || null;
      const result = await backend.downloadAudioFile({
        url: resolved.url,
        fileStem: buildFileStem(track),
        subfolder: opts?.subfolder ?? null,
        customDir: custom,
      });

      const nextDownloaded = { ...get().downloadedTracks, [track.id]: result.path };
      set((s) => ({
        downloadedTracks: nextDownloaded,
        downloadDir: !opts?.subfolder ? result.folderPath : s.downloadDir,
      }));
      persistDownloadedTracks(nextDownloaded);

      if (result.skipped) {
        if (!opts?.quiet) app.toast(`已存在，已跳过：${result.fileName}`, 'info');
        return 'skipped';
      }
      if (!opts?.quiet) app.toast(`下载完成：${result.fileName}`, 'success');
      return 'ok';
    } catch (e: any) {
      if (!opts?.quiet) {
        app.toast(`下载失败：${typeof e === 'string' ? e : e?.message || track.name}`, 'error');
      }
      return 'failed';
    } finally {
      set((s) => {
        const next = { ...s.activeTrackIds };
        delete next[track.id];
        return { activeTrackIds: next };
      });
    }
  },

  downloadPlaylist: async (playlistName, tracks) => {
    const app = useAppStore.getState();
    if (!isTauri()) {
      app.toast('下载功能仅在桌面端可用', 'info');
      return;
    }
    if (tracks.length === 0) {
      app.toast('歌单里没有可下载的歌曲', 'info');
      return;
    }
    if (get().batch.running) {
      app.toast('当前已有歌单下载任务在进行中', 'info');
      return;
    }

    const controller = new AbortController();
    activeBatchAbort = controller;

    const subfolder = playlistName.trim() || '未命名歌单';
    set({
      batch: {
        visible: true,
        running: true,
        title: subfolder,
        total: tracks.length,
        done: 0,
        skipped: 0,
        failed: 0,
        currentTrackName: tracks[0]?.name ?? '',
        folderPath: null,
        subfolder,
        cancelled: false,
      },
    });

    const CONCURRENCY = 2;
    let nextIndex = 0;

    const worker = async () => {
      while (!controller.signal.aborted) {
        const idx = nextIndex;
        nextIndex += 1;
        if (idx >= tracks.length) break;
        const track = tracks[idx];
        set((s) => ({
          batch: { ...s.batch, currentTrackName: track.name },
        }));

        try {
          const resolved = await resolveDownloadableUrl(track, {
            timeoutMs: 9_000,
            signal: controller.signal,
          });
          if (controller.signal.aborted) break;
          if (!resolved) {
            set((s) => ({
              batch: { ...s.batch, done: s.batch.done + 1, failed: s.batch.failed + 1 },
            }));
            continue;
          }
          const custom = useSettingsStore.getState().customDownloadDir || null;
          const result = await backend.downloadAudioFile({
            url: resolved.url,
            fileStem: buildFileStem(track),
            subfolder,
            customDir: custom,
          });
          const nextDownloaded = { ...get().downloadedTracks, [track.id]: result.path };
          persistDownloadedTracks(nextDownloaded);
          set((s) => ({
            downloadedTracks: nextDownloaded,
            batch: {
              ...s.batch,
              done: s.batch.done + 1,
              skipped: s.batch.skipped + (result.skipped ? 1 : 0),
              folderPath: result.folderPath || s.batch.folderPath,
            },
          }));
        } catch {
          if (controller.signal.aborted) break;
          set((s) => ({
            batch: { ...s.batch, done: s.batch.done + 1, failed: s.batch.failed + 1 },
          }));
        }
      }
    };

    try {
      const workers = Array.from({ length: Math.min(CONCURRENCY, tracks.length) }, () => worker());
      await Promise.all(workers);
    } finally {
      if (activeBatchAbort === controller) {
        activeBatchAbort = null;
      }
    }

    const finalBatch = get().batch;
    const cancelled = controller.signal.aborted;
    set((s) => ({
      batch: {
        ...s.batch,
        running: false,
        cancelled,
      },
    }));

    if (cancelled) {
      app.toast(`已取消下载「${subfolder}」（已完成 ${finalBatch.done}/${finalBatch.total}）`, 'info');
    } else {
      const okCount = Math.max(0, finalBatch.done - finalBatch.failed - finalBatch.skipped);
      app.toast(
        `「${subfolder}」下载结束：成功 ${okCount}，跳过 ${finalBatch.skipped}，失败 ${finalBatch.failed}`,
        finalBatch.failed > 0 && okCount === 0 ? 'error' : 'success'
      );
    }
  },

  cancelBatch: () => {
    if (activeBatchAbort) {
      activeBatchAbort.abort();
    }
  },

  dismissBatch: () => {
    if (!get().batch.running) {
      set({ batch: IDLE_BATCH });
    }
  },
}));
