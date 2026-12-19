import React from 'react';
import {
  BadgeCheck,
  Coins,
  Eye,
  Flag,
  Handshake,
  Landmark,
  Medal,
  ScrollText,
  Shield,
  Swords,
} from 'lucide-react';
import { roleUiFor } from '../utils/constants';
import { cardArtFor } from '../utils/cardArt';

/**
 * The deck's artwork.
 *
 * Faces are painted portraits — one per rank — with the rank printed over the foot of
 * the picture. The small SVG engravings below are a different thing: they are the pip
 * that sits in a card's corner and the marks used in the ladder, the trail and the
 * standings, where a whole portrait would be mush.
 */

/** Corner index letters, the way a deck labels a rank in the corner. */
const RANK_INITIAL = {
  RAJA: 'R',
  RANI: 'Q',
  MANTHRI: 'M',
  POLICE: 'P',
  KALLAN: 'K',
  SENATHIPATHI: 'S',
  THALAPATHI: 'T',
  AMAICHAR: 'A',
  COMMANDER: 'C',
  SPY: 'S',
  MINISTER: 'M',
  GUARD: 'G',
  AMBASSADOR: 'A',
  GENERAL: 'G',
  TREASURER: 'T',
  COMMANDER_IN_CHIEF: 'C',
};

const ROLE_ICONS = {
  SENATHIPATHI: Swords,
  THALAPATHI: Flag,
  AMAICHAR: ScrollText,
  COMMANDER: Shield,
  SPY: Eye,
  MINISTER: Landmark,
  GUARD: BadgeCheck,
  AMBASSADOR: Handshake,
  GENERAL: Medal,
  TREASURER: Coins,
  COMMANDER_IN_CHIEF: BadgeCheck,
};

/** Tiny identifying mark under the corner initial. */
function Pip({ role, className = 'h-3.5 w-3.5' }) {
  // Solid marks, not hairline engravings: at 14px a stroke drawing is mush, while a
  // printed pack's corner suit stays readable. Sub-paths listed after the outline are
  // cut out as holes by the even-odd rule.
  const marks = {
    RAJA: 'M3.6 5.4 6.6 8 8 3.6l1.4 4.4 3-2.6 1 7.2H2.6Z',
    RANI: 'M4 4.6h8l2.4 3.4L8 13.4 1.6 8Z',
    MANTHRI: 'M3.4 3.4h9.2v9.2H3.4Z M5.4 6h5.2v1.1H5.4Z M5.4 8.6h5.2v1.1H5.4Z M5.4 11.2h3.4v1.1H5.4Z',
    POLICE: 'M8 2.2l5.2 2.2v4.2C13.2 12 8 13.8 8 13.8S2.8 12 2.8 8.6V4.4Z',
    KALLAN:
      'M2.6 5.2h10.8v3.6c0 3.2-2.6 4.8-5.4 4.8s-5.4-1.6-5.4-4.8Z M4.4 6.9 7.2 7.7 4.4 8.5Z M11.6 6.9 8.8 7.7 11.6 8.5Z',
    // Host-authored ranks share one mark and are told apart by their ink and initial.
    CUSTOM: 'M8 1.6 14.4 8 8 14.4 1.6 8Z M8 5.4 10.6 8 8 10.6 5.4 8Z',
  };
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d={marks[role] || marks.CUSTOM} />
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
    case 'MANTHRI':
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
    default:
      if (ROLE_ICONS[role]) {
        const Icon = ROLE_ICONS[role];
        return (
          <div className={`grid place-items-center ${className}`} style={{ color: accent }}>
            <Icon className="w-3/5 h-3/5" strokeWidth={1.6} aria-hidden="true" />
          </div>
        );
      }
      return <CustomRoleSeal className={className} accent={accent} />;
  }
}

/**
 * The revealed side of a role card: the painted portrait, with the rank printed over
 * its foot on a dark plate. Exported on its own so the scratch card can print the
 * very same face under its foil.
 *
 * The portrait carries the description's weight, so the card states only what a
 * card states — who the rank is and what it pays. The prose lives beside the card
 * in the action console.
 */
export function RoleCardFace({
  role,
  className = 'absolute inset-0',
  customRoles = [],
  rolePoints = null,
}) {
  const ui = roleUiFor(role, customRoles, rolePoints) || {
    name: role || 'Role',
    accent: '#856230',
    points: 0,
    malayalam: null,
  };
  const initial = RANK_INITIAL[role] || (ui.name || '?').charAt(0).toUpperCase();
  const prize = ui.rewardKind === 'none' ? 'No prize' : `${ui.points ?? 0} pts`;
  const art = cardArtFor(role);

  return (
    <div className={`card-face ${className}`} style={{ '--rank-ink': ui.accent }}>
      {art ? (
        <img src={art} alt="" className="card-art" draggable={false} />
      ) : (
        /* A host-authored rank borrows no portrait — two custom chits wearing the same
           painting would be indistinguishable on the table. It carries the royal seal
           in its own ink instead. */
        <div className="card-custom" aria-hidden="true">
          {ui.isCustom ? (
            <CustomRoleSeal className="card-custom-seal" accent={ui.accent} />
          ) : (
            <RoleIllustration role={role} customRoles={customRoles} className="card-custom-seal" />
          )}
        </div>
      )}
      <div className="card-edge" aria-hidden="true" />

      <div className="card-index" aria-hidden="true">
        <span>{initial}</span>
        <Pip role={role} className="h-3 w-3" />
      </div>

      <div className="card-plate">
        <p className="card-plate-name">{ui.name}</p>
        <p className="card-plate-ml">{ui.isCustom ? 'Host role' : ui.malayalam || ui.title || 'Court role'}</p>
        <p className="card-plate-pts">{prize}</p>
      </div>
    </div>
  );
}

/**
 * The chit at thumbnail size, for the sealed seat cards beside a player's name. The five
 * ranks print their own portrait; a host-authored rank has none, so it shows a plate of
 * its own ink with its initial — legible at 24px, where the engraved seal would be mush.
 */
export function RoleCardThumb({ role, customRoles = [], rolePoints = null, className = '' }) {
  const art = cardArtFor(role);
  if (art) {
    return (
      <img
        src={art}
        alt=""
        draggable={false}
        className={`shrink-0 rounded object-cover object-top ${className}`}
      />
    );
  }
  const ui = roleUiFor(role, customRoles, rolePoints) || {
    name: role || 'Role',
    accent: '#856230',
  };
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 rounded grid place-items-center font-display text-[13px] font-bold ${className}`}
      style={{ backgroundColor: ui.accent, color: '#f7f1e6' }}
    >
      {(ui.name || '?').charAt(0).toUpperCase()}
    </span>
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
  customRoles = [],
  rolePoints = null,
}) {
  return (
    <div
      onClick={onTogglePeek}
      className={`role-card perspective-1000 select-none shrink-0 ${
        onTogglePeek ? 'cursor-pointer' : ''
      }`}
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
          customRoles={customRoles}
          rolePoints={rolePoints}
          className="absolute inset-0 backface-hidden rotate-y-180"
        />
      </div>
    </div>
  );
}
