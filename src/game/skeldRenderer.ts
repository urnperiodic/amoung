import {
  ADMIN_MAP_CONSOLE,
  castVisionRayFast,
  DOOR_BARRIERS,
  EMERGENCY_BUTTON_POS,
  getActiveDoorMask,
  getEffectiveGrid,
  GRID_CELL,
  GRID_COLS,
  GRID_ROWS,
  hasLineOfSight,
  LOBBY_GRID,
  LOBBY_LAPTOP,
  LOBBY_PROPS,
  LOBBY_RECT,
  MAP_HEIGHT,
  MAP_WIDTH,
  type PropDef,
  SABOTAGE_CONSOLES,
  SECURITY_CAMERAS,
  SECURITY_CAMS_CONSOLE,
  SKELD_CORRIDORS,
  SKELD_GRID,
  SKELD_HULL_POLYGON,
  SKELD_PROPS,
  SKELD_ROOMS,
  SKELD_SCALE,
  SKELD_VENTS,
} from '../shared/mapData';
import { CREW_COLORS } from '../shared/constants';
import type {
  ActiveSabotage,
  DeadBody,
  DoorState,
  DoorZoneId,
  PlayerState,
  ShapeshiftEvidence,
  WorldKillFxPayload,
} from '../shared/types';
import {
  drawCrewmate,
  drawDeadBody,
  drawShapeshiftEgg,
  drawShapeshiftEvidence,
} from './spriteRenderer';

export interface RenderPlayer extends PlayerState {
  renderX: number;
  renderY: number;
  walkPhase: number;
}

export interface WorldRenderInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  nowMs: number;
  dt: number;
  isLobby: boolean;
  localPlayer: RenderPlayer | null;
  players: RenderPlayer[];
  bodies: DeadBody[];
  shapeshiftEvidence?: ShapeshiftEvidence[];
  sabotage: ActiveSabotage | null;
  doors: Record<DoorZoneId, DoorState>;
  camerasInUse: boolean;
  viewingCameraIndex: number | null;
  visionRadius: number;
  highlightedTaskId: string | null;
  highlightedSabotageId: string | null;
  highlightedSpecial: 'EMERGENCY' | 'ADMIN' | 'CAMERAS' | 'LAPTOP' | null;
}

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  speed: number;
  tint: string;
}

interface DustPuff {
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
}

interface ActiveKillFx extends WorldKillFxPayload {
  startedAt: number;
  durationMs: number;
}

function tracePolygon(ctx: CanvasRenderingContext2D, poly: [number, number][], offsetY = 0) {
  ctx.beginPath();
  for (let i = 0; i < poly.length; i++) {
    const [px, py] = poly[i];
    if (i === 0) ctx.moveTo(px, py + offsetY);
    else ctx.lineTo(px, py + offsetY);
  }
  ctx.closePath();
}

const VISION_RAYS = 144;
const SHADOW_SCALE = 0.5; // Half-resolution offscreen shadow buffer = 4x faster compositing + crisp wall edges

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawHazardStripe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  stripeWidth = 10
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#EAB308';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#1E293B';
  const span = w + h;
  for (let d = -h; d < span; d += stripeWidth * 2) {
    ctx.beginPath();
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d + stripeWidth, y);
    ctx.lineTo(x + d + stripeWidth - h, y + h);
    ctx.lineTo(x + d - h, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

export class SkeldRenderer {
  private stars: Star[] = [];
  private dust: DustPuff[] = [];
  private dustTimer = 0;
  private activeKillFx: ActiveKillFx[] = [];
  private shakeTimer = 0;
  private shakeIntensity = 0;

  private skeldFloorCache: HTMLCanvasElement | null = null;
  private lobbyFloorCache: HTMLCanvasElement | null = null;

  private shadowCanvas: HTMLCanvasElement | null = null;
  private shadowCtx: CanvasRenderingContext2D | null = null;

  // Precomputed unit circle table for zero Math.cos/Math.sin per frame
  private readonly rayCos = new Float32Array(VISION_RAYS);
  private readonly raySin = new Float32Array(VISION_RAYS);
  private readonly rayOut = { x: 0, y: 0 };

  // Cached shadow state so stationary frames skip raycasting completely
  private lastShadowPx = -9999;
  private lastShadowPy = -9999;
  private lastShadowCamX = -9999;
  private lastShadowCamY = -9999;
  private lastShadowVis = -1;
  private lastShadowDoorMask = -1;
  private lastShadowLightsOut = false;
  private lastShadowW = 0;
  private lastShadowH = 0;

  // Smooth camera tracking
  private camX = EMERGENCY_BUTTON_POS.x;
  private camY = EMERGENCY_BUTTON_POS.y;
  private camInitialized = false;

  public triggerKillFx(fx: WorldKillFxPayload, triggerShake = false) {
    this.activeKillFx.push({
      ...fx,
      startedAt: Date.now(),
      durationMs: 820,
    });
    if (triggerShake) {
      this.shakeTimer = 0.28;
      this.shakeIntensity = 9;
    }
  }

  constructor() {
    const tints = ['226, 232, 240', '186, 230, 253', '254, 243, 199', '199, 210, 254'];
    for (let i = 0; i < 150; i++) {
      const tier = i % 3;
      this.stars.push({
        x: Math.random() * 2200,
        y: Math.random() * 1400,
        r: tier === 0 ? 1.0 : tier === 1 ? 1.6 : 2.3,
        alpha: tier === 0 ? 0.25 + Math.random() * 0.3 : 0.5 + Math.random() * 0.45,
        speed: tier === 0 ? 4 : tier === 1 ? 10 : 20,
        tint: tints[i % tints.length],
      });
    }
    for (let i = 0; i < VISION_RAYS; i++) {
      const a = (i / VISION_RAYS) * Math.PI * 2;
      this.rayCos[i] = Math.cos(a);
      this.raySin[i] = Math.sin(a);
    }
  }

  private ensureMapCaches() {
    if (!this.skeldFloorCache && typeof document !== 'undefined') {
      this.skeldFloorCache = this.bakeStaticMap(false);
    }
    if (!this.lobbyFloorCache && typeof document !== 'undefined') {
      this.lobbyFloorCache = this.bakeStaticMap(true);
    }
  }

  // ============================================================================
  // AUTHENTIC 1-TO-1 SKELD & DROPSHIP VECTOR ART (PRE-BAKED ONCE -> 120FPS!)
  // ============================================================================
  private bakeStaticMap(isLobby: boolean): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = MAP_WIDTH;
    canvas.height = MAP_HEIGHT;
    const ctx = canvas.getContext('2d')!;

    // 1. Sleek Continuous Spaceship Exterior Hull Silhouette (True 1-to-1 Skeld!)
    if (isLobby) {
      ctx.save();
      drawRoundedRect(ctx, LOBBY_RECT.x - 42, LOBBY_RECT.y - 42, LOBBY_RECT.w + 84, LOBBY_RECT.h + 84, 48);
      ctx.fillStyle = '#384247';
      ctx.fill();
      ctx.strokeStyle = '#0D1218';
      ctx.lineWidth = 7;
      ctx.stroke();

      drawRoundedRect(ctx, LOBBY_RECT.x - 24, LOBBY_RECT.y - 24, LOBBY_RECT.w + 48, LOBBY_RECT.h + 48, 32);
      ctx.fillStyle = '#2B3338';
      ctx.fill();
      ctx.restore();

      this.drawThrusterNozzle(ctx, LOBBY_RECT.x - 84, LOBBY_RECT.y + 115, 48, 72);
      this.drawThrusterNozzle(ctx, LOBBY_RECT.x - 84, LOBBY_RECT.y + LOBBY_RECT.h - 187, 48, 72);
    } else {
      // Iconic Skeld oval-chamfered armored spaceship hull matching reference 1-to-1
      ctx.save();
      tracePolygon(ctx, SKELD_HULL_POLYGON);
      const hullGrad = ctx.createLinearGradient(0, 74 * SKELD_SCALE, 0, 1585 * SKELD_SCALE);
      hullGrad.addColorStop(0, '#444E54');
      hullGrad.addColorStop(0.5, '#3B444A');
      hullGrad.addColorStop(1, '#31393E');
      ctx.fillStyle = hullGrad;
      ctx.fill();
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 12;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // Exterior hull armor seams, mechanical bay, thrusters & dual laser cannons scaled razor-sharp in vector space
      ctx.save();
      ctx.scale(SKELD_SCALE, SKELD_SCALE);

      // Subtle hull rim highlight & armor seam lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(660, 82);
      ctx.lineTo(1840, 82);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(13, 18, 23, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(640, 78);
      ctx.lineTo(640, 180);
      ctx.moveTo(1700, 78);
      ctx.lineTo(1700, 180);
      ctx.moveTo(1140, 1440);
      ctx.lineTo(1140, 1580);
      ctx.moveTo(1540, 1440);
      ctx.lineTo(1540, 1580);
      ctx.stroke();

      // Iconic Bottom-Right Skeld Hull Exterior Mechanical Bay (matching official map!)
      // 1) Square yellow-black garbage airlock hatch below Storage
      ctx.fillStyle = '#252C31';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 3;
      ctx.fillRect(1425, 1495, 72, 68);
      ctx.strokeRect(1425, 1495, 72, 68);
      drawHazardStripe(ctx, 1435, 1505, 52, 48, 8);
      ctx.fillStyle = '#4B5560';
      ctx.fillRect(1445, 1515, 32, 28);
      ctx.strokeRect(1445, 1515, 32, 28);

      // 2) External radiator gauges & twin circular intake valves below Comms
      ctx.fillStyle = '#252D33';
      ctx.fillRect(1560, 1522, 180, 50);
      ctx.strokeRect(1560, 1522, 180, 50);
      for (const gx of [1625, 1685]) {
        ctx.fillStyle = '#D6D0BD';
        ctx.beginPath();
        ctx.arc(gx, 1548, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#2D353C';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gx - 12, 1548);
        ctx.lineTo(gx + 12, 1548);
        ctx.moveTo(gx, 1536);
        ctx.lineTo(gx, 1560);
        ctx.stroke();
        ctx.strokeStyle = '#0D1217';
      }

      // 3) Glowing cream Shields external emitter louvers on bottom-right angled hull
      ctx.save();
      ctx.translate(2065, 1455);
      ctx.rotate(-0.48);
      ctx.fillStyle = '#1E2A33';
      drawRoundedRect(ctx, -65, -26, 130, 52, 8);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#FFF7D6';
        drawRoundedRect(ctx, -50 + i * 36, -16, 26, 14, 4);
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, -50 + i * 36, 4, 26, 14, 4);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 3 Iconic Rear Ion Thruster Pods (Upper Engine, Reactor, Lower Engine)
      this.drawThrusterNozzle(ctx, 185, 240, 110, 150);
      this.drawThrusterNozzle(ctx, 0, 680, 56, 220);
      this.drawThrusterNozzle(ctx, 185, 1170, 110, 150);

      // Dual Red Weapons Laser Cannons protruding from starboard hull!
      for (const cy of [358, 386]) {
        ctx.fillStyle = '#333C42';
        ctx.strokeStyle = '#0D1217';
        ctx.lineWidth = 3;
        ctx.fillRect(2168, cy - 8, 24, 16);
        ctx.strokeRect(2168, cy - 8, 24, 16);

        ctx.fillStyle = '#B83248';
        ctx.fillRect(2192, cy - 5, 48, 10);
        ctx.strokeRect(2192, cy - 5, 48, 10);
        ctx.fillStyle = '#E05A70';
        ctx.fillRect(2194, cy - 3, 42, 3);
      }
      ctx.restore();
    }

    // 2. Smooth Vector 3D Bulkhead Walls & Outer Cartoon Ink Outlines (ZERO jagged grid squares!)
    if (isLobby) {
      // Dropship crisp 3D north wall bevel + cartoon outline
      ctx.save();
      ctx.fillStyle = '#4B5763';
      ctx.strokeStyle = '#0D1218';
      ctx.lineWidth = 6;
      ctx.fillRect(LOBBY_RECT.x - 4, LOBBY_RECT.y - 24, LOBBY_RECT.w + 8, LOBBY_RECT.h + 28);
      ctx.strokeRect(LOBBY_RECT.x - 4, LOBBY_RECT.y - 24, LOBBY_RECT.w + 8, LOBBY_RECT.h + 28);
      ctx.fillStyle = '#6B7885';
      ctx.fillRect(LOBBY_RECT.x, LOBBY_RECT.y - 22, LOBBY_RECT.w, 5);
      ctx.restore();

      this.bakeLobbyInterior(ctx);

      ctx.strokeStyle = '#0D1218';
      ctx.lineWidth = 4;
      ctx.strokeRect(LOBBY_RECT.x, LOBBY_RECT.y, LOBBY_RECT.w, LOBBY_RECT.h);
    } else {
      // Pass 2a: Outer thick dark bulkhead wall rim & cartoon ink around ALL rooms + corridors
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      // Outer dark bulkhead border
      ctx.strokeStyle = '#0D1218';
      ctx.lineWidth = 36;
      for (const c of SKELD_CORRIDORS) {
        ctx.strokeRect(c.x, c.y, c.w, c.h);
      }
      for (const room of SKELD_ROOMS) {
        tracePolygon(ctx, room.polygon);
        ctx.stroke();
      }

      // Mid wall bevel cap
      ctx.strokeStyle = '#2A333A';
      ctx.lineWidth = 26;
      for (const c of SKELD_CORRIDORS) {
        ctx.strokeRect(c.x, c.y, c.w, c.h);
      }
      for (const room of SKELD_ROOMS) {
        tracePolygon(ctx, room.polygon);
        ctx.stroke();
      }

      // Raised 3D North-Facing Bulkhead Wall Panels (shifted -22px up for authentic 2.5D Among Us depth!)
      ctx.fillStyle = '#4B5762';
      ctx.strokeStyle = '#0D1218';
      ctx.lineWidth = 5;
      for (const c of SKELD_CORRIDORS) {
        ctx.fillRect(c.x, c.y - 22, c.w, c.h);
        ctx.strokeRect(c.x, c.y - 22, c.w, c.h);
      }
      for (const room of SKELD_ROOMS) {
        tracePolygon(ctx, room.polygon, -22);
        ctx.fill();
        ctx.stroke();
      }

      // Subtle lighter top-edge wall trim on north faces
      ctx.strokeStyle = '#6A7784';
      ctx.lineWidth = 3.5;
      for (const room of SKELD_ROOMS) {
        tracePolygon(ctx, room.polygon, -19);
        ctx.stroke();
      }
      ctx.restore();

      // Pass 2b: Crisp Floor Interior (clipped cleanly to exact polygons -> seamlessly cuts open every doorway!)
      this.bakeSkeldFloors(ctx);
    }

    // 3. Room-specific Architectural Landmarks & Wall Decorations (scaled seamlessly with SKELD_SCALE)
    if (!isLobby) {
      ctx.save();
      ctx.scale(SKELD_SCALE, SKELD_SCALE);
      this.bakeSkeldRoomDecor(ctx);
      ctx.restore();
    }

    // 4. Solid & Interactive Props (Baked once with bold cartoon outlines)
    const props = isLobby ? LOBBY_PROPS : SKELD_PROPS;
    for (const p of props) {
      this.drawProp(ctx, p);
    }

    return canvas;
  }

  private drawThrusterNozzle(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    ctx.save();
    ctx.fillStyle = '#6B727A';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w, y + 10);
    ctx.lineTo(x + 14, y);
    ctx.lineTo(x, y + 16);
    ctx.lineTo(x, y + h - 16);
    ctx.lineTo(x + 14, y + h);
    ctx.lineTo(x + w, y + h - 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ribbed armored thruster plating
    ctx.fillStyle = '#535B63';
    ctx.fillRect(x + 14, y + 16, w - 22, h - 32);
    ctx.strokeStyle = '#252B31';
    ctx.lineWidth = 2.5;
    for (let ry = y + 26; ry < y + h - 22; ry += 22) {
      ctx.beginPath();
      ctx.moveTo(x + 12, ry);
      ctx.lineTo(x + w - 8, ry);
      ctx.stroke();
    }
    // Bright cyan exhaust lip
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(x + 2, y + 22, 8, h - 44);
    ctx.restore();
  }

  private bakeLobbyInterior(ctx: CanvasRenderingContext2D) {
    const r = LOBBY_RECT;
    // Brushed titanium deck
    ctx.fillStyle = '#58667A';
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // Alternating hull plates
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    for (let x = r.x; x < r.x + r.w; x += 80) {
      for (let y = r.y; y < r.y + r.h; y += 80) {
        if (((x + y) / 80) % 2 === 0) {
          ctx.fillRect(x, y, Math.min(80, r.x + r.w - x), Math.min(80, r.y + r.h - y));
        }
      }
    }

    // Tile seams & rivets
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.lineWidth = 1.5;
    for (let x = r.x; x <= r.x + r.w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, r.y);
      ctx.lineTo(x, r.y + r.h);
      ctx.stroke();
    }
    for (let y = r.y; y <= r.y + r.h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(r.x, y);
      ctx.lineTo(r.x + r.w, y);
      ctx.stroke();
    }

    // Central recessed boarding deck
    ctx.fillStyle = '#3E4B5E';
    drawRoundedRect(ctx, r.x + 140, r.y + 110, r.w - 280, r.h - 220, 12);
    ctx.fill();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Subtle overhead warm pool light
    const light = ctx.createRadialGradient(
      r.x + r.w / 2,
      r.y + r.h / 2,
      30,
      r.x + r.w / 2,
      r.y + r.h / 2,
      300
    );
    light.addColorStop(0, 'rgba(186, 230, 253, 0.14)');
    light.addColorStop(1, 'rgba(15, 23, 42, 0.18)');
    ctx.fillStyle = light;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // Dropship jump-seat benches on left and right sides
    for (let i = 0; i < 4; i++) {
      const sy = r.y + 125 + i * 58;
      // Left bench seat
      ctx.fillStyle = '#2B3749';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, r.x + 12, sy, 40, 44, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.fillRect(r.x + 18, sy + 6, 26, 32);

      // Right bench seat
      ctx.fillStyle = '#2B3749';
      drawRoundedRect(ctx, r.x + r.w - 52, sy, 40, 44, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.fillRect(r.x + r.w - 44, sy + 6, 26, 32);
    }

    // Rear cargo boarding ramp hazard stripe
    drawHazardStripe(ctx, r.x + r.w / 2 - 110, r.y + r.h - 24, 220, 16, 12);

    // Subtle deck stencil
    ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.font = '800 20px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DROPSHIP · READY ROOM', r.x + r.w / 2, r.y + 44);
  }

  private bakeSkeldFloors(ctx: CanvasRenderingContext2D) {
    // 1. Light Steel-Blue Plated Corridors matching official Skeld (slightly extended by 2px into junctions for seamless doorway joins)
    for (const c of SKELD_CORRIDORS) {
      ctx.save();
      ctx.fillStyle = '#97ABB8';
      ctx.fillRect(c.x - 1, c.y - 1, c.w + 2, c.h + 2);

      // Darker steel border rails along hallway walls
      ctx.fillStyle = '#6D808E';
      if (c.w > c.h) {
        ctx.fillRect(c.x, c.y, c.w, 12);
        ctx.fillRect(c.x, c.y + c.h - 12, c.w, 12);
      } else {
        ctx.fillRect(c.x, c.y, 12, c.h);
        ctx.fillRect(c.x + c.w - 12, c.y, 12, c.h);
      }

      // Crisp panel seams & metal rivets
      ctx.strokeStyle = 'rgba(22, 32, 46, 0.3)';
      ctx.lineWidth = 1.6;
      for (let gx = c.x; gx <= c.x + c.w; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, c.y);
        ctx.lineTo(gx, c.y + c.h);
        ctx.stroke();
      }
      for (let gy = c.y; gy <= c.y + c.h; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(c.x, gy);
        ctx.lineTo(c.x + c.w, gy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. 14 Iconic Rooms clipped strictly to their 1-to-1 Chamfered / Octagonal Polygons!
    for (const room of SKELD_ROOMS) {
      const { x, y, w, h } = room.rect;
      ctx.save();
      tracePolygon(ctx, room.polygon);
      ctx.clip();

      ctx.fillStyle = room.floorColor;
      ctx.fillRect(x, y, w, h);

      if (room.tileStyle === 'cafe') {
        // Warm Cream-Beige Checkered Cafeteria Tiles
        ctx.fillStyle = room.floorAccent;
        for (let tx = x; tx < x + w; tx += 40) {
          for (let ty = y; ty < y + h; ty += 40) {
            if (((tx + ty) / 40) % 2 === 0) {
              ctx.fillRect(tx, ty, 40, 40);
            }
          }
        }
      } else if (room.tileStyle === 'grid') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.lineWidth = 1.5;
        for (let tx = x; tx <= x + w; tx += 40) {
          ctx.beginPath();
          ctx.moveTo(tx, y);
          ctx.lineTo(tx, y + h);
          ctx.stroke();
        }
        for (let ty = y; ty <= y + h; ty += 40) {
          ctx.beginPath();
          ctx.moveTo(x, ty);
          ctx.lineTo(x + w, ty);
          ctx.stroke();
        }
      } else if (room.tileStyle === 'clinical') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.lineWidth = 1.5;
        for (let tx = x; tx <= x + w; tx += 40) {
          ctx.beginPath();
          ctx.moveTo(tx, y);
          ctx.lineTo(tx, y + h);
          ctx.stroke();
        }
        for (let ty = y; ty <= y + h; ty += 40) {
          ctx.beginPath();
          ctx.moveTo(x, ty);
          ctx.lineTo(x + w, ty);
          ctx.stroke();
        }
        // MedBay iconic central steel corridor floor strip
        if (room.id === 'medbay') {
          const sx = Math.round(850 * SKELD_SCALE);
          const sy = Math.round(420 * SKELD_SCALE);
          const sw = Math.round(100 * SKELD_SCALE);
          const sh = Math.round(280 * SKELD_SCALE);
          ctx.fillStyle = '#97ABB8';
          ctx.fillRect(sx, sy, sw, sh);
          ctx.strokeStyle = '#6E818F';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx, sy + sh);
          ctx.moveTo(sx + sw, sy);
          ctx.lineTo(sx + sw, sy + sh);
          ctx.stroke();
        }
      } else if (room.tileStyle === 'metal') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.2)';
        ctx.lineWidth = 1.5;
        for (let tx = x; tx <= x + w; tx += 56) {
          ctx.beginPath();
          ctx.moveTo(tx, y);
          ctx.lineTo(tx, y + h);
          ctx.stroke();
        }
        for (let ty = y; ty <= y + h; ty += 56) {
          ctx.beginPath();
          ctx.moveTo(x, ty);
          ctx.lineTo(x + w, ty);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
        ctx.lineWidth = 1.5;
        for (let tx = x; tx <= x + w; tx += 52) {
          ctx.beginPath();
          ctx.moveTo(tx, y);
          ctx.lineTo(tx, y + h);
          ctx.stroke();
        }
        for (let ty = y; ty <= y + h; ty += 52) {
          ctx.beginPath();
          ctx.moveTo(x, ty);
          ctx.lineTo(x + w, ty);
          ctx.stroke();
        }
      }

      // Soft perimeter inner shadow & overhead room lighting
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rad = Math.max(w, h) * 0.78;
      const lightGrad = ctx.createRadialGradient(cx, cy, 32, cx, cy, rad);
      lightGrad.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
      lightGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
      lightGrad.addColorStop(1, 'rgba(10, 14, 22, 0.16)');
      ctx.fillStyle = lightGrad;
      ctx.fillRect(x, y, w, h);

      // Subtle floor room label stencil
      const isLightFloor = room.id === 'cafeteria' || room.id === 'medbay' || room.id === 'shields';
      ctx.fillStyle = isLightFloor ? 'rgba(30, 41, 59, 0.24)' : 'rgba(248, 250, 252, 0.28)';
      ctx.font = '800 20px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(room.name.toUpperCase(), room.labelPos.x, room.labelPos.y);

      ctx.restore();
    }

    // Storage bottom-right garbage chute hazard stripe
    drawHazardStripe(
      ctx,
      Math.round(1410 * SKELD_SCALE),
      Math.round(1418 * SKELD_SCALE),
      Math.round(92 * SKELD_SCALE),
      Math.round(16 * SKELD_SCALE),
      12
    );
  }

  private bakeSkeldRoomDecor(ctx: CanvasRenderingContext2D) {
    ctx.save();

    // --- CAFETERIA: Octagonal Top Space Observation Windows & Red/Blue Deck Trim ---
    ctx.fillStyle = '#B84B5C';
    ctx.fillRect(1180, 140, 320, 7);
    ctx.fillStyle = '#4B7FA8';
    ctx.fillRect(1180, 147, 320, 4);

    // Panoramic cafeteria windows set cleanly into the octagonal north wall
    for (let i = 0; i < 4; i++) {
      const wx = 1192 + i * 76;
      ctx.fillStyle = '#4E7D96';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, wx, 124, 64, 15, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.fillRect(wx + 5, 127, 22, 4);
    }

    // Cafeteria top-right angled trash chute panel
    ctx.save();
    ctx.translate(1538, 178);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-24, -10, 48, 18);
    ctx.strokeRect(-24, -10, 48, 18);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(-15, -5, 30, 8);
    ctx.restore();

    // --- UPPER & LOWER ENGINE: Orange Deck Safety Rails & Wall Consoles ---
    for (const ey of [180, 1120]) {
      ctx.strokeStyle = '#C26D3A';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(390, ey + 235);
      ctx.lineTo(628, ey + 235);
      ctx.stroke();

      // Side fuel pipes
      ctx.strokeStyle = '#525B64';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(356, ey + 130);
      ctx.lineTo(420, ey + 130);
      ctx.moveTo(540, ey + 130);
      ctx.lineTo(624, ey + 130);
      ctx.stroke();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Wall gauge panel
      ctx.fillStyle = '#2B3540';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2;
      ctx.fillRect(420, ey - 10, 56, 18);
      ctx.strokeRect(420, ey - 10, 56, 18);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(426, ey - 5, 24, 8);
    }

    // --- REACTOR: Lavender Trim, Hazard Stripes & Biometric Hand-Scanner Pads ---
    drawHazardStripe(ctx, 96, 708, 76, 10, 8);
    drawHazardStripe(ctx, 96, 862, 76, 10, 8);
    for (const py of [606, 922]) {
      ctx.fillStyle = '#37314A';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, 198, py, 36, 46, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      drawRoundedRect(ctx, 204, py + 6, 24, 34, 4);
      ctx.fill();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(216, py + 23, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- SECURITY: Triple Green CCTV Monitors & Operator Chair ---
    ctx.fillStyle = '#2E3940';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 568, 632, 118, 34, 5);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const mx = 577 + i * 36;
      ctx.fillStyle = '#064E3B';
      ctx.fillRect(mx, 638, 30, 20);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(mx, 638, 30, 20);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(mx + 23, 641, 3, 3);
    }
    // Security chair
    ctx.fillStyle = '#7C5D46';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(625, 692, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- MEDBAY: Clinical Specimen Analyzer Counter (bottom-right wall) ---
    ctx.fillStyle = '#3B4854';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, 1004, 590, 28, 80, 5);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#38BDF8' : '#34D399';
      ctx.fillRect(1012, 600 + i * 16, 12, 10);
    }

    // --- ELECTRICAL: Iconic Tangled Red/Yellow/Blue Floor Cables & North Breaker Bank ---
    ctx.save();
    const cables: { color: string; pts: [number, number][] }[] = [
      {
        color: '#C83E3B',
        pts: [
          [795, 892],
          [820, 945],
          [855, 975],
          [945, 1020],
          [995, 1095],
        ],
      },
      {
        color: '#D9A72A',
        pts: [
          [860, 892],
          [835, 990],
          [795, 1085],
          [875, 1140],
          [960, 1125],
        ],
      },
      {
        color: '#2E6DA4',
        pts: [
          [935, 892],
          [975, 955],
          [950, 1055],
          [895, 1100],
          [825, 1150],
        ],
      },
      {
        color: '#23282D',
        pts: [
          [1005, 892],
          [985, 995],
          [1015, 1075],
          [940, 1155],
        ],
      },
    ];
    for (const cable of cables) {
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      cable.pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();
      ctx.strokeStyle = cable.color;
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    ctx.restore();

    for (let i = 0; i < 4; i++) {
      const bx = 778 + i * 62;
      ctx.fillStyle = '#333C44';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      ctx.fillRect(bx, 868, 50, 22);
      ctx.strokeRect(bx, 868, 50, 22);
      ctx.fillStyle = i === 0 ? '#EF4444' : i === 1 ? '#FACC15' : i === 2 ? '#38BDF8' : '#22C55E';
      ctx.fillRect(bx + 6, 875, 12, 7);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(bx + 24, 874, 20, 9);
    }

    // --- ADMIN: 3 Iconic Red Swivel Chairs & Top Monitors ---
    for (let i = 0; i < 3; i++) {
      const ax = 1618 + i * 64;
      // Monitor on north wall
      ctx.fillStyle = '#2B3540';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      ctx.fillRect(ax - 22, 748, 44, 20);
      ctx.strokeRect(ax - 22, 748, 44, 20);
      ctx.fillStyle = '#34D399';
      ctx.fillRect(ax - 16, 753, 32, 10);

      // Red office chair
      ctx.fillStyle = '#B83344';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, ax - 14, 782, 28, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D94A5C';
      ctx.fillRect(ax - 10, 785, 20, 7);
    }

    // --- STORAGE: Blue Fuel Barrels (top-left chamfer) & Red Jerrycans ---
    for (const [bx, by] of [
      [1236, 1054],
      [1266, 1044],
      [1202, 1086],
    ]) {
      ctx.fillStyle = '#4B789C';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6FA2C8';
      ctx.beginPath();
      ctx.arc(bx - 3, by - 3, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Red fuel cans (bottom-left of Storage)
    for (const [fx, fy] of [
      [1205, 1352],
      [1238, 1368],
    ]) {
      ctx.fillStyle = '#C83232';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, fx, fy, 24, 30, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(fx + 5, fy + 10, 14, 8);
    }

    // --- WEAPONS: Maroon Curved Side Consoles & Diagonal Starboard Space Viewport ---
    ctx.fillStyle = '#7E3548';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 1748, 192, 42, 102, 10);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 2042, 326, 48, 118, 10);
    ctx.fill();
    ctx.stroke();

    // Diagonal panoramic space viewport window aligned along [1970,180] -> [2100,310]!
    ctx.save();
    ctx.translate(2035, 245);
    ctx.rotate(Math.PI / 4);
    drawRoundedRect(ctx, -76, -12, 152, 22, 6);
    ctx.fillStyle = '#07101E';
    ctx.fill();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    for (const sx of [-58, -28, 4, 34, 58]) {
      ctx.fillRect(sx, -2 + (sx % 5), 2.5, 2.5);
    }
    ctx.restore();

    // --- O2: Glass Tree Biodome Planter & 3 Green Filtration Consoles ---
    ctx.fillStyle = '#24333C';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, 1816, 520, 110, 42, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#634738';
    ctx.fillRect(1824, 535, 94, 19);
    ctx.fillStyle = '#1E824C';
    ctx.beginPath();
    ctx.arc(1848, 534, 14, 0, Math.PI * 2);
    ctx.arc(1872, 530, 17, 0, Math.PI * 2);
    ctx.arc(1896, 535, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#34B368';
    ctx.beginPath();
    ctx.arc(1845, 530, 8.5, 0, Math.PI * 2);
    ctx.arc(1870, 526, 10.5, 0, Math.PI * 2);
    ctx.arc(1893, 531, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.2)';
    drawRoundedRect(ctx, 1818, 522, 106, 38, 6);
    ctx.fill();

    // 3 O2 lower floor filtration units
    for (let i = 0; i < 3; i++) {
      const ox = 1764 + i * 58;
      ctx.fillStyle = '#536A63';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, ox, 666, 44, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#34D399';
      ctx.fillRect(ox + 8, 673, 14, 8);
    }

    // --- NAVIGATION: Angled Panoramic Cockpit Nose Windows ---
    ctx.save();
    drawRoundedRect(ctx, 2486, 695, 22, 170, 8);
    ctx.fillStyle = '#07101E';
    ctx.fill();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#BAE6FD';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(2492 + ((i * 7) % 10), 708 + i * 20, 2.5, 2.5);
    }
    ctx.restore();

    // --- SHIELDS: Warm Glowing Light Panels on Left Wall + Central Octagon Floor Inlay ---
    ctx.strokeStyle = '#A89F8D';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = 1960 + Math.cos(a) * 66;
      const py = 1260 + Math.sin(a) * 66;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Glowing cream-white Shield light panels along west & east wall
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#FFFBE6';
      ctx.strokeStyle = '#0D1217';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, 1826, 1142 + i * 38, 22, 28, 6);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#FFFBE6';
    drawRoundedRect(ctx, 2070, 1210, 22, 95, 8);
    ctx.fill();
    ctx.stroke();

    // --- COMMUNICATIONS: Radio Oscilloscope Desk & Teal Swivel Chair ---
    ctx.fillStyle = '#2B3A47';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 2.5;
    ctx.fillRect(1602, 1468, 174, 34);
    ctx.strokeRect(1602, 1468, 174, 34);
    ctx.fillStyle = '#064E3B';
    ctx.fillRect(1658, 1474, 64, 22);
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= 60; x += 6) {
      const wy = 1485 + Math.sin(x * 0.45) * 6;
      if (x === 0) ctx.moveTo(1660 + x, wy);
      else ctx.lineTo(1660 + x, wy);
    }
    ctx.stroke();
    // Iconic teal Comms chair
    ctx.fillStyle = '#3B9C9C';
    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(1690, 1446, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, prop: PropDef) {
    const { x, y, w, h } = prop.rect;
    ctx.save();

    // Soft drop shadow beneath solid props
    if (prop.solid) {
      ctx.fillStyle = 'rgba(10, 14, 22, 0.28)';
      if (prop.kind === 'emergency_table' || prop.kind === 'cafe_table') {
        ctx.beginPath();
        ctx.arc(x + w / 2 + 4, y + h / 2 + 6, w * 0.56, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawRoundedRect(ctx, x + 5, y + 7, w, h, 8);
        ctx.fill();
      }
    }

    ctx.strokeStyle = '#0D1217';
    ctx.lineWidth = 3.2;

    switch (prop.kind) {
      case 'emergency_table': {
        const cx = x + w / 2;
        const cy = y + h / 2;
        // 4 Curved Blue Cafeteria Bench Arcs around center table (matching screenshot!)
        ctx.fillStyle = '#3E6B94';
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 4; i++) {
          const a0 = (i / 4) * Math.PI * 2 + 0.18;
          const a1 = ((i + 1) / 4) * Math.PI * 2 - 0.18;
          ctx.beginPath();
          ctx.arc(cx, cy, w * 0.62, a0, a1);
          ctx.arc(cx, cy, w * 0.48, a1, a0, true);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Iconic Blue Round Center Meeting Table
        ctx.lineWidth = 3.2;
        ctx.fillStyle = '#4C7FA9';
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Lighter blue tabletop highlight ring
        ctx.fillStyle = '#5E92BD';
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.37, 0, Math.PI * 2);
        ctx.fill();

        // Emergency button housing
        ctx.strokeStyle = '#0D1217';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, cx - 19, cy - 19, 38, 38, 6);
        ctx.fillStyle = '#CBD5E1';
        ctx.fill();
        ctx.stroke();

        // Iconic Red Emergency Button
        const btnGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 13);
        btnGrad.addColorStop(0, '#F87171');
        btnGrad.addColorStop(0.65, '#DC2626');
        btnGrad.addColorStop(1, '#991B1B');
        ctx.fillStyle = btnGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Specular shine
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'cafe_table': {
        const cx = x + w / 2;
        const cy = y + h / 2;
        // Curved Blue Bench Seats around each round Cafeteria table
        ctx.fillStyle = '#3B668D';
        ctx.lineWidth = 2.4;
        for (let i = 0; i < 4; i++) {
          const a0 = (i / 4) * Math.PI * 2 + 0.24;
          const a1 = ((i + 1) / 4) * Math.PI * 2 - 0.24;
          ctx.beginPath();
          ctx.arc(cx, cy, w * 0.68, a0, a1);
          ctx.arc(cx, cy, w * 0.5, a1, a0, true);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // Iconic Blue Round Dining Table
        ctx.lineWidth = 3.2;
        ctx.fillStyle = '#4E82AD';
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5E93BF';
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.37, 0, Math.PI * 2);
        ctx.fill();
        // Little cafeteria tray & yellow drink cup
        ctx.fillStyle = '#E5DFC5';
        ctx.fillRect(cx - 12, cy - 6, 13, 9);
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(cx + 9, cy + 4, 4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'engine': {
        // Authentic Terracotta / Rust-Red Skeld Engine Turbine (matching screenshot!)
        drawRoundedRect(ctx, x, y, w, h, 10);
        ctx.fillStyle = '#A65947';
        ctx.fill();
        ctx.stroke();

        // Metallic intake housing & cooling fins
        ctx.fillStyle = '#7D4133';
        ctx.fillRect(x + 10, y + 10, w - 20, h - 20);
        ctx.fillStyle = '#C97865';
        for (let ry = y + 16; ry < y + h - 16; ry += 14) {
          ctx.fillRect(x + 14, ry, w - 28, 7);
        }

        // Steel center rotor ring with bright blue core
        ctx.fillStyle = '#94A3B8';
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const eg = ctx.createRadialGradient(x + w / 2, y + h / 2, 3, x + w / 2, y + h / 2, 16);
        eg.addColorStop(0, '#E0F2FE');
        eg.addColorStop(0.55, '#38BDF8');
        eg.addColorStop(1, '#0369A1');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 16, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'reactor_core': {
        // Dark metallic containment frame with 3 bright cyan-white glowing reactor pillars!
        drawRoundedRect(ctx, x, y, w, h, 8);
        ctx.fillStyle = '#333C4B';
        ctx.fill();
        ctx.stroke();

        for (let i = 0; i < 3; i++) {
          const rx = x + 10 + i * 22;
          ctx.fillStyle = '#BAE6FD';
          ctx.strokeStyle = '#0284C7';
          ctx.lineWidth = 2;
          drawRoundedRect(ctx, rx, y + 12, 16, h - 24, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(rx + 4, y + 16, 6, h - 32);
        }

        // Steel containment collars
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#0D1217';
        ctx.lineWidth = 2.5;
        ctx.fillRect(x + 4, y + 36, w - 8, 9);
        ctx.strokeRect(x + 4, y + 36, w - 8, 9);
        ctx.fillRect(x + 4, y + h - 45, w - 8, 9);
        ctx.strokeRect(x + 4, y + h - 45, w - 8, 9);
        break;
      }
      case 'scanner_pad': {
        const cx = x + w / 2;
        const cy = y + h / 2;
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(cx, cy, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#99F6E4';
        ctx.beginPath();
        ctx.arc(cx, cy, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0D9488';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 14, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'medbay_bed': {
        drawRoundedRect(ctx, x, y, w, h, 6);
        ctx.fillStyle = '#E2E8F0';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#3B82C4';
        ctx.fillRect(x + 4, y + 24, w - 8, h - 30);
        ctx.fillStyle = '#F8FAFC';
        drawRoundedRect(ctx, x + 6, y + 6, w - 12, 15, 3);
        ctx.fill();
        break;
      }
      case 'admin_table': {
        drawRoundedRect(ctx, x, y, w, h, 8);
        ctx.fillStyle = '#475569';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#14532D';
        drawRoundedRect(ctx, x + 10, y + 10, w - 20, h - 20, 4);
        ctx.fill();
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Bright green holographic Skeld map readout
        ctx.fillStyle = '#4ADE80';
        ctx.fillRect(x + 22, y + 20, 18, 12);
        ctx.fillRect(x + 48, y + 18, 22, 16);
        ctx.fillRect(x + 78, y + 22, 18, 12);
        ctx.fillRect(x + 46, y + 44, 24, 16);
        ctx.fillRect(x + 22, y + 44, 16, 14);
        ctx.fillRect(x + 78, y + 46, 16, 14);
        break;
      }
      case 'weapons_seat': {
        drawRoundedRect(ctx, x, y, w, h, 10);
        ctx.fillStyle = '#475569';
        ctx.fill();
        ctx.stroke();
        // Green asteroid radar display
        ctx.fillStyle = '#064E3B';
        ctx.fillRect(x + 12, y + 8, w - 24, 22);
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(x + 12, y + 8, w - 24, 22);
        ctx.beginPath();
        ctx.arc(x + w / 2, y + 19, 6, 0, Math.PI * 2);
        ctx.stroke();
        // Swivel gunner seat
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(x + 18, y + 36, w - 36, 16);
        break;
      }
      case 'nav_desk': {
        drawRoundedRect(ctx, x, y, w, h, 10);
        ctx.fillStyle = '#3E4854';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0C4A6E';
        ctx.fillRect(x + 10, y + 14, w - 20, h - 28);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(x + 10, y + 14, w - 20, h - 28);
        ctx.fillStyle = '#7DD3FC';
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(x + 16, y + 22, 10, 6);
        ctx.fillRect(x + 16, y + h - 28, 10, 6);
        break;
      }
      case 'crate': {
        // Authentic Skeld Storage Clustered Multi-Box Cargo Stack!
        drawRoundedRect(ctx, x, y + 10, w * 0.72, h * 0.76, 5);
        ctx.fillStyle = '#557E6B';
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, x + w * 0.34, y + 26, w * 0.64, h * 0.68, 5);
        ctx.fillStyle = '#65937D';
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, x + 16, y, w * 0.56, h * 0.56, 5);
        ctx.fillStyle = '#75A58E';
        ctx.fill();
        ctx.stroke();
        // Tape / strap accents
        ctx.strokeStyle = '#2E493C';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 24, y + 8, w * 0.56 - 16, h * 0.56 - 16);
        break;
      }
      case 'console': {
        drawRoundedRect(ctx, x, y, w, h, 6);
        ctx.fillStyle = '#3E4B59';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0EA5E9';
        drawRoundedRect(ctx, x + 12, y + 8, w - 24, h - 16, 3);
        ctx.fill();
        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(x + 18, y + 12, w - 36, 4);
        break;
      }
      default: {
        // Electrical generator block
        drawRoundedRect(ctx, x, y, w, h, 6);
        ctx.fillStyle = '#4B5563';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#6B7280';
        ctx.fillRect(x + 8, y + 8, w - 16, h - 16);
        drawHazardStripe(ctx, x + 10, y + h - 20, w - 20, 10, 7);
        break;
      }
    }
    ctx.restore();
  }

  public render(input: WorldRenderInput) {
    this.ensureMapCaches();
    const {
      ctx,
      width,
      height,
      timeSec,
      nowMs,
      dt,
      isLobby,
      localPlayer,
      players,
      bodies,
      shapeshiftEvidence = [],
      sabotage,
      doors,
      camerasInUse,
      viewingCameraIndex,
      visionRadius,
      highlightedTaskId,
      highlightedSabotageId,
      highlightedSpecial,
    } = input;

    // 1. Deep Space Starfield Background (3-tier parallax)
    ctx.fillStyle = '#050912';
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const sx = ((s.x - timeSec * s.speed) % width + width) % width;
      const sy = s.y % height;
      ctx.fillStyle = `rgba(${s.tint}, ${s.alpha})`;
      ctx.fillRect(sx, sy, s.r, s.r);
    }

    // 2. Smooth Camera Target + Impact Screen Shake
    const isCctv = !isLobby && viewingCameraIndex !== null && Boolean(SECURITY_CAMERAS[viewingCameraIndex]);
    let targetCamX = EMERGENCY_BUTTON_POS.x;
    let targetCamY = EMERGENCY_BUTTON_POS.y;
    if (isCctv) {
      targetCamX = SECURITY_CAMERAS[viewingCameraIndex!].x;
      targetCamY = SECURITY_CAMERAS[viewingCameraIndex!].y;
      this.camX = targetCamX;
      this.camY = targetCamY;
      this.camInitialized = true;
    } else if (localPlayer) {
      targetCamX = localPlayer.renderX;
      targetCamY = localPlayer.renderY;
      if (!this.camInitialized || Math.hypot(targetCamX - this.camX, targetCamY - this.camY) > 260) {
        this.camX = targetCamX;
        this.camY = targetCamY;
        this.camInitialized = true;
      } else {
        const camLerp = 1 - Math.exp(-18 * dt);
        this.camX += (targetCamX - this.camX) * camLerp;
        this.camY += (targetCamY - this.camY) * camLerp;
      }
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = this.shakeIntensity * (this.shakeTimer / 0.28);
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 2 * amp;
    }

    const camX = Math.round(this.camX + shakeX);
    const camY = Math.round(this.camY + shakeY);
    const viewLeft = camX - (width >> 1);
    const viewTop = camY - (height >> 1);

    ctx.save();
    ctx.translate(-viewLeft, -viewTop);

    // 2.5 Animated Blue Ion Thruster Flames (3 Skeld thrusters / 2 Dropship thrusters!)
    if (isLobby) {
      this.drawThrusterFlame(ctx, LOBBY_RECT.x - 84, LOBBY_RECT.y + 151, 26, timeSec);
      this.drawThrusterFlame(ctx, LOBBY_RECT.x - 84, LOBBY_RECT.y + LOBBY_RECT.h - 151, 26, timeSec + 1.1);
    } else {
      this.drawThrusterFlame(ctx, 185 * SKELD_SCALE, 315 * SKELD_SCALE, 44 * SKELD_SCALE, timeSec);
      this.drawThrusterFlame(ctx, 4 * SKELD_SCALE, 790 * SKELD_SCALE, 62 * SKELD_SCALE, timeSec + 0.45);
      this.drawThrusterFlame(ctx, 185 * SKELD_SCALE, 1245 * SKELD_SCALE, 44 * SKELD_SCALE, timeSec + 0.9);
    }

    // 3. Viewport-Sliced Blit of Pre-Baked Map (fast even on 4K displays!)
    const cache = isLobby ? this.lobbyFloorCache : this.skeldFloorCache;
    if (cache) {
      const sx = Math.max(0, viewLeft);
      const sy = Math.max(0, viewTop);
      const ex = Math.min(MAP_WIDTH, viewLeft + width);
      const ey = Math.min(MAP_HEIGHT, viewTop + height);
      const sw = ex - sx;
      const sh = ey - sy;
      if (sw > 0 && sh > 0) {
        ctx.drawImage(cache, sx, sy, sw, sh, sx, sy, sw, sh);
      }
    }

    // 4. Lightweight Live Ambient Energy Pulses (Reactor, Shields, Admin, Vents)
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 5.2);
    if (!isLobby) {
      this.drawLiveRoomPulses(ctx, viewLeft, viewTop, width, height, pulse, timeSec);

      const ventHighlight =
        localPlayer?.role === 'IMPOSTOR' || localPlayer?.subRole === 'ENGINEER';
      for (const v of SKELD_VENTS) {
        if (v.x < viewLeft - 40 || v.x > viewLeft + width + 40 || v.y < viewTop - 40 || v.y > viewTop + height + 40) {
          continue;
        }
        this.drawVent(ctx, v.x, v.y, ventHighlight, localPlayer?.subRole === 'ENGINEER');
      }
    }

    if (isLobby) {
      this.drawConsoleRing(ctx, LOBBY_LAPTOP.x, LOBBY_LAPTOP.y, highlightedSpecial === 'LAPTOP', '#38BDF8', 'CUSTOMIZE', pulse);
    } else {
      this.drawConsoleRing(ctx, EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, highlightedSpecial === 'EMERGENCY', '#FACC15', 'MEETING', pulse);
      this.drawConsoleRing(ctx, ADMIN_MAP_CONSOLE.x, ADMIN_MAP_CONSOLE.y, highlightedSpecial === 'ADMIN', '#34D399', 'ADMIN', pulse);
      this.drawConsoleRing(ctx, SECURITY_CAMS_CONSOLE.x, SECURITY_CAMS_CONSOLE.y, highlightedSpecial === 'CAMERAS', '#38BDF8', 'SECURITY', pulse);

      for (const cam of SECURITY_CAMERAS) {
        this.drawSecurityCameraProp(ctx, cam.x, cam.y - 36, camerasInUse && Math.floor(timeSec * 2.5) % 2 === 0);
      }

      if (localPlayer && localPlayer.role === 'CREWMATE' && sabotage?.type !== 'COMMS') {
        for (const t of localPlayer.tasks) {
          if (t.completed) continue;
          this.drawTaskMarker(ctx, t.x, t.y, t.id === highlightedTaskId, pulse);
        }
      }

      if (sabotage) {
        for (const sc of SABOTAGE_CONSOLES) {
          if (sc.sabotageType !== sabotage.type) continue;
          if (sabotage.type === 'O2' && sabotage.o2FixedPanels?.includes(sc.panelKey)) continue;
          this.drawSabotageMarker(ctx, sc.x, sc.y, sc.id === highlightedSabotageId, pulse);
        }
      }

      for (const barrier of DOOR_BARRIERS) {
        const ds = doors[barrier.zoneId];
        if (ds && ds.closedUntil > nowMs) {
          this.drawClosedDoor(ctx, barrier.rect.x, barrier.rect.y, barrier.rect.w, barrier.rect.h);
        }
      }
    }

    // Strict Visibility & Line-of-Sight check so players/bodies/dust NEVER appear through walls, closed doors, or darkness!
    const viewerIsGhost = localPlayer ? !localPlayer.alive : false;
    const activeCam = isCctv ? SECURITY_CAMERAS[viewingCameraIndex!] : null;
    const canSeeTarget = (tx: number, ty: number): boolean => {
      if (isLobby) return true;
      if (activeCam) {
        return (
          Math.hypot(tx - activeCam.x, ty - activeCam.y) <= 560 &&
          hasLineOfSight(activeCam.x, activeCam.y, tx, ty, false, doors, nowMs)
        );
      }
      if (!localPlayer || viewerIsGhost) return true;
      const dist = Math.hypot(tx - localPlayer.renderX, ty - localPlayer.renderY);
      if (dist > visionRadius + 14) return false;
      return hasLineOfSight(localPlayer.renderX, localPlayer.renderY, tx, ty, false, doors, nowMs);
    };

    // 5. Footstep Dust Puffs (only for visible players!)
    this.updateAndDrawDust(ctx, players, dt, isLobby, viewLeft, viewTop, width, height, canSeeTarget);

    // 5.5 Shapeshifter Shed-Skin Evidence Puddles (strictly LOS-culled!)
    if (!isLobby && shapeshiftEvidence.length > 0) {
      for (const ev of shapeshiftEvidence) {
        const ageMs = nowMs - ev.createdAt;
        if (ageMs > 28000) continue;
        if (!canSeeTarget(ev.x, ev.y)) continue;
        const fade = ageMs > 22000 ? Math.max(0, 1 - (ageMs - 22000) / 6000) : 0.9;
        drawShapeshiftEvidence(ctx, ev.x, ev.y, ev.colorIndex, fade);
      }
    }

    // 6. Dead Bodies (strictly hidden behind walls/doors/darkness!)
    for (const body of bodies) {
      if (!canSeeTarget(body.x, body.y)) continue;
      drawDeadBody(ctx, body.x, body.y, body.colorIndex, 1.05);
    }

    // 7. Players (Y-sorted, viewport-culled, STRICTLY LOS + Vision-radius culled, with Shapeshift Egg Animation!)
    const viewerIsImpostor = localPlayer?.role === 'IMPOSTOR';
    const sorted = [...players].sort((a, b) => a.renderY - b.renderY);

    for (const p of sorted) {
      if (p.inVent) continue;
      if (!p.alive && !viewerIsGhost && !isLobby) continue;
      if (
        p.renderX < viewLeft - 80 ||
        p.renderX > viewLeft + width + 80 ||
        p.renderY < viewTop - 80 ||
        p.renderY > viewTop + height + 80
      ) {
        continue;
      }

      const isSelf = localPlayer?.id === p.id;
      if (!isSelf && !canSeeTarget(p.renderX, p.renderY)) {
        continue;
      }

      // Shapeshift cocoon/egg animation timing (sprite swaps cleanly at 50% as the egg cracks!)
      const animStart = p.shapeshiftAnimStart ?? 0;
      const animUntil = p.shapeshiftAnimUntil ?? 0;
      const isMorphing = !isLobby && p.alive && animUntil > nowMs && animUntil > animStart;
      const morphProgress = isMorphing
        ? Math.max(0, Math.min(1, (nowMs - animStart) / (animUntil - animStart)))
        : 1;

      const effectiveTargetId =
        isMorphing && morphProgress < 0.52
          ? p.shapeshiftPrevTargetId ?? null
          : p.shapeshiftTargetId && p.abilityActiveUntil > nowMs
            ? p.shapeshiftTargetId
            : null;

      const isShifted = Boolean(effectiveTargetId && p.alive && !isLobby);
      const disguise = isShifted ? players.find((other) => other.id === effectiveTargetId) : null;

      const drawColor = disguise ? disguise.colorIndex : p.colorIndex;
      const drawHat = disguise ? disguise.hat : p.hat;
      const drawName = disguise
        ? viewerIsImpostor || isSelf
          ? `${disguise.name} (Shifted)`
          : disguise.name
        : p.name;

      const showRedName = !isLobby && viewerIsImpostor && p.role === 'IMPOSTOR';
      const nameColor = showRedName ? '#F87171' : isSelf ? '#FDE047' : '#F8FAFC';

      // Subtle violet morph aura visible to self & fellow Impostors when disguised
      if (isShifted && (isSelf || viewerIsImpostor)) {
        ctx.save();
        ctx.strokeStyle = `rgba(192, 132, 252, ${0.45 + 0.35 * pulse})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(p.renderX, p.renderY - 2, 27, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Radiant Guardian Angel protective shield bubble (visible to ghosts & Guardian Angels)
      if (!isLobby && p.alive && p.protectedUntil > nowMs) {
        ctx.save();
        const sGrad = ctx.createRadialGradient(p.renderX, p.renderY - 3, 10, p.renderX, p.renderY - 3, 33);
        sGrad.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
        sGrad.addColorStop(0.75, 'rgba(125, 211, 252, 0.28)');
        sGrad.addColorStop(1, 'rgba(250, 204, 21, 0.55)');
        ctx.fillStyle = sGrad;
        ctx.beginPath();
        ctx.arc(p.renderX, p.renderY - 3, 32 + pulse * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.65 + 0.3 * pulse})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }

      drawCrewmate(ctx, {
        x: p.renderX,
        y: p.renderY,
        colorIndex: drawColor,
        hat: drawHat,
        facing: p.facing,
        walkPhase: p.walkPhase,
        isMoving: p.isMoving,
        isGhost: !p.alive && !isLobby,
        scanning: p.scanning,
        scanTime: timeSec,
        name: isMorphing && morphProgress < 0.72 ? undefined : drawName,
        nameColor,
      });

      // Authentic Shapeshifter Organic Egg/Cocoon Morph Overlay (in Impostor's TRUE color!)
      if (isMorphing) {
        drawShapeshiftEgg(ctx, p.renderX, p.renderY, p.colorIndex, morphProgress, timeSec);
      }
    }

    // 7.5 Live In-World Kill Strike Animations (strictly LOS-culled for eyewitnesses & killer!)
    if (!isLobby && this.activeKillFx.length > 0) {
      this.drawWorldKillFx(ctx, nowMs, canSeeTarget);
    }

    // 8. Vent Travel Arrows (Red for Impostor, Cyan for Engineer)
    if (!isLobby && localPlayer?.inVent && localPlayer.ventId) {
      const currVent = SKELD_VENTS.find((v) => v.id === localPlayer.ventId);
      if (currVent) {
        const arrowFill = localPlayer.subRole === 'ENGINEER' ? '#22D3EE' : '#EF4444';
        for (const linkId of currVent.links) {
          const target = SKELD_VENTS.find((v) => v.id === linkId);
          if (!target) continue;
          const ang = Math.atan2(target.y - currVent.y, target.x - currVent.x);
          const ax = currVent.x + Math.cos(ang) * 58;
          const ay = currVent.y + Math.sin(ang) * 58;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = arrowFill;
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.lineTo(-10, -11);
          ctx.lineTo(-5, 0);
          ctx.lineTo(-10, 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 9. Ultra-Fast Half-Res Cached 2D Vision Shadows
    if (!isLobby && !isCctv && localPlayer && localPlayer.alive) {
      this.renderVisionMaskFast(
        ctx,
        width,
        height,
        viewLeft,
        viewTop,
        localPlayer.renderX,
        localPlayer.renderY,
        visionRadius,
        doors,
        nowMs,
        sabotage?.type === 'LIGHTS' && localPlayer.role === 'CREWMATE'
      );
    }

    // 10. Crisp Floating Objective Guide Arrows
    if (!isLobby && !isCctv && localPlayer) {
      this.drawObjectiveArrows(ctx, localPlayer, sabotage, pulse);
    }

    ctx.restore();

    // 11. Critical Sabotage Red Pulse
    if (!isLobby && sabotage && (sabotage.type === 'REACTOR' || sabotage.type === 'O2')) {
      const flash = 0.06 + 0.12 * Math.abs(Math.sin(timeSec * 3.8));
      ctx.fillStyle = `rgba(220, 38, 38, ${flash})`;
      ctx.fillRect(0, 0, width, height);
    }

    // 12. CCTV Scanlines
    if (isCctv) {
      ctx.fillStyle = 'rgba(6, 18, 28, 0.2)';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      for (let y = 0; y < height; y += 5) {
        ctx.fillRect(0, y, width, 1);
      }
    }
  }

  private drawThrusterFlame(
    ctx: CanvasRenderingContext2D,
    nozzleX: number,
    centerY: number,
    halfHeight: number,
    t: number
  ) {
    const flicker = 1 + 0.16 * Math.sin(t * 28) + 0.08 * Math.sin(t * 47);
    const len = 84 * flicker;

    // Outer plasma glow
    const grad = ctx.createLinearGradient(nozzleX, centerY, nozzleX - len, centerY);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.85)');
    grad.addColorStop(0.5, 'rgba(14, 165, 233, 0.45)');
    grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(nozzleX, centerY - halfHeight);
    ctx.quadraticCurveTo(nozzleX - len * 0.55, centerY - halfHeight * 0.55, nozzleX - len, centerY);
    ctx.quadraticCurveTo(nozzleX - len * 0.55, centerY + halfHeight * 0.55, nozzleX, centerY + halfHeight);
    ctx.closePath();
    ctx.fill();

    // Hot white-cyan inner jet
    const innerLen = len * 0.58;
    ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.beginPath();
    ctx.moveTo(nozzleX, centerY - halfHeight * 0.48);
    ctx.lineTo(nozzleX - innerLen, centerY);
    ctx.lineTo(nozzleX, centerY + halfHeight * 0.48);
    ctx.closePath();
    ctx.fill();
  }

  private drawLiveRoomPulses(
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewTop: number,
    width: number,
    height: number,
    pulse: number,
    timeSec: number
  ) {
    const s = SKELD_SCALE;
    const inView = (x: number, y: number, pad = 180) =>
      x > viewLeft - pad && x < viewLeft + width + pad && y > viewTop - pad && y < viewTop + height + pad;

    // Reactor core plasma aura
    const rx = 140 * s;
    const ry = 790 * s;
    if (inView(rx, ry)) {
      const rGrad = ctx.createRadialGradient(rx, ry, 12, rx, ry, (68 + pulse * 14) * s);
      rGrad.addColorStop(0, `rgba(103, 232, 249, ${0.22 + pulse * 0.14})`);
      rGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.arc(rx, ry, 82 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // MedBay scanner ring subtle pulse
    const mx = 950 * s;
    const my = 620 * s;
    if (inView(mx, my)) {
      ctx.strokeStyle = `rgba(52, 211, 153, ${0.2 + 0.3 * Math.abs(Math.sin(timeSec * 2.2))})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(mx, my, (22 + ((timeSec * 14) % 14)) * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Admin hologram scanline sweep
    const ax = 1700 * s;
    const ay = 880 * s;
    if (inView(ax, ay)) {
      const scanY = (852 + ((timeSec * 26) % 56)) * s;
      ctx.fillStyle = 'rgba(52, 211, 153, 0.25)';
      ctx.fillRect(1656 * s, scanY, 88 * s, 4);
    }

    // Shields energy floor glow
    const shx = 1960 * s;
    const shy = 1284 * s;
    if (inView(shx, shy)) {
      const sGrad = ctx.createRadialGradient(shx, shy, 14, shx, shy, 86 * s);
      sGrad.addColorStop(0, `rgba(56, 189, 248, ${0.14 + pulse * 0.08})`);
      sGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(shx, shy, 86 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWorldKillFx(
    ctx: CanvasRenderingContext2D,
    nowMs: number,
    canSeeTarget: (x: number, y: number) => boolean
  ) {
    for (let i = this.activeKillFx.length - 1; i >= 0; i--) {
      const fx = this.activeKillFx[i];
      const elapsed = nowMs - fx.startedAt;
      if (elapsed >= fx.durationMs) {
        this.activeKillFx.splice(i, 1);
        continue;
      }
      if (!canSeeTarget(fx.x, fx.y)) continue;

      const t = elapsed / fx.durationMs; // 0 -> 1
      const fade = Math.max(0, 1 - Math.max(0, t - 0.35) / 0.65);
      const victimPalette = CREW_COLORS[fx.victimColor % CREW_COLORS.length] || CREW_COLORS[0];

      ctx.save();
      ctx.translate(fx.x, fx.y - 4);
      ctx.globalAlpha = fade;

      // Crimson impact shockwave ring
      ctx.strokeStyle = fx.style === 'LASER' ? '#FDE047' : '#EF4444';
      ctx.lineWidth = Math.max(1.5, 6 * (1 - t));
      ctx.beginPath();
      ctx.arc(0, 0, 14 + t * 44, 0, Math.PI * 2);
      ctx.stroke();

      // Style-specific in-world strike animation
      if (fx.style === 'KNIFE') {
        const slashLen = Math.min(1, t * 4.5) * 38;
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 10 * fade;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-slashLen, slashLen * 0.75);
        ctx.lineTo(slashLen, -slashLen * 0.75);
        ctx.moveTo(-slashLen * 0.7, -slashLen * 0.7);
        ctx.lineTo(slashLen * 0.7, slashLen * 0.7);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4 * fade;
        ctx.stroke();
      } else if (fx.style === 'TONGUE') {
        const reach = t < 0.45 ? (t / 0.45) * 46 : (1 - (t - 0.45) / 0.55) * 46;
        ctx.save();
        ctx.scale(fx.facing, 1);
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-26, -2);
        ctx.quadraticCurveTo(-4, -10, -26 + reach * 1.4, -2);
        ctx.stroke();
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 6.5;
        ctx.stroke();
        ctx.restore();
      } else if (fx.style === 'LASER') {
        ctx.save();
        ctx.scale(fx.facing, 1);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.6)';
        ctx.lineWidth = 14 * fade;
        ctx.beginPath();
        ctx.moveTo(-36, -6);
        ctx.lineTo(24, -4);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 5 * fade;
        ctx.stroke();
        ctx.restore();
      } else {
        // NECK_SNAP comic jagged impact burst
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const spikes = 10;
        for (let s = 0; s < spikes * 2; s++) {
          const a = (s / (spikes * 2)) * Math.PI * 2 + t * 1.5;
          const r = (s % 2 === 0 ? 28 : 13) * (0.7 + t * 0.5);
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Splattering crimson & victim-suit droplets
      for (let d = 0; d < 8; d++) {
        const ang = (d / 8) * Math.PI * 2 + 0.4;
        const dist = 10 + t * (28 + (d % 3) * 14);
        const dr = Math.max(1.2, (4.5 - (d % 2)) * (1 - t * 0.65));
        ctx.fillStyle = d % 3 === 0 ? victimPalette.main : '#DC2626';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist + t * t * 10, dr, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private updateAndDrawDust(
    ctx: CanvasRenderingContext2D,
    players: RenderPlayer[],
    dt: number,
    isLobby: boolean,
    viewLeft: number,
    viewTop: number,
    width: number,
    height: number,
    canSeeTarget: (x: number, y: number) => boolean
  ) {
    this.dustTimer += dt;
    if (this.dustTimer >= 0.09) {
      this.dustTimer = 0;
      for (const p of players) {
        if (!p.isMoving || p.inVent || (!p.alive && !isLobby)) continue;
        if (
          p.renderX < viewLeft ||
          p.renderX > viewLeft + width ||
          p.renderY < viewTop ||
          p.renderY > viewTop + height
        ) {
          continue;
        }
        if (!canSeeTarget(p.renderX, p.renderY)) continue;
        if (this.dust.length < 48) {
          this.dust.push({
            x: p.renderX + (Math.random() - 0.5) * 10,
            y: p.renderY + 15,
            r: 3.5 + Math.random() * 2.5,
            life: 0,
            maxLife: 0.32,
          });
        }
      }
    }

    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.dust.splice(i, 1);
        continue;
      }
      if (!canSeeTarget(d.x, d.y)) continue;
      const t = d.life / d.maxLife;
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - t) * 0.3})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * (1 + t * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawObjectiveArrows(
    ctx: CanvasRenderingContext2D,
    localPlayer: RenderPlayer,
    sabotage: ActiveSabotage | null,
    pulse: number
  ) {
    const targets: { x: number; y: number; color: string }[] = [];

    if (sabotage && localPlayer.alive) {
      for (const sc of SABOTAGE_CONSOLES) {
        if (sc.sabotageType !== sabotage.type) continue;
        if (sabotage.type === 'O2' && sabotage.o2FixedPanels?.includes(sc.panelKey)) continue;
        targets.push({ x: sc.x, y: sc.y, color: '#EF4444' });
      }
    } else if (localPlayer.role === 'CREWMATE' && sabotage?.type !== 'COMMS') {
      const incomplete = localPlayer.tasks
        .filter((t) => !t.completed)
        .map((t) => ({
          x: t.x,
          y: t.y,
          d: Math.hypot(t.x - localPlayer.renderX, t.y - localPlayer.renderY),
        }))
        .filter((t) => t.d > 140)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2);

      for (const t of incomplete) {
        targets.push({ x: t.x, y: t.y, color: '#FACC15' });
      }
    }

    for (const tgt of targets) {
      const dx = tgt.x - localPlayer.renderX;
      const dy = tgt.y - localPlayer.renderY;
      const dist = Math.hypot(dx, dy);
      if (dist < 130) continue;

      const ang = Math.atan2(dy, dx);
      const orbitR = 76 + pulse * 5;
      const ax = localPlayer.renderX + Math.cos(ang) * orbitR;
      const ay = localPlayer.renderY + Math.sin(ang) * orbitR;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = tgt.color;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -6.5);
      ctx.lineTo(-3.5, 0);
      ctx.lineTo(-7, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderVisionMaskFast(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    viewLeft: number,
    viewTop: number,
    px: number,
    py: number,
    visionRadius: number,
    doors: Record<DoorZoneId, DoorState>,
    nowMs: number,
    lightsOut: boolean
  ) {
    if (!this.shadowCanvas && typeof document !== 'undefined') {
      this.shadowCanvas = document.createElement('canvas');
      this.shadowCtx = this.shadowCanvas.getContext('2d');
    }
    if (!this.shadowCanvas || !this.shadowCtx) return;

    const sw = Math.max(1, Math.ceil(viewW * SHADOW_SCALE));
    const sh = Math.max(1, Math.ceil(viewH * SHADOW_SCALE));
    if (this.shadowCanvas.width !== sw || this.shadowCanvas.height !== sh) {
      this.shadowCanvas.width = sw;
      this.shadowCanvas.height = sh;
      this.lastShadowW = sw;
      this.lastShadowH = sh;
      this.lastShadowPx = -9999;
    }

    const doorMask = getActiveDoorMask(doors, nowMs);
    const needsRebuild =
      Math.abs(px - this.lastShadowPx) > 1.2 ||
      Math.abs(py - this.lastShadowPy) > 1.2 ||
      Math.abs(viewLeft - this.lastShadowCamX) > 1.2 ||
      Math.abs(viewTop - this.lastShadowCamY) > 1.2 ||
      visionRadius !== this.lastShadowVis ||
      doorMask !== this.lastShadowDoorMask ||
      lightsOut !== this.lastShadowLightsOut ||
      sw !== this.lastShadowW ||
      sh !== this.lastShadowH;

    if (needsRebuild) {
      this.lastShadowPx = px;
      this.lastShadowPy = py;
      this.lastShadowCamX = viewLeft;
      this.lastShadowCamY = viewTop;
      this.lastShadowVis = visionRadius;
      this.lastShadowDoorMask = doorMask;
      this.lastShadowLightsOut = lightsOut;
      this.lastShadowW = sw;
      this.lastShadowH = sh;

      const sctx = this.shadowCtx;
      const grid = getEffectiveGrid(false, doors, nowMs);

      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(0, 0, sw, sh);
      sctx.fillStyle = lightsOut ? 'rgba(2, 4, 9, 0.97)' : 'rgba(5, 8, 14, 0.90)';
      sctx.fillRect(0, 0, sw, sh);

      const ox = (px - viewLeft) * SHADOW_SCALE;
      const oy = (py - viewTop) * SHADOW_SCALE;
      const sr = visionRadius * SHADOW_SCALE;

      sctx.globalCompositeOperation = 'destination-out';
      const grad = sctx.createRadialGradient(ox, oy, sr * 0.55, ox, oy, sr);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.86, 'rgba(0,0,0,0.96)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = grad;

      sctx.beginPath();
      const hit = this.rayOut;
      for (let i = 0; i < VISION_RAYS; i++) {
        castVisionRayFast(grid, px, py, this.rayCos[i], this.raySin[i], visionRadius, hit);
        const hx = (hit.x - viewLeft) * SHADOW_SCALE;
        const hy = (hit.y - viewTop) * SHADOW_SCALE;
        if (i === 0) sctx.moveTo(hx, hy);
        else sctx.lineTo(hx, hy);
      }
      sctx.closePath();
      sctx.fill();
    }

    ctx.drawImage(this.shadowCanvas, viewLeft, viewTop, viewW, viewH);
  }

  private drawVent(ctx: CanvasRenderingContext2D, x: number, y: number, highlight: boolean, isEngineer = false) {
    ctx.save();
    drawRoundedRect(ctx, x - 20, y - 13, 40, 26, 4);
    ctx.fillStyle = '#475569';
    ctx.fill();
    ctx.strokeStyle = highlight ? (isEngineer ? '#22D3EE' : '#EF4444') : '#0B101B';
    ctx.lineWidth = highlight ? 2.8 : 2.2;
    ctx.stroke();

    // Inner recessed metal frame
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(x - 16, y - 9, 32, 18);

    // 3 dark vent louvers
    ctx.fillStyle = '#090D16';
    ctx.fillRect(x - 13, y - 7, 26, 3);
    ctx.fillRect(x - 13, y - 1.5, 26, 3);
    ctx.fillRect(x - 13, y + 4, 26, 3);

    // Corner rivets
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(x - 18, y - 11, 2, 2);
    ctx.fillRect(x + 16, y - 11, 2, 2);
    ctx.fillRect(x - 18, y + 9, 2, 2);
    ctx.fillRect(x + 16, y + 9, 2, 2);
    ctx.restore();
  }

  private drawTaskMarker(ctx: CanvasRenderingContext2D, x: number, y: number, isNear: boolean, pulse: number) {
    ctx.fillStyle = isNear ? 'rgba(250, 204, 21, 0.34)' : 'rgba(250, 204, 21, 0.16)';
    ctx.strokeStyle = isNear ? '#FDE047' : `rgba(250, 204, 21, ${0.5 + 0.4 * pulse})`;
    ctx.lineWidth = isNear ? 3.2 : 2;
    ctx.beginPath();
    ctx.arc(x, y, isNear ? 22 : 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FACC15';
    ctx.fillRect(x - 6, y - 6, 12, 12);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 6, y - 6, 12, 12);
  }

  private drawSabotageMarker(ctx: CanvasRenderingContext2D, x: number, y: number, isNear: boolean, pulse: number) {
    ctx.fillStyle = `rgba(239, 68, 68, ${0.2 + 0.22 * pulse})`;
    ctx.strokeStyle = isNear ? '#FCA5A5' : '#EF4444';
    ctx.lineWidth = isNear ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 22 + pulse * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#EF4444';
    ctx.font = '800 14px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y);
  }

  private drawConsoleRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    active: boolean,
    color: string,
    label: string,
    pulse: number
  ) {
    if (!active) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 34 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
    drawRoundedRect(ctx, x - 44, y - 55, 88, 22, 5);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.font = '700 11px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y - 44);
  }

  private drawSecurityCameraProp(ctx: CanvasRenderingContext2D, x: number, y: number, activeLed: boolean) {
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, x - 11, y - 6, 22, 12, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = activeLed ? '#EF4444' : '#475569';
    ctx.beginPath();
    ctx.arc(x + 6, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (activeLed) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(x + 6, y, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawClosedDoor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    ctx.save();
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0B101B';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    // Recessed hydraulic armor panel + caution stripe
    if (w > h) {
      drawHazardStripe(ctx, x + 6, y + h / 2 - 4, w - 12, 8, 9);
    } else {
      drawHazardStripe(ctx, x + w / 2 - 4, y + 6, 8, h - 12, 9);
    }
    ctx.restore();
  }
}
