import React, { useEffect } from 'react';
import { Heart, MessageSquare, Pause, Play, SkipForward, ThumbsDown } from 'lucide-react';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { sizedImage } from '../lib/format';
import { StateMessage } from '../components/Cards';

export const FMPage: React.FC = () => {
  const { likedIds, toggleLike, setCommentsTrack, profile, setLoginOpen } = useAppStore();
  const {
    currentTrack,
    isPlaying,
    isFM,
    lyrics,
    activeLyricIdx,
    startPersonalFM,
    trashCurrentFM,
    togglePlay,
    playNext,
  } = usePlayerStore();

  useEffect(() => {
    if (!isFM && profile) {
      void startPersonalFM();
    }
  }, [profile]);

  if (!profile) {
    return (
      <StateMessage
        title="登录后开启私人漫游"
        subtitle="根据你的听歌口味持续发现新歌曲"
        action={
          <button
            onClick={() => setLoginOpen(true)}
            className="px-5 py-2 rounded-full accent-capsule text-[13.5px] font-semibold cursor-pointer"
          >
            立即登录
          </button>
        }
      />
    );
  }

  const liked = currentTrack ? likedIds.has(currentTrack.id) : false;
  const activeLine = activeLyricIdx >= 0 ? lyrics.lines[activeLyricIdx] : null;
  const nextLine =
    activeLyricIdx >= 0 && activeLyricIdx + 1 < lyrics.lines.length
      ? lyrics.lines[activeLyricIdx + 1]
      : null;

  return (
    <div className="px-7 pt-10 pb-28 max-w-[960px] mx-auto flex flex-col md:flex-row items-center justify-center gap-12 min-h-[70vh]">
      <div className="w-[300px] h-[300px] sm:w-[340px] sm:h-[340px] rounded-3xl overflow-hidden shadow-[var(--km-shadow-float)] bg-[var(--km-card-active)] flex-shrink-0">
        {currentTrack?.album?.picUrl ? (
          <img
            src={sizedImage(currentTrack.album.picUrl, 720)}
            alt={currentTrack.name}
            className={`w-full h-full object-cover transition-transform duration-500 ${
              isPlaying ? 'scale-100' : 'scale-95'
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-6xl text-[var(--km-text-tertiary)]">
            ♪
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 max-w-md text-center md:text-left">
        <div className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--km-accent-soft)] text-[var(--km-accent)] text-[11px] font-semibold mb-3">
          私人漫游 FM
        </div>
        <h2 className="text-[28px] font-extrabold tracking-tight text-[var(--km-text)] truncate">
          {currentTrack?.name ?? '准备开始漫游…'}
        </h2>
        <p className="text-[15px] text-[var(--km-text-secondary)] mt-1 truncate">
          {currentTrack?.artists.map((a) => a.name).join(' / ') ?? '点击下方按钮开始'}
          {currentTrack?.album?.name ? ` · ${currentTrack.album.name}` : ''}
        </p>

        {/* Lyric preview */}
        <div className="my-7 min-h-[60px] space-y-1.5">
          <div className="text-[16px] font-semibold text-[var(--km-text)] truncate">
            {activeLine?.text || (lyrics.isInstrumental ? '纯音乐，请欣赏' : '♪')}
          </div>
          {nextLine?.text && (
            <div className="text-[13.5px] text-[var(--km-text-tertiary)] truncate">
              {nextLine.text}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center md:justify-start gap-4">
          <button
            onClick={() => currentTrack && void toggleLike(currentTrack.id)}
            className={`w-11 h-11 rounded-full border border-[var(--km-border-strong)] flex items-center justify-center cursor-pointer transition-colors ${
              liked ? 'bg-[var(--km-accent-soft)] text-[var(--km-accent)] border-[var(--km-accent)]/30' : 'hover:bg-[var(--km-card-hover)]'
            }`}
            title="喜欢"
          >
            <Heart className={`w-5 h-5 ${liked ? 'fill-current' : ''}`} />
          </button>
          <button
            onClick={() => void trashCurrentFM()}
            className="w-11 h-11 rounded-full border border-[var(--km-border-strong)] hover:bg-[var(--km-card-hover)] flex items-center justify-center cursor-pointer text-[var(--km-text-secondary)]"
            title="不喜欢"
          >
            <ThumbsDown className="w-4 h-4" />
          </button>
          <button
            onClick={() => (isFM ? void togglePlay() : void startPersonalFM())}
            className="w-14 h-14 rounded-full accent-capsule flex items-center justify-center cursor-pointer"
          >
            {isPlaying && isFM ? (
              <Pause className="w-6 h-6 fill-white" />
            ) : (
              <Play className="w-6 h-6 fill-white ml-0.5" />
            )}
          </button>
          <button
            onClick={() => void playNext()}
            className="w-11 h-11 rounded-full border border-[var(--km-border-strong)] hover:bg-[var(--km-card-hover)] flex items-center justify-center cursor-pointer"
            title="下一首"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>
          <button
            onClick={() => currentTrack && setCommentsTrack(currentTrack)}
            className="w-11 h-11 rounded-full border border-[var(--km-border-strong)] hover:bg-[var(--km-card-hover)] flex items-center justify-center cursor-pointer text-[var(--km-text-secondary)]"
            title="评论"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
