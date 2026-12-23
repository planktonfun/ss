import { drawScenery, groundColors } from './scenery';
import { getCourse, isCourseId } from './courses';
import { formatShortHash, fromFP } from './fixed';
import { FxState } from './fx';
import { targetSilk } from './silk';
import { STYLE_THRESHOLDS, getSkillHitbox, isStyleHudVisible } from './sim';
import {
  drawPixelAfterimage,
  drawPixelBindCocoon,
  renderSpriteFusionVfx,
} from './spritefusionVfx';
import {
  PX,
  pxBorderRect,
  pxChamferBox,
  pxDashedLine,
  pxDisc,
  pxEllipse,
  pxEllipseRing,
  pxLine,
  pxQuadCurve,
  pxRect,
  pxStepBand,
  pxTopDome,
  pxTri,
  snap,
} from './pixelArt';
import {
  drawPixelBeetle,
  drawPixelBloom,
  drawPixelBossHorn,
  drawPixelFirefly,
  drawPixelRosary,
  drawPixelSawWheel,
  drawPixelSilkKnotSprite,
  drawPixelWeaver,
} from './pixelSprites';
import {
  Skill,
  Scenery,
  SKILL_COLORS,
  BIND_CHANNEL_TICKS,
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
  FLOOR_Y,
  Hazard,
  JUMP_BUFFER_TICKS,
  Platform,
  SimState,
  SlashDir,
  VIEW_H,
  VIEW_W,
  SKILL_NAMES,
  SkillId,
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
let cachedGroveFar: HTMLCanvasElement | null = null;
let cachedGroveMid: HTMLCanvasElement | null = null;
let cachedPondWater: HTMLCanvasElement | null = null;
const chitinLegCache = new Map<string, HTMLCanvasElement>();
const portalDitherCache = new Map<string, HTMLCanvasElement>();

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
  g.imageSmoothingEnabled = false;

  // Clean stepped Moss Grotto cavern strata (no noisy dithering)
  const band1 = Math.round(INNER_H * 0.30);
  const band2 = Math.round(INNER_H * 0.64);
  const band3 = Math.round(INNER_H * 0.86);
  pxStepBand(g, 0, 0, INNER_W, band1, ['#07160E', '#113A22'], 5, PX);
  pxStepBand(g, 0, band1, INNER_W, band2 - band1, ['#113A22', '#287B49'], 6, PX);
  pxStepBand(g, 0, band2, INNER_W, band3 - band2, ['#287B49', '#6AD998'], 5, PX);
  pxStepBand(g, 0, band3, INNER_W, INNER_H - band3, ['#2B7D4B', '#0F2E1C'], 4, PX);

  // Dithered misty pixel bloom behind center-horizon
  const bx = INNER_W * 0.54;
  const by = INNER_H * 0.72;
  g.save();
  g.globalAlpha = 0.22;
  pxDisc(g, bx, by, 210, '#6AD998', undefined, PX);
  g.globalAlpha = 0.26;
  pxDisc(g, bx, by, 120, '#B6FFCE', undefined, PX);
  g.restore();

  // Stepped pixel sunbeams slanting through the canopy
  g.save();
  for (const [rx, rw, op] of [
    [120, 68, 0.09],
    [320, 96, 0.12],
    [540, 82, 0.13],
    [760, 110, 0.10],
  ]) {
    g.globalAlpha = op;
    g.fillStyle = '#B9FFC6';
    for (let y = 0; y < POND_Y; y += PX * 2) {
      const shift = Math.round(((y / POND_Y) * 110) / PX) * PX;
      g.fillRect(snap(rx - shift, PX), y, snap(rw, PX), PX * 2);
    }
  }
  g.restore();

  cachedBackdrop = c;
  return c;
}

const GROVE_FAR_SPAN = 340;
const GROVE_MID_SPAN = 280;
const GROVE_TILE_H = 680;
const POND_DITHER_H = 180;

function getGroveFarTile(): HTMLCanvasElement {
  if (cachedGroveFar) return cachedGroveFar;
  const c = document.createElement('canvas');
  c.width = GROVE_FAR_SPAN;
  c.height = GROVE_TILE_H;
  const g = c.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    // Draw at sx = 0 and wrap +/- GROVE_FAR_SPAN so domes crossing edges tile seamlessly
    for (const sx of [-GROVE_FAR_SPAN, 0, GROVE_FAR_SPAN]) {
      g.globalAlpha = 0.62;
      pxTri(g, sx + 148, GROVE_TILE_H, sx + 174, 62, sx + 204, GROVE_TILE_H, '#0D2D1B', undefined, PX);

      g.globalAlpha = 0.44;
      pxDisc(g, sx + 80, 125, 76, '#246234', undefined, PX);
      pxDisc(g, sx + 150, 98, 88, '#246234', undefined, PX);
      pxDisc(g, sx + 235, 134, 72, '#246234', undefined, PX);

      g.globalAlpha = 0.24;
      pxDisc(g, sx + 150, 82, 54, '#489848', undefined, PX);
      pxDisc(g, sx + 280, 178, 62, '#489848', undefined, PX);
    }
  }
  cachedGroveFar = c;
  return c;
}

function getGroveMidTile(): HTMLCanvasElement {
  if (cachedGroveMid) return cachedGroveMid;
  const c = document.createElement('canvas');
  c.width = GROVE_MID_SPAN;
  c.height = GROVE_TILE_H;
  const g = c.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    for (const sx of [-GROVE_MID_SPAN, 0, GROVE_MID_SPAN]) {
      g.globalAlpha = 0.72;
      pxQuadCurve(g, sx + 62, 0, sx + 54, 72, sx + 66, 136, '#08160E', 1, PX);
      pxQuadCurve(g, sx + 210, 0, sx + 224, 58, sx + 206, 114, '#08160E', 1, PX);
      for (let ly = 24; ly < 110; ly += 22) {
        pxRect(g, sx + 60 + ((ly >> 3) % 2) * 4, ly, PX * 2, PX, '#1C4B2B', PX);
      }

      g.globalAlpha = 0.65;
      pxRect(g, sx + 4, 0, 36, GROVE_TILE_H, '#0F301C', PX);
      pxRect(g, sx + 8, 0, 8, GROVE_TILE_H, '#17462A', PX);
    }
  }
  cachedGroveMid = c;
  return c;
}

function getPondWaterDither(): HTMLCanvasElement {
  if (cachedPondWater) return cachedPondWater;
  const c = document.createElement('canvas');
  c.width = INNER_W;
  c.height = POND_DITHER_H;
  const g = c.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    g.globalAlpha = 0.82;
    pxStepBand(g, 0, 0, INNER_W, POND_DITHER_H, ['#54BD7B', '#227642', '#081C11'], 6, PX);
  }
  cachedPondWater = c;
  return c;
}

function getPortalDither(locked: boolean, w: number, h: number): HTMLCanvasElement {
  const sw = Math.max(PX, snap(w, PX));
  const sh = Math.max(PX, snap(h, PX));
  const key = `${locked ? 'L' : 'O'}:${sw}x${sh}`;
  const hit = portalDitherCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const g = c.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    pxStepBand(g, 0, 0, sw, sh, locked ? ['#E11D48', '#881337'] : ['#A7F3D0', '#FDE047'], 6, PX);
  }
  portalDitherCache.set(key, c);
  return c;
}

function drawMossParallax(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  levelH: number,
  scenario: number,
  tick: number
): void {
  ctx.drawImage(getForestBackdrop(), 0, 0);

  // Subtle biome tint for deeper Pharloom courses
  if (scenario === 5) {
    ctx.fillStyle = 'rgba(22, 18, 8, 0.18)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 6) {
    ctx.fillStyle = 'rgba(28, 14, 10, 0.24)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 7) {
    ctx.fillStyle = 'rgba(34, 8, 14, 0.28)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 11 || scenario === 12) {
    ctx.fillStyle = scenario === 11 ? 'rgba(103, 14, 54, 0.32)' : 'rgba(47, 23, 112, 0.36)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  } else if (scenario === 8) {
    ctx.fillStyle = 'rgba(8, 20, 26, 0.22)';
    ctx.fillRect(0, 0, INNER_W, INNER_H);
  }

  const pondScreenY = snap(levelH <= 540 ? POND_Y : levelH - 44 - camY, PX);
  const canopyShiftY = snap(-camY * 0.22, PX);
  const midShiftY = snap(-camY * 0.38, PX);
  const maxSpireY = Math.min(INNER_H + 80, pondScreenY);

  // Far parallax cached pixel canopy domes & stalactite spires (0.14x)
  const farTile = getGroveFarTile();
  const farStart = -((snap(camX * 0.14, PX) % GROVE_FAR_SPAN + GROVE_FAR_SPAN) % GROVE_FAR_SPAN);
  const farDrawH = Math.min(GROVE_TILE_H, Math.max(PX, maxSpireY - canopyShiftY));
  for (let x = farStart; x < INNER_W; x += GROVE_FAR_SPAN) {
    ctx.drawImage(farTile, 0, 0, GROVE_FAR_SPAN, farDrawH, x, canopyShiftY, GROVE_FAR_SPAN, farDrawH);
  }

  // Mid parallax cached pixel hanging cavern vines & mossy columns (0.34x)
  const midTile = getGroveMidTile();
  const midStart = -((snap(camX * 0.34, PX) % GROVE_MID_SPAN + GROVE_MID_SPAN) % GROVE_MID_SPAN);
  const midTop = Math.min(0, snap(midShiftY * 0.25, PX));
  const midDrawH = Math.min(GROVE_TILE_H, Math.max(PX, maxSpireY - midTop));
  for (let x = midStart; x < INNER_W; x += GROVE_MID_SPAN) {
    ctx.drawImage(midTile, 0, 0, GROVE_MID_SPAN, midDrawH, x, midTop, GROVE_MID_SPAN, midDrawH);
  }

  // Floating luminous pixel spores (batched, no per-particle save/restore)
  ctx.fillStyle = '#D9F99D';
  ctx.globalAlpha = 0.48;
  for (let i = 0; i < 24; i++) {
    const sx = snap(((i * 173 + tick * (0.28 + (i % 3) * 0.14) - camX * 0.55) % (INNER_W + 40) + INNER_W + 40) % (INNER_W + 40) - 20, PX);
    const sy = snap(((i * 97 + Math.sin(tick * 0.03 + i) * 18 - camY * 0.5) % (INNER_H - 30) + INNER_H - 30) % (INNER_H - 30) + 15, PX);
    if (i % 3 !== 0) continue;
    ctx.fillRect(sx, sy, PX, PX);
    if (i % 4 === 0 && ((tick >> 3) + i) % 2 === 0) {
      ctx.fillRect(sx - PX, sy, PX * 3, PX);
      ctx.fillRect(sx, sy - PX, PX, PX * 3);
    }
  }
  ctx.fillStyle = '#A7F3D0';
  for (let i = 0; i < 24; i++) {
    if (i % 3 === 0) continue;
    const sx = snap(((i * 173 + tick * (0.28 + (i % 3) * 0.14) - camX * 0.55) % (INNER_W + 40) + INNER_W + 40) % (INNER_W + 40) - 20, PX);
    const sy = snap(((i * 97 + Math.sin(tick * 0.03 + i) * 18 - camY * 0.5) % (INNER_H - 30) + INNER_H - 30) % (INNER_H - 30) + 15, PX);
    ctx.fillRect(sx, sy, PX, PX);
    if (i % 4 === 0 && ((tick >> 3) + i) % 2 === 0) {
      ctx.fillRect(sx - PX, sy, PX * 3, PX);
      ctx.fillRect(sx, sy - PX, PX, PX * 3);
    }
  }
  ctx.globalAlpha = 1;

  // Pixel-art emerald cavern water surface (cached offscreen dither) & lily pads
  if (pondScreenY < INNER_H) {
    const waterH = Math.min(POND_DITHER_H, INNER_H - pondScreenY);
    const pondImg = getPondWaterDither();
    ctx.drawImage(pondImg, 0, 0, INNER_W, waterH, 0, pondScreenY, INNER_W, waterH);

    // Crisp pixel waterline shimmer
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#DCFCE7';
    ctx.fillRect(0, pondScreenY, INNER_W, PX);
    ctx.globalAlpha = 1;

    // Pixel lily pads floating on water
    const lilyShift = camX * 0.85;
    const lilySpan = 190;
    const lilyStart = -((lilyShift % lilySpan) + lilySpan) % lilySpan;
    for (let x = lilyStart - lilySpan; x < INNER_W + lilySpan; x += lilySpan) {
      for (const [ox, oy, rx, ry] of [
        [34, 14, 24, 4],
        [112, 24, 34, 6],
        [158, 9, 18, 4],
      ]) {
        const lx = snap(x + ox, PX);
        const ly = snap(pondScreenY + oy, PX);
        pxEllipse(ctx, lx, ly, rx, ry, '#244A1E', '#090D0A', PX);
        pxRect(ctx, lx - rx * 0.55, ly - Math.max(PX, ry - PX), rx * 1.1, PX, '#84CC16', PX);
      }
    }
  }
}

function getBakedChitinLeg(h: number, lean: number): { canvas: HTMLCanvasElement; originX: number } {
  const sh = Math.max(24, snap(h, PX));
  const leanKey = Math.round(lean * 20);
  const key = `${sh}:${leanKey}`;
  const originX = 36;
  const hit = chitinLegCache.get(key);
  if (hit) return { canvas: hit, originX };

  const c = document.createElement('canvas');
  c.width = 72;
  c.height = sh + 16;
  const g = c.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    const lx = originX;
    const topY = 4;
    const footY = topY + sh;
    const kneeX = lx + lean * 12;
    const kneeY = topY + sh * 0.48;
    const tipX = lx + lean * 24;

    pxLine(g, lx, topY + 6, kneeX, kneeY, '#080B09', 7, PX);
    pxLine(g, kneeX, kneeY, tipX, footY, '#080B09', 7, PX);
    pxLine(g, lx, topY + 6, kneeX, kneeY, '#3B4442', 4, PX);
    pxLine(g, kneeX, kneeY, tipX, footY, '#3B4442', 4, PX);
    pxLine(g, lx - 2, topY + 10, kneeX - 2, kneeY - 2, '#808E8A', 1, PX);
    pxLine(g, kneeX - 2, kneeY - 2, tipX - 2, footY - 4, '#808E8A', 1, PX);
    pxEllipse(g, kneeX, kneeY, 8, 4, '#202624', '#080B09', PX);
  }
  chitinLegCache.set(key, c);
  return { canvas: c, originX };
}

function drawChitinLeg(
  ctx: CanvasRenderingContext2D,
  lx: number,
  topY: number,
  lean: number,
  alpha = 1,
  pondWorldY = POND_Y
): void {
  const footY = pondWorldY + 26;
  const { canvas, originX } = getBakedChitinLeg(footY - topY, lean);
  if (alpha < 0.99) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(canvas, snap(lx - originX, PX), snap(topY - 4, PX));
    ctx.globalAlpha = 1;
  } else {
    ctx.drawImage(canvas, snap(lx - originX, PX), snap(topY - 4, PX));
  }
}

function drawMossCap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  idSeed: number,
  withSprouts: boolean,
  scenery: Scenery = 'grove'
): void {
  const [shadow, base, highlight] = groundColors[scenery];
  const sx = snap(x, PX);
  const sy = snap(y, PX);
  const sw = snap(w, PX);
  const step = 18;
  const count = Math.max(2, Math.floor(sw / step));

  ctx.save();
  // Stepped overhanging pixel moss shadow skirt + dark bottom pixel rim
  pxRect(ctx, sx, sy - PX, sw, PX * 4, shadow, PX);
  pxRect(ctx, sx - PX, sy + PX * 3, sw + PX * 2, PX, '#080B09', PX);
  for (let i = 0; i < count; i++) {
    const tx = snap(sx + (i / count) * sw, PX);
    const tw = Math.max(PX * 3, snap(sw / count, PX));
    const dip = PX * (1 + ((i * 7 + idSeed) % 3));
    pxRect(ctx, tx + PX, sy + PX * 3, tw - PX * 2, dip, shadow, PX);
    pxRect(ctx, tx + PX, sy + PX * 3 + dip, tw - PX * 2, PX, '#080B09', PX);
  }

  // Pixel-art moss dome tufts
  for (let i = 0; i < count; i++) {
    const mx = sx + ((i + 0.5) / count) * sw;
    const rad = 6 + ((i * 5 + idSeed) % 4);
    pxTopDome(ctx, mx, sy + PX, rad, base, PX);
  }

  // Sunlit bright chartreuse pixel highlights
  for (let i = 0; i < count; i++) {
    if ((i + idSeed) % 2 !== 0) continue;
    const mx = sx + ((i + 0.5) / count) * sw;
    pxTopDome(ctx, mx - PX, sy - PX, 4, highlight, PX);
  }

  // Pixel-art leaf sprouts growing out of moss (fast stepped pixels)
  if (withSprouts && sw >= 72) {
    const sproutCount = Math.min(3, Math.floor(sw / 110) + 1);
    for (let s = 0; s < sproutCount; s++) {
      const lx = snap(sx + 28 + ((s * 97 + idSeed * 31) % Math.max(24, sw - 56)), PX);
      ctx.fillStyle = '#080B09';
      ctx.fillRect(lx - PX, sy - 10, PX * 3, 10);
      ctx.fillRect(lx + PX, sy - 20, PX * 3, 10);
      ctx.fillStyle = base;
      ctx.fillRect(lx, sy - 10, PX, 10);
      ctx.fillRect(lx + PX * 2, sy - 20, PX, 10);
      // Two crisp pixel leaf clusters
      pxBorderRect(ctx, lx - 6, sy - 18, 8, 6, highlight, '#080B09', PX);
      pxBorderRect(ctx, lx + 4, sy - 14, 8, 6, base, '#080B09', PX);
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
  showVectors: boolean,
  scenery: Scenery,
  levelH: number
): void {
  const x = snap(prevPl ? lerp(fromFP(prevPl.x), fromFP(pl.x), alpha) : fromFP(pl.x), PX);
  const y = snap(prevPl ? lerp(fromFP(prevPl.y), fromFP(pl.y), alpha) : fromFP(pl.y), PX);
  const w = snap(fromFP(pl.w), PX);
  const h = snap(fromFP(pl.h), PX);

  if (pl.kind === 'moving') {
    const bx = fromFP(pl.baseX) + w * 0.5;
    const by = fromFP(pl.baseY) + h * 0.5;
    const amp = fromFP(pl.amp);
    ctx.save();
    ctx.globalAlpha = 0.45;
    if (pl.axis === 'x') {
      pxDashedLine(ctx, bx - amp, by, bx + amp, by, '#F4F2EA', 2, 2, 0, PX);
    } else {
      pxDashedLine(ctx, bx, by - amp, bx, by + amp, '#F4F2EA', 2, 2, 0, PX);
    }
    ctx.globalAlpha = 1;

    pxChamferBox(ctx, x, y, w, h, '#48514F', '#080B09', PX);
    // Pixel rib notches & subtle bevel
    for (let rx = x + 16; rx < x + w - 10; rx += 18) {
      pxRect(ctx, rx, y + 6, PX, h - 8, '#181E1C', PX);
    }
    drawMossCap(ctx, x, y, w, pl.id, false, scenery);

    if (showVectors && (pl.dx !== 0 || pl.dy !== 0)) {
      drawVectorArrow(ctx, x + w * 0.5, y + h * 0.5, fromFP(pl.dx) * 14, fromFP(pl.dy) * 14, '#4ADE80');
    }
    ctx.restore();
    return;
  }

  if (pl.kind === 'oneway') {
    ctx.save();
    ctx.globalAlpha = 0.36;
    pxChamferBox(ctx, x + 2, y + 6, w, h + 4, '#06120B', undefined, PX);
    ctx.globalAlpha = 1;

    pxChamferBox(ctx, x, y, w, h + 4, '#4E5754', '#080B09', PX);
    pxRect(ctx, x + PX, y + h, w - PX * 2, PX, '#2D3432', PX);
    for (let rx = x + 14; rx < x + w - 10; rx += 16) {
      pxRect(ctx, rx, y + 4, PX, h - 2, '#181E1C', PX);
    }
    drawMossCap(ctx, x, y, w, pl.id, w >= 85, scenery);
    ctx.restore();
    return;
  }

  if (pl.kind === 'crumble') {
    if (pl.crumbleState === 2) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      pxDashedLine(ctx, x, y, x + w, y, '#86EFAC', 2, 2, 0, PX);
      pxDashedLine(ctx, x, y + h, x + w, y + h, '#86EFAC', 2, 2, 0, PX);
      pxDashedLine(ctx, x, y, x, y + h, '#86EFAC', 2, 2, 0, PX);
      pxDashedLine(ctx, x + w, y, x + w, y + h, '#86EFAC', 2, 2, 0, PX);
      ctx.restore();
      return;
    }
    const jx = pl.crumbleState === 1 ? (tick % 2 === 0 ? PX : -PX) : 0;
    const jy = pl.crumbleState === 1 ? (tick % 3 === 0 ? PX : 0) : 0;
    ctx.save();
    pxChamferBox(ctx, x + jx, y + jy, w, h, pl.crumbleState === 1 ? '#7C4A22' : '#4A4942', '#080B09', PX);
    const crackCol = pl.crumbleState === 1 ? '#FDE047' : '#C2781A';
    pxLine(ctx, x + jx + w * 0.3, y + jy + 2, x + jx + w * 0.38, y + jy + h - 2, crackCol, 1, PX);
    pxLine(ctx, x + jx + w * 0.68, y + jy + 2, x + jx + w * 0.6, y + jy + h - 2, crackCol, 1, PX);
    drawMossCap(ctx, x + jx, y + jy, w, pl.id, false, scenery);
    ctx.restore();
    return;
  }

  // Solid mossy chitin platform — ground decks get pixel chitin legs into the pond!
  ctx.save();
  const pondWorldY = levelH <= 540 ? POND_Y : levelH - 44;
  const isGroundDeck =
    levelH > 540
      ? y + h >= levelH - 4 && h >= 80 && w >= 120
      : y > 260 && y < 440 && h >= 80 && w >= 120;
  if (isGroundDeck) {
    const legStep = 72;
    for (let lx = x + 38; lx < x + w - 28; lx += legStep) {
      drawChitinLeg(ctx, lx + 16, y + 10, -0.35, 0.45, pondWorldY);
    }
    for (let lx = x + 34; lx < x + w - 24; lx += legStep) {
      drawChitinLeg(ctx, lx, y + 8, 0.45, 1, pondWorldY);
    }
  }

  const slabH = isGroundDeck ? 28 : h;
  pxChamferBox(ctx, x, y, w, slabH, '#3F4846', '#080B09', PX);
  // Subtle dark bottom stone shadow & vertical pixel segment seams
  pxRect(ctx, x + PX * 2, y + slabH - PX * 2, w - PX * 4, PX, '#262E2C', PX);
  const segStep = 26;
  for (let rx = x + segStep; rx < x + w - 12; rx += segStep) {
    pxRect(ctx, rx, y + 4, PX, slabH - 8, '#202624', PX);
  }

  if (isGroundDeck) {
    const vineCol = groundColors[scenery][0];
    for (let vx = x + 22; vx < x + w - 22; vx += 34) {
      const vLen = 14 + ((Math.round(vx) + pl.id * 11) % 22);
      pxTri(ctx, vx - 4, y + slabH - 2, vx, y + slabH + vLen, vx + 4, y + slabH - 2, vineCol, undefined, PX);
    }
  }

  drawMossCap(ctx, x, y, w, pl.id, y > 160, scenery);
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
  const x = snap(prev ? lerp(fromFP(prev.x), fromFP(c.x), alpha) : fromFP(c.x), PX);
  const y = snap(prev ? lerp(fromFP(prev.y), fromFP(c.y), alpha) : fromFP(c.y), PX);
  const w = snap(fromFP(c.w), PX);
  const h = snap(fromFP(c.h), PX);
  const speed = Math.abs(fromFP(c.vx));

  ctx.save();
  if (speed > 3.2) {
    const dir = c.vx > 0 ? -1 : 1;
    ctx.globalAlpha = 0.75;
    pxLine(ctx, x + (dir < 0 ? 0 : w), y + 6, x + (dir < 0 ? 0 : w) + dir * speed * 2.4, y + 6, '#F4F2EA', 1, PX);
    pxLine(ctx, x + (dir < 0 ? 0 : w), y + h - 6, x + (dir < 0 ? 0 : w) + dir * speed * 1.9, y + h - 6, '#F4F2EA', 1, PX);
    ctx.globalAlpha = 1;
  }

  const fill = c.hitFlash > 0 ? '#FFFBEB' : speed > 3.2 ? '#D97706' : '#7C5329';
  pxChamferBox(ctx, x, y, w, h, fill, '#080B09', PX);
  pxBorderRect(ctx, x + 4, y + 4, w - 8, h - 8, fill, '#E7E5E4', PX);
  pxLine(ctx, x + 6, y + 6, x + w - 6, y + h - 6, '#080B09', 1, PX);
  pxLine(ctx, x + w - 6, y + 6, x + 6, y + h - 6, '#080B09', 1, PX);
  pxRect(ctx, x + 4, y - PX, w - 8, PX * 2, '#5EAE22', PX);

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
  const x = snap(prev ? lerp(fromFP(prev.x), fromFP(hz.x), alpha) : fromFP(hz.x), PX);
  const y = snap(prev ? lerp(fromFP(prev.y), fromFP(hz.y), alpha) : fromFP(hz.y), PX);
  const w = snap(fromFP(hz.w), PX);
  const h = snap(fromFP(hz.h), PX);

  if (hz.kind === 'spike') {
    const count = Math.max(2, Math.round(w / 10));
    const sw = w / count;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const sx = x + i * sw;
      pxTri(ctx, sx, y + h, sx + sw * 0.5, y, sx + sw, y + h, '#1E2D1B', '#080B09', PX);
      // Crimson-rose thorn tip glint
      pxRect(ctx, sx + sw * 0.5 - PX * 0.5, y + PX, PX, PX * 2, '#E11D48', PX);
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
    const cx = snap(x + w * 0.5, PX);
    const cy = snap(y + h * 0.5, PX);
    const r = w * 0.5;
    const bcx = fromFP(hz.baseX) + r;
    const bcy = fromFP(hz.baseY) + r;
    const amp = fromFP(hz.amp);

    ctx.save();
    ctx.globalAlpha = 0.36;
    if (hz.axis === 'x') {
      pxLine(ctx, bcx - amp, bcy, bcx + amp, bcy, '#F4F2EA', 1, PX);
    } else {
      pxLine(ctx, bcx, bcy - amp, bcx, bcy + amp, '#F4F2EA', 1, PX);
    }
    ctx.globalAlpha = 1;
    const spinFrame = Math.floor((hz.spin / 1024) * 8);
    drawPixelSawWheel(ctx, cx, cy, r, spinFrame);
    ctx.restore();
    return;
  }

  // Pulsing Spore / Silk Beam Emitter (pixel-art housings + beam column)
  const cx = snap(x + w * 0.5, PX);
  ctx.save();
  if (hz.active) {
    ctx.globalAlpha = 0.28;
    pxRect(ctx, cx - 10, y, 20, h, '#E11D48', PX);
    ctx.globalAlpha = 1;
    pxRect(ctx, cx - 4, y, 8, h, '#E11D48', PX);
    pxRect(ctx, cx - 2, y, 4, h, tick % 2 === 0 ? '#FFF1F2' : '#FDA4AF', PX);
  } else if (hz.warning) {
    const left = hz.period - hz.phase;
    const blink = left < 12 ? tick % 2 === 0 : tick % 6 < 3;
    ctx.globalAlpha = blink ? 0.9 : 0.45;
    pxDashedLine(ctx, cx, y, cx, y + h, blink ? '#FDA4AF' : '#F43F5E', 3, 2, tick, PX);
  } else {
    ctx.globalAlpha = 0.24;
    pxDashedLine(ctx, cx, y, cx, y + h, '#A7F3D0', 2, 4, 0, PX);
  }

  ctx.globalAlpha = 1;
  pxBorderRect(ctx, cx - 10, y - 6, 20, 10, '#1E2422', '#080B09', PX);
  pxBorderRect(ctx, cx - 10, y + h - 4, 20, 10, '#1E2422', '#080B09', PX);
  pxRect(ctx, cx - 4, y - 2, 8, PX * 2, hz.active ? '#FB7185' : hz.warning ? '#FDE047' : '#4ADE80', PX);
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
  const x = snap(prev ? lerp(fromFP(prev.x), fromFP(d.x), alpha) : fromFP(d.x), PX);
  const y = snap(prev ? lerp(fromFP(prev.y), fromFP(d.y), alpha) : fromFP(d.y), PX);
  const w = snap(fromFP(d.w), PX);
  const h = snap(fromFP(d.h), PX);
  const dir = d.vx >= 0 ? 1 : -1;

  ctx.save();
  const bob = Math.round(Math.sin(tick * 0.3 + d.id)) * PX * 0.5;
  const scuttleFrame = Math.floor(tick / 6 + d.id);
  drawPixelBeetle(ctx, x, y, w, h, dir, scuttleFrame, bob);

  if (showVectors) {
    drawVectorArrow(ctx, x + w * 0.5, y + h * 0.5, fromFP(d.vx) * 12, 0, '#FB7185');
  }

  // Pixel diamond Stab thread mark
  if (d.markTicks > 0) {
    const mx = snap(x + w * 0.5, PX);
    const my = snap(y - 18, PX);
    pxRect(ctx, mx - PX * 2, my - PX * 2, PX * 4, PX * 4, '#09222C', PX);
    pxRect(ctx, mx - PX * 3, my, PX * 6, PX, SKILL_COLORS[Skill.Stab], PX);
    pxRect(ctx, mx, my - PX * 3, PX, PX * 6, SKILL_COLORS[Skill.Stab], PX);
  }

  // Crisp pixel HP + poise bar
  if (d.hp < d.maxHp || d.staggerTicks > 0) {
    const barW = snap(w + 8, PX);
    const bx = snap(x - 4, PX);
    const by = snap(y - 8, PX);
    pxRect(ctx, bx, by, barW, PX * 2, '#06100A', PX);
    pxRect(ctx, bx, by, Math.max(PX, barW * Math.max(0, d.hp / d.maxHp)), PX * 2, d.staggerTicks > 0 ? '#FDE047' : '#4ADE80', PX);
    if (d.staggerTicks > 0) {
      pxRect(ctx, bx, by - PX * 2, barW * Math.min(1, d.staggerTicks / 72), PX, '#FEF08A', PX);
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
  const x = snap(prev ? lerp(fromFP(prev.x), fromFP(b.x), alpha) : fromFP(b.x), PX);
  const y = snap(prev ? lerp(fromFP(prev.y), fromFP(b.y), alpha) : fromFP(b.y), PX);
  const w = snap(fromFP(b.w), PX);
  const h = snap(fromFP(b.h), PX);
  const floorY = snap(fromFP(b.floorY), PX);
  const cx = snap(x + w * 0.5, PX);
  const cy = snap(y + h * 0.5, PX);

  const phaseGlow = b.warden ? '#E9B5FF' : b.phase === 3 ? '#FB7185' : b.phase === 2 ? '#F59E0B' : '#4ADE80';
  const isStunned = b.action === 'stunned';
  const isWindup = b.action === 'charge_windup' || b.action === 'leap_windup';
  const shakeX = isWindup ? (tick % 2 === 0 ? PX : -PX) : 0;
  const flash = b.hitFlashTicks > 0 && tick % 2 === 0;
  const invBlink = b.invulnTicks > 0 && !flash && Math.floor(b.invulnTicks / 4) % 2 === 0;

  ctx.save();

  // Pixel floor telegraphs
  if (b.action === 'charge_windup') {
    const reach = b.facing * 240;
    ctx.globalAlpha = 0.85;
    pxDashedLine(ctx, cx, y + h - 22, cx + reach, y + h - 22, '#FB7185', 4, 3, tick, PX);
    ctx.globalAlpha = 1;
    drawVectorArrow(ctx, cx + b.facing * 42, y + h - 22, b.facing * 44, 0, '#FB7185');
  } else if (b.action === 'leap_windup' || b.action === 'leap') {
    const tx = fromFP(b.targetX) + w * 0.5;
    ctx.globalAlpha = 0.8;
    pxEllipseRing(ctx, tx, floorY - 2, w * 0.56, 7, '#FB7185', true, PX);
    ctx.globalAlpha = 1;
  }

  // Ground pixel shadow
  const heightAbove = Math.max(0, floorY - (y + h));
  const shadowScale = Math.max(0.35, 1 - heightAbove / 280);
  ctx.globalAlpha = 0.42 * shadowScale;
  pxEllipse(ctx, cx, floorY + 2, w * 0.56 * shadowScale, 6 * shadowScale, '#06100A', undefined, PX);
  ctx.globalAlpha = invBlink ? 0.65 : 1;

  const sx = x + shakeX;
  const scx = cx + shakeX;
  const stride = b.action === 'stalk' || b.action === 'charge' ? Math.round(Math.sin(tick * 0.36) * 3) * PX : 0;
  const crouch = b.action === 'leap_windup' ? 8 : isStunned ? 4 : 0;

  // Heavy articulated pixel chitin legs
  for (const [ox, dir] of [
    [16 + stride, -1],
    [w - 16 - stride, 1],
  ]) {
    pxLine(ctx, sx + ox, y + h - 24, sx + ox + dir * 10, y + h - 10, '#080B09', 5, PX);
    pxLine(ctx, sx + ox + dir * 10, y + h - 10, sx + ox + dir * 4, y + h, '#080B09', 5, PX);
    pxLine(ctx, sx + ox, y + h - 24, sx + ox + dir * 10, y + h - 10, '#3B4442', 2, PX);
  }

  // Twin curved pixel bone horns
  drawPixelBossHorn(ctx, sx - 8, y - 16 + crouch, false, flash);
  drawPixelBossHorn(ctx, sx + w - 16, y - 16 + crouch, true, flash);

  // Giant pixel-bordered Moss Titan / Warden carapace body
  const bodyCol = flash ? '#FFFFFF' : b.warden ? '#49325D' : '#26332D';
  const shadeCol = flash ? '#FFFFFF' : b.warden ? '#311E42' : '#18221D';
  pxChamferBox(ctx, sx + 2, y + 6 + crouch, w - 4, h - 18 - crouch * 0.4, bodyCol, '#080B09', PX);
  // Armored bevel bands
  pxRect(ctx, sx + 6, y + 10 + crouch, w - 12, PX * 2, flash ? '#FFFFFF' : b.warden ? '#664582' : '#3C4E46', PX);
  pxRect(ctx, sx + 6, y + h - 22 + crouch * 0.4, w - 12, PX * 3, shadeCol, PX);

  // Moss crest or Warden pixel spore crown
  if (b.warden) {
    for (let i = -2; i <= 2; i++) {
      const spx = scx + i * 10;
      const spy = y - 16 + Math.abs(i) * 5 + crouch + Math.round(Math.sin(tick * 0.08 + i) * 2);
      pxLine(ctx, scx + i * 6, y + 8 + crouch, spx, spy, '#C084FC', 1, PX);
      pxDisc(ctx, spx, spy, 5 - Math.abs(i) * 0.6, '#F0ABFC', '#170E26', PX);
    }
  } else {
    drawMossCap(ctx, sx + 12, y + 6 + crouch, w - 24, b.id, false);
  }

  // Vulnerable pixel pogo crown weakspot
  pxEllipse(
    ctx,
    scx,
    y + 4 + crouch,
    14,
    5,
    isStunned ? (tick % 6 < 3 ? '#FDE047' : '#A7F3D0') : phaseGlow,
    '#080B09',
    PX
  );

  // Rotating pixel silk-core seal in torso
  const sealCx = scx;
  const sealCy = snap(y + h - 32 + crouch * 0.3, PX);
  const sealCol = isStunned ? '#A7F3D0' : phaseGlow;
  pxEllipseRing(ctx, sealCx, sealCy, 11, 11, sealCol, false, PX);
  const ang = (b.gearAngle / 1024) * Math.PI * 2;
  const dx1 = Math.cos(ang) * 10;
  const dy1 = Math.sin(ang) * 10;
  const dx2 = -dy1;
  const dy2 = dx1;
  pxLine(ctx, sealCx - dx1, sealCy - dy1, sealCx + dx1, sealCy + dy1, sealCol, 1, PX);
  pxLine(ctx, sealCx - dx2, sealCy - dy2, sealCx + dx2, sealCy + dy2, sealCol, 1, PX);

  // Deep pixel visor & glowing eyes
  const eyeShift = b.facing * 4;
  pxChamferBox(ctx, sx + 14, y + 18 + crouch, w - 28, 16, '#0B100D', undefined, PX);
  const eyeCol = isStunned ? '#FDE047' : phaseGlow;
  pxEllipse(ctx, scx - 10 + eyeShift, y + 26 + crouch, 5, 3, eyeCol, undefined, PX);
  pxEllipse(ctx, scx + 10 + eyeShift, y + 26 + crouch, 5, 3, eyeCol, undefined, PX);

  if (isStunned) {
    ctx.globalAlpha = 0.95;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText('▼ POGO / SLASH 2× ▼', scx, y - 20 + Math.sin(tick * 0.4) * 2.5);
  }

  if (showVectors) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#4ADE80';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(sx, y, w, h);
    drawVectorArrow(ctx, scx, cy, fromFP(b.vx) * 7, fromFP(b.vy) * 5, '#4ADE80');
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
  const x = snap(prev ? lerp(fromFP(prev.x), fromFP(pr.x), alpha) : fromFP(pr.x), PX);
  const y = snap(prev ? lerp(fromFP(prev.y), fromFP(pr.y), alpha) : fromFP(pr.y), PX);
  const w = snap(fromFP(pr.w), PX);
  const h = snap(fromFP(pr.h), PX);
  const dir = pr.vx >= 0 ? 1 : -1;

  ctx.save();
  if (pr.kind === 'shockwave') {
    const pulse = 0.85 + Math.sin(tick * 0.7 + pr.id) * 0.15;
    const tipX = dir > 0 ? x + w * 0.75 : x + w * 0.25;
    pxTri(ctx, x, y + h, tipX, y - 3 * pulse, x + w, y + h, '#E11D48', '#080B09', PX);
    pxTri(ctx, x + 4, y + h - 2, dir > 0 ? x + w * 0.66 : x + w * 0.34, y + 6, x + w - 4, y + h - 2, '#FEF08A', undefined, PX);
  } else {
    const cx = snap(x + w * 0.5, PX);
    const cy = snap(y + h * 0.5, PX);
    ctx.globalAlpha = 0.42;
    pxEllipse(ctx, cx - dir * 6, cy, w * 0.65, h * 0.55, pr.vy ? '#D8B4FE' : '#F43F5E', undefined, PX);
    ctx.globalAlpha = 1;
    pxChamferBox(ctx, x, y, w, h, pr.vy ? '#E879F9' : '#FB7185', '#080B09', PX);
    pxRect(ctx, cx - 4 + dir * 2, cy - 2, 8, 4, '#FFFBEB', PX);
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

// The same woven pixel knot marks the next attachment and the active pivot.
function drawSilkKnot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  drawPixelSilkKnotSprite(ctx, x, y, size < 0.7);
}

function drawSilkLine(ctx: CanvasRenderingContext2D, state: SimState, cx: number, cy: number): void {
  const p = state.player;
  const line = p.silkLine ?? targetSilk(state);
  if (!line) return;
  const x = fromFP(line.x);
  const y = fromFP(line.y);
  const angle = Math.atan2(x - cx, cy - y);

  if (p.silkLine) {
    ctx.save();
    const handX = cx + Math.sin(angle) * 14 + Math.cos(angle) * p.facing * 12;
    const handY = cy - Math.cos(angle) * 14 + Math.sin(angle) * p.facing * 12;
    pxLine(ctx, cx, cy, handX, handY, '#080A09', 2, PX);
    pxLine(ctx, x, y, handX, handY, '#301C52', 2, PX);
    pxLine(ctx, x, y, handX, handY, '#FAF5FF', 1, PX);

    // Pixel harmonic ripples & traveling silk sheen dots
    const dx = handX - x;
    const dy = handY - y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const off = side * 3 * Math.sin(t * Math.PI) * Math.sin(t * 32 + state.tick * 0.26);
        pxRect(ctx, x + dx * t + nx * off, y + dy * t + ny * off, PX, PX, '#C4B5FD', PX);
      }
    }
    for (let i = 0; i < 3; i++) {
      const t = ((state.tick + i * 12) % 36) / 36;
      pxRect(ctx, x + dx * (1 - t) - PX, y + dy * (1 - t) - PX, PX * 2, PX * 2, '#FFFFFF', PX);
    }
    ctx.restore();
    drawSilkKnot(ctx, handX, handY, 0.43);
  } else {
    ctx.save();
    ctx.globalAlpha = 0.52;
    pxDashedLine(ctx, cx, cy, x, y, '#DDD6FE', 1, 4, state.tick % 12, PX);
    ctx.restore();
  }
}

function drawSkillAttack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: number,
  dir: SlashDir,
  windupTicks: number,
  activeTicks: number,
  maxActiveTicks: number,
  skill: SkillId,
  comboStep: number,
  tick: number
): void {
  ctx.save();

  if (skill === Skill.Swing) {
    // Twin rotating pixel vortex arcs
    const baseA = tick * 0.24 * facing;
    for (let i = 0; i < 2; i++) {
      const startA = baseA + i * Math.PI;
      for (let s = 0; s < 12; s++) {
        const a = startA - (s / 12) * 2.3;
        const wx = cx + Math.cos(a) * 29;
        const wy = cy + Math.sin(a) * 29;
        ctx.globalAlpha = 0.45;
        pxRect(ctx, wx - PX, wy - PX, PX * 2, PX * 2, '#A78BFA', PX);
        ctx.globalAlpha = 1;
        pxRect(ctx, wx, wy, PX, PX, s < 2 ? '#FFFFFF' : '#EDE9FE', PX);
      }
    }
    ctx.restore();
    return;
  }

  if (skill === Skill.Stab) {
    // Crisp pixel piercing Needle lance
    const ang =
      dir === 1
        ? -Math.PI / 2
        : dir === 2
          ? facing > 0
            ? Math.PI * 0.34
            : Math.PI * 0.66
          : facing < 0
            ? Math.PI + (comboStep === 1 ? 0.07 : comboStep === 2 ? -0.06 : 0)
            : comboStep === 1
              ? -0.07
              : comboStep === 2
                ? 0.06
                : 0;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const perpX = -sin;
    const perpY = cos;
    const t = Math.max(0, Math.min(1, activeTicks / Math.max(1, maxActiveTicks)));
    const reach = (comboStep === 2 ? 62 : 56) * (0.72 + 0.28 * Math.sin((1 - t) * Math.PI));

    ctx.globalAlpha = Math.min(1, t * 1.55);
    pxLine(ctx, cx, cy, cx + cos * reach, cy + sin * reach, '#38BDF8', 3, PX);
    pxLine(ctx, cx + cos * 2, cy + sin * 2, cx + cos * reach, cy + sin * reach, '#FFFFFF', 1, PX);

    // Split-air pixel whiskers
    const wSep = 6;
    pxLine(ctx, cx + cos * 8 + perpX * wSep, cy + sin * 8 + perpY * wSep, cx + cos * (reach - 10) + perpX * 3, cy + sin * (reach - 10) + perpY * 3, '#A5F3FC', 1, PX);
    pxLine(ctx, cx + cos * 8 - perpX * wSep, cy + sin * 8 - perpY * wSep, cx + cos * (reach - 10) - perpX * 3, cy + sin * (reach - 10) - perpY * 3, '#A5F3FC', 1, PX);

    // 4-point pixel tip glint
    const tipX = cx + cos * reach;
    const tipY = cy + sin * reach;
    pxRect(ctx, tipX - PX * 2, tipY, PX * 5, PX, '#FFFFFF', PX);
    pxRect(ctx, tipX, tipY - PX * 2, PX, PX * 5, '#FFFFFF', PX);

    ctx.restore();
    return;
  }

  if (skill === Skill.Slash) {
    const progress = windupTicks ? 0 : 1 - activeTicks / Math.max(1, maxActiveTicks);
    const flipY = dir === 0 && comboStep % 2 === 1 ? -1 : 1;
    const baseRot = dir === 1 ? -Math.PI / 2 : dir === 2 ? Math.PI / 2 : facing < 0 ? Math.PI : 0;
    const dirMul = dir === 0 ? facing : 1;

    if (!windupTicks) {
      // Sweeping golden/ivory pixel crescent
      const steps = 18;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const aLocal = -1.1 + frac * 2.2;
        const aWorld = baseRot + aLocal * flipY * dirMul;
        const taper = Math.sin(frac * Math.PI);
        const outerR = 46;
        const thick = Math.max(1, Math.round(7 * taper));
        for (let k = 0; k < thick; k++) {
          const r = outerR - k * PX;
          const pxPos = cx + Math.cos(aWorld) * r;
          const pyPos = cy + Math.sin(aWorld) * r;
          pxRect(ctx, pxPos, pyPos, PX, PX, k === 0 ? '#FFF7DB' : k <= 2 ? '#FBBF24' : '#D97706', PX);
        }
      }
    }

    // Active pixel needle sweeping along arc
    const needleAng = baseRot + (-1.1 + 2.2 * progress) * flipY * dirMul;
    pxLine(ctx, cx + Math.cos(needleAng) * 6, cy + Math.sin(needleAng) * 6, cx + Math.cos(needleAng) * 50, cy + Math.sin(needleAng) * 50, '#FFFFFF', 2, PX);
    pxRect(ctx, cx + Math.cos(needleAng) * 5 - PX, cy + Math.sin(needleAng) * 5 - PX, PX * 2, PX * 2, '#FBBF24', PX);
  }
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

  if (cp.skill === Skill.Swing) drawSilkLine(ctx, curr, cx, cy);

  // Flowing pixel crimson scarf behind cloak
  if (fx.scarf.length >= 2) {
    ctx.save();
    const scarfCol = cp.airDashReady ? '#D93848' : '#94A3B8';
    ctx.globalAlpha = cp.airDashReady ? 0.85 : 0.65;
    for (let i = 0; i < fx.scarf.length - 1; i++) {
      pxLine(ctx, fx.scarf[i].x, fx.scarf[i].y, fx.scarf[i + 1].x, fx.scarf[i + 1].y, scarfCol, i < 2 ? 2 : 1, PX);
    }
    ctx.restore();
  }

  // Pixel ground contact shadow
  if (cp.grounded) {
    ctx.save();
    ctx.globalAlpha = 0.36;
    pxEllipse(ctx, cx, y + h + 1, w * 0.54 * fx.squashX, 3, '#06100A', undefined, PX);
    ctx.restore();
  }

  // Regen weaves pixel-art silk cocoon rings
  if (binding) {
    const prog = 1 - cp.bindTicks / BIND_CHANNEL_TICKS;
    drawPixelBindCocoon(ctx, cx, cy, prog);
  }

  // Crimson Weaver (Pixel-art sprite!)
  ctx.save();
  const footX = snap(cx, PX);
  const footY = snap(y + h, PX);
  ctx.translate(footX, footY);
  const tilt = cp.silkLine
    ? Math.atan2(fromFP(cp.silkLine.x) - cx, cy - fromFP(cp.silkLine.y)) * 0.5
    : dashing
      ? cp.facing * 0.22
      : Math.max(-0.12, Math.min(0.12, fromFP(cp.vx) * 0.02));
  if (Math.abs(tilt) > 0.05) ctx.rotate(tilt);
  if (Math.abs(fx.squashX - 1) > 0.02 || Math.abs(fx.squashY - 1) > 0.02) {
    ctx.scale(fx.squashX, fx.squashY);
  }
  if (blink) ctx.globalAlpha = 0.48;

  // Pixel legs
  const running = cp.grounded && Math.abs(fromFP(cp.vx)) > 0.5;
  const runAmp = running ? Math.round(Math.sin(cp.runCycle * 0.14) * 2.5) * PX : 0;
  if (cp.silkLine) {
    const f = cp.facing;
    pxLine(ctx, -2 * f, -9, -8 * f, -5, '#080A09', 1, PX);
    pxLine(ctx, 2 * f, -9, 6 * f, -3, '#080A09', 1, PX);
  } else if (!cp.grounded && cp.onWall !== 0) {
    pxLine(ctx, -2, -9, -4, -1, '#080A09', 1, PX);
    pxLine(ctx, 2, -9, 4, -2, '#080A09', 1, PX);
  } else {
    pxLine(ctx, -2, -10, -3 + runAmp, 0, '#080A09', 1, PX);
    pxLine(ctx, 2, -10, 3 - runAmp, 0, '#080A09', 1, PX);
  }

  const holdingNeedle = !cp.silkLine && cp.slashWindupTicks === 0 && cp.slashTicks === 0;
  const runFrame = Math.floor(cp.runCycle * 0.08);
  drawPixelWeaver(ctx, 0, 0, cp.facing, dashing, running, runFrame, holdingNeedle, cp.chargedTicks > 0);

  ctx.restore();

  // Active skill attack
  if (cp.slashWindupTicks > 0 || cp.slashTicks > 0) {
    drawSkillAttack(
      ctx,
      cx,
      cy,
      cp.facing,
      cp.slashDir,
      cp.slashWindupTicks,
      cp.slashTicks,
      cp.slashMaxTicks,
      cp.skill,
      cp.slashComboStep,
      curr.tick
    );
  }

  // Optional physics vectors overlay (includes live skill hitbox AABB!)
  if (showVectors) {
    ctx.save();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);
    if (cp.slashTicks > 0 && cp.slashWindupTicks === 0) {
      const [hx, hy, hw, hh] = getSkillHitbox(cp);
      ctx.strokeStyle = SKILL_COLORS[cp.skill];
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

  ctx.textAlign = 'left';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = SKILL_COLORS[p.skill];
  ctx.fillText(`${p.skill + 1}  ${SKILL_NAMES[p.skill]}`, sx - 8, sy + 32);
  ctx.fillStyle = canBind ? '#A7F3D0' : '#F4F2EA';
  ctx.fillText(`SILK ${p.silk}/${p.maxSilk}`, sx + 66, sy + 32);
  ctx.fillStyle = SKILL_COLORS[p.bindTicks ? Skill.Regen : p.skill];
  ctx.font = '700 10px "JetBrains Mono", monospace';
  const hint = p.bindTicks ? 'REGENERATING…'
    : p.skill === Skill.Swing ? (p.silkLine ? 'RELEASE TO LAUNCH'
      : p.slashBufferTicks ? 'SEEKING ANCHOR…' : 'HOLD TO SWING')
    : p.skill === Skill.Regen ? (p.hp === p.maxHp ? 'LIFE FULL'
      : canBind ? '4 SILK  →  +1 LIFE' : 'NEED 4 SILK')
    : p.chargedTicks ? 'CHARGED  +2 DMG'
    : state.drones.some(d => d.alive && d.markTicks > 0) ? 'SLASH TO LAUNCH' : '';
  if (hint) ctx.fillText(hint, sx - 8, sy + 48);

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
  // Entity ids are local to a room. Never interpolate across a gate.
  if (curr.scenario === 12 && prev.sector !== curr.sector) prev = curr;
  const alpha = curr.hitstopTicks > 0 ? 1 : opts.alpha;

  // Deep Moss Grotto dark frame
  ctx.fillStyle = '#07100B';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(INNER_X, INNER_Y, INNER_W, INNER_H, 6);
  ctx.clip();

  ctx.imageSmoothingEnabled = false;
  ctx.translate(INNER_X + Math.round(fx.shakeX), INNER_Y + Math.round(fx.shakeY));

  const renderCamX = Math.round(fx.camX);
  const renderCamY = Math.round(fx.camY);

  if (curr.scenery === 'grove') drawMossParallax(ctx, renderCamX, renderCamY, curr.levelH, curr.scenario, curr.tick);
  else drawScenery(ctx, curr, renderCamX, INNER_W, INNER_H, renderCamY);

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
  ctx.translate(-renderCamX, -renderCamY);

  const prevPlats = new Map<number, Platform>();
  for (let i = 0; i < prev.platforms.length; i++) prevPlats.set(prev.platforms[i].id, prev.platforms[i]);
  const prevCrates = new Map<number, Crate>();
  for (let i = 0; i < prev.crates.length; i++) prevCrates.set(prev.crates[i].id, prev.crates[i]);
  const prevHaz = new Map<number, Hazard>();
  for (let i = 0; i < prev.hazards.length; i++) prevHaz.set(prev.hazards[i].id, prev.hazards[i]);
  const prevDrones = new Map<number, Drone>();
  for (let i = 0; i < prev.drones.length; i++) prevDrones.set(prev.drones[i].id, prev.drones[i]);

  const livingBoss = curr.bosses.find(b => b.alive);
  // Subtle world-space diegetic prompts during opening seconds of Moss Grotto
  if (isCourseId(curr.scenario) && opts.mode === 'playing') {
    ctx.save();
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(220, 252, 231, 0.52)';
    ctx.textAlign = 'center';
    if (curr.tick < 340 && curr.player.skill !== Skill.Swing && curr.scenario !== 12) {
      const startY = FLOOR_Y[curr.startFloor] || 410;
      ctx.fillText('STAB → SLASH → SWING', 255, startY - 182);
    }
    if (curr.scenario === 0 && curr.player.skill !== Skill.Swing) {
      const thorns = curr.hazards.find(h => h.kind === 'spike' && fromFP(h.w) > 100);
      if (thorns) ctx.fillText('DOWN + NEEDLE · POGO', fromFP(thorns.x + (thorns.w >> 1)), fromFP(thorns.y) - 66);
    } else if (curr.bosses.length === 2 && curr.bosses[1].alive) {
      ctx.fillStyle = '#F5D0FE';
      ctx.fillText('PARRY SPORES TO HIT THE WARDEN', fromFP(curr.bosses[1].engageX) + 457, fromFP(curr.bosses[1].floorY) - 312);
    } else if (curr.scenario === 8 && livingBoss) {
      ctx.fillText('SLASH / POGO CROWN · LAUNCH CRATES (2×)', fromFP(livingBoss.engageX) + 430, fromFP(livingBoss.floorY) - 278);
    }
    ctx.restore();
  }

  // Boss Vault seal barrier
  if (livingBoss?.engaged) {
    const barrierX = fromFP(livingBoss.engageX) - 12;
    const bFloor = fromFP(livingBoss.floorY);
    ctx.save();
    ctx.globalAlpha = 0.72;
    pxDashedLine(ctx, barrierX, bFloor - 176, barrierX, bFloor, '#A7F3D0', 4, 3, curr.tick, PX);
    if (curr.simVersion === 6 && curr.scenario === 11 && livingBoss.warden) {
      const exit = fromFP(livingBoss.arenaMaxX) + 60;
      pxDashedLine(ctx, exit, 0, exit, bFloor, '#A7F3D0', 4, 3, curr.tick, PX);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#F0ABFC';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('SEALED', exit - 44, bFloor - 190);
    }
    ctx.restore();
  }

  // Ancient Bell Shrine Goal Gate (pixel-art arched monolith)
  {
    const gx = snap(fromFP(curr.goal.x), PX);
    const gy = snap(fromFP(curr.goal.y), PX);
    const gw = snap(fromFP(curr.goal.w), PX);
    const gh = snap(fromFP(curr.goal.h), PX);
    const locked = !!livingBoss;
    if (
      gx + gw > fx.camX - 40 &&
      gx < fx.camX + INNER_W + 40 &&
      gy + gh > fx.camY - 40 &&
      gy < fx.camY + INNER_H + 40
    ) {
      ctx.save();
      const pulse = 0.55 + Math.sin(curr.tick * 0.12) * 0.25;
      // Outer stone frame (stepped arch)
      pxRect(ctx, gx + PX * 2, gy, gw - PX * 4, PX * 2, '#080B09', PX);
      pxRect(ctx, gx, gy + PX * 2, gw, gh - PX * 2, '#080B09', PX);
      pxRect(ctx, gx + PX, gy + PX, gw - PX * 2, gh - PX, locked ? '#FB7185' : '#A7F3D0', PX);
      pxRect(ctx, gx + PX * 2, gy + PX * 2, gw - PX * 4, gh - PX * 2, '#0B140F', PX);

      // Cached dithered glowing portal interior
      ctx.globalAlpha = locked ? 0.32 : pulse;
      const portalImg = getPortalDither(locked, gw - PX * 6, gh - PX * 3);
      ctx.drawImage(portalImg, gx + PX * 3, gy + PX * 3);
      ctx.globalAlpha = 1;

      if (locked) {
        for (let by = gy + 22; by < gy + gh - 8; by += 16) {
          pxRect(ctx, gx + PX * 2, by, gw - PX * 4, PX, '#FB7185', PX);
        }
      }
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = locked ? '#FDA4AF' : '#A7F3D0';
      ctx.textAlign = 'center';
      ctx.fillText(locked ? 'SEALED' : curr.scenario === 12 ? `ROOM ${curr.sector + 1} →` : 'SHRINE', gx + gw * 0.5, gy - 8);
      ctx.restore();
    }
  }

  // Waystone Checkpoints (pixel obelisk + glowing rune crystal)
  for (let i = 0; i < curr.checkpoints.length; i++) {
    const cp = curr.checkpoints[i];
    const cx = snap(fromFP(cp.x), PX);
    const cy = snap(fromFP(cp.y), PX);
    if (cx < fx.camX - 40 || cx > fx.camX + INNER_W + 40 || cy < fx.camY - 40 || cy - 60 > fx.camY + INNER_H + 40) continue;
    ctx.save();
    pxBorderRect(ctx, cx - 8, cy - 42, 16, 42, '#3F4846', '#080B09', PX);
    pxTri(ctx, cx - 8, cy - 42, cx, cy - 52, cx + 8, cy - 42, '#3F4846', '#080B09', PX);
    pxRect(ctx, cx - 4, cy - 38, PX, 32, '#5F6B68', PX);

    if (cp.activated) {
      ctx.globalAlpha = 0.28;
      pxDisc(ctx, cx, cy - 28, 12, '#A7F3D0', undefined, PX);
      ctx.globalAlpha = 1;
      pxRect(ctx, cx - PX * 2, cy - 32, PX * 4, PX * 4, '#A7F3D0', PX);
      pxRect(ctx, cx - PX, cy - 30, PX * 2, PX * 2, '#FFFFFF', PX);
    } else {
      pxRect(ctx, cx - PX, cy - 30, PX * 3, PX * 3, '#1E2924', PX);
    }
    ctx.restore();
  }

  // Platforms (Chitin + Moss)
  for (let i = 0; i < curr.platforms.length; i++) {
    const pl = curr.platforms[i];
    const px = fromFP(pl.x);
    const py = fromFP(pl.y);
    const pw = fromFP(pl.w);
    const ph = fromFP(pl.h);
    const padY = pl.kind === 'moving' ? 140 : 60;
    if (
      px + pw < fx.camX - 90 ||
      px > fx.camX + INNER_W + 90 ||
      py + ph < fx.camY - padY ||
      py > fx.camY + INNER_H + padY
    ) {
      continue;
    }
    drawPlatform(ctx, pl, prevPlats.get(pl.id), alpha, curr.tick, opts.showVectors, curr.scenery, curr.levelH);
  }

  // Mossy Spring-Bell Pads
  for (let i = 0; i < curr.springs.length; i++) {
    const sp = curr.springs[i];
    const sx = snap(fromFP(sp.x), PX);
    const sy = snap(fromFP(sp.y), PX);
    const sw = snap(fromFP(sp.w), PX);
    const sh = snap(fromFP(sp.h), PX);
    if (sx + sw < fx.camX - 30 || sx > fx.camX + INNER_W + 30 || sy + sh < fx.camY - 30 || sy > fx.camY + INNER_H + 30) continue;
    const bounce = Math.round(sp.compressTicks > 0 ? Math.sin((sp.compressTicks / 14) * Math.PI) * 9 : 0);
    const topY = sy - bounce;
    ctx.save();
    pxLine(ctx, sx + 8, sy + sh, sx + sw - 8, (sy + sh + topY + 5) * 0.5, '#080B09', 1, PX);
    pxLine(ctx, sx + sw - 8, (sy + sh + topY + 5) * 0.5, sx + 8, topY + 5, '#080B09', 1, PX);
    pxChamferBox(ctx, sx, topY, sw, 8, sp.compressTicks > 0 ? '#F4F2EA' : '#5EEAD4', '#080B09', PX);
    ctx.restore();
  }

  // Rosary Pearls, Winged Silk Fireflies & Gold Blooms (pixel sprites!)
  for (let i = 0; i < curr.shards.length; i++) {
    const sh = curr.shards[i];
    if (sh.taken) continue;
    const sx = snap(fromFP(sh.x), PX);
    const sy = snap(fromFP(sh.y) + Math.sin((sh.spin / 1024) * Math.PI * 2) * 3.8, PX);
    if (sx < fx.camX - 30 || sx > fx.camX + INNER_W + 30 || sy < fx.camY - 30 || sy > fx.camY + INNER_H + 30) continue;
    if (sh.bloom) {
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = '#FFE287';
      ctx.fillRect(sx - 12, sy - 8, 24, 16);
      ctx.fillRect(sx - 8, sy - 12, 16, 24);
      ctx.globalAlpha = 1;
      drawPixelBloom(ctx, sx, sy);
    } else if (sh.isDashCrystal) {
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = '#DCFCE7';
      ctx.fillRect(sx - 10, sy - 6, 20, 12);
      ctx.fillRect(sx - 6, sy - 10, 12, 20);
      ctx.globalAlpha = 1;
      const flapUp = ((curr.tick + sh.id * 3) >> 2) % 2 === 0;
      drawPixelFirefly(ctx, sx, sy, flapUp);
    } else {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(sx - 8, sy - 4, 16, 8);
      ctx.fillRect(sx - 4, sy - 8, 8, 16);
      ctx.globalAlpha = 1;
      drawPixelRosary(ctx, sx, sy);
    }
  }

  // Thorny Brambles, Bone Saws & Spore Beams
  for (let i = 0; i < curr.hazards.length; i++) {
    const hz = curr.hazards[i];
    const hx = fromFP(hz.x);
    const hy = fromFP(hz.y);
    const hh = fromFP(hz.h);
    if (hx < fx.camX - 110 || hx > fx.camX + INNER_W + 110 || hy + hh < fx.camY - 120 || hy > fx.camY + INNER_H + 120) continue;
    drawHazard(ctx, hz, prevHaz.get(hz.id), alpha, curr.tick, opts.showVectors);
  }

  // Shell Crates
  for (let i = 0; i < curr.crates.length; i++) {
    const c = curr.crates[i];
    const cx = fromFP(c.x);
    const cy = fromFP(c.y);
    if (cx < fx.camX - 50 || cx > fx.camX + INNER_W + 50 || cy < fx.camY - 60 || cy > fx.camY + INNER_H + 60) continue;
    drawCrate(ctx, c, prevCrates.get(c.id), alpha, opts.showVectors);
  }

  // Mossy Carapace Bugs
  for (let i = 0; i < curr.drones.length; i++) {
    const d = curr.drones[i];
    const dx = fromFP(d.x);
    const dy = fromFP(d.y);
    if (dx < fx.camX - 50 || dx > fx.camX + INNER_W + 50 || dy < fx.camY - 60 || dy > fx.camY + INNER_H + 60) continue;
    drawDrone(ctx, d, prevDrones.get(d.id), alpha, curr.tick, opts.showVectors);
  }

  // Moss Titan Boss & Projectiles
  for (const boss of curr.bosses) {
    if (boss.alive) drawBoss(ctx, boss, prev.bosses.find(b => b.id === boss.id) ?? null, alpha, curr.tick, opts.showVectors);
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

  // Background Sprite Fusion Pixel VFX (ground dust puffs, shock rings, jump bursts)
  renderSpriteFusionVfx(ctx, fx.pixelVfx, fx.camX, fx.camY, INNER_W, INNER_H, 'back');

  // Legacy shockwave rings (if any)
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

  // Pixel-dithered crimson dash silhouette afterimages
  for (let i = 0; i < fx.afterimages.length; i++) {
    const a = fx.afterimages[i];
    drawPixelAfterimage(ctx, a.x, a.y, a.w, a.h, a.facing, a.life / a.maxLife, a.color);
  }

  // The Crimson Weaver
  drawPlayer(ctx, prev, curr, fx, alpha, opts.showVectors);

  // Foreground Sprite Fusion Pixel VFX (slashes, hit sparks, explosions, sparkles, debris)
  renderSpriteFusionVfx(ctx, fx.pixelVfx, fx.camX, fx.camY, INNER_W, INNER_H, 'front');

  // Legacy particles (if any)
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
  ctx.imageSmoothingEnabled = true;

  // Diegetic Silksong top-left Silk Spool + Mask Shards HUD!
  if (opts.mode !== 'start') {
    drawSilksongHud(ctx, curr);
    drawStyleRankHud(ctx, curr);
    if (curr.scenario === 12 && curr.roomName) {
      const blooms = curr.shards.filter(sh => sh.bloom && sh.taken).length;
      const status = curr.bosses.length
        ? livingBoss ? 'DEFEAT THE GUARDIAN' : 'GATE OPEN'
        : `✿ ${blooms}/3   ·   ${blooms === 3 ? 'COMPLETE' : '+1 MASK'}`;
      ctx.save();
      ctx.fillStyle = '#080B11BE';
      ctx.beginPath();
      ctx.roundRect(INNER_W / 2 - 154, 8, 308, 26, 8);
      ctx.fill();
      ctx.font = 'bold 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F9F6FF';
      ctx.fillText(`${curr.sector}  ${curr.roomName.toUpperCase()}`, INNER_W / 2 - 72, 21);
      ctx.fillStyle = '#FFD466';
      ctx.fillText(status, INNER_W / 2 + 77, 21);
      ctx.restore();
    }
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
      : curr.scenario === 12
        ? `∞  ROOM ${curr.sector} · SEED ${curr.seed}`
      : opts.isAutopilot
        ? `DEMO · ${getCourse(curr.scenario).name.toUpperCase()}`
        : `${getCourse(curr.scenario).number} ${getCourse(curr.scenario).name.toUpperCase()} · S0${curr.sector}`;
    ctx.fillText(
      `${tag} · T-${String(curr.tick).padStart(4, '0')} · 0x${formatShortHash(opts.liveHash)}`,
      INNER_W - 12,
      10
    );
  }
  if (curr.levelH > 540 && opts.mode !== 'start') {
    const pyFoot = fromFP(curr.player.y + curr.player.h);
    const curF = pyFoot > 515 ? 1 : pyFoot > 305 ? 2 : 3;
    const arrow = curr.goalFloor > curF ? '▲' : curr.goalFloor < curF ? '▼' : '→';
    ctx.fillStyle = 'rgba(167, 243, 208, 0.88)';
    ctx.fillText(`FL ${curF} ${arrow} DOOR FL ${curr.goalFloor}`, INNER_W - 12, 24);
  }
  ctx.restore();

  // Boss HP Gauge
  for (const [index, b] of curr.bosses.entries()) {
    if (!b.engaged || !livingBoss) continue;
    const paired = curr.bosses.length === 2;
    const barW = paired ? 302 : 340;
    const barH = 38;
    const bx = INNER_W * 0.5 - barW * 0.5 + (paired ? (index - 0.5) * (barW + 14) : 0);
    const by = INNER_H - barH - 12;
    const accent = !b.alive ? '#64748B' : b.warden ? '#DBA5FF' : b.phase === 3 ? '#FB7185' : b.phase === 2 ? '#F59E0B' : '#4ADE80';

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
    ctx.fillText(b.alive ? `${stateLabel} · ${b.hp}/${b.maxHp}` : 'DEFEATED', bx + barW - 12, by + 12);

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
