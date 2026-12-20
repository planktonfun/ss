import { targetSilk } from './silk';
import {
  ANGLE_MASK,
  aabbOverlap,
  absInt,
  clampInt,
  mulFP,
  sinFP,
  toFP,
} from './fixed';
import {
  BIND_COST,
  GRAVITY_FALL_FP,
  Hazard,
  INPUT_BIND,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_JUMP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_USE,
  INPUT_UP,
  SKILL_INPUTS,
  Skill,
  MAX_FALL_SPEED_FP,
  SimState,
  SkillId,
} from './types';

function hasGroundAhead(state: SimState, probeX: number, footY: number, maxDropPx = 42): boolean {
  const drop = toFP(maxDropPx);
  for (let i = 0; i < state.platforms.length; i++) {
    const pl = state.platforms[i];
    if (pl.kind === 'crumble' && pl.crumbleState === 2) continue;
    if (
      probeX >= pl.x &&
      probeX <= pl.x + pl.w &&
      pl.y >= footY - toFP(18) &&
      pl.y <= footY + drop
    ) {
      return true;
    }
  }
  return false;
}

function findBlockingWallAhead(
  state: SimState,
  frontX: number,
  py: number,
  footY: number,
  maxDistPx = 188
): import('./types').Platform | null {
  let best: import('./types').Platform | null = null;
  const maxDist = toFP(maxDistPx);
  for (let i = 0; i < state.platforms.length; i++) {
    const pl = state.platforms[i];
    if (pl.kind !== 'solid' || pl.h < toFP(36)) continue;
    const dist = pl.x - frontX;
    if (dist < -toFP(4) || dist > maxDist) continue;
    if (pl.y < footY - toFP(4) && pl.y + pl.h > py + toFP(4)) {
      if (!best || pl.x < best.x) best = pl;
    }
  }
  return best;
}

function findUpperClimbStep(
  state: SimState,
  px: number,
  frontX: number,
  footY: number,
  maxRisePx = 124
): import('./types').Platform | null {
  const minY = footY - toFP(maxRisePx);
  const maxY = footY - toFP(26);
  let best: import('./types').Platform | null = null;
  for (let i = 0; i < state.platforms.length; i++) {
    const pl = state.platforms[i];
    if (pl.kind === 'crumble' && pl.crumbleState === 2) continue;
    if (pl.y < minY || pl.y > maxY) continue;
    if (pl.x + pl.w < px - toFP(36) || pl.x > frontX + toFP(110)) continue;
    if (!best || pl.y > best.y) best = pl;
  }
  return best;
}

function predictSawPos(hz: Hazard, dtTicks: number): [number, number] {
  const ph = (hz.phase + hz.speed * dtTicks) & ANGLE_MASK;
  const off = mulFP(sinFP(ph), hz.amp);
  return hz.axis === 'x' ? [hz.baseX + off, hz.baseY] : [hz.baseX, hz.baseY + off];
}

function isLaserActiveAt(hz: Hazard, dtTicks: number): boolean {
  const ph = (hz.phase + dtTicks) % hz.period;
  return ph < hz.onTicks;
}

/**
 * Checks whether launching a forward horizontal dash (~135px) would plow into
 * a spike, active/imminent laser, or saw.
 */
function isForwardDashSafe(state: SimState, px: number, py: number, pw: number, ph: number): boolean {
  const spanX = px + pw;
  const spanW = toFP(145);
  for (let i = 0; i < state.hazards.length; i++) {
    const hz = state.hazards[i];
    if (hz.kind === 'spike') {
      if (aabbOverlap(spanX, py, spanW, ph, hz.x - toFP(4), hz.y, hz.w + toFP(8), hz.h)) {
        return false;
      }
    } else if (hz.kind === 'laser') {
      if (aabbOverlap(spanX, py, spanW, ph, hz.x - toFP(8), hz.y, hz.w + toFP(16), hz.h)) {
        const distPx = Math.max(0, Math.trunc((hz.x - spanX) / 256));
        const crossTick = Math.trunc(distPx / 12);
        if (
          isLaserActiveAt(hz, crossTick) ||
          isLaserActiveAt(hz, crossTick + 4) ||
          isLaserActiveAt(hz, crossTick + 8)
        ) {
          return false;
        }
      }
    } else if (hz.kind === 'saw') {
      for (const dt of [3, 7, 11]) {
        const [sx, sy] = predictSawPos(hz, dt);
        const testX = px + toFP(dt * 12);
        if (aabbOverlap(testX, py, pw, ph, sx - toFP(2), sy - toFP(2), hz.w + toFP(4), hz.h + toFP(4))) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Projects a falling airborne arc up to 18 ticks to see if holding forward would
 * land directly on a spike, saw, or active laser. Returns 'brake' | 'dash_over' | 'safe'.
 */
function checkAirborneHazardTrajectory(
  state: SimState,
  canFreshDash: boolean
): 'brake' | 'dash_over' | 'safe' {
  const p = state.player;
  let tx = p.x;
  let ty = p.y;
  let tvy = p.vy;
  const tvx = p.vx;

  for (let dt = 1; dt <= 18; dt++) {
    tx += tvx;
    tvy = Math.min(MAX_FALL_SPEED_FP, tvy + GRAVITY_FALL_FP);
    ty += tvy;

    for (let i = 0; i < state.hazards.length; i++) {
      const hz = state.hazards[i];
      if (hz.kind === 'spike') {
        if (aabbOverlap(tx, ty, p.w, p.h, hz.x - toFP(4), hz.y - toFP(2), hz.w + toFP(8), hz.h + toFP(4))) {
          // If still safely before the spike, air-brake to land on the deck before it
          if (p.x + p.w <= hz.x + toFP(4) && dt >= 3) {
            return 'brake';
          }
          // If already right over the spike, dash forward/up out of harm's way
          if (canFreshDash) return 'dash_over';
          return 'brake';
        }
      } else if (hz.kind === 'saw') {
        const [sx, sy] = predictSawPos(hz, dt);
        if (aabbOverlap(tx, ty, p.w, p.h, sx - toFP(3), sy - toFP(3), hz.w + toFP(6), hz.h + toFP(6))) {
          if (p.x + p.w <= sx + toFP(6)) return 'brake';
          if (canFreshDash && p.y < sy) return 'dash_over';
          return 'brake';
        }
      } else if (hz.kind === 'laser') {
        if (
          isLaserActiveAt(hz, dt) &&
          aabbOverlap(tx, ty, p.w, p.h, hz.x - toFP(4), hz.y, hz.w + toFP(8), hz.h)
        ) {
          return 'brake';
        }
      }
    }

    // Stop projecting once we've landed on a safe floor
    if (tvy > 0) {
      let hitFloor = false;
      for (let i = 0; i < state.platforms.length; i++) {
        const pl = state.platforms[i];
        if (pl.kind === 'crumble' && pl.crumbleState === 2) continue;
        if (
          tx + p.w > pl.x + toFP(2) &&
          tx < pl.x + pl.w - toFP(2) &&
          ty + p.h >= pl.y &&
          ty + p.h - tvy <= pl.y + toFP(6)
        ) {
          hitFloor = true;
          break;
        }
      }
      if (hitFloor) break;
    }
  }
  return 'safe';
}

function exitArena(state: SimState): number {
  const p = state.player;
  const dir = p.x + (p.w >> 1) > state.goal.x + (state.goal.w >> 1) ? INPUT_LEFT : INPUT_RIGHT;
  if (p.grounded && !p.prevJumpHeld) {
    if (state.crates.some(c => c.active && absInt(c.x - p.x) < toFP(44))) return dir | INPUT_JUMP;
    if (p.y + p.h < state.bosses[0].floorY - toFP(30)) return dir | INPUT_DOWN | INPUT_JUMP;
  }
  return dir;
}

// Focus the ground threat while parrying shots from either boss.
function computeBossFightInput(state: SimState): number {
  const p = state.player;
  const b = state.bosses.find(boss => boss.alive)!;
  const pCx = p.x + (p.w >> 1);
  const bCx = b.x + (b.w >> 1);
  const footY = p.y + p.h;
  const dx = bCx - pCx; // >0 means boss is right of player
  const absDx = absInt(dx);
  const towardBoss = dx >= 0 ? INPUT_RIGHT : INPUT_LEFT;
  const awayFromBoss = dx >= 0 ? INPUT_LEFT : INPUT_RIGHT;
  const canFreshJump = p.prevJumpHeld === 0;
  const canFreshDash =
    p.prevDashHeld === 0 && p.dashCooldown === 0 && p.dashTicks === 0 && (p.grounded || p.airDashReady);
  const canFreshSlash =
    p.prevSlashHeld === 0 &&
    p.slashCooldown === 0 &&
    p.slashWindupTicks === 0 &&
    p.slashTicks === 0 &&
    p.bindTicks === 0;
  const bossSkill = needleSkill(state);
  const bossSkillMask = p.skill === bossSkill ? 0 : SKILL_INPUTS[bossSkill];
  const canFreshBind =
    p.prevBindHeld === 0 &&
    p.bindTicks === 0 &&
    p.dashTicks === 0 &&
    p.slashWindupTicks === 0 &&
    p.slashTicks === 0 &&
    p.silk >= BIND_COST &&
    p.hp < p.maxHp;

  if (p.bindTicks > 0) return 0;

  // 1. Parry incoming plasma bolts with Needle Slash or jump shockwaves cleanly
  for (let i = 0; i < state.bossProjectiles.length; i++) {
    const pr = state.bossProjectiles[i];
    if (!pr.active) continue;
    const prCx = pr.x + (pr.w >> 1);
    const pdx = prCx - pCx;
    const approaching = (pr.vx < 0 && pdx > -toFP(12) && pdx < toFP(96)) ||
      (pr.vx > 0 && pdx < toFP(12) && pdx > -toFP(96));
    if (!approaching) continue;
    const verticalThreat = pr.y < footY + toFP(6) && pr.y + pr.h > p.y - toFP(4);
    if (verticalThreat) {
      if (pr.kind === 'bolt' && canFreshSlash && absInt(pdx) < toFP(56)) {
        return (pdx >= 0 ? INPUT_RIGHT : INPUT_LEFT) | INPUT_USE | bossSkillMask;
      }
      if (p.coyoteTicks > 0 && canFreshJump) {
        return (b.invulnTicks === 0 && b.action === 'stunned' ? towardBoss : 0) | INPUT_JUMP;
      }
      if (!p.grounded && canFreshDash && pr.kind === 'bolt') {
        return towardBoss | INPUT_DASH;
      }
      if (!p.grounded && p.vy < 0) {
        return INPUT_JUMP;
      }
    }
  }

  // Bind heal safely when stunned/far away and down to <= 2 Masks
  if (
    canFreshBind &&
    p.grounded &&
    p.hp <= 2 &&
    state.bossProjectiles.length === 0 &&
    (b.action === 'stunned' || (b.action === 'stalk' && absDx > toFP(190)))
  ) {
    return INPUT_BIND;
  }

  // 2. If boss is leaping or winding up a leap, dodge clearly outside its landing column
  if (b.action === 'leap_windup' || b.action === 'leap') {
    const targetCx = b.targetX + (b.w >> 1);
    const distFromTarget = absInt(pCx - targetCx);
    const arenaMid = (b.arenaMinX + b.arenaMaxX) >> 1;
    // Choose the side of targetCx with more breathing room in the arena
    const safeDir =
      targetCx > arenaMid
        ? INPUT_LEFT
        : targetCx < arenaMid - toFP(40)
          ? INPUT_RIGHT
          : pCx < targetCx
            ? INPUT_LEFT
            : INPUT_RIGHT;
    if (distFromTarget < toFP(135)) {
      if (b.action === 'leap' && b.vy > 0 && distFromTarget < toFP(72) && canFreshDash) {
        return safeDir | INPUT_DASH;
      }
      return safeDir;
    }
    // Jump preemptively as boss crashes down to hop the shockwave cleanly
    if (b.action === 'leap' && b.vy > 900 && b.y + b.h > b.floorY - toFP(55) && p.grounded && canFreshJump) {
      return INPUT_JUMP;
    }
    return 0;
  }

  // 3. If boss is charging or winding up a charge, leap cleanly above it (and counter-stomp if safe!)
  if (b.action === 'charge_windup' || b.action === 'charge') {
    const headingTowardMe = (b.facing > 0 && bCx < pCx + toFP(24)) || (b.facing < 0 && bCx > pCx - toFP(24));
    if (headingTowardMe && absDx < toFP(220)) {
      if (p.coyoteTicks > 0 && canFreshJump) {
        return towardBoss | INPUT_JUMP;
      }
      if (!p.grounded) {
        // Hold full jump to soar above boss horns (boss height 84px, jump apex ~124px!)
        if (p.vy < 0) return (absDx < toFP(80) ? 0 : towardBoss) | INPUT_JUMP;
        // If we are above the boss crown and falling, guide onto its crown for a BOSS PARRY!
        if (footY <= b.y + toFP(24) && b.invulnTicks === 0) {
          return absDx < toFP(24) ? 0 : towardBoss;
        }
        if (footY > b.y + toFP(16) && absDx < toFP(92) && canFreshDash) {
          return INPUT_UP | awayFromBoss | INPUT_DASH;
        }
      }
      return awayFromBoss;
    }
    // Keep safe distance during windup if far away
    if (absDx < toFP(120)) return awayFromBoss;
    return 0;
  }

  // 4. While boss has invulnerability frames after a hit, maintain crisp safe spacing
  if (b.invulnTicks > 4) {
    if (!p.grounded && p.vy < -150) return awayFromBoss | INPUT_JUMP;
    if (absDx < toFP(145)) {
      // If pinned near arena wall, jump over the boss to switch sides!
      const pinnedLeft = p.x < b.arenaMinX + toFP(56) && dx > 0;
      const pinnedRight = p.x + p.w > b.arenaMaxX - toFP(56) && dx < 0;
      if ((pinnedLeft || pinnedRight) && p.coyoteTicks > 0 && canFreshJump) {
        return towardBoss | INPUT_JUMP;
      }
      return awayFromBoss;
    }
    return 0;
  }

  // 5. Offensive priority A: Launch an arena physics crate straight into the boss for 2 DMG!
  if (p.grounded && footY > b.floorY - toFP(24) && canFreshDash) {
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (!c.active || c.x < b.engageX || absInt(c.y + c.h - b.floorY) > toFP(16)) continue;
      const cCx = c.x + (c.w >> 1);
      // Crate between player and boss on floor
      if (dx > 0 && cCx > pCx && cCx < bCx && bCx - cCx < toFP(380)) {
        const gap = c.x - (p.x + p.w);
        if (gap >= -toFP(2) && gap <= toFP(52)) {
          return INPUT_RIGHT | INPUT_DASH;
        }
      } else if (dx < 0 && cCx < pCx && cCx > bCx && cCx - bCx < toFP(380)) {
        const gap = p.x - (c.x + c.w);
        if (gap >= -toFP(2) && gap <= toFP(52)) {
          return INPUT_LEFT | INPUT_DASH;
        }
      }
    }
  }

  // 6. Offensive priority B: If standing on an elevated one-way perch directly above/near boss, drop to stomp!
  if (p.grounded && footY < b.floorY - toFP(40)) {
    if (absDx < toFP(90) && canFreshJump) {
      return towardBoss | INPUT_DOWN | INPUT_JUMP;
    }
    return towardBoss;
  }

  // 7. Offensive priority C: High-arc Crown Stomp (2 DMG when stunned!) or crisp Dash-Strike!
  if (!p.grounded) {
    // Hold jump while rising near boss so we always clear its 84px crown cleanly
    if (p.vy < 0 && footY > b.y - toFP(18)) {
      return (absDx < toFP(20) ? 0 : towardBoss) | INPUT_JUMP;
    }
    // Steer directly onto crown when above boss & trigger Silksong Needle Pogo!
    if (footY <= b.y + toFP(28)) {
      const pogo = canFreshSlash && footY >= b.y - toFP(24) && absDx < toFP(60) ? INPUT_DOWN | INPUT_USE | bossSkillMask : 0;
      return ((absDx < toFP(16) ? 0 : towardBoss) | pogo);
    }
    // Crisp forward Needle Slash when right next to boss
    if (canFreshSlash && absDx < toFP(70) && footY > b.y + toFP(12) && p.y < b.y + b.h && b.invulnTicks === 0) {
      return towardBoss | INPUT_USE | bossSkillMask;
    }
    // If descending on the side at dash range, dash-strike cleanly (boss rebounds us safely!)
    if (canFreshDash && absDx < toFP(125) && footY > b.y + toFP(28)) {
      return towardBoss | INPUT_DASH;
    }
    // Otherwise steer away if too low on side without dash
    if (absDx < toFP(75) && footY > b.y + toFP(28)) {
      return awayFromBoss;
    }
    return towardBoss;
  }

  // Grounded approach when boss is vulnerable (stunned / stalk / volley)
  if (canFreshSlash && absDx <= toFP(78) && b.invulnTicks === 0) {
    return towardBoss | INPUT_USE | bossSkillMask;
  }
  if (b.action === 'stunned' && absDx <= toFP(135) && canFreshJump) {
    return towardBoss | INPUT_JUMP;
  }
  if (absDx <= toFP(122) && canFreshDash) {
    return towardBoss | INPUT_DASH;
  }
  if (absDx <= toFP(132) && canFreshJump) {
    return towardBoss | INPUT_JUMP;
  }

  // Hop over any crate behind/blocking us if not lined up with boss
  for (let i = 0; i < state.crates.length; i++) {
    const c = state.crates[i];
    if (!c.active) continue;
    const cCx = c.x + (c.w >> 1);
    const inWay =
      (dx > 0 && c.x >= p.x + p.w - toFP(2) && c.x - (p.x + p.w) < toFP(22) && cCx > bCx) ||
      (dx < 0 && p.x >= c.x + c.w - toFP(2) && p.x - (c.x + c.w) < toFP(22) && cCx < bCx);
    if (inWay && canFreshJump) return towardBoss | INPUT_JUMP;
  }

  return towardBoss;
}

function needleSkill(state: SimState): SkillId {
  return (state.styleComboHits + state.pogos) % 2 === 0 ? Skill.Stab : Skill.Slash;
}

// Chain Stab marks into Slash launches, then follow with aerial attacks and parries.
function computeComboTrialInput(state: SimState): number {
  const p = state.player;
  const px = p.x;
  const frontX = px + p.w;
  const footY = p.y + p.h;
  if (p.bindTicks > 0) return 0;

  const canFreshJump = p.prevJumpHeld === 0;
  const canFreshDash =
    p.prevDashHeld === 0 && p.dashCooldown === 0 && p.dashTicks === 0 && (p.grounded || p.airDashReady);
  const canFreshSlash =
    p.prevSlashHeld === 0 &&
    p.slashCooldown === 0 &&
    p.slashWindupTicks === 0 &&
    p.slashTicks === 0 &&
    p.bindTicks === 0;
  const canSwapCancelNow =
    p.slashHitIds.length > 0 && p.slashWindupTicks === 0 && p.slashTicks > 0 && p.slashTicks <= 4;
  const canFreshBind =
    p.prevBindHeld === 0 &&
    p.bindTicks === 0 &&
    p.dashTicks === 0 &&
    p.slashWindupTicks === 0 &&
    p.slashTicks === 0 &&
    p.silk >= BIND_COST &&
    p.hp <= 3;

  // Warden engaged: clear/juggle arena husks without taking body contact, then chain into Warden!
  if (state.bosses.some(b => b.alive && b.engaged)) {
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      if (!d.alive || d.x < toFP(1820)) continue;
      const dx = (d.x + (d.w >> 1)) - (px + (p.w >> 1));
      const adx = absInt(dx);
      if (adx < toFP(74) && absInt((d.y + d.h) - footY) < toFP(64)) {
        const towardD = dx >= 0 ? INPUT_RIGHT : INPUT_LEFT;
        const awayD = dx >= 0 ? INPUT_LEFT : INPUT_RIGHT;
        const nextW: SkillId = adx < toFP(42) && d.staggerTicks === 0 ? 0 : needleSkill(state);
        const swapMask = p.skill === nextW ? 0 : SKILL_INPUTS[nextW];
        if (canSwapCancelNow && swapMask !== 0) return awayD | swapMask;
        if (canFreshSlash && adx <= toFP(62)) {
          const dirMask = d.y + d.h < p.y + toFP(10) ? INPUT_UP : towardD;
          return dirMask | INPUT_USE | swapMask;
        }
        if (adx < toFP(38)) {
          if (p.coyoteTicks > 0 && canFreshJump && d.staggerTicks === 0) return awayD | INPUT_JUMP;
          return awayD;
        }
      }
    }
    return computeBossFightInput(state);
  }

  // Warden defeated: steer into unlocked Goal Gate
  if (state.bosses.length && state.bosses.every(b => !b.alive)) return exitArena(state);

  // Safe Bind heal if low HP and clear of immediate contact
  if (
    canFreshBind &&
    p.grounded &&
    !state.drones.some((d) => d.alive && absInt(d.x - px) < toFP(130)) &&
    hasGroundAhead(state, px + (p.w >> 1), footY, 24)
  ) {
    return INPUT_BIND;
  }

  // Pogo or hop over the spike strip between Sector 1 and Sector 2
  for (let i = 0; i < state.hazards.length; i++) {
    const hz = state.hazards[i];
    if (hz.kind !== 'spike' || !hz.active) continue;
    const dist = hz.x - frontX;
    if (!p.grounded && p.vy >= 0 && canFreshSlash && frontX + toFP(12) > hz.x && px - toFP(8) < hz.x + hz.w && hz.y - footY <= toFP(30)) {
      return INPUT_RIGHT | INPUT_DOWN | INPUT_USE;
    }
    if (dist > -toFP(4) && dist < toFP(32) && absInt(hz.y + hz.h - footY) < toFP(28)) {
      if (p.coyoteTicks > 0 && canFreshJump) return INPUT_RIGHT | INPUT_JUMP;
    }
  }

  // Locate nearest live enemy within active combo zone (both slightly behind or ahead!)
  let target: import('./types').Drone | null = null;
  let bestDist = toFP(260);
  const pCx = px + (p.w >> 1);
  for (let i = 0; i < state.drones.length; i++) {
    const d = state.drones[i];
    if (!d.alive) continue;
    // Don't backtrack more than 70px for a respawn behind us
    const signedDx = (d.x + (d.w >> 1)) - pCx;
    if (signedDx < -toFP(70)) continue;
    if (absInt((d.y + d.h) - footY) > toFP(88)) continue;
    const adx = absInt(signedDx);
    if (adx < bestDist) {
      bestDist = adx;
      target = d;
    }
  }

  if (target) {
    const tCx = target.x + (target.w >> 1);
    const signedDx = tCx - pCx;
    const adx = absInt(signedDx);
    const toward = signedDx >= 0 ? INPUT_RIGHT : INPUT_LEFT;
    const away = signedDx >= 0 ? INPUT_LEFT : INPUT_RIGHT;
    const desiredW = target.markTicks > 0 ? Skill.Slash : needleSkill(state);
    const swapMask = p.skill === desiredW ? 0 : SKILL_INPUTS[desiredW];

    // Execute mid-swing swap-cancel right after landing a hit!
    if (canSwapCancelNow && swapMask !== 0) {
      return (adx < toFP(36) ? away : 0) | swapMask;
    }

    // If enemy is launched high above us, jump & up-slash or aerial pogo!
    const enemyHigh = target.launchTicks > 0 && target.y + target.h < footY - toFP(18);
    if (enemyHigh && adx < toFP(56)) {
      if (p.grounded && state.styleComboHits % 4 === 1 && canFreshJump) {
        return toward | INPUT_JUMP;
      }
      if (canFreshSlash) {
        return toward | INPUT_UP | INPUT_USE | swapMask;
      }
    }

    // Airborne pogo weave when above enemy!
    if (!p.grounded && footY <= target.y + toFP(16) && adx < toFP(48) && canFreshSlash) {
      return toward | INPUT_DOWN | INPUT_USE | swapMask;
    }

    const reachPx = desiredW === Skill.Slash ? 64 : 54;
    if (canFreshSlash && adx >= toFP(26) && adx <= toFP(reachPx)) {
      const holdDir = adx < toFP(36) ? 0 : toward;
      const useUp = target.launchTicks > 0 && adx <= toFP(38);
      return (useUp ? holdDir | INPUT_UP : holdDir) | INPUT_USE | swapMask;
    }

    // Maintain crisp safe spacing outside the 24px contact box during cooldowns/windup!
    if (adx < toFP(38)) {
      if (adx < toFP(29) && target.staggerTicks === 0 && p.coyoteTicks > 0 && canFreshJump) {
        return away | INPUT_JUMP;
      }
      return away;
    }
    if (adx > toFP(82) && adx < toFP(145) && canFreshDash && p.grounded) {
      return toward | INPUT_DASH;
    }
    return adx <= toFP(44) ? 0 : toward;
  }

  // If a trial wave reinforcement is materializing right ahead within our grace window, hold stance ready!
  if (p.grounded && state.styleComboHits > 0 && state.styleComboHits < 28) {
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      if (!d.alive && d.respawnMax > 0 && d.respawnIn > 0 && d.respawnIn <= 85) {
        if (d.maxX >= px - toFP(40) && d.minX <= px + toFP(260)) {
          return 0;
        }
      }
    }
  }

  // Hop cleanly up any solid step or wall lip ahead
  if (canFreshJump) {
    if (p.onWall === 1) return INPUT_RIGHT | INPUT_JUMP;
    if (p.grounded) {
      for (let i = 0; i < state.platforms.length; i++) {
        const pl = state.platforms[i];
        if (pl.kind === 'oneway' || (pl.kind === 'crumble' && pl.crumbleState === 2)) continue;
        const stepDx = pl.x - frontX;
        if (stepDx >= -toFP(2) && stepDx <= toFP(20) && pl.y < footY && pl.y >= p.y - toFP(48)) {
          return INPUT_RIGHT | INPUT_JUMP;
        }
      }
      if (!hasGroundAhead(state, frontX + toFP(6), footY, 34)) {
        return INPUT_RIGHT | INPUT_JUMP;
      }
    }
  }
  if (!p.grounded && p.vy < -220) {
    return INPUT_RIGHT | INPUT_JUMP;
  }
  return INPUT_RIGHT;
}

function canSwingAcrossGap(state: SimState): boolean {
  const p = state.player;
  const bridge = state.scenario === 11 && !state.bosses[0].engaged;
  return (state.sector === 1 || state.scenario === 12 || bridge) && state.styleComboHits > 0 && !p.chargedTicks &&
    !p.dashTicks && p.facing > 0 && !!targetSilk(state);
}

// Follow a launch with a short swing, then turn the release into a
// charged Needle attack. Keep the line held through hitstop and cooldown.
function silkComboInput(state: SimState): number | null {
  const p = state.player;
  if (p.silkLine) {
    const elapsed = state.tick - p.silkLine.castTick;
    // Release just after charging in the trial. On platform routes,
    // hold longer to carry momentum over the next obstacle.
    const holdTicks = state.scenario === 10 ? 9 : 21;
    if (elapsed < holdTicks) return INPUT_RIGHT | INPUT_USE;
    return SKILL_INPUTS[Skill.Stab] | INPUT_USE;
  }
  if (p.skill === Skill.Swing) {
    return p.slashBufferTicks > 0 ? INPUT_RIGHT | INPUT_USE : SKILL_INPUTS[Skill.Stab];
  }
  // Swing past a broken bridge only when genuinely falling into a deep pit (preserve legacy trigger on 540px arenas).
  const isMulti = state.levelH > 540;
  const blockedAhead = isMulti && state.platforms.some(
    (pl) =>
      pl.kind === 'solid' &&
      pl.h >= toFP(36) &&
      pl.x - (p.x + p.w) >= -toFP(2) &&
      pl.x - (p.x + p.w) <= toFP(10) &&
      pl.y < p.y + p.h &&
      pl.y + pl.h > p.y
  );
  if (state.scenario !== 10 && !p.grounded && p.vy > (isMulti ? 720 : 460) && p.facing > 0 &&
      !blockedAhead && (!isMulti || p.onWall === 0) &&
      p.y > toFP(120) && p.y < toFP(state.levelH - 90) && p.vx > 250 && !p.dashTicks && !p.bindTicks &&
      !p.slashCooldown && !state.bosses.some(b => b.engaged) &&
      (!isMulti || !hasGroundAhead(state, p.x + p.w + toFP(42), p.y + p.h, 110)) &&
      !hasGroundAhead(state, p.x + (p.w >> 1), p.y + p.h, 235) && targetSilk(state)) {
    return INPUT_RIGHT | INPUT_USE | SKILL_INPUTS[Skill.Swing];
  }
  if (p.dashTicks || p.bindTicks || p.chargedTicks || !state.styleComboHits ||
      p.facing < 0 || state.bosses.some(b => b.engaged) || state.goal.x - p.x < toFP(320)) return null;
  for (const d of state.drones) {
    if (!d.alive) continue;
    const dx = d.x - p.x;
    const reach = d.staggerTicks ? 110 : 63;
    if (dx < 0 || dx > toFP(reach) || d.y - p.y > toFP(22) || p.y - d.y > toFP(60)) continue;
    if (state.scenario === 10 && (!d.staggerTicks || !d.launchTicks)) continue;
    if (targetSilk(state)) return INPUT_RIGHT | INPUT_USE | SKILL_INPUTS[Skill.Swing];
  }
  return null;
}

export function computeBotInput(state: SimState): number {
  // Brake over the gate even when a high swing has cleared its arch.
  if (
    state.simVersion >= 7 &&
    !state.bosses.length &&
    state.player.x > state.goal.x - toFP(74) &&
    state.player.y + state.player.h <= state.goal.y + state.goal.h + toFP(90)
  ) {
    const p = state.player;
    const delta = state.goal.x + (state.goal.w >> 1) - p.x - (p.w >> 1);
    if (p.grounded && p.y + p.h < state.goal.y + toFP(8)) {
      const support = state.platforms.find((pl) => pl.id === p.supportPlatformId);
      if (support?.kind === 'oneway' && p.prevJumpHeld === 0) {
        return (delta > 0 ? INPUT_RIGHT : delta < 0 ? INPUT_LEFT : 0) | INPUT_DOWN | INPUT_JUMP;
      }
    }
    return absInt(delta) < toFP(10) ? 0 : delta > 0 ? INPUT_RIGHT : INPUT_LEFT;
  }
  return silkComboInput(state) ?? computeRouteInput(state);
}

export function computeRouteInput(state: SimState): number {
  if (state.scenario === 10) {
    return computeComboTrialInput(state);
  }
  // Engage tactical Boss AI once inside the Boss Vault
  if (state.bosses.some(b => b.alive && b.engaged)) {
    return computeBossFightInput(state);
  }

  const p = state.player;
  const px = p.x;
  const py = p.y;
  const footY = py + p.h;
  const frontX = px + p.w;
  if (p.bindTicks > 0) return 0;

  const canFreshJump = p.prevJumpHeld === 0;
  const canFreshDash =
    p.prevDashHeld === 0 && p.dashCooldown === 0 && p.dashTicks === 0 && (p.grounded || p.airDashReady);
  const canFreshSlash =
    p.prevSlashHeld === 0 &&
    p.slashCooldown === 0 &&
    p.slashWindupTicks === 0 &&
    p.slashTicks === 0 &&
    p.bindTicks === 0;
  const routeSkill = needleSkill(state);
  const routeSkillMask = p.skill === routeSkill ? 0 : SKILL_INPUTS[routeSkill];
  const canFreshBind =
    p.prevBindHeld === 0 &&
    p.bindTicks === 0 &&
    p.dashTicks === 0 &&
    p.slashWindupTicks === 0 &&
    p.slashTicks === 0 &&
    p.silk >= BIND_COST &&
    p.hp < p.maxHp;

  // Bind safely if missing masks and resting on solid ground away from immediate threats
  if (
    canFreshBind &&
    p.grounded &&
    p.hp <= Math.max(2, p.maxHp - 2) &&
    hasGroundAhead(state, px + (p.w >> 1), footY, 20) &&
    !state.drones.some((d) => d.alive && absInt(d.x - px) < toFP(135)) &&
    !state.hazards.some((hz) => hz.kind !== 'spike' && absInt(hz.x - px) < toFP(120))
  ) {
    return INPUT_BIND;
  }

  // If boss was just defeated and we are in the arena, steer directly into the unlocked Goal Gate
  if (state.bosses.length && state.bosses.every(b => !b.alive) && px >= state.bosses[0].arenaMinX - toFP(24)) {
    return exitArena(state);
  }

  let mask = INPUT_RIGHT;

  // 1. Respect pulsing laser gates ahead: brake cleanly on safe ground when active/imminent
  for (let i = 0; i < state.hazards.length; i++) {
    const hz = state.hazards[i];
    if (hz.kind !== 'laser') continue;
    const dist = hz.x - frontX;
    const lookDist = p.grounded ? toFP(108) : toFP(58);
    if (dist > -toFP(6) && dist < lookDist && footY > hz.y && py < hz.y + hz.h) {
      const ticksToOn = hz.period - hz.phase;
      const crossTicks = clampInt(Math.trunc((dist + p.w + toFP(16)) / 1150), 2, 24);
      const blocked = hz.active || ticksToOn <= crossTicks + 4;
      if (blocked) {
        // Never brake straight into a spike directly below us while airborne
        const overSpike =
          !p.grounded &&
          state.hazards.some(
            (s) => s.kind === 'spike' && frontX > s.x - toFP(12) && px < s.x + s.w + toFP(12) && s.y >= py
          );
        if (!overSpike) {
          // If a live patrol drone is closing in while we wait for a laser, hop-stomp it!
          const droneClose = state.drones.some(
            (d) => d.alive && absInt(d.x - px) < toFP(52) && absInt(d.y + d.h - footY) < toFP(26)
          );
          if (droneClose && p.grounded && canFreshJump) {
            return INPUT_JUMP;
          }
          // If on a safe spot (not stepping left into a spike), stop or back up gently
          const spikeBehind = state.hazards.some(
            (s) => s.kind === 'spike' && px - (s.x + s.w) >= -toFP(8) && px - (s.x + s.w) < toFP(26) && absInt(s.y + s.h - footY) < toFP(24)
          );
          if (p.grounded && dist < toFP(44) && !spikeBehind) return INPUT_LEFT;
          if (p.vx > 200 && !spikeBehind) return INPUT_LEFT;
          if (p.grounded) return 0;
        }
      }
      // Thread crisply through the open laser gap if dash corridor is safe
      if (!hz.active && ticksToOn <= 28 && dist < toFP(52) && canFreshDash && isForwardDashSafe(state, px, py, p.w, p.h)) {
        return INPUT_RIGHT | INPUT_DASH;
      }
    }
  }

  // 2. Stylish physics crate launch when a crate sits between us and a live drone on same deck!
  if (p.grounded && canFreshDash) {
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (!c.active) continue;
      const dx = c.x - frontX;
      if (dx >= -toFP(2) && dx <= toFP(44) && absInt(c.y + c.h - footY) < toFP(16)) {
        const droneAhead = state.drones.some(
          (d) =>
            d.alive &&
            d.x > c.x &&
            d.x - c.x < toFP(290) &&
            absInt(d.y + d.h - footY) < toFP(20)
        );
        if (droneAhead && isForwardDashSafe(state, px, py, p.w, p.h)) {
          return INPUT_RIGHT | INPUT_DASH;
        }
        // Even if a spike is behind the crate (e.g. Overclock deck 1), crate-dash stops AT the crate!
        if (droneAhead && dx <= toFP(28)) {
          return INPUT_RIGHT | INPUT_DASH;
        }
      }
    }
  }

  // 3. Hop over stationary crates when no drone is left ahead of them
  if (p.grounded && canFreshJump) {
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (!c.active) continue;
      const dx = c.x - frontX;
      if (dx >= -toFP(2) && dx <= toFP(20) && absInt(c.y + c.h - footY) < toFP(18) && absInt(c.vx) < 200) {
        if (canSwingAcrossGap(state)) {
          return INPUT_RIGHT | INPUT_USE | SKILL_INPUTS[Skill.Swing];
        }
        return INPUT_RIGHT | INPUT_JUMP;
      }
    }
  }

  // 4. Navigate Sector 3 vertical wall-jump chimney (around x = 2500..2720)
  if (state.simVersion === 6 && state.scenario !== 8 && state.scenario !== 12 && px > toFP(2500) && px < toFP(2720) && py > toFP(200)) {
    if (p.onWall === 1 && canFreshJump) {
      return INPUT_LEFT | INPUT_JUMP;
    }
    if (p.onWall === -1 && canFreshJump) {
      return INPUT_RIGHT | INPUT_JUMP;
    }
    if (p.grounded && px > toFP(2558) && px < toFP(2690)) {
      return canFreshJump ? INPUT_RIGHT | INPUT_JUMP : INPUT_RIGHT;
    }
    if (!p.grounded && py < toFP(250) && p.vy < 0) {
      return INPUT_RIGHT | INPUT_JUMP;
    }
  }

  // 5. Jump over floor spikes or predicted oscillating saws ahead
  for (let i = 0; i < state.hazards.length; i++) {
    const hz = state.hazards[i];
    if (!hz.active || hz.kind === 'laser') continue;
    const dx = hz.x - frontX;
    if (hz.kind === 'spike' && dx > -toFP(4) && dx < toFP(32) && absInt(hz.y + hz.h - footY) < toFP(24)) {
      if (p.coyoteTicks > 0 && canFreshJump) {
        return INPUT_RIGHT | INPUT_JUMP;
      }
    }
    if (hz.kind === 'saw') {
      const predT = clampInt(Math.trunc(Math.max(0, dx) / 1200), 1, 14);
      const [sx, sy] = predictSawPos(hz, predT);
      const pdx = sx - frontX;
      if (pdx > -toFP(8) && pdx < toFP(64) && sy < footY + toFP(10) && sy + hz.h > py - toFP(10)) {
        if (hz.axis === 'y' && p.grounded && pdx > toFP(14) && sy < py + toFP(12)) {
          // Wait briefly on safe ledge while vertical saw sweeps across our jump arc
          return p.vx > 200 ? INPUT_LEFT : 0;
        }
        if (p.coyoteTicks > 0 && canFreshJump) {
          return INPUT_RIGHT | INPUT_JUMP;
        }
      }
    }
  }

  // 6. Needle-slash, stomp, or safely dash-strike live patrol drones ahead
  for (let i = 0; i < state.drones.length; i++) {
    const d = state.drones[i];
    if (!d.alive) continue;
    const dx = d.x - frontX;
    if (dx > -toFP(4) && dx < toFP(58) && absInt(d.y + d.h - footY) < toFP(26)) {
      if (canFreshSlash && dx < toFP(44)) {
        return INPUT_RIGHT | INPUT_USE | routeSkillMask;
      }
      if (canFreshDash && dx < toFP(44) && isForwardDashSafe(state, px, py, p.w, p.h)) {
        return INPUT_RIGHT | INPUT_DASH;
      }
      if (p.coyoteTicks > 0 && canFreshJump) {
        return INPUT_RIGHT | INPUT_JUMP;
      }
    }
  }

  // 7. Wall-jump / multi-floor ascent & descent shaft navigation
  const blockingWall = findBlockingWallAhead(state, frontX, py, footY, 195);
  if (blockingWall) {
    // A. Is this a climb-DOWN bulkhead (open vertical passage underneath the wall leading to lower floor)?
    const isOverheadBulkhead =
      blockingWall.y <= toFP(0) &&
      blockingWall.y + blockingWall.h < toFP(state.levelH - 120);
    if (isOverheadBulkhead) {
      if (p.grounded) {
        const supportPl = state.platforms.find((pl) => pl.id === p.supportPlatformId);
        // Drop right through oneway hatch when approaching overhead bulkhead
        if (supportPl?.kind === 'oneway' && blockingWall.x - frontX < toFP(130) && canFreshJump) {
          return INPUT_RIGHT | INPUT_DOWN | INPUT_JUMP;
        }
      }
      // Step right down the shaft without jumping or wall-kicking up into the bulkhead!
      return frontX >= blockingWall.x - toFP(18) ? INPUT_LEFT : INPUT_RIGHT;
    }

    // B. Climb-UP shaft! Check for a spring pad on the same deck before the wall
    const climbSpring = state.springs.find(
      (sp) =>
        sp.x + sp.w >= px - toFP(16) &&
        sp.x <= blockingWall.x &&
        absInt(sp.y + sp.h - footY) < toFP(22)
    );
    if (climbSpring) {
      const spCx = climbSpring.x + (climbSpring.w >> 1);
      const pCx = px + (p.w >> 1);
      if (p.grounded && pCx < spCx - toFP(4)) return INPUT_RIGHT;
      if (p.grounded && pCx > spCx + toFP(4)) return INPUT_LEFT;
    }

    // C. Climb-UP shelf / platform above!
    const upperStep = findUpperClimbStep(state, px, frontX, footY, 126);
    if (upperStep && upperStep.x <= blockingWall.x + toFP(10)) {
      if (p.grounded && canFreshJump) {
        if (frontX >= upperStep.x - toFP(8) && px <= upperStep.x + upperStep.w + toFP(4)) {
          const aim = px + (p.w >> 1) < upperStep.x + (upperStep.w >> 1) ? INPUT_RIGHT : 0;
          return aim | INPUT_JUMP;
        }
      }
      // Steer back onto elevated landing if we jumped past/into the wall
      if (!p.grounded && p.onWall === 1 && canFreshJump) {
        return INPUT_LEFT | INPUT_JUMP;
      }
    }
  }

  // If grounded on an isolated recovery oneway shelf that holds a spring pad, walk onto the spring!
  if (p.grounded && !hasGroundAhead(state, frontX + toFP(24), footY, 48)) {
    const supportPl = state.platforms.find((pl) => pl.id === p.supportPlatformId);
    const recoverySpring = supportPl?.kind === 'oneway'
      ? state.springs.find(
          (sp) =>
            absInt(sp.y + sp.h - footY) < toFP(12) &&
            sp.x + sp.w >= supportPl.x &&
            sp.x <= supportPl.x + supportPl.w
        )
      : undefined;
    const higherTarget = findUpperClimbStep(state, px, frontX + toFP(95), footY, 130);
    if (recoverySpring && (higherTarget || blockingWall)) {
      const spCx = recoverySpring.x + (recoverySpring.w >> 1);
      const pCx = px + (p.w >> 1);
      if (pCx < spCx - toFP(4)) return INPUT_RIGHT;
      if (pCx > spCx + toFP(4)) return INPUT_LEFT;
    }
  }

  // Also check if currently standing on an ascent shaft's upper shelf with the next floor's ledge above-right
  if (p.grounded) {
    const nextFloorStep = findUpperClimbStep(state, px, frontX, footY, 126);
    if (
      nextFloorStep &&
      nextFloorStep.kind === 'solid' &&
      nextFloorStep.x >= frontX - toFP(22) &&
      nextFloorStep.x <= frontX + toFP(96) &&
      canFreshJump
    ) {
      return INPUT_RIGHT | INPUT_JUMP;
    }
  }

  if (!p.grounded && p.onWall === 1 && canFreshJump && frontX < toFP(state.levelW - 44)) {
    return INPUT_RIGHT | INPUT_JUMP;
  }

  // 8. Grounded edge / moving-carriage timing & airborne trajectory control
  if (p.grounded) {
    const nearEdge = !hasGroundAhead(state, frontX + toFP(6), footY, 36);
    if (nearEdge) {
      // Check if an upcoming laser right across the gap is currently active
      for (let i = 0; i < state.hazards.length; i++) {
        const hz = state.hazards[i];
        if (hz.kind === 'laser') {
          const dist = hz.x - frontX;
          if (dist > 0 && dist < toFP(120) && (hz.active || isLaserActiveAt(hz, 12))) {
            return p.vx > 180 ? INPUT_LEFT : 0;
          }
        }
      }

      // Check if this edge leads safely down into a floor descent shaft (solid floor 70..235px below)
      const safeDropBelow =
        !hasGroundAhead(state, frontX + toFP(38), footY, 55) &&
        hasGroundAhead(state, frontX + toFP(44), footY, 240) &&
        blockingWall !== null &&
        blockingWall.y <= toFP(0);
      if (safeDropBelow) {
        return INPUT_RIGHT;
      }

      // Check if a horizontal moving carriage right ahead is at its far swing; wait briefly for it to come closer
      const standingOnCrumble = state.platforms.some(
        (pl) => pl.id === p.supportPlatformId && pl.kind === 'crumble'
      );
      if (!standingOnCrumble) {
        for (let i = 0; i < state.platforms.length; i++) {
          const pl = state.platforms[i];
          if (pl.kind !== 'moving') continue;
          if (pl.axis === 'x') {
            const gap = pl.x - frontX;
            if (gap > toFP(125) && gap < toFP(220) && pl.baseX - frontX < toFP(140)) {
              return p.vx > 160 ? INPUT_LEFT : 0;
            }
          } else {
            const gap = pl.x - frontX;
            if (gap > -toFP(12) && gap < toFP(75) && (pl.y > footY + toFP(28) || pl.y < footY - toFP(105))) {
              return p.vx > 160 ? INPUT_LEFT : 0;
            }
          }
        }
      }

      // Carry an opening combo over a gap when the last target fell
      // before the bot could follow it into the air.
      const crumbling = state.platforms.some(pl => pl.kind === 'crumble' &&
        pl.x >= frontX && pl.x - frontX < toFP(135));
      if (canSwingAcrossGap(state) || (crumbling && !!targetSilk(state))) {
        return INPUT_RIGHT | INPUT_USE | SKILL_INPUTS[Skill.Swing];
      }

      // Stylish intentional coyote saves on selected clear gaps (never on narrow spiked lips)
      const useCoyoteStyle = state.simVersion === 6 && (
        (state.scenario === 0 &&
          ((px > toFP(400) && px < toFP(445)) ||
            (px > toFP(2140) && px < toFP(2190)) ||
            (px > toFP(3210) && px < toFP(3265)))) ||
        (state.scenario === 8 && px > toFP(370) && px < toFP(412)));
      if (!useCoyoteStyle && canFreshJump) {
        mask |= INPUT_JUMP;
      }
    }
  } else {
    // True coyote-time save right after leaving a ledge (unless descending a floor shaft)
    const descendingShaft =
      blockingWall !== null &&
      blockingWall.y <= toFP(0) &&
      hasGroundAhead(state, px + (p.w >> 1), footY, 240);
    if (!descendingShaft && p.coyoteTicks > 0 && p.coyoteTicks <= 4 && canFreshJump) {
      mask |= INPUT_JUMP;
    }

    // Hold jump while ascending for full crisp jump arc
    if (p.vy < -220) {
      mask |= INPUT_JUMP;
    }

    // Silksong Needle Pogo off spikes/saws directly below, or steer around hazard trajectories!
    if (p.vy >= 0 && p.dashTicks === 0) {
      if (canFreshSlash) {
        for (let i = 0; i < state.hazards.length; i++) {
          const hz = state.hazards[i];
          if (!hz.active || hz.kind === 'laser') continue;
          if (
            frontX + toFP(14) > hz.x &&
            px - toFP(8) < hz.x + hz.w &&
            hz.y >= footY - toFP(6) &&
            hz.y <= footY + toFP(32)
          ) {
            return INPUT_RIGHT | INPUT_DOWN | INPUT_USE | routeSkillMask;
          }
        }
      }
      const traj = checkAirborneHazardTrajectory(state, canFreshDash);
      if (traj === 'brake') {
        // Only air-brake if there's solid ground below or behind us so we don't steer into a pit
        if (hasGroundAhead(state, px - toFP(16), footY, 150) || hasGroundAhead(state, px + toFP(4), footY, 150)) {
          return INPUT_LEFT;
        }
      } else if (traj === 'dash_over' && canFreshDash && isForwardDashSafe(state, px, py - toFP(24), p.w, p.h)) {
        return INPUT_RIGHT | INPUT_UP | INPUT_DASH;
      }
    }

    // Deep pit recovery: aim onto nearby low spring pad when sinking into a gap below decks
    if (p.vy > 320 && !hasGroundAhead(state, px + (p.w >> 1), footY, 120) && !canFreshDash) {
      for (let i = 0; i < state.springs.length; i++) {
        const sp = state.springs[i];
        if (sp.y < footY - toFP(16) || sp.y > footY + toFP(135)) continue;
        const spCx = sp.x + (sp.w >> 1);
        const pCx = px + (p.w >> 1);
        const sdx = spCx - pCx;
        if (absInt(sdx) < toFP(110) && footY <= sp.y + toFP(16)) {
          if (absInt(sdx) < toFP(10)) return 0;
          return sdx > 0 ? INPUT_RIGHT : INPUT_LEFT;
        }
      }
    }

    // Clutch mid-air diagonal/forward dash recovery when falling across a gap!
    if (
      canFreshDash &&
      p.vy > 680 &&
      !hasGroundAhead(state, px + (p.w >> 1), footY, 130) &&
      isForwardDashSafe(state, px, py - toFP(18), p.w, p.h)
    ) {
      if (py > toFP(state.levelH - 185)) {
        return INPUT_RIGHT | INPUT_UP | INPUT_DASH;
      }
      if (p.airTicks > 18 && !hasGroundAhead(state, px + (p.w >> 1), footY, 210)) {
        return INPUT_RIGHT | INPUT_DASH;
      }
    }
  }

  return mask;
}
