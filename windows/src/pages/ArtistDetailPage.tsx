import React, { useEffect, useState } from 'react';
import { Heart, Play } from 'lucide-react';
import { backend, isTauri, musicApi } from '../lib/api';
import { formatDate } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { AlbumSummary, ArtistSummary, normalizeTrack, Track } from '../types/music';
import { ArtistCard, ArtworkImage, CoverCard } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const ArtistDetailPage: React.FC<{ id: number }> = ({ id }) => {
  const { profile, setLoginOpen, navigate, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [artist, setArtist] = useState<ArtistSummary | null>(null);
  const [tab, setTab] = useState<'hot' | 'all' | 'albums' | 'similar'>('hot');
  const [hotSongs, setHotSongs] = useState<Track[]>([]);
  const [allSongs, setAllSongs] = useState<Track[]>([]);
  const [songOrder, setSongOrder] = useState<'hot' | 'time'>('hot');
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [similar, setSimilar] = useState<ArtistSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      musicApi.artist(id),
      musicApi.artistAlbums(id, 60, 0).catch(() => ({ hotAlbums: [] })),
      musicApi.similarArtists(id).catch(() => []),
    ])
      .then(([res, alRes, simRes]) => {
        if (!active) return;
        setArtist(res?.artist ?? null);
        setHotSongs((res?.hotSongs ?? []).map(normalizeTrack));
        setAlbums(alRes?.hotAlbums ?? []);
        setSimilar((simRes as ArtistSummary[]) ?? []);
      })
      .catch((e: any) => toast(e?.message || '加载歌手失败', 'error'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (tab !== 'all' || !isTauri()) return;
    musicApi
      .artistSongs(id, songOrder, 100, 0)
      .then((res) => setAllSongs((res?.songs ?? []).map(normalizeTrack)))
      .catch(() => {});
  }, [id, tab, songOrder]);

  const toggleFollow = async () => {
    if (!profile) return setLoginOpen(true);
    if (!artist) return;
    const willFollow = !artist.followed;
    try {
      await backend.subscribeArtist(artist.id, willFollow);
      setArtist({ ...artist, followed: willFollow });
      toast(willFollow ? '已关注歌手' : '已取消关注', 'success');
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '操作失败', 'error');
    }
  };

  if (loading) return <div className="py-16 text-center text-[13px] text-[var(--km-text-tertiary)]">{t.loading}</div>;
  if (!artist) return null;

  return (
    <div className="px-7 pt-6 pb-28 max-w-[1200px] mx-auto">
      <div className="flex flex-col sm:flex-row gap-6 items-start sm:items-center mb-7">
        <ArtworkImage
          src={artist.picUrl ?? artist.img1v1Url}
          alt={artist.name}
          size={400}
          rounded="rounded-full"
          className="w-[152px] h-[152px] flex-shrink-0 shadow-[var(--km-shadow-float)]"
        />
        <div className="flex-1 min-w-0">
          <h2 className="text-[28px] font-extrabold tracking-tight">{artist.name}</h2>
          <div className="flex items-center gap-3 text-[12.5px] text-[var(--km-text-secondary)] mt-1">
            {typeof artist.musicSize === 'number' && <span>{artist.musicSize} 首歌曲</span>}
            {typeof artist.albumSize === 'number' && <span>{artist.albumSize} 张专辑</span>}
          </div>
          {artist.briefDesc && (
            <p className="mt-2 text-[12.5px] text-[var(--km-text-secondary)] line-clamp-2 max-w-2xl">
              {artist.briefDesc}
            </p>
          )}
          <div className="flex items-center gap-2.5 mt-4">
            <button
              onClick={() => hotSongs[0] && void playTrack(hotSongs[0], hotSongs)}
              className="px-5 h-9 rounded-full accent-capsule font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>{t.playAll}</span>
            </button>
            <button
              onClick={() => void toggleFollow()}
              className={`px-4 h-9 rounded-full text-[13px] font-semibold flex items-center gap-1.5 border cursor-pointer ${
                artist.followed
                  ? 'bg-[var(--km-accent-soft)] text-[var(--km-accent)] border-[var(--km-accent)]/30'
                  : 'bg-[var(--km-card-hover)] border-[var(--km-border-strong)] hover:bg-[var(--km-card-active)]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${artist.followed ? 'fill-current' : ''}`} />
              <span>{artist.followed ? t.followed : t.follow}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--km-card-hover)]">
          {([
            ['hot', t.hotSongs],
            ['all', t.allSongs],
            ['albums', t.albums],
            ['similar', t.similarArtists],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                tab === k ? 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs' : 'text-[var(--km-text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'all' && (
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--km-card-hover)] text-[12px]">
            <button
              onClick={() => setSongOrder('hot')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${songOrder === 'hot' ? 'bg-[var(--km-surface-strong)] font-semibold' : ''}`}
            >
              {t.sortHot}
            </button>
            <button
              onClick={() => setSongOrder('time')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${songOrder === 'time' ? 'bg-[var(--km-surface-strong)] font-semibold' : ''}`}
            >
              {t.sortLatest}
            </button>
          </div>
        )}
      </div>

      {tab === 'hot' && <TrackList tracks={hotSongs} />}
      {tab === 'all' && <TrackList tracks={allSongs} />}
      {tab === 'albums' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
          {albums.map((al) => (
            <CoverCard
              key={al.id}
              title={al.name}
              subtitle={formatDate(al.publishTime)}
              coverUrl={al.picUrl}
              onClick={() => navigate({ page: 'album', id: al.id })}
            />
          ))}
        </div>
      )}
      {tab === 'similar' && (
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-5">
          {similar.map((ar) => (
            <ArtistCard
              key={ar.id}
              name={ar.name}
              picUrl={ar.img1v1Url ?? ar.picUrl}
              onClick={() => navigate({ page: 'artist', id: ar.id })}
            />
          ))}
        </div>
      )}
    </div>
  );
};
