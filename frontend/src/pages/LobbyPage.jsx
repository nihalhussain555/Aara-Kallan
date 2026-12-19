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
import RoleRosterPreview from '../components/RoleRosterPreview';
import {
  CUSTOM_ROLE_NAME_MAX,
  CUSTOM_ROLE_NAME_MIN,
  CUSTOM_ROLE_DESCRIPTION_MAX,
  CUSTOM_ROLE_POINTS_MAX,
  CUSTOM_ROLE_POINTS_MIN,
  MAX_CUSTOM_ROLES,
  MIN_HUMAN_PLAYERS,
  MIN_PLAYERS,
  ROLE_COUNTS,
  RESERVED_ROLE_NAMES,
  roleUiFor,
} from '../utils/constants';
import { clearSession, emitAsync } from '../utils/socket';

const EMPTY_ROLE_DRAFT = { id: null, name: '', description: '', points: '' };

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
      <div className="max-w-xl mx-auto px-4 py-20 panel p-6 text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-gold-600 mx-auto" />
        <p className="text-ink-soft text-sm">Restoring your royal Durbar lobby...</p>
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
  const targetPlayerCount = room.settings.playerCount || MIN_PLAYERS;
  const aiFillCount = Math.max(0, targetPlayerCount - room.players.length);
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
    const payload = { id: roleDraft.id, name, description: roleDraft.description.trim(), points: Number(roleDraft.points) };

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
      <div className="panel p-4 xs:p-5 sm:p-6 flex flex-col md:flex-row items-center justify-between gap-4 xs:gap-5 sm:gap-6">
        <div className="space-y-2 text-center md:text-left w-full min-w-0">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <div className="chip text-[11px] xs:text-xs bg-gold-500/16 border-gold-600/45 text-gold-800">
              <Users className="w-3.5 h-3.5" />
              <span>Waiting Lobby • {room.players.length}/{targetPlayerCount} Players</span>
            </div>
            <div className="chip text-[11px] xs:text-xs whitespace-nowrap">
              <span>
                {room.settings.totalRounds}{' '}
                {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'}
              </span>
            </div>
          </div>
          <h1 className="font-display t-page font-bold text-ink">Royal Durbar Room</h1>
          <p className="text-[13px] sm:text-sm text-ink-soft">
            {isSoloRoom ? (
              <>
                Your solo court is seated. Host starts the match once everyone has scratched their
                chit open.
              </>
            ) : (
              <>
                Invite up to {targetPlayerCount} players with this private room code. AI seats
                complete the selected court when the host starts.
              </>
            )}
          </p>
        </div>

        <div className="w-full md:w-auto md:min-w-[250px] flex flex-col items-center gap-2.5 panel-felt px-3 xs:px-5 sm:px-6 py-4">
          <span className="kicker-felt text-[11px] tracking-[0.25em]">
            Room Code
          </span>
          {/* select-all lets a long-press grab the whole code in one tap. */}
          <div
            className="font-display t-roomcode font-extrabold tracking-[0.18em] sm:tracking-[0.3em] text-gold-300 pl-1 sm:pl-2 selectable-code"
            title="Tap to select the room code"
          >
            {room.code}
          </div>
          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={copyRoomCode}
              className="btn-inline btn-gold flex-1 min-h-[44px] px-2 xs:px-3 rounded-lg text-[13px] font-bold whitespace-nowrap cursor-pointer"
            >
              {copiedCode ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={copyInviteLink}
              className="btn-inline btn-ghost-felt flex-1 min-h-[44px] px-2 xs:px-3 rounded-lg text-[13px] font-bold whitespace-nowrap cursor-pointer"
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
          <div className="panel p-4 xs:p-5 space-y-3">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart || busy}
                  onClick={handleStartGame}
                  className="btn-action btn-gold cursor-pointer disabled:opacity-45"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  Start Game
                </button>
                {humansStillNeeded > 0 && !isSoloRoom && (
                  <p className="text-xs text-burgundy-700 text-center">
                    {humansStillNeeded} more real player{humansStillNeeded === 1 ? '' : 's'} needed
                    — share the code. AI seats only fill what is left over.
                  </p>
                )}
                {humansStillNeeded === 0 && aiFillCount > 0 && (
                  <p className="text-xs text-gold-800 text-center">
                    {aiFillCount} AI player{aiFillCount === 1 ? '' : 's'} will join the court to
                    complete its {targetPlayerCount} seats.
                  </p>
                )}
                {unreadyGuests.length > 0 && (
                  <p className="text-xs text-gold-800 text-center">
                    Waiting for {unreadyGuests.map((u) => u.name).join(', ')} to get ready.
                  </p>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleReady}
                className={`btn-action cursor-pointer ${
                  me?.ready
                    ? 'bg-forest-500/16 border border-forest-500/55 text-forest-800'
                    : 'btn-gold'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {me?.ready ? 'Ready! (Click to Unready)' : 'Mark Myself Ready'}
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              className="btn-action btn-paper text-xs hover:border-burgundy-500/55 hover:text-burgundy-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </button>
          </div>
        </div>

        {/* Player Roster */}
        <div className="order-2 lg:order-none lg:col-span-8 lg:col-start-1 lg:row-start-1 panel p-4 xs:p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="font-display t-card font-bold text-ink flex items-center gap-2">
              Joined Players ({room.players.length}/{targetPlayerCount})
            </h2>
            <span className="text-[11px] xs:text-xs text-ink-muted">
              {targetPlayerCount} unique roles will be dealt
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {room.players.map((p) => {
              const isMe = p.id === room.viewerId;
              return (
                <div
                  key={p.id}
                  className={`seat p-3 xs:p-3.5 flex items-center justify-between gap-2 xs:gap-3 ${
                    isMe
                      ? 'bg-gold-500/16 border-gold-600/55'
                      : p.isBot
                        ? 'bg-brown-500/8 border-brown-500/35'
                        : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 xs:gap-3 min-w-0">
                    <AvatarBadge avatar={p.avatar} size="md" isBot={p.isBot} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-ink text-[13px] xs:text-sm truncate">
                          {p.name}
                        </span>
                        {isMe && (
                          <span className="chip text-[10px] bg-gold-500/22 text-gold-800 border-gold-600/50 shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] xs:text-xs">
                        {p.isBot ? (
                          <span className="inline-flex items-center gap-1 text-brown-700 font-semibold whitespace-nowrap">
                            <Bot className="w-3 h-3" /> AI
                          </span>
                        ) : p.isHost ? (
                          <span className="inline-flex items-center gap-1 text-gold-700 font-semibold whitespace-nowrap">
                            <Crown className="w-3 h-3" /> Host
                          </span>
                        ) : (
                          <span className="text-ink-muted">Guest</span>
                        )}
                        {!p.connected && (
                          <span className="text-burgundy-700 font-medium">• Reconnecting...</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {p.isHost || p.ready ? (
                    <span className="chip text-[11px] xs:text-xs bg-forest-500/14 border-forest-500/45 text-forest-800 shrink-0 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Ready
                    </span>
                  ) : (
                    <span className="chip text-[11px] xs:text-xs shrink-0 whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5" />
                      Waiting
                    </span>
                  )}
                </div>
              );
            })}

            {Array.from({ length: Math.max(0, targetPlayerCount - room.players.length) }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="px-3 py-4 rounded-lg border border-dashed border-ink/25 bg-parchment-2/70 flex items-center justify-center text-center text-xs text-ink-muted min-h-[74px]"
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

        {/* Two stacked cards on a phone; on desktop `contents` hands each panel its own
            grid cell so the tall roles sheet can sit under the roster instead of the rail. */}
        <div className="order-3 lg:order-none lg:contents space-y-4 lg:space-y-0">
          <div className="panel p-4 xs:p-5 space-y-4 lg:col-span-4 lg:col-start-9 lg:row-start-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="kicker text-[13px] xs:text-sm flex items-center gap-2">
                <Sliders className="w-4 h-4 shrink-0" />
                Match Settings
              </h3>
              {!isHost && <span className="text-[11px] text-ink-muted whitespace-nowrap">Host only</span>}
            </div>

            <div className="space-y-3 text-sm">
              <div className="space-y-1.5">
                <label htmlFor="lobby-player-count" className="kicker">Court Size</label>
                <select
                  id="lobby-player-count"
                  value={targetPlayerCount}
                  disabled={!isHost || !isLobby}
                  onChange={(event) => handleSettingChange({ playerCount: Number(event.target.value) })}
                  className="field min-h-[44px] text-sm"
                >
                  {ROLE_COUNTS.filter((count) => count >= room.players.length).map((count) => (
                    <option key={count} value={count}>{count} players</option>
                  ))}
                </select>
                <RoleRosterPreview
                  playerCount={targetPlayerCount}
                  customRoles={customRoles}
                  rolePoints={room.settings.rolePoints}
                />
              </div>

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
              is the only place it is ever offered. On desktop it takes the wide left column
              so a role name, its points and both controls fit on one line. */}
          <div className="panel p-4 xs:p-5 space-y-3 lg:col-span-8 lg:col-start-1 lg:row-start-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="kicker text-[13px] xs:text-sm flex items-center gap-2">
                <ScrollText className="w-4 h-4 shrink-0" />
                Custom Roles
              </h3>
              {!isHost && (
                <span className="text-[11px] text-ink-muted whitespace-nowrap">Host only</span>
              )}
            </div>

            <p className="text-[11px] xs:text-xs text-ink-soft leading-relaxed">
              Adding custom roles opts this room into a custom roster: each custom role replaces an
              optional role at the selected court size. Raja, Rani, Police, and Kallan always remain.
            </p>

            {customRoles.length === 0 ? (
              <p className="text-xs text-ink-muted">
                {isHost
                  ? 'No custom roles yet — the exact built-in roster is active.'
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
                      className={`seat p-2.5 xs:p-3 flex items-center justify-between gap-2 ${
                        isEditing ? 'bg-gold-500/16 border-gold-600/55' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`chip text-[11px] shrink-0 ${ui.badge}`}
                        >
                          {r.points} pts
                        </span>
                        <span className="font-bold text-ink text-[13px] truncate">{r.name}</span>
                        {isEditing && (
                          <span className="chip text-[10px] bg-gold-500/22 text-gold-800 border-gold-600/50 shrink-0">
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
                              setRoleDraft({ id: r.id, name: r.name, description: r.description || '', points: String(r.points) });
                            }}
                            className="btn-paper btn-inline min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${r.name}`}
                            disabled={roleBusy}
                            onClick={() => handleRemoveRole(r)}
                            className="btn-danger btn-inline min-h-[36px] w-9 rounded-lg justify-center cursor-pointer disabled:opacity-50"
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

            {customRoles.length > 0 && targetPlayerCount <= MIN_PLAYERS && (
              <p className="text-[11px] text-gold-800 leading-relaxed">
                A {targetPlayerCount}-player court has no optional role slots, so custom roles are
                not dealt at this size.
              </p>
            )}

            {canEditRoles ? (
              <form onSubmit={handleSaveRole} noValidate className="space-y-2 pt-1 max-w-2xl">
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
                    className="field min-w-0 flex-1 px-3 text-sm"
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
                    className="field w-[76px] shrink-0 px-2.5 text-sm"
                  />
                </div>

                <textarea
                  aria-label="Custom role description"
                  value={roleDraft.description}
                  maxLength={CUSTOM_ROLE_DESCRIPTION_MAX}
                  onChange={(e) => setRoleDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="Simple description (optional)"
                  rows={2}
                  className="field w-full px-3 py-2 text-sm resize-y"
                />

                {roleError && (
                  <p className="text-[11px] text-burgundy-700 font-semibold leading-relaxed">
                    {roleError}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={roleBusy}
                    className="btn-gold btn-inline flex-1 sm:flex-none min-h-[44px] px-3 sm:px-5 rounded-lg text-[13px] font-bold cursor-pointer disabled:opacity-45"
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
                      className="btn-paper btn-inline min-h-[44px] px-3 rounded-lg text-[13px] font-bold cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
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
