/**
 * Sprite Fusion / PixelFX Core Rasterizer & Particle Helpers (TypeScript port)
 * -------------------------------------------------------------------------
 * Adapted from patch-gg/pixelfx (https://github.com/patch-gg/pixelfx) and
 * Sprite Fusion's open-source Pixel Art VFX presets
 * (https://www.spritefusion.com/pixel-art-vfx), MIT License:
 * Copyright (c) 2026 Patch
 * Copyright (c) 2026 Hugo Duprez
 */

export const TAU = Math.PI * 2;
export const GRAVITY = 950; // px/s^2 in 1x pixel-art units

export const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a || 1));
  return t * t * (3 - 2 * t);
};
export const seg = (t: number, t0: number, t1: number): number => clamp((t - t0) / (t1 - t0 || 1));

export const ease = {
  outCubic: (t: number): number => {
    const u = clamp(t);
    return 1 - Math.pow(1 - u, 3);
  },
  inCubic: (t: number): number => {
    const u = clamp(t);
    return u * u * u;
  },
  inOutSine: (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t)),
  outExpo: (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  outBack: (t: number, s = 1.7): number => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
  },
  inBack: (t: number, s = 1.7): number => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * ((s + 1) * t - s);
  },
};

export function hash(...ns: number[]): number {
  let h = 0x9e3779b9;
  for (let i = 0; i < ns.length; i++) {
    h = Math.imul(h ^ (ns[i] | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

export const rand = (...ns: number[]): number => hash(...ns) / 4294967296;

export class Rng {
  private s: number;
  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)];
  }
}

// ---- Color utilities (32-bit little-endian RGBA packed ints)

export const rgb = (r: number, g: number, b: number): number =>
  (255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
export const red = (c: number): number => c & 255;
export const green = (c: number): number => (c >>> 8) & 255;
export const blue = (c: number): number => (c >>> 16) & 255;

export function hex(h: string | number): number {
  if (typeof h === 'number') return h;
  let s = h.replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const v = parseInt(s.slice(0, 6), 16);
  return rgb((v >> 16) & 255, (v >> 8) & 255, v & 255);
}

export function mix(a: number, b: number, t: number): number {
  const u = clamp(t);
  return rgb(
    red(a) + (red(b) - red(a)) * u,
    green(a) + (green(b) - green(a)) * u,
    blue(a) + (blue(b) - blue(a)) * u
  );
}

export const scale = (c: number, k: number): number =>
  rgb(Math.min(255, red(c) * k), Math.min(255, green(c) * k), Math.min(255, blue(c) * k));

export const ramp = (list: readonly (string | number)[]): number[] => list.map(hex);

export function fit(r: readonly (string | number)[], n: number): number[] {
  const nums = r.map(hex);
  if (nums.length === n) return nums;
  return Array.from({ length: n }, (_, i) =>
    nums[Math.round((i * (nums.length - 1)) / Math.max(1, n - 1))]
  );
}

export const PAL = {
  fire: ['#1f0b10', '#4a1118', '#8c1d1c', '#cc3a1a', '#f2701f', '#ffae35', '#ffe27a', '#fff8d6'],
  crimson: ['#1c040c', '#4a0a1a', '#8a122e', '#d93848', '#ff6274', '#ffa8b4', '#ffe0e6', '#ffffff'],
  cyan: ['#0c1430', '#162c5c', '#1f4f94', '#2f7fcc', '#58b4ec', '#9bdcff', '#d8f4ff', '#ffffff'],
  silk: ['#140a26', '#2b1252', '#481c88', '#6b2cc0', '#9a48ec', '#c684ff', '#ecc8ff', '#ffffff'],
  emerald: ['#08201a', '#0f3f2c', '#17663e', '#24924e', '#3ec466', '#7ee88a', '#c8ffc4', '#ffffff'],
  gold: ['#1e1206', '#4a2c08', '#86520c', '#c48412', '#f0b424', '#ffe066', '#fff6c4', '#ffffff'],
  moss: ['#0c1a0e', '#163418', '#225224', '#357530', '#4f9a3a', '#7cc048', '#b4e070', '#e4ffb0'],
  dust: ['#1c1610', '#33281c', '#4f3f2c', '#6e5a40', '#927a58', '#b89f78', '#dcc8a2', '#f4ecd8'],
  ember: ['#14081a', '#3a1238', '#7c1d30', '#c92e2a', '#ff5e24', '#ffa834', '#ffe488', '#ffffff'],
} as const;

export const WHITE = hex('#ffffff');
export const SOOT = hex('#0d0a12');
export const OUTLINE = hex('#1a1422');

// ---- Frame & Painter

export interface PixelFrame {
  w: number;
  h: number;
  ox: number;
  oy: number;
  color: Uint32Array;
  light: Uint32Array;
}

export function createFrame(w: number, h: number, ox = 0, oy = 0): PixelFrame {
  return {
    w,
    h,
    ox,
    oy,
    color: new Uint32Array(w * h),
    light: new Uint32Array(w * h),
  };
}

export function clearFrame(f: PixelFrame): PixelFrame {
  f.color.fill(0);
  f.light.fill(0);
  return f;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

interface ShadeOut {
  c: number;
  a: number;
  l: number;
  k: number;
}

export class Painter {
  private frame: PixelFrame;
  private w = 0;
  private h = 0;
  private ox = 0;
  private oy = 0;
  private C!: Uint32Array;
  private L!: Uint32Array;
  private tx = 0;
  private ty = 0;
  private fx = 1;
  private cs = 1;
  private sn = 0;
  private out: ShadeOut = { c: 0, a: 1, l: 0, k: 0 };
  private spriteCache = new WeakMap<readonly string[], string[][]>();

  fade = 1;
  lightK = 1;
  layer: 'back' | 'front' = 'front';

  constructor(frame: PixelFrame) {
    this.frame = frame;
    this.reset();
  }

  reset(): this {
    const f = this.frame;
    this.w = f.w;
    this.h = f.h;
    this.ox = f.ox | 0;
    this.oy = f.oy | 0;
    this.C = f.color;
    this.L = f.light;
    this.tx = 0;
    this.ty = 0;
    this.fx = 1;
    this.cs = 1;
    this.sn = 0;
    this.fade = 1;
    this.lightK = 1;
    this.layer = 'front';
    return this;
  }

  place(x: number, y: number, flip = false, angle = 0): this {
    this.tx = x;
    this.ty = y;
    this.fx = flip ? -1 : 1;
    this.cs = Math.cos(angle);
    this.sn = Math.sin(angle);
    return this;
  }

  toX(x: number, y: number): number {
    return this.tx + x * this.fx * this.cs - y * this.sn;
  }
  toY(x: number, y: number): number {
    return this.ty + x * this.fx * this.sn + y * this.cs;
  }
  fromX(sx: number, sy: number): number {
    const dx = sx - this.tx;
    const dy = sy - this.ty;
    return (dx * this.cs + dy * this.sn) * this.fx;
  }
  fromY(sx: number, sy: number): number {
    const dx = sx - this.tx;
    const dy = sy - this.ty;
    return -dx * this.sn + dy * this.cs;
  }

  cellX(x: number, y: number): number {
    return Math.floor(this.toX(Math.floor(x) + 0.5, Math.floor(y) + 0.5));
  }
  cellY(x: number, y: number): number {
    return Math.floor(this.toY(Math.floor(x) + 0.5, Math.floor(y) + 0.5));
  }

  put(sx: number, sy: number, c: number, a = 1): void {
    if (!c) return;
    a *= this.fade;
    if (a < 1 && a <= BAYER[((sy & 3) << 2) | (sx & 3)]) return;
    const x = sx - this.ox;
    const y = sy - this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.C[y * this.w + x] = c;
  }

  add(sx: number, sy: number, c: number, k = 1): void {
    k *= this.fade * this.lightK;
    if (k <= 0.004) return;
    const x = sx - this.ox;
    const y = sy - this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    const d = this.L[i];
    const r = Math.min(255, (d & 255) + (c & 255) * k) | 0;
    const g = Math.min(255, ((d >>> 8) & 255) + ((c >>> 8) & 255) * k) | 0;
    const b = Math.min(255, ((d >>> 16) & 255) + ((c >>> 16) & 255) * k) | 0;
    this.L[i] = (255 << 24) | (b << 16) | (g << 8) | r;
  }

  blendPx(sx: number, sy: number, c: number, a: number): void {
    a *= this.fade;
    if (!c || a <= 0.004) return;
    const x = sx - this.ox;
    const y = sy - this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    const d = this.C[i];
    const da = (d >>> 24) / 255;
    const oa = a + da * (1 - a);
    const k = a / oa;
    const ch = (s: number) => (((c >>> s) & 255) * k + ((d >>> s) & 255) * (1 - k)) & 255;
    this.C[i] = (((oa * 255) & 255) << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0);
  }

  blend(x: number, y: number, c: number, a: number): void {
    this.blendPx(this.cellX(x, y), this.cellY(x, y), c, a);
  }

  px(x: number, y: number, c: number): void {
    this.put(this.cellX(x, y), this.cellY(x, y), c, 1);
  }

  dot(x: number, y: number, c: number, a = 1): void {
    if (a > 0) this.put(this.cellX(x, y), this.cellY(x, y), c, a);
  }

  each(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (lx: number, ly: number, sx: number, sy: number) => void
  ): void {
    let ax = Infinity;
    let bx = -Infinity;
    let ay = Infinity;
    let by = -Infinity;
    for (let k = 0; k < 4; k++) {
      const x = k & 1 ? x1 : x0;
      const y = k & 2 ? y1 : y0;
      const sx = this.toX(x, y);
      const sy = this.toY(x, y);
      if (sx < ax) ax = sx;
      if (sx > bx) bx = sx;
      if (sy < ay) ay = sy;
      if (sy > by) by = sy;
    }
    const sx0 = Math.max(Math.floor(ax), this.ox);
    const sx1 = Math.min(Math.ceil(bx), this.ox + this.w - 1);
    const sy0 = Math.max(Math.floor(ay), this.oy);
    const sy1 = Math.min(Math.ceil(by), this.oy + this.h - 1);
    for (let sy = sy0; sy <= sy1; sy++) {
      for (let sx = sx0; sx <= sx1; sx++) {
        const cx = sx + 0.5;
        const cy = sy + 0.5;
        fn(this.fromX(cx, cy), this.fromY(cx, cy), sx, sy);
      }
    }
  }

  shade(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (lx: number, ly: number, out: ShadeOut) => number | void
  ): void {
    const o = this.out;
    this.each(x0, y0, x1, y1, (lx, ly, sx, sy) => {
      o.c = 0;
      o.a = 1;
      o.l = 0;
      o.k = 0;
      const c = fn(lx, ly, o) || o.c;
      if (c) this.put(sx, sy, c, o.a);
      if (o.k > 0) this.add(sx, sy, o.l || c, o.k);
    });
  }

  disc(
    cx: number,
    cy: number,
    r: number,
    c: number | ((d: number, ang: number) => number),
    a: number | ((d: number, ang: number) => number)
  ): void {
    if (r < 0.5) {
      this.blend(cx, cy, typeof c === 'function' ? c(0, 0) : c, typeof a === 'function' ? a(0, 0) : a);
      return;
    }
    const fc = typeof c === 'function';
    const fa = typeof a === 'function';
    this.each(cx - r, cy - r, cx + r, cy + r, (x, y, sx, sy) => {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r) return;
      const d = Math.sqrt(d2) / r;
      const ang = Math.atan2(dy, dx);
      this.blendPx(sx, sy, fc ? c(d, ang) : c, fa ? a(d, ang) : a);
    });
  }

  line(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    c: number | ((u: number) => number),
    a: number | ((u: number) => number) = 1
  ): void {
    let sx = this.cellX(x0, y0);
    let sy = this.cellY(x0, y0);
    const ex = this.cellX(x1, y1);
    const ey = this.cellY(x1, y1);
    const dx = Math.abs(ex - sx);
    const dy = -Math.abs(ey - sy);
    const stepx = sx < ex ? 1 : -1;
    const stepy = sy < ey ? 1 : -1;
    const n = Math.max(dx, -dy) || 1;
    const fc = typeof c === 'function';
    const fa = typeof a === 'function';
    let err = dx + dy;
    let i = 0;
    for (;;) {
      const u = i++ / n;
      this.put(sx, sy, fc ? c(u) : c, fa ? a(u) : a);
      if (sx === ex && sy === ey) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        sx += stepx;
      }
      if (e2 <= dx) {
        err += dx;
        sy += stepy;
      }
    }
  }

  circle(
    cx: number,
    cy: number,
    r: number,
    c: number | ((d: number, ang: number) => number),
    a: number | ((d: number, ang: number) => number) = 1
  ): void {
    const fc = typeof c === 'function';
    const fa = typeof a === 'function';
    if (r < 0.6) {
      this.dot(cx, cy, fc ? c(0, 0) : c, fa ? a(0, 0) : a);
      return;
    }
    this.shade(cx - r, cy - r, cx + r, cy + r, (x, y, o) => {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r) return;
      const d = Math.sqrt(d2) / r;
      const ang = Math.atan2(dy, dx);
      o.c = fc ? c(d, ang) : c;
      o.a = fa ? a(d, ang) : a;
    });
  }

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    c: number | ((d: number, ang: number) => number),
    a: number | ((d: number, ang: number) => number) = 1
  ): void {
    if (rx <= 0 || ry <= 0) return;
    const fc = typeof c === 'function';
    const fa = typeof a === 'function';
    this.shade(cx - rx, cy - ry, cx + rx, cy + ry, (x, y, o) => {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) return;
      const d = Math.sqrt(d2);
      const ang = Math.atan2(dy, dx);
      o.c = fc ? c(d, ang) : c;
      o.a = fa ? a(d, ang) : a;
    });
  }

  ring(
    cx: number,
    cy: number,
    r: number,
    w: number,
    c: number | ((v: number, ang: number) => number),
    a: number | ((v: number, ang: number) => number) = 1
  ): void {
    const r0 = Math.max(0, r - w);
    const fc = typeof c === 'function';
    const fa = typeof a === 'function';
    this.shade(cx - r, cy - r, cx + r, cy + r, (x, y, o) => {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r || d2 < r0 * r0) return;
      const v = w > 0 ? (Math.sqrt(d2) - r0) / (r - r0 || 1) : 1;
      const ang = Math.atan2(dy, dx);
      o.c = fc ? c(v, ang) : c;
      o.a = fa ? a(v, ang) : a;
    });
  }

  glow(x: number, y: number, r: number, c: number, k = 0.5): void {
    if (r < 1 || k <= 0.004) return;
    const cx = this.toX(x, y);
    const cy = this.toY(x, y);
    const x0 = Math.max(this.ox, Math.floor(cx - r));
    const x1 = Math.min(this.ox + this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(this.oy, Math.floor(cy - r));
    const y1 = Math.min(this.oy + this.h - 1, Math.ceil(cy + r));
    for (let sy = y0; sy <= y1; sy++) {
      const dy = (sy + 0.5 - cy) / r;
      for (let sx = x0; sx <= x1; sx++) {
        const dx = (sx + 0.5 - cx) / r;
        const d = dx * dx + dy * dy;
        if (d >= 1) continue;
        const f = 1 - Math.sqrt(d);
        this.add(sx, sy, c, f * f * k);
      }
    }
  }

  glowLine(x0: number, y0: number, x1: number, y1: number, r: number, c: number, k = 0.5): void {
    if (r < 1 || k <= 0.004) return;
    const ax = this.toX(x0, y0);
    const ay = this.toY(x0, y0);
    const bx = this.toX(x1, y1);
    const by = this.toY(x1, y1);
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = dx * dx + dy * dy || 1e-9;
    const X0 = Math.max(this.ox, Math.floor(Math.min(ax, bx) - r));
    const X1 = Math.min(this.ox + this.w - 1, Math.ceil(Math.max(ax, bx) + r));
    const Y0 = Math.max(this.oy, Math.floor(Math.min(ay, by) - r));
    const Y1 = Math.min(this.oy + this.h - 1, Math.ceil(Math.max(ay, by) + r));
    for (let sy = Y0; sy <= Y1; sy++) {
      for (let sx = X0; sx <= X1; sx++) {
        const px = sx + 0.5;
        const py = sy + 0.5;
        const u = clamp(((px - ax) * dx + (py - ay) * dy) / L2);
        const ex = ax + dx * u - px;
        const ey = ay + dy * u - py;
        const d = Math.sqrt(ex * ex + ey * ey) / r;
        if (d >= 1) continue;
        const f = 1 - d;
        this.add(sx, sy, c, f * f * k);
      }
    }
  }

  glowRing(x: number, y: number, R: number, r: number, c: number, k = 0.5): void {
    if (r < 1 || k <= 0.004) return;
    const cx = this.toX(x, y);
    const cy = this.toY(x, y);
    const E = R + r;
    const sx0 = Math.max(this.ox, Math.floor(cx - E));
    const sx1 = Math.min(this.ox + this.w - 1, Math.ceil(cx + E));
    const sy0 = Math.max(this.oy, Math.floor(cy - E));
    const sy1 = Math.min(this.oy + this.h - 1, Math.ceil(cy + E));
    for (let sy = sy0; sy <= sy1; sy++) {
      for (let sx = sx0; sx <= sx1; sx++) {
        const d = Math.abs(Math.hypot(sx + 0.5 - cx, sy + 0.5 - cy) - R) / r;
        if (d >= 1) continue;
        const f = 1 - d;
        this.add(sx, sy, c, f * f * k);
      }
    }
  }

  sprite(
    rows: readonly string[],
    pal: Record<string, string | number>,
    x: number,
    y: number,
    opts: { a?: number; tint?: number } = {}
  ): void {
    let s = this.spriteCache.get(rows);
    if (!s) {
      s = rows.map((r) => [...r]);
      this.spriteCache.set(rows, s);
    }
    const a = opts.a ?? 1;
    const cache: Record<string, number> = {};
    for (let r = 0; r < s.length; r++) {
      for (let q = 0; q < s[r].length; q++) {
        const ch = s[r][q];
        if (ch === '.' || ch === ' ') continue;
        let c = opts.tint;
        if (c === undefined) {
          c = cache[ch];
          if (c === undefined) c = cache[ch] = pal[ch] === undefined ? 0 : hex(pal[ch]);
        }
        if (!c) continue;
        this.dot(x + q, y + r, c, a);
      }
    }
  }
}

export function composite(f: PixelFrame, out: Uint8ClampedArray, lightK = 1): Uint8ClampedArray {
  const n = f.w * f.h;
  const C = f.color;
  const L = f.light;
  for (let i = 0; i < n; i++) {
    const c = C[i];
    const l = L[i] & 0xffffff;
    let r = c & 255;
    let g = (c >>> 8) & 255;
    let b = (c >>> 16) & 255;
    let a = c >>> 24;
    if (l) {
      const lr = (l & 255) * lightK;
      const lg = ((l >>> 8) & 255) * lightK;
      const lb = ((l >>> 16) & 255) * lightK;
      if (a < 255) {
        const pa = a / 255;
        const pr = r * pa + lr;
        const pg = g * pa + lg;
        const pb = b * pa + lb;
        const na = Math.min(1, Math.max(pa, Math.max(lr, lg, lb) / 255));
        if (na > 0) {
          r = Math.min(255, pr / na);
          g = Math.min(255, pg / na);
          b = Math.min(255, pb / na);
          a = na * 255;
        }
      } else {
        r = Math.min(255, r + lr);
        g = Math.min(255, g + lg);
        b = Math.min(255, b + lb);
      }
    }
    const j = i * 4;
    out[j] = r;
    out[j + 1] = g;
    out[j + 2] = b;
    out[j + 3] = a;
  }
  return out;
}

// ---- Simulated Particles, Bits, Lights & Shared Sprite Fusion Shapes

const CROSS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAG: readonly [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export const FIRE_RAMP = [
  '#ffffff',
  '#fff3a6',
  '#ffe26b',
  '#ffc23d',
  '#ff8a2a',
  '#f2561d',
  '#c9281f',
  '#8a1f17',
  '#4a1712',
].map(hex);
export const SMOKE_RAMP = ['#7b6f72', '#5d5660', '#433d48', '#2b2630', '#1a171e'].map(hex);

const rampAt = (r: number[], t: number): number =>
  r[Math.min(r.length - 1, Math.max(0, Math.floor(t * r.length)))];

export const P = {
  SPARK: 0,
  MOTE: 1,
  STREAK: 2,
  FLAKE: 3,
  VAPOUR: 4,
  DUST: 5,
  STAR: 6,
  EMBER: 7,
  SMOKE: 8,
  FIRE: 9,
  BRAND: 10,
  GRIT: 11,
} as const;

export const PF = {
  SMOKES: 1,
  BIG: 2,
  BACK: 4,
} as const;

const SOFT = new Set<number>([P.VAPOUR, P.DUST, P.SMOKE]);

interface SimParticle {
  k: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: number;
  size: number;
  seed: number;
  delay: number;
  flag: number;
}

export class Particles {
  R: Rng;
  list: SimParticle[] = [];
  t = 0;
  ground: (x: number) => number;
  sparks: number[];
  haze: number | null;
  fireRamp: number[];

  constructor(
    opts: {
      rng?: Rng;
      seed?: number;
      ground?: (x: number) => number;
      sparks?: readonly (string | number)[];
      fireRamp?: readonly (string | number)[];
      haze?: string | number | null;
    } = {}
  ) {
    this.R = opts.rng ?? new Rng(opts.seed ?? 1);
    this.ground = opts.ground ?? (() => Infinity);
    this.sparks = (opts.sparks ?? ['#fff3a6', '#ffe26b', '#ff8a2a', '#f2561d']).map(hex);
    this.fireRamp = opts.fireRamp ? opts.fireRamp.map(hex) : FIRE_RAMP;
    this.haze = opts.haze === undefined || opts.haze === null ? null : hex(opts.haze);
  }

  spawn(
    k: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    col: string | number = WHITE,
    size = 1,
    delay = 0,
    flag = 0
  ): void {
    this.list.push({
      k,
      x,
      y,
      vx,
      vy,
      life,
      max: life,
      col: col ? hex(col) : 0,
      size,
      seed: this.R.next() * 100,
      delay,
      flag,
    });
  }

  update(dt: number): void {
    this.t += dt;
    const R = this.R;
    const t = this.t;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      if ((p.life -= dt) <= 0) {
        if (p.k === P.FIRE && p.flag & PF.SMOKES) {
          const big = p.flag & PF.BIG;
          this.spawn(
            P.SMOKE,
            p.x,
            p.y,
            p.vx * 0.6,
            p.vy * 0.6 - 6,
            big ? R.range(0.45, 0.75) : R.range(0.35, 0.6),
            0,
            p.size * (big ? 0.85 : 0.7),
            0,
            big ? PF.BIG : 0
          );
        }
        this.list.splice(i, 1);
        continue;
      }
      switch (p.k) {
        case P.FIRE:
          p.vy -= 95 * dt;
          p.vx += Math.sin(t * 17 + p.seed) * 30 * dt;
          p.vx -= p.vx * 5 * dt;
          p.vy -= p.vy * 3.2 * dt;
          break;
        case P.GRIT: {
          p.vy += GRAVITY * dt;
          p.vx -= p.vx * 0.8 * dt;
          const g = this.ground(p.x);
          const ny = p.y + p.vy * dt;
          p.x += p.vx * dt;
          if (p.vy > 0 && p.y <= g && ny >= g) {
            p.y = g - 0.25;
            if (p.vy > 130 && R.chance(0.4)) {
              p.vy = -p.vy * 0.25;
              p.vx = p.vx * 0.5 + R.range(-10, 10);
            } else {
              p.vx = p.vy = 0;
              p.life = Math.min(p.life, 0.4);
            }
          } else {
            p.y = ny;
          }
          continue;
        }
        case P.SPARK: {
          p.vy += GRAVITY * 0.45 * dt;
          p.vx -= p.vx * 2.2 * dt;
          p.vy -= p.vy * 2.2 * dt;
          const g = this.ground(p.x);
          const ny = p.y + p.vy * dt;
          p.x += p.vx * dt;
          if (p.vy > 0 && p.y <= g && ny >= g) {
            p.vy = -p.vy * 0.45;
            p.vx *= 0.7;
            p.y = g - 0.25;
          } else {
            p.y = ny;
          }
          continue;
        }
        case P.STREAK:
          p.vx += p.vx * 3 * dt;
          p.vy += p.vy * 3 * dt;
          break;
        case P.EMBER:
          p.vy += (-30 + Math.sin(t * 3 + p.seed) * 20) * dt;
          p.vx += Math.cos(t * 2.3 + p.seed) * 45 * dt;
          p.vx -= p.vx * 1.6 * dt;
          p.vy -= p.vy * 1.6 * dt;
          break;
        case P.SMOKE: {
          const big = p.flag & PF.BIG;
          p.vy -= (big ? 23 : 16) * dt;
          p.vx += Math.sin(t * 1.3 + p.seed) * 8 * dt;
          p.vx -= p.vx * 1.6 * dt;
          p.vy -= p.vy * 1.2 * dt;
          break;
        }
        case P.MOTE:
          p.vx -= p.vx * 0.6 * dt;
          p.vy -= p.vy * 0.6 * dt;
          break;
        default: {
          const drag = SOFT.has(p.k) ? 4 : 1.6;
          p.vx -= p.vx * drag * dt;
          p.vy -= p.vy * drag * dt + 5 * dt;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(p: Painter, layer?: 'back' | 'front'): void {
    for (const q of this.list) {
      if (q.delay > 0) continue;
      if (layer && (SOFT.has(q.k) || q.flag & PF.BACK ? 'back' : 'front') !== layer) continue;
      const k = q.life / q.max;
      const x = q.x;
      const y = q.y;
      const sp = Math.hypot(q.vx, q.vy) || 1;
      const ux = q.vx / sp;
      const uy = q.vy / sp;
      switch (q.k) {
        case P.SPARK: {
          const S = this.sparks;
          const head = k > 0.6 ? S[0] : k > 0.3 ? S[1] : S[2];
          const len = Math.min(9, 1 + sp * 0.022);
          p.line(x - ux * len, y - uy * len, x - ux * len * 0.4, y - uy * len * 0.4, k > 0.5 ? head : S[S.length - 1]);
          p.line(x - ux * len * 0.45, y - uy * len * 0.45, x, y, head);
          p.glow(x, y, 3, head, 0.45 * k);
          break;
        }
        case P.MOTE: {
          const len = Math.min(14, 0.5 + sp * 0.026) * q.size;
          const a = k < 0.35 ? k / 0.35 : 1;
          p.line(x - ux * len, y - uy * len, x - ux * len * 0.35, y - uy * len * 0.35, scale(q.col, 0.55), a);
          p.line(x - ux * len * 0.4, y - uy * len * 0.4, x, y, q.col, a);
          p.glow(x, y, 2.5 + q.size, q.col, 0.4 * k);
          break;
        }
        case P.STREAK: {
          const L = clamp(sp / 30, 1, 7);
          for (let d = L; d >= 0; d -= 0.5) {
            p.dot(
              x - ux * d,
              y - uy * d,
              d < 1 ? WHITE : d < L * 0.5 ? q.col : scale(q.col, 0.6),
              d < L * 0.5 ? 1 : 1.2 - d / L
            );
          }
          p.glow(x, y, 4, q.col, 0.4);
          break;
        }
        case P.DUST:
          p.disc(x, y, q.size * (0.6 + (1 - k) * 0.9), q.col, Math.pow(k, 1.3) * 0.72);
          break;
        case P.SMOKE: {
          const age = 1 - k;
          const big = q.flag & PF.BIG;
          const r = q.size * (0.65 + Math.min(1, age * 2.5) * 0.45 + age * (big ? 0.5 : 0.4));
          const a = Math.min(1, age * 12) * Math.min(1, k * 2.4) * (big ? 0.7 : 0.58);
          const c = q.col ? mix(q.col, rampAt(SMOKE_RAMP, age), age) : rampAt(SMOKE_RAMP, age * 1.05);
          p.disc(x, y, r, c, a * 0.45);
          p.disc(x + r * 0.05, y + r * 0.06, r * 0.74, c, a * 0.62);
          if (age < 0.5) p.disc(x - r * 0.22, y - r * 0.3, r * 0.5, mix(c, WHITE, 0.12), a * 0.4 * (1 - age * 2));
          break;
        }
        case P.FIRE: {
          const age = 1 - k;
          const heat = Math.min(0.999, Math.pow(age, 0.62) + (q.seed % 1) * 0.1);
          const F = this.fireRamp;
          const n = F.length;
          const r = q.size * (0.7 + age * 0.45);
          const body = F[Math.min(n - 1, Math.floor(heat * n))];
          const rim = F[Math.min(n - 1, Math.floor(heat * n) + 1)];
          const hot = F[Math.max(0, Math.floor(heat * n) - 2)];
          const a = Math.min(1, k * 2.6);
          p.circle(x, y, r, (d) => (d > 0.76 ? rim : d < 0.42 ? hot : body), a);
          p.glow(x, y, r * 2.2, body, 0.32 * k);
          break;
        }
        case P.GRIT:
          p.dot(x, y, q.col, Math.min(1, k * 3));
          if (q.size > 1.3) p.dot(x + 1, y, scale(q.col, 0.7), Math.min(1, k * 3));
          break;
        case P.EMBER: {
          const c = k > 0.6 ? this.sparks[0] : k > 0.3 ? this.sparks[1] : this.sparks[2];
          if (k < 0.25 && Math.sin(this.t * 40 + q.seed) < 0) break;
          p.px(x, y, c);
          if (q.size > 1.5) p.px(x, y + 1, this.sparks[this.sparks.length - 1]);
          p.glow(x, y, 3 + q.size, c, 0.35 * k);
          break;
        }
        default: {
          const tw = 0.6 + 0.4 * Math.sin(this.t * (8 + (q.seed % 5)) + q.seed);
          if (q.size < 1) {
            if (tw * k > 0.25) p.px(x, y, tw > 0.8 ? WHITE : q.col);
            p.glow(x, y, 3, q.col, 0.4 * k * tw);
            break;
          }
          sparkle(p, x, y, q.size * tw * Math.min(1, k * 3), q.col, scale(q.col, 0.75), 0.5 * k * tw);
        }
      }
    }
  }
}

export const B = { SHARD: 0, CHUNK: 1, DRIP: 2 } as const;

export interface BitItem {
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  s: number;
  c: number;
  g: number;
  drag: number;
  bounce: number;
  life: number;
  max: number;
  rest: boolean;
  pts?: number[];
  pvy?: number;
}

export class Bits {
  list: BitItem[] = [];
  ground: (x: number) => number;

  constructor(opts: { ground?: (x: number) => number } = {}) {
    this.ground = opts.ground ?? (() => Infinity);
  }

  add(b: Partial<BitItem> & { x: number; y: number }): void {
    const life = b.life ?? 1;
    this.list.push({
      kind: B.SHARD,
      vx: 0,
      vy: 0,
      a: 0,
      va: 0,
      s: 1,
      c: WHITE,
      g: 1,
      drag: 0,
      bounce: 0,
      rest: false,
      ...b,
      life,
      max: life,
    });
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if ((b.life -= dt) <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      if (b.rest) continue;
      b.vy += GRAVITY * b.g * dt;
      b.vx -= b.vx * b.drag * dt;
      b.vy -= b.vy * b.drag * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.va * dt;
      const floor = this.ground(b.x);
      const sp = b.vy;
      if (b.g <= 0 || b.y < floor || sp <= 0) continue;
      b.y = floor - 0.01;
      if (b.kind === B.DRIP) b.life = 0;
      else if (b.bounce > 0 && sp > 70) {
        b.vy = -sp * b.bounce;
        b.vx *= 0.7;
        b.va *= 0.6;
      } else {
        b.rest = true;
        b.vx = b.vy = 0;
      }
    }
  }

  draw(p: Painter): void {
    for (const b of this.list) {
      const a = Math.min(1, b.life / 0.4);
      const ca = Math.cos(b.a);
      const sa = Math.sin(b.a);
      if (b.kind === B.SHARD) {
        for (let d = -b.s / 2; d <= b.s / 2; d += 0.5) {
          p.dot(b.x + ca * d, b.y + sa * d, d > b.s / 2 - 0.6 ? WHITE : b.c, a);
        }
      }
    }
  }
}

export class Lights {
  list: Array<{ x: number; y: number; r: number; color: number; k: number; life: number; max: number }> = [];
  add(x: number, y: number, r: number, color: string | number, k: number, life: number): void {
    this.list.push({ x, y, r, color: hex(color), k, life, max: life });
  }
  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      if ((this.list[i].life -= dt) <= 0) this.list.splice(i, 1);
    }
  }
  draw(p: Painter): void {
    for (const l of this.list) {
      const k = l.life / l.max;
      p.glow(l.x, l.y, l.r * (0.55 + 0.45 * k), l.color, l.k * k * k);
    }
  }
}

// ---- Sprite Fusion Signature Drawing Primitives

export function sparkle(p: Painter, x: number, y: number, arm: number, c: number, tip = c, k = 0.6): void {
  const n = Math.round(arm);
  if (n < 1) return;
  const X = Math.floor(x);
  const Y = Math.floor(y);
  for (let d = 1; d <= n; d++) {
    const cc = d > n * 0.6 ? tip : c;
    for (const [dx, dy] of CROSS) p.px(X + dx * d, Y + dy * d, cc);
  }
  if (n >= 3) for (const [dx, dy] of DIAG) p.px(X + dx, Y + dy, c);
  if (n >= 6) for (const [dx, dy] of DIAG) p.px(X + dx * 2, Y + dy * 2, tip);
  p.px(X, Y, WHITE);
  p.glow(x, y, 4 + n * 2, c, k);
}

export function glint(p: Painter, x: number, y: number, arm: number, c: number, k = 0.4, tip = scale(c, 0.8)): void {
  const n = Math.round(arm);
  const X = Math.floor(x);
  const Y = Math.floor(y);
  if (n < 0) return;
  for (let d = 1; d <= n; d++) {
    const cc = d === n && n > 1 ? tip : c;
    p.px(X + d, Y, cc);
    p.px(X - d, Y, cc);
    p.px(X, Y + d, cc);
    p.px(X, Y - d, cc);
  }
  p.px(X, Y, n > 0 ? WHITE : c);
  p.glow(X + 0.5, Y + 0.5, 3 + n * 2.5, c, k);
}

export function flare(p: Painter, x: number, y: number, L: number, k: number, R: readonly number[]): void {
  if (L < 1) return;
  const n = R.length;
  for (let i = 0; i < 8; i++) {
    const an = (i * Math.PI) / 4;
    const len = i % 4 === 0 ? L : i % 2 === 0 ? L * 0.6 : L * 0.3;
    const ca = Math.cos(an);
    const sa = Math.sin(an);
    for (let d = 0; d <= len; d += 0.5) {
      const u = d / len;
      p.dot(
        x + ca * d,
        y + sa * d,
        u < 0.35 ? WHITE : u < 0.7 ? R[n - 2] : R[n - 3],
        u < 0.6 ? 1 : k * 1.5 * (1 - u) + 0.2
      );
    }
  }
}

export function band(
  p: Painter,
  cx: number,
  cy: number,
  r: number,
  sy: number,
  th: number,
  k: number,
  R: readonly number[],
  keep: (ang: number) => boolean = () => true,
  hot = false
): void {
  if (r <= 0 || k <= 0) return;
  const n = R.length;
  for (let j = 0, m = Math.ceil(r * TAU * 1.2); j < m; j++) {
    const ang = (j / m) * TAU;
    if (!keep(ang)) continue;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let o = th; o >= 0; o -= 0.5) {
      const u = o / th;
      const c = u < 0.15 ? (hot ? WHITE : R[n - 1]) : u < 0.4 ? R[n - 2] : u < 0.7 ? R[n - 3] : R[n - 4];
      p.dot(cx + ca * (r - o), cy + sa * (r - o) * sy, c, k * (u < 0.4 ? 1.2 : 1.15 - u));
    }
  }
}

// ---- Melee swing helpers

export interface SwingSpec {
  cx: number;
  cy: number;
  R: number;
  sy: number;
  rot: number;
  a0: number;
  dir: number;
  k: number;
}

export const swing = (o: Partial<SwingSpec>): SwingSpec => ({
  cx: 0,
  cy: 0,
  R: 30,
  sy: 1,
  rot: 0,
  a0: 0,
  dir: 1,
  k: 0,
  ...o,
});

export function onSwing(s: SwingSpec, r: number, u: number): [number, number] {
  const a = s.a0 + s.dir * u;
  const lx = Math.cos(a) * r;
  const ly = Math.sin(a) * r * s.sy - s.k * (s.R - r);
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  return [s.cx + lx * c - ly * n, s.cy + lx * n + ly * c];
}

export function travel(s: SwingSpec, u: number) {
  const [x0, y0] = onSwing(s, s.R, u);
  const [x1, y1] = onSwing(s, s.R, u + 0.01);
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  return { x: x0, y: y0, dx: (x1 - x0) / l, dy: (y1 - y0) / l, a: s.a0 + s.dir * u };
}

function plane(s: SwingSpec, x: number, y: number): [number, number] {
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  const dx = x - s.cx;
  const dy = y - s.cy;
  const lx = dx * c + dy * n;
  const ly = -dx * n + dy * c;
  if (!s.k) return [Math.hypot(lx, ly / s.sy), Math.atan2(ly / s.sy, lx)];
  const m = ly + s.k * s.R;
  const A = s.sy * s.sy - s.k * s.k;
  const Bv = 2 * m * s.k;
  const Cc = lx * lx * s.sy * s.sy + m * m;
  const r = (-Bv + Math.sqrt(Bv * Bv + 4 * A * Cc)) / (2 * A);
  return [r, Math.atan2((m - s.k * r) / s.sy, lx)];
}

export function smear(
  p: Painter,
  s: SwingSpec,
  u0: number,
  u1: number,
  wMax: number,
  fn: (u: number, r: number, out: ShadeOut, a: number) => void,
  half = 0,
  pad = 1
): void {
  if (u1 - u0 < 0.005) return;
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  const A = s.R + pad + 1;
  const Bn = A * s.sy + s.k * (wMax + 2);
  const hx = Math.hypot(A * c, Bn * n) + 1;
  const hy = Math.hypot(A * n, Bn * c) + 1;
  const rIn = s.R - wMax - 1;
  const over = Math.abs(n) * A + s.k * (wMax + 2) + 2;
  const y0 = half > 0 ? s.cy - over : s.cy - hy;
  const y1 = half < 0 ? s.cy + over : s.cy + hy;
  p.shade(s.cx - hx, y0, s.cx + hx, y1, (x, y, out) => {
    const [r, a] = plane(s, x, y);
    if (r > s.R + pad || r < rIn) return;
    if (half && (Math.sin(a) < 0 ? -1 : 1) !== half) return;
    let u = (s.dir * (a - s.a0)) % TAU;
    if (u < 0) u += TAU;
    while (u < u0) u += TAU;
    if (u > u1) return;
    fn(u, r, out, a);
  });
}

export function trace(
  p: Painter,
  s: SwingSpec,
  r: number,
  u0: number,
  u1: number,
  c: number,
  a: number | ((u: number) => number),
  half = 0,
  step = 0.6
): void {
  const du = step / Math.max(4, r);
  for (let u = u0; u <= u1; u += du) {
    const g = s.a0 + s.dir * u;
    if (half && (Math.sin(g) < 0 ? -1 : 1) !== half) continue;
    const [x, y] = onSwing(s, r, u);
    const k = typeof a === 'function' ? a(u) : a;
    if (k > 0) p.dot(x, y, c, k);
  }
}

export function glowAlong(
  p: Painter,
  s: SwingSpec,
  r: number,
  u0: number,
  u1: number,
  rad: number,
  c: number,
  k: number | ((u: number) => number),
  half = 0,
  step = 0.35
): void {
  for (let u = u0; u <= u1; u += step) {
    const g = s.a0 + s.dir * u;
    if (half && (Math.sin(g) < 0 ? -1 : 1) !== half) continue;
    const [x, y] = onSwing(s, r, u);
    const kk = typeof k === 'function' ? k(u) : k;
    if (kk > 0.004) p.glow(x, y, rad, c, kk);
  }
}

// ---- Impact & Nature helpers

export interface HitSpike {
  a: number;
  len: number;
  w: number;
}

export function spikes(
  R: Rng,
  n: number,
  aim: number,
  opts: { len?: [number, number]; w?: [number, number]; fwd?: number; back?: number; jag?: number; jit?: number } = {}
): HitSpike[] {
  const { len = [7, 10], w = [1.5, 2.1], fwd = 1.8, back = 0.6, jag = 1, jit = 0.18 } = opts;
  return Array.from({ length: n }, (_, i) => {
    const a = aim + (i / n) * TAU + R.range(-jit, jit);
    const cb = Math.cos(a - aim);
    const L =
      R.range(len[0], len[1]) *
      (1 + fwd * Math.pow(Math.max(0, cb), 3) + back * Math.pow(Math.max(0, -cb), 3)) *
      (i % 2 ? jag : 1);
    return { a, len: L, w: R.range(w[0], w[1]) * (i % 2 ? Math.sqrt(jag) : 1) };
  });
}

export function impactStar(
  p: Painter,
  x: number,
  y: number,
  list: HitSpike[],
  sc: number,
  th: number,
  cols: [number, number, number, number],
  a = 1,
  heart = 2.4
): void {
  const [rim, body, inner, core] = cols;
  for (let pass = 0; pass < 3; pass++) {
    for (const s of list) {
      const c = Math.cos(s.a);
      const sn = Math.sin(s.a);
      const L = s.len * sc;
      for (let d = 0; d <= L; d += 0.5) {
        if (pass === 2 && d > L * 0.55) break;
        const hw0 = s.w * th * (1 - d / L) * Math.min(1, 0.5 + d / 3);
        const hw = pass === 0 ? hw0 + 0.8 : pass === 1 ? hw0 : hw0 * 0.45;
        const col = pass === 0 ? rim : pass === 1 ? (d < L * 0.35 ? inner : body) : core;
        for (let o = -hw; o <= hw; o += 0.5) p.dot(x + c * d - sn * o, y + sn * d + c * o, col, a);
      }
    }
  }
  const r = heart * sc * Math.sqrt(th);
  p.circle(x, y, r + 0.8, inner, a);
  p.circle(x, y, r, core, a);
}

export function brokenRing(
  p: Painter,
  x: number,
  y: number,
  r: number,
  th: number,
  segs: Array<{ a: number; gap: number; dr: number; w?: number }>,
  brk: number,
  c: number,
  c2 = c,
  k = 1,
  sy = 1,
  maxY = Infinity
): void {
  if (r <= 0 || k <= 0) return;
  const full = TAU / segs.length;
  for (const s of segs) {
    const span = full * (1 - s.gap * brk) + 0.02;
    const rr = r * (1 + s.dr * brk);
    const m = Math.max(4, Math.ceil(rr * span * 1.8));
    for (let j = 0; j <= m; j++) {
      const u = j / m;
      const ang = s.a + (u - 0.5) * span;
      const w = Math.max(0.5, th * (s.w ?? 1) * (1 - brk * Math.pow(Math.abs(2 * u - 1), 1.6)));
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      for (let o = -w / 2; o <= w / 2 + 0.01; o += 0.5) {
        if (y + sa * (rr + o) * sy < maxY) p.dot(x + ca * (rr + o), y + sa * (rr + o) * sy, o > -0.26 ? c : c2, k);
      }
    }
  }
}

export function dustRing(
  p: Painter,
  cx: number,
  cy: number,
  r: number,
  w: number,
  k: number,
  c: number,
  opts: { sy?: number; ph?: number; brk?: number; lit?: number; maxY?: number; half?: number } = {}
): void {
  const { sy = 0.2, ph = 0, brk = 0, lit = 0.28, maxY = Infinity, half = 0 } = opts;
  if (k <= 0.01 || r <= 0) return;
  const W = w * 1.6;
  const lite = mix(c, WHITE, lit);
  const y0 = Math.floor(cy - (r + W) * sy) - 1;
  const y1 = Math.min(maxY - 1, Math.ceil(cy + (r + W) * sy) + 1);
  const x0 = Math.floor(cx - r - W) - 1;
  const x1 = Math.ceil(cx + r + W) + 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = (y + 0.5 - cy) / sy;
      if ((half < 0 && dy >= 0) || (half > 0 && dy < 0)) continue;
      const d = Math.hypot(dx, dy);
      const g = Math.atan2(dy, dx);
      const lumpy =
        0.6 + 0.3 * Math.sin(5 * g + ph) + 0.18 * Math.sin(11 * g + ph * 2.1) + 0.12 * Math.sin(17 * g + ph * 0.7);
      const wt = w * lumpy;
      const off = Math.abs(d - r - w * 0.25 * Math.sin(7 * g + ph));
      if (off >= wt) continue;
      const tear = brk > 0 ? clamp((0.55 + 0.45 * Math.sin(6 * g + ph * 1.7) - brk) / 0.25) : 1;
      const a = k * (1 - Math.pow(off / wt, 2)) * tear;
      if (a > 0.01) p.blend(x, y, dy < 0 && d > r - wt * 0.3 ? lite : c, a);
    }
  }
}

export const SIGILS = [
  ['..#..', '.#.#.', '#.#.#', '..#..', '.###.', '..#..', '.#.#.'],
  ['#...#', '.#.#.', '..#..', '.###.', '..#..', '.#.#.', '#...#'],
  ['#....', '##...', '#.#..', '#..#.', '#.#..', '##...', '#....'],
  ['..#..', '#.#.#', '.###.', '..#..', '..#..', '.#.#.', '#...#'],
  ['#.#.#', '#.#.#', '#####', '..#..', '..#..', '..#..', '.###.'],
  ['#...#', '##.##', '#.#.#', '#...#', '#.#.#', '##.##', '#...#'],
  ['..#..', '.#.#.', '#...#', '.#.#.', '..#..', '..#..', '..#..'],
  ['#..#.', '#.#..', '##...', '#....', '##...', '#.#..', '#..#.'],
];

export function sigil(
  p: Painter,
  i: number,
  x: number,
  y: number,
  c: number,
  a = 1,
  edge = 0
): void {
  const g = SIGILS[((i % SIGILS.length) + SIGILS.length) % SIGILS.length];
  const X = Math.round(x) - 2;
  const Y = Math.round(y) - 3;
  if (edge) {
    for (const [dx, dy] of CROSS) p.sprite(g, {}, X + dx, Y + dy, { tint: edge, a });
  }
  p.sprite(g, {}, X, Y, { tint: c, a });
}

export function oval(
  p: Painter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: number | ((g: number) => number),
  a: number | ((g: number) => number) = 1,
  keep: ((g: number) => boolean) | null = null
): void {
  if (rx < 0.5) return;
  const n = Math.ceil(Math.max(rx, ry) * TAU * 1.5) + 6;
  const fc = typeof c === 'function';
  const fa = typeof a === 'function';
  for (let j = 0; j < n; j++) {
    const g = (j / n) * TAU;
    if (keep && !keep(g)) continue;
    p.dot(cx + Math.cos(g) * rx, cy + Math.sin(g) * ry, fc ? c(g) : c, fa ? a(g) : a);
  }
}

export function drawLeaf(
  p: Painter,
  x: number,
  y: number,
  len: number,
  wid: number,
  ang: number,
  fl: number,
  pal: [number, number, number, number],
  alpha = 1
): void {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const sq = Math.cos(fl);
  const w = Math.max(0.55, Math.abs(sq) * wid);
  const under = sq < 0;
  const R = Math.ceil(len / 2 + 2);
  const X = Math.round(x);
  const Y = Math.round(y);
  const inside = (i: number, j: number): number => {
    const u = (i + 0.5) * ca + (j + 0.5) * sa + len / 2;
    const v = -(i + 0.5) * sa + (j + 0.5) * ca;
    if (u < 0 || u > len) return 0;
    const half = w * Math.pow(Math.sin((Math.PI * u) / len), 0.75);
    return Math.abs(v) <= half ? (v < 0 ? 1 : 2) : 0;
  };
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      const s = inside(i, j);
      if (!s) {
        if (inside(i - 1, j) || inside(i + 1, j) || inside(i, j - 1) || inside(i, j + 1)) {
          p.dot(X + i, Y + j, pal[0], alpha);
        }
        continue;
      }
      const u = (i + 0.5) * ca + (j + 0.5) * sa + len / 2;
      const v = -(i + 0.5) * sa + (j + 0.5) * ca;
      const rib = Math.abs(v) < 0.5 && u > len * 0.12 && u < len * 0.88 && w > 1.2;
      p.dot(X + i, Y + j, rib ? pal[1] : (s === 1) !== under ? pal[3] : pal[2], alpha);
    }
  }
  p.dot(X - ca * (len / 2 + 1), Y - sa * (len / 2 + 1), pal[1], alpha);
}
