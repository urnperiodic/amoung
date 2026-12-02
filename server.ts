import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { GameRoom } from './src/server/gameRoom';
import type { DoorZoneId, GameSettings, HatId, PublicLobbySummary, SabotageType } from './src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

function generateRoomCode(existing: Map<string, GameRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `SK${Math.floor(1000 + Math.random() * 9000)}`;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  const httpServer = http.createServer(app);

  // Low-latency Socket.IO configuration (no perMessageDeflate overhead on 20Hz ticks)
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
    transports: ['websocket', 'polling'],
    perMessageDeflate: false,
    pingInterval: 10000,
    pingTimeout: 8000,
  });

  const rooms = new Map<string, GameRoom>();
  const socketToRoom = new Map<string, string>();

  function getPublicLobbies(): PublicLobbySummary[] {
    const list: PublicLobbySummary[] = [];
    for (const room of rooms.values()) {
      if (room.phase === 'LOBBY' && room.players.size < room.settings.maxPlayers) {
        list.push({
          code: room.code,
          hostName: room.getHostName(),
          playerCount: room.players.size,
          botCount: room.getBotCount(),
          maxPlayers: room.settings.maxPlayers,
          phase: room.phase,
        });
      }
    }
    return list;
  }

  function broadcastLobbyList() {
    io.emit('lobbies:list', getPublicLobbies());
  }

  function leaveCurrentRoom(socketId: string) {
    const code = socketToRoom.get(socketId);
    if (!code) return;
    socketToRoom.delete(socketId);
    const room = rooms.get(code);
    if (room) {
      room.removePlayer(socketId);
      broadcastLobbyList();
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/lobbies', (_req, res) => {
    res.json({ lobbies: getPublicLobbies() });
  });

  io.on('connection', (socket) => {
    socket.emit('lobbies:list', getPublicLobbies());

    // Ultra-lightweight RTT ping check
    socket.on('ping:check', (sentAt: number, cb?: (t: number) => void) => {
      if (typeof cb === 'function') cb(sentAt);
    });

    socket.on('lobbies:refresh', () => {
      socket.emit('lobbies:list', getPublicLobbies());
    });

    socket.on(
      'room:create',
      (
        payload: { name: string; colorIndex?: number; hat?: HatId; botCount?: number },
        cb?: (res: { ok: boolean; code?: string; error?: string }) => void
      ) => {
        leaveCurrentRoom(socket.id);
        const code = generateRoomCode(rooms);
        const room = new GameRoom(code, io, (emptyCode) => {
          rooms.delete(emptyCode);
          broadcastLobbyList();
        });
        rooms.set(code, room);

        socket.join(code);
        socketToRoom.set(socket.id, code);
        room.addHuman(socket.id, payload?.name || 'Crewmate', payload?.colorIndex, payload?.hat);

        const initialBots = Math.min(9, Math.max(0, payload?.botCount ?? 0));
        for (let i = 0; i < initialBots; i++) {
          room.addBot();
        }

        broadcastLobbyList();
        cb?.({ ok: true, code });
      }
    );

    socket.on(
      'room:join',
      (
        payload: { code: string; name: string; colorIndex?: number; hat?: HatId },
        cb?: (res: { ok: boolean; code?: string; error?: string }) => void
      ) => {
        const cleanCode = (payload?.code || '').trim().toUpperCase();
        const room = rooms.get(cleanCode);
        if (!room) {
          cb?.({ ok: false, error: `Room "${cleanCode}" not found.` });
          return;
        }
        if (room.phase !== 'LOBBY') {
          cb?.({ ok: false, error: 'That match has already started.' });
          return;
        }
        if (room.players.size >= room.settings.maxPlayers) {
          // If room is full of bots, replace one bot to let a real player in!
          if (room.getBotCount() > 0) {
            room.removeBot();
          } else {
            cb?.({ ok: false, error: 'Room is full (10/10 players).' });
            return;
          }
        }

        leaveCurrentRoom(socket.id);
        socket.join(cleanCode);
        socketToRoom.set(socket.id, cleanCode);
        const joined = room.addHuman(socket.id, payload?.name || 'Crewmate', payload?.colorIndex, payload?.hat);
        if (!joined) {
          cb?.({ ok: false, error: 'Could not join room.' });
          return;
        }

        broadcastLobbyList();
        cb?.({ ok: true, code: cleanCode });
      }
    );

    socket.on('room:leave', () => {
      const code = socketToRoom.get(socket.id);
      if (code) socket.leave(code);
      leaveCurrentRoom(socket.id);
    });

    socket.on('room:customize', (payload: { name?: string; colorIndex?: number; hat?: HatId }) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.updateCustomization(socket.id, payload);
    });

    socket.on('room:settings', (payload: Partial<GameSettings>) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.updateSettings(socket.id, payload);
    });

    socket.on('room:addBot', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = rooms.get(code);
      const p = room?.players.get(socket.id);
      if (room && p?.isHost) {
        room.addBot();
        broadcastLobbyList();
      }
    });

    socket.on('room:removeBot', (botId?: string) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = rooms.get(code);
      const p = room?.players.get(socket.id);
      if (room && p?.isHost) {
        room.removeBot(botId);
        broadcastLobbyList();
      }
    });

    socket.on('room:fillBots', (targetTotal: number) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = rooms.get(code);
      const p = room?.players.get(socket.id);
      if (room && p?.isHost) {
        room.fillWithBots(targetTotal);
        broadcastLobbyList();
      }
    });

    socket.on('room:start', (cb?: (res: { ok: boolean; error?: string }) => void) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return cb?.({ ok: false, error: 'Not in a room.' });
      const room = rooms.get(code);
      if (!room) return cb?.({ ok: false, error: 'Room missing.' });
      const res = room.startGame(socket.id);
      broadcastLobbyList();
      cb?.(res);
    });

    socket.on('room:returnLobby', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.returnToLobby(socket.id);
      broadcastLobbyList();
    });

    socket.on(
      'player:move',
      (payload: { x: number; y: number; vx: number; vy: number; facing: 1 | -1; moving: boolean; seq: number }) => {
        const code = socketToRoom.get(socket.id);
        if (!code) return;
        rooms.get(code)?.handlePlayerMove(socket.id, payload);
      }
    );

    socket.on('player:kill', (targetId?: string) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleKill(socket.id, targetId);
    });

    socket.on('player:ventToggle', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleVentToggle(socket.id);
    });

    socket.on('player:ventMove', (targetVentId: string) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleVentMove(socket.id, targetVentId);
    });

    socket.on('task:complete', (taskId: string) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleTaskComplete(socket.id, taskId);
    });

    socket.on('player:scan', (scanning: boolean) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleScanState(socket.id, scanning);
    });

    socket.on('player:cameras', (active: boolean) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleCamerasState(socket.id, active);
    });

    socket.on('player:shapeshift', (targetId: string | null) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleShapeshift(socket.id, targetId);
    });

    socket.on('player:protect', (targetId?: string) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleProtect(socket.id, targetId);
    });

    socket.on('player:vitals', (active: boolean) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleVitalsState(socket.id, active);
    });

    socket.on('sabotage:trigger', (type: SabotageType) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleSabotageTrigger(socket.id, type);
    });

    socket.on('sabotage:door', (zoneId: DoorZoneId) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleDoorSabotage(socket.id, zoneId);
    });

    socket.on(
      'sabotage:fix',
      (payload: { type: SabotageType; switchIndex?: number; panelKey?: string; holding?: boolean }) => {
        const code = socketToRoom.get(socket.id);
        if (!code) return;
        rooms.get(code)?.handleSabotageFix(socket.id, payload);
      }
    );

    socket.on('meeting:call', (kind: 'REPORT' | 'EMERGENCY') => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleReportOrEmergency(socket.id, kind);
    });

    socket.on('meeting:vote', (targetId: string | 'SKIP') => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleVote(socket.id, targetId);
    });

    socket.on('meeting:skipDiscussion', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleSkipDiscussion(socket.id);
    });

    socket.on('chat:send', (text: string) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      rooms.get(code)?.handleChat(socket.id, text);
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket.id);
    });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Among Us: The Skeld server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
