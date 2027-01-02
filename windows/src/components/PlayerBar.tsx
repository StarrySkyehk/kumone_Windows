import React from 'react';
import {
  Download,
  FolderOpen,
  Heart,
  ListMusic,
  MessageSquare,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAppStore } from '../stores/appStore';
import { useDownloadStore } from '../stores/downloadStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { formatDuration } from '../lib/format';
import { ArtworkImage } from './Cards';

export const PlayerBar: React.FC = () => {
  const {
    likedIds,
    toggleLike,
    rightPanel,
    setRightPanel,
    setNowPlayingOpen,
    setCommentsTrack,
    setEqOpen,
    sidebarOpen,
  } = useAppStore();
  const {
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    unblockedSource,
    actualQuality,
    togglePlay,
    playNext,
    playPrev,
    reloadCurrent,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = usePlayerStore();
  const { activeTrackIds, downloadedTracks, downloadTrack, revealDownloadedTrack } =
    useDownloadStore();
  const { locale, desktopLyrics, updateDesktopLyrics } = useSettingsStore();
  const t = getStrings(locale);

  const liked = currentTrack ? likedIds.has(currentTrack.id) : false;
  const isDownloadingCurrent = currentTrack ? Boolean(activeTrackIds[currentTrack.id]) : false;
  const isDownloadedCurrent = currentTrack ? Boolean(downloadedTracks[currentTrack.id]) : false;
  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const volPct = muted ? 0 : Math.round(volume * 100);

  return (
    <div className="pointer-events-none fixed bottom-4 left-0 right-0 flex justify-center px-5 z-30">
      <div
        className="pointer-events-auto glass-player-bar h-[68px] w-full max-w-[960px] rounded-full px-3.5 flex items-center gap-4 transition-all duration-200"
        style={{ marginLeft: sidebarOpen ? '228px' : '0px' }}
      >
        {/* Left: Artwork + Title/Artist + Heart */}
        <div className="flex items-center gap-3 w-[230px] min-w-0 flex-shrink-0">
          <button
            onClick={() => currentTrack && setNowPlayingOpen(true)}
            className="relative w-11 h-11 rounded-xl overflow-hidden shadow-md flex-shrink-0 cursor-pointer group"
            title="沉浸播放页"
          >
            <ArtworkImage
              src={currentTrack?.album?.picUrl}
              size={140}
              rounded="rounded-xl"
              className="w-full h-full transition-transform duration-200 group-hover:scale-105"
            />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => currentTrack && setNowPlayingOpen(true)}
                className="text-[13.5px] font-semibold text-[var(--km-text)] truncate hover:underline cursor-pointer"
              >
                {currentTrack?.name ?? t.nothingPlaying}
              </button>
              {unblockedSource && (
                <span
                  title={`${t.unblockedBadge} · ${unblockedSource}`}
                  className="flex-shrink-0 max-w-[110px] truncate text-[9px] px-1 py-px rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold"
                >
                  {`${t.unblockedBadge} · ${unblockedSource}`}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11.5px] text-[var(--km-text-secondary)] truncate">
                {currentTrack
                  ? currentTrack.artists.map((a) => a.name).join(' / ')
                  : 'Kumone — 雲の音'}
              </span>
              {actualQuality && !unblockedSource && (
                <span className="flex-shrink-0 text-[9px] px-1 py-px rounded border border-[var(--km-border-strong)] text-[var(--km-text-tertiary)] font-medium">
                  {actualQuality}
                </span>
              )}
            </div>
          </div>
          {currentTrack && (
            <button
              onClick={() => void toggleLike(currentTrack.id)}
              className={`p-1.5 rounded-full cursor-pointer flex-shrink-0 transition-colors ${
                liked
                  ? 'text-[var(--km-accent)]'
                  : 'text-[var(--km-text-tertiary)] hover:text-[var(--km-text)]'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>

        {/* Center: Controls + Scrubber */}
        <div className="flex-1 flex flex-col items-center justify-center gap-1 min-w-0">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleShuffle}
              className={`p-1 rounded-full cursor-pointer transition-colors ${
                shuffle
                  ? 'text-[var(--km-accent)]'
                  : 'text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
              }`}
              title="随机播放"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void playPrev()}
              className="p-1 text-[var(--km-text)] hover:scale-105 transition-transform cursor-pointer"
              title="上一首"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>
            <button
              onClick={() => void togglePlay()}
              className="w-9 h-9 rounded-full accent-capsule flex items-center justify-center cursor-pointer"
              title="播放 / 暂停"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white ml-0.5" />
              )}
            </button>
            <button
              onClick={() => void playNext()}
              className="p-1 text-[var(--km-text)] hover:scale-105 transition-transform cursor-pointer"
              title="下一首"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
            <button
              onClick={cycleRepeat}
              className={`p-1 rounded-full cursor-pointer transition-colors ${
                repeat !== 'off'
                  ? 'text-[var(--km-accent)]'
                  : 'text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
              }`}
              title={`循环：${repeat}`}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-3.5 h-3.5" />
              ) : (
                <Repeat className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="w-full max-w-[380px] flex items-center gap-2 text-[10.5px] tabular-nums text-[var(--km-text-tertiary)]">
            <span className="w-8 text-right">{formatDuration(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
              className="km-range flex-1"
              style={{
                background: `linear-gradient(to right, var(--km-accent) ${pct}%, var(--km-border-strong) ${pct}%)`,
                height: '4px',
                borderRadius: '999px',
              }}
            />
            <span className="w-8">{formatDuration(duration)}</span>
          </div>
        </div>

        {/* Right: Reload, Download/Open Folder, Comments, Desktop Lyrics, EQ, Lyrics Drawer, Queue, Volume */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => void reloadCurrent()}
            disabled={!currentTrack}
            className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            title={locale === 'en' ? 'Reload current track' : '重载当前歌曲'}
          >
            <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              if (!currentTrack) return;
              if (isDownloadedCurrent) {
                void revealDownloadedTrack(currentTrack.id);
              } else {
                void downloadTrack(currentTrack);
              }
            }}
            disabled={!currentTrack || isDownloadingCurrent}
            className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
              isDownloadedCurrent
                ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/12'
                : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
            }`}
            title={
              isDownloadedCurrent
                ? locale === 'en'
                  ? 'Show downloaded file'
                  : '已下载，点击打开所在位置'
                : locale === 'en'
                  ? 'Download current track'
                  : '下载当前歌曲'
            }
          >
            {isDownloadingCurrent ? (
              <div className="w-4 h-4 border-2 border-[var(--km-accent)]/30 border-t-[var(--km-accent)] rounded-full animate-spin" />
            ) : isDownloadedCurrent ? (
              <FolderOpen className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>
          <button
            onClick={() => currentTrack && setCommentsTrack(currentTrack)}
            className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] cursor-pointer"
            title={t.comments}
          >
            <MessageSquare className="w-4 h-4" />
          </button>
          <button
            onClick={() => updateDesktopLyrics({ visible: !desktopLyrics.visible })}
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              desktopLyrics.visible
                ? 'text-[var(--km-accent)] bg-[var(--km-accent-soft)]'
                : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
            }`}
            title={t.desktopLyrics}
          >
            <span className="text-[12px] font-bold leading-none">词</span>
          </button>
          <button
            onClick={() => setEqOpen(true)}
            className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] cursor-pointer"
            title={t.equalizer}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={() => setRightPanel(rightPanel === 'lyrics' ? 'none' : 'lyrics')}
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              rightPanel === 'lyrics'
                ? 'text-[var(--km-accent)] bg-[var(--km-accent-soft)]'
                : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
            }`}
            title={t.lyrics}
          >
            <Subtitles className="w-4 h-4" />
          </button>
          <button
            onClick={() => setRightPanel(rightPanel === 'queue' ? 'none' : 'queue')}
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              rightPanel === 'queue'
                ? 'text-[var(--km-accent)] bg-[var(--km-accent-soft)]'
                : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
            }`}
            title={t.queue}
          >
            <ListMusic className="w-4 h-4" />
          </button>
          <div className="hidden sm:flex items-center gap-1 ml-1">
            <button
              onClick={toggleMute}
              className="p-1.5 text-[var(--km-text-secondary)] hover:text-[var(--km-text)] cursor-pointer"
              title={muted ? '取消静音' : `静音（当前 ${volPct}%）`}
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              title={`音量 ${volPct}%`}
              className="km-range w-20"
              style={{
                background: `linear-gradient(to right, var(--km-text) ${volPct}%, var(--km-border-strong) ${volPct}%)`,
                height: '4px',
                borderRadius: '999px',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
