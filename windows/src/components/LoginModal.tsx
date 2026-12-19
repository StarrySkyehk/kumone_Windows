import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { RefreshCw, X } from 'lucide-react';
import { backend, isTauri } from '../lib/api';
import { useAppStore } from '../stores/appStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getStrings } from '../lib/i18n';

export const LoginModal: React.FC = () => {
  const { loginOpen, setLoginOpen, refreshAccount, toast } = useAppStore();
  const locale = useSettingsStore((s) => s.locale);
  const t = getStrings(locale);
  const [mode, setMode] = useState<'qr' | 'phone' | 'cookie'>('qr');

  // QR state
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrStatus, setQrStatus] = useState<'loading' | 'waiting' | 'scanned' | 'expired' | 'error'>('loading');
  const [qrMsg, setQrMsg] = useState(t.qrWaiting);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Phone state
  const [phone, setPhone] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [countryCode, setCountryCode] = useState('86');
  const [countdown, setCountdown] = useState(0);

  // Cookie state
  const [cookieText, setCookieText] = useState('');
  const [busy, setBusy] = useState(false);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const startQR = async () => {
    stopPolling();
    setQrStatus('loading');
    setQrDataUrl('');
    setQrMsg(t.loading);
    if (!isTauri()) return;
    try {
      const { unikey, url } = await backend.qrKey();
      const dataUrl = await QRCode.toDataURL(url, { width: 200, margin: 1 });
      setQrDataUrl(dataUrl);
      setQrStatus('waiting');
      setQrMsg(t.qrWaiting);

      pollRef.current = setInterval(async () => {
        try {
          const check = await backend.qrCheck(unikey);
          const code = Number(check?.code);
          if (code === 800) {
            stopPolling();
            setQrStatus('expired');
            setQrMsg(t.qrExpired);
          } else if (code === 802) {
            setQrStatus('scanned');
            setQrMsg(check?.nickname ? `已扫码（${check.nickname}），请在手机上确认` : t.qrScanned);
          } else if (code === 803) {
            stopPolling();
            toast(t.qrSuccess, 'success');
            await refreshAccount();
            setLoginOpen(false);
          }
        } catch {}
      }, 2200);
    } catch (e: any) {
      setQrStatus('error');
      setQrMsg(typeof e === 'string' ? e : e?.message || '获取二维码失败');
    }
  };

  useEffect(() => {
    if (loginOpen && mode === 'qr') {
      void startQR();
    } else {
      stopPolling();
    }
    return () => stopPolling();
  }, [loginOpen, mode]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  if (!loginOpen) return null;

  const handleSendSMS = async () => {
    if (!phone.trim() || countdown > 0) return;
    try {
      await backend.sendSMS(phone.trim(), countryCode.trim() || '86');
      setCountdown(60);
      toast('验证码已发送', 'success');
    } catch (e: any) {
      toast(typeof e === 'string' ? e : e?.message || '发送失败', 'error');
    }
  };

  const handlePhoneLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await backend.loginPhone(phone.trim(), captcha.trim(), countryCode.trim() || '86');
      toast(t.qrSuccess, 'success');
      await refreshAccount();
      setLoginOpen(false);
    } catch (err: any) {
      toast(typeof err === 'string' ? err : err?.message || '登录失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCookieLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await backend.loginCookie(cookieText.trim());
      toast(t.qrSuccess, 'success');
      await refreshAccount();
      setLoginOpen(false);
      setCookieText('');
    } catch (err: any) {
      toast(typeof err === 'string' ? err : err?.message || 'Cookie 验证失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={() => setLoginOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] rounded-3xl glass-panel border border-[var(--km-border-strong)] p-6 animate-pop-in"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[18px] font-bold text-[var(--km-text)]">{t.loginTitle}</h2>
          <button
            onClick={() => setLoginOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--km-card-hover)] text-[var(--km-text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode switch */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--km-card-hover)] mb-5">
          {([
            ['qr', t.loginQR],
            ['phone', t.loginPhone],
            ['cookie', t.loginCookie],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setMode(key)}
              className={`py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
                mode === key
                  ? 'bg-[var(--km-surface-strong)] text-[var(--km-text)] shadow-xs'
                  : 'text-[var(--km-text-secondary)] hover:text-[var(--km-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'qr' && (
          <div className="flex flex-col items-center py-2">
            <div className="relative w-[208px] h-[208px] rounded-2xl bg-white p-2 shadow-md flex items-center justify-center overflow-hidden">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QR Code" className="w-full h-full object-contain" />
              ) : (
                <div className="text-[12.5px] text-neutral-500">{qrMsg}</div>
              )}
              {(qrStatus === 'expired' || qrStatus === 'error') && (
                <button
                  onClick={() => void startQR()}
                  className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-6 h-6" />
                  <span className="text-[12px] font-medium">点击刷新</span>
                </button>
              )}
            </div>
            <p className="mt-4 text-[13px] text-[var(--km-text-secondary)] text-center">{qrMsg}</p>
          </div>
        )}

        {mode === 'phone' && (
          <form onSubmit={handlePhoneLogin} className="space-y-3">
            <div className="flex gap-2">
              <input
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-16 px-2.5 py-2 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none text-[13.5px] text-center"
                placeholder="86"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="手机号"
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[13.5px]"
              />
            </div>
            <div className="flex gap-2">
              <input
                value={captcha}
                onChange={(e) => setCaptcha(e.target.value)}
                placeholder="短信验证码"
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[13.5px]"
              />
              <button
                type="button"
                disabled={countdown > 0 || !phone.trim()}
                onClick={() => void handleSendSMS()}
                className="px-3.5 py-2 rounded-xl bg-[var(--km-card-active)] hover:opacity-85 disabled:opacity-45 text-[12.5px] font-medium cursor-pointer"
              >
                {countdown > 0 ? `${countdown}s` : t.sendCode}
              </button>
            </div>
            <button
              type="submit"
              disabled={busy || !phone.trim() || !captcha.trim()}
              className="w-full h-10 rounded-full accent-capsule font-semibold text-[14px] cursor-pointer mt-2"
            >
              {busy ? t.loading : t.loginBtn}
            </button>
          </form>
        )}

        {mode === 'cookie' && (
          <form onSubmit={handleCookieLogin} className="space-y-3">
            <textarea
              value={cookieText}
              onChange={(e) => setCookieText(e.target.value)}
              rows={4}
              placeholder="粘贴包含 MUSIC_U=...; __csrf=... 的 Cookie 字符串"
              className="w-full px-3 py-2 rounded-xl bg-[var(--km-surface-strong)] border border-[var(--km-border-strong)] outline-none focus:border-[var(--km-accent)] text-[12.5px] resize-none"
            />
            <button
              type="submit"
              disabled={busy || !cookieText.trim()}
              className="w-full h-10 rounded-full accent-capsule font-semibold text-[14px] cursor-pointer"
            >
              {busy ? t.loading : t.loginBtn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
