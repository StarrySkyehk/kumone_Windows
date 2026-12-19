import React, { useEffect, useState } from 'react';
import { isTauri, musicApi } from '../lib/api';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { normalizeTrack, ToplistItem } from '../types/music';
import { CardSkeletonRow, CoverCard } from '../components/Cards';

export const ToplistsPage: React.FC = () => {
  const { navigate, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const [lists, setLists] = useState<ToplistItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    musicApi
      .toplists()
      .then((res) => setLists(res ?? []))
      .catch((e: any) => toast(e?.message || '加载失败', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const playPlaylist = async (id: number) => {
    try {
      const detail = await musicApi.playlistDetail(id);
      const tracks = (detail?.playlist?.tracks ?? []).map(normalizeTrack);
      if (tracks.length > 0) await playTrack(tracks[0], tracks, id);
    } catch {}
  };

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1320px] mx-auto">
      {loading ? (
        <CardSkeletonRow count={10} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-6">
          {lists.map((item) => (
            <CoverCard
              key={item.id}
              title={item.name}
              subtitle={item.updateFrequency}
              coverUrl={item.coverImgUrl}
              onClick={() => navigate({ page: 'playlist', id: item.id })}
              onPlay={() => void playPlaylist(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
