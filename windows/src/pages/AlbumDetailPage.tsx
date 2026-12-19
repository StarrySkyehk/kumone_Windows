import React, { useEffect, useState } from 'react';
import { Heart, Play } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { formatDate } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { AlbumSummary, normalizeTrack, Track } from '../types/music';
import { ArtworkImage, CoverCard, SectionHeader } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const AlbumDetailPage: React.FC<{ id: number }> = ({ id }) => {
  const { profile, setLoginOpen, navigate, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [album, setAlbum] = useState<AlbumSummary | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [moreAlbums, setMoreAlbums] = useState<AlbumSummary[]>([]);
  const [isSub, setIsSub] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      musicApi.album(id),
      profile ? musicApi.albumDynamic(id).catch(() => null) : Promise.resolve(null),
    ])
      .then(([res, dyn]) => {
        if (!active) return;
        const al: AlbumSummary = res?.album;
        setAlbum(al);
        setTracks((res?.songs ?? []).map(normalizeTrack));
        if (dyn) setIsSub(Boolean(dyn.isSub));
        if (al?.artist?.id) {
          musicApi
            .artistAlbums(al.artist.id, 12, 0)
            .then((r) => {
              if (active) {
                setMoreAlbums((r?.hotAlbums ?? []).filter((x: AlbumSummary) => x.id !== id).slice(0, 6));
              }
            })
            .catch(() => {});
        }
      })
      .catch((e: any) => toast(e?.message || '加载专辑失败', 'error'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id, profile?.userId]);

  const toggleSub = async () => {
    if (!profile) return setLoginOpen(true);
    const willSub = !isSub;
    try {
      await musicApi.subscribeAlbum(id, willSub);
      setIsSub(willSub);
      toast(willSub ? '已收藏专辑' : '已取消收藏', 'success');
    } catch (e: any) {
      toast(e?.message || '操作失败', 'error');
    }
  };

  if (loading) return <div className="py-16 text-center text-[13px] text-[var(--km-text-tertiary)]">{t.loading}</div>;
  if (!album) return null;

  return (
    <div className="px-7 pt-6 pb-28 max-w-[1200px] mx-auto">
      <div className="flex flex-col sm:flex-row gap-6 mb-7">
        <ArtworkImage
          src={album.picUrl}
          alt={album.name}
          size={480}
          rounded="rounded-2xl"
          className="w-[180px] h-[180px] flex-shrink-0 shadow-[var(--km-shadow-float)]"
        />
        <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
          <div>
            <h2 className="text-[26px] font-extrabold tracking-tight text-[var(--km-text)]">{album.name}</h2>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-[13px] text-[var(--km-text-secondary)]">
              {album.artist && (
                <button
                  onClick={() => navigate({ page: 'artist', id: album.artist!.id })}
                  className="font-semibold text-[var(--km-accent)] hover:underline cursor-pointer"
                >
                  {album.artist.name}
                </button>
              )}
              {album.publishTime && <span>{formatDate(album.publishTime)}</span>}
              <span>{tracks.length} 首歌曲</span>
              {album.company && <span>{album.company}</span>}
            </div>
            {album.description && (
              <p className="mt-2.5 text-[12.5px] text-[var(--km-text-secondary)] line-clamp-3 max-w-2xl leading-relaxed">
                {album.description}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2.5 mt-4">
            <button
              onClick={() => tracks[0] && void playTrack(tracks[0], tracks, id)}
              className="px-5 h-9 rounded-full accent-capsule font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>{t.playAll}</span>
            </button>
            <button
              onClick={() => void toggleSub()}
              className={`px-4 h-9 rounded-full text-[13px] font-semibold flex items-center gap-1.5 border cursor-pointer ${
                isSub
                  ? 'bg-[var(--km-accent-soft)] text-[var(--km-accent)] border-[var(--km-accent)]/30'
                  : 'bg-[var(--km-card-hover)] border-[var(--km-border-strong)] hover:bg-[var(--km-card-active)]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isSub ? 'fill-current' : ''}`} />
              <span>{isSub ? t.subscribed : t.subscribe}</span>
            </button>
          </div>
        </div>
      </div>

      <TrackList tracks={tracks} sourceId={id} showCover={false} />

      {moreAlbums.length > 0 && (
        <div className="mt-8">
          <SectionHeader title="更多专辑" />
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
            {moreAlbums.map((al) => (
              <CoverCard
                key={al.id}
                title={al.name}
                subtitle={formatDate(al.publishTime)}
                coverUrl={al.picUrl}
                onClick={() => navigate({ page: 'album', id: al.id })}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
