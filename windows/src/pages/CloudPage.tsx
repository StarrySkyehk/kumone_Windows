import React, { useEffect, useState } from 'react';
import { Cloud, Play } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { formatBytes } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { normalizeTrack, Track } from '../types/music';
import { StateMessage } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const CloudPage: React.FC = () => {
  const { profile, setLoginOpen, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [used, setUsed] = useState(0);
  const [maxSize, setMaxSize] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile || !isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    musicApi
      .cloudSongs(500, 0)
      .then((res) => {
        setUsed(Number(res?.size ?? 0));
        setMaxSize(Number(res?.maxSize ?? 0));
        const list = (res?.data ?? []).map((item: any) => ({
          ...normalizeTrack(item.simpleSong ?? item),
          isCloud: true,
        }));
        setTracks(list);
      })
      .catch((e: any) => toast(e?.message || '加载云盘失败', 'error'))
      .finally(() => setLoading(false));
  }, [profile?.userId]);

  if (!profile) {
    return (
      <StateMessage
        icon={<Cloud className="w-10 h-10" />}
        title="登录后访问音乐云盘"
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

  const pct = maxSize > 0 ? Math.min(100, (used / maxSize) * 100) : 0;

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1200px] mx-auto">
      <div className="p-5 rounded-2xl bg-[var(--km-surface-strong)] border border-[var(--km-border)] mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-[18px] font-bold">
            <Cloud className="w-5 h-5 text-[var(--km-accent)]" />
            <span>{t.cloud}</span>
          </div>
          {maxSize > 0 && (
            <div className="mt-3 max-w-sm">
              <div className="h-2 rounded-full bg-[var(--km-card-active)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--km-accent)] transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-[11.5px] text-[var(--km-text-secondary)] mt-1">
                已用 {formatBytes(used)} / {formatBytes(maxSize)} · 共 {tracks.length} 首
              </div>
            </div>
          )}
        </div>
        <button
          disabled={tracks.length === 0}
          onClick={() => tracks[0] && void playTrack(tracks[0], tracks)}
          className="px-5 h-9 rounded-full accent-capsule font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
        >
          <Play className="w-3.5 h-3.5 fill-white" />
          <span>{t.playAll}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-[13px] text-[var(--km-text-tertiary)]">{t.loading}</div>
      ) : (
        <TrackList
          tracks={tracks}
          onRemove={async (tr) => {
            try {
              await musicApi.cloudDelete(tr.id);
              setTracks((list) => list.filter((x) => x.id !== tr.id));
              toast('已从云盘删除', 'success');
            } catch (e: any) {
              toast(e?.message || '删除失败', 'error');
            }
          }}
        />
      )}
    </div>
  );
};
