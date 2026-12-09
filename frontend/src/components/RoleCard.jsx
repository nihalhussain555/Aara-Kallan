import React from 'react';
import { ROLE_UI, roleUiFor } from '../utils/constants';

/**
 * Emblem for a host-authored role: the royal seal drawn in that role's own accent, so a
 * custom chit is recognisable at a glance without pretending to be one of the five.
 */
export function CustomRoleSeal({ className = 'w-20 h-20', accent = '#a78bfa' }) {
  return (
    <svg viewBox="0 0 96 96" className={className} fill="none">
      <circle cx="48" cy="48" r="42" fill={accent} opacity="0.18" />
      <path
        d="M48 14L72 26V48C72 66 48 82 48 82C48 82 24 66 24 48V26L48 14Z"
        fill="#0b1224"
        stroke={accent}
        strokeWidth="2.8"
      />
      <path
        d="M48 30L60 44L48 66L36 44L48 30Z"
        fill={accent}
        opacity="0.25"
        stroke={accent}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="45" r="4.5" fill={accent} />
    </svg>
  );
}

export function RoleIllustration({ role, className = 'w-20 h-20', customRoles = [] }) {
  switch (role) {
    case 'RAJA':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none">
          <circle cx="48" cy="48" r="42" fill="url(#rajaGlow)" opacity="0.3" />
          <path d="M22 64L27 33L39 45L48 24L57 45L69 33L74 64H22Z" fill="#f5c542" stroke="#fef08a" strokeWidth="2.5" strokeLinejoin="round" />
          <rect x="22" y="66" width="52" height="8" rx="4" fill="#b45309" stroke="#f5c542" strokeWidth="1.5" />
          <circle cx="48" cy="21" r="4" fill="#fef08a" />
          <circle cx="26" cy="31" r="3" fill="#fef08a" />
          <circle cx="70" cy="31" r="3" fill="#fef08a" />
          <circle cx="48" cy="54" r="4.5" fill="#dc2626" stroke="#fef08a" strokeWidth="1.5" />
          <defs>
            <radialGradient id="rajaGlow">
              <stop offset="0%" stopColor="#f5c542" />
              <stop offset="100%" stopColor="transparent" />
            </radialGradient>
          </defs>
        </svg>
      );
    case 'RANI':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none">
          <circle cx="48" cy="48" r="42" fill="#ec4899" opacity="0.22" />
          <path d="M24 60L28 32L39 42L48 24L57 42L68 32L72 60H24Z" fill="#f472b6" stroke="#fbcfe8" strokeWidth="2.4" strokeLinejoin="round" />
          <rect x="24" y="62" width="48" height="7" rx="3.5" fill="#831843" stroke="#fbcfe8" strokeWidth="1.5" />
          <circle cx="48" cy="21" r="3.6" fill="#fbcfe8" />
          <circle cx="27" cy="29" r="2.8" fill="#fbcfe8" />
          <circle cx="69" cy="29" r="2.8" fill="#fbcfe8" />
          <path d="M36 74C36 68 41 66 48 66C55 66 60 68 60 74" stroke="#f9a8d4" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="48" cy="47" r="5" fill="#a21caf" stroke="#fbcfe8" strokeWidth="1.8" />
        </svg>
      );
    case 'MANTRI':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none">
          <circle cx="48" cy="48" r="42" fill="#4f46e5" opacity="0.22" />
          <path d="M26 30H70V70C70 73 67 76 64 76H32C29 76 26 73 26 70V30Z" fill="#1e1b4b" stroke="#818cf8" strokeWidth="2.5" />
          <path d="M22 30C22 23 28 20 34 20H62C68 20 74 23 74 30H22Z" fill="#6366f1" />
          <path d="M35 42H61M35 51H57M35 60H50" stroke="#c7d2fe" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="63" cy="63" r="9" fill="#f5c542" stroke="#fef08a" strokeWidth="2" />
          <path d="M60 63L62 65.5L66.5 60.5" stroke="#1e1b4b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'POLICE':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none">
          <circle cx="48" cy="48" r="42" fill="#06b6d4" opacity="0.2" />
          <path d="M48 16L74 26V47C74 63 48 79 48 79C48 79 22 63 22 47V26L48 16Z" fill="#0f172a" stroke="#22d3ee" strokeWidth="2.8" />
          <circle cx="45" cy="44" r="11" stroke="#67e8f9" strokeWidth="2.8" fill="#164e63" />
          <path d="M53 52L63 62" stroke="#f5c542" strokeWidth="4" strokeLinecap="round" />
          <circle cx="45" cy="44" r="4" fill="#22d3ee" />
        </svg>
      );
    case 'KALLAN':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none">
          <circle cx="48" cy="48" r="42" fill="#e11d48" opacity="0.24" />
          <path d="M26 42C26 27 36 18 48 18C60 18 70 27 70 42V66C70 72 62 77 48 77C34 77 26 72 26 66V42Z" fill="#1f1218" stroke="#fb7185" strokeWidth="2.5" />
          <path d="M24 38H72V50C66 53 60 54 48 54C36 54 30 53 24 50V38Z" fill="#090d16" />
          <path d="M35 43L43 45L35 47Z" fill="#fb7185" />
          <path d="M61 43L53 45L61 47Z" fill="#fb7185" />
          <path d="M34 62C40 67 56 67 62 62" stroke="#fda4af" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'PRAJA':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none">
          <circle cx="48" cy="48" r="42" fill="#10b981" opacity="0.2" />
          <circle cx="48" cy="34" r="12" fill="#34d399" stroke="#a7f3d0" strokeWidth="2" />
          <path d="M26 74C26 58 36 50 48 50C60 50 70 58 70 74" fill="#065f46" stroke="#34d399" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M48 20L53 26L48 24L43 26L48 20Z" fill="#f5c542" />
        </svg>
      );
    default:
      return (
        <CustomRoleSeal
          className={className}
          accent={roleUiFor(role, customRoles)?.accent}
        />
      );
  }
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

  return (
    <div
      className={`${className} rounded-2xl border ${ui.border} bg-gradient-to-br ${ui.gradient} p-4 shadow-2xl flex flex-col items-center justify-between overflow-hidden`}
    >
      <div className="w-full flex items-center justify-between text-[10px] uppercase tracking-widest font-bold">
        <span className={`px-2 py-0.5 rounded-full border ${ui.badge}`}>{ui.name}</span>
        {ui.isCustom ? (
          <span className="text-slate-400">Host role</span>
        ) : (
          <span className="font-ml text-amber-200/90 font-semibold normal-case">{ui.malayalam}</span>
        )}
      </div>

      <div className="flex flex-col items-center text-center my-auto">
        <RoleIllustration
          role={role}
          customRoles={customRoles}
          className={`role-art ${compact ? 'w-14 h-14' : 'w-24 h-24 animate-float-slow'}`}
        />
        <h3 className={`font-display font-bold text-white tracking-wide ${compact ? 'text-base mt-1' : 'text-xl sm:text-2xl mt-2'}`}>
          {ui.name}
        </h3>
        {!compact && (
          <>
            <p className="text-xs font-semibold text-amber-300/90 mt-0.5">{ui.subtitle}</p>
            <p className="text-xs text-slate-300 mt-2.5 leading-relaxed line-clamp-3">
              {ui.description}
            </p>
          </>
        )}
      </div>

      <div className="w-full pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
        <span className="text-slate-400">Reward</span>
        <span className="font-semibold text-amber-300">{ui.pointsLabel}</span>
      </div>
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
        {/* Card Back (Mystery Seal) */}
        <div className="absolute inset-0 backface-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#0c1428] via-[#080d1a] to-[#04060e] p-3 shadow-2xl flex flex-col items-center justify-between overflow-hidden">
          <div className="w-full h-1.5 rounded-full kasavu-stripe opacity-80" />
          <div className="flex flex-col items-center text-center gap-2 my-auto">
            <div className="w-14 h-14 rounded-full border border-amber-400/40 bg-amber-400/10 flex items-center justify-center shadow-inner">
              <span className="font-display text-2xl font-bold text-amber-300">?</span>
            </div>
            <p className="font-ml text-sm font-bold text-amber-300/90">ആരാ കള്ളൻ?</p>
            <p className="text-[11px] uppercase tracking-[0.2em] text-slate-400 font-semibold">
              {hiddenLabel}
            </p>
            {peekHint && (
              <span className="mt-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-[10px] text-amber-200">
                {peekHint}
              </span>
            )}
          </div>
          <div className="w-full h-1.5 rounded-full kasavu-stripe opacity-80" />
        </div>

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
