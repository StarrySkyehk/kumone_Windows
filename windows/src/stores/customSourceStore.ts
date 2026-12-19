import { create } from 'zustand';
import { backend, isTauri } from '../lib/api';
import {
  customSourceHost,
  CustomSourceLogEntry,
  CustomSourceRecord,
  CustomSourceStatus,
  CustomSourceUpdateAlert,
} from '../lib/customSourceHost';
import { AudioSourceID } from '../types/music';
import { useSettingsStore } from './settingsStore';

export const BUILT_IN_SOURCE_IDS: AudioSourceID[] = ['pyncmd', 'kugou', 'kuwo'];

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
  hydrated: boolean;

  hydrate: () => Promise<void>;
  importText: (script: string, originUrl?: string | null, fallbackName?: string | null) => Promise<CustomSourceRecord>;
  importUrl: (url: string) => Promise<CustomSourceRecord>;
  setCustomEnabled: (id: string, enabled: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  verify: (id: string) => Promise<CustomSourceStatus>;
  effectiveOrder: () => string[];
  moveSource: (sourceId: string, dir: -1 | 1) => void;
  toggleSource: (sourceId: string) => Promise<void>;
}

let listenerWired = false;

export const useCustomSourceStore = create<CustomSourceStoreState>((set, get) => ({
  records: [],
  statuses: {},
  errors: {},
  logs: {},
  updateAlerts: {},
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
    // Kick off verification right after import like upstream Kumone.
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
    set((s) => ({
      records: s.records.map((r) => (r.id === id ? { ...r, isEnabled: enabled } : r)),
      statuses: enabled ? s.statuses : { ...s.statuses, [id]: { kind: 'unknown' } },
      errors: { ...s.errors, [id]: null },
    }));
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
      delete nextStatuses[id];
      delete nextErrors[id];
      delete nextLogs[id];
      delete nextAlerts[id];
      return {
        records,
        statuses: nextStatuses,
        errors: nextErrors,
        logs: nextLogs,
        updateAlerts: nextAlerts,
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
