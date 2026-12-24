import { create } from 'zustand';
import { backend, isTauri, musicApi } from '../lib/api';
import { audioEngine } from '../lib/audioEngine';
import { activeLyricIndex, parseLyricsResponse } from '../lib/lyrics';
import { normalizeTrack, ParsedLyrics, RepeatMode, Track } from '../types/music';
import { useAppStore } from './appStore';
import { useCustomSourceStore } from './customSourceStore';
import { useSettingsStore } from './settingsStore';
import { customSourceHost } from '../lib/customSourceHost';

interface PlayerStore {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  sourceId: number;
  isPlaying: boolean;
  isLoading: boolean;
  isFM: boolean;
  isHeartbeat: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  actualQuality: string | null;
  unblockedSource: string | null;
  isTrial: boolean;
  lyrics: ParsedLyrics;
  activeLyricIdx: number;
  sleepTimerEnd: number | null; // epoch ms
  coverColors: [string, string];

  // Actions
  init: () => Promise<void>;
  playTrack: (track: Track, queue?: Track[], sourceId?: number, opts?: { fm?: boolean; heartbeat?: boolean }) => Promise<void>;
  playAtIndex: (index: number, opts?: PlayAtIndexOptions) => Promise<void>;
  playNext: (autoAdvance?: boolean) => Promise<void>;
  playPrev: () => Promise<void>;
  togglePlay: () => Promise<void>;
  seek: (time: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  insertNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  startPersonalFM: () => Promise<void>;
  trashCurrentFM: () => Promise<void>;
  startHeartbeat: () => Promise<void>;
  setSleepTimer: (minutes: number | null) => void;
  setCoverColors: (colors: [string, string]) => void;
  pushDesktopLyrics: () => void;
}

interface PlayAtIndexOptions {
  autoAdvance?: boolean;
  attempt?: number;
  failedUrls?: Set<string>;
}

interface AutoAttemptContext {
  gen: number;
  index: number;
  trackName: string;
  attempt: number;
  maxRetries: number;
  timeoutSec: number;
  failedUrls: Set<string>;
  currentUrl: string | null;
  settled: boolean;
}

let audioListenersAttached = false;
let sleepTimerHandle: ReturnType<typeof setInterval> | null = null;
let scrobbleStartedFor: number | null = null;
let scrobbleFinishedFor: number | null = null;
let loadGeneration = 0;
let activeRaceAbort: AbortController | null = null;
let activeWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
let activeAutoAttempt: AutoAttemptContext | null = null;
let suppressPauseUntil = 0;

function clearAutoWatchdog() {
  if (activeWatchdogTimer !== null) {
    clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  activeAutoAttempt = null;
}

function resetAudioSafely() {
  suppressPauseUntil = Date.now() + 250;
  audioEngine.reset();
}

function triggerAutoRetry(reason: 'timeout' | 'error' | 'no_url' | 'play_failed') {
  const ctx = activeAutoAttempt;
  if (!ctx || ctx.settled || ctx.gen !== loadGeneration) return;
  ctx.settled = true;

  if (activeWatchdogTimer !== null) {
    clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  activeAutoAttempt = null;

  if (activeRaceAbort) {
    activeRaceAbort.abort();
    activeRaceAbort = null;
  }

  if (ctx.currentUrl) {
    ctx.failedUrls.add(ctx.currentUrl);
  }

  resetAudioSafely();

  if (ctx.attempt < ctx.maxRetries) {
    const nextAttempt = ctx.attempt + 1;
    const msg =
      reason === 'timeout'
        ? `加载超时，正在重载 (${nextAttempt}/${ctx.maxRetries})：${ctx.trackName}`
        : `播放失败，正在重载 (${nextAttempt}/${ctx.maxRetries})：${ctx.trackName}`;
    useAppStore.getState().toast(msg, 'info');
    void usePlayerStore.getState().playAtIndex(ctx.index, {
      autoAdvance: true,
      attempt: nextAttempt,
      failedUrls: ctx.failedUrls,
    });
    return;
  }

  usePlayerStore.setState({ isLoading: false, isPlaying: false });
  const finalMsg =
    ctx.maxRetries > 0
      ? `无法播放（已重载 ${ctx.maxRetries} 次）：${ctx.trackName}`
      : `无法播放：${ctx.trackName}`;
  useAppStore.getState().toast(finalMsg, 'error');
}

const RACE_BATCH_SIZE = 20;
const RACE_PER_SOURCE_TIMEOUT_MS = 10_000;

interface RaceCandidate {
  sourceId: string;
  displayName: string;
  isCustom: boolean;
  run: (signal: AbortSignal) => Promise<string | null>;
}

interface RaceWinner {
  sourceId: string;
  displayName: string;
  isCustom: boolean;
  url: string;
  latencyMs: number;
}

function raceFirstSource(
  batch: RaceCandidate[],
  parentSignal: AbortSignal,
  excludedUrls?: Set<string>
): Promise<RaceWinner | null> {
  if (batch.length === 0 || parentSignal.aborted) return Promise.resolve(null);

  const batchAbort = new AbortController();
  const onParentAbort = () => batchAbort.abort();
  parentSignal.addEventListener('abort', onParentAbort, { once: true });

  return new Promise<RaceWinner | null>((resolve) => {
    let settled = false;
    let remaining = batch.length;
    let fallbackWinner: RaceWinner | null = null;

    const finish = (winner: RaceWinner | null) => {
      if (settled) return;
      settled = true;
      parentSignal.removeEventListener('abort', onParentAbort);
      if (winner) {
        batchAbort.abort();
      }
      resolve(winner);
    };

    for (const candidate of batch) {
      const start = performance.now();
      candidate
        .run(batchAbort.signal)
        .then((url) => {
          const latencyMs = Math.round(performance.now() - start);
          if (!settled && url && /^https?:\/\//i.test(url)) {
            const winner: RaceWinner = {
              sourceId: candidate.sourceId,
              displayName: candidate.displayName,
              isCustom: candidate.isCustom,
              url,
              latencyMs,
            };
            if (!excludedUrls || !excludedUrls.has(url)) {
              finish(winner);
              return;
            }
            if (!fallbackWinner) {
              fallbackWinner = winner;
            }
          }
          remaining -= 1;
          if (remaining === 0) finish(fallbackWinner);
        })
        .catch(() => {
          remaining -= 1;
          if (remaining === 0) finish(fallbackWinner);
        });
    }
  });
}

function persistSession(state: PlayerStore) {
  const payload = {
    queue: state.queue.slice(0, 200),
    currentIndex: state.currentIndex,
    currentTime: state.currentTime,
    volume: state.volume,
    shuffle: state.shuffle,
    repeat: state.repeat,
  };
  try {
    localStorage.setItem('kumone.session', JSON.stringify(payload));
  } catch {}
  if (isTauri()) {
    void backend.saveStore('session', payload).catch(() => {});
  }
}

function qualityLabel(level: string | null | undefined): string | null {
  switch (level) {
    case 'standard': return '标准';
    case 'higher': return '较高';
    case 'exhigh': return '极高';
    case 'lossless': return 'FLAC';
    case 'hires': return 'Hi-Res';
    case 'sky': return '沉浸环绕';
    default: return level ? level.toUpperCase() : null;
  }
}

export const usePlayerStore = create<PlayerStore>((set, get) => ({
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  sourceId: 0,
  isPlaying: false,
  isLoading: false,
  isFM: false,
  isHeartbeat: false,
  currentTime: 0,
  duration: 0,
  volume: 0.78,
  muted: false,
  shuffle: false,
  repeat: 'all',
  actualQuality: null,
  unblockedSource: null,
  isTrial: false,
  lyrics: { lines: [], isInstrumental: false, isSynced: true },
  activeLyricIdx: -1,
  sleepTimerEnd: null,
  coverColors: ['#2C2E3B', '#16171E'],

  init: async () => {
    // Restore session
    let saved: any = null;
    if (isTauri()) saved = await backend.loadStore('session').catch(() => null);
    if (!saved) {
      try {
        const raw = localStorage.getItem('kumone.session');
        if (raw) saved = JSON.parse(raw);
      } catch {}
    }
    if (saved) {
      const vol = typeof saved.volume === 'number' ? saved.volume : 0.78;
      audioEngine.setVolume(vol);
      const q: Track[] = Array.isArray(saved.queue) ? saved.queue : [];
      const idx =
        typeof saved.currentIndex === 'number' && saved.currentIndex >= 0 && saved.currentIndex < q.length
          ? saved.currentIndex
          : q.length > 0
            ? 0
            : -1;
      set({
        queue: q,
        currentIndex: idx,
        currentTrack: idx >= 0 ? q[idx] : null,
        volume: vol,
        shuffle: Boolean(saved.shuffle),
        repeat: saved.repeat === 'one' || saved.repeat === 'off' ? saved.repeat : 'all',
        duration: idx >= 0 ? q[idx].durationMS / 1000 : 0,
      });
      if (idx >= 0 && q[idx]?.id && isTauri()) {
        backend.songLyric(q[idx].id).then((raw) => {
          set({ lyrics: parseLyricsResponse(raw) });
        }).catch(() => {});
      }
    }

    if (!audioListenersAttached) {
      audioListenersAttached = true;
      const audio = audioEngine.element;

      audio.addEventListener('timeupdate', () => {
        const t = audio.currentTime || 0;
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : get().duration;
        const st = get();
        const nextIdx = activeLyricIndex(st.lyrics, t);
        if (t > 0.15 && !audio.paused && activeAutoAttempt && activeAutoAttempt.gen === loadGeneration) {
          clearAutoWatchdog();
          if (st.isLoading) set({ isLoading: false });
        }
        set({ currentTime: t, duration: dur, activeLyricIdx: nextIdx });
        st.pushDesktopLyrics();

        // Scrobble finish when >= 60% or >= 120s listened
        const settings = useSettingsStore.getState();
        if (
          settings.scrobbleEnabled &&
          isTauri() &&
          st.currentTrack &&
          !st.currentTrack.programID &&
          scrobbleFinishedFor !== st.currentTrack.id &&
          dur > 20 &&
          (t >= Math.min(dur * 0.6, 120))
        ) {
          scrobbleFinishedFor = st.currentTrack.id;
          void backend.scrobbleFinish(st.currentTrack.id, st.sourceId, Math.floor(t)).catch(() => {});
        }
      });

      audio.addEventListener('play', () => {
        set({ isPlaying: true });
        if (isTauri()) void backend.updateMediaPlayback(true, audio.currentTime || 0).catch(() => {});
        get().pushDesktopLyrics();
      });

      audio.addEventListener('playing', () => {
        if (activeAutoAttempt && activeAutoAttempt.gen === loadGeneration) {
          clearAutoWatchdog();
        }
        set({ isPlaying: true, isLoading: false });
        if (isTauri()) void backend.updateMediaPlayback(true, audio.currentTime || 0).catch(() => {});
        get().pushDesktopLyrics();
      });

      audio.addEventListener('pause', () => {
        if (
          activeAutoAttempt &&
          activeAutoAttempt.gen === loadGeneration &&
          activeAutoAttempt.currentUrl !== null &&
          audio.getAttribute('src') &&
          Date.now() > suppressPauseUntil
        ) {
          clearAutoWatchdog();
          set({ isLoading: false });
        }
        set({ isPlaying: false });
        if (isTauri()) void backend.updateMediaPlayback(false, audio.currentTime || 0).catch(() => {});
        persistSession(get());
        get().pushDesktopLyrics();
      });

      audio.addEventListener('ended', () => {
        const st = get();
        if (st.repeat === 'one') {
          audioEngine.seek(0);
          void audioEngine.resume().catch(() => {
            void get().playAtIndex(st.currentIndex, { autoAdvance: true });
          });
        } else {
          void st.playNext(true);
        }
      });

      audio.addEventListener('error', () => {
        if (!audio.getAttribute('src')) return;
        const st = get();
        if (activeAutoAttempt && activeAutoAttempt.gen === loadGeneration && !activeAutoAttempt.settled) {
          triggerAutoRetry('error');
          return;
        }
        if (st.currentTrack && !st.isLoading) {
          useAppStore.getState().toast(`播放出错：${st.currentTrack.name}`, 'error');
        }
      });
    }

    if (!sleepTimerHandle) {
      sleepTimerHandle = setInterval(() => {
        const end = get().sleepTimerEnd;
        if (end && Date.now() >= end) {
          audioEngine.pause();
          set({ sleepTimerEnd: null });
          useAppStore.getState().toast('定时关闭已触发，播放已暂停', 'info');
        }
      }, 1000);
    }
  },

  playTrack: async (track, queue, sourceId = 0, opts) => {
    const newQueue = queue && queue.length > 0 ? queue : [track];
    const idx = Math.max(0, newQueue.findIndex((t) => t.id === track.id));
    set({
      queue: newQueue,
      currentIndex: idx,
      sourceId,
      isFM: Boolean(opts?.fm),
      isHeartbeat: Boolean(opts?.heartbeat),
    });
    await get().playAtIndex(idx);
  },

  playAtIndex: async (index, opts) => {
    const st = get();
    if (index < 0 || index >= st.queue.length) return;
    const track = st.queue[index];
    const autoAdvance = Boolean(opts?.autoAdvance);
    const attempt = opts?.attempt ?? 0;
    const failedUrls = opts?.failedUrls ?? new Set<string>();

    const gen = ++loadGeneration;
    clearAutoWatchdog();
    if (activeRaceAbort) {
      activeRaceAbort.abort();
      activeRaceAbort = null;
    }
    resetAudioSafely();

    const settings = useSettingsStore.getState();
    const maxRetries = Math.max(0, Math.min(10, Math.round(settings.autoNextRetryCount ?? 3)));
    const timeoutSec = Math.max(2, Math.min(30, Math.round(settings.autoNextRetryTimeoutSec ?? 5)));
    const attemptTimeoutMs = autoAdvance ? timeoutSec * 1000 : RACE_PER_SOURCE_TIMEOUT_MS;

    let attemptCtx: AutoAttemptContext | null = null;
    if (autoAdvance) {
      attemptCtx = {
        gen,
        index,
        trackName: track.name,
        attempt,
        maxRetries,
        timeoutSec,
        failedUrls,
        currentUrl: null,
        settled: false,
      };
      activeAutoAttempt = attemptCtx;
      activeWatchdogTimer = setTimeout(() => {
        if (loadGeneration === gen && activeAutoAttempt === attemptCtx) {
          triggerAutoRetry('timeout');
        }
      }, attemptTimeoutMs);
    }

    set({
      currentIndex: index,
      currentTrack: track,
      isLoading: true,
      currentTime: 0,
      duration: track.durationMS / 1000,
      actualQuality: null,
      unblockedSource: null,
      isTrial: false,
      lyrics: { lines: [], isInstrumental: false, isSynced: true },
      activeLyricIdx: -1,
    });
    persistSession(get());

    const isStale = () => loadGeneration !== gen || Boolean(attemptCtx && attemptCtx.settled);

    // Fetch lyrics in parallel
    if (isTauri() && !track.programID) {
      backend.songLyric(track.id).then((raw) => {
        if (loadGeneration === gen) {
          set({ lyrics: parseLyricsResponse(raw) });
          get().pushDesktopLyrics();
        }
      }).catch(() => {});
    }

    // Resolve playback URL
    let streamUrl: string | null = null;
    let resolvedQuality: string | null = null;
    let unblockedBy: string | null = null;
    let trial = false;

    let fallbackStreamUrl: string | null = null;
    let fallbackQuality: string | null = null;
    let fallbackUnblockedBy: string | null = null;
    let fallbackTrial = false;

    if (isTauri()) {
      try {
        const res = await backend.songUrl([track.id], settings.audioQuality);
        if (isStale()) return;
        const item = res?.data?.[0];
        if (item?.url) {
          const normalized = String(item.url).replace(/^http:\/\//, 'https://');
          const quality = qualityLabel(item.level ?? (item.freeTrialInfo ? 'standard' : settings.audioQuality));
          const isItemTrial = Boolean(item.freeTrialInfo);
          if (failedUrls.has(normalized)) {
            fallbackStreamUrl = normalized;
            fallbackQuality = quality;
            fallbackTrial = isItemTrial;
          } else {
            streamUrl = normalized;
            resolvedQuality = quality;
            trial = isItemTrial;
          }
        }
      } catch {}

      if (isStale()) return;

      // Fallback to unblock sources: race up to 20 enabled sources concurrently and adopt the fastest valid URL.
      if ((!streamUrl || trial) && settings.unblockEnabled) {
        const csStore = useCustomSourceStore.getState();
        const orderedIds = csStore.effectiveOrder();
        const builtInSet = new Set<string>(settings.enabledBuiltInSources);

        const candidates: RaceCandidate[] = [];
        for (const sourceId of orderedIds) {
          if (sourceId.startsWith('custom:')) {
            const cid = sourceId.slice('custom:'.length);
            const record = csStore.records.find((r) => r.id === cid);
            if (!record || !record.isEnabled || track.programID) continue;
            candidates.push({
              sourceId,
              displayName: record.metadata.name,
              isCustom: true,
              run: (signal) =>
                customSourceHost.resolve(record, track, settings.audioQuality, {
                  timeoutMs: attemptTimeoutMs,
                  signal,
                }),
            });
          } else if (builtInSet.has(sourceId) && (!track.programID || sourceId === 'pyncmd')) {
            const builtInName =
              sourceId === 'pyncmd'
                ? 'pyncmd'
                : sourceId === 'kugou'
                  ? '酷狗音乐'
                  : sourceId === 'kuwo'
                    ? '酷我音乐'
                    : sourceId;
            candidates.push({
              sourceId,
              displayName: builtInName,
              isCustom: false,
              run: async () => {
                const unblocked = await backend.resolveUnblock(
                  {
                    id: track.id,
                    name: track.name,
                    artist: track.artists[0]?.name ?? '',
                    duration_ms: track.durationMS,
                    is_program: Boolean(track.programID),
                  },
                  [sourceId]
                );
                return unblocked?.url ?? null;
              },
            });
          }
        }

        const raceController = new AbortController();
        activeRaceAbort = raceController;
        try {
          let fallbackWinner: RaceWinner | null = null;
          for (let offset = 0; offset < candidates.length; offset += RACE_BATCH_SIZE) {
            if (isStale() || raceController.signal.aborted) return;
            const batch = candidates.slice(offset, offset + RACE_BATCH_SIZE);
            const winner = await raceFirstSource(batch, raceController.signal, failedUrls);
            if (isStale()) return;
            if (winner) {
              if (!failedUrls.has(winner.url)) {
                streamUrl = winner.url;
                unblockedBy = winner.displayName;
                resolvedQuality = winner.isCustom ? '自定义音源' : '解锁音源';
                trial = false;
                csStore.setLatency(winner.sourceId, {
                  status: 'ok',
                  ms: winner.latencyMs,
                  testedAt: Date.now(),
                });
                break;
              }
              if (!fallbackWinner) {
                fallbackWinner = winner;
              }
            }
          }
          if (!streamUrl && fallbackWinner) {
            fallbackStreamUrl = fallbackWinner.url;
            fallbackUnblockedBy = fallbackWinner.displayName;
            fallbackQuality = fallbackWinner.isCustom ? '自定义音源' : '解锁音源';
            fallbackTrial = false;
          }
        } finally {
          if (activeRaceAbort === raceController) {
            activeRaceAbort = null;
          }
        }
      }
    }

    if (isStale()) return;

    if (!streamUrl && fallbackStreamUrl) {
      streamUrl = fallbackStreamUrl;
      resolvedQuality = fallbackQuality;
      unblockedBy = fallbackUnblockedBy;
      trial = fallbackTrial;
    }

    if (!streamUrl) {
      if (attemptCtx) {
        triggerAutoRetry('no_url');
        return;
      }
      set({ isLoading: false, isPlaying: false });
      useAppStore.getState().toast(`暂无可用音源：${track.name}`, 'error');
      return;
    }

    if (attemptCtx) {
      attemptCtx.currentUrl = streamUrl;
    }

    set({
      actualQuality: resolvedQuality,
      unblockedSource: unblockedBy,
      isTrial: trial,
      isLoading: Boolean(attemptCtx),
    });

    // Try playing directly (guaranteed sound even if CDN lacks CORS headers).
    // If EQ is enabled, only attach CORS graph when safe.
    try {
      await audioEngine.loadAndPlay(streamUrl, false);
    } catch {
      if (isStale()) return;
      if (attemptCtx) {
        triggerAutoRetry('play_failed');
        return;
      }
      set({ isPlaying: false });
      return;
    }

    if (isStale()) return;

    if (isTauri()) {
      void backend.updateMediaMetadata({
        title: track.name,
        artist: track.artists.map((a) => a.name).join(' / '),
        album: track.album?.name ?? '',
        coverUrl: track.album?.picUrl ?? null,
        durationSecs: track.durationMS / 1000,
      }).catch(() => {});

      if (settings.scrobbleEnabled && !track.programID && scrobbleStartedFor !== track.id) {
        scrobbleStartedFor = track.id;
        scrobbleFinishedFor = null;
        void backend.scrobbleStart(track.id, st.sourceId).catch(() => {});
      }
    }
    get().pushDesktopLyrics();
  },

  playNext: async (autoAdvance = false) => {
    const st = get();
    if (st.queue.length === 0) return;

    // In Personal FM mode, fetch fresh batch when reaching the end
    if (st.isFM && st.currentIndex >= st.queue.length - 1 && isTauri()) {
      try {
        const more = (await musicApi.personalFM()).map(normalizeTrack);
        if (more.length > 0) {
          const nextQueue = [...st.queue, ...more];
          set({ queue: nextQueue });
          await get().playAtIndex(st.currentIndex + 1, { autoAdvance });
          return;
        }
      } catch {}
    }

    if (st.shuffle && st.queue.length > 1) {
      let nextIdx = st.currentIndex;
      while (nextIdx === st.currentIndex) {
        nextIdx = Math.floor(Math.random() * st.queue.length);
      }
      await st.playAtIndex(nextIdx, { autoAdvance });
      return;
    }

    const nextIdx = st.currentIndex + 1;
    if (nextIdx < st.queue.length) {
      await st.playAtIndex(nextIdx, { autoAdvance });
    } else if (st.repeat === 'all') {
      await st.playAtIndex(0, { autoAdvance });
    } else {
      clearAutoWatchdog();
      audioEngine.pause();
    }
  },

  playPrev: async () => {
    const st = get();
    if (st.queue.length === 0) return;
    if (st.currentTime > 3) {
      st.seek(0);
      return;
    }
    const prevIdx = st.currentIndex - 1;
    if (prevIdx >= 0) {
      await st.playAtIndex(prevIdx);
    } else if (st.repeat === 'all') {
      await st.playAtIndex(st.queue.length - 1);
    }
  },

  togglePlay: async () => {
    const st = get();
    if (!st.currentTrack) return;
    if (st.isPlaying || (activeAutoAttempt && st.isLoading)) {
      clearAutoWatchdog();
      set({ isLoading: false });
      audioEngine.pause();
    } else {
      if (!audioEngine.element.src) {
        await st.playAtIndex(st.currentIndex);
      } else {
        await audioEngine.resume().catch(() => {});
      }
    }
  },

  seek: (time) => {
    clearAutoWatchdog();
    audioEngine.seek(time);
    set({ currentTime: time, activeLyricIdx: activeLyricIndex(get().lyrics, time) });
    if (isTauri()) void backend.updateMediaPlayback(get().isPlaying, time).catch(() => {});
    get().pushDesktopLyrics();
  },

  setVolume: (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    audioEngine.setVolume(clamped);
    set({ volume: clamped, muted: clamped === 0 });
    persistSession(get());
  },

  toggleMute: () => {
    const st = get();
    if (st.muted) {
      const restore = st.volume > 0 ? st.volume : 0.7;
      audioEngine.setVolume(restore);
      set({ muted: false, volume: restore });
    } else {
      audioEngine.setVolume(0);
      set({ muted: true });
    }
  },

  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

  cycleRepeat: () => {
    const order: RepeatMode[] = ['all', 'one', 'off'];
    const cur = get().repeat;
    set({ repeat: order[(order.indexOf(cur) + 1) % order.length] });
  },

  insertNext: (track) => {
    const st = get();
    const copy = st.queue.filter((t) => t.id !== track.id);
    const curIdx = st.currentTrack ? copy.findIndex((t) => t.id === st.currentTrack!.id) : -1;
    copy.splice(curIdx + 1, 0, track);
    set({ queue: copy, currentIndex: curIdx });
    useAppStore.getState().toast(`已设为下一首播放：${track.name}`, 'success');
    persistSession(get());
  },

  addToQueue: (track) => {
    const st = get();
    if (st.queue.some((t) => t.id === track.id)) return;
    set({ queue: [...st.queue, track] });
    useAppStore.getState().toast(`已加入播放队列：${track.name}`, 'success');
    persistSession(get());
  },

  removeFromQueue: (index) => {
    const st = get();
    const copy = [...st.queue];
    copy.splice(index, 1);
    let nextIdx = st.currentIndex;
    if (index < st.currentIndex) nextIdx -= 1;
    else if (index === st.currentIndex) nextIdx = Math.min(nextIdx, copy.length - 1);
    set({ queue: copy, currentIndex: nextIdx });
    persistSession(get());
  },

  clearQueue: () => {
    clearAutoWatchdog();
    if (activeRaceAbort) {
      activeRaceAbort.abort();
      activeRaceAbort = null;
    }
    loadGeneration++;
    resetAudioSafely();
    set({ queue: [], currentIndex: -1, currentTrack: null, isPlaying: false, isLoading: false, currentTime: 0, duration: 0 });
    persistSession(get());
  },

  startPersonalFM: async () => {
    try {
      const list = (await musicApi.personalFM()).map(normalizeTrack);
      if (list.length > 0) {
        await get().playTrack(list[0], list, 0, { fm: true });
      }
    } catch (e: any) {
      useAppStore.getState().toast(e?.message || '获取私人漫游失败', 'error');
    }
  },

  trashCurrentFM: async () => {
    const cur = get().currentTrack;
    if (!cur) return;
    void musicApi.fmTrash(cur.id).catch(() => {});
    useAppStore.getState().toast('已移出推荐，切换下一首', 'info');
    await get().playNext();
  },

  startHeartbeat: async () => {
    const app = useAppStore.getState();
    if (!app.profile || !app.likedPlaylistId) {
      app.setLoginOpen(true);
      return;
    }
    try {
      const detail = await musicApi.playlistDetail(app.likedPlaylistId);
      const tracks: Track[] = (detail?.playlist?.tracks ?? []).map(normalizeTrack);
      if (tracks.length === 0) {
        app.toast('我喜欢的音乐里还没有歌曲', 'info');
        return;
      }
      const seed = tracks[Math.floor(Math.random() * tracks.length)];
      const list = (await musicApi.intelligenceList(seed.id, app.likedPlaylistId)).map(normalizeTrack);
      if (list.length > 0) {
        await get().playTrack(list[0], list, app.likedPlaylistId, { heartbeat: true });
        app.toast('已开启心动模式', 'success');
      }
    } catch (e: any) {
      app.toast(e?.message || '开启心动模式失败', 'error');
    }
  },

  setSleepTimer: (minutes) => {
    if (!minutes) {
      set({ sleepTimerEnd: null });
      useAppStore.getState().toast('已取消定时关闭', 'info');
      return;
    }
    set({ sleepTimerEnd: Date.now() + minutes * 60_000 });
    useAppStore.getState().toast(`将在 ${minutes} 分钟后暂停播放`, 'success');
  },

  setCoverColors: (coverColors) => set({ coverColors }),

  pushDesktopLyrics: () => {
    if (!isTauri()) return;
    const st = get();
    const dl = useSettingsStore.getState().desktopLyrics;
    if (!dl.visible) return;
    const curLine = st.activeLyricIdx >= 0 ? st.lyrics.lines[st.activeLyricIdx] : null;
    const nextLine =
      st.activeLyricIdx >= 0 && st.activeLyricIdx + 1 < st.lyrics.lines.length
        ? st.lyrics.lines[st.activeLyricIdx + 1]
        : null;
    void backend.syncDesktopLyrics({
      trackTitle: st.currentTrack?.name ?? 'Kumone',
      artist: st.currentTrack?.artists.map((a) => a.name).join(' / ') ?? '',
      isPlaying: st.isPlaying,
      currentTime: st.currentTime,
      currentLine: curLine,
      nextLine,
      settings: dl,
    });
  },
}));
