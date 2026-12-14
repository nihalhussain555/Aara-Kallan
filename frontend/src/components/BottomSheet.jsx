import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * A thumb-reachable secondary surface: a slide-up sheet on a phone, a centred card
 * from sm up. Used for the stand-in for the old desktop sidebar — standings, activity,
 * voice, the player's own chit — so the main board stays focused on whose turn it is.
 *
 * Purely presentational. It never reads game state and never emits, so it cannot affect
 * the authoritative room projection.
 */
export default function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  // Cap on tall content so the sheet never covers the whole screen with an unscrollable wall.
  bodyClass = 'max-h-[70dvh]',
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : undefined}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={() => onClose?.()}
        className="absolute inset-0 bg-forest-950/80 cursor-default animate-fx-fade-in"
        tabIndex={-1}
      />
      <div
        className={`sheet-rise relative w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl panel shadow-lift flex flex-col max-h-[88dvh] ${bodyClass}`}
      >
        <div className="flex items-start justify-between gap-3 px-4 xs:px-5 pt-4 pb-3 shrink-0 border-b border-ink/10">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <span className="w-9 h-9 shrink-0 rounded-lg bg-gold-500/16 border border-gold-600/45 grid place-items-center text-gold-700">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {title && (
                <h2 className="font-display text-base xs:text-lg font-bold text-ink leading-tight truncate">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-[11px] xs:text-xs text-ink-muted leading-snug">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close"
            className="w-10 h-10 -mt-1 -mr-1 grid place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/5 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 xs:px-5 py-4">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-ink/10 px-4 xs:px-5 pt-3 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
