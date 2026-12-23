/**
 * Hand-Crafted Pixel Art Sprite Matrices (`PX = 2` grid)
 * -------------------------------------------------------------------------
 * All sprites are compiled once into crisp offscreen canvases via `pixelArt.ts`
 * and blitted with `imageSmoothingEnabled = false`.
 */

import { PX, drawBakedSprite } from './pixelArt';

// ---------------------------------------------------------------------------
// 1. CRIMSON WEAVER (Player: Hornet-inspired twin-horned mask + crimson cloak)
// ---------------------------------------------------------------------------

// 13x14 grid (26x28 world px at PX=2) — crisp curved horns + almond eyes
const MASK_ROWS: readonly string[] = [
  '.KK..........',
  'KIWK.........',
  '.KIWK........',
  '..KIWK...KKK.',
  '..KWWK..KWWK.',
  '..KWWWKKIWWK.',
  '..KWWWWWWWWK.',
  '.KIWWWWKWWWK.',
  '.KWWKWWKWWWK.',
  '.KWWKWWKWWK..',
  '.KIWWWWWWK...',
  '..KIIWWWWK...',
  '...KKKKKK....',
];

const MASK_PALETTE: Record<string, string> = {
  K: '#080A09',
  W: '#F7F5EE',
  I: '#D6D0C0',
};

// Idle / standing pleated cloak (13x8 grid -> 26x16 world px)
const CLOAK_IDLE_ROWS: readonly string[] = [
  '....KKKKK....',
  '...KDRRRDK...',
  '..KDDRRRDDK..',
  '..KDRRRRRDK..',
  '.KDDDRRRDDDK.',
  '.KDRRRRRRRDK.',
  'KDDDDDDDDDDDK',
  '.KKKKKKKKKKK.',
];

// Sprint / mid-air fluttering cloak (15x8 grid -> 30x16 world px)
const CLOAK_RUN_ROWS: readonly string[] = [
  '.....KKKKK.....',
  '....KDRRRDK....',
  '...KDDRRRDDK...',
  '..KDDDRRRDDDK..',
  '.KDDDDDRRRDDDK.',
  'KDDDRRRRRRRRDDK',
  '.KKKKKKKKKKKKK.',
  '...............',
];

// Dash tucked cloak (15x7 grid -> 30x14 world px)
const CLOAK_DASH_ROWS: readonly string[] = [
  '......KKKKK....',
  '....KKRRRRDK...',
  '..KKRRRRRRDDK..',
  'KKRRRRRRRRRRDK.',
  '.KKKKKKKKKKKKK.',
  '...............',
  '...............',
];

const CLOAK_PALETTE_NORM: Record<string, string> = {
  K: '#080A09',
  D: '#8D1629',
  R: '#C4263E',
};

const CLOAK_PALETTE_BRIGHT: Record<string, string> = {
  K: '#080A09',
  D: '#B91C1C',
  R: '#EF4444',
};

// Held Needle Rapier (16x8 grid -> 32x16 world px)
const NEEDLE_ROWS: readonly string[] = [
  '.KK.............',
  'KCCK............',
  '.KKKKKK.........',
  '...KWWKKKK......',
  '......KWWWKKKK..',
  '.........KWWWWKK',
  '............KKKK',
  '................',
];

const NEEDLE_PALETTE: Record<string, string> = {
  K: '#080A09',
  W: '#E0F2FE',
  C: '#67E8F9',
};

export function drawPixelWeaver(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  facing: number,
  dashing: boolean,
  running: boolean,
  runFrame: number,
  holdingNeedle: boolean,
  needleGlow: boolean
): void {
  const flip = facing < 0;

  if (holdingNeedle) {
    if (needleGlow) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      drawBakedSprite(ctx, 'needle_glow', NEEDLE_ROWS, { K: '#C084FC', W: '#FAF5FF', C: '#E879F9' }, cx - (flip ? 20 : 14), footY - 23, flip, PX);
      ctx.restore();
    }
    drawBakedSprite(ctx, 'needle', NEEDLE_ROWS, NEEDLE_PALETTE, cx - (flip ? 18 : 14), footY - 22, flip, PX);
  }

  // Cloak centered on body
  const cloakRows = dashing ? CLOAK_DASH_ROWS : running && runFrame % 2 === 1 ? CLOAK_RUN_ROWS : CLOAK_IDLE_ROWS;
  const cloakW = cloakRows[0].length * PX;
  const cloakPal = dashing ? CLOAK_PALETTE_BRIGHT : CLOAK_PALETTE_NORM;
  const cloakKey = dashing ? 'cloak_dash' : running && runFrame % 2 === 1 ? 'cloak_run' : 'cloak_idle';
  drawBakedSprite(ctx, cloakKey, cloakRows, cloakPal, cx - cloakW * 0.5 - (flip ? -2 : 2), footY - 20, flip, PX);

  // Horned mask centered above cloak
  const maskW = MASK_ROWS[0].length * PX;
  drawBakedSprite(ctx, 'weaver_mask', MASK_ROWS, MASK_PALETTE, cx - maskW * 0.5 - (flip ? -2 : 2), footY - 40, flip, PX);
}

// ---------------------------------------------------------------------------
// 2. MOSSY CARAPACE BEETLE (Drone enemy)
// ---------------------------------------------------------------------------

const BEETLE_F0_ROWS: readonly string[] = [
  '.....KKKK......',
  '...KKGGGGKK....',
  '..KGGLLLLGGK...',
  '.KCCGGGGGGCCK..',
  'KCCCCCCCCCCCCKK',
  'KCCCCCCCCCECCWW',
  'KCCCCCCCCCCCCKK',
  '.KKKKKKKKKKKKK.',
  '..K..K...K..K..',
  '.K....K.K....K.',
];

const BEETLE_F1_ROWS: readonly string[] = [
  '.....KKKK......',
  '...KKGGGGKK....',
  '..KGGLLLLGGK...',
  '.KCCGGGGGGCCK..',
  'KCCCCCCCCCCCCKK',
  'KCCCCCCCCCECCWW',
  'KCCCCCCCCCCCCKK',
  '.KKKKKKKKKKKKK.',
  '...K..K.K..K...',
  '....K.....K....',
];

const BEETLE_PALETTE: Record<string, string> = {
  K: '#080B09',
  C: '#2A332E',
  G: '#5EAE22',
  L: '#84CC16',
  E: '#F43F5E',
  W: '#E7E5D8',
};

export function drawPixelBeetle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  facing: number,
  frame: number,
  bobY: number
): void {
  const rows = frame % 2 === 0 ? BEETLE_F0_ROWS : BEETLE_F1_ROWS;
  const sw = rows[0].length * PX;
  const sh = rows.length * PX;
  const dx = x + (w - sw) * 0.5;
  const dy = y + (h - sh) + bobY;
  drawBakedSprite(ctx, frame % 2 === 0 ? 'beetle_0' : 'beetle_1', rows, BEETLE_PALETTE, dx, dy, facing < 0, PX);
}

// ---------------------------------------------------------------------------
// 3. COLLECTIBLES (Rosary, Winged Silk Firefly, Gold Bloom) & SILK KNOT
// ---------------------------------------------------------------------------

const ROSARY_ROWS: readonly string[] = [
  '..KKK..',
  '.KWWKK.',
  'KWWRRRK',
  'KRRRRDK',
  'KRRDDDK',
  '.KDDDK.',
  '..KKK..',
];

const ROSARY_PALETTE: Record<string, string> = {
  K: '#080B09',
  W: '#FFFBEB',
  R: '#D93848',
  D: '#9F1239',
};

const FIREFLY_UP_ROWS: readonly string[] = [
  '.WWW...WWW.',
  'WCCWK.KWCCW',
  '.WWWK.KWWW.',
  '...KWWWK...',
  '..KWCWCWK..',
  '...KKKKK...',
];

const FIREFLY_DOWN_ROWS: readonly string[] = [
  '...........',
  '..KK...KK..',
  '.WCCW.WCCW.',
  '.WWWKWWWK..',
  '..KWCWCWK..',
  '...KKKKK...',
];

const FIREFLY_PALETTE: Record<string, string> = {
  K: '#143326',
  W: '#FFFFFF',
  C: '#A7F3D0',
};

const BLOOM_ROWS: readonly string[] = [
  '....KKKK....',
  '...KGGGGK...',
  '.KKGYYYYGKK.',
  'KGGYWWWWYGGK',
  'KGYWWLLWWYGK',
  'KGYWLLLLWYGK',
  'KGGYWWWWYGGK',
  '.KKGYYYYGKK.',
  '...KGGGGK...',
  '....KKKK....',
];

const BLOOM_PALETTE: Record<string, string> = {
  K: '#482011',
  G: '#F59E0B',
  Y: '#FFD35F',
  W: '#FFFCE7',
  L: '#FEF08A',
};

const SILK_KNOT_ROWS: readonly string[] = [
  '...LLL...',
  '..LDDDL..',
  '.LDWWWDL.',
  'LDWWWWWDDL',
  'LDWWWWWDDL',
  '.LDWWWDL.',
  '..LDDDL..',
  '...LLL...',
];

const SILK_KNOT_PALETTE: Record<string, string> = {
  L: '#C4B5FD',
  D: '#301C52',
  W: '#FAF5FF',
};

export function drawPixelRosary(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const sw = ROSARY_ROWS[0].length * PX;
  const sh = ROSARY_ROWS.length * PX;
  drawBakedSprite(ctx, 'rosary', ROSARY_ROWS, ROSARY_PALETTE, cx - sw * 0.5, cy - sh * 0.5, false, PX);
}

export function drawPixelFirefly(ctx: CanvasRenderingContext2D, cx: number, cy: number, flapUp: boolean): void {
  const rows = flapUp ? FIREFLY_UP_ROWS : FIREFLY_DOWN_ROWS;
  const sw = rows[0].length * PX;
  const sh = rows.length * PX;
  drawBakedSprite(ctx, flapUp ? 'firefly_up' : 'firefly_dn', rows, FIREFLY_PALETTE, cx - sw * 0.5, cy - sh * 0.5, false, PX);
}

export function drawPixelBloom(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const sw = BLOOM_ROWS[0].length * PX;
  const sh = BLOOM_ROWS.length * PX;
  drawBakedSprite(ctx, 'bloom', BLOOM_ROWS, BLOOM_PALETTE, cx - sw * 0.5, cy - sh * 0.5, false, PX);
}

export function drawPixelSilkKnotSprite(ctx: CanvasRenderingContext2D, cx: number, cy: number, small = false): void {
  const sc = small ? 1 : PX;
  const sw = SILK_KNOT_ROWS[0].length * sc;
  const sh = SILK_KNOT_ROWS.length * sc;
  drawBakedSprite(ctx, small ? 'silk_knot_sm' : 'silk_knot', SILK_KNOT_ROWS, SILK_KNOT_PALETTE, cx - sw * 0.5, cy - sh * 0.5, false, sc);
}

// ---------------------------------------------------------------------------
// 4. BONE-THORN SAW WHEEL (4 quantized pixel rotation frames for crisp teeth)
// ---------------------------------------------------------------------------

const SAW_F0_ROWS: readonly string[] = [
  '.....KK.....',
  '...KKBBKK...',
  '..KBBBBBBK..',
  '.KBBKKKKBBK.',
  'KBBKRRRRKBBK',
  'KBBKRRRRKBBK',
  'KBBKRRRRKBBK',
  '.KBBKKKKBBK.',
  '..KBBBBBBK..',
  '...KKBBKK...',
  '.....KK.....',
];

const SAW_F1_ROWS: readonly string[] = [
  '..KK....KK..',
  '.KBBKKKKBBK.',
  'KBBBBBBBBBBK',
  '.KBKKKKKKBK.',
  '.KBKRRRRKBK.',
  '.KBKRRRRKBK.',
  '.KBKRRRRKBK.',
  '.KBKKKKKKBK.',
  'KBBBBBBBBBBK',
  '.KBBKKKKBBK.',
  '..KK....KK..',
];

const SAW_PALETTE: Record<string, string> = {
  K: '#080B09',
  B: '#C9C4B6',
  R: '#9F1239',
};

export function drawPixelSawWheel(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, spinFrame: number): void {
  const rows = spinFrame % 2 === 0 ? SAW_F0_ROWS : SAW_F1_ROWS;
  const basePx = Math.max(2, Math.round((radius * 2) / rows.length));
  const sw = rows[0].length * basePx;
  const sh = rows.length * basePx;
  drawBakedSprite(ctx, `saw_${spinFrame % 2}_p${basePx}`, rows, SAW_PALETTE, cx - sw * 0.5, cy - sh * 0.5, false, basePx);
}

// ---------------------------------------------------------------------------
// 5. BOSS TITAN / WARDEN CURVED BONE HORNS
// ---------------------------------------------------------------------------

const BOSS_HORN_ROWS: readonly string[] = [
  'KK..........',
  'KBK.........',
  'KBBKK.......',
  '.KBBBKK.....',
  '..KBBBBKK...',
  '...KBBBBBKK.',
  '....KBBBBBBK',
  '....KBBBBBBK',
  '.....KBBBBK.',
  '......KKKK..',
];

export function drawPixelBossHorn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rightSide: boolean,
  flash: boolean
): void {
  const pal: Record<string, string> = flash
    ? { K: '#080B09', B: '#FFFFFF' }
    : { K: '#080B09', B: '#E5E0D2' };
  drawBakedSprite(ctx, flash ? 'boss_horn_f' : 'boss_horn', BOSS_HORN_ROWS, pal, x, y, rightSide, PX);
}
