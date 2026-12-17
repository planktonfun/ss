import { toFP } from './fixed';

export const SIM_VERSION = 3;
export const TICK_RATE = 60;
export const FIXED_DT_MS = 1000 / TICK_RATE;

// Logical 16:9 viewport (camera window into side-scrolling 2D Moss Grotto course)
export const VIEW_W = 960;
export const VIEW_H = 540;
export const BEZEL_TOP = 10;
export const BEZEL_LEFT = 10;
export const BEZEL_RIGHT = 10;
export const BEZEL_BOTTOM = 10;

export const LEVEL_W = 4080;
export const LEVEL_H = 540;
export const LEVEL_W_FP = toFP(LEVEL_W);
export const LEVEL_H_FP = toFP(LEVEL_H);
export const PIT_KILL_Y_FP = toFP(568);

// Canonical 8-bit per-tick deterministic input mask
export const INPUT_LEFT = 1 << 0;
export const INPUT_RIGHT = 1 << 1;
export const INPUT_UP = 1 << 2;
export const INPUT_DOWN = 1 << 3;
export const INPUT_JUMP = 1 << 4;
export const INPUT_DASH = 1 << 5;
export const INPUT_SLASH = 1 << 6;
export const INPUT_BIND = 1 << 7;
export const INPUT_MASK_ALL = 0xff;

// Deterministic Q24.8 platformer physics constants (1 px = 256 subpixels)
export const MAX_HP = 5;
export const MAX_SILK = 9;
export const BIND_COST = 4;
export const BIND_CHANNEL_TICKS = 16;

export const PLAYER_W_FP = toFP(22);
export const PLAYER_H_FP = toFP(30);

export const RUN_MAX_SPEED_FP = 1340; // nimble Hornet stride
export const GROUND_ACCEL_FP = 178;
export const GROUND_TURN_ACCEL_FP = 285;
export const GROUND_FRICTION_FP = 200;
export const AIR_ACCEL_FP = 124;
export const AIR_TURN_ACCEL_FP = 175;
export const AIR_FRICTION_FP = 44;

export const GRAVITY_RISE_FP = 110;
export const GRAVITY_APEX_FP = 64;
export const GRAVITY_FALL_FP = 166;
export const APEX_VY_THRESHOLD_FP = 430;
export const MAX_FALL_SPEED_FP = 2944;
export const WALL_SLIDE_SPEED_FP = 540;

export const JUMP_VEL_FP = -2720;
export const JUMP_CUT_NUM = 9;
export const JUMP_CUT_DEN = 20;
export const WALL_JUMP_VX_FP = 1640;
export const WALL_JUMP_VY_FP = -2600;
export const WALL_JUMP_LOCK_TICKS = 7;

export const COYOTE_TICKS = 7;
export const WALL_COYOTE_TICKS = 5;
export const JUMP_BUFFER_TICKS = 7;
export const CORNER_CORRECT_FP = toFP(7);

export const DASH_SPEED_FP = 3320;
export const DASH_END_SPEED_FP = 1520;
export const DASH_ACTIVE_TICKS = 10;
export const DASH_COOLDOWN_TICKS = 20;
export const DASH_BUFFER_TICKS = 6;

export const SLASH_ACTIVE_TICKS = 8;
export const SLASH_COOLDOWN_TICKS = 15;
export const SLASH_BUFFER_TICKS = 5;
export const POGO_BOUNCE_VY_FP = -2560;

export const SPRING_VEL_FP = -3620;
export const STOMP_BOUNCE_VY_FP = -2360;

export const CRATE_SIZE_FP = toFP(28);
export const CRATE_GRAVITY_FP = 148;
export const CRATE_FRICTION_FP = 84;
export const CRATE_DASH_IMPULSE_FP = 2920;
export const CRATE_PUSH_MAX_FP = 760;
export const CRATE_KO_SPEED_FP = 860;

export const COMBO_MAX_TIMER = 240;
export const INVULN_AFTER_HIT_TICKS = 84;
export const CRUMBLE_DELAY_TICKS = 28;
export const CRUMBLE_RESPAWN_TICKS = 135;

export const NEAR_MISS_GAP_FP = toFP(18);
export const EDGE_LAND_GRIP_FP = toFP(9);

export type ScenarioId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type PlatformKind = 'solid' | 'oneway' | 'moving' | 'crumble';

export interface Platform {
  id: number;
  kind: PlatformKind;
  x: number;
  y: number;
  w: number;
  h: number;
  baseX: number;
  baseY: number;
  dx: number;
  dy: number;
  axis: 'x' | 'y';
  amp: number;
  phase: number;
  speed: number;
  crumbleState: number;
  crumbleTimer: number;
}

export interface Crate {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  grounded: boolean;
  supportPlatformId: number;
  hitFlash: number;
  active: boolean;
}

export interface SpringPad {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  power: number;
  compressTicks: number;
}

export type HazardKind = 'spike' | 'saw' | 'laser';

export interface Hazard {
  id: number;
  kind: HazardKind;
  x: number;
  y: number;
  w: number;
  h: number;
  baseX: number;
  baseY: number;
  axis: 'x' | 'y';
  amp: number;
  phase: number;
  speed: number;
  period: number;
  onTicks: number;
  warnTicks: number;
  active: boolean;
  warning: boolean;
  spin: number;
  nearMissCd: number;
}

export interface Drone {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  minX: number;
  maxX: number;
  alive: boolean;
  nearMissCd: number;
}

export interface Shard {
  id: number;
  x: number;
  y: number;
  value: number;
  taken: boolean;
  spin: number;
  isDashCrystal: boolean;
}

export interface Checkpoint {
  id: number;
  sector: number;
  x: number;
  y: number;
  activated: boolean;
  animTicks: number;
}

export interface GoalGate {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BossAction =
  | 'idle'
  | 'stalk'
  | 'charge_windup'
  | 'charge'
  | 'stunned'
  | 'leap_windup'
  | 'leap'
  | 'volley';

export interface BossState {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  alive: boolean;
  engaged: boolean;
  action: BossAction;
  actionTimer: number;
  attackIndex: number;
  invulnTicks: number;
  hitFlashTicks: number;
  grounded: boolean;
  arenaMinX: number;
  arenaMaxX: number;
  floorY: number;
  targetX: number;
  gearAngle: number;
  crateRespawnTimer: number;
  nearMissCd: number;
  nextProjId: number;
  shotsRemaining: number;
}

export interface BossProjectile {
  id: number;
  kind: 'shockwave' | 'bolt';
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  lifeTicks: number;
  active: boolean;
  nearMissCd: number;
}

export type ClutchKind =
  | 'COYOTE_SAVE'
  | 'EDGE_LAND'
  | 'NEAR_MISS'
  | 'AIR_DASH_SAVE'
  | 'LASER_THREAD'
  | 'WALL_SAVE'
  | 'CRATE_KO'
  | 'NEEDLE_POGO'
  | 'SILK_BIND'
  | 'BOSS_HIT'
  | 'BOSS_SLAY'
  | 'LAST_HP';

export interface ClutchMoment {
  id: number;
  tick: number;
  startTick: number;
  endTick: number;
  kind: ClutchKind;
  label: string;
  metric: string;
  points: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  intensity: 1 | 2 | 3;
  refX?: number;
  refY?: number;
}

export type SlashDir = 0 | 1 | 2; // 0 = forward, 1 = up, 2 = Silksong diagonal down-pogo

export interface PlayerState {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  facing: number;
  grounded: boolean;
  onWall: number;
  lastWallDir: number;
  wallCoyoteTicks: number;
  wallJumpLockTicks: number;
  wallChain: number;
  coyoteTicks: number;
  jumpBufferTicks: number;
  dashBufferTicks: number;
  slashBufferTicks: number;
  prevJumpHeld: number;
  prevDashHeld: number;
  prevSlashHeld: number;
  prevBindHeld: number;
  dashTicks: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  airDashReady: boolean;
  slashTicks: number;
  slashCooldown: number;
  slashDir: SlashDir;
  slashHitIds: number[];
  bindTicks: number;
  silk: number;
  maxSilk: number;
  dropThroughTicks: number;
  invulnTicks: number;
  supportPlatformId: number;
  airTicks: number;
  peakFallVy: number;
  maxAirY: number;
  pendingDashSave: boolean;
  pendingDashSaveY: number;
  clutchCooldown: number;
  runCycle: number;
  spawnX: number;
  spawnY: number;
  hp: number;
  maxHp: number;
}

export interface SimState {
  tick: number;
  seed: number;
  rngState: number;
  scenario: ScenarioId;
  levelW: number;
  gameOver: number;
  victory: number;
  hitstopTicks: number;
  score: number;
  comboHeat: number;
  multiplier: number;
  comboTimer: number;
  maxCombo: number;
  sector: number;
  maxX: number;
  kills: number;
  crateKills: number;
  pogos: number;
  bindsUsed: number;
  shardsTaken: number;
  totalShards: number;
  jumps: number;
  coyoteJumps: number;
  wallJumps: number;
  dashes: number;
  hitsTaken: number;
  clutchCount: number;
  clutchScore: number;
  nextClutchId: number;
  finishBonus: number;
  player: PlayerState;
  platforms: Platform[];
  crates: Crate[];
  springs: SpringPad[];
  hazards: Hazard[];
  drones: Drone[];
  shards: Shard[];
  checkpoints: Checkpoint[];
  boss: BossState | null;
  bossProjectiles: BossProjectile[];
  goal: GoalGate;
  clutches: ClutchMoment[];
}

export type SimEvent =
  | { type: 'jump'; x: number; y: number; kind: 'ground' | 'coyote' | 'wall' | 'buffer'; dir: number }
  | { type: 'land'; x: number; y: number; impact: number }
  | { type: 'dash'; x: number; y: number; dx: number; dy: number }
  | { type: 'slash'; x: number; y: number; dir: SlashDir; facing: number }
  | { type: 'pogo'; x: number; y: number; target: 'hazard' | 'drone' | 'crate' | 'boss' }
  | { type: 'parry'; x: number; y: number }
  | { type: 'bind_start'; x: number; y: number }
  | { type: 'bind_heal'; x: number; y: number; hp: number }
  | { type: 'spring'; x: number; y: number }
  | { type: 'crate_hit'; x: number; y: number; speed: number }
  | { type: 'crumble_start'; x: number; y: number; w: number }
  | { type: 'crumble_break'; x: number; y: number; w: number; h: number }
  | { type: 'shard'; x: number; y: number; points: number; isCrystal: boolean; multiplier: number }
  | { type: 'drone_kill'; x: number; y: number; method: 'stomp' | 'dash' | 'crate' | 'needle'; points: number }
  | { type: 'boss_hit'; x: number; y: number; dmg: number; hpLeft: number; method: 'stomp' | 'dash' | 'crate' | 'needle'; points: number }
  | { type: 'boss_slam'; x: number; y: number; phase: 1 | 2 | 3 }
  | { type: 'boss_charge'; x: number; y: number; dir: number }
  | { type: 'boss_fire'; x: number; y: number; dir: number }
  | { type: 'boss_phase'; x: number; y: number; phase: 2 | 3 }
  | { type: 'boss_defeat'; x: number; y: number; points: number }
  | { type: 'checkpoint'; x: number; y: number; sector: number }
  | { type: 'clutch'; moment: ClutchMoment }
  | { type: 'player_hit'; x: number; y: number; hpLeft: number; pit: boolean }
  | { type: 'respawn'; x: number; y: number }
  | { type: 'victory'; x: number; y: number; score: number; bonus: number }
  | { type: 'game_over'; x: number; y: number; score: number };
