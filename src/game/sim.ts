import {
  ANGLE_MASK,
  DIAG_INV,
  FNV_OFFSET,
  FP,
  aabbGapDist,
  aabbOverlap,
  absInt,
  approachInt,
  clampInt,
  fromFP,
  hashMixInt,
  mulFP,
  signInt,
  sinFP,
  toFP,
} from './fixed';
import {
  AIR_ACCEL_FP,
  AIR_FRICTION_FP,
  AIR_TURN_ACCEL_FP,
  APEX_VY_THRESHOLD_FP,
  BIND_CHANNEL_TICKS,
  BIND_COST,
  BossState,
  COMBO_MAX_TIMER,
  CORNER_CORRECT_FP,
  COYOTE_TICKS,
  CRATE_DASH_IMPULSE_FP,
  CRATE_FRICTION_FP,
  CRATE_GRAVITY_FP,
  CRATE_KO_SPEED_FP,
  CRATE_PUSH_MAX_FP,
  CRATE_SIZE_FP,
  CRUMBLE_DELAY_TICKS,
  CRUMBLE_RESPAWN_TICKS,
  ClutchKind,
  ClutchMoment,
  Crate,
  DASH_ACTIVE_TICKS,
  DASH_BUFFER_TICKS,
  DASH_COOLDOWN_TICKS,
  DASH_END_SPEED_FP,
  DASH_SPEED_FP,
  EDGE_LAND_GRIP_FP,
  GRAVITY_APEX_FP,
  GRAVITY_FALL_FP,
  GRAVITY_RISE_FP,
  GROUND_ACCEL_FP,
  GROUND_FRICTION_FP,
  GROUND_TURN_ACCEL_FP,
  INPUT_BIND,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_JUMP,
  INPUT_LEFT,
  INPUT_MASK_ALL,
  INPUT_RIGHT,
  INPUT_SLASH,
  INPUT_UP,
  INVULN_AFTER_HIT_TICKS,
  JUMP_BUFFER_TICKS,
  JUMP_CUT_DEN,
  JUMP_CUT_NUM,
  JUMP_VEL_FP,
  MAX_FALL_SPEED_FP,
  NEAR_MISS_GAP_FP,
  PIT_KILL_Y_FP,
  POGO_BOUNCE_VY_FP,
  Platform,
  PlayerState,
  RUN_MAX_SPEED_FP,
  SIM_VERSION,
  SLASH_ACTIVE_TICKS,
  SLASH_BUFFER_TICKS,
  SLASH_COOLDOWN_TICKS,
  STOMP_BOUNCE_VY_FP,
  SimEvent,
  SimState,
  SlashDir,
  WALL_COYOTE_TICKS,
  WALL_JUMP_LOCK_TICKS,
  WALL_JUMP_VX_FP,
  WALL_JUMP_VY_FP,
  WALL_SLIDE_SPEED_FP,
} from './types';

export { createInitialState } from './level';

export function heatToMultiplier(heat: number): number {
  if (heat >= 24) return 10;
  if (heat >= 17) return 8;
  if (heat >= 12) return 6;
  if (heat >= 8) return 4;
  if (heat >= 4) return 3;
  if (heat >= 2) return 2;
  return 1;
}

function bumpCombo(state: SimState, heat: number): void {
  state.comboHeat += heat;
  state.multiplier = heatToMultiplier(state.comboHeat);
  if (state.multiplier > state.maxCombo) state.maxCombo = state.multiplier;
  state.comboTimer = COMBO_MAX_TIMER;
}

function awardScore(state: SimState, base: number): number {
  const pts = base * state.multiplier;
  state.score += pts;
  return pts;
}

function recordClutch(
  state: SimState,
  kind: ClutchKind,
  label: string,
  metric: string,
  basePoints: number,
  intensity: 1 | 2 | 3,
  events: SimEvent[],
  collectEvents: boolean,
  refXFP?: number,
  refYFP?: number,
  bypassCooldown = false
): ClutchMoment | null {
  const p = state.player;
  if (!bypassCooldown && p.clutchCooldown > 0) return null;

  // Prevent duplicate identical clutch tags within 26 ticks
  if (state.clutches.length > 0) {
    const last = state.clutches[state.clutches.length - 1];
    if (last.kind === kind && state.tick - last.tick < 28 && !bypassCooldown) {
      return null;
    }
  }

  bumpCombo(state, intensity);
  const points = awardScore(state, basePoints);
  p.silk = Math.min(p.maxSilk, p.silk + 1);
  state.clutchCount += 1;
  state.clutchScore += points;
  if (!bypassCooldown) {
    p.clutchCooldown = 14;
  }

  const moment: ClutchMoment = {
    id: state.nextClutchId++,
    tick: state.tick,
    startTick: Math.max(0, state.tick - 44),
    endTick: state.tick + 32,
    kind,
    label,
    metric,
    points,
    x: Math.round(fromFP(p.x + (p.w >> 1)) * 10) / 10,
    y: Math.round(fromFP(p.y + (p.h >> 1)) * 10) / 10,
    vx: Math.round(fromFP(p.vx) * 100) / 100,
    vy: Math.round(fromFP(p.vy) * 100) / 100,
    hp: p.hp,
    intensity,
    refX: refXFP !== undefined ? Math.round(fromFP(refXFP) * 10) / 10 : undefined,
    refY: refYFP !== undefined ? Math.round(fromFP(refYFP) * 10) / 10 : undefined,
  };

  state.clutches.push(moment);
  if (collectEvents) {
    events.push({ type: 'clutch', moment });
  }
  return moment;
}

function isPlatformSolid(plat: Platform): boolean {
  if (plat.kind === 'crumble' && plat.crumbleState === 2) return false;
  return plat.kind !== 'oneway';
}

function isPlatformStandable(plat: Platform): boolean {
  return !(plat.kind === 'crumble' && plat.crumbleState === 2);
}

function triggerCrumble(
  plat: Platform,
  events: SimEvent[],
  collectEvents: boolean
): void {
  if (plat.kind === 'crumble' && plat.crumbleState === 0) {
    plat.crumbleState = 1;
    plat.crumbleTimer = CRUMBLE_DELAY_TICKS;
    if (collectEvents) {
      events.push({
        type: 'crumble_start',
        x: fromFP(plat.x),
        y: fromFP(plat.y),
        w: fromFP(plat.w),
      });
    }
  }
}

function hasFloorDirectlyUnder(
  state: SimState,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  const probeY = y + h;
  const probeH = toFP(64);
  for (let i = 0; i < state.platforms.length; i++) {
    const pl = state.platforms[i];
    if (!isPlatformStandable(pl)) continue;
    if (aabbOverlap(x + toFP(4), probeY, w - toFP(8), probeH, pl.x, pl.y, pl.w, pl.h)) {
      return true;
    }
  }
  return false;
}

function checkSolidOverlap(
  state: SimState,
  x: number,
  y: number,
  w: number,
  h: number,
  ignoreCrateId = -1
): boolean {
  for (let i = 0; i < state.platforms.length; i++) {
    const pl = state.platforms[i];
    if (!isPlatformSolid(pl)) continue;
    if (aabbOverlap(x, y, w, h, pl.x, pl.y, pl.w, pl.h)) return true;
  }
  for (let i = 0; i < state.crates.length; i++) {
    const c = state.crates[i];
    if (!c.active || c.id === ignoreCrateId) continue;
    if (aabbOverlap(x, y, w, h, c.x, c.y, c.w, c.h)) return true;
  }
  return false;
}

function moveCrateAxisX(
  state: SimState,
  crate: Crate,
  amount: number,
  events: SimEvent[],
  collectEvents: boolean
): boolean {
  if (amount === 0) return false;
  let remaining = amount;
  const maxStep = toFP(5);
  let hit = false;
  const worldMaxX = toFP(state.levelW) - crate.w;

  while (remaining !== 0) {
    const step = clampInt(remaining, -maxStep, maxStep);
    const nextX = crate.x + step;

    if (nextX < 0) {
      crate.x = 0;
      hit = true;
      break;
    }
    if (nextX > worldMaxX) {
      crate.x = worldMaxX;
      hit = true;
      break;
    }

    let blocked = false;
    for (let i = 0; i < state.platforms.length; i++) {
      const pl = state.platforms[i];
      if (!isPlatformSolid(pl)) continue;
      if (aabbOverlap(nextX, crate.y, crate.w, crate.h, pl.x, pl.y, pl.w, pl.h)) {
        crate.x = step > 0 ? pl.x - crate.w : pl.x + pl.w;
        blocked = true;
        break;
      }
    }
    if (blocked) {
      hit = true;
      break;
    }

    // Crate-to-crate deterministic momentum transfer (Newton's cradle!)
    for (let i = 0; i < state.crates.length; i++) {
      const other = state.crates[i];
      if (!other.active || other.id === crate.id) continue;
      if (aabbOverlap(nextX, crate.y, crate.w, crate.h, other.x, other.y, other.w, other.h)) {
        crate.x = step > 0 ? other.x - crate.w : other.x + other.w;
        const impact = absInt(crate.vx - other.vx);
        if (impact > 180) {
          // Elastic-like deterministic exchange keeping total momentum crisp and predictable
          const transferred = Math.trunc((crate.vx * 88) / 100);
          other.vx += transferred;
          crate.vx = Math.trunc((crate.vx * 18) / 100);
          other.hitFlash = 8;
          crate.hitFlash = 6;
          if (collectEvents) {
            events.push({
              type: 'crate_hit',
              x: fromFP((crate.x + other.x + crate.w) >> 1),
              y: fromFP(crate.y + (crate.h >> 1)),
              speed: fromFP(impact),
            });
          }
        } else {
          other.vx = crate.vx;
        }
        blocked = true;
        break;
      }
    }
    if (blocked) {
      hit = true;
      break;
    }

    crate.x = nextX;
    remaining -= step;
  }
  return hit;
}

function moveCrateAxisY(state: SimState, crate: Crate, amount: number): boolean {
  if (amount === 0) return false;
  let remaining = amount;
  const maxStep = toFP(5);
  let landed = false;

  while (remaining !== 0) {
    const step = clampInt(remaining, -maxStep, maxStep);
    const prevBottom = crate.y + crate.h;
    const nextY = crate.y + step;
    let blocked = false;

    for (let i = 0; i < state.platforms.length; i++) {
      const pl = state.platforms[i];
      if (!isPlatformStandable(pl)) continue;
      if (pl.kind === 'oneway') {
        if (step <= 0 || prevBottom > pl.y + toFP(2)) continue;
      }
      if (aabbOverlap(crate.x, nextY, crate.w, crate.h, pl.x, pl.y, pl.w, pl.h)) {
        if (step > 0) {
          crate.y = pl.y - crate.h;
          crate.grounded = true;
          crate.supportPlatformId = pl.id;
          landed = true;
        } else {
          crate.y = pl.y + pl.h;
        }
        blocked = true;
        break;
      }
    }

    if (!blocked) {
      for (let i = 0; i < state.crates.length; i++) {
        const other = state.crates[i];
        if (!other.active || other.id === crate.id) continue;
        if (aabbOverlap(crate.x, nextY, crate.w, crate.h, other.x, other.y, other.w, other.h)) {
          if (step > 0) {
            crate.y = other.y - crate.h;
            crate.grounded = true;
            crate.supportPlatformId = -other.id;
            landed = true;
          } else {
            crate.y = other.y + other.h;
          }
          blocked = true;
          break;
        }
      }
    }

    if (blocked) break;
    crate.y = nextY;
    remaining -= step;
  }
  return landed;
}

function grantSilk(p: PlayerState, amount: number): void {
  p.silk = Math.min(p.maxSilk, p.silk + amount);
}

function getNeedleSlashBox(p: PlayerState): [number, number, number, number] {
  if (p.slashDir === 1) {
    return [p.x - toFP(6), p.y - toFP(38), p.w + toFP(12), toFP(40)];
  }
  if (p.slashDir === 2) {
    // Diagonal downward Silksong pogo sweep
    const x = p.facing > 0 ? p.x + toFP(2) : p.x + p.w - toFP(42);
    return [x, p.y + toFP(10), toFP(40), toFP(38)];
  }
  // Forward needle crescent
  const x = p.facing > 0 ? p.x + p.w - toFP(4) : p.x - toFP(38);
  return [x, p.y - toFP(2), toFP(42), p.h + toFP(4)];
}

function damagePlayer(
  state: SimState,
  pit: boolean,
  events: SimEvent[],
  collectEvents: boolean
): void {
  const p = state.player;
  if (!pit && p.invulnTicks > 0) return;

  p.hp -= 1;
  p.bindTicks = 0;
  state.hitsTaken += 1;
  state.comboHeat = Math.trunc(state.comboHeat / 2);
  state.multiplier = heatToMultiplier(state.comboHeat);
  state.comboTimer = state.comboHeat > 0 ? 150 : 0;
  state.hitstopTicks = 9;
  p.pendingDashSave = false;

  // If a NEAR_MISS was logged <= 6 ticks before actually taking this hit, drop it from the clutch reel
  if (state.clutches.length > 0) {
    const prev = state.clutches[state.clutches.length - 1];
    if (prev.kind === 'NEAR_MISS' && state.tick - prev.tick <= 6) {
      state.clutches.pop();
      state.clutchCount = Math.max(0, state.clutchCount - 1);
    }
  }

  const hitX = fromFP(p.x + (p.w >> 1));
  const hitY = fromFP(Math.min(p.y + (p.h >> 1), toFP(528)));

  if (collectEvents) {
    events.push({ type: 'player_hit', x: hitX, y: hitY, hpLeft: p.hp, pit });
  }

  if (p.hp <= 0) {
    p.hp = 0;
    state.gameOver = 1;
    if (collectEvents) {
      events.push({ type: 'game_over', x: hitX, y: hitY, score: state.score });
    }
    return;
  }

  p.invulnTicks = INVULN_AFTER_HIT_TICKS;
  p.dashTicks = 0;
  p.dashCooldown = 0;
  p.airDashReady = true;

  if (pit) {
    // Crisp deterministic checkpoint respawn with zero lost momentum flow
    p.x = p.spawnX;
    p.y = p.spawnY;
    p.vx = 0;
    p.vy = 0;
    p.grounded = false;
    p.coyoteTicks = 0;
    p.airTicks = 0;
    p.peakFallVy = 0;
    p.maxAirY = p.y;
    p.supportPlatformId = 0;
    if (collectEvents) {
      events.push({
        type: 'respawn',
        x: fromFP(p.x + (p.w >> 1)),
        y: fromFP(p.y + (p.h >> 1)),
      });
    }
  } else {
    // Tactile upward-back knockback away from hazard
    p.vy = -1950;
    p.vx = -p.facing * 980;
    p.grounded = false;
    p.coyoteTicks = 0;
    p.supportPlatformId = 0;
  }

  if (p.hp === 1) {
    recordClutch(
      state,
      'LAST_HP',
      'FINAL PLATE',
      '1 HP left',
      100,
      2,
      events,
      collectEvents,
      undefined,
      undefined,
      true
    );
  }
}

function bossActionCode(action: BossState['action']): number {
  switch (action) {
    case 'idle': return 0;
    case 'stalk': return 1;
    case 'charge_windup': return 2;
    case 'charge': return 3;
    case 'stunned': return 4;
    case 'leap_windup': return 5;
    case 'leap': return 6;
    case 'volley': return 7;
  }
}

function spawnBossShockwaves(
  state: SimState,
  boss: BossState,
  speedSubpx: number
): void {
  const w = toFP(24);
  const h = toFP(18);
  const y = boss.floorY - h;
  const cx = boss.x + (boss.w >> 1);
  for (const dir of [-1, 1]) {
    state.bossProjectiles.push({
      id: boss.nextProjId++,
      kind: 'shockwave',
      x: dir < 0 ? cx - w - toFP(12) : cx + toFP(12),
      y,
      w,
      h,
      vx: dir * speedSubpx,
      vy: 0,
      lifeTicks: 150,
      active: true,
      nearMissCd: 0,
    });
  }
}

function damageBoss(
  state: SimState,
  boss: BossState,
  dmg: number,
  method: 'stomp' | 'dash' | 'crate' | 'needle',
  events: SimEvent[],
  collectEvents: boolean,
  wasChargeParry = false
): void {
  if (!boss.alive || boss.invulnTicks > 0) return;
  const prevPhase = boss.phase;
  boss.hp = Math.max(0, boss.hp - dmg);
  boss.invulnTicks = method === 'needle' ? 28 : 42;
  boss.hitFlashTicks = 14;
  bumpCombo(state, dmg >= 2 ? 3 : 2);
  const basePts = method === 'crate' ? 420 : wasChargeParry ? 380 : dmg >= 2 ? 340 : 240;
  const pts = awardScore(state, basePts);
  const bx = fromFP(boss.x + (boss.w >> 1));
  const by = fromFP(boss.y + (boss.h >> 1));

  if (boss.hp <= 0) {
    boss.alive = false;
    boss.vx = 0;
    boss.vy = 0;
    state.kills += 1;
    if (method === 'crate') state.crateKills += 1;
    state.hitstopTicks = Math.max(state.hitstopTicks, 12);
    for (let i = 0; i < state.bossProjectiles.length; i++) {
      state.bossProjectiles[i].active = false;
    }
    const koBonus = awardScore(state, 900);
    if (collectEvents) {
      events.push({ type: 'boss_defeat', x: bx, y: by, points: pts + koBonus });
    }
    recordClutch(
      state,
      'BOSS_SLAY',
      'TITAN SLAIN',
      method.toUpperCase(),
      500,
      3,
      events,
      collectEvents,
      boss.x + (boss.w >> 1),
      boss.y + (boss.h >> 1),
      true
    );
    return;
  }

  state.hitstopTicks = Math.max(state.hitstopTicks, dmg >= 2 ? 6 : 4);
  if (method === 'crate') state.crateKills += 1;

  if (collectEvents) {
    events.push({ type: 'boss_hit', x: bx, y: by, dmg, hpLeft: boss.hp, method, points: pts });
  }

  if (method === 'crate' || wasChargeParry || dmg >= 2) {
    recordClutch(
      state,
      'BOSS_HIT',
      method === 'crate' ? 'BOSS CRUSH' : wasChargeParry ? 'BOSS PARRY' : 'CORE STOMP',
      `-${dmg} HP · ${boss.hp}/${boss.maxHp}`,
      method === 'crate' ? 260 : 210,
      method === 'crate' || wasChargeParry ? 3 : 2,
      events,
      collectEvents,
      boss.x + (boss.w >> 1),
      boss.y + toFP(16),
      true
    );
  }

  // Deterministic phase escalation (Phase 1: 8-6, Phase 2: 5-3, Phase 3: 2-1)
  const nextPhase: 1 | 2 | 3 = boss.hp <= 2 ? 3 : boss.hp <= 5 ? 2 : 1;
  if (nextPhase > prevPhase) {
    boss.phase = nextPhase;
    state.hitstopTicks = Math.max(state.hitstopTicks, 7);
    if (collectEvents) {
      events.push({ type: 'boss_phase', x: bx, y: by, phase: nextPhase as 2 | 3 });
    }
  }
}

function updateBoss(
  state: SimState,
  events: SimEvent[],
  collectEvents: boolean
): void {
  const boss = state.boss;
  if (!boss) return;

  // Update boss projectiles even during brief transitions
  for (let i = state.bossProjectiles.length - 1; i >= 0; i--) {
    const pr = state.bossProjectiles[i];
    if (!pr.active) {
      state.bossProjectiles.splice(i, 1);
      continue;
    }
    if (pr.nearMissCd > 0) pr.nearMissCd -= 1;
    pr.lifeTicks -= 1;
    pr.x += pr.vx;
    pr.y += pr.vy;
    if (
      pr.lifeTicks <= 0 ||
      pr.x + pr.w < boss.arenaMinX - toFP(26) ||
      pr.x > boss.arenaMaxX + toFP(90)
    ) {
      pr.active = false;
      state.bossProjectiles.splice(i, 1);
    }
  }

  if (!boss.alive) return;

  const p = state.player;
  if (boss.invulnTicks > 0) boss.invulnTicks -= 1;
  if (boss.hitFlashTicks > 0) boss.hitFlashTicks -= 1;
  if (boss.nearMissCd > 0) boss.nearMissCd -= 1;

  // Engage once the player enters the Colossus Vault
  if (!boss.engaged) {
    boss.gearAngle = (boss.gearAngle + 4) & ANGLE_MASK;
    if (p.x >= toFP(1858)) {
      boss.engaged = true;
      boss.action = 'stalk';
      boss.actionTimer = 46;
      state.sector = 4;
    }
    return;
  }

  // Deterministic overhead gantry crate respawn when arena runs out of crates
  let arenaCrates = 0;
  for (let i = 0; i < state.crates.length; i++) {
    const c = state.crates[i];
    if (c.active && c.x >= toFP(1860)) arenaCrates += 1;
  }
  if (arenaCrates < 2) {
    if (boss.crateRespawnTimer <= 0) {
      boss.crateRespawnTimer = 150;
    } else {
      boss.crateRespawnTimer -= 1;
      if (boss.crateRespawnTimer === 0) {
        const bossCx = boss.x + (boss.w >> 1);
        const slotA = toFP(2136);
        const slotB = toFP(2408);
        const dropX = absInt(bossCx - slotA) >= absInt(bossCx - slotB) ? slotA : slotB;
        // Reuse an inactive crate slot so entity counts stay strictly bounded
        const inactive = state.crates.find((c) => !c.active && c.x >= toFP(1800)) ??
          state.crates.find((c) => !c.active);
        if (inactive) {
          inactive.active = true;
          inactive.x = dropX;
          inactive.y = toFP(280);
          inactive.vx = 0;
          inactive.vy = 0;
          inactive.grounded = false;
          inactive.supportPlatformId = 0;
          inactive.hitFlash = 8;
        } else {
          state.crates.push({
            id: 800 + state.crates.length,
            x: dropX,
            y: toFP(280),
            w: CRATE_SIZE_FP,
            h: CRATE_SIZE_FP,
            vx: 0,
            vy: 0,
            grounded: false,
            supportPlatformId: 0,
            hitFlash: 8,
            active: true,
          });
        }
      }
    }
  } else {
    boss.crateRespawnTimer = 0;
  }

  const pCx = p.x + (p.w >> 1);
  const bCx = boss.x + (boss.w >> 1);
  const toPlayerDir = pCx >= bCx ? 1 : -1;
  const gearSpeed =
    boss.action === 'stunned'
      ? 2
      : boss.action === 'charge'
        ? 44
        : boss.action === 'charge_windup' || boss.action === 'leap_windup'
          ? 28
          : 10 + boss.phase * 4;
  boss.gearAngle = (boss.gearAngle + gearSpeed) & ANGLE_MASK;

  boss.actionTimer -= 1;

  if (boss.action === 'stalk') {
    boss.facing = toPlayerDir;
    const walkSpd = 270 + boss.phase * 65;
    boss.vx = approachInt(boss.vx, toPlayerDir * walkSpd, 64);
    if (boss.actionTimer <= 0) {
      const cycle = boss.phase === 1 ? 2 : 3;
      const pick = boss.attackIndex % cycle;
      boss.attackIndex += 1;
      boss.vx = 0;
      boss.facing = toPlayerDir;
      if (pick === 0) {
        boss.action = 'charge_windup';
        boss.actionTimer = 40 - boss.phase * 5;
      } else if (pick === 1) {
        boss.action = 'leap_windup';
        boss.actionTimer = 34 - boss.phase * 4;
        boss.targetX = clampInt(
          pCx - (boss.w >> 1),
          boss.arenaMinX + toFP(48),
          boss.arenaMaxX - boss.w - toFP(48)
        );
      } else {
        boss.action = 'volley';
        boss.shotsRemaining = boss.phase >= 3 ? 3 : 2;
        boss.actionTimer = 26;
      }
    }
  } else if (boss.action === 'charge_windup') {
    boss.vx = 0;
    if (boss.actionTimer > 16) boss.facing = toPlayerDir;
    if (boss.actionTimer <= 0) {
      boss.action = 'charge';
      boss.actionTimer = 86;
      boss.vx = boss.facing * (1320 + boss.phase * 210);
      if (collectEvents) {
        events.push({
          type: 'boss_charge',
          x: fromFP(bCx),
          y: fromFP(boss.y + (boss.h >> 1)),
          dir: boss.facing,
        });
      }
    }
  } else if (boss.action === 'charge') {
    const hitLeft = boss.x + boss.vx <= boss.arenaMinX;
    const hitRight = boss.x + boss.w + boss.vx >= boss.arenaMaxX;
    if (hitLeft || hitRight || boss.actionTimer <= 0) {
      if (hitLeft) boss.x = boss.arenaMinX;
      if (hitRight) boss.x = boss.arenaMaxX - boss.w;
      boss.vx = 0;
      boss.action = 'stunned';
      boss.actionTimer = 84 - boss.phase * 10;
      if (hitLeft || hitRight) {
        state.hitstopTicks = Math.max(state.hitstopTicks, 3);
        if (collectEvents) {
          events.push({
            type: 'boss_slam',
            x: fromFP(hitLeft ? boss.x : boss.x + boss.w),
            y: fromFP(boss.y + boss.h),
            phase: boss.phase,
          });
        }
      }
    }
  } else if (boss.action === 'leap_windup') {
    boss.vx = 0;
    boss.facing = toPlayerDir;
    if (boss.actionTimer <= 0) {
      boss.action = 'leap';
      boss.actionTimer = 110;
      boss.grounded = false;
      boss.vy = -2860;
      const dx = boss.targetX - boss.x;
      boss.vx = clampInt(Math.trunc(dx / 42), -1220, 1220);
    }
  } else if (boss.action === 'leap') {
    // Handled in vertical landing check below
  } else if (boss.action === 'volley') {
    boss.vx = 0;
    boss.facing = toPlayerDir;
    if (boss.actionTimer <= 0) {
      if (boss.shotsRemaining > 0) {
        const isHigh = boss.shotsRemaining === 2 && boss.phase >= 3;
        const boltW = toFP(20);
        const boltH = toFP(12);
        const boltX = boss.facing > 0 ? boss.x + boss.w : boss.x - boltW;
        const boltY = boss.y + boss.h - (isHigh ? toFP(52) : toFP(24));
        state.bossProjectiles.push({
          id: boss.nextProjId++,
          kind: 'bolt',
          x: boltX,
          y: boltY,
          w: boltW,
          h: boltH,
          vx: boss.facing * (960 + boss.phase * 120),
          vy: 0,
          lifeTicks: 165,
          active: true,
          nearMissCd: 0,
        });
        if (collectEvents) {
          events.push({
            type: 'boss_fire',
            x: fromFP(boltX + (boltW >> 1)),
            y: fromFP(boltY + (boltH >> 1)),
            dir: boss.facing,
          });
        }
        boss.shotsRemaining -= 1;
        boss.actionTimer = 30 - boss.phase * 2;
      } else {
        boss.action = 'stunned';
        boss.actionTimer = 56;
      }
    }
  } else if (boss.action === 'stunned') {
    boss.vx = 0;
    if (boss.actionTimer <= 0) {
      boss.action = 'stalk';
      boss.actionTimer = 50 - boss.phase * 6;
    }
  }

  // Integrate boss deterministic integer physics
  boss.x = clampInt(boss.x + boss.vx, boss.arenaMinX, boss.arenaMaxX - boss.w);
  if (!boss.grounded) {
    boss.vy = Math.min(MAX_FALL_SPEED_FP, boss.vy + 132);
    boss.y += boss.vy;
    if (boss.y + boss.h >= boss.floorY) {
      boss.y = boss.floorY - boss.h;
      boss.vy = 0;
      boss.vx = 0;
      boss.grounded = true;
      if (boss.action === 'leap') {
        boss.action = 'stunned';
        boss.actionTimer = 72 - boss.phase * 8;
        spawnBossShockwaves(state, boss, 860 + boss.phase * 135);
        state.hitstopTicks = Math.max(state.hitstopTicks, 4);
        if (collectEvents) {
          events.push({
            type: 'boss_slam',
            x: fromFP(boss.x + (boss.w >> 1)),
            y: fromFP(boss.floorY),
            phase: boss.phase,
          });
        }
      }
    }
  } else {
    boss.y = boss.floorY - boss.h;
    boss.vy = 0;
  }

  // Physics Crate vs Boss heavy momentum damage!
  for (let i = 0; i < state.crates.length; i++) {
    const c = state.crates[i];
    if (!c.active) continue;
    if (aabbOverlap(c.x, c.y, c.w, c.h, boss.x, boss.y, boss.w, boss.h)) {
      const fast = absInt(c.vx) >= CRATE_KO_SPEED_FP - 80 || c.vy >= 1100;
      if (fast && boss.invulnTicks === 0) {
        c.active = false;
        boss.action = 'stunned';
        boss.actionTimer = 64;
        boss.vx = 0;
        damageBoss(state, boss, 2, 'crate', events, collectEvents, false);
        if (!boss.alive) return;
      } else if (boss.action === 'charge') {
        // Boss knocks idle crates briskly aside while bull-rushing
        c.vx = boss.facing * 1500;
        c.vy = -880;
        c.grounded = false;
        c.x = boss.facing > 0 ? boss.x + boss.w + toFP(2) : boss.x - c.w - toFP(2);
        c.hitFlash = 8;
      } else {
        // Gentle separation away from boss center
        const pushDir = c.x + (c.w >> 1) < boss.x + (boss.w >> 1) ? -1 : 1;
        c.x = pushDir < 0 ? boss.x - c.w - toFP(1) : boss.x + boss.w + toFP(1);
        c.vx = pushDir * 360;
      }
    }
  }
}

export function stepSimulationInPlace(
  state: SimState,
  rawInputMask: number,
  collectEvents = true
): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.gameOver !== 0 || state.victory !== 0) {
    return events;
  }

  const mask = rawInputMask & INPUT_MASK_ALL;
  const p = state.player;
  state.tick += 1;

  // Capture rising-edge inputs even during hitstop frames for crisp Silksong responsiveness
  const jumpHeld = (mask & INPUT_JUMP) !== 0 ? 1 : 0;
  const dashHeld = (mask & INPUT_DASH) !== 0 ? 1 : 0;
  const slashHeld = (mask & INPUT_SLASH) !== 0 ? 1 : 0;
  const bindHeld = (mask & INPUT_BIND) !== 0 ? 1 : 0;
  const jumpPressed = jumpHeld === 1 && p.prevJumpHeld === 0;
  const jumpReleased = jumpHeld === 0 && p.prevJumpHeld === 1;
  const dashPressed = dashHeld === 1 && p.prevDashHeld === 0;
  const slashPressed = slashHeld === 1 && p.prevSlashHeld === 0;
  const bindPressed = bindHeld === 1 && p.prevBindHeld === 0;
  p.prevJumpHeld = jumpHeld;
  p.prevDashHeld = dashHeld;
  p.prevSlashHeld = slashHeld;
  p.prevBindHeld = bindHeld;

  if (jumpPressed) p.jumpBufferTicks = JUMP_BUFFER_TICKS;
  if (dashPressed) p.dashBufferTicks = DASH_BUFFER_TICKS;
  if (slashPressed) p.slashBufferTicks = SLASH_BUFFER_TICKS;

  if (state.hitstopTicks > 0) {
    state.hitstopTicks -= 1;
    return events;
  }

  // Decrement simulation timers
  if (p.jumpBufferTicks > 0 && !jumpPressed) p.jumpBufferTicks -= 1;
  if (p.dashBufferTicks > 0 && !dashPressed) p.dashBufferTicks -= 1;
  if (p.slashBufferTicks > 0 && !slashPressed) p.slashBufferTicks -= 1;
  if (p.dashCooldown > 0) p.dashCooldown -= 1;
  if (p.slashCooldown > 0) p.slashCooldown -= 1;
  if (p.dropThroughTicks > 0) p.dropThroughTicks -= 1;
  if (p.invulnTicks > 0) p.invulnTicks -= 1;
  if (p.wallJumpLockTicks > 0) p.wallJumpLockTicks -= 1;
  if (p.clutchCooldown > 0) p.clutchCooldown -= 1;

  if (state.comboTimer > 0) {
    state.comboTimer -= 1;
    if (state.comboTimer === 0) {
      state.comboHeat = 0;
      state.multiplier = 1;
    }
  }

  // 1. Update platforms (moving carriages + crumble plates)
  for (let i = 0; i < state.platforms.length; i++) {
    const pl = state.platforms[i];
    pl.dx = 0;
    pl.dy = 0;
    if (pl.kind === 'moving') {
      const prevX = pl.x;
      const prevY = pl.y;
      pl.phase = (pl.phase + pl.speed) & ANGLE_MASK;
      const offset = mulFP(sinFP(pl.phase), pl.amp);
      if (pl.axis === 'x') {
        pl.x = pl.baseX + offset;
      } else {
        pl.y = pl.baseY + offset;
      }
      pl.dx = pl.x - prevX;
      pl.dy = pl.y - prevY;
    } else if (pl.kind === 'crumble') {
      if (pl.crumbleState === 1) {
        pl.crumbleTimer -= 1;
        if (pl.crumbleTimer <= 0) {
          pl.crumbleState = 2;
          pl.crumbleTimer = CRUMBLE_RESPAWN_TICKS;
          if (collectEvents) {
            events.push({
              type: 'crumble_break',
              x: fromFP(pl.x),
              y: fromFP(pl.y),
              w: fromFP(pl.w),
              h: fromFP(pl.h),
            });
          }
        }
      } else if (pl.crumbleState === 2) {
        pl.crumbleTimer -= 1;
        if (pl.crumbleTimer <= 0) {
          pl.crumbleState = 0;
          pl.crumbleTimer = 0;
        }
      }
    }
  }

  // Carry physics crates resting on moving platforms, then integrate crate physics
  for (let i = 0; i < state.crates.length; i++) {
    const c = state.crates[i];
    if (!c.active) continue;
    if (c.hitFlash > 0) c.hitFlash -= 1;

    if (c.grounded && c.supportPlatformId > 0) {
      const pl = state.platforms.find((it) => it.id === c.supportPlatformId);
      if (pl && (pl.dx !== 0 || pl.dy !== 0)) {
        if (pl.dx !== 0) moveCrateAxisX(state, c, pl.dx, events, collectEvents);
        if (pl.dy !== 0) moveCrateAxisY(state, c, pl.dy);
      }
    }

    c.vy = Math.min(MAX_FALL_SPEED_FP, c.vy + CRATE_GRAVITY_FP);
    if (c.grounded) {
      c.vx = approachInt(c.vx, 0, CRATE_FRICTION_FP);
    } else {
      c.vx = approachInt(c.vx, 0, 12);
    }

    const hitWall = moveCrateAxisX(state, c, c.vx, events, collectEvents);
    if (hitWall) {
      // Elastic wall rebound if moving briskly
      if (absInt(c.vx) > 520) {
        if (collectEvents) {
          events.push({
            type: 'crate_hit',
            x: fromFP(c.x + (c.w >> 1)),
            y: fromFP(c.y + (c.h >> 1)),
            speed: fromFP(absInt(c.vx)),
          });
        }
        c.vx = -Math.trunc((c.vx * 36) / 100);
        c.hitFlash = 5;
      } else {
        c.vx = 0;
      }
    }

    c.grounded = false;
    c.supportPlatformId = 0;
    const crateLanded = moveCrateAxisY(state, c, c.vy);
    if (crateLanded) {
      if (c.vy > 1200 && collectEvents) {
        events.push({
          type: 'crate_hit',
          x: fromFP(c.x + (c.w >> 1)),
          y: fromFP(c.y + c.h),
          speed: fromFP(c.vy),
        });
      }
      c.vy = 0;
    }

    // Crate bouncing off spring pads!
    for (let s = 0; s < state.springs.length; s++) {
      const sp = state.springs[s];
      if (aabbOverlap(c.x, c.y, c.w, c.h, sp.x, sp.y, sp.w, sp.h) && c.vy >= -200) {
        c.vy = Math.trunc((sp.power * 78) / 100);
        c.grounded = false;
        sp.compressTicks = 12;
        if (collectEvents) {
          events.push({
            type: 'spring',
            x: fromFP(sp.x + (sp.w >> 1)),
            y: fromFP(sp.y),
          });
        }
      }
    }

    if (c.y > PIT_KILL_Y_FP) {
      c.active = false;
    }
  }

  // Update spring pad recoil animations
  for (let i = 0; i < state.springs.length; i++) {
    if (state.springs[i].compressTicks > 0) state.springs[i].compressTicks -= 1;
  }

  // Update hazards (saws & deterministic pulsing lasers)
  for (let i = 0; i < state.hazards.length; i++) {
    const hz = state.hazards[i];
    if (hz.nearMissCd > 0) hz.nearMissCd -= 1;
    if (hz.kind === 'saw') {
      hz.phase = (hz.phase + hz.speed) & ANGLE_MASK;
      hz.spin = (hz.spin + 34) & ANGLE_MASK;
      const offset = mulFP(sinFP(hz.phase), hz.amp);
      if (hz.axis === 'x') hz.x = hz.baseX + offset;
      else hz.y = hz.baseY + offset;
    } else if (hz.kind === 'laser') {
      hz.phase = (hz.phase + 1) % hz.period;
      hz.active = hz.phase < hz.onTicks;
      hz.warning = !hz.active && hz.phase >= hz.period - hz.warnTicks;
    }
  }

  // Update patrol drones & check physics crate impacts!
  for (let i = 0; i < state.drones.length; i++) {
    const d = state.drones[i];
    if (!d.alive) continue;
    if (d.nearMissCd > 0) d.nearMissCd -= 1;

    d.x += d.vx;
    if (d.x <= d.minX) {
      d.x = d.minX;
      d.vx = absInt(d.vx);
    } else if (d.x + d.w >= d.maxX) {
      d.x = d.maxX - d.w;
      d.vx = -absInt(d.vx);
    }

    // Check crate vs drone collision
    for (let j = 0; j < state.crates.length; j++) {
      const c = state.crates[j];
      if (!c.active) continue;
      if (aabbOverlap(c.x, c.y, c.w, c.h, d.x, d.y, d.w, d.h)) {
        const fast = absInt(c.vx) >= CRATE_KO_SPEED_FP || c.vy >= CRATE_KO_SPEED_FP;
        if (fast) {
          d.alive = false;
          state.kills += 1;
          state.crateKills += 1;
          bumpCombo(state, 2);
          const pts = awardScore(state, 250);
          state.hitstopTicks = Math.max(state.hitstopTicks, 5);
          c.vx = Math.trunc((c.vx * 65) / 100);
          c.hitFlash = 10;
          if (collectEvents) {
            events.push({
              type: 'drone_kill',
              x: fromFP(d.x + (d.w >> 1)),
              y: fromFP(d.y + (d.h >> 1)),
              method: 'crate',
              points: pts,
            });
          }
          recordClutch(
            state,
            'CRATE_KO',
            'CRATE KO',
            `${fromFP(absInt(c.vx)).toFixed(1)} px/T`,
            200,
            3,
            events,
            collectEvents,
            d.x + (d.w >> 1),
            d.y + (d.h >> 1),
            true
          );
          break;
        } else {
          // Gentle patrol turn-around off stationary crate
          if (d.vx > 0 && d.x < c.x) {
            d.x = c.x - d.w;
            d.vx = -absInt(d.vx);
          } else if (d.vx < 0 && d.x > c.x) {
            d.x = c.x + c.w;
            d.vx = absInt(d.vx);
          }
        }
      }
    }
  }

  // Update Boss Monster state machine & crate-vs-boss impacts
  if (state.boss) {
    updateBoss(state, events, collectEvents);
  }

  // Update shard spin & checkpoint flag animation
  for (let i = 0; i < state.shards.length; i++) {
    if (!state.shards[i].taken) {
      state.shards[i].spin = (state.shards[i].spin + 8) & ANGLE_MASK;
    }
  }
  for (let i = 0; i < state.checkpoints.length; i++) {
    const cp = state.checkpoints[i];
    if (cp.activated && cp.animTicks < 30) cp.animTicks += 1;
  }

  // 2. Carry player with moving platform support (exact integer delta, zero slip!)
  let supportDx = 0;
  let supportDy = 0;
  let supportPlat: Platform | undefined;
  if (p.grounded && p.supportPlatformId > 0) {
    supportPlat = state.platforms.find((pl) => pl.id === p.supportPlatformId);
    if (supportPlat && isPlatformStandable(supportPlat)) {
      supportDx = supportPlat.dx;
      supportDy = supportPlat.dy;
      if (supportDx !== 0) {
        const nx = clampInt(p.x + supportDx, 0, toFP(state.levelW) - p.w);
        if (!checkSolidOverlap(state, nx, p.y, p.w, p.h)) {
          p.x = nx;
        }
      }
      if (supportDy !== 0) {
        const ny = p.y + supportDy;
        if (!checkSolidOverlap(state, p.x, ny, p.w, p.h)) {
          p.y = ny;
        }
      }
    }
  }

  // 3. Player directional input & state transitions
  const moveX = ((mask & INPUT_RIGHT) !== 0 ? 1 : 0) - ((mask & INPUT_LEFT) !== 0 ? 1 : 0);
  const moveY = ((mask & INPUT_DOWN) !== 0 ? 1 : 0) - ((mask & INPUT_UP) !== 0 ? 1 : 0);

  if (moveX !== 0 && p.dashTicks === 0 && p.wallJumpLockTicks === 0) {
    p.facing = moveX;
  }

  // Drop through one-way beam when holding DOWN + pressing JUMP
  const wantsDrop =
    moveY > 0 &&
    jumpPressed &&
    p.grounded &&
    supportPlat !== undefined &&
    supportPlat.kind === 'oneway';
  if (wantsDrop) {
    p.dropThroughTicks = 10;
    p.grounded = false;
    p.coyoteTicks = 0;
    p.jumpBufferTicks = 0;
    p.supportPlatformId = 0;
    p.y += toFP(2);
    p.vy = 480;
  }

  // Silksong Bind Heal trigger (press BIND when silk >= BIND_COST and missing mask HP)
  if (
    bindPressed &&
    p.bindTicks === 0 &&
    p.dashTicks === 0 &&
    p.slashTicks === 0 &&
    p.silk >= BIND_COST &&
    p.hp < p.maxHp
  ) {
    p.bindTicks = BIND_CHANNEL_TICKS;
    p.jumpBufferTicks = 0;
    p.dashBufferTicks = 0;
    p.slashBufferTicks = 0;
    p.vx = 0;
    p.vy = 0;
    if (collectEvents) {
      events.push({
        type: 'bind_start',
        x: fromFP(p.x + (p.w >> 1)),
        y: fromFP(p.y + (p.h >> 1)),
      });
    }
  }

  // Needle Slash trigger (Forward, Up, or Airborne Diagonal Down-Pogo!)
  if (
    p.slashBufferTicks > 0 &&
    p.slashCooldown === 0 &&
    p.slashTicks === 0 &&
    p.bindTicks === 0
  ) {
    p.slashBufferTicks = 0;
    p.slashTicks = SLASH_ACTIVE_TICKS;
    p.slashCooldown = SLASH_COOLDOWN_TICKS;
    p.slashHitIds = [];
    const sDir: SlashDir = !p.grounded && moveY > 0 ? 2 : moveY < 0 ? 1 : 0;
    p.slashDir = sDir;
    if (collectEvents) {
      events.push({
        type: 'slash',
        x: fromFP(p.x + (p.w >> 1)),
        y: fromFP(p.y + (p.h >> 1)),
        dir: sDir,
        facing: p.facing,
      });
    }
  }

  // Air-dash trigger (8-way or facing direction)
  if (
    p.bindTicks === 0 &&
    p.dashBufferTicks > 0 &&
    p.dashCooldown === 0 &&
    p.dashTicks === 0 &&
    (p.grounded || p.airDashReady)
  ) {
    const wasAirborne = !p.grounded;
    const wasLowOrFalling = wasAirborne && (p.y > toFP(390) || p.vy > 1350) && !hasFloorDirectlyUnder(state, p.x, p.y, p.w, p.h);

    p.dashBufferTicks = 0;
    p.dashTicks = DASH_ACTIVE_TICKS;
    p.dashCooldown = DASH_COOLDOWN_TICKS;
    if (wasAirborne) p.airDashReady = false;
    state.dashes += 1;

    let dx = moveX;
    let dy = moveY;
    if (dx === 0 && dy === 0) {
      dx = p.facing;
      dy = 0;
    }
    if (dx !== 0) p.facing = dx;

    if (dx !== 0 && dy !== 0) {
      p.dashDirX = dx * DIAG_INV;
      p.dashDirY = dy * DIAG_INV;
    } else {
      p.dashDirX = dx * FP;
      p.dashDirY = dy * FP;
    }

    p.vx = mulFP(p.dashDirX, DASH_SPEED_FP);
    p.vy = mulFP(p.dashDirY, DASH_SPEED_FP);
    p.grounded = false;
    p.coyoteTicks = 0;
    p.supportPlatformId = 0;

    if (wasLowOrFalling) {
      p.pendingDashSave = true;
      p.pendingDashSaveY = p.y;
    }

    if (collectEvents) {
      events.push({
        type: 'dash',
        x: fromFP(p.x + (p.w >> 1)),
        y: fromFP(p.y + (p.h >> 1)),
        dx: fromFP(p.dashDirX),
        dy: fromFP(p.dashDirY),
      });
    }
  }

  // Jump execution: ground, coyote, or wall-jump (including wall coyote)
  if (p.bindTicks === 0 && p.jumpBufferTicks > 0 && !wantsDrop) {
    if (p.coyoteTicks > 0) {
      const isCoyote = !p.grounded;
      const isBuffered = !jumpPressed;
      const ticksLeft = p.coyoteTicks;
      p.jumpBufferTicks = 0;
      p.coyoteTicks = 0;
      p.dashTicks = 0;
      p.grounded = false;
      p.supportPlatformId = 0;
      // Inherit a crisp portion of moving carriage momentum on jump!
      const boostVy = supportDy < 0 ? Math.trunc((supportDy * 2) / 3) : 0;
      p.vy = JUMP_VEL_FP + boostVy;
      if (supportDx !== 0 && signInt(supportDx) === signInt(p.vx || supportDx)) {
        p.vx += Math.trunc(supportDx / 2);
      }
      state.jumps += 1;
      if (isCoyote) {
        state.coyoteJumps += 1;
        // Record COYOTE SAVE clutch when leaping off after leaving ground!
        recordClutch(
          state,
          'COYOTE_SAVE',
          'COYOTE SAVE',
          `${ticksLeft}T left`,
          150,
          ticksLeft <= 3 ? 2 : 1,
          events,
          collectEvents,
          p.x + (p.w >> 1),
          p.y + p.h
        );
      }
      if (collectEvents) {
        events.push({
          type: 'jump',
          x: fromFP(p.x + (p.w >> 1)),
          y: fromFP(p.y + p.h),
          kind: isCoyote ? 'coyote' : isBuffered ? 'buffer' : 'ground',
          dir: p.facing,
        });
      }
    } else if (p.onWall !== 0 || p.wallCoyoteTicks > 0) {
      const wDir = p.onWall !== 0 ? p.onWall : p.lastWallDir;
      const wasDeep = !hasFloorDirectlyUnder(state, p.x, p.y, p.w, p.h) || p.wallChain >= 1;
      p.jumpBufferTicks = 0;
      p.wallCoyoteTicks = 0;
      p.dashTicks = 0;
      p.vx = -wDir * WALL_JUMP_VX_FP;
      p.vy = WALL_JUMP_VY_FP;
      p.facing = -wDir;
      p.wallJumpLockTicks = WALL_JUMP_LOCK_TICKS;
      p.wallChain += 1;
      state.jumps += 1;
      state.wallJumps += 1;

      if (wasDeep && (p.wallChain >= 2 || p.y > toFP(300))) {
        recordClutch(
          state,
          'WALL_SAVE',
          p.wallChain >= 2 ? 'WALL CHAIN' : 'WALL SAVE',
          p.wallChain >= 2 ? `${p.wallChain}× kick` : `Y=${Math.round(fromFP(p.y))}`,
          140,
          p.wallChain >= 2 ? 2 : 1,
          events,
          collectEvents,
          wDir > 0 ? p.x + p.w : p.x,
          p.y + (p.h >> 1)
        );
      }

      if (collectEvents) {
        events.push({
          type: 'jump',
          x: fromFP(wDir > 0 ? p.x + p.w : p.x),
          y: fromFP(p.y + (p.h >> 1)),
          kind: 'wall',
          dir: -wDir,
        });
      }
    }
  }

  // Horizontal & vertical acceleration integration
  if (p.bindTicks > 0) {
    p.bindTicks -= 1;
    p.vx = approachInt(p.vx, 0, 260);
    p.vy = p.grounded ? 0 : Math.min(MAX_FALL_SPEED_FP, approachInt(p.vy, 70, 140));
    if (p.bindTicks === 0) {
      if (p.silk >= BIND_COST && p.hp < p.maxHp) {
        const wasCritical = p.hp === 1;
        p.silk -= BIND_COST;
        p.hp = Math.min(p.maxHp, p.hp + 1);
        state.bindsUsed += 1;
        state.score += 180;
        if (collectEvents) {
          events.push({
            type: 'bind_heal',
            x: fromFP(p.x + (p.w >> 1)),
            y: fromFP(p.y + (p.h >> 1)),
            hp: p.hp,
          });
        }
        if (wasCritical || !p.grounded) {
          recordClutch(
            state,
            'SILK_BIND',
            'SILK BIND',
            wasCritical ? '1-mask save' : 'mid-air weave',
            180,
            wasCritical ? 3 : 2,
            events,
            collectEvents,
            p.x + (p.w >> 1),
            p.y + (p.h >> 1),
            true
          );
        }
      }
    }
  } else if (p.dashTicks > 0) {
    p.dashTicks -= 1;
    p.vx = mulFP(p.dashDirX, DASH_SPEED_FP);
    p.vy = mulFP(p.dashDirY, DASH_SPEED_FP);
    if (p.dashTicks === 0) {
      // Smooth carry exit without slamming to zero
      p.vx = clampInt(p.vx, -DASH_END_SPEED_FP, DASH_END_SPEED_FP);
      if (p.vy < -950) p.vy = Math.trunc((p.vy * 55) / 100);
    }
  } else {
    // Horizontal control
    if (p.wallJumpLockTicks === 0) {
      if (moveX !== 0) {
        const targetVx = moveX * RUN_MAX_SPEED_FP;
        const turning = p.vx !== 0 && signInt(p.vx) !== moveX;
        const accel = p.grounded
          ? turning
            ? GROUND_TURN_ACCEL_FP
            : GROUND_ACCEL_FP
          : turning
            ? AIR_TURN_ACCEL_FP
            : AIR_ACCEL_FP;
        // Allow conserving faster speed in same direction while airborne (e.g. post-dash jump!)
        if (!p.grounded && signInt(p.vx) === moveX && absInt(p.vx) > RUN_MAX_SPEED_FP) {
          p.vx = approachInt(p.vx, targetVx, 28);
        } else {
          p.vx = approachInt(p.vx, targetVx, accel);
        }
      } else {
        const fric = p.grounded ? GROUND_FRICTION_FP : AIR_FRICTION_FP;
        p.vx = approachInt(p.vx, 0, fric);
      }
    }

    // Variable jump height cut when player releases jump while ascending
    if (jumpReleased && p.vy < -480) {
      p.vy = Math.trunc((p.vy * JUMP_CUT_NUM) / JUMP_CUT_DEN);
    }

    // Asymmetric gravity with subtle apex hang time
    let g = GRAVITY_FALL_FP;
    if (p.vy < 0) {
      g = jumpHeld === 1 && absInt(p.vy) < APEX_VY_THRESHOLD_FP ? GRAVITY_APEX_FP : GRAVITY_RISE_FP;
    } else if (jumpHeld === 1 && p.vy < APEX_VY_THRESHOLD_FP) {
      g = GRAVITY_APEX_FP;
    }

    p.vy = Math.min(MAX_FALL_SPEED_FP, p.vy + g);

    // Tactile wall-slide cap when pressing into a wall while falling
    if (!p.grounded && p.onWall !== 0 && moveX === p.onWall && p.vy > WALL_SLIDE_SPEED_FP) {
      p.vy = approachInt(p.vy, WALL_SLIDE_SPEED_FP, 340);
    }
  }

  // 4. Substepped axis-separated AABB resolution (X then Y)
  const wasGrounded = p.grounded;
  const maxStep = toFP(5);
  const worldMaxX = toFP(state.levelW) - p.w;

  // Move X
  let remX = p.vx;
  while (remX !== 0) {
    const step = clampInt(remX, -maxStep, maxStep);
    const nextX = p.x + step;

    if (nextX < 0) {
      p.x = 0;
      p.vx = 0;
      break;
    }
    if (nextX > worldMaxX) {
      p.x = worldMaxX;
      p.vx = 0;
      break;
    }

    let hitSolid = false;
    for (let i = 0; i < state.platforms.length; i++) {
      const pl = state.platforms[i];
      if (!isPlatformSolid(pl)) continue;
      if (aabbOverlap(nextX, p.y, p.w, p.h, pl.x, pl.y, pl.w, pl.h)) {
        p.x = step > 0 ? pl.x - p.w : pl.x + pl.w;
        p.vx = 0;
        hitSolid = true;
        break;
      }
    }
    if (hitSolid) break;

    // Player interacting with pushable/dashable physics crates!
    let hitCrate = false;
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (!c.active) continue;
      if (aabbOverlap(nextX, p.y, p.w, p.h, c.x, c.y, c.w, c.h)) {
        const dir = step > 0 ? 1 : -1;
        if (p.dashTicks > 0) {
          // Dash-strike launches crate powerfully with deterministic impulse!
          c.vx = dir * CRATE_DASH_IMPULSE_FP;
          c.vy = Math.min(c.vy, -360);
          c.grounded = false;
          c.hitFlash = 12;
          p.x = dir > 0 ? c.x - p.w : c.x + c.w;
          p.dashTicks = 0;
          p.vx = -dir * 420;
          state.hitstopTicks = Math.max(state.hitstopTicks, 3);
          if (collectEvents) {
            events.push({
              type: 'crate_hit',
              x: fromFP(dir > 0 ? c.x : c.x + c.w),
              y: fromFP(c.y + (c.h >> 1)),
              speed: fromFP(CRATE_DASH_IMPULSE_FP),
            });
          }
          hitCrate = true;
          break;
        } else {
          // Smooth deterministic push
          const pushDelta = clampInt(step, -CRATE_PUSH_MAX_FP, CRATE_PUSH_MAX_FP);
          const beforeX = c.x;
          moveCrateAxisX(state, c, pushDelta, events, collectEvents);
          const moved = c.x - beforeX;
          if (moved !== 0) {
            c.vx = dir * Math.min(CRATE_PUSH_MAX_FP, absInt(p.vx));
            p.x += moved;
            p.vx = clampInt(p.vx, -CRATE_PUSH_MAX_FP, CRATE_PUSH_MAX_FP);
          } else {
            p.x = dir > 0 ? c.x - p.w : c.x + c.w;
            p.vx = 0;
            hitCrate = true;
            break;
          }
        }
      }
    }
    if (hitCrate) break;

    p.x = nextX;
    remX -= step;
  }

  // Move Y
  p.grounded = false;
  p.supportPlatformId = 0;
  let landedSurface: { x: number; w: number; y: number } | null = null;
  const preLandVy = p.vy;
  let remY = p.vy;

  while (remY !== 0) {
    const step = clampInt(remY, -maxStep, maxStep);
    const prevBottom = p.y + p.h;
    const nextY = p.y + step;
    let blocked = false;

    for (let i = 0; i < state.platforms.length; i++) {
      const pl = state.platforms[i];
      if (!isPlatformStandable(pl)) continue;
      if (pl.kind === 'oneway') {
        if (step <= 0 || p.dropThroughTicks > 0 || prevBottom > pl.y + toFP(3)) {
          continue;
        }
      }
      if (aabbOverlap(p.x, nextY, p.w, p.h, pl.x, pl.y, pl.w, pl.h)) {
        if (step < 0) {
          // Forgiving ceiling corner-correction so jumping near block corners never snags
          const leftOverlap = pl.x + pl.w - p.x;
          const rightOverlap = p.x + p.w - pl.x;
          if (
            leftOverlap <= CORNER_CORRECT_FP &&
            !checkSolidOverlap(state, pl.x + pl.w, nextY, p.w, p.h)
          ) {
            p.x = pl.x + pl.w;
            continue;
          }
          if (
            rightOverlap <= CORNER_CORRECT_FP &&
            !checkSolidOverlap(state, pl.x - p.w, nextY, p.w, p.h)
          ) {
            p.x = pl.x - p.w;
            continue;
          }
          p.y = pl.y + pl.h;
          p.vy = 0;
        } else {
          p.y = pl.y - p.h;
          p.vy = 0;
          p.grounded = true;
          p.supportPlatformId = pl.id;
          landedSurface = { x: pl.x, w: pl.w, y: pl.y };
          triggerCrumble(pl, events, collectEvents);
        }
        blocked = true;
        break;
      }
    }

    if (!blocked) {
      for (let i = 0; i < state.crates.length; i++) {
        const c = state.crates[i];
        if (!c.active) continue;
        if (aabbOverlap(p.x, nextY, p.w, p.h, c.x, c.y, c.w, c.h)) {
          if (step > 0) {
            p.y = c.y - p.h;
            p.vy = 0;
            p.grounded = true;
            p.supportPlatformId = -c.id;
            landedSurface = { x: c.x, w: c.w, y: c.y };
          } else {
            p.y = c.y + c.h;
            p.vy = 0;
          }
          blocked = true;
          break;
        }
      }
    }

    if (blocked) break;
    p.y = nextY;
    remY -= step;
  }

  // Extra 1px downward grounding probe (handles stationary riding on downward-moving platform)
  if (!p.grounded && p.vy >= 0 && p.dashTicks === 0) {
    const probe = toFP(2);
    for (let i = 0; i < state.platforms.length; i++) {
      const pl = state.platforms[i];
      if (!isPlatformStandable(pl)) continue;
      if (pl.kind === 'oneway' && (p.dropThroughTicks > 0 || p.y + p.h > pl.y + toFP(2))) {
        continue;
      }
      if (
        p.x < pl.x + pl.w &&
        p.x + p.w > pl.x &&
        p.y + p.h >= pl.y - probe &&
        p.y + p.h <= pl.y + probe &&
        wasGrounded
      ) {
        p.y = pl.y - p.h;
        p.vy = 0;
        p.grounded = true;
        p.supportPlatformId = pl.id;
        landedSurface = { x: pl.x, w: pl.w, y: pl.y };
        triggerCrumble(pl, events, collectEvents);
        break;
      }
    }
  }

  // Handle landing transitions & clutch checks
  if (p.grounded) {
    if (!wasGrounded) {
      if (collectEvents && preLandVy > 450) {
        events.push({
          type: 'land',
          x: fromFP(p.x + (p.w >> 1)),
          y: fromFP(p.y + p.h),
          impact: Math.min(1, fromFP(preLandVy) / 11),
        });
      }

      // Check AIR_DASH_SAVE completion!
      if (p.pendingDashSave) {
        p.pendingDashSave = false;
        recordClutch(
          state,
          'AIR_DASH_SAVE',
          'AIR DASH SAVE',
          `Y=${Math.round(fromFP(p.pendingDashSaveY))}`,
          190,
          2,
          events,
          collectEvents,
          p.x + (p.w >> 1),
          p.pendingDashSaveY
        );
      } else if (landedSurface && p.airTicks >= 16 && preLandVy > 1100) {
        // Check razor-thin EDGE_LAND clutch!
        const leftGrip = p.x + p.w - landedSurface.x;
        const rightGrip = landedSurface.x + landedSurface.w - p.x;
        const grip = Math.min(leftGrip, rightGrip);
        if (grip > 0 && grip <= EDGE_LAND_GRIP_FP) {
          const edgeX = leftGrip <= rightGrip ? landedSurface.x : landedSurface.x + landedSurface.w;
          recordClutch(
            state,
            'EDGE_LAND',
            'EDGE LAND',
            `${fromFP(grip).toFixed(1)}px grip`,
            160,
            grip <= toFP(5) ? 3 : 2,
            events,
            collectEvents,
            edgeX,
            landedSurface.y
          );
        }
      }
    }
    p.coyoteTicks = COYOTE_TICKS;
    p.airDashReady = true;
    p.wallChain = 0;
    p.airTicks = 0;
    p.peakFallVy = 0;
    p.maxAirY = p.y;
    p.pendingDashSave = false;
    if (absInt(p.vx) > 90) {
      p.runCycle = (p.runCycle + Math.max(1, Math.trunc(absInt(p.vx) / 260))) & 1023;
    }
  } else {
    if (p.coyoteTicks > 0) p.coyoteTicks -= 1;
    p.airTicks += 1;
    if (p.vy > p.peakFallVy) p.peakFallVy = p.vy;
    if (p.y > p.maxAirY) p.maxAirY = p.y;
  }

  // Wall adjacency check (1.5px probe on left/right against solid platforms)
  const wallProbe = toFP(2);
  p.onWall = 0;
  if (!p.grounded) {
    let touchL = false;
    let touchR = false;
    for (let i = 0; i < state.platforms.length; i++) {
      const pl = state.platforms[i];
      if (!isPlatformSolid(pl) || pl.h < toFP(36)) continue;
      if (aabbOverlap(p.x - wallProbe, p.y + toFP(4), wallProbe, p.h - toFP(8), pl.x, pl.y, pl.w, pl.h)) {
        touchL = true;
      }
      if (aabbOverlap(p.x + p.w, p.y + toFP(4), wallProbe, p.h - toFP(8), pl.x, pl.y, pl.w, pl.h)) {
        touchR = true;
      }
    }
    if (touchR) p.onWall = 1;
    else if (touchL) p.onWall = -1;

    if (p.onWall !== 0) {
      p.lastWallDir = p.onWall;
      p.wallCoyoteTicks = WALL_COYOTE_TICKS;
    } else if (p.wallCoyoteTicks > 0) {
      p.wallCoyoteTicks -= 1;
    }
  } else {
    p.wallCoyoteTicks = 0;
  }

  // Track furthest horizontal progress for score trickle & sector indicator
  if (p.x > state.maxX) {
    const prevSteps = Math.trunc(state.maxX / toFP(24));
    const nextSteps = Math.trunc(p.x / toFP(24));
    if (nextSteps > prevSteps) {
      state.score += (nextSteps - prevSteps) * 5;
    }
    state.maxX = p.x;
  }

  // 5. Spring pads
  for (let i = 0; i < state.springs.length; i++) {
    const sp = state.springs[i];
    if (aabbOverlap(p.x, p.y, p.w, p.h, sp.x, sp.y - toFP(2), sp.w, sp.h + toFP(4)) && p.vy >= -320) {
      p.vy = sp.power;
      p.grounded = false;
      p.coyoteTicks = 0;
      p.dashTicks = 0;
      p.airDashReady = true;
      p.supportPlatformId = 0;
      sp.compressTicks = 14;
      if (p.pendingDashSave) {
        p.pendingDashSave = false;
        recordClutch(
          state,
          'AIR_DASH_SAVE',
          'PIT RECOVERY',
          'spring save',
          200,
          2,
          events,
          collectEvents,
          sp.x + (sp.w >> 1),
          sp.y
        );
      }
      if (collectEvents) {
        events.push({
          type: 'spring',
          x: fromFP(sp.x + (sp.w >> 1)),
          y: fromFP(sp.y),
        });
      }
    }
  }

  // 6. Collectible Flux Shards & Dash Crystals
  const shardR = toFP(16);
  for (let i = 0; i < state.shards.length; i++) {
    const sh = state.shards[i];
    if (sh.taken) continue;
    if (aabbOverlap(p.x, p.y, p.w, p.h, sh.x - shardR, sh.y - shardR, shardR * 2, shardR * 2)) {
      sh.taken = true;
      state.shardsTaken += 1;
      if (sh.isDashCrystal) {
        p.airDashReady = true;
        p.dashCooldown = 0;
      }
      grantSilk(p, sh.isDashCrystal ? 2 : 1);
      bumpCombo(state, sh.isDashCrystal ? 2 : 1);
      const pts = awardScore(state, sh.value);
      if (collectEvents) {
        events.push({
          type: 'shard',
          x: fromFP(sh.x),
          y: fromFP(sh.y),
          points: pts,
          isCrystal: sh.isDashCrystal,
          multiplier: state.multiplier,
        });
      }
    }
  }

  // 7. Sector Checkpoints
  for (let i = 0; i < state.checkpoints.length; i++) {
    const cp = state.checkpoints[i];
    if (cp.activated) continue;
    if (aabbOverlap(p.x, p.y, p.w, p.h, cp.x - toFP(18), cp.y - toFP(64), toFP(36), toFP(64))) {
      cp.activated = true;
      cp.animTicks = 1;
      p.spawnX = cp.x - (p.w >> 1);
      p.spawnY = cp.y - p.h - toFP(2);
      state.sector = Math.max(state.sector, cp.sector);
      state.score += 250;
      if (collectEvents) {
        events.push({
          type: 'checkpoint',
          x: fromFP(cp.x),
          y: fromFP(cp.y - toFP(32)),
          sector: cp.sector,
        });
      }
    }
  }

  // 7b. Active Needle Slash combat, Pogo Bounce, Crate Strike & Bolt Parry
  if (p.slashTicks > 0) {
    p.slashTicks -= 1;
    const [sx, sy, sw, sh] = getNeedleSlashBox(p);
    const isPogoSlash = p.slashDir === 2;
    let didPogo = false;

    const triggerPogo = (target: 'hazard' | 'drone' | 'crate' | 'boss', refX: number, refY: number) => {
      if (didPogo) return;
      didPogo = true;
      p.vy = POGO_BOUNCE_VY_FP;
      p.grounded = false;
      p.dashTicks = 0;
      p.airDashReady = true;
      p.dashCooldown = Math.min(p.dashCooldown, 4);
      p.coyoteTicks = 0;
      p.supportPlatformId = 0;
      state.pogos += 1;
      grantSilk(p, 1);
      if (collectEvents) {
        events.push({
          type: 'pogo',
          x: fromFP(p.x + (p.w >> 1)),
          y: fromFP(p.y + p.h),
          target,
        });
      }
      if (target === 'hazard' || target === 'boss') {
        recordClutch(
          state,
          'NEEDLE_POGO',
          target === 'boss' ? 'TITAN POGO' : 'NEEDLE POGO',
          target === 'boss' ? 'aerial crest' : 'thorn vault',
          165,
          2,
          events,
          collectEvents,
          refX,
          refY
        );
      }
    };

    // Slash vs Drones
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      if (!d.alive || p.slashHitIds.includes(d.id)) continue;
      if (aabbOverlap(sx, sy, sw, sh, d.x, d.y, d.w, d.h)) {
        p.slashHitIds.push(d.id);
        d.alive = false;
        state.kills += 1;
        grantSilk(p, 2);
        bumpCombo(state, 2);
        const pts = awardScore(state, 200);
        state.hitstopTicks = Math.max(state.hitstopTicks, 3);
        if (collectEvents) {
          events.push({
            type: 'drone_kill',
            x: fromFP(d.x + (d.w >> 1)),
            y: fromFP(d.y + (d.h >> 1)),
            method: 'needle',
            points: pts,
          });
        }
        if (isPogoSlash) {
          triggerPogo('drone', d.x + (d.w >> 1), d.y + (d.h >> 1));
        } else if (p.grounded) {
          p.vx = approachInt(p.vx, -p.facing * 480, 480);
        }
      }
    }

    // Slash vs Crates (needle launch or pogo!)
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (!c.active || p.slashHitIds.includes(c.id)) continue;
      if (aabbOverlap(sx, sy, sw, sh, c.x, c.y, c.w, c.h)) {
        p.slashHitIds.push(c.id);
        const dir = c.x + (c.w >> 1) >= p.x + (p.w >> 1) ? 1 : -1;
        c.vx = dir * CRATE_DASH_IMPULSE_FP;
        c.vy = p.slashDir === 1 ? -1950 : Math.min(c.vy, -320);
        c.grounded = false;
        c.hitFlash = 10;
        grantSilk(p, 1);
        state.hitstopTicks = Math.max(state.hitstopTicks, 2);
        if (collectEvents) {
          events.push({
            type: 'crate_hit',
            x: fromFP(c.x + (c.w >> 1)),
            y: fromFP(c.y + (c.h >> 1)),
            speed: fromFP(CRATE_DASH_IMPULSE_FP),
          });
        }
        if (isPogoSlash) {
          triggerPogo('crate', c.x + (c.w >> 1), c.y + (c.h >> 1));
        }
      }
    }

    // Down-Slash Pogo off Spikes / Brambles & Shell-Saws!
    if (isPogoSlash) {
      for (let i = 0; i < state.hazards.length; i++) {
        const hz = state.hazards[i];
        if (!hz.active || hz.kind === 'laser' || p.slashHitIds.includes(hz.id)) continue;
        if (aabbOverlap(sx, sy, sw, sh, hz.x, hz.y, hz.w, hz.h)) {
          p.slashHitIds.push(hz.id);
          state.hitstopTicks = Math.max(state.hitstopTicks, 3);
          triggerPogo('hazard', hz.x + (hz.w >> 1), hz.y);
          break;
        }
      }
    }

    // Slash Parry vs Boss Bolts
    for (let i = state.bossProjectiles.length - 1; i >= 0; i--) {
      const pr = state.bossProjectiles[i];
      if (!pr.active || pr.kind !== 'bolt' || p.slashHitIds.includes(pr.id)) continue;
      if (aabbOverlap(sx, sy, sw, sh, pr.x, pr.y, pr.w, pr.h)) {
        p.slashHitIds.push(pr.id);
        pr.active = false;
        state.bossProjectiles.splice(i, 1);
        grantSilk(p, 2);
        bumpCombo(state, 2);
        awardScore(state, 160);
        state.hitstopTicks = Math.max(state.hitstopTicks, 3);
        if (collectEvents) {
          events.push({
            type: 'parry',
            x: fromFP(pr.x + (pr.w >> 1)),
            y: fromFP(pr.y + (pr.h >> 1)),
          });
        }
        recordClutch(
          state,
          'NEAR_MISS',
          'NEEDLE PARRY',
          'bolt deflected',
          170,
          3,
          events,
          collectEvents,
          pr.x + (pr.w >> 1),
          pr.y + (pr.h >> 1)
        );
      }
    }

    // Slash vs Boss Monster
    if (state.boss && state.boss.alive && !p.slashHitIds.includes(state.boss.id)) {
      const b = state.boss;
      if (aabbOverlap(sx, sy, sw, sh, b.x, b.y, b.w, b.h)) {
        p.slashHitIds.push(b.id);
        grantSilk(p, 2);
        const dmg = b.action === 'stunned' ? 2 : 1;
        if (b.invulnTicks === 0) {
          damageBoss(state, b, dmg, 'needle', events, collectEvents, false);
        }
        if (isPogoSlash) {
          p.invulnTicks = Math.max(p.invulnTicks, 18);
          triggerPogo('boss', b.x + (b.w >> 1), b.y + toFP(12));
        } else {
          const away = p.x + (p.w >> 1) < b.x + (b.w >> 1) ? -1 : 1;
          p.vx = away * 760;
          p.invulnTicks = Math.max(p.invulnTicks, 12);
        }
      }
    }
  }

  // 8. Patrol Drone interactions (stomp from above, dash-strike, or hurt/near-miss)
  for (let i = 0; i < state.drones.length; i++) {
    const d = state.drones[i];
    if (!d.alive) continue;

    if (aabbOverlap(p.x, p.y, p.w, p.h, d.x, d.y, d.w, d.h)) {
      const isStomp = p.vy > 0 && p.y + p.h <= d.y + toFP(16);
      const isDashStrike = p.dashTicks > 0;
      if (isStomp || isDashStrike) {
        d.alive = false;
        state.kills += 1;
        p.airDashReady = true;
        p.dashCooldown = Math.min(p.dashCooldown, 4);
        bumpCombo(state, 2);
        const pts = awardScore(state, isDashStrike ? 220 : 180);
        state.hitstopTicks = Math.max(state.hitstopTicks, isDashStrike ? 4 : 3);
        if (isStomp) {
          p.vy = jumpHeld === 1 ? STOMP_BOUNCE_VY_FP - 320 : STOMP_BOUNCE_VY_FP;
          p.grounded = false;
        }
        if (collectEvents) {
          events.push({
            type: 'drone_kill',
            x: fromFP(d.x + (d.w >> 1)),
            y: fromFP(d.y + (d.h >> 1)),
            method: isDashStrike ? 'dash' : 'stomp',
            points: pts,
          });
        }
      } else {
        damagePlayer(state, false, events, collectEvents);
        if (state.gameOver !== 0) return events;
      }
    } else if (d.nearMissCd === 0 && p.invulnTicks === 0) {
      const gap = aabbGapDist(p.x, p.y, p.w, p.h, d.x, d.y, d.w, d.h);
      if (gap > 0 && gap <= toFP(12) && absInt(p.vx) > 500) {
        d.nearMissCd = 45;
        recordClutch(
          state,
          'NEAR_MISS',
          'NEAR MISS',
          `${fromFP(gap).toFixed(1)}px gap`,
          140,
          gap <= toFP(6) ? 3 : 2,
          events,
          collectEvents,
          d.x + (d.w >> 1),
          d.y + (d.h >> 1)
        );
      }
    }
  }

  // 9. Hazard interactions (forgiving inset hitbox + deterministic NEAR_MISS / LASER_THREAD)
  for (let i = 0; i < state.hazards.length; i++) {
    const hz = state.hazards[i];
    const inset = hz.kind === 'spike' ? toFP(3) : hz.kind === 'saw' ? toFP(5) : toFP(1);
    const hx = hz.x + inset;
    const hy = hz.y + (hz.kind === 'spike' ? toFP(4) : inset);
    const hw = Math.max(toFP(2), hz.w - inset * 2);
    const hh = Math.max(toFP(2), hz.h - (hz.kind === 'spike' ? toFP(4) : inset * 2));

    if (hz.active) {
      if (aabbOverlap(p.x, p.y, p.w, p.h, hx, hy, hw, hh)) {
        damagePlayer(state, false, events, collectEvents);
        if (state.gameOver !== 0) return events;
      } else if (hz.nearMissCd === 0 && p.invulnTicks === 0) {
        const gap = aabbGapDist(p.x, p.y, p.w, p.h, hx, hy, hw, hh);
        if (gap > 0 && gap <= NEAR_MISS_GAP_FP && (absInt(p.vx) > 400 || absInt(p.vy) > 400)) {
          hz.nearMissCd = 42;
          const isTight = gap <= toFP(8);
          recordClutch(
            state,
            hz.kind === 'laser' ? 'LASER_THREAD' : 'NEAR_MISS',
            hz.kind === 'laser' ? 'LASER GRAZE' : 'NEAR MISS',
            `${fromFP(gap).toFixed(1)}px gap`,
            isTight ? 210 : 145,
            isTight ? 3 : 2,
            events,
            collectEvents,
            hx + (hw >> 1),
            hy + (hh >> 1)
          );
        }
      }
    } else if (hz.kind === 'laser' && hz.nearMissCd === 0 && p.invulnTicks === 0) {
      // Passing right through a laser gate during final warning ticks or right after shutoff!
      const ticksToOn = hz.period - hz.phase;
      const ticksSinceOff = hz.phase - hz.onTicks;
      if (
        (ticksToOn <= 16 || ticksSinceOff <= 12) &&
        aabbOverlap(p.x, p.y, p.w, p.h, hz.x - toFP(6), hz.y, hz.w + toFP(12), hz.h)
      ) {
        hz.nearMissCd = 60;
        const win = ticksToOn <= 16 ? ticksToOn : ticksSinceOff;
        recordClutch(
          state,
          'LASER_THREAD',
          'LASER THREAD',
          `${win}T window`,
          220,
          win <= 8 ? 3 : 2,
          events,
          collectEvents,
          hz.x + (hz.w >> 1),
          p.y + (p.h >> 1),
          true
        );
      }
    }
  }

  // 9b. Boss Monster & Boss Projectile interactions
  if (state.boss && state.boss.alive) {
    const b = state.boss;
    // Soft vault entrance lock once the boss battle is engaged
    if (b.engaged && p.x < toFP(1848)) {
      p.x = toFP(1848);
      if (p.vx < 0) p.vx = 0;
    }

    if (aabbOverlap(p.x, p.y, p.w, p.h, b.x, b.y, b.w, b.h)) {
      const isCrownStomp = p.vy > 0 && p.y + p.h <= b.y + toFP(34);
      const isDashStrike =
        p.dashTicks > 0 && (b.action !== 'charge' || p.y + p.h <= b.y + toFP(44));
      const awayDir = p.x + (p.w >> 1) < b.x + (b.w >> 1) ? -1 : 1;

      if (isCrownStomp) {
        const wasCharge = b.action === 'charge';
        const dmg = b.action === 'stunned' ? 2 : 1;
        p.y = b.y - p.h - toFP(2);
        p.vy = STOMP_BOUNCE_VY_FP - 320;
        p.vx = awayDir * 860;
        p.grounded = false;
        p.airDashReady = true;
        p.dashCooldown = 0;
        p.invulnTicks = Math.max(p.invulnTicks, 20);
        if (b.invulnTicks === 0) {
          if (wasCharge) {
            b.action = 'stunned';
            b.actionTimer = 72;
            b.vx = 0;
          }
          damageBoss(state, b, dmg, 'stomp', events, collectEvents, wasCharge);
        }
      } else if (isDashStrike) {
        p.dashTicks = 0;
        p.vx = awayDir * 1380;
        p.vy = -1720;
        p.grounded = false;
        p.airDashReady = true;
        p.dashCooldown = 14;
        p.invulnTicks = Math.max(p.invulnTicks, 24);
        if (b.invulnTicks === 0) {
          damageBoss(state, b, 1, 'dash', events, collectEvents, false);
        }
      } else {
        damagePlayer(state, false, events, collectEvents);
        if (state.gameOver !== 0) return events;
      }
    } else if (b.nearMissCd === 0 && p.invulnTicks === 0 && (b.action === 'charge' || b.action === 'leap')) {
      const gap = aabbGapDist(p.x, p.y, p.w, p.h, b.x, b.y, b.w, b.h);
      if (gap > 0 && gap <= toFP(18)) {
        b.nearMissCd = 48;
        recordClutch(
          state,
          'NEAR_MISS',
          'BOSS DODGE',
          `${fromFP(gap).toFixed(1)}px gap`,
          180,
          gap <= toFP(8) ? 3 : 2,
          events,
          collectEvents,
          b.x + (b.w >> 1),
          b.y + (b.h >> 1)
        );
      }
    }
  }

  for (let i = state.bossProjectiles.length - 1; i >= 0; i--) {
    const pr = state.bossProjectiles[i];
    if (!pr.active) continue;
    if (aabbOverlap(p.x, p.y, p.w, p.h, pr.x, pr.y, pr.w, pr.h)) {
      if (p.dashTicks > 0 && pr.kind === 'bolt') {
        pr.active = false;
        state.bossProjectiles.splice(i, 1);
        awardScore(state, 90);
        if (collectEvents) {
          events.push({
            type: 'crate_hit',
            x: fromFP(pr.x + (pr.w >> 1)),
            y: fromFP(pr.y + (pr.h >> 1)),
            speed: 8,
          });
        }
      } else {
        pr.active = false;
        state.bossProjectiles.splice(i, 1);
        damagePlayer(state, false, events, collectEvents);
        if (state.gameOver !== 0) return events;
      }
    } else if (pr.nearMissCd === 0 && p.invulnTicks === 0) {
      const gap = aabbGapDist(p.x, p.y, p.w, p.h, pr.x, pr.y, pr.w, pr.h);
      if (gap > 0 && gap <= toFP(16)) {
        pr.nearMissCd = 45;
        recordClutch(
          state,
          'NEAR_MISS',
          pr.kind === 'shockwave' ? 'WAVE HOP' : 'BOLT GRAZE',
          `${fromFP(gap).toFixed(1)}px gap`,
          150,
          gap <= toFP(7) ? 3 : 2,
          events,
          collectEvents,
          pr.x + (pr.w >> 1),
          pr.y + (pr.h >> 1)
        );
      }
    }
  }

  // 10. Pit fall check
  if (p.y > PIT_KILL_Y_FP) {
    damagePlayer(state, true, events, collectEvents);
    if (state.gameOver !== 0) return events;
  }

  // 11. Goal gate completion check (remains sealed while boss monster is alive)
  const g = state.goal;
  const goalLocked = state.boss !== null && state.boss.alive;
  if (!goalLocked && aabbOverlap(p.x, p.y, p.w, p.h, g.x, g.y, g.w, g.h)) {
    state.victory = 1;
    state.sector = 4;
    const speedBonus = Math.max(200, 3200 - state.tick);
    const hpBonus = p.hp * 500;
    const bonus = speedBonus + hpBonus;
    state.finishBonus = bonus;
    state.score += bonus;
    if (p.hp === 1) {
      recordClutch(
        state,
        'LAST_HP',
        '1 HP FINISH',
        'clutch clear',
        400,
        3,
        events,
        collectEvents,
        g.x + (g.w >> 1),
        g.y + (g.h >> 1),
        true
      );
    }
    if (collectEvents) {
      events.push({
        type: 'victory',
        x: fromFP(g.x + (g.w >> 1)),
        y: fromFP(g.y + (g.h >> 1)),
        score: state.score,
        bonus,
      });
    }
  }

  return events;
}

export function cloneState(s: SimState): SimState {
  return {
    ...s,
    player: { ...s.player, slashHitIds: [...s.player.slashHitIds] },
    platforms: s.platforms.map((pl) => ({ ...pl })),
    crates: s.crates.map((c) => ({ ...c })),
    springs: s.springs.map((sp) => ({ ...sp })),
    hazards: s.hazards.map((hz) => ({ ...hz })),
    drones: s.drones.map((d) => ({ ...d })),
    shards: s.shards.map((sh) => ({ ...sh })),
    checkpoints: s.checkpoints.map((cp) => ({ ...cp })),
    boss: s.boss ? { ...s.boss } : null,
    bossProjectiles: s.bossProjectiles.map((pr) => ({ ...pr })),
    goal: { ...s.goal },
    clutches: s.clutches.map((cl) => ({ ...cl })),
  };
}

export function serializeState(s: SimState): string {
  return JSON.stringify(s);
}

export function deserializeState(raw: string): SimState {
  return JSON.parse(raw) as SimState;
}

/**
 * Computes an exact order-sensitive FNV-1a 32-bit digest over every authoritative integer field.
 */
export function hashState(s: SimState): number {
  let h = FNV_OFFSET;
  h = hashMixInt(h, SIM_VERSION);
  h = hashMixInt(h, s.tick);
  h = hashMixInt(h, s.seed);
  h = hashMixInt(h, s.rngState);
  h = hashMixInt(h, s.scenario);
  h = hashMixInt(h, s.gameOver);
  h = hashMixInt(h, s.victory);
  h = hashMixInt(h, s.hitstopTicks);
  h = hashMixInt(h, s.score);
  h = hashMixInt(h, s.comboHeat);
  h = hashMixInt(h, s.multiplier);
  h = hashMixInt(h, s.comboTimer);
  h = hashMixInt(h, s.sector);
  h = hashMixInt(h, s.maxX);
  h = hashMixInt(h, s.kills);
  h = hashMixInt(h, s.crateKills);
  h = hashMixInt(h, s.pogos);
  h = hashMixInt(h, s.bindsUsed);
  h = hashMixInt(h, s.shardsTaken);
  h = hashMixInt(h, s.clutchCount);
  h = hashMixInt(h, s.clutchScore);
  h = hashMixInt(h, s.jumps);
  h = hashMixInt(h, s.coyoteJumps);
  h = hashMixInt(h, s.wallJumps);
  h = hashMixInt(h, s.dashes);
  h = hashMixInt(h, s.hitsTaken);

  const p = s.player;
  h = hashMixInt(h, p.x);
  h = hashMixInt(h, p.y);
  h = hashMixInt(h, p.vx);
  h = hashMixInt(h, p.vy);
  h = hashMixInt(h, p.facing);
  h = hashMixInt(h, p.grounded ? 1 : 0);
  h = hashMixInt(h, p.onWall);
  h = hashMixInt(h, p.wallCoyoteTicks);
  h = hashMixInt(h, p.wallJumpLockTicks);
  h = hashMixInt(h, p.coyoteTicks);
  h = hashMixInt(h, p.jumpBufferTicks);
  h = hashMixInt(h, p.dashBufferTicks);
  h = hashMixInt(h, p.slashBufferTicks);
  h = hashMixInt(h, p.prevJumpHeld);
  h = hashMixInt(h, p.prevDashHeld);
  h = hashMixInt(h, p.prevSlashHeld);
  h = hashMixInt(h, p.prevBindHeld);
  h = hashMixInt(h, p.dashTicks);
  h = hashMixInt(h, p.dashCooldown);
  h = hashMixInt(h, p.airDashReady ? 1 : 0);
  h = hashMixInt(h, p.slashTicks);
  h = hashMixInt(h, p.slashCooldown);
  h = hashMixInt(h, p.slashDir);
  h = hashMixInt(h, p.bindTicks);
  h = hashMixInt(h, p.silk);
  h = hashMixInt(h, p.invulnTicks);
  h = hashMixInt(h, p.supportPlatformId);
  h = hashMixInt(h, p.hp);
  h = hashMixInt(h, p.maxHp);
  h = hashMixInt(h, p.spawnX);
  h = hashMixInt(h, p.spawnY);

  for (let i = 0; i < s.platforms.length; i++) {
    const pl = s.platforms[i];
    if (pl.kind === 'moving' || pl.kind === 'crumble') {
      h = hashMixInt(h, pl.x);
      h = hashMixInt(h, pl.y);
      h = hashMixInt(h, pl.phase);
      h = hashMixInt(h, pl.crumbleState);
      h = hashMixInt(h, pl.crumbleTimer);
    }
  }

  for (let i = 0; i < s.crates.length; i++) {
    const c = s.crates[i];
    h = hashMixInt(h, c.active ? 1 : 0);
    h = hashMixInt(h, c.x);
    h = hashMixInt(h, c.y);
    h = hashMixInt(h, c.vx);
    h = hashMixInt(h, c.vy);
  }

  for (let i = 0; i < s.hazards.length; i++) {
    const hz = s.hazards[i];
    h = hashMixInt(h, hz.x);
    h = hashMixInt(h, hz.y);
    h = hashMixInt(h, hz.phase);
    h = hashMixInt(h, hz.active ? 1 : 0);
  }

  for (let i = 0; i < s.drones.length; i++) {
    const d = s.drones[i];
    h = hashMixInt(h, d.alive ? 1 : 0);
    h = hashMixInt(h, d.x);
    h = hashMixInt(h, d.vx);
  }

  for (let i = 0; i < s.shards.length; i++) {
    h = hashMixInt(h, s.shards[i].taken ? 1 : 0);
  }

  for (let i = 0; i < s.checkpoints.length; i++) {
    h = hashMixInt(h, s.checkpoints[i].activated ? 1 : 0);
  }

  if (s.boss) {
    const b = s.boss;
    h = hashMixInt(h, b.alive ? 1 : 0);
    h = hashMixInt(h, b.engaged ? 1 : 0);
    h = hashMixInt(h, b.hp);
    h = hashMixInt(h, b.phase);
    h = hashMixInt(h, bossActionCode(b.action));
    h = hashMixInt(h, b.actionTimer);
    h = hashMixInt(h, b.attackIndex);
    h = hashMixInt(h, b.x);
    h = hashMixInt(h, b.y);
    h = hashMixInt(h, b.vx);
    h = hashMixInt(h, b.vy);
    h = hashMixInt(h, b.facing);
    h = hashMixInt(h, b.invulnTicks);
    h = hashMixInt(h, b.crateRespawnTimer);
    h = hashMixInt(h, b.shotsRemaining);
  }

  for (let i = 0; i < s.bossProjectiles.length; i++) {
    const pr = s.bossProjectiles[i];
    h = hashMixInt(h, pr.id);
    h = hashMixInt(h, pr.x);
    h = hashMixInt(h, pr.y);
    h = hashMixInt(h, pr.vx);
    h = hashMixInt(h, pr.lifeTicks);
  }

  for (let i = 0; i < s.clutches.length; i++) {
    const cl = s.clutches[i];
    h = hashMixInt(h, cl.tick);
    h = hashMixInt(h, cl.points);
  }

  return h >>> 0;
}
