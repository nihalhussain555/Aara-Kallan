import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Check,
  Share2,
  Crown,
  Bot,
  Users,
  Play,
  LogOut,
  CheckCircle2,
  Clock,
  Sliders,
  Loader2,
  Lock,
  Pencil,
  Plus,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import PhaseTimerSelector from '../components/PhaseTimerSelector';
import RoundSelector from '../components/RoundSelector';
import ScoringPanel from '../components/ScoringPanel';
import {
  CUSTOM_ROLE_NAME_MAX,
  CUSTOM_ROLE_NAME_MIN,
  CUSTOM_ROLE_POINTS_MAX,
  CUSTOM_ROLE_POINTS_MIN,
  MAX_CUSTOM_ROLES,
  MAX_PLAYERS,
  MIN_HUMAN_PLAYERS,
  MIN_PLAYERS,
  RESERVED_ROLE_NAMES,
  roleUiFor,
} from '../utils/constants';
import { clearSession, emitAsync } from '../utils/socket';

const EMPTY_ROLE_DRAFT = { id: null, name: '', points: '' };

/**
 * Mirrors the backend's rules so the host hears about a clash before a round trip. The
 * server repeats every one of these checks — this is courtesy, not enforcement.
 */
function validateRoleDraft(draft, roles, editingId) {
  const name = String(draft.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < CUSTOM_ROLE_NAME_MIN || name.length > CUSTOM_ROLE_NAME_MAX) {
    return `Role name needs ${CUSTOM_ROLE_NAME_MIN} to ${CUSTOM_ROLE_NAME_MAX} characters.`;
  }
  if (RESERVED_ROLE_NAMES.has(name.toLowerCase())) {
    return `${name} is a royal court role — choose another name.`;
  }
  if (String(draft.points ?? '').trim() === '') {
    return 'Enter how many points this role scores.';
  }
  const points = Number(draft.points);
  if (
    !Number.isInteger(points) ||
    points < CUSTOM_ROLE_POINTS_MIN ||
    points > CUSTOM_ROLE_POINTS_MAX
  ) {
    return `Points must be a whole number from ${CUSTOM_ROLE_POINTS_MIN} to ${CUSTOM_ROLE_POINTS_MAX}.`;
  }
  const others = roles.filter((r) => r.id !== editingId);
  const nameTwin = others.find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (nameTwin) return `A role named ${nameTwin.name} already exists in this room.`;
  const pointsTwin = others.find((r) => r.points === points);
  if (pointsTwin) {
    return `${pointsTwin.name} already scores ${points} points — every role needs its own value.`;
  }
  if (!editingId && roles.length >= MAX_CUSTOM_ROLES) {
    return `A room can hold at most ${MAX_CUSTOM_ROLES} custom roles.`;
  }
  return '';
}

export default function LobbyPage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [roleDraft, setRoleDraft] = useState(EMPTY_ROLE_DRAFT);
  const [roleError, setRoleError] = useState('');
  const [roleBusy, setRoleBusy] = useState(false);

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
  // The server tops a short court up with AI on start, but AI seats never count as the
  // second real player a friends room needs — so mirror that split instead of hiding it.
  const humanCount = room.players.filter((p) => !p.isBot).length;
  const humansStillNeeded = Math.max(0, MIN_HUMAN_PLAYERS - humanCount);
  const isSoloRoom = room.mode === 'ai';
  const aiFillCount = Math.max(0, MIN_PLAYERS - room.players.length);
  const canStart =
    isHost && isLobby && unreadyGuests.length === 0 && (isSoloRoom || humansStillNeeded === 0);
  const customRoles = room.customRoles || [];
  /** Roles are written in the lobby and frozen the moment the match begins. */
  const canEditRoles = isHost && isLobby;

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

  function resetRoleDraft() {
    setRoleDraft(EMPTY_ROLE_DRAFT);
    setRoleError('');
  }

  async function handleSaveRole(event) {
    event.preventDefault();
    if (!canEditRoles) return;
    const error = validateRoleDraft(roleDraft, customRoles, roleDraft.id);
    if (error) {
      setRoleError(error);
      return;
    }
    const name = String(roleDraft.name).trim().replace(/\s+/g, ' ');
    const payload = { id: roleDraft.id, name, points: Number(roleDraft.points) };

    setRoleBusy(true);
    const res = await emitAsync('custom_role_save', payload);
    setRoleBusy(false);
    if (!res.ok) {
      // The server holds the final word on uniqueness, so surface its reason as-is.
      setRoleError(res.error || 'Could not save the custom role.');
      return;
    }
    resetRoleDraft();
    showToast(payload.id ? `${name} updated.` : `${name} joined the court!`, 'success');
  }

  async function handleRemoveRole(role) {
    if (!canEditRoles) return;
    setRoleBusy(true);
    const res = await emitAsync('custom_role_remove', { roleId: role.id });
    setRoleBusy(false);
    if (!res.ok) {
      setRoleError(res.error || 'Could not remove the custom role.');
      return;
    }
    if (roleDraft.id === role.id) resetRoleDraft();
    showToast(`${role.name} removed from the court.`, 'info');
  }

  return (
    <div className="max-w-5xl mx-auto px-3 xs:px-4 sm:px-6 py-4 xs:py-6 sm:py-8 space-y-4 xs:space-y-5 sm:space-y-6">
      {/* Room Code Banner */}
      <div className="rounded-2xl xs:rounded-3xl bg-gradient-to-br from-[#0e1730] via-[#090f20] to-[#060a16] kasavu-border p-4 xs:p-5 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-4 xs:gap-5 sm:gap-6">
        <div className="space-y-2 text-center md:text-left w-full min-w-0">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-[11px] xs:text-xs font-bold">
              <Users className="w-3.5 h-3.5" />
              <span>Waiting Lobby • {room.players.length}/{MAX_PLAYERS} Players</span>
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
            {isSoloRoom ? (
              <>
                Your solo court is seated. Host starts the match once everyone has scratched their
                chit open.
              </>
            ) : (
              <>
                Invite {MIN_HUMAN_PLAYERS} to {MAX_PLAYERS} players with this private room code. AI
                seats fill up to the {MIN_PLAYERS} the ladder needs once the host starts.
              </>
            )}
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
                {humansStillNeeded > 0 && !isSoloRoom && (
                  <p className="text-xs text-rose-200/90 text-center">
                    {humansStillNeeded} more real player{humansStillNeeded === 1 ? '' : 's'} needed
                    — share the code. AI seats only fill what is left over.
                  </p>
                )}
                {humansStillNeeded === 0 && aiFillCount > 0 && (
                  <p className="text-xs text-amber-200/80 text-center">
                    {aiFillCount} AI player{aiFillCount === 1 ? '' : 's'} will join the court to
                    complete the {MIN_PLAYERS} seats the ladder needs.
                  </p>
                )}
                {unreadyGuests.length > 0 && (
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
              Joined Players ({room.players.length}/{MAX_PLAYERS})
            </h2>
            <span className="text-[11px] xs:text-xs text-slate-400">
              Ladder needs {MIN_PLAYERS} seats
            </span>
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
                        {p.isBot ? (
                          <span className="inline-flex items-center gap-1 text-violet-300 font-semibold whitespace-nowrap">
                            <Bot className="w-3 h-3" /> AI
                          </span>
                        ) : p.isHost ? (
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

            {Array.from({ length: Math.max(0, MIN_PLAYERS - room.players.length) }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="px-3 py-4 rounded-xl border border-dashed border-white/10 bg-white/[0.01] flex items-center justify-center text-center text-xs text-slate-500 min-h-[74px]"
              >
                {isSoloRoom ? (
                  'Waiting for player to join...'
                ) : i < humansStillNeeded ? (
                  'A real player must take this seat'
                ) : isHost ? (
                  'AI takes this seat when you start'
                ) : (
                  'AI or an invite fills this seat'
                )}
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

              <ScoringPanel
                settings={room.settings}
                customRoles={customRoles}
                disabled={!isHost || !isLobby}
                onChange={handleSettingChange}
              />
            </div>
          </div>

          {/* Custom Role Management — reachable only once the room exists, and the lobby
              is the only place it is ever offered. */}
          <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[13px] xs:text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <ScrollText className="w-4 h-4 shrink-0" />
                Custom Roles
              </h3>
              {!isHost && (
                <span className="text-[11px] text-slate-400 whitespace-nowrap">Host only</span>
              )}
            </div>

            <p className="text-[11px] xs:text-xs text-slate-400 leading-relaxed">
              Extra rungs for the seats between the Rani and the Police. Each deals to at most one
              player per round, sits on the ladder in this order, and pays its own points to whoever
              finds the rank below it.
            </p>

            {customRoles.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isHost
                  ? 'No custom roles yet — the Durbar plays the five traditional roles.'
                  : 'The host has not added any custom roles to this room.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {customRoles.map((r) => {
                  const ui = roleUiFor(r.id, customRoles);
                  const isEditing = roleDraft.id === r.id;
                  return (
                    <li
                      key={r.id}
                      className={`p-2.5 xs:p-3 rounded-xl border flex items-center justify-between gap-2 ${
                        isEditing
                          ? 'bg-amber-400/10 border-amber-400/45'
                          : 'bg-white/[0.03] border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold shrink-0 ${ui.badge}`}
                        >
                          {r.points} pts
                        </span>
                        <span className="font-bold text-white text-[13px] truncate">{r.name}</span>
                        {isEditing && (
                          <span className="text-[10px] text-amber-200 font-semibold shrink-0">
                            Editing
                          </span>
                        )}
                      </div>
                      {canEditRoles && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            aria-label={`Edit ${r.name}`}
                            disabled={roleBusy}
                            onClick={() => {
                              setRoleError('');
                              setRoleDraft({ id: r.id, name: r.name, points: String(r.points) });
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg bg-white/5 border border-white/15 text-slate-200 text-[11px] font-bold flex items-center gap-1 hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${r.name}`}
                            disabled={roleBusy}
                            onClick={() => handleRemoveRole(r)}
                            className="min-h-[36px] w-9 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 flex items-center justify-center hover:bg-rose-500/20 transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {customRoles.length > 0 && room.players.length <= MIN_PLAYERS && (
              <p className="text-[11px] text-amber-200/80 leading-relaxed">
                Every seat is a core role right now — custom roles start dealing from the 5th
                player onwards.
              </p>
            )}

            {canEditRoles ? (
              <form onSubmit={handleSaveRole} noValidate className="space-y-2 pt-1">
                <div className="flex gap-2">
                  <input
                    aria-label="Custom role name"
                    value={roleDraft.name}
                    onChange={(e) =>
                      setRoleDraft((d) => ({
                        ...d,
                        name: e.target.value.slice(0, CUSTOM_ROLE_NAME_MAX),
                      }))
                    }
                    placeholder="Role name"
                    className="min-w-0 flex-1 min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/15 text-base sm:text-sm text-white placeholder:text-slate-500"
                  />
                  <input
                    aria-label="Custom role points"
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min={CUSTOM_ROLE_POINTS_MIN}
                    max={CUSTOM_ROLE_POINTS_MAX}
                    value={roleDraft.points}
                    onChange={(e) => setRoleDraft((d) => ({ ...d, points: e.target.value }))}
                    placeholder="Pts"
                    className="w-[76px] shrink-0 min-h-[44px] px-2.5 rounded-xl bg-slate-950 border border-white/15 text-base sm:text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                {roleError && (
                  <p className="text-[11px] text-rose-300 font-semibold leading-relaxed">
                    {roleError}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={roleBusy}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 text-[13px] font-bold flex items-center justify-center gap-1.5 hover:brightness-110 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {roleBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : roleDraft.id ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    {roleDraft.id ? 'Save role' : 'Add role'}
                  </button>
                  {roleDraft.id && (
                    <button
                      type="button"
                      onClick={resetRoleDraft}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-300 text-[13px] font-bold flex items-center justify-center gap-1.5 hover:bg-white/10 transition cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                {isHost
                  ? 'Roles unlock again once the match ends.'
                  : 'Only the host can add, edit or delete these roles.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
