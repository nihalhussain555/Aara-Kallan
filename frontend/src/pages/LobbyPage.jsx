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
import PhaseTimerSelector from '../components/PhaseTimerSelector';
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
    <div className="max-w-5xl mx-auto px-3 xs:px-4 sm:px-6 py-4 xs:py-6 sm:py-8 space-y-4 xs:space-y-5 sm:space-y-6">
      {/* Room Code Banner */}
      <div className="rounded-2xl xs:rounded-3xl bg-gradient-to-br from-[#0e1730] via-[#090f20] to-[#060a16] kasavu-border p-4 xs:p-5 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-4 xs:gap-5 sm:gap-6">
        <div className="space-y-2 text-center md:text-left w-full min-w-0">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-[11px] xs:text-xs font-bold">
              <Users className="w-3.5 h-3.5" />
              <span>Waiting Lobby • {room.players.length}/10 Players</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-slate-200 text-[11px] xs:text-xs font-bold whitespace-nowrap">
              <span>
                {room.settings.totalRounds}{' '}
                {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'}
              </span>
            </div>
          </div>
          <h1 className="font-display t-page font-bold text-white">Royal Durbar Room</h1>
          <p className="text-[13px] sm:text-sm text-slate-400">
            Invite 4 to 10 friends using this private room code. Host starts once everyone is ready.
          </p>
        </div>

        <div className="w-full md:w-auto md:min-w-[250px] flex flex-col items-center gap-2.5 bg-slate-950/80 border border-amber-400/35 rounded-2xl px-3 xs:px-5 sm:px-6 py-4">
          <span className="text-[11px] uppercase tracking-[0.25em] text-slate-400 font-semibold">
            Room Code
          </span>
          {/* select-all lets a long-press grab the whole code in one tap. */}
          <div
            className="font-display t-roomcode font-extrabold tracking-[0.18em] sm:tracking-[0.3em] text-amber-300 pl-1 sm:pl-2 selectable-code"
            title="Tap to select the room code"
          >
            {room.code}
          </div>
          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={copyRoomCode}
              className="flex-1 min-h-[44px] px-2 xs:px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-200 text-[13px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap hover:bg-amber-400/25 transition cursor-pointer"
            >
              {copiedCode ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={copyInviteLink}
              className="flex-1 min-h-[44px] px-2 xs:px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-200 text-[13px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap hover:bg-white/10 transition cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4 shrink-0" /> : <Share2 className="w-4 h-4 shrink-0" />}
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 xs:gap-5 sm:gap-6 items-start">
        {/* On a phone the Ready / Start control comes first, so nobody has to
            scroll past ten player cards to begin the match. */}
        <div className="order-1 lg:order-none lg:col-span-4 lg:col-start-9 lg:row-start-1">
          <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 space-y-3">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart || busy}
                  onClick={handleStartGame}
                  className="btn-action bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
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
                className={`btn-action transition cursor-pointer ${
                  me?.ready
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                    : 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:brightness-110'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {me?.ready ? 'Ready! (Click to Unready)' : 'Mark Myself Ready'}
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              className="btn-action bg-white/5 border border-white/10 text-slate-300 text-xs font-semibold hover:bg-rose-500/15 hover:border-rose-500/35 hover:text-rose-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </button>
          </div>
        </div>

        {/* Player Roster */}
        <div className="order-2 lg:order-none lg:col-span-8 lg:col-start-1 lg:row-start-1 lg:row-span-2 rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="font-display t-card font-bold text-white flex items-center gap-2">
              Joined Players ({room.players.length}/10)
            </h2>
            <span className="text-[11px] xs:text-xs text-slate-400">Minimum 4 required</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {room.players.map((p) => {
              const isMe = p.id === room.viewerId;
              return (
                <div
                  key={p.id}
                  className={`p-3 xs:p-3.5 rounded-xl border flex items-center justify-between gap-2 xs:gap-3 ${
                    isMe
                      ? 'bg-amber-400/10 border-amber-400/40'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 xs:gap-3 min-w-0">
                    <AvatarBadge avatar={p.avatar} size="md" isBot={p.isBot} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-white text-[13px] xs:text-sm truncate">
                          {p.name}
                        </span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-200 font-semibold shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] xs:text-xs">
                        {p.isHost ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-semibold whitespace-nowrap">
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
                    <span className="inline-flex items-center gap-1 px-2 xs:px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] xs:text-xs font-bold shrink-0 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 xs:px-2.5 py-1 rounded-full bg-slate-800 border border-white/10 text-slate-400 text-[11px] xs:text-xs font-semibold shrink-0 whitespace-nowrap">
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
                className="px-3 py-4 rounded-xl border border-dashed border-white/10 bg-white/[0.01] flex items-center justify-center text-center text-xs text-slate-500 min-h-[74px]"
              >
                Waiting for player to join...
              </div>
            ))}
          </div>
        </div>

        {/* Settings & Action Controls */}
        <div className="order-3 lg:order-none lg:col-span-4 lg:col-start-9 lg:row-start-2 space-y-4">
          <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[13px] xs:text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Sliders className="w-4 h-4 shrink-0" />
                Match Settings
              </h3>
              {!isHost && <span className="text-[11px] text-slate-400 whitespace-nowrap">Host only</span>}
            </div>

            <div className="space-y-3 text-sm">
              <RoundSelector
                label="Rounds"
                value={room.settings.totalRounds}
                disabled={!isHost || !isLobby}
                requireExplicitApply
                onChange={(totalRounds) => handleSettingChange({ totalRounds })}
              />

              <PhaseTimerSelector
                settings={room.settings}
                disabled={!isHost || !isLobby}
                onChange={handleSettingChange}
              />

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
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-base sm:text-sm text-white disabled:opacity-70"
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
        </div>
      </div>
    </div>
  );
}
