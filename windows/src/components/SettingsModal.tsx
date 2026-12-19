import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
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
import { useSettingsStore } from '../stores/settingsStore';
import { AppearanceMode, AudioQuality, AudioSourceID } from '../types/music';

const SOURCE_LABELS: Record<AudioSourceID, string> = {
  pyncmd: 'pyncmd（直连 ID 匹配）',
  kugou: '酷狗音乐',
  kuwo: '酷我音乐',
};

export const SettingsModal: React.FC = () => {
  const { settingsOpen, setSettingsOpen, profile, setLoginOpen, logout, setUpstreamConfigured, toast } =
    useAppStore();
  const s = useSettingsStore();
  const t = getStrings(s.locale);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [updateRes, setUpdateRes] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    if (!settingsOpen || !isTauri()) return;
    backend.storageInfo().then(setStorage).catch(() => {});
  }, [settingsOpen]);

  if (!settingsOpen) return null;

  const moveSource = (idx: number, dir: -1 | 1) => {
    const next = [...s.unblockOrder];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    s.setUnblockOrder(next);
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
          </Section>

          {/* Unblock */}
          <Section title={t.unblockSection}>
            <Row label={t.unblockEnabled}>
              <Toggle
                checked={s.unblockEnabled}
                onChange={(v) => s.update({ unblockEnabled: v })}
              />
            </Row>
            {s.unblockEnabled && (
              <div className="px-3.5 pb-3 pt-1 space-y-1.5">
                <div className="text-[11.5px] text-[var(--km-text-tertiary)] mb-1">
                  音源优先级（从上到下依次尝试）
                </div>
                {s.unblockOrder.map((id, idx) => (
                  <div
                    key={id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--km-card-hover)]"
                  >
                    <span className="text-[12.5px] font-medium">
                      {idx + 1}. {SOURCE_LABELS[id]}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        disabled={idx === 0}
                        onClick={() => moveSource(idx, -1)}
                        className="p-1 rounded hover:bg-[var(--km-card-active)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={idx === s.unblockOrder.length - 1}
                        onClick={() => moveSource(idx, 1)}
                        className="p-1 rounded hover:bg-[var(--km-card-active)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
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
            <Row label="桌面歌词卡拉 OK 逐字高亮">
              <Toggle
                checked={s.desktopLyrics.karaoke}
                onChange={(v) => s.updateDesktopLyrics({ karaoke: v })}
              />
            </Row>
            <Row label={`桌面歌词字号 (${s.desktopLyrics.fontSize}px)`}>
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
            <Row label="Kumone Windows (雲の音) v0.4.2">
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
