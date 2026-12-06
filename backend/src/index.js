import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';
import { RoomManager } from './game/roomManager.js';
import { registerSocketHandlers } from './socket/socketHandler.js';
import { DEFAULT_SCORING, ROLE_META, SCORING_PRESETS } from './game/constants.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createAppServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  app.use(cors());
  app.use(express.json());

  const roomManager = new RoomManager();
  registerSocketHandlers(io, roomManager);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      name: 'Aara Kallan Server',
      activeRooms: roomManager.rooms.size,
      timestamp: Date.now(),
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      roles: ROLE_META,
      defaultScoring: DEFAULT_SCORING,
      scoringPresets: SCORING_PRESETS,
    });
  });

  // Serve production Vite build if available
  const clientDistPath = path.resolve(__dirname, '../../client/dist');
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
  const PORT = Number(process.env.PORT) || 3001;
  const { server } = createAppServer();
  server.listen(PORT, () => {
    console.log(`Aara Kallan server listening on http://localhost:${PORT}`);
  });
}
