import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

export default function GuidedTour({ tour, index, onNext, onPrevious, onSkip, onFinish }) {
  const [rect, setRect] = useState(null);
  const [cardSide, setCardSide] = useState('bottom');
  const step = tour.steps[index];

  useEffect(() => {
    const update = () => {
      const node = step?.target ? [...document.querySelectorAll(step.target)].find((item) => item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().height > 0) : null;
      if (!node) { setRect(null); return; }
      node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      if (!node.dataset.tourRaised) {
        node.dataset.tourRaised = 'true';
        node.dataset.tourPosition = node.style.position;
        node.dataset.tourZ = node.style.zIndex;
        node.style.position = 'relative';
        node.style.zIndex = '67';
      }
      const box = node.getBoundingClientRect();
      setRect({ top: box.top, left: box.left, width: box.width, height: box.height });
      setCardSide(box.top > window.innerHeight * 0.55 ? 'top' : 'bottom');
    };
    update();
    const timer = window.setTimeout(update, 220);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      clearTimeout(timer); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true);
      document.querySelectorAll('[data-tour-raised="true"]').forEach((node) => {
        node.style.position = node.dataset.tourPosition || '';
        node.style.zIndex = node.dataset.tourZ || '';
        delete node.dataset.tourRaised; delete node.dataset.tourPosition; delete node.dataset.tourZ;
      });
    };
  }, [step]);

  if (!step) return null;
  return createPortal((
    <div className="guided-tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="guided-tour__shade" />
      {rect && <div className="guided-tour__spotlight" style={{ top: rect.top - 5, left: rect.left - 5, width: rect.width + 10, height: rect.height + 10 }} />}
      <section className={`guided-tour__card guided-tour__card--${cardSide}`}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-gold-700">{tour.label}</span>
          {!tour.version && <button type="button" onClick={onSkip} className="text-xs font-semibold text-ink-muted hover:text-ink">Skip <X className="inline w-3.5 h-3.5" /></button>}
        </div>
        <div className="h-1.5 rounded-full bg-ink/10 mb-4" aria-label={`Step ${index + 1} of ${tour.steps.length}`}>
          <div className="h-full rounded-full bg-gold-600 transition-all" style={{ width: `${((index + 1) / tour.steps.length) * 100}%` }} />
        </div>
        <p className="text-xs font-bold text-ink-muted">{index + 1} / {tour.steps.length}</p>
        <h2 id="tour-title" className="font-display text-xl font-bold text-ink mt-1">{step.title}</h2>
        <p className="text-sm leading-relaxed text-ink-soft mt-2">{step.body}</p>
        {step.example && <div className="mt-3 rounded-lg border border-gold-600/25 bg-gold-500/10 p-3 text-sm text-ink"><span className="mr-2" aria-hidden="true">{step.icon || '🃏'}</span>{step.example}</div>}
        <div className="flex items-center justify-between gap-3 mt-5">
          <button type="button" onClick={onPrevious} disabled={index === 0} className="btn-paper inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg text-sm disabled:opacity-40"><ArrowLeft className="w-4 h-4" /> Previous</button>
          <button type="button" onClick={index === tour.steps.length - 1 ? onFinish : onNext} className="btn-gold inline-flex items-center gap-1.5 min-h-11 px-4 rounded-lg text-sm">{index === tour.steps.length - 1 ? (tour.doneLabel || 'Got It') : 'Next'}<ArrowRight className="w-4 h-4" /></button>
        </div>
      </section>
    </div>
  ), document.body);
}
