import {
  BASE_PLAYER_SPEED,
  BOT_NAMES,
  CREW_COLORS,
  CRITICAL_SABOTAGE_DURATION_SEC,
  DEFAULT_SETTINGS,
  DOOR_CLOSE_DURATION_MS,
  DOOR_COOLDOWN_MS,
  ENGINEER_MAX_VENT_MS,
  ENGINEER_VENT_COOLDOWN_SEC,
  GUARDIAN_COOLDOWN_SEC,
  GUARDIAN_SHIELD_DURATION_MS,
  HATS,
  KILL_RANGE,
  PLAYER_RADIUS,
  PROTECT_RANGE,
  REPORT_RANGE,
  SABOTAGE_COOLDOWN_SEC,
  SCIENTIST_MAX_BATTERY_SEC,
  SCIENTIST_START_BATTERY_SEC,
  SERVER_TICK_MS,
  SHAPESHIFT_COOLDOWN_SEC,
  SHAPESHIFT_DURATION_MS,
  USE_RANGE,
  VENT_RANGE,
} from './constants';
import {
  ADMIN_MAP_CONSOLE,
  EMERGENCY_BUTTON_POS,
  findWaypointPath,
  getCafeteriaSpawn,
  getRoomNameAt,
  hasLineOfSight,
  LOBBY_SPAWN,
  pushOutOfClosedDoor,
  resolveMovement,
  SABOTAGE_CONSOLES,
  SECURITY_CAMS_CONSOLE,
  segmentHitsClosedDoor,
  SKELD_TASKS,
  SKELD_VENTS,
  SKELD_WAYPOINTS,
} from './mapData';
import type {
  ActiveSabotage,
  ChatMessage,
  CompactPlayerTuple,
  DeadBody,
  DoorState,
  DoorZoneId,
  GameOverState,
  GamePhase,
  GameSettings,
  HatId,
  KillEventPayload,
  KillStyle,
  MeetingState,
  PlayerState,
  PlayerTask,
  RolePreference,
  RoomPublicState,
  SabotageType,
  ShapeshiftEvidence,
  SubRole,
  TickBroadcast,
  WorldKillFxPayload,
} from './types';

export interface EngineEmitter {
  emitRoom: (event: string, payload: unknown) => void;
  emitPlayer: (playerId: string, event: string, payload: unknown) => void;
}

interface BotMemory {
  path: { x: number; y: number }[];
  targetTaskId: string | null;
  waitUntil: number;
  isFixingSabotage: boolean;
  sabotageTarget: { x: number; y: number; panelKey: string; type: SabotageType } | null;
  obviousSuspectId: string | null; // Caught red-handed (kill, vent, or fleeing corpse)
  obviousReason: 'KILL' | 'VENT' | 'BODY' | null;
  obviousRoom: string | null;
  lastRoom: string;
  rushingButton: boolean; // Sprinting to Cafeteria emergency button to expose an obvious Impostor!
  suspicion: Map<string, number>; // Accumulated forensic suspicion score per player
  buddyTicks: Map<string, number>; // Time safely walking alongside another player (builds trust/alibi)
  recentSightings: Map<string, { name: string; room: string; time: number }>;
  clearedIds: Set<string>;
  nextSabotageTryAt: number;
  nextDoorTryAt: number;
  ventExitAt: number;
  meetingSpoke: boolean;
  meetingSpeakAt: number;
  meetingReacted: boolean;
  pendingReactionAt: number;
  pendingReactionText: string | null;
  plannedVote: string | 'SKIP' | null;
  meetingVoted: boolean;
  meetingVoteAt: number;
  stuckCounter: number;
  personality: 'diligent' | 'cautious' | 'detective';
}

const ALL_DOOR_ZONES: DoorZoneId[] = [
  'CAFETERIA',
  'STORAGE',
  'ELECTRICAL',
  'MEDBAY',
  'SECURITY',
  'UPPER_ENGINE',
  'LOWER_ENGINE',
];

function createEmptyDoors(): Record<DoorZoneId, DoorState> {
  const doors = {} as Record<DoorZoneId, DoorState>;
  for (const z of ALL_DOOR_ZONES) {
    doors[z] = { zoneId: z, closedUntil: 0, cooldownUntil: 0 };
  }
  return doors;
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Shared authoritative game engine powering BOTH:
 * 1) Node.js Socket.IO multiplayer rooms (1-10 humans + bots)
 * 2) In-browser Static Mode (GitHub Pages offline solo + bots with 0ms latency)
 */
export class GameEngineCore {
  public readonly code: string;
  public phase: GamePhase = 'LOBBY';
  public phaseEndsAt = 0;
  public settings: GameSettings = { ...DEFAULT_SETTINGS };
  public players = new Map<string, PlayerState>();
  public bodies: DeadBody[] = [];
  public shapeshiftEvidence: ShapeshiftEvidence[] = [];
  public sabotage: ActiveSabotage | null = null;
  public sabotageCooldown = 14;
  public doors: Record<DoorZoneId, DoorState> = createEmptyDoors();
  public meeting: MeetingState | null = null;
  public chat: ChatMessage[] = [];
  public gameOver: GameOverState | null = null;
  public cameraUsers = new Set<string>();
  public vitalsUsers = new Set<string>();
  private guardianAssigned = false;

  private emitter: EngineEmitter;
  private botMemory = new Map<string, BotMemory>();
  private humanAccusedId: string | null = null; // Living player called out by human in meeting chat
  private humanCalledSkip = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = Date.now();
  private onEmptyCallback: (code: string) => void;

  // Delta-tracking for compact 30Hz ticks
  private lastSentSc = -1;
  private lastSentCam = false;
  private lastSentTp = '';
  private lastSentSab = '';
  private lastSentDoors = '';

  constructor(code: string, emitter: EngineEmitter, onEmpty: (code: string) => void) {
    this.code = code;
    this.emitter = emitter;
    this.onEmptyCallback = onEmpty;
    this.startLoop();
  }

  private startLoop() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.lastTickAt = Date.now();
    this.tickTimer = setInterval(() => this.tick(), SERVER_TICK_MS);
  }

  public destroy() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  public getHumanCount(): number {
    let n = 0;
    for (const p of this.players.values()) {
      if (!p.isBot && p.connected) n++;
    }
    return n;
  }

  public getBotCount(): number {
    let n = 0;
    for (const p of this.players.values()) {
      if (p.isBot) n++;
    }
    return n;
  }

  public getHostName(): string {
    for (const p of this.players.values()) {
      if (p.isHost) return p.name;
    }
    return 'Crew';
  }

  private getAvailableColor(): number {
    const used = new Set<number>();
    for (const p of this.players.values()) used.add(p.colorIndex);
    for (let i = 0; i < CREW_COLORS.length; i++) {
      if (!used.has(i)) return i;
    }
    return Math.floor(Math.random() * CREW_COLORS.length);
  }

  private getAvailableBotName(): string {
    const used = new Set<string>();
    for (const p of this.players.values()) used.add(p.name.toLowerCase());
    for (const n of BOT_NAMES) {
      if (!used.has(n.toLowerCase())) return n;
    }
    return `Bot ${Math.floor(Math.random() * 90 + 10)}`;
  }

  public addHuman(socketId: string, name: string, preferredColor?: number, hat?: HatId): PlayerState | null {
    if (this.players.size >= this.settings.maxPlayers) return null;
    if (this.phase !== 'LOBBY') return null;

    const cleanName = (name || 'Crewmate').trim().slice(0, 14) || 'Crewmate';
    const isHost = this.getHumanCount() === 0;
    const colorTaken = Array.from(this.players.values()).some((p) => p.colorIndex === preferredColor);
    const colorIndex =
      preferredColor !== undefined && preferredColor >= 0 && preferredColor < CREW_COLORS.length && !colorTaken
        ? preferredColor
        : this.getAvailableColor();

    const offsetAngle = Math.random() * Math.PI * 2;
    const player: PlayerState = {
      id: socketId,
      name: cleanName,
      colorIndex,
      hat: hat || 'none',
      isBot: false,
      isHost,
      x: LOBBY_SPAWN.x + Math.cos(offsetAngle) * 70,
      y: LOBBY_SPAWN.y + Math.sin(offsetAngle) * 50,
      vx: 0,
      vy: 0,
      facing: 1,
      isMoving: false,
      alive: true,
      role: 'CREWMATE',
      subRole: 'NONE',
      inVent: false,
      ventId: null,
      scanning: false,
      killCooldown: 0,
      abilityCooldown: 0,
      abilityActiveUntil: 0,
      shapeshiftTargetId: null,
      protectedUntil: 0,
      vitalsBattery: SCIENTIST_START_BATTERY_SEC,
      emergencyCooldown: 0,
      emergenciesLeft: this.settings.emergencyMeetings,
      tasks: [],
      connected: true,
      lastSeq: 0,
    };

    this.players.set(socketId, player);
    if (this.getHumanCount() > 1 && this.settings.soloRolePreference !== 'RANDOM') {
      this.settings.soloRolePreference = 'RANDOM';
    }
    this.broadcastFullState();
    return player;
  }

  public addBot(): PlayerState | null {
    if (this.phase !== 'LOBBY') return null;
    if (this.players.size >= this.settings.maxPlayers) return null;

    const botId = uid('bot');
    const offsetAngle = Math.random() * Math.PI * 2;
    const hatChoice = HATS[Math.floor(Math.random() * HATS.length)].id;
    const bot: PlayerState = {
      id: botId,
      name: this.getAvailableBotName(),
      colorIndex: this.getAvailableColor(),
      hat: Math.random() < 0.7 ? hatChoice : 'none',
      isBot: true,
      isHost: false,
      x: LOBBY_SPAWN.x + Math.cos(offsetAngle) * 110,
      y: LOBBY_SPAWN.y + Math.sin(offsetAngle) * 70,
      vx: 0,
      vy: 0,
      facing: Math.random() < 0.5 ? 1 : -1,
      isMoving: false,
      alive: true,
      role: 'CREWMATE',
      subRole: 'NONE',
      inVent: false,
      ventId: null,
      scanning: false,
      killCooldown: 0,
      abilityCooldown: 0,
      abilityActiveUntil: 0,
      shapeshiftTargetId: null,
      protectedUntil: 0,
      vitalsBattery: SCIENTIST_START_BATTERY_SEC,
      emergencyCooldown: 0,
      emergenciesLeft: this.settings.emergencyMeetings,
      tasks: [],
      connected: true,
      lastSeq: 0,
    };

    this.players.set(botId, bot);
    this.initBotMemory(botId);
    this.broadcastFullState();
    return bot;
  }

  public removeBot(botId?: string): boolean {
    if (this.phase !== 'LOBBY') return false;
    if (botId) {
      const p = this.players.get(botId);
      if (p && p.isBot) {
        this.players.delete(botId);
        this.botMemory.delete(botId);
        this.broadcastFullState();
        return true;
      }
      return false;
    }
    const bots = Array.from(this.players.values()).filter((p) => p.isBot);
    if (bots.length === 0) return false;
    const last = bots[bots.length - 1];
    this.players.delete(last.id);
    this.botMemory.delete(last.id);
    this.broadcastFullState();
    return true;
  }

  public fillWithBots(targetTotal: number) {
    if (this.phase !== 'LOBBY') return;
    const clamped = Math.min(this.settings.maxPlayers, Math.max(4, targetTotal));
    while (this.players.size < clamped) {
      if (!this.addBot()) break;
    }
  }

  public removePlayer(socketId: string) {
    const p = this.players.get(socketId);
    if (!p) return;
    this.cameraUsers.delete(socketId);

    const wasHost = p.isHost;
    this.players.delete(socketId);

    if (this.getHumanCount() === 0) {
      this.destroy();
      this.onEmptyCallback(this.code);
      return;
    }

    if (wasHost) {
      for (const candidate of this.players.values()) {
        if (!candidate.isBot && candidate.connected) {
          candidate.isHost = true;
          break;
        }
      }
    }

    if (this.phase === 'PLAYING' || this.phase === 'MEETING_DISCUSS' || this.phase === 'MEETING_VOTE') {
      this.checkWinConditions();
    }
    this.broadcastFullState();
  }

  public updateCustomization(socketId: string, data: { name?: string; colorIndex?: number; hat?: HatId }) {
    const p = this.players.get(socketId);
    if (!p || this.phase !== 'LOBBY') return;

    if (data.name !== undefined) {
      const clean = data.name.trim().slice(0, 14);
      if (clean.length > 0) p.name = clean;
    }
    if (data.colorIndex !== undefined && data.colorIndex >= 0 && data.colorIndex < CREW_COLORS.length) {
      const taken = Array.from(this.players.values()).some(
        (other) => other.id !== socketId && other.colorIndex === data.colorIndex
      );
      if (!taken) p.colorIndex = data.colorIndex;
    }
    if (data.hat !== undefined) {
      p.hat = data.hat;
    }
    this.broadcastFullState();
  }

  public updateSettings(socketId: string, partial: Partial<GameSettings>) {
    const p = this.players.get(socketId);
    if (!p || !p.isHost || this.phase !== 'LOBBY') return;

    const validPrefs: RolePreference[] = [
      'RANDOM',
      'CREWMATE',
      'IMPOSTOR',
      'ENGINEER',
      'SCIENTIST',
      'SHAPESHIFTER',
    ];
    const requestedPref = partial.soloRolePreference ?? this.settings.soloRolePreference;
    const safePref: RolePreference =
      this.getHumanCount() === 1 && validPrefs.includes(requestedPref) ? requestedPref : 'RANDOM';

    this.settings = {
      ...this.settings,
      ...partial,
      maxPlayers: Math.min(10, Math.max(4, partial.maxPlayers ?? this.settings.maxPlayers)),
      impostorCount: partial.impostorCount === 2 ? 2 : 1,
      killCooldown: Math.min(45, Math.max(10, partial.killCooldown ?? this.settings.killCooldown)),
      playerSpeed: Math.min(1.5, Math.max(0.75, partial.playerSpeed ?? this.settings.playerSpeed)),
      discussionTime: Math.min(45, Math.max(0, partial.discussionTime ?? this.settings.discussionTime)),
      votingTime: Math.min(90, Math.max(15, partial.votingTime ?? this.settings.votingTime)),
      tasksPerPlayer: Math.min(8, Math.max(3, partial.tasksPerPlayer ?? this.settings.tasksPerPlayer)),
      soloRolePreference: safePref,
    };
    this.broadcastFullState();
  }

  public startGame(socketId: string): { ok: boolean; error?: string } {
    const requester = this.players.get(socketId);
    if (!requester || !requester.isHost) return { ok: false, error: 'Only the host can start.' };
    if (this.phase !== 'LOBBY') return { ok: false, error: 'Game already in progress.' };
    if (this.players.size < 4) {
      return { ok: false, error: 'Need at least 4 crewmates (wait for players or add AI bots).' };
    }

    const list = Array.from(this.players.values());
    const shuffled = [...list].sort(() => Math.random() - 0.5);
    const impCount = list.length >= 7 ? this.settings.impostorCount : 1;

    // Allow choosing your exact role ONLY when playing solo with AI bots
    const isSoloWithBots = this.getHumanCount() === 1 && this.getBotCount() >= 1;
    const soloHuman = isSoloWithBots ? list.find((p) => !p.isBot) ?? null : null;
    const rolePref: RolePreference =
      soloHuman && this.settings.soloRolePreference ? this.settings.soloRolePreference : 'RANDOM';

    const impostorIds = new Set<string>();
    const subRoles = new Map<string, SubRole>();

    if (soloHuman && rolePref !== 'RANDOM') {
      const shuffledBots = shuffled.filter((p) => p.id !== soloHuman.id);
      if (rolePref === 'IMPOSTOR' || rolePref === 'SHAPESHIFTER') {
        impostorIds.add(soloHuman.id);
        for (let i = 0; i < impCount - 1 && i < shuffledBots.length; i++) {
          impostorIds.add(shuffledBots[i].id);
        }
        if (rolePref === 'SHAPESHIFTER') {
          subRoles.set(soloHuman.id, 'SHAPESHIFTER');
        } else {
          subRoles.set(soloHuman.id, 'NONE');
          if (this.settings.specialRoles) {
            const botImp = shuffledBots.find((b) => impostorIds.has(b.id));
            if (botImp) subRoles.set(botImp.id, 'SHAPESHIFTER');
          }
        }
        if (this.settings.specialRoles) {
          const crewBots = shuffledBots.filter((b) => !impostorIds.has(b.id));
          if (crewBots[0]) subRoles.set(crewBots[0].id, 'ENGINEER');
          if (crewBots[1]) subRoles.set(crewBots[1].id, 'SCIENTIST');
        }
      } else {
        // Solo human picked CREWMATE, ENGINEER, or SCIENTIST -> pick all Impostors from bots
        for (let i = 0; i < impCount && i < shuffledBots.length; i++) {
          impostorIds.add(shuffledBots[i].id);
        }
        const impBots = shuffledBots.filter((b) => impostorIds.has(b.id));
        const crewBots = shuffledBots.filter((b) => !impostorIds.has(b.id));

        if (this.settings.specialRoles && impBots[0]) {
          subRoles.set(impBots[0].id, 'SHAPESHIFTER');
        }

        if (rolePref === 'ENGINEER') {
          subRoles.set(soloHuman.id, 'ENGINEER');
          if (this.settings.specialRoles && crewBots[0]) subRoles.set(crewBots[0].id, 'SCIENTIST');
        } else if (rolePref === 'SCIENTIST') {
          subRoles.set(soloHuman.id, 'SCIENTIST');
          if (this.settings.specialRoles && crewBots[0]) subRoles.set(crewBots[0].id, 'ENGINEER');
        } else {
          subRoles.set(soloHuman.id, 'NONE');
          if (this.settings.specialRoles) {
            if (crewBots[0]) subRoles.set(crewBots[0].id, 'ENGINEER');
            if (crewBots[1]) subRoles.set(crewBots[1].id, 'SCIENTIST');
          }
        }
      }
    } else {
      for (const imp of shuffled.slice(0, impCount)) {
        impostorIds.add(imp.id);
      }

      // Assign Special Roles cleanly (Engineer, Scientist, Shapeshifter; Guardian Angel on first Crewmate death)
      if (this.settings.specialRoles) {
        const impList = shuffled.filter((p) => impostorIds.has(p.id));
        if (impList.length > 0) {
          const humanImp = impList.find((p) => !p.isBot);
          subRoles.set((humanImp ?? impList[0]).id, 'SHAPESHIFTER');
        }

        const crewList = shuffled.filter((p) => !impostorIds.has(p.id));
        const orderedCrew = [...crewList].sort((a, b) => {
          if (!a.isBot && b.isBot) return Math.random() < 0.72 ? -1 : 1;
          if (a.isBot && !b.isBot) return Math.random() < 0.72 ? 1 : -1;
          return 0;
        });
        if (orderedCrew[0]) subRoles.set(orderedCrew[0].id, 'ENGINEER');
        if (orderedCrew[1]) subRoles.set(orderedCrew[1].id, 'SCIENTIST');
      }
    }

    this.bodies = [];
    this.shapeshiftEvidence = [];
    this.sabotage = null;
    this.sabotageCooldown = 12;
    this.doors = createEmptyDoors();
    this.meeting = null;
    this.chat = [];
    this.gameOver = null;
    this.cameraUsers.clear();
    this.vitalsUsers.clear();
    this.guardianAssigned = false;

    list.forEach((p, idx) => {
      const spawn = getCafeteriaSpawn(idx, list.length);
      p.x = spawn.x;
      p.y = spawn.y;
      p.vx = 0;
      p.vy = 0;
      p.isMoving = false;
      p.alive = true;
      p.inVent = false;
      p.ventId = null;
      p.scanning = false;
      p.role = impostorIds.has(p.id) ? 'IMPOSTOR' : 'CREWMATE';
      p.subRole = subRoles.get(p.id) ?? 'NONE';
      p.killCooldown = 11;
      p.abilityCooldown = 8;
      p.abilityActiveUntil = 0;
      p.shapeshiftTargetId = null;
      p.shapeshiftPrevTargetId = null;
      p.shapeshiftAnimStart = 0;
      p.shapeshiftAnimUntil = 0;
      p.protectedUntil = 0;
      p.vitalsBattery = SCIENTIST_START_BATTERY_SEC;
      p.emergencyCooldown = this.settings.emergencyCooldown;
      p.emergenciesLeft = this.settings.emergencyMeetings;
      p.tasks = this.generateTasksForPlayer(this.settings.tasksPerPlayer);
      if (p.isBot) this.initBotMemory(p.id);
    });

    this.phase = 'ROLE_REVEAL';
    this.phaseEndsAt = Date.now() + 4500;
    this.broadcastFullState();
    this.emitter.emitRoom('sfx:play', 'role_reveal');
    return { ok: true };
  }

  public returnToLobby(socketId: string) {
    const requester = this.players.get(socketId);
    if (!requester || !requester.isHost) return;
    this.resetToLobby();
  }

  private resetToLobby() {
    this.phase = 'LOBBY';
    this.phaseEndsAt = 0;
    this.bodies = [];
    this.shapeshiftEvidence = [];
    this.sabotage = null;
    this.doors = createEmptyDoors();
    this.meeting = null;
    this.chat = [];
    this.gameOver = null;
    this.cameraUsers.clear();

    let idx = 0;
    for (const p of this.players.values()) {
      const angle = (idx / Math.max(1, this.players.size)) * Math.PI * 2;
      p.x = LOBBY_SPAWN.x + Math.cos(angle) * 85;
      p.y = LOBBY_SPAWN.y + Math.sin(angle) * 65;
      p.vx = 0;
      p.vy = 0;
      p.isMoving = false;
      p.alive = true;
      p.role = 'CREWMATE';
      p.inVent = false;
      p.ventId = null;
      p.scanning = false;
      p.subRole = 'NONE';
      p.abilityCooldown = 0;
      p.abilityActiveUntil = 0;
      p.shapeshiftTargetId = null;
      p.shapeshiftPrevTargetId = null;
      p.shapeshiftAnimStart = 0;
      p.shapeshiftAnimUntil = 0;
      p.protectedUntil = 0;
      p.vitalsBattery = SCIENTIST_START_BATTERY_SEC;
      p.tasks = [];
      if (p.isBot) this.initBotMemory(p.id);
      idx++;
    }
    this.vitalsUsers.clear();
    this.guardianAssigned = false;
    this.broadcastFullState();
  }

  private generateTasksForPlayer(count: number): PlayerTask[] {
    const pool = [...SKELD_TASKS].sort(() => Math.random() - 0.5);
    return pool.slice(0, Math.min(count, pool.length)).map((def) => ({
      id: uid('task'),
      taskDefId: def.id,
      type: def.type,
      label: def.label,
      roomId: def.roomId,
      roomName: def.roomName,
      x: def.x,
      y: def.y,
      completed: false,
    }));
  }

  private initBotMemory(botId: string) {
    const personalities: BotMemory['personality'][] = ['diligent', 'cautious', 'detective'];
    this.botMemory.set(botId, {
      path: [],
      targetTaskId: null,
      waitUntil: Date.now() + 450 + Math.random() * 900,
      isFixingSabotage: false,
      sabotageTarget: null,
      obviousSuspectId: null,
      obviousReason: null,
      obviousRoom: null,
      lastRoom: 'Cafeteria',
      rushingButton: false,
      suspicion: new Map(),
      buddyTicks: new Map(),
      recentSightings: new Map(),
      clearedIds: new Set(),
      nextSabotageTryAt: Date.now() + 16000 + Math.random() * 14000,
      nextDoorTryAt: Date.now() + 12000 + Math.random() * 12000,
      ventExitAt: 0,
      meetingSpoke: false,
      meetingSpeakAt: 0,
      meetingReacted: false,
      pendingReactionAt: 0,
      pendingReactionText: null,
      plannedVote: null,
      meetingVoted: false,
      meetingVoteAt: 0,
      stuckCounter: 0,
      personality: personalities[Math.floor(Math.random() * personalities.length)],
    });
  }

  // ==========================================================================
  // AUTHORITATIVE PLAYER ACTIONS
  // ==========================================================================
  public handlePlayerMove(
    socketId: string,
    payload: { x: number; y: number; vx: number; vy: number; facing: 1 | -1; moving: boolean; seq: number }
  ) {
    const p = this.players.get(socketId);
    if (!p || p.isBot) return;
    if (this.phase !== 'LOBBY' && this.phase !== 'PLAYING') return;
    if (p.inVent) return;
    if (payload.seq <= p.lastSeq) return;

    const isLobby = this.phase === 'LOBBY';
    const isGhost = !p.alive;
    const maxStep = BASE_PLAYER_SPEED * this.settings.playerSpeed * 0.28 + 48;
    const dx = payload.x - p.x;
    const dy = payload.y - p.y;
    const dist = Math.hypot(dx, dy);

    let clampedDx = dx;
    let clampedDy = dy;
    if (dist > maxStep) {
      clampedDx = (dx / dist) * maxStep;
      clampedDy = (dy / dist) * maxStep;
    }

    const resolved = resolveMovement(
      p.x,
      p.y,
      clampedDx,
      clampedDy,
      PLAYER_RADIUS,
      isLobby,
      isGhost,
      isLobby ? undefined : this.doors,
      Date.now()
    );

    p.x = resolved.x;
    p.y = resolved.y;
    p.vx = payload.vx;
    p.vy = payload.vy;
    p.facing = payload.facing;
    p.isMoving = payload.moving;
    p.lastSeq = payload.seq;

    if (p.scanning && payload.moving) {
      p.scanning = false;
    }
  }

  public handleKill(killerId: string, targetId?: string): boolean {
    if (this.phase !== 'PLAYING') return false;
    const killer = this.players.get(killerId);
    if (!killer || !killer.alive || killer.role !== 'IMPOSTOR' || killer.inVent) return false;
    if (killer.killCooldown > 0.1) return false;

    const now = Date.now();
    let victim: PlayerState | null = null;
    let bestDist = KILL_RANGE;

    for (const candidate of this.players.values()) {
      if (candidate.id === killerId || !candidate.alive || candidate.role === 'IMPOSTOR') continue;
      if (targetId && candidate.id !== targetId) continue;
      const d = Math.hypot(candidate.x - killer.x, candidate.y - killer.y);
      if (d <= bestDist && hasLineOfSight(killer.x, killer.y, candidate.x, candidate.y, false, this.doors, now)) {
        bestDist = d;
        victim = candidate;
      }
    }

    if (!victim) return false;

    // GUARDIAN ANGEL SHIELD CHECK: blocks the kill, shatters shield, resets half kill cooldown!
    if (victim.protectedUntil > now) {
      victim.protectedUntil = 0;
      killer.killCooldown = Math.max(5, Math.round(this.settings.killCooldown * 0.5));
      this.emitter.emitPlayer(killer.id, 'sfx:play', 'door_slam');
      this.emitter.emitPlayer(victim.id, 'sfx:play', 'task_complete');
      this.emitter.emitPlayer(killer.id, 'player:shieldBlocked', {
        targetName: victim.name,
        isTarget: false,
      });
      this.emitter.emitPlayer(victim.id, 'player:shieldBlocked', {
        targetName: victim.name,
        isTarget: true,
      });
      this.broadcastFullState();
      return false;
    }

    killer.x = victim.x;
    killer.y = victim.y;
    killer.killCooldown = this.settings.killCooldown;
    victim.alive = false;
    victim.scanning = false;
    victim.inVent = false;
    victim.ventId = null;
    victim.protectedUntil = 0;
    this.cameraUsers.delete(victim.id);
    this.vitalsUsers.delete(victim.id);

    // Promote first eliminated Crewmate to Guardian Angel when Special Roles are enabled!
    if (this.settings.specialRoles && !this.guardianAssigned && victim.role === 'CREWMATE') {
      this.guardianAssigned = true;
      victim.subRole = 'GUARDIAN_ANGEL';
      victim.abilityCooldown = 8;
    }

    const roomName = getRoomNameAt(victim.x, victim.y);
    const body: DeadBody = {
      id: uid('body'),
      victimId: victim.id,
      victimName: victim.name,
      colorIndex: victim.colorIndex,
      x: victim.x,
      y: victim.y,
      roomName,
      reported: false,
    };
    this.bodies.push(body);

    // If the killer is Shapeshifted, witnesses see the DISGUISED appearance and blame that person!
    const disguise =
      killer.shapeshiftTargetId && killer.abilityActiveUntil > now
        ? this.players.get(killer.shapeshiftTargetId)
        : null;
    const apparentKillerId = disguise ? disguise.id : killer.id;

    // Witness bots in line of sight immediately recognize the apparent killer & rush to report/button!
    for (const witness of this.players.values()) {
      if (!witness.isBot || !witness.alive || witness.role === 'IMPOSTOR') continue;
      const d = Math.hypot(witness.x - killer.x, witness.y - killer.y);
      const vis = this.sabotage?.type === 'LIGHTS' ? this.settings.crewVision * 0.5 : this.settings.crewVision;
      if (d <= vis * 1.05 && hasLineOfSight(witness.x, witness.y, killer.x, killer.y, false, this.doors, now)) {
        const mem = this.botMemory.get(witness.id);
        if (mem && apparentKillerId !== witness.id) {
          mem.obviousSuspectId = apparentKillerId;
          mem.obviousReason = 'KILL';
          mem.obviousRoom = getRoomNameAt(killer.x, killer.y);
          mem.suspicion.set(apparentKillerId, 100);
          mem.clearedIds.delete(apparentKillerId);
          mem.waitUntil = 0;
          // Sprint straight toward body to report or toward Cafeteria button!
          mem.path = findWaypointPath(witness.x, witness.y, victim.x, victim.y);
        }
      }
    }

    const styles: KillStyle[] = ['TONGUE', 'KNIFE', 'LASER', 'NECK_SNAP'];
    const style = styles[Math.floor(Math.random() * styles.length)];
    const shownKiller = disguise ?? killer;

    const killPayloadBase = {
      killerId: shownKiller.id,
      killerName: shownKiller.name,
      killerColor: shownKiller.colorIndex,
      killerHat: shownKiller.hat,
      victimId: victim.id,
      victimName: victim.name,
      victimColor: victim.colorIndex,
      victimHat: victim.hat,
      style,
    };

    const worldKillFx: WorldKillFxPayload = {
      id: uid('kfx'),
      x: victim.x,
      y: victim.y,
      killerColor: shownKiller.colorIndex,
      victimColor: victim.colorIndex,
      style,
      facing: killer.facing,
    };
    this.emitter.emitRoom('world:killFx', worldKillFx);

    if (!killer.isBot) {
      this.emitter.emitPlayer(killer.id, 'sfx:play', 'kill');
      const killerEvent: KillEventPayload = { ...killPayloadBase, isVictim: false };
      this.emitter.emitPlayer(killer.id, 'player:killed', killerEvent);
    }
    if (!victim.isBot) {
      this.emitter.emitPlayer(victim.id, 'sfx:play', 'killed');
      const victimEvent: KillEventPayload = { ...killPayloadBase, isVictim: true };
      this.emitter.emitPlayer(victim.id, 'player:killed', victimEvent);
    }

    this.checkWinConditions();
    this.broadcastFullState();
    return true;
  }

  private alertBotsOfObviousVent(venter: PlayerState) {
    const now = Date.now();
    const vis = this.sabotage?.type === 'LIGHTS' ? this.settings.crewVision * 0.5 : this.settings.crewVision;
    const disguise =
      venter.shapeshiftTargetId && venter.abilityActiveUntil > now
        ? this.players.get(venter.shapeshiftTargetId)
        : null;
    const apparentId = disguise ? disguise.id : venter.id;

    for (const witness of this.players.values()) {
      if (!witness.isBot || !witness.alive || witness.role === 'IMPOSTOR') continue;
      if (apparentId === witness.id) continue;
      const d = Math.hypot(witness.x - venter.x, witness.y - venter.y);
      if (d <= vis * 1.05 && hasLineOfSight(witness.x, witness.y, venter.x, venter.y, false, this.doors, now)) {
        const mem = this.botMemory.get(witness.id);
        if (mem) {
          // If Special Roles are ON, an Engineer can vent — bots raise strong suspicion instead of 100% blind certainty unless already sus
          if (this.settings.specialRoles && venter.subRole === 'ENGINEER') {
            mem.suspicion.set(apparentId, Math.max(mem.suspicion.get(apparentId) ?? 0, 52));
          } else {
            mem.obviousSuspectId = apparentId;
            mem.obviousReason = 'VENT';
            mem.obviousRoom = getRoomNameAt(venter.x, venter.y);
            mem.suspicion.set(apparentId, 100);
            mem.clearedIds.delete(apparentId);
            if (witness.emergenciesLeft > 0) {
              mem.rushingButton = true;
              mem.waitUntil = 0;
              mem.targetTaskId = null;
              mem.path = findWaypointPath(witness.x, witness.y, EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y);
            }
          }
        }
      }
    }
  }

  public handleVentToggle(playerId: string) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    const canUseVents = p && p.alive && (p.role === 'IMPOSTOR' || p.subRole === 'ENGINEER');
    if (!canUseVents) return;

    const now = Date.now();
    if (p.inVent) {
      p.inVent = false;
      p.ventId = null;
      if (p.subRole === 'ENGINEER') {
        p.abilityActiveUntil = 0;
        p.abilityCooldown = ENGINEER_VENT_COOLDOWN_SEC;
      }
      this.alertBotsOfObviousVent(p);
      if (!p.isBot) this.emitter.emitPlayer(p.id, 'sfx:play', 'vent');
      this.broadcastFullState();
      return;
    }

    if (p.subRole === 'ENGINEER' && p.abilityCooldown > 0.1) return;

    let closest = null;
    let bestD = VENT_RANGE;
    for (const v of SKELD_VENTS) {
      const d = Math.hypot(v.x - p.x, v.y - p.y);
      if (d <= bestD) {
        bestD = d;
        closest = v;
      }
    }
    if (!closest) return;

    this.alertBotsOfObviousVent(p);
    p.inVent = true;
    p.ventId = closest.id;
    p.x = closest.x;
    p.y = closest.y;
    p.vx = 0;
    p.vy = 0;
    p.isMoving = false;
    if (p.subRole === 'ENGINEER') {
      p.abilityActiveUntil = now + ENGINEER_MAX_VENT_MS;
    }
    if (!p.isBot) this.emitter.emitPlayer(p.id, 'sfx:play', 'vent');
    this.broadcastFullState();
  }

  public handleVentMove(playerId: string, targetVentId: string) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    const canUseVents = p && p.alive && (p.role === 'IMPOSTOR' || p.subRole === 'ENGINEER');
    if (!canUseVents || !p.inVent || !p.ventId) return;

    const currentVent = SKELD_VENTS.find((v) => v.id === p.ventId);
    if (!currentVent || !currentVent.links.includes(targetVentId)) return;
    const nextVent = SKELD_VENTS.find((v) => v.id === targetVentId);
    if (!nextVent) return;

    p.ventId = nextVent.id;
    p.x = nextVent.x;
    p.y = nextVent.y;
    if (!p.isBot) this.emitter.emitPlayer(p.id, 'sfx:play', 'vent');
    this.broadcastFullState();
  }

  private triggerShapeshiftAnim(p: PlayerState, prevTargetId: string | null, now: number) {
    p.shapeshiftPrevTargetId = prevTargetId;
    p.shapeshiftAnimStart = now;
    p.shapeshiftAnimUntil = now + 1150;

    // Leave authentic temporary shed-skin evidence puddle in the Impostor's TRUE color
    this.shapeshiftEvidence.push({
      id: uid('sev'),
      x: p.x,
      y: p.y,
      colorIndex: p.colorIndex,
      createdAt: now,
    });
    if (this.shapeshiftEvidence.length > 14) {
      this.shapeshiftEvidence.shift();
    }

    // Play squishy morph sound for self and nearby humans in LOS
    for (const listener of this.players.values()) {
      if (listener.isBot || !listener.connected) continue;
      if (
        listener.id === p.id ||
        (Math.hypot(listener.x - p.x, listener.y - p.y) <= this.settings.crewVision * 1.15 &&
          hasLineOfSight(listener.x, listener.y, p.x, p.y, false, this.doors, now))
      ) {
        this.emitter.emitPlayer(listener.id, 'sfx:play', 'shapeshift');
      }
    }

    // Bots with direct LOS witness the TRUE color egg and know who the Shapeshifter is!
    const vis = this.sabotage?.type === 'LIGHTS' ? this.settings.crewVision * 0.5 : this.settings.crewVision;
    for (const witness of this.players.values()) {
      if (!witness.isBot || !witness.alive || witness.role === 'IMPOSTOR') continue;
      if (witness.id === p.id) continue;
      const d = Math.hypot(witness.x - p.x, witness.y - p.y);
      if (d <= vis && hasLineOfSight(witness.x, witness.y, p.x, p.y, false, this.doors, now)) {
        const mem = this.botMemory.get(witness.id);
        if (mem) {
          mem.obviousSuspectId = p.id;
          mem.obviousReason = 'VENT';
          mem.obviousRoom = getRoomNameAt(p.x, p.y);
          mem.suspicion.set(p.id, 100);
          mem.clearedIds.delete(p.id);
        }
      }
    }
  }

  public handleShapeshift(playerId: string, targetId: string | null) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.role !== 'IMPOSTOR' || p.subRole !== 'SHAPESHIFTER' || p.inVent) return;

    const now = Date.now();
    // Unshift early
    if (!targetId) {
      if (p.shapeshiftTargetId) {
        const prev = p.shapeshiftTargetId;
        p.shapeshiftTargetId = null;
        p.abilityActiveUntil = 0;
        p.abilityCooldown = Math.max(p.abilityCooldown, SHAPESHIFT_COOLDOWN_SEC);
        this.triggerShapeshiftAnim(p, prev, now);
        this.broadcastFullState();
      }
      return;
    }

    if (p.abilityCooldown > 0.1 || p.shapeshiftTargetId) return;
    const target = this.players.get(targetId);
    if (!target || !target.alive || target.id === p.id) return;

    p.shapeshiftTargetId = target.id;
    p.abilityActiveUntil = now + SHAPESHIFT_DURATION_MS;
    p.abilityCooldown = SHAPESHIFT_COOLDOWN_SEC;
    this.triggerShapeshiftAnim(p, null, now);
    this.broadcastFullState();
  }

  public handleProtect(playerId: string, targetId?: string) {
    if (this.phase !== 'PLAYING') return;
    const angel = this.players.get(playerId);
    if (!angel || angel.alive || angel.subRole !== 'GUARDIAN_ANGEL') return;
    if (angel.abilityCooldown > 0.1) return;

    let bestTarget: PlayerState | null = null;
    let bestD = PROTECT_RANGE;
    for (const cand of this.players.values()) {
      if (!cand.alive || cand.id === angel.id) continue;
      if (targetId && cand.id !== targetId) continue;
      const d = Math.hypot(cand.x - angel.x, cand.y - angel.y);
      if (d <= bestD) {
        bestD = d;
        bestTarget = cand;
      }
    }
    if (!bestTarget) return;

    const now = Date.now();
    bestTarget.protectedUntil = now + GUARDIAN_SHIELD_DURATION_MS;
    angel.abilityCooldown = GUARDIAN_COOLDOWN_SEC;
    if (!angel.isBot) this.emitter.emitPlayer(angel.id, 'sfx:play', 'task_complete');
    this.broadcastFullState();
  }

  public handleVitalsState(playerId: string, active: boolean) {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.subRole !== 'SCIENTIST' || this.phase !== 'PLAYING') {
      this.vitalsUsers.delete(playerId);
      return;
    }
    if (active && p.vitalsBattery > 0.2) this.vitalsUsers.add(playerId);
    else this.vitalsUsers.delete(playerId);
  }

  public handleTaskComplete(playerId: string, taskId: string) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    if (!p || p.role !== 'CREWMATE') return;
    const task = p.tasks.find((t) => t.id === taskId);
    if (!task || task.completed) return;

    if (p.alive) {
      const d = Math.hypot(task.x - p.x, task.y - p.y);
      if (d > USE_RANGE + 55) return;
    }

    task.completed = true;
    p.scanning = false;
    if (p.subRole === 'SCIENTIST') {
      p.vitalsBattery = Math.min(SCIENTIST_MAX_BATTERY_SEC, p.vitalsBattery + 6);
    }
    if (!p.isBot) this.emitter.emitPlayer(p.id, 'sfx:play', 'task_complete');

    // MedBay visual scan clears players for nearby observing bots!
    if (task.type === 'SUBMIT_SCAN') {
      for (const bot of this.players.values()) {
        if (bot.isBot && bot.alive && Math.hypot(bot.x - p.x, bot.y - p.y) < 280) {
          this.botMemory.get(bot.id)?.clearedIds.add(p.id);
        }
      }
    }

    this.checkWinConditions();
    this.broadcastFullState();
  }

  public handleScanState(playerId: string, scanning: boolean) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    if (!p || !p.alive) return;
    p.scanning = scanning;
  }

  public handleCamerasState(playerId: string, active: boolean) {
    const p = this.players.get(playerId);
    if (!p || !p.alive || this.phase !== 'PLAYING') {
      this.cameraUsers.delete(playerId);
      return;
    }
    if (active) this.cameraUsers.add(playerId);
    else this.cameraUsers.delete(playerId);
  }

  public handleSabotageTrigger(playerId: string, type: SabotageType) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    if (!p || p.role !== 'IMPOSTOR') return;
    if (this.sabotage !== null || this.sabotageCooldown > 0) return;

    const now = Date.now();
    if (type === 'LIGHTS') {
      const switches = [false, true, false, true, false].sort(() => Math.random() - 0.5);
      switches[Math.floor(Math.random() * 5)] = false;
      this.sabotage = { type: 'LIGHTS', startedAt: now, timeRemaining: -1, switches };
    } else if (type === 'REACTOR') {
      this.sabotage = {
        type: 'REACTOR',
        startedAt: now,
        timeRemaining: CRITICAL_SABOTAGE_DURATION_SEC,
        reactorHolders: [],
        reactorProgress: 0,
      };
    } else if (type === 'O2') {
      this.sabotage = {
        type: 'O2',
        startedAt: now,
        timeRemaining: CRITICAL_SABOTAGE_DURATION_SEC,
        o2FixedPanels: [],
      };
    } else if (type === 'COMMS') {
      this.sabotage = { type: 'COMMS', startedAt: now, timeRemaining: -1 };
      this.cameraUsers.clear();
    }

    this.sabotageCooldown = SABOTAGE_COOLDOWN_SEC;
    this.emitter.emitRoom('sfx:play', 'sabotage');
    this.broadcastFullState();
  }

  public handleDoorSabotage(playerId: string, zoneId: DoorZoneId) {
    if (this.phase !== 'PLAYING') return;
    const p = this.players.get(playerId);
    if (!p || p.role !== 'IMPOSTOR') return;
    const door = this.doors[zoneId];
    if (!door) return;

    const now = Date.now();
    if (door.cooldownUntil > now) return;
    door.closedUntil = now + DOOR_CLOSE_DURATION_MS;
    door.cooldownUntil = now + DOOR_COOLDOWN_MS;

    // Push any living player/bot standing inside the doorway cleanly out so nobody gets wedged or popped across
    for (const pl of this.players.values()) {
      if (!pl.alive || pl.inVent) continue;
      const safePos = pushOutOfClosedDoor(pl.x, pl.y, PLAYER_RADIUS, zoneId);
      if (safePos.x !== pl.x || safePos.y !== pl.y) {
        const clamped = resolveMovement(safePos.x, safePos.y, 0, 0, PLAYER_RADIUS, false, false, this.doors, now);
        pl.x = clamped.x;
        pl.y = clamped.y;
      }
      if (pl.isBot) {
        const mem = this.botMemory.get(pl.id);
        if (mem && mem.path.length > 0 && segmentHitsClosedDoor(pl.x, pl.y, mem.path[0].x, mem.path[0].y, this.doors, now, 6)) {
          mem.path = [];
        }
      }
    }

    this.emitter.emitRoom('sfx:play', 'door_slam');
    this.broadcastFullState();
  }

  public handleSabotageFix(
    playerId: string,
    payload: { type: SabotageType; switchIndex?: number; panelKey?: string; holding?: boolean }
  ) {
    if (this.phase !== 'PLAYING' || !this.sabotage) return;
    const p = this.players.get(playerId);
    if (!p || !p.alive) return;
    if (this.sabotage.type !== payload.type) return;

    if (payload.type === 'LIGHTS' && this.sabotage.switches) {
      const idx = payload.switchIndex;
      if (idx !== undefined && idx >= 0 && idx < 5) {
        this.sabotage.switches[idx] = !this.sabotage.switches[idx];
        if (this.sabotage.switches.every(Boolean)) {
          this.clearSabotage();
        } else {
          this.broadcastFullState();
        }
      }
    } else if (payload.type === 'O2' && payload.panelKey) {
      const panels = this.sabotage.o2FixedPanels || [];
      if (!panels.includes(payload.panelKey)) {
        panels.push(payload.panelKey);
        this.sabotage.o2FixedPanels = panels;
      }
      if (panels.includes('o2') && panels.includes('admin')) {
        this.clearSabotage();
      } else {
        this.broadcastFullState();
      }
    } else if (payload.type === 'REACTOR') {
      const holders = new Set(this.sabotage.reactorHolders || []);
      if (payload.holding) {
        const nearReactorPanel = SABOTAGE_CONSOLES.some(
          (c) => c.sabotageType === 'REACTOR' && Math.hypot(c.x - p.x, c.y - p.y) <= USE_RANGE + 90
        );
        if (!nearReactorPanel) return;
        holders.add(playerId);
      } else {
        holders.delete(playerId);
      }
      this.sabotage.reactorHolders = Array.from(holders);
      if (holders.size >= 2) {
        this.clearSabotage();
      } else {
        this.broadcastFullState();
      }
    } else if (payload.type === 'COMMS') {
      this.clearSabotage();
    }
  }

  private clearSabotage() {
    this.sabotage = null;
    this.emitter.emitRoom('sfx:play', 'task_complete');
    this.broadcastFullState();
  }

  public handleReportOrEmergency(playerId: string, kind: 'REPORT' | 'EMERGENCY') {
    if (this.phase !== 'PLAYING') return;
    const caller = this.players.get(playerId);
    if (!caller || !caller.alive || caller.inVent) return;

    if (kind === 'EMERGENCY') {
      if (this.sabotage && (this.sabotage.type === 'REACTOR' || this.sabotage.type === 'O2')) return;
      if (caller.emergenciesLeft <= 0 || caller.emergencyCooldown > 0.1) return;
      const d = Math.hypot(caller.x - EMERGENCY_BUTTON_POS.x, caller.y - EMERGENCY_BUTTON_POS.y);
      if (d > USE_RANGE + 40) return;

      caller.emergenciesLeft--;
      this.startMeeting('EMERGENCY', caller);
    } else {
      let targetBody: DeadBody | null = null;
      let bestD = REPORT_RANGE;
      for (const b of this.bodies) {
        if (b.reported) continue;
        const d = Math.hypot(b.x - caller.x, b.y - caller.y);
        if (d <= bestD) {
          bestD = d;
          targetBody = b;
        }
      }
      if (!targetBody) return;
      targetBody.reported = true;
      this.startMeeting('REPORT', caller, targetBody);
    }
  }

  private startMeeting(type: 'EMERGENCY' | 'REPORT', caller: PlayerState, body?: DeadBody) {
    this.cameraUsers.clear();
    if (this.sabotage && (this.sabotage.type === 'REACTOR' || this.sabotage.type === 'O2')) {
      this.sabotage = null;
    }

    const now = Date.now();
    this.phase = 'MEETING_SPLASH';
    this.phaseEndsAt = now + 2400;

    const list = Array.from(this.players.values());
    const discussStart = now + 2400;
    const voteStart = discussStart + this.settings.discussionTime * 1000;
    let botOrder = 0;

    list.forEach((p, i) => {
      if (p.isBot) {
        const mem = this.botMemory.get(p.id);
        if (mem) {
          const preMeetingRoom = getRoomNameAt(p.x, p.y);
          if (preMeetingRoom !== 'Hallway') mem.lastRoom = preMeetingRoom;
          // Clear stale witness state if that suspect was already eliminated
          if (mem.obviousSuspectId && !this.players.get(mem.obviousSuspectId)?.alive) {
            mem.obviousSuspectId = null;
            mem.obviousReason = null;
            mem.obviousRoom = null;
          }
          mem.meetingSpoke = false;
          mem.meetingReacted = false;
          mem.pendingReactionAt = 0;
          mem.pendingReactionText = null;
          mem.plannedVote = null;
          mem.meetingVoted = false;
          mem.rushingButton = false;

          const isCallerOrWitness = p.id === caller.id || Boolean(mem.obviousSuspectId);
          // Caller & eyewitnesses speak immediately as discussion opens; every other living bot shares their thoughts briskly
          mem.meetingSpeakAt = isCallerOrWitness
            ? discussStart + 380 + Math.random() * 350
            : discussStart + 820 + botOrder * 480 + Math.random() * 280;
          if (!isCallerOrWitness) botOrder++;

          // Eyewitnesses vote promptly once voting starts; other bots wait to read all thoughts & human input
          mem.meetingVoteAt = mem.obviousSuspectId
            ? voteStart + 1000 + Math.random() * 650
            : voteStart + 2600 + Math.random() * 2400;
        }
      }

      const sp = getCafeteriaSpawn(i, list.length);
      p.x = sp.x;
      p.y = sp.y;
      p.vx = 0;
      p.vy = 0;
      p.isMoving = false;
      p.inVent = false;
      p.ventId = null;
      p.scanning = false;
      p.shapeshiftTargetId = null;
      p.shapeshiftPrevTargetId = null;
      p.shapeshiftAnimStart = 0;
      p.shapeshiftAnimUntil = 0;
      p.abilityActiveUntil = 0;
      p.protectedUntil = 0;
    });

    this.vitalsUsers.clear();
    this.bodies = [];
    this.shapeshiftEvidence = [];
    this.humanAccusedId = null;
    this.humanCalledSkip = false;

    this.meeting = {
      type,
      callerId: caller.id,
      callerName: caller.name,
      callerColor: caller.colorIndex,
      victimId: body?.victimId,
      victimName: body?.victimName,
      victimColor: body?.colorIndex,
      locationName: body?.roomName,
      phaseEndsAt: this.phaseEndsAt,
      votes: {},
      votedIds: [],
      ejectedId: null,
      ejectedName: null,
      ejectedColor: null,
      ejectedHat: null,
      ejectedRole: null,
      ejectedSubRole: null,
      ejectReason: null,
      remainingImpostors: this.countAliveImpostors(),
    };

    this.chat = [
      {
        id: uid('sys'),
        senderId: 'system',
        senderName: 'System',
        colorIndex: 7,
        text:
          type === 'REPORT' && body
            ? `${caller.name} reported ${body.victimName}'s body in ${body.roomName}.`
            : `${caller.name} called an Emergency Meeting!`,
        timestamp: now,
        isGhost: false,
        isSystem: true,
      },
    ];

    this.emitter.emitRoom('sfx:play', type === 'REPORT' ? 'report' : 'emergency');
    this.broadcastFullState();
  }

  public handleChat(playerId: string, rawText: string) {
    const p = this.players.get(playerId);
    if (!p || p.isBot) return; // Bots never chat!
    if (
      this.phase !== 'LOBBY' &&
      this.phase !== 'MEETING_DISCUSS' &&
      this.phase !== 'MEETING_VOTE' &&
      this.phase !== 'MEETING_RESULTS'
    ) {
      return;
    }
    const text = rawText.trim().slice(0, 140);
    if (!text) return;

    const msg: ChatMessage = {
      id: uid('msg'),
      senderId: p.id,
      senderName: p.name,
      colorIndex: p.colorIndex,
      text,
      timestamp: Date.now(),
      isGhost: !p.alive && this.phase !== 'LOBBY',
    };
    this.chat.push(msg);
    if (this.chat.length > 60) this.chat.shift();
    this.emitter.emitRoom('chat:message', msg);

    // If a living human speaks during a meeting, let bots react naturally with what they think!
    if (p.alive && (this.phase === 'MEETING_DISCUSS' || this.phase === 'MEETING_VOTE')) {
      this.scheduleBotReactionsToHuman(p, text);
    }
  }

  private findMentionedPlayer(rawText: string, living: PlayerState[], speakerId: string): PlayerState | null {
    const lower = rawText.toLowerCase();

    // Multi-word color aliases checked first so "light blue" matches Cyan instead of Blue, and "light green" matches Lime instead of Green
    const multiWordAliases: [RegExp, number][] = [
      [/\blight\s*blue\b/, 10],
      [/\bsky\s*blue\b/, 10],
      [/\blight\s*green\b/, 11],
      [/\bdark\s*blue\b/, 1],
      [/\bdark\s*green\b/, 2],
    ];
    for (const [regex, colorIdx] of multiWordAliases) {
      if (regex.test(lower)) {
        const match = living.find((c) => c.id !== speakerId && c.colorIndex === colorIdx);
        if (match) return match;
      }
    }

    // Single-word color names & common aliases
    const colorAliases: Record<number, string[]> = {
      0: ['red', 'crimson', 'scarlet'],
      1: ['blue', 'navy'],
      2: ['green'],
      3: ['pink', 'rose', 'magenta'],
      4: ['orange'],
      5: ['yellow', 'gold'],
      6: ['black', 'grey', 'gray'],
      7: ['white'],
      8: ['purple', 'violet', 'lavender'],
      9: ['brown', 'tan'],
      10: ['cyan', 'teal', 'aqua'],
      11: ['lime'],
    };

    for (const cand of living) {
      if (cand.id === speakerId) continue;
      const aliases = colorAliases[cand.colorIndex] ?? [];
      for (const word of aliases) {
        if (new RegExp(`\\b${word}\\b`).test(lower)) {
          return cand;
        }
      }
    }

    // Fallback: match player name
    for (const cand of living) {
      if (cand.id === speakerId) continue;
      const cname = cand.name.toLowerCase();
      if (cname.length >= 2 && new RegExp(`\\b${cname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)) {
        return cand;
      }
    }

    return null;
  }

  private scheduleBotReactionsToHuman(speaker: PlayerState, rawText: string) {
    if (!this.meeting) return;
    const now = Date.now();
    const lower = rawText.toLowerCase();
    const living = Array.from(this.players.values()).filter((p) => p.alive);
    const livingBots = living.filter((p) => p.isBot);
    if (livingBots.length === 0) return;

    const mentioned = this.findMentionedPlayer(rawText, living, speaker.id);
    const isClearingMsg = /\b(safe|clear|innocent|trust|good|scanned|with me|not\s+\w+|isnt|isn't)\b/.test(lower);
    const isAskingWhere = /\bwhere\b/.test(lower);
    const isAskingSkip = /\bskip\b/.test(lower);

    if (mentioned && !isClearingMsg) {
      this.humanAccusedId = mentioned.id;
      this.humanCalledSkip = false;
      const tag = this.formatPlayerTag(mentioned);

      // Strongly sway crewmate & impostor bots toward the color/player the human called out!
      for (const bot of livingBots) {
        const bMem = this.botMemory.get(bot.id);
        if (!bMem || bot.id === mentioned.id) continue;

        if (bot.role === 'CREWMATE') {
          // Only bots with direct eyewitness proof on SOMEONE ELSE resist; everyone else favors the human's color callout
          if (bMem.obviousSuspectId && bMem.obviousSuspectId !== mentioned.id) continue;
          if (!bMem.clearedIds.has(mentioned.id)) {
            bMem.suspicion.set(mentioned.id, Math.max(bMem.suspicion.get(mentioned.id) ?? 0, 92));
            bMem.plannedVote = mentioned.id;
          }
        } else if (mentioned.role === 'CREWMATE') {
          // Impostor bots happily pile onto a Crewmate the human called out!
          bMem.plannedVote = mentioned.id;
        }
      }

      // If the accused player is a bot, let them defend themselves!
      if (mentioned.isBot) {
        const mMem = this.botMemory.get(mentioned.id);
        if (mMem && !mMem.meetingReacted) {
          mMem.meetingReacted = true;
          const room = mMem.lastRoom || 'Admin';
          mMem.pendingReactionAt = now + 550 + Math.random() * 450;
          mMem.pendingReactionText =
            mentioned.role === 'IMPOSTOR'
              ? `Wait what?! It's not me ${speaker.name}, I was doing tasks in ${room}!`
              : `No way it's me! I was in ${room} doing my tasks — check my alibi.`;
        }
      }

      // Up to 2 living bots chime in to back (or challenge) the human's color callout
      const supporters = livingBots.filter((b) => {
        if (b.id === mentioned.id) return false;
        const m = this.botMemory.get(b.id);
        return m && !m.pendingReactionText;
      });
      const replyLines = [
        `Alright ${speaker.name}, I trust your call — voting ${tag}!`,
        `Okay, going with you on ${tag}. Locking my vote on ${mentioned.name}.`,
      ];
      let backedCount = 0;
      for (const responder of supporters) {
        if (backedCount >= 2) break;
        const rMem = this.botMemory.get(responder.id)!;
        rMem.meetingReacted = true;
        rMem.pendingReactionAt = now + 950 + backedCount * 650 + Math.random() * 450;
        if (responder.role === 'CREWMATE' && rMem.clearedIds.has(mentioned.id)) {
          rMem.pendingReactionText = `Hold on ${speaker.name}, I was with ${tag} earlier — I think they're safe.`;
        } else if (responder.role === 'CREWMATE' && rMem.obviousSuspectId && rMem.obviousSuspectId !== mentioned.id) {
          const realSus = this.players.get(rMem.obviousSuspectId);
          rMem.pendingReactionText = realSus
            ? `Wait no, I literally caught ${this.formatPlayerTag(realSus)} red-handed! Vote ${realSus.name} instead.`
            : `Not sure about ${mentioned.name}, I have a different lead.`;
        } else if (responder.role === 'IMPOSTOR' && mentioned.role === 'IMPOSTOR') {
          rMem.pendingReactionText = `Are you sure it's ${tag}? I didn't see them near the body.`;
        } else {
          rMem.plannedVote = mentioned.id;
          rMem.pendingReactionText = replyLines[backedCount % replyLines.length];
        }
        backedCount++;
      }
      return;
    }

    if (mentioned && isClearingMsg) {
      if (this.humanAccusedId === mentioned.id) {
        this.humanAccusedId = null;
      }
      for (const bot of livingBots) {
        const bMem = this.botMemory.get(bot.id);
        if (!bMem || bMem.obviousSuspectId === mentioned.id) continue;
        bMem.clearedIds.add(mentioned.id);
        if (bMem.plannedVote === mentioned.id) bMem.plannedVote = null;
      }
      const responder = livingBots.find((b) => {
        if (b.id === mentioned.id) return false;
        const m = this.botMemory.get(b.id);
        return m && !m.pendingReactionText;
      });
      if (responder) {
        const rMem = this.botMemory.get(responder.id)!;
        rMem.meetingReacted = true;
        rMem.pendingReactionAt = now + 800 + Math.random() * 500;
        if (rMem.obviousSuspectId === mentioned.id) {
          rMem.pendingReactionText = `Wait no! I saw ${this.formatPlayerTag(mentioned)} in ${rMem.obviousRoom || 'the room'} — I really don't think they're safe!`;
        } else {
          rMem.pendingReactionText = `Good to know, I'll take ${this.formatPlayerTag(mentioned)} off my suspect list.`;
        }
      }
      return;
    }

    if (isAskingWhere && this.meeting.locationName) {
      const reporter = livingBots.find((b) => b.id === this.meeting!.callerId) ?? livingBots[0];
      const rMem = reporter ? this.botMemory.get(reporter.id) : null;
      if (reporter && rMem && !rMem.pendingReactionText) {
        rMem.meetingReacted = true;
        rMem.pendingReactionAt = now + 450 + Math.random() * 400;
        rMem.pendingReactionText = `Body was in ${this.meeting.locationName}.`;
      }
      return;
    }

    if (isAskingSkip) {
      this.humanCalledSkip = true;
      this.humanAccusedId = null;
      for (const bot of livingBots) {
        const bMem = this.botMemory.get(bot.id);
        if (bMem && !bMem.obviousSuspectId) {
          bMem.plannedVote = 'SKIP';
        }
      }
      const witness = livingBots.find((b) => {
        const m = this.botMemory.get(b.id);
        return m && !m.pendingReactionText && m.obviousSuspectId;
      });
      if (witness) {
        const wMem = this.botMemory.get(witness.id)!;
        const sus = this.players.get(wMem.obviousSuspectId!);
        wMem.meetingReacted = true;
        wMem.pendingReactionAt = now + 600 + Math.random() * 450;
        wMem.pendingReactionText = sus
          ? `Don't skip! I caught ${this.formatPlayerTag(sus)} in ${wMem.obviousRoom || 'the act'} — we need to vote ${sus.name} out.`
          : `I don't think we should skip this round.`;
        return;
      }
      const responder = livingBots.find((b) => {
        const m = this.botMemory.get(b.id);
        return m && !m.pendingReactionText;
      });
      if (responder) {
        const rMem = this.botMemory.get(responder.id)!;
        rMem.meetingReacted = true;
        rMem.pendingReactionAt = now + 750 + Math.random() * 500;
        rMem.pendingReactionText = `Yeah I'm fine skipping for now unless someone has proof.`;
      }
    }
  }

  public handleSkipDiscussion(playerId: string) {
    if (this.phase !== 'MEETING_DISCUSS' || !this.meeting) return;
    const requester = this.players.get(playerId);
    if (!requester) return;
    if (!requester.isHost && this.getHumanCount() > 1) return;

    const now = Date.now();
    this.phase = 'MEETING_VOTE';
    this.phaseEndsAt = now + this.settings.votingTime * 1000;
    this.meeting.phaseEndsAt = this.phaseEndsAt;
    for (const p of this.players.values()) {
      if (p.isBot && p.alive) {
        const mem = this.botMemory.get(p.id);
        if (mem) {
          if (!mem.meetingSpoke) {
            mem.meetingSpeakAt = Math.min(mem.meetingSpeakAt, now + 400 + Math.random() * 1400);
          }
          mem.meetingVoteAt = mem.obviousSuspectId
            ? now + 1100 + Math.random() * 600
            : now + 2500 + Math.random() * 2200;
        }
      }
    }
    this.broadcastFullState();
  }

  public handleVote(playerId: string, targetId: string | 'SKIP') {
    if (this.phase !== 'MEETING_VOTE' || !this.meeting) return;
    const voter = this.players.get(playerId);
    if (!voter || !voter.alive) return;
    if (this.meeting.votes[playerId]) return;

    if (targetId !== 'SKIP') {
      const target = this.players.get(targetId);
      if (!target || !target.alive) return;
    }

    this.meeting.votes[playerId] = targetId;
    this.meeting.votedIds.push(playerId);
    this.emitter.emitRoom('sfx:play', 'vote');

    const living = Array.from(this.players.values()).filter((p) => p.alive);
    if (this.meeting.votedIds.length >= living.length) {
      this.tallyVotes();
    } else {
      const livingHumans = living.filter((p) => !p.isBot);
      const allHumansVoted = livingHumans.every((h) => this.meeting!.votedIds.includes(h.id));
      if (allHumansVoted) {
        const fastNow = Date.now();
        for (const b of living) {
          if (b.isBot) {
            const mem = this.botMemory.get(b.id);
            if (mem && !mem.meetingVoted) {
              mem.meetingVoteAt = Math.min(mem.meetingVoteAt, fastNow + 300 + Math.random() * 450);
            }
          }
        }
      }
      this.broadcastFullState();
    }
  }

  private tallyVotes() {
    if (!this.meeting) return;
    const counts = new Map<string, number>();
    for (const target of Object.values(this.meeting.votes)) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }

    let topTarget: string | null = null;
    let topCount = 0;
    let tied = false;

    for (const [target, count] of counts.entries()) {
      if (count > topCount) {
        topCount = count;
        topTarget = target;
        tied = false;
      } else if (count === topCount) {
        tied = true;
      }
    }

    if (!topTarget || topTarget === 'SKIP') {
      this.meeting.ejectReason = 'SKIPPED';
    } else if (tied) {
      this.meeting.ejectReason = 'TIE';
    } else {
      const victim = this.players.get(topTarget);
      if (victim) {
        victim.alive = false;
        this.meeting.ejectReason = 'EJECTED';
        this.meeting.ejectedId = victim.id;
        this.meeting.ejectedName = victim.name;
        this.meeting.ejectedColor = victim.colorIndex;
        this.meeting.ejectedHat = victim.hat;
        this.meeting.ejectedRole = victim.role;
        this.meeting.ejectedSubRole = victim.subRole;

        // First eliminated Crewmate ascends to Guardian Angel
        if (this.settings.specialRoles && !this.guardianAssigned && victim.role === 'CREWMATE') {
          this.guardianAssigned = true;
          victim.subRole = 'GUARDIAN_ANGEL';
          victim.abilityCooldown = 8;
        }
      } else {
        this.meeting.ejectReason = 'SKIPPED';
      }
    }

    this.meeting.remainingImpostors = this.countAliveImpostors();
    this.phase = 'MEETING_RESULTS';
    this.phaseEndsAt = Date.now() + 4200;
    this.meeting.phaseEndsAt = this.phaseEndsAt;
    this.emitter.emitRoom('sfx:play', 'tally');
    this.broadcastFullState();
  }

  // ==========================================================================
  // 30Hz SIMULATION LOOP
  // ==========================================================================
  private tick() {
    const now = Date.now();
    const dt = Math.min(0.1, (now - this.lastTickAt) / 1000);
    this.lastTickAt = now;

    if (this.phase === 'ROLE_REVEAL' && now >= this.phaseEndsAt) {
      this.phase = 'PLAYING';
      this.phaseEndsAt = 0;
      this.broadcastFullState();
    } else if (this.phase === 'MEETING_SPLASH' && now >= this.phaseEndsAt) {
      if (this.settings.discussionTime <= 0) {
        this.phase = 'MEETING_VOTE';
        this.phaseEndsAt = now + this.settings.votingTime * 1000;
      } else {
        this.phase = 'MEETING_DISCUSS';
        this.phaseEndsAt = now + this.settings.discussionTime * 1000;
      }
      if (this.meeting) this.meeting.phaseEndsAt = this.phaseEndsAt;
      this.broadcastFullState();
    } else if (this.phase === 'MEETING_DISCUSS' && now >= this.phaseEndsAt) {
      this.phase = 'MEETING_VOTE';
      this.phaseEndsAt = now + this.settings.votingTime * 1000;
      if (this.meeting) this.meeting.phaseEndsAt = this.phaseEndsAt;
      this.broadcastFullState();
    } else if (this.phase === 'MEETING_VOTE' && now >= this.phaseEndsAt) {
      this.tallyVotes();
    } else if (this.phase === 'MEETING_RESULTS' && now >= this.phaseEndsAt) {
      this.phase = 'EJECTION';
      this.phaseEndsAt = now + 4200;
      if (this.meeting) this.meeting.phaseEndsAt = this.phaseEndsAt;
      this.emitter.emitRoom('sfx:play', 'eject');
      this.broadcastFullState();
    } else if (this.phase === 'EJECTION' && now >= this.phaseEndsAt) {
      if (!this.checkWinConditions()) {
        this.phase = 'PLAYING';
        this.phaseEndsAt = 0;
        this.meeting = null;
        for (const p of this.players.values()) {
          if (p.role === 'IMPOSTOR') p.killCooldown = Math.max(p.killCooldown, this.settings.killCooldown * 0.72);
          p.emergencyCooldown = this.settings.emergencyCooldown;
          if (p.isBot) {
            const m = this.botMemory.get(p.id);
            if (m) {
              m.path = [];
              m.waitUntil = now + 400 + Math.random() * 600;
            }
          }
        }
        this.broadcastFullState();
      }
    }

    if (this.phase === 'PLAYING') {
      if (this.sabotageCooldown > 0 && !this.sabotage) {
        this.sabotageCooldown = Math.max(0, this.sabotageCooldown - dt);
      }

      let abilityStateChanged = false;
      for (const p of this.players.values()) {
        if (p.role === 'IMPOSTOR' && p.alive && !p.inVent && p.killCooldown > 0) {
          p.killCooldown = Math.max(0, p.killCooldown - dt);
        }
        if (p.emergencyCooldown > 0) {
          p.emergencyCooldown = Math.max(0, p.emergencyCooldown - dt);
        }
        // Special Role cooldowns & active timers
        if (p.abilityCooldown > 0 && !p.inVent && !p.shapeshiftTargetId) {
          p.abilityCooldown = Math.max(0, p.abilityCooldown - dt);
        }
        // Auto-pop Engineer out of vent when timer expires
        if (p.subRole === 'ENGINEER' && p.inVent && p.abilityActiveUntil > 0 && now >= p.abilityActiveUntil) {
          p.inVent = false;
          p.ventId = null;
          p.abilityActiveUntil = 0;
          p.abilityCooldown = ENGINEER_VENT_COOLDOWN_SEC;
          abilityStateChanged = true;
        }
        // Auto-unshift Shapeshifter when disguise expires (plays authentic unshift egg animation!)
        if (p.shapeshiftTargetId && p.abilityActiveUntil > 0 && now >= p.abilityActiveUntil) {
          const prev = p.shapeshiftTargetId;
          p.shapeshiftTargetId = null;
          p.abilityActiveUntil = 0;
          this.triggerShapeshiftAnim(p, prev, now);
          abilityStateChanged = true;
        }
        // Expire Guardian Angel shield
        if (p.protectedUntil > 0 && now >= p.protectedUntil) {
          p.protectedUntil = 0;
          abilityStateChanged = true;
        }
        // Scientist portable Vitals battery drain
        if (this.vitalsUsers.has(p.id)) {
          if (!p.alive || p.vitalsBattery <= 0) {
            this.vitalsUsers.delete(p.id);
          } else {
            p.vitalsBattery = Math.max(0, p.vitalsBattery - dt);
            if (p.vitalsBattery <= 0) {
              this.vitalsUsers.delete(p.id);
              abilityStateChanged = true;
            }
          }
        }
      }
      if (abilityStateChanged) {
        this.broadcastFullState();
      }

      if (this.sabotage) {
        if (this.sabotage.type === 'REACTOR') {
          // Prune any holder who died, disconnected, or stepped away from the Reactor scanner pads
          const validHolders = (this.sabotage.reactorHolders || []).filter((hid) => {
            const hp = this.players.get(hid);
            if (!hp || !hp.alive || (!hp.isBot && !hp.connected)) return false;
            return SABOTAGE_CONSOLES.some(
              (c) => c.sabotageType === 'REACTOR' && Math.hypot(c.x - hp.x, c.y - hp.y) <= USE_RANGE + 100
            );
          });
          this.sabotage.reactorHolders = validHolders;

          if (validHolders.length >= 2) {
            this.clearSabotage();
          } else if (validHolders.length >= 1) {
            this.sabotage.reactorProgress = Math.min(100, (this.sabotage.reactorProgress || 0) + dt * 42);
            if (this.sabotage.reactorProgress >= 100) {
              this.clearSabotage();
            }
          } else if ((this.sabotage.reactorProgress || 0) > 0) {
            this.sabotage.reactorProgress = Math.max(0, (this.sabotage.reactorProgress || 0) - dt * 16);
          }
        }
        if (this.sabotage && this.sabotage.timeRemaining > 0) {
          this.sabotage.timeRemaining = Math.max(0, this.sabotage.timeRemaining - dt);
          if (this.sabotage.timeRemaining <= 0) {
            this.triggerGameOver(
              'IMPOSTOR',
              this.sabotage.type === 'REACTOR' ? 'Reactor Meltdown was not stopped in time.' : 'Ship Oxygen Depleted.'
            );
          }
        }
      }
    }

    if (this.phase === 'LOBBY') {
      this.updateLobbyBots(dt, now);
    } else if (this.phase === 'PLAYING') {
      this.updatePlayingBots(dt, now);
    } else if (this.phase === 'MEETING_DISCUSS' || this.phase === 'MEETING_VOTE') {
      this.updateMeetingBots(now);
    }

    if (this.phase === 'LOBBY' || this.phase === 'PLAYING') {
      this.broadcastTick(now);
    }
  }

  // ==========================================================================
  // UPGRADED SMART BOT AI (LIFELIKE NAVIGATION, TACTICAL IMPOSTORS, DECISIVE VOTES)
  // ==========================================================================
  private updateLobbyBots(dt: number, now: number) {
    const speed = BASE_PLAYER_SPEED * 0.72;
    for (const bot of this.players.values()) {
      if (!bot.isBot) continue;
      let mem = this.botMemory.get(bot.id);
      if (!mem) {
        this.initBotMemory(bot.id);
        mem = this.botMemory.get(bot.id)!;
      }

      if (mem.path.length === 0) {
        bot.vx = 0;
        bot.vy = 0;
        bot.isMoving = false;
        if (now >= mem.waitUntil) {
          mem.path = [{ x: 1050 + Math.random() * 500, y: 660 + Math.random() * 270 }];
          mem.waitUntil = now + 2000 + Math.random() * 3200;
        }
        continue;
      }

      const target = mem.path[0];
      const dx = target.x - bot.x;
      const dy = target.y - bot.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 16) {
        mem.path.shift();
        bot.vx = 0;
        bot.vy = 0;
        bot.isMoving = false;
        mem.waitUntil = now + 1500 + Math.random() * 2800;
      } else {
        const vx = (dx / dist) * speed;
        const vy = (dy / dist) * speed;
        const next = resolveMovement(bot.x, bot.y, vx * dt, vy * dt, PLAYER_RADIUS, true, false);
        bot.x = next.x;
        bot.y = next.y;
        bot.vx = vx;
        bot.vy = vy;
        bot.facing = vx >= 0 ? 1 : -1;
        bot.isMoving = true;
      }
    }
  }

  private updatePlayingBots(dt: number, now: number) {
    const baseSpeed = BASE_PLAYER_SPEED * this.settings.playerSpeed * 0.96;
    const allPlayers = Array.from(this.players.values());

    // Track which O2/Reactor panels bots are already assigned to so bots split up smartly!
    const sabotageAssignments = new Map<string, number>();

    for (const bot of allPlayers) {
      if (!bot.isBot) continue;
      let mem = this.botMemory.get(bot.id);
      if (!mem) {
        this.initBotMemory(bot.id);
        mem = this.botMemory.get(bot.id)!;
      }

      // 1. Living bots observe sightings & dead bodies
      if (bot.alive) {
        const botCurRoom = getRoomNameAt(bot.x, bot.y);
        if (botCurRoom !== 'Hallway') mem.lastRoom = botCurRoom;

        const vision = bot.role === 'IMPOSTOR' ? this.settings.impostorVision : this.settings.crewVision;
        const effVision =
          bot.role === 'CREWMATE' && this.sabotage?.type === 'LIGHTS' ? vision * 0.45 : vision;

        for (const other of allPlayers) {
          if (other.id === bot.id || !other.alive || other.inVent) continue;
          const d = Math.hypot(other.x - bot.x, other.y - bot.y);
          if (d < effVision * 0.9 && hasLineOfSight(bot.x, bot.y, other.x, other.y, false, this.doors, now)) {
            const oRoom = getRoomNameAt(other.x, other.y);
            mem.recentSightings.set(other.id, {
              name: other.name,
              room: oRoom,
              time: now,
            });
            // Walking safely near another player without getting killed builds an alibi!
            if (bot.role === 'CREWMATE' && d < 200) {
              const ticks = (mem.buddyTicks.get(other.id) ?? 0) + 1;
              mem.buddyTicks.set(other.id, ticks);
              if (ticks >= 160 && mem.obviousSuspectId !== other.id) {
                mem.clearedIds.add(other.id);
              }
            }
          }
        }

        // Report corpses on sight + catch anyone near/fleeing the corpse!
        if (bot.role === 'CREWMATE') {
          for (const body of this.bodies) {
            if (body.reported) continue;
            const d = Math.hypot(body.x - bot.x, body.y - bot.y);
            if (d < REPORT_RANGE * 0.96 && hasLineOfSight(bot.x, bot.y, body.x, body.y, false, this.doors, now)) {
              for (const near of allPlayers) {
                if (near.id !== bot.id && near.alive && !near.inVent && !mem.clearedIds.has(near.id)) {
                  const nd = Math.hypot(near.x - body.x, near.y - body.y);
                  if (nd < 190 && hasLineOfSight(bot.x, bot.y, near.x, near.y, false, this.doors, now)) {
                    mem.obviousSuspectId = near.id;
                    mem.obviousReason = 'BODY';
                    mem.obviousRoom = body.roomName;
                    mem.suspicion.set(near.id, 100);
                    break;
                  } else if (nd < 320) {
                    mem.suspicion.set(near.id, Math.max(mem.suspicion.get(near.id) ?? 0, 65));
                  }
                }
              }
              this.handleReportOrEmergency(bot.id, 'REPORT');
              return;
            }
          }

          // If this bot caught someone red-handed (vented/killed), rush to Emergency Button and press it!
          if (
            mem.rushingButton &&
            mem.obviousSuspectId &&
            bot.emergenciesLeft > 0 &&
            bot.emergencyCooldown <= 0.1 &&
            !(this.sabotage && (this.sabotage.type === 'REACTOR' || this.sabotage.type === 'O2'))
          ) {
            const btnDist = Math.hypot(bot.x - EMERGENCY_BUTTON_POS.x, bot.y - EMERGENCY_BUTTON_POS.y);
            if (btnDist < USE_RANGE + 28) {
              mem.rushingButton = false;
              this.handleReportOrEmergency(bot.id, 'EMERGENCY');
              return;
            }
            if (mem.path.length === 0) {
              mem.path = findWaypointPath(bot.x, bot.y, EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y);
            }
          }
        }
      }

      // 2. Smart Impostor Bot AI (kills, vent escapes, room-targeted door traps, sabotages, blending in!)
      if (bot.alive && bot.role === 'IMPOSTOR') {
        if (bot.inVent) {
          if (now >= mem.ventExitAt) {
            const witnessNear = allPlayers.some(
              (w) =>
                w.id !== bot.id &&
                w.alive &&
                w.role === 'CREWMATE' &&
                Math.hypot(w.x - bot.x, w.y - bot.y) < 300
            );
            if (witnessNear && bot.ventId) {
              const currV = SKELD_VENTS.find((v) => v.id === bot.ventId);
              if (currV && currV.links.length > 0) {
                const nextV = currV.links[Math.floor(Math.random() * currV.links.length)];
                this.handleVentMove(bot.id, nextV);
                mem.ventExitAt = now + 850;
              }
            } else {
              this.handleVentToggle(bot.id);
              const farWp = SKELD_WAYPOINTS[Math.floor(Math.random() * SKELD_WAYPOINTS.length)];
              mem.path = findWaypointPath(bot.x, bot.y, farWp.x, farWp.y);
            }
          }
          continue;
        }

        // Strategic sabotages (prefer Lights to enable stealth kills, or Reactor/O2 to pull crew away from a body!)
        if (!this.sabotage && this.sabotageCooldown <= 0 && now >= mem.nextSabotageTryAt) {
          mem.nextSabotageTryAt = now + 22000 + Math.random() * 14000;
          const hasUnreportedBody = this.bodies.some((b) => !b.reported);
          const choices: SabotageType[] = hasUnreportedBody
            ? ['REACTOR', 'O2', 'LIGHTS']
            : ['LIGHTS', 'LIGHTS', 'REACTOR', 'O2', 'COMMS'];
          this.handleSabotageTrigger(bot.id, choices[Math.floor(Math.random() * choices.length)]);
        }

        // Smart room-targeted door lock: slam the door of the room we're hunting an isolated target in!
        if (now >= mem.nextDoorTryAt && bot.killCooldown < 5) {
          const roomName = getRoomNameAt(bot.x, bot.y).toUpperCase().replace(' ', '_');
          const matchingZone = ALL_DOOR_ZONES.find((z) => z === roomName);
          if (matchingZone) {
            const crewInRoom = allPlayers.filter(
              (c) => c.alive && c.role === 'CREWMATE' && getRoomNameAt(c.x, c.y) === getRoomNameAt(bot.x, bot.y)
            );
            if (crewInRoom.length === 1) {
              this.handleDoorSabotage(bot.id, matchingZone);
              mem.nextDoorTryAt = now + 22000;
            }
          }
        }

        // Smart kill check: strike when target is in range & no witnesses in sight
        if (bot.killCooldown <= 0) {
          let target: PlayerState | null = null;
          for (const cand of allPlayers) {
            if (cand.id === bot.id || !cand.alive || cand.role === 'IMPOSTOR') continue;
            const d = Math.hypot(cand.x - bot.x, cand.y - bot.y);
            if (d <= KILL_RANGE * 0.98) {
              const witnessVis =
                this.sabotage?.type === 'LIGHTS' ? this.settings.crewVision * 0.45 : 285;
              const witnesses = allPlayers.filter(
                (w) =>
                  w.id !== bot.id &&
                  w.id !== cand.id &&
                  w.alive &&
                  w.role === 'CREWMATE' &&
                  Math.hypot(w.x - cand.x, w.y - cand.y) < witnessVis &&
                  hasLineOfSight(w.x, w.y, cand.x, cand.y, false, this.doors, now)
              );
              if (witnesses.length === 0) {
                target = cand;
                break;
              }
            }
          }

          if (target) {
            this.handleKill(bot.id, target.id);
            const nearVent = SKELD_VENTS.find(
              (v) =>
                Math.hypot(v.x - bot.x, v.y - bot.y) < 120 &&
                hasLineOfSight(bot.x, bot.y, v.x, v.y, false, this.doors, now)
            );
            if (nearVent && Math.random() < 0.72) {
              bot.x = nearVent.x;
              bot.y = nearVent.y;
              this.handleVentToggle(bot.id);
              const linkId = nearVent.links[Math.floor(Math.random() * nearVent.links.length)];
              if (linkId) this.handleVentMove(bot.id, linkId);
              mem.ventExitAt = now + 1100 + Math.random() * 800;
              mem.path = [];
            } else {
              const farWp = SKELD_WAYPOINTS.reduce((best, wp) =>
                Math.hypot(wp.x - bot.x, wp.y - bot.y) > Math.hypot(best.x - bot.x, best.y - bot.y)
                  ? wp
                  : best
              );
              mem.path = findWaypointPath(bot.x, bot.y, farWp.x, farWp.y, this.doors, now);
              mem.waitUntil = 0;
            }
            continue;
          }
        }
      }

      // 3. Coordinated Sabotage Response (Bots split across O2/Reactor panels!)
      const shouldRespondToSabotage =
        bot.alive &&
        this.sabotage &&
        !mem.rushingButton &&
        (bot.role === 'CREWMATE' || (bot.role === 'IMPOSTOR' && Math.random() < 0.015));

      if (shouldRespondToSabotage && this.sabotage) {
        const sab = this.sabotage;
        if (!mem.isFixingSabotage || mem.sabotageTarget?.type !== sab.type) {
          const candidates = SABOTAGE_CONSOLES.filter((c) => {
            if (c.sabotageType !== sab.type) return false;
            if (sab.type === 'O2' && sab.o2FixedPanels?.includes(c.panelKey)) return false;
            return true;
          });
          if (candidates.length > 0) {
            candidates.sort((a, b) => {
              const ca = sabotageAssignments.get(a.id) ?? 0;
              const cb = sabotageAssignments.get(b.id) ?? 0;
              if (ca !== cb) return ca - cb;
              return Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y);
            });
            const chosen = candidates[0];
            sabotageAssignments.set(chosen.id, (sabotageAssignments.get(chosen.id) ?? 0) + 1);
            mem.isFixingSabotage = true;
            mem.sabotageTarget = { x: chosen.x, y: chosen.y, panelKey: chosen.panelKey, type: sab.type };
            mem.path = findWaypointPath(bot.x, bot.y, chosen.x, chosen.y, this.doors, now);
            mem.waitUntil = 0;
          }
        }

        if (mem.sabotageTarget && bot.role === 'CREWMATE') {
          const distToSab = Math.hypot(mem.sabotageTarget.x - bot.x, mem.sabotageTarget.y - bot.y);
          if (distToSab < 68) {
            bot.vx = 0;
            bot.vy = 0;
            bot.isMoving = false;
            if (sab.type === 'REACTOR') {
              this.handleSabotageFix(bot.id, { type: 'REACTOR', holding: true });
            } else if (now >= mem.waitUntil) {
              if (sab.type === 'LIGHTS' && sab.switches) {
                const offIdx = sab.switches.findIndex((s) => !s);
                if (offIdx >= 0) {
                  this.handleSabotageFix(bot.id, { type: 'LIGHTS', switchIndex: offIdx });
                  mem.waitUntil = now + 450;
                }
              } else if (sab.type === 'O2') {
                this.handleSabotageFix(bot.id, { type: 'O2', panelKey: mem.sabotageTarget.panelKey });
                mem.isFixingSabotage = false;
                mem.sabotageTarget = null;
              } else if (sab.type === 'COMMS') {
                this.handleSabotageFix(bot.id, { type: 'COMMS' });
                mem.isFixingSabotage = false;
                mem.sabotageTarget = null;
              }
            }
            continue;
          }
        }
      } else if (mem.isFixingSabotage) {
        mem.isFixingSabotage = false;
        mem.sabotageTarget = null;
        mem.path = [];
      }

      // 4. Wait / Task Completion
      if (now < mem.waitUntil) {
        bot.vx = 0;
        bot.vy = 0;
        bot.isMoving = false;
        continue;
      }

      if (mem.targetTaskId && mem.path.length === 0) {
        if (bot.role === 'CREWMATE') {
          this.handleTaskComplete(bot.id, mem.targetTaskId);
        }
        bot.scanning = false;
        mem.targetTaskId = null;
      }

      // 5. Choose Next Destination Intelligently
      if (mem.path.length === 0) {
        const remainingTasks = bot.tasks.filter((t) => !t.completed);
        if (bot.alive && bot.role === 'IMPOSTOR' && bot.killCooldown < 4) {
          const crewTargets = allPlayers.filter((c) => c.alive && c.role === 'CREWMATE');
          if (crewTargets.length > 0) {
            crewTargets.sort((a, b) => {
              const aFriends = crewTargets.filter((f) => f.id !== a.id && Math.hypot(f.x - a.x, f.y - a.y) < 320).length;
              const bFriends = crewTargets.filter((f) => f.id !== b.id && Math.hypot(f.x - b.x, f.y - b.y) < 320).length;
              if (aFriends !== bFriends) return aFriends - bFriends;
              return Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y);
            });
            const prey = crewTargets[0];
            mem.path = findWaypointPath(bot.x, bot.y, prey.x, prey.y, this.doors, now);
            mem.targetTaskId = null;
          }
        } else if (remainingTasks.length > 0 && (bot.role === 'CREWMATE' || Math.random() < 0.65)) {
          remainingTasks.sort(
            (a, b) =>
              Math.hypot(a.x - bot.x, a.y - bot.y) * (0.75 + Math.random() * 0.5) -
              Math.hypot(b.x - bot.x, b.y - bot.y) * (0.75 + Math.random() * 0.5)
          );
          const nextTask = remainingTasks[0];
          mem.targetTaskId = nextTask.id;
          mem.path = findWaypointPath(bot.x, bot.y, nextTask.x, nextTask.y, this.doors, now);
        } else if (mem.personality === 'detective' && bot.alive && Math.random() < 0.45) {
          const spot = Math.random() < 0.5 ? SECURITY_CAMS_CONSOLE : ADMIN_MAP_CONSOLE;
          mem.path = findWaypointPath(bot.x, bot.y, spot.x, spot.y, this.doors, now);
          mem.targetTaskId = null;
        } else {
          const destWp = SKELD_WAYPOINTS[Math.floor(Math.random() * SKELD_WAYPOINTS.length)];
          mem.path = findWaypointPath(bot.x, bot.y, destWp.x, destWp.y, this.doors, now);
          mem.targetTaskId = null;
        }
      }

      // 6. Crisp Path Following with Hard Closed-Door Stopping & Anti-Stuck Recovery
      if (mem.path.length > 0) {
        const wp = mem.path[0];
        const dx = wp.x - bot.x;
        const dy = wp.y - bot.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 22) {
          mem.path.shift();
          if (mem.path.length === 0) {
            bot.vx = 0;
            bot.vy = 0;
            bot.isMoving = false;
            if (mem.targetTaskId) {
              const tObj = bot.tasks.find((t) => t.id === mem.targetTaskId);
              if (tObj?.type === 'SUBMIT_SCAN' && bot.role === 'CREWMATE' && bot.alive) {
                bot.scanning = true;
              }
              mem.waitUntil = now + 2000 + Math.random() * 1900;
            } else {
              mem.waitUntil = now + 650 + Math.random() * 1100;
            }
          }
        } else {
          const vx = (dx / dist) * baseSpeed;
          const vy = (dy / dist) * baseSpeed;

          // If a closed door sits immediately ahead of this living bot, stop cleanly in front of it!
          if (bot.alive) {
            const lookDist = Math.min(dist, PLAYER_RADIUS + 14);
            const probeX = bot.x + (dx / dist) * lookDist;
            const probeY = bot.y + (dy / dist) * lookDist;
            if (segmentHitsClosedDoor(bot.x, bot.y, probeX, probeY, this.doors, now, 3)) {
              bot.vx = 0;
              bot.vy = 0;
              bot.isMoving = false;
              mem.stuckCounter++;
              if (mem.stuckCounter > 20) {
                const dest = mem.path[mem.path.length - 1];
                mem.path = dest ? findWaypointPath(bot.x, bot.y, dest.x, dest.y, this.doors, now) : [];
                mem.stuckCounter = 0;
              }
              continue;
            }
          }

          const next = resolveMovement(
            bot.x,
            bot.y,
            vx * dt,
            vy * dt,
            PLAYER_RADIUS,
            false,
            !bot.alive,
            this.doors,
            now
          );
          const moved = Math.hypot(next.x - bot.x, next.y - bot.y);
          bot.x = next.x;
          bot.y = next.y;
          bot.vx = vx;
          bot.vy = vy;
          bot.facing = vx >= 0 ? 1 : -1;
          bot.isMoving = moved > 0.2;

          if (moved < 0.45) {
            mem.stuckCounter++;
            if (mem.stuckCounter > 14) {
              mem.path = [];
              mem.stuckCounter = 0;
            }
          } else {
            mem.stuckCounter = 0;
          }
        }
      }
    }
  }

  private updateMeetingBots(now: number) {
    if (!this.meeting || (this.phase !== 'MEETING_DISCUSS' && this.phase !== 'MEETING_VOTE')) return;
    const living = Array.from(this.players.values()).filter((p) => p.alive);

    for (const bot of living) {
      if (!bot.isBot) continue;
      const mem = this.botMemory.get(bot.id);
      if (!mem) continue;

      // 1. Share one grounded thought in meeting chat explaining what this bot thinks
      if (!mem.meetingSpoke && now >= mem.meetingSpeakAt) {
        mem.meetingSpoke = true;
        this.emitBotThought(bot, mem, living, now);
      }

      // 1b. Emit any queued reaction to a human player's message
      if (mem.pendingReactionText && now >= mem.pendingReactionAt) {
        const reply = mem.pendingReactionText;
        mem.pendingReactionText = null;
        this.pushBotChat(bot, reply);
      }

      // 2. Cast vote during MEETING_VOTE (guarantee every bot speaks before voting!)
      if (this.phase === 'MEETING_VOTE' && !mem.meetingVoted && now >= mem.meetingVoteAt) {
        if (!mem.meetingSpoke) {
          mem.meetingSpoke = true;
          this.emitBotThought(bot, mem, living, now);
        }
        mem.meetingVoted = true;
        let choice = this.chooseBotVote(bot, mem, living);
        const humanOverrode =
          Boolean(this.humanAccusedId) &&
          this.humanAccusedId !== bot.id &&
          !mem.obviousSuspectId &&
          !mem.clearedIds.has(this.humanAccusedId!);
        if (
          !humanOverrode &&
          mem.plannedVote &&
          mem.plannedVote !== 'SKIP' &&
          living.some((p) => p.id === mem.plannedVote) &&
          !(mem.obviousSuspectId && mem.obviousSuspectId !== mem.plannedVote)
        ) {
          choice = mem.plannedVote;
        }
        this.handleVote(bot.id, choice);
      }
    }
  }

  private pushBotChat(bot: PlayerState, text: string) {
    const msg: ChatMessage = {
      id: uid('bot'),
      senderId: bot.id,
      senderName: bot.name,
      colorIndex: bot.colorIndex,
      text,
      timestamp: Date.now(),
      isGhost: false,
    };
    this.chat.push(msg);
    if (this.chat.length > 60) this.chat.shift();
    this.emitter.emitRoom('chat:message', msg);
  }

  private formatPlayerTag(p: PlayerState): string {
    const colorName = CREW_COLORS[p.colorIndex]?.name;
    return colorName ? `${p.name} (${colorName})` : p.name;
  }

  private emitBotThought(bot: PlayerState, mem: BotMemory, living: PlayerState[], now: number) {
    if (!this.meeting) return;
    const others = living.filter((p) => p.id !== bot.id);
    if (others.length === 0) return;

    const myRoom = mem.lastRoom || 'Cafeteria';
    const aliveImps = this.countAliveImpostors();
    const mustVoteEndgame = living.length <= aliveImps * 2 + 2;

    if (bot.role === 'CREWMATE') {
      // A. Direct eyewitness — tell everyone exactly what they saw & why!
      if (mem.obviousSuspectId) {
        const sus = others.find((p) => p.id === mem.obviousSuspectId);
        if (sus) {
          mem.plannedVote = sus.id;
          const room = mem.obviousRoom || this.meeting.locationName || myRoom;
          const tag = this.formatPlayerTag(sus);
          if (mem.obviousReason === 'KILL') {
            this.pushBotChat(bot, `I saw ${tag} kill right in front of me in ${room}! Definitely voting ${sus.name}.`);
            return;
          }
          if (mem.obviousReason === 'VENT') {
            this.pushBotChat(bot, `I saw ${tag} hop in a vent in ${room}! I think it's 100% ${sus.name}.`);
            return;
          }
          this.pushBotChat(bot, `I caught ${tag} right next to the body in ${room}. I think it's ${sus.name} — voting them.`);
          return;
        }
      }

      // B. Spotted someone in or leaving the crime scene room recently
      if (this.meeting.locationName) {
        for (const cand of others) {
          if (mem.clearedIds.has(cand.id)) continue;
          const sighting = mem.recentSightings.get(cand.id);
          if (sighting && sighting.room === this.meeting.locationName && now - sighting.time < 22000) {
            mem.plannedVote = cand.id;
            this.pushBotChat(
              bot,
              `I saw ${this.formatPlayerTag(cand)} around ${this.meeting.locationName} right before the report. I think ${cand.name} did it.`
            );
            return;
          }
        }
      }

      // C. Back a living teammate who already caught someone red-handed (or push back if we cleared them)
      for (const witness of living) {
        if (witness.id === bot.id || !witness.isBot || witness.role !== 'CREWMATE') continue;
        const wMem = this.botMemory.get(witness.id);
        if (wMem?.obviousSuspectId && wMem.meetingSpoke) {
          const sus = others.find((p) => p.id === wMem.obviousSuspectId);
          if (sus) {
            if (mem.clearedIds.has(sus.id)) {
              this.pushBotChat(
                bot,
                `Wait ${witness.name}, I was with ${sus.name} earlier! Could it have been a Shapeshifter?`
              );
              return;
            }
            mem.plannedVote = sus.id;
            this.pushBotChat(bot, `I believe ${witness.name} — I think it's ${this.formatPlayerTag(sus)}, voting ${sus.name}.`);
            return;
          }
        }
      }

      // D. React to human player's chat accusation
      if (this.humanAccusedId) {
        const accused = others.find((p) => p.id === this.humanAccusedId);
        if (accused) {
          if (mem.clearedIds.has(accused.id)) {
            this.pushBotChat(bot, `Hold on, ${accused.name} was walking with me in ${myRoom} — I think they're safe.`);
            return;
          }
          mem.plannedVote = accused.id;
          this.pushBotChat(bot, `I haven't seen ${accused.name} doing tasks either — I'll vote ${accused.name}.`);
          return;
        }
      }

      // E. Share a concrete sighting or top suspicion
      const choice = this.chooseBotVote(bot, mem, living);
      const clearedBuddy = others.find((p) => mem.clearedIds.has(p.id));
      let recentOther: { player: PlayerState; room: string } | null = null;
      for (const cand of others) {
        const s = mem.recentSightings.get(cand.id);
        if (s && s.room !== 'Hallway' && now - s.time < 16000) {
          recentOther = { player: cand, room: s.room };
          break;
        }
      }

      if (choice !== 'SKIP') {
        const target = others.find((p) => p.id === choice);
        if (target) {
          mem.plannedVote = target.id;
          if (mustVoteEndgame) {
            this.pushBotChat(
              bot,
              `We can't skip on ${living.length}! I was in ${myRoom} and I think ${this.formatPlayerTag(target)} is the Impostor.`
            );
            return;
          }
          if (clearedBuddy && clearedBuddy.id !== target.id) {
            this.pushBotChat(
              bot,
              `I trust ${clearedBuddy.name} (saw them safe), so I'm leaning ${this.formatPlayerTag(target)}.`
            );
            return;
          }
          this.pushBotChat(
            bot,
            `I was in ${myRoom}. ${this.formatPlayerTag(target)} has been super quiet — I think ${target.name} is sus.`
          );
          return;
        }
      }

      // F. No hard leads yet — share real sighting / alibi and explicitly state skip thinking
      if (clearedBuddy) {
        this.pushBotChat(
          bot,
          `I was with ${clearedBuddy.name} in ${myRoom}, so I trust them. No solid lead yet — I think we should skip.`
        );
      } else if (bot.id === this.meeting.callerId && this.meeting.locationName) {
        this.pushBotChat(
          bot,
          `I found the body in ${this.meeting.locationName}, didn't see who left. Anyone near there?`
        );
      } else if (recentOther) {
        this.pushBotChat(
          bot,
          `I was in ${myRoom} and passed ${recentOther.player.name} near ${recentOther.room}. Not sure yet, leaning skip.`
        );
      } else {
        this.pushBotChat(
          bot,
          `I was doing tasks in ${myRoom} alone. I don't have a clear suspect yet, probably skipping.`
        );
      }
      return;
    }

    // IMPOSTOR BOT THOUGHTS (plausible alibi, defense, or subtle misdirection)
    const fakeRooms = ['Admin', 'Weapons', 'Shields', 'Upper Engine', 'Lower Engine', 'Navigation', 'O2'];
    const alibiRoom =
      myRoom !== this.meeting.locationName
        ? myRoom
        : fakeRooms[Math.floor(Math.random() * fakeRooms.length)];
    const crewOthers = others.filter((p) => p.role === 'CREWMATE');

    // Check if an eyewitness already called this Impostor out in chat
    const accuser = living.find((p) => {
      if (!p.isBot || p.role !== 'CREWMATE') return false;
      const wMem = this.botMemory.get(p.id);
      return wMem?.meetingSpoke && wMem.obviousSuspectId === bot.id;
    });

    if (accuser) {
      mem.plannedVote = accuser.id;
      this.pushBotChat(bot, `What?! I was in ${alibiRoom} the whole time — I think ${accuser.name} is trying to frame me!`);
      return;
    }

    if (this.humanAccusedId && crewOthers.some((c) => c.id === this.humanAccusedId)) {
      const framed = crewOthers.find((c) => c.id === this.humanAccusedId)!;
      mem.plannedVote = framed.id;
      this.pushBotChat(bot, `Yeah I think ${framed.name} was acting shady near ${alibiRoom} too. Voting ${framed.name}.`);
      return;
    }

    const choice = this.chooseBotVote(bot, mem, living);
    if (choice !== 'SKIP') {
      const target = crewOthers.find((c) => c.id === choice);
      if (target) {
        mem.plannedVote = target.id;
        this.pushBotChat(
          bot,
          `I was in ${alibiRoom}. ${this.formatPlayerTag(target)} seemed sketchy wandering alone — I think it's ${target.name}.`
        );
        return;
      }
    }

    if (crewOthers.length > 0 && Math.random() < 0.65) {
      const probe = crewOthers[Math.floor(Math.random() * crewOthers.length)];
      this.pushBotChat(bot, `I was doing tasks in ${alibiRoom}. What was ${probe.name} doing?`);
    } else {
      this.pushBotChat(bot, `I was over in ${alibiRoom}, didn't spot anyone. Think we should skip.`);
    }
  }

  private chooseBotVote(bot: PlayerState, mem: BotMemory, living: PlayerState[]): string | 'SKIP' {
    const others = living.filter((p) => p.id !== bot.id);
    if (others.length === 0) return 'SKIP';

    const aliveImps = this.countAliveImpostors();
    // Critical endgame ("Vote on 3 / Vote on 4"): skipping hands the Impostor an automatic victory!
    const mustVoteEndgame = living.length <= aliveImps * 2 + 2;

    if (bot.role === 'CREWMATE') {
      // 1. Direct eyewitness (caught killer, vent, or standing right on fresh body) -> 100% decisive vote!
      if (mem.obviousSuspectId && others.some((p) => p.id === mem.obviousSuspectId)) {
        return mem.obviousSuspectId;
      }

      // 2. Crewmate eyewitness testimony: if ANY living Crewmate bot caught someone red-handed,
      //    the crew decisively trusts the eyewitness and votes the obvious culprit out!
      const witnessTargets = new Map<string, number>();
      for (const other of living) {
        if (!other.isBot || other.role !== 'CREWMATE') continue;
        const oMem = this.botMemory.get(other.id);
        if (oMem?.obviousSuspectId && others.some((p) => p.id === oMem.obviousSuspectId)) {
          witnessTargets.set(oMem.obviousSuspectId, (witnessTargets.get(oMem.obviousSuspectId) ?? 0) + 1);
        }
      }
      if (witnessTargets.size > 0) {
        let topWitnessed: string | null = null;
        let topCount = 0;
        for (const [susId, count] of witnessTargets.entries()) {
          if (count > topCount && !mem.clearedIds.has(susId)) {
            topCount = count;
            topWitnessed = susId;
          }
        }
        // Even 1 solid eyewitness convinces 85% of the crew (2+ convinces 100%)
        if (topWitnessed && (topCount >= 2 || Math.random() < 0.85)) {
          return topWitnessed;
        }
      }

      // 3. Build a forensic suspicion score for every living candidate
      const scores = new Map<string, number>();
      const now = Date.now();
      for (const cand of others) {
        let score = mem.suspicion.get(cand.id) ?? 0;

        // Cleared players (MedBay scan or long buddy walk) get a huge trust bonus
        if (mem.clearedIds.has(cand.id)) {
          score -= 75;
        }

        // Spotted in the murder room right before report -> very suspicious!
        const sighting = mem.recentSightings.get(cand.id);
        if (this.meeting?.locationName && sighting) {
          const age = now - sighting.time;
          if (sighting.room === this.meeting.locationName && age < 18000) {
            score += 65;
          } else if (age < 10000 && sighting.room !== 'Hallway') {
            // Seen far away recently -> mild alibi
            score -= 12;
          }
        } else if (!sighting && this.meeting?.type === 'REPORT') {
          // Never seen by anyone recently (lone wolf) -> slight suspicion
          score += 18;
        }

        // Strongly favor whatever color/player the human player called out!
        if (this.humanAccusedId === cand.id && !mem.clearedIds.has(cand.id)) {
          score += 98;
        }

        scores.set(cand.id, score);
      }

      // Factor in votes already cast in this meeting (especially human votes & strong bandwagons!)
      if (this.meeting) {
        for (const [voterId, targetId] of Object.entries(this.meeting.votes)) {
          if (targetId === 'SKIP' || targetId === bot.id || !scores.has(targetId)) continue;
          const voter = this.players.get(voterId);
          // Human player's vote carries major weight so bots back the human's lead
          const weight = voter && !voter.isBot ? 62 : 28;
          scores.set(targetId, (scores.get(targetId) ?? 0) + weight);
        }
      }

      // Pick highest-scoring suspect
      let bestId: string | null = null;
      let bestScore = -999;
      for (const [id, sc] of scores.entries()) {
        // Tiny deterministic-ish tiebreak jitter so bots don't always pick slot 0
        const jittered = sc + Math.random() * 6;
        if (jittered > bestScore) {
          bestScore = jittered;
          bestId = id;
        }
      }

      // Decisive voting thresholds:
      // - Endgame (3-4 players): ALWAYS vote top suspect, never throw by skipping!
      // - If human explicitly called skip and no strong evidence exists, prefer skipping.
      // - Otherwise vote top suspect when score >= 38 pts.
      const threshold = this.humanCalledSkip ? 78 : 38;
      if (bestId && (mustVoteEndgame || bestScore >= threshold)) {
        return bestId;
      }

      return 'SKIP';
    }

    // ========================================================================
    // SMART IMPOSTOR BOT VOTING (Actively frame Crewmates & avoid skipping!)
    // ========================================================================
    const crewCandidates = others.filter((p) => p.role === 'CREWMATE');
    if (crewCandidates.length === 0) return 'SKIP';

    // 1. If any living Crewmate already has votes, pile onto them to secure an ejection!
    if (this.meeting) {
      let bestCrewTarget: string | null = null;
      let bestVotes = 0;
      const tally = new Map<string, number>();
      for (const v of Object.values(this.meeting.votes)) {
        if (v !== 'SKIP') tally.set(v, (tally.get(v) ?? 0) + 1);
      }
      for (const c of crewCandidates) {
        const vc = tally.get(c.id) ?? 0;
        if (vc > bestVotes) {
          bestVotes = vc;
          bestCrewTarget = c.id;
        }
      }
      if (bestCrewTarget && bestVotes >= 1) {
        return bestCrewTarget;
      }
    }

    // 2. If human accused a Crewmate, happily jump on that accusation!
    if (this.humanAccusedId && crewCandidates.some((c) => c.id === this.humanAccusedId)) {
      return this.humanAccusedId;
    }

    // 3. On endgame or body reports, vote a plausible Crewmate to create pressure instead of passively skipping
    if (mustVoteEndgame || (this.meeting?.type === 'REPORT' && Math.random() < 0.65)) {
      return crewCandidates[Math.floor(Math.random() * crewCandidates.length)].id;
    }

    return 'SKIP';
  }

  // ==========================================================================
  // WIN CONDITIONS & SERIALIZATION
  // ==========================================================================
  private countAliveImpostors(): number {
    let n = 0;
    for (const p of this.players.values()) {
      if (p.alive && p.role === 'IMPOSTOR') n++;
    }
    return n;
  }

  private getTaskProgress(): { completed: number; total: number } {
    let completed = 0;
    let total = 0;
    for (const p of this.players.values()) {
      if (p.role !== 'CREWMATE') continue;
      for (const t of p.tasks) {
        total++;
        if (t.completed) completed++;
      }
    }
    return { completed, total };
  }

  private checkWinConditions(): boolean {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') return false;

    let aliveImp = 0;
    let aliveCrew = 0;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (p.role === 'IMPOSTOR') aliveImp++;
      else aliveCrew++;
    }

    if (aliveImp === 0) {
      this.triggerGameOver('CREWMATE', 'All Impostors have been ejected.');
      return true;
    }

    if (aliveImp >= aliveCrew) {
      this.triggerGameOver('IMPOSTOR', 'Impostors outnumber the remaining Crewmates.');
      return true;
    }

    const tp = this.getTaskProgress();
    if (tp.total > 0 && tp.completed >= tp.total) {
      this.triggerGameOver('CREWMATE', 'All Ship Tasks have been completed!');
      return true;
    }

    return false;
  }

  private triggerGameOver(winner: 'CREWMATE' | 'IMPOSTOR', reason: string) {
    this.phase = 'GAME_OVER';
    this.phaseEndsAt = 0;
    this.sabotage = null;
    this.meeting = null;
    this.cameraUsers.clear();

    const impostorIds = Array.from(this.players.values())
      .filter((p) => p.role === 'IMPOSTOR')
      .map((p) => p.id);

    this.gameOver = { winner, reason, impostorIds };
    this.emitter.emitRoom('sfx:play', winner === 'CREWMATE' ? 'victory' : 'defeat');
    this.broadcastFullState();
  }

  public getPublicStateFor(viewerId: string): RoomPublicState {
    const viewer = this.players.get(viewerId);
    const revealAllRoles = this.phase === 'GAME_OVER' || this.phase === 'LOBBY';

    const playersList = Array.from(this.players.values()).map((p) => {
      const canSeeRole =
        revealAllRoles ||
        p.id === viewerId ||
        (viewer?.role === 'IMPOSTOR' && p.role === 'IMPOSTOR') ||
        (viewer && !viewer.alive);
      const canSeeShield = Boolean(viewer && !viewer.alive);
      return {
        ...p,
        role: canSeeRole ? p.role : ('CREWMATE' as const),
        subRole: canSeeRole ? p.subRole : ('NONE' as const),
        tasks: p.id === viewerId ? p.tasks : [],
        killCooldown: p.id === viewerId ? p.killCooldown : 0,
        abilityCooldown: p.id === viewerId ? p.abilityCooldown : 0,
        protectedUntil: canSeeShield ? p.protectedUntil : 0,
      };
    });

    const visibleChat = this.chat.filter((m) => !m.isGhost || !viewer?.alive || this.phase === 'LOBBY');

    return {
      code: this.code,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      settings: this.settings,
      players: playersList,
      bodies: this.bodies,
      shapeshiftEvidence: this.shapeshiftEvidence,
      sabotage: this.sabotage,
      sabotageCooldown: Math.ceil(this.sabotageCooldown),
      doors: this.doors,
      taskProgress: this.getTaskProgress(),
      meeting: this.meeting,
      chat: visibleChat,
      camerasInUse: this.cameraUsers.size > 0,
      gameOver: this.gameOver,
      serverTime: Date.now(),
    };
  }

  public broadcastFullState() {
    for (const p of this.players.values()) {
      if (!p.isBot && p.connected) {
        this.emitter.emitPlayer(p.id, 'room:state', this.getPublicStateFor(p.id));
      }
    }
  }

  private broadcastTick(now: number) {
    const compactPlayers: CompactPlayerTuple[] = [];
    for (const p of this.players.values()) {
      const flags =
        (p.facing > 0 ? 1 : 0) |
        (p.isMoving ? 2 : 0) |
        (p.inVent ? 4 : 0) |
        (p.scanning ? 8 : 0);
      compactPlayers.push([
        p.id,
        Math.round(p.x * 10) / 10,
        Math.round(p.y * 10) / 10,
        Math.round(p.vx),
        Math.round(p.vy),
        flags,
        Math.round(p.killCooldown * 10),
      ]);
    }

    const payload: TickBroadcast = { t: now, p: compactPlayers };

    const sc = Math.ceil(this.sabotageCooldown);
    if (sc !== this.lastSentSc) {
      this.lastSentSc = sc;
      payload.sc = sc;
    }

    const cam = this.cameraUsers.size > 0;
    if (cam !== this.lastSentCam) {
      this.lastSentCam = cam;
      payload.cam = cam;
    }

    const tp = this.getTaskProgress();
    const tpKey = `${tp.completed}/${tp.total}`;
    if (tpKey !== this.lastSentTp) {
      this.lastSentTp = tpKey;
      payload.tp = tp;
    }

    const sabKey = this.sabotage
      ? `${this.sabotage.type}:${Math.ceil(this.sabotage.timeRemaining)}:${Math.round(this.sabotage.reactorProgress ?? 0)}:${this.sabotage.reactorHolders?.length ?? 0}:${this.sabotage.o2FixedPanels?.length ?? 0}`
      : 'none';
    if (sabKey !== this.lastSentSab) {
      this.lastSentSab = sabKey;
      payload.sab = this.sabotage;
    }

    let doorsKey = '';
    for (const z of ALL_DOOR_ZONES) {
      doorsKey += this.doors[z].closedUntil > now ? '1' : '0';
    }
    if (doorsKey !== this.lastSentDoors) {
      this.lastSentDoors = doorsKey;
      payload.doors = this.doors;
    }

    this.emitter.emitRoom('game:tick', payload);
  }
}
