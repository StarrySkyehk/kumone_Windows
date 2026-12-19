import React, { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { formatDurationMS } from '../lib/format';
import { ArtworkImage } from './Cards';

export const SidePanel: React.FC = () => {
  const { rightPanel, setRightPanel } = useAppStore();
  const {
    queue,
    currentIndex,
    currentTrack,
    lyrics,
    activeLyricIdx,
    seek,
    playAtIndex,
    removeFromQueue,
    clearQueue,
  } = usePlayerStore();
  const { locale, showTranslation, showRomaji } = useSettingsStore();
  const t = getStrings(locale);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (rightPanel === 'lyrics' && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, rightPanel]);

  if (rightPanel === 'none') return null;

  return (
    <aside className="fixed top-[66px] right-4 bottom-[96px] w-[340px] rounded-2xl glass-panel border border-[var(--km-border-strong)] z-20 flex flex-col overflow-hidden animate-slide-in-right">
      {/* Header */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--km-border)] flex-shrink-0">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--km-card-hover)]">
          <button
            onClick={() => setRightPanel('lyrics')}
            className={`px-3 py-1 rounded-md text-[12.5px] font-semibold transition-all cursor-pointer ${
              rightPanel === 'lyrics'
                ? 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs'
                : 'text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
            }`}
          >
            {t.lyrics}
          </button>
          <button
            onClick={() => setRightPanel('queue')}
            className={`px-3 py-1 rounded-md text-[12.5px] font-semibold transition-all cursor-pointer ${
              rightPanel === 'queue'
                ? 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs'
                : 'text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
            }`}
          >
            {t.queue} ({queue.length})
          </button>
        </div>
        <div className="flex items-center gap-1">
          {rightPanel === 'queue' && queue.length > 0 && (
            <button
              onClick={clearQueue}
              className="p-1.5 rounded-lg text-[var(--km-text-tertiary)] hover:text-red-500 hover:bg-[var(--km-card-hover)] cursor-pointer"
              title={t.clearQueue}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => setRightPanel('none')}
            className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      {rightPanel === 'lyrics' ? (
        <div className="flex-1 km-scroll px-5 py-10 space-y-4">
          {!currentTrack ? (
            <div className="text-center text-[13px] text-[var(--km-text-tertiary)] py-16">
              {t.nothingPlaying}
            </div>
          ) : lyrics.isInstrumental ? (
            <div className="text-center text-[15px] font-medium text-[var(--km-text-secondary)] py-20">
              {t.instrumental}
            </div>
          ) : lyrics.lines.length === 0 ? (
            <div className="text-center text-[13px] text-[var(--km-text-tertiary)] py-16">
              {t.noLyrics}
            </div>
          ) : (
            lyrics.lines.map((line, i) => {
              const active = i === activeLyricIdx;
              return (
                <button
                  key={line.id}
                  ref={active ? activeRef : undefined}
                  onClick={() => lyrics.isSynced && seek(line.time)}
                  className={`block w-full text-left transition-all duration-200 cursor-pointer ${
                    active
                      ? 'text-[18px] font-bold text-[var(--km-text)] scale-[1.01]'
                      : 'text-[14.5px] font-medium text-[var(--km-text-secondary)]/75 hover:text-[var(--km-text)]'
                  }`}
                >
                  {showRomaji && line.romaji && (
                    <div className="text-[11px] font-normal text-[var(--km-text-tertiary)] mb-0.5">
                      {line.romaji}
                    </div>
                  )}
                  <div className="leading-snug">{line.text || '♪'}</div>
                  {showTranslation && line.translation && (
                    <div
                      className={`text-[12px] font-normal mt-0.5 ${
                        active ? 'text-[var(--km-text-secondary)]' : 'text-[var(--km-text-tertiary)]'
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
        <div className="flex-1 km-scroll p-2 space-y-0.5">
          {queue.length === 0 ? (
            <div className="text-center text-[13px] text-[var(--km-text-tertiary)] py-16">
              {t.emptyList}
            </div>
          ) : (
            queue.map((track, idx) => {
              const active = idx === currentIndex;
              return (
                <div
                  key={`${track.id}-${idx}`}
                  onDoubleClick={() => void playAtIndex(idx)}
                  className={`group flex items-center gap-2.5 px-2 py-1.5 rounded-xl cursor-default transition-colors ${
                    active ? 'bg-[var(--km-accent-soft)]' : 'hover:bg-[var(--km-card-hover)]'
                  }`}
                >
                  <ArtworkImage
                    src={track.album?.picUrl}
                    size={96}
                    rounded="rounded-lg"
                    className="w-9 h-9 flex-shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[13px] font-medium truncate ${
                        active ? 'text-[var(--km-accent)]' : 'text-[var(--km-text)]'
                      }`}
                    >
                      {track.name}
                    </div>
                    <div className="text-[11px] text-[var(--km-text-secondary)] truncate">
                      {track.artists.map((a) => a.name).join(' / ')}
                    </div>
                  </div>
                  <span className="text-[11px] tabular-nums text-[var(--km-text-tertiary)] group-hover:hidden">
                    {formatDurationMS(track.durationMS)}
                  </span>
                  <button
                    onClick={() => removeFromQueue(idx)}
                    className="hidden group-hover:flex p-1 rounded text-[var(--km-text-tertiary)] hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
};
