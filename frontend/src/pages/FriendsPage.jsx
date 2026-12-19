import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Users, PlusCircle, LogIn, Sliders, Loader2, Sparkles } from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import PhaseTimerSelector from '../components/PhaseTimerSelector';
import RoundSelector from '../components/RoundSelector';
import RoleRosterPreview from '../components/RoleRosterPreview';
import {
  AVATAR_OPTIONS,
  DEFAULT_PHASE_TIMERS,
  MIN_HUMAN_PLAYERS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  ROLE_COUNTS,
  ROLE_POINTS_PRESETS,
} from '../utils/constants';
import { emitAsync, saveSession } from '../utils/socket';
import { getProfile, saveProfile } from '../utils/profile';
import { OFFLINE_ACTION_MESSAGE } from '../utils/pwa';

export default function FriendsPage({ onRoomJoined, showToast }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [playerName, setPlayerName] = useState(() => getProfile().name);
  const [avatar, setAvatar] = useState(() => getProfile().avatar || 'crown');
  const [roomCode, setRoomCode] = useState(
    (searchParams.get('join') || '').toUpperCase().slice(0, 6)
  );
  const [totalRounds, setTotalRounds] = useState(5);
  const [roundsValid, setRoundsValid] = useState(true);
  const [roundsError, setRoundsError] = useState('');
  const [phaseTimers, setPhaseTimers] = useState(DEFAULT_PHASE_TIMERS);
  const [presetKey, setPresetKey] = useState('classic');
  const [playerCount, setPlayerCount] = useState(MIN_PLAYERS);
  const [loadingAction, setLoadingAction] = useState(null); // 'create' | 'join'
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const codeParam = searchParams.get('join');
    if (codeParam) {
      setRoomCode(codeParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
    }
  }, [searchParams]);

  async function handleCreateRoom(e) {
    e.preventDefault();
    setErrorMsg('');
    if (playerName.trim().length < 2) {
      setErrorMsg('Enter a player name of at least 2 characters.');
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

    setLoadingAction('create');
    const res = await emitAsync('create_room', {
      playerName: playerName.trim(),
      avatar,
      mode: 'friends',
      settings: {
        totalRounds,
        playerCount,
        phaseTimers,
        rolePoints: ROLE_POINTS_PRESETS[presetKey].points,
      },
    });
    setLoadingAction(null);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not create room.');
      return;
    }

    saveProfile({ name: playerName.trim(), avatar });
    saveSession({
      roomCode: res.roomCode,
      playerId: res.playerId,
      reconnectToken: res.reconnectToken,
    });
    onRoomJoined(res.room);
    showToast(`Room ${res.roomCode} created! Share the code with friends.`, 'success');
    navigate(`/lobby/${res.roomCode}`);
  }

  async function handleJoinRoom(e) {
    e.preventDefault();
    setErrorMsg('');
    if (playerName.trim().length < 2) {
      setErrorMsg('Enter a player name of at least 2 characters.');
      return;
    }
    const cleanCode = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
      setErrorMsg('Enter a valid 6-character room code.');
      return;
    }
    if (!navigator.onLine) {
      setErrorMsg(OFFLINE_ACTION_MESSAGE);
      return;
    }

    setLoadingAction('join');
    const res = await emitAsync('join_room', {
      roomCode: cleanCode,
      playerName: playerName.trim(),
      avatar,
    });
    setLoadingAction(null);

    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to join room.');
      return;
    }

    saveProfile({ name: playerName.trim(), avatar });
    saveSession({
      roomCode: res.roomCode,
      playerId: res.playerId,
      reconnectToken: res.reconnectToken,
    });
    onRoomJoined(res.room);
    showToast(`Joined room ${res.roomCode}!`, 'success');
    navigate(`/lobby/${res.roomCode}`);
  }

  return (
    <div className="max-w-5xl mx-auto px-3 xs:px-4 sm:px-6 py-6 xs:py-8 sm:py-10 space-y-5 xs:space-y-6 sm:space-y-8">
      <div className="text-center space-y-2">
        <span className="chip chip-felt text-[11px] xs:text-xs">
          <Users className="w-3.5 h-3.5" />
          <span>
            Private Multiplayer • {MIN_HUMAN_PLAYERS}+ real players, AI fills to your selected court size
          </span>
        </span>
        <h1 className="t-page font-bold text-ivory-50">Play with Friends</h1>
        <p className="text-ivory-300/80 text-[13px] sm:text-base max-w-xl mx-auto">
          Create a royal Durbar room and share your 6-character code, or enter a friend’s code to
          join their table.
        </p>
      </div>

      {/* Shared Player Identity Card */}
      <div className="panel p-4 xs:p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex-1 space-y-1.5 min-w-0">
            <label htmlFor="friends-player-name" className="kicker">
              Your Guest Name
            </label>
            <input
              id="friends-player-name"
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="e.g :  Nihal ..."
              autoComplete="nickname"
              className="field min-h-[48px] px-4 py-3 text-[15px]"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <span className="kicker">Choose Avatar</span>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {AVATAR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAvatar(opt.id)}
                  title={opt.label}
                  aria-label={opt.label}
                  aria-pressed={avatar === opt.id}
                  className={`w-11 h-11 sm:w-auto sm:h-auto p-1 rounded-xl grid place-items-center transition cursor-pointer ${
                    avatar === opt.id
                      ? 'ring-2 ring-gold-600 bg-gold-500/14 scale-[1.04]'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  <AvatarBadge avatar={opt.id} size="sm" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="panel-inset p-3.5 border-l-2 border-l-burgundy-600 bg-burgundy-100 text-burgundy-800 text-sm font-medium"
          >
            {errorMsg}
          </div>
        )}
      </div>

      {/* Create & Join Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 xs:gap-5 sm:gap-6">
        {/* Create Room */}
        <form
          onSubmit={handleCreateRoom}
          data-tour="create-room"
          className="panel p-4 xs:p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 shrink-0 rounded-lg bg-gold-500/16 border border-gold-600/40 flex items-center justify-center text-gold-700">
                <PlusCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display t-card font-bold text-ink">Create Private Room</h2>
                <p className="text-xs text-ink-soft">You become the host and control the match</p>
              </div>
            </div>

            <div className="pt-3 rule space-y-2.5">
              <label htmlFor="friends-player-count" className="kicker">
                Court Size
              </label>
              <select
                id="friends-player-count"
                value={playerCount}
                onChange={(event) => setPlayerCount(Number(event.target.value))}
                className="field min-h-[44px] text-sm"
              >
                {ROLE_COUNTS.map((count) => (
                  <option key={count} value={count}>{count} players</option>
                ))}
              </select>
              <RoleRosterPreview
                playerCount={playerCount}
                rolePoints={ROLE_POINTS_PRESETS[presetKey].points}
              />
            </div>

            <details className="pt-3 rule group/settings">
              <summary className="kicker flex items-center gap-1.5 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
                <Sliders className="w-3.5 h-3.5" />
                Room Rules
                <span className="ml-auto text-[11px] font-semibold text-ink-muted">
                  {totalRounds} rounds · {ROLE_POINTS_PRESETS[presetKey].label}
                </span>
              </summary>

              <div className="space-y-3 pt-3">
                <RoundSelector
                  value={totalRounds}
                  onChange={setTotalRounds}
                  onValidityChange={(valid, msg) => {
                    setRoundsValid(valid);
                    setRoundsError(msg);
                  }}
                />

                <div>
                  <label className="kicker mb-1">Rank Points Preset</label>
                  <select
                    value={presetKey}
                    onChange={(e) => setPresetKey(e.target.value)}
                    className="field min-h-[44px] text-sm"
                  >
                    {Object.values(ROLE_POINTS_PRESETS).map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label} — {p.description}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-ink-muted leading-relaxed">
                    A rank pays its holder for uncovering the rank below it. Fine-tune each value in
                    the lobby.
                  </p>
                </div>

                <PhaseTimerSelector
                  settings={{ phaseTimers }}
                  onChange={(patch) => setPhaseTimers(patch.phaseTimers)}
                />
              </div>
            </details>
          </div>

          <button
            type="submit"
            disabled={loadingAction !== null}
            className="btn-action btn-gold"
          >
            {loadingAction === 'create' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating Room Code...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Create Room
              </>
            )}
          </button>
        </form>

        {/* Join Room */}
        <form
          onSubmit={handleJoinRoom}
          data-tour="join-room"
          className="panel p-4 xs:p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 shrink-0 rounded-lg bg-forest-500/14 border border-forest-500/45 flex items-center justify-center text-forest-600">
                <LogIn className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display t-card font-bold text-ink">Join Existing Room</h2>
                <p className="text-xs text-ink-soft">Enter the 6-character code from your host</p>
              </div>
            </div>

            <div className="pt-3 rule space-y-2">
              <label htmlFor="join-room-code" className="kicker">
                Room Code
              </label>
              <input
                id="join-room-code"
                type="text"
                maxLength={6}
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder="K7M9P2"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                className="field px-2 xs:px-4 py-4 text-center font-display text-[26px] xs:text-2xl sm:text-3xl font-extrabold tracking-[0.2em] sm:tracking-[0.35em] text-burgundy-700 placeholder:text-parchment-3 placeholder:tracking-[0.15em] placeholder:text-lg sm:placeholder:text-2xl uppercase"
              />
              <p className="text-xs text-ink-soft">
                Rooms support {MIN_PLAYERS} to {MAX_PLAYERS} players. You can only join before the
                host starts the match.
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={loadingAction !== null}
            className="btn-action btn-paper"
          >
            {loadingAction === 'join' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Joining Room...
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                Join Room
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
