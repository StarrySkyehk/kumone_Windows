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
  playNext: (autoAdvance?: boolean, isSkipContinuation?: boolean) => Promise<void>;
  playPrev: () => Promise<void>;
  reloadCurrent: () => Promise<void>;
  togglePlay: () => Promise<void>;
  seek: (time: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  insertNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (fromIndex: number, toIndex: number) => void;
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
  failedSourceIds?: Set<string>;
  isSkipContinuation?: boolean;
}

interface ActiveAttemptContext {
  gen: number;
  index: number;
  trackName: string;
  autoAdvance: boolean;
  attempt: number;
  maxRetries: number;
  timeoutSec: number;
  failedUrls: Set<string>;
  failedSourceIds: Set<string>;
  currentUrl: string | null;
  currentSourceId: string | null;
  settled: boolean;
}

interface SourceHealth {
  consecutiveFailures: number;
  cooldownUntil: number;
}

const SOURCE_COOLDOWN_FAILURE_THRESHOLD = 3;
const SOURCE_COOLDOWN_MS = 3 * 60 * 1000;
const MAX_CONSECUTIVE_SKIPS = 5;
const RACE_BATCH_SIZE = 20;

let audioListenersAttached = false;
let sleepTimerHandle: ReturnType<typeof setInterval> | null = null;
let scrobbleStartedFor: number | null = null;
let scrobbleFinishedFor: number | null = null;
let loadGeneration = 0;
let activeRaceAbort: AbortController | null = null;
let activeWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
let activeAttempt: ActiveAttemptContext | null = null;
let suppressPauseUntil = 0;
let consecutiveSkippedTracks = 0;
const sourceHealthMap = new Map<string, SourceHealth>();

function isSourceCoolingDown(sourceId: string): boolean {
  const entry = sourceHealthMap.get(sourceId);
  if (!entry) return false;
  if (entry.cooldownUntil > 0 && Date.now() >= entry.cooldownUntil) {
    entry.cooldownUntil = 0;
    return false;
  }
  return entry.cooldownUntil > 0;
}

function recordSourceFailure(sourceId: string | null) {
  if (!sourceId) return;
  const prev = sourceHealthMap.get(sourceId) ?? { consecutiveFailures: 0, cooldownUntil: 0 };
  const nextFailures = prev.consecutiveFailures + 1;
  const cooldownUntil =
    nextFailures >= SOURCE_COOLDOWN_FAILURE_THRESHOLD
      ? Date.now() + SOURCE_COOLDOWN_MS
      : prev.cooldownUntil;
  sourceHealthMap.set(sourceId, { consecutiveFailures: nextFailures, cooldownUntil });
}

function recordSourceSuccess(sourceId: string | null) {
  if (!sourceId) return;
  sourceHealthMap.delete(sourceId);
}

export function clearSourceCooldowns() {
  sourceHealthMap.clear();
}

function describeMediaError(audio: HTMLAudioElement): string {
  switch (audio.error?.code) {
    case 1: return '加载中断';
    case 2: return '网络错误';
    case 3: return '解码失败';
    case 4: return '格式不支持';
    default: return '播放错误';
  }
}

function clearAttemptWatchdog() {
  if (activeWatchdogTimer !== null) {
    clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  activeAttempt = null;
}

function resetAudioSafely() {
  suppressPauseUntil = Date.now() + 250;
  audioEngine.reset();
}

function triggerRetryOrSkip(reason: string) {
  const ctx = activeAttempt;
  if (!ctx || ctx.settled || ctx.gen !== loadGeneration) return;
  ctx.settled = true;

  if (activeWatchdogTimer !== null) {
    clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  activeAttempt = null;

  if (activeRaceAbort) {
    activeRaceAbort.abort();
    activeRaceAbort = null;
  }

  if (ctx.currentUrl) {
    ctx.failedUrls.add(ctx.currentUrl);
  }
  if (ctx.currentSourceId) {
    ctx.failedSourceIds.add(ctx.currentSourceId);
    recordSourceFailure(ctx.currentSourceId);
  }

  resetAudioSafely();

  if (ctx.attempt < ctx.maxRetries) {
    const nextAttempt = ctx.attempt + 1;
    useAppStore
      .getState()
      .toast(`播放失败（${reason}），正在换源/重载 (${nextAttempt}/${ctx.maxRetries})：${ctx.trackName}`, 'info');
    void usePlayerStore.getState().playAtIndex(ctx.index, {
      autoAdvance: ctx.autoAdvance,
      attempt: nextAttempt,
      failedUrls: ctx.failedUrls,
      failedSourceIds: ctx.failedSourceIds,
      isSkipContinuation: true,
    });
    return;
  }

  const st = usePlayerStore.getState();
  const canAdvance = st.queue.length > 1 && (st.repeat === 'all' || st.shuffle || ctx.index + 1 < st.queue.length);
  if (canAdvance && consecutiveSkippedTracks + 1 < MAX_CONSECUTIVE_SKIPS) {
    consecutiveSkippedTracks += 1;
    useAppStore
      .getState()
      .toast(`无法播放（${reason}），已自动跳过：${ctx.trackName}`, 'error');
    void st.playNext(true, true);
    return;
  }

  if (canAdvance && consecutiveSkippedTracks + 1 >= MAX_CONSECUTIVE_SKIPS) {
    consecutiveSkippedTracks = 0;
    usePlayerStore.setState({ isLoading: false, isPlaying: false });
    useAppStore
      .getState()
      .toast(`连续 ${MAX_CONSECUTIVE_SKIPS} 首歌曲无法播放，已停止，请检查网络或音源`, 'error');
    return;
  }

  consecutiveSkippedTracks = 0;
  usePlayerStore.setState({ isLoading: false, isPlaying: false });
  const finalMsg =
    ctx.maxRetries > 0
      ? `无法播放（${reason}，已重载 ${ctx.maxRetries} 次）：${ctx.trackName}`
      : `无法播放（${reason}）：${ctx.trackName}`;
  useAppStore.getState().toast(finalMsg, 'error');
}

interface RaceCandidate {
  sourceId: string;
  displayName: string;
  isCustom: boolean;
  run: (signal: AbortSignal) => Promise<{ url: string; latencyMs?: number } | null>;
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
        .then((res) => {
          const latencyMs = res?.latencyMs ?? Math.round(performance.now() - start);
          const url = res?.url;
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

let originalQueue: Track[] = [];

function shuffleTracks(tracks: Track[], currentIndex: number): { queue: Track[]; currentIndex: number } {
  if (tracks.length <= 1) {
    return { queue: [...tracks], currentIndex };
  }
  const hasCurrent = currentIndex >= 0 && currentIndex < tracks.length;
  const current = hasCurrent ? tracks[currentIndex] : null;
  const rest = hasCurrent ? tracks.filter((_, idx) => idx !== currentIndex) : [...tracks];
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  if (current) {
    return { queue: [current, ...rest], currentIndex: 0 };
  }
  return { queue: rest, currentIndex: -1 };
}

function reconcileRestoredQueue(original: Track[], live: Track[]): Track[] {
  const liveById = new Map<number, Track[]>();
  for (const t of live) {
    const bucket = liveById.get(t.id);
    if (bucket) bucket.push(t);
    else liveById.set(t.id, [t]);
  }
  const restored: Track[] = [];
  for (const t of original) {
    const bucket = liveById.get(t.id);
    if (bucket && bucket.length > 0) {
      restored.push(bucket.shift()!);
    }
  }
  // Preserve any tracks appended while shuffle was enabled.
  for (const t of live) {
    const bucket = liveById.get(t.id);
    if (bucket && bucket.length > 0) {
      restored.push(bucket.shift()!);
    }
  }
  return restored;
}

function persistSession(state: PlayerStore) {
  const payload = {
    queue: state.queue.slice(0, 200),
    originalQueue: originalQueue.slice(0, 200),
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
  volume: 0.55,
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
      const vol = typeof saved.volume === 'number' ? saved.volume : 0.55;
      audioEngine.setVolume(vol);
      const q: Track[] = Array.isArray(saved.queue) ? saved.queue : [];
      originalQueue = Array.isArray(saved.originalQueue) ? saved.originalQueue : [];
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
          get().pushDesktopLyrics();
        }).catch(() => {});
      }
      get().pushDesktopLyrics();
    }

    if (!audioListenersAttached) {
      audioListenersAttached = true;
      const audio = audioEngine.element;

      audio.addEventListener('timeupdate', () => {
        const t = audio.currentTime || 0;
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : get().duration;
        const st = get();
        const nextIdx = activeLyricIndex(st.lyrics, t);
        if (t > 0.15 && !audio.paused && activeAttempt && activeAttempt.gen === loadGeneration) {
          recordSourceSuccess(activeAttempt.currentSourceId);
          consecutiveSkippedTracks = 0;
          clearAttemptWatchdog();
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
        if (activeAttempt && activeAttempt.gen === loadGeneration) {
          recordSourceSuccess(activeAttempt.currentSourceId);
          consecutiveSkippedTracks = 0;
          clearAttemptWatchdog();
        }
        set({ isPlaying: true, isLoading: false });
        if (isTauri()) void backend.updateMediaPlayback(true, audio.currentTime || 0).catch(() => {});
        get().pushDesktopLyrics();
      });

      audio.addEventListener('pause', () => {
        if (
          activeAttempt &&
          activeAttempt.gen === loadGeneration &&
          activeAttempt.currentUrl !== null &&
          audio.getAttribute('src') &&
          Date.now() > suppressPauseUntil
        ) {
          clearAttemptWatchdog();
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
        const reason = describeMediaError(audio);
        if (activeAttempt && activeAttempt.gen === loadGeneration && !activeAttempt.settled) {
          triggerRetryOrSkip(reason);
          return;
        }
        if (st.currentTrack && !st.isLoading) {
          useAppStore.getState().toast(`播放出错（${reason}）：${st.currentTrack.name}`, 'error');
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
    const rawQueue = queue && queue.length > 0 ? [...queue] : [track];
    const naturalIdx = Math.max(0, rawQueue.findIndex((t) => t.id === track.id));
    const isFM = Boolean(opts?.fm);
    const shouldShuffle = get().shuffle && !isFM && rawQueue.length > 1;
    let nextQueue = rawQueue;
    let idx = naturalIdx;
    if (shouldShuffle) {
      originalQueue = rawQueue;
      const shuffled = shuffleTracks(rawQueue, naturalIdx);
      nextQueue = shuffled.queue;
      idx = shuffled.currentIndex;
    } else {
      originalQueue = [];
    }
    set({
      queue: nextQueue,
      currentIndex: idx,
      sourceId,
      isFM,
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
    const failedSourceIds = opts?.failedSourceIds ?? new Set<string>();
    if (!opts?.isSkipContinuation) {
      consecutiveSkippedTracks = 0;
    }

    const gen = ++loadGeneration;
    clearAttemptWatchdog();
    if (activeRaceAbort) {
      activeRaceAbort.abort();
      activeRaceAbort = null;
    }
    resetAudioSafely();

    const settings = useSettingsStore.getState();
    const maxRetries = Math.max(0, Math.min(10, Math.round(settings.autoNextRetryCount ?? 3)));
    const timeoutSec = Math.max(2, Math.min(30, Math.round(settings.autoNextRetryTimeoutSec ?? 5)));
    const attemptTimeoutMs = timeoutSec * 1000;

    const attemptCtx: ActiveAttemptContext = {
      gen,
      index,
      trackName: track.name,
      autoAdvance,
      attempt,
      maxRetries,
      timeoutSec,
      failedUrls,
      failedSourceIds,
      currentUrl: null,
      currentSourceId: null,
      settled: false,
    };
    activeAttempt = attemptCtx;
    activeWatchdogTimer = setTimeout(() => {
      if (loadGeneration === gen && activeAttempt === attemptCtx) {
        triggerRetryOrSkip('加载超时');
      }
    }, attemptTimeoutMs);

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

    const isStale = () => loadGeneration !== gen || attemptCtx.settled;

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
    let winningSourceId: string | null = null;
    let trial = false;
    let lastProbeReason: string | null = null;

    let fallbackStreamUrl: string | null = null;
    let fallbackQuality: string | null = null;
    let fallbackUnblockedBy: string | null = null;
    let fallbackSourceId: string | null = null;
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

      // Fallback to unblock sources: race up to 20 enabled sources concurrently,
      // probing each returned URL for real playability before adopting it.
      if ((!streamUrl || trial) && settings.unblockEnabled) {
        const csStore = useCustomSourceStore.getState();
        const orderedIds = csStore.effectiveOrder();
        const builtInSet = new Set<string>(settings.enabledBuiltInSources);

        const buildCandidate = (sourceId: string): RaceCandidate | null => {
          if (failedSourceIds.has(sourceId)) return null;

          const wrapWithProbe = (
            displayName: string,
            isCustom: boolean,
            fetchRawUrl: (signal: AbortSignal) => Promise<string | null>
          ): RaceCandidate => ({
            sourceId,
            displayName,
            isCustom,
            run: async (signal) => {
              const start = performance.now();
              const rawUrl = await fetchRawUrl(signal);
              if (!rawUrl || signal.aborted || !/^https?:\/\//i.test(rawUrl)) return null;
              if (failedUrls.has(rawUrl)) {
                return { url: rawUrl, latencyMs: Math.round(performance.now() - start) };
              }
              const probeTimeout = Math.max(1500, Math.min(attemptTimeoutMs, 4000));
              const probe = await backend.probeAudioUrl(rawUrl, probeTimeout).catch(() => null);
              if (signal.aborted) return null;
              if (!probe || !probe.ok) {
                lastProbeReason = probe?.reason || '链接不可播放';
                recordSourceFailure(sourceId);
                return null;
              }
              return {
                url: probe.finalUrl || rawUrl,
                latencyMs: Math.round(performance.now() - start),
              };
            },
          });

          if (sourceId.startsWith('custom:')) {
            const cid = sourceId.slice('custom:'.length);
            const record = csStore.records.find((r) => r.id === cid);
            if (!record || !record.isEnabled || track.programID) return null;
            return wrapWithProbe(record.metadata.name, true, (signal) =>
              customSourceHost.resolve(record, track, settings.audioQuality, {
                timeoutMs: attemptTimeoutMs,
                signal,
              })
            );
          }

          if (builtInSet.has(sourceId) && (!track.programID || sourceId === 'pyncmd')) {
            const builtInName =
              sourceId === 'pyncmd'
                ? 'pyncmd'
                : sourceId === 'kugou'
                  ? '酷狗音乐'
                  : sourceId === 'kuwo'
                    ? '酷我音乐'
                    : sourceId;
            return wrapWithProbe(builtInName, false, async () => {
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
            });
          }

          return null;
        };

        const healthyCandidates: RaceCandidate[] = [];
        const coolingCandidates: RaceCandidate[] = [];
        for (const sourceId of orderedIds) {
          const candidate = buildCandidate(sourceId);
          if (!candidate) continue;
          if (isSourceCoolingDown(sourceId)) {
            coolingCandidates.push(candidate);
          } else {
            healthyCandidates.push(candidate);
          }
        }
        const candidateGroups =
          healthyCandidates.length > 0 && coolingCandidates.length > 0
            ? [healthyCandidates, coolingCandidates]
            : healthyCandidates.length > 0
              ? [healthyCandidates]
              : coolingCandidates.length > 0
                ? [coolingCandidates]
                : [];

        const raceController = new AbortController();
        activeRaceAbort = raceController;
        try {
          let fallbackWinner: RaceWinner | null = null;
          outer: for (const group of candidateGroups) {
            for (let offset = 0; offset < group.length; offset += RACE_BATCH_SIZE) {
              if (isStale() || raceController.signal.aborted) return;
              const batch = group.slice(offset, offset + RACE_BATCH_SIZE);
              const winner = await raceFirstSource(batch, raceController.signal, failedUrls);
              if (isStale()) return;
              if (winner) {
                if (!failedUrls.has(winner.url)) {
                  streamUrl = winner.url;
                  unblockedBy = winner.displayName;
                  winningSourceId = winner.sourceId;
                  resolvedQuality = winner.isCustom ? '自定义音源' : '解锁音源';
                  trial = false;
                  csStore.setLatency(winner.sourceId, {
                    status: 'ok',
                    ms: winner.latencyMs,
                    testedAt: Date.now(),
                  });
                  break outer;
                }
                if (!fallbackWinner) {
                  fallbackWinner = winner;
                }
              }
            }
          }
          if (!streamUrl && fallbackWinner) {
            fallbackStreamUrl = fallbackWinner.url;
            fallbackUnblockedBy = fallbackWinner.displayName;
            fallbackSourceId = fallbackWinner.sourceId;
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
      winningSourceId = fallbackSourceId;
      trial = fallbackTrial;
    }

    if (!streamUrl) {
      triggerRetryOrSkip(lastProbeReason || '无可用音源');
      return;
    }

    attemptCtx.currentUrl = streamUrl;
    attemptCtx.currentSourceId = winningSourceId;

    // Route third-party unlocked streams through the loopback proxy to avoid
    // WebView2 mixed-content blocks and Referer/Origin 403 rejections.
    let playbackUrl = streamUrl;
    if (isTauri() && unblockedBy) {
      try {
        playbackUrl = await backend.proxyAudioUrl(streamUrl);
      } catch {
        playbackUrl = streamUrl;
      }
      if (isStale()) return;
    }

    set({
      actualQuality: resolvedQuality,
      unblockedSource: unblockedBy,
      isTrial: trial,
      isLoading: true,
    });

    try {
      await audioEngine.loadAndPlay(playbackUrl, false);
    } catch {
      if (isStale()) return;
      triggerRetryOrSkip('播放请求被拒');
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

  playNext: async (autoAdvance = false, isSkipContinuation = false) => {
    const st = get();
    if (st.queue.length === 0) return;

    // In Personal FM mode, fetch fresh batch when reaching the end
    if (st.isFM && st.currentIndex >= st.queue.length - 1 && isTauri()) {
      try {
        const more = (await musicApi.personalFM()).map(normalizeTrack);
        if (more.length > 0) {
          const nextQueue = [...st.queue, ...more];
          if (originalQueue.length > 0) {
            originalQueue = [...originalQueue, ...more];
          }
          set({ queue: nextQueue });
          await get().playAtIndex(st.currentIndex + 1, { autoAdvance, isSkipContinuation });
          return;
        }
      } catch {}
    }

    const nextIdx = st.currentIndex + 1;
    if (nextIdx < st.queue.length) {
      await st.playAtIndex(nextIdx, { autoAdvance, isSkipContinuation });
    } else if (st.repeat === 'all') {
      await st.playAtIndex(0, { autoAdvance, isSkipContinuation });
    } else {
      clearAttemptWatchdog();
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

  reloadCurrent: async () => {
    const st = get();
    if (!st.currentTrack || st.currentIndex < 0 || st.currentIndex >= st.queue.length) return;
    useAppStore.getState().toast(`正在重载：${st.currentTrack.name}`, 'info');
    await st.playAtIndex(st.currentIndex, {
      autoAdvance: false,
      attempt: 0,
      failedUrls: new Set<string>(),
      failedSourceIds: new Set<string>(),
    });
  },

  togglePlay: async () => {
    const st = get();
    if (!st.currentTrack) return;
    if (st.isPlaying || (activeAttempt && st.isLoading)) {
      clearAttemptWatchdog();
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
    clearAttemptWatchdog();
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

  toggleShuffle: () => {
    const st = get();
    if (!st.shuffle) {
      originalQueue = [...st.queue];
      const shuffled = shuffleTracks(st.queue, st.currentIndex);
      set({
        shuffle: true,
        queue: shuffled.queue,
        currentIndex: shuffled.currentIndex,
      });
    } else {
      if (originalQueue.length > 0) {
        const restored = reconcileRestoredQueue(originalQueue, st.queue);
        const curIdx = st.currentTrack ? restored.findIndex((t) => t.id === st.currentTrack!.id) : -1;
        originalQueue = [];
        set({
          shuffle: false,
          queue: restored,
          currentIndex: curIdx >= 0 ? curIdx : restored.length > 0 ? 0 : -1,
        });
      } else {
        set({ shuffle: false });
      }
    }
    persistSession(get());
  },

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
    if (originalQueue.length > 0 && !originalQueue.some((t) => t.id === track.id)) {
      originalQueue = [...originalQueue, track];
    }
    set({ queue: copy, currentIndex: curIdx });
    useAppStore.getState().toast(`已设为下一首播放：${track.name}`, 'success');
    persistSession(get());
  },

  addToQueue: (track) => {
    const st = get();
    if (st.queue.some((t) => t.id === track.id)) return;
    if (originalQueue.length > 0 && !originalQueue.some((t) => t.id === track.id)) {
      originalQueue = [...originalQueue, track];
    }
    set({ queue: [...st.queue, track] });
    useAppStore.getState().toast(`已加入播放队列：${track.name}`, 'success');
    persistSession(get());
  },

  removeFromQueue: (index) => {
    const st = get();
    if (index < 0 || index >= st.queue.length) return;
    const copy = [...st.queue];
    const [removed] = copy.splice(index, 1);
    if (removed && originalQueue.length > 0) {
      originalQueue = originalQueue.filter((t) => t.id !== removed.id);
    }
    let nextIdx = st.currentIndex;
    if (index < st.currentIndex) nextIdx -= 1;
    else if (index === st.currentIndex) nextIdx = Math.min(nextIdx, copy.length - 1);
    set({ queue: copy, currentIndex: nextIdx });
    persistSession(get());
  },

  moveInQueue: (fromIndex, toIndex) => {
    const st = get();
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= st.queue.length ||
      toIndex >= st.queue.length
    ) {
      return;
    }
    const copy = [...st.queue];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);

    let nextIdx = st.currentIndex;
    if (st.currentIndex === fromIndex) {
      nextIdx = toIndex;
    } else if (fromIndex < st.currentIndex && toIndex >= st.currentIndex) {
      nextIdx -= 1;
    } else if (fromIndex > st.currentIndex && toIndex <= st.currentIndex) {
      nextIdx += 1;
    }
    set({ queue: copy, currentIndex: nextIdx });
    persistSession(get());
  },

  clearQueue: () => {
    clearAttemptWatchdog();
    consecutiveSkippedTracks = 0;
    originalQueue = [];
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
