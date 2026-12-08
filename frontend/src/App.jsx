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

function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();

  const [room, setRoom] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(soundFx.muted);
  const [alertSeconds, setAlertSecondsState] = useState(getAlertSeconds());
  const [toast, setToast] = useState(null);
  const [reconnecting, setReconnecting] = useState(false);

  const online = useNetworkStatus();
  const install = useInstallPrompt();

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

    socket.on('connect', attemptReconnect);
    socket.on('room_state', handleRoomState);
    socket.on('time_sync', handleTimeSync);
    socket.on('role_assignment', handleRoleAssignment);

    if (socket.connected) {
      attemptReconnect();
    }

    return () => {
      socket.off('connect', attemptReconnect);
      socket.off('room_state', handleRoomState);
      socket.off('time_sync', handleTimeSync);
      socket.off('role_assignment', handleRoleAssignment);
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
        alertSeconds={alertSeconds}
        onAlertSecondsChange={handleAlertSecondsChange}
        activeRoom={room}
        online={online}
        canInstall={install.canInstall}
        onInstall={install.promptInstall}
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

      <HowToPlayModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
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
