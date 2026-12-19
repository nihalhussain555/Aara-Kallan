import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { loadBackendEnv, parseClientUrls, validateEnv } from './config/env.js';
import { RoomManager } from './game/roomManager.js';
import { registerSocketHandlers } from './socket/socketHandler.js';
import {
  DEFAULT_ROLE_POINTS,
  MAX_PLAYERS,
  MAX_ROUNDS,
  MIN_HUMAN_PLAYERS,
  MIN_PLAYERS,
  MIN_ROUNDS,
  PHASE_TIMER_LIMITS,
  ROLE_META,
  ROLE_POINTS_MAX,
  ROLE_POINTS_MIN,
  ROLE_POINTS_PRESETS,
  ROUND_PRESETS,
  AI_PLAYER_COUNTS,
} from './game/constants.js';
import { PLAYER_ROLE_CONFIG } from '../../shared/roleConfig.js';

loadBackendEnv();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createAppServer(options = {}) {
  const configuredOrigins =
    options.clientUrls || parseClientUrls(process.env.CLIENT_URL);
  const corsOrigin =
    configuredOrigins.length > 0
      ? configuredOrigins
      : options.allowFallbackOrigin
      ? ['http://localhost:5173']
      : false;

  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    // Both transports are listed so clients can fall back to long polling when a proxy
    // or network blocks WebSockets.
    transports: ['websocket', 'polling'],
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    // Idle game clients behind a PaaS proxy still get their dead sockets reaped.
    pingInterval: 10000,
    pingTimeout: 20000,
  });

  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json());

  const roomManager = new RoomManager();
  registerSocketHandlers(io, roomManager);

  // Render's health check path plus the API-namespaced alias the frontend uses.
  const healthHandler = (_req, res) => {
    res.json({
      ok: true,
      name: 'Aara Kallan Server',
      environment: process.env.NODE_ENV || 'development',
      activeRooms: roomManager.rooms.size,
      timestamp: Date.now(),
    });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  app.get('/api/config', (_req, res) => {
    res.json({
      roles: ROLE_META,
      defaultRolePoints: DEFAULT_ROLE_POINTS,
      rolePointsPresets: ROLE_POINTS_PRESETS,
      rolePointsLimits: { min: ROLE_POINTS_MIN, max: ROLE_POINTS_MAX },
      courtSize: {
        minPlayers: MIN_PLAYERS,
        maxPlayers: MAX_PLAYERS,
        minHumanPlayers: MIN_HUMAN_PLAYERS,
        aiPlayerCounts: AI_PLAYER_COUNTS,
        rolesByPlayerCount: PLAYER_ROLE_CONFIG,
      },
      phaseTimerLimits: PHASE_TIMER_LIMITS,
      roundOptions: {
        presets: ROUND_PRESETS,
        min: MIN_ROUNDS,
        max: MAX_ROUNDS,
      },
    });
  });

  // Authoritative server clock, used by clients to correct their own clock skew.
  app.get('/api/time', (_req, res) => {
    res.json({ serverTime: Date.now() });
  });

  // Optional single-host convenience mode: serve a built Vite bundle from Express so the
  // whole game can run on one port locally. Disabled in production, where the frontend is
  // deployed separately (Vercel) and must not be handed out by the backend service.
  const serveClientDist =
    process.env.SERVE_CLIENT_DIST === '1'
    || (process.env.SERVE_CLIENT_DIST !== '0' && process.env.NODE_ENV !== 'production');
  const clientDistPath = path.resolve(__dirname, '../../frontend/dist');
  if (serveClientDist && fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  return { app, server, io, roomManager };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

/**
 * Drain Socket.IO and exit on a platform shutdown signal (Render sends SIGTERM). The
 * failsafe covers a proxy that keeps a connection pool open past the drain.
 * Returns the handler so it can be exercised without sending a real signal.
 */
export function attachShutdownHandlers(io, { exit = process.exit, timeoutMs = 10000 } = {}) {
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return false;
    shuttingDown = true;
    console.log(`\n[${signal}] closing Aara Kallan server…`);
    const failsafe = setTimeout(() => {
      console.error('[shutdown] forced exit after timeout');
      exit(1);
    }, timeoutMs);
    failsafe.unref();
    io.close(() => exit(0));
    return true;
  };

  ['SIGTERM', 'SIGINT'].forEach((signal) => process.on(signal, () => shutdown(signal)));
  return shutdown;
}

if (isMainModule) {
  let envConfig;
  try {
    envConfig = validateEnv(process.env);
  } catch (error) {
    console.error(`\n[Startup Aborted] ${error.message}\n`);
    process.exit(1);
  }

  for (const warning of envConfig.warnings) {
    console.warn(`[env warning] ${warning}`);
  }

  const { server, io } = createAppServer({ clientUrls: envConfig.clientUrls });

  server.on('error', (error) => {
    console.error(`[Startup Failed] ${error.message}`);
    process.exit(1);
  });

  server.listen(envConfig.port, envConfig.host, () => {
    console.log(
      `Aara Kallan server (${envConfig.nodeEnv}) listening on http://${envConfig.host}:${envConfig.port} | Allowed client(s): ${envConfig.clientUrls.join(', ')}`
    );
  });

  attachShutdownHandlers(io);

  process.on('unhandledRejection', (reason) => {
    console.error('[unhandledRejection]', reason);
  });
}
