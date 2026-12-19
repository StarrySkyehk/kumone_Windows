import React, { useEffect, useState } from 'react';
import { MessageCircle, ThumbsUp, X } from 'lucide-react';
import { musicApi, isTauri } from '../lib/api';
import { formatDate } from '../lib/format';
import { SongComment, Track } from '../types/music';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';

interface CommentsContentProps {
  track: Track;
  dark?: boolean;
}

export const CommentsContent: React.FC<CommentsContentProps> = ({ track, dark }) => {
  const { profile, setLoginOpen, toast } = useAppStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [sort, setSort] = useState<'hot' | 'latest'>('hot');
  const [comments, setComments] = useState<SongComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [floorParent, setFloorParent] = useState<SongComment | null>(null);
  const [floorReplies, setFloorReplies] = useState<SongComment[]>([]);

  const threadId = track.programID ? `A_DJ_1_${track.programID}` : `R_SO_4_${track.id}`;

  useEffect(() => {
    let active = true;
    setLoading(true);
    const run = async () => {
      if (!isTauri()) {
        if (active) {
          setComments([]);
          setLoading(false);
        }
        return;
      }
      try {
        if (sort === 'hot') {
          const res = await musicApi.hotComments(threadId, 1, 30);
          if (active) {
            setComments(res?.data?.comments ?? []);
            setTotal(res?.data?.totalCount ?? 0);
          }
        } else {
          const res = await musicApi.comments(threadId, 30, 0);
          if (active) {
            setComments(res?.comments ?? []);
            setTotal(res?.total ?? 0);
          }
        }
      } catch (e: any) {
        if (active) toast(e?.message || '加载评论失败', 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [threadId, sort, toast]);

  const handleLike = async (comment: SongComment) => {
    if (!profile) {
      setLoginOpen(true);
      return;
    }
    const willLike = !comment.liked;
    setComments((list) =>
      list.map((c) =>
        c.commentId === comment.commentId
          ? { ...c, liked: willLike, likedCount: c.likedCount + (willLike ? 1 : -1) }
          : c
      )
    );
    try {
      await musicApi.likeComment(threadId, comment.commentId, willLike);
    } catch {
      setComments((list) =>
        list.map((c) =>
          c.commentId === comment.commentId ? comment : c
        )
      );
    }
  };

  const openFloor = async (comment: SongComment) => {
    setFloorParent(comment);
    setFloorReplies([]);
    try {
      const res = await musicApi.commentFloor(threadId, comment.commentId, -1, 30);
      setFloorReplies(res?.data?.comments ?? []);
    } catch {}
  };

  const textMain = dark ? 'text-white' : 'text-[var(--km-text)]';
  const textSub = dark ? 'text-white/60' : 'text-[var(--km-text-secondary)]';
  const textMuted = dark ? 'text-white/40' : 'text-[var(--km-text-tertiary)]';
  const cardBg = dark ? 'bg-white/8 hover:bg-white/12' : 'bg-[var(--km-card-hover)]/70';

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between mb-3 flex-shrink-0">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/10 dark:bg-white/10">
          <button
            onClick={() => setSort('hot')}
            className={`px-3 py-1 rounded-md text-[12px] font-medium cursor-pointer transition-all ${
              sort === 'hot'
                ? dark
                  ? 'bg-white/25 text-white'
                  : 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs'
                : textSub
            }`}
          >
            {t.hotComments}
          </button>
          <button
            onClick={() => setSort('latest')}
            className={`px-3 py-1 rounded-md text-[12px] font-medium cursor-pointer transition-all ${
              sort === 'latest'
                ? dark
                  ? 'bg-white/25 text-white'
                  : 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs'
                : textSub
            }`}
          >
            {t.latestComments}
          </button>
        </div>
        {total > 0 && <span className={`text-[11.5px] ${textMuted}`}>{total}</span>}
      </div>

      <div className="flex-1 km-scroll space-y-2.5 pr-1">
        {loading ? (
          <div className={`text-center py-12 text-[13px] ${textMuted}`}>{t.loading}</div>
        ) : comments.length === 0 ? (
          <div className={`text-center py-12 text-[13px] ${textMuted}`}>{t.emptyList}</div>
        ) : (
          comments.map((c) => (
            <div key={c.commentId} className={`p-3 rounded-xl transition-colors ${cardBg}`}>
              <div className="flex items-start gap-2.5">
                {c.user?.avatarUrl ? (
                  <img
                    src={c.user.avatarUrl}
                    alt=""
                    className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-white/15 flex-shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[12.5px] font-semibold truncate ${textMain}`}>
                      {c.user?.nickname}
                    </span>
                    <button
                      onClick={() => void handleLike(c)}
                      className={`flex items-center gap-1 text-[11.5px] cursor-pointer ${
                        c.liked ? 'text-[var(--km-accent)]' : textMuted
                      }`}
                    >
                      <ThumbsUp className={`w-3 h-3 ${c.liked ? 'fill-current' : ''}`} />
                      <span>{c.likedCount > 0 ? c.likedCount : ''}</span>
                    </button>
                  </div>
                  <p className={`text-[13px] leading-relaxed mt-1 whitespace-pre-wrap ${textMain}`}>
                    {c.content}
                  </p>
                  <div className={`flex items-center gap-3 mt-1.5 text-[11px] ${textMuted}`}>
                    <span>{c.timeStr || formatDate(c.time)}</span>
                    {c.ipLocation?.location && <span>{c.ipLocation.location}</span>}
                    {(c.replyCount ?? 0) > 0 && (
                      <button
                        onClick={() => void openFloor(c)}
                        className="flex items-center gap-1 text-[var(--km-accent)] hover:underline cursor-pointer"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>
                          {c.replyCount} {t.replies}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Floor Replies Sub-modal */}
      {floorParent && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setFloorParent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[70vh] rounded-2xl glass-panel border border-[var(--km-border-strong)] p-5 flex flex-col animate-pop-in text-[var(--km-text)]"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-[15px]">评论回复</h3>
              <button
                onClick={() => setFloorParent(null)}
                className="p-1 rounded-lg hover:bg-[var(--km-card-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-[var(--km-accent-soft)] mb-3 text-[13px]">
              <div className="font-semibold text-[12px] text-[var(--km-accent)] mb-1">
                {floorParent.user?.nickname}
              </div>
              {floorParent.content}
            </div>
            <div className="flex-1 km-scroll space-y-2.5">
              {floorReplies.map((r) => (
                <div key={r.commentId} className="p-2.5 rounded-xl bg-[var(--km-card-hover)] text-[12.5px]">
                  <div className="font-semibold text-[12px]">{r.user?.nickname}</div>
                  <div className="mt-0.5 text-[var(--km-text-secondary)]">{r.content}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CommentsSheet: React.FC = () => {
  const { commentsTrack, setCommentsTrack } = useAppStore();
  if (!commentsTrack) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-sm flex items-center justify-center p-5 animate-fade-in"
      onClick={() => setCommentsTrack(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-[75vh] rounded-2xl glass-panel border border-[var(--km-border-strong)] p-5 flex flex-col animate-pop-in"
      >
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--km-border)] flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-[var(--km-text)] truncate">
              {commentsTrack.name} — 评论
            </h2>
            <p className="text-[12px] text-[var(--km-text-secondary)] truncate">
              {commentsTrack.artists.map((a) => a.name).join(' / ')}
            </p>
          </div>
          <button
            onClick={() => setCommentsTrack(null)}
            className="p-1.5 rounded-lg hover:bg-[var(--km-card-hover)] text-[var(--km-text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <CommentsContent track={commentsTrack} />
        </div>
      </div>
    </div>
  );
};
