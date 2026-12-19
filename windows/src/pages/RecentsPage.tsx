import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { formatDate } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { normalizeTrack, Track } from '../types/music';
import { StateMessage } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const RecentsPage: React.FC = () => {
  const { profile, setLoginOpen } = useAppStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [mode, setMode] = useState<'recent' | 'week' | 'all'>('recent');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [meta, setMeta] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile || !isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const run = async () => {
      try {
        if (mode === 'recent') {
          const list = await musicApi.recentSongs(200);
          const m: Record<number, string> = {};
          const trs = (list ?? []).map((item: any) => {
            const tr = normalizeTrack(item.data ?? item.song ?? item);
            if (item.playTime) m[tr.id] = formatDate(item.playTime);
            return tr;
          }).filter((tr: Track) => tr.id > 0);
          setMeta(m);
          setTracks(trs);
        } else {
          const list = await musicApi.playRecords(profile.userId, mode === 'week');
          const m: Record<number, string> = {};
          const trs = (list ?? []).map((item: any) => {
            const tr = normalizeTrack(item.song);
            if (item.playCount) m[tr.id] = `${item.playCount} 次`;
            return tr;
          });
          setMeta(m);
          setTracks(trs);
        }
      } finally {
        setLoading(false);
      }
    };
    void run();
  }, [profile?.userId, mode]);

  if (!profile) {
    return (
      <StateMessage
        icon={<Clock className="w-10 h-10" />}
        title="登录后查看最近播放"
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
    <div className="px-7 pt-5 pb-28 max-w-[1200px] mx-auto">
      <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--km-card-hover)] w-fit mb-5">
        {([
          ['recent', '最近播放'],
          ['week', '本周排行'],
          ['all', '历史排行'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setMode(k)}
            className={`px-4 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer transition-all ${
              mode === k ? 'bg-[var(--km-surface-strong)] shadow-xs text-[var(--km-text)]' : 'text-[var(--km-text-secondary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 text-center text-[13px] text-[var(--km-text-tertiary)]">{t.loading}</div>
      ) : (
        <TrackList tracks={tracks} trailingLabel={(tr) => meta[tr.id]} />
      )}
    </div>
  );
};
