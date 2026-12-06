import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Play, Shield, Cpu, Zap, Loader2 } from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import { AVATAR_OPTIONS, SCORING_PRESETS } from '../utils/constants';
import { emitAsync, saveSession } from '../utils/socket';

const DIFFICULTIES = [
  {
    id: 'easy',
    label: 'Easy',
    badge: 'Casual',
    icon: Shield,
    desc: 'Playful AI opponents who rely on intuition and sometimes miss subtle clues.',
  },
  {
    id: 'medium',
    label: 'Medium',
    badge: 'Balanced',
    icon: Cpu,
    desc: 'Sharp AI bots that remember cleared citizens and act on Police patrol tips.',
  },
  {
    id: 'hard',
    label: 'Hard',
    badge: 'Mastermind',
    icon: Zap,
    desc: 'Ruthless strategists who cross-reference warrants, interrogations, and escape patterns.',
  },
];

export default function PlayAIPage({ onRoomJoined, showToast }) {
  const navigate = useNavigate();

  const [playerName, setPlayerName] = useState('');
  const [avatar, setAvatar] = useState('tiger');
  const [playerCount, setPlayerCount] = useState(4);
  const [difficulty, setDifficulty] = useState('medium');
  const [totalRounds, setTotalRounds] = useState(5);
  const [presetKey, setPresetKey] = useState('classic');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleStartAIMatch(e) {
    e.preventDefault();
    setErrorMsg('');
    if (playerName.trim().length < 2) {
      setErrorMsg('Please enter your player name (at least 2 characters).');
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
        turnTimerSeconds: 25,
        actionTimerSeconds: 15,
        scoring: SCORING_PRESETS[presetKey].scoring,
      },
    });

    if (!createRes.ok) {
      setLoading(false);
      setErrorMsg(createRes.error || 'Could not start AI match.');
      return;
    }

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
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/25 text-amber-300 text-xs font-bold">
          <Bot className="w-3.5 h-3.5" />
          <span>Solo Practice & Strategy • Zero External APIs</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Play with AI</h1>
        <p className="text-slate-400 text-sm sm:text-base max-w-xl mx-auto">
          Face off against Kerala-inspired AI personalities using the exact same Kallan Police
          rules as multiplayer.
        </p>
      </div>

      <form
        onSubmit={handleStartAIMatch}
        className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-6 sm:p-8 space-y-6"
      >
        {/* Name & Avatar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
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
              className="w-full px-4 py-3 rounded-xl bg-slate-950/80 border border-white/15 text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-amber-300">
              Your Avatar
            </span>
            <div className="flex flex-wrap gap-2">
              {AVATAR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  aria-label={opt.label}
                  onClick={() => setAvatar(opt.id)}
                  className={`p-1 rounded-2xl transition cursor-pointer ${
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[4, 6, 8, 10].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setPlayerCount(count)}
                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                  playerCount === count
                    ? 'bg-amber-400/15 border-amber-400 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                <div className="font-display text-xl font-bold text-amber-300">{count} Players</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {count === 4 ? '4 Core Roles' : `4 Core + ${count - 4} Praja`}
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {DIFFICULTIES.map((diff) => {
              const Icon = diff.icon;
              const selected = difficulty === diff.id;
              return (
                <button
                  key={diff.id}
                  type="button"
                  onClick={() => setDifficulty(diff.id)}
                  className={`p-4 rounded-xl border text-left transition cursor-pointer ${
                    selected
                      ? 'bg-amber-400/15 border-amber-400 text-white'
                      : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2 font-bold text-white">
                      <Icon className="w-4 h-4 text-amber-300" />
                      {diff.label}
                    </div>
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-amber-200 font-semibold">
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Number of Rounds
            </label>
            <select
              value={totalRounds}
              onChange={(e) => setTotalRounds(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
            >
              {[3, 5, 7, 10].map((r) => (
                <option key={r} value={r}>
                  {r} Rounds
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Scoring Preset
            </label>
            <select
              value={presetKey}
              onChange={(e) => setPresetKey(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
            >
              {Object.values(SCORING_PRESETS).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label} ({p.description})
                </option>
              ))}
            </select>
          </div>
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
          className="w-full py-4 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 transition shadow-xl shadow-amber-500/20 cursor-pointer"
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
