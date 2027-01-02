import React, { useEffect, useRef, useState } from 'react';
import { GripVertical, Shuffle, Trash2, X } from 'lucide-react';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { formatDurationMS } from '../lib/format';
import { ArtworkImage } from './Cards';

interface DragState {
  fromIndex: number;
  insertSlot: number;
  pointerY: number;
  pointerX: number;
  trackName: string;
}

export const SidePanel: React.FC = () => {
  const { rightPanel, setRightPanel } = useAppStore();
  const {
    queue,
    currentIndex,
    currentTrack,
    shuffle,
    repeat,
    lyrics,
    activeLyricIdx,
    seek,
    playAtIndex,
    removeFromQueue,
    moveInQueue,
    clearQueue,
  } = usePlayerStore();
  const { locale, showTranslation, showRomaji } = useSettingsStore();
  const t = getStrings(locale);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeQueueRef = useRef<HTMLDivElement | null>(null);
  const queueScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragStateRef = useRef<DragState | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const target = activeRef.current;
    if (rightPanel !== 'lyrics' || !container || !target) return;
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const nextTop =
      container.scrollTop + (tRect.top - cRect.top) - (container.clientHeight - tRect.height) / 2;
    container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
  }, [activeLyricIdx, rightPanel]);

  useEffect(() => {
    const container = queueScrollRef.current;
    const target = activeQueueRef.current;
    if (rightPanel !== 'queue' || !container || !target || dragStateRef.current) return;
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    if (tRect.top < cRect.top) {
      container.scrollTo({
        top: Math.max(0, container.scrollTop + (tRect.top - cRect.top) - 8),
        behavior: 'smooth',
      });
    } else if (tRect.bottom > cRect.bottom) {
      container.scrollTo({
        top: container.scrollTop + (tRect.bottom - cRect.bottom) + 8,
        behavior: 'smooth',
      });
    }
  }, [rightPanel, shuffle, currentIndex]);

  useEffect(() => {
    if (rightPanel !== 'queue') {
      dragStateRef.current = null;
      setDragState(null);
    }
  }, [rightPanel]);

  const computeInsertSlot = (clientY: number): number => {
    const count = queue.length;
    for (let i = 0; i < count; i += 1) {
      const el = rowRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        return i;
      }
    }
    return count;
  };

  const handleRowPointerDown = (e: React.PointerEvent<HTMLDivElement>, idx: number, trackName: string) => {
    if (e.button !== 0 || queue.length <= 1) return;
    if ((e.target as HTMLElement).closest('button')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      dragStateRef.current = null;
      setDragState(null);
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = Math.abs(moveEvent.clientX - startX);
      const dy = Math.abs(moveEvent.clientY - startY);
      if (!dragging) {
        if (Math.max(dx, dy) < 5) return;
        dragging = true;
      }
      moveEvent.preventDefault();

      // Auto-scroll when dragging near the top or bottom edge of the queue list.
      const container = queueScrollRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const edge = 40;
        if (moveEvent.clientY < rect.top + edge) {
          container.scrollTop -= Math.ceil(((rect.top + edge - moveEvent.clientY) / edge) * 14);
        } else if (moveEvent.clientY > rect.bottom - edge) {
          container.scrollTop += Math.ceil(((moveEvent.clientY - (rect.bottom - edge)) / edge) * 14);
        }
      }

      const next: DragState = {
        fromIndex: idx,
        insertSlot: computeInsertSlot(moveEvent.clientY),
        pointerY: moveEvent.clientY,
        pointerX: moveEvent.clientX,
        trackName,
      };
      dragStateRef.current = next;
      setDragState(next);
    };

    const onPointerUp = () => {
      const current = dragStateRef.current;
      cleanup();
      if (current) {
        const toIndex = current.fromIndex < current.insertSlot ? current.insertSlot - 1 : current.insertSlot;
        if (toIndex !== current.fromIndex) {
          moveInQueue(current.fromIndex, toIndex);
        }
      }
    };

    const onPointerCancel = () => {
      cleanup();
    };

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        cleanup();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
  };

  if (rightPanel === 'none') return null;

  const nextUpIndex =
    queue.length > 1 && currentIndex >= 0
      ? currentIndex + 1 < queue.length
        ? currentIndex + 1
        : repeat === 'all'
          ? 0
          : -1
      : -1;

  const seenTrackCounts = new Map<number, number>();

  return (
    <aside className="fixed top-[66px] right-4 bottom-[96px] w-[340px] rounded-2xl glass-panel border border-[var(--km-border-strong)] z-20 flex flex-col overflow-clip animate-slide-in-right">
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
        <div ref={lyricsScrollRef} className="flex-1 min-h-0 km-scroll px-5 py-10 space-y-4">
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
        <div className="flex-1 flex flex-col min-h-0">
          {queue.length > 0 && (
            <div className="px-3.5 py-2 border-b border-[var(--km-border)] flex items-center justify-between text-[11px] text-[var(--km-text-secondary)] flex-shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {shuffle && <Shuffle className="w-3 h-3 text-[var(--km-accent)] flex-shrink-0" />}
                <span className="truncate">
                  {shuffle
                    ? locale === 'en'
                      ? 'Shuffled order · Drag to reorder'
                      : '已按随机顺序排列 · 拖拽可调整顺序'
                    : locale === 'en'
                      ? 'Drag tracks to reorder'
                      : '拖拽歌曲可调整播放顺序'}
                </span>
              </div>
            </div>
          )}
          <div ref={queueScrollRef} className="flex-1 km-scroll p-2 space-y-0.5 relative">
            {queue.length === 0 ? (
              <div className="text-center text-[13px] text-[var(--km-text-tertiary)] py-16">
                {t.emptyList}
              </div>
            ) : (
              queue.map((track, idx) => {
                const occ = seenTrackCounts.get(track.id) ?? 0;
                seenTrackCounts.set(track.id, occ + 1);
                const active = idx === currentIndex;
                const isNextUp = idx === nextUpIndex;
                const isDragging = dragState?.fromIndex === idx;
                const showDropBefore = dragState !== null && dragState.insertSlot === idx;
                const showDropAfter =
                  dragState !== null && idx === queue.length - 1 && dragState.insertSlot === queue.length;

                return (
                  <div
                    key={`${track.id}-${occ}`}
                    ref={(el) => {
                      rowRefs.current[idx] = el;
                      if (active) activeQueueRef.current = el;
                    }}
                    onPointerDown={(e) => handleRowPointerDown(e, idx, track.name)}
                    onDoubleClick={() => void playAtIndex(idx)}
                    className={`relative group flex items-center gap-2 px-1.5 py-1.5 rounded-xl select-none transition-colors ${
                      isDragging
                        ? 'opacity-40 bg-[var(--km-card-active)] cursor-grabbing'
                        : active
                          ? 'bg-[var(--km-accent-soft)] cursor-grab'
                          : 'hover:bg-[var(--km-card-hover)] cursor-grab'
                    }`}
                  >
                    {showDropBefore && (
                      <div className="pointer-events-none absolute -top-[1px] left-2 right-2 h-[2px] rounded-full bg-[var(--km-accent)] z-10" />
                    )}
                    {showDropAfter && (
                      <div className="pointer-events-none absolute -bottom-[1px] left-2 right-2 h-[2px] rounded-full bg-[var(--km-accent)] z-10" />
                    )}
                    <GripVertical
                      className={`w-3.5 h-3.5 flex-shrink-0 transition-opacity ${
                        isDragging
                          ? 'text-[var(--km-accent)] opacity-100'
                          : 'text-[var(--km-text-tertiary)] opacity-40 group-hover:opacity-90'
                      }`}
                    />
                    <ArtworkImage
                      src={track.album?.picUrl}
                      size={96}
                      rounded="rounded-lg"
                      className="w-9 h-9 flex-shrink-0 pointer-events-none"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[13px] font-medium truncate ${
                            active ? 'text-[var(--km-accent)]' : 'text-[var(--km-text)]'
                          }`}
                        >
                          {track.name}
                        </span>
                        {isNextUp && (
                          <span className="flex-shrink-0 text-[9.5px] px-1.5 py-px rounded-full bg-[var(--km-card-active)] text-[var(--km-text-secondary)] font-medium">
                            {locale === 'en' ? 'Next' : '下一首'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--km-text-secondary)] truncate">
                        {track.artists.map((a) => a.name).join(' / ')}
                      </div>
                    </div>
                    <span className="text-[11px] tabular-nums text-[var(--km-text-tertiary)] group-hover:hidden">
                      {formatDurationMS(track.durationMS)}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFromQueue(idx);
                      }}
                      className="hidden group-hover:flex p-1 rounded text-[var(--km-text-tertiary)] hover:text-red-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {dragState && (
        <div
          className="fixed z-[100] pointer-events-none px-3 py-1.5 rounded-full bg-[var(--km-surface-strong)] border border-[var(--km-accent)]/60 shadow-lg text-[12px] font-medium text-[var(--km-text)] max-w-[220px] truncate"
          style={{
            left: dragState.pointerX + 12,
            top: dragState.pointerY - 14,
          }}
        >
          {dragState.trackName}
        </div>
      )}
    </aside>
  );
};
