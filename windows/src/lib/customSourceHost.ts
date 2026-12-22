import { backend, isTauri } from './api';
import { AudioQuality, Track } from '../types/music';

export interface CustomSourceMetadata {
  name: string;
  description: string;
  version: string;
  author: string;
  homepage: string;
}

export interface CustomSourceRecord {
  id: string;
  metadata: CustomSourceMetadata;
  isEnabled: boolean;
  importedAt: number;
  originUrl?: string | null;
  contentHash: string;
}

export interface CustomSourceLogEntry {
  time: number;
  level: string;
  message: string;
}

export interface CustomSourceUpdateAlert {
  log: string;
  updateUrl?: string | null;
}

export type CustomSourceStatus =
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'ready'; sources: string[] }
  | { kind: 'failed'; error: string };

interface SourceCapabilities {
  sources: Record<string, { type: string; actions: string[]; qualitys: string[] }>;
}

const LX_QUALITY_ORDER = ['128k', '320k', 'flac', 'flac24bit'] as const;
type LXQuality = (typeof LX_QUALITY_ORDER)[number];

function mapPreferredQuality(q: AudioQuality): LXQuality {
  switch (q) {
    case 'standard':
      return '128k';
    case 'higher':
    case 'exhigh':
      return '320k';
    case 'lossless':
      return 'flac';
    case 'hires':
    case 'sky':
      return 'flac24bit';
  }
}

function pickLXQuality(preferred: LXQuality, available: string[]): LXQuality {
  const valid = available.filter((x): x is LXQuality =>
    (LX_QUALITY_ORDER as readonly string[]).includes(x)
  );
  if (valid.length === 0) return preferred;
  const prefRank = LX_QUALITY_ORDER.indexOf(preferred);
  const atOrBelow = valid
    .filter((q) => LX_QUALITY_ORDER.indexOf(q) <= prefRank)
    .sort((a, b) => LX_QUALITY_ORDER.indexOf(b) - LX_QUALITY_ORDER.indexOf(a));
  if (atOrBelow.length > 0) return atOrBelow[0];
  return valid.sort((a, b) => LX_QUALITY_ORDER.indexOf(a) - LX_QUALITY_ORDER.indexOf(b))[0];
}

function formatInterval(ms: number): string | null {
  if (!ms || ms <= 0) return null;
  const secs = Math.floor(ms / 1000);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function buildMusicInfo(
  track: Track,
  source: 'wy' | 'kw' | 'kg',
  songmid: string | number,
  albumId: string | number,
  hash?: string | null
) {
  const singer = track.artists.map((a) => a.name).join('、');
  const types = LX_QUALITY_ORDER.map((t) => ({ type: t, size: null }));
  const _types = Object.fromEntries(LX_QUALITY_ORDER.map((t) => [t, { size: null }]));
  const picture = track.album?.picUrl ?? '';
  const info: Record<string, any> = {
    name: track.name,
    singer,
    source,
    songmid,
    interval: formatInterval(track.durationMS),
    albumName: track.album?.name ?? '',
    albumId,
    img: picture,
    types,
    _types,
    typeUrl: {},
    meta: {
      songId: songmid,
      albumName: track.album?.name ?? '',
      albumId,
      picUrl: picture,
    },
  };
  if (hash) {
    info.hash = hash;
    info.meta.hash = hash;
  }
  return info;
}

interface ActiveWorker {
  worker: Worker;
  capabilities: Promise<SourceCapabilities>;
  pendingCalls: Map<number, { resolve: (url: string) => void; reject: (err: Error) => void }>;
  callSeq: number;
}

export type HostEventListener = (
  id: string,
  event:
    | { type: 'status'; status: CustomSourceStatus }
    | { type: 'log'; entry: CustomSourceLogEntry }
    | { type: 'updateAlert'; alert: CustomSourceUpdateAlert }
    | { type: 'error'; error: string | null }
) => void;

class CustomSourceHost {
  private workers = new Map<string, ActiveWorker>();
  private listener: HostEventListener | null = null;

  onEvent(listener: HostEventListener) {
    this.listener = listener;
  }

  private emit(
    id: string,
    event:
      | { type: 'status'; status: CustomSourceStatus }
      | { type: 'log'; entry: CustomSourceLogEntry }
      | { type: 'updateAlert'; alert: CustomSourceUpdateAlert }
      | { type: 'error'; error: string | null }
  ) {
    this.listener?.(id, event);
  }

  evict(id: string) {
    const active = this.workers.get(id);
    if (!active) return;
    active.worker.terminate();
    for (const pending of active.pendingCalls.values()) {
      pending.reject(new Error('音源已停止'));
    }
    active.pendingCalls.clear();
    this.workers.delete(id);
  }

  private async ensureWorker(record: CustomSourceRecord): Promise<ActiveWorker> {
    const existing = this.workers.get(record.id);
    if (existing) return existing;

    if (!isTauri()) {
      throw new Error('自定义音源仅在桌面端运行时可用');
    }

    this.emit(record.id, { type: 'status', status: { kind: 'loading' } });
    const script = await backend.customSourceGetScript(record.id);

    const worker = new Worker(new URL('./lxWorker.ts', import.meta.url), {
      type: 'module',
    });

    let resolveInit!: (caps: SourceCapabilities) => void;
    let rejectInit!: (err: Error) => void;
    let initSettled = false;

    const capabilities = new Promise<SourceCapabilities>((resolve, reject) => {
      resolveInit = (caps) => {
        if (initSettled) return;
        initSettled = true;
        clearTimeout(initTimer);
        resolve(caps);
      };
      rejectInit = (err) => {
        if (initSettled) return;
        initSettled = true;
        clearTimeout(initTimer);
        reject(err);
      };
    });

    const initTimer = setTimeout(() => {
      this.evict(record.id);
      const err = new Error('自定义源初始化超时 (12s)');
      this.emit(record.id, { type: 'status', status: { kind: 'failed', error: err.message } });
      this.emit(record.id, { type: 'error', error: err.message });
      rejectInit(err);
    }, 12_000);

    const active: ActiveWorker = {
      worker,
      capabilities,
      pendingCalls: new Map(),
      callSeq: 0,
    };

    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'log') {
        this.emit(record.id, {
          type: 'log',
          entry: { time: Date.now(), level: msg.level ?? 'log', message: String(msg.message ?? '') },
        });
        return;
      }

      if (msg.type === 'updateAlert') {
        this.emit(record.id, {
          type: 'updateAlert',
          alert: { log: String(msg.log ?? ''), updateUrl: msg.updateUrl ?? null },
        });
        return;
      }

      if (msg.type === 'inited') {
        const caps: SourceCapabilities = { sources: msg.sources ?? {} };
        const musicSources = Object.entries(caps.sources)
          .filter(([, v]) => v?.actions?.includes('musicUrl'))
          .map(([k]) => k);
        this.emit(record.id, {
          type: 'status',
          status: { kind: 'ready', sources: musicSources },
        });
        this.emit(record.id, { type: 'error', error: null });
        resolveInit(caps);
        return;
      }

      if (msg.type === 'initFailed') {
        const errorText = String(msg.error || '初始化失败');
        this.emit(record.id, { type: 'status', status: { kind: 'failed', error: errorText } });
        this.emit(record.id, { type: 'error', error: errorText });
        this.evict(record.id);
        rejectInit(new Error(errorText));
        return;
      }

      if (msg.type === 'http') {
        backend
          .customSourceHttp({
            url: msg.url,
            method: msg.method,
            headers: msg.headers,
            bodyBase64: msg.bodyBase64,
            timeoutMs: msg.timeoutMs,
          })
          .then((res) => {
            worker.postMessage({ type: 'httpResponse', reqId: msg.reqId, ...res });
          })
          .catch((err) => {
            worker.postMessage({
              type: 'httpResponse',
              reqId: msg.reqId,
              error: typeof err === 'string' ? err : err?.message || 'HTTP request failed',
            });
          });
        return;
      }

      if (msg.type === 'respond') {
        const pending = active.pendingCalls.get(msg.callId);
        if (!pending) return;
        active.pendingCalls.delete(msg.callId);
        if (msg.ok) {
          pending.resolve(String(msg.result));
        } else {
          pending.reject(new Error(String(msg.result || 'failed')));
        }
      }
    };

    worker.onerror = (err) => {
      const text = err.message || 'Worker 执行异常';
      this.emit(record.id, { type: 'status', status: { kind: 'failed', error: text } });
      this.emit(record.id, { type: 'error', error: text });
      rejectInit(new Error(text));
    };

    this.workers.set(record.id, active);

    worker.postMessage({
      type: 'load',
      script,
      scriptInfo: {
        name: record.metadata.name,
        description: record.metadata.description,
        version: record.metadata.version,
        author: record.metadata.author,
        homepage: record.metadata.homepage,
        rawScript: script,
      },
    });

    return active;
  }

  async verify(record: CustomSourceRecord): Promise<CustomSourceStatus> {
    this.evict(record.id);
    try {
      const active = await this.ensureWorker(record);
      const caps = await active.capabilities;
      const musicSources = Object.entries(caps.sources)
        .filter(([, v]) => v?.actions?.includes('musicUrl'))
        .map(([k]) => k);
      return { kind: 'ready', sources: musicSources };
    } catch (err: any) {
      return { kind: 'failed', error: err?.message || '初始化失败' };
    }
  }

  async warmup(record: CustomSourceRecord, timeoutMs = 12_000): Promise<SourceCapabilities> {
    const active = await this.ensureWorker(record);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        active.capabilities,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('自定义源初始化超时')), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async resolve(
    record: CustomSourceRecord,
    track: Track,
    preferredQuality: AudioQuality,
    opts?: { timeoutMs?: number; signal?: AbortSignal }
  ): Promise<string | null> {
    if (track.programID) return null; // Custom scripts match songs, not podcast episodes.
    const signal = opts?.signal;
    const timeoutMs = opts?.timeoutMs ?? 15_000;
    if (signal?.aborted) return null;

    const active = await this.ensureWorker(record);
    if (signal?.aborted) return null;
    const caps = await active.capabilities;
    if (signal?.aborted) return null;

    const supported = (['wy', 'kw', 'kg'] as const).filter((src) =>
      caps.sources[src]?.actions?.includes('musicUrl')
    );
    if (supported.length === 0) return null;

    let lastErr: Error | null = null;
    for (const src of supported) {
      if (signal?.aborted) return null;
      let musicInfo: Record<string, any> | null = null;
      if (src === 'wy') {
        musicInfo = buildMusicInfo(track, 'wy', track.id, track.album?.id ?? 0);
      } else {
        const match = await backend
          .customSourceLookup(src, {
            id: track.id,
            name: track.name,
            artist: track.artists[0]?.name ?? '',
            duration_ms: track.durationMS,
            is_program: false,
          })
          .catch(() => null);
        if (signal?.aborted) return null;
        if (!match) continue;
        musicInfo = buildMusicInfo(
          track,
          src,
          match.songmid,
          match.albumId ?? '',
          match.hash
        );
      }

      const quality = pickLXQuality(
        mapPreferredQuality(preferredQuality),
        caps.sources[src]?.qualitys ?? []
      );

      try {
        const url = await new Promise<string>((resolve, reject) => {
          if (signal?.aborted) {
            reject(new DOMException('Aborted', 'AbortError'));
            return;
          }
          const callId = ++active.callSeq;
          const onAbort = () => {
            clearTimeout(timer);
            active.pendingCalls.delete(callId);
            reject(new DOMException('Aborted', 'AbortError'));
          };
          const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            active.pendingCalls.delete(callId);
            reject(new Error(`自定义源请求超时 (${Math.round(timeoutMs / 1000)}s)`));
          }, timeoutMs);
          signal?.addEventListener('abort', onAbort, { once: true });

          active.pendingCalls.set(callId, {
            resolve: (u) => {
              clearTimeout(timer);
              signal?.removeEventListener('abort', onAbort);
              resolve(u);
            },
            reject: (e) => {
              clearTimeout(timer);
              signal?.removeEventListener('abort', onAbort);
              reject(e);
            },
          });
          active.worker.postMessage({
            type: 'dispatch',
            callId,
            source: src,
            action: 'musicUrl',
            info: {
              type: quality,
              musicInfo,
            },
          });
        });
        if (!signal?.aborted) {
          this.emit(record.id, { type: 'error', error: null });
        }
        return url.replace(/^http:\/\//, 'https://');
      } catch (err: any) {
        if (signal?.aborted || err?.name === 'AbortError') return null;
        lastErr = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (lastErr && !signal?.aborted) {
      this.emit(record.id, { type: 'error', error: lastErr.message });
    }
    return null;
  }
}

export const customSourceHost = new CustomSourceHost();
