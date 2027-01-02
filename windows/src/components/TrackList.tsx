import React, { useState } from 'react';
import {
  Download,
  FolderOpen,
  Heart,
  ListEnd,
  ListPlus,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  Trash2,
  Link2,
} from 'lucide-react';
import { formatDurationMS } from '../lib/format';
import { isTrackGrey, Track, TrackPrivilege } from '../types/music';
import { useAppStore } from '../stores/appStore';
import { useDownloadStore } from '../stores/downloadStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';
import { ArtworkImage } from './Cards';
import { backend, isTauri } from '../lib/api';

interface TrackListProps {
  tracks: Track[];
  privileges?: Record<number, TrackPrivilege>;
  sourceId?: number;
  showCover?: boolean;
  showAlbum?: boolean;
  trailingLabel?: (track: Track, index: number) => string | undefined;
  onRemove?: (track: Track) => void;
  onDislike?: (track: Track) => void;
}

export const TrackList: React.FC<TrackListProps> = ({
  tracks,
  privileges,
  sourceId = 0,
  showCover = true,
  showAlbum = true,
  trailingLabel,
  onRemove,
  onDislike,
}) => {
  const { likedIds, toggleLike, navigate, setCommentsTrack, setAddToPlaylistTrack, toast } =
    useAppStore();
  const { currentTrack, isPlaying, playTrack, insertNext, addToQueue } = usePlayerStore();
  const { activeTrackIds, downloadedTracks, downloadTrack, revealDownloadedTrack } =
    useDownloadStore();
  const { locale, unblockEnabled } = useSettingsStore();
  const t = getStrings(locale);
  const [menuTrack, setMenuTrack] = useState<{ track: Track; x: number; y: number } | null>(null);

  const openMenu = (e: React.MouseEvent, track: Track) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, window.innerWidth - 210);
    const y = Math.min(e.clientY, window.innerHeight - 280);
    setMenuTrack({ track, x, y });
  };

  return (
    <div className="w-full relative">
      <div className="flex flex-col">
        {tracks.map((track, idx) => {
          const isCurrent = currentTrack?.id === track.id;
          const liked = likedIds.has(track.id);
          const downloading = Boolean(activeTrackIds[track.id]);
          const downloaded = Boolean(downloadedTracks[track.id]);
          const grey = isTrackGrey(track, privileges?.[track.id]);
          const trail = trailingLabel?.(track, idx);

          return (
            <div
              key={`${track.id}-${idx}`}
              onDoubleClick={() => void playTrack(track, tracks, sourceId)}
              onContextMenu={(e) => openMenu(e, track)}
              className={`group flex items-center gap-3 px-2.5 py-2 rounded-xl transition-colors cursor-default ${
                isCurrent
                  ? 'bg-[var(--km-accent-soft)]'
                  : 'hover:bg-[var(--km-card-hover)]'
              } ${grey && !unblockEnabled ? 'opacity-70' : ''}`}
            >
              {/* Index / Play button */}
              <div className="w-7 flex-shrink-0 flex items-center justify-center text-[12px] tabular-nums text-[var(--km-text-secondary)]">
                <button
                  onClick={() => void playTrack(track, tracks, sourceId)}
                  className="hidden group-hover:flex items-center justify-center w-6 h-6 rounded-full hover:bg-[var(--km-card-active)] cursor-pointer text-[var(--km-text)]"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </button>
                <span className={`group-hover:hidden ${isCurrent ? 'text-[var(--km-accent)] font-bold' : ''}`}>
                  {isCurrent && isPlaying ? '♪' : idx + 1}
                </span>
              </div>

              {/* Cover */}
              {showCover && (
                <ArtworkImage
                  src={track.album?.picUrl}
                  alt={track.name}
                  size={120}
                  rounded="rounded-lg"
                  className="w-10 h-10 flex-shrink-0 shadow-sm"
                />
              )}

              {/* Title + Artist */}
              <div className="min-w-0 flex-[1.4]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`text-[13.5px] font-medium truncate ${
                      isCurrent ? 'text-[var(--km-accent)]' : 'text-[var(--km-text)]'
                    }`}
                  >
                    {track.name}
                  </span>
                  {track.alias?.[0] && (
                    <span className="text-[12px] text-[var(--km-text-secondary)] truncate hidden sm:inline">
                      ({track.alias[0]})
                    </span>
                  )}
                  {track.fee === 1 && (
                    <span className="flex-shrink-0 text-[9px] font-bold px-1 py-px rounded border border-[var(--km-accent)]/70 text-[var(--km-accent)] leading-tight">
                      VIP
                    </span>
                  )}
                  {track.isCloud && (
                    <span className="flex-shrink-0 text-[9px] font-medium px-1 py-px rounded bg-[var(--km-card-active)] text-[var(--km-text-secondary)] leading-tight">
                      {t.cloudBadge}
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[var(--km-text-secondary)] truncate mt-0.5">
                  {track.artists.map((ar, ai) => (
                    <React.Fragment key={`${ar.id}-${ai}`}>
                      {ai > 0 && ' / '}
                      {ar.id > 0 ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate({ page: 'artist', id: ar.id });
                          }}
                          className="hover:underline hover:text-[var(--km-text)] cursor-pointer"
                        >
                          {ar.name}
                        </button>
                      ) : (
                        <span>{ar.name}</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* Album */}
              {showAlbum && (
                <div className="hidden md:block min-w-0 flex-1 text-[12.5px] text-[var(--km-text-secondary)] truncate">
                  {track.album?.id > 0 ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate({ page: 'album', id: track.album.id });
                      }}
                      className="hover:underline hover:text-[var(--km-text)] truncate max-w-full cursor-pointer"
                    >
                      {track.album.name}
                    </button>
                  ) : (
                    <span>{track.album?.name}</span>
                  )}
                </div>
              )}

              {/* Optional trailing text (play count / date) */}
              {trail && (
                <div className="hidden lg:block text-[11.5px] text-[var(--km-text-secondary)] tabular-nums flex-shrink-0">
                  {trail}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (downloaded) {
                      void revealDownloadedTrack(track.id);
                    } else {
                      void downloadTrack(track);
                    }
                  }}
                  disabled={downloading}
                  className={`p-1.5 rounded-full transition-opacity cursor-pointer ${
                    downloading
                      ? 'text-[var(--km-accent)] opacity-100 cursor-wait'
                      : downloaded
                        ? 'text-emerald-600 dark:text-emerald-400 opacity-100 hover:bg-emerald-500/12'
                        : 'text-[var(--km-text-secondary)] opacity-0 group-hover:opacity-100 hover:text-[var(--km-text)]'
                  }`}
                  title={
                    downloaded
                      ? locale === 'en'
                        ? 'Show downloaded file'
                        : '已下载，点击打开所在位置'
                      : locale === 'en'
                        ? 'Download track'
                        : '下载单曲'
                  }
                >
                  {downloading ? (
                    <div className="w-3.5 h-3.5 border-2 border-[var(--km-accent)]/30 border-t-[var(--km-accent)] rounded-full animate-spin" />
                  ) : downloaded ? (
                    <FolderOpen className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleLike(track.id);
                  }}
                  className={`p-1.5 rounded-full transition-opacity cursor-pointer ${
                    liked
                      ? 'text-[var(--km-accent)] opacity-100'
                      : 'text-[var(--km-text-secondary)] opacity-0 group-hover:opacity-100 hover:text-[var(--km-text)]'
                  }`}
                  title={t.likedMusic}
                >
                  <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} />
                </button>
                <span className="w-10 text-right text-[12px] tabular-nums text-[var(--km-text-secondary)]">
                  {formatDurationMS(track.durationMS)}
                </span>
                <button
                  onClick={(e) => openMenu(e, track)}
                  className="p-1 rounded-full text-[var(--km-text-tertiary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--km-card-active)] hover:text-[var(--km-text)] cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Context Menu */}
      {menuTrack && (
        <>
          <div className="fixed inset-0 z-50" onClick={() => setMenuTrack(null)} />
          <div
            className="fixed z-50 w-48 py-1.5 rounded-xl glass-panel border border-[var(--km-border-strong)] animate-pop-in text-[13px]"
            style={{ left: menuTrack.x, top: menuTrack.y }}
          >
            <MenuItem
              icon={<Play className="w-3.5 h-3.5" />}
              label="立即播放"
              onClick={() => {
                void playTrack(menuTrack.track, tracks, sourceId);
                setMenuTrack(null);
              }}
            />
            <MenuItem
              icon={<ListEnd className="w-3.5 h-3.5" />}
              label={t.nextUp}
              onClick={() => {
                insertNext(menuTrack.track);
                setMenuTrack(null);
              }}
            />
            <MenuItem
              icon={<ListPlus className="w-3.5 h-3.5" />}
              label={t.addToQueue}
              onClick={() => {
                addToQueue(menuTrack.track);
                setMenuTrack(null);
              }}
            />
            {downloadedTracks[menuTrack.track.id] ? (
              <MenuItem
                icon={<FolderOpen className="w-3.5 h-3.5 text-emerald-500" />}
                label={locale === 'en' ? 'Show in Folder' : '打开文件位置'}
                onClick={() => {
                  void revealDownloadedTrack(menuTrack.track.id);
                  setMenuTrack(null);
                }}
              />
            ) : (
              <MenuItem
                icon={<Download className="w-3.5 h-3.5" />}
                label={locale === 'en' ? 'Download' : '下载单曲'}
                onClick={() => {
                  void downloadTrack(menuTrack.track);
                  setMenuTrack(null);
                }}
              />
            )}
            <div className="my-1 border-t border-[var(--km-border)]" />
            <MenuItem
              icon={<Plus className="w-3.5 h-3.5" />}
              label={t.addToPlaylist}
              onClick={() => {
                setAddToPlaylistTrack(menuTrack.track);
                setMenuTrack(null);
              }}
            />
            <MenuItem
              icon={<MessageSquare className="w-3.5 h-3.5" />}
              label={t.comments}
              onClick={() => {
                setCommentsTrack(menuTrack.track);
                setMenuTrack(null);
              }}
            />
            <MenuItem
              icon={<Link2 className="w-3.5 h-3.5" />}
              label={t.copyLink}
              onClick={async () => {
                const url = isTauri()
                  ? await backend.buildShareUrl('song', menuTrack.track.id).catch(() => null)
                  : `kumone://song/${menuTrack.track.id}`;
                await navigator.clipboard?.writeText(url || `kumone://song/${menuTrack.track.id}`);
                toast(t.copied, 'success');
                setMenuTrack(null);
              }}
            />
            {(onRemove || onDislike) && <div className="my-1 border-t border-[var(--km-border)]" />}
            {onDislike && (
              <MenuItem
                icon={<Trash2 className="w-3.5 h-3.5" />}
                label="不感兴趣（换一首）"
                onClick={() => {
                  onDislike(menuTrack.track);
                  setMenuTrack(null);
                }}
              />
            )}
            {onRemove && (
              <MenuItem
                icon={<Trash2 className="w-3.5 h-3.5 text-red-500" />}
                label={t.removeTrack}
                danger
                onClick={() => {
                  onRemove(menuTrack.track);
                  setMenuTrack(null);
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};

const MenuItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ icon, label, danger, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[var(--km-card-hover)] transition-colors cursor-pointer ${
      danger ? 'text-red-500' : 'text-[var(--km-text)]'
    }`}
  >
    <span className="opacity-75">{icon}</span>
    <span className="truncate">{label}</span>
  </button>
);
