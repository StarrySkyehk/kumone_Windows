import React, { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isTauri } from './lib/api';
import { currentRoute, useAppStore } from './stores/appStore';
import { usePlayerStore } from './stores/playerStore';
import { useSettingsStore } from './stores/settingsStore';
import { useCustomSourceStore } from './stores/customSourceStore';
import { useDownloadStore } from './stores/downloadStore';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PlayerBar } from './components/PlayerBar';
import { SidePanel } from './components/SidePanel';
import { NowPlaying } from './components/NowPlaying';
import { CommentsSheet } from './components/CommentsSheet';
import { EqualizerPanel } from './components/EqualizerPanel';
import { AddToPlaylistModal } from './components/AddToPlaylistModal';
import { LoginModal } from './components/LoginModal';
import { SettingsModal } from './components/SettingsModal';
import { DownloadBar } from './components/DownloadBar';
import { UpstreamGate } from './components/UpstreamGate';
import { ToastStack } from './components/ModalsAndToast';

import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { FMPage } from './pages/FMPage';
import { ToplistsPage } from './pages/ToplistsPage';
import { DailySongsPage } from './pages/DailySongsPage';
import { RecentsPage } from './pages/RecentsPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { CloudPage } from './pages/CloudPage';
import { PodcastsPage } from './pages/PodcastsPage';
import { PodcastRadioPage } from './pages/PodcastRadioPage';
import { PlaylistDetailPage } from './pages/PlaylistDetailPage';
import { AlbumDetailPage } from './pages/AlbumDetailPage';
import { ArtistDetailPage } from './pages/ArtistDetailPage';
import { SearchPage } from './pages/SearchPage';

export const App: React.FC = () => {
  const app = useAppStore();
  const route = currentRoute(app);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const desktopLyrics = useSettingsStore((s) => s.desktopLyrics);
  const hydrateCustomSources = useCustomSourceStore((s) => s.hydrate);
  const hydrateDownloads = useDownloadStore((s) => s.hydrate);
  const initPlayer = usePlayerStore((s) => s.init);

  useEffect(() => {
    void (async () => {
      await hydrateSettings();
      await hydrateCustomSources();
      await hydrateDownloads();
      await initPlayer();
      await app.bootstrap();
    })();
  }, []);

  useEffect(() => {
    if (desktopLyrics.visible) {
      usePlayerStore.getState().pushDesktopLyrics();
    }
  }, [desktopLyrics]);

  // Tauri global events: SMTC media keys, tray controls, desktop lyrics controls
  useEffect(() => {
    if (!isTauri()) return;
    const unlisteners: Array<() => void> = [];

    const setup = async () => {
      unlisteners.push(
        await listen<string>('kumone://media-control', (e) => {
          const p = usePlayerStore.getState();
          if (e.payload === 'toggle') void p.togglePlay();
          if (e.payload === 'play' && !p.isPlaying) void p.togglePlay();
          if (e.payload === 'pause' && p.isPlaying) void p.togglePlay();
          if (e.payload === 'next') void p.playNext();
          if (e.payload === 'prev') void p.playPrev();
        })
      );
      unlisteners.push(
        await listen<string>('kumone://lyrics-command', (e) => {
          const p = usePlayerStore.getState();
          if (e.payload === 'toggle') void p.togglePlay();
          if (e.payload === 'next') void p.playNext();
          if (e.payload === 'prev') void p.playPrev();
          if (e.payload === 'request-sync') p.pushDesktopLyrics();
        })
      );
      unlisteners.push(
        await listen<boolean>('kumone://desktop-lyrics-visibility', (e) => {
          const visible = Boolean(e.payload);
          const settings = useSettingsStore.getState();
          if (settings.desktopLyrics.visible !== visible) {
            settings.update({
              desktopLyrics: { ...settings.desktopLyrics, visible },
            });
          }
          if (visible) usePlayerStore.getState().pushDesktopLyrics();
        })
      );
      unlisteners.push(
        await listen<boolean>('kumone://desktop-lyrics-locked', (e) => {
          const locked = Boolean(e.payload);
          const settings = useSettingsStore.getState();
          if (settings.desktopLyrics.locked !== locked) {
            settings.update({
              desktopLyrics: { ...settings.desktopLyrics, locked },
            });
          }
        })
      );
    };

    void setup();
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('km-search-input')?.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        const dl = useSettingsStore.getState().desktopLyrics;
        useSettingsStore.getState().updateDesktopLyrics({ visible: !dl.visible });
        return;
      }
      if (inInput) return;

      const p = usePlayerStore.getState();
      if (e.code === 'Space') {
        e.preventDefault();
        void p.togglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        void p.playNext();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        void p.playPrev();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowUp') {
        e.preventDefault();
        p.setVolume(p.volume + 0.06);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowDown') {
        e.preventDefault();
        p.setVolume(p.volume - 0.06);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!app.upstreamChecked) {
    return <div className="w-screen h-screen app-shell" />;
  }

  if (!app.upstreamConfigured) {
    return (
      <>
        <UpstreamGate />
        <ToastStack />
      </>
    );
  }

  const renderPage = () => {
    switch (route.page) {
      case 'home': return <HomePage />;
      case 'explore': return <ExplorePage />;
      case 'fm': return <FMPage />;
      case 'toplists': return <ToplistsPage />;
      case 'daily': return <DailySongsPage />;
      case 'recents': return <RecentsPage />;
      case 'collections': return <CollectionsPage />;
      case 'cloud': return <CloudPage />;
      case 'podcasts': return <PodcastsPage />;
      case 'radio': return <PodcastRadioPage id={route.id} />;
      case 'playlist': return <PlaylistDetailPage id={route.id} />;
      case 'album': return <AlbumDetailPage id={route.id} />;
      case 'artist': return <ArtistDetailPage id={route.id} />;
      case 'search': return <SearchPage query={route.query} />;
    }
  };

  return (
    <div className="w-screen h-screen app-shell flex overflow-hidden rounded-xl border border-[var(--km-border)]">
      {app.sidebarOpen && <Sidebar />}
      <div className="flex-1 min-w-0 flex flex-col relative overflow-hidden">
        <TopBar />
        <main className="flex-1 km-scroll min-h-0">{renderPage()}</main>
      </div>

      <SidePanel />
      <PlayerBar />
      <NowPlaying />
      <CommentsSheet />
      <EqualizerPanel />
      <AddToPlaylistModal />
      <LoginModal />
      <SettingsModal />
      <DownloadBar />
      <ToastStack />
    </div>
  );
};
