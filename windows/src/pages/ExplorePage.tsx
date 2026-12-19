import React, { useEffect, useState } from 'react';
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
      {/* Category Chip Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-3 mb-5">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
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
