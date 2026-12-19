import React, { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Lock, Pause, Play, SkipBack, SkipForward, Unlock, X } from 'lucide-react';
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
    showTranslation: true,
    twoLine: true,
    opacity: 0.96,
    color: '#FFFFFF',
    karaoke: true,
  },
};

export const DesktopLyrics: React.FC = () => {
  const [data, setData] = useState<LyricsSyncPayload>(DEFAULT_PAYLOAD);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    listen<LyricsSyncPayload>('kumone://lyrics-state', (e) => {
      if (e.payload) setData(e.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const line = data.currentLine;
  const progress =
    line && data.settings.karaoke
      ? lineKaraokeProgress(line, data.currentTime)
      : 1;
  const mainText = line?.text || data.trackTitle || 'Kumone';
  const subText =
    data.settings.showTranslation && line?.translation
      ? line.translation
      : data.settings.twoLine && data.nextLine?.text
        ? data.nextLine.text
        : '';

  const cmd = (action: string) => {
    if (isTauri()) void backend.lyricsWindowCommand(action).catch(() => {});
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`w-screen h-screen flex flex-col items-center justify-center px-6 transition-colors rounded-2xl ${
        hovered && !data.settings.locked ? 'bg-black/35 backdrop-blur-md border border-white/15' : 'bg-transparent'
      }`}
    >
      {/* Hover control bar */}
      <div
        data-tauri-drag-region
        className={`flex items-center gap-2 mb-1 px-3 py-1 rounded-full bg-black/45 backdrop-blur-md text-white transition-opacity duration-200 ${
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

      {/* Main lyric line */}
      <div
        data-tauri-drag-region
        className="text-center font-extrabold tracking-tight leading-tight max-w-full truncate cursor-move"
        style={{
          fontSize: `${data.settings.fontSize}px`,
          opacity: data.settings.opacity,
        }}
      >
        {data.settings.karaoke && line ? (
          <span
            className="karaoke-text"
            style={{
              backgroundImage: `linear-gradient(90deg, ${data.settings.color} ${progress * 100}%, rgba(255,255,255,0.48) ${Math.min(100, progress * 100 + 5)}%)`,
              filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.68))',
            }}
          >
            {mainText}
          </span>
        ) : (
          <span className="lyrics-stroke" style={{ color: data.settings.color }}>
            {mainText}
          </span>
        )}
      </div>

      {/* Translation or Next Line */}
      {subText && (
        <div
          data-tauri-drag-region
          className="mt-1 text-center font-semibold text-white/85 lyrics-stroke max-w-full truncate cursor-move"
          style={{ fontSize: `${Math.max(13, Math.round(data.settings.fontSize * 0.56))}px` }}
        >
          {subText}
        </div>
      )}
    </div>
  );
};
