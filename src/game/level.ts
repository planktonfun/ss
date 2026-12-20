import { buildRoute, pickStartFloor } from './routes';
import { nextRng, normalizeSeed, rngRange, toFP } from './fixed';
import {
  BossProjectile,
  BossState,
  CRATE_SIZE_FP,
  Checkpoint,
  Crate,
  Drone,
  FLOOR_Y,
  GoalGate,
  Hazard,
  LEVEL_H,
  LEVEL_W,
  MAX_HP,
  MAX_SILK,
  MULTI_LEVEL_H,
  MULTI_PIT_Y,
  PLAYER_H_FP,
  PLAYER_W_FP,
  Platform,
  SPRING_VEL_FP,
  ScenarioId,
  Scenery,
  SIM_VERSION,
  Shard,
  SimState,
  SpringPad,
} from './types';

function makePlayer(xPx: number, yPx: number) {
  const x = toFP(xPx);
  const y = toFP(yPx);
  return {
    x,
    y,
    w: PLAYER_W_FP,
    h: PLAYER_H_FP,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    onWall: 0,
    lastWallDir: 0,
    wallCoyoteTicks: 0,
    wallJumpLockTicks: 0,
    wallChain: 0,
    coyoteTicks: 0,
    jumpBufferTicks: 0,
    dashBufferTicks: 0,
    slashBufferTicks: 0,
    prevJumpHeld: 0,
    prevDashHeld: 0,
    prevSlashHeld: 0,
    prevBindHeld: 0,
    dashTicks: 0,
    dashCooldown: 0,
    dashDirX: 256,
    dashDirY: 0,
    airDashReady: true,
    slashWindupTicks: 0,
    slashTicks: 0,
    slashMaxTicks: 6,
    slashCooldown: 0,
    slashDir: 0 as const,
    slashComboStep: 0,
    slashComboWindowTicks: 0,
    slashAttackKind: 'needle_thrust' as const,
    slashHitIds: [] as number[],
    skill: 0 as const,
    silkLine: null,
    chargedTicks: 0,
    skillSwapCancelTicks: 0,
    skillSwapFlashTicks: 0,
    pendingSwapCancelBonus: 0,
    bindTicks: 0,
    silk: 4,
    maxSilk: MAX_SILK,
    dropThroughTicks: 0,
    invulnTicks: 0,
    supportPlatformId: 0,
    airTicks: 0,
    peakFallVy: 0,
    maxAirY: y,
    pendingDashSave: false,
    pendingDashSaveY: y,
    clutchCooldown: 0,
    runCycle: 0,
    spawnX: x,
    spawnY: y,
    hp: MAX_HP,
    maxHp: MAX_HP,
  };
}

export function createTitan(id: number, startAttack: number, floorY = 424): BossState {
  const bw = 78;
  const bh = 84;
  return {
    id,
    name: 'MOSS TITAN',
    x: toFP(2490),
    y: toFP(floorY - bh),
    w: toFP(bw),
    h: toFP(bh),
    vx: 0,
    vy: 0,
    facing: -1,
    hp: 16,
    maxHp: 16,
    phase: 1,
    alive: true,
    engaged: false,
    action: 'idle',
    actionTimer: 36,
    attackIndex: startAttack,
    invulnTicks: 0,
    hitFlashTicks: 0,
    grounded: true,
    arenaMinX: toFP(1874),
    arenaMaxX: toFP(2688),
    floorY: toFP(floorY),
    targetX: toFP(2200),
    gearAngle: 0,
    crateRespawnTimer: 0,
    nearMissCd: 0,
    nextProjId: 9000,
    shotsRemaining: 0,
    warden: false,
    engageX: toFP(1858),
  };
}

function createWarden(id: number, startAttack: number, arenaY = 424): BossState {
  const bw = 74;
  const bh = 80;
  return {
    id,
    name: 'SPORE WARDEN',
    x: toFP(2380),
    y: toFP(arenaY - bh),
    w: toFP(bw),
    h: toFP(bh),
    vx: 0,
    vy: 0,
    facing: -1,
    hp: 20,
    maxHp: 20,
    phase: 1,
    alive: true,
    engaged: false,
    action: 'idle',
    actionTimer: 54,
    attackIndex: startAttack,
    invulnTicks: 0,
    hitFlashTicks: 0,
    grounded: true,
    arenaMinX: toFP(1880),
    arenaMaxX: toFP(2720),
    floorY: toFP(arenaY),
    targetX: toFP(2280),
    gearAngle: 0,
    crateRespawnTimer: 0,
    nearMissCd: 0,
    nextProjId: 9000,
    shotsRemaining: 0,
    warden: true,
    engageX: toFP(1808),
  };
}

export function createInitialState(seed: number, scenario: ScenarioId = 0, room = 1, simVersion = SIM_VERSION): SimState {
  const cleanSeed = Math.abs(Math.trunc(seed)) % 999999 || 4821;
  // Room generation uses only the run seed and room index, never the time spent playing.
  let rng = normalizeSeed(scenario === 12 ? cleanSeed ^ Math.imul(room, 0x9e3779b9) : cleanSeed);
  const rand = (min: number, max: number): number => {
    rng = nextRng(rng);
    return rngRange(rng, min, max);
  };

  let nextId = 1;
  const platforms: Platform[] = [];
  const crates: Crate[] = [];
  const springs: SpringPad[] = [];
  const hazards: Hazard[] = [];
  const drones: Drone[] = [];
  const shards: Shard[] = [];
  const checkpoints: Checkpoint[] = [];

  const addSolid = (x: number, y: number, w: number, h: number) => {
    platforms.push({
      id: nextId++,
      kind: 'solid',
      x: toFP(x),
      y: toFP(y),
      w: toFP(w),
      h: toFP(h),
      baseX: toFP(x),
      baseY: toFP(y),
      dx: 0,
      dy: 0,
      axis: 'x',
      amp: 0,
      phase: 0,
      speed: 0,
      crumbleState: 0,
      crumbleTimer: 0,
    });
  };

  const addOneway = (x: number, y: number, w: number) => {
    platforms.push({
      id: nextId++,
      kind: 'oneway',
      x: toFP(x),
      y: toFP(y),
      w: toFP(w),
      h: toFP(12),
      baseX: toFP(x),
      baseY: toFP(y),
      dx: 0,
      dy: 0,
      axis: 'x',
      amp: 0,
      phase: 0,
      speed: 0,
      crumbleState: 0,
      crumbleTimer: 0,
    });
  };

  const addMoving = (
    x: number,
    y: number,
    w: number,
    h: number,
    axis: 'x' | 'y',
    ampPx: number,
    speed: number,
    phase = 0
  ) => {
    platforms.push({
      id: nextId++,
      kind: 'moving',
      x: toFP(x),
      y: toFP(y),
      w: toFP(w),
      h: toFP(h),
      baseX: toFP(x),
      baseY: toFP(y),
      dx: 0,
      dy: 0,
      axis,
      amp: toFP(ampPx),
      phase: phase & 1023,
      speed,
      crumbleState: 0,
      crumbleTimer: 0,
    });
  };

  const addCrumble = (x: number, y: number, w: number) => {
    platforms.push({
      id: nextId++,
      kind: 'crumble',
      x: toFP(x),
      y: toFP(y),
      w: toFP(w),
      h: toFP(18),
      baseX: toFP(x),
      baseY: toFP(y),
      dx: 0,
      dy: 0,
      axis: 'x',
      amp: 0,
      phase: 0,
      speed: 0,
      crumbleState: 0,
      crumbleTimer: 0,
    });
  };

  const addCrate = (x: number, floorY: number) => {
    const sz = CRATE_SIZE_FP;
    crates.push({
      id: nextId++,
      x: toFP(x),
      y: toFP(floorY) - sz,
      w: sz,
      h: sz,
      vx: 0,
      vy: 0,
      grounded: true,
      supportPlatformId: 0,
      hitFlash: 0,
      active: true,
    });
  };

  const addSpring = (x: number, floorY: number, power = SPRING_VEL_FP) => {
    springs.push({
      id: nextId++,
      x: toFP(x),
      y: toFP(floorY - 12),
      w: toFP(34),
      h: toFP(12),
      power,
      compressTicks: 0,
    });
  };

  const addSpike = (x: number, floorY: number, w: number, h = 16) => {
    hazards.push({
      id: nextId++,
      kind: 'spike',
      x: toFP(x),
      y: toFP(floorY - h),
      w: toFP(w),
      h: toFP(h),
      baseX: toFP(x),
      baseY: toFP(floorY - h),
      axis: 'x',
      amp: 0,
      phase: 0,
      speed: 0,
      period: 1,
      onTicks: 1,
      warnTicks: 0,
      active: true,
      warning: false,
      spin: 0,
      nearMissCd: 0,
    });
  };

  const addSaw = (
    cx: number,
    cy: number,
    axis: 'x' | 'y',
    ampPx: number,
    speed: number,
    phase = 0,
    size = 30
  ) => {
    const x = cx - size / 2;
    const y = cy - size / 2;
    hazards.push({
      id: nextId++,
      kind: 'saw',
      x: toFP(x),
      y: toFP(y),
      w: toFP(size),
      h: toFP(size),
      baseX: toFP(x),
      baseY: toFP(y),
      axis,
      amp: toFP(ampPx),
      phase: phase & 1023,
      speed,
      period: 1,
      onTicks: 1,
      warnTicks: 0,
      active: true,
      warning: false,
      spin: (phase * 3) & 1023,
      nearMissCd: 0,
    });
  };

  const addLaser = (
    x: number,
    y: number,
    h: number,
    period: number,
    onTicks: number,
    warnTicks: number,
    phase = 0
  ) => {
    const p = ((phase % period) + period) % period;
    hazards.push({
      id: nextId++,
      kind: 'laser',
      x: toFP(x),
      y: toFP(y),
      w: toFP(10),
      h: toFP(h),
      baseX: toFP(x),
      baseY: toFP(y),
      axis: 'y',
      amp: 0,
      phase: p,
      speed: 1,
      period,
      onTicks,
      warnTicks,
      active: p < onTicks,
      warning: p >= period - warnTicks,
      spin: 0,
      nearMissCd: 0,
    });
  };

  const addDrone = (
    x: number,
    floorY: number,
    minX: number,
    maxX: number,
    speedSubpx = 380,
    opts?: { shell?: boolean; respawnMax?: number }
  ) => {
    let tierHp: number;
    if (opts?.shell) {
      // Armored shell foes: 13–16 HP
      tierHp = 13 + rand(0, 3);
    } else {
      // Light husks: 7–10 HP
      tierHp = 7 + (scenario === 9 ? 1 : 0) + rand(0, 3);
    }
    drones.push({
      id: nextId++,
      x: toFP(x),
      y: toFP(floorY - 24),
      w: toFP(26),
      h: toFP(24),
      vx: speedSubpx,
      vy: 0,
      minX: toFP(minX),
      maxX: toFP(maxX),
      floorY: toFP(floorY),
      hp: tierHp,
      maxHp: tierHp,
      poise: 40 + tierHp * 4,
      maxPoise: 40 + tierHp * 4,
      staggerTicks: 0,
      markTicks: 0,
      launchTicks: 0,
      hitFlashTicks: 0,
      respawnIn: 0,
      respawnMax: opts?.respawnMax ?? 0,
      alive: true,
      nearMissCd: 0,
    });
  };

  const addShard = (x: number, y: number, value = 100, isDashCrystal = false, bloom = false) => {
    const id = nextId++;
    shards.push({
      id,
      x: toFP(x),
      y: toFP(y),
      value,
      taken: false,
      spin: (id * 113) & 1023,
      isDashCrystal,
      bloom,
    });
  };

  const addCheckpoint = (sector: number, x: number, floorY: number) => {
    checkpoints.push({
      id: nextId++,
      sector,
      x: toFP(x),
      y: toFP(floorY),
      activated: false,
      animTicks: 0,
    });
  };

  let player = makePlayer(84, 380);
  let levelW = LEVEL_W;
  let levelH = LEVEL_H;
  let pitY = 568;
  let startFloor = 1;
  let goalFloor = 1;
  let goal: GoalGate = { x: toFP(3940), y: toFP(268), w: toFP(44), h: toFP(82) };
  let boss: BossState | null = null;
  const bosses: BossState[] = [];
  const bossProjectiles: BossProjectile[] = [];

  let roomName = '';
  let scenery: Scenery = scenario === 11 ? 'eclipse' : scenario === 10 ? 'orchid' : 'grove';
  const loomBoss = scenario === 12 && room % 5 === 0;
  if (simVersion >= 7 && (scenario === 0 || (scenario >= 5 && scenario <= 8) || scenario === 12)) {
    levelH = MULTI_LEVEL_H;
    pitY = MULTI_PIT_Y;
    const route = loomBoss ? null : buildRoute({
      rand, addSolid, addOneway, addCrumble, addMoving, addCrate, addSpring, addDrone,
      addSpike, addSaw, addLaser, addShard, addCheckpoint,
    }, scenario, cleanSeed, room);
    if (route) {
      scenery = route.scenery;
      roomName = route.name;
      startFloor = route.startFloor;
      goalFloor = route.goalFloor;
      player = makePlayer(74, FLOOR_Y[startFloor] - 30);
    } else {
      startFloor = pickStartFloor(cleanSeed, scenario, room);
      const bossChoices = [1, 2, 3].filter((f) => f !== startFloor);
      goalFloor = bossChoices[rand(0, 1)];
      player = makePlayer(74, FLOOR_Y[startFloor] - 30);
    }
    if (scenario === 6 || scenario === 7) player.hp = player.maxHp = 4;

    if (scenario === 8 || loomBoss) {
      let entry = route ? route.edge + 164 : 332;
      let vaultY = route ? route.floor + 14 : FLOOR_Y[goalFloor] + 14;
      if (route) {
        addCheckpoint(3, entry - 76, vaultY);
      } else {
        const startY = FLOOR_Y[startFloor];
        addSolid(0, -1200, 28, MULTI_LEVEL_H + 1200);
        addShard(154, startY - 36, 160, true);
        // Short climb or drop vestibule from random startFloor directly into the boss vault floor
        if (goalFloor > startFloor) {
          addSolid(0, startY, 240, startFloor === 1 ? MULTI_LEVEL_H - startY : 24);
          addSpring(154, startY);
          addOneway(88, startY - 78, 84);
          if (goalFloor - startFloor === 2) {
            addOneway(20, startY - 154, 84);
            addOneway(100, FLOOR_Y[2] - 42, 88);
            addSpring(132, FLOOR_Y[2] - 42);
            addOneway(26, FLOOR_Y[2] - 122, 84);
          }
          addSolid(220, vaultY, 32, MULTI_LEVEL_H - vaultY);
          entry = 330;
        } else {
          addSolid(0, startY, 162, 24);
          addSolid(274, -1200, 34, vaultY - 72 + 1200);
          addOneway(170, (startY + vaultY) >> 1, 92);
          entry = 320;
        }
      }
      levelW = entry + 962;
      const warden = loomBoss && rand(0, 1) === 1;
      const base = warden ? createWarden(nextId++, 1, vaultY) : createTitan(nextId++, rand(0, 1), vaultY);
      const hp = loomBoss ? Math.min(18, 8 + 2 * Math.floor(room / 5)) : base.maxHp;
      bosses.push({
        ...base, x: toFP(entry + rand(510, 665)), targetX: toFP(entry + 400),
        engageX: toFP(entry), arenaMinX: toFP(entry + 16), arenaMaxX: toFP(entry + 830),
        hp, maxHp: hp,
      });
      if (loomBoss) {
        roomName = warden ? 'Spore Warden' : 'Moss Titan';
        scenery = warden ? 'orchid' : 'eclipse';
      }
      addSolid(entry - 110, vaultY, 1072, MULTI_LEVEL_H - vaultY);
      if (!loomBoss) addCheckpoint(4, entry + 44, vaultY);
      addSpring(entry + 76, vaultY);
      addSpring(entry + 754, vaultY);
      const height = vaultY - rand(78, 121);
      addOneway(entry + 142, height, 128);
      addOneway(entry + 602, vaultY * 2 - 204 - height, 128);
      if (rand(0, 1)) addOneway(entry + 356, Math.max(54, vaultY - 200), 151);
      else addOneway(entry + rand(287, 435), Math.max(66, vaultY - 169), 134);
      addShard(entry + 428, Math.max(32, vaultY - 239), 210, true);
      addCrate(entry + 250, vaultY);
      addCrate(entry + 402, vaultY);
      goal = { x: toFP(entry + 866), y: toFP(vaultY - 84), w: toFP(46), h: toFP(84) };
    } else if (route) {
      const exit = route.edge + 56;
      levelW = exit + 268;
      addSolid(exit, route.floor, 268, MULTI_LEVEL_H - route.floor);
      goal = { x: toFP(exit + 186), y: toFP(route.floor - 84), w: toFP(46), h: toFP(84) };
      addShard(exit + 92, route.floor - 48, 150);
    }
    addSolid(levelW - 28, -1200, 140, MULTI_LEVEL_H + 1200);
  } else if (scenario === 0) {
    // TL6 layouts below remain available for saved runs and takeovers.
    // Seeded, verified-reachable 4-sector architectural test course
    const j1 = rand(-18, 18);
    const j2 = rand(-20, 16);
    const j3 = rand(-18, 18);
    const j4 = rand(-16, 16);
    const pSaw1 = rand(0, 1023);
    const pMov1 = rand(0, 1023);
    const pLas1 = rand(30, 120);
    const pSaw2 = rand(0, 1023);
    const pMov2 = rand(0, 1023);
    const pMov3 = (pMov2 + 340) & 1023;
    const pLas2 = rand(40, 130);

    // Left start wall
    addSolid(0, 60, 28, 480);

    // ── SECTOR 1 (0 .. 1040): Immediate momentum, physics crate KO, coyote jump & saw hop ──
    addSolid(0, 410, 435, 130);
    player = makePlayer(74, 380);
    // Welcoming golden shard line & interactive physics crate + drone right in first 2 seconds!
    addShard(138, 390);
    addShard(172, 390);
    addCrate(212, 410);
    addDrone(336, 410, 286, 404, 340);
    // Overhead dash-jump bonus arc
    addShard(458, 326);
    addShard(492, 304);
    addShard(526, 322);

    const s1bY = 382 + j1;
    addSolid(545, s1bY, 240, 540 - s1bY);
    addSpike(636, s1bY, 44, 15); // crisp hop & near-miss invitation
    addOneway(592, s1bY - 94, 132);
    addShard(628, s1bY - 120, 150);
    addShard(686, s1bY - 120, 150);
    addSpring(732, s1bY);

    // Floating saw patrolling the gap between Sector 1 and Sector 2
    addSaw(842, s1bY - 36, 'y', 46, 8 + rand(0, 3), pSaw1, 28);
    addShard(842, s1bY - 140, 150, true); // teal dash crystal!

    // ── SECTOR 2 (1040 .. 2080): Moving carriages, Newton-cradle crates & laser gate ──
    const s2aY = 388;
    addSolid(905, s2aY, 290, 540 - s2aY);
    addCheckpoint(2, 956, s2aY);
    addDrone(1090, s2aY, 1015, 1164, 360 + rand(0, 60));
    addShard(1090, s2aY - 68);

    // Horizontal moving carriage carrying player across foundry pit
    const s2mY = 358 + j2;
    addMoving(1276, s2mY, 128, 20, 'x', 58, 6, pMov1);
    addShard(1340, s2mY - 46, 120);
    // Low safety step-stone with spring for clutch pit saves!
    addOneway(1290, 466, 98);
    addSpring(1322, 466);

    // Crate-chain foundry deck (2 physics crates aligned in front of a patrol drone!)
    const s2bY = 356 + Math.trunc(j2 / 2);
    addSolid(1480, s2bY, 332, 540 - s2bY);
    addCrate(1524, s2bY);
    addCrate(1564, s2bY);
    addDrone(1690, s2bY, 1624, 1780, 380);
    addShard(1618, s2bY - 72);
    addShard(1690, s2bY - 72);
    addShard(1760, s2bY - 40);

    // Overhead ceiling anchor + pulsing laser gate between foundry and checkpoint 3
    addSolid(1828, 80, 52, 92);
    addLaser(1849, 172, 232, 144, 42, 32, pLas1);
    addShard(1854, 296, 200, true);

    // ── SECTOR 3 (2080 .. 3100): Crumble sprint, wall-jump shaft & buzzsaw lane ──
    const s3aY = 382;
    addSolid(1902, s3aY, 276, 540 - s3aY);
    addCheckpoint(3, 1956, s3aY);
    addSpike(2052, s3aY, 40, 15);
    addShard(2072, s3aY - 64);

    // Dual crumble plates with deep recovery spring below
    const c1Y = 376 + j3;
    const c2Y = 338 + Math.trunc(j3 / 2);
    addCrumble(2228, c1Y, 102);
    addShard(2279, c1Y - 34);
    addCrumble(2384, c2Y, 102);
    addShard(2435, c2Y - 34);
    addSolid(2290, 472, 134, 68);
    addSpring(2340, 472);

    // Wall-jump architectural tower + spring floor access
    addSolid(2522, 412, 176, 128);
    addSpring(2556, 412);
    addSolid(2538, 152, 32, 196); // left wall-kick pillar
    addSolid(2688, 224, 34, 236); // right wall-kick pillar
    addShard(2628, 286, 150);
    addShard(2628, 214, 150, true);
    addOneway(2570, 196, 118); // upper reward perch
    addShard(2628, 160, 200);

    // High-energy saw runway coming out of the chimney
    const s3bY = 352;
    addSolid(2722, s3bY, 282, 540 - s3bY);
    addSaw(2862, s3bY - 18, 'x', 76, 9 + rand(0, 2), pSaw2, 28);
    addOneway(2796, s3bY - 88, 134);
    addShard(2832, s3bY - 116);
    addShard(2892, s3bY - 116);

    // ── SECTOR 4 (3100 .. 4080): Chrono Finale — twin carriages, laser, crate finale & Goal ──
    const s4aY = 368;
    addSolid(3044, s4aY, 206, 540 - s4aY);
    addCheckpoint(4, 3092, s4aY);
    addShard(3190, s4aY - 38);

    addMoving(3300, 344 + j4, 108, 20, 'y', 46, 7, pMov2);
    addShard(3354, 270, 150, true);
    addSaw(3448, 304, 'y', 48, 8, pMov3, 28);
    addCrumble(3472, 360, 92);

    // Low safety spring bridge
    addOneway(3378, 468, 118);
    addSpring(3420, 468);

    // Final sprint deck with laser gate, physics crate & guard drone
    addSolid(3582, 82, 48, 88);
    addLaser(3601, 170, 190, 148, 42, 32, pLas2);
    addSolid(3596, 360, 224, 180);
    addCrate(3634, 360);
    addDrone(3740, 360, 3680, 3792, 370);
    addShard(3705, 294, 150);

    // Grand Victory Platform
    addSolid(3858, 350, 222, 190);
    addShard(3888, 314, 200);
    addShard(3914, 298, 200);
    goal = { x: toFP(3948), y: toFP(266), w: toFP(46), h: toFP(84) };
    // Right boundary wall
    addSolid(4052, 60, 28, 480);
  } else if (scenario === 5 || scenario === 6 || scenario === 7) {
    // Three authored, increasingly punishing four-sector courses. All gaps have
    // a jump, dash, spring, carriage, or recovery route, even on the brutal tier.
    const d = scenario - 4;
    const firstEnd = 345 - d * 6;
    const firstLanding = 442 + d * 14;
    const secondEnd = 746 - d * 10;
    const secondLanding = 840 + d * 15;
    const landingY = 388 + rand(-6, 6);
    const carriageY = 350 + rand(-8, 8);
    const foundryY = 364 + rand(-7, 7);
    const sawPhase = rand(0, 1023);
    const railPhase = rand(0, 1023);
    const laserPhase = rand(28, 95);

    addSolid(0, 60, 28, 480);
    addSolid(0, 410, firstEnd, 130);
    player = makePlayer(74, 380);
    if (d >= 2) {
      player.hp = 4;
      player.maxHp = 4;
    }
    addShard(134, 389);
    addShard(172, 389);
    addCrate(208, 410);
    addDrone(290, 410, 265, firstEnd - 8, 330 + d * 40);
    if (d >= 3) addSpike(266, 410, 25, 14);
    addShard(firstEnd + 38, 304, 150);
    addShard(firstEnd + 76, 285, 150, true);

    // Sector 1: a wider opening gap, a low saw patrol, and an exposed spring.
    addSolid(firstLanding, landingY, secondEnd - firstLanding, 540 - landingY);
    addOneway(firstLanding + 34, landingY - 100, 106 - d * 5);
    addShard(firstLanding + 76, landingY - 128, 160);
    addSpike(firstLanding + 114, landingY, 32 + d * 5);
    addSaw(secondEnd - 62, landingY - 58, 'y', 26 + d * 5, 8 + d, sawPhase, 27);
    addSpring(secondEnd - 55, landingY);
    addShard(secondEnd + 46, landingY - 137, 150, true);
    if (d === 3) addCrumble(secondEnd - 78, landingY - 94, 70);

    // Sector 2: the beam gate sits just past the checkpoint; the long
    // moving carriage is the intended route above a forgiving recovery spring.
    addSolid(secondLanding, 370, 282, 170);
    addCheckpoint(2, secondLanding + 46, 370);
    addDrone(secondLanding + 115, 370, secondLanding + 80, secondLanding + 182, 380 + d * 45);
    addShard(secondLanding + 122, 302);
    addOneway(secondLanding + 160, 276, 102);
    addLaser(secondLanding + 226, 176, 194, 150 - d * 8, 44 + d * 5, 34, laserPhase);
    addShard(secondLanding + 232, 272, 200, true);
    addMoving(1220 + d * 4, carriageY, 128 - d * 9, 20, 'x', 48 + d * 6, 6 + d, railPhase);
    addOneway(1280, 472, 103);
    addSpring(1316, 472);
    addShard(1280, carriageY - 46, 140);
    addShard(1355, carriageY - 114, 160, true);

    // Sector 2 foundry: crates can be launched into an aggressive drone;
    // alternate high route crosses via a one-way brass beam.
    addSolid(1455 + d * 4, foundryY, 305 - d * 8, 540 - foundryY);
    addCrate(1500 + d * 4, foundryY);
    addCrate(1538 + d * 4, foundryY);
    addDrone(1652, foundryY, 1625, 1730, 390 + d * 35);
    addOneway(1582, foundryY - 96, 117);
    addShard(1628, foundryY - 123, 175);
    if (d >= 2) addSpike(1696, foundryY, 28 + d * 4);
    addShard(1778, 288, 160);
    if (d >= 3) addLaser(1794, 180, 195, 134, 55, 30, rand(24, 72));

    // Sector 3: two timed crumble transfers and an optional spring pit save.
    addSolid(1840, 382, 277 - d * 7, 158);
    addCheckpoint(3, 1886, 382);
    addShard(1990, 323);
    addSpike(2048, 382, 32 + d * 5);
    addCrumble(2180 + d * 6, 378 + rand(-6, 6), 94 - d * 5);
    addShard(2230, 336);
    addCrumble(2330 + d * 7, 344 + rand(-7, 7), 86 - d * 5);
    addShard(2372, 303, 180, true);
    addSolid(2260, 474, 140, 66);
    addSpring(2316, 474);
    if (d >= 2) addSaw(2398, 424, 'x', 37, 9 + d, rand(0, 1023), 26);

    // Sector 3 wall chimney: the left pillar must be spring-assisted or
    // wall-jumped. A higher one-way beam rewards a deliberate upper route.
    addSolid(2498, 412, 210, 128);
    addSpring(2524, 412);
    addSolid(2590, 228 + d * 6, 34, 184 - d * 6);
    addOneway(2633, 234, 85);
    addShard(2674, 200, 200, true);
    addSolid(2758, 364, 250 - d * 5, 176);
    addSaw(2872, 338, 'x', 46 + d * 12, 9 + d, rand(0, 1023), 29);
    addOneway(2815, 274, 132);
    addShard(2868, 246, 175);
    if (d >= 3) addSpike(2938, 364, 29);

    // Sector 4: moving carriage, collapsing transfer, then a tight
    // laser/crate finale. The low recovery beam prevents softlocks.
    addSolid(3040, 370, 218 - d * 7, 170);
    addCheckpoint(4, 3080, 370);
    addShard(3170, 331);
    if (d >= 2) addSpike(3192, 370, 28);
    addMoving(3305 + d * 4, 347, 112 - d * 7, 20, 'y', 43 + d * 9, 7 + d, rand(0, 1023));
    addOneway(3380, 471, 112);
    addSpring(3415, 471);
    addShard(3360, 265, 180, true);
    addSaw(3455, 295, 'y', 41 + d * 8, 9 + d, rand(0, 1023), 28);
    addCrumble(3505 + d * 5, 362, 85 - d * 5);
    addShard(3540, 316, 180);
    addSolid(3615, 354, 216, 186);
    addLaser(3647, 184, 170, 145 - d * 8, 43 + d * 6, 32, rand(20, 95));
    addCrate(3690, 354);
    addDrone(3760, 354, 3725, 3806, 380 + d * 30);
    addShard(3780, 292, 200);
    addSolid(3875, 350, 205, 190);
    addShard(3900, 307, 200);
    goal = { x: toFP(3960), y: toFP(266), w: toFP(46), h: toFP(84) };
    addSolid(4052, 60, 28, 480);
  } else if (scenario === 11 && simVersion >= 7) {
    // One camera-wide fight. The Warden hovers over the ground lane, so
    // players can reach it by using the spring, swinging, or parrying.
    const floor = 424;
    const entry = rand(650, 840);
    levelW = entry + 962;
    player = makePlayer(72, 394);
    addSolid(0, 0, 28, 540);
    addSolid(0, floor, 360, 116);
    const guard = rand(0, 2);
    if (guard === 0) addCrate(198, floor);
    if (guard === 1) {
      addOneway(172, 322, 110);
      addShard(218, 284, 155, true);
    }
    addDrone(guard === 2 ? 163 : 270, floor, guard === 2 ? 140 : 240, 332, 340);
    addShard(146, 390);
    addCheckpoint(2, 325, floor);
    const crossing = rand(0, 2);
    if (crossing === 0) {
      addCrumble(416, 374, 102);
      addShard(465, 330, 150, true);
    } else if (crossing === 1) {
      addSpring(307, floor);
      addOneway(422, 302, 178);
      addShard(510, 260, 150, true);
    } else {
      addMoving(414, 380, 134, 20, 'y', 35, 6, rand(0, 1023));
      addShard(480, 292, 160, true);
    }
    addSolid(entry - 98, floor, 1060, 116);
    addCheckpoint(3, entry - 54, floor);
    addSolid(entry + 934, -256, 28, 796);
    goal = { x: toFP(entry + 866), y: toFP(340), w: toFP(46), h: toFP(84) };

    const perch = rand(0, 2);
    const leftY = 307 + 18 * perch;
    const rightY = 338 - 16 * perch;
    addSpring(entry + 74, floor);
    addSpring(entry + 776, floor);
    addOneway(entry + 130, leftY, 124);
    addOneway(entry + 630, rightY, 138);
    if (perch === 0) addOneway(entry + rand(326, 420), 246, 142);
    else if (perch === 1) addOneway(entry + 366, 210, 168);
    else {
      addCrumble(entry + 300, 251, 105);
      addCrumble(entry + 490, 234, 105);
    }
    addShard(entry + 196, leftY - 38, 160);
    addShard(entry + 440, 165, 210, true);
    addShard(entry + 690, rightY - 38, 160);
    addCrate(entry + rand(210, 282), floor);
    addCrate(entry + rand(345, 401), floor);

    const arena = { engageX: toFP(entry), arenaMinX: toFP(entry + 16), arenaMaxX: toFP(entry + 830) };
    const titan = {
      ...createTitan(nextId++, rand(0, 1)), ...arena, hp: 14, maxHp: 14,
      x: toFP(entry + rand(480, 580)), targetX: toFP(entry + 400),
    };
    const warden = {
      ...createWarden(nextId++, 1), ...arena, hp: 10, maxHp: 10,
      x: toFP(entry + (rand(0, 1) ? 640 : 310)), y: toFP(179),
      floorY: toFP(floor), grounded: false, nextProjId: 19000,
    };
    bosses.push(titan, warden);
  } else if (scenario === 8 || scenario === 11) {
    // LV05 — COLOSSUS: Punchy 3-sector vault approach leading into a locked
    // multi-phase deterministic boss monster arena ("IRONCLAD COLOSSUS MK-V").
    levelW = 2820;
    const j1 = rand(-10, 10);
    const j2 = rand(-12, 12);
    const pMov1 = rand(0, 1023);
    const pSaw1 = rand(0, 1023);
    const pLas1 = rand(24, 96);
    const startAttack = rand(0, 1);

    // Left boundary wall
    addSolid(0, 60, 28, 480);

    if (scenario === 11) {
      // A flat dueling floor with two escape routes above the Warden's volleys.
      player = makePlayer(72, 394);
      addSolid(0, 424, 1440, 116);
      addShard(180, 395);
      addDrone(295, 424, 240, 376);
      addCheckpoint(2, 488, 424);
      addOneway(558, 322, 146);
      addOneway(1100, 322, 146);
      addShard(630, 282, 160);
      addShard(900, 236, 200, true);
      addShard(1172, 282, 160);
      addCheckpoint(3, 1384, 424);
      addCrumble(1510, 388, 100);
      addShard(1560, 346, 220, true);
      addSolid(1680, 424, 110, 116);
      addShard(1735, 385);
    } else {
      // ── SECTOR 1 (0 .. 520): APPROACH — immediate crate-KO warm-up ──
      addSolid(0, 410, 405, 130);
      player = makePlayer(72, 380);
      addShard(134, 390, 120);
      addShard(168, 390, 120);
      addCrate(204, 410);
      addDrone(328, 410, 276, 388, 390);
      addShard(466, 304, 160, true);

      // ── SECTOR 2 (520 .. 1340): ANTECHAMBER — spike hop, carriage & laser gate ──
      const s2Y = 384 + j1;
      addSolid(524, s2Y, 248, 540 - s2Y);
      addCheckpoint(2, 568, s2Y);
      addSpike(646, s2Y, 38, 15);
      addShard(665, s2Y - 68, 140);
      addSpring(720, s2Y);

      addMoving(842, 344 + j2, 118, 20, 'x', 50, 7, pMov1);
      addShard(901, 294 + j2, 150);
      addOneway(860, 468, 104);
      addSpring(895, 468);

      addSolid(1042, 370, 268, 170);
      addDrone(1152, 370, 1084, 1236, 400);
      addShard(1156, 302, 150);
      addSolid(1254, 78, 48, 92);
      addLaser(1273, 170, 200, 138, 38, 32, pLas1);
      addShard(1278, 276, 200, true);

      // ── SECTOR 3 (1360 .. 1820): SEALED GATE — crumble step & oscillating saw ──
      addSolid(1366, 380, 176, 160);
      addCheckpoint(3, 1412, 380);
      addShard(1490, 342, 140);

      addCrumble(1592, 366, 94);
      addShard(1639, 326, 160);
      addSaw(1724, 304, 'y', 38, 8, pSaw1, 28);
      addShard(1724, 218, 180, true);
      addOneway(1602, 470, 116);
      addSpring(1644, 470);
    }

    // Heavy architectural archway framing the boss vault entrance
    addSolid(1804, 60, 42, 188);

    // ── SECTOR 4 (1800 .. 2820): THE VAULT — IRONCLAD COLOSSUS MK-V ──
    const floorY = 424;
    addSolid(1790, floorY, 1030, 540 - floorY);
    addCheckpoint(4, 1892, floorY);

    // Arena flanking spring pads for high-arc crown stomps & shockwave escapes
    addSpring(1928, floorY);
    addSpring(2626, floorY);

    // Elevated brass one-way battle perches
    addOneway(1984, 314, 132);
    addOneway(2456, 314, 132);
    addOneway(2204, 232, 164);

    // Vault bonus shards & overhead dash-reset crystal
    addShard(2050, 280, 180);
    addShard(2286, 194, 220, true);
    addShard(2522, 280, 180);

    // Interactive brass physics crates aligned to slam into the boss for 2x damage!
    addCrate(2128, floorY);
    addCrate(2282, floorY);

    if (scenario === 8) {
      boss = createTitan(nextId++, startAttack);
    } else {
      // The first vault ends at the bridge. The Titan takes over after the Warden falls.
      boss = {
        ...createWarden(nextId++, startAttack),
        x: toFP(1050), targetX: toFP(880), hp: 12, maxHp: 12,
        arenaMinX: toFP(470), arenaMaxX: toFP(1260), engageX: toFP(450),
      };
    }

    // Sealed goal gate behind the boss — unlocks when Colossus is defeated!
    goal = { x: toFP(2722), y: toFP(floorY - 84), w: toFP(46), h: toFP(84) };
    addSolid(2792, 60, 28, 480);
  } else if (scenario === 12) {
    // Generate only the current room. Keep every landing within jump range
    // and leave a clear run-up before the gate, even at maximum difficulty.
    const tier = Math.min(6, room - 1);
    const islands = 3 + Math.floor(tier / 2);
    player = makePlayer(72, 380);
    addSolid(0, 60, 28, 480);
    addSolid(0, 410, 400, 130);
    addDrone(275, 410, 208, 355, rand(320, 410));
    addShard(155, 380);
    let edge = 400;
    let floor = 410;
    for (let i = 0; i < islands; i++) {
      const gap = rand(55, 98) + tier * 6;
      const x = edge + gap;
      const width = rand(290, 390);
      const y = rand(Math.max(330, floor - 38), Math.min(435, floor + 46));
      const mid = x + (width >> 1);
      addShard(edge + (gap >> 1), Math.min(y, floor) - 74, 150, i % 2 === 0);
      addSolid(x, y, width, 540 - y);
      addShard(mid, y - 94, 125);
      const kind = rand(0, 4);
      if (kind === 0) {
        addSpike(mid - 20, y, 40 + tier * 3);
      } else if (kind === 1) {
        addSaw(mid, y - 52, 'y', 35, 6 + tier, rand(0, 1023), 26);
      } else if (kind === 2) {
        addLaser(mid, 154, y - 154, 145, 34 + tier * 4, 30, rand(0, 144));
        addSolid(mid - 17, 92, 34, 62);
      } else {
        addDrone(mid, y, x + 80, x + width - 78, rand(340, 414) + tier * 16);
        if (kind === 4) addCrate(x + 56, y);
      }
      if (rand(0, 1)) {
        addOneway(mid - 60, y - 110, 120);
        addShard(mid, y - 145, 175);
      }
      edge = x + width;
      floor = y;
    }
    const exit = edge + 76;
    addSolid(exit, floor, 268, 540 - floor);
    goal = { x: toFP(exit + 186), y: toFP(floor - 84), w: toFP(46), h: toFP(84) };
    // A player sailing over the arch lands in the gate even with Right held.
    levelW = exit + 268;
    addSolid(levelW - 28, -256, 28, 796);
  } else if (scenario === 1) {
    // PHY-04: Coyote time, variable jump height & jump buffer fixture
    levelW = 960;
    addSolid(0, 380, 240, 160);
    addSolid(340, 380, 520, 160);
    player = makePlayer(178, 350);
    goal = { x: toFP(880), y: toFP(296), w: toFP(40), h: toFP(84) };
  } else if (scenario === 2) {
    // PHY-05: Moving platform carry + physics crate dash-launch KO fixture
    levelW = 960;
    addSolid(0, 380, 180, 160);
    addMoving(220, 380, 150, 22, 'x', 52, 8, 0);
    addSolid(410, 380, 480, 160);
    addCrate(540, 380);
    addCrate(576, 380);
    addDrone(690, 380, 650, 790, 200);
    player = makePlayer(260, 350);
    goal = { x: toFP(830), y: toFP(296), w: toFP(40), h: toFP(84) };
  } else if (scenario === 3) {
    // PHY-06: Wall-slide, wall-jump kick, spring pad & air-dash reset fixture
    levelW = 960;
    addSolid(0, 440, 880, 100);
    addSolid(330, 160, 40, 280);
    addSpring(190, 440);
    addOneway(120, 260, 120);
    player = makePlayer(188, 410);
    goal = { x: toFP(780), y: toFP(356), w: toFP(40), h: toFP(84) };
  } else if (scenario === 4) {
    // CLT-07: Controlled near-miss spike + edge-land clutch detection fixture
    levelW = 960;
    addSolid(0, 390, 460, 150);
    addSpike(260, 390, 40, 16);
    addSolid(540, 390, 360, 150);
    player = makePlayer(150, 360);
    goal = { x: toFP(820), y: toFP(306), w: toFP(40), h: toFP(84) };
  } else if (scenario === 9) {
    // scenario === 9 (SLK-13): Silksong Needle Slash + Thorn Pogo + Silk Regen fixture
    levelW = 960;
    addSolid(0, 410, 880, 130);
    addSpike(240, 410, 120, 16);
    addDrone(560, 410, 510, 660, 200);
    addCrate(720, 410);
    player = makePlayer(120, 380);
    player.hp = 3;
    player.silk = 4;
    goal = { x: toFP(820), y: toFP(326), w: toFP(40), h: toFP(84) };
  } else if (scenario === 10) {
    // LV06 — SILKSTORM TRIAL: a dedicated high-Style arena for S → SS → SSS combo chains.
    // Durable husks, armored shell shells, respawning husks and a parryable Spore Warden.
    levelW = 3020;
    const gauntY = 410;
    // Keep the opening practice dummy in place for the scripted SSS lesson.
    // Change the route and enemy formation beyond the first juggle.
    const formation = simVersion === 6 ? 0 : normalizeSeed(cleanSeed) % 4;
    const wave = formation === 0 ? 0 : (normalizeSeed(cleanSeed) >>> 8) % 3;
    const shellY = formation === 0 ? 392 : 410;
    const arenaY = 424;

    addSolid(0, 60, 28, 480);

    // Sector 1: Huey Gauntlet — three durable husk patrols above an overhanging perch
    addSolid(0, gauntY, 985, 540 - gauntY);
    addCheckpoint(2, 122, gauntY);
    addDrone(150, gauntY, 132, 218, 330, { respawnMax: 2 });
    addDrone(330, gauntY, 306, 424, 355, { respawnMax: 2 });
    addDrone(560, gauntY, 505, 640, 380, { respawnMax: 2 });
    if (formation === 0) addOneway(388, 330, 150);
    if (formation === 1) {
      addCrumble(290, 313, 185);
      addOneway(586, 251, 168);
      addSpring(791, gauntY);
    }
    if (formation === 2) {
      addMoving(480, 315, 144, 20, 'x', 98, 6, rand(0, 1023));
      addCrate(675, gauntY);
      addSpike(821, gauntY, 54);
    }
    if (formation === 3) {
      addOneway(382, 306, 128);
      addCrumble(608, 296, 144);
      addDrone(817, gauntY, 741, 926, 416);
    }
    addShard(437, 302, 140);
    addShard(520, 336, 140);
    addShard(660, 378, 140);

    // Forgiving pit-free deck continuation
    addSolid(985, 410, 180, 130);
    addShard(1042, 372, 160);

    // Sector 2: Shell Pair — heavy 13–16 HP armored shells on wide pit-free deck + perches
    addSolid(1150, shellY, 590, 540 - shellY);
    addCheckpoint(3, 1218, shellY);
    addDrone(1330, shellY, 1266, 1410, 345, { shell: true, respawnMax: 1 });
    addDrone(1560, shellY, 1485, 1660, 370, { shell: true, respawnMax: 1 });
    if (formation === 0) {
      addOneway(1248, 314, 132);
      addOneway(1468, 314, 132);
    } else {
      const ledge = rand(1200, 1322);
      addOneway(ledge, shellY - 92, 205);
      addCrumble(ledge + 240, shellY - 153, 155);
      addShard(ledge + 305, shellY - 194, 250, true);
    }
    addShard(1306, 282, 170);
    addShard(1524, 282, 170, true);
    if (wave === 1) {
      addOneway(893, 317, 203);
      addSpike(991, gauntY, 74);
      addShard(1000, 276, 160, true);
    } else if (wave === 2) {
      addDrone(980, gauntY, 922, 1080, 425);
      addCrumble(997, 297, 162);
    } else {
      addSpike(1018, gauntY, 36, 16);
    }
    addShard(1108, 358, 160);

    // Elevated recovery bridge into the warden arena
    addOneway(1530, 292, 132);
    addOneway(1720, 292, 132);
    addShard(1590, 254, 170, true);

    // Sector 3: Warden Arena — parryable Spore Warden with patternless-ish volley-only playbook
    addSolid(1730, arenaY, 1170, 540 - arenaY);
    addCheckpoint(4, 1784, arenaY);

    // Flanking spring pads for mid-air juggles and shock-wave escapes
    addSpring(1850, arenaY);
    addSpring(2530, arenaY);
    if (simVersion === 6 || formation === 0) {
      addOneway(1930, 322, 118);
      addOneway(2450, 322, 118);
    } else {
      addOneway(1930, rand(296, 340), 135);
      addOneway(rand(2250, 2440), 305, 157);
    }
    addShard(2310, 286, 200, true);

    // Arena-entry husk patrol (respawns once after death)
    addDrone(1970, arenaY, 1900, 2080, 360, { respawnMax: 1 });
    if (wave === 1) addCrate(2200, arenaY);
    else addDrone(2230, arenaY, 2140, 2320, 390, { shell: wave === 2, respawnMax: wave === 2 ? 0 : 1 });

    // Sealed goal gate behind the warden — unlocks on Warden KO
    goal = { x: toFP(2818), y: toFP(arenaY - 84), w: toFP(46), h: toFP(84) };
    addSolid(2920, 60, 28, 480);

    boss = createWarden(nextId++, rand(0, 1));
    player = makePlayer(72, 380);
  }

  if (boss) bosses.push(boss);
  return {
    simVersion,
    roomName,
    scenery,
    tick: 0,
    seed: cleanSeed,
    rngState: rng,
    scenario,
    levelW,
    levelH,
    pitY,
    startFloor,
    goalFloor,
    gameOver: 0,
    victory: 0,
    hitstopTicks: 0,
    score: 0,
    comboHeat: 0,
    multiplier: 1,
    comboTimer: 0,
    maxCombo: 1,
    sector: scenario === 12 ? room : 1,
    maxX: player.x,
    kills: 0,
    crateKills: 0,
    pogos: 0,
    bindsUsed: 0,
    shardsTaken: 0,
    totalShards: shards.length,
    jumps: 0,
    coyoteJumps: 0,
    wallJumps: 0,
    dashes: 0,
    hitsTaken: 0,
    clutchCount: 0,
    clutchScore: 0,
    nextClutchId: 1,
    finishBonus: 0,
    styleGauge: 0,
    styleRank: 0,
    styleComboHits: 0,
    styleGraceTicks: 0,
    stylePulseTicks: 0,
    comboActiveTicks: 0,
    lastHitTick: -1,
    styleLastSkill: 0,
    styleLastAttack: -1,
    styleSameCount: 0,
    styleHistory: [-1, -1, -1],
    peakStyleRank: 0,
    peakStyleComboHits: 0,
    player,
    platforms,
    crates,
    springs,
    hazards,
    drones,
    shards,
    checkpoints,
    bosses,
    bossProjectiles,
    goal,
    clutches: [],
  };
}
