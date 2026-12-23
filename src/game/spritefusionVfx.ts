/**
 * Sprite Fusion Free Pixel Art VFX Engine & Sprite-Sheet Baker
 * -----------------------------------------------------------------
 * Pre-bakes Sprite Fusion's open-source procedural Pixel Art VFX presets
 * (https://www.spritefusion.com/pixel-art-vfx via patch-gg/pixelfx, MIT)
 * into cached horizontal sprite-sheet canvases (`front` and optional `back`)
 * so runtime rendering stays locked at 60fps via single `ctx.drawImage()` calls
 * with crisp nearest-neighbor pixel scaling (`imageSmoothingEnabled = false`).
 */

import {
  PAL,
  Painter,
  clearFrame,
  composite,
  createFrame,
} from './pixelfxCore';
import { PIXELFX_PRESETS, PresetId } from './pixelfxPresets';

export type PixelVfxPalette = keyof typeof PAL;

export type PixelVfxKind =
  | PresetId
  | 'slash_arc'
  | 'needle_thrust'
  | 'silk_whip'
  | 'parry_flash'
  | 'dust_puff'
  | 'sparkle_burst'
  | 'energy_nova';

export type PixelVfxLayer = 'back' | 'front' | 'both';

export interface PixelVfx {
  id: number;
  kind: PixelVfxKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  duration: number;
  frames: number;
  pixelSize: number;
  scale: number;
  facing: number;
  dir: number; // 0 = horizontal, 1 = up, 2 = down, 3 = down-diagonal dive
  variant: number;
  palette: PixelVfxPalette;
  seed: number;
  layer: PixelVfxLayer;
  angle?: number;
  inverted?: boolean;
  diamond?: boolean;
  gravity?: number;
}

export type SpawnPixelVfxOpts = Omit<PixelVfx, 'id' | 'age'>;

export const MAX_PIXEL_VFX = 72;

export interface BakedPresetSheet {
  presetId: PresetId;
  palette: PixelVfxPalette;
  fw: number;
  fh: number;
  ox: number;
  oy: number;
  frames: number;
  duration: number;
  hasBack: boolean;
  front: HTMLCanvasElement | null;
  back: HTMLCanvasElement | null;
  nonEmptyFrames: number;
}

const LEGACY_KIND_MAP: Record<string, PresetId> = {
  slash_arc: 'sword_slash',
  needle_thrust: 'thrust',
  silk_whip: 'spin_slash',
  parry_flash: 'parry',
  dust_puff: 'poof',
  sparkle_burst: 'collect_burst',
  energy_nova: 'mana_burst',
};

const DIRECTIONAL_PRESETS = new Set<PresetId>([
  'sword_slash',
  'thrust',
  'hit_spark',
  'dash_gust',
]);

const BAKED_CACHE = new Map<string, BakedPresetSheet>();

let nextVfxId = 1;

export function resolvePresetId(kind: PixelVfxKind): PresetId {
  return LEGACY_KIND_MAP[kind] ?? (kind as PresetId);
}

export function spawnPixelVfx(pool: PixelVfx[], opts: SpawnPixelVfxOpts): void {
  if (pool.length >= MAX_PIXEL_VFX) {
    pool.shift();
  }
  pool.push({
    ...opts,
    id: nextVfxId++,
    age: 0,
  });
}

export function stepPixelVfx(pool: PixelVfx[], dt: number): void {
  for (let i = pool.length - 1; i >= 0; i--) {
    const v = pool[i];
    v.age += dt;
    if (v.age >= v.duration) {
      pool.splice(i, 1);
      continue;
    }
    if (v.gravity) {
      v.vy += v.gravity * dt;
    }
    v.x += v.vx * dt;
    v.y += v.vy * dt;
  }
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function createSheetSurface(width: number, height: number): {
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  imgData: ImageData | null;
} {
  if (typeof document === 'undefined') {
    return { canvas: null, ctx: null, imgData: null };
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { canvas: null, ctx: null, imgData: null };
    }
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx, imgData: null };
  } catch {
    return { canvas: null, ctx: null, imgData: null };
  }
}

function createFrameImageData(
  ctx: CanvasRenderingContext2D | null,
  fw: number,
  fh: number
): ImageData | null {
  if (!ctx) return null;
  try {
    return ctx.createImageData(fw, fh);
  } catch {
    return null;
  }
}

/**
 * Bakes a Sprite Fusion preset + palette pair into a cached horizontal sprite-sheet
 * (`front` and optional `back` HTMLCanvasElements). Safe in headless Node tests.
 */
export function getBakedPreset(kind: PixelVfxKind, palette: PixelVfxPalette): BakedPresetSheet {
  const presetId = resolvePresetId(kind);
  const safePalette: PixelVfxPalette = palette in PAL ? palette : 'fire';
  const cacheKey = `${presetId}:${safePalette}`;
  const cached = BAKED_CACHE.get(cacheKey);
  if (cached) return cached;

  const spec = PIXELFX_PRESETS[presetId];
  const [fw, fh] = spec.size;
  const [ox, oy] = spec.origin;
  const frames = spec.frames;
  const duration = spec.duration;
  const paletteRamp = PAL[safePalette];
  const seed = stableHash(cacheKey);

  const instance = spec.create(paletteRamp, seed);
  const frameBuf = createFrame(fw, fh, -ox, -oy);
  const painter = new Painter(frameBuf);

  const frontSurface = createSheetSurface(fw * frames, fh);
  const frontImg = createFrameImageData(frontSurface.ctx, fw, fh);
  const backSurface = spec.hasBack ? createSheetSurface(fw * frames, fh) : { canvas: null, ctx: null, imgData: null };
  const backImg = spec.hasBack ? createFrameImageData(backSurface.ctx, fw, fh) : null;
  const scratchRgba = new Uint8ClampedArray(fw * fh * 4);

  const maxStep = 1 / 120;
  const tStart = Math.min(0.012, duration * 0.04);
  const tEnd = duration * 0.94;
  let curT = 0;
  let nonEmptyFrames = 0;

  for (let f = 0; f < frames; f++) {
    const targetT =
      frames <= 1
        ? tStart
        : tStart + (f / (frames - 1)) * (tEnd - tStart);
    const delta = Math.max(0, targetT - curT);
    if (delta > 0) {
      const subSteps = Math.max(1, Math.ceil(delta / maxStep));
      const subDt = delta / subSteps;
      for (let s = 0; s < subSteps; s++) {
        instance.update(subDt);
      }
      curT = targetT;
    }

    let frameHasPixels = false;

    if (spec.hasBack && instance.drawBack) {
      clearFrame(frameBuf);
      painter.reset();
      instance.drawBack(painter, curT);
      const outBuf = backImg ? backImg.data : scratchRgba;
      composite(frameBuf, outBuf, 0.95);
      if (backSurface.ctx && backImg) {
        backSurface.ctx.putImageData(backImg, f * fw, 0);
      }
      for (let i = 3; i < outBuf.length; i += 4) {
        if (outBuf[i] > 0) {
          frameHasPixels = true;
          break;
        }
      }
    }

    clearFrame(frameBuf);
    painter.reset();
    instance.draw(painter, curT);
    const frontOut = frontImg ? frontImg.data : scratchRgba;
    composite(frameBuf, frontOut, 0.95);
    if (frontSurface.ctx && frontImg) {
      frontSurface.ctx.putImageData(frontImg, f * fw, 0);
    }
    if (!frameHasPixels) {
      for (let i = 3; i < frontOut.length; i += 4) {
        if (frontOut[i] > 0) {
          frameHasPixels = true;
          break;
        }
      }
    }
    if (frameHasPixels) {
      nonEmptyFrames++;
    }
  }

  const sheet: BakedPresetSheet = {
    presetId,
    palette: safePalette,
    fw,
    fh,
    ox,
    oy,
    frames,
    duration,
    hasBack: spec.hasBack,
    front: frontSurface.canvas,
    back: backSurface.canvas,
    nonEmptyFrames,
  };

  BAKED_CACHE.set(cacheKey, sheet);
  return sheet;
}

export function clearBakedVfxCache(): void {
  BAKED_CACHE.clear();
}

export function warmCommonVfxSheets(): void {
  const common: ReadonlyArray<readonly [PresetId, PixelVfxPalette]> = [
    ['sword_slash', 'crimson'],
    ['sword_slash', 'gold'],
    ['thrust', 'cyan'],
    ['spin_slash', 'silk'],
    ['hit_spark', 'gold'],
    ['hit_spark', 'cyan'],
    ['crit_hit', 'gold'],
    ['parry', 'gold'],
    ['poof', 'dust'],
    ['dash_gust', 'crimson'],
    ['collect_burst', 'gold'],
    ['collect_burst', 'cyan'],
    ['explosion', 'fire'],
    ['explosion', 'crimson'],
    ['heal', 'emerald'],
    ['shock_ring', 'emerald'],
    ['shock_ring', 'crimson'],
    ['debris', 'gold'],
    ['debris', 'dust'],
  ];
  for (let i = 0; i < common.length; i++) {
    getBakedPreset(common[i][0], common[i][1]);
  }
}

function computeOrientation(v: PixelVfx, presetId: PresetId): {
  rot: number;
  flipX: number;
  flipY: number;
} {
  const invY = v.inverted ? -1 : 1;
  const directional = DIRECTIONAL_PRESETS.has(presetId);

  if (!directional) {
    return {
      rot: 0,
      flipX: v.facing < 0 ? -1 : 1,
      flipY: 1,
    };
  }

  if (v.angle !== undefined) {
    return {
      rot: v.angle,
      flipX: 1,
      flipY: invY,
    };
  }

  if (v.dir === 1) {
    return {
      rot: -Math.PI * 0.5,
      flipX: 1,
      flipY: (v.facing < 0 ? -1 : 1) * invY,
    };
  }

  if (v.dir === 2) {
    return {
      rot: Math.PI * 0.5,
      flipX: 1,
      flipY: (v.facing < 0 ? -1 : 1) * invY,
    };
  }

  if (v.dir === 3) {
    return {
      rot: v.facing >= 0 ? Math.PI * 0.34 : Math.PI * 0.66,
      flipX: 1,
      flipY: v.facing < 0 ? -invY : invY,
    };
  }

  return {
    rot: 0,
    flipX: v.facing < 0 ? -1 : 1,
    flipY: invY,
  };
}

/**
 * Draws all active Sprite Fusion VFX belonging to `layer` ('back' | 'front')
 * using cached sprite-sheet canvases and nearest-neighbor scaling.
 */
export function renderSpriteFusionVfx(
  ctx: CanvasRenderingContext2D,
  pool: PixelVfx[],
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
  layer: 'back' | 'front'
): void {
  if (pool.length === 0) return;

  const minX = camX - 180;
  const maxX = camX + viewW + 180;
  const minY = camY - 180;
  const maxY = camY + viewH + 180;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (let i = 0; i < pool.length; i++) {
    const v = pool[i];
    if (v.layer !== 'both' && v.layer !== layer) continue;
    if (v.x < minX || v.x > maxX || v.y < minY || v.y > maxY) continue;

    const sheet = getBakedPreset(v.kind, v.palette);
    const canvas =
      v.layer === 'both'
        ? layer === 'back'
          ? sheet.back
          : sheet.front
        : layer === 'back'
          ? sheet.back ?? sheet.front
          : sheet.front;

    if (!canvas) continue;

    const rawT = Math.max(0, Math.min(0.9999, v.age / Math.max(0.001, v.duration)));
    const frameIdx = Math.min(sheet.frames - 1, Math.floor(rawT * sheet.frames));
    const px = Math.max(1, v.pixelSize);
    const sc = Math.max(0.45, v.scale) * px;
    const { rot, flipX, flipY } = computeOrientation(v, sheet.presetId);

    const drawX = Math.round(v.x);
    const drawY = Math.round(v.y);

    ctx.save();
    ctx.translate(drawX, drawY);
    if (rot !== 0) {
      ctx.rotate(rot);
    }
    ctx.scale(sc * flipX, sc * flipY);
    ctx.drawImage(
      canvas,
      frameIdx * sheet.fw,
      0,
      sheet.fw,
      sheet.fh,
      -sheet.ox,
      -sheet.oy,
      sheet.fw,
      sheet.fh
    );
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Crisp pixel-art dash silhouette ghost + trailing horizontal pixel speed bars (no checkerboard noise).
 */
export function drawPixelAfterimage(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  facing: number,
  lifeRatio: number,
  color: string
): void {
  const px = 2;
  const gx = Math.round(x / px) * px;
  const gy = Math.round((y + 4) / px) * px;
  const cols = Math.max(3, Math.round(w / px));
  const rows = Math.max(4, Math.round((h - 5) / px));

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = Math.max(0, Math.min(1, lifeRatio * 0.44));
  ctx.fillStyle = color;

  for (let r = 0; r < rows; r++) {
    const taper = r < 2 ? Math.max(2, cols - 2) : r > rows - 3 ? cols + 1 : cols;
    const xOff = facing > 0 ? 0 : cols - taper;
    ctx.fillRect(gx + xOff * px, gy + r * px, taper * px, px);
  }

  // Crisp trailing pixel speed streaks behind the silhouette
  if (lifeRatio > 0.25) {
    ctx.fillStyle = '#FFA8B4';
    ctx.globalAlpha = lifeRatio * 0.55;
    const trailDir = -facing;
    for (let s = 0; s < 3; s++) {
      const sy = gy + (2 + s * 4) * px;
      const len = (3 + ((2 - s) % 3)) * px;
      const sx = facing > 0 ? gx - len + trailDir * px : gx + cols * px + px;
      ctx.fillRect(sx, sy, len, px);
    }
  }

  ctx.restore();
}

/**
 * Crisp Sprite Fusion pixel-art silk bind halo & rotating 4-point glints during Bind channel.
 */
export function drawPixelBindCocoon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  prog: number
): void {
  const px = 2;
  const ox = Math.round(cx / px) * px;
  const oy = Math.round(cy / px) * px;
  const rOuter = Math.max(10, Math.round((24 - prog * 9) / px) * px);
  const rInner = Math.max(6, Math.round((15 - prog * 5) / px) * px);
  const rot = prog * Math.PI * 2;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Dual counter-rotating pixel silk arcs
  ctx.globalAlpha = 0.88;
  for (let i = 0; i < 12; i++) {
    const a1 = rot + (i / 12) * Math.PI * 1.4;
    const a2 = -rot + (i / 12) * Math.PI * 1.25;
    const x1 = Math.round((ox + Math.cos(a1) * rOuter) / px) * px;
    const y1 = Math.round((oy + Math.sin(a1) * rOuter) / px) * px;
    ctx.fillStyle = i > 8 ? '#FFFFFF' : i > 4 ? '#7EE88A' : '#3EC466';
    ctx.fillRect(x1, y1, px, px);

    if (i < 9) {
      const x2 = Math.round((ox + Math.cos(a2) * rInner) / px) * px;
      const y2 = Math.round((oy + Math.sin(a2) * rInner) / px) * px;
      ctx.fillStyle = i > 6 ? '#FFFFFF' : '#C8FFC4';
      ctx.fillRect(x2, y2, px, px);
    }
  }

  // Four orbiting Sprite Fusion 4-point pixel glints
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.72;
  const glintArm = prog > 0.65 ? 2 : 1;
  for (let k = 0; k < 4; k++) {
    const a = rot * 1.25 + (k * Math.PI) / 2;
    const gx = Math.round((ox + Math.cos(a) * (rOuter + 2)) / px) * px;
    const gy = Math.round((oy + Math.sin(a) * (rOuter + 2)) / px) * px;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(gx, gy, px, px);
    ctx.fillStyle = '#7EE88A';
    for (let d = 1; d <= glintArm; d++) {
      ctx.fillRect(gx + d * px, gy, px, px);
      ctx.fillRect(gx - d * px, gy, px, px);
      ctx.fillRect(gx, gy + d * px, px, px);
      ctx.fillRect(gx, gy - d * px, px, px);
    }
  }

  ctx.restore();
}
