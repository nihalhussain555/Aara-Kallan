import React from 'react';
import { AVATAR_OPTIONS } from '../utils/constants';

/**
 * Player marks, drawn like the stamps on the corner of a game board rather than
 * app icons: one ink colour, an open line, and a touch of brass. Each tile is
 * paper, so the same drawing reads identically on a lobby seat and a scoreboard row.
 */
function AvatarSvg({ id, ink }) {
  const gold = '#a67f3f';
  const g = {
    fill: 'none',
    stroke: ink,
    strokeWidth: 2.1,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (id) {
    case 'crown':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M9 34L12 15l8 7 4-11 4 11 8-7 3 19Z" fill={ink} fillOpacity="0.1" />
            <path d="M10 37h28" stroke={gold} />
          </g>
        </svg>
      );
    case 'tiger':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M13 14l-2-6 7 3M35 14l2-6-7 3" />
            <circle cx="24" cy="25" r="13" fill={ink} fillOpacity="0.08" />
            <path d="M18 20l2 3M30 20l-2 3M24 15v5" stroke={gold} strokeWidth="1.8" />
            <circle cx="19" cy="25" r="1.7" fill={ink} stroke="none" />
            <circle cx="29" cy="25" r="1.7" fill={ink} stroke="none" />
            <path d="M24 29l-2.5 2h5Z" fill={ink} stroke="none" />
          </g>
        </svg>
      );
    case 'peacock':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M24 8c7 7 11 13 11 19a11 11 0 01-22 0c0-6 4-12 11-19Z" fill={ink} fillOpacity="0.08" />
            <circle cx="24" cy="27" r="6" stroke={gold} />
            <circle cx="24" cy="27" r="2.4" fill={ink} stroke="none" />
          </g>
        </svg>
      );
    case 'elephant':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <circle cx="24" cy="22" r="11" fill={ink} fillOpacity="0.08" />
            <path d="M14 19c-5-2-8 1-7 6 1 4 4 6 7 5M34 19c5-2 8 1 7 6-1 4-4 6-7 5" />
            <path d="M24 33v6c0 2 2 3 4 2" stroke={gold} />
            <circle cx="20" cy="21" r="1.6" fill={ink} stroke="none" />
            <circle cx="28" cy="21" r="1.6" fill={ink} stroke="none" />
          </g>
        </svg>
      );
    case 'lotus':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M24 10c5 6 8 11 8 15a8 8 0 01-16 0c0-4 3-9 8-15Z" fill={ink} fillOpacity="0.1" />
            <path d="M11 20c5 3 8 8 9 13M37 20c-5 3-8 8-9 13" stroke={gold} strokeWidth="1.9" />
            <path d="M12 39h24" />
          </g>
        </svg>
      );
    case 'lamp':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M24 7c3 4 3 7 0 10-3-3-3-6 0-10Z" fill={gold} fillOpacity="0.25" stroke={gold} />
            <path d="M15 22h18l-4 5h-10Z" fill={ink} fillOpacity="0.08" />
            <path d="M22 27v7h4v-7" />
            <path d="M13 40h22l-3-6H16Z" fill={ink} fillOpacity="0.1" />
          </g>
        </svg>
      );
    case 'boat':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M7 26c6 7 28 7 34-2l-1-6c-5 7-11 10-16 10s-11-2-14-4Z" fill={ink} fillOpacity="0.08" />
            <path d="M24 8v10" stroke={gold} />
            <path d="M24 9l7 3-7 3Z" fill={gold} fillOpacity="0.3" stroke={gold} strokeWidth="1.6" />
            <path d="M8 39c4-2 7 2 11 0s7 2 11 0 7 2 10 0" stroke={gold} strokeWidth="1.8" />
          </g>
        </svg>
      );
    case 'mask':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M12 16c5-5 19-5 24 0v10c0 8-12 14-12 14S12 34 12 26Z" fill={ink} fillOpacity="0.08" />
            <path d="M10 14c4-6 24-6 28 0" stroke={gold} />
            <path d="M18 23l4 1-4 1ZM30 23l-4 1 4 1Z" fill={ink} stroke="none" />
            <path d="M20 32c3 2 6 2 9 0" stroke={gold} strokeWidth="1.8" />
          </g>
        </svg>
      );
    case 'gem':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M15 12h18l7 12-16 15L8 24Z" fill={ink} fillOpacity="0.08" />
            <path d="M8 24h32M15 12l5 12 4 15 4-15 5-12" stroke={gold} strokeWidth="1.7" strokeOpacity="0.8" />
          </g>
        </svg>
      );
    case 'shield':
    default:
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" aria-hidden="true">
          <g {...g}>
            <path d="M24 8l14 5v11c0 9-14 16-14 16S10 33 10 24V13Z" fill={ink} fillOpacity="0.08" />
            <path d="M24 14v16M16 22h16" stroke={gold} />
          </g>
        </svg>
      );
  }
}

export default function AvatarBadge({ avatar = 'crown', size = 'md', isBot = false, className = '' }) {
  const opt = AVATAR_OPTIONS.find((a) => a.id === avatar) || AVATAR_OPTIONS[0];
  const sizeMap = {
    xs: 'w-7 h-7',
    sm: 'w-9 h-9',
    md: 'w-12 h-12',
    lg: 'w-16 h-16',
    xl: 'w-20 h-20',
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-[10px] bg-gradient-to-br ${opt.bg} ring-1 ${opt.ring} shrink-0 ${sizeMap[size] || sizeMap.md} ${className}`}
    >
      <AvatarSvg id={opt.id} ink={opt.ink} />
      {isBot && (
        <span
          title="AI Opponent"
          className="absolute -bottom-1.5 -right-1.5 rounded-[5px] border border-brown-500/55 bg-parchment px-1 py-px font-display text-[9px] font-bold tracking-[0.1em] text-brown-700"
        >
          AI
        </span>
      )}
    </div>
  );
}
