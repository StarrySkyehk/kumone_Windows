import React from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../lib/audioEngine';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';

function formatFreq(f: number): string {
  return f >= 1000 ? `${f / 1000}k` : String(f);
}

export const EqualizerPanel: React.FC = () => {
  const { eqOpen, setEqOpen } = useAppStore();
  const { eq, locale, updateEq, applyEqPreset } = useSettingsStore();
  const t = getStrings(locale);

  if (!eqOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={() => setEqOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl glass-panel border border-[var(--km-border-strong)] p-6 animate-pop-in"
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-[var(--km-accent)]" />
            <h2 className="text-[17px] font-bold text-[var(--km-text)]">{t.equalizer}</h2>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-[12.5px] text-[var(--km-text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={eq.enabled}
                onChange={(e) => updateEq({ enabled: e.target.checked })}
                className="accent-[#EC4949]"
              />
              <span>启用音效</span>
            </label>
            <button
              onClick={() => applyEqPreset('flat')}
              className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] cursor-pointer"
              title="重置为平坦"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => setEqOpen(false)}
              className="p-1.5 rounded-lg text-[var(--km-text-secondary)] hover:bg-[var(--km-card-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-1.5 mb-6">
          {Object.entries(EQ_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              onClick={() => applyEqPreset(key)}
              className={`px-3 py-1 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                eq.preset === key
                  ? 'accent-capsule'
                  : 'bg-[var(--km-card-hover)] text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
              }`}
            >
              {locale === 'en' ? preset.labelEn : preset.label}
            </button>
          ))}
        </div>

        {/* Preamp */}
        <div className="mb-5 flex items-center gap-3">
          <span className="text-[12px] font-medium text-[var(--km-text-secondary)] w-16">
            前级增益
          </span>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={eq.preamp}
            onChange={(e) => updateEq({ preamp: Number(e.target.value), preset: 'custom' })}
            className="km-range flex-1"
            style={{
              background: 'var(--km-border-strong)',
              height: '4px',
              borderRadius: '999px',
            }}
          />
          <span className="text-[12px] tabular-nums w-12 text-right text-[var(--km-text)]">
            {eq.preamp > 0 ? `+${eq.preamp}` : eq.preamp} dB
          </span>
        </div>

        {/* 10-band sliders */}
        <div className="grid grid-cols-10 gap-2 pt-2 pb-1">
          {EQ_FREQUENCIES.map((freq, idx) => {
            const val = eq.gains[idx] ?? 0;
            return (
              <div key={freq} className="flex flex-col items-center gap-2">
                <span className="text-[10px] tabular-nums text-[var(--km-text-tertiary)]">
                  {val > 0 ? `+${val}` : val}
                </span>
                <div className="h-32 flex items-center justify-center">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    onChange={(e) => {
                      const next = [...eq.gains];
                      next[idx] = Number(e.target.value);
                      updateEq({ gains: next, preset: 'custom' });
                    }}
                    className="km-range w-28 -rotate-90"
                    style={{
                      background: `linear-gradient(to right, var(--km-accent) ${((val + 12) / 24) * 100}%, var(--km-border-strong) ${((val + 12) / 24) * 100}%)`,
                      height: '4px',
                      borderRadius: '999px',
                    }}
                  />
                </div>
                <span className="text-[10.5px] font-medium text-[var(--km-text-secondary)]">
                  {formatFreq(freq)}
                </span>
              </div>
            );
          })}
        </div>

        <p className="mt-4 text-[11px] text-[var(--km-text-tertiary)]">
          注：部分第三方 CDN 未开放 CORS 响应头，为保证声音稳定播放，Web Audio 均衡器仅在兼容音频流下生效。
        </p>
      </div>
    </div>
  );
};
