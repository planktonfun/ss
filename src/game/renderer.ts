import { getCourse, isCourseId } from './courses';
import { formatShortHash, fromFP } from './fixed';
import { FxState } from './fx';
import { STYLE_THRESHOLDS, getWeaponHitbox, isStyleHudVisible } from './sim';
import {
  AttackKind,
  BEZEL_BOTTOM,
  BEZEL_LEFT,
  BEZEL_RIGHT,
  BEZEL_TOP,
  BIND_COST,
  BossProjectile,
  BossState,
  COYOTE_TICKS,
  ClutchMoment,
  Crate,
  Drone,
  Hazard,
  JUMP_BUFFER_TICKS,
  Platform,
  SimState,
  SlashDir,
  VIEW_H,
  VIEW_W,
  WeaponId,
} from './types';

export interface RenderOptions {
  mode: 'start' | 'playing' | 'paused' | 'gameover' | 'victory' | 'replay';
  alpha: number;
  liveHash: number;
  showVectors: boolean;
  replayStatus?: 'matched' | 'mismatch';
  replayLabel?: string;
  activeClutch?: ClutchMoment | null;
  reelActive?: boolean;
  reelIndex?: number;
  reelTotal?: number;
  isAutopilot?: boolean;
  tapeClutches?: ClutchMoment[];
}

const INNER_X = BEZEL_LEFT;
const INNER_Y = BEZEL_TOP;
const INNER_W = VIEW_W - BEZEL_LEFT - BEZEL_RIGHT;
const INNER_H = VIEW_H - BEZEL_TOP - BEZEL_BOTTOM;
const POND_Y = INNER_H - 44;

let cachedBackdrop: HTMLCanvasElement | null = null;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getForestBackdrop(): HTMLCanvasElement {
  if (cachedBackdrop) return cachedBackdrop;
  const c = document.createElement('canvas');
  c.width = INNER_W;
  c.height = INNER_H;
  const g = c.getContext('2d');
  if (!g) return c;

  // Deep Moss Grotto luminous emerald gradient
  const grad = g.createLinearGradient(0, 0, 0, INNER_H);
  grad.addColorStop(0, '#07160E');
  grad.addColorStop(0.28, '#113A22');
  grad.addColorStop(0.62, '#287B49');
  grad.addColorStop(0.84, '#6AD998');
  grad.addColorStop(0.92, '#2B7D4B');
  grad.addColorStop(1, '#0F2E1C');
  g.fillStyle = grad;
  g.fillRect(0, 0, INNER_W, INNER_H);

  // Soft misty bloom behind center-horizon
  const bloom = g.createRadialGradient(
    INNER_W * 0.54,
    INNER_H * 0.72,
    30,
    INNER_W * 0.54,
    INNER_H * 0.68,
    460
  );
  bloom.addColorStop(0, 'rgba(182, 255, 206, 0.34)');
  bloom.addColorStop(0.5, 'rgba(92, 204, 134, 0.12)');
  bloom.addColorStop(1, 'rgba(7, 22, 14, 0)');
  g.fillStyle = bloom;
  g.fillRect(0, 0, INNER_W, INNER_H);

  // Soft volumetric sunbeams slanting through canopy
  g.save();
  for (const [rx, rw, op] of [
    [120, 68, 0.08],
    [320, 96, 0.11],
    [540, 82, 0.12],
    [760, 110, 0.09],
  ]) {
    const ray = g.createLinearGradient(rx, 0, rx - 80, POND_Y);
    ray.addColorStop(0, `rgba(185, 255, 198, 0)`);
    ray.addColorStop(0.35, `rgba(185, 255, 198, ${op})`);
    ray.addColorStop(1, `rgba(185, 255, 198, 0.02)`);
    g.fillStyle = ray;
    g.beginPath();
    g.moveTo(rx, 0);
    g.lineTo(rx + rw, 0);
    g.lineTo(rx + rw - 110, POND_Y);
    g.lineTo(rx - 110, POND_Y);
    g.closePath();
    g.fill();
  }
  g.restore();

  cachedBackdrop = c;
  return c;
}

function drawMossParallax(
  ctx: CanvasRenderingContext2D,
  camX: number,
  scenario: number,
  tick: number
): void {
  ctx.drawImage(getForestBackdrop(), 0, 0);

  // Subtle biome tint for deeper Pharloom courses (Bonebottom / Marrow / Deep Docks / Boss)
  if (scenario === 5) {
    ctx.fillStyle = 'rgba(22, 18, 8, 0.18)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 6) {
    ctx.fillStyle = 'rgba(28, 14, 10, 0.24)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 7) {
    ctx.fillStyle = 'rgba(34, 8, 14, 0.28)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 8) {
    ctx.fillStyle = 'rgba(8, 20, 26, 0.22)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  }

  // Far parallax soft canopy bush domes & distant stalactite spires (0.14x)
  const farShift = camX * 0.14;
  const farSpan = 340;
  const farStart = -((farShift % farSpan) + farSpan) % farSpan;
  ctx.save();
  for (let x = farStart - farSpan; x < INNER_W + farSpan; x += farSpan) {
    // Distant silhouetted spire
    ctx.fillStyle = 'rgba(13, 45, 27, 0.58)';
    ctx.beginPath();
    ctx.moveTo(x + 148, POND_Y);
    ctx.quadraticCurveTo(x + 162, 180, x + 174, 62);
    ctx.quadraticCurveTo(x + 186, 180, x + 204, POND_Y);
    ctx.closePath();
    ctx.fill();

    // Lush soft distant moss canopy mounds
    ctx.fillStyle = 'rgba(36, 98, 52, 0.42)';
    ctx.beginPath();
    ctx.arc(x + 80, 125, 76, 0, Math.PI * 2);
    ctx.arc(x + 150, 98, 88, 0, Math.PI * 2);
    ctx.arc(x + 235, 134, 72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(72, 152, 72, 0.22)';
    ctx.beginPath();
    ctx.arc(x + 150, 82, 54, 0, Math.PI * 2);
    ctx.arc(x + 280, 178, 62, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Mid parallax hanging cavern vines & dark mossy tree silhouettes (0.34x)
  const midShift = camX * 0.34;
  const midSpan = 280;
  const midStart = -((midShift % midSpan) + midSpan) % midSpan;
  ctx.save();
  for (let x = midStart - midSpan; x < INNER_W + midSpan; x += midSpan) {
    // Dark silhouetted hanging vine leaves from top canopy
    ctx.strokeStyle = 'rgba(8, 22, 14, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 62, 0);
    ctx.quadraticCurveTo(x + 54, 72, x + 66, 136);
    ctx.moveTo(x + 210, 0);
    ctx.quadraticCurveTo(x + 224, 58, x + 206, 114);
    ctx.stroke();

    // Mossy background column / canopy arch
    ctx.fillStyle = 'rgba(15, 48, 28, 0.65)';
    ctx.beginPath();
    ctx.moveTo(x - 18, 0);
    ctx.quadraticCurveTo(x + 24, 180, x + 6, POND_Y);
    ctx.lineTo(x + 48, POND_Y);
    ctx.quadraticCurveTo(x + 36, 170, x + 66, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Floating luminous yellow-mint forest spores
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const px = ((i * 173 + tick * (0.28 + (i % 3) * 0.14) - camX * 0.55) % (INNER_W + 40) + INNER_W + 40) % (INNER_W + 40) - 20;
    const py = ((i * 97 + Math.sin(tick * 0.03 + i) * 18) % (POND_Y - 30)) + 20;
    const alpha = 0.25 + Math.sin(tick * 0.08 + i * 1.7) * 0.2;
    ctx.fillStyle = i % 3 === 0 ? `rgba(217, 249, 157, ${alpha})` : `rgba(167, 243, 208, ${alpha})`;
    ctx.beginPath();
    ctx.arc(px, py, (i % 2) + 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Glowing emerald water surface & inked lily pads along the cavern floor!
  ctx.save();
  const waterGrad = ctx.createLinearGradient(0, POND_Y, 0, INNER_H);
  waterGrad.addColorStop(0, 'rgba(134, 239, 172, 0.55)');
  waterGrad.addColorStop(0.22, 'rgba(34, 118, 66, 0.72)');
  waterGrad.addColorStop(1, 'rgba(8, 28, 17, 0.94)');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, POND_Y, INNER_W, INNER_H - POND_Y);

  // Shimmering horizon waterline
  ctx.strokeStyle = 'rgba(220, 252, 231, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, POND_Y + 0.5);
  ctx.lineTo(INNER_W, POND_Y + 0.5);
  ctx.stroke();

  // Hand-inked lily pads floating on water
  const lilyShift = camX * 0.85;
  const lilySpan = 190;
  const lilyStart = -((lilyShift % lilySpan) + lilySpan) % lilySpan;
  for (let x = lilyStart - lilySpan; x < INNER_W + lilySpan; x += lilySpan) {
    for (const [ox, oy, rx, ry] of [
      [34, 14, 24, 4.2],
      [112, 24, 34, 5.4],
      [158, 9, 18, 3.2],
    ]) {
      const lx = x + ox;
      const ly = POND_Y + oy;
      ctx.fillStyle = '#244A1E';
      ctx.strokeStyle = '#090D0A';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(163, 230, 53, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(lx, ly - 0.6, rx * 0.82, ry * 0.58, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawChitinLeg(
  ctx: CanvasRenderingContext2D,
  lx: number,
  topY: number,
  lean: number,
  alpha = 1
): void {
  const footY = POND_Y + 26;
  const kneeX = lx + lean * 12;
  const kneeY = topY + (footY - topY) * 0.48;
  const tipX = lx + lean * 24;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Thick black ink silhouette of segmented chitin insect pillar
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(lx, topY + 6);
  ctx.lineTo(kneeX, kneeY);
  ctx.lineTo(tipX, footY);
  ctx.stroke();

  // Slate metallic carapace sheen
  ctx.strokeStyle = '#3B4442';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(lx, topY + 6);
  ctx.lineTo(kneeX, kneeY);
  ctx.lineTo(tipX, footY);
  ctx.stroke();

  // Specular edge ridge
  ctx.strokeStyle = '#808E8A';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(lx - 2, topY + 10);
  ctx.lineTo(kneeX - 2, kneeY - 2);
  ctx.lineTo(tipX - 2, footY - 4);
  ctx.stroke();

  // Joint collar ring
  ctx.fillStyle = '#202624';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(kneeX, kneeY, 8.5, 4.5, 0.1 * lean, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMossCap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  idSeed: number,
  withSprouts: boolean
): void {
  // Draped organic mossy tufts across top edge
  ctx.save();
  const step = 18;
  const count = Math.max(2, Math.floor(w / step));

  // Dark moss shadow lip
  ctx.fillStyle = '#23530D';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x - 2, y + 7);
  for (let i = 0; i <= count; i++) {
    const px = x + (i / count) * w;
    const dip = 7 + ((i * 7 + idSeed) % 5);
    ctx.lineTo(px, y + dip);
  }
  ctx.lineTo(x + w + 2, y + 6);
  ctx.lineTo(x + w, y - 3);
  ctx.lineTo(x, y - 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Vibrant mid-moss cushion puffs
  ctx.fillStyle = '#4B9619';
  for (let i = 0; i < count; i++) {
    const px = x + ((i + 0.5) / count) * w;
    const rad = 7 + ((i * 5 + idSeed) % 4);
    ctx.beginPath();
    ctx.arc(px, y + 1, rad, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit bright chartreuse moss highlights
  ctx.fillStyle = '#7BD42A';
  for (let i = 0; i < count; i++) {
    if ((i + idSeed) % 2 !== 0) continue;
    const px = x + ((i + 0.5) / count) * w;
    ctx.beginPath();
    ctx.arc(px - 1, y - 1.5, 4.8, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Hand-inked curved leaf sprouts growing upward out of the moss
  if (withSprouts && w >= 72) {
    const sproutCount = Math.min(3, Math.floor(w / 110) + 1);
    for (let s = 0; s < sproutCount; s++) {
      const sx = x + 28 + ((s * 97 + idSeed * 31) % Math.max(24, w - 56));
      ctx.strokeStyle = '#080B09';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sx, y - 1);
      ctx.quadraticCurveTo(sx + 2, y - 15, sx + 7, y - 24);
      ctx.stroke();

      ctx.strokeStyle = '#4C8B2B';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      for (const [ang, len] of [
        [-0.7, 9],
        [0.45, 8],
      ]) {
        ctx.save();
        ctx.translate(sx + 4, y - 16);
        ctx.rotate(ang);
        ctx.fillStyle = '#4B8E23';
        ctx.strokeStyle = '#080B09';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(len * 0.5, 0, len * 0.55, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

function drawPlatform(
  ctx: CanvasRenderingContext2D,
  pl: Platform,
  prevPl: Platform | undefined,
  alpha: number,
  tick: number,
  showVectors: boolean
): void {
  const x = prevPl ? lerp(fromFP(prevPl.x), fromFP(pl.x), alpha) : fromFP(pl.x);
  const y = prevPl ? lerp(fromFP(prevPl.y), fromFP(pl.y), alpha) : fromFP(pl.y);
  const w = fromFP(pl.w);
  const h = fromFP(pl.h);

  if (pl.kind === 'moving') {
    const bx = fromFP(pl.baseX) + w * 0.5;
    const by = fromFP(pl.baseY) + h * 0.5;
    const amp = fromFP(pl.amp);
    ctx.save();
    // Luminous white silk guide filament
    ctx.strokeStyle = 'rgba(244, 242, 234, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    if (pl.axis === 'x') {
      ctx.moveTo(bx - amp, by);
      ctx.lineTo(bx + amp, by);
    } else {
      ctx.moveTo(bx, by - amp);
      ctx.lineTo(bx, by + amp);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Bone-chitin suspended slab with moss cap
    ctx.fillStyle = '#48514F';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Ribbed shell notches
    ctx.strokeStyle = 'rgba(10, 14, 12, 0.55)';
    ctx.lineWidth = 1.4;
    for (let rx = x + 16; rx < x + w - 10; rx += 18) {
      ctx.beginPath();
      ctx.moveTo(rx, y + 6);
      ctx.lineTo(rx - 2, y + h - 2);
      ctx.stroke();
    }
    drawMossCap(ctx, x, y, w, pl.id, false);

    if (showVectors && (pl.dx !== 0 || pl.dy !== 0)) {
      drawVectorArrow(ctx, x + w * 0.5, y + h * 0.5, fromFP(pl.dx) * 14, fromFP(pl.dy) * 14, '#4ADE80');
    }
    ctx.restore();
    return;
  }

  if (pl.kind === 'oneway') {
    // Floating Moss Grotto bone-rib ledge (just like the floating ledges in the screenshot!)
    ctx.save();
    ctx.fillStyle = 'rgba(6, 18, 11, 0.36)';
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 6, w, h + 4, 5);
    ctx.fill();

    ctx.fillStyle = '#4E5754';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h + 4, 5);
    ctx.fill();
    ctx.stroke();

    // Segmented chitin shell ribs
    ctx.strokeStyle = '#181E1C';
    ctx.lineWidth = 1.4;
    for (let rx = x + 14; rx < x + w - 10; rx += 15) {
      ctx.beginPath();
      ctx.moveTo(rx, y + 4);
      ctx.lineTo(rx, y + h + 2);
      ctx.stroke();
    }
    drawMossCap(ctx, x, y, w, pl.id, w >= 85);
    ctx.restore();
    return;
  }

  if (pl.kind === 'crumble') {
    if (pl.crumbleState === 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      ctx.restore();
      return;
    }
    const jx = pl.crumbleState === 1 ? (tick % 2 === 0 ? 1 : -1) * 2.2 : 0;
    const jy = pl.crumbleState === 1 ? (tick % 3 === 0 ? 1 : 0) * 1.4 : 0;
    ctx.save();
    ctx.translate(jx, jy);
    ctx.fillStyle = pl.crumbleState === 1 ? '#7C4A22' : '#4A4942';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Glowing amber fissures
    ctx.strokeStyle = pl.crumbleState === 1 ? '#FDE047' : '#C2781A';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.3, y + 2);
    ctx.lineTo(x + w * 0.38, y + h - 2);
    ctx.moveTo(x + w * 0.68, y + 2);
    ctx.lineTo(x + w * 0.6, y + h - 2);
    ctx.stroke();
    drawMossCap(ctx, x, y, w, pl.id, false);
    ctx.restore();
    return;
  }

  // Solid mossy chitin platform — ground decks get iconic giant curved chitin legs reaching into the pond!
  ctx.save();
  const isGroundDeck = y > 260 && y < 440 && h >= 80 && w >= 120;
  if (isGroundDeck) {
    // Background misty second row of legs
    const legStep = 72;
    for (let lx = x + 38; lx < x + w - 28; lx += legStep) {
      drawChitinLeg(ctx, lx + 16, y + 10, -0.35, 0.45);
    }
    // Foreground dark-inked chitin legs
    for (let lx = x + 34; lx < x + w - 24; lx += legStep) {
      drawChitinLeg(ctx, lx, y + 8, 0.45, 1);
    }
  }

  // Main slate/bone stone slab (tapered organic rock underside on ground decks)
  const slabH = isGroundDeck ? 28 : h;
  ctx.fillStyle = '#3F4846';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, slabH, isGroundDeck ? 8 : 4);
  ctx.fill();
  ctx.stroke();

  // Inner carved chitin/bone segments
  ctx.strokeStyle = 'rgba(10, 14, 12, 0.52)';
  ctx.lineWidth = 1.6;
  const segStep = 26;
  for (let rx = x + segStep; rx < x + w - 12; rx += segStep) {
    ctx.beginPath();
    ctx.moveTo(rx, y + 5);
    ctx.lineTo(rx - 2, y + slabH - 3);
    ctx.stroke();
  }

  // Subtle hanging moss vines beneath ground bridges
  if (isGroundDeck) {
    ctx.fillStyle = '#2B6211';
    for (let vx = x + 22; vx < x + w - 22; vx += 34) {
      const vLen = 14 + ((Math.round(vx) + pl.id * 11) % 22);
      ctx.beginPath();
      ctx.moveTo(vx - 4, y + slabH - 2);
      ctx.lineTo(vx, y + slabH + vLen);
      ctx.lineTo(vx + 5, y + slabH - 2);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Top lush Moss Grotto cap + leaf sprouts
  drawMossCap(ctx, x, y, w, pl.id, y > 160);
  ctx.restore();
}

function drawCrate(
  ctx: CanvasRenderingContext2D,
  c: Crate,
  prev: Crate | undefined,
  alpha: number,
  showVectors: boolean
): void {
  if (!c.active) return;
  const x = prev ? lerp(fromFP(prev.x), fromFP(c.x), alpha) : fromFP(c.x);
  const y = prev ? lerp(fromFP(prev.y), fromFP(c.y), alpha) : fromFP(c.y);
  const w = fromFP(c.w);
  const h = fromFP(c.h);
  const speed = Math.abs(fromFP(c.vx));

  ctx.save();
  if (speed > 3.2) {
    const dir = c.vx > 0 ? -1 : 1;
    ctx.strokeStyle = 'rgba(244, 242, 234, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + (dir < 0 ? 0 : w), y + 6);
    ctx.lineTo(x + (dir < 0 ? 0 : w) + dir * speed * 2.4, y + 6);
    ctx.moveTo(x + (dir < 0 ? 0 : w), y + h - 6);
    ctx.lineTo(x + (dir < 0 ? 0 : w) + dir * speed * 1.9, y + h - 6);
    ctx.stroke();
  }

  // Chitin-bound bell barrel / moss crate
  ctx.fillStyle = c.hitFlash > 0 ? '#FFFBEB' : speed > 3.2 ? '#D97706' : '#7C5329';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fill();
  ctx.stroke();

  // White silk cord binding & bronze cross brace
  ctx.strokeStyle = '#E7E5E4';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  ctx.strokeStyle = '#080B09';
  ctx.beginPath();
  ctx.moveTo(x + 5, y + 5);
  ctx.lineTo(x + w - 5, y + h - 5);
  ctx.moveTo(x + w - 5, y + 5);
  ctx.lineTo(x + 5, y + h - 5);
  ctx.stroke();

  // Small moss tuft on crate lid
  ctx.fillStyle = '#5EAE22';
  ctx.fillRect(x + 5, y - 2, w - 10, 4);

  if (showVectors && (Math.abs(c.vx) > 20 || Math.abs(c.vy) > 20)) {
    drawVectorArrow(ctx, x + w * 0.5, y + h * 0.5, fromFP(c.vx) * 6, fromFP(c.vy) * 6, '#FBBF24');
  }
  ctx.restore();
}

function drawHazard(
  ctx: CanvasRenderingContext2D,
  hz: Hazard,
  prev: Hazard | undefined,
  alpha: number,
  tick: number,
  showVectors: boolean
): void {
  const x = prev ? lerp(fromFP(prev.x), fromFP(hz.x), alpha) : fromFP(hz.x);
  const y = prev ? lerp(fromFP(prev.y), fromFP(hz.y), alpha) : fromFP(hz.y);
  const w = fromFP(hz.w);
  const h = fromFP(hz.h);

  if (hz.kind === 'spike') {
    // Tangled dark-inked thorny bramble spikes (pogoable with Down + Slash!)
    const count = Math.max(2, Math.round(w / 10));
    const sw = w / count;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const sx = x + i * sw;
      ctx.beginPath();
      ctx.moveTo(sx - 1, y + h + 1);
      ctx.quadraticCurveTo(sx + sw * 0.25, y + h * 0.35, sx + sw * 0.5, y - 1);
      ctx.quadraticCurveTo(sx + sw * 0.75, y + h * 0.4, sx + sw + 1, y + h + 1);
      ctx.closePath();
      ctx.fillStyle = '#1E2D1B';
      ctx.fill();
      ctx.strokeStyle = '#080B09';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Crimson-rose thorn tip glint
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.moveTo(sx + sw * 0.35, y + 5);
      ctx.lineTo(sx + sw * 0.5, y);
      ctx.lineTo(sx + sw * 0.65, y + 5);
      ctx.closePath();
      ctx.fill();
    }
    if (showVectors) {
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 3, y + 4, w - 6, h - 4);
    }
    ctx.restore();
    return;
  }

  if (hz.kind === 'saw') {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const r = w * 0.5;
    const bcx = fromFP(hz.baseX) + r;
    const bcy = fromFP(hz.baseY) + r;
    const amp = fromFP(hz.amp);

    ctx.save();
    // Silk track cord
    ctx.strokeStyle = 'rgba(244, 242, 234, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (hz.axis === 'x') {
      ctx.moveTo(bcx - amp, bcy);
      ctx.lineTo(bcx + amp, bcy);
    } else {
      ctx.moveTo(bcx, bcy - amp);
      ctx.lineTo(bcx, bcy + amp);
    }
    ctx.stroke();

    // Whirling bone-thorn wheel (pogoable!)
    ctx.translate(cx, cy);
    ctx.rotate((hz.spin / 1024) * Math.PI * 2);
    const teeth = 9;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const rad = i % 2 === 0 ? r + 2.5 : r * 0.68;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = '#C9C4B6';
    ctx.fill();
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = '#9F1239';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Pulsing Spore / Silk Beam Emitter
  const cx = x + w * 0.5;
  ctx.save();
  if (hz.active) {
    const pulse = 0.85 + Math.sin(tick * 1.2) * 0.15;
    ctx.fillStyle = `rgba(225, 29, 72, ${0.26 * pulse})`;
    ctx.fillRect(cx - 11, y, 22, h);
    ctx.fillStyle = '#E11D48';
    ctx.fillRect(cx - 4, y, 8, h);
    ctx.fillStyle = '#FFF1F2';
    ctx.fillRect(cx - 1.6, y, 3.2, h);
  } else if (hz.warning) {
    const left = hz.period - hz.phase;
    const blink = left < 12 ? tick % 2 === 0 : tick % 6 < 3;
    ctx.strokeStyle = blink ? '#FDA4AF' : 'rgba(244, 63, 94, 0.5)';
    ctx.lineWidth = left < 12 ? 2.2 : 1.4;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + h);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 9]);
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + h);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = '#1E2422';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 1.6;
  ctx.fillRect(cx - 9, y - 6, 18, 9);
  ctx.strokeRect(cx - 9, y - 6, 18, 9);
  ctx.fillRect(cx - 9, y + h - 3, 18, 9);
  ctx.strokeRect(cx - 9, y + h - 3, 18, 9);
  ctx.fillStyle = hz.active ? '#FB7185' : hz.warning ? '#FDE047' : '#4ADE80';
  ctx.fillRect(cx - 4, y - 2, 8, 3);
  ctx.restore();
}

function drawDrone(
  ctx: CanvasRenderingContext2D,
  d: Drone,
  prev: Drone | undefined,
  alpha: number,
  tick: number,
  showVectors: boolean
): void {
  if (!d.alive) return;
  const x = prev ? lerp(fromFP(prev.x), fromFP(d.x), alpha) : fromFP(d.x);
  const y = prev ? lerp(fromFP(prev.y), fromFP(d.y), alpha) : fromFP(d.y);
  const w = fromFP(d.w);
  const h = fromFP(d.h);
  const dir = d.vx >= 0 ? 1 : -1;

  ctx.save();
  // Mossy Carapace Beetle Bug!
  const bob = Math.sin(tick * 0.3 + d.id) * 1.1;

  // Tiny bug legs scuttling
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2;
  const scuttle = Math.sin(tick * 0.55 + d.id) * 2.5;
  for (const lx of [x + 6, x + w * 0.5, x + w - 6]) {
    ctx.beginPath();
    ctx.moveTo(lx, y + h - 6);
    ctx.lineTo(lx + scuttle, y + h);
    ctx.stroke();
  }

  // Dark inked beetle carapace
  ctx.fillStyle = '#2A332E';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + w * 0.5, y + h - 5 + bob, w * 0.5, Math.PI, Math.PI * 2);
  ctx.lineTo(x + w, y + h - 4 + bob);
  ctx.lineTo(x, y + h - 4 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Mossy tuft on beetle shell
  ctx.fillStyle = '#5EAE22';
  ctx.beginPath();
  ctx.arc(x + w * 0.5 - dir * 3, y + 6 + bob, 6, Math.PI, Math.PI * 2);
  ctx.fill();

  // Pale bone horn + glowing amber-crimson eye
  ctx.fillStyle = '#E7E5D8';
  ctx.beginPath();
  ctx.moveTo(dir > 0 ? x + w - 3 : x + 3, y + h - 9 + bob);
  ctx.lineTo(dir > 0 ? x + w + 4 : x - 4, y + h - 13 + bob);
  ctx.lineTo(dir > 0 ? x + w - 5 : x + 5, y + h - 6 + bob);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F43F5E';
  ctx.beginPath();
  ctx.arc(dir > 0 ? x + w - 7 : x + 7, y + h - 9 + bob, 2.5, 0, Math.PI * 2);
  ctx.fill();

  if (showVectors) {
    drawVectorArrow(ctx, x + w * 0.5, y + h * 0.5, fromFP(d.vx) * 12, 0, '#FB7185');
  }

  // Deterministic tiered HP + poise bar for armored moss-bugs
  if (d.hp < d.maxHp || d.staggerTicks > 0) {
    const barW = w + 8;
    const bx = x - 4;
    const by = y - 8;
    ctx.fillStyle = 'rgba(6,16,10,0.78)';
    ctx.fillRect(bx, by, barW, 3.5);
    ctx.fillStyle = d.staggerTicks > 0 ? '#FDE047' : '#4ADE80';
    ctx.fillRect(bx, by, barW * Math.max(0, d.hp / d.maxHp), 3.5);
    if (d.staggerTicks > 0) {
      ctx.fillStyle = 'rgba(253,224,71,0.35)';
      ctx.fillRect(bx, by - 3, barW * Math.min(1, d.staggerTicks / 72), 1.5);
    }
  }
  ctx.restore();
}

function drawBoss(
  ctx: CanvasRenderingContext2D,
  b: BossState,
  prev: BossState | null,
  alpha: number,
  tick: number,
  showVectors: boolean
): void {
  if (!b.alive) return;
  const x = prev ? lerp(fromFP(prev.x), fromFP(b.x), alpha) : fromFP(b.x);
  const y = prev ? lerp(fromFP(prev.y), fromFP(b.y), alpha) : fromFP(b.y);
  const w = fromFP(b.w);
  const h = fromFP(b.h);
  const floorY = fromFP(b.floorY);
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  const phaseGlow = b.phase === 3 ? '#FB7185' : b.phase === 2 ? '#F59E0B' : '#4ADE80';
  const isStunned = b.action === 'stunned';
  const isWindup = b.action === 'charge_windup' || b.action === 'leap_windup';
  const shakeX = isWindup ? (tick % 2 === 0 ? 2.5 : -2.5) : 0;
  const flash = b.hitFlashTicks > 0 && tick % 2 === 0;
  const invBlink = b.invulnTicks > 0 && !flash && Math.floor(b.invulnTicks / 4) % 2 === 0;

  ctx.save();

  // Floor telegraphs
  if (b.action === 'charge_windup') {
    const reach = b.facing * 240;
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(cx, y + h - 22);
    ctx.lineTo(cx + reach, y + h - 22);
    ctx.stroke();
    ctx.setLineDash([]);
    drawVectorArrow(ctx, cx + b.facing * 42, y + h - 22, b.facing * 44, 0, '#FB7185');
  } else if (b.action === 'leap_windup' || b.action === 'leap') {
    const tx = fromFP(b.targetX) + w * 0.5;
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(tx, floorY - 2, w * 0.56, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Shadow
  const heightAbove = Math.max(0, floorY - (y + h));
  const shadowScale = Math.max(0.35, 1 - heightAbove / 280);
  ctx.fillStyle = `rgba(6, 16, 10, ${0.42 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(cx, floorY + 2, w * 0.58 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(shakeX, 0);
  if (invBlink) ctx.globalAlpha = 0.65;

  const stride = b.action === 'stalk' || b.action === 'charge' ? Math.sin(tick * 0.36) * 7 : 0;
  const crouch = b.action === 'leap_windup' ? 8 : isStunned ? 5 : 0;

  // Heavy chitin beetle legs
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  for (const [ox, dir] of [
    [16 + stride, -1],
    [w - 16 - stride, 1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x + ox, y + h - 24);
    ctx.lineTo(x + ox + dir * 10, y + h - 10);
    ctx.lineTo(x + ox + dir * 4, y + h);
    ctx.stroke();
  }

  // Twin curved pale bone horns
  ctx.fillStyle = flash ? '#FFFFFF' : '#E5E0D2';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 14 + crouch);
  ctx.quadraticCurveTo(x - 10, y - 4 + crouch, x - 6, y - 18 + crouch);
  ctx.quadraticCurveTo(x + 12, y - 8 + crouch, x + 26, y + 6 + crouch);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + w - 12, y + 14 + crouch);
  ctx.quadraticCurveTo(x + w + 10, y - 4 + crouch, x + w + 6, y - 18 + crouch);
  ctx.quadraticCurveTo(x + w - 12, y - 8 + crouch, x + w - 26, y + 6 + crouch);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Giant rounded Moss Titan carapace body
  ctx.fillStyle = flash ? '#FFFFFF' : '#26332D';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 6 + crouch, w - 4, h - 18 - crouch * 0.4, 20);
  ctx.fill();
  ctx.stroke();

  // Lush moss crest & vulnerable pogo crown weakspot!
  drawMossCap(ctx, x + 12, y + 6 + crouch, w - 24, b.id, false);
  ctx.fillStyle = isStunned ? (tick % 6 < 3 ? '#FDE047' : '#A7F3D0') : phaseGlow;
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(cx, y + 4 + crouch, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating glowing silk-core seal in torso
  ctx.save();
  ctx.translate(cx, y + h - 32 + crouch * 0.3);
  ctx.rotate((b.gearAngle / 1024) * Math.PI * 2);
  ctx.strokeStyle = isStunned ? '#A7F3D0' : phaseGlow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.moveTo(-11, 0);
  ctx.lineTo(11, 0);
  ctx.moveTo(0, -11);
  ctx.lineTo(0, 11);
  ctx.stroke();
  ctx.restore();

  // Deep shadow face mask & luminous eyes
  const eyeShift = b.facing * 5;
  ctx.fillStyle = '#0B100D';
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 18 + crouch, w - 28, 16, 6);
  ctx.fill();
  ctx.fillStyle = isStunned ? '#FDE047' : phaseGlow;
  ctx.beginPath();
  ctx.ellipse(cx - 10 + eyeShift, y + 26 + crouch, 5, 3.2, -0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 10 + eyeShift, y + 26 + crouch, 5, 3.2, 0.2, 0, Math.PI * 2);
  ctx.fill();

  if (isStunned) {
    ctx.globalAlpha = 0.95;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText('▼ POGO / SLASH 2× ▼', cx, y - 20 + Math.sin(tick * 0.4) * 2.5);
  }

  if (showVectors) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#4ADE80';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, y, w, h);
    drawVectorArrow(ctx, cx, cy, fromFP(b.vx) * 7, fromFP(b.vy) * 5, '#4ADE80');
  }

  ctx.restore();
}

function drawBossProjectile(
  ctx: CanvasRenderingContext2D,
  pr: BossProjectile,
  prev: BossProjectile | undefined,
  alpha: number,
  tick: number
): void {
  if (!pr.active) return;
  const x = prev ? lerp(fromFP(prev.x), fromFP(pr.x), alpha) : fromFP(pr.x);
  const y = prev ? lerp(fromFP(prev.y), fromFP(pr.y), alpha) : fromFP(pr.y);
  const w = fromFP(pr.w);
  const h = fromFP(pr.h);
  const dir = pr.vx >= 0 ? 1 : -1;

  ctx.save();
  if (pr.kind === 'shockwave') {
    const pulse = 0.85 + Math.sin(tick * 0.7 + pr.id) * 0.15;
    ctx.fillStyle = '#E11D48';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(dir > 0 ? x + w * 0.75 : x + w * 0.25, y - 3 * pulse);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(x + 5, y + h - 1);
    ctx.lineTo(dir > 0 ? x + w * 0.66 : x + w * 0.34, y + 5);
    ctx.lineTo(x + w - 5, y + h - 1);
    ctx.closePath();
    ctx.fill();
  } else {
    // Glowing spore-silk bolt (can be Needle Parried!)
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.beginPath();
    ctx.ellipse(cx - dir * 5, cy, w * 0.75, h * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FB7185';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFBEB';
    ctx.fillRect(cx - 4 + dir * 2, cy - 2, 8, 4);
  }
  ctx.restore();
}

function drawVectorArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  color: string
): void {
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ex = x + dx;
  const ey = y + dy;
  const ang = Math.atan2(dy, dx);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - Math.cos(ang - 0.5) * 6, ey - Math.sin(ang - 0.5) * 6);
  ctx.lineTo(ex - Math.cos(ang + 0.5) * 6, ey - Math.sin(ang + 0.5) * 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWeaponAttack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: number,
  dir: SlashDir,
  windupTicks: number,
  activeTicks: number,
  maxActiveTicks: number,
  weapon: WeaponId,
  comboStep: number,
  attackKind: AttackKind,
  tick: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  if (weapon === 0) {
    // ── NEEDLE: Narrow high-speed piercing thrust / lance (white + cyan trail) ──
    if (dir === 1) {
      ctx.rotate(-Math.PI / 2);
    } else if (dir === 2) {
      ctx.rotate(facing > 0 ? Math.PI * 0.34 : Math.PI * 0.66);
    } else {
      if (facing < 0) ctx.scale(-1, 1);
      const stepTilt = comboStep === 1 ? -0.07 : comboStep === 2 ? 0.06 : 0;
      ctx.rotate(stepTilt);
    }

    const t = Math.max(0, Math.min(1, activeTicks / Math.max(1, maxActiveTicks)));
    const reach = (comboStep === 2 ? 62 : 56) * (0.72 + 0.28 * Math.sin((1 - t) * Math.PI));
    ctx.globalAlpha = Math.min(1, t * 1.55);

    // Outer cyan plasma wake
    ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(14, -7.5 * t - 1.5);
    ctx.lineTo(reach + 6, 0);
    ctx.lineTo(14, 7.5 * t + 1.5);
    ctx.closePath();
    ctx.fill();

    // Razor-sharp white piercing needle spearhead
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#67E8F9';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(18, -3.4 * t - 0.8);
    ctx.lineTo(reach, 0);
    ctx.lineTo(18, 3.4 * t + 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Parallel high-velocity air-split whiskers
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(8, -6);
    ctx.lineTo(reach - 10, -3);
    ctx.moveTo(8, 6);
    ctx.lineTo(reach - 10, 3);
    if (comboStep === 2) {
      // Finisher twin phantom needle streaks
      ctx.moveTo(12, -10);
      ctx.lineTo(reach - 16, -6);
      ctx.moveTo(12, 10);
      ctx.lineTo(reach - 16, 6);
    }
    ctx.stroke();

    // Piercing 4-point star glint at needle tip
    const tipR = 5 + (1 - t) * 4;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(reach - tipR, 0);
    ctx.lineTo(reach + tipR, 0);
    ctx.moveTo(reach, -tipR * 0.7);
    ctx.lineTo(reach, tipR * 0.7);
    ctx.stroke();

    ctx.restore();
    return;
  }

  if (weapon === 1) {
    // ── THREAD-WHIP: Wide sweeping crescent & lingering crimson/gold silk ribbon ──
    if (dir === 1) {
      ctx.rotate(-Math.PI / 2);
    } else if (dir === 2) {
      ctx.rotate(facing > 0 ? Math.PI * 0.3 : Math.PI * 0.7);
    } else if (facing < 0) {
      ctx.scale(-1, 1);
    }
    if (comboStep % 2 === 1 && dir === 0) {
      ctx.scale(1, -1);
    }

    if (windupTicks > 0) {
      // Brief 1-tick silk coil gather behind shoulder
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-8, -4, 12, 0, Math.PI * 1.6);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const t = Math.max(0, Math.min(1, activeTicks / Math.max(1, maxActiveTicks)));
    const sweepProg = 1 - t;
    ctx.globalAlpha = Math.min(1, t * 1.35);

    // Wide sweeping outer crimson silk ribbon
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.86)';
    ctx.lineWidth = 7 * t + 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(4, 0, 56, -1.24 + sweepProg * 0.22, 1.18);
    ctx.stroke();

    // Braided spun-gold inner filament arc
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 3.5 * t + 1.2;
    ctx.beginPath();
    ctx.arc(2, 0, 50, -1.16, 1.24 - sweepProg * 0.18);
    ctx.stroke();

    // Luminous ivory gossamer thread + inward-curling hook tip (shows pull!)
    const tipAng = -0.9 + sweepProg * 1.85;
    const tipX = 4 + Math.cos(tipAng) * 58;
    const tipY = Math.sin(tipAng) * 42;
    ctx.strokeStyle = '#FFFBEB';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-8, -4);
    ctx.bezierCurveTo(22, -34, 48, 28, tipX, tipY);
    // Inward pull curl at whip tip
    ctx.quadraticCurveTo(tipX - 10, tipY + 8, tipX - 16, tipY - 3);
    ctx.stroke();

    // Barbed gold silk bead at lash tip
    ctx.fillStyle = '#FDE047';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    return;
  }

  // ── BONE-HAMMER: Distinct overhead windup telegraph + heavy crushing slam ──
  void attackKind;
  if (facing < 0 && dir === 0) {
    ctx.scale(-1, 1);
  }

  if (windupTicks > 0) {
    // Overhead Windup Telegraph: giant bone maul hoisted high behind/above horns!
    const charge = 1 - windupTicks / 4;
    const tremble = (tick % 2 === 0 ? 1 : -1) * 1.8;
    ctx.save();
    ctx.translate(tremble, 0);

    // Dashed amber ground-target impact brackets ahead of Weaver
    if (dir === 0) {
      ctx.strokeStyle = `rgba(245, 158, 11, ${0.45 + charge * 0.4})`;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(28, 14, 16 - charge * 4, 0, Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Hoisted shaft + massive chitin-bone maul head overhead
    const raiseAng = -2.15 - charge * 0.25;
    ctx.rotate(raiseAng);
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(30, 0);
    ctx.stroke();
    ctx.strokeStyle = '#A8A29E';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Maul head glowing with amber kinetic charge
    ctx.fillStyle = '#E7E5D8';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(22, -13, 18, 26, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(20, -15, 22, 30);
    ctx.restore();

    ctx.restore();
    return;
  }

  // Active Bone-Hammer Slam!
  const t = Math.max(0, Math.min(1, activeTicks / Math.max(1, maxActiveTicks)));
  ctx.save();
  if (dir === 1) {
    ctx.rotate(-Math.PI / 2);
  } else if (dir === 2) {
    ctx.rotate(Math.PI / 2);
  }

  // Heavy molten-amber & bone shockwave slam arc
  ctx.globalAlpha = Math.min(1, t * 1.45);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
  ctx.lineWidth = 10 * t + 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(6, -2, 38, -1.25, 0.65);
  ctx.stroke();

  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = 4 * t + 1.5;
  ctx.beginPath();
  ctx.arc(8, -2, 42, -1.1, 0.6);
  ctx.stroke();

  // Swung heavy Bone-Hammer shaft & maul head at slam apex
  const slamAng = 0.28 + (1 - t) * 0.14;
  ctx.save();
  ctx.rotate(slamAng);
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 5.2;
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(34, 0);
  ctx.stroke();
  ctx.strokeStyle = '#78716C';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Massive carved pale-bone maul block with moss band
  ctx.fillStyle = '#E7E5D8';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(26, -15, 20, 30, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#5EAE22';
  ctx.fillRect(30, -14, 5, 28);
  ctx.restore();

  // Ground-shatter rock teeth & spore burst at impact zone
  if (t > 0.35 && dir !== 1) {
    ctx.fillStyle = '#D6D3D1';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.4;
    for (const [ox, hSpike] of [
      [28, 11],
      [39, 15],
      [49, 9],
    ]) {
      const sh = hSpike * t;
      ctx.beginPath();
      ctx.moveTo(ox - 4, 15);
      ctx.lineTo(ox + 2, 15 - sh);
      ctx.lineTo(ox + 5, 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.restore();
}

const STYLE_RANK_GLYPHS = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
const STYLE_RANK_COLORS = ['#94A3B8', '#67E8F9', '#4ADE80', '#A7F3D0', '#FDE047', '#FB923C', '#FB7185'];

function drawStyleRankHud(ctx: CanvasRenderingContext2D, state: SimState): void {
  // Never render a ghost Style badge when idle or after the combo/meter expires!
  if (!isStyleHudVisible(state)) return;

  const rank = state.styleRank;
  const color = STYLE_RANK_COLORS[rank];
  const cx = INNER_W - 58;
  const cy = 82;
  const pulse = state.stylePulseTicks > 0 ? 1 + Math.sin(state.stylePulseTicks * 0.55) * 0.09 : 1;
  const nextThreshold = STYLE_THRESHOLDS[rank + 1] ?? 10000;
  const prevThreshold = STYLE_THRESHOLDS[rank] ?? 0;
  const tierProgress =
    rank >= 6
      ? Math.max(0.15, Math.min(1, (state.styleGauge - 6200) / 3800))
      : Math.max(0, Math.min(1, (state.styleGauge - prevThreshold) / Math.max(1, nextThreshold - prevThreshold)));
  const fadeAlpha =
    state.comboActiveTicks < 24
      ? state.comboActiveTicks / 24
      : state.styleGraceTicks === 0 && state.styleGauge < 120
        ? Math.max(0.25, state.styleGauge / 120)
        : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeAlpha));
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);

  // Diegetic inked rank medallion
  ctx.fillStyle = 'rgba(7, 16, 11, 0.84)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Circular tier / decay ring
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tierProgress);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${rank === 6 ? 20 : rank === 5 ? 22 : 25}px "Space Grotesk", sans-serif`;
  ctx.fillStyle = color;
  ctx.fillText(STYLE_RANK_GLYPHS[rank], 0, 1);

  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(244,242,234,0.72)';
  ctx.fillText('STYLE', 0, 44);

  // Combo hit counter beneath medallion
  if (state.styleComboHits >= 1) {
    ctx.font = '900 13px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F4F2EA';
    ctx.strokeStyle = 'rgba(6,16,10,0.9)';
    ctx.lineWidth = 3;
    const label = `${state.styleComboHits} ${state.styleComboHits === 1 ? 'HIT' : 'HITS'}`;
    ctx.strokeText(label, 0, 59);
    ctx.fillText(label, 0, 59);
  }
  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  prev: SimState,
  curr: SimState,
  fx: FxState,
  alpha: number,
  showVectors: boolean
): [number, number] {
  const pp = prev.player;
  const cp = curr.player;
  const rawPx = fromFP(pp.x);
  const rawPy = fromFP(pp.y);
  const rawCx = fromFP(cp.x);
  const rawCy = fromFP(cp.y);
  const teleported = Math.hypot(rawCx - rawPx, rawCy - rawPy) > 80;
  const x = teleported ? rawCx : lerp(rawPx, rawCx, alpha);
  const y = teleported ? rawCy : lerp(rawPy, rawCy, alpha);
  const w = fromFP(cp.w);
  const h = fromFP(cp.h);
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const dashing = cp.dashTicks > 0;
  const binding = cp.bindTicks > 0;
  const blink = cp.invulnTicks > 0 && Math.floor(cp.invulnTicks / 4) % 2 === 0;

  // Flowing crimson ribbon thread behind cloak
  if (fx.scarf.length >= 2) {
    ctx.save();
    ctx.strokeStyle = cp.airDashReady ? 'rgba(217, 56, 72, 0.72)' : 'rgba(148, 163, 184, 0.5)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < fx.scarf.length - 1; i++) {
      ctx.lineWidth = Math.max(1, 3.8 - i * 0.6);
      ctx.beginPath();
      ctx.moveTo(fx.scarf[i].x, fx.scarf[i].y);
      ctx.lineTo(fx.scarf[i + 1].x, fx.scarf[i + 1].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Ground contact shadow
  if (cp.grounded) {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 16, 10, 0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, y + h + 1, w * 0.56 * fx.squashX, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Silksong Bind weaving silk cocoon rings
  if (binding) {
    const prog = 1 - cp.bindTicks / 16;
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(cx, cy, 24 - prog * 10, prog * Math.PI * 2, prog * Math.PI * 2 + Math.PI * 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 18 - prog * 6, -prog * Math.PI * 2, -prog * Math.PI * 2 + Math.PI * 1.3);
    ctx.stroke();
    ctx.restore();
  }

  // Crimson Weaver (Hornet-inspired sprite!)
  ctx.save();
  ctx.translate(cx, y + h);
  const tilt = dashing
    ? cp.facing * 0.24
    : Math.max(-0.14, Math.min(0.14, fromFP(cp.vx) * 0.024));
  ctx.rotate(tilt);
  ctx.scale(fx.squashX * cp.facing, fx.squashY);
  if (blink) ctx.globalAlpha = 0.48;

  // Slender dark-inked legs with animated sprint cycle
  const runAmp = cp.grounded && Math.abs(fromFP(cp.vx)) > 0.5 ? Math.sin(cp.runCycle * 0.14) * 5.2 : 0;
  ctx.strokeStyle = '#080A09';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (!cp.grounded && cp.onWall !== 0) {
    ctx.moveTo(-2, -9);
    ctx.lineTo(-4, -1);
    ctx.moveTo(2, -9);
    ctx.lineTo(4, -2);
  } else {
    ctx.moveTo(-2.5, -10);
    ctx.lineTo(-3 + runAmp, -0.5);
    ctx.moveTo(2.5, -10);
    ctx.lineTo(3 - runAmp, -0.5);
  }
  ctx.stroke();

  // Distinct held weapon silhouette when not mid-swing!
  if (cp.slashWindupTicks === 0 && cp.slashTicks === 0) {
    ctx.save();
    if (cp.weapon === 0) {
      // Held Needle: sleek silver-cyan piercing rapier with ring pommel
      ctx.strokeStyle = '#080A09';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-13, -19);
      ctx.lineTo(17, -8);
      ctx.stroke();
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, -19);
      ctx.lineTo(17, -8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-14.5, -19.5, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#67E8F9';
      ctx.fill();
      ctx.strokeStyle = '#080A09';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (cp.weapon === 1) {
      // Held Thread-Whip: gilded spool handle + trailing crimson/gold silk lash
      const wave = Math.sin(curr.tick * 0.22) * 3;
      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(6, -11);
      ctx.bezierCurveTo(14, -4 + wave, -6, -2 - wave, -17, -9 + wave * 0.6);
      ctx.stroke();
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#080A09';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(6, -11, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Held Bone-Hammer: heavy carved pale-bone & moss maul slung across back
      ctx.strokeStyle = '#080A09';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(6, -8);
      ctx.lineTo(-14, -27);
      ctx.stroke();
      ctx.strokeStyle = '#A8A29E';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.translate(-13, -26);
      ctx.rotate(-0.72);
      ctx.fillStyle = '#E7E5D8';
      ctx.strokeStyle = '#080A09';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-7, -9, 14, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5EAE22';
      ctx.fillRect(-2, -8, 4, 16);
      ctx.restore();
    }
    ctx.restore();
  }

  // Flowing crimson pleated cloak skirt (matching the screenshot's silhouette & folds!)
  const flutter = dashing ? 5 : Math.abs(fromFP(cp.vx)) * 0.65;
  ctx.fillStyle = dashing ? '#EF4444' : '#B92339';
  ctx.strokeStyle = '#080A09';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-4, -19);
  ctx.lineTo(4, -19);
  ctx.quadraticCurveTo(10 + flutter * 0.25, -11, 10 + flutter * 0.3, -6);
  ctx.quadraticCurveTo(2, -4.5, -10 - flutter * 0.65, -7);
  ctx.quadraticCurveTo(-8 - flutter * 0.3, -14, -4, -19);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brighter rose fold highlight on front of cloak
  ctx.fillStyle = '#DA384F';
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(4, -18);
  ctx.quadraticCurveTo(8, -11, 7, -6.5);
  ctx.lineTo(1, -6);
  ctx.closePath();
  ctx.fill();

  // Iconic pale ivory twin-horned curved mask head!
  ctx.fillStyle = '#F7F5EE';
  ctx.strokeStyle = '#080A09';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  // Chin / lower face curve
  ctx.moveTo(-2, -17.5);
  ctx.quadraticCurveTo(7.5, -18, 8, -24.5);
  // Front horn rising up-left
  ctx.quadraticCurveTo(7, -30, 1.5, -36.5);
  ctx.quadraticCurveTo(1.5, -31, 0, -28.5);
  // Back horn rising taller up-left
  ctx.quadraticCurveTo(-4.5, -33.5, -8.5, -39.5);
  ctx.quadraticCurveTo(-9.5, -31.5, -7.5, -24.5);
  ctx.quadraticCurveTo(-7, -18, -2, -17.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dark expressive almond eyes
  ctx.fillStyle = '#080A09';
  ctx.beginPath();
  ctx.ellipse(4.4, -22.5, 1.8, 3.1, 0.2, 0, Math.PI * 2);
  ctx.ellipse(-0.4, -22.2, 1.5, 2.8, 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Distinct active weapon attack (Needle pierce, Whip ribbon sweep, or Hammer windup + slam)
  if (cp.slashWindupTicks > 0 || cp.slashTicks > 0) {
    drawWeaponAttack(
      ctx,
      cx,
      cy,
      cp.facing,
      cp.slashDir,
      cp.slashWindupTicks,
      cp.slashTicks,
      cp.slashMaxTicks,
      cp.weapon,
      cp.slashComboStep,
      cp.slashAttackKind,
      curr.tick
    );
  }

  // Optional physics vectors overlay (includes live weapon hitbox AABB!)
  if (showVectors) {
    ctx.save();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);
    if (cp.slashTicks > 0 && cp.slashWindupTicks === 0) {
      const [hx, hy, hw, hh] = getWeaponHitbox(cp);
      ctx.strokeStyle = cp.weapon === 0 ? '#38BDF8' : cp.weapon === 1 ? '#FBBF24' : '#F97316';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(fromFP(hx), fromFP(hy), fromFP(hw), fromFP(hh));
    }
    drawVectorArrow(ctx, cx, cy, fromFP(cp.vx) * 6.5, fromFP(cp.vy) * 5.2, '#FB7185');
    if (cp.coyoteTicks > 0 && !cp.grounded) {
      ctx.fillStyle = '#FDE047';
      ctx.fillRect(cx - 14, y - 10, (cp.coyoteTicks / COYOTE_TICKS) * 28, 3);
    }
    if (cp.jumpBufferTicks > 0) {
      ctx.fillStyle = '#4ADE80';
      ctx.fillRect(cx - 14, y - 15, (cp.jumpBufferTicks / JUMP_BUFFER_TICKS) * 28, 3);
    }
    ctx.font = '600 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ECFDF5';
    ctx.textAlign = 'center';
    ctx.fillText(`v(${fromFP(cp.vx).toFixed(1)},${fromFP(cp.vy).toFixed(1)})`, cx, y - 19);
    ctx.restore();
  }

  return [cx, cy];
}

function drawSilksongHud(ctx: CanvasRenderingContext2D, state: SimState): void {
  const p = state.player;
  const sx = 24;
  const sy = 26;
  const canBind = p.silk >= BIND_COST && p.hp < p.maxHp;

  ctx.save();

  // Thin pale silk thread connecting the spool to all Mask shards
  const maskStartX = sx + 28;
  const maskStep = 22;
  const threadEndX = maskStartX + (p.maxHp - 1) * maskStep;
  ctx.strokeStyle = 'rgba(244, 242, 234, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(sx + 10, sy);
  ctx.lineTo(threadEndX, sy);
  ctx.stroke();

  // Left circular Silk Spool (burgundy housing + white wound thread fill!)
  const r = 15;
  ctx.fillStyle = '#3D1922';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(sx, sy, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wound silk thread fill ring
  const silkRatio = p.silk / Math.max(1, p.maxSilk);
  if (silkRatio > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r - 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * silkRatio);
    ctx.strokeStyle = canBind ? (state.tick % 16 < 8 ? '#FFFFFF' : '#A7F3D0') : '#F4F2EA';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Spool center screw axle
  ctx.fillStyle = '#6B3B45';
  ctx.strokeStyle = '#080B09';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(sx, sy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Active weapon emblem tucked right under the Silk Spool
  if (p.weapon === 0) {
    ctx.strokeStyle = '#67E8F9';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sx - 10, sy + 24);
    ctx.lineTo(sx + 18, sy + 24);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx - 12, sy + 24, 2.5, 0, Math.PI * 2);
    ctx.stroke();
  } else if (p.weapon === 1) {
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 25);
    ctx.bezierCurveTo(sx - 4, sy + 19, sx + 4, sy + 29, sx + 16, sy + 22);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#A8A29E';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 24);
    ctx.lineTo(sx + 10, sy + 24);
    ctx.stroke();
    ctx.fillStyle = '#E7E5D8';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.2;
    ctx.fillRect(sx + 8, sy + 19, 9, 10);
    ctx.strokeRect(sx + 8, sy + 19, 9, 10);
  }

  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  if (canBind) {
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText('BIND READY [H]', sx + 24, sy + 27);
  } else {
    ctx.fillStyle = p.weapon === 0 ? '#67E8F9' : p.weapon === 1 ? '#FBBF24' : '#FDBA74';
    const wName = p.weapon === 0 ? 'NEEDLE [1]' : p.weapon === 1 ? 'THREAD-WHIP [2]' : 'BONE-HAMMER [3]';
    ctx.fillText(wName, sx + 24, sy + 27);
  }

  // Horned Mask HP Shards strung along the silk thread
  for (let i = 0; i < p.maxHp; i++) {
    const mx = maskStartX + i * maskStep;
    const full = i < p.hp;
    ctx.save();
    ctx.translate(mx, sy);
    ctx.fillStyle = full ? '#F7F5EE' : '#3A1922';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.quadraticCurveTo(8, 5, 7, -3);
    ctx.lineTo(4.5, -10);
    ctx.lineTo(1.5, -4);
    ctx.lineTo(-1.5, -4);
    ctx.lineTo(-4.5, -10);
    ctx.lineTo(-7, -3);
    ctx.quadraticCurveTo(-8, 5, 0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (full) {
      ctx.fillStyle = '#080B09';
      ctx.beginPath();
      ctx.ellipse(-2.5, 0.5, 1.3, 2.3, 0.15, 0, Math.PI * 2);
      ctx.ellipse(2.5, 0.5, 1.3, 2.3, -0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawClutchCaliper(
  ctx: CanvasRenderingContext2D,
  clutch: ClutchMoment,
  currTick: number
): void {
  const dist = Math.abs(currTick - clutch.tick);
  const strength = Math.max(0.25, 1 - dist / 28);
  const accent = clutch.intensity >= 3 ? '#FB7185' : '#FDE047';

  ctx.save();
  ctx.globalAlpha = 0.9 * strength;

  if (clutch.refX !== undefined && clutch.refY !== undefined) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(clutch.x, clutch.y);
    ctx.lineTo(clutch.refX, clutch.refY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(clutch.refX, clutch.refY, 5, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  const r = 26 + (currTick < clutch.tick ? (clutch.tick - currTick) * 1.4 : 0);
  const leg = 8;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(clutch.x - r, clutch.y - r + leg);
  ctx.lineTo(clutch.x - r, clutch.y - r);
  ctx.lineTo(clutch.x - r + leg, clutch.y - r);
  ctx.moveTo(clutch.x + r - leg, clutch.y - r);
  ctx.lineTo(clutch.x + r, clutch.y - r);
  ctx.lineTo(clutch.x + r, clutch.y - r + leg);
  ctx.moveTo(clutch.x + r, clutch.y + r - leg);
  ctx.lineTo(clutch.x + r, clutch.y + r);
  ctx.lineTo(clutch.x + r - leg, clutch.y + r);
  ctx.moveTo(clutch.x - r + leg, clutch.y + r);
  ctx.lineTo(clutch.x - r, clutch.y + r);
  ctx.lineTo(clutch.x - r, clutch.y + r - leg);
  ctx.stroke();

  const tagW = 144;
  const tagH = 30;
  const ty = Math.max(24, clutch.y - r - 38);
  ctx.fillStyle = 'rgba(11, 20, 15, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(clutch.x - tagW * 0.5, ty, tagW, tagH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 10px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#FDE047';
  ctx.fillText(`◆ ${clutch.label}`, clutch.x, ty + 10);
  ctx.font = '600 9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#F4F2EA';
  ctx.fillText(`${clutch.metric} · T-${String(clutch.tick).padStart(4, '0')}`, clutch.x, ty + 21);
  ctx.restore();
}

export function renderPlatformer(
  ctx: CanvasRenderingContext2D,
  prev: SimState,
  curr: SimState,
  fx: FxState,
  opts: RenderOptions
): void {
  const alpha = curr.hitstopTicks > 0 ? 1 : opts.alpha;

  // Deep Moss Grotto dark frame
  ctx.fillStyle = '#07100B';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(INNER_X, INNER_Y, INNER_W, INNER_H, 6);
  ctx.clip();

  ctx.translate(INNER_X + fx.shakeX, INNER_Y + fx.shakeY);

  drawMossParallax(ctx, fx.camX, curr.scenario, curr.tick);

  // Camera transform & clutch slow-mo zoom
  const zoom = fx.camZoom;
  const zoomCenterX = INNER_W * 0.5;
  const zoomCenterY = opts.activeClutch
    ? Math.min(INNER_H - 90, Math.max(90, opts.activeClutch.y))
    : INNER_H * 0.55;
  ctx.save();
  if (Math.abs(zoom - 1) > 0.002) {
    ctx.translate(zoomCenterX, zoomCenterY);
    ctx.scale(zoom, zoom);
    ctx.translate(-zoomCenterX, -zoomCenterY);
  }
  ctx.translate(-fx.camX, 0);

  const prevPlats = new Map<number, Platform>();
  for (let i = 0; i < prev.platforms.length; i++) prevPlats.set(prev.platforms[i].id, prev.platforms[i]);
  const prevCrates = new Map<number, Crate>();
  for (let i = 0; i < prev.crates.length; i++) prevCrates.set(prev.crates[i].id, prev.crates[i]);
  const prevHaz = new Map<number, Hazard>();
  for (let i = 0; i < prev.hazards.length; i++) prevHaz.set(prev.hazards[i].id, prev.hazards[i]);
  const prevDrones = new Map<number, Drone>();
  for (let i = 0; i < prev.drones.length; i++) prevDrones.set(prev.drones[i].id, prev.drones[i]);

  // Subtle world-space diegetic prompts during opening seconds of Moss Grotto
  if (isCourseId(curr.scenario) && (opts.mode === 'playing' || opts.mode === 'start')) {
    ctx.save();
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(220, 252, 231, 0.52)';
    ctx.textAlign = 'center';
    if (curr.tick < 340) {
      ctx.fillText('J / CLICK: NEEDLE SLASH', 268, 342);
    }
    if (curr.scenario === 0) {
      ctx.fillText('DOWN + SLASH: POGO', 658, 294);
    } else if (curr.scenario === 8 && curr.boss && curr.boss.alive) {
      ctx.fillText('SLASH / POGO CROWN · LAUNCH CRATES (2×)', 2286, 174);
    }
    ctx.restore();
  }

  // Boss Vault seal barrier
  if (curr.boss && curr.boss.alive && curr.boss.engaged) {
    const barrierX = fromFP(curr.boss.engageX) - 12;
    ctx.save();
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(barrierX, 248);
    ctx.lineTo(barrierX, 424);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Ancient Bell Shrine Goal Gate
  {
    const gx = fromFP(curr.goal.x);
    const gy = fromFP(curr.goal.y);
    const gw = fromFP(curr.goal.w);
    const gh = fromFP(curr.goal.h);
    const locked = curr.boss !== null && curr.boss.alive;
    if (gx + gw > fx.camX - 40 && gx < fx.camX + INNER_W + 40) {
      ctx.save();
      const pulse = 0.6 + Math.sin(curr.tick * 0.12) * 0.25;
      const glow = ctx.createLinearGradient(gx, gy, gx, gy + gh);
      if (locked) {
        glow.addColorStop(0, 'rgba(225, 29, 72, 0.22)');
        glow.addColorStop(1, 'rgba(225, 29, 72, 0.32)');
      } else {
        glow.addColorStop(0, `rgba(167, 243, 208, ${0.46 * pulse})`);
        glow.addColorStop(1, `rgba(253, 224, 71, ${0.42 * pulse})`);
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.roundRect(gx + 4, gy + 4, gw - 8, gh - 4, [18, 18, 0, 0]);
      ctx.fill();

      ctx.strokeStyle = '#080B09';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(gx, gy, gw, gh, [20, 20, 0, 0]);
      ctx.stroke();

      ctx.strokeStyle = locked ? '#FB7185' : '#A7F3D0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(gx + 2, gy + 2, gw - 4, gh - 2, [18, 18, 0, 0]);
      ctx.stroke();

      if (locked) {
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2;
        for (let by = gy + 22; by < gy + gh - 8; by += 16) {
          ctx.beginPath();
          ctx.moveTo(gx + 5, by);
          ctx.lineTo(gx + gw - 5, by);
          ctx.stroke();
        }
      }
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = locked ? '#FDA4AF' : '#A7F3D0';
      ctx.textAlign = 'center';
      ctx.fillText(locked ? 'SEALED' : 'SHRINE', gx + gw * 0.5, gy - 8);
      ctx.restore();
    }
  }

  // Waystone Checkpoints
  for (let i = 0; i < curr.checkpoints.length; i++) {
    const cp = curr.checkpoints[i];
    const cx = fromFP(cp.x);
    const cy = fromFP(cp.y);
    if (cx < fx.camX - 40 || cx > fx.camX + INNER_W + 40) continue;
    ctx.save();
    ctx.fillStyle = '#3F4846';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx - 7, cy - 42);
    ctx.lineTo(cx, cy - 52);
    ctx.lineTo(cx + 7, cy - 42);
    ctx.lineTo(cx + 10, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing rune lamp inside stone
    ctx.fillStyle = cp.activated ? '#A7F3D0' : '#1E2924';
    ctx.beginPath();
    ctx.arc(cx, cy - 28, cp.activated ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (cp.activated) {
      ctx.fillStyle = 'rgba(167, 243, 208, 0.25)';
      ctx.beginPath();
      ctx.arc(cx, cy - 28, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Platforms (Chitin + Moss)
  for (let i = 0; i < curr.platforms.length; i++) {
    const pl = curr.platforms[i];
    const px = fromFP(pl.x);
    const pw = fromFP(pl.w);
    if (px + pw < fx.camX - 90 || px > fx.camX + INNER_W + 90) continue;
    drawPlatform(ctx, pl, prevPlats.get(pl.id), alpha, curr.tick, opts.showVectors);
  }

  // Mossy Spring-Bell Pads
  for (let i = 0; i < curr.springs.length; i++) {
    const sp = curr.springs[i];
    const sx = fromFP(sp.x);
    const sy = fromFP(sp.y);
    const sw = fromFP(sp.w);
    const sh = fromFP(sp.h);
    if (sx + sw < fx.camX - 30 || sx > fx.camX + INNER_W + 30) continue;
    const bounce = sp.compressTicks > 0 ? Math.sin((sp.compressTicks / 14) * Math.PI) * 9 : 0;
    const topY = sy - bounce;
    ctx.save();
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sx + 8, sy + sh);
    ctx.lineTo(sx + sw - 8, (sy + sh + topY + 5) * 0.5);
    ctx.lineTo(sx + 8, topY + 5);
    ctx.stroke();

    ctx.fillStyle = sp.compressTicks > 0 ? '#F4F2EA' : '#5EEAD4';
    ctx.strokeStyle = '#080B09';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(sx, topY, sw, 7, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Rosary Pearls & Fluttering White Silk Motes (just like bottom-right of screenshot!)
  for (let i = 0; i < curr.shards.length; i++) {
    const sh = curr.shards[i];
    if (sh.taken) continue;
    const sx = fromFP(sh.x);
    const sy = fromFP(sh.y) + Math.sin((sh.spin / 1024) * Math.PI * 2) * 3.8;
    if (sx < fx.camX - 30 || sx > fx.camX + INNER_W + 30) continue;
    ctx.save();
    ctx.translate(sx, sy);
    if (sh.isDashCrystal) {
      // Luminous fluttering white winged Silk Firefly Mote!
      const flap = Math.sin(curr.tick * 0.45 + sh.id) * 0.5;
      ctx.fillStyle = 'rgba(220, 252, 231, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(-4, -3 + flap * 3, 5.5, 2.8, -0.45 + flap * 0.3, 0, Math.PI * 2);
      ctx.ellipse(4, -3 + flap * 3, 5.5, 2.8, 0.45 - flap * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 1, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Glowing warm Rosary Bead
      ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#D93848';
      ctx.strokeStyle = '#080B09';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(-2, -2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Thorny Brambles, Bone Saws & Spore Beams
  for (let i = 0; i < curr.hazards.length; i++) {
    const hz = curr.hazards[i];
    const hx = fromFP(hz.x);
    if (hx < fx.camX - 110 || hx > fx.camX + INNER_W + 110) continue;
    drawHazard(ctx, hz, prevHaz.get(hz.id), alpha, curr.tick, opts.showVectors);
  }

  // Shell Crates
  for (let i = 0; i < curr.crates.length; i++) {
    const c = curr.crates[i];
    const cx = fromFP(c.x);
    if (cx < fx.camX - 50 || cx > fx.camX + INNER_W + 50) continue;
    drawCrate(ctx, c, prevCrates.get(c.id), alpha, opts.showVectors);
  }

  // Mossy Carapace Bugs
  for (let i = 0; i < curr.drones.length; i++) {
    const d = curr.drones[i];
    const dx = fromFP(d.x);
    if (dx < fx.camX - 50 || dx > fx.camX + INNER_W + 50) continue;
    drawDrone(ctx, d, prevDrones.get(d.id), alpha, curr.tick, opts.showVectors);
  }

  // Moss Titan Boss & Projectiles
  if (curr.boss && curr.boss.alive) {
    drawBoss(ctx, curr.boss, prev.boss, alpha, curr.tick, opts.showVectors);
  }
  if (curr.bossProjectiles.length > 0) {
    const prevProjs = new Map<number, BossProjectile>();
    for (let i = 0; i < prev.bossProjectiles.length; i++) {
      prevProjs.set(prev.bossProjectiles[i].id, prev.bossProjectiles[i]);
    }
    for (let i = 0; i < curr.bossProjectiles.length; i++) {
      const pr = curr.bossProjectiles[i];
      drawBossProjectile(ctx, pr, prevProjs.get(pr.id), alpha, curr.tick);
    }
  }

  // Shockwave rings
  for (let i = 0; i < fx.rings.length; i++) {
    const r = fx.rings[i];
    const t = r.life / r.maxLife;
    ctx.save();
    ctx.globalAlpha = t * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.width * (0.4 + 0.6 * t);
    ctx.beginPath();
    ctx.arc(r.x, r.y, Math.max(1, r.radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Crimson dash silhouette afterimages
  for (let i = 0; i < fx.afterimages.length; i++) {
    const a = fx.afterimages[i];
    const t = a.life / a.maxLife;
    ctx.save();
    ctx.globalAlpha = t * 0.38;
    ctx.fillStyle = '#D93848';
    ctx.beginPath();
    ctx.roundRect(a.x, a.y + 4, a.w, a.h - 6, 5);
    ctx.fill();
    ctx.restore();
  }

  // The Crimson Weaver
  drawPlayer(ctx, prev, curr, fx, alpha, opts.showVectors);

  // Particles
  for (let i = 0; i < fx.particles.length; i++) {
    const pt = fx.particles[i];
    const t = pt.life / pt.maxLife;
    const sz = pt.size * (0.35 + 0.65 * t);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle);
    ctx.globalAlpha = Math.min(1, t * 1.2);
    ctx.fillStyle = pt.color;
    if (pt.shape === 'tri') {
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.7, -sz * 0.65);
      ctx.lineTo(-sz * 0.5, sz * 0.7);
      ctx.closePath();
      ctx.fill();
    } else if (pt.shape === 'rect') {
      ctx.fillRect(-sz, -sz * 0.45, sz * 2, sz * 0.9);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Clutch Caliper highlight during Replay / Clutch Reel
  if (opts.mode === 'replay' && opts.activeClutch) {
    drawClutchCaliper(ctx, opts.activeClutch, curr.tick);
  }

  // Floating score & clutch callouts
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < fx.texts.length; i++) {
    const ft = fx.texts[i];
    const fade = ft.life < 0.22 ? ft.life / 0.22 : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = `700 ${ft.size}px "Space Grotesk", sans-serif`;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(6, 16, 10, 0.9)';
    const label = ft.isClutch ? `◆ ${ft.text}` : ft.text;
    ctx.strokeText(label, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(label, ft.x, ft.y);
    if (ft.subtext) {
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.strokeText(ft.subtext, ft.x, ft.y + 13);
      ctx.fillStyle = '#ECFDF5';
      ctx.fillText(ft.subtext, ft.x, ft.y + 13);
    }
    ctx.restore();
  }
  ctx.restore();

  ctx.restore(); // end camera transform

  // Diegetic Silksong top-left Silk Spool + Mask Shards HUD!
  if (opts.mode !== 'start') {
    drawSilksongHud(ctx, curr);
    drawStyleRankHud(ctx, curr);
  }

  // Top-right deterministic telemetry stamp
  ctx.save();
  ctx.font = '600 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  if (opts.mode === 'replay') {
    ctx.fillStyle =
      opts.replayStatus === 'mismatch' ? 'rgba(251, 113, 133, 0.95)' : 'rgba(167, 243, 208, 0.85)';
    ctx.fillText(
      `${opts.reelActive ? 'CLUTCH REEL · ' : ''}${opts.replayStatus === 'mismatch' ? 'DESYNC' : 'CRC OK'} · 0x${formatShortHash(opts.liveHash)}`,
      INNER_W - 12,
      10
    );
  } else {
    ctx.fillStyle = 'rgba(220, 252, 231, 0.55)';
    const tag = !isCourseId(curr.scenario)
      ? `QA 0${curr.scenario}`
      : opts.isAutopilot
        ? `DEMO · ${getCourse(curr.scenario).name.toUpperCase()}`
        : `${getCourse(curr.scenario).number} ${getCourse(curr.scenario).name.toUpperCase()} · S0${curr.sector}`;
    ctx.fillText(
      `${tag} · T-${String(curr.tick).padStart(4, '0')} · 0x${formatShortHash(opts.liveHash)}`,
      INNER_W - 12,
      10
    );
  }
  ctx.restore();

  // Boss HP Gauge
  if (curr.boss && curr.boss.alive && curr.boss.engaged) {
    const b = curr.boss;
    const barW = 340;
    const barH = 38;
    const bx = INNER_W * 0.5 - barW * 0.5;
    const by = INNER_H - barH - 12;
    const accent = b.phase === 3 ? '#FB7185' : b.phase === 2 ? '#F59E0B' : '#4ADE80';

    ctx.save();
    ctx.fillStyle = 'rgba(8, 16, 12, 0.9)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 10px "Space Grotesk", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F4F2EA';
    ctx.fillText(`◆ ${b.name}`, bx + 12, by + 12);

    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = b.action === 'stunned' ? '#A7F3D0' : '#FDE047';
    const stateLabel =
      b.action === 'stunned'
        ? 'STUNNED · 2×'
        : b.action === 'charge_windup' || b.action === 'charge'
          ? 'CHARGE'
          : b.action === 'leap_windup' || b.action === 'leap'
            ? 'SLAM'
            : b.action === 'volley'
              ? 'SPORE VOLLEY'
              : `PHASE 0${b.phase}`;
    ctx.fillText(`${stateLabel} · ${b.hp}/${b.maxHp}`, bx + barW - 12, by + 12);

    const pad = 12;
    const gap = 4;
    const segW = (barW - pad * 2 - gap * (b.maxHp - 1)) / b.maxHp;
    for (let i = 0; i < b.maxHp; i++) {
      const sx = bx + pad + i * (segW + gap);
      ctx.fillStyle = i < b.hp ? accent : 'rgba(255,255,255,0.1)';
      ctx.beginPath();
      ctx.roundRect(sx, by + 22, segW, 9, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Sector / Boss Phase Banner
  if (fx.bannerLife > 0) {
    const a = fx.bannerLife > 1.2 ? (1.45 - fx.bannerLife) / 0.25 : fx.bannerLife < 0.3 ? fx.bannerLife / 0.3 : 1;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.textAlign = 'center';
    ctx.font = '700 22px "Space Grotesk", sans-serif';
    ctx.strokeStyle = 'rgba(6, 16, 10, 0.9)';
    ctx.lineWidth = 5;
    ctx.strokeText(fx.bannerText, INNER_W * 0.5, 58);
    ctx.fillStyle = '#F4F2EA';
    ctx.fillText(fx.bannerText, INNER_W * 0.5, 58);
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText(fx.bannerSub, INNER_W * 0.5, 76);
    ctx.restore();
  }

  // Slow-mo clutch highlight banner in Replay mode
  if (opts.mode === 'replay' && opts.activeClutch) {
    const cl = opts.activeClutch;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 16, 12, 0.9)';
    ctx.strokeStyle = cl.intensity >= 3 ? '#FB7185' : '#FDE047';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(INNER_W * 0.5 - 160, 28, 320, 34, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#FDE047';
    ctx.fillText(`◆ CLUTCH: ${cl.label}  ·  ${cl.metric}`, INNER_W * 0.5, 45);
    ctx.restore();
  }

  // Rim washes
  if (fx.hitFlash > 0) {
    ctx.strokeStyle = `rgba(217, 56, 72, ${fx.hitFlash * 0.65})`;
    ctx.lineWidth = 36;
    ctx.strokeRect(0, 0, INNER_W, INNER_H);
  }
  if (fx.goldFlash > 0) {
    ctx.strokeStyle = `rgba(253, 224, 71, ${fx.goldFlash * 0.42})`;
    ctx.lineWidth = 28;
    ctx.strokeRect(0, 0, INNER_W, INNER_H);
  }
  if (fx.tealFlash > 0) {
    ctx.strokeStyle = `rgba(167, 243, 208, ${fx.tealFlash * 0.45})`;
    ctx.lineWidth = 28;
    ctx.strokeRect(0, 0, INNER_W, INNER_H);
  }

  if (opts.mode === 'replay') {
    ctx.strokeStyle =
      opts.replayStatus === 'mismatch'
        ? 'rgba(251, 113, 133, 0.88)'
        : opts.reelActive
          ? 'rgba(217, 56, 72, 0.82)'
          : 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(2, 2, INNER_W - 4, INNER_H - 4);
    ctx.setLineDash([]);
  }

  ctx.restore(); // end inner clip

  ctx.strokeStyle = 'rgba(134, 239, 172, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(INNER_X - 0.5, INNER_Y - 0.5, INNER_W + 1, INNER_H + 1, 6);
  ctx.stroke();
}
