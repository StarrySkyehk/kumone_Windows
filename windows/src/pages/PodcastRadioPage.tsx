import React, { useEffect, useState } from 'react';
import { Heart, Play } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { formatDate, formatPlayCount } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { normalizeProgramToTrack, PodcastProgram, PodcastRadio, Track } from '../types/music';
import { ArtworkImage } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export const PodcastRadioPage: React.FC<{ id: number }> = ({ id }) => {
  const { profile, setLoginOpen, toast } = useAppStore();
  const { playTrack } = usePlayerStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [radio, setRadio] = useState<PodcastRadio | null>(null);
  const [episodes, setEpisodes] = useState<Track[]>([]);
  const [meta, setMeta] = useState<Record<number, string>>({});
  const [asc, setAsc] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      musicApi.radioDetail(id),
      musicApi.radioPrograms(id, asc, 50, 0),
    ])
      .then(([r, p]) => {
        setRadio(r ?? null);
        const m: Record<number, string> = {};
        const trs = ((p?.programs ?? []) as PodcastProgram[]).map((prog) => {
          const tr = normalizeProgramToTrack({ ...prog, radio: r ?? prog.radio });
          m[tr.id] = `${formatDate(prog.createTime)} · ${formatPlayCount(prog.listenerCount ?? 0)}`;
          return tr;
        });
        setMeta(m);
        setEpisodes(trs);
      })
      .catch((e: any) => toast(e?.message || '加载播客失败', 'error'))
      .finally(() => setLoading(false));
  }, [id, asc]);

  const toggleSub = async () => {
    if (!profile) return setLoginOpen(true);
    if (!radio) return;
    const willSub = !radio.subed;
    try {
      await musicApi.subscribeRadio(radio.id, willSub);
      setRadio({ ...radio, subed: willSub });
      toast(willSub ? '已订阅播客' : '已取消订阅', 'success');
    } catch (e: any) {
      toast(e?.message || '操作失败', 'error');
    }
  };

  if (loading) return <div className="py-16 text-center text-[13px] text-[var(--km-text-tertiary)]">{t.loading}</div>;
  if (!radio) return null;

  return (
    <div className="px-7 pt-6 pb-28 max-w-[1200px] mx-auto">
      <div className="flex flex-col sm:flex-row gap-6 mb-7">
        <ArtworkImage
          src={radio.picUrl}
          alt={radio.name}
          size={480}
          rounded="rounded-2xl"
          className="w-[180px] h-[180px] flex-shrink-0 shadow-[var(--km-shadow-float)]"
        />
        <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
          <div>
            <h2 className="text-[26px] font-extrabold tracking-tight">{radio.name}</h2>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-[13px] text-[var(--km-text-secondary)]">
              {radio.dj?.nickname && <span className="font-semibold text-[var(--km-text)]">{radio.dj.nickname}</span>}
              {radio.category && <span>{radio.category}</span>}
              <span>{radio.programCount ?? episodes.length} 期节目</span>
              {typeof radio.subCount === 'number' && <span>{formatPlayCount(radio.subCount)} 订阅</span>}
            </div>
            {radio.desc && (
              <p className="mt-2.5 text-[12.5px] text-[var(--km-text-secondary)] line-clamp-3 max-w-2xl leading-relaxed">
                {radio.desc}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2.5 mt-4">
            <button
              disabled={episodes.length === 0}
              onClick={() => episodes[0] && void playTrack(episodes[0], episodes, radio.id)}
              className="px-5 h-9 rounded-full accent-capsule font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>{t.playAll}</span>
            </button>
            <button
              onClick={() => void toggleSub()}
              className={`px-4 h-9 rounded-full text-[13px] font-semibold flex items-center gap-1.5 border cursor-pointer ${
                radio.subed
                  ? 'bg-[var(--km-accent-soft)] text-[var(--km-accent)] border-[var(--km-accent)]/30'
                  : 'bg-[var(--km-card-hover)] border-[var(--km-border-strong)] hover:bg-[var(--km-card-active)]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${radio.subed ? 'fill-current' : ''}`} />
              <span>{radio.subed ? t.subscribed : '订阅'}</span>
            </button>
            <div className="ml-auto flex items-center gap-1 p-0.5 rounded-lg bg-[var(--km-card-hover)] text-[12px]">
              <button
                onClick={() => setAsc(false)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${!asc ? 'bg-[var(--km-surface-strong)] font-semibold' : ''}`}
              >
                {t.sortDesc}
              </button>
              <button
                onClick={() => setAsc(true)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${asc ? 'bg-[var(--km-surface-strong)] font-semibold' : ''}`}
              >
                {t.sortAsc}
              </button>
            </div>
          </div>
        </div>
      </div>

      <TrackList
        tracks={episodes}
        sourceId={radio.id}
        showAlbum={false}
        trailingLabel={(tr) => meta[tr.id]}
      />
    </div>
  );
};
