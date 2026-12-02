import { CREW_COLORS } from '../shared/constants';
import type { HatId } from '../shared/types';

export interface DrawCrewmateOptions {
  x: number;
  y: number;
  colorIndex: number;
  hat?: HatId;
  facing?: 1 | -1;
  walkPhase?: number;
  isMoving?: boolean;
  isGhost?: boolean;
  scale?: number;
  scanning?: boolean;
  scanTime?: number;
  name?: string;
  nameColor?: string;
  isHost?: boolean;
  isBot?: boolean;
  noShadow?: boolean;
}

/**
 * Hand-crafted iconic Among Us crewmate sprite on Canvas 2D
 * with bold ink outline, curved lower body shadow, backpack,
 * glossy tilted visor, animated legs, hats, and ghost mode.
 */
export function drawCrewmate(ctx: CanvasRenderingContext2D, opts: DrawCrewmateOptions) {
  const {
    x,
    y,
    colorIndex,
    hat = 'none',
    facing = 1,
    walkPhase = 0,
    isMoving = false,
    isGhost = false,
    scale = 1,
    scanning = false,
    scanTime = 0,
    name,
    nameColor = '#F8FAFC',
    noShadow = false,
  } = opts;

  const palette = CREW_COLORS[colorIndex % CREW_COLORS.length] || CREW_COLORS[0];

  ctx.save();
  ctx.translate(x, y);

  // Subtle ground shadow (living only)
  if (!isGhost && !noShadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 17 * scale, 16 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bobbing animation when moving or floating ghost
  const bob = isGhost
    ? Math.sin(walkPhase * 0.6) * 3.5
    : isMoving
      ? Math.abs(Math.sin(walkPhase)) * -3.2
      : 0;

  ctx.save();
  ctx.translate(0, bob * scale);
  ctx.scale(facing * scale, scale);
  if (isGhost) {
    ctx.globalAlpha = 0.52;
  }

  ctx.lineWidth = 3.2;
  ctx.strokeStyle = '#090D16';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Oxygen Backpack (behind torso)
  ctx.fillStyle = palette.shadow;
  roundRectPath(ctx, -20, -10, 10, 22, 5);
  ctx.fill();
  ctx.stroke();

  // Backpack top highlight
  ctx.fillStyle = palette.main;
  roundRectPath(ctx, -18.5, -8.5, 6.5, 11, 3.5);
  ctx.fill();

  // 2. Legs (or wispy Ghost tail)
  if (isGhost) {
    const wave = Math.sin(walkPhase * 0.9) * 3;
    ctx.fillStyle = palette.shadow;
    ctx.beginPath();
    ctx.moveTo(-12, 8);
    ctx.lineTo(-13, 18);
    ctx.quadraticCurveTo(-7, 13 + wave, -2, 20);
    ctx.quadraticCurveTo(4, 13 - wave, 11, 18);
    ctx.lineTo(13, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    const stride = isMoving ? Math.sin(walkPhase) * 5.5 : 0;
    // Left leg (back)
    ctx.fillStyle = palette.shadow;
    roundRectPath(ctx, -11 - stride * 0.45, 7, 9.5, 12, 4);
    ctx.fill();
    ctx.stroke();

    // Right leg (front)
    ctx.fillStyle = palette.shadow;
    roundRectPath(ctx, 2 + stride * 0.45, 7, 9.5, 12, 4);
    ctx.fill();
    ctx.stroke();
  }

  // 3. Main Capsule Bean Body
  ctx.fillStyle = palette.shadow;
  ctx.beginPath();
  ctx.moveTo(-13, 10);
  ctx.lineTo(-13, -10);
  ctx.bezierCurveTo(-13, -24, 13, -24, 13, -10);
  ctx.lineTo(13, 10);
  ctx.quadraticCurveTo(0, 14, -13, 10);
  ctx.closePath();
  ctx.fill();

  // Inner bright color fill (classic Among Us cel-shaded highlight)
  ctx.fillStyle = palette.main;
  ctx.beginPath();
  ctx.moveTo(-11, 2);
  ctx.lineTo(-11, -10);
  ctx.bezierCurveTo(-11, -21.5, 11.5, -21.5, 11.5, -10);
  ctx.lineTo(11.5, 4);
  ctx.quadraticCurveTo(3, 8, -11, 2);
  ctx.closePath();
  ctx.fill();

  // Outer body ink stroke
  ctx.beginPath();
  ctx.moveTo(-13, 10);
  ctx.lineTo(-13, -10);
  ctx.bezierCurveTo(-13, -24, 13, -24, 13, -10);
  ctx.lineTo(13, 10);
  ctx.quadraticCurveTo(0, 14, -13, 10);
  ctx.closePath();
  ctx.stroke();

  // 4. Iconic Curved Glass Visor
  ctx.fillStyle = '#53829A';
  roundRectPath(ctx, -1, -14.5, 17.5, 11.5, 5.5);
  ctx.fill();

  // Visor light glass
  ctx.fillStyle = palette.visor;
  roundRectPath(ctx, 1, -13.5, 14.2, 8.2, 4.2);
  ctx.fill();

  // Visor specular white glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.ellipse(10.5, -10.8, 3.6, 1.7, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Visor outline
  roundRectPath(ctx, -1, -14.5, 17.5, 11.5, 5.5);
  ctx.stroke();

  // 5. Hats!
  if (hat !== 'none') {
    drawHat(ctx, hat);
  }

  ctx.restore(); // undo facing & bob

  // 6. MedBay Visual Scan Hologram Rings
  if (scanning && !isGhost) {
    const scanY = -20 + ((scanTime * 45) % 44);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.9)';
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, scanY * scale, 22 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 7. Crisp Nameplate above head
  if (name) {
    ctx.font = `700 ${Math.round(12.5 * Math.max(0.85, scale))}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const labelY = (-29 + (hat !== 'none' ? -8 : 0)) * scale;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(7, 11, 20, 0.9)';
    ctx.strokeText(name, 0, labelY);
    ctx.fillStyle = nameColor;
    ctx.fillText(name, 0, labelY);
  }

  ctx.restore();
}

export function drawDeadBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  colorIndex: number,
  scale = 1
) {
  const palette = CREW_COLORS[colorIndex % CREW_COLORS.length] || CREW_COLORS[0];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Dark puddle under body
  ctx.fillStyle = 'rgba(127, 29, 29, 0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 8, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#090D16';

  // Lower half of crewmate
  ctx.fillStyle = palette.shadow;
  ctx.beginPath();
  ctx.ellipse(-1, 5, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.main;
  ctx.beginPath();
  ctx.ellipse(-2, 3, 12, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs sticking out
  ctx.fillStyle = palette.shadow;
  roundRectPath(ctx, -14, 7, 9, 8, 3.5);
  ctx.fill();
  ctx.stroke();
  roundRectPath(ctx, 4, 8, 9, 8, 3.5);
  ctx.fill();
  ctx.stroke();

  // Iconic protruding bone
  ctx.fillStyle = '#F1F5F9';
  ctx.beginPath();
  ctx.rect(-3.5, -13, 7, 14);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-4, -14, 4.2, 0, Math.PI * 2);
  ctx.arc(4, -14, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Authentic Among Us Shapeshifter Cocoon/Egg Morph Animation:
 * Always rendered in the Impostor's TRUE original color so witnesses who catch
 * the shift mid-animation know who the real Shapeshifter is!
 */
export function drawShapeshiftEgg(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  trueColorIndex: number,
  progress: number, // 0 -> 1 over ~1.15s
  timeSec: number
) {
  const palette = CREW_COLORS[trueColorIndex % CREW_COLORS.length] || CREW_COLORS[0];
  const p = Math.max(0, Math.min(1, progress));

  ctx.save();
  ctx.translate(x, y - 3);

  if (p < 0.72) {
    // Phase 1 (0..0.34): Egg rises & swells; Phase 2 (0.34..0.72): Egg wobbles & glows intensely
    const swell = p < 0.34 ? easeOutBack(p / 0.34) : 1 + Math.sin((p - 0.34) * 34) * 0.08;
    const shakeX = p > 0.34 ? Math.sin(p * 85) * 3.5 * ((p - 0.34) / 0.38) : 0;
    const stretchX = swell * (1 + Math.sin(timeSec * 24) * 0.07);
    const stretchY = swell * (1 - Math.sin(timeSec * 24) * 0.05);

    ctx.translate(shakeX, 0);
    ctx.scale(stretchX, stretchY);

    // Outer organic aura
    ctx.fillStyle = palette.main;
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.ellipse(0, 0, 27, 33, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.94;

    // Wobbly egg silhouette
    ctx.beginPath();
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 5 + timeSec * 16) * 0.065;
      const rx = 21 * wobble;
      const ry = (Math.sin(a) < 0 ? 28 : 23) * wobble;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    // Base shadow fill
    ctx.fillStyle = palette.shadow;
    ctx.fill();

    // Bright cel-shaded upper egg highlight
    ctx.save();
    ctx.clip();
    ctx.fillStyle = palette.main;
    ctx.beginPath();
    ctx.ellipse(-3, -6, 19, 23, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Glossy organic slime highlight blobs
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-8, -14, 5.5, 9, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-4, -3, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Glowing fracture cracks right before bursting!
    if (p > 0.5) {
      const crackAlpha = Math.min(1, (p - 0.5) / 0.2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${crackAlpha * 0.92})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-4, -22);
      ctx.lineTo(2, -9);
      ctx.lineTo(-7, 2);
      ctx.lineTo(4, 15);
      ctx.moveTo(2, -9);
      ctx.lineTo(13, -2);
      ctx.stroke();
    }
    ctx.restore();

    // Bold cartoon ink outline
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Orbiting goo bubbles around cocoon
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + timeSec * 5;
      const dist = 24 + Math.sin(timeSec * 12 + i * 2) * 4;
      ctx.fillStyle = palette.main;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist * 0.9, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  } else {
    // Phase 3 (0.72..1.0): Egg pops open into bursting goo droplets & ring!
    const bp = (p - 0.72) / 0.28; // 0 -> 1
    const alpha = Math.max(0, 1 - bp);

    // Expanding pop shockwave ring
    ctx.strokeStyle = palette.main;
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = 5 * (1 - bp * 0.6);
    ctx.beginPath();
    ctx.arc(0, 0, 18 + bp * 34, 0, Math.PI * 2);
    ctx.stroke();

    // 10 splattering goo droplets in Impostor's true color
    ctx.globalAlpha = alpha;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const dist = 12 + bp * (32 + (i % 3) * 10);
      const r = (5.5 - (i % 2) * 1.4) * (1 - bp * 0.55);
      const dx = Math.cos(a) * dist;
      const dy = Math.sin(a) * dist + bp * bp * 10;
      ctx.fillStyle = i % 2 === 0 ? palette.main : palette.shadow;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(dx, dy, Math.max(1.2, r), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Temporary shed skin / biomass puddle left behind on the floor after a Shapeshift!
 * Matches the Shapeshifter's TRUE original color as a detective clue.
 */
export function drawShapeshiftEvidence(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  colorIndex: number,
  alpha = 0.88
) {
  const palette = CREW_COLORS[colorIndex % CREW_COLORS.length] || CREW_COLORS[0];
  ctx.save();
  ctx.translate(x, y + 14);
  ctx.globalAlpha = alpha;

  // Main organic puddle splat
  ctx.fillStyle = palette.shadow;
  ctx.strokeStyle = '#090D16';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 7.5, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.main;
  ctx.beginPath();
  ctx.ellipse(-2, -1, 11.5, 5, 0.05, 0, Math.PI * 2);
  ctx.fill();

  // Satellite droplets + curled shed shell piece
  const drops: [number, number, number][] = [
    [-19, 3, 3.2],
    [17, -2, 3.6],
    [11, 7, 2.5],
    [-9, -7, 2.4],
  ];
  for (const [dx, dy, r] of drops) {
    ctx.fillStyle = palette.main;
    ctx.beginPath();
    ctx.arc(dx, dy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Glossy goo glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-5, -2.5, 4, 1.5, -0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawHat(ctx: CanvasRenderingContext2D, hat: HatId) {
  ctx.save();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#090D16';

  switch (hat) {
    case 'crown':
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-10, -20);
      ctx.lineTo(-12, -31);
      ctx.lineTo(-5, -25);
      ctx.lineTo(0, -33);
      ctx.lineTo(5, -25);
      ctx.lineTo(12, -31);
      ctx.lineTo(10, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'tophat':
      ctx.fillStyle = '#1E293B';
      roundRectPath(ctx, -14, -24, 28, 5, 2.5);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -9, -39, 18, 16, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(-8.5, -27.5, 17, 3.5);
      break;
    case 'captain':
      ctx.fillStyle = '#F8FAFC';
      roundRectPath(ctx, -12, -31, 24, 11, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E293B';
      roundRectPath(ctx, -11, -23, 25, 4.5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(1, -26.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'astronaut':
      ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -10, 17.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'sprout':
      ctx.strokeStyle = '#16A34A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.quadraticCurveTo(0, -29, 3, -32);
      ctx.stroke();
      ctx.fillStyle = '#22C55E';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-6, -30, 6.5, 3.5, -0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(6, -31, 6.5, 3.5, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'party':
      ctx.fillStyle = '#EC4899';
      ctx.beginPath();
      ctx.moveTo(-9, -20);
      ctx.lineTo(0, -37);
      ctx.lineTo(9, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, -37, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'halo':
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, -30, 11, 3.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'horns':
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(-10, -20);
      ctx.quadraticCurveTo(-15, -31, -7, -33);
      ctx.quadraticCurveTo(-6, -26, -4, -21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10, -20);
      ctx.quadraticCurveTo(15, -31, 7, -33);
      ctx.quadraticCurveTo(6, -26, 4, -21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'beanie':
      ctx.fillStyle = '#0EA5E9';
      ctx.beginPath();
      ctx.arc(0, -20, 12, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0284C7';
      roundRectPath(ctx, -13, -23, 26, 5, 2.5);
      ctx.fill();
      ctx.stroke();
      break;
  }
  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
