import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ClipboardPaste,
  FileCode2,
  Gauge,
  Info,
  Link2,
  Loader2,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { SourceLatencyEntry, useCustomSourceStore } from '../stores/customSourceStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useAppStore } from '../stores/appStore';
import { AudioSourceID } from '../types/music';
import { formatDate } from '../lib/format';
import { CustomSourceStatus } from '../lib/customSourceHost';

const BUILT_IN_LABELS: Record<AudioSourceID, string> = {
  pyncmd: 'pyncmd（直连 ID 匹配）',
  kugou: '酷狗音乐',
  kuwo: '酷我音乐',
};

const SOURCE_CODE_LABELS: Record<string, string> = {
  wy: 'WY',
  kw: 'KW',
  kg: 'KG',
  tx: 'TX',
  mg: 'MG',
  local: 'LOCAL',
};

export const CustomSourcesSection: React.FC = () => {
  const { toast } = useAppStore();
  const s = useSettingsStore();
  const cs = useCustomSourceStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [importMode, setImportMode] = useState<'none' | 'url' | 'text'>('none');
  const [urlInput, setUrlInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const orderedIds = cs.effectiveOrder();
  const builtInSet = new Set<string>(s.enabledBuiltInSources);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('自定义源文件过大（上限 5 MB）', 'error');
      return;
    }
    setImporting(true);
    try {
      const text = await file.text();
      const fallbackName = file.name.replace(/\.[^.]+$/, '');
      const rec = await cs.importText(text, null, fallbackName);
      toast(`已导入音源「${rec.metadata.name}」，正在测试…`, 'success');
    } catch (err: any) {
      toast(typeof err === 'string' ? err : err?.message || '导入失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = urlInput.trim();
    if (!url) return;
    setImporting(true);
    try {
      const rec = await cs.importUrl(url);
      toast(`已导入音源「${rec.metadata.name}」，正在测试…`, 'success');
      setUrlInput('');
      setImportMode('none');
    } catch (err: any) {
      toast(typeof err === 'string' ? err : err?.message || '下载导入失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleImportText = async (e: React.FormEvent) => {
    e.preventDefault();
    const script = textInput;
    if (!script.trim()) return;
    setImporting(true);
    try {
      const rec = await cs.importText(script, null, null);
      toast(`已导入音源「${rec.metadata.name}」，正在测试…`, 'success');
      setTextInput('');
      setImportMode('none');
    } catch (err: any) {
      toast(typeof err === 'string' ? err : err?.message || '导入失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const renderStatus = (status?: CustomSourceStatus, error?: string | null) => {
    if (status?.kind === 'loading') {
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--km-text-secondary)]">
          <Loader2 className="w-3 h-3 animate-spin" />
          测试中…
        </span>
      );
    }
    if (status?.kind === 'ready') {
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3 h-3" />
          就绪
          {status.sources.length > 0 &&
            ` (${status.sources.map((x) => SOURCE_CODE_LABELS[x] ?? x.toUpperCase()).join('/')})`}
        </span>
      );
    }
    if (status?.kind === 'failed' || error) {
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] text-red-500 truncate max-w-[200px]">
          <AlertTriangle className="w-3 h-3 flex-shrink-0" />
          <span className="truncate">{status?.kind === 'failed' ? status.error : error}</span>
        </span>
      );
    }
    return <span className="text-[10.5px] text-[var(--km-text-tertiary)]">未启动（按需加载）</span>;
  };

  const renderLatency = (entry?: SourceLatencyEntry) => {
    if (!entry) return null;
    if (entry.status === 'testing') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--km-card-active)] text-[10px] font-medium text-[var(--km-text-secondary)] flex-shrink-0">
          <Loader2 className="w-2.5 h-2.5 animate-spin" />
          测速中
        </span>
      );
    }
    if (entry.status === 'ok' && typeof entry.ms === 'number') {
      const color =
        entry.ms < 800
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
          : entry.ms <= 2000
            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
            : 'bg-orange-500/15 text-orange-700 dark:text-orange-400';
      return (
        <span
          className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums flex-shrink-0 ${color}`}
          title="最近一次有效解析延迟"
        >
          {entry.ms} ms
        </span>
      );
    }
    if (entry.status === 'timeout') {
      return (
        <span
          className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-red-500/12 text-red-600 dark:text-red-400 text-[10px] font-medium flex-shrink-0"
          title={entry.error || '请求超时'}
        >
          超时
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-red-500/12 text-red-600 dark:text-red-400 text-[10px] font-medium flex-shrink-0"
        title={entry.error || '不可用'}
      >
        不可用
      </span>
    );
  };

  const hasTestedLatency = Object.values(cs.latencies).some(
    (l) => l.status === 'ok' || l.status === 'timeout' || l.status === 'error'
  );

  const handleTestAllLatencies = async () => {
    const currentTrack = usePlayerStore.getState().currentTrack;
    const summary = await cs.testAllLatencies(currentTrack);
    if (summary.totalCount === 0) {
      toast('请先至少启用一个音源', 'info');
      return;
    }
    if (summary.okCount > 0 && summary.fastestMs !== null) {
      toast(`测速完成：${summary.okCount}/${summary.totalCount} 可用，最快 ${summary.fastestMs} ms`, 'success');
    } else {
      toast(`测速完成：0/${summary.totalCount} 返回可用链接`, 'error');
    }
  };

  const detailRecord = detailId ? cs.records.find((r) => r.id === detailId) : null;

  return (
    <div className="px-3.5 pb-3.5 pt-1 space-y-3">
      <div className="text-[11.5px] text-[var(--km-text-secondary)]">
        播放时将并发请求前 <span className="font-semibold text-[var(--km-text)]">20</span> 个已启用音源，优先采用最先返回的可用音源。
      </div>

      {/* One-click benchmark bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={cs.benchmarking}
          onClick={() => void handleTestAllLatencies()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full accent-capsule text-[12px] font-semibold cursor-pointer disabled:opacity-60"
        >
          {cs.benchmarking ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Gauge className="w-3.5 h-3.5" />
          )}
          <span>{cs.benchmarking ? '测速中…' : '一键测试延迟'}</span>
        </button>

        {hasTestedLatency && (
          <button
            disabled={cs.benchmarking}
            onClick={() => {
              cs.sortByLatency();
              toast('已按延迟从低到高排序', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-card-active)] text-[var(--km-text)] hover:opacity-85 text-[12px] font-medium cursor-pointer disabled:opacity-50"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>按延迟排序</span>
          </button>
        )}

        {cs.lastBenchmarkSummary && !cs.benchmarking && (
          <span className="text-[11px] text-[var(--km-text-secondary)] tabular-nums">
            {cs.lastBenchmarkSummary.okCount}/{cs.lastBenchmarkSummary.totalCount} 可用
            {cs.lastBenchmarkSummary.fastestMs !== null &&
              ` · 最快 ${cs.lastBenchmarkSummary.fastestMs} ms`}
            {` · ${cs.lastBenchmarkSummary.trackName}`}
          </span>
        )}
      </div>

      {/* Unified source list */}
      <div className="space-y-1.5">
        {orderedIds.map((sourceId, idx) => {
          const isCustom = sourceId.startsWith('custom:');
          const customId = isCustom ? sourceId.slice('custom:'.length) : '';
          const rec = isCustom ? cs.records.find((r) => r.id === customId) : null;
          if (isCustom && !rec) return null;

          const enabled = isCustom ? Boolean(rec?.isEnabled) : builtInSet.has(sourceId);
          const status = rec ? cs.statuses[rec.id] : undefined;
          const lastErr = rec ? cs.errors[rec.id] : undefined;
          const alert = rec ? cs.updateAlerts[rec.id] : undefined;
          const latency = cs.latencies[sourceId];

          return (
            <div
              key={sourceId}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--km-card-hover)]"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  onClick={() => void cs.toggleSource(sourceId)}
                  className={`w-8 h-5 rounded-full p-0.5 transition-colors cursor-pointer flex-shrink-0 ${
                    enabled ? 'bg-[var(--km-accent)]' : 'bg-[var(--km-border-strong)]'
                  }`}
                  title={enabled ? '点击禁用' : '点击启用'}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                      enabled ? 'translate-x-3' : 'translate-x-0'
                    }`}
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[12.5px] font-medium truncate text-[var(--km-text)]">
                      {idx + 1}. {isCustom ? rec!.metadata.name : BUILT_IN_LABELS[sourceId as AudioSourceID]}
                    </span>
                    {isCustom && (
                      <span className="flex-shrink-0 text-[9px] px-1.5 py-px rounded bg-[var(--km-accent-soft)] text-[var(--km-accent)] font-semibold">
                        LX{rec!.metadata.version ? ` v${rec!.metadata.version.replace(/^[vV]+/, '')}` : ''}
                      </span>
                    )}
                    {alert && (
                      <span
                        className="flex-shrink-0 text-[9px] px-1.5 py-px rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold"
                        title={alert.log}
                      >
                        有更新
                      </span>
                    )}
                  </div>
                  {isCustom && (
                    <div className="mt-0.5 flex items-center gap-2 min-w-0">
                      {renderStatus(status, lastErr)}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 flex-shrink-0">
                {renderLatency(latency)}
                {isCustom && (
                  <>
                    <button
                      onClick={() => void cs.verify(rec!.id)}
                      className="p-1 rounded hover:bg-[var(--km-card-active)] text-[var(--km-text-secondary)] cursor-pointer"
                      title="测试音源"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDetailId(rec!.id)}
                      className="p-1 rounded hover:bg-[var(--km-card-active)] text-[var(--km-text-secondary)] cursor-pointer"
                      title="详情与日志"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button
                  disabled={idx === 0}
                  onClick={() => cs.moveSource(sourceId, -1)}
                  className="p-1 rounded hover:bg-[var(--km-card-active)] disabled:opacity-30 cursor-pointer"
                  title="上移"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  disabled={idx === orderedIds.length - 1}
                  onClick={() => cs.moveSource(sourceId, 1)}
                  className="p-1 rounded hover:bg-[var(--km-card-active)] disabled:opacity-30 cursor-pointer"
                  title="下移"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Import buttons */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".js,.txt"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          disabled={importing}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-accent-soft)] text-[var(--km-accent)] hover:opacity-90 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>从文件导入 (.js)</span>
        </button>
        <button
          disabled={importing}
          onClick={() => setImportMode(importMode === 'url' ? 'none' : 'url')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-card-active)] text-[var(--km-text)] hover:opacity-85 text-[12px] font-medium cursor-pointer disabled:opacity-50"
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>从链接导入</span>
        </button>
        <button
          disabled={importing}
          onClick={() => setImportMode(importMode === 'text' ? 'none' : 'text')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-card-active)] text-[var(--km-text)] hover:opacity-85 text-[12px] font-medium cursor-pointer disabled:opacity-50"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          <span>粘贴脚本导入</span>
        </button>
      </div>

      {/* URL import inline form */}
      {importMode === 'url' && (
        <form onSubmit={handleImportUrl} className="flex gap-2 pt-1">
          <input
            autoFocus
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com/lx-source.js"
            className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--km-surface)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[12.5px]"
          />
          <button
            type="submit"
            disabled={importing || !urlInput.trim()}
            className="px-4 py-1.5 rounded-xl accent-capsule text-[12px] font-semibold cursor-pointer"
          >
            {importing ? '下载中…' : '导入'}
          </button>
        </form>
      )}

      {/* Paste script inline form */}
      {importMode === 'text' && (
        <form onSubmit={handleImportText} className="space-y-2 pt-1">
          <textarea
            autoFocus
            rows={5}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={`/**\n * @name 示例音源\n * @version 1.0.0\n */\n...`}
            className="w-full px-3 py-2 rounded-xl bg-[var(--km-surface)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[12px] font-mono resize-y"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportMode('none')}
              className="px-3 py-1.5 rounded-lg text-[12px] text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={importing || !textInput.trim()}
              className="px-4 py-1.5 rounded-xl accent-capsule text-[12px] font-semibold cursor-pointer"
            >
              {importing ? '导入中…' : '验证并导入'}
            </button>
          </div>
        </form>
      )}

      <p className="text-[11px] leading-relaxed text-[var(--km-text-tertiary)]">
        支持洛雪音乐（LX Music）自定义源规范（<code>globalThis.lx</code>），脚本在独立沙盒 Web Worker 中运行。请仅导入可信来源的脚本。
      </p>

      {/* Detail & diagnostics modal */}
      {detailRecord && (
        <div
          className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[80vh] rounded-2xl glass-panel border border-[var(--km-border-strong)] p-5 flex flex-col gap-4 animate-pop-in text-[var(--km-text)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[var(--km-accent)] flex-shrink-0" />
                  <h3 className="text-[16px] font-bold truncate">{detailRecord.metadata.name}</h3>
                </div>
                <div className="text-[12px] text-[var(--km-text-secondary)] mt-1">
                  {detailRecord.metadata.version && `v${detailRecord.metadata.version.replace(/^[vV]+/, '')}`}
                  {detailRecord.metadata.author && ` · ${detailRecord.metadata.author}`}
                  {` · 导入于 ${formatDate(detailRecord.importedAt)}`}
                </div>
              </div>
              <button
                onClick={() => setDetailId(null)}
                className="p-1 rounded-lg hover:bg-[var(--km-card-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailRecord.metadata.description && (
              <p className="text-[12.5px] text-[var(--km-text-secondary)] leading-relaxed">
                {detailRecord.metadata.description}
              </p>
            )}

            <div className="space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--km-card-hover)]">
                <span className="text-[var(--km-text-secondary)]">当前状态</span>
                {renderStatus(cs.statuses[detailRecord.id], cs.errors[detailRecord.id])}
              </div>
              {cs.latencies[`custom:${detailRecord.id}`] && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--km-card-hover)]">
                  <span className="text-[var(--km-text-secondary)]">响应延迟</span>
                  {renderLatency(cs.latencies[`custom:${detailRecord.id}`])}
                </div>
              )}
              {detailRecord.metadata.homepage && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--km-card-hover)]">
                  <span className="text-[var(--km-text-secondary)]">项目主页</span>
                  <button
                    onClick={() => void openUrl(detailRecord.metadata.homepage)}
                    className="text-[var(--km-accent)] hover:underline truncate max-w-[260px] cursor-pointer"
                  >
                    {detailRecord.metadata.homepage}
                  </button>
                </div>
              )}
              {detailRecord.originUrl && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--km-card-hover)]">
                  <span className="text-[var(--km-text-secondary)]">导入来源</span>
                  <span className="truncate max-w-[260px] text-[var(--km-text-tertiary)]">
                    {detailRecord.originUrl}
                  </span>
                </div>
              )}
            </div>

            {cs.updateAlerts[detailRecord.id] && (
              <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/25 text-[12px] space-y-1.5">
                <div className="font-semibold text-amber-600 dark:text-amber-400">脚本更新提示</div>
                <p className="whitespace-pre-wrap text-[var(--km-text)]">
                  {cs.updateAlerts[detailRecord.id].log}
                </p>
                {cs.updateAlerts[detailRecord.id].updateUrl && (
                  <button
                    onClick={() => void openUrl(cs.updateAlerts[detailRecord.id].updateUrl!)}
                    className="text-[var(--km-accent)] hover:underline font-medium cursor-pointer"
                  >
                    打开更新链接
                  </button>
                )}
              </div>
            )}

            {/* Logs */}
            <div className="flex-1 min-h-[120px] flex flex-col">
              <div className="text-[11.5px] font-semibold text-[var(--km-text-tertiary)] mb-1.5">
                运行日志 (Console)
              </div>
              <div className="flex-1 km-scroll max-h-48 rounded-xl bg-black/80 text-neutral-200 p-3 font-mono text-[11px] space-y-1">
                {(cs.logs[detailRecord.id] ?? []).length === 0 ? (
                  <div className="text-neutral-500">暂无日志输出</div>
                ) : (
                  (cs.logs[detailRecord.id] ?? []).map((entry, idx) => (
                    <div
                      key={idx}
                      className={
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warn'
                            ? 'text-amber-300'
                            : 'text-neutral-200'
                      }
                    >
                      [{entry.level}] {entry.message}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                onClick={async () => {
                  if (!confirm(`确定删除自定义音源「${detailRecord.metadata.name}」吗？`)) return;
                  await cs.remove(detailRecord.id);
                  setDetailId(null);
                  toast('已删除自定义音源', 'info');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-500/12 text-red-500 hover:bg-red-500/20 text-[12.5px] font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>删除音源</span>
              </button>
              <button
                onClick={() => void cs.verify(detailRecord.id)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full accent-capsule text-[12.5px] font-semibold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>重新测试</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
