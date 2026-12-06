import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Centered confirm/cancel dialog used for irreversible game actions.
 * `open` controls visibility; Escape and the backdrop dismiss through onCancel.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'amber',
  busy = false,
  onConfirm,
  onCancel,
  children,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const tones = {
    amber: 'from-amber-400 to-amber-500 text-slate-950',
    cyan: 'from-cyan-400 to-teal-400 text-slate-950',
    rose: 'from-rose-500 to-red-500 text-white',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={() => !busy && onCancel?.()}
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm cursor-default"
      />
      <div className="relative w-full max-w-md rounded-3xl bg-gradient-to-b from-[#0d162c] to-[#070c18] kasavu-border p-5 sm:p-6 space-y-4 animate-reveal-pop">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-white">{title}</h2>
          <button
            type="button"
            onClick={() => !busy && onCancel?.()}
            className="text-white/50 hover:text-white cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {description && <p className="text-sm text-slate-300">{description}</p>}

        {children}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 text-sm font-bold transition cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`flex-1 py-2.5 rounded-xl bg-gradient-to-r text-sm font-extrabold flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-50 ${
              tones[tone] || tones.amber
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
