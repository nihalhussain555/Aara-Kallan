import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export default function ToastNotification({ toast, onDismiss }) {
  if (!toast) return null;

  const styles = {
    error: 'bg-rose-950/95 border-rose-500/50 text-rose-100',
    success: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100',
    warning: 'bg-amber-950/95 border-amber-400/60 text-amber-100',
    info: 'bg-slate-900/95 border-amber-400/50 text-amber-100',
  };

  const iconMap = {
    error: AlertCircle,
    success: CheckCircle2,
    warning: AlertTriangle,
  };
  const Icon = iconMap[toast.type] || Info;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[60] mx-auto w-full max-w-sm px-3 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:px-0 sm:pb-0">
      <div
        className={`flex items-start gap-3 p-3.5 rounded-xl border shadow-2xl backdrop-blur-md animate-reveal-pop ${
          styles[toast.type] || styles.info
        }`}
      >
        <Icon className="w-5 h-5 shrink-0 mt-0.5" />
        <p className="text-sm font-medium flex-1">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="text-white/60 hover:text-white cursor-pointer"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
