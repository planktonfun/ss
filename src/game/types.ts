import { toFP } from './fixed';

export const SIM_VERSION = 7;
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
export const MULTI_LEVEL_H = 740;
export const MULTI_PIT_Y = 768;
export const FLOOR_Y = [0, 620, 410, 200] as const;

// Canonical 12-bit per-tick deterministic input mask
export const INPUT_LEFT = 1 << 0;
export const INPUT_RIGHT = 1 << 1;
export const INPUT_UP = 1 << 2;
export const INPUT_DOWN = 1 << 3;
export const INPUT_JUMP = 1 << 4;
export const INPUT_DASH = 1 << 5;
export const INPUT_USE = 1 << 6;
export const INPUT_BIND = 1 << 7;
export const INPUT_SKILL_STAB = 1 << 8;
export const INPUT_SKILL_SLASH = 1 << 9;
export const INPUT_SKILL_SWING = 1 << 10;
export const INPUT_SKILL_REGEN = 1 << 11;
export const SKILL_INPUTS = [INPUT_SKILL_STAB, INPUT_SKILL_SLASH, INPUT_SKILL_SWING, INPUT_SKILL_REGEN] as const;
export const INPUT_MASK_ALL = 0x0fff;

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

export const SLASH_BUFFER_TICKS = 5;
export const POGO_BOUNCE_VY_FP = -2560;

export const Skill = { Stab: 0, Slash: 1, Swing: 2, Regen: 3 } as const;
export type SkillId = typeof Skill[keyof typeof Skill];
export const SKILL_COUNT = SKILL_INPUTS.length;
export const SKILL_NAMES = ['STAB', 'SLASH', 'SWING', 'REGEN'] as const;
export const SKILL_COLORS = ['#67E8F9', '#FBBF24', '#C4B5FD', '#86EFAC'] as const;

export function skillFromInput(mask: number): SkillId | null {
  const index = SKILL_INPUTS.findIndex((bit) => (mask & bit) !== 0);
  return index === -1 ? null : index as SkillId;
}

export interface SilkLine {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly castTick: number;
  readonly comboReady: boolean;
}

export type HitMethod = 'stomp' | 'dash' | 'crate' | 'needle' | 'silk';

export type AttackKind =
  | 'needle_thrust'
  | 'needle_up'
  | 'needle_pogo'
  | 'slash_sweep'
  | 'slash_up'
  | 'slash_pogo'
  | 'silk_swing'
  | 'regen'
  | 'dash_strike'
  | 'stomp'
  | 'crate_crush';

export const STYLE_GAUGE_MAX = 10000;
export const STYLE_DECAY_GRACE_TICKS = 110;
export const STYLE_DECAY_PER_TICK = 24;
export const STYLE_COMBO_ACTIVE_TICKS = 360;
export const SWAP_CANCEL_WINDOW_TICKS = 18;
export const SWAP_CANCEL_STYLE_BONUS = 85;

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

export type ScenarioId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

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
  vy: number;
  minX: number;
  maxX: number;
  floorY: number;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggerTicks: number;
  markTicks: number;
  launchTicks: number;
  hitFlashTicks: number;
  respawnIn: number;
  respawnMax: number;
  alive: boolean;
  nearMissCd: number;
}

export type Scenery = 'grove' | 'forge' | 'frost' | 'docks' | 'eclipse' | 'orchid';

export interface Shard {
  bloom?: boolean;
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
  warden: boolean;
  engageX: number;
}

export interface BossProjectile {
  ownerId: number;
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
  | 'SKILL_KO'
  | 'NEEDLE_POGO'
  | 'SILK_COMBO'
  | 'SILK_REGEN'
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
  slashWindupTicks: number;
  slashTicks: number;
  slashMaxTicks: number;
  slashCooldown: number;
  slashDir: SlashDir;
  slashComboStep: number;
  slashComboWindowTicks: number;
  slashAttackKind: AttackKind;
  slashHitIds: number[];
  skill: SkillId;
  silkLine: SilkLine | null;
  chargedTicks: number;
  skillSwapCancelTicks: number;
  skillSwapFlashTicks: number;
  pendingSwapCancelBonus: number;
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
  simVersion: number;
  scenery: Scenery;
  roomName: string;
  tick: number;
  seed: number;
  rngState: number;
  scenario: ScenarioId;
  levelW: number;
  levelH: number;
  pitY: number;
  startFloor: number;
  goalFloor: number;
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
  styleGauge: number;
  styleRank: number;
  styleComboHits: number;
  styleGraceTicks: number;
  stylePulseTicks: number;
  comboActiveTicks: number;
  lastHitTick: number;
  styleLastSkill: SkillId;
  styleLastAttack: number;
  styleSameCount: number;
  styleHistory: number[];
  peakStyleRank: number;
  peakStyleComboHits: number;
  player: PlayerState;
  platforms: Platform[];
  crates: Crate[];
  springs: SpringPad[];
  hazards: Hazard[];
  drones: Drone[];
  shards: Shard[];
  checkpoints: Checkpoint[];
  bosses: BossState[];
  bossProjectiles: BossProjectile[];
  goal: GoalGate;
  clutches: ClutchMoment[];
}

export type SimEvent =
  | { type: 'jump'; x: number; y: number; kind: 'ground' | 'coyote' | 'wall' | 'buffer'; dir: number }
  | { type: 'land'; x: number; y: number; impact: number }
  | { type: 'dash'; x: number; y: number; dx: number; dy: number }
  | { type: 'slash'; x: number; y: number; dir: SlashDir; facing: number; skill: SkillId; comboStep: number; attackKind: AttackKind }
  | { type: 'skill_link'; x: number; y: number; label: 'LAUNCH' | 'SILK STRIKE' | 'AIR COMBO' | 'COMBO SAVED' }
  | { type: 'silk_release'; x: number; y: number }
  | { type: 'skill_swap'; x: number; y: number; skill: SkillId }
  | { type: 'style_rank'; x: number; y: number; rank: number; label: string }
  | { type: 'enemy_hit'; x: number; y: number; damage: number; killed: boolean; style: number; skill: SkillId; comboStep: number; attackKind: AttackKind; attack: number }
  | { type: 'poise_break'; x: number; y: number }
  | { type: 'pogo'; x: number; y: number; target: 'hazard' | 'drone' | 'crate' | 'boss'; skill: SkillId; attackKind: AttackKind }
  | { type: 'parry'; x: number; y: number; skill: SkillId; attackKind: AttackKind }
  | { type: 'bind_start'; x: number; y: number }
  | { type: 'bind_heal'; x: number; y: number; hp: number }
  | { type: 'spring'; x: number; y: number }
  | { type: 'crate_hit'; x: number; y: number; speed: number }
  | { type: 'crumble_start'; x: number; y: number; w: number }
  | { type: 'crumble_break'; x: number; y: number; w: number; h: number }
  | { type: 'bloom'; healed: boolean }
  | { type: 'shard'; x: number; y: number; points: number; isCrystal: boolean; multiplier: number }
  | { type: 'drone_kill'; x: number; y: number; method: HitMethod; points: number }
  | { type: 'boss_hit'; x: number; y: number; dmg: number; hpLeft: number; method: HitMethod; skill: SkillId; comboStep: number; attackKind: AttackKind; points: number }
  | { type: 'boss_slam'; x: number; y: number; phase: 1 | 2 | 3 }
  | { type: 'boss_charge'; x: number; y: number; dir: number }
  | { type: 'boss_fire'; x: number; y: number; dir: number }
  | { type: 'boss_phase'; name: string; x: number; y: number; phase: 2 | 3 }
  | { type: 'boss_defeat'; name: string; x: number; y: number; points: number }
  | { type: 'checkpoint'; room?: boolean; x: number; y: number; sector: number }
  | { type: 'clutch'; moment: ClutchMoment }
  | { type: 'player_hit'; x: number; y: number; hpLeft: number; pit: boolean }
  | { type: 'respawn'; x: number; y: number }
  | { type: 'victory'; x: number; y: number; score: number; bonus: number }
  | { type: 'game_over'; x: number; y: number; score: number };
