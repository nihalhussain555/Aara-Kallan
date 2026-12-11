import React from 'react';
import { BookOpen, RotateCcw, Sparkles, X } from 'lucide-react';

export default function HelpCenter({ open, onClose, onRestart, updates, onOpenUpdate }) {
  if (!open) return null;
  return <div className="fixed inset-0 z-[70] bg-forest-950/75 flex items-end sm:items-center justify-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <section className="panel w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]" role="dialog" aria-modal="true" aria-labelledby="help-title">
      <div className="flex items-center justify-between"><h2 id="help-title" className="font-display text-xl font-bold text-ink">Help & updates</h2><button onClick={onClose} className="w-11 h-11 grid place-items-center rounded-lg hover:bg-ink/5" aria-label="Close help"><X /></button></div>
      <button onClick={onRestart} className="w-full mt-4 p-3.5 rounded-xl border border-gold-600/35 bg-gold-500/10 text-left flex items-center gap-3"><RotateCcw className="w-5 h-5 text-gold-700"/><span><strong className="block text-ink">Replay the game tutorial</strong><small className="text-ink-soft">See how rooms, roles and scoring work.</small></span></button>
      <h3 className="kicker mt-6 mb-2 flex items-center gap-2"><Sparkles className="w-4 h-4"/> Previous updates</h3>
      <div className="space-y-2">{updates.map((update) => <button key={update.version} onClick={() => onOpenUpdate(update)} className="w-full panel-inset p-3 text-left flex items-center gap-3 hover:border-gold-600/40"><BookOpen className="w-4 h-4 text-gold-700 shrink-0"/><span><strong className="block text-sm text-ink">{update.title}</strong><small className="text-ink-muted">{update.date}</small></span></button>)}</div>
    </section>
  </div>;
}
