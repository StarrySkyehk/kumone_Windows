import React, { useEffect, useState } from 'react';
import { isTauri, musicApi } from '../lib/api';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { PodcastRadio } from '../types/music';
import { CardSkeletonRow, CoverCard, SectionHeader } from '../components/Cards';

export const PodcastsPage: React.FC = () => {
  const { profile, navigate, setLoginOpen } = useAppStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);

  const [subed, setSubed] = useState<PodcastRadio[]>([]);
  const [recommended, setRecommended] = useState<PodcastRadio[]>([]);
  const [hot, setHot] = useState<PodcastRadio[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      profile ? musicApi.subscribedRadios(30, 0).catch(() => ({ djRadios: [] })) : Promise.resolve({ djRadios: [] }),
      musicApi.recommendedRadios().catch(() => []),
      musicApi.hotRadios(25, 0).catch(() => ({ djRadios: [] })),
    ])
      .then(([s, r, h]) => {
        setSubed(s?.djRadios ?? []);
        setRecommended(r ?? []);
        setHot(h?.djRadios ?? []);
      })
      .finally(() => setLoading(false));
  }, [profile?.userId]);

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1320px] mx-auto">
      {loading ? (
        <CardSkeletonRow count={10} />
      ) : (
        <>
          <SectionHeader
            title="我的播客"
            actionLabel={!profile ? t.signIn : undefined}
            onAction={!profile ? () => setLoginOpen(true) : undefined}
          />
          {subed.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
              {subed.map((r) => (
                <CoverCard
                  key={r.id}
                  title={r.name}
                  subtitle={r.dj?.nickname}
                  coverUrl={r.picUrl}
                  onClick={() => navigate({ page: 'radio', id: r.id })}
                />
              ))}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-[var(--km-card-hover)] text-[13px] text-[var(--km-text-secondary)]">
              {profile ? '还没有订阅播客，去下面逛逛吧。' : '登录后同步你的订阅播客。'}
            </div>
          )}

          {recommended.length > 0 && (
            <>
              <SectionHeader title="精选播客" />
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                {recommended.slice(0, 10).map((r) => (
                  <CoverCard
                    key={r.id}
                    title={r.name}
                    subtitle={r.category ?? r.dj?.nickname}
                    coverUrl={r.picUrl}
                    onClick={() => navigate({ page: 'radio', id: r.id })}
                  />
                ))}
              </div>
            </>
          )}

          {hot.length > 0 && (
            <>
              <SectionHeader title="热门播客" />
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                {hot.slice(0, 15).map((r) => (
                  <CoverCard
                    key={r.id}
                    title={r.name}
                    subtitle={r.dj?.nickname}
                    coverUrl={r.picUrl}
                    onClick={() => navigate({ page: 'radio', id: r.id })}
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
