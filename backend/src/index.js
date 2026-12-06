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
  DEFAULT_SCORING,
  MAX_ROUNDS,
  MIN_ROUNDS,
  PHASE_TIMER_LIMITS,
  ROLE_META,
  ROUND_PRESETS,
  SCORING_PRESETS,
} from './game/constants.js';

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
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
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

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      name: 'Aara Kallan Server',
      environment: process.env.NODE_ENV || 'development',
      activeRooms: roomManager.rooms.size,
      timestamp: Date.now(),
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      roles: ROLE_META,
      defaultScoring: DEFAULT_SCORING,
      scoringPresets: SCORING_PRESETS,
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

  // Serve production Vite build if available
  const clientDistPath = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(clientDistPath)) {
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

if (isMainModule) {
  let envConfig;
  try {
    envConfig = validateEnv(process.env);
  } catch (error) {
    console.error(`\n[Startup Aborted] ${error.message}\n`);
    process.exit(1);
  }

  const { server } = createAppServer({ clientUrls: envConfig.clientUrls });
  server.listen(envConfig.port, () => {
    console.log(
      `Aara Kallan server (${envConfig.nodeEnv}) listening on port ${envConfig.port} | Allowed client(s): ${envConfig.clientUrls.join(', ')}`
    );
  });
}
