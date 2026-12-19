import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { AlbumSummary, ArtistSummary } from '../types/music';
import { ArtistCard, CoverCard, StateMessage } from '../components/Cards';

export const CollectionsPage: React.FC = () => {
  const { profile, subscribedPlaylists, setLoginOpen, navigate } = useAppStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [tab, setTab] = useState<'playlists' | 'albums' | 'artists'>('playlists');
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);

  useEffect(() => {
    if (!profile || !isTauri()) return;
    if (tab === 'albums') {
      musicApi.likedAlbums().then((r) => setAlbums(r ?? [])).catch(() => {});
    } else if (tab === 'artists') {
      musicApi.likedArtists().then((r) => setArtists(r ?? [])).catch(() => {});
    }
  }, [profile?.userId, tab]);

  if (!profile) {
    return (
      <StateMessage
        icon={<Star className="w-10 h-10" />}
        title="登录后查看我的收藏"
        action={
          <button
            onClick={() => setLoginOpen(true)}
            className="px-5 py-2 rounded-full accent-capsule text-[13.5px] font-semibold cursor-pointer"
          >
            {t.signIn}
          </button>
        }
      />
    );
  }

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1320px] mx-auto">
      <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--km-card-hover)] w-fit mb-6">
        {([
          ['playlists', t.subscribedPlaylists],
          ['albums', '收藏的专辑'],
          ['artists', '关注的歌手'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer transition-all ${
              tab === k ? 'bg-[var(--km-surface-strong)] shadow-xs text-[var(--km-text)]' : 'text-[var(--km-text-secondary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'playlists' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
          {subscribedPlaylists.map((pl) => (
            <CoverCard
              key={pl.id}
              title={pl.name}
              subtitle={pl.creator?.nickname}
              coverUrl={pl.coverURL}
              playCount={pl.playCount}
              onClick={() => navigate({ page: 'playlist', id: pl.id })}
            />
          ))}
        </div>
      )}

      {tab === 'albums' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
          {albums.map((al) => (
            <CoverCard
              key={al.id}
              title={al.name}
              subtitle={al.artists?.map((a) => a.name).join(' / ') || al.artist?.name}
              coverUrl={al.picUrl}
              onClick={() => navigate({ page: 'album', id: al.id })}
            />
          ))}
        </div>
      )}

      {tab === 'artists' && (
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-5">
          {artists.map((ar) => (
            <ArtistCard
              key={ar.id}
              name={ar.name}
              picUrl={ar.picUrl ?? ar.img1v1Url}
              onClick={() => navigate({ page: 'artist', id: ar.id })}
            />
          ))}
        </div>
      )}
    </div>
  );
};
