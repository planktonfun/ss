import { clampInt, isqrt, toFP } from './fixed';
import { PlayerState, SilkLine, SimState } from './types';

// The reticle, thread and pendulum share one fixed pivot above open-sky areas.
export const SILK_Y = toFP(-64);
const SPACING = toFP(128);

// Clip the thread to each solid's vertical span and test its horizontal extent.
// One-way ledges let the thread pass, just as they allow an upward jump.
export function silkPathClear(state: SimState, anchorX: number, anchorY = SILK_Y): boolean {
  const p = state.player;
  const x = p.x + (p.w >> 1);
  const y = p.y + (p.h >> 1);
  const dy = y - anchorY;
  if (dy <= 0) return false;
  for (const pl of state.platforms) {
    if (pl.kind === 'oneway' || (pl.kind === 'crumble' && pl.crumbleState === 2)) continue;
    const top = Math.max(pl.y, anchorY + toFP(2));
    const bottom = Math.min(pl.y + pl.h, y);
    if (bottom <= top) continue;
    const a = (x - anchorX) * (top - anchorY);
    const b = (x - anchorX) * (bottom - anchorY);
    if (Math.max(a, b) > (pl.x - anchorX) * dy &&
        Math.min(a, b) < (pl.x + pl.w - anchorX) * dy) return false;
  }
  return true;
}

function findLocalPivotY(state: SimState, anchorX: number, cy: number): number {
  if (state.levelH <= 540 || cy <= toFP(440)) {
    if (silkPathClear(state, anchorX, SILK_Y)) return SILK_Y;
  }
  let ceilingY = Math.max(SILK_Y, cy - toFP(310));
  for (const pl of state.platforms) {
    if (pl.kind === 'oneway' || (pl.kind === 'crumble' && pl.crumbleState === 2)) continue;
    const bottom = pl.y + pl.h;
    if (anchorX >= pl.x && anchorX <= pl.x + pl.w && bottom < cy - toFP(135) && bottom > ceilingY) {
      ceilingY = bottom;
    }
  }
  return ceilingY;
}

export function targetSilk(state: SimState): Omit<SilkLine, 'comboReady'> | null {
  const p = state.player;
  const cx = p.x + (p.w >> 1);
  const cy = p.y + (p.h >> 1);
  if (cy < toFP(156)) return null;
  const first = Math.round((cx + p.facing * toFP(184)) / SPACING) * SPACING;
  for (let x = first; (x - cx) * p.facing > 0; x -= p.facing * SPACING) {
    if (x < toFP(32) || x > toFP(state.levelW - 32)) continue;
    const anchorY = findLocalPivotY(state, x, cy);
    const drop = cy - anchorY;
    if (drop < toFP(135) || !silkPathClear(state, x, anchorY)) continue;
    const reach = isqrt((x - cx) ** 2 + drop ** 2);
    // Preserve exact open-sky arc when anchored at SILK_Y; scale cleanly on lower floors.
    const bottom =
      anchorY === SILK_Y
        ? clampInt(cy - toFP(76), toFP(246), toFP(328))
        : clampInt(cy - toFP(64), anchorY + toFP(130), cy - toFP(32));
    const length = bottom - anchorY;
    return { x, y: anchorY, castTick: state.tick, length: Math.min(reach, length) };
  }
  return null;
}

// Project gravity and steering onto the tangent, then reel in along the radius.
// Only velocity changes here. Normal substepped collisions still own position.
export function swingSilk(p: PlayerState, line: SilkLine, moveX: number): void {
  const dx = p.x + (p.w >> 1) - line.x;
  const dy = p.y + (p.h >> 1) - line.y;
  const radius = Math.max(1, isqrt(dx * dx + dy * dy));
  const speed = Math.trunc(((p.vx + moveX * 76) * dy - (p.vy + 144) * dx) / radius);
  // Ease off on the upswing to keep the player cleanly below the pivot.
  const clearance = p.y + (p.h >> 1) - (line.y + toFP(128));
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
