import { backend, isTauri } from './api';
import { customSourceHost } from './customSourceHost';
import { useCustomSourceStore } from '../stores/customSourceStore';
import { useSettingsStore } from '../stores/settingsStore';
import { Track } from '../types/music';

const RACE_BATCH_SIZE = 20;

export interface ResolvedDownloadUrl {
  url: string;
  sourceName: string;
  isUnblocked: boolean;
}

interface Candidate {
  sourceId: string;
  displayName: string;
  run: (signal: AbortSignal) => Promise<string | null>;
}

function raceCandidates(
  batch: Candidate[],
  parentSignal?: AbortSignal
): Promise<{ sourceId: string; displayName: string; url: string } | null> {
  if (batch.length === 0 || parentSignal?.aborted) return Promise.resolve(null);

  const batchAbort = new AbortController();
  const onParentAbort = () => batchAbort.abort();
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });

  return new Promise((resolve) => {
    let settled = false;
    let remaining = batch.length;

    const finish = (winner: { sourceId: string; displayName: string; url: string } | null) => {
      if (settled) return;
      settled = true;
      parentSignal?.removeEventListener('abort', onParentAbort);
      if (winner) batchAbort.abort();
      resolve(winner);
    };

    for (const c of batch) {
      c.run(batchAbort.signal)
        .then((url) => {
          if (!settled && url && /^https?:\/\//i.test(url)) {
            finish({ sourceId: c.sourceId, displayName: c.displayName, url });
            return;
          }
          remaining -= 1;
          if (remaining === 0) finish(null);
        })
        .catch(() => {
          remaining -= 1;
          if (remaining === 0) finish(null);
        });
    }
  });
}

/**
 * Resolves a real, probed, downloadable audio URL for a track using the official
 * endpoint first and falling back to racing enabled unblock/custom sources.
 */
export async function resolveDownloadableUrl(
  track: Track,
  opts?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<ResolvedDownloadUrl | null> {
  if (!isTauri()) return null;
  const settings = useSettingsStore.getState();
  const timeoutMs = opts?.timeoutMs ?? 8_000;
  const probeTimeout = Math.max(1500, Math.min(timeoutMs, 4_000));
  const signal = opts?.signal;

  // 1) Official endpoint (skip free-trial snippets so downloads get the full song when possible).
  try {
    const res = await backend.songUrl([track.id], settings.audioQuality);
    const item = res?.data?.[0];
    if (item?.url && !item?.freeTrialInfo) {
      const normalized = String(item.url).replace(/^http:\/\//, 'https://');
      const probe = await backend.probeAudioUrl(normalized, probeTimeout).catch(() => null);
      if (probe?.ok) {
        return {
          url: probe.finalUrl || normalized,
          sourceName: '官方音源',
          isUnblocked: false,
        };
      }
    }
  } catch {}

  if (signal?.aborted || !settings.unblockEnabled) return null;

  // 2) Fallback: race up to 20 enabled custom/built-in unblock sources concurrently.
  const csStore = useCustomSourceStore.getState();
  const orderedIds = csStore.effectiveOrder();
  const builtInSet = new Set<string>(settings.enabledBuiltInSources);
  const candidates: Candidate[] = [];

  for (const sourceId of orderedIds) {
    const wrap = (displayName: string, fetcher: (sig: AbortSignal) => Promise<string | null>): Candidate => ({
      sourceId,
      displayName,
      run: async (sig) => {
        const rawUrl = await fetcher(sig);
        if (!rawUrl || sig.aborted || !/^https?:\/\//i.test(rawUrl)) return null;
        const probe = await backend.probeAudioUrl(rawUrl, probeTimeout).catch(() => null);
        if (sig.aborted || !probe?.ok) return null;
        return probe.finalUrl || rawUrl;
      },
    });

    if (sourceId.startsWith('custom:')) {
      const cid = sourceId.slice('custom:'.length);
      const record = csStore.records.find((r) => r.id === cid);
      if (!record || !record.isEnabled || track.programID) continue;
      candidates.push(
        wrap(record.metadata.name, (sig) =>
          customSourceHost.resolve(record, track, settings.audioQuality, {
            timeoutMs,
            signal: sig,
          })
        )
      );
    } else if (builtInSet.has(sourceId) && (!track.programID || sourceId === 'pyncmd')) {
      const builtInName =
        sourceId === 'pyncmd'
          ? 'pyncmd'
          : sourceId === 'kugou'
            ? '酷狗音乐'
            : sourceId === 'kuwo'
              ? '酷我音乐'
              : sourceId;
      candidates.push(
        wrap(builtInName, async () => {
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
        })
      );
    }
  }

  for (let offset = 0; offset < candidates.length; offset += RACE_BATCH_SIZE) {
    if (signal?.aborted) return null;
    const batch = candidates.slice(offset, offset + RACE_BATCH_SIZE);
    const winner = await raceCandidates(batch, signal);
    if (winner) {
      return {
        url: winner.url,
        sourceName: winner.displayName,
        isUnblocked: true,
      };
    }
  }

  return null;
}
