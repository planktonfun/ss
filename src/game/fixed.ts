/**
 * Pure integer Q24.8 fixed-point math (FP = 256 subpixels per pixel),
 * seeded xorshift32 PRNG, integer Bhaskara-I trig LUT, and FNV-1a 32-bit hashing.
 * Zero Math.random(), zero Date.now(), zero platform-dependent libm calls.
 */

export const FP = 256;
export const DIAG_INV = 181; // round(256 / sqrt(2))
export const ANGLE_FULL = 1024;
export const ANGLE_HALF = 512;
export const ANGLE_QUARTER = 256;
export const ANGLE_MASK = 1023;

export function toFP(px: number): number {
  return Math.trunc(px * FP);
}

export function fromFP(fp: number): number {
  return fp / FP;
}

export function mulFP(a: number, b: number): number {
  return Math.trunc((a * b) / FP);
}

export function clampInt(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v | 0;
}

export function absInt(v: number): number {
  return v < 0 ? -v : v;
}

export function signInt(v: number): number {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

export function approachInt(val: number, target: number, maxDelta: number): number {
  if (val < target) {
    return val + maxDelta > target ? target : val + maxDelta;
  }
  if (val > target) {
    return val - maxDelta < target ? target : val - maxDelta;
  }
  return target;
}

/**
 * Exact integer floor square root safe up to Number.MAX_SAFE_INTEGER.
 */
export function isqrt(n: number): number {
  const val = Math.trunc(n);
  if (val <= 0) return 0;
  if (val < 4) return 1;
  let x = Math.floor(Math.sqrt(val));
  if (x <= 0) x = 1;
  while (x * x > val) x -= 1;
  while ((x + 1) * (x + 1) <= val) x += 1;
  return x;
}

// 1024-step pure integer sine LUT in [-256, 256] (Bhaskara-I rational approximation)
const SIN_LUT = new Int16Array(ANGLE_FULL);
(function buildSinLut() {
  const denBase = 5 * 512 * 512;
  for (let i = 0; i < ANGLE_HALF; i++) {
    const p = i * (ANGLE_HALF - i);
    const num = 16 * p * FP;
    const den = denBase - 4 * p;
    const val = Math.trunc((num + Math.trunc(den / 2)) / den);
    SIN_LUT[i] = val;
    SIN_LUT[i + ANGLE_HALF] = -val;
  }
})();

export function sinFP(angle: number): number {
  return SIN_LUT[angle & ANGLE_MASK];
}

export function cosFP(angle: number): number {
  return SIN_LUT[(angle + ANGLE_QUARTER) & ANGLE_MASK];
}

/**
 * Exact AABB overlap test in integer coordinates (top-left x,y + width,height).
 */
export function aabbOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/**
 * Exact shortest Euclidean distance (in integer Q24.8 units) between two non-overlapping AABBs.
 * Returns 0 if overlapping.
 */
export function aabbGapDist(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): number {
  const dx = Math.max(0, bx - (ax + aw), ax - (bx + bw));
  const dy = Math.max(0, by - (ay + ah), ay - (by + bh));
  if (dx === 0 && dy === 0) return 0;
  if (dx === 0) return dy;
  if (dy === 0) return dx;
  return isqrt(dx * dx + dy * dy);
}

/**
 * Normalize seed integer into nonzero uint32 xorshift32 state.
 */
export function normalizeSeed(seed: number): number {
  let s = (Math.trunc(seed) >>> 0) ^ 0x9e3779b9;
  s = Math.imul(s ^ (s >>> 16), 0x85ebca6b) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
  s = (s ^ (s >>> 16)) >>> 0;
  return s === 0 ? 0x6d2b79f5 : s;
}

export function nextRng(state: number): number {
  let x = state >>> 0;
  if (x === 0) x = 0x6d2b79f5;
  x ^= (x << 13) >>> 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0;
  return x >>> 0;
}

export function rngRange(rng: number, min: number, max: number): number {
  const span = max - min + 1;
  if (span <= 1) return min;
  return min + (rng % span);
}

export const FNV_OFFSET = 0x811c9dc5;
export const FNV_PRIME = 0x01000193;

export function hashMixInt(hash: number, value: number): number {
  const v = value | 0;
  let h = hash >>> 0;
  h ^= v & 0xff;
  h = Math.imul(h, FNV_PRIME) >>> 0;
  h ^= (v >>> 8) & 0xff;
  h = Math.imul(h, FNV_PRIME) >>> 0;
  h ^= (v >>> 16) & 0xff;
  h = Math.imul(h, FNV_PRIME) >>> 0;
  h ^= (v >>> 24) & 0xff;
  h = Math.imul(h, FNV_PRIME) >>> 0;
  return h;
}

export function formatShortHash(hash: number): string {
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function formatHexHash(hash: number): string {
  return '0x' + formatShortHash(hash);
}
