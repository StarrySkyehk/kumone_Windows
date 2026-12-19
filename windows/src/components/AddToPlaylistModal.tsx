import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { backend, musicApi } from '../lib/api';
import { useAppStore } from '../stores/appStore';
import { ArtworkImage } from './Cards';

export const AddToPlaylistModal: React.FC = () => {
  const {
    addToPlaylistTrack,
    setAddToPlaylistTrack,
    createdPlaylists,
    profile,
    setLoginOpen,
    refreshLibrary,
    toast,
  } = useAppStore();
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  if (!addToPlaylistTrack) return null;

  if (!profile) {
    setAddToPlaylistTrack(null);
    setLoginOpen(true);
    return null;
  }

  const handleAdd = async (playlistId: number, name: string) => {
    setBusy(true);
    try {
      await backend.playlistTracks('add', playlistId, [addToPlaylistTrack.id]);
      toast(`已添加到「${name}」`, 'success');
      setAddToPlaylistTrack(null);
      await refreshLibrary();
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '添加失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const res = await musicApi.createPlaylist(trimmed, false);
      const pid = res?.id;
      if (pid) {
        await backend.playlistTracks('add', pid, [addToPlaylistTrack.id]);
      }
      toast(`已创建「${trimmed}」并添加歌曲`, 'success');
      setNewName('');
      setAddToPlaylistTrack(null);
      await refreshLibrary();
    } catch (err: any) {
      toast(typeof err === 'string' ? err : err?.message || '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={() => setAddToPlaylistTrack(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl glass-panel border border-[var(--km-border-strong)] p-5 animate-pop-in"
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-bold text-[var(--km-text)]">收藏到歌单</h3>
          <button
            onClick={() => setAddToPlaylistTrack(null)}
            className="p-1 rounded-lg hover:bg-[var(--km-card-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreateAndAdd} className="flex gap-2 mb-3">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="新建歌单并添加"
            className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none text-[13px]"
          />
          <button
            type="submit"
            disabled={busy || !newName.trim()}
            className="px-3 rounded-xl accent-capsule text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="max-h-64 km-scroll space-y-1">
          {createdPlaylists.map((pl) => (
            <button
              key={pl.id}
              disabled={busy}
              onClick={() => void handleAdd(pl.id, pl.name)}
              className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--km-card-hover)] text-left cursor-pointer"
            >
              <ArtworkImage src={pl.coverURL} size={80} rounded="rounded-lg" className="w-9 h-9 flex-shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--km-text)] truncate">{pl.name}</div>
                <div className="text-[11px] text-[var(--km-text-tertiary)]">{pl.trackCount} 首</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
