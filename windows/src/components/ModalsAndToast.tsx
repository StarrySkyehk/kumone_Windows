import React from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { useAppStore } from '../stores/appStore';

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useAppStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[90] flex flex-col items-center gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          onClick={() => dismissToast(toast.id)}
          className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-full glass-panel border border-[var(--km-border-strong)] text-[13px] font-medium text-[var(--km-text)] animate-pop-in cursor-pointer"
        >
          {toast.kind === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />}
          {toast.kind === 'error' && <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />}
          {toast.kind === 'info' && <Info className="w-4 h-4 text-[var(--km-accent)] flex-shrink-0" />}
          <span>{toast.message}</span>
        </button>
      ))}
    </div>
  );
};
