import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Check,
  Share2,
  Crown,
  Users,
  Play,
  LogOut,
  CheckCircle2,
  Clock,
  Sliders,
  Loader2,
} from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import RoundSelector from '../components/RoundSelector';
import { SCORING_PRESETS } from '../utils/constants';
import { clearSession, emitAsync } from '../utils/socket';

export default function LobbyPage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!room) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-amber-400 mx-auto" />
        <p className="text-slate-300 text-sm">Restoring your royal Durbar lobby...</p>
      </div>
    );
  }

  const me = room.players.find((p) => p.id === room.viewerId);
  const isHost = room.hostId === room.viewerId;
  const isLobby = room.status === 'LOBBY';
  const unreadyGuests = room.players.filter((p) => !p.isBot && p.id !== room.hostId && !p.ready);
  const enoughPlayers = room.players.length >= 4;
  const canStart = isHost && isLobby && enoughPlayers && unreadyGuests.length === 0;

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      showToast(`Room code ${room.code} copied!`, 'success');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast('Copy failed — share the code manually.', 'error');
    }
  }

  async function copyInviteLink() {
    const url = `${window.location.origin}/friends?join=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showToast('Invite link copied to clipboard!', 'success');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('Could not copy link.', 'error');
    }
  }

  async function handleToggleReady() {
    if (!me || isHost) return;
    setBusy(true);
    const res = await emitAsync('player_ready', { ready: !me.ready });
    setBusy(false);
    if (!res.ok) showToast(res.error || 'Could not update ready state.', 'error');
  }

  async function handleStartGame() {
    if (!canStart) return;
    setBusy(true);
    const res = await emitAsync('start_game', {});
    setBusy(false);
    if (!res.ok) showToast(res.error || 'Failed to start game.', 'error');
  }

  async function handleLeave() {
    await emitAsync('leave_room', {});
    clearSession();
    onRoomCleared();
    navigate('/');
  }

  async function handleSettingChange(patch) {
    if (!isHost || !isLobby) return;
    const nextSettings = {
      ...room.settings,
      ...patch,
    };
    const res = await emitAsync('update_settings', { settings: nextSettings });
    if (!res.ok) showToast(res.error || 'Could not update settings.', 'error');
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Room Code Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0e1730] via-[#090f20] to-[#060a16] kasavu-border p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center md:text-left">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-xs font-bold">
              <Users className="w-3.5 h-3.5" />
              <span>Waiting Lobby • {room.players.length}/10 Players</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/15 text-slate-200 text-xs font-bold">
              <span>
                {room.settings.totalRounds}{' '}
                {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'}
              </span>
            </div>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Royal Durbar Room
          </h1>
          <p className="text-sm text-slate-400">
            Invite 4 to 10 friends using this private room code. Host starts once everyone is ready.
          </p>
        </div>

        <div className="flex flex-col items-center gap-3 bg-slate-950/80 border border-amber-400/35 rounded-2xl px-6 py-4 min-w-[250px]">
          <span className="text-[11px] uppercase tracking-[0.25em] text-slate-400 font-semibold">
            Room Code
          </span>
          <div className="font-display text-3xl sm:text-4xl font-extrabold tracking-[0.3em] text-amber-300 pl-2">
            {room.code}
          </div>
          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={copyRoomCode}
              className="flex-1 px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-amber-400/25 transition cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={copyInviteLink}
              className="flex-1 px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-white/10 transition cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Player Roster */}
        <div className="lg:col-span-8 rounded-2xl bg-[#0b1224]/95 kasavu-border p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              Joined Players ({room.players.length}/10)
            </h2>
            <span className="text-xs text-slate-400">Minimum 4 required</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {room.players.map((p) => {
              const isMe = p.id === room.viewerId;
              return (
                <div
                  key={p.id}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                    isMe
                      ? 'bg-amber-400/10 border-amber-400/40'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge avatar={p.avatar} size="md" isBot={p.isBot} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white text-sm truncate">{p.name}</span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-200 font-semibold">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-xs">
                        {p.isHost ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                            <Crown className="w-3 h-3" /> Host
                          </span>
                        ) : (
                          <span className="text-slate-400">Guest</span>
                        )}
                        {!p.connected && (
                          <span className="text-rose-300 font-medium">• Reconnecting...</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {p.isHost || p.ready ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 border border-white/10 text-slate-400 text-xs font-semibold shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      Waiting
                    </span>
                  )}
                </div>
              );
            })}

            {Array.from({ length: Math.max(0, 4 - room.players.length) }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="p-3.5 rounded-xl border border-dashed border-white/10 bg-white/[0.01] flex items-center justify-center text-xs text-slate-500 h-[74px]"
              >
                Waiting for player to join...
              </div>
            ))}
          </div>
        </div>

        {/* Settings & Action Controls */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Sliders className="w-4 h-4" />
                Match Settings
              </h3>
              {!isHost && <span className="text-[11px] text-slate-400">Host only</span>}
            </div>

            <div className="space-y-3 text-sm">
              <RoundSelector
                label="Rounds"
                value={room.settings.totalRounds}
                disabled={!isHost || !isLobby}
                requireExplicitApply
                onChange={(totalRounds) => handleSettingChange({ totalRounds })}
              />

              <div>
                <label className="block text-xs text-slate-400 mb-1">Turn Countdown</label>
                <select
                  disabled={!isHost || !isLobby}
                  value={room.settings.turnTimerSeconds}
                  onChange={(e) =>
                    handleSettingChange({ turnTimerSeconds: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white disabled:opacity-70"
                >
                  {[15, 25, 35, 45].map((s) => (
                    <option key={s} value={s}>
                      {s} seconds
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Scoring Mode</label>
                <select
                  disabled={!isHost || !isLobby}
                  value={
                    Object.values(SCORING_PRESETS).find(
                      (p) => p.scoring.kallanEscape === room.settings.scoring.kallanEscape
                    )?.key || 'classic'
                  }
                  onChange={(e) =>
                    handleSettingChange({
                      scoring: SCORING_PRESETS[e.target.value].scoring,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white disabled:opacity-70"
                >
                  {Object.values(SCORING_PRESETS).map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-5 space-y-3">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart || busy}
                  onClick={handleStartGame}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  Start Game
                </button>
                {!enoughPlayers && (
                  <p className="text-xs text-amber-200/80 text-center">
                    Need {4 - room.players.length} more player(s) to start (min 4).
                  </p>
                )}
                {enoughPlayers && unreadyGuests.length > 0 && (
                  <p className="text-xs text-amber-200/80 text-center">
                    Waiting for {unreadyGuests.map((u) => u.name).join(', ')} to get ready.
                  </p>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleReady}
                className={`w-full py-3.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                  me?.ready
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                    : 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:brightness-110'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {me?.ready ? 'Ready! (Click to Unready)' : 'Mark Myself Ready'}
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              className="w-full py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-rose-500/15 hover:border-rose-500/35 hover:text-rose-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
