import React, { useState } from 'react';
import {
  CalendarDays,
  Clock,
  Cloud,
  Compass,
  Heart,
  Home,
  LayoutGrid,
  Plus,
  Podcast,
  Radio,
  Settings,
  Star,
  User,
} from 'lucide-react';
import { currentRoute, useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { musicApi } from '../lib/api';
import { ArtworkImage } from './Cards';

export const Sidebar: React.FC = () => {
  const state = useAppStore();
  const {
    profile,
    likedPlaylistId,
    createdPlaylists,
    subscribedPlaylists,
    navigate,
    setLoginOpen,
    setSettingsOpen,
    refreshLibrary,
    toast,
  } = state;
  const route = currentRoute(state);
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const handleCreatePlaylist = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreating(false);
      return;
    }
    try {
      await musicApi.createPlaylist(trimmed, false);
      toast(`已创建歌单「${trimmed}」`, 'success');
      setNewName('');
      setCreating(false);
      await refreshLibrary();
    } catch (e: any) {
      toast(e?.message || '创建失败', 'error');
    }
  };

  const navBtn = (
    active: boolean,
    icon: React.ReactNode,
    label: string,
    onClick: () => void
  ) => (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13.5px] font-medium transition-colors cursor-pointer ${
        active
          ? 'bg-[var(--km-card-active)] text-[var(--km-text)]'
          : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
      }`}
    >
      <span className={active ? 'text-[var(--km-accent)]' : 'text-[var(--km-accent)]/85'}>
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );

  return (
    <aside className="w-[228px] flex-shrink-0 h-full glass-sidebar border-r border-[var(--km-border)] flex flex-col">
      {/* Brand header (draggable titlebar region on Windows) */}
      <div
        data-tauri-drag-region
        className="h-[52px] px-4 flex items-center gap-2.5 flex-shrink-0"
      >
        <img src="/icon.png" alt="Kumone" className="w-6 h-6 rounded-md shadow-sm pointer-events-none" />
        <span className="font-bold text-[15px] tracking-tight text-[var(--km-text)] pointer-events-none">
          Kumone
        </span>
      </div>

      {/* Scrollable nav */}
      <div className="flex-1 km-scroll px-2.5 pb-3 space-y-0.5">
        {navBtn(route.page === 'home', <Home className="w-4 h-4" />, t.home, () =>
          navigate({ page: 'home' })
        )}
        {navBtn(route.page === 'explore', <LayoutGrid className="w-4 h-4" />, t.explore, () =>
          navigate({ page: 'explore' })
        )}
        {navBtn(route.page === 'fm', <Radio className="w-4 h-4" />, t.fm, () =>
          navigate({ page: 'fm' })
        )}
        {navBtn(route.page === 'toplists', <Compass className="w-4 h-4" />, t.toplists, () =>
          navigate({ page: 'toplists' })
        )}

        <div className="pt-4 pb-1 px-2.5 text-[11px] font-semibold text-[var(--km-text-tertiary)]">
          {t.mine}
        </div>
        {navBtn(
          route.page === 'playlist' && route.id === likedPlaylistId && likedPlaylistId !== null,
          <Heart className="w-4 h-4" />,
          t.likedMusic,
          () => {
            if (!profile) return setLoginOpen(true);
            if (likedPlaylistId) navigate({ page: 'playlist', id: likedPlaylistId });
          }
        )}
        {navBtn(route.page === 'daily', <CalendarDays className="w-4 h-4" />, t.dailySongs, () =>
          navigate({ page: 'daily' })
        )}
        {navBtn(route.page === 'recents', <Clock className="w-4 h-4" />, t.recents, () =>
          navigate({ page: 'recents' })
        )}
        {navBtn(route.page === 'collections', <Star className="w-4 h-4" />, t.collections, () =>
          navigate({ page: 'collections' })
        )}
        {navBtn(route.page === 'cloud', <Cloud className="w-4 h-4" />, t.cloud, () =>
          navigate({ page: 'cloud' })
        )}
        {navBtn(
          route.page === 'podcasts' || route.page === 'radio',
          <Podcast className="w-4 h-4" />,
          t.podcasts,
          () => navigate({ page: 'podcasts' })
        )}

        {/* Created playlists */}
        <div className="pt-4 pb-1 px-2.5 flex items-center justify-between text-[11px] font-semibold text-[var(--km-text-tertiary)]">
          <span>{t.createdPlaylists}</span>
          {profile && (
            <button
              onClick={() => setCreating((v) => !v)}
              className="p-0.5 rounded hover:bg-[var(--km-card-active)] hover:text-[var(--km-text)] cursor-pointer"
              title={t.newPlaylist}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {creating && (
          <div className="px-1.5 pb-1.5">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreatePlaylist();
                if (e.key === 'Escape') setCreating(false);
              }}
              onBlur={() => setCreating(false)}
              placeholder={t.newPlaylist}
              className="w-full px-2.5 py-1.5 rounded-lg text-[12.5px] bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none text-[var(--km-text)]"
            />
          </div>
        )}

        {createdPlaylists.map((pl) => {
          const active = route.page === 'playlist' && route.id === pl.id;
          return (
            <button
              key={pl.id}
              onClick={() => navigate({ page: 'playlist', id: pl.id })}
              className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-[12.5px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--km-card-active)] text-[var(--km-text)] font-medium'
                  : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
              }`}
            >
              <ArtworkImage
                src={pl.coverURL}
                size={64}
                rounded="rounded-md"
                className="w-5 h-5 flex-shrink-0"
              />
              <span className="truncate">{pl.name}</span>
            </button>
          );
        })}

        {subscribedPlaylists.length > 0 && (
          <>
            <div className="pt-4 pb-1 px-2.5 text-[11px] font-semibold text-[var(--km-text-tertiary)]">
              {t.subscribedPlaylists}
            </div>
            {subscribedPlaylists.map((pl) => {
              const active = route.page === 'playlist' && route.id === pl.id;
              return (
                <button
                  key={pl.id}
                  onClick={() => navigate({ page: 'playlist', id: pl.id })}
                  className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--km-card-active)] text-[var(--km-text)] font-medium'
                      : 'text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)]'
                  }`}
                >
                  <ArtworkImage
                    src={pl.coverURL}
                    size={64}
                    rounded="rounded-md"
                    className="w-5 h-5 flex-shrink-0"
                  />
                  <span className="truncate">{pl.name}</span>
                </button>
              );
            })}
          </>
        )}
      </div>

      {/* Bottom user profile card */}
      <div className="p-2.5 border-t border-[var(--km-border)] flex items-center gap-1.5 flex-shrink-0">
        <button
          onClick={() => (profile ? setSettingsOpen(true) : setLoginOpen(true))}
          className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-[var(--km-card-hover)] transition-colors cursor-pointer text-left"
        >
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.nickname}
              className="w-8 h-8 rounded-full object-cover flex-shrink-0 shadow-sm"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[var(--km-card-active)] flex items-center justify-center flex-shrink-0 text-[var(--km-text-secondary)]">
              <User className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold text-[var(--km-text)] truncate">
              {profile ? profile.nickname : t.signIn}
            </div>
            <div className="text-[10.5px] text-[var(--km-accent)] font-medium truncate">
              {profile
                ? profile.vipType >= 11
                  ? '黑胶 VIP'
                  : '已登录'
                : '点击登录账号'}
            </div>
          </div>
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="p-2 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] cursor-pointer flex-shrink-0"
          title={t.settings}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
