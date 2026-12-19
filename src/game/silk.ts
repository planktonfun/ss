import { clampInt, isqrt, toFP } from './fixed';
import { PlayerState, SilkLine, SimState } from './types';

// The reticle, thread and pendulum share one fixed pivot above the viewport.
export const SILK_Y = toFP(-64);
const SPACING = toFP(128);

// Clip the thread to each solid's vertical span and test its horizontal extent.
// One-way ledges let the thread pass, just as they allow an upward jump.
export function silkPathClear(state: SimState, anchorX: number): boolean {
  const p = state.player;
  const x = p.x + (p.w >> 1);
  const y = p.y + (p.h >> 1);
  const dy = y - SILK_Y;
  if (dy <= 0) return false;
  for (const pl of state.platforms) {
    if (pl.kind === 'oneway' || (pl.kind === 'crumble' && pl.crumbleState === 2)) continue;
    const top = Math.max(pl.y, SILK_Y);
    const bottom = Math.min(pl.y + pl.h, y);
    if (bottom <= top) continue;
    const a = (x - anchorX) * (top - SILK_Y);
    const b = (x - anchorX) * (bottom - SILK_Y);
    if (Math.max(a, b) > (pl.x - anchorX) * dy &&
        Math.min(a, b) < (pl.x + pl.w - anchorX) * dy) return false;
  }
  return true;
}

export function targetSilk(state: SimState): Omit<SilkLine, 'comboReady'> | null {
  const p = state.player;
  const cx = p.x + (p.w >> 1);
  const cy = p.y + (p.h >> 1);
  const drop = cy - SILK_Y;
  if (cy < toFP(156)) return null;
  const first = Math.round((cx + p.facing * toFP(184)) / SPACING) * SPACING;
  for (let x = first; (x - cx) * p.facing > 0; x -= p.facing * SPACING) {
    if (x < toFP(32) || x > toFP(state.levelW - 32) || !silkPathClear(state, x)) continue;
    const reach = isqrt((x - cx) ** 2 + drop ** 2);
    // Set the lowest point in world space, independent of the height of the pivot.
    const bottom = clampInt(cy - toFP(76), toFP(246), toFP(328));
    const length = bottom - SILK_Y;
    return { x, castTick: state.tick, length: Math.min(reach, length) };
  }
  return null;
}

// Project gravity and steering onto the tangent, then reel in along the radius.
// Only velocity changes here. Normal substepped collisions still own position.
export function swingSilk(p: PlayerState, line: SilkLine, moveX: number): void {
  const dx = p.x + (p.w >> 1) - line.x;
  const dy = p.y + (p.h >> 1) - SILK_Y;
  const radius = Math.max(1, isqrt(dx * dx + dy * dy));
  const speed = Math.trunc(((p.vx + moveX * 76) * dy - (p.vy + 144) * dx) / radius);
  // Ease off on the upswing to keep the player inside the viewport.
  const clearance = p.y + (p.h >> 1) - toFP(64);
  const limit = dx * speed > 0 ? clampInt(Math.trunc(clearance / 10), 0, toFP(12)) : toFP(12);
  const tangent = clampInt(speed, -limit, limit);
  const nx = dx + Math.trunc(tangent * dy / radius);
  const ny = dy - Math.trunc(tangent * dx / radius);
  const distance = Math.max(1, isqrt(nx * nx + ny * ny));
  // Ease into the circular arc as the thread finishes reeling in.
  const reel = clampInt(Math.ceil((radius - line.length) / 4), -1, toFP(6));
  const length = radius - reel;
  p.vx = Math.trunc(nx * length / distance) - dx;
  p.vy = Math.trunc(ny * length / distance) - dy;
}
