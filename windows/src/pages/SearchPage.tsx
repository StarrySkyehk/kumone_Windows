import React, { useEffect, useState } from 'react';
import { Flame, Trash2 } from 'lucide-react';
import { isTauri, musicApi } from '../lib/api';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import {
  AlbumSummary,
  ArtistSummary,
  normalizePlaylistSummary,
  normalizeTrack,
  PlaylistSummary,
  PodcastRadio,
  Track,
} from '../types/music';
import { ArtistCard, CoverCard, SectionHeader, StateMessage } from '../components/Cards';
import { TrackList } from '../components/TrackList';

type SearchTab = 'all' | 'songs' | 'artists' | 'albums' | 'playlists' | 'radios';

export const SearchPage: React.FC<{ query: string }> = ({ query }) => {
  const { navigate, searchHistory, addSearchHistory, clearSearchHistory } = useAppStore();
  const { locale, showHotSearch } = useSettingsStore();
  const t = getStrings(locale);

  const [tab, setTab] = useState<SearchTab>('all');
  const [loading, setLoading] = useState(false);
  const [hotList, setHotList] = useState<any[]>([]);
  const [songs, setSongs] = useState<Track[]>([]);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [radios, setRadios] = useState<PodcastRadio[]>([]);

  useEffect(() => {
    if (!query && isTauri() && showHotSearch) {
      musicApi.hotSearches().then((res) => setHotList(res ?? [])).catch(() => {});
    }
  }, [query, showHotSearch]);

  useEffect(() => {
    if (!query.trim() || !isTauri()) return;
    let active = true;
    setLoading(true);
    const run = async () => {
      try {
        if (tab === 'all') {
          const [sRes, arRes, alRes, plRes] = await Promise.all([
            musicApi.search(query, 1, 10).catch(() => ({})),
            musicApi.search(query, 100, 6).catch(() => ({})),
            musicApi.search(query, 10, 6).catch(() => ({})),
            musicApi.search(query, 1000, 6).catch(() => ({})),
          ]);
          if (!active) return;
          setSongs((sRes?.songs ?? []).map(normalizeTrack));
          setArtists(arRes?.artists ?? []);
          setAlbums(alRes?.albums ?? []);
          setPlaylists((plRes?.playlists ?? []).map(normalizePlaylistSummary));
        } else if (tab === 'songs') {
          const res = await musicApi.search(query, 1, 50);
          if (active) setSongs((res?.songs ?? []).map(normalizeTrack));
        } else if (tab === 'artists') {
          const res = await musicApi.search(query, 100, 30);
          if (active) setArtists(res?.artists ?? []);
        } else if (tab === 'albums') {
          const res = await musicApi.search(query, 10, 30);
          if (active) setAlbums(res?.albums ?? []);
        } else if (tab === 'playlists') {
          const res = await musicApi.search(query, 1000, 30);
          if (active) setPlaylists((res?.playlists ?? []).map(normalizePlaylistSummary));
        } else if (tab === 'radios') {
          const res = await musicApi.search(query, 1009, 30);
          if (active) setRadios(res?.djRadios ?? []);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [query, tab]);

  if (!query.trim()) {
    return (
      <div className="px-7 pt-5 pb-28 max-w-[1000px] mx-auto space-y-6">
        {searchHistory.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-bold">{t.searchHistory}</h3>
              <button
                onClick={clearSearchHistory}
                className="flex items-center gap-1 text-[12px] text-[var(--km-text-tertiary)] hover:text-red-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearHistory}</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {searchHistory.map((h) => (
                <button
                  key={h}
                  onClick={() => navigate({ page: 'search', query: h })}
                  className="px-3.5 py-1.5 rounded-full bg-[var(--km-card-hover)] hover:bg-[var(--km-card-active)] text-[13px] cursor-pointer"
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        )}

        {showHotSearch && hotList.length > 0 && (
          <div>
            <h3 className="text-[15px] font-bold mb-3 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-[var(--km-accent)]" />
              <span>{t.hotSearch}</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {hotList.slice(0, 20).map((item, idx) => (
                <button
                  key={item.searchWord}
                  onClick={() => {
                    addSearchHistory(item.searchWord);
                    navigate({ page: 'search', query: item.searchWord });
                  }}
                  className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--km-card-hover)] text-left cursor-pointer"
                >
                  <span
                    className={`w-5 text-center font-bold text-[13.5px] tabular-nums ${
                      idx < 3 ? 'text-[var(--km-accent)]' : 'text-[var(--km-text-tertiary)]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium truncate">{item.searchWord}</div>
                    {item.content && (
                      <div className="text-[11.5px] text-[var(--km-text-tertiary)] truncate">
                        {item.content}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const tabs: Array<[SearchTab, string]> = [
    ['all', t.tabAll],
    ['songs', t.tabSongs],
    ['artists', t.tabArtists],
    ['albums', t.tabAlbums],
    ['playlists', t.tabPlaylists],
    ['radios', t.tabRadios],
  ];

  return (
    <div className="px-7 pt-5 pb-28 max-w-[1200px] mx-auto">
      <div className="flex items-center gap-1.5 p-1 rounded-full bg-[var(--km-card-hover)] w-fit mb-6">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
              tab === k
                ? 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs'
                : 'text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 text-center text-[13px] text-[var(--km-text-tertiary)]">{t.loading}</div>
      ) : (
        <>
          {tab === 'all' && (
            <div className="space-y-6">
              {songs.length > 0 && (
                <div>
                  <SectionHeader
                    title={t.tabSongs}
                    actionLabel="查看全部"
                    onAction={() => setTab('songs')}
                  />
                  <TrackList tracks={songs.slice(0, 6)} />
                </div>
              )}
              {artists.length > 0 && (
                <div>
                  <SectionHeader title={t.tabArtists} onAction={() => setTab('artists')} />
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-5">
                    {artists.slice(0, 6).map((ar) => (
                      <ArtistCard
                        key={ar.id}
                        name={ar.name}
                        picUrl={ar.img1v1Url ?? ar.picUrl}
                        onClick={() => navigate({ page: 'artist', id: ar.id })}
                      />
                    ))}
                  </div>
                </div>
              )}
              {albums.length > 0 && (
                <div>
                  <SectionHeader title={t.tabAlbums} onAction={() => setTab('albums')} />
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
                    {albums.slice(0, 6).map((al) => (
                      <CoverCard
                        key={al.id}
                        title={al.name}
                        subtitle={al.artist?.name}
                        coverUrl={al.picUrl}
                        onClick={() => navigate({ page: 'album', id: al.id })}
                      />
                    ))}
                  </div>
                </div>
              )}
              {playlists.length > 0 && (
                <div>
                  <SectionHeader title={t.tabPlaylists} onAction={() => setTab('playlists')} />
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
                    {playlists.slice(0, 6).map((pl) => (
                      <CoverCard
                        key={pl.id}
                        title={pl.name}
                        coverUrl={pl.coverURL}
                        playCount={pl.playCount}
                        onClick={() => navigate({ page: 'playlist', id: pl.id })}
                      />
                    ))}
                  </div>
                </div>
              )}
              {songs.length === 0 && artists.length === 0 && albums.length === 0 && playlists.length === 0 && (
                <StateMessage title={t.noResults} />
              )}
            </div>
          )}

          {tab === 'songs' && (songs.length > 0 ? <TrackList tracks={songs} /> : <StateMessage title={t.noResults} />)}

          {tab === 'artists' && (
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-5">
              {artists.map((ar) => (
                <ArtistCard
                  key={ar.id}
                  name={ar.name}
                  picUrl={ar.img1v1Url ?? ar.picUrl}
                  onClick={() => navigate({ page: 'artist', id: ar.id })}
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
                  subtitle={al.artist?.name}
                  coverUrl={al.picUrl}
                  onClick={() => navigate({ page: 'album', id: al.id })}
                />
              ))}
            </div>
          )}

          {tab === 'playlists' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
              {playlists.map((pl) => (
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

          {tab === 'radios' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
              {radios.map((r) => (
                <CoverCard
                  key={r.id}
                  title={r.name}
                  subtitle={r.dj?.nickname}
                  coverUrl={r.picUrl}
                  onClick={() => navigate({ page: 'radio', id: r.id })}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
