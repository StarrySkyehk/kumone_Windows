import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  Download,
  FolderOpen,
  LogOut,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { backend, isTauri, StorageInfo, UpdateCheckResult } from '../lib/api';
import { formatBytes } from '../lib/format';
import { getStrings } from '../lib/i18n';
import { useAppStore } from '../stores/appStore';
import { useDownloadStore } from '../stores/downloadStore';
import { useSettingsStore } from '../stores/settingsStore';
import { AppearanceMode, AudioQuality } from '../types/music';
import { CustomSourcesSection } from './CustomSourcesSection';

export const SettingsModal: React.FC = () => {
  const { settingsOpen, setSettingsOpen, profile, setLoginOpen, logout, setUpstreamConfigured, toast } =
    useAppStore();
  const { downloadDir, refreshDownloadDir, openDownloadFolder } = useDownloadStore();
  const s = useSettingsStore();
  const t = getStrings(s.locale);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [updateRes, setUpdateRes] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [dirDraft, setDirDraft] = useState('');
  const [pickingDir, setPickingDir] = useState(false);

  useEffect(() => {
    if (!settingsOpen || !isTauri()) return;
    backend.storageInfo().then(setStorage).catch(() => {});
    void refreshDownloadDir().then((dir) => {
      setDirDraft(s.customDownloadDir || dir || '');
    });
  }, [settingsOpen, s.customDownloadDir]);

  if (!settingsOpen) return null;

  const handlePickDownloadDir = async () => {
    if (!isTauri()) return;
    setPickingDir(true);
    try {
      const selected = await backend.pickDownloadDir(s.customDownloadDir || downloadDir || null);
      if (selected) {
        const validated = await backend.validateDownloadDir(selected);
        s.update({ customDownloadDir: validated });
        setDirDraft(validated);
        await refreshDownloadDir();
        toast('已更新下载目录', 'success');
      }
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '选择目录失败', 'error');
    } finally {
      setPickingDir(false);
    }
  };

  const handleSaveDownloadDir = async () => {
    const trimmed = dirDraft.trim();
    if (!trimmed) {
      await handleResetDownloadDir();
      return;
    }
    try {
      const validated = await backend.validateDownloadDir(trimmed);
      s.update({ customDownloadDir: validated });
      setDirDraft(validated);
      await refreshDownloadDir();
      toast('已保存下载目录', 'success');
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '无法使用该目录', 'error');
    }
  };

  const handleResetDownloadDir = async () => {
    s.update({ customDownloadDir: '' });
    const def = await refreshDownloadDir();
    setDirDraft(def || '');
    toast('已恢复默认下载目录', 'info');
  };

  const handleClearCache = async () => {
    if (!isTauri()) return;
    try {
      const freed = await backend.clearCache();
      toast(`已清理缓存 ${formatBytes(freed)}`, 'success');
      setStorage(await backend.storageInfo());
    } catch (e: any) {
      toast(e?.message || '清理失败', 'error');
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await backend.checkUpdates();
      setUpdateRes(res);
      if (!res.has_update) {
        toast(`已是最新版本 v${res.current_version}`, 'success');
      }
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '检查更新失败', 'error');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-sm flex items-center justify-center p-5 animate-fade-in"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[600px] h-[82vh] rounded-3xl glass-panel border border-[var(--km-border-strong)] flex flex-col overflow-hidden animate-pop-in"
      >
        {/* Header */}
        <div className="h-14 px-6 border-b border-[var(--km-border)] flex items-center justify-between flex-shrink-0">
          <h2 className="text-[17px] font-bold text-[var(--km-text)]">{t.settingsTitle}</h2>
          <button
            onClick={() => setSettingsOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--km-card-hover)] text-[var(--km-text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable form sections */}
        <div className="flex-1 km-scroll p-6 space-y-6 text-[13.5px]">
          {/* Account */}
          <Section title={t.accountSection}>
            {profile ? (
              <div className="flex items-center justify-between p-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  {profile.avatarUrl && (
                    <img src={profile.avatarUrl} alt="" className="w-11 h-11 rounded-full object-cover" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--km-text)] truncate">{profile.nickname}</div>
                    <div className="text-[12px] text-[var(--km-accent)]">
                      {profile.vipType >= 11 ? '黑胶 VIP' : '普通用户'}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => void logout()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/12 text-red-500 hover:bg-red-500/20 text-[12.5px] font-medium cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.signOut}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3.5">
                <span className="text-[var(--km-text-secondary)]">尚未登录账号</span>
                <button
                  onClick={() => {
                    setSettingsOpen(false);
                    setLoginOpen(true);
                  }}
                  className="px-4 py-1.5 rounded-full accent-capsule text-[12.5px] font-semibold cursor-pointer"
                >
                  {t.signIn}
                </button>
              </div>
            )}
          </Section>

          {/* Playback & Quality */}
          <Section title={t.playbackSection}>
            <Row label={t.audioQuality}>
              <select
                value={s.audioQuality}
                onChange={(e) => s.setAudioQuality(e.target.value as AudioQuality)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] text-[12.5px] outline-none"
              >
                <option value="standard">标准 (128k)</option>
                <option value="higher">较高 (192k)</option>
                <option value="exhigh">极高 (320k)</option>
                <option value="lossless">无损 (FLAC)</option>
                <option value="hires">Hi-Res</option>
                <option value="sky">沉浸环绕声</option>
              </select>
            </Row>
            <Row label={t.scrobble}>
              <Toggle
                checked={s.scrobbleEnabled}
                onChange={(v) => s.update({ scrobbleEnabled: v })}
              />
            </Row>
            <Row label={t.closeToTray}>
              <Toggle
                checked={s.closeToTray}
                onChange={(v) => s.update({ closeToTray: v })}
              />
            </Row>
            <Row label="显示热搜榜">
              <Toggle
                checked={s.showHotSearch}
                onChange={(v) => s.update({ showHotSearch: v })}
              />
            </Row>
            <Row label={t.autoNextRetryCount}>
              <StepperNumber
                value={s.autoNextRetryCount}
                min={0}
                max={10}
                unit={s.locale === 'en' ? 'times' : '次'}
                onChange={(v) => s.update({ autoNextRetryCount: v })}
              />
            </Row>
            <Row label={t.autoNextRetryTimeoutSec}>
              <StepperNumber
                value={s.autoNextRetryTimeoutSec}
                min={2}
                max={30}
                unit={s.locale === 'en' ? 's' : '秒'}
                onChange={(v) => s.update({ autoNextRetryTimeoutSec: v })}
              />
            </Row>
            <div className="px-3.5 py-2 text-[11.5px] text-[var(--km-text-tertiary)] leading-relaxed">
              {s.locale === 'en'
                ? s.autoNextRetryCount > 0
                  ? `When auto-advancing to the next track, retry up to ${s.autoNextRetryCount} time(s) if playback fails or stalls past ${s.autoNextRetryTimeoutSec}s.`
                  : 'Auto-next reload retries are disabled.'
                : s.autoNextRetryCount > 0
                  ? `一首歌播完自动切换下一首时，若播放失败或超过 ${s.autoNextRetryTimeoutSec} 秒仍未开始播放，将自动重载（最多 ${s.autoNextRetryCount} 次）。`
                  : '已关闭自动切歌失败重载。'}
            </div>
          </Section>

          {/* Unblock */}
          <Section title={t.unblockSection}>
            <Row label={t.unblockEnabled}>
              <Toggle
                checked={s.unblockEnabled}
                onChange={(v) => s.update({ unblockEnabled: v })}
              />
            </Row>
            {s.unblockEnabled && <CustomSourcesSection />}
          </Section>

          {/* Lyrics & Desktop Lyrics */}
          <Section title={t.lyricsSection}>
            <Row label="显示歌词翻译">
              <Toggle
                checked={s.showTranslation}
                onChange={(v) => s.update({ showTranslation: v })}
              />
            </Row>
            <Row label="显示罗马音（日语）">
              <Toggle
                checked={s.showRomaji}
                onChange={(v) => s.update({ showRomaji: v })}
              />
            </Row>
            <Row label="启用桌面悬浮歌词">
              <Toggle
                checked={s.desktopLyrics.visible}
                onChange={(v) => s.updateDesktopLyrics({ visible: v })}
              />
            </Row>
            <Row label="锁定桌面歌词（鼠标穿透）">
              <Toggle
                checked={s.desktopLyrics.locked}
                onChange={(v) => s.updateDesktopLyrics({ locked: v })}
              />
            </Row>
            <Row label="桌面歌词双行显示">
              <Toggle
                checked={s.desktopLyrics.twoLine}
                onChange={(v) => s.updateDesktopLyrics({ twoLine: v })}
              />
            </Row>
            <Row label="桌面歌词翻译显示在第一行">
              <Toggle
                checked={s.desktopLyrics.translationFirst}
                onChange={(v) => s.updateDesktopLyrics({ translationFirst: v })}
              />
            </Row>
            <Row label="桌面歌词卡拉 OK 逐字高亮">
              <Toggle
                checked={s.desktopLyrics.karaoke}
                onChange={(v) => s.updateDesktopLyrics({ karaoke: v })}
              />
            </Row>
            <Row label="桌面歌词半透明衬底">
              <Toggle
                checked={s.desktopLyrics.showBackground}
                onChange={(v) => s.updateDesktopLyrics({ showBackground: v })}
              />
            </Row>
            {s.desktopLyrics.showBackground && (
              <Row label={`衬底背景颜色深度 (${Math.round(s.desktopLyrics.backgroundOpacity * 100)}%)`}>
                <input
                  type="range"
                  min={5}
                  max={95}
                  step={1}
                  value={Math.round(s.desktopLyrics.backgroundOpacity * 100)}
                  onChange={(e) =>
                    s.updateDesktopLyrics({ backgroundOpacity: Number(e.target.value) / 100 })
                  }
                  className="km-range w-32"
                  style={{ background: 'var(--km-border-strong)', height: '4px', borderRadius: '999px' }}
                />
              </Row>
            )}
            <Row label="桌面歌词文字描边">
              <Toggle
                checked={s.desktopLyrics.textStroke}
                onChange={(v) => s.updateDesktopLyrics({ textStroke: v })}
              />
            </Row>
            <Row label="桌面歌词位置">
              <button
                onClick={async () => {
                  if (!isTauri()) return;
                  try {
                    await backend.centerDesktopLyrics();
                    toast('已将桌面歌词置中到屏幕底部', 'success');
                  } catch (e: any) {
                    toast(typeof e === 'string' ? e : e?.message || '置中失败', 'error');
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-card-active)] hover:opacity-85 text-[12px] font-medium cursor-pointer"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>一键置中屏幕底部</span>
              </button>
            </Row>
            <Row label={`桌面歌词主行字号 (${s.desktopLyrics.fontSize}px)`}>
              <input
                type="range"
                min={18}
                max={48}
                value={s.desktopLyrics.fontSize}
                onChange={(e) => s.updateDesktopLyrics({ fontSize: Number(e.target.value) })}
                className="km-range w-32"
                style={{ background: 'var(--km-border-strong)', height: '4px', borderRadius: '999px' }}
              />
            </Row>
            <Row label={`桌面歌词副行字号（翻译/下一句） (${s.desktopLyrics.subFontSize}px)`}>
              <input
                type="range"
                min={10}
                max={36}
                value={s.desktopLyrics.subFontSize}
                onChange={(e) => s.updateDesktopLyrics({ subFontSize: Number(e.target.value) })}
                className="km-range w-32"
                style={{ background: 'var(--km-border-strong)', height: '4px', borderRadius: '999px' }}
              />
            </Row>
            <Row label="桌面歌词颜色">
              <div className="flex items-center gap-2">
                {['#FFFFFF', '#FDE047', '#FB7185', '#7DD3FC', '#86EFAC'].map((c) => (
                  <button
                    key={c}
                    onClick={() => s.updateDesktopLyrics({ color: c })}
                    className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                      s.desktopLyrics.color === c ? 'border-[var(--km-accent)] scale-110' : 'border-white/30'
                    }`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </Row>
          </Section>

          {/* Appearance & Language */}
          <Section title={t.appearanceSection}>
            <Row label={t.appearance}>
              <select
                value={s.appearance}
                onChange={(e) => s.setAppearance(e.target.value as AppearanceMode)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] text-[12.5px] outline-none"
              >
                <option value="system">{t.themeSystem}</option>
                <option value="light">{t.themeLight}</option>
                <option value="dark">{t.themeDark}</option>
              </select>
            </Row>
            <Row label={t.language}>
              <select
                value={s.locale}
                onChange={(e) => s.setLocale(e.target.value as 'zh-CN' | 'en')}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] text-[12.5px] outline-none"
              >
                <option value="zh-CN">简体中文</option>
                <option value="en">English</option>
              </select>
            </Row>
          </Section>

          {/* Shortcuts */}
          <Section title={t.shortcutsSection}>
            <div className="p-3.5 grid grid-cols-2 gap-2 text-[12px] text-[var(--km-text-secondary)]">
              <ShortcutItem keys="Space" desc="播放 / 暂停" />
              <ShortcutItem keys="Ctrl + ← / →" desc="上一首 / 下一首" />
              <ShortcutItem keys="Ctrl + ↑ / ↓" desc="音量调节" />
              <ShortcutItem keys="Ctrl + K" desc="聚焦搜索栏" />
              <ShortcutItem keys="Ctrl + L" desc="开关桌面歌词" />
              <ShortcutItem keys="Esc" desc="关闭沉浸播放页" />
            </div>
          </Section>

          {/* Storage */}
          <Section title={t.storageSection}>
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-[var(--km-text)]">音乐下载目录</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void handlePickDownloadDir()}
                    disabled={pickingDir}
                    className="px-2.5 py-1 rounded-full bg-[var(--km-card-active)] hover:opacity-85 disabled:opacity-50 text-[11.5px] font-medium cursor-pointer"
                  >
                    {pickingDir ? '选择中…' : '选择文件夹'}
                  </button>
                  {s.customDownloadDir && (
                    <button
                      onClick={() => void handleResetDownloadDir()}
                      className="px-2.5 py-1 rounded-full bg-[var(--km-card-hover)] hover:bg-[var(--km-card-active)] text-[11.5px] text-[var(--km-text-secondary)] cursor-pointer"
                    >
                      恢复默认
                    </button>
                  )}
                  <button
                    onClick={() => void openDownloadFolder(null)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--km-card-active)] hover:opacity-85 text-[11.5px] font-medium cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>打开</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={dirDraft}
                  onChange={(e) => setDirDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveDownloadDir();
                  }}
                  placeholder={downloadDir ?? '例如 D:\\Music\\Kumone'}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[var(--km-card-hover)] border border-[var(--km-border-strong)] text-[12px] text-[var(--km-text)] outline-none focus:border-[var(--km-accent)]"
                />
                <button
                  onClick={() => void handleSaveDownloadDir()}
                  className="px-3 py-1.5 rounded-lg accent-capsule text-[12px] font-semibold cursor-pointer flex-shrink-0"
                >
                  保存
                </button>
              </div>
              <div className="text-[11px] text-[var(--km-text-tertiary)] truncate">
                当前生效：{downloadDir ?? '默认音乐目录/Kumone'}
              </div>
            </div>
            <Row label={`应用数据目录占用：${storage ? formatBytes(storage.total_bytes) : '—'}`}>
              <button
                onClick={() => void handleClearCache()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-card-active)] hover:opacity-85 text-[12px] font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearCache}</span>
              </button>
            </Row>
          </Section>

          {/* About */}
          <Section title={t.aboutSection}>
            <Row label="Kumone Windows (雲の音) v0.4.2.7">
              <button
                onClick={() => void handleCheckUpdate()}
                disabled={checkingUpdate}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--km-card-active)] hover:opacity-85 text-[12px] font-medium cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>{t.checkUpdate}</span>
              </button>
            </Row>
            {updateRes && (
              <div className="px-3.5 pb-3 text-[12px]">
                {updateRes.has_update ? (
                  <div className="p-3 rounded-xl bg-[var(--km-accent-soft)] flex items-center justify-between">
                    <span>发现新版本 v{updateRes.latest_version}</span>
                    <button
                      onClick={() => void openUrl(updateRes.release_url)}
                      className="flex items-center gap-1 text-[var(--km-accent)] font-semibold hover:underline cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>前往下载</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>当前已是最新版本</span>
                  </div>
                )}
              </div>
            )}
            <Row label="重置首次启动连接配置（会退出当前登录）">
              <button
                onClick={async () => {
                  if (isTauri()) await backend.upstreamReset().catch(() => {});
                  setUpstreamConfigured(false);
                  setSettingsOpen(false);
                }}
                className="px-3 py-1.5 rounded-full bg-red-500/12 text-red-500 hover:bg-red-500/20 text-[12px] font-medium cursor-pointer"
              >
                {t.resetUpstream}
              </button>
            </Row>
          </Section>
        </div>
      </div>
    </div>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div>
    <div className="text-[11.5px] font-semibold text-[var(--km-text-tertiary)] px-1 mb-2 uppercase tracking-wider">
      {title}
    </div>
    <div className="rounded-2xl bg-[var(--km-surface-strong)] border border-[var(--km-border)] divide-y divide-[var(--km-border)] overflow-hidden">
      {children}
    </div>
  </div>
);

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
    <span className="text-[13px] text-[var(--km-text)]">{label}</span>
    <div className="flex-shrink-0">{children}</div>
  </div>
);

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    onClick={() => onChange(!checked)}
    className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
      checked ? 'bg-[var(--km-accent)]' : 'bg-[var(--km-border-strong)]'
    }`}
  >
    <div
      className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
        checked ? 'translate-x-4' : 'translate-x-0'
      }`}
    />
  </button>
);

const ShortcutItem: React.FC<{ keys: string; desc: string }> = ({ keys, desc }) => (
  <div className="flex items-center justify-between gap-2">
    <span>{desc}</span>
    <kbd className="px-1.5 py-0.5 rounded bg-[var(--km-card-active)] text-[10.5px] font-mono text-[var(--km-text)]">
      {keys}
    </kbd>
  </div>
);

const StepperNumber: React.FC<{
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
}> = ({ value, min, max, unit, onChange }) => {
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)));
  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-lg bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] overflow-hidden">
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1))}
          disabled={value <= min}
          aria-label="decrease"
          className="w-7 h-7 flex items-center justify-center text-[14px] text-[var(--km-text)] hover:bg-[var(--km-card-hover)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          -
        </button>
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(clamp(parsed));
          }}
          className="w-11 h-7 text-center text-[12.5px] font-medium bg-transparent text-[var(--km-text)] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button
          type="button"
          onClick={() => onChange(clamp(value + 1))}
          disabled={value >= max}
          aria-label="increase"
          className="w-7 h-7 flex items-center justify-center text-[14px] text-[var(--km-text)] hover:bg-[var(--km-card-hover)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          +
        </button>
      </div>
      <span className="text-[12px] text-[var(--km-text-secondary)] min-w-[1.5rem]">{unit}</span>
    </div>
  );
};
