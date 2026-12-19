import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { backend, isTauri, UpstreamQuestionsPayload } from '../lib/api';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';

export const UpstreamGate: React.FC = () => {
  const { setUpstreamConfigured, toast } = useAppStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [questions, setQuestions] = useState<UpstreamQuestionsPayload | null>(null);
  const [apiAns, setApiAns] = useState('');
  const [cdnAns, setCdnAns] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadQuestions = async () => {
    setError('');
    setApiAns('');
    setCdnAns('');
    if (!isTauri()) return;
    try {
      const q = await backend.upstreamQuestions();
      setQuestions(q);
    } catch (e: any) {
      setError(e?.message || '加载失败');
    }
  };

  useEffect(() => {
    void loadQuestions();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const api = Number(apiAns.trim());
    const cdn = Number(cdnAns.trim());
    if (!Number.isInteger(api) || !Number.isInteger(cdn)) {
      setError('请输入有效的整数答案');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await backend.upstreamConfigure(api, cdn);
      toast('配置已保存', 'success');
      setUpstreamConfigured(true);
    } catch (err: any) {
      setError(typeof err === 'string' ? err : err?.message || '验证失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] app-shell flex items-center justify-center p-6">
      <div className="w-full max-w-[440px] rounded-3xl glass-panel border border-[var(--km-border-strong)] p-8 animate-pop-in">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/icon.png"
            alt="Kumone"
            className="w-16 h-16 rounded-2xl shadow-lg mb-4"
          />
          <h1 className="text-[22px] font-bold tracking-tight text-[var(--km-text)]">
            {t.setupTitle}
          </h1>
          <p className="text-[13px] text-[var(--km-text-secondary)] mt-1.5 leading-relaxed">
            {t.setupSubtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-4 rounded-2xl bg-[var(--km-card-hover)] border border-[var(--km-border)]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-[var(--km-text-secondary)]">
                {t.setupApiLabel}
              </span>
              <span className="text-[15px] font-bold tabular-nums text-[var(--km-text)]">
                {questions?.api_prompt ?? '…'}
              </span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={apiAns}
              onChange={(e) => setApiAns(e.target.value)}
              placeholder="输入答案"
              className="w-full px-3 py-2 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[14px] text-[var(--km-text)]"
            />
          </div>

          <div className="p-4 rounded-2xl bg-[var(--km-card-hover)] border border-[var(--km-border)]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-[var(--km-text-secondary)]">
                {t.setupCdnLabel}
              </span>
              <span className="text-[15px] font-bold tabular-nums text-[var(--km-text)]">
                {questions?.cdn_prompt ?? '…'}
              </span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={cdnAns}
              onChange={(e) => setCdnAns(e.target.value)}
              placeholder="输入答案"
              className="w-full px-3 py-2 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[14px] text-[var(--km-text)]"
            />
          </div>

          {error && (
            <div className="text-[12.5px] text-red-500 text-center font-medium">{error}</div>
          )}

          <button
            type="submit"
            disabled={busy || !apiAns.trim() || !cdnAns.trim()}
            className="w-full h-11 rounded-full accent-capsule font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{busy ? t.loading : t.setupSubmit}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadQuestions()}
            className="w-full py-2 text-[12.5px] text-[var(--km-text-secondary)] hover:text-[var(--km-text)] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.setupRefresh}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
