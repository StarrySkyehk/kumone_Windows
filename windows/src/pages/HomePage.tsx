import React, { useEffect, useState } from 'react';
import { CalendarDays, Heart, Radio, RefreshCw } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import {
  AlbumSummary,
  ArtistSummary,
  normalizePlaylistSummary,
  normalizeTrack,
  PlaylistSummary,
  ToplistItem,
} from '../types/music';
import {
  ArtistCard,
  CardSkeletonRow,
  CoverCard,
  FeatureCard,
  HorizontalShelf,
  SectionHeader,
  StateMessage,
} from '../components/Cards';

const RADAR_IDS = [3_136_952_023, 2_829_883_282, 2_829_816_518, 2_829_896_389];
const FEATURED_TOPLIST_IDS = [19_723_756, 3_779_629, 2_884_035, 3_778_678, 60198];

interface RadarCard {
  id: number;
  title: string;
  subtitle?: string;
  coverUrl?: string;
}

export const HomePage: React.FC = () => {
  const { profile, navigate, setLoginOpen, toast } = useAppStore();
  const { startPersonalFM, startHeartbeat, playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [radars, setRadars] = useState<RadarCard[]>([]);
  const [toplists, setToplists] = useState<ToplistItem[]>([]);
  const [newAlbums, setNewAlbums] = useState<AlbumSummary[]>([]);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);
  const [dailyCover, setDailyCover] = useState<string | null>(null);

  const load = async () => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [recRes, persRes, topRes, albRes, artRes] = await Promise.all([
        profile ? musicApi.recommendResource().catch(() => []) : Promise.resolve([]),
        musicApi.personalizedPlaylists(30).catch(() => []),
        musicApi.toplists().catch(() => []),
        musicApi.newAlbums('ALL', 18).catch(() => []),
        musicApi.topArtists(40).catch(() => []),
      ]);

      const merged = [...(recRes as any[]), ...(persRes as any[])].map(normalizePlaylistSummary);
      const seen = new Set<number>();
      setPlaylists(merged.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))));
      setToplists((topRes as ToplistItem[]).filter((l) => FEATURED_TOPLIST_IDS.includes(l.id)));
      setNewAlbums((albRes as AlbumSummary[]) ?? []);
      setArtists(
        [...((artRes as ArtistSummary[]) ?? [])].sort(() => Math.random() - 0.5).slice(0, 6)
      );

      if (profile) {
        musicApi
          .dailySongs()
          .then((songs) => {
            if (songs?.[0]) {
              setDailyCover(normalizeTrack(songs[0]).album.picUrl ?? null);
            }
          })
          .catch(() => {});

        Promise.all(
          RADAR_IDS.map((id) =>
            musicApi
              .playlistBrief(id)
              .then((b: any) => {
                if (!b) return null;
                const rawName = String(b.name ?? '');
                const parts = rawName.split('|');
                return {
                  id,
                  title: parts.length > 1 ? parts[parts.length - 1] : rawName || '雷达歌单',
                  subtitle: parts.length > 1 ? parts.slice(0, -1).join('|') : undefined,
                  coverUrl: b.coverImgUrl ?? undefined,
                } as RadarCard;
              })
              .catch(() => null)
          )
        ).then((list) => setRadars(list.filter(Boolean) as RadarCard[]));
      } else {
        setDailyCover(null);
        setRadars([]);
      }
    } catch (e: any) {
      setError(e?.message || '网络连接失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [profile?.userId]);

  const playPlaylist = async (id: number) => {
    try {
      const detail = await musicApi.playlistDetail(id);
      const tracks = (detail?.playlist?.tracks ?? []).map(normalizeTrack);
      if (tracks.length > 0) await playTrack(tracks[0], tracks, id);
    } catch (e: any) {
      toast(e?.message || '播放失败', 'error');
    }
  };

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1320px] mx-auto">
      {/* Feature cards row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-2">
        <FeatureCard
          title={t.dailySongs}
          subtitle={t.dailySubtitle}
          icon={<CalendarDays className="w-4 h-4" />}
          gradient="linear-gradient(135deg, #52392F 0%, #241914 100%)"
          coverUrl={dailyCover}
          onClick={() => (profile ? navigate({ page: 'daily' }) : setLoginOpen(true))}
        />
        <FeatureCard
          title={t.fmTitle}
          subtitle={t.fmSubtitle}
          icon={<Radio className="w-4 h-4" />}
          gradient="linear-gradient(135deg, #6366F1 0%, #4338CA 55%, #312E81 100%)"
          onClick={() => {
            navigate({ page: 'fm' });
            void startPersonalFM();
          }}
        />
        <FeatureCard
          title={t.heartbeatTitle}
          subtitle={t.heartbeatSubtitle}
          icon={<Heart className="w-4 h-4 fill-white" />}
          gradient="linear-gradient(135deg, #FB7185 0%, #F43F5E 50%, #EC4949 100%)"
          onClick={() => void startHeartbeat()}
        />
      </div>

      {loading ? (
        <>
          <SectionHeader title={t.recommendPlaylists} />
          <CardSkeletonRow count={5} />
          <SectionHeader title={t.toplists} />
          <CardSkeletonRow count={5} />
        </>
      ) : error && playlists.length === 0 ? (
        <StateMessage
          title="加载失败"
          subtitle={error}
          action={
            <button
              onClick={() => void load()}
              className="px-4 py-2 rounded-full accent-capsule text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.retry}</span>
            </button>
          }
        />
      ) : (
        <>
          {/* Radar Playlists */}
          {radars.length > 0 && (
            <>
              <SectionHeader title={t.radarPlaylists} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {radars.map((r) => (
                  <CoverCard
                    key={r.id}
                    title={r.title}
                    subtitle={r.subtitle}
                    coverUrl={r.coverUrl}
                    onClick={() => navigate({ page: 'playlist', id: r.id })}
                    onPlay={() => void playPlaylist(r.id)}
                  />
                ))}
              </div>
            </>
          )}

          {/* Recommended Playlists */}
          {playlists.length > 0 && (
            <>
              <SectionHeader
                title={t.recommendPlaylists}
                actionLabel="更多"
                onAction={() => navigate({ page: 'explore' })}
              />
              <HorizontalShelf>
                {playlists.slice(0, 15).map((pl) => (
                  <div key={pl.id} className="w-[172px] flex-shrink-0">
                    <CoverCard
                      title={pl.name}
                      subtitle={pl.copywriter}
                      coverUrl={pl.coverURL}
                      playCount={pl.playCount}
                      onClick={() => navigate({ page: 'playlist', id: pl.id })}
                      onPlay={() => void playPlaylist(pl.id)}
                    />
                  </div>
                ))}
              </HorizontalShelf>
            </>
          )}

          {/* Toplists */}
          {toplists.length > 0 && (
            <>
              <SectionHeader
                title={t.toplists}
                actionLabel="全部榜单"
                onAction={() => navigate({ page: 'toplists' })}
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                {toplists.map((item) => (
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
            </>
          )}

          {/* New Albums */}
          {newAlbums.length > 0 && (
            <>
              <SectionHeader title={t.newAlbums} />
              <HorizontalShelf>
                {newAlbums.slice(0, 12).map((al) => (
                  <div key={al.id} className="w-[172px] flex-shrink-0">
                    <CoverCard
                      title={al.name}
                      subtitle={al.artist?.name ?? al.artists?.map((a) => a.name).join(' / ')}
                      coverUrl={al.picUrl}
                      onClick={() => navigate({ page: 'album', id: al.id })}
                    />
                  </div>
                ))}
              </HorizontalShelf>
            </>
          )}

          {/* Top Artists */}
          {artists.length > 0 && (
            <>
              <SectionHeader title={t.topArtists} />
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-5">
                {artists.map((ar) => (
                  <ArtistCard
                    key={ar.id}
                    name={ar.name}
                    picUrl={ar.img1v1Url ?? ar.picUrl}
                    onClick={() => navigate({ page: 'artist', id: ar.id })}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
