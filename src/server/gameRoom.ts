import type { Server } from 'socket.io';
import { GameEngineCore } from '../shared/gameEngineCore';

/**
 * Thin Socket.IO wrapper around the shared GameEngineCore.
 * Powers real-time 1–10 player multiplayer on the Node.js server.
 */
export class GameRoom extends GameEngineCore {
  constructor(code: string, io: Server, onEmpty: (code: string) => void) {
    super(
      code,
      {
        emitRoom: (event, payload) => {
          io.to(code).emit(event, payload);
        },
        emitPlayer: (playerId, event, payload) => {
          io.to(playerId).emit(event, payload);
        },
      },
      onEmpty
    );
  }
}
