import React, { useCallback, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import Navbar from './components/Navbar';
import HowToPlayModal from './components/HowToPlayModal';
import ToastNotification from './components/ToastNotification';
import PwaUpdateNotice from './components/PwaUpdateNotice';
import HomePage from './pages/HomePage';
import FriendsPage from './pages/FriendsPage';
import PlayAIPage from './pages/PlayAIPage';
import LobbyPage from './pages/LobbyPage';
import GamePage from './pages/GamePage';
import ResultsPage from './pages/ResultsPage';
import OfflinePage from './pages/OfflinePage';
import { clearSession, emitAsync, getSocket, loadSession } from './utils/socket';
import { syncServerTime } from './utils/serverClock';
import { soundFx } from './utils/sound';
import { getAlertSeconds, setAlertSeconds } from './utils/alertSettings';
import useInstallPrompt from './hooks/useInstallPrompt';
import useNetworkStatus from './hooks/useNetworkStatus';
import GuidedTour from './components/GuidedTour';
import HelpCenter from './components/HelpCenter';

const TUTORIAL_KEY = 'aara-tutorial-complete-v1';
const UPDATE_KEY = 'aara-whats-new-ack';
const UPDATES = [{ version: '2026.12.11', date: 'December 11, 2026', title: 'Interactive tours are here', steps: [
  { title: 'Find help anytime', body: 'Open Help in the top bar to replay the game tutorial or read earlier updates.', target: '[data-tour="help"]', example: 'Your guide stays one tap away.' },
  { title: 'Follow a guided tour', body: 'Tours point to real controls and explain one change at a time. Use Previous, Next, or Got It.', target: '[data-tour="play-friends"]', example: 'The progress bar shows how many steps remain.' },
]}];
const TUTORIAL = { label: 'First time guide', steps: [
  { title: 'Start a game with friends', body: 'Choose Play with Friends to open room options. You can also play alone with AI.', target: '[data-tour="play-friends"]', route: '/', example: '👥 Friends · 🤖 AI' },
  { title: 'Create a room', body: 'Enter your guest name, choose match settings, then tap Create Room. Share the 6-character code with friends.', target: '[data-tour="create-room"]', route: '/friends', example: 'You become the host.' },
  { title: 'Join a room', body: 'Enter your name and your host’s 6-character code, then tap Join Room.', target: '[data-tour="join-room"]', route: '/friends', example: 'Example code: K7M9P2' },
  { title: 'How a round works', body: 'The game secretly deals roles. The Raja begins searching down the rank ladder. Other players watch, bluff, and protect their secret.', target: '[data-tour="role-showcase"]', route: '/', example: 'Raja → Rani → Mantri → Police → Kallan' },
  { title: 'Know your role', body: 'Raja leads the hunt; Rani, Mantri and other ranks can earn points; Police makes the final Kallan call; Kallan tries to escape; Praja is a decoy role.', target: '[data-tour="role-showcase"]', route: '/', example: 'Your private card tells you who you are.' },
  { title: 'Choose another player', body: 'When it is your turn, tap an eligible player’s sealed seat, then press Search to confirm your guess.', target: '[data-tour="role-showcase"]', icon: '👆', example: 'Example: “Is this the Rani?”' },
  { title: 'A wrong pick swaps chits', body: 'For a normal rank, a wrong guess earns no points. You and that player exchange role cards, and they search for the same rank.', target: '[data-tour="role-showcase"]', icon: '🔄', example: 'Wrong guess → swap cards → turn passes.' },
  { title: 'A correct pick passes the hunt', body: 'A correct guess moves no cards. You bank the points your own rank is worth, and the player you found becomes the next chooser for the rank below.', target: '[data-tour="role-showcase"]', icon: '✨', example: 'Correct guess → your rank’s points → turn passes down.' },
  { title: 'Police looks for Kallan', body: 'The bottom of the ladder is one final guess, and again no cards swap. Name the Kallan and the thief is paid the Police value; name the wrong seat and the thief is paid their own value and escapes.', target: '[data-tour="role-showcase"]', icon: '🚨', example: 'Final call → the thief is paid → round over.' },
  { title: 'Score and win', body: 'Rank points add up over the match. The player with the highest total when all rounds finish wins. The thief always collects something on the final call.', target: '[data-tour="role-showcase"]', icon: '🏆', example: 'Check Royal Standings for the live totals.' },
] };

function readStorage(key, fallback = '') { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } }

function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();

  const [room, setRoom] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(soundFx.muted);
  const [soundVolume, setSoundVolume] = useState(soundFx.volume);
  const [alertSeconds, setAlertSecondsState] = useState(getAlertSeconds());
  const [toast, setToast] = useState(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [tour, setTour] = useState(null);
  const [tourIndex, setTourIndex] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tutorialDone, setTutorialDone] = useState(() => readStorage(TUTORIAL_KEY) === 'yes');
  const [updateAck, setUpdateAck] = useState(() => readStorage(UPDATE_KEY));

  const online = useNetworkStatus();
  const install = useInstallPrompt();

  useEffect(() => {
    if (muted || soundVolume === 0) return undefined;
    const unlock = () => soundFx.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, [muted, soundVolume]);

  useEffect(() => {
    if (location.pathname === '/' && !tutorialDone && !tour) { setTour(TUTORIAL); setTourIndex(0); }
  }, [location.pathname, tutorialDone, tour]);
  useEffect(() => {
    if (!tour) return;
    const wanted = tour.steps[tourIndex]?.route;
    if (wanted && location.pathname !== wanted) navigate(wanted, { replace: true });
  }, [tour, tourIndex, location.pathname, navigate]);
  useEffect(() => {
    if (tutorialDone && !tour && updateAck !== UPDATES[0].version && location.pathname === '/') {
      setTour(UPDATES[0]); setTourIndex(0);
    }
  }, [tour, updateAck, location.pathname, tutorialDone]);

  const finishTour = (completed = true) => {
    if (tour === TUTORIAL) {
      try { localStorage.setItem(TUTORIAL_KEY, 'yes'); } catch {} setTutorialDone(true);
    } else if (tour?.version) {
      if (completed) { try { localStorage.setItem(UPDATE_KEY, tour.version); } catch {} setUpdateAck(tour.version); }
    }
    setTour(null); setTourIndex(0);
  };
  const startTutorial = () => { setHelpOpen(false); setTour(TUTORIAL); setTourIndex(0); };
  const openUpdate = (update) => { setHelpOpen(false); setTour(update); setTourIndex(0); };

  const showToast = useCallback((message, type = 'info') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const syncRouteToRoom = useCallback(
    (nextRoom) => {
      if (!nextRoom) return;
      const inRoomRoute =
        location.pathname.startsWith('/lobby/') ||
        location.pathname.startsWith('/game/') ||
        location.pathname.startsWith('/results/');
      if (!inRoomRoute) return;

      const targetPath =
        nextRoom.status === 'LOBBY'
          ? `/lobby/${nextRoom.code}`
          : nextRoom.status === 'GAME_OVER'
          ? `/results/${nextRoom.code}`
          : `/game/${nextRoom.code}`;

      if (location.pathname !== targetPath) {
        navigate(targetPath, { replace: true });
      }
    },
    [location.pathname, navigate]
  );

  // Socket event wiring & auto-reconnection
  useEffect(() => {
    const socket = getSocket();

    const attemptReconnect = async () => {
      const saved = loadSession();
      if (!saved?.roomCode || !saved?.playerId || !saved?.reconnectToken) return;
      setReconnecting(true);
      const res = await emitAsync('reconnect', saved);
      setReconnecting(false);
      if (res.ok && res.room) {
        syncServerTime(res.room.serverTime);
        setRoom(res.room);
      } else {
        clearSession();
      }
    };

    const handleRoomState = (nextRoom) => {
      if (nextRoom?.serverTime) syncServerTime(nextRoom.serverTime);
      setRoom(nextRoom);
    };

    const handleTimeSync = (payload) => {
      syncServerTime(payload?.serverTime);
      setRoom((current) => {
        // The heartbeat only corrects the clock. Phase changes always arrive with
        // an authoritative room_state, so a lagging heartbeat is ignored.
        if (!current?.roundState || !payload?.phaseDeadline) return current;
        if (payload.phase !== current.roundState.phase) return current;
        if (payload.roundNumber !== current.roundState.roundNumber) return current;
        return {
          ...current,
          serverTime: payload.serverTime,
          roundState: { ...current.roundState, phaseDeadline: payload.phaseDeadline },
        };
      });
    };

    const handleRoleAssignment = (data) => {
      // The deal is secret by design: the role is only ever read off the chit the
      // player scratches open themselves, so the toast must not name it.
      if (data?.role) {
        showToast(`Round ${data.roundNumber}: a secret chit is in your hand — scratch to reveal!`, 'info');
      }
    };

    const handleGameStarted = (data) => {
      showToast(`Game starting — Round ${data?.roundNumber || 1}. Your secret role card is being dealt.`, 'info');
    };

    socket.on('connect', attemptReconnect);
    socket.on('room_state', handleRoomState);
    socket.on('time_sync', handleTimeSync);
    socket.on('role_assignment', handleRoleAssignment);
    socket.on('game_started', handleGameStarted);

    if (socket.connected) {
      attemptReconnect();
    }

    return () => {
      socket.off('connect', attemptReconnect);
      socket.off('room_state', handleRoomState);
      socket.off('time_sync', handleTimeSync);
      socket.off('role_assignment', handleRoleAssignment);
      socket.off('game_started', handleGameStarted);
    };
  }, [showToast]);

  useEffect(() => {
    syncRouteToRoom(room);
  }, [room, syncRouteToRoom]);

  // A room route opened while offline can never load its state, so it goes to the
  // offline page. A room already held in memory keeps its screen and reconnects.
  useEffect(() => {
    if (online || room) return;
    if (!/^\/(lobby|game|results)\//.test(location.pathname)) return;
    navigate('/offline', { replace: true });
  }, [online, room, location.pathname, navigate]);

  const handleToggleMute = () => {
    const next = soundFx.toggleMute();
    setMuted(next);
    if (!next) soundFx.unlock();
  };

  const handleSoundVolumeChange = (value) => {
    setSoundVolume(soundFx.setVolume(value));
    if (value > 0 && !muted) soundFx.unlock();
  };

  const handleAlertSecondsChange = (value) => {
    setAlertSecondsState(setAlertSeconds(value));
  };

  return (
    <div className="min-h-[100dvh] flex flex-col overflow-x-clip">
      <Navbar
        onOpenRules={() => setRulesOpen(true)}
        muted={muted}
        onToggleMute={handleToggleMute}
        soundVolume={soundVolume}
        onSoundVolumeChange={handleSoundVolumeChange}
        alertSeconds={alertSeconds}
        onAlertSecondsChange={handleAlertSecondsChange}
        activeRoom={room}
        online={online}
        canInstall={install.canInstall}
        onInstall={install.promptInstall}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <PwaUpdateNotice inActiveMatch={room?.status === 'IN_GAME'} />

      {!online && (
        <div className="border-b border-rose-400/30 bg-rose-600/20 text-rose-100">
          <div className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] xs:text-[13px] font-semibold">
            <span>You are offline. Rooms and AI matches need a connection.</span>
            <Link
              to="/offline"
              className="underline underline-offset-2 decoration-rose-300/60 hover:text-white"
            >
              What still works
            </Link>
          </div>
        </div>
      )}

      {reconnecting && (
        <div className="bg-amber-500/15 border-b border-amber-400/30 text-amber-200 text-xs font-semibold text-center py-1.5">
          Reconnecting to your active royal Durbar...
        </div>
      )}

      <main className="flex-1">
        <Routes>
          <Route
            path="/"
            element={
              <HomePage canInstall={install.canInstall} onInstall={install.promptInstall} />
            }
          />
          <Route path="/offline" element={<OfflinePage />} />
          <Route
            path="/friends"
            element={<FriendsPage onRoomJoined={setRoom} showToast={showToast} />}
          />
          <Route
            path="/ai"
            element={<PlayAIPage onRoomJoined={setRoom} showToast={showToast} />}
          />
          <Route
            path="/lobby/:code"
            element={
              <LobbyPage
                room={room}
                onRoomCleared={() => setRoom(null)}
                showToast={showToast}
              />
            }
          />
          <Route
            path="/game/:code"
            element={
              <GamePage
                room={room}
                onRoomCleared={() => setRoom(null)}
                showToast={showToast}
              />
            }
          />
          <Route
            path="/results/:code"
            element={
              <ResultsPage
                room={room}
                onRoomCleared={() => setRoom(null)}
                showToast={showToast}
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="border-t border-white/10 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            <strong className="text-amber-300 font-display tracking-wider">AARA KALLAN</strong> •{' '}
            <span className="font-ml text-amber-300/80">ആരാ കള്ളൻ?</span>
          </span>
          <span className="text-center sm:text-right">
            Catch the thief if you can! • Traditional Malayalam Kallan Police Online
          </span>
        </div>
      </footer>

      <HowToPlayModal open={rulesOpen} onClose={() => setRulesOpen(false)} room={room} />
      <HelpCenter open={helpOpen} onClose={() => setHelpOpen(false)} onRestart={startTutorial} updates={UPDATES} onOpenUpdate={openUpdate} />
      {tour && <GuidedTour tour={tour} index={tourIndex} onNext={() => setTourIndex((n) => Math.min(n + 1, tour.steps.length - 1))} onPrevious={() => setTourIndex((n) => Math.max(0, n - 1))} onSkip={() => finishTour(false)} onFinish={() => finishTour(true)} />}
      <ToastNotification toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
