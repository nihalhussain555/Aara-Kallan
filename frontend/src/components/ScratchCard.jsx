import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundFx } from '../utils/sound';
import { RoleCardFace } from './RoleCard';

// Coverage is tracked on a coarse grid instead of reading pixels back: it costs
// nothing per stroke and stays smooth on a phone.
const GRID_COLS = 16;
const GRID_ROWS = 24;
/** Fraction of the card width a single scratch removes. */
const BRUSH_RATIO = 0.08;
/** Milliseconds between scratch rasp sounds while a stroke is moving. */
const SOUND_EVERY_MS = 70;

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** The sealed foil face: silver leaf, gold kasavu bands and the mystery emblem. */
function paintCoating(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);

  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#7f8ba3');
  base.addColorStop(0.22, '#e8eef7');
  base.addColorStop(0.45, '#a3b0c6');
  base.addColorStop(0.68, '#dde5f0');
  base.addColorStop(0.88, '#8c98ae');
  base.addColorStop(1, '#c7d1e0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 7);
  const band = ctx.createLinearGradient(-w, 0, w, 0);
  band.addColorStop(0, 'rgba(245,197,66,0)');
  band.addColorStop(0.5, 'rgba(245,197,66,0.45)');
  band.addColorStop(1, 'rgba(245,197,66,0)');
  ctx.fillStyle = band;
  for (let i = -2; i <= 2; i += 1) ctx.fillRect(-w, (i * h) / 5 - 5, w * 2, 10);
  ctx.restore();

  for (let i = 0; i < 700; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.18})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(15,23,42,0.32)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  roundRectPath(ctx, 9, 9, w - 18, h - 18, 14);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10,16,32,0.68)';
  ctx.font = `700 ${Math.round(w * 0.28)}px Georgia, "Times New Roman", serif`;
  ctx.fillText('?', w / 2, h * 0.42);
  ctx.font = `700 ${Math.max(10, Math.round(w * 0.062))}px system-ui, sans-serif`;
  ctx.fillText('ആരാ കള്ളൻ?', w / 2, h * 0.62);
  ctx.font = `700 ${Math.max(9, Math.round(w * 0.052))}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(10,16,32,0.5)';
  ctx.fillText('SCRATCH TO OPEN', w / 2, h * 0.72);
  ctx.restore();
}

/**
 * What lies under the foil before the threshold: a blank chit back, never the role.
 * The real artwork is only mounted once the card opens, so the secret is not sitting
 * in the DOM for anyone who inspects it or screenshots the page.
 */
function ChitBacking() {
  return (
    <div className="absolute inset-0 rounded-2xl border border-amber-400/25 bg-gradient-to-br from-[#0c1428] via-[#080d1a] to-[#04060e] overflow-hidden">
      <div className="w-full h-1.5 rounded-full kasavu-stripe opacity-70" />
      <div className="h-full flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="w-16 h-16 rounded-full border border-amber-400/30 bg-amber-400/10 grid place-items-center">
          <span className="font-display text-3xl font-bold text-amber-300/70">?</span>
        </div>
        <p className="font-ml text-[13px] font-bold text-amber-300/60">മുദ്രയിലുള്ള ചീത്ത്</p>
      </div>
    </div>
  );
}

/**
 * A real scratch card: the role is already dealt by the server and sits underneath a
 * canvas foil coating that the player grinds away with finger, pen or mouse. Once
 * `revealAt` of the surface is gone the coating lifts on its own and the card is
 * locked open — scratching cannot be repeated or undone.
 */
export default function ScratchCard({
  role,
  revealAt = 0.6,
  initialRevealed = false,
  onRevealed,
  instruction = 'Scratch to Reveal Your Role!',
  customRoles = [],
  rolePoints = null,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const cellsRef = useRef(new Uint8Array(GRID_COLS * GRID_ROWS));
  const scratchedRef = useRef(0);
  const strokesRef = useRef([]);
  const drawingRef = useRef(false);
  const lastRef = useRef(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const lastSoundRef = useRef(0);
  const doneRef = useRef(initialRevealed);
  const onRevealedRef = useRef(onRevealed);
  const [progress, setProgress] = useState(initialRevealed ? 1 : 0);
  const [revealed, setRevealed] = useState(initialRevealed);

  useEffect(() => {
    onRevealedRef.current = onRevealed;
  }, [onRevealed]);

  const brush = () => Math.max(12, sizeRef.current.w * BRUSH_RATIO);

  const erase = useCallback((x, y, r) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const grad = ctx.createRadialGradient(x, y, r * 0.35, x, y, r);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.7, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const { w, h } = sizeRef.current;
    if (!w || !h) return;
    const c0 = Math.max(0, Math.floor(((x - r) / w) * GRID_COLS));
    const c1 = Math.min(GRID_COLS - 1, Math.ceil(((x + r) / w) * GRID_COLS));
    const r0 = Math.max(0, Math.floor(((y - r) / h) * GRID_ROWS));
    const r1 = Math.min(GRID_ROWS - 1, Math.ceil(((y + r) / h) * GRID_ROWS));
    for (let row = r0; row <= r1; row += 1) {
      for (let col = c0; col <= c1; col += 1) {
        const dx = ((col + 0.5) / GRID_COLS) * w - x;
        const dy = ((row + 0.5) / GRID_ROWS) * h - y;
        if (dx * dx + dy * dy > (r * 0.85) ** 2) continue;
        const idx = row * GRID_COLS + col;
        if (!cellsRef.current[idx]) {
          cellsRef.current[idx] = 1;
          scratchedRef.current += 1;
        }
      }
    }
  }, []);

  const coverage = () => scratchedRef.current / (GRID_COLS * GRID_ROWS);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setRevealed(true);
    setProgress(1);
    soundFx.roleReveal();
    onRevealedRef.current?.();
  }, []);

  const register = useCallback(
    (x, y) => {
      const r = brush();
      erase(x, y, r);
      const { w, h } = sizeRef.current;
      if (w && h) strokesRef.current.push({ x: x / w, y: y / h, r: r / w });
      const ratio = coverage();
      setProgress(ratio);
      if (ratio >= revealAt) finish();
    },
    [erase, finish, revealAt]
  );

  const pointOf = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * sizeRef.current.w,
      y: ((event.clientY - rect.top) / rect.height) * sizeRef.current.h,
    };
  };

  const handleDown = (event) => {
    if (doneRef.current) return;
    event.preventDefault();
    drawingRef.current = true;
    const p = pointOf(event);
    lastRef.current = p;
    register(p.x, p.y);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleMove = (event) => {
    if (!drawingRef.current || doneRef.current) return;
    const p = pointOf(event);
    const prev = lastRef.current || p;
    // Interpolate so a fast swipe leaves a continuous trail, not islands.
    const step = brush() * 0.45;
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    const distance = Math.hypot(dx, dy);
    const steps = Math.min(48, Math.floor(distance / step));
    for (let i = 1; i <= steps; i += 1) {
      register(prev.x + (dx * i) / steps, prev.y + (dy * i) / steps);
    }
    lastRef.current = p;

    const now = performance.now();
    if (now - lastSoundRef.current > SOUND_EVERY_MS) {
      lastSoundRef.current = now;
      soundFx.scratch();
    }
  };

  const handleUp = (event) => {
    drawingRef.current = false;
    lastRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  // Repaint on size changes, then replay the strokes already removed.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return undefined;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      sizeRef.current = { w: rect.width, h: rect.height };
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintCoating(ctx, rect.width, rect.height);
      for (const s of strokesRef.current) {
        erase(s.x * rect.width, s.y * rect.height, s.r * rect.width);
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [erase]);

  const pct = Math.min(100, Math.round((progress / revealAt) * 100));

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      {!revealed && (
        <p className="font-ml text-[13px] sm:text-sm font-bold text-amber-300/95 text-center animate-pulse-gold">
          {instruction}
        </p>
      )}
      <div
        ref={wrapRef}
        className={`role-card relative w-[min(15rem,100%)] h-[21rem] sm:w-64 sm:h-[22rem] rounded-2xl overflow-hidden border transition-shadow duration-500 ${
          revealed
            ? 'border-amber-300/80 shadow-[0_0_40px_-6px_rgba(245,197,66,0.65)]'
            : 'border-amber-400/40 shadow-2xl'
        }`}
      >
        {revealed ? (
          <RoleCardFace
            role={role}
            customRoles={customRoles}
            rolePoints={rolePoints}
            className="absolute inset-0 animate-reveal-pop"
          />
        ) : (
          <ChitBacking />
        )}

        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full touch-none select-none ${
            revealed
              ? 'pointer-events-none opacity-0 scale-105 transition duration-500'
              : 'cursor-crosshair opacity-100'
          }`}
          aria-label={instruction}
          role="button"
          tabIndex={-1}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          onPointerLeave={handleUp}
        />

        {!revealed && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 flex flex-col items-center gap-1.5">
            <div className="w-full h-1.5 rounded-full bg-slate-950/60 border border-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-900/80 bg-amber-300/80 rounded-full px-2.5 py-1">
              {pct < 100 ? `${pct}% scratched` : 'Opening…'}
            </p>
          </div>
        )}
      </div>

      {!revealed && (
        <button
          type="button"
          onClick={finish}
          className="btn-inline text-[12px] text-slate-400 hover:text-amber-300 cursor-pointer"
        >
          Trouble scratching? Open the chit
        </button>
      )}
    </div>
  );
}
