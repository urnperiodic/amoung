import type { GameSettings, HatId } from './types';

export interface CrewColor {
  id: string;
  name: string;
  main: string;
  shadow: string;
  visor: string;
}

export const CREW_COLORS: CrewColor[] = [
  { id: 'red', name: 'Red', main: '#C51111', shadow: '#7A0838', visor: '#9BD7F0' },
  { id: 'blue', name: 'Blue', main: '#132ED1', shadow: '#09158E', visor: '#9BD7F0' },
  { id: 'green', name: 'Green', main: '#117F2D', shadow: '#0A4D2E', visor: '#9BD7F0' },
  { id: 'pink', name: 'Pink', main: '#ED54BA', shadow: '#AB2BAD', visor: '#B8E5F8' },
  { id: 'orange', name: 'Orange', main: '#EF7D0D', shadow: '#B33E15', visor: '#9BD7F0' },
  { id: 'yellow', name: 'Yellow', main: '#F5F557', shadow: '#C38822', visor: '#9BD7F0' },
  { id: 'black', name: 'Black', main: '#3F474E', shadow: '#1E1F26', visor: '#9BD7F0' },
  { id: 'white', name: 'White', main: '#D6E0F0', shadow: '#8394BF', visor: '#7AC4E5' },
  { id: 'purple', name: 'Purple', main: '#6B2FBB', shadow: '#3B177C', visor: '#9BD7F0' },
  { id: 'brown', name: 'Brown', main: '#71491E', shadow: '#5E2615', visor: '#9BD7F0' },
  { id: 'cyan', name: 'Cyan', main: '#38FEDC', shadow: '#24A8BE', visor: '#D7F9FF' },
  { id: 'lime', name: 'Lime', main: '#50EF39', shadow: '#15A742', visor: '#9BD7F0' },
];

export const HATS: { id: HatId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'crown', label: 'Crown' },
  { id: 'tophat', label: 'Top Hat' },
  { id: 'captain', label: 'Captain' },
  { id: 'astronaut', label: 'Visor Pro' },
  { id: 'sprout', label: 'Sprout' },
  { id: 'party', label: 'Party Hat' },
  { id: 'halo', label: 'Halo' },
  { id: 'horns', label: 'Horns' },
  { id: 'beanie', label: 'Beanie' },
];

export const BOT_NAMES: string[] = [
  'Nova',
  'Orion',
  'Axel',
  'Atlas',
  'Lyra',
  'Cyrus',
  'Echo',
  'Juno',
  'Kael',
  'Sora',
  'Riven',
  'Zane',
];

export const DEFAULT_SETTINGS: GameSettings = {
  maxPlayers: 10,
  impostorCount: 1,
  killCooldown: 18,
  playerSpeed: 1.05,
  crewVision: 445,
  impostorVision: 625,
  discussionTime: 8,
  votingTime: 40,
  emergencyMeetings: 1,
  emergencyCooldown: 15,
  tasksPerPlayer: 5,
  confirmEjects: true,
  specialRoles: true,
  soloRolePreference: 'RANDOM',
};

export const BASE_PLAYER_SPEED = 315; // px/sec
export const PLAYER_RADIUS = 17;
export const KILL_RANGE = 128;
export const REPORT_RANGE = 185;
export const USE_RANGE = 122;
export const VENT_RANGE = 92;
export const PROTECT_RANGE = 185;
export const SERVER_TICK_MS = 33; // 30Hz authoritative tick for crisp low-latency sync
export const DOOR_CLOSE_DURATION_MS = 10_000;
export const DOOR_COOLDOWN_MS = 22_000;
export const SABOTAGE_COOLDOWN_SEC = 24;
export const CRITICAL_SABOTAGE_DURATION_SEC = 38;

// Special Roles tuning
export const ENGINEER_VENT_COOLDOWN_SEC = 14;
export const ENGINEER_MAX_VENT_MS = 14_000;
export const SHAPESHIFT_DURATION_MS = 22_000;
export const SHAPESHIFT_COOLDOWN_SEC = 18;
export const GUARDIAN_SHIELD_DURATION_MS = 12_000;
export const GUARDIAN_COOLDOWN_SEC = 24;
export const SCIENTIST_START_BATTERY_SEC = 15;
export const SCIENTIST_MAX_BATTERY_SEC = 20;
