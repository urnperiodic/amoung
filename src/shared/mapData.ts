import type { DoorState, DoorZoneId, TaskType } from './types';

export const SKELD_SCALE = 1.55;
export const MAP_WIDTH = Math.round(2600 * SKELD_SCALE); // 4030
export const MAP_HEIGHT = Math.round(1640 * SKELD_SCALE); // 2542
export const GRID_CELL = 20;
export const GRID_COLS = Math.ceil(MAP_WIDTH / GRID_CELL); // 202
export const GRID_ROWS = Math.ceil(MAP_HEIGHT / GRID_CELL); // 128

const sc = (v: number): number => Math.round(v * SKELD_SCALE);
const scPt = (x: number, y: number): { x: number; y: number } => ({ x: sc(x), y: sc(y) });
const scRect = (x: number, y: number, w: number, h: number): Rect => ({
  x: sc(x),
  y: sc(y),
  w: sc(w),
  h: sc(h),
});
const scPoly = (pts: [number, number][]): [number, number][] =>
  pts.map(([x, y]) => [sc(x), sc(y)]);

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomDef {
  id: string;
  name: string;
  rect: Rect;
  polygon: [number, number][];
  floorColor: string;
  floorAccent: string;
  tileStyle: 'plates' | 'grid' | 'clinical' | 'cafe' | 'metal';
  labelPos: { x: number; y: number };
}

/** Exact 1-to-1 Skeld exterior armored hull silhouette (scaled 1.55x) */
export const SKELD_HULL_POLYGON: [number, number][] = scPoly([
  [650, 74],
  [1850, 74],
  [2175, 225],
  [2220, 480],
  [2455, 515],
  [2565, 645],
  [2565, 915],
  [2455, 1045],
  [2220, 1080],
  [2165, 1410],
  [1825, 1585],
  [665, 1585],
  [280, 1445],
  [225, 1085],
  [36, 1018],
  [36, 542],
  [225, 475],
  [280, 150],
]);

/** Fast ray-casting point-in-polygon check (shared by grid rasterizer and room lookup) */
export function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface PropDef {
  id: string;
  rect: Rect;
  kind:
    | 'cafe_table'
    | 'emergency_table'
    | 'crate'
    | 'console'
    | 'engine'
    | 'reactor_core'
    | 'medbay_bed'
    | 'scanner_pad'
    | 'admin_table'
    | 'weapons_seat'
    | 'nav_desk'
    | 'wall_pillar';
  solid: boolean;
  label?: string;
}

export interface VentDef {
  id: string;
  roomId: string;
  x: number;
  y: number;
  links: string[];
}

export interface TaskDef {
  id: string;
  type: TaskType;
  label: string;
  roomId: string;
  roomName: string;
  x: number;
  y: number;
}

export interface CameraDef {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface DoorBarrierDef {
  id: string;
  zoneId: DoorZoneId;
  rect: Rect;
  orientation: 'H' | 'V';
}

export interface SabotageConsoleDef {
  id: string;
  sabotageType: 'LIGHTS' | 'REACTOR' | 'O2' | 'COMMS';
  panelKey: string;
  label: string;
  roomName: string;
  x: number;
  y: number;
}

export interface Waypoint {
  id: string;
  x: number;
  y: number;
  roomId: string;
  neighbors: string[];
}

// ============================================================================
// THE SKELD — 14 ICONIC ROOMS (SPACIOUS 1-TO-1 CHAMFERED / OCTAGONAL POLYGONS)
// ============================================================================
export const SKELD_ROOMS: RoomDef[] = [
  {
    id: 'cafeteria',
    name: 'Cafeteria',
    rect: scRect(1100, 140, 480, 440),
    polygon: scPoly([
      [1180, 140],
      [1500, 140],
      [1580, 220],
      [1580, 500],
      [1500, 580],
      [1180, 580],
      [1100, 500],
      [1100, 220],
    ]),
    floorColor: '#D6D3C7',
    floorAccent: '#C5C2B6',
    tileStyle: 'cafe',
    labelPos: scPt(1340, 175),
  },
  {
    id: 'upper_engine',
    name: 'Upper Engine',
    rect: scRect(340, 180, 300, 280),
    polygon: scPoly([
      [400, 180],
      [640, 180],
      [640, 460],
      [340, 460],
      [340, 240],
    ]),
    floorColor: '#8B8277',
    floorAccent: '#787066',
    tileStyle: 'metal',
    labelPos: scPt(490, 215),
  },
  {
    id: 'reactor',
    name: 'Reactor',
    rect: scRect(80, 560, 220, 460),
    polygon: scPoly([
      [140, 560],
      [300, 560],
      [300, 1020],
      [140, 1020],
      [80, 940],
      [80, 640],
    ]),
    floorColor: '#7E7498',
    floorAccent: '#6B6284',
    tileStyle: 'grid',
    labelPos: scPt(195, 595),
  },
  {
    id: 'security',
    name: 'Security',
    rect: scRect(500, 640, 200, 300),
    polygon: scPoly([
      [560, 640],
      [700, 640],
      [700, 940],
      [500, 940],
      [500, 700],
    ]),
    floorColor: '#5B7A70',
    floorAccent: '#4C685F',
    tileStyle: 'plates',
    labelPos: scPt(605, 675),
  },
  {
    id: 'lower_engine',
    name: 'Lower Engine',
    rect: scRect(340, 1120, 300, 280),
    polygon: scPoly([
      [340, 1120],
      [640, 1120],
      [640, 1400],
      [400, 1400],
      [340, 1340],
    ]),
    floorColor: '#8B8277',
    floorAccent: '#787066',
    tileStyle: 'metal',
    labelPos: scPt(490, 1155),
  },
  {
    id: 'medbay',
    name: 'MedBay',
    rect: scRect(760, 420, 280, 280),
    polygon: scPoly([
      [760, 420],
      [1040, 420],
      [1040, 700],
      [820, 700],
      [760, 640],
    ]),
    floorColor: '#BAC7CF',
    floorAccent: '#A6B6C0',
    tileStyle: 'clinical',
    labelPos: scPt(900, 455),
  },
  {
    id: 'electrical',
    name: 'Electrical',
    rect: scRect(760, 880, 280, 300),
    polygon: scPoly([
      [760, 880],
      [1040, 880],
      [1040, 1180],
      [760, 1180],
    ]),
    floorColor: '#706755',
    floorAccent: '#5F5747',
    tileStyle: 'grid',
    labelPos: scPt(900, 915),
  },
  {
    id: 'storage',
    name: 'Storage',
    rect: scRect(1140, 1020, 400, 420),
    polygon: scPoly([
      [1220, 1020],
      [1540, 1020],
      [1540, 1440],
      [1220, 1440],
      [1140, 1360],
      [1140, 1100],
    ]),
    floorColor: '#7D848C',
    floorAccent: '#6D747C',
    tileStyle: 'plates',
    labelPos: scPt(1345, 1055),
  },
  {
    id: 'admin',
    name: 'Admin',
    rect: scRect(1560, 760, 280, 240),
    polygon: scPoly([
      [1560, 760],
      [1840, 760],
      [1840, 940],
      [1780, 1000],
      [1560, 1000],
    ]),
    floorColor: '#7F4D59',
    floorAccent: '#6E404B',
    tileStyle: 'plates',
    labelPos: scPt(1700, 795),
  },
  {
    id: 'weapons',
    name: 'Weapons',
    rect: scRect(1740, 180, 360, 280),
    polygon: scPoly([
      [1740, 180],
      [1970, 180],
      [2100, 310],
      [2100, 460],
      [1800, 460],
      [1740, 400],
    ]),
    floorColor: '#6E767F',
    floorAccent: '#5E666F',
    tileStyle: 'metal',
    labelPos: scPt(1890, 215),
  },
  {
    id: 'o2',
    name: 'O2',
    rect: scRect(1740, 520, 220, 180),
    polygon: scPoly([
      [1810, 520],
      [1960, 520],
      [1960, 700],
      [1740, 700],
      [1740, 590],
    ]),
    floorColor: '#8EA59B',
    floorAccent: '#7C9389',
    tileStyle: 'clinical',
    labelPos: scPt(1870, 552),
  },
  {
    id: 'navigation',
    name: 'Navigation',
    rect: scRect(2220, 580, 280, 400),
    polygon: scPoly([
      [2220, 580],
      [2390, 580],
      [2500, 690],
      [2500, 870],
      [2390, 980],
      [2220, 980],
    ]),
    floorColor: '#69657B',
    floorAccent: '#5A566B',
    tileStyle: 'plates',
    labelPos: scPt(2335, 615),
  },
  {
    id: 'shields',
    name: 'Shields',
    rect: scRect(1820, 1120, 280, 280),
    polygon: scPoly([
      [1820, 1120],
      [2100, 1120],
      [2100, 1320],
      [2020, 1400],
      [1900, 1400],
      [1820, 1320],
    ]),
    floorColor: '#D1CAB8',
    floorAccent: '#BFB8A6',
    tileStyle: 'metal',
    labelPos: scPt(1960, 1155),
  },
  {
    id: 'comms',
    name: 'Communications',
    rect: scRect(1580, 1320, 220, 200),
    polygon: scPoly([
      [1580, 1320],
      [1800, 1320],
      [1800, 1460],
      [1740, 1520],
      [1580, 1520],
    ]),
    floorColor: '#506778',
    floorAccent: '#435767',
    tileStyle: 'grid',
    labelPos: scPt(1690, 1355),
  },
];

// ============================================================================
// CORRIDORS CONNECTING ALL 14 ROOMS (WIDE 155px WALKWAYS)
// ============================================================================
export const SKELD_CORRIDORS: Rect[] = [
  // Upper Engine <-> Cafeteria
  scRect(640, 260, 460, 100),
  // MedBay Entrance
  scRect(850, 360, 100, 60),
  // West Vertical Hall (Upper Engine <-> Lower Engine)
  scRect(340, 460, 100, 660),
  // Reactor Entrance
  scRect(300, 740, 40, 100),
  // Security Entrance
  scRect(440, 740, 60, 100),
  // Lower Engine <-> Storage
  scRect(640, 1220, 500, 100),
  // Electrical Entrance
  scRect(850, 1180, 100, 40),
  // Cafeteria <-> Storage (Central Hall)
  scRect(1290, 580, 100, 440),
  // Admin Entrance
  scRect(1390, 830, 170, 100),
  // Cafeteria <-> Weapons
  scRect(1580, 260, 160, 100),
  // East Vertical Hall (Weapons <-> Shields)
  scRect(2000, 460, 100, 660),
  // O2 Entrance
  scRect(1960, 560, 40, 100),
  // Navigation Entrance
  scRect(2100, 730, 120, 100),
  // Storage <-> Shields
  scRect(1540, 1180, 280, 100),
  // Comms Entrance
  scRect(1640, 1280, 100, 40),
];

// ============================================================================
// SOLID & DECORATIVE PROPS (SPACIOUS CLEARANCE AROUND EVERY TABLE & CONSOLE)
// ============================================================================
export const SKELD_PROPS: PropDef[] = [
  // Cafeteria center emergency table + 4 iconic blue round tables with wide walkable lanes on every side!
  { id: 'em_table', rect: scRect(1298, 318, 84, 84), kind: 'emergency_table', solid: true, label: 'EMERGENCY' },
  { id: 'cafe_t1', rect: scRect(1184, 212, 54, 54), kind: 'cafe_table', solid: true },
  { id: 'cafe_t2', rect: scRect(1442, 212, 54, 54), kind: 'cafe_table', solid: true },
  { id: 'cafe_t3', rect: scRect(1184, 454, 54, 54), kind: 'cafe_table', solid: true },
  { id: 'cafe_t4', rect: scRect(1442, 454, 54, 54), kind: 'cafe_table', solid: true },
  // Engines (terracotta turbines matching official Skeld)
  { id: 'eng_up', rect: scRect(425, 260, 110, 100), kind: 'engine', solid: true },
  { id: 'eng_lo', rect: scRect(425, 1200, 110, 100), kind: 'engine', solid: true },
  // Reactor Core (triple glowing white-cyan columns on far west wall)
  { id: 'react_core', rect: scRect(96, 720, 70, 140), kind: 'reactor_core', solid: true },
  // MedBay Scanner Pad (walkable!) + 4 iconic blue clinical beds (2 left, 2 right)
  { id: 'med_scan', rect: scRect(910, 580, 80, 80), kind: 'scanner_pad', solid: false, label: 'SCAN' },
  { id: 'med_bed1', rect: scRect(772, 462, 46, 40), kind: 'medbay_bed', solid: true },
  { id: 'med_bed2', rect: scRect(772, 526, 46, 40), kind: 'medbay_bed', solid: true },
  { id: 'med_bed3', rect: scRect(982, 462, 46, 40), kind: 'medbay_bed', solid: true },
  { id: 'med_bed4', rect: scRect(982, 526, 46, 40), kind: 'medbay_bed', solid: true },
  // Electrical iconic inner blind-corner breaker divider
  { id: 'elec_wall', rect: scRect(862, 984, 92, 58), kind: 'wall_pillar', solid: true },
  // Storage central clustered sage-green cargo stack (loopable 360°!)
  { id: 'stor_c1', rect: scRect(1286, 1176, 106, 100), kind: 'crate', solid: true },
  // Admin Map Table
  { id: 'admin_tbl', rect: scRect(1646, 844, 108, 72), kind: 'admin_table', solid: true, label: 'ADMIN MAP' },
  // Weapons gunner turret seat
  { id: 'weap_seat', rect: scRect(1894, 274, 74, 62), kind: 'weapons_seat', solid: true },
  // Navigation helm desk
  { id: 'nav_helm', rect: scRect(2402, 724, 56, 112), kind: 'nav_desk', solid: true },
];

// ============================================================================
// LOBBY DROPSHIP (SPACIOUS READY ROOM)
// ============================================================================
export const LOBBY_RECT: Rect = { x: 1560, y: 920, w: 920, h: 640 };
export const LOBBY_SPAWN = { x: 2020, y: 1260 };
export const LOBBY_LAPTOP = { x: 1700, y: 1010 };
export const LOBBY_PROPS: PropDef[] = [
  { id: 'lobby_crate1', rect: { x: 1630, y: 970, w: 100, h: 52 }, kind: 'console', solid: true, label: 'CUSTOMIZE' },
  { id: 'lobby_crate2', rect: { x: 2340, y: 970, w: 100, h: 74 }, kind: 'crate', solid: true },
  { id: 'lobby_crate3', rect: { x: 1630, y: 1450, w: 100, h: 74 }, kind: 'crate', solid: true },
  { id: 'lobby_crate4', rect: { x: 2340, y: 1450, w: 100, h: 74 }, kind: 'crate', solid: true },
];

// ============================================================================
// INTERACTIVE SPECIAL CONSOLES
// ============================================================================
export const EMERGENCY_BUTTON_POS = scPt(1340, 360);
export const SECURITY_CAMS_CONSOLE = scPt(630, 700);
export const ADMIN_MAP_CONSOLE = scPt(1700, 880);

// ============================================================================
// 4 AUTHENTIC VENT NETWORKS
// ============================================================================
export const SKELD_VENTS: VentDef[] = [
  // Network A: MedBay <-> Electrical <-> Security
  { id: 'v_medbay', roomId: 'medbay', ...scPt(835, 655), links: ['v_electrical', 'v_security'] },
  { id: 'v_electrical', roomId: 'electrical', ...scPt(805, 925), links: ['v_medbay', 'v_security'] },
  { id: 'v_security', roomId: 'security', ...scPt(545, 895), links: ['v_medbay', 'v_electrical'] },

  // Network B: Reactor <-> Upper Engine <-> Lower Engine
  { id: 'v_reactor', roomId: 'reactor', ...scPt(250, 615), links: ['v_upper', 'v_lower'] },
  { id: 'v_upper', roomId: 'upper_engine', ...scPt(385, 415), links: ['v_reactor', 'v_lower'] },
  { id: 'v_lower', roomId: 'lower_engine', ...scPt(385, 1165), links: ['v_reactor', 'v_upper'] },

  // Network C: Weapons <-> Navigation <-> Shields
  { id: 'v_weapons', roomId: 'weapons', ...scPt(1825, 420), links: ['v_nav', 'v_shields'] },
  { id: 'v_nav', roomId: 'navigation', ...scPt(2265, 635), links: ['v_weapons', 'v_shields'] },
  { id: 'v_shields', roomId: 'shields', ...scPt(1875, 1165), links: ['v_weapons', 'v_nav'] },

  // Network D: Cafeteria <-> Admin <-> East Hall
  { id: 'v_cafe', roomId: 'cafeteria', ...scPt(1532, 435), links: ['v_admin', 'v_hall'] },
  { id: 'v_admin', roomId: 'admin', ...scPt(1605, 955), links: ['v_cafe', 'v_hall'] },
  { id: 'v_hall', roomId: 'east_hall', ...scPt(2050, 780), links: ['v_cafe', 'v_admin'] },
];

// ============================================================================
// 4 LIVE SECURITY CAMERAS
// ============================================================================
export const SECURITY_CAMERAS: CameraDef[] = [
  { id: 'cam_west', label: 'CAM 01 · Security / Reactor Hall', ...scPt(390, 790) },
  { id: 'cam_med', label: 'CAM 02 · MedBay / Upper Hall', ...scPt(900, 310) },
  { id: 'cam_admin', label: 'CAM 03 · Central / Admin Hall', ...scPt(1340, 880) },
  { id: 'cam_nav', label: 'CAM 04 · Navigation / O2 Hall', ...scPt(2050, 780) },
];

// ============================================================================
// SABOTAGE FIX CONSOLES
// ============================================================================
export const SABOTAGE_CONSOLES: SabotageConsoleDef[] = [
  { id: 'sab_lights', sabotageType: 'LIGHTS', panelKey: 'lights', label: 'Fix Lights', roomName: 'Electrical', ...scPt(985, 925) },
  { id: 'sab_reactor_top', sabotageType: 'REACTOR', panelKey: 'top', label: 'Reactor Hand Scanner (Upper)', roomName: 'Reactor', ...scPt(215, 660) },
  { id: 'sab_reactor_bot', sabotageType: 'REACTOR', panelKey: 'bottom', label: 'Reactor Hand Scanner (Lower)', roomName: 'Reactor', ...scPt(215, 920) },
  { id: 'sab_o2_main', sabotageType: 'O2', panelKey: 'o2', label: 'O2 Filter Keypad', roomName: 'O2', ...scPt(1850, 600) },
  { id: 'sab_o2_admin', sabotageType: 'O2', panelKey: 'admin', label: 'Admin O2 Keypad', roomName: 'Admin', ...scPt(1790, 820) },
  { id: 'sab_comms', sabotageType: 'COMMS', panelKey: 'comms', label: 'Reset Comms Radio', roomName: 'Communications', ...scPt(1740, 1450) },
];

// ============================================================================
// DOOR SABOTAGE BARRIERS
// ============================================================================
export const DOOR_BARRIERS: DoorBarrierDef[] = [
  { id: 'd_cafe_l', zoneId: 'CAFETERIA', rect: scRect(1080, 260, 20, 100), orientation: 'V' },
  { id: 'd_cafe_r', zoneId: 'CAFETERIA', rect: scRect(1580, 260, 20, 100), orientation: 'V' },
  { id: 'd_cafe_b', zoneId: 'CAFETERIA', rect: scRect(1290, 580, 100, 20), orientation: 'H' },
  { id: 'd_stor_t', zoneId: 'STORAGE', rect: scRect(1290, 1000, 100, 20), orientation: 'H' },
  { id: 'd_stor_l', zoneId: 'STORAGE', rect: scRect(1120, 1220, 20, 100), orientation: 'V' },
  { id: 'd_stor_r', zoneId: 'STORAGE', rect: scRect(1540, 1180, 20, 100), orientation: 'V' },
  { id: 'd_elec', zoneId: 'ELECTRICAL', rect: scRect(850, 1180, 100, 20), orientation: 'H' },
  { id: 'd_med', zoneId: 'MEDBAY', rect: scRect(850, 400, 100, 20), orientation: 'H' },
  { id: 'd_sec', zoneId: 'SECURITY', rect: scRect(480, 740, 20, 100), orientation: 'V' },
  { id: 'd_up_r', zoneId: 'UPPER_ENGINE', rect: scRect(640, 260, 20, 100), orientation: 'V' },
  { id: 'd_up_b', zoneId: 'UPPER_ENGINE', rect: scRect(340, 460, 100, 20), orientation: 'H' },
  { id: 'd_lo_t', zoneId: 'LOWER_ENGINE', rect: scRect(340, 1100, 100, 20), orientation: 'H' },
  { id: 'd_lo_r', zoneId: 'LOWER_ENGINE', rect: scRect(640, 1220, 20, 100), orientation: 'V' },
];

export const DOOR_ZONE_LABELS: Record<DoorZoneId, { name: string; x: number; y: number }> = {
  CAFETERIA: { name: 'Cafeteria Doors', ...scPt(1340, 360) },
  STORAGE: { name: 'Storage Doors', ...scPt(1340, 1230) },
  ELECTRICAL: { name: 'Electrical Door', ...scPt(900, 1050) },
  MEDBAY: { name: 'MedBay Door', ...scPt(900, 540) },
  SECURITY: { name: 'Security Door', ...scPt(600, 790) },
  UPPER_ENGINE: { name: 'Upper Engine Doors', ...scPt(490, 320) },
  LOWER_ENGINE: { name: 'Lower Engine Doors', ...scPt(490, 1260) },
};

// ============================================================================
// 20 INTERACTIVE CREWMATE TASKS ACROSS THE SKELD
// ============================================================================
export const SKELD_TASKS: TaskDef[] = [
  { id: 't_cafe_wire', type: 'FIX_WIRING', label: 'Fix Wiring', roomId: 'cafeteria', roomName: 'Cafeteria', ...scPt(1225, 175) },
  { id: 't_cafe_trash', type: 'EMPTY_GARBAGE', label: 'Empty Garbage', roomId: 'cafeteria', roomName: 'Cafeteria', ...scPt(1522, 235) },
  { id: 't_cafe_dl', type: 'DOWNLOAD_DATA', label: 'Download Data', roomId: 'cafeteria', roomName: 'Cafeteria', ...scPt(1420, 175) },
  { id: 't_admin_card', type: 'SWIPE_CARD', label: 'Swipe Card', roomId: 'admin', roomName: 'Admin', ...scPt(1720, 955) },
  { id: 't_admin_wire', type: 'FIX_WIRING', label: 'Fix Wiring', roomId: 'admin', roomName: 'Admin', ...scPt(1620, 795) },
  { id: 't_elec_wire', type: 'FIX_WIRING', label: 'Fix Wiring', roomId: 'electrical', roomName: 'Electrical', ...scPt(890, 915) },
  { id: 't_elec_cal', type: 'CALIBRATE_DISTRIBUTOR', label: 'Calibrate Distributor', roomId: 'electrical', roomName: 'Electrical', ...scPt(1005, 1080) },
  { id: 't_med_scan', type: 'SUBMIT_SCAN', label: 'Submit Scan', roomId: 'medbay', roomName: 'MedBay', ...scPt(950, 620) },
  { id: 't_react_simon', type: 'START_REACTOR', label: 'Start Reactor', roomId: 'reactor', roomName: 'Reactor', ...scPt(155, 625) },
  { id: 't_react_mani', type: 'UNLOCK_MANIFOLDS', label: 'Unlock Manifolds', roomId: 'reactor', roomName: 'Reactor', ...scPt(155, 955) },
  { id: 't_weap_ast', type: 'CLEAR_ASTEROIDS', label: 'Clear Asteroids', roomId: 'weapons', roomName: 'Weapons', ...scPt(1955, 365) },
  { id: 't_weap_dl', type: 'DOWNLOAD_DATA', label: 'Download Data', roomId: 'weapons', roomName: 'Weapons', ...scPt(1810, 215) },
  { id: 't_nav_steer', type: 'STABILIZE_STEERING', label: 'Stabilize Steering', roomId: 'navigation', roomName: 'Navigation', ...scPt(2355, 780) },
  { id: 't_nav_dl', type: 'DOWNLOAD_DATA', label: 'Download Data', roomId: 'navigation', roomName: 'Navigation', ...scPt(2345, 635) },
  { id: 't_shields_prime', type: 'PRIME_SHIELDS', label: 'Prime Shields', roomId: 'shields', roomName: 'Shields', ...scPt(1960, 1345) },
  { id: 't_o2_trash', type: 'EMPTY_GARBAGE', label: 'Empty Chute', roomId: 'o2', roomName: 'O2', ...scPt(1795, 650) },
  { id: 't_stor_fuel', type: 'FUEL_ENGINES', label: 'Fuel Engines', roomId: 'storage', roomName: 'Storage', ...scPt(1245, 1385) },
  { id: 't_up_fuel', type: 'FUEL_ENGINES', label: 'Refuel Upper Engine', roomId: 'upper_engine', roomName: 'Upper Engine', ...scPt(580, 390) },
  { id: 't_lo_fuel', type: 'FUEL_ENGINES', label: 'Refuel Lower Engine', roomId: 'lower_engine', roomName: 'Lower Engine', ...scPt(580, 1170) },
  { id: 't_comms_dl', type: 'DOWNLOAD_DATA', label: 'Download Data', roomId: 'comms', roomName: 'Communications', ...scPt(1640, 1465) },
];

// ============================================================================
// NAVIGATION WAYPOINT GRAPH FOR SMART BOT PATHFINDING
// ============================================================================
export const SKELD_WAYPOINTS: Waypoint[] = [
  { id: 'wp_cafe_c', ...scPt(1340, 465), roomId: 'cafeteria', neighbors: ['wp_cafe_l', 'wp_cafe_r', 'wp_cafe_t', 'wp_cent_mid'] },
  { id: 'wp_cafe_t', ...scPt(1340, 245), roomId: 'cafeteria', neighbors: ['wp_cafe_l', 'wp_cafe_r', 'wp_cafe_c'] },
  { id: 'wp_cafe_l', ...scPt(1140, 310), roomId: 'cafeteria', neighbors: ['wp_cafe_c', 'wp_cafe_t', 'wp_ul_hall'] },
  { id: 'wp_cafe_r', ...scPt(1540, 310), roomId: 'cafeteria', neighbors: ['wp_cafe_c', 'wp_cafe_t', 'wp_weap'] },
  { id: 'wp_ul_hall', ...scPt(900, 310), roomId: 'hall', neighbors: ['wp_cafe_l', 'wp_medbay', 'wp_upper'] },
  { id: 'wp_medbay', ...scPt(900, 530), roomId: 'medbay', neighbors: ['wp_ul_hall'] },
  { id: 'wp_upper', ...scPt(560, 310), roomId: 'upper_engine', neighbors: ['wp_ul_hall', 'wp_upper_b'] },
  { id: 'wp_upper_b', ...scPt(390, 410), roomId: 'upper_engine', neighbors: ['wp_upper', 'wp_west_mid'] },
  { id: 'wp_west_mid', ...scPt(390, 790), roomId: 'hall', neighbors: ['wp_upper_b', 'wp_reactor', 'wp_security', 'wp_lower_t'] },
  { id: 'wp_reactor', ...scPt(225, 790), roomId: 'reactor', neighbors: ['wp_west_mid', 'wp_react_t', 'wp_react_b'] },
  { id: 'wp_react_t', ...scPt(215, 650), roomId: 'reactor', neighbors: ['wp_reactor'] },
  { id: 'wp_react_b', ...scPt(215, 925), roomId: 'reactor', neighbors: ['wp_reactor'] },
  { id: 'wp_security', ...scPt(590, 790), roomId: 'security', neighbors: ['wp_west_mid'] },
  { id: 'wp_lower_t', ...scPt(390, 1170), roomId: 'lower_engine', neighbors: ['wp_west_mid', 'wp_lower'] },
  { id: 'wp_lower', ...scPt(560, 1270), roomId: 'lower_engine', neighbors: ['wp_lower_t', 'wp_ll_hall'] },
  { id: 'wp_ll_hall', ...scPt(900, 1270), roomId: 'hall', neighbors: ['wp_lower', 'wp_elec_s', 'wp_stor_l'] },
  { id: 'wp_elec_s', ...scPt(900, 1120), roomId: 'electrical', neighbors: ['wp_ll_hall', 'wp_elec_n'] },
  { id: 'wp_elec_n', ...scPt(965, 940), roomId: 'electrical', neighbors: ['wp_elec_s'] },
  { id: 'wp_cent_mid', ...scPt(1340, 880), roomId: 'hall', neighbors: ['wp_cafe_c', 'wp_admin', 'wp_stor_t'] },
  { id: 'wp_admin', ...scPt(1605, 880), roomId: 'admin', neighbors: ['wp_cent_mid', 'wp_admin_r'] },
  { id: 'wp_admin_r', ...scPt(1775, 880), roomId: 'admin', neighbors: ['wp_admin'] },
  { id: 'wp_stor_t', ...scPt(1340, 1080), roomId: 'storage', neighbors: ['wp_cent_mid', 'wp_stor_l', 'wp_stor_r'] },
  { id: 'wp_stor_l', ...scPt(1190, 1270), roomId: 'storage', neighbors: ['wp_ll_hall', 'wp_stor_t', 'wp_stor_r'] },
  { id: 'wp_stor_r', ...scPt(1470, 1230), roomId: 'storage', neighbors: ['wp_stor_t', 'wp_stor_l', 'wp_lr_hall'] },
  { id: 'wp_lr_hall', ...scPt(1690, 1230), roomId: 'hall', neighbors: ['wp_stor_r', 'wp_comms', 'wp_shields'] },
  { id: 'wp_comms', ...scPt(1690, 1420), roomId: 'comms', neighbors: ['wp_lr_hall'] },
  { id: 'wp_shields', ...scPt(1960, 1230), roomId: 'shields', neighbors: ['wp_lr_hall', 'wp_east_b'] },
  { id: 'wp_east_b', ...scPt(2050, 1140), roomId: 'shields', neighbors: ['wp_shields', 'wp_east_mid'] },
  { id: 'wp_east_mid', ...scPt(2050, 780), roomId: 'hall', neighbors: ['wp_east_b', 'wp_nav', 'wp_east_t'] },
  { id: 'wp_nav', ...scPt(2320, 780), roomId: 'navigation', neighbors: ['wp_east_mid'] },
  { id: 'wp_east_t', ...scPt(2050, 610), roomId: 'hall', neighbors: ['wp_east_mid', 'wp_o2', 'wp_weap_b'] },
  { id: 'wp_o2', ...scPt(1850, 610), roomId: 'o2', neighbors: ['wp_east_t'] },
  { id: 'wp_weap_b', ...scPt(2050, 410), roomId: 'weapons', neighbors: ['wp_east_t', 'wp_weap'] },
  { id: 'wp_weap', ...scPt(1840, 310), roomId: 'weapons', neighbors: ['wp_cafe_r', 'wp_weap_b'] },
];

// ============================================================================
// DETERMINISTIC COLLISION GRID (SHARED CLIENT + SERVER, POLYGON-ACCURATE!)
// ============================================================================
function buildGrid(
  walkableRects: Rect[],
  walkablePolys: [number, number][][],
  props: PropDef[]
): Uint8Array {
  // 0 = solid wall/void, 1 = walkable floor
  const grid = new Uint8Array(GRID_COLS * GRID_ROWS);
  for (const r of walkableRects) {
    const c0 = Math.max(0, Math.floor(r.x / GRID_CELL));
    const c1 = Math.min(GRID_COLS - 1, Math.floor((r.x + r.w - 1) / GRID_CELL));
    const r0 = Math.max(0, Math.floor(r.y / GRID_CELL));
    const r1 = Math.min(GRID_ROWS - 1, Math.floor((r.y + r.h - 1) / GRID_CELL));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        grid[row * GRID_COLS + col] = 1;
      }
    }
  }
  for (const poly of walkablePolys) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of poly) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const c0 = Math.max(0, Math.floor(minX / GRID_CELL));
    const c1 = Math.min(GRID_COLS - 1, Math.floor((maxX - 1) / GRID_CELL));
    const r0 = Math.max(0, Math.floor(minY / GRID_CELL));
    const r1 = Math.min(GRID_ROWS - 1, Math.floor((maxY - 1) / GRID_CELL));
    for (let row = r0; row <= r1; row++) {
      const cy = row * GRID_CELL + GRID_CELL * 0.5;
      for (let col = c0; col <= c1; col++) {
        const cx = col * GRID_CELL + GRID_CELL * 0.5;
        if (pointInPolygon(cx, cy, poly)) {
          grid[row * GRID_COLS + col] = 1;
        }
      }
    }
  }
  for (const p of props) {
    if (!p.solid) continue;
    const r = p.rect;
    const isRoundTable = p.kind === 'cafe_table' || p.kind === 'emergency_table';
    const cxCenter = r.x + r.w * 0.5;
    const cyCenter = r.y + r.h * 0.5;
    const tableRadius = r.w * 0.5;
    const c0 = Math.max(0, Math.floor(r.x / GRID_CELL));
    const c1 = Math.min(GRID_COLS - 1, Math.floor((r.x + r.w - 1) / GRID_CELL));
    const r0 = Math.max(0, Math.floor(r.y / GRID_CELL));
    const r1 = Math.min(GRID_ROWS - 1, Math.floor((r.y + r.h - 1) / GRID_CELL));
    for (let row = r0; row <= r1; row++) {
      const cy = row * GRID_CELL + GRID_CELL * 0.5;
      for (let col = c0; col <= c1; col++) {
        if (isRoundTable) {
          const cx = col * GRID_CELL + GRID_CELL * 0.5;
          if (Math.hypot(cx - cxCenter, cy - cyCenter) > tableRadius) continue;
        }
        grid[row * GRID_COLS + col] = 0;
      }
    }
  }
  return grid;
}

export const SKELD_GRID: Uint8Array = buildGrid(
  SKELD_CORRIDORS,
  SKELD_ROOMS.map((r) => r.polygon),
  SKELD_PROPS
);

export const LOBBY_GRID: Uint8Array = buildGrid([LOBBY_RECT], [], LOBBY_PROPS);

// Scratch/cached dynamic Skeld grid with active doors baked in O(1)
const dynamicSkeldGrid = new Uint8Array(SKELD_GRID.length);
let lastDoorMask = -1;

const DOOR_ZONE_BITS: Record<DoorZoneId, number> = {
  CAFETERIA: 1,
  STORAGE: 2,
  ELECTRICAL: 4,
  MEDBAY: 8,
  SECURITY: 16,
  UPPER_ENGINE: 32,
  LOWER_ENGINE: 64,
};

/** Returns a Skeld collision grid with currently closed doors baked in (recomputed only when door state changes) */
export function getEffectiveGrid(
  isLobby: boolean,
  doors?: Record<DoorZoneId, DoorState>,
  now?: number
): Uint8Array {
  if (isLobby) return LOBBY_GRID;
  if (!doors || !now) return SKELD_GRID;

  let mask = 0;
  for (const z in DOOR_ZONE_BITS) {
    const key = z as DoorZoneId;
    if (doors[key] && doors[key].closedUntil > now) {
      mask |= DOOR_ZONE_BITS[key];
    }
  }
  if (mask === 0) return SKELD_GRID;

  if (mask !== lastDoorMask) {
    lastDoorMask = mask;
    dynamicSkeldGrid.set(SKELD_GRID);
    for (const d of DOOR_BARRIERS) {
      if ((mask & DOOR_ZONE_BITS[d.zoneId]) === 0) continue;
      // Bake closed doors as 40px-thick (2 cells) solid bulkheads so nothing can squeeze or tunnel through!
      const c0 = Math.max(0, Math.floor((d.rect.x - (d.orientation === 'V' ? 10 : 0)) / GRID_CELL));
      const c1 = Math.min(GRID_COLS - 1, Math.floor((d.rect.x + d.rect.w - 1 + (d.orientation === 'V' ? 10 : 0)) / GRID_CELL));
      const r0 = Math.max(0, Math.floor((d.rect.y - (d.orientation === 'H' ? 10 : 0)) / GRID_CELL));
      const r1 = Math.min(GRID_ROWS - 1, Math.floor((d.rect.y + d.rect.h - 1 + (d.orientation === 'H' ? 10 : 0)) / GRID_CELL));
      for (let row = r0; row <= r1; row++) {
        for (let col = c0; col <= c1; col++) {
          dynamicSkeldGrid[row * GRID_COLS + col] = 0;
        }
      }
    }
  }
  return dynamicSkeldGrid;
}

export function getActiveDoorMask(doors?: Record<DoorZoneId, DoorState>, now?: number): number {
  if (!doors || !now) return 0;
  let mask = 0;
  for (const z in DOOR_ZONE_BITS) {
    const key = z as DoorZoneId;
    if (doors[key] && doors[key].closedUntil > now) {
      mask |= DOOR_ZONE_BITS[key];
    }
  }
  return mask;
}

/** Checks if a line segment intersects or touches any currently closed door barrier */
export function segmentHitsClosedDoor(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  doors?: Record<DoorZoneId, DoorState>,
  now?: number,
  pad = 0
): boolean {
  if (!doors || !now) return false;
  for (const d of DOOR_BARRIERS) {
    const ds = doors[d.zoneId];
    if (!ds || ds.closedUntil <= now) continue;
    const minX = d.rect.x - pad - (d.orientation === 'V' ? 6 : 0);
    const maxX = d.rect.x + d.rect.w + pad + (d.orientation === 'V' ? 6 : 0);
    const minY = d.rect.y - pad - (d.orientation === 'H' ? 6 : 0);
    const maxY = d.rect.y + d.rect.h + pad + (d.orientation === 'H' ? 6 : 0);

    // Liang-Barsky segment vs AABB intersection
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks: [number, number][] = [
      [-dx, x1 - minX],
      [dx, maxX - x1],
      [-dy, y1 - minY],
      [dy, maxY - y1],
    ];
    let hit = true;
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-6) {
        if (q < 0) {
          hit = false;
          break;
        }
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) {
            hit = false;
            break;
          }
          if (t > t0) t0 = t;
        } else {
          if (t < t0) {
            hit = false;
            break;
          }
          if (t < t1) t1 = t;
        }
      }
    }
    if (hit) return true;
  }
  return false;
}

/** Pushes an entity cleanly out of a newly closed door so nobody gets wedged inside the doorway */
export function pushOutOfClosedDoor(
  x: number,
  y: number,
  radius: number,
  zoneId: DoorZoneId
): { x: number; y: number } {
  let nx = x;
  let ny = y;
  for (const d of DOOR_BARRIERS) {
    if (d.zoneId !== zoneId) continue;
    const minX = d.rect.x - (d.orientation === 'V' ? 10 : 0);
    const maxX = d.rect.x + d.rect.w + (d.orientation === 'V' ? 10 : 0);
    const minY = d.rect.y - (d.orientation === 'H' ? 10 : 0);
    const maxY = d.rect.y + d.rect.h + (d.orientation === 'H' ? 10 : 0);

    if (nx + radius > minX && nx - radius < maxX && ny + radius > minY && ny - radius < maxY) {
      if (d.orientation === 'V') {
        const midX = (minX + maxX) * 0.5;
        nx = nx < midX ? minX - radius - 2 : maxX + radius + 2;
      } else {
        const midY = (minY + maxY) * 0.5;
        ny = ny < midY ? minY - radius - 2 : maxY + radius + 2;
      }
    }
  }
  return { x: nx, y: ny };
}

/**
 * Smooth sub-stepped circle-vs-grid collision resolution. Identical on client and server
 * for deterministic client-side prediction, zero jitter, and zero door/wall tunneling.
 */
export function resolveMovement(
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius: number,
  isLobby: boolean,
  isGhost: boolean,
  doors?: Record<DoorZoneId, DoorState>,
  now?: number
): { x: number; y: number } {
  if (isGhost) {
    const bounds = isLobby
      ? LOBBY_RECT
      : { x: 60, y: 120, w: MAP_WIDTH - 120, h: MAP_HEIGHT - 200 };
    return {
      x: Math.max(bounds.x, Math.min(bounds.x + bounds.w, x + dx)),
      y: Math.max(bounds.y, Math.min(bounds.y + bounds.h, y + dy)),
    };
  }

  const grid = getEffectiveGrid(isLobby, doors, now);
  const hasClosedDoors = !isLobby && getActiveDoorMask(doors, now) !== 0;
  const distTotal = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(distTotal / 6));
  const stepDx = dx / steps;
  const stepDy = dy / steps;
  const rSq = radius * radius;

  let curX = x;
  let curY = y;

  for (let s = 0; s < steps; s++) {
    let nx = curX + stepDx;
    let ny = curY + stepDy;

    for (let pass = 0; pass < 3; pass++) {
      const minC = Math.floor((nx - radius) / GRID_CELL);
      const maxC = Math.floor((nx + radius) / GRID_CELL);
      const minR = Math.floor((ny - radius) / GRID_CELL);
      const maxR = Math.floor((ny + radius) / GRID_CELL);

      for (let row = minR; row <= maxR; row++) {
        for (let col = minC; col <= maxC; col++) {
          if (col >= 0 && row >= 0 && col < GRID_COLS && row < GRID_ROWS && grid[row * GRID_COLS + col] === 1) {
            continue;
          }
          const rx = col * GRID_CELL;
          const ry = row * GRID_CELL;
          const closestX = Math.max(rx, Math.min(nx, rx + GRID_CELL));
          const closestY = Math.max(ry, Math.min(ny, ry + GRID_CELL));
          const distX = nx - closestX;
          const distY = ny - closestY;
          const distSq = distX * distX + distY * distY;
          if (distSq < rSq) {
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
              const overlap = radius - dist;
              nx += (distX / dist) * overlap;
              ny += (distY / dist) * overlap;
            } else {
              const pvx = curX - nx;
              const pvy = curY - ny;
              const pLen = Math.hypot(pvx, pvy) || 1;
              nx += (pvx / pLen) * radius;
              ny += (pvy / pLen) * radius;
            }
          }
        }
      }
    }

    // Hard guarantee: never allow a sub-step to jump across any closed door barrier
    if (hasClosedDoors && segmentHitsClosedDoor(curX, curY, nx, ny, doors, now, 0)) {
      break;
    }

    curX = nx;
    curY = ny;
  }

  return { x: curX, y: curY };
}

/** Fast O(1)-cell raycast for Line-of-Sight checks */
export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  isLobby: boolean,
  doors?: Record<DoorZoneId, DoorState>,
  now?: number
): boolean {
  if (!isLobby && segmentHitsClosedDoor(x1, y1, x2, y2, doors, now, 0)) {
    return false;
  }
  const grid = getEffectiveGrid(isLobby, doors, now);
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(dist / 8));
  const stepX = (x2 - x1) / steps;
  const stepY = (y2 - y1) / steps;
  for (let i = 1; i < steps; i++) {
    const col = ((x1 + stepX * i) / GRID_CELL) | 0;
    const row = ((y1 + stepY * i) / GRID_CELL) | 0;
    if (col < 0 || row < 0 || col >= GRID_COLS || row >= GRID_ROWS || grid[row * GRID_COLS + col] === 0) {
      return false;
    }
  }
  return true;
}

/** Ultra-fast raycast against pre-baked grid (zero allocations, sharp corner precision) */
export function castVisionRayFast(
  grid: Uint8Array,
  ox: number,
  oy: number,
  cos: number,
  sin: number,
  maxDist: number,
  out: { x: number; y: number }
): void {
  const step = 8;
  for (let d = step; d <= maxDist; d += step) {
    const col = ((ox + cos * d) / GRID_CELL) | 0;
    const row = ((oy + sin * d) / GRID_CELL) | 0;
    if (col < 0 || row < 0 || col >= GRID_COLS || row >= GRID_ROWS || grid[row * GRID_COLS + col] === 0) {
      let lo = d - step;
      let hi = d;
      for (let b = 0; b < 4; b++) {
        const mid = (lo + hi) * 0.5;
        const mc = ((ox + cos * mid) / GRID_CELL) | 0;
        const mr = ((oy + sin * mid) / GRID_CELL) | 0;
        if (mc < 0 || mr < 0 || mc >= GRID_COLS || mr >= GRID_ROWS || grid[mr * GRID_COLS + mc] === 0) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      out.x = ox + cos * hi;
      out.y = oy + sin * hi;
      return;
    }
  }
  out.x = ox + cos * maxDist;
  out.y = oy + sin * maxDist;
}

export function getRoomAt(x: number, y: number): RoomDef | null {
  for (const r of SKELD_ROOMS) {
    if (
      x >= r.rect.x &&
      x <= r.rect.x + r.rect.w &&
      y >= r.rect.y &&
      y <= r.rect.y + r.rect.h &&
      pointInPolygon(x, y, r.polygon)
    ) {
      return r;
    }
  }
  return null;
}

export function getRoomNameAt(x: number, y: number): string {
  return getRoomAt(x, y)?.name ?? 'Hallway';
}

/** Spawn ring around the Cafeteria Emergency Table */
export function getCafeteriaSpawn(index: number, total: number): { x: number; y: number } {
  const angle = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2;
  const rx = 148;
  const ry = 138;
  return {
    x: EMERGENCY_BUTTON_POS.x + Math.cos(angle) * rx,
    y: EMERGENCY_BUTTON_POS.y + Math.sin(angle) * ry,
  };
}

/** Shortest waypoint path via Dijkstra for reliable bot navigation (avoids closed doors when possible) */
export function findWaypointPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  doors?: Record<DoorZoneId, DoorState>,
  now?: number
): { x: number; y: number }[] {
  let startWp = SKELD_WAYPOINTS[0];
  let startBest = Infinity;
  let endWp = SKELD_WAYPOINTS[0];
  let endBest = Infinity;

  for (const wp of SKELD_WAYPOINTS) {
    const ds = Math.hypot(wp.x - startX, wp.y - startY);
    if (ds < startBest) {
      startBest = ds;
      startWp = wp;
    }
    const de = Math.hypot(wp.x - endX, wp.y - endY);
    if (de < endBest) {
      endBest = de;
      endWp = wp;
    }
  }

  if (startWp.id === endWp.id) {
    return [{ x: endX, y: endY }];
  }

  const wpMap = new Map<string, Waypoint>();
  for (const wp of SKELD_WAYPOINTS) wpMap.set(wp.id, wp);

  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const unvisited = new Set<string>(SKELD_WAYPOINTS.map((w) => w.id));
  dist.set(startWp.id, 0);

  while (unvisited.size > 0) {
    let currId: string | null = null;
    let bestD = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < bestD) {
        bestD = d;
        currId = id;
      }
    }
    if (!currId || bestD === Infinity) break;
    if (currId === endWp.id) break;
    unvisited.delete(currId);

    const curr = wpMap.get(currId)!;
    for (const nId of curr.neighbors) {
      if (!unvisited.has(nId)) continue;
      const nb = wpMap.get(nId);
      if (!nb) continue;
      // Heavily penalize edges crossing a currently closed door so bots reroute around locked doors if possible
      const blockedPenalty =
        doors && now && segmentHitsClosedDoor(curr.x, curr.y, nb.x, nb.y, doors, now, 2) ? 4500 : 0;
      const alt = bestD + Math.hypot(nb.x - curr.x, nb.y - curr.y) + blockedPenalty;
      if (alt < (dist.get(nId) ?? Infinity)) {
        dist.set(nId, alt);
        prev.set(nId, currId);
      }
    }
  }

  const path: { x: number; y: number }[] = [];
  let trace: string | undefined = endWp.id;
  while (trace) {
    const w = wpMap.get(trace);
    if (w) path.unshift({ x: w.x, y: w.y });
    if (trace === startWp.id) break;
    trace = prev.get(trace);
  }
  path.push({ x: endX, y: endY });
  return path;
}
