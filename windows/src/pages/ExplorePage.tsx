import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { normalizePlaylistSummary, normalizeTrack, PlaylistSummary } from '../types/music';
import { CardSkeletonRow, CoverCard } from '../components/Cards';

const CATEGORIES = [
  '全部',
  '精品',
  '华语',
  '欧美',
  '日语',
  '韩语',
  '流行',
  '摇滚',
  '民谣',
  '电子',
  '说唱',
  '轻音乐',
  'ACG',
  '爵士',
  '古典',
  '怀旧',
  '夜晚',
  '学习',
  '运动',
];

export const ExplorePage: React.FC = () => {
  const { navigate, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [cat, setCat] = useState('全部');
  const [items, setItems] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState(0);

  const catScrollRef = useRef<HTMLDivElement | null>(null);
  const draggedRef = useRef(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDraggingCats, setIsDraggingCats] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = catScrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    const el = catScrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateScrollButtons);
    ro.observe(el);
    window.addEventListener('resize', updateScrollButtons);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [updateScrollButtons]);

  const scrollCategories = (dir: -1 | 1) => {
    const el = catScrollRef.current;
    if (!el) return;
    const step = Math.max(180, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const handleCatPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = catScrollRef.current;
    if (!el) return;
    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    draggedRef.current = false;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      if (!draggedRef.current && Math.abs(dx) < 5) return;
      if (!draggedRef.current) {
        draggedRef.current = true;
        setIsDraggingCats(true);
      }
      moveEvent.preventDefault();
      el.scrollLeft = startScrollLeft - dx;
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setIsDraggingCats(false);
      // Reset after current click event cycle completes.
      setTimeout(() => {
        draggedRef.current = false;
      }, 0);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleCatWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = catScrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  const load = async (category: string, reset: boolean) => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(reset);
    try {
      if (category === '精品') {
        const res = await musicApi.highQualityPlaylists('全部', 40, reset ? 0 : cursor);
        const list = ((res?.playlists ?? []) as any[]).map(normalizePlaylistSummary);
        setItems((prev) => (reset ? list : [...prev, ...list]));
        setHasMore(Boolean(res?.more));
        setCursor(Number(res?.lasttime ?? 0));
      } else {
        const offset = reset ? 0 : items.length;
        const res = await musicApi.topPlaylists(category, 'hot', 40, offset);
        const list = ((res?.playlists ?? []) as any[]).map(normalizePlaylistSummary);
        setItems((prev) => (reset ? list : [...prev, ...list]));
        setHasMore(Boolean(res?.more));
      }
    } catch (e: any) {
      toast(e?.message || '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(cat, true);
  }, [cat]);

  const playPlaylist = async (id: number) => {
    try {
      const detail = await musicApi.playlistDetail(id);
      const tracks = (detail?.playlist?.tracks ?? []).map(normalizeTrack);
      if (tracks.length > 0) await playTrack(tracks[0], tracks, id);
    } catch {}
  };

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1320px] mx-auto">
      {/* Category Chip Bar with arrows, drag-to-scroll, and wheel scrolling */}
      <div className="relative flex items-center gap-1.5 pb-3 mb-5">
        <button
          type="button"
          onClick={() => scrollCategories(-1)}
          disabled={!canScrollLeft}
          aria-label="向左滚动分类"
          className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] text-[var(--km-text)] hover:bg-[var(--km-card-active)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-opacity"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div
          ref={catScrollRef}
          onScroll={updateScrollButtons}
          onPointerDown={handleCatPointerDown}
          onWheel={handleCatWheel}
          className={`flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar select-none ${
            isDraggingCats ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                if (draggedRef.current) return;
                setCat(c);
              }}
              className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium flex-shrink-0 transition-all cursor-pointer ${
                cat === c
                  ? 'accent-capsule'
                  : 'bg-[var(--km-card-hover)] text-[var(--km-text-secondary)] hover:bg-[var(--km-card-active)] hover:text-[var(--km-text)]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => scrollCategories(1)}
          disabled={!canScrollRight}
          aria-label="向右滚动分类"
          className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] text-[var(--km-text)] hover:bg-[var(--km-card-active)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-opacity"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <CardSkeletonRow count={10} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-6">
            {items.map((pl) => (
              <CoverCard
                key={pl.id}
                title={pl.name}
                subtitle={pl.creator?.nickname}
                coverUrl={pl.coverURL}
                playCount={pl.playCount}
                onClick={() => navigate({ page: 'playlist', id: pl.id })}
                onPlay={() => void playPlaylist(pl.id)}
              />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center mt-8">
              <button
                onClick={() => void load(cat, false)}
                className="px-6 py-2 rounded-full bg-[var(--km-card-active)] hover:opacity-85 text-[13px] font-semibold text-[var(--km-text)] cursor-pointer"
              >
                {t.loadMore}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
