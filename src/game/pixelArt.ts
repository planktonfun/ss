/**
 * Core Pixel-Art Rasterization, Bayer Dithering & Offscreen Sprite Compiler
 * ------------------------------------------------------------------------
 * Shared pixel-art drawing primitives (`PX = 2` art-pixel grid) used across
 * all environment backgrounds (`scenery.ts`) and game world entities (`renderer.ts`).
 */

export const PX = 2;

export const BAYER_4X4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function snap(v: number, px = PX): number {
  return Math.round(v / px) * px;
}

export function snapFloor(v: number, px = PX): number {
  return Math.floor(v / px) * px;
}

export function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  px = PX
): void {
  const sx = snap(x, px);
  const sy = snap(y, px);
  const sw = Math.max(px, snap(w, px));
  const sh = Math.max(px, snap(h, px));
  ctx.fillStyle = color;
  ctx.fillRect(sx, sy, sw, sh);
}

export function pxBorderRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  px = PX
): void {
  const sx = snap(x, px);
  const sy = snap(y, px);
  const sw = Math.max(px * 2, snap(w, px));
  const sh = Math.max(px * 2, snap(h, px));
  ctx.fillStyle = stroke;
  ctx.fillRect(sx, sy, sw, sh);
  if (sw > px * 2 && sh > px * 2) {
    ctx.fillStyle = fill;
    ctx.fillRect(sx + px, sy + px, sw - px * 2, sh - px * 2);
  }
}

/**
 * Chamfered 1-cell corner pixel box (pixel-art rounded rectangle).
 */
export function pxChamferBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke?: string,
  px = PX
): void {
  const sx = snap(x, px);
  const sy = snap(y, px);
  const sw = Math.max(px * 3, snap(w, px));
  const sh = Math.max(px * 3, snap(h, px));
  if (stroke) {
    ctx.fillStyle = stroke;
    ctx.fillRect(sx + px, sy, sw - px * 2, sh);
    ctx.fillRect(sx, sy + px, sw, sh - px * 2);
    ctx.fillStyle = fill;
    if (sw > px * 2 && sh > px * 2) {
      ctx.fillRect(sx + px, sy + px, sw - px * 2, sh - px * 2);
    }
  } else {
    ctx.fillStyle = fill;
    ctx.fillRect(sx + px, sy, sw - px * 2, sh);
    ctx.fillRect(sx, sy + px, sw, sh - px * 2);
  }
}

/**
 * Integer Bresenham line rendered onto `px`-sized pixel cells.
 * Fast-paths horizontal & vertical segments to a single `fillRect`.
 */
export function pxLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  thicknessCells = 1,
  px = PX
): void {
  let ix0 = Math.round(x0 / px);
  let iy0 = Math.round(y0 / px);
  const ix1 = Math.round(x1 / px);
  const iy1 = Math.round(y1 / px);
  const sz = Math.max(1, thicknessCells) * px;
  const off = thicknessCells > 1 ? -Math.floor((thicknessCells - 1) / 2) * px : 0;

  ctx.fillStyle = color;

  if (iy0 === iy1) {
    const minX = Math.min(ix0, ix1);
    const span = Math.abs(ix1 - ix0) + 1;
    ctx.fillRect(minX * px + off, iy0 * px + off, span * px + (sz - px), sz);
    return;
  }
  if (ix0 === ix1) {
    const minY = Math.min(iy0, iy1);
    const span = Math.abs(iy1 - iy0) + 1;
    ctx.fillRect(ix0 * px + off, minY * px + off, sz, span * px + (sz - px));
    return;
  }

  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  let guard = 0;
  while (guard++ < 480) {
    ctx.fillRect(ix0 * px + off, iy0 * px + off, sz, sz);
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
  }
}

/**
 * Dashed pixel-art line (`dashCells` on, `gapCells` off).
 */
export function pxDashedLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  dashCells = 2,
  gapCells = 2,
  phase = 0,
  px = PX
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const period = dashCells + gapCells;
  ctx.fillStyle = color;

  // Fast path for axis-aligned dashed lines (draw dash-length rects instead of cell-by-cell)
  const gx0 = snap(x0, px);
  const gy0 = snap(y0, px);
  const gx1 = snap(x1, px);
  const gy1 = snap(y1, px);
  if (gy0 === gy1) {
    const minX = Math.min(gx0, gx1);
    const maxX = Math.max(gx0, gx1);
    const totalCells = Math.max(1, Math.round((maxX - minX) / px));
    let i = 0;
    while (i < totalCells) {
      const mod = ((i + phase) % period + period) % period;
      if (mod < dashCells) {
        const run = Math.min(dashCells - mod, totalCells - i);
        ctx.fillRect(minX + i * px, gy0, run * px, px);
        i += run;
      } else {
        i += period - mod;
      }
    }
    return;
  }
  if (gx0 === gx1) {
    const minY = Math.min(gy0, gy1);
    const maxY = Math.max(gy0, gy1);
    const totalCells = Math.max(1, Math.round((maxY - minY) / px));
    let i = 0;
    while (i < totalCells) {
      const mod = ((i + phase) % period + period) % period;
      if (mod < dashCells) {
        const run = Math.min(dashCells - mod, totalCells - i);
        ctx.fillRect(gx0, minY + i * px, px, run * px);
        i += run;
      } else {
        i += period - mod;
      }
    }
    return;
  }

  const steps = Math.max(1, Math.ceil(dist / px));
  for (let i = 0; i <= steps; i++) {
    if (((i + phase) % period + period) % period >= dashCells) continue;
    const t = i / steps;
    ctx.fillRect(snap(x0 + (x1 - x0) * t, px), snap(y0 + (y1 - y0) * t, px), px, px);
  }
}

/**
 * Stepped pixel quadratic Bezier curve.
 */
export function pxQuadCurve(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  color: string,
  thicknessCells = 1,
  px = PX
): void {
  const estLen = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
  const steps = Math.max(5, Math.min(28, Math.ceil(estLen / (px * 4))));
  let lx = x0;
  let ly = y0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const omt = 1 - t;
    const nx = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
    const ny = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
    pxLine(ctx, lx, ly, nx, ny, color, thicknessCells, px);
    lx = nx;
    ly = ny;
  }
}

/**
 * Pixel-art disc rasterized by horizontal span `fillRect` rows for speed.
 */
export function pxDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rWorld: number,
  fill: string,
  stroke?: string,
  px = PX
): void {
  const r = Math.max(1, Math.round(rWorld / px));
  const gx = snap(cx, px);
  const gy = snap(cy, px);
  const r2 = r * r + r * 0.35;

  if (stroke) {
    const ro = r + 1;
    const ro2 = ro * ro + ro * 0.35;
    ctx.fillStyle = stroke;
    for (let dy = -ro; dy <= ro; dy++) {
      const span = Math.floor(Math.sqrt(Math.max(0, ro2 - dy * dy)));
      ctx.fillRect(gx - span * px, gy + dy * px, (span * 2 + 1) * px, px);
    }
  }

  ctx.fillStyle = fill;
  for (let dy = -r; dy <= r; dy++) {
    const span = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
    ctx.fillRect(gx - span * px, gy + dy * px, (span * 2 + 1) * px, px);
  }
}

/**
 * Pixel-art top half-dome (for moss tufts and beetle shells).
 */
export function pxTopDome(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  rWorld: number,
  fill: string,
  px = PX
): void {
  const r = Math.max(1, Math.round(rWorld / px));
  const gx = snap(cx, px);
  const gy = snap(baseY, px);
  const r2 = r * r + r * 0.35;
  ctx.fillStyle = fill;
  for (let dy = -r; dy <= 0; dy++) {
    const span = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
    ctx.fillRect(gx - span * px, gy + dy * px, (span * 2 + 1) * px, px);
  }
}

/**
 * Pixel-art ellipse rasterized by horizontal scanlines.
 */
export function pxEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rxWorld: number,
  ryWorld: number,
  fill: string,
  stroke?: string,
  px = PX
): void {
  const rx = Math.max(1, Math.round(rxWorld / px));
  const ry = Math.max(1, Math.round(ryWorld / px));
  const gx = snap(cx, px);
  const gy = snap(cy, px);

  if (stroke) {
    const ox = rx + 1;
    const oy = ry + 1;
    ctx.fillStyle = stroke;
    for (let dy = -oy; dy <= oy; dy++) {
      const t = 1 - (dy * dy) / (oy * oy + 0.25);
      if (t <= 0) continue;
      const span = Math.floor(ox * Math.sqrt(t));
      ctx.fillRect(gx - span * px, gy + dy * px, (span * 2 + 1) * px, px);
    }
  }

  ctx.fillStyle = fill;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = 1 - (dy * dy) / (ry * ry + 0.25);
    if (t <= 0) continue;
    const span = Math.floor(rx * Math.sqrt(t));
    ctx.fillRect(gx - span * px, gy + dy * px, (span * 2 + 1) * px, px);
  }
}

/**
 * Pixel-art stroked ellipse outline (useful for platform telegraphs / rings).
 */
export function pxEllipseRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rxWorld: number,
  ryWorld: number,
  color: string,
  dashed = false,
  px = PX
): void {
  const steps = Math.max(16, Math.round((rxWorld + ryWorld) * 1.1));
  ctx.fillStyle = color;
  for (let i = 0; i < steps; i++) {
    if (dashed && i % 4 >= 2) continue;
    const a = (i / steps) * Math.PI * 2;
    const sx = snap(cx + Math.cos(a) * rxWorld, px);
    const sy = snap(cy + Math.sin(a) * ryWorld, px);
    ctx.fillRect(sx, sy, px, px);
  }
}

/**
 * Scanline-filled pixel triangle snapped to `px` grid.
 */
export function pxTri(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fill: string,
  stroke?: string,
  px = PX
): void {
  const pts: [number, number][] = [
    [Math.round(x0 / px), Math.round(y0 / px)],
    [Math.round(x1 / px), Math.round(y1 / px)],
    [Math.round(x2 / px), Math.round(y2 / px)],
  ];
  pts.sort((a, b) => a[1] - b[1]);
  const [ax, ay] = pts[0];
  const [bx, by] = pts[1];
  const [cx, cy] = pts[2];
  if (ay === cy) return;

  ctx.fillStyle = fill;
  for (let y = ay; y <= cy; y++) {
    const tTotal = (y - ay) / (cy - ay);
    let xa = ax + (cx - ax) * tTotal;
    let xb: number;
    if (y < by) {
      xb = by === ay ? bx : ax + ((bx - ax) * (y - ay)) / (by - ay);
    } else {
      xb = cy === by ? cx : bx + ((cx - bx) * (y - by)) / (cy - by);
    }
    if (xa > xb) {
      const tmp = xa;
      xa = xb;
      xb = tmp;
    }
    const left = Math.floor(xa);
    const right = Math.ceil(xb);
    ctx.fillRect(left * px, y * px, Math.max(1, right - left + 1) * px, px);
  }

  if (stroke) {
    pxLine(ctx, x0, y0, x1, y1, stroke, 1, px);
    pxLine(ctx, x1, y1, x2, y2, stroke, 1, px);
    pxLine(ctx, x2, y2, x0, y0, stroke, 1, px);
  }
}

/**
 * Horizontal Bayer 4x4 ordered-dithered gradient band (useful for mist, skies, water).
 * Designed for offscreen baking; draws full base row + sparse overlay cells.
 */
export function pxDitherBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: readonly string[],
  px = PX
): void {
  if (colors.length === 0) return;
  const cols = Math.ceil(w / px);
  const rows = Math.ceil(h / px);
  const sx = snapFloor(x, px);
  const sy = snapFloor(y, px);
  const rowW = cols * px;
  if (colors.length === 1) {
    ctx.fillStyle = colors[0];
    ctx.fillRect(sx, sy, rowW, rows * px);
    return;
  }
  const bands = colors.length - 1;

  for (let r = 0; r < rows; r++) {
    const gy = sy + r * px;
    const t = rows <= 1 ? 0 : (r / (rows - 1)) * bands;
    const idx = Math.min(bands - 1, Math.floor(t));
    const frac16 = (t - idx) * 16;
    const rowB = BAYER_4X4[r & 3];
    const b0 = frac16 > rowB[0];
    const b1 = frac16 > rowB[1];
    const b2 = frac16 > rowB[2];
    const b3 = frac16 > rowB[3];

    if (!b0 && !b1 && !b2 && !b3) {
      ctx.fillStyle = colors[idx];
      ctx.fillRect(sx, gy, rowW, px);
      continue;
    }
    if (b0 && b1 && b2 && b3) {
      ctx.fillStyle = colors[idx + 1];
      ctx.fillRect(sx, gy, rowW, px);
      continue;
    }

    ctx.fillStyle = colors[idx];
    ctx.fillRect(sx, gy, rowW, px);

    ctx.fillStyle = colors[idx + 1];
    const pat = [b0, b1, b2, b3];
    for (let cx = 0; cx < 4; cx++) {
      if (!pat[cx]) continue;
      // Merge consecutive true cells in the 4-wide pattern
      let run = 1;
      while (cx + run < 4 && pat[cx + run]) run++;
      const rw = run * px;
      for (let col = cx; col < cols; col += 4) {
        const avail = Math.min(rw, (cols - col) * px);
        if (avail > 0) ctx.fillRect(sx + col * px, gy, avail, px);
      }
      cx += run - 1;
    }
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    ((1 << 24) | (clamp(r) << 16) | (clamp(g) << 8) | clamp(b))
      .toString(16)
      .slice(1)
  );
}

/**
 * Clean stepped pixel-art horizontal bands without checkerboard dithering.
 * Quantizes color transitions into crisp `PX`-snapped strata for clear visibility.
 */
export function pxStepBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: readonly string[],
  steps = 10,
  px = PX
): void {
  if (colors.length === 0 || h <= 0 || w <= 0) return;
  const sx = snapFloor(x, px);
  const sy = snapFloor(y, px);
  const sw = Math.max(px, snap(w, px));
  const sh = Math.max(px, snap(h, px));
  if (colors.length === 1 || steps <= 1) {
    ctx.fillStyle = colors[0];
    ctx.fillRect(sx, sy, sw, sh);
    return;
  }
  const rgbStops = colors.map(hexToRgb);
  const segments = rgbStops.length - 1;
  const bandCount = Math.max(2, Math.min(steps, Math.floor(sh / px)));

  for (let i = 0; i < bandCount; i++) {
    const y0 = sy + snapFloor((i / bandCount) * sh, px);
    const y1 = i === bandCount - 1 ? sy + sh : sy + snapFloor(((i + 1) / bandCount) * sh, px);
    if (y1 <= y0) continue;

    const t = (i / (bandCount - 1)) * segments;
    const idx = Math.min(segments - 1, Math.floor(t));
    const f = t - idx;
    const [r0, g0, b0] = rgbStops[idx];
    const [r1, g1, b1] = rgbStops[idx + 1];
    ctx.fillStyle = rgbToHex(r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f);
    ctx.fillRect(sx, y0, sw, y1 - y0);
  }
}

// ---------------------------------------------------------------------------
// Offscreen ASCII Matrix Sprite Compiler & Cache
// ---------------------------------------------------------------------------

const spriteCache = new Map<string, HTMLCanvasElement>();

export function getBakedSprite(
  key: string,
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
  flipX = false,
  scale = PX
): HTMLCanvasElement {
  const fullKey = `${key}:${flipX ? 'L' : 'R'}:${scale}`;
  const cached = spriteCache.get(fullKey);
  if (cached) return cached;

  const h = rows.length;
  const w = rows[0]?.length ?? 1;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const g = canvas.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    for (let r = 0; r < h; r++) {
      const line = rows[r];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') continue;
        const col = palette[ch];
        if (!col) continue;
        const dc = flipX ? w - 1 - c : c;
        g.fillStyle = col;
        g.fillRect(dc * scale, r * scale, scale, scale);
      }
    }
  }
  spriteCache.set(fullKey, canvas);
  return canvas;
}

export function drawBakedSprite(
  ctx: CanvasRenderingContext2D,
  key: string,
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
  dx: number,
  dy: number,
  flipX = false,
  scale = PX
): void {
  const spr = getBakedSprite(key, rows, palette, flipX, scale);
  ctx.drawImage(spr, snap(dx, 1), snap(dy, 1));
}
