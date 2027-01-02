import React, { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { ArrowDownToLine, Lock, Pause, Play, SkipBack, SkipForward, Unlock, X } from 'lucide-react';
import { backend, isTauri } from '../lib/api';
import { lineKaraokeProgress } from '../lib/lyrics';
import { DesktopLyricsSettings, LyricLine } from '../types/music';

interface LyricsSyncPayload {
  trackTitle: string;
  artist: string;
  isPlaying: boolean;
  currentTime: number;
  currentLine: LyricLine | null;
  nextLine: LyricLine | null;
  settings: DesktopLyricsSettings;
}

const DEFAULT_PAYLOAD: LyricsSyncPayload = {
  trackTitle: 'Kumone',
  artist: '雲の音',
  isPlaying: false,
  currentTime: 0,
  currentLine: null,
  nextLine: null,
  settings: {
    visible: true,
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
};

export const DesktopLyrics: React.FC = () => {
  const [data, setData] = useState<LyricsSyncPayload>(DEFAULT_PAYLOAD);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    listen<LyricsSyncPayload>('kumone://lyrics-state', (e) => {
      if (e.payload) setData(e.payload);
    }).then((fn) => {
      if (cancelled) {
        fn();
        return;
      }
      unlisten = fn;
      void backend.lyricsWindowCommand('request-sync').catch(() => {});
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const line = data.currentLine;
  const progress =
    line && data.settings.karaoke
      ? lineKaraokeProgress(line, data.currentTime)
      : 1;
  const originalText = line?.text || data.trackTitle || 'Kumone';
  const translationText = data.settings.showTranslation && line?.translation ? line.translation : '';
  const nextLineText = data.settings.twoLine && data.nextLine?.text ? data.nextLine.text : '';
  const isSwapped = Boolean(data.settings.translationFirst && translationText);
  const mainText = isSwapped ? translationText : originalText;
  const subText = isSwapped ? originalText : translationText || nextLineText;

  const showBg = data.settings.showBackground ?? true;
  const bgOpacity = Math.max(0.05, Math.min(0.95, data.settings.backgroundOpacity ?? 0.55));
  const showStroke = data.settings.textStroke ?? true;
  const subFontSize = Math.max(
    10,
    Math.min(36, data.settings.subFontSize ?? Math.max(13, Math.round(data.settings.fontSize * 0.56)))
  );
  const mainStrokeWidth = Math.max(2.5, Math.round((data.settings.fontSize / 28) * 3.5 * 10) / 10);
  const subStrokeWidth = Math.max(1.8, Math.round((subFontSize / 16) * 2.5 * 10) / 10);
  const useKaraokeOnMain = Boolean(data.settings.karaoke && line && !isSwapped);

  const cmd = (action: string) => {
    if (isTauri()) void backend.lyricsWindowCommand(action).catch(() => {});
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`w-screen h-screen flex flex-col items-center justify-center px-4 transition-colors rounded-2xl ${
        hovered && !data.settings.locked ? 'bg-black/25 border border-white/15' : 'bg-transparent'
      }`}
    >
      {/* Hover control bar */}
      <div
        data-tauri-drag-region
        className={`flex items-center gap-2 mb-1.5 px-3 py-1 rounded-full bg-black/55 text-white transition-opacity duration-200 ${
          hovered && !data.settings.locked ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button onClick={() => cmd('prev')} className="p-1 hover:text-[var(--km-accent)] cursor-pointer">
          <SkipBack className="w-3.5 h-3.5 fill-current" />
        </button>
        <button onClick={() => cmd('toggle')} className="p-1 hover:text-[var(--km-accent)] cursor-pointer">
          {data.isPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
        </button>
        <button onClick={() => cmd('next')} className="p-1 hover:text-[var(--km-accent)] cursor-pointer">
          <SkipForward className="w-3.5 h-3.5 fill-current" />
        </button>
        <span className="w-px h-3 bg-white/25 mx-1" />
        <button
          onClick={() => void backend.centerDesktopLyrics().catch(() => {})}
          className="p-1 hover:text-[var(--km-accent)] cursor-pointer"
          title="置中到屏幕底部"
        >
          <ArrowDownToLine className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => void backend.setDesktopLyricsLocked(!data.settings.locked)}
          className="p-1 hover:text-[var(--km-accent)] cursor-pointer"
          title="锁定 / 解锁"
        >
          {data.settings.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={() => void backend.setDesktopLyricsVisible(false)}
          className="p-1 hover:text-red-400 cursor-pointer"
          title="关闭桌面歌词"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Lyric text container with optional semi-transparent backing */}
      <div
        data-tauri-drag-region
        className={`max-w-full rounded-2xl flex flex-col items-center cursor-move transition-colors duration-150 ${
          showBg ? 'px-5 py-2 border border-white/10 shadow-sm' : 'px-2 py-0.5'
        }`}
        style={{
          backgroundColor: showBg ? `rgba(12, 12, 16, ${bgOpacity})` : 'transparent',
          opacity: data.settings.opacity,
        }}
      >
        {/* Main lyric line */}
        <div
          data-tauri-drag-region
          className="relative inline-block max-w-full px-1 text-center font-extrabold tracking-tight leading-tight"
          style={{ fontSize: `${data.settings.fontSize}px` }}
        >
          {showStroke && (
            <span
              aria-hidden="true"
              className="absolute inset-0 px-1 block truncate lyrics-stroke-outline select-none pointer-events-none"
              style={{ WebkitTextStroke: `${mainStrokeWidth}px rgba(0, 0, 0, 0.88)` }}
            >
              {mainText}
            </span>
          )}
          {useKaraokeOnMain ? (
            <span
              className="relative block truncate karaoke-text"
              style={{
                backgroundImage: `linear-gradient(90deg, ${data.settings.color} ${progress * 100}%, rgba(255,255,255,0.52) ${Math.min(100, progress * 100 + 5)}%)`,
              }}
            >
              {mainText}
            </span>
          ) : (
            <span className="relative block truncate" style={{ color: data.settings.color }}>
              {mainText}
            </span>
          )}
        </div>

        {/* Translation or Next Line */}
        {subText && (
          <div
            data-tauri-drag-region
            className="relative inline-block max-w-full mt-1 px-1 text-center font-semibold"
            style={{ fontSize: `${subFontSize}px` }}
          >
            {showStroke && (
              <span
                aria-hidden="true"
                className="absolute inset-0 px-1 block truncate lyrics-stroke-outline select-none pointer-events-none"
                style={{ WebkitTextStroke: `${subStrokeWidth}px rgba(0, 0, 0, 0.88)` }}
              >
                {subText}
              </span>
            )}
            <span className="relative block truncate text-white/90">
              {subText}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
