import React from 'react';
import { CheckCircle2, Download, FolderOpen, X } from 'lucide-react';
import { useDownloadStore } from '../stores/downloadStore';

export const DownloadBar: React.FC = () => {
  const { batch, cancelBatch, dismissBatch, openDownloadFolder } = useDownloadStore();
  if (!batch.visible) return null;

  const pct = batch.total > 0 ? Math.min(100, Math.round((batch.done / batch.total) * 100)) : 0;
  const okCount = Math.max(0, batch.done - batch.failed - batch.skipped);

  return (
    <div className="fixed bottom-[96px] right-5 z-30 w-[300px] rounded-2xl glass-panel border border-[var(--km-border-strong)] p-3.5 shadow-[var(--km-shadow-float)] animate-pop-in">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {batch.running ? (
            <Download className="w-4 h-4 text-[var(--km-accent)] animate-bounce flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold text-[var(--km-text)] truncate">
              {batch.running ? `正在下载「${batch.title}」` : `「${batch.title}」下载结束`}
            </div>
            <div className="text-[11px] text-[var(--km-text-secondary)] truncate mt-0.5">
              {batch.running
                ? `${batch.done} / ${batch.total} · ${batch.currentTrackName}`
                : batch.cancelled
                  ? `已取消（${batch.done}/${batch.total}）`
                  : `成功 ${okCount} · 跳过 ${batch.skipped} · 失败 ${batch.failed}`}
            </div>
          </div>
        </div>
        {batch.running ? (
          <button
            onClick={cancelBatch}
            className="text-[11px] px-2 py-0.5 rounded-full bg-red-500/12 text-red-500 hover:bg-red-500/20 font-medium cursor-pointer flex-shrink-0"
          >
            取消
          </button>
        ) : (
          <button
            onClick={dismissBatch}
            className="p-1 rounded-lg text-[var(--km-text-tertiary)] hover:bg-[var(--km-card-hover)] hover:text-[var(--km-text)] cursor-pointer flex-shrink-0"
            title="关闭"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="mt-2.5 h-1.5 w-full rounded-full bg-[var(--km-border-strong)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--km-accent)] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      {!batch.running && (
        <div className="mt-2.5 flex justify-end">
          <button
            onClick={() => void openDownloadFolder(batch.subfolder)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--km-card-active)] hover:opacity-85 text-[11.5px] font-medium text-[var(--km-text)] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>打开文件夹</span>
          </button>
        </div>
      )}
    </div>
  );
};
