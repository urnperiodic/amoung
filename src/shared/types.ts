export type GamePhase =
  | 'LOBBY'
  | 'ROLE_REVEAL'
  | 'PLAYING'
  | 'MEETING_SPLASH'
  | 'MEETING_DISCUSS'
  | 'MEETING_VOTE'
  | 'MEETING_RESULTS'
  | 'EJECTION'
  | 'GAME_OVER';

export type PlayerRole = 'CREWMATE' | 'IMPOSTOR';

export type SubRole = 'NONE' | 'ENGINEER' | 'SCIENTIST' | 'SHAPESHIFTER' | 'GUARDIAN_ANGEL';

export type RolePreference =
  | 'RANDOM'
  | 'CREWMATE'
  | 'IMPOSTOR'
  | 'ENGINEER'
  | 'SCIENTIST'
  | 'SHAPESHIFTER';

export type KillStyle = 'TONGUE' | 'KNIFE' | 'LASER' | 'NECK_SNAP';

export interface KillEventPayload {
  killerId: string;
  killerName: string;
  killerColor: number;
  killerHat: HatId;
  victimId: string;
  victimName: string;
  victimColor: number;
  victimHat: HatId;
  style: KillStyle;
  isVictim: boolean;
}

export interface WorldKillFxPayload {
  id: string;
  x: number;
  y: number;
  killerColor: number;
  victimColor: number;
  style: KillStyle;
  facing: 1 | -1;
}

export interface ShapeshiftEvidence {
  id: string;
  x: number;
  y: number;
  colorIndex: number;
  createdAt: number;
}

export type HatId =
  | 'none'
  | 'crown'
  | 'tophat'
  | 'captain'
  | 'astronaut'
  | 'sprout'
  | 'party'
  | 'halo'
  | 'horns'
  | 'beanie';

export type TaskType =
  | 'FIX_WIRING'
  | 'SWIPE_CARD'
  | 'UNLOCK_MANIFOLDS'
  | 'START_REACTOR'
  | 'CLEAR_ASTEROIDS'
  | 'DOWNLOAD_DATA'
  | 'PRIME_SHIELDS'
  | 'SUBMIT_SCAN'
  | 'STABILIZE_STEERING'
  | 'EMPTY_GARBAGE'
  | 'CALIBRATE_DISTRIBUTOR'
  | 'FUEL_ENGINES';

export type SabotageType = 'LIGHTS' | 'REACTOR' | 'O2' | 'COMMS';

export type DoorZoneId =
  | 'CAFETERIA'
  | 'STORAGE'
  | 'ELECTRICAL'
  | 'MEDBAY'
  | 'SECURITY'
  | 'UPPER_ENGINE'
  | 'LOWER_ENGINE';

export interface PlayerTask {
  id: string;
  taskDefId: string;
  type: TaskType;
  label: string;
  roomId: string;
  roomName: string;
  x: number;
  y: number;
  completed: boolean;
}

export interface GameSettings {
  maxPlayers: number;
  impostorCount: 1 | 2;
  killCooldown: number; // seconds
  playerSpeed: number; // multiplier 0.75 - 1.5
  crewVision: number; // px radius
  impostorVision: number; // px radius
  discussionTime: number; // seconds
  votingTime: number; // seconds
  emergencyMeetings: number; // per player
  emergencyCooldown: number; // seconds
  tasksPerPlayer: number; // 3 - 7
  confirmEjects: boolean;
  specialRoles: boolean;
  soloRolePreference: RolePreference;
}

export interface PlayerState {
  id: string;
  name: string;
  colorIndex: number;
  hat: HatId;
  isBot: boolean;
  isHost: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  isMoving: boolean;
  alive: boolean;
  role: PlayerRole;
  subRole: SubRole;
  inVent: boolean;
  ventId: string | null;
  scanning: boolean;
  killCooldown: number;
  abilityCooldown: number;
  abilityActiveUntil: number;
  shapeshiftTargetId: string | null;
  shapeshiftPrevTargetId?: string | null;
  shapeshiftAnimStart?: number;
  shapeshiftAnimUntil?: number;
  protectedUntil: number;
  vitalsBattery: number;
  emergencyCooldown: number;
  emergenciesLeft: number;
  tasks: PlayerTask[];
  connected: boolean;
  lastSeq: number;
}

/** Compact per-tick snapshot sent at 20Hz for ultra-low latency */
export interface CompactPlayerTick {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: 1 | -1; // facing
  m: boolean; // moving
  v: boolean; // inVent
  s: boolean; // scanning
  kc: number; // killCooldown (only meaningful to self)
  sq: number; // last processed input seq
}

export interface DeadBody {
  id: string;
  victimId: string;
  victimName: string;
  colorIndex: number;
  x: number;
  y: number;
  roomName: string;
  reported: boolean;
}

export interface ActiveSabotage {
  type: SabotageType;
  startedAt: number;
  timeRemaining: number; // seconds for critical sabotages (REACTOR / O2), -1 for non-timed
  /** For LIGHTS: 5 switches (all true = fixed). For O2/REACTOR: console progress */
  switches?: boolean[];
  o2FixedPanels?: string[]; // e.g. ['o2', 'admin']
  reactorHolders?: string[]; // player IDs currently holding scanner
  reactorProgress?: number; // 0..100 for single-player hold support
}

export interface DoorState {
  zoneId: DoorZoneId;
  closedUntil: number; // timestamp ms
  cooldownUntil: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  colorIndex: number;
  text: string;
  timestamp: number;
  isGhost: boolean;
  isSystem?: boolean;
}

export interface MeetingState {
  type: 'EMERGENCY' | 'REPORT';
  callerId: string;
  callerName: string;
  callerColor: number;
  victimId?: string;
  victimName?: string;
  victimColor?: number;
  locationName?: string;
  phaseEndsAt: number;
  votes: Record<string, string | 'SKIP'>; // voterId -> targetId | 'SKIP'
  votedIds: string[];
  ejectedId: string | null;
  ejectedName: string | null;
  ejectedColor: number | null;
  ejectedHat: HatId | null;
  ejectedRole: PlayerRole | null;
  ejectedSubRole: SubRole | null;
  ejectReason: 'EJECTED' | 'SKIPPED' | 'TIE' | null;
  remainingImpostors: number;
}

export interface GameOverState {
  winner: 'CREWMATE' | 'IMPOSTOR';
  reason: string;
  impostorIds: string[];
  mvpName?: string;
}

export interface RoomPublicState {
  code: string;
  phase: GamePhase;
  phaseEndsAt: number;
  settings: GameSettings;
  players: PlayerState[];
  bodies: DeadBody[];
  shapeshiftEvidence?: ShapeshiftEvidence[];
  sabotage: ActiveSabotage | null;
  sabotageCooldown: number;
  doors: Record<DoorZoneId, DoorState>;
  taskProgress: { completed: number; total: number };
  meeting: MeetingState | null;
  chat: ChatMessage[];
  camerasInUse: boolean;
  gameOver: GameOverState | null;
  serverTime: number;
}

export interface PublicLobbySummary {
  code: string;
  hostName: string;
  playerCount: number;
  botCount: number;
  maxPlayers: number;
  phase: GamePhase;
}

/**
 * Ultra-compact tuple per player sent at 30Hz:
 * [id, x, y, vx, vy, flagsBitmask, killCooldownTenths]
 * flagsBitmask: bit0 = facing>0, bit1 = moving, bit2 = inVent, bit3 = scanning
 */
export type CompactPlayerTuple = [string, number, number, number, number, number, number];

export interface TickBroadcast {
  t: number; // server timestamp
  p: CompactPlayerTuple[];
  sc?: number; // sabotage cooldown (only sent when changed)
  sab?: ActiveSabotage | null;
  cam?: boolean;
  tp?: { completed: number; total: number };
  doors?: Record<DoorZoneId, DoorState>;
}
