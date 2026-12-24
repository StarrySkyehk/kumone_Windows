import { create } from 'zustand';
import { backend, isTauri } from '../lib/api';
import {
  customSourceHost,
  CustomSourceLogEntry,
  CustomSourceRecord,
  CustomSourceStatus,
  CustomSourceUpdateAlert,
} from '../lib/customSourceHost';
import { AudioSourceID, Track } from '../types/music';
import { useSettingsStore } from './settingsStore';

export const BUILT_IN_SOURCE_IDS: AudioSourceID[] = ['pyncmd', 'kugou', 'kuwo'];

export const DEFAULT_BENCHMARK_TRACK: Track = {
  id: 33894312,
  name: 'Fade',
  artists: [{ id: 1045123, name: 'Alan Walker' }],
  album: { id: 3264802, name: 'Fade', picUrl: null },
  durationMS: 260_000,
  alias: [],
  transNames: [],
  fee: 0,
  mvID: 0,
  trackNo: 0,
  noCopyright: false,
  isCloud: false,
};

export interface SourceLatencyEntry {
  status: 'testing' | 'ok' | 'timeout' | 'error';
  ms?: number;
  error?: string;
  testedAt?: number;
}

export interface BenchmarkSummary {
  okCount: number;
  totalCount: number;
  fastestMs: number | null;
  trackName: string;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('TIMEOUT'));
    }, timeoutMs);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

export function computeEffectiveSourceOrder(
  storedOrder: string[],
  customRecords: CustomSourceRecord[]
): string[] {
  const customIds = customRecords.map((r) => `custom:${r.id}`);
  const known = new Set<string>([...BUILT_IN_SOURCE_IDS, ...customIds]);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const id of storedOrder) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const id of [...BUILT_IN_SOURCE_IDS, ...customIds]) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

interface CustomSourceStoreState {
  records: CustomSourceRecord[];
  statuses: Record<string, CustomSourceStatus>;
  errors: Record<string, string | null>;
  logs: Record<string, CustomSourceLogEntry[]>;
  updateAlerts: Record<string, CustomSourceUpdateAlert>;
  latencies: Record<string, SourceLatencyEntry>;
  benchmarking: boolean;
  lastBenchmarkSummary: BenchmarkSummary | null;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  importText: (script: string, originUrl?: string | null, fallbackName?: string | null) => Promise<CustomSourceRecord>;
  importUrl: (url: string) => Promise<CustomSourceRecord>;
  setCustomEnabled: (id: string, enabled: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  verify: (id: string) => Promise<CustomSourceStatus>;
  setLatency: (sourceId: string, entry: SourceLatencyEntry) => void;
  testAllLatencies: (testTrack?: Track | null) => Promise<BenchmarkSummary>;
  sortByLatency: () => void;
  effectiveOrder: () => string[];
  moveSource: (sourceId: string, dir: -1 | 1) => void;
  toggleSource: (sourceId: string) => Promise<void>;
}

let listenerWired = false;
let benchmarkRunSeq = 0;

export const useCustomSourceStore = create<CustomSourceStoreState>((set, get) => ({
  records: [],
  statuses: {},
  errors: {},
  logs: {},
  updateAlerts: {},
  latencies: {},
  benchmarking: false,
  lastBenchmarkSummary: null,
  hydrated: false,

  hydrate: async () => {
    if (!listenerWired) {
      listenerWired = true;
      customSourceHost.onEvent((id, evt) => {
        if (evt.type === 'status') {
          set((s) => ({ statuses: { ...s.statuses, [id]: evt.status } }));
        } else if (evt.type === 'error') {
          set((s) => ({ errors: { ...s.errors, [id]: evt.error } }));
        } else if (evt.type === 'updateAlert') {
          set((s) => ({ updateAlerts: { ...s.updateAlerts, [id]: evt.alert } }));
        } else if (evt.type === 'log') {
          set((s) => {
            const prev = s.logs[id] ?? [];
            const next = [...prev.slice(-199), evt.entry];
            return { logs: { ...s.logs, [id]: next } };
          });
        }
      });
    }

    if (!isTauri()) {
      set({ hydrated: true });
      return;
    }

    try {
      const list = (await backend.customSourcesList()) as CustomSourceRecord[];
      set({ records: list ?? [], hydrated: true });
      const settings = useSettingsStore.getState();
      const synced = computeEffectiveSourceOrder(settings.unblockOrder, list ?? []);
      if (JSON.stringify(synced) !== JSON.stringify(settings.unblockOrder)) {
        settings.setUnblockOrder(synced);
      }
    } catch {
      set({ hydrated: true });
    }
  },

  importText: async (script, originUrl, fallbackName) => {
    const rec = (await backend.customSourceImportText(script, originUrl, fallbackName)) as CustomSourceRecord;
    const records = [...get().records, rec];
    set({ records });
    const settings = useSettingsStore.getState();
    settings.setUnblockOrder(computeEffectiveSourceOrder(settings.unblockOrder, records));
    void get().verify(rec.id);
    return rec;
  },

  importUrl: async (url) => {
    const rec = (await backend.customSourceImportUrl(url)) as CustomSourceRecord;
    const records = [...get().records, rec];
    set({ records });
    const settings = useSettingsStore.getState();
    settings.setUnblockOrder(computeEffectiveSourceOrder(settings.unblockOrder, records));
    void get().verify(rec.id);
    return rec;
  },

  setCustomEnabled: async (id, enabled) => {
    await backend.customSourceSetEnabled(id, enabled);
    if (!enabled) {
      customSourceHost.evict(id);
    }
    set((s) => {
      const nextLatencies = { ...s.latencies };
      if (!enabled) delete nextLatencies[`custom:${id}`];
      return {
        records: s.records.map((r) => (r.id === id ? { ...r, isEnabled: enabled } : r)),
        statuses: enabled ? s.statuses : { ...s.statuses, [id]: { kind: 'unknown' } },
        errors: { ...s.errors, [id]: null },
        latencies: nextLatencies,
      };
    });
  },

  remove: async (id) => {
    await backend.customSourceRemove(id);
    customSourceHost.evict(id);
    const records = get().records.filter((r) => r.id !== id);
    set((s) => {
      const nextStatuses = { ...s.statuses };
      const nextErrors = { ...s.errors };
      const nextLogs = { ...s.logs };
      const nextAlerts = { ...s.updateAlerts };
      const nextLatencies = { ...s.latencies };
      delete nextStatuses[id];
      delete nextErrors[id];
      delete nextLogs[id];
      delete nextAlerts[id];
      delete nextLatencies[`custom:${id}`];
      return {
        records,
        statuses: nextStatuses,
        errors: nextErrors,
        logs: nextLogs,
        updateAlerts: nextAlerts,
        latencies: nextLatencies,
      };
    });
    const settings = useSettingsStore.getState();
    settings.setUnblockOrder(settings.unblockOrder.filter((x) => x !== `custom:${id}`));
  },

  verify: async (id) => {
    const rec = get().records.find((r) => r.id === id);
    if (!rec) return { kind: 'failed', error: '找不到这个自定义源' };
    set((s) => ({
      statuses: { ...s.statuses, [id]: { kind: 'loading' } },
      logs: { ...s.logs, [id]: [] },
      errors: { ...s.errors, [id]: null },
    }));
    return customSourceHost.verify(rec);
  },

  setLatency: (sourceId, entry) => {
    set((s) => ({
      latencies: { ...s.latencies, [sourceId]: entry },
    }));
  },

  testAllLatencies: async (testTrack) => {
    const runId = ++benchmarkRunSeq;
    const settings = useSettingsStore.getState();
    const builtInSet = new Set<string>(settings.enabledBuiltInSources);
    const orderedIds = get().effectiveOrder();
    const track = testTrack && !testTrack.programID ? testTrack : DEFAULT_BENCHMARK_TRACK;

    const targets = orderedIds.filter((sourceId) => {
      if (sourceId.startsWith('custom:')) {
        const cid = sourceId.slice('custom:'.length);
        return get().records.some((r) => r.id === cid && r.isEnabled);
      }
      return builtInSet.has(sourceId);
    });

    if (targets.length === 0) {
      const empty: BenchmarkSummary = {
        okCount: 0,
        totalCount: 0,
        fastestMs: null,
        trackName: track.name,
      };
      set({ benchmarking: false, lastBenchmarkSummary: empty });
      return empty;
    }

    const initialLatencies: Record<string, SourceLatencyEntry> = { ...get().latencies };
    for (const id of targets) {
      initialLatencies[id] = { status: 'testing' };
    }
    set({ benchmarking: true, latencies: initialLatencies, lastBenchmarkSummary: null });

    const TIMEOUT_MS = 10_000;
    let okCount = 0;
    let fastestMs: number | null = null;

    const testOne = async (sourceId: string) => {
      try {
        if (!isTauri()) {
          throw new Error('桌面端可用');
        }
        if (sourceId.startsWith('custom:')) {
          const cid = sourceId.slice('custom:'.length);
          const rec = get().records.find((r) => r.id === cid);
          if (!rec) throw new Error('音源不存在');
          // Warm up the worker first so measured latency reflects real playback resolve speed.
          await customSourceHost.warmup(rec, TIMEOUT_MS);
          const start = performance.now();
          const url = await customSourceHost.resolve(rec, track, settings.audioQuality, {
            timeoutMs: TIMEOUT_MS,
          });
          if (!url) throw new Error('未返回有效链接');
          const probe = await backend.probeAudioUrl(url, 4_000);
          if (!probe.ok) throw new Error(probe.reason || '链接不可播放');
          const ms = Math.round(performance.now() - start);
          if (benchmarkRunSeq !== runId) return;
          okCount += 1;
          if (fastestMs === null || ms < fastestMs) fastestMs = ms;
          get().setLatency(sourceId, { status: 'ok', ms, testedAt: Date.now() });
        } else {
          const start = performance.now();
          const res = await withTimeout(
            backend.resolveUnblock(
              {
                id: track.id,
                name: track.name,
                artist: track.artists[0]?.name ?? '',
                duration_ms: track.durationMS,
                is_program: false,
              },
              [sourceId]
            ),
            TIMEOUT_MS
          );
          if (!res?.url) throw new Error('未匹配到可用链接');
          const probe = await backend.probeAudioUrl(res.url, 4_000);
          if (!probe.ok) throw new Error(probe.reason || '链接不可播放');
          const ms = Math.round(performance.now() - start);
          if (benchmarkRunSeq !== runId) return;
          okCount += 1;
          if (fastestMs === null || ms < fastestMs) fastestMs = ms;
          get().setLatency(sourceId, { status: 'ok', ms, testedAt: Date.now() });
        }
      } catch (err: any) {
        if (benchmarkRunSeq !== runId) return;
        const msg = typeof err === 'string' ? err : err?.message || '测试失败';
        const isTimeout = msg === 'TIMEOUT' || msg.includes('超时');
        get().setLatency(sourceId, {
          status: isTimeout ? 'timeout' : 'error',
          error: isTimeout ? '请求超时' : msg,
          testedAt: Date.now(),
        });
      }
    };

    // Run up to 10 probes concurrently so even large source lists stay responsive.
    const CONCURRENCY = 10;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
      while (cursor < targets.length) {
        const idx = cursor++;
        if (benchmarkRunSeq !== runId) return;
        await testOne(targets[idx]);
      }
    });
    await Promise.all(workers);

    const summary: BenchmarkSummary = {
      okCount,
      totalCount: targets.length,
      fastestMs,
      trackName: track.name,
    };
    if (benchmarkRunSeq === runId) {
      set({ benchmarking: false, lastBenchmarkSummary: summary });
    }
    return summary;
  },

  sortByLatency: () => {
    const order = get().effectiveOrder();
    const latencies = get().latencies;
    const rank = (id: string) => {
      const entry = latencies[id];
      if (!entry) return { group: 1, ms: Number.MAX_SAFE_INTEGER };
      if (entry.status === 'ok') return { group: 0, ms: entry.ms ?? Number.MAX_SAFE_INTEGER };
      if (entry.status === 'testing') return { group: 1, ms: Number.MAX_SAFE_INTEGER };
      return { group: 2, ms: Number.MAX_SAFE_INTEGER };
    };
    const sorted = [...order].sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      if (ra.group !== rb.group) return ra.group - rb.group;
      if (ra.ms !== rb.ms) return ra.ms - rb.ms;
      return order.indexOf(a) - order.indexOf(b);
    });
    useSettingsStore.getState().setUnblockOrder(sorted);
  },

  effectiveOrder: () => {
    const settings = useSettingsStore.getState();
    return computeEffectiveSourceOrder(settings.unblockOrder, get().records);
  },

  moveSource: (sourceId, dir) => {
    const order = get().effectiveOrder();
    const idx = order.indexOf(sourceId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    useSettingsStore.getState().setUnblockOrder(order);
  },

  toggleSource: async (sourceId) => {
    if (sourceId.startsWith('custom:')) {
      const id = sourceId.slice('custom:'.length);
      const rec = get().records.find((r) => r.id === id);
      if (rec) await get().setCustomEnabled(id, !rec.isEnabled);
    } else {
      const settings = useSettingsStore.getState();
      const builtIn = sourceId as AudioSourceID;
      const cur = settings.enabledBuiltInSources;
      const next = cur.includes(builtIn)
        ? cur.filter((x) => x !== builtIn)
        : [...cur, builtIn];
      settings.update({ enabledBuiltInSources: next });
    }
  },
}));
