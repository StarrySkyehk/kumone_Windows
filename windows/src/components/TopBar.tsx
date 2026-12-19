import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  PanelLeft,
  Search,
  Square,
  X,
} from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { currentRoute, useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { isTauri, musicApi } from '../lib/api';
import { resolveMusicLink } from '../lib/links';
import { backend } from '../lib/api';
import { normalizeTrack } from '../types/music';
import { usePlayerStore } from '../stores/playerStore';

export const TopBar: React.FC = () => {
  const state = useAppStore();
  const {
    historyIndex,
    history,
    goBack,
    goForward,
    sidebarOpen,
    setSidebarOpen,
    navigate,
    addSearchHistory,
    toast,
  } = state;
  const route = currentRoute(state);
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [query, setQuery] = useState('');
  const [placeholder, setPlaceholder] = useState(t.searchPlaceholder);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isTauri() || !state.upstreamConfigured) return;
    musicApi
      .searchDefaultKeyword()
      .then((kw) => {
        if (kw) setPlaceholder(kw);
      })
      .catch(() => {});
  }, [state.upstreamConfigured]);

  useEffect(() => {
    if (!query.trim() || !isTauri() || !state.upstreamConfigured) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      musicApi
        .searchSuggestKeywords(query.trim())
        .then((list) => setSuggestions(list.slice(0, 8)))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [query, state.upstreamConfigured]);

  const pageTitle = (() => {
    switch (route.page) {
      case 'home': return t.home;
      case 'explore': return t.explore;
      case 'fm': return t.fm;
      case 'toplists': return t.toplists;
      case 'daily': return t.dailySongs;
      case 'recents': return t.recents;
      case 'collections': return t.collections;
      case 'cloud': return t.cloud;
      case 'podcasts': return t.podcasts;
      case 'radio': return t.podcasts;
      case 'playlist': return '歌单';
      case 'album': return t.albums;
      case 'artist': return '歌手';
      case 'search': return `搜索：${route.query}`;
    }
  })();

  const handleSubmit = async (value?: string) => {
    const text = (value ?? query).trim();
    if (!text) return;
    setFocused(false);

    // Check pasted link first (#160)
    const link = resolveMusicLink(text);
    if (link?.route) {
      setQuery('');
      navigate(link.route);
      return;
    }
    if (link?.songId && isTauri()) {
      try {
        const res = await backend.songDetails([link.songId]);
        const song = res.songs?.[0];
        if (song) {
          const track = normalizeTrack(song);
          await usePlayerStore.getState().playTrack(track, [track]);
          toast(`正在播放：${track.name}`, 'success');
          setQuery('');
          return;
        }
      } catch {}
    }

    addSearchHistory(text);
    setQuery(text);
    navigate({ page: 'search', query: text });
  };

  const winAction = async (kind: 'min' | 'max' | 'close') => {
    if (!isTauri()) return;
    const win = getCurrentWindow();
    if (kind === 'min') await win.minimize();
    if (kind === 'max') await win.toggleMaximize();
    if (kind === 'close') {
      if (useSettingsStore.getState().closeToTray) {
        await win.hide();
      } else {
        await backend.quitApp();
      }
    }
  };

  return (
    <header
      data-tauri-drag-region
      className="h-[52px] px-4 flex items-center justify-between gap-4 border-b border-[var(--km-border)] bg-[var(--km-bg)]/80 backdrop-blur-xl flex-shrink-0 relative z-20"
    >
      {/* Left: sidebar toggle + history + title */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] cursor-pointer"
          title="切换侧边栏"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <button
          onClick={goBack}
          disabled={historyIndex <= 0}
          className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={goForward}
          disabled={historyIndex >= history.length - 1}
          className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <h1 className="ml-2 text-[15px] font-bold tracking-tight text-[var(--km-text)] truncate pointer-events-none">
          {pageTitle}
        </h1>
      </div>

      {/* Right: Capsule Search + Windows caption buttons */}
      <div className="flex items-center gap-3">
        <div className="relative w-[240px] sm:w-[270px]">
          <div className="flex items-center gap-2 h-8 px-3 rounded-full bg-[var(--km-surface-strong)] border border-[var(--km-border)] focus-within:border-[var(--km-accent)]/60 transition-colors shadow-xs">
            <Search className="w-3.5 h-3.5 text-[var(--km-text-tertiary)] flex-shrink-0" />
            <input
              id="km-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => {
                if (blurTimer.current) clearTimeout(blurTimer.current);
                setFocused(true);
              }}
              onBlur={() => {
                blurTimer.current = setTimeout(() => setFocused(false), 160);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit();
                if (e.key === 'Escape') setFocused(false);
              }}
              placeholder={placeholder}
              className="w-full bg-transparent outline-none text-[12.5px] text-[var(--km-text)] placeholder:text-[var(--km-text-tertiary)]"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="text-[var(--km-text-tertiary)] hover:text-[var(--km-text)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {focused && suggestions.length > 0 && (
            <div className="absolute right-0 top-10 w-full py-1.5 rounded-xl glass-panel border border-[var(--km-border-strong)] z-50 animate-pop-in">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onMouseDown={() => void handleSubmit(s)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-[12.5px] text-[var(--km-text)] hover:bg-[var(--km-card-hover)] text-left cursor-pointer"
                >
                  <Search className="w-3 h-3 text-[var(--km-text-tertiary)]" />
                  <span className="truncate">{s}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Custom frameless window controls */}
        {isTauri() && (
          <div className="flex items-center -mr-2">
            <button
              onClick={() => void winAction('min')}
              className="w-9 h-8 flex items-center justify-center rounded-md text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] cursor-pointer"
              title="最小化"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void winAction('max')}
              className="w-9 h-8 flex items-center justify-center rounded-md text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] cursor-pointer"
              title="最大化"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              onClick={() => void winAction('close')}
              className="w-9 h-8 flex items-center justify-center rounded-md text-[var(--km-text-secondary)] hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
              title="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
