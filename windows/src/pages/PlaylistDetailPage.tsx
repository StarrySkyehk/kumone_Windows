import React, { useEffect, useMemo, useState } from 'react';
import { Download, Heart, Play, Search, Trash2 } from 'lucide-react';
import { backend, isTauri, musicApi } from '../lib/api';
import { formatDate, formatPlayCount } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { useDownloadStore } from '../stores/downloadStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { normalizeTrack, PlaylistDetail, Track, TrackPrivilege } from '../types/music';
import { ArtworkImage } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const PlaylistDetailPage: React.FC<{ id: number }> = ({ id }) => {
  const { profile, setLoginOpen, refreshLibrary, goBack, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const { batch, downloadPlaylist } = useDownloadStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [detail, setDetail] = useState<PlaylistDetail | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [privs, setPrivs] = useState<Record<number, TrackPrivilege>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setFilter('');
    const run = async () => {
      try {
        const res = await musicApi.playlistDetail(id);
        const pl: PlaylistDetail = res?.playlist;
        if (!pl || !active) return;
        setDetail(pl);
        const initialTracks = (pl.tracks ?? []).map(normalizeTrack);
        const privMap: Record<number, TrackPrivilege> = {};
        for (const p of res?.privileges ?? []) privMap[p.id] = p;
        setPrivs(privMap);

        const allIds = (pl.trackIds ?? []).map((x) => x.id);
        if (allIds.length > initialTracks.length && allIds.length <= 2000) {
          setTracks(initialTracks);
          const full = await backend.songDetails(allIds);
          if (active) {
            setTracks((full.songs ?? []).map(normalizeTrack));
            const nextPrivs = { ...privMap };
            for (const p of full.privileges ?? []) nextPrivs[p.id] = p;
            setPrivs(nextPrivs);
          }
        } else {
          setTracks(initialTracks);
        }
      } catch (e: any) {
        if (active) toast(e?.message || '加载歌单失败', 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [id]);

  const isOwner = Boolean(profile && detail?.creator?.userId === profile.userId);
  const filteredTracks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (tr) =>
        tr.name.toLowerCase().includes(q) ||
        tr.artists.some((a) => a.name.toLowerCase().includes(q)) ||
        tr.album?.name.toLowerCase().includes(q)
    );
  }, [tracks, filter]);

  const toggleSubscribe = async () => {
    if (!profile) return setLoginOpen(true);
    if (!detail) return;
    const willSub = !detail.subscribed;
    try {
      await musicApi.subscribePlaylist(detail.id, willSub);
      setDetail({ ...detail, subscribed: willSub });
      toast(willSub ? '已收藏歌单' : '已取消收藏', 'success');
      await refreshLibrary();
    } catch (e: any) {
      toast(e?.message || '操作失败', 'error');
    }
  };

  const handleDelete = async () => {
    if (!detail || !confirm(`确定删除歌单「${detail.name}」吗？`)) return;
    try {
      await musicApi.deletePlaylist(detail.id);
      toast('已删除歌单', 'success');
      await refreshLibrary();
      goBack();
    } catch (e: any) {
      toast(e?.message || '删除失败', 'error');
    }
  };

  const handleRemoveTrack = async (track: Track) => {
    if (!detail) return;
    try {
      await backend.playlistTracks('del', detail.id, [track.id]);
      setTracks((list) => list.filter((tr) => tr.id !== track.id));
      toast('已从歌单移除', 'success');
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '移除失败', 'error');
    }
  };

  if (loading) {
    return (
      <div className="px-7 pt-10 text-center text-[13px] text-[var(--km-text-tertiary)]">
        {t.loading}
      </div>
    );
  }
  if (!detail) return null;

  return (
    <div className="px-7 pt-6 pb-28 max-w-[1200px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-6 mb-7">
        <ArtworkImage
          src={detail.coverImgUrl}
          alt={detail.name}
          size={480}
          rounded="rounded-2xl"
          className="w-[180px] h-[180px] flex-shrink-0 shadow-[var(--km-shadow-float)]"
        />
        <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
          <div>
            <h2 className="text-[26px] font-extrabold tracking-tight text-[var(--km-text)] leading-tight">
              {detail.name}
            </h2>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-[12.5px] text-[var(--km-text-secondary)]">
              {detail.creator?.nickname && <span className="font-semibold text-[var(--km-text)]">{detail.creator.nickname}</span>}
              <span>{tracks.length || detail.trackCount} 首歌曲</span>
              <span>{formatPlayCount(detail.playCount)} 次播放</span>
              {detail.updateTime > 0 && <span>更新于 {formatDate(detail.updateTime)}</span>}
            </div>
            {detail.description && (
              <p className="mt-2.5 text-[12.5px] text-[var(--km-text-secondary)] line-clamp-3 leading-relaxed max-w-2xl">
                {detail.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 mt-4">
            <button
              disabled={tracks.length === 0}
              onClick={() => tracks[0] && void playTrack(tracks[0], tracks, detail.id)}
              className="px-5 h-9 rounded-full accent-capsule font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>{t.playAll}</span>
            </button>
            <button
              disabled={tracks.length === 0 || batch.running}
              onClick={() => void downloadPlaylist(detail.name, tracks)}
              className="px-4 h-9 rounded-full text-[13px] font-semibold flex items-center gap-1.5 border bg-[var(--km-card-hover)] text-[var(--km-text)] border-[var(--km-border-strong)] hover:bg-[var(--km-card-active)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{locale === 'en' ? 'Download All' : '下载歌单'}</span>
            </button>
            {!isOwner && (
              <button
                onClick={() => void toggleSubscribe()}
                className={`px-4 h-9 rounded-full text-[13px] font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  detail.subscribed
                    ? 'bg-[var(--km-accent-soft)] text-[var(--km-accent)] border-[var(--km-accent)]/30'
                    : 'bg-[var(--km-card-hover)] text-[var(--km-text)] border-[var(--km-border-strong)] hover:bg-[var(--km-card-active)]'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${detail.subscribed ? 'fill-current' : ''}`} />
                <span>{detail.subscribed ? t.subscribed : t.subscribe}</span>
              </button>
            )}
            {isOwner && detail.specialType !== 5 && (
              <button
                onClick={() => void handleDelete()}
                className="px-3.5 h-9 rounded-full bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.deletePlaylist}</span>
              </button>
            )}

            <div className="ml-auto flex items-center gap-2 h-8 px-3 rounded-full bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)]">
              <Search className="w-3.5 h-3.5 text-[var(--km-text-secondary)]" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t.searchInList}
                className="bg-transparent outline-none text-[12.5px] w-36 text-[var(--km-text)] placeholder:text-[var(--km-text-tertiary)]"
              />
            </div>
          </div>
        </div>
      </div>

      <TrackList
        tracks={filteredTracks}
        privileges={privs}
        sourceId={detail.id}
        onRemove={isOwner ? handleRemoveTrack : undefined}
      />
    </div>
  );
};
