import React, { useEffect, useState } from 'react';
import { CalendarDays, Play } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { sizedImage, todayBannerLabel } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { normalizeTrack, Track } from '../types/music';
import { StateMessage } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const DailySongsPage: React.FC = () => {
  const { profile, setLoginOpen, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const { label } = todayBannerLabel();

  useEffect(() => {
    if (!profile || !isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    musicApi
      .dailySongs()
      .then((list) => setTracks((list ?? []).map(normalizeTrack)))
      .catch((e: any) => toast(e?.message || '加载失败', 'error'))
      .finally(() => setLoading(false));
  }, [profile?.userId]);

  if (!profile) {
    return (
      <StateMessage
        icon={<CalendarDays className="w-10 h-10" />}
        title="登录后查看每日推荐"
        subtitle="根据你的音乐口味，每天 6:00 更新"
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

  const handleDislike = async (track: Track) => {
    try {
      const replacement = await musicApi.dislikeDailySong(track.id);
      const nextTrack = normalizeTrack(replacement);
      setTracks((list) => list.map((tr) => (tr.id === track.id ? nextTrack : tr)));
      toast(`已替换为：${nextTrack.name}`, 'success');
    } catch (e: any) {
      toast(e?.message || '替换失败', 'error');
    }
  };

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1200px] mx-auto">
      {/* Banner matching docs/screenshot-daily.png */}
      <div className="relative h-[188px] rounded-2xl overflow-hidden shadow-[var(--km-shadow-card)] mb-6 flex items-end justify-between p-6">
        {tracks[0]?.album?.picUrl ? (
          <img
            src={sizedImage(tracks[0].album.picUrl, 1000)}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(135deg, #4B352D 0%, #1F1613 100%)' }}
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.72) 100%)',
          }}
        />
        <div className="relative z-10 text-white">
          <div className="flex items-center gap-2 text-[14px] font-semibold mb-1.5">
            <CalendarDays className="w-4 h-4" />
            <span>{label}</span>
          </div>
          <h2 className="text-[32px] font-extrabold tracking-tight leading-none">
            {t.dailySongs}
          </h2>
          <p className="text-[12.5px] text-white/80 mt-2">
            根据你的音乐口味 · 每天 6:00 更新
          </p>
        </div>
        <button
          disabled={tracks.length === 0}
          onClick={() => tracks[0] && void playTrack(tracks[0], tracks)}
          className="relative z-10 px-5 h-10 rounded-full accent-capsule font-semibold text-[13.5px] flex items-center gap-1.5 cursor-pointer"
        >
          <Play className="w-4 h-4 fill-white" />
          <span>{t.playAll}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-[13px] text-[var(--km-text-tertiary)]">
          {t.loading}
        </div>
      ) : (
        <TrackList tracks={tracks} onDislike={handleDislike} />
      )}
    </div>
  );
};
