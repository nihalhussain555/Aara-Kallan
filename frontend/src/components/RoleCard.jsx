import React from 'react';
import { ROLE_UI, roleUiFor } from '../utils/constants';

/**
 * The deck's artwork.
 *
 * Everything is drawn as a single-colour engraving in the rank's own ink on
 * ivory paper — no fills fighting each other, no glow. A card is identified by
 * three things in a fixed order: the corner index (initial + pip), the
 * medallion, and the name band, exactly as a printed pack would be.
 */

/** Corner index letters, the way a deck labels a rank in the corner. */
const RANK_INITIAL = { RAJA: 'R', RANI: 'Q', MANTRI: 'M', POLICE: 'P', KALLAN: 'K', PRAJA: 'C' };

/** Tiny identifying mark under the corner initial. */
function Pip({ role, className = 'h-3.5 w-3.5' }) {
  // Solid marks, not hairline engravings: at 14px a stroke drawing is mush, while a
  // printed pack's corner suit stays readable. Sub-paths listed after the outline are
  // cut out as holes by the even-odd rule.
  const marks = {
    RAJA: 'M3.6 5.4 6.6 8 8 3.6l1.4 4.4 3-2.6 1 7.2H2.6Z',
    RANI: 'M4 4.6h8l2.4 3.4L8 13.4 1.6 8Z',
    MANTRI: 'M3.4 3.4h9.2v9.2H3.4Z M5.4 6h5.2v1.1H5.4Z M5.4 8.6h5.2v1.1H5.4Z M5.4 11.2h3.4v1.1H5.4Z',
    POLICE: 'M8 2.2l5.2 2.2v4.2C13.2 12 8 13.8 8 13.8S2.8 12 2.8 8.6V4.4Z',
    KALLAN:
      'M2.6 5.2h10.8v3.6c0 3.2-2.6 4.8-5.4 4.8s-5.4-1.6-5.4-4.8Z M4.4 6.9 7.2 7.7 4.4 8.5Z M11.6 6.9 8.8 7.7 11.6 8.5Z',
    PRAJA: 'M8 3.2a2.2 2.2 0 110 4.4 2.2 2.2 0 010-4.4Z M3.6 13.2c0-2.8 2-4.2 4.4-4.2s4.4 1.4 4.4 4.2Z',
  };
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d={marks[role] || marks.PRAJA} />
    </svg>
  );
}

/**
 * Emblem for a host-authored role: the royal seal drawn in that role's own ink, so a
 * custom chit is recognisable at a glance without pretending to be one of the five.
 */
export function CustomRoleSeal({ className = 'w-20 h-20', accent = '#79583f' }) {
  return (
    <svg viewBox="0 0 96 96" className={className} fill="none" stroke={accent} strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
      <circle cx="48" cy="48" r="40" strokeOpacity="0.35" strokeWidth="1.4" />
      <path d="M48 18l22 9v20c0 15-22 26-22 26S26 62 26 47V27l22-9Z" fill={accent} fillOpacity="0.1" />
      <path d="M48 34l9 12-9 17-9-17 9-12Z" fill={accent} fillOpacity="0.16" />
      <circle cx="48" cy="47" r="3.4" fill={accent} stroke="none" />
    </svg>
  );
}

export function RoleIllustration({ role, className = 'w-20 h-20', customRoles = [] }) {
  const accent = roleUiFor(role, customRoles)?.accent || '#856230';
  const ink = '#292a27';

  const common = {
    fill: 'none',
    stroke: accent,
    strokeWidth: 2.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (role) {
    case 'RAJA':
      return (
        <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
          <g {...common}>
            <path d="M25 66l4-32 11 12 8-21 8 21 11-12 4 32Z" fill={accent} fillOpacity="0.13" />
            <path d="M25 70h46v6H25Z" fill={accent} fillOpacity="0.24" />
            <circle cx="48" cy="22" r="3.4" />
            <circle cx="29" cy="30" r="2.6" />
            <circle cx="67" cy="30" r="2.6" />
            <path d="M34 58c4-6 9-9 14-9s10 3 14 9" strokeOpacity="0.55" strokeWidth="1.8" />
            <circle cx="48" cy="52" r="4.6" fill={accent} fillOpacity="0.4" />
          </g>
          <path d="M40 76h16" stroke={ink} strokeOpacity="0.35" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'RANI':
      return (
        <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
          <g {...common}>
            <path d="M48 30c7 9 11 16 11 22a11 11 0 01-22 0c0-6 4-13 11-22Z" fill={accent} fillOpacity="0.13" />
            <path d="M29 41c8 4 13 12 14 21M67 41c-8 4-13 12-14 21" strokeOpacity="0.75" />
            <path d="M36 26l4-8 8 6 8-6 4 8" strokeOpacity="0.85" />
            <circle cx="48" cy="19" r="2.8" fill={accent} fillOpacity="0.35" />
            <path d="M26 72h44" />
            <path d="M33 78h30" strokeOpacity="0.45" strokeWidth="1.8" />
          </g>
        </svg>
      );
    case 'MANTRI':
      return (
        <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
          <g {...common}>
            <rect x="26" y="24" width="44" height="52" rx="4" fill={accent} fillOpacity="0.1" />
            <path d="M34 37h28M34 45h24M34 53h15" strokeWidth="2" strokeOpacity="0.7" />
            <circle cx="58" cy="64" r="10" fill={accent} fillOpacity="0.2" />
            <path d="M54 64l3.4 3.4L65 60" strokeWidth="2.2" />
          </g>
        </svg>
      );
    case 'POLICE':
      return (
        <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
          <g {...common}>
            <path d="M48 18l24 9v20c0 15-24 25-24 25S24 62 24 47V27l24-9Z" fill={accent} fillOpacity="0.1" />
            <circle cx="44" cy="43" r="11" fill={accent} fillOpacity="0.14" />
            <path d="M52 51l10 10" strokeWidth="3.4" />
            <path d="M39 43h10" strokeOpacity="0.6" strokeWidth="1.8" />
            <path d="M40 66h16" strokeOpacity="0.5" strokeWidth="1.8" />
          </g>
        </svg>
      );
    case 'KALLAN':
      return (
        <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
          <g {...common}>
            <path d="M28 44c0-14 9-24 20-24s20 10 20 24v13c0 9-9 15-20 15s-20-6-20-15Z" fill={accent} fillOpacity="0.1" />
            <path d="M28 41c6 3.6 12 5.4 20 5.4s14-1.8 20-5.4" strokeWidth="3" />
            <path d="M38 46.5l6 1.3-6 1.5Z" fill={accent} fillOpacity="0.85" strokeWidth="1.2" />
            <path d="M58 46.5l-6 1.3 6 1.5Z" fill={accent} fillOpacity="0.85" strokeWidth="1.2" />
            <path d="M40 64c5 3 11 3 16 0" strokeOpacity="0.55" strokeWidth="1.8" />
          </g>
          <g {...common} strokeWidth="2">
            <circle cx="67" cy="75" r="6.5" fill={accent} fillOpacity="0.18" />
            <path d="M64 75h6" strokeWidth="1.6" strokeOpacity="0.85" />
            <circle cx="54" cy="81" r="4" fill={accent} fillOpacity="0.12" strokeWidth="1.8" strokeOpacity="0.6" />
          </g>
        </svg>
      );
    case 'PRAJA':
      return (
        <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
          <g {...common}>
            <circle cx="48" cy="34" r="12" fill={accent} fillOpacity="0.12" />
            <path d="M27 76c0-14 9-23 21-23s21 9 21 23" fill={accent} fillOpacity="0.08" />
            <path d="M48 22c3-4 8-5 8-5s0 6-4 8" strokeOpacity="0.7" strokeWidth="1.8" />
          </g>
          <path d="M22 76h52" stroke={accent} strokeOpacity="0.45" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return <CustomRoleSeal className={className} accent={accent} />;
  }
}

/** Rank initial + pip, printed in the corner the way a deck does it. */
function CardIndex({ role, name, ink, className = '' }) {
  const initial = RANK_INITIAL[role] || (name || '?').charAt(0).toUpperCase();
  return (
    <div className={`flex flex-col items-center leading-none ${className}`}>
      <span className="font-display text-[15px] font-extrabold" style={{ color: ink }}>
        {initial}
      </span>
      <span style={{ color: ink }} className="mt-0.5 block">
        <Pip role={role} />
      </span>
    </div>
  );
}

/**
 * The revealed side of a role card. Exported on its own so the scratch card can
 * print the very same artwork under its foil.
 */
export function RoleCardFace({
  role,
  compact = false,
  className = 'absolute inset-0',
  customRoles = [],
  rolePoints = null,
}) {
  const ui = roleUiFor(role, customRoles, rolePoints) || ROLE_UI.PRAJA;
  const ink = ui.accent;

  return (
    <div
      className={`chit ${className} bg-gradient-to-br ${ui.gradient} px-2.5 py-2 flex flex-col overflow-hidden`}
    >
      <div className="flex items-start justify-between">
        <CardIndex role={role} name={ui.name} ink={ink} />
        <div className="flex flex-col items-end gap-0.5 pt-0.5">
          <span className="kicker text-[0.6rem] tracking-[0.12em]">{ui.name}</span>
          {ui.isCustom ? (
            <span className="text-[10px] text-ink-muted">Host role</span>
          ) : (
            <span className="font-ml text-[11px] font-semibold leading-none" style={{ color: ink }}>
              {ui.malayalam}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center text-center my-auto">
        {/* Medallion: two gold rules, the same on every card, so the ink colour
            inside is the only thing that varies across the pack. */}
        <div className="relative grid place-items-center rounded-full border border-gold-600/45 p-1.5">
          <div className="grid place-items-center rounded-full border border-gold-600/25">
            <RoleIllustration
              role={role}
              customRoles={customRoles}
              className={`role-art ${compact ? 'w-12 h-12' : 'w-[5.5rem] h-[5.5rem] sm:w-24 sm:h-24 animate-float-slow'}`}
            />
          </div>
        </div>
        <h3
          className={`font-display font-bold tracking-wide ${compact ? 'text-sm mt-1' : 'text-lg sm:text-xl mt-1.5'}`}
          style={{ color: ink }}
        >
          {ui.name}
        </h3>
        {!compact && (
          <>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-muted mt-0.5">
              {ui.subtitle}
            </p>
            <p className="text-[11px] text-ink-soft mt-2 leading-snug line-clamp-3 px-0.5">
              {ui.description}
            </p>
          </>
        )}
      </div>

      <div className="w-full pt-1.5 rule flex items-center justify-between gap-2 text-[10px]">
        <span className="text-ink-muted uppercase tracking-[0.1em]">Reward</span>
        <span className="font-semibold text-right" style={{ color: ink }}>
          {ui.pointsLabel}
        </span>
      </div>
    </div>
  );
}

/**
 * The sealed side: cloth, not paper. A face-down chit belongs to the table, so
 * it is green with gold trim, and it flips to ivory paper when it is turned.
 */
function CardBack({ hiddenLabel, peekHint }) {
  return (
    <div className="seat-hidden backface-hidden absolute inset-0 rounded-[10px] p-2.5 flex flex-col items-center justify-between overflow-hidden shadow-card">
      <div className="w-full h-1 rounded-full kasavu-stripe opacity-90" />
      <div className="flex flex-col items-center text-center gap-2 my-auto">
        <div className="grid place-items-center w-14 h-14 rounded-full border border-gold-500/45 bg-forest-800/70">
          <span className="font-display text-2xl font-bold text-gold-300">?</span>
        </div>
        <p className="font-ml text-sm font-bold text-gold-200">ആരാ കള്ളൻ?</p>
        <p className="text-[10px] uppercase tracking-[0.2em] text-ivory-300/70 font-semibold">
          {hiddenLabel}
        </p>
        {peekHint && (
          <span className="chip chip-felt mt-1">{peekHint}</span>
        )}
      </div>
      <div className="w-full h-1 rounded-full kasavu-stripe opacity-90" />
    </div>
  );
}

export default function RoleCard({
  role,
  revealed = false,
  hiddenLabel = 'Secret Chit',
  onTogglePeek,
  peekHint,
  compact = false,
  customRoles = [],
  rolePoints = null,
}) {
  return (
    <div
      onClick={onTogglePeek}
      className={`role-card perspective-1000 select-none shrink-0 ${
        onTogglePeek ? 'cursor-pointer' : ''
      } ${compact ? 'w-full h-36' : 'w-[min(15rem,100%)] h-[21rem] sm:w-64 sm:h-[22rem]'}`}
    >
      <div
        className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
          revealed ? 'rotate-y-180' : ''
        }`}
      >
        {/* Both faces stay mounted: the flip needs something to turn away from. */}
        <CardBack hiddenLabel={hiddenLabel} peekHint={peekHint} />

        {/* Card Front (Revealed Role) */}
        <RoleCardFace
          role={role}
          compact={compact}
          customRoles={customRoles}
          rolePoints={rolePoints}
          className="absolute inset-0 backface-hidden rotate-y-180"
        />
      </div>
    </div>
  );
}
