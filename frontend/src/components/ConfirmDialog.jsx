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

  // Destructive confirmations are the only place burgundy paints a button.
  const confirmTone = tone === 'rose' ? 'btn-danger' : 'btn-gold';

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:px-4">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={() => !busy && onCancel?.()}
        className="absolute inset-0 bg-forest-950/80 cursor-default"
      />
      {/* Bottom sheet on phones (thumb-reachable), centred card from sm up. */}
      <div className="panel relative w-full sm:max-w-md rounded-t-2xl sm:rounded-xl shadow-lift pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] px-5 sm:p-6 space-y-4 animate-sheet-up max-h-[86dvh] overflow-y-auto overscroll-contain">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
          <button
            type="button"
            onClick={() => !busy && onCancel?.()}
            className="w-10 h-10 -mt-1 -mr-1 grid place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/5 cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {description && <p className="text-sm text-ink-soft leading-relaxed">{description}</p>}

        {children}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="btn-action btn-paper flex-1"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`btn-action ${confirmTone} flex-1`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
