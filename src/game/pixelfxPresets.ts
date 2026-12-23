/**
 * Sprite Fusion Free Pixel Art VFX Presets (TypeScript port)
 * -----------------------------------------------------------
 * Adapted from patch-gg/pixelfx (https://github.com/patch-gg/pixelfx) &
 * Sprite Fusion's open-source Pixel Art VFX presets
 * (https://www.spritefusion.com/pixel-art-vfx), MIT License:
 * Copyright (c) 2026 Patch
 * Copyright (c) 2026 Hugo Duprez
 */

import {
  B,
  Bits,
  Lights,
  P,
  PAL,
  PF,
  Painter,
  Particles,
  Rng,
  TAU,
  WHITE,
  band,
  brokenRing,
  clamp,
  dustRing,
  ease,
  fit,
  flare,
  glint,
  glowAlong,
  impactStar,
  mix,
  onSwing,
  oval,
  rand,
  seg,
  sigil,
  smear,
  smooth,
  sparkle,
  spikes,
  swing,
  trace,
  travel,
} from './pixelfxCore';

export type PresetId =
  | 'sword_slash'
  | 'thrust'
  | 'spin_slash'
  | 'parry'
  | 'hit_spark'
  | 'crit_hit'
  | 'explosion'
  | 'collect_burst'
  | 'poof'
  | 'heavy_landing'
  | 'mana_burst'
  | 'heal'
  | 'dash_gust'
  | 'blink_in'
  | 'shock_ring'
  | 'debris';

export interface PresetInstance {
  update(dt: number): void;
  drawBack?(p: Painter, t: number): void;
  draw(p: Painter, t: number): void;
}

export interface PresetSpec {
  id: PresetId;
  size: [number, number];
  origin: [number, number];
  duration: number;
  frames: number;
  hasBack: boolean;
  create(palette: readonly string[], seed: number): PresetInstance;
}

function sparksFor(C: readonly number[]): number[] {
  const n = C.length;
  return [WHITE, C[Math.max(0, n - 2)], C[Math.max(0, n - 3)], C[Math.max(0, n - 5)]];
}

// 1. melee/sword-slash.js — tilted crescent whip + inner echo + dotted trace + tip glint & sparks
function createSwordSlash(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const Rg = new Rng(seed);
  const ps = new Particles({ rng: Rg, ground: () => 40, sparks: sparksFor(C) });
  const R0 = 36;
  const a0 = -2.45;
  const a1 = 0.95;

  const onArc = (s: { cx: number; cy: number; R: number; sy: number; rot: number }, r: number, a: number): [number, number] => {
    const lx = Math.cos(a) * r;
    const ly = Math.sin(a) * r * s.sy;
    const c = Math.cos(s.rot);
    const n = Math.sin(s.rot);
    return [s.cx + lx * c - ly * n, s.cy + lx * n + ly * c];
  };

  interface SlashArc {
    cx: number;
    cy: number;
    R: number;
    sy: number;
    rot: number;
    a0: number;
    a1: number;
    W: number;
    t0: number;
    sweep: number;
    hold: number;
    trail: number;
    ramp: number[];
  }

  const A: SlashArc = {
    cx: 2,
    cy: 0,
    R: R0,
    sy: 0.68,
    rot: -0.32,
    a0,
    a1,
    W: 11,
    t0: 0,
    sweep: 0.055,
    hold: 0.055,
    trail: 0.22,
    ramp: C,
  };
  const E: SlashArc = {
    ...A,
    R: R0 * (30 / 38),
    W: 4.5,
    a0: a0 + (a1 - a0) * 0.1,
    a1: a1 - (a1 - a0) * 0.06,
    t0: 0.015,
    hold: 0.03,
    trail: 0.18,
    ramp: C.slice(0, 6),
  };

  const [tx, ty] = onArc(A, A.R - A.W * 0.3, A.a1);
  const [tx2, ty2] = onArc(A, A.R - A.W * 0.3, A.a1 + 0.05);
  const tl = Math.hypot(tx2 - tx, ty2 - ty) || 1;
  const tip = { x: tx, y: ty, dx: (tx2 - tx) / tl, dy: (ty2 - ty) / tl };

  const crescent = (p: Painter, s: SlashArc, ta: number, L: number, W: number, age: number) => {
    if (Math.abs(L) < 0.02 || W < 0.3) return;
    const R = s.ramp;
    const n = R.length;
    const dir = Math.sign(L);
    const span = Math.abs(L);
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    const Bv = s.R + 2;
    p.shade(s.cx - Bv, s.cy - Bv, s.cx + Bv, s.cy + Bv, (x, y, out) => {
      const dx = x - s.cx;
      const dy = y - s.cy;
      const lx = dx * c + dy * sn;
      const ly = (-dx * sn + dy * c) / s.sy;
      const r = Math.hypot(lx, ly);
      if (r > s.R + 0.5 || r < s.R - W - 1) return;
      let u = (dir * (Math.atan2(ly, lx) - ta)) % TAU;
      if (u < 0) u += TAU;
      if (u > span) return;
      const v = u / span;
      const w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, 2.2)), 0.6);
      if (w < 0.35) return;
      const q = (s.R - r) / w;
      if (q < 0 || q > 1) return;
      const ci = q < 0.24 && age < 0.5 ? 0 : Math.round(q * (n - 1) * 0.75 + age * 2.4 - v * 0.8 + 0.4);
      out.c = R[n - 1 - clamp(ci, 0, n - 1)];
      out.a = Math.min(1, v / 0.4);
    });
    for (let u = 0; u <= span; u += 0.35) {
      const [gx, gy] = onArc(s, s.R - W * 0.4, ta + dir * u);
      p.glow(gx, gy, 5 + W, R[n - 3], 0.24 * (1 - age) * (u / span));
    }
  };

  const drawSlash = (p: Painter, s: SlashArc, t: number) => {
    const u = t - s.t0;
    if (u < 0) return;
    const span = s.a1 - s.a0;
    const head = ease.outExpo(clamp(u / s.sweep));
    const tail = smooth(s.sweep + s.hold, s.sweep + s.hold + s.trail, u);
    const age = clamp(u / (s.sweep + s.hold + s.trail));
    if (tail < 1) crescent(p, s, s.a0 + span * tail, span * (head - tail), s.W * (1 - tail * 0.55), age);
    const th = 0.75 * (1 - clamp((u - s.sweep - s.hold) / (s.trail + 0.16)));
    if (tail > 0.02 && th > 0) {
      const step = 0.6 / (Math.abs(span) * s.R);
      for (let k = 0; k <= tail; k += step) {
        const [x, y] = onArc(s, s.R - 0.5, s.a0 + span * k);
        p.dot(x, y, s.ramp[Math.min(s.ramp.length - 1, 3)], th * (0.4 + 0.6 * k));
      }
    }
  };

  let t = 0;
  let landed = false;
  return {
    update(dt) {
      t += dt;
      if (!landed && t >= A.sweep) {
        landed = true;
        for (let i = 0; i < 10; i++) {
          const a = Math.atan2(tip.dy, tip.dx) + Rg.range(-0.5, 0.5);
          const sp = Rg.range(130, 320);
          ps.spawn(P.SPARK, tip.x, tip.y, Math.cos(a) * sp, Math.sin(a) * sp, Rg.range(0.12, 0.3));
        }
        for (let i = 0; i < 14; i++) {
          const a = a0 + (a1 - a0) * Rg.range(0.3, 1);
          const [x, y] = onArc(A, A.R, a);
          const ox = x - A.cx;
          const oy = y - A.cy;
          const l = Math.hypot(ox, oy) || 1;
          const sp = Rg.range(28, 90);
          ps.spawn(P.MOTE, x, y, (ox / l) * sp, (oy / l) * sp - 10, Rg.range(0.2, 0.36), C[4 + Rg.int(0, 1)], 0.6);
        }
      }
      ps.update(dt);
    },
    draw(p) {
      drawSlash(p, E, t);
      drawSlash(p, A, t);
      const g = t - A.sweep * 0.6;
      if (g > 0 && g < 0.2) {
        sparkle(p, tip.x, tip.y, 8 * ease.outBack(Math.min(1, g / 0.04)) * (1 - g / 0.2), C[5], C[3], 0.6);
      }
      if (t < 0.26) {
        const [x, y] = onArc(A, A.R - 4, A.a0 + (A.a1 - A.a0) * ease.outExpo(clamp(t / A.sweep)));
        p.glow(x, y, 32, C[4], 0.45 * (1 - t / 0.26));
      }
      ps.draw(p);
    },
  };
}

// 2. melee/thrust.js — piercing lance streaks + speed lines + long 4-pt star + pierce ring
function longStar(p: Painter, x: number, y: number, L: number, k: number, C: readonly number[]): void {
  if (L < 1) return;
  const arms: readonly [number, number, number][] = [
    [1, 0, L],
    [-1, 0, L * 0.68],
    [0, -1, L * 0.42],
    [0, 1, L * 0.42],
  ];
  for (const [dx, dy, len] of arms) {
    for (let d = 1; d <= len; d += 0.5) {
      const u = d / len;
      const c = u < 0.3 ? WHITE : u < 0.65 ? C[5] : C[4];
      p.dot(x + dx * d, y + dy * d, c, u < 0.7 ? 1 : 1 - (u - 0.7) / 0.35);
      if (u < 0.25 && len > 6) {
        p.dot(x + dx * d - dy, y + dy * d + dx, C[5]);
        p.dot(x + dx * d + dy, y + dy * d - dx, C[5]);
      }
    }
  }
  for (const [dx, dy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    for (let d = 1; d <= Math.min(3, L * 0.14); d++) p.px(x + dx * d, y + dy * d, d < 2 ? C[5] : C[4]);
  }
  p.px(x, y, WHITE);
  p.glow(x, y, 5 + L * 1.2, C[4], 0.36 * k);
  p.glow(x, y, 3 + L * 0.4, WHITE, 0.3 * k);
}

function createThrust(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const Rg = new Rng(seed);
  const ps = new Particles({ rng: Rg, ground: () => 24, sparks: sparksFor(C) });
  const lights = new Lights();
  const HX = 0;
  const HY = 0;
  const REACH = 52;
  const TX = HX + REACH;
  const TY = HY;
  const OUT = 0.05;
  const HOLD = 0.045;
  const PULL = 0.16;

  const streaks = [-6, -3.5, -1.8, 0, 1.8, 3.5, 6].map((off) => ({
    off,
    x0: HX + Rg.range(0, 4) + Math.abs(off) * 0.5,
    t0: Rg.range(0, 0.014) + Math.abs(off) * 0.002,
    w: off === 0 ? 2 : 1,
    hot: off === 0,
    len: Rg.range(0.75, 1),
  }));
  const lines: Array<{ x: number; y: number; l: number; v: number; t: number }> = [];
  let t = 0;
  let struck = false;

  return {
    update(dt) {
      t += dt;
      if (t < OUT + 0.07 && Rg.chance(0.5)) {
        const s = Rg.sign();
        lines.push({ x: HX + Rg.range(0, REACH * 0.6), y: HY + s * Rg.range(6, 14), l: Rg.range(14, 32), v: Rg.range(200, 320), t });
      }
      for (let i = lines.length - 1; i >= 0; i--) {
        if (t - lines[i].t > 0.2) lines.splice(i, 1);
      }
      for (const l of lines) l.x += l.v * dt;

      if (!struck && t >= OUT) {
        struck = true;
        lights.add(TX, TY, 36, C[4], 0.45, 0.24);
        lights.add(TX, TY, 12, WHITE, 0.6, 0.05);
        for (let i = 0; i < 11; i++) {
          const a = Rg.range(-0.5, 0.45);
          const sp = Rg.range(140, 290);
          ps.spawn(P.SPARK, TX, TY, Math.cos(a) * sp, Math.sin(a) * sp - 20, Rg.range(0.1, 0.28));
        }
        for (let i = 0; i < 8; i++) {
          const a = Rg.range(-0.85, 0.85) + (Rg.chance(0.3) ? Math.PI : 0);
          const sp = Rg.range(40, 110);
          ps.spawn(P.MOTE, TX + Rg.range(-5, 2), TY + Rg.range(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp, Rg.range(0.18, 0.34), Rg.chance(0.5) ? C[5] : C[4], 0.6);
        }
        for (let i = 0; i < 3; i++) {
          ps.spawn(P.STAR, TX + Rg.range(-8, 6), TY + Rg.range(-8, 8), 0, -2, Rg.range(0.16, 0.28), Rg.chance(0.5) ? C[5] : WHITE, Rg.range(1, 1.8), Rg.range(0.03, 0.14));
        }
      }
      ps.update(dt);
      lights.update(dt);
    },
    draw(p) {
      if (t < 0.04) sparkle(p, HX + 2, HY, 4.5 * (1 - t / 0.04) + 1, C[5], C[3], 0.4);
      for (const l of lines) {
        const k = (t - l.t) / 0.2;
        for (let d = 0; d < l.l * (1 - k * 0.6); d++) {
          p.dot(l.x - d, l.y, d < 3 ? WHITE : d < l.l * 0.4 ? C[5] : C[3], (1 - d / l.l) * (1 - k));
        }
      }
      const pull = smooth(OUT + HOLD, OUT + HOLD + PULL, t);
      for (const s of streaks) {
        const u = clamp((t - s.t0) / OUT);
        const head = ease.outExpo(u);
        if (u <= 0 || pull >= 1) continue;
        const y0 = HY + s.off;
        const end = s.x0 + (TX - s.x0) * s.len;
        const x1 = s.x0 + (end - s.x0) * head;
        const xa = s.x0 + (end - s.x0) * Math.max(pull, head * 0.35 * (1 - s.len) * 3);
        const yAt = (x: number) => y0 + (TY - y0) * clamp((x - s.x0) / (TX - s.x0)) * 0.85;
        for (let x = xa; x <= x1; x += 0.5) {
          const v = (x - xa) / Math.max(1, x1 - xa);
          const c = v > 0.88 ? WHITE : s.hot ? (v > 0.35 ? C[6] : C[5]) : v > 0.55 ? C[5] : v > 0.25 ? C[4] : C[3];
          p.dot(x, yAt(x), c, v < 0.12 ? v / 0.12 : 1);
          if (s.w > 1 && v > 0.1) p.dot(x, yAt(x) + 1, v > 0.6 ? C[5] : C[3], v < 0.2 ? v / 0.2 : 1);
        }
      }
      if (t < OUT + HOLD + PULL) {
        p.glowLine(HX + (TX - HX) * pull, HY, HX + (TX - HX) * ease.outExpo(clamp(t / OUT)), TY, 5, C[4], 0.24 * (1 - pull));
      }
      const q = t - OUT;
      if (q >= 0 && q < 0.28) {
        const g = ease.outBack(clamp(q / 0.035), 2.4) * (1 - smooth(0.06, 0.28, q)) * (1 + 0.12 * Math.sin(q * 70));
        longStar(p, TX, TY, 21 * g, 1 - q / 0.28, C);
      }
      if (q >= 0 && q < 0.16) {
        const k = q / 0.16;
        const rx = 2 + 6 * ease.outCubic(k);
        const ry = 4 + 10 * ease.outCubic(k);
        for (let a = 0; a < TAU; a += 0.06) {
          p.dot(TX + 3 + 8 * k + Math.cos(a) * rx, TY + Math.sin(a) * ry, k < 0.3 ? WHITE : C[5], 1.15 - k);
        }
      }
      ps.draw(p);
      lights.draw(p);
    },
  };
}

// 3. melee/spin-slash.js — 360 tilted ring whip + far/near depth split + white closure flare & dotted trace
function createSpinSlash(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const n = C.length;
  const Rg = new Rng(seed);
  const ps = new Particles({ rng: Rg, ground: () => 28, sparks: sparksFor(C) });
  const lights = new Lights();

  const SW = 0.14;
  const FLARE = 0.22;
  const turn = (tt: number) => 1 - Math.pow(1 - clamp(tt / SW), 1.6);
  const passedAt = (f: number) => SW * (1 - Math.pow(1 - clamp(f), 1 / 1.6));

  const A = swing({ cx: 0, cy: 0, R: 40, sy: 0.3, rot: -0.1, a0: 0.5, dir: -1, k: 0.14 });
  const E = { ...A, R: 32, k: 0.1 };
  const DIM = [C[0], C[0], C[1], C[2], C[3], C[4], C[5]];
  let t = 0;
  let closed = false;
  let lastU = 0;

  const body = (p: Painter, s: typeof A, w0: number, lag: number, half: number, rim: boolean) => {
    const U = TAU * turn(t - lag);
    const ramp = half < 0 ? DIM : C;
    if (U < 0.02 || t - lag > SW + 0.02) return;
    smear(
      p,
      s,
      0,
      U,
      w0,
      (u, r, out) => {
        const age = t - lag - passedAt(u / TAU);
        const lead = U - u;
        const w = w0 * Math.pow(clamp(lead / 0.85), 0.5) * (0.3 + 0.7 * Math.exp(-age / 0.065)) * Math.pow(clamp(u / 1.2), 0.7);
        if (w < 0.45) return;
        const q = (s.R - r) / w;
        if (q < 0 || q > 1) return;
        const ci = rim && q < 0.26 && age < 0.05 ? 0 : Math.round(q * (n - 1) * 0.7 + age * 14 + (rim ? 0.4 : 1.4));
        out.c = ramp[n - 1 - clamp(ci, 0, n - 1)];
        out.a = Math.min(1, u / 1.0 + 0.2);
      },
      half
    );
  };

  const ring = (p: Painter, half: number) => {
    body(p, E, 4.5, 0.02, half, false);
    body(p, A, 13, 0, half, true);
    if (t < SW + 0.03) {
      glowAlong(
        p,
        A,
        A.R - 5,
        0,
        TAU * turn(t),
        12,
        C[4],
        (u) => (half < 0 ? 0.2 : 0.3) * Math.exp(-(t - passedAt(u / TAU)) / 0.07),
        half
      );
    }
    if (t < SW) return;
    const f = (t - SW) / FLARE;
    const ramp = half < 0 ? DIM : C;
    if (f < 1) {
      const R = A.R + 5 * ease.outCubic(f);
      const th = f < 0.14 ? 8 : Math.max(1, 5.5 * Math.pow(1 - f, 1.5) + 0.5);
      const S = { ...A, R };
      const step = f < 0.14 ? 6 : f < 0.32 ? 5 : f < 0.58 ? 4 : 3;
      smear(
        p,
        S,
        0,
        TAU,
        th,
        (_u, r, out) => {
          const q = (R - r) / th;
          if (q < 0 || q > 1) return;
          out.c = f < 0.14 ? (q < 0.6 ? WHITE : ramp[5]) : q < 0.45 ? ramp[step] : ramp[step - 1];
          out.a = f < 0.4 ? 1 : 1.3 - f;
        },
        half
      );
      glowAlong(p, S, R - 2, 0, TAU, 12, C[4], 0.32 * (1 - f) * (1 - f), half);
    }
    const k = 1 - clamp((t - SW - 0.04) / 0.28);
    if (k > 0) trace(p, A, A.R - 0.5, 0, TAU, ramp[4], (u) => clamp(k * 1.5 - rand(Math.floor(u * 30), 5) * 0.8) * 0.95, half);
  };

  return {
    update(dt) {
      t += dt;
      const U = TAU * turn(t);
      if (t < SW) {
        for (let u = lastU; u < U; u += 0.35) {
          const tr = travel(A, u);
          const ox = tr.x - A.cx;
          const oy = tr.y - A.cy;
          const l = Math.hypot(ox, oy) || 1;
          const sp = Rg.range(36, 110);
          ps.spawn(
            P.MOTE,
            tr.x,
            tr.y,
            tr.dx * sp + (ox / l) * sp * 0.35,
            tr.dy * sp * 0.6 - Rg.range(5, 24),
            Rg.range(0.16, 0.32),
            C[4 + Rg.int(0, 1)],
            0.55,
            0,
            Math.sin(tr.a) < 0 ? PF.BACK : 0
          );
        }
        lastU = U;
      }
      if (!closed && t >= SW) {
        closed = true;
        lights.add(A.cx, A.cy + 2, 72, C[4], 0.4, 0.3);
        const end = travel(A, TAU);
        for (let i = 0; i < 8; i++) {
          const a = Math.atan2(end.dy, end.dx) + Rg.range(-0.45, 0.35);
          const sp = Rg.range(140, 300);
          ps.spawn(P.SPARK, end.x, end.y, Math.cos(a) * sp, Math.sin(a) * sp - Rg.range(16, 56), Rg.range(0.12, 0.28));
        }
        for (let i = 0; i < 14; i++) {
          const u = Rg.range(0, TAU);
          const tr = travel(A, u);
          const sp = Rg.range(100, 220);
          ps.spawn(P.SPARK, tr.x, tr.y, tr.dx * sp, tr.dy * sp - Rg.range(16, 60), Rg.range(0.1, 0.26), 0, 1, 0, Math.sin(tr.a) < 0 ? PF.BACK : 0);
        }
        for (let i = 0; i < 5; i++) {
          const u = Rg.range(0, TAU);
          const [x, y] = onSwing(A, A.R + Rg.range(-1, 3), u);
          ps.spawn(P.STAR, x, y, 0, -Rg.range(2, 8), Rg.range(0.18, 0.32), Rg.chance(0.5) ? C[5] : WHITE, Rg.range(1.2, 2.2), Rg.range(0.02, 0.1), Math.sin(A.a0 + A.dir * u) < 0 ? PF.BACK : 0);
        }
      }
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      ring(p, -1);
      ps.draw(p, 'back');
    },
    draw(p) {
      ring(p, 1);
      if (t < 0.05) {
        const [x, y] = onSwing(A, A.R - 3, 0);
        sparkle(p, x, y, 6 * (1 - t / 0.05), C[5], C[3], 0.5);
      }
      const g = t - SW * 0.85;
      const tip = onSwing(A, A.R - 3, TAU);
      if (g > 0 && g < 0.18) sparkle(p, tip[0], tip[1], 8 * ease.outBack(Math.min(1, g / 0.04)) * (1 - g / 0.18), C[5], C[3], 0.6);
      if (t < SW + 0.04) {
        const U = TAU * turn(t);
        const [x, y] = onSwing(A, A.R - 5, U);
        const far = Math.sin(A.a0 + A.dir * U) < 0;
        p.glow(x, y, far ? 22 : 30, C[4], (far ? 0.3 : 0.5) * (1 - smooth(SW - 0.03, SW + 0.04, t)));
      }
      ps.draw(p, 'front');
      lights.draw(p);
    },
  };
}

// 4. impacts/parry.js — crossed blade flash + white 4-point star + shattered ring + gold sparks
function createParry(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const R = new Rng(seed);
  const X = 0;
  const Y = 0;
  const ps = new Particles({ rng: R, ground: () => 38, sparks: sparksFor(C) });
  const lights = new Lights();

  const sp = Array.from({ length: 8 }, (_, i) => ({
    a: (i * Math.PI) / 4 + R.range(-0.04, 0.04),
    len: i % 2 ? R.range(6, 8) : i % 4 === 0 ? R.range(18, 21) : R.range(14, 16),
    w: i % 2 ? 1.2 : 2.1,
  }));
  const segs = Array.from({ length: 6 }, (_, i) => ({
    a: (i / 6) * TAU + R.range(-0.1, 0.1),
    gap: R.range(0.55, 0.8),
    dr: R.range(0.1, 0.35),
  }));
  const edges = [-0.62 + R.range(-0.08, 0.08), Math.PI + 0.62 + R.range(-0.08, 0.08)];

  lights.add(X, Y, 48, C[4], 0.65, 0.34);
  lights.add(X, Y, 20, WHITE, 0.8, 0.07);
  for (let i = 0; i < 22; i++) {
    const s = i % 2 ? 1 : -1;
    const a = -Math.PI / 2 + s * R.range(0.3, 1.3);
    const v = R.range(120, 260);
    ps.spawn(P.SPARK, X + s * R.range(1, 3), Y, Math.cos(a) * v, Math.sin(a) * v, R.range(0.28, 0.48), WHITE, 1, i > 16 ? R.range(0.02, 0.06) : 0);
  }
  for (let i = 0; i < 8; i++) {
    const a = R.range(0, TAU);
    const v = R.range(36, 95);
    ps.spawn(P.MOTE, X, Y, Math.cos(a) * v, Math.sin(a) * v - 18, R.range(0.2, 0.4), R.pick([C[5], C[6]]), 0.6, R.range(0, 0.03));
  }
  for (let i = 0; i < 3; i++) {
    const a = R.range(0, TAU);
    const d = R.range(10, 22);
    ps.spawn(P.STAR, X + Math.cos(a) * d, Y + Math.sin(a) * d, 0, -3, R.range(0.18, 0.3), WHITE, R.range(1.6, 2.4), R.range(0.06, 0.22));
  }

  let t = 0;
  return {
    update(dt) {
      t += dt;
      ps.update(dt);
      lights.update(dt);
    },
    draw(p) {
      const u = (t - 0.025) / 0.32;
      if (u >= 0 && u < 1) {
        const r = 8 + 22 * ease.outCubic(u);
        const brk = smooth(0.15, 0.6, u);
        const i = u < 0.15 ? 6 : u < 0.35 ? 5 : u < 0.6 ? 4 : 3;
        brokenRing(p, X, Y, r, Math.max(1, 2.5 * Math.pow(1 - u, 1.2)), segs, brk, C[i], C[Math.max(2, i - 2)], u < 0.6 ? 1 : (1 - u) / 0.4, 1, 40);
        if (u < 0.5) p.glowRing(X, Y, r, 5, C[4], 0.3 * (1 - u / 0.5));
      }
      ps.draw(p);
      if (t < 0.06) {
        for (const a of edges) {
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const L = t < 0.025 ? 24 : 30;
          const k = t < 0.025 ? 1 : 0.6;
          for (let d = -L; d <= L; d += 0.5) {
            const q = Math.abs(d) / L;
            p.dot(X + ca * d, Y + sa * d, q < 0.4 ? WHITE : q < 0.75 ? C[5] : C[4], q < 0.6 ? 1 : k * (1.3 - q));
          }
          p.glowLine(X - ca * L, Y - sa * L, X + ca * L, Y + sa * L, 4, C[5], 0.35 * k);
        }
      }
      if (t < 0.028) impactStar(p, X, Y, sp, 1, 1, [C[4], WHITE, WHITE, WHITE], 1, 2.5);
      else if (t < 0.062) impactStar(p, X, Y, sp, 1.25, 0.65, [C[2], C[5], C[6], WHITE], 1, 2.5);
      else if (t < 0.098) impactStar(p, X, Y, sp, 1.38, 0.3, [C[2], C[4], C[5], C[6]], 1, 2);
      const pop = Math.exp(-t / 0.05);
      if (pop > 0.02) {
        p.glow(X, Y, 28, C[4], 0.5 * pop);
        p.glow(X, Y, 10, WHITE, 0.4 * pop);
      }
      lights.draw(p);
    },
  };
}

// 5. impacts/hit-spark.js — lopsided cross flare + white diamond core + directional cone of sparks
function ray(p: Painter, x: number, y: number, a: number, L: number, w: number, C: readonly number[], from = 0): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let d = from * L; d <= L; d += 0.5) {
    const u = d / L;
    const hw = w * Math.pow(1 - u, 1.6);
    const col = u < 0.3 ? WHITE : u < 0.62 ? C[5] : u < 0.88 ? C[4] : C[3];
    p.px(x + c * d, y + s * d, col);
    if (hw > 0.45) {
      for (let o = 0.5; o <= hw; o += 0.5) {
        for (const e of [-o, o]) p.px(x + c * d - s * e, y + s * d + c * e, u < 0.3 && o < 1 ? C[5] : C[4]);
      }
    }
  }
}

function diamond(p: Painter, x: number, y: number, r: number, C: readonly number[]): void {
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    for (let dx = -r - 1; dx <= r + 1; dx++) {
      const m = Math.abs(dx) + Math.abs(dy);
      if (m <= r) p.px(x + dx, y + dy, WHITE);
      else if (m === r + 1) p.px(x + dx, y + dy, C[3]);
    }
  }
}

function createHitSpark(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const R = new Rng(seed);
  const X = 0;
  const Y = 0;
  const A = 0;
  const ps = new Particles({ rng: R, ground: () => 28, sparks: sparksFor(C) });
  const lights = new Lights();

  const tilt = R.range(-0.07, 0.07);
  const rays = [
    { a: A + tilt, L: R.range(31, 35), w: 2.2 },
    { a: A + Math.PI + tilt, L: R.range(8, 10), w: 2.2 },
    { a: A - Math.PI / 2 + tilt, L: R.range(15, 18), w: 2.5 },
    { a: A + Math.PI / 2 + tilt, L: R.range(11, 13), w: 2.3 },
    { a: A - Math.PI / 4 + tilt, L: R.range(5, 7), w: 1 },
  ];

  lights.add(X, Y, 34, C[4], 0.38, 0.16);
  lights.add(X + 10, Y, 20, C[5], 0.45, 0.1);
  for (let i = 0; i < 9; i++) {
    const a = A + R.range(-0.6, 0.6) - 0.1;
    const v = R.range(160, 320);
    ps.spawn(P.SPARK, X + 1, Y, Math.cos(a) * v, Math.sin(a) * v - 25, R.range(0.18, 0.3), WHITE, 1, i > 6 ? R.range(0.01, 0.03) : 0);
  }
  for (let i = 0; i < 6; i++) {
    const a = A + R.range(-1.0, 0.5) - 0.25;
    const v = R.range(70, 150);
    ps.spawn(P.GRIT, X + 1, Y, Math.cos(a) * v, Math.sin(a) * v - R.range(25, 70), R.range(0.22, 0.3), R.pick([C[5], C[4], C[4], C[3]]), 1);
  }

  let t = 0;
  return {
    update(dt) {
      t += dt;
      ps.update(dt);
      lights.update(dt);
    },
    draw(p) {
      ps.draw(p);
      if (t < 0.028) {
        for (const r of rays) ray(p, X, Y, r.a, r.L, r.w, C);
        diamond(p, X, Y, 4, C);
      } else if (t < 0.062) {
        for (const r of rays) ray(p, X, Y, r.a, r.L * 1.18, r.w * 0.55, C, 0.12);
        diamond(p, X, Y, 3, C);
      } else if (t < 0.098) {
        const r = rays[0];
        ray(p, X, Y, r.a, r.L * 1.25, 0.6, [C[0], C[1], C[2], C[3], C[3], C[4]], 0.4);
      }
      const pop = Math.exp(-t / 0.045);
      if (pop > 0.02) {
        p.glow(X, Y, 20, C[4], 0.32 * pop);
        p.glow(X, Y, 7, WHITE, 0.16 * pop);
        p.glowLine(X, Y, X + 24, Y, 4, C[5], 0.25 * pop);
      }
      lights.draw(p);
    },
  };
}

// 6. impacts/crit-hit.js — 14-spike jagged starburst + lens flare + broken ring + tumbling shards
const CRIT_KEYS: ReadonlyArray<readonly [number, number, number, number, readonly [number, number, number, number]]> = [
  [0, 1, 1, 1, [6, 7, 7, 7]],
  [0.028, 1.28, 1, 1, [2, 5, 6, 7]],
  [0.062, 1.05, 0.72, 1, [2, 4, 5, 6]],
  [0.098, 1.2, 0.3, 1, [1, 2, 3, 4]],
];

function critFlare(p: Painter, x: number, y: number, L: number, k: number, C: readonly number[]): void {
  const dirs: readonly [number, number, number][] = [
    [1, 0, L],
    [0, 1, L * 0.45],
    [0.7, 0.7, L * 0.16],
    [0.7, -0.7, L * 0.16],
  ];
  for (const [dx, dy, len] of dirs) {
    for (const s of [-1, 1]) {
      for (let d = 1; d <= len; d++) {
        const u = d / len;
        const a = u < 0.7 ? 1 : k * (1.6 - u);
        p.dot(x + s * dx * d, y + s * dy * d, u < 0.35 ? WHITE : u < 0.7 ? C[6] : C[5], a);
        if (dy === 0 && u < 0.42) {
          for (const e of [-1, 1]) p.dot(x + s * d, y + e, u < 0.2 ? C[6] : C[5], u < 0.3 ? 1 : k);
        }
      }
    }
  }
  p.glowLine(x - L, y, x + L, y, 5, C[6], 0.45 * k);
  p.glowLine(x, y - L * 0.45, x, y + L * 0.45, 4, C[6], 0.28 * k);
}

function createCritHit(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 8);
  const R = new Rng(seed);
  const X = 0;
  const Y = 0;
  const A = 0.08;
  const ps = new Particles({ rng: R, ground: () => 40, sparks: sparksFor(C) });
  const bits = new Bits({ ground: () => 40 });
  const lights = new Lights();

  const sp = spikes(R, 14, A, { len: [10, 14], w: [1.7, 2.3], fwd: 1.35, back: 0.6, jag: 0.5 });
  [...sp].sort((a, b) => b.len - a.len).slice(0, 2).forEach((s) => (s.len *= 1.25));
  const segs = Array.from({ length: 7 }, (_, i) => {
    const a = A + (i / 7) * TAU;
    return {
      a,
      gap: R.range(0.55, 0.85),
      dr: R.range(0.08, 0.36) + 0.14 * Math.max(0, Math.cos(a - A)),
      w: 0.7 + 0.45 * Math.max(0, Math.cos(a - A)),
    };
  });

  lights.add(X, Y, 56, C[5], 0.55, 0.4);
  lights.add(X, Y, 24, WHITE, 0.7, 0.08);
  for (let i = 0; i < 28; i++) {
    const back = R.chance(0.22);
    const a = (back ? A + Math.PI : A) + R.range(-1, 1) * (back ? 0.6 : 0.8);
    const v = R.range(140, 340) * (back ? 0.6 : 1);
    ps.spawn(P.SPARK, X, Y, Math.cos(a) * v, Math.sin(a) * v - 35, R.range(0.14, 0.4), WHITE, 1, R.chance(0.3) ? R.range(0, 0.03) : 0);
  }
  for (let i = 0; i < 8; i++) {
    const a = A + R.range(-1, 1) * 1.1 - 0.3;
    const v = R.range(90, 220);
    bits.add({
      kind: B.SHARD,
      x: X,
      y: Y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 30,
      g: 0.8,
      drag: 0.7,
      bounce: 0.35,
      life: R.range(0.32, 0.48),
      a: R.range(0, TAU),
      va: R.range(-25, 25),
      s: R.range(2, 4),
      c: R.pick([C[7], C[6], C[6], C[5]]),
    });
  }
  for (let i = 0; i < 10; i++) {
    const a = A - Math.PI / 2 + R.range(-1.3, 1.3);
    const v = R.range(30, 90);
    ps.spawn(P.MOTE, X + Math.cos(a) * 4, Y + Math.sin(a) * 4, Math.cos(a) * v, Math.sin(a) * v - 12, R.range(0.24, 0.44), R.pick([C[6], C[5]]), 0.6, R.range(0, 0.04));
  }
  for (let i = 0; i < 4; i++) {
    const a = R.range(0, TAU);
    const d = R.range(12, 26);
    ps.spawn(P.STAR, X + Math.cos(a) * d, Y + Math.sin(a) * d * 0.8, 0, -4, R.range(0.18, 0.32), R.chance(0.5) ? C[6] : WHITE, R.range(1.4, 2.5), R.range(0.06, 0.22));
  }

  let t = 0;
  return {
    update(dt) {
      t += dt;
      ps.update(dt);
      bits.update(dt);
      lights.update(dt);
    },
    draw(p) {
      const u = clamp((t - 0.03) / 0.34);
      if (t >= 0.03 && u < 1) {
        const r = 9 + 26 * ease.outCubic(u);
        const brk = smooth(0.12, 0.6, u);
        const th = Math.max(1, 3.4 * Math.pow(1 - u, 1.2));
        const i = u < 0.12 ? 7 : u < 0.3 ? 6 : u < 0.5 ? 5 : u < 0.75 ? 4 : 3;
        brokenRing(p, X, Y, r, th, segs, brk, C[i], C[Math.max(2, i - 2)], u < 0.6 ? 1 : (1 - u) / 0.4, 1, 42);
        if (u < 0.6) p.glowRing(X, Y, r, 5, C[5], 0.35 * Math.pow(1 - u / 0.6, 2));
      }
      bits.draw(p);
      ps.draw(p);
      const f = (t - 0.04) / 0.26;
      if (f > 0 && f < 1) {
        critFlare(p, X, Y, 48 * Math.pow(1 - f, 1.3), 1 - f, C);
        p.glow(X, Y, 44, C[5], 0.4 * (1 - f));
      }
      for (let i = 0; i < CRIT_KEYS.length; i++) {
        const nextT = i + 1 < CRIT_KEYS.length ? CRIT_KEYS[i + 1][0] : 0.13;
        if (t >= CRIT_KEYS[i][0] && t < nextT) {
          const [, sc, th, a, cols] = CRIT_KEYS[i];
          impactStar(p, X, Y, sp, sc, th, [C[cols[0]], C[cols[1]], C[cols[2]], C[cols[3]]], a, 2.5);
        }
      }
      const pop = Math.exp(-t / 0.045);
      if (pop > 0.02) {
        p.glow(X, Y, 38, C[5], 0.4 * pop);
        p.glow(X, Y, 10, WHITE, 0.55 * pop);
      }
      lights.draw(p);
    },
  };
}

// 7. explosions/small-explosion.js — white flash + double shock rings + fiery fireball -> smoke + sparks & embers
function createExplosion(palette: readonly string[], seed: number): PresetInstance {
  const F = fit(palette, 8);
  const RAD = 17;
  const R = new Rng(seed);
  const ps = new Particles({
    rng: R,
    ground: () => 44,
    sparks: sparksFor(F),
    fireRamp: [WHITE, F[7], F[6], F[5], F[4], F[3], F[2], F[1], F[0]],
  });
  const lights = new Lights();
  const Y = 0;
  const flashes = [{ r: RAD * 1.0, life: 0.065, max: 0.065 }];
  const rings = [
    { r0: RAD * 0.4, r1: RAD * 2.5, life: 0.32, max: 0.32, thick: 2.8, c: F[5] },
    { r0: RAD * 0.25, r1: RAD * 1.5, life: 0.2, max: 0.2, thick: 1.8, c: F[3] },
  ];

  lights.add(0, Y, RAD * 2.8, F[4], 0.58, 0.45);
  lights.add(0, Y, RAD * 1.4, WHITE, 0.65, 0.08);
  for (let i = 0; i < 4; i++) {
    ps.spawn(P.FIRE, R.range(-2, 2), Y + R.range(-2, 2), R.range(-18, 18), R.range(-36, -8), R.range(0.16, 0.28), 0, R.range(RAD * 0.38, RAD * 0.52));
  }
  for (let i = 0; i < 20; i++) {
    const a = R.range(0, TAU);
    const d = R.range(0, RAD * 0.5);
    const sp = R.range(36, 175);
    ps.spawn(P.FIRE, Math.cos(a) * d, Y + Math.sin(a) * d, Math.cos(a) * sp, Math.sin(a) * sp * 0.85 - 24, R.range(0.28, 0.55), 0, R.range(RAD * 0.22, RAD * 0.42), 0, R.chance(0.5) ? PF.SMOKES | PF.BIG : 0);
  }
  for (let i = 0; i < 7; i++) {
    const a = R.range(0, TAU);
    const d = R.range(0, RAD * 0.6);
    const sp = R.range(14, 75);
    ps.spawn(P.SMOKE, Math.cos(a) * d, Y + Math.sin(a) * d, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 - 24, R.range(0.35, 0.68), 0, R.range(RAD * 0.24, RAD * 0.38), R.range(0.06, 0.18), PF.BIG);
  }
  for (let i = 0; i < 42; i++) {
    const a = R.range(0, TAU);
    const sp = R.range(120, 310);
    ps.spawn(P.SPARK, 0, Y, Math.cos(a) * sp, Math.sin(a) * sp - 45, R.range(0.16, 0.48));
  }
  for (let i = 0; i < 22; i++) {
    const a = R.range(0, TAU);
    const sp = R.range(28, 130);
    ps.spawn(P.EMBER, Math.cos(a) * RAD * 0.35, Y + Math.sin(a) * RAD * 0.35, Math.cos(a) * sp, Math.sin(a) * sp - 45, R.range(0.35, 0.7), F[4]);
  }

  return {
    update(dt) {
      for (const arr of [flashes, rings]) {
        for (let i = arr.length - 1; i >= 0; i--) {
          if ((arr[i].life -= dt) <= 0) arr.splice(i, 1);
        }
      }
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      ps.draw(p, 'back');
    },
    draw(p) {
      ps.draw(p, 'front');
      for (const f of flashes) {
        const k2 = f.life / f.max;
        const r = f.r * (0.8 + 0.2 * k2);
        p.circle(0, Y, r + 1.2, F[2]);
        p.circle(0, Y, r, k2 > 0.45 ? F[6] : F[5]);
        p.circle(0, Y, r * 0.6, k2 > 0.45 ? WHITE : F[6]);
      }
      for (const r of rings) {
        const k2 = r.life / r.max;
        const e = 1 - Math.pow(k2, 3);
        p.ring(0, Y, r.r0 + (r.r1 - r.r0) * e, Math.max(1, r.thick * k2 + 0.4), r.c, Math.min(1, k2 * 1.6));
      }
      lights.draw(p);
    },
  };
}

// 8. pickups/collect-burst.js — white flash + 4-pt cross + double rings + curving twinkling glint stars
function createCollectBurst(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 8);
  const R = new Rng(seed);
  const lights = new Lights();
  const CY = 0;

  lights.add(0, CY, 32, C[5], 0.8, 0.28);
  lights.add(0, CY, 12, WHITE, 0.75, 0.08);

  const stars = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * TAU + R.range(-0.2, 0.2);
    const sp = R.range(125, 195) * (i % 3 === 0 ? 1.12 : 0.85);
    return {
      x: 0,
      y: CY,
      a,
      sp,
      turn: (i % 2 ? 1 : -1) * R.range(2.5, 5),
      life: R.range(0.36, 0.6),
      age: 0,
      size: i % 3 === 0 ? 2.4 : R.range(1.2, 1.9),
      tr: [] as Array<[number, number]>,
      c: i % 4 === 0 ? WHITE : i % 2 ? C[6] : C[5],
      ph: R.range(0, TAU),
    };
  });
  const motes = Array.from({ length: 6 }, () => ({
    x: R.range(-7, 7),
    y: CY + R.range(-4, 4),
    vy: -R.range(14, 30),
    life: R.range(0.3, 0.55),
    d: R.range(0.03, 0.14),
    w: R.range(0, TAU),
  }));

  let t = 0;
  return {
    update(dt) {
      t += dt;
      for (const s of stars) {
        if (s.age > s.life) continue;
        s.age += dt;
        s.tr.unshift([s.x, s.y]);
        if (s.tr.length > 4) s.tr.pop();
        s.a += s.turn * dt * Math.max(0, 1 - s.age * 1.8);
        s.sp -= s.sp * 4.5 * dt;
        s.x += Math.cos(s.a) * s.sp * dt;
        s.y += Math.sin(s.a) * s.sp * dt + 5 * s.age * dt;
      }
      lights.update(dt);
    },
    draw(p) {
      if (t < 0.06) p.circle(0, CY, 5 * (1 - t / 0.06) + 1, WHITE);
      if (t < 0.14) {
        const k = 1 - t / 0.14;
        const L = 22 * ease.outCubic(Math.min(1, t / 0.03 + 0.4)) * k;
        for (const [dx, dy, l] of [
          [1, 0, 1],
          [-1, 0, 1],
          [0, 1, 0.65],
          [0, -1, 0.65],
        ]) {
          p.line(0, CY, dx * L * l, CY + dy * L * l, (u) => (u < 0.3 ? WHITE : u < 0.65 ? C[6] : C[5]), (u) => (u < 0.5 ? 1 : (1 - u) * 2) * (0.5 + k));
        }
        p.glow(0, CY, 18 * k + 4, C[5], 0.55 * k);
      }
      const u1 = t / 0.26;
      if (u1 < 1) {
        const r = 3 + 21 * ease.outExpo(u1);
        p.ring(0, CY, r, 1, u1 < 0.3 ? WHITE : C[6], 1.3 - u1 * 1.2);
        p.glowRing(0, CY, r, 4, C[5], 0.4 * (1 - u1));
      }
      const u2 = (t - 0.03) / 0.4;
      if (u2 > 0 && u2 < 1) {
        const r = 2 + 15 * ease.outCubic(u2);
        p.ring(0, CY, r, Math.max(1, 2.4 * (1 - u2)), C[5], 1 - u2);
      }
      for (const s of stars) {
        if (s.age > s.life) continue;
        const k = 1 - s.age / s.life;
        const tw = 0.65 + 0.35 * Math.sin(s.age * 28 + s.ph);
        s.tr.forEach(([x, y], i) => {
          if (i > 0) p.dot(x, y, i < 2 ? C[5] : C[4], (1 - i / 4) * k * 1.4);
        });
        if (k < 0.3 && Math.sin(s.age * 40 + s.ph) < 0) continue;
        glint(p, s.x, s.y, Math.round(s.size * tw * Math.min(1, k * 2.5)), s.c, 0.45 * k);
      }
      for (const m of motes) {
        const a = t - m.d;
        if (a < 0 || a > m.life) continue;
        const k = 1 - a / m.life;
        const x = m.x + Math.sin(a * 6 + m.w) * 1.5;
        const y = m.y + m.vy * a;
        p.dot(x, y, k > 0.5 ? C[6] : C[5], k * 1.4);
        p.glow(x + 0.5, y + 0.5, 3, C[5], 0.3 * k);
      }
      lights.draw(p);
    },
  };
}

// 9. spawn/poof.js — white pop + 8-ray flare + ring + speed lines + shaded 3-layer smoke puffs & twinkling stars
function createPoof(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 6);
  const R = new Rng(seed);
  const ps = new Particles({ rng: R, ground: () => 18, sparks: [WHITE, C[5], C[4], C[2]] });
  const lights = new Lights();
  const CY = -8;

  const balls: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    r0: number;
    r1: number;
    life: number;
    max: number;
    delay: number;
  }> = [];
  const lines: Array<{ a: number; r1: number; d: number }> = [];

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + R.range(-0.2, 0.2);
    const sp = R.range(72, 112);
    const r = R.range(4, 5.8);
    balls.push({
      x: Math.cos(a) * 2.5,
      y: CY + Math.sin(a) * 2.5,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp * 0.72 - 10,
      r0: r * 0.5,
      r1: r,
      life: R.range(0.3, 0.48),
      max: 0,
      delay: R.range(0, 0.02),
    });
  }
  for (let i = 0; i < 4; i++) {
    const a = R.range(0, TAU);
    const sp = R.range(16, 48);
    balls.push({
      x: Math.cos(a) * 2,
      y: CY + Math.sin(a) * 2,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 12,
      r0: 3.5,
      r1: R.range(5, 6.8),
      life: R.range(0.36, 0.54),
      max: 0,
      delay: R.range(0.01, 0.04),
    });
  }
  for (const b of balls) b.max = b.life;

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + R.range(-0.12, 0.12) + 0.13;
    const sa = Math.sin(a);
    lines.push({ a, r1: Math.min(R.range(20, 28), sa > 0.15 ? 10 / sa : 99), d: R.range(0, 0.03) });
  }
  for (let i = 0; i < 5; i++) {
    const a = R.range(-Math.PI, 0.3);
    const sp = R.range(55, 100);
    ps.spawn(P.STAR, Math.cos(a) * 5, CY + Math.sin(a) * 5, Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.25, 0.45), R.pick([WHITE, C[5], C[4]]), R.range(1.1, 1.8), R.range(0.01, 0.06));
  }
  for (let i = 0; i < 4; i++) {
    const s = R.sign();
    ps.spawn(P.DUST, s * R.range(1, 5), 0, s * R.range(22, 60), -R.range(2, 9), R.range(0.25, 0.45), C[3], R.range(1.4, 2.5), R.range(0.01, 0.05));
  }

  lights.add(0, CY, 34, C[4], 0.7, 0.32);
  lights.add(0, CY, 16, WHITE, 0.7, 0.08);
  let t = 0;

  const radius = (b: (typeof balls)[number]) => {
    const age = b.max - b.life;
    const u = age / b.max;
    const grow = b.r0 + (b.r1 - b.r0) * ease.outBack(clamp(age / 0.15), 2);
    const breathe = 1 + 0.06 * Math.sin(age * 16 + b.r1);
    return grow * breathe * (u < 0.6 ? 1 : 1 - ease.inBack(clamp((u - 0.6) / 0.4), 1.4));
  };

  const drawBall = (p: Painter, b: (typeof balls)[number], layer: 'shade' | 'body' | 'cap') => {
    const age = b.max - b.life;
    const r = radius(b);
    const a = Math.min(1, age * 20);
    const lit = age < 0.09;
    if (r < 0.6) return;
    const hy = (b.y - CY + 5) / 12;
    const lo = hy > 0.4;
    const hi = hy < -0.3;
    if (layer === 'shade') p.disc(b.x + r * 0.16, b.y + r * 0.2, r, lit ? C[3] : lo ? C[1] : C[2], 0.8 * a);
    else if (layer === 'body') p.disc(b.x - r * 0.06, b.y - r * 0.08, r * 0.86, lit ? C[4] : lo ? C[2] : C[3], 0.88 * a);
    else if (!lo || lit) {
      p.disc(b.x - r * 0.28, b.y - r * 0.34, r * 0.42, lit || hi ? WHITE : C[4], 0.85 * a);
      if (age < 0.18) p.disc(b.x - r * 0.3, b.y - r * 0.38, r * 0.2, WHITE, 0.9 * a * (1 - age / 0.18));
    }
  };

  return {
    update(dt) {
      t += dt;
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        if (b.delay > 0) {
          b.delay -= dt;
          continue;
        }
        if ((b.life -= dt) <= 0) {
          if (b.r1 > 4) ps.spawn(P.STAR, b.x, b.y, 0, -8, 0.18, WHITE, 0.6);
          balls.splice(i, 1);
          continue;
        }
        b.vx -= b.vx * 7 * dt;
        b.vy -= b.vy * 7 * dt + 28 * dt;
        b.x += b.vx * dt;
        b.y = Math.min(b.y + b.vy * dt, 6 - radius(b) * 0.7);
      }
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      ps.draw(p, 'back');
    },
    draw(p) {
      const live = balls.filter((b) => b.delay <= 0);
      for (const layer of ['shade', 'body', 'cap'] as const) {
        for (const b of live) drawBall(p, b, layer);
      }
      if (t < 0.06) {
        const k = t / 0.06;
        p.circle(0, CY, 7.5 + 2.5 * k, C[4]);
        p.circle(0, CY, 6 + 2.5 * k, WHITE);
        flare(p, 0, CY, 16 * (1 - k * 0.5), 1 - k, C);
      }
      const rk = (t - 0.025) / 0.18;
      if (rk > 0 && rk < 1) {
        p.ring(0, CY, 7 + 15 * ease.outCubic(rk), Math.max(1, 2.2 * (1 - rk)), rk < 0.3 ? WHITE : C[4], 1.1 - rk);
      }
      for (const l of lines) {
        const u = (t - l.d) / 0.16;
        if (u <= 0 || u >= 1) continue;
        const head = 7 + (l.r1 - 7) * ease.outExpo(clamp(u / 0.6));
        const tail = 7 + (l.r1 - 7) * ease.inCubic(u);
        const ca = Math.cos(l.a);
        const sa = Math.sin(l.a);
        p.line(ca * tail, CY + sa * tail, ca * head, CY + sa * head, (v) => (v > 0.6 ? WHITE : C[4]));
        p.glowLine(ca * tail, CY + sa * tail, ca * head, CY + sa * head, 3, C[4], 0.25);
      }
      ps.draw(p, 'front');
      lights.draw(p);
    },
  };
}

// 10. impacts/heavy-landing.js — floor dent + twin rolling dust rings + rising cloud + flying grit
function createHeavyLanding(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const R = new Rng(seed);
  const floor = () => 0;
  const back = new Particles({ rng: R, ground: floor });
  const front = new Particles({ rng: R, ground: floor });
  const st = {
    light: C[5],
    body: C[3],
    shade: C[1],
    dust: C[4],
    lip: C[5],
  };
  const DUST = mix(st.dust, C[5], 0.35);
  const LIT = mix(DUST, WHITE, 0.35);
  const PH = R.range(0, TAU);

  const spawnRingPuffs = (n: number, v0: number, v1: number, size: [number, number], delay: number) => {
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU + R.range(-0.1, 0.1);
      const v = R.range(v0, v1);
      const far = Math.sin(g) < 0;
      (far ? back : front).spawn(
        P.DUST,
        Math.cos(g) * 4,
        Math.sin(g) * 0.7 - 1,
        Math.cos(g) * v,
        Math.sin(g) * v * 0.16 - R.range(2, 10),
        R.range(0.3, 0.55),
        R.chance(0.45) ? LIT : DUST,
        R.range(size[0], size[1]),
        delay + R.range(0, 0.025)
      );
    }
  };
  spawnRingPuffs(18, 130, 180, [2.0, 3.2], 0.01);
  spawnRingPuffs(16, 65, 105, [3.0, 4.8], 0.1);

  for (let i = 0; i < 10; i++) {
    const s = R.sign();
    const up = i < 5;
    (i % 2 ? front : back).spawn(
      P.DUST,
      s * R.range(2, 9),
      -R.range(1, 4),
      s * R.range(10, 32) * (up ? 0.6 : 1),
      -(up ? R.range(22, 52) : R.range(4, 10)),
      R.range(0.36, 0.62),
      R.chance(0.5) ? LIT : DUST,
      R.range(2.6, 4.4),
      R.range(0.01, 0.07)
    );
  }
  for (let i = 0; i < 20; i++) {
    const s = R.sign();
    const a = -Math.PI / 2 + s * R.range(0.3, 1.2);
    const v = R.range(60, 155);
    front.spawn(P.GRIT, s * R.range(2, 7), -1, Math.cos(a) * v, Math.sin(a) * v, R.range(0.35, 0.65), R.pick([st.light, st.body, st.lip]), R.chance(0.3) ? 2 : 1);
  }

  let t = 0;
  const rings = (p: Painter, far: boolean) => {
    for (const [t0, dur, r1, w, k0, edge] of [
      [0.01, 0.38, 54, 4.2, 0.78, 1],
      [0.1, 0.6, 40, 5.5, 0.8, 0],
    ] as const) {
      const g = (t - t0) / dur;
      if (g <= 0 || g >= 1) continue;
      const r = 6 + r1 * ease.outCubic(g);
      dustRing(p, 0, 0, r, w * (1 + g * 0.8), k0 * Math.pow(1 - g, 1.2) * Math.min(1, g / 0.06), DUST, {
        sy: 0.2,
        ph: PH + t0 * 10,
        brk: g * 0.8,
        half: far ? -1 : 1,
        maxY: 12,
      });
      if (edge && g < 0.75) {
        band(p, 0, 0.5, r + 2, 0.2, Math.max(1, 2.5 * (1 - g)), 1.1 - g / 0.75, [st.body, st.light, LIT, WHITE], (a) => (Math.sin(a) < 0) === far);
      }
    }
  };

  return {
    update(dt) {
      t += dt;
      back.update(dt);
      front.update(dt);
    },
    drawBack(p) {
      rings(p, true);
      back.draw(p);
    },
    draw(p) {
      rings(p, false);
      front.draw(p);
      if (t < 0.035) p.ellipse(0, 0, 15, 2.5, (d) => (d < 0.55 ? WHITE : C[6]));
      else if (t < 0.075) {
        for (let x = -22; x <= 22; x++) p.dot(x, 0, Math.abs(x) < 10 ? WHITE : C[5], 1 - Math.abs(x) / 24);
      }
      if (t < 0.12) p.glowLine(-20, 0, 20, 0, 8, C[6], 0.45 * (1 - t / 0.12));
    },
  };
}

// 11. arcane/mana-burst.js — energy gather + white disc + 8-ray flare + rings + popping glowing sigil runes
function createManaBurst(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 8);
  const R = new Rng(seed);
  const ps = new Particles({ rng: R, ground: () => 44, sparks: sparksFor(C) });
  const lights = new Lights();
  const CY = 0;
  const GATHER = 0.06;
  const N = 6;

  const runes = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU + R.range(-0.22, 0.22) - Math.PI / 2;
    const sp = R.range(115, 165);
    return {
      g: i,
      x: 0,
      y: CY,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      pop: GATHER + 0.18 + i * 0.04 + R.range(0, 0.03),
      popped: false,
      ph: R.range(0, TAU),
    };
  });
  const pops: Array<{ t: number; x: number; y: number }> = [];
  let t = 0;
  let released = false;

  return {
    update(dt) {
      t += dt;
      if (t < GATHER - 0.01) {
        for (let i = 0; i < 2; i++) {
          const a = R.range(0, TAU);
          const D = R.range(20, 42);
          const T = 0.09;
          const v = (D * 3) / (Math.exp(3 * T) - 1);
          const x = Math.cos(a) * D;
          const y = CY + Math.sin(a) * D * 0.85;
          const l = Math.hypot(x, y - CY) || 1;
          ps.spawn(P.STREAK, x, y, (-x / l) * v, ((CY - y) / l) * v, T, R.chance(0.5) ? C[6] : C[5]);
        }
      }
      if (t >= GATHER && !released) {
        released = true;
        lights.add(0, CY, 54, C[5], 0.9, 0.38);
        lights.add(0, CY, 28, WHITE, 0.85, 0.08);
        for (let i = 0; i < 48; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(90, 220);
          ps.spawn(R.chance(0.65) ? P.MOTE : P.STAR, 0, CY, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.42), R.pick([WHITE, C[6], C[5]]), R.range(0.8, 1.6));
        }
        for (let i = 0; i < 14; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(115, 240);
          ps.spawn(P.SPARK, 0, CY, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.16, 0.34));
        }
      }
      if (released) {
        for (const r of runes) {
          if (r.popped) continue;
          r.vx -= r.vx * 4.5 * dt;
          r.vy -= r.vy * 4.5 * dt + 6 * dt;
          r.x += r.vx * dt;
          r.y += r.vy * dt;
          if (R.chance(0.35)) {
            ps.spawn(P.MOTE, r.x + R.range(-1.5, 1.5), r.y, r.vx * 0.2 + R.range(-10, 10), r.vy * 0.2 - R.range(4, 18), R.range(0.16, 0.3), C[5], 0.5);
          }
          if (t >= r.pop) {
            r.popped = true;
            pops.push({ t, x: r.x, y: r.y });
            lights.add(r.x, r.y, 26, C[5], 0.85, 0.18);
            lights.add(r.x, r.y, 10, WHITE, 0.8, 0.05);
            for (let i = 0; i < 6; i++) {
              const a = R.range(0, TAU);
              const sp = R.range(60, 170);
              ps.spawn(P.SPARK, r.x, r.y, Math.cos(a) * sp, Math.sin(a) * sp - 25, R.range(0.12, 0.28));
            }
            for (let i = 0; i < 4; i++) {
              const a = R.range(0, TAU);
              const sp = R.range(20, 70);
              ps.spawn(i % 2 ? P.STAR : P.MOTE, r.x, r.y, Math.cos(a) * sp, Math.sin(a) * sp - 16, R.range(0.18, 0.36), R.pick([WHITE, C[6]]), R.range(0.8, 1.5));
            }
          }
        }
      }
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      const k = t < GATHER ? 0.5 * (t / GATHER) : Math.max(0, 1 - (t - GATHER) / 0.55);
      if (k > 0) p.glow(0, CY, 34, C[4], 0.28 * k);
    },
    draw(p) {
      if (t < GATHER) {
        const k = t / GATHER;
        const r = 1.5 + 3.2 * k * k;
        p.circle(0, CY, r + 1.2, C[4]);
        p.circle(0, CY, r, C[6]);
        p.circle(0, CY, r * 0.5, WHITE);
        p.glow(0, CY, 10 + 18 * k, C[5], 0.45 + 0.35 * k);
      } else {
        const q = (t - GATHER) / 0.45;
        if (q < 1) {
          const e = ease.outCubic(q);
          if (q < 0.14) {
            p.circle(0, CY, 10 * (1 - q / 0.14) + 2, C[5]);
            p.circle(0, CY, 10 * (1 - q / 0.14), WHITE);
          }
          if (q < 0.34) flare(p, 0, CY, 26 * (1 - q / 0.34) + 4, 1 - q / 0.34, C);
          p.ring(0, CY, 4 + 46 * e, Math.max(1, 4.2 * (1 - q)), q < 0.2 ? WHITE : C[6], 1.2 - q);
          p.ring(0, CY, 2 + 30 * ease.outCubic(Math.min(1, q * 1.4)), Math.max(1, 2 * (1 - q)), C[5], 1 - q);
          p.glow(0, CY, 46 * (0.4 + 0.6 * e), C[5], 0.85 * (1 - q));
        }
      }
      for (const r of runes) {
        if (!released || r.popped) continue;
        const left = r.pop - t;
        const hot = t - GATHER < 0.06 || left < 0.05;
        const bob = Math.sin(t * 11 + r.ph) * 0.6;
        sigil(p, r.g, r.x, r.y + bob, hot ? WHITE : C[6], 1, hot ? C[4] : C[3]);
        p.glow(r.x, r.y + bob, 9, C[5], hot ? 0.7 : 0.35);
        if (left < 0.05) sparkle(p, r.x, r.y + bob, 3 + 3.5 * (1 - left / 0.05), C[6], C[5], 0.5);
      }
      for (const q of pops) {
        const k = (t - q.t) / 0.25;
        if (k >= 1) continue;
        if (k < 0.35) flare(p, q.x, q.y, 10 * (1 - k / 0.35) + 2, 1 - k / 0.35, C);
        p.ring(q.x, q.y, 2 + 10 * ease.outCubic(k), Math.max(1, 2 * (1 - k)), k < 0.3 ? WHITE : C[6], 1.15 - k);
      }
      ps.draw(p);
      lights.draw(p);
    },
  };
}

// 12. holy/heal.js — lotus petals of light blooming at feet + rising hoop of light + spiraling motes & glints
function createHeal(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 8);
  const R = new Rng(seed);
  const lights = new Lights();
  const SY = 0.32;
  const NP = 8;
  const PR = 15;
  const BASEY = 12;
  const TOPY = -30;
  const LIFT0 = 0.04;
  const LIFT1 = 0.36;

  const petals = Array.from({ length: NP }, (_, k) => ({
    a: (k / NP) * TAU + 0.2,
    t0: ((k * 3) % NP) * 0.015,
    w: R.range(3.8, 4.8),
  }));
  const motes: Array<{ t0: number; th0: number; r0: number; y0: number; w: number; v: number; life: number }> = [];
  for (let k = 0; k < NP; k++) {
    motes.push({
      t0: 0.06 + k * 0.025,
      th0: petals[k].a,
      r0: PR * 0.9,
      y0: BASEY,
      w: 5.5 * (k % 2 ? 1 : -1),
      v: R.range(60, 82),
      life: R.range(0.32, 0.45),
    });
  }

  let t = 0;
  let burst = false;
  const hoopY = (tt: number) => BASEY + (TOPY - BASEY) * ease.inOutSine(seg(tt, LIFT0, LIFT1));
  const hoopR = (tt: number) => PR + (11 - PR) * seg(tt, LIFT0, LIFT1);
  const bloom = (k: number, tt: number) => {
    const pe = petals[k];
    return ease.outBack(seg(tt, pe.t0, pe.t0 + 0.16), 1.8) * (1 - ease.inBack(seg(tt, 0.48 + k * 0.012, 0.68 + k * 0.012), 1.4));
  };

  function petal(p: Painter, k: number, back: boolean) {
    const pe = petals[k];
    const g = pe.a + t * 0.6;
    const near = Math.sin(g) >= 0;
    const b = bloom(k, t);
    if (near === back || b <= 0.02) return;
    const ca = Math.cos(g);
    const sa = Math.sin(g);
    const rb = 5;
    const rt = rb + 8 * Math.min(1.2, b);
    const h = (k % 2 ? 6.5 : 8.5) * b;
    const bx = ca * rb;
    const by = BASEY + sa * rb * SY;
    const tx = ca * rt;
    const ty = BASEY + sa * rt * SY - h;
    const L = Math.hypot(tx - bx, ty - by);
    if (L < 1.5) return;
    const ux = (tx - bx) / L;
    const uy = (ty - by) / L;
    const W = pe.w * Math.min(1, b) * (0.35 + 0.65 * Math.abs(sa));
    const pad = W + 1;
    p.each(Math.min(bx, tx) - pad, Math.min(by, ty) - pad, Math.max(bx, tx) + pad, Math.max(by, ty) + pad, (x, y, sx, sy) => {
      const dx = x - bx;
      const dy = y - by;
      const u = (dx * ux + dy * uy) / L;
      if (u < 0 || u > 1) return;
      const hw = W * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 0.7) + 0.2;
      const v = Math.abs(-dx * uy + dy * ux) / hw;
      if (v > 1) return;
      if (u > 0.9) return p.put(sx, sy, WHITE, 1);
      if (v > 0.7) return p.put(sx, sy, u < 0.3 ? C[3] : u < 0.7 ? C[5] : C[6], 1);
      if (v < 0.2 && u > 0.15 && u < 0.85) return p.put(sx, sy, u < 0.55 ? C[5] : C[6], back ? 0.75 : 0.85);
      p.blendPx(sx, sy, u < 0.45 ? C[3] : C[4], back ? 0.6 : 0.45);
    });
    p.glow(tx, ty, 5, C[5], 0.35 * Math.min(1, b));
  }

  function hoop(p: Painter, back: boolean) {
    if (t < LIFT0 || t > LIFT1 + 0.1) return;
    const y = hoopY(t);
    const r = hoopR(t) * (t > LIFT1 ? 1 - (t - LIFT1) / 0.1 : 1);
    const keep = back ? (g: number) => Math.sin(g) < 0 : (g: number) => Math.sin(g) >= 0;
    oval(p, 0, y, r, r * SY, (g) => (Math.sin(g) > 0.5 ? WHITE : C[6]), back ? 0.8 : 1, keep);
    if (!back) {
      oval(p, 0, y + 1, r - 0.5, r * SY, C[4], 1, keep);
      for (let i = -2; i <= 2; i++) p.glow(i * r * 0.45, y, 7, C[5], 0.32);
    }
  }

  function riders(p: Painter, back: boolean) {
    for (const m of motes) {
      const a = t - m.t0;
      if (a < 0) continue;
      const at = (aa: number): [number, number, number] => {
        const th = m.th0 + m.w * aa;
        const r = m.r0 * (1 - 0.45 * (aa / m.life));
        return [Math.cos(th) * r, m.y0 - m.v * aa, Math.sin(th)];
      };
      if (a < m.life) {
        const [x, y, z] = at(a);
        if (z < 0 !== back) continue;
        for (let j = 0; j < 7; j++) {
          const aj = a - j * 0.02;
          if (aj < 0) break;
          const [tx, ty, tz] = at(aj);
          if (tz < 0 !== back) continue;
          p.dot(tx, ty, j === 0 ? WHITE : j < 3 ? C[6] : C[5], (1 - j / 7) * (back ? 0.6 : 1));
        }
        p.glow(x, y, 4, C[5], back ? 0.2 : 0.4);
        continue;
      }
      const u = (a - m.life) / 0.24;
      if (u >= 1 || back) continue;
      const [x, y] = at(m.life);
      const k = 1 - smooth(0.5, 1, u);
      sparkle(p, x, y - u * 5, 1 + 2.2 * k * (0.7 + 0.3 * Math.sin(a * 30)), WHITE, C[5], 0.45 * k);
    }
  }

  return {
    update(dt) {
      t += dt;
      if (!burst && t >= LIFT1) {
        burst = true;
        lights.add(0, TOPY, 24, C[5], 0.55, 0.25);
        lights.add(0, TOPY, 10, WHITE, 0.45, 0.07);
      }
      lights.update(dt);
    },
    drawBack(p) {
      const pool = smooth(0, 0.14, t) * (1 - smooth(0.5, 0.72, t));
      if (pool > 0) p.glow(0, BASEY, 26, C[4], 0.3 * pool);
      for (let k = 0; k < NP; k++) petal(p, k, true);
      hoop(p, true);
      riders(p, true);
    },
    draw(p) {
      for (let k = 0; k < NP; k++) petal(p, k, false);
      hoop(p, false);
      if (t >= LIFT1 && t < LIFT1 + 0.2) sparkle(p, 0, TOPY, 7 * (1 - (t - LIFT1) / 0.2), WHITE, C[5], 0.6);
      riders(p, false);
      lights.draw(p);
    },
  };
}

// 13. dash_gust (adapted from Sprite Fusion dash / thrust speed-line recipe)
function createDashGust(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const R = new Rng(seed);
  const lines = Array.from({ length: 8 }, (_, i) => ({
    x: R.range(-8, 8),
    y: (i - 3.5) * 3.4 + R.range(-1, 1),
    l: R.range(16, 36),
    v: R.range(180, 310),
    t0: R.range(0, 0.04),
  }));
  let t = 0;
  return {
    update(dt) {
      t += dt;
      for (const l of lines) if (t > l.t0) l.x -= l.v * dt;
    },
    draw(p) {
      const u1 = clamp(t / 0.18);
      if (u1 < 1) {
        const rx = 2 + 5 * ease.outCubic(u1);
        const ry = 5 + 11 * ease.outCubic(u1);
        for (let a = 0; a < TAU; a += 0.08) {
          p.dot(Math.cos(a) * rx - 6 * u1, Math.sin(a) * ry, u1 < 0.35 ? WHITE : C[5], 1.15 - u1);
        }
        p.glow(0, 0, 14 * (1 - u1), C[4], 0.45 * (1 - u1));
      }
      for (const l of lines) {
        const k = clamp((t - l.t0) / 0.2);
        if (t < l.t0 || k >= 1) continue;
        const len = l.l * (1 - k * 0.55);
        for (let d = 0; d < len; d++) {
          p.dot(l.x - d, l.y, d < 3 ? WHITE : d < len * 0.45 ? C[5] : C[3], (1 - d / len) * (1 - k));
        }
        p.glow(l.x, l.y, 4, C[4], 0.25 * (1 - k));
      }
    },
  };
}

// 14. arcane/blink-in.js — converging sparkle spiral -> vertical pillar flash -> flare & floor ring
function createBlinkIn(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 8);
  const R = new Rng(seed);
  const ps = new Particles({ rng: R, ground: () => 22, sparks: sparksFor(C) });
  const lights = new Lights();
  const LINE = 0.07;
  const GROW = 0.05;
  const ARRIVE = LINE + GROW + 0.05;
  const COLS = [WHITE, C[6], C[6], C[5], C[4]];

  const bits = Array.from({ length: 70 }, () => {
    const a = R.range(0, TAU);
    const d = R.range(14, 34);
    const ty = R.range(-14, 14);
    return {
      tx: R.range(-1, 1),
      ty,
      ox: Math.cos(a) * d,
      oy: Math.sin(a) * d * 0.8,
      t0: R.range(0, 0.03),
      t1: LINE + R.range(-0.01, GROW),
      spin: R.range(0.8, 1.8) * R.sign(),
      c: R.pick(COLS),
    };
  });

  let t = 0;
  let arrived = false;
  const at = (b: (typeof bits)[number], tt: number): [number, number, number] => {
    const k = clamp((tt - b.t0) / (b.t1 - b.t0));
    const e = ease.outCubic(k);
    const r = 1 - e;
    const sp = b.spin * r * 1.2;
    const ox = b.ox * Math.cos(sp) - b.oy * Math.sin(sp);
    const oy = b.ox * Math.sin(sp) + b.oy * Math.cos(sp);
    return [b.tx + ox * r, b.ty + oy * r, k];
  };

  return {
    update(dt) {
      t += dt;
      if (!arrived && t >= ARRIVE) {
        arrived = true;
        lights.add(0, 0, 42, C[5], 0.85, 0.28);
        lights.add(0, 0, 18, WHITE, 0.8, 0.08);
        for (let i = 0; i < 18; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(35, 105);
          ps.spawn(R.chance(0.6) ? P.STAR : P.MOTE, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.7 - 16, R.range(0.22, 0.42), R.pick(COLS), R.range(0.7, 1.5));
        }
      }
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      const k = (t - ARRIVE + 0.02) / 0.34;
      if (k >= 0 && k < 1) {
        band(p, 0, 14, 4 + 26 * ease.outCubic(k), 0.2, Math.max(1, 2.8 * (1 - k)), 1.15 - k, [C[3], C[5], C[6], WHITE], (g) => Math.sin(g) < 0, k < 0.25);
      }
      p.glow(0, 12, 22, C[5], 0.28 * (t < ARRIVE ? t / ARRIVE : 1 - clamp((t - ARRIVE) / 0.35)));
    },
    draw(p) {
      for (const b of bits) {
        if (t < b.t0 || t > b.t1 + 0.02) continue;
        const [x, y, k] = at(b, t);
        p.dot(x, y, k > 0.75 ? WHITE : b.c, Math.min(1, 0.4 + k * 2));
        if (k > 0.55) {
          const [px, py] = at(b, t - 0.015);
          p.dot((x + px) / 2, (y + py) / 2, C[5], 0.8);
        }
      }
      if (t >= LINE - 0.03 && t < LINE + GROW) {
        const q = ease.outCubic(clamp((t - LINE) / GROW));
        const hh = 4 + 16 * q;
        for (let y = -hh; y <= hh; y++) p.dot(0, y, Math.abs(y) < hh * 0.8 ? WHITE : C[6], 1);
        for (let y = -hh * 0.65; y <= hh * 0.65; y++) {
          p.dot(-1, y, C[5], 0.65);
          p.dot(1, y, C[5], 0.65);
        }
        p.glow(0, 0, 22, C[5], 0.8);
      }
      if (t >= ARRIVE && t < ARRIVE + 0.18) {
        const q = (t - ARRIVE) / 0.18;
        flare(p, 0, 0, 17 * Math.pow(1 - q, 1.5) + 2, 1 - q, C);
      }
      const k = (t - ARRIVE + 0.02) / 0.34;
      if (k >= 0 && k < 1) {
        band(p, 0, 14, 4 + 26 * ease.outCubic(k), 0.2, Math.max(1, 2.8 * (1 - k)), 1.15 - k, [C[3], C[5], C[6], WHITE], (g) => Math.sin(g) >= 0, k < 0.25);
      }
      ps.draw(p);
      lights.draw(p);
    },
  };
}

// 15. Crisp Sprite Fusion shockwave ring (`band` + `glowRing`)
function createShockRing(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const R = new Rng(seed);
  const segs = Array.from({ length: 6 }, (_, i) => ({
    a: (i / 6) * TAU + R.range(-0.1, 0.1),
    gap: R.range(0.35, 0.65),
    dr: R.range(0.08, 0.25),
  }));
  let t = 0;
  return {
    update(dt) {
      t += dt;
    },
    draw(p) {
      const u = clamp(t / 0.25);
      const r = 4 + 20 * ease.outCubic(u);
      const th = Math.max(1, 2.8 * (1 - u));
      brokenRing(p, 0, 0, r, th, segs, smooth(0.25, 0.85, u), u < 0.25 ? WHITE : C[5], C[3], 1.1 - u);
      if (u < 0.6) p.glowRing(0, 0, r, 4, C[4], 0.38 * (1 - u / 0.6));
    },
  };
}

// 16. Crisp Sprite Fusion tumbling debris / rock & shard burst
function createDebris(palette: readonly string[], seed: number): PresetInstance {
  const C = fit(palette, 7);
  const R = new Rng(seed);
  const floor = () => 30;
  const bits = new Bits({ ground: floor });
  const ps = new Particles({ rng: R, ground: floor, sparks: sparksFor(C) });

  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + R.range(-1.25, 1.25);
    const v = R.range(70, 175);
    bits.add({
      kind: B.SHARD,
      x: R.range(-4, 4),
      y: R.range(-3, 3),
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 0.75,
      drag: 0.6,
      bounce: 0.35,
      life: R.range(0.24, 0.38),
      a: R.range(0, TAU),
      va: R.range(-20, 20),
      s: R.range(2.2, 4.2),
      c: R.pick([C[6], C[5], C[4], C[3]]),
    });
  }
  for (let i = 0; i < 6; i++) {
    const a = R.range(-Math.PI, 0);
    const v = R.range(20, 65);
    ps.spawn(P.DUST, R.range(-3, 3), 0, Math.cos(a) * v, Math.sin(a) * v, R.range(0.2, 0.36), C[2], R.range(1.5, 2.8));
  }

  return {
    update(dt) {
      bits.update(dt);
      ps.update(dt);
    },
    drawBack(p) {
      ps.draw(p, 'back');
    },
    draw(p) {
      bits.draw(p);
      ps.draw(p, 'front');
    },
  };
}

export const PIXELFX_PRESETS: Record<PresetId, PresetSpec> = {
  sword_slash: {
    id: 'sword_slash',
    size: [108, 88],
    origin: [52, 44],
    duration: 0.38,
    frames: 10,
    hasBack: false,
    create: createSwordSlash,
  },
  thrust: {
    id: 'thrust',
    size: [112, 52],
    origin: [22, 26],
    duration: 0.32,
    frames: 9,
    hasBack: false,
    create: createThrust,
  },
  spin_slash: {
    id: 'spin_slash',
    size: [112, 64],
    origin: [56, 32],
    duration: 0.42,
    frames: 11,
    hasBack: true,
    create: createSpinSlash,
  },
  parry: {
    id: 'parry',
    size: [104, 92],
    origin: [52, 46],
    duration: 0.44,
    frames: 11,
    hasBack: false,
    create: createParry,
  },
  hit_spark: {
    id: 'hit_spark',
    size: [92, 68],
    origin: [28, 34],
    duration: 0.3,
    frames: 8,
    hasBack: false,
    create: createHitSpark,
  },
  crit_hit: {
    id: 'crit_hit',
    size: [120, 92],
    origin: [56, 46],
    duration: 0.48,
    frames: 12,
    hasBack: false,
    create: createCritHit,
  },
  explosion: {
    id: 'explosion',
    size: [112, 104],
    origin: [56, 56],
    duration: 0.68,
    frames: 13,
    hasBack: true,
    create: createExplosion,
  },
  collect_burst: {
    id: 'collect_burst',
    size: [84, 84],
    origin: [42, 42],
    duration: 0.62,
    frames: 12,
    hasBack: false,
    create: createCollectBurst,
  },
  poof: {
    id: 'poof',
    size: [84, 72],
    origin: [42, 42],
    duration: 0.54,
    frames: 11,
    hasBack: true,
    create: createPoof,
  },
  heavy_landing: {
    id: 'heavy_landing',
    size: [148, 56],
    origin: [74, 44],
    duration: 0.65,
    frames: 13,
    hasBack: true,
    create: createHeavyLanding,
  },
  mana_burst: {
    id: 'mana_burst',
    size: [116, 100],
    origin: [58, 52],
    duration: 0.65,
    frames: 13,
    hasBack: true,
    create: createManaBurst,
  },
  heal: {
    id: 'heal',
    size: [84, 88],
    origin: [42, 64],
    duration: 0.68,
    frames: 13,
    hasBack: true,
    create: createHeal,
  },
  dash_gust: {
    id: 'dash_gust',
    size: [84, 44],
    origin: [58, 22],
    duration: 0.25,
    frames: 7,
    hasBack: false,
    create: createDashGust,
  },
  blink_in: {
    id: 'blink_in',
    size: [88, 84],
    origin: [44, 52],
    duration: 0.55,
    frames: 11,
    hasBack: true,
    create: createBlinkIn,
  },
  shock_ring: {
    id: 'shock_ring',
    size: [68, 68],
    origin: [34, 34],
    duration: 0.26,
    frames: 7,
    hasBack: false,
    create: createShockRing,
  },
  debris: {
    id: 'debris',
    size: [76, 72],
    origin: [38, 36],
    duration: 0.38,
    frames: 9,
    hasBack: true,
    create: createDebris,
  },
};

export function getPresetPaletteRamp(name: keyof typeof PAL): readonly string[] {
  return PAL[name];
}
