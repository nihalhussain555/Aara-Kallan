import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export default function ToastNotification({ toast, onDismiss }) {
  if (!toast) return null;

  // Notices are slipped laid on the cloth, so they are cloth-dark with one coloured edge.
  const styles = {
    error: 'bg-burgundy-900/95 border-burgundy-500/65 text-burgundy-100',
    success: 'bg-forest-900/95 border-forest-500/60 text-forest-100',
    warning: 'bg-gold-900/95 border-gold-600/65 text-gold-100',
    info: 'border-gold-600/45 text-ivory-100',
  };

  const iconMap = {
    error: AlertCircle,
    success: CheckCircle2,
    warning: AlertTriangle,
  };
  const Icon = iconMap[toast.type] || Info;

  return (
    <div className="toast-stack fixed inset-x-0 z-[60] mx-auto w-full max-w-sm px-3 sm:inset-x-auto sm:right-5 sm:mx-0 sm:max-w-xs sm:px-0">
      {/* bottom comes from .toast-stack so the notice floats clear of the fixed action bar. */}
      <div
        className={`panel-felt flex items-start gap-3 p-3.5 rounded-lg shadow-lift animate-reveal-pop ${
          styles[toast.type] || styles.info
        }`}
      >
        <Icon className="w-5 h-5 shrink-0 mt-0.5" />
        <p className="text-sm font-medium flex-1">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="text-ivory-300/70 hover:text-ivory-50 cursor-pointer shrink-0"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
