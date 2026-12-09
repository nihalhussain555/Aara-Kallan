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
/** How long the peeled foil, flip and burst may run before the open card is just a card. */
const FLOURISH_MS = 760;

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

/**
 * The sealed foil face: warm silver leaf rather than chrome, so it reads as the
 * printed coating on a paper card. Kasavu gold bands, a fine diagonal guilloché,
 * a grain of speckles, and the mystery emblem ruled inside a dashed border.
 */
function paintCoating(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);

  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#9d9482');
  base.addColorStop(0.2, '#e4dccd');
  base.addColorStop(0.44, '#b8ae9b');
  base.addColorStop(0.66, '#ded5c4');
  base.addColorStop(0.86, '#a89d89');
  base.addColorStop(1, '#cdc3b0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Guilloché: the latiny diagonal security pattern a real coating is printed with.
  ctx.save();
  ctx.strokeStyle = 'rgba(41,42,39,0.07)';
  ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 7) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 7);
  const band = ctx.createLinearGradient(-w, 0, w, 0);
  band.addColorStop(0, 'rgba(193,154,85,0)');
  band.addColorStop(0.5, 'rgba(193,154,85,0.42)');
  band.addColorStop(1, 'rgba(193,154,85,0)');
  ctx.fillStyle = band;
  for (let i = -2; i <= 2; i += 1) ctx.fillRect(-w, (i * h) / 5 - 4, w * 2, 8);
  ctx.restore();

  for (let i = 0; i < 520; i += 1) {
    ctx.fillStyle = `rgba(255,253,248,${Math.random() * 0.16})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(41,42,39,0.34)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  roundRectPath(ctx, 9, 9, w - 18, h - 18, 10);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(41,42,39,0.72)';
  ctx.font = `700 ${Math.round(w * 0.28)}px Cinzel, Georgia, "Times New Roman", serif`;
  ctx.fillText('?', w / 2, h * 0.4);
  ctx.font = `600 ${Math.max(10, Math.round(w * 0.062))}px "Noto Sans Malayalam", system-ui, sans-serif`;
  ctx.fillText('ആരാ കള്ളൻ?', w / 2, h * 0.6);
  ctx.font = `700 ${Math.max(9, Math.round(w * 0.05))}px Karla, system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(41,42,39,0.5)';
  ctx.fillText('S C R A T C H  T O  O P E N', w / 2, h * 0.7);
  ctx.restore();
}

/**
 * What lies under the foil before the threshold: a blank chit back, never the role.
 * The real artwork is only mounted once the card opens, so the secret is not sitting
 * in the DOM for anyone who inspects it or screenshots the page.
 */
function ChitBacking() {
  return (
    <div className="seat-hidden absolute inset-0 overflow-hidden">
      <div className="w-full h-1.5 rounded-full kasavu-stripe opacity-80" />
      <div className="h-full flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="w-16 h-16 rounded-full border border-gold-500/45 bg-forest-800/70 grid place-items-center">
          <span className="font-display text-3xl font-bold text-gold-300/80">?</span>
        </div>
        <p className="font-ml text-[13px] font-bold text-gold-200/70">മുദ്രയിലുള്ള ചീത്ത്</p>
      </div>
      <div className="w-full h-1.5 rounded-full kasavu-stripe opacity-80" />
    </div>
  );
}

/**
 * A real scratch card: the role is already dealt by the server and sits underneath a
 * canvas foil coating that the player grinds away with finger, pen or mouse. Once
 * `revealAt` of the *surface area* is gone the coating lifts on its own and the card is
 * locked open — the rest of the foil never has to be scratched, and scratching cannot be
 * repeated or undone.
 */
export default function ScratchCard({
  role,
  revealAt = 0.5,
  initialRevealed = false,
  onRevealed,
  instruction = 'Scratch Half the Foil to Reveal Your Role!',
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
  const flourishTimerRef = useRef(null);
  const [progress, setProgress] = useState(initialRevealed ? 1 : 0);
  const [revealed, setRevealed] = useState(initialRevealed);
  // `flourish` marks a reveal the player just performed. A chit that arrives already open —
  // after a reconnect, or when the deal clock is beaten — must render as an open card rather
  // than replay the lift, flip and burst.
  const [flourish, setFlourish] = useState(false);

  useEffect(() => {
    onRevealedRef.current = onRevealed;
  }, [onRevealed]);

  useEffect(() => () => clearTimeout(flourishTimerRef.current), []);

  const brush = () => Math.max(12, sizeRef.current.w * BRUSH_RATIO);

  // Equal-area tiles, so the threshold is a surface-area claim rather than a stroke-length one:
  // 0.5 of a 16x24 board is exactly the 192nd tile cleared.
  const total = GRID_COLS * GRID_ROWS;
  const revealTiles = Math.max(1, Math.min(total, Math.round(revealAt * total)));

  /** Erase one brush dab and count the tiles it uncovers, stopping the count at the threshold. */
  const erase = useCallback((x, y, r) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return false;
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
    if (!w || !h) return false;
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
          // The dab above is already fully painted, so ending the count here costs nothing the
          // player can see — it just means the chit opens on exactly the Nth tile, not N+8.
          if (scratchedRef.current >= revealTiles) return true;
        }
      }
    }
    return false;
  }, [revealTiles]);

  const coverage = () => scratchedRef.current / (GRID_COLS * GRID_ROWS);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    drawingRef.current = false;
    setRevealed(true);
    setProgress(1);
    setFlourish(true);
    soundFx.roleReveal();
    onRevealedRef.current?.();
    clearTimeout(flourishTimerRef.current);
    flourishTimerRef.current = setTimeout(() => setFlourish(false), FLOURISH_MS);
  }, []);

  const register = useCallback(
    (x, y) => {
      // A fast swipe interpolates many points per frame: once the chit is open the rest of the
      // trail must not keep erasing, re-counting coverage or un-setting the reveal progress.
      if (doneRef.current) return;
      const r = brush();
      const atThreshold = erase(x, y, r);
      // Written imperatively so the tile count survives the reveal itself: the wrapper outlives
      // the canvas, and this is the only externally readable record of where the chit actually
      // crossed its threshold.
      if (wrapRef.current) wrapRef.current.dataset.scratch = `${scratchedRef.current}/${revealTiles}`;
      const { w, h } = sizeRef.current;
      if (w && h) strokesRef.current.push({ x: x / w, y: y / h, r: r / w });
      setProgress(coverage());
      if (atThreshold) finish();
    },
    [erase, finish, revealTiles]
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
    // Never round the interpolation down to zero dabs: a mouse delivers many sub-brush moves,
    // and skipping them all makes a slow, careful drag erase nothing at all under the cursor.
    const steps = Math.max(1, Math.min(48, Math.floor(distance / step)));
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
      // Once the foil is lifting, the coating is scenery: repainting it would re-paint the
      // scratch holes the player just made.
      if (doneRef.current) return;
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

  // The gauge reports the honest surface fraction, with a tick at the point the chit springs
  // open — so the player can see they are nowhere near having to clear the whole card.
  const goalPct = Math.round(revealAt * 100);
  const surfacePct = Math.min(goalPct, Math.round(progress * 100));

  return (
    <div className="flex flex-col items-center gap-2.5 w-full">
      {!revealed && (
        <p className="font-ml text-[13px] sm:text-sm font-bold text-gold-300 text-center animate-pulse-gold">
          {instruction}
        </p>
      )}
      <div
        ref={wrapRef}
        className={`role-card relative rounded-[10px] overflow-hidden border transition-colors duration-500 ${
          revealed
            ? 'border-gold-400/80 shadow-lift'
            : 'border-gold-600/45 shadow-card'
        }`}
      >
        {revealed ? (
          <RoleCardFace
            role={role}
            customRoles={customRoles}
            rolePoints={rolePoints}
            className={`absolute inset-0 ${flourish ? 'animate-chit-flip' : ''}`}
          />
        ) : (
          <ChitBacking />
        )}

        {flourish && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden rounded-[10px]">
            <div
              className="animate-reveal-burst absolute w-[150%] aspect-square"
              style={{
                background:
                  'repeating-conic-gradient(from 0deg, rgba(193,154,85,0.6) 0deg 7deg, rgba(193,154,85,0) 7deg 22deg)',
                WebkitMaskImage: 'radial-gradient(circle, #000 18%, transparent 62%)',
                maskImage: 'radial-gradient(circle, #000 18%, transparent 62%)',
              }}
            />
            <div className="animate-reveal-ring absolute w-[86%] aspect-square rounded-full border-2 border-gold-300/85" />
          </div>
        )}

        {(!revealed || flourish) && (
          <canvas
            ref={canvasRef}
            className={`absolute inset-0 w-full h-full touch-none select-none ${
              flourish ? 'animate-foil-lift pointer-events-none' : 'cursor-crosshair opacity-100'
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
        )}

        {!revealed && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 flex flex-col items-center gap-1.5">
            <div className="relative w-full h-1.5 rounded-full bg-forest-950/70 border border-gold-600/30 overflow-hidden">
              <div
                className="h-full rounded-full bg-gold-500 transition-all duration-150"
                style={{ width: `${surfacePct}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-forest-950/80"
                style={{ left: `${goalPct}%` }}
              />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-parchment-3 bg-charcoal-700/85 rounded-full px-2.5 py-1">
              {surfacePct < goalPct ? `${surfacePct}% of ${goalPct}% scratched` : 'Opening…'}
            </p>
          </div>
        )}
      </div>

      {!revealed && (
        <button
          type="button"
          onClick={finish}
          className="btn-inline text-[12px] text-ivory-300/70 hover:text-gold-300 cursor-pointer"
        >
          Trouble scratching? Open the chit
        </button>
      )}
    </div>
  );
}
