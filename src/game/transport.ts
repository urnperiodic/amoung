import { io, type Socket } from 'socket.io-client';
import { GameEngineCore } from '../shared/gameEngineCore';
import type { DoorZoneId, GameSettings, HatId, SabotageType } from '../shared/types';

export type TransportMode = 'connecting' | 'online' | 'static';

type EventHandler = (...args: any[]) => void;

const LOCAL_PLAYER_ID = 'local_player';

const STATIC_HOST_SUFFIXES = [
  '.github.io',
  '.gitlab.io',
  '.pages.dev',
  '.netlify.app',
  '.vercel.app',
  '.surge.sh',
  '.web.app',
  '.firebaseapp.com',
  '.itch.io',
  '.itch.zone',
  '.neocities.org',
  '.bitbucket.io',
];

function isLikelyStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const serverOverride =
    params.get('server') || (import.meta.env?.VITE_SERVER_URL as string | undefined);
  if (serverOverride && serverOverride.trim().length > 0) {
    return false;
  }
  if (
    import.meta.env?.VITE_STATIC_MODE === 'true' ||
    params.get('mode') === 'static' ||
    params.get('offline') === '1'
  ) {
    return true;
  }
  const host = window.location.hostname.toLowerCase();
  const proto = window.location.protocol;
  if (proto === 'file:' || host === 'github.io') return true;
  return STATIC_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function getServerUrl(): string | undefined {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const override = params.get('server');
    if (override) return override;
  }
  const envUrl = import.meta.env?.VITE_SERVER_URL as string | undefined;
  return envUrl && envUrl.trim().length > 0 ? envUrl.trim() : undefined;
}

function generateLocalCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Unified Dual-Mode Game Transport:
 * - Connects via low-latency Socket.IO when a Node multiplayer server is reachable.
 * - Automatically runs the full GameEngineCore in-browser on GitHub Pages / any static host
 *   (or immediately when built with VITE_STATIC_MODE=true, or if no WebSocket server responds)
 *   so the game always works with 0ms latency!
 */
export class GameTransport {
  public mode: TransportMode = 'connecting';
  public connected = false;
  public id = '';

  private socket: Socket | null = null;
  private localRoom: GameEngineCore | null = null;
  private listeners = new Map<string, Set<EventHandler>>();
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (isLikelyStaticHost()) {
      this.activateStaticMode();
    } else {
      this.connectOnline();
    }
  }

  private dispatch(event: string, ...args: any[]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) {
      fn(...args);
    }
  }

  public on(event: string, handler: EventHandler) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler);
  }

  public off(event: string, handler: EventHandler) {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(handler);
    }
  }

  private connectOnline() {
    const serverUrl = getServerUrl();
    const opts = {
      transports: ['websocket', 'polling'] as ('websocket' | 'polling')[],
      reconnection: false,
      timeout: 1500,
    };
    const sock = serverUrl ? io(serverUrl, opts) : io(opts);

    this.socket = sock;

    // If no backend server responds quickly (e.g. static deployment on a custom domain),
    // seamlessly fall back to Static Mode so the player is never stuck on "Connecting...".
    this.fallbackTimer = setTimeout(() => {
      if (this.mode === 'connecting' && !sock.connected) {
        this.activateStaticMode();
      }
    }, 1200);

    sock.on('connect', () => {
      if (this.fallbackTimer) {
        clearTimeout(this.fallbackTimer);
        this.fallbackTimer = null;
      }
      if (this.mode === 'static') {
        sock.disconnect();
        return;
      }
      // Enable automatic reconnection only once a live multiplayer server is confirmed
      sock.io.reconnection(true);
      this.mode = 'online';
      this.connected = true;
      this.id = sock.id || '';
      this.dispatch('mode:change', this.mode);
      this.dispatch('connect');
    });

    sock.on('disconnect', () => {
      if (this.mode !== 'online') return;
      this.connected = false;
      this.dispatch('disconnect');
    });

    sock.on('connect_error', () => {
      if (this.mode === 'connecting') {
        this.activateStaticMode();
      }
    });

    const forwardedEvents = [
      'lobbies:list',
      'room:state',
      'game:tick',
      'chat:message',
      'sfx:play',
      'player:killed',
      'player:shieldBlocked',
      'world:killFx',
    ];
    for (const evt of forwardedEvents) {
      sock.on(evt, (...args: any[]) => {
        if (this.mode === 'online') {
          this.dispatch(evt, ...args);
        }
      });
    }
  }

  public activateStaticMode() {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.socket) {
      try {
        this.socket.removeAllListeners();
        this.socket.disconnect();
      } catch {
        // ignore
      }
      this.socket = null;
    }

    this.mode = 'static';
    this.connected = true;
    this.id = LOCAL_PLAYER_ID;
    this.dispatch('mode:change', this.mode);
    this.dispatch('connect');
    this.dispatch('lobbies:list', []);
  }

  public emit(event: string, ...args: any[]) {
    if (this.mode === 'online' && this.socket) {
      this.socket.emit(event, ...args);
      return;
    }
    if (this.mode === 'static') {
      this.handleStaticEmit(event, args);
    }
  }

  private destroyLocalRoom() {
    if (this.localRoom) {
      this.localRoom.destroy();
      this.localRoom = null;
    }
  }

  private handleStaticEmit(event: string, args: any[]) {
    switch (event) {
      case 'ping:check': {
        const sentAt = args[0];
        const cb = args[1];
        if (typeof cb === 'function') cb(sentAt);
        return;
      }
      case 'lobbies:refresh': {
        this.dispatch('lobbies:list', []);
        return;
      }
      case 'room:create': {
        const payload = (args[0] || {}) as {
          name?: string;
          colorIndex?: number;
          hat?: HatId;
          botCount?: number;
        };
        const cb = args[1] as ((res: { ok: boolean; code?: string; error?: string }) => void) | undefined;
        this.destroyLocalRoom();
        const code = generateLocalCode();
        const room = new GameEngineCore(
          code,
          {
            emitRoom: (evt, data) => {
              this.dispatch(evt, data);
            },
            emitPlayer: (playerId, evt, data) => {
              if (playerId === LOCAL_PLAYER_ID) {
                this.dispatch(evt, data);
              }
            },
          },
          () => {
            this.localRoom = null;
          }
        );
        this.localRoom = room;
        room.addHuman(LOCAL_PLAYER_ID, payload.name || 'Crewmate', payload.colorIndex, payload.hat);
        const requestedBots = Math.min(9, Math.max(0, payload.botCount ?? 0));
        for (let i = 0; i < requestedBots; i++) {
          room.addBot();
        }
        cb?.({ ok: true, code });
        return;
      }
      case 'room:join': {
        const cb = args[1] as ((res: { ok: boolean; error?: string }) => void) | undefined;
        cb?.({
          ok: false,
          error:
            'Static hosting mode runs locally in your browser. Launch a ship and add AI bots from the Dropship.',
        });
        return;
      }
      case 'room:leave': {
        this.destroyLocalRoom();
        return;
      }
      case 'room:customize': {
        this.localRoom?.updateCustomization(LOCAL_PLAYER_ID, args[0] || {});
        return;
      }
      case 'room:settings': {
        this.localRoom?.updateSettings(LOCAL_PLAYER_ID, (args[0] || {}) as Partial<GameSettings>);
        return;
      }
      case 'room:addBot': {
        this.localRoom?.addBot();
        return;
      }
      case 'room:removeBot': {
        this.localRoom?.removeBot(args[0] as string | undefined);
        return;
      }
      case 'room:fillBots': {
        this.localRoom?.fillWithBots(Number(args[0]) || 6);
        return;
      }
      case 'room:start': {
        const cb = args[0] as ((res: { ok: boolean; error?: string }) => void) | undefined;
        if (!this.localRoom) {
          cb?.({ ok: false, error: 'Room missing.' });
          return;
        }
        const res = this.localRoom.startGame(LOCAL_PLAYER_ID);
        cb?.(res);
        return;
      }
      case 'room:returnLobby': {
        this.localRoom?.returnToLobby(LOCAL_PLAYER_ID);
        return;
      }
      case 'player:move': {
        this.localRoom?.handlePlayerMove(LOCAL_PLAYER_ID, args[0]);
        return;
      }
      case 'player:kill': {
        this.localRoom?.handleKill(LOCAL_PLAYER_ID, args[0] as string | undefined);
        return;
      }
      case 'player:ventToggle': {
        this.localRoom?.handleVentToggle(LOCAL_PLAYER_ID);
        return;
      }
      case 'player:ventMove': {
        this.localRoom?.handleVentMove(LOCAL_PLAYER_ID, args[0] as string);
        return;
      }
      case 'task:complete': {
        this.localRoom?.handleTaskComplete(LOCAL_PLAYER_ID, args[0] as string);
        return;
      }
      case 'player:scan': {
        this.localRoom?.handleScanState(LOCAL_PLAYER_ID, Boolean(args[0]));
        return;
      }
      case 'player:cameras': {
        this.localRoom?.handleCamerasState(LOCAL_PLAYER_ID, Boolean(args[0]));
        return;
      }
      case 'player:shapeshift': {
        this.localRoom?.handleShapeshift(LOCAL_PLAYER_ID, (args[0] as string | null) ?? null);
        return;
      }
      case 'player:protect': {
        this.localRoom?.handleProtect(LOCAL_PLAYER_ID, args[0] as string | undefined);
        return;
      }
      case 'player:vitals': {
        this.localRoom?.handleVitalsState(LOCAL_PLAYER_ID, Boolean(args[0]));
        return;
      }
      case 'sabotage:trigger': {
        this.localRoom?.handleSabotageTrigger(LOCAL_PLAYER_ID, args[0] as SabotageType);
        return;
      }
      case 'sabotage:door': {
        this.localRoom?.handleDoorSabotage(LOCAL_PLAYER_ID, args[0] as DoorZoneId);
        return;
      }
      case 'sabotage:fix': {
        this.localRoom?.handleSabotageFix(LOCAL_PLAYER_ID, args[0]);
        return;
      }
      case 'meeting:call': {
        this.localRoom?.handleReportOrEmergency(LOCAL_PLAYER_ID, args[0] as 'REPORT' | 'EMERGENCY');
        return;
      }
      case 'meeting:vote': {
        this.localRoom?.handleVote(LOCAL_PLAYER_ID, args[0] as string | 'SKIP');
        return;
      }
      case 'meeting:skipDiscussion': {
        this.localRoom?.handleSkipDiscussion(LOCAL_PLAYER_ID);
        return;
      }
      case 'chat:send': {
        this.localRoom?.handleChat(LOCAL_PLAYER_ID, String(args[0] || ''));
        return;
      }
    }
  }
}

let transportInstance: GameTransport | null = null;

export function getTransport(): GameTransport {
  if (!transportInstance) {
    transportInstance = new GameTransport();
  }
  return transportInstance;
}
