import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Play, Shield, Cpu, Zap, Loader2 } from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import PhaseTimerSelector from '../components/PhaseTimerSelector';
import RoundSelector from '../components/RoundSelector';
import {
  AVATAR_OPTIONS,
  DEFAULT_PHASE_TIMERS,
  ROLE_POINTS_PRESETS,
} from '../utils/constants';
import { emitAsync, saveSession } from '../utils/socket';
import { getProfile, saveProfile } from '../utils/profile';
import { OFFLINE_ACTION_MESSAGE } from '../utils/pwa';

const DIFFICULTIES = [
  {
    id: 'easy',
    label: 'Easy',
    badge: 'Casual',
    icon: Shield,
    desc: 'AI choosers pick any sealed chit at random and waste plenty of searches on the Praja.',
  },
  {
    id: 'medium',
    label: 'Medium',
    badge: 'Balanced',
    icon: Cpu,
    desc: 'AI choosers obey the Police warrant whenever one is issued, but still doubt it sometimes.',
  },
  {
    id: 'hard',
    label: 'Hard',
    badge: 'Mastermind',
    icon: Zap,
    desc: 'AI choosers always follow the warrant, decide faster, and corner the Kallan in fewer searches.',
  },
];

export default function PlayAIPage({ onRoomJoined, showToast }) {
  const navigate = useNavigate();

  const [playerName, setPlayerName] = useState(() => getProfile().name);
  const [avatar, setAvatar] = useState(() => getProfile().avatar || 'tiger');
  const [playerCount, setPlayerCount] = useState(4);
  const [difficulty, setDifficulty] = useState('medium');
  const [totalRounds, setTotalRounds] = useState(5);
  const [roundsValid, setRoundsValid] = useState(true);
  const [roundsError, setRoundsError] = useState('');
  const [presetKey, setPresetKey] = useState('classic');
  const [phaseTimers, setPhaseTimers] = useState(DEFAULT_PHASE_TIMERS);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleStartAIMatch(e) {
    e.preventDefault();
    setErrorMsg('');
    if (playerName.trim().length < 2) {
      setErrorMsg('Please enter your player name (at least 2 characters).');
      return;
    }
    if (!roundsValid) {
      setErrorMsg(roundsError || 'Enter a valid round count between 1 and 50.');
      return;
    }
    if (!navigator.onLine) {
      setErrorMsg(OFFLINE_ACTION_MESSAGE);
      return;
    }

    setLoading(true);
    const createRes = await emitAsync('create_room', {
      playerName: playerName.trim(),
      avatar,
      mode: 'ai',
      aiConfig: {
        playerCount,
        difficulty,
      },
      settings: {
        totalRounds,
        phaseTimers,
        rolePoints: ROLE_POINTS_PRESETS[presetKey].points,
      },
    });

    if (!createRes.ok) {
      setLoading(false);
      setErrorMsg(createRes.error || 'Could not start AI match.');
      return;
    }

    saveProfile({ name: playerName.trim(), avatar });
    saveSession({
      roomCode: createRes.roomCode,
      playerId: createRes.playerId,
      reconnectToken: createRes.reconnectToken,
    });
    onRoomJoined(createRes.room);

    const startRes = await emitAsync('start_game', {});
    setLoading(false);

    if (!startRes.ok) {
      setErrorMsg(startRes.error || 'Could not start AI round.');
      return;
    }

    showToast(`Match started against ${playerCount - 1} ${difficulty.toUpperCase()} AI opponents!`, 'success');
    navigate(`/game/${createRes.roomCode}`);
  }

  return (
    <div className="max-w-4xl mx-auto px-3 xs:px-4 sm:px-6 py-6 xs:py-8 sm:py-10 space-y-5 xs:space-y-6 sm:space-y-8">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/25 text-amber-300 text-[11px] xs:text-xs font-bold">
          <Bot className="w-3.5 h-3.5" />
          <span>Solo Practice & Strategy • Zero External APIs</span>
        </div>
        <h1 className="font-display t-page font-bold text-white">Play with AI</h1>
        <p className="text-slate-400 text-[13px] sm:text-base max-w-xl mx-auto">
          Face off against Kerala-inspired AI personalities using the exact same Kallan Police
          rules as multiplayer.
        </p>
      </div>

      <form
        onSubmit={handleStartAIMatch}
        className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 sm:p-8 space-y-5 xs:space-y-6"
      >
        {/* Name & Avatar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2 min-w-0">
            <label
              htmlFor="ai-player-name"
              className="block text-xs font-bold uppercase tracking-wider text-amber-300"
            >
              Your Name
            </label>
            <input
              id="ai-player-name"
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Enter your name..."
              autoComplete="nickname"
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-950/80 border border-white/15 text-base sm:text-[15px] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <span className="block text-xs font-bold uppercase tracking-wider text-amber-300">
              Your Avatar
            </span>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {AVATAR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  aria-label={opt.label}
                  aria-pressed={avatar === opt.id}
                  onClick={() => setAvatar(opt.id)}
                  className={`w-11 h-11 sm:w-auto sm:h-auto p-1 rounded-2xl grid place-items-center transition cursor-pointer ${
                    avatar === opt.id
                      ? 'ring-2 ring-amber-400 bg-amber-400/15 scale-105'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <AvatarBadge avatar={opt.id} size="sm" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Player Count */}
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <span className="block text-xs font-bold uppercase tracking-wider text-amber-300">
            Table Size (You + AI Opponents)
          </span>
          <div className="grid grid-cols-2 xs:grid-cols-4 gap-2 sm:gap-3">
            {[4, 6, 8, 10].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setPlayerCount(count)}
                aria-pressed={playerCount === count}
                className={`p-2.5 xs:p-3 rounded-xl border text-left transition cursor-pointer ${
                  playerCount === count
                    ? 'bg-amber-400/15 border-amber-400 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                <div className="font-display text-[15px] xs:text-base sm:text-xl font-bold text-amber-300 whitespace-nowrap">
                  {count} Players
                </div>
                <div className="text-[11px] xs:text-xs text-slate-400 mt-0.5 leading-snug">
                  {count === 4 ? 'Raja · Rani · Police · Kallan' : `Ladder + ${count - 5} sealed decoy${count - 5 === 1 ? '' : 's'}`}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* AI Difficulty */}
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <span className="block text-xs font-bold uppercase tracking-wider text-amber-300">
            AI Difficulty
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            {DIFFICULTIES.map((diff) => {
              const Icon = diff.icon;
              const selected = difficulty === diff.id;
              return (
                <button
                  key={diff.id}
                  type="button"
                  onClick={() => setDifficulty(diff.id)}
                  aria-pressed={selected}
                  className={`p-3.5 xs:p-4 rounded-xl border text-left transition cursor-pointer ${
                    selected
                      ? 'bg-amber-400/15 border-amber-400 text-white'
                      : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 font-bold text-white min-w-0">
                      <Icon className="w-4 h-4 text-amber-300 shrink-0" />
                      {diff.label}
                    </div>
                    <span className="text-[10px] xs:text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-amber-200 font-semibold whitespace-nowrap shrink-0">
                      {diff.badge}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{diff.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Match Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 pt-2 border-t border-white/10">
          <div className="min-w-0">
            <RoundSelector
              label="Number of Rounds"
              value={totalRounds}
              onChange={setTotalRounds}
              onValidityChange={(valid, msg) => {
                setRoundsValid(valid);
                setRoundsError(msg);
              }}
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Rank Points Preset
            </label>
            <select
              value={presetKey}
              onChange={(e) => setPresetKey(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-amber-400"
            >
              {Object.values(ROLE_POINTS_PRESETS).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label} ({p.description})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Phase Countdowns */}
        <div className="pt-2 border-t border-white/10">
          <PhaseTimerSelector
            settings={{ phaseTimers }}
            onChange={(patch) => setPhaseTimers(patch.phaseTimers)}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-sm"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn-action btn-action-lg bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 hover:brightness-110 disabled:opacity-50 transition shadow-xl shadow-amber-500/20 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Assembling Royal Court...
            </>
          ) : (
            <>
              <Play className="w-5 h-5" />
              Start AI Match
            </>
          )}
        </button>
      </form>
    </div>
  );
}
