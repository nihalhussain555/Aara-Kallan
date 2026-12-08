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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:px-4">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={() => !busy && onCancel?.()}
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm cursor-default"
      />
      {/* Bottom sheet on phones (thumb-reachable), centred card from sm up. */}
      <div className="relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-gradient-to-b from-[#0d162c] to-[#070c18] kasavu-border pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] px-5 sm:p-6 space-y-4 animate-sheet-up max-h-[86dvh] overflow-y-auto overscroll-contain">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-white">{title}</h2>
          <button
            type="button"
            onClick={() => !busy && onCancel?.()}
            className="w-10 h-10 -mt-1 -mr-1 grid place-items-center rounded-xl text-white/50 hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {description && <p className="text-sm text-slate-300 leading-relaxed">{description}</p>}

        {children}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="flex-1 min-h-[48px] py-3 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 text-[15px] font-bold transition cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`flex-1 min-h-[48px] py-3 rounded-xl bg-gradient-to-r text-[15px] font-extrabold flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-50 ${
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
