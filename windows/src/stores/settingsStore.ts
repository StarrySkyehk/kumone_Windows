import { create } from 'zustand';
import { backend, isTauri } from '../lib/api';
import { audioEngine, EQ_PRESETS } from '../lib/audioEngine';
import {
  AppearanceMode,
  AppLocale,
  AudioQuality,
  AudioSourceID,
  DesktopLyricsSettings,
  EqSettings,
  NowPlayingLayout,
  SettingsState,
} from '../types/music';

const DEFAULT_SETTINGS: SettingsState = {
  appearance: 'system',
  locale: navigator.language.startsWith('en') ? 'en' : 'zh-CN',
  audioQuality: 'lossless',
  unblockEnabled: true,
  unblockOrder: ['pyncmd', 'kugou', 'kuwo'],
  enabledBuiltInSources: ['pyncmd', 'kugou', 'kuwo'],
  showHotSearch: true,
  showTranslation: true,
  showRomaji: false,
  lyricsFontScale: 1,
  nowPlayingLayout: 'classic',
  autoPlayOnLaunch: false,
  autoNextRetryCount: 3,
  autoNextRetryTimeoutSec: 5,
  closeToTray: true,
  scrobbleEnabled: true,
  autoCheckUpdates: true,
  customDownloadDir: '',
  desktopLyrics: {
    visible: false,
    locked: false,
    fontSize: 28,
    subFontSize: 16,
    showTranslation: true,
    translationFirst: false,
    twoLine: true,
    opacity: 0.96,
    color: '#FFFFFF',
    karaoke: true,
    showBackground: true,
    backgroundOpacity: 0.55,
    textStroke: true,
  },
  eq: {
    enabled: false,
    preset: 'flat',
    preamp: 0,
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
};

function applyAppearance(mode: AppearanceMode) {
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const dark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', dark);
}

interface SettingsStore extends SettingsState {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  update: (patch: Partial<SettingsState>) => void;
  updateDesktopLyrics: (patch: Partial<DesktopLyricsSettings>) => void;
  updateEq: (patch: Partial<EqSettings>) => void;
  applyEqPreset: (presetKey: string) => void;
  setAppearance: (mode: AppearanceMode) => void;
  setLocale: (locale: AppLocale) => void;
  setAudioQuality: (q: AudioQuality) => void;
  setUnblockOrder: (order: string[]) => void;
  setNowPlayingLayout: (layout: NowPlayingLayout) => void;
}

function persistSettings(state: SettingsState) {
  const payload: SettingsState = {
    appearance: state.appearance,
    locale: state.locale,
    audioQuality: state.audioQuality,
    unblockEnabled: state.unblockEnabled,
    unblockOrder: state.unblockOrder,
    enabledBuiltInSources: state.enabledBuiltInSources,
    showHotSearch: state.showHotSearch,
    showTranslation: state.showTranslation,
    showRomaji: state.showRomaji,
    lyricsFontScale: state.lyricsFontScale,
    nowPlayingLayout: state.nowPlayingLayout,
    autoPlayOnLaunch: state.autoPlayOnLaunch,
    autoNextRetryCount: state.autoNextRetryCount,
    autoNextRetryTimeoutSec: state.autoNextRetryTimeoutSec,
    closeToTray: state.closeToTray,
    scrobbleEnabled: state.scrobbleEnabled,
    autoCheckUpdates: state.autoCheckUpdates,
    customDownloadDir: state.customDownloadDir,
    desktopLyrics: state.desktopLyrics,
    eq: state.eq,
  };
  try {
    localStorage.setItem('kumone.settings', JSON.stringify(payload));
  } catch {}
  if (isTauri()) {
    void backend.saveStore('settings', payload).catch(() => {});
  }
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...DEFAULT_SETTINGS,
  hydrated: false,

  hydrate: async () => {
    let loaded: Partial<SettingsState> | null = null;
    if (isTauri()) {
      loaded = await backend.loadStore<Partial<SettingsState>>('settings').catch(() => null);
    }
    if (!loaded) {
      try {
        const raw = localStorage.getItem('kumone.settings');
        if (raw) loaded = JSON.parse(raw);
      } catch {}
    }
    const merged: SettingsState = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
      customDownloadDir:
        typeof loaded?.customDownloadDir === 'string'
          ? loaded.customDownloadDir.trim()
          : DEFAULT_SETTINGS.customDownloadDir,
      desktopLyrics: {
        ...DEFAULT_SETTINGS.desktopLyrics,
        ...(loaded?.desktopLyrics ?? {}),
        subFontSize:
          typeof loaded?.desktopLyrics?.subFontSize === 'number' &&
          Number.isFinite(loaded.desktopLyrics.subFontSize)
            ? Math.max(10, Math.min(36, Math.round(loaded.desktopLyrics.subFontSize)))
            : Math.max(
                10,
                Math.min(36, Math.round((loaded?.desktopLyrics?.fontSize ?? DEFAULT_SETTINGS.desktopLyrics.fontSize) * 0.56))
              ),
        translationFirst:
          typeof loaded?.desktopLyrics?.translationFirst === 'boolean'
            ? loaded.desktopLyrics.translationFirst
            : DEFAULT_SETTINGS.desktopLyrics.translationFirst,
        showBackground:
          typeof loaded?.desktopLyrics?.showBackground === 'boolean'
            ? loaded.desktopLyrics.showBackground
            : DEFAULT_SETTINGS.desktopLyrics.showBackground,
        backgroundOpacity:
          typeof loaded?.desktopLyrics?.backgroundOpacity === 'number' &&
          Number.isFinite(loaded.desktopLyrics.backgroundOpacity)
            ? Math.max(0.05, Math.min(0.95, loaded.desktopLyrics.backgroundOpacity))
            : DEFAULT_SETTINGS.desktopLyrics.backgroundOpacity,
        textStroke:
          typeof loaded?.desktopLyrics?.textStroke === 'boolean'
            ? loaded.desktopLyrics.textStroke
            : DEFAULT_SETTINGS.desktopLyrics.textStroke,
      },
      eq: {
        ...DEFAULT_SETTINGS.eq,
        ...(loaded?.eq ?? {}),
      },
      enabledBuiltInSources: Array.isArray(loaded?.enabledBuiltInSources)
        ? loaded.enabledBuiltInSources
        : DEFAULT_SETTINGS.enabledBuiltInSources,
      autoNextRetryCount:
        typeof loaded?.autoNextRetryCount === 'number' && Number.isFinite(loaded.autoNextRetryCount)
          ? Math.max(0, Math.min(10, Math.round(loaded.autoNextRetryCount)))
          : DEFAULT_SETTINGS.autoNextRetryCount,
      autoNextRetryTimeoutSec:
        typeof loaded?.autoNextRetryTimeoutSec === 'number' && Number.isFinite(loaded.autoNextRetryTimeoutSec)
          ? Math.max(2, Math.min(30, Math.round(loaded.autoNextRetryTimeoutSec)))
          : DEFAULT_SETTINGS.autoNextRetryTimeoutSec,
    };
    set({ ...merged, hydrated: true });
    applyAppearance(merged.appearance);
    audioEngine.applyEq(merged.eq.enabled, merged.eq.preamp, merged.eq.gains);

    if (isTauri()) {
      const { visible, locked } = merged.desktopLyrics;
      await backend.setDesktopLyricsLocked(locked).catch(() => {});
      if (visible) {
        await backend.setDesktopLyricsVisible(true).catch(() => {});
        // Re-apply after show so WS_EX_TRANSPARENT click-through reliably sticks on Windows.
        if (locked) {
          await backend.setDesktopLyricsLocked(true).catch(() => {});
        }
      }
    }

    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (get().appearance === 'system') applyAppearance('system');
    });
  },

  update: (patch) => {
    set(patch);
    persistSettings(get());
  },

  updateDesktopLyrics: (patch) => {
    const next = { ...get().desktopLyrics, ...patch };
    set({ desktopLyrics: next });
    persistSettings(get());
    if (isTauri()) {
      if ('visible' in patch) {
        void backend
          .setDesktopLyricsVisible(next.visible)
          .then(() => {
            if ('locked' in patch || (next.visible && next.locked)) {
              return backend.setDesktopLyricsLocked(next.locked);
            }
          })
          .catch(() => {});
      } else if ('locked' in patch) {
        void backend.setDesktopLyricsLocked(next.locked).catch(() => {});
      }
    }
  },

  updateEq: (patch) => {
    const next = { ...get().eq, ...patch };
    set({ eq: next });
    audioEngine.applyEq(next.enabled, next.preamp, next.gains);
    persistSettings(get());
  },

  applyEqPreset: (presetKey) => {
    const preset = EQ_PRESETS[presetKey];
    if (!preset) return;
    const next: EqSettings = {
      ...get().eq,
      preset: presetKey,
      preamp: preset.preamp,
      gains: [...preset.gains],
    };
    set({ eq: next });
    audioEngine.applyEq(next.enabled, next.preamp, next.gains);
    persistSettings(get());
  },

  setAppearance: (appearance) => {
    set({ appearance });
    applyAppearance(appearance);
    persistSettings(get());
  },

  setLocale: (locale) => {
    set({ locale });
    persistSettings(get());
  },

  setAudioQuality: (audioQuality) => {
    set({ audioQuality });
    persistSettings(get());
  },

  setUnblockOrder: (unblockOrder) => {
    set({ unblockOrder });
    persistSettings(get());
  },

  setNowPlayingLayout: (nowPlayingLayout) => {
    set({ nowPlayingLayout });
    persistSettings(get());
  },
}));
