import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Disc3,
  Heart,
  MessageSquare,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
} from 'lucide-react';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { extractCoverColors } from '../lib/color';
import { formatDuration, sizedImage } from '../lib/format';
import { lineKaraokeProgress } from '../lib/lyrics';
import { getStrings } from '../lib/i18n';
import { VinylTurntable } from './VinylTurntable';
import { CommentsContent } from './CommentsSheet';

export const NowPlaying: React.FC = () => {
  const { nowPlayingOpen, setNowPlayingOpen, likedIds, toggleLike, setEqOpen, navigate } =
    useAppStore();
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeat,
    lyrics,
    activeLyricIdx,
    coverColors,
    sleepTimerEnd,
    setCoverColors,
    togglePlay,
    playNext,
    playPrev,
    seek,
    toggleShuffle,
    cycleRepeat,
    setSleepTimer,
  } = usePlayerStore();
  const {
    locale,
    showTranslation,
    showRomaji,
    nowPlayingLayout,
    setNowPlayingLayout,
    desktopLyrics,
    updateDesktopLyrics,
  } = useSettingsStore();
  const t = getStrings(locale);
  const [rightTab, setRightTab] = useState<'lyrics' | 'comments'>('lyrics');
  const [sleepOpen, setSleepOpen] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!currentTrack?.album?.picUrl) {
      setCoverColors(['#2C2E3B', '#16171E']);
      return;
    }
    extractCoverColors(sizedImage(currentTrack.album.picUrl, 120)).then(setCoverColors);
  }, [currentTrack?.album?.picUrl, setCoverColors]);

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const target = activeLineRef.current;
    if (!nowPlayingOpen || rightTab !== 'lyrics' || !container || !target) return;
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const nextTop =
      container.scrollTop + (tRect.top - cRect.top) - (container.clientHeight - tRect.height) / 2;
    container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
  }, [activeLyricIdx, nowPlayingOpen, rightTab]);

  useEffect(() => {
    if (!nowPlayingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNowPlayingOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nowPlayingOpen, setNowPlayingOpen]);

  if (!nowPlayingOpen || !currentTrack) return null;

  const liked = likedIds.has(currentTrack.id);
  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-40 text-white flex flex-col overflow-clip animate-slide-up"
      style={{
        background: `linear-gradient(155deg, ${coverColors[0]} 0%, ${coverColors[1]} 68%, #0E0E12 100%)`,
      }}
    >
      {/* Subtle blurred cover ambient backdrop */}
      {currentTrack.album?.picUrl && (
        <img
          src={sizedImage(currentTrack.album.picUrl, 400)}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-20 blur-[90px] scale-125 pointer-events-none"
        />
      )}

      {/* Top controls */}
      <div
        data-tauri-drag-region
        className="relative z-10 h-16 px-6 flex items-center justify-between flex-shrink-0"
      >
        <button
          onClick={() => setNowPlayingOpen(false)}
          className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer"
          title="收起 (Esc)"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        {/* Layout mode switcher */}
        <div className="flex items-center gap-1 p-1 rounded-full bg-white/12 backdrop-blur-md">
          {([
            ['classic', t.classicMode, <Square key="c" className="w-3.5 h-3.5" />],
            ['vinyl', t.vinylMode, <Disc3 key="v" className="w-3.5 h-3.5" />],
            ['minimal', t.minimalMode, <Sparkles key="m" className="w-3.5 h-3.5" />],
          ] as const).map(([key, label, icon]) => (
            <button
              key={key}
              onClick={() => setNowPlayingLayout(key)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                nowPlayingLayout === key
                  ? 'bg-white text-[#111] shadow-sm'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Right utilities */}
        <div className="flex items-center gap-2 relative">
          <button
            onClick={() => updateDesktopLyrics({ visible: !desktopLyrics.visible })}
            className={`px-2.5 h-8 rounded-full text-[12px] font-semibold backdrop-blur-md cursor-pointer transition-colors ${
              desktopLyrics.visible ? 'bg-[var(--km-accent)] text-white' : 'bg-white/12 hover:bg-white/22 text-white/85'
            }`}
          >
            词
          </button>
          <button
            onClick={() => setEqOpen(true)}
            className="w-8 h-8 rounded-full bg-white/12 hover:bg-white/22 backdrop-blur-md flex items-center justify-center cursor-pointer"
            title={t.equalizer}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSleepOpen((v) => !v)}
            className={`w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer ${
              sleepTimerEnd ? 'bg-[var(--km-accent)] text-white' : 'bg-white/12 hover:bg-white/22'
            }`}
            title={t.sleepTimer}
          >
            <Moon className="w-4 h-4" />
          </button>
          {sleepOpen && (
            <div className="absolute right-0 top-10 w-36 py-1.5 rounded-xl bg-[#1C1C22]/95 border border-white/15 backdrop-blur-xl shadow-2xl z-30 text-[12.5px]">
              {[15, 30, 45, 60, 90].map((min) => (
                <button
                  key={min}
                  onClick={() => {
                    setSleepTimer(min);
                    setSleepOpen(false);
                  }}
                  className="w-full px-3.5 py-1.5 text-left hover:bg-white/12 cursor-pointer"
                >
                  {min} 分钟
                </button>
              ))}
              {sleepTimerEnd && (
                <button
                  onClick={() => {
                    setSleepTimer(null);
                    setSleepOpen(false);
                  }}
                  className="w-full px-3.5 py-1.5 text-left text-red-400 hover:bg-white/12 cursor-pointer border-t border-white/10 mt-1 pt-2"
                >
                  取消定时
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 min-h-0 px-8 lg:px-16 pb-10 flex flex-col lg:flex-row items-center justify-center gap-10 lg:gap-16">
        {/* Left: Cover / Vinyl + Track Info + Controls */}
        <div
          className={`flex flex-col items-center justify-center ${
            nowPlayingLayout === 'minimal' ? 'w-full max-w-md' : 'w-full lg:w-[44%] max-w-[400px]'
          }`}
        >
          {nowPlayingLayout === 'vinyl' ? (
            <VinylTurntable coverUrl={currentTrack.album?.picUrl} isPlaying={isPlaying} />
          ) : (
            <div className="w-[290px] h-[290px] sm:w-[330px] sm:h-[330px] rounded-2xl overflow-hidden shadow-[0_28px_65px_rgba(0,0,0,0.48)] transition-transform duration-500">
              {currentTrack.album?.picUrl ? (
                <img
                  src={sizedImage(currentTrack.album.picUrl, 720)}
                  alt={currentTrack.name}
                  draggable={false}
                  className={`w-full h-full object-cover transition-transform duration-500 ${
                    isPlaying ? 'scale-100' : 'scale-[0.94]'
                  }`}
                />
              ) : (
                <div className="w-full h-full bg-white/10 flex items-center justify-center text-6xl text-white/30">
                  ♪
                </div>
              )}
            </div>
          )}

          {/* Track title & artist */}
          <div className="w-full mt-7 text-center">
            <h2 className="text-[22px] font-bold tracking-tight truncate">{currentTrack.name}</h2>
            <p className="text-[14px] text-white/65 truncate mt-1">
              {currentTrack.artists.map((a, i) => (
                <React.Fragment key={`${a.id}-${i}`}>
                  {i > 0 && ' / '}
                  {a.id > 0 ? (
                    <button
                      onClick={() => navigate({ page: 'artist', id: a.id })}
                      className="hover:text-white hover:underline cursor-pointer"
                    >
                      {a.name}
                    </button>
                  ) : (
                    <span>{a.name}</span>
                  )}
                </React.Fragment>
              ))}
              {currentTrack.album?.name && (
                <>
                  {' — '}
                  {currentTrack.album.id > 0 ? (
                    <button
                      onClick={() => navigate({ page: 'album', id: currentTrack.album.id })}
                      className="hover:text-white hover:underline cursor-pointer"
                    >
                      {currentTrack.album.name}
                    </button>
                  ) : (
                    currentTrack.album.name
                  )}
                </>
              )}
            </p>
          </div>

          {/* Scrubber */}
          <div className="w-full mt-6">
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
              className="km-range w-full"
              style={{
                background: `linear-gradient(to right, rgba(255,255,255,0.92) ${pct}%, rgba(255,255,255,0.22) ${pct}%)`,
                height: '5px',
                borderRadius: '999px',
              }}
            />
            <div className="flex justify-between text-[11.5px] tabular-nums text-white/55 mt-1.5">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
          </div>

          {/* Playback controls */}
          <div className="mt-4 flex items-center justify-center gap-5">
            <button
              onClick={() => void toggleLike(currentTrack.id)}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                liked ? 'bg-[var(--km-accent)]/25 text-[var(--km-accent)]' : 'bg-white/10 hover:bg-white/20 text-white/85'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={toggleShuffle}
              className={`p-2 rounded-full cursor-pointer transition-colors ${
                shuffle ? 'text-[var(--km-accent)]' : 'text-white/65 hover:text-white'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              onClick={() => void playPrev()}
              className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipBack className="w-5 h-5 fill-white" />
            </button>
            <button
              onClick={() => void togglePlay()}
              className="w-16 h-16 rounded-full bg-white text-[#111] shadow-2xl flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-[#111]" />
              ) : (
                <Play className="w-7 h-7 fill-[#111] ml-1" />
              )}
            </button>
            <button
              onClick={() => void playNext()}
              className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipForward className="w-5 h-5 fill-white" />
            </button>
            <button
              onClick={cycleRepeat}
              className={`p-2 rounded-full cursor-pointer transition-colors ${
                repeat !== 'off' ? 'text-[var(--km-accent)]' : 'text-white/65 hover:text-white'
              }`}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Right: Lyrics | Comments Column */}
        {nowPlayingLayout !== 'minimal' && (
          <div className="w-full lg:w-[50%] max-w-[560px] h-full min-h-0 flex flex-col">
            {/* Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-full bg-white/10 backdrop-blur-md self-start mb-4 flex-shrink-0">
              <button
                onClick={() => setRightTab('lyrics')}
                className={`px-4 py-1 rounded-full text-[12.5px] font-semibold cursor-pointer transition-all ${
                  rightTab === 'lyrics' ? 'bg-white/22 text-white' : 'text-white/60 hover:text-white'
                }`}
              >
                {t.lyrics}
              </button>
              <button
                onClick={() => setRightTab('comments')}
                className={`flex items-center gap-1.5 px-4 py-1 rounded-full text-[12.5px] font-semibold cursor-pointer transition-all ${
                  rightTab === 'comments' ? 'bg-white/22 text-white' : 'text-white/60 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{t.comments}</span>
              </button>
            </div>

            {rightTab === 'lyrics' ? (
              <div ref={lyricsScrollRef} className="flex-1 min-h-0 km-scroll pr-4 py-20 space-y-5">
                {lyrics.isInstrumental ? (
                  <div className="text-[22px] font-bold text-white/75">{t.instrumental}</div>
                ) : lyrics.lines.length === 0 ? (
                  <div className="text-[18px] text-white/50">{t.noLyrics}</div>
                ) : (
                  lyrics.lines.map((line, i) => {
                    const active = i === activeLyricIdx;
                    const progress = active ? lineKaraokeProgress(line, currentTime) : 0;
                    return (
                      <button
                        key={line.id}
                        ref={active ? activeLineRef : undefined}
                        onClick={() => lyrics.isSynced && seek(line.time)}
                        className="block w-full text-left cursor-pointer group transition-all duration-300"
                      >
                        {showRomaji && line.romaji && (
                          <div className="text-[13px] text-white/45 mb-0.5">{line.romaji}</div>
                        )}
                        {active ? (
                          <div
                            className="text-[26px] sm:text-[30px] font-extrabold leading-tight tracking-tight karaoke-text"
                            style={{
                              backgroundImage: `linear-gradient(90deg, #ffffff ${progress * 100}%, rgba(255,255,255,0.42) ${Math.min(100, progress * 100 + 6)}%)`,
                            }}
                          >
                            {line.text || '♪'}
                          </div>
                        ) : (
                          <div className="text-[20px] sm:text-[22px] font-bold leading-snug text-white/38 group-hover:text-white/75 transition-colors">
                            {line.text || '♪'}
                          </div>
                        )}
                        {showTranslation && line.translation && (
                          <div
                            className={`text-[14px] mt-1 ${
                              active ? 'text-white/80 font-medium' : 'text-white/32'
                            }`}
                          >
                            {line.translation}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-1 min-h-0">
                <CommentsContent track={currentTrack} dark />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
