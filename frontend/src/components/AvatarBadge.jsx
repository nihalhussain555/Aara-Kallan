import React from 'react';
import { AVATAR_OPTIONS } from '../utils/constants';

function AvatarSvg({ id }) {
  switch (id) {
    case 'crown':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path
            d="M8 34L11 16L19 24L24 11L29 24L37 16L40 34H8Z"
            fill="#f5c542"
            stroke="#fef08a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="8" y="36" width="32" height="4" rx="2" fill="#d97706" />
          <circle cx="24" cy="10" r="2.2" fill="#fef08a" />
        </svg>
      );
    case 'tiger':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <circle cx="14" cy="14" r="5" fill="#f59e0b" />
          <circle cx="34" cy="14" r="5" fill="#f59e0b" />
          <circle cx="24" cy="26" r="14" fill="#fb923c" stroke="#fed7aa" strokeWidth="1.5" />
          <path d="M18 16L20 21M30 16L28 21M24 13V19" stroke="#451a03" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="19" cy="25" r="2" fill="#1e1b4b" />
          <circle cx="29" cy="25" r="2" fill="#1e1b4b" />
          <path d="M21 31L24 29L27 31L24 34Z" fill="#7c2d12" />
        </svg>
      );
    case 'peacock':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M24 10C15 10 9 18 9 27C9 33 15 38 24 38C33 38 39 33 39 27C39 18 33 10 24 10Z" fill="#0e7490" opacity="0.45" />
          <circle cx="24" cy="19" r="6" fill="#06b6d4" />
          <circle cx="15" cy="23" r="3" fill="#22d3ee" />
          <circle cx="33" cy="23" r="3" fill="#22d3ee" />
          <path d="M24 24L20 37H28L24 24Z" fill="#38bdf8" />
          <path d="M24 18L27 19L24 21Z" fill="#facc15" />
        </svg>
      );
    case 'elephant':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <ellipse cx="13" cy="23" rx="6" ry="9" fill="#8b5cf6" />
          <ellipse cx="35" cy="23" rx="6" ry="9" fill="#8b5cf6" />
          <circle cx="24" cy="23" r="10" fill="#a78bfa" />
          <path d="M24 26C24 32 22 36 27 37" stroke="#ddd6fe" strokeWidth="4" strokeLinecap="round" />
          <path d="M17 30C15 33 16 35 18 36M31 30C33 33 32 35 30 36" stroke="#fef3c7" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20" cy="21" r="1.8" fill="#1e1b4b" />
          <circle cx="28" cy="21" r="1.8" fill="#1e1b4b" />
        </svg>
      );
    case 'lotus':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M24 10C29 17 31 25 24 33C17 25 19 17 24 10Z" fill="#f472b6" />
          <path d="M14 17C19 20 22 27 21 34C14 31 11 23 14 17Z" fill="#ec4899" />
          <path d="M34 17C29 20 26 27 27 34C34 31 37 23 34 17Z" fill="#ec4899" />
          <path d="M10 35H38" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'lamp':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M24 8C27 12 27 16 24 18C21 16 21 12 24 8Z" fill="#fef08a" />
          <path d="M15 22H33L29 27H19L15 22Z" fill="#f59e0b" />
          <path d="M22 27H26V35H22V27Z" fill="#d97706" />
          <path d="M15 38H33L30 35H18L15 38Z" fill="#f5c542" />
        </svg>
      );
    case 'boat':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M8 29C14 35 34 35 41 26L43 17C39 24 33 27 24 27C16 27 11 25 8 29Z" fill="#2dd4bf" />
          <path d="M7 37C12 35 16 39 21 37C26 35 30 39 35 37C38 36 40 37 42 38" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'mask':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M12 14C16 9 32 9 36 14V26C36 34 24 40 24 40C24 40 12 34 12 26V14Z" fill="#ef4444" stroke="#fca5a5" strokeWidth="1.5" />
          <path d="M16 21L21 23L16 25Z" fill="#fef08a" />
          <path d="M32 21L27 23L32 25Z" fill="#fef08a" />
          <path d="M19 31C21 29 27 29 29 31" stroke="#fef08a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'gem':
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M15 13H33L40 22L24 38L8 22L15 13Z" fill="#38bdf8" stroke="#bae6fd" strokeWidth="1.8" />
          <path d="M8 22H40M15 13L20 22L24 38L28 22L33 13" stroke="#e0f2fe" strokeWidth="1.4" opacity="0.8" />
        </svg>
      );
    case 'shield':
    default:
      return (
        <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
          <path d="M24 9L37 14V24C37 32 24 39 24 39C24 39 11 32 11 24V14L24 9Z" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.8" />
          <path d="M24 14V34M16 22H32" stroke="#f5c542" strokeWidth="2.2" strokeLinecap="round" />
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
      className={`relative inline-flex items-center justify-center rounded-2xl bg-gradient-to-br ${opt.bg} ring-1 ${opt.ring} shadow-inner shrink-0 ${sizeMap[size] || sizeMap.md} ${className}`}
    >
      <AvatarSvg id={opt.id} />
      {isBot && (
        <span
          title="AI Opponent"
          className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-slate-900/95 border border-amber-400/50 text-[9px] font-bold tracking-wider text-amber-300 uppercase"
        >
          AI
        </span>
      )}
    </div>
  );
}
