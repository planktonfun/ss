import { fromFP } from './fixed';
import {
  PixelVfx,
  spawnPixelVfx,
  stepPixelVfx,
} from './spritefusionVfx';
import { BEZEL_BOTTOM, BEZEL_LEFT, BEZEL_RIGHT, BEZEL_TOP, SimEvent, SimState, Skill, SKILL_COLORS, VIEW_H, VIEW_W } from './types';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  shape: 'tri' | 'rect' | 'dot';
}

export interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface Afterimage {
  x: number;
  y: number;
  w: number;
  h: number;
  facing: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  isClutch?: boolean;
  isLink?: boolean;
}

export interface ScarfNode {
  x: number;
  y: number;
}

export interface FxState {
  camX: number;
  camY: number;
  camZoom: number;
  shakeX: number;
  shakeY: number;
  shakeMag: number;
  squashX: number;
  squashY: number;
  hitFlash: number;
  goldFlash: number;
  tealFlash: number;
  bannerText: string;
  bannerSub: string;
  bannerColor: string;
  bannerLife: number;
  particles: Particle[];
  rings: ShockRing[];
  afterimages: Afterimage[];
  texts: FloatText[];
  pixelVfx: PixelVfx[];
  scarf: ScarfNode[];
  rng: number;
}

const INNER_W = VIEW_W - BEZEL_LEFT - BEZEL_RIGHT;
const INNER_H = VIEW_H - BEZEL_TOP - BEZEL_BOTTOM;

export function createFxState(seed = 4821, initialPlayerX = 84, initialPlayerY = 390): FxState {
  const scarf: ScarfNode[] = [];
  for (let i = 0; i < 6; i++) {
    scarf.push({ x: initialPlayerX - i * 4, y: initialPlayerY + 8 });
  }
  return {
    camX: 0,
    camY: 0,
    camZoom: 1,
    shakeX: 0,
    shakeY: 0,
    shakeMag: 0,
    squashX: 1,
    squashY: 1,
    hitFlash: 0,
    goldFlash: 0,
    tealFlash: 0,
    bannerText: '',
    bannerSub: '',
    bannerColor: '#E59500',
    bannerLife: 0,
    particles: [],
    rings: [],
    afterimages: [],
    texts: [],
    pixelVfx: [],
    scarf,
    rng: seed >>> 0 || 4821,
  };
}

export function snapCameraToState(fx: FxState, state: SimState): void {
  const px = fromFP(state.player.x + (state.player.w >> 1));
  const maxCam = Math.max(0, state.levelW - INNER_W);
  const target =
    state.bosses[0]?.engaged
      ? fromFP(state.bosses[0].engageX) - 6
      : px - INNER_W * 0.36;
  fx.camX = Math.max(0, Math.min(maxCam, target));
  const maxCamY = state.levelH <= 540 ? 0 : Math.max(0, state.levelH - INNER_H);
  const pyCenter = fromFP(state.player.y + (state.player.h >> 1));
  const targetY =
    maxCamY === 0
      ? 0
      : state.bosses[0]?.engaged
        ? fromFP(state.bosses[0].floorY) - INNER_H + 116
        : pyCenter - INNER_H * 0.56;
  fx.camY = Math.max(0, Math.min(maxCamY, targetY));
  const py = fromFP(state.player.y) + 10;
  for (let i = 0; i < fx.scarf.length; i++) {
    fx.scarf[i].x = px - state.player.facing * i * 3.5;
    fx.scarf[i].y = py;
  }
}

export function clearFx(fx: FxState, snapState?: SimState): void {
  fx.shakeX = 0;
  fx.shakeY = 0;
  fx.shakeMag = 0;
  fx.squashX = 1;
  fx.squashY = 1;
  fx.hitFlash = 0;
  fx.goldFlash = 0;
  fx.tealFlash = 0;
  fx.bannerLife = 0;
  fx.particles.length = 0;
  fx.rings.length = 0;
  fx.afterimages.length = 0;
  fx.texts.length = 0;
  fx.pixelVfx.length = 0;
  if (snapState) snapCameraToState(fx, snapState);
}

function fxRand(fx: FxState): number {
  let x = fx.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  fx.rng = x >>> 0 || 1;
  return (fx.rng & 0xffff) / 0xffff;
}

function fxSeed(fx: FxState): number {
  fxRand(fx);
  return fx.rng;
}

export function ingestSimTickFx(fx: FxState, curr: SimState, events: SimEvent[]): void {
  const p = curr.player;
  const px = fromFP(p.x);
  const py = fromFP(p.y);
  const pw = fromFP(p.w);
  const ph = fromFP(p.h);

  // Dash ghost silhouette ribbon
  if (curr.hitstopTicks === 0 && p.dashTicks > 0) {
    if (fx.afterimages.length >= 14) fx.afterimages.shift();
    fx.afterimages.push({
      x: px,
      y: py,
      w: pw,
      h: ph,
      facing: p.facing,
      life: 0.2,
      maxLife: 0.2,
      color: '#E11D48',
    });
  }

  // Wall slide friction Sprite Fusion poof puffs
  if (curr.hitstopTicks === 0 && !p.grounded && p.onWall !== 0 && p.vy > 280 && curr.tick % 4 === 0) {
    spawnPixelVfx(fx.pixelVfx, {
      kind: 'poof',
      x: p.onWall > 0 ? px + pw : px,
      y: py + ph * 0.6,
      vx: -p.onWall * 18,
      vy: -24,
      duration: 0.24,
      frames: 11,
      pixelSize: 2,
      scale: 0.45,
      facing: -p.onWall,
      dir: -p.onWall,
      variant: 0,
      palette: 'dust',
      seed: fxSeed(fx),
      layer: 'both',
    });
  }

  // Running footstep Sprite Fusion poof puff
  if (curr.hitstopTicks === 0 && p.grounded && Math.abs(fromFP(p.vx)) > 3.2 && curr.tick % 9 === 0) {
    spawnPixelVfx(fx.pixelVfx, {
      kind: 'poof',
      x: px + pw * 0.5,
      y: py + ph - 2,
      vx: -fromFP(p.vx) * 6,
      vy: -14,
      duration: 0.22,
      frames: 11,
      pixelSize: 2,
      scale: 0.42,
      facing: p.facing,
      dir: -p.facing,
      variant: 0,
      palette: 'dust',
      seed: fxSeed(fx),
      layer: 'both',
    });
  }

  // Update flowing scarf trail
  const anchorX = px + pw * 0.5 - p.facing * 6;
  const anchorY = py + 11;
  if (Math.hypot(fx.scarf[0].x - anchorX, fx.scarf[0].y - anchorY) > 120) {
    for (let i = 0; i < fx.scarf.length; i++) {
      fx.scarf[i].x = anchorX - p.facing * i * 3;
      fx.scarf[i].y = anchorY;
    }
  } else {
    fx.scarf[0].x = anchorX;
    fx.scarf[0].y = anchorY;
    for (let i = 1; i < fx.scarf.length; i++) {
      const prev = fx.scarf[i - 1];
      const node = fx.scarf[i];
      node.x -= p.facing * 0.9;
      node.y += Math.sin(curr.tick * 0.35 + i * 1.1) * 0.45 + 0.3;
      const dx = node.x - prev.x;
      const dy = node.y - prev.y;
      const dist = Math.hypot(dx, dy);
      const seg = 4.2;
      if (dist > seg) {
        node.x = prev.x + (dx / dist) * seg;
        node.y = prev.y + (dy / dist) * seg;
      }
    }
  }

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    switch (ev.type) {
      case 'jump':
        fx.squashX = 0.78;
        fx.squashY = 1.28;
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'poof',
          x: ev.x,
          y: ev.y,
          vx: ev.kind === 'wall' ? ev.dir * 28 : 0,
          vy: -14,
          duration: 0.32,
          frames: 11,
          pixelSize: 2,
          scale: ev.kind === 'coyote' ? 0.78 : 0.6,
          facing: p.facing,
          dir: ev.kind === 'wall' ? ev.dir : 0,
          variant: 0,
          palette: ev.kind === 'coyote' ? 'gold' : 'dust',
          seed: fxSeed(fx),
          layer: 'both',
        });
        if (ev.kind === 'coyote') {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'shock_ring',
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            duration: 0.24,
            frames: 7,
            pixelSize: 2,
            scale: 0.75,
            facing: 1,
            dir: 0,
            variant: 0,
            palette: 'gold',
            seed: fxSeed(fx),
            layer: 'back',
          });
        }
        break;

      case 'land':
        fx.squashX = 1 + ev.impact * 0.32;
        fx.squashY = 1 - ev.impact * 0.26;
        if (ev.impact > 0.65) fx.shakeMag = Math.max(fx.shakeMag, ev.impact * 3.8);
        if (ev.impact > 0.78) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'heavy_landing',
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            duration: 0.44,
            frames: 13,
            pixelSize: 2,
            scale: 0.45 + ev.impact * 0.22,
            facing: p.facing,
            dir: 0,
            variant: 0,
            palette: 'dust',
            seed: fxSeed(fx),
            layer: 'both',
          });
        } else {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'poof',
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: -8,
            duration: 0.3,
            frames: 11,
            pixelSize: 2,
            scale: 0.52 + ev.impact * 0.35,
            facing: p.facing,
            dir: 0,
            variant: 0,
            palette: 'dust',
            seed: fxSeed(fx),
            layer: 'both',
          });
        }
        break;

      case 'dash':
        fx.squashX = Math.abs(ev.dx) > Math.abs(ev.dy) ? 1.38 : 0.76;
        fx.squashY = Math.abs(ev.dx) > Math.abs(ev.dy) ? 0.72 : 1.35;
        fx.shakeMag = Math.max(fx.shakeMag, 4.2);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'shock_ring',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.22,
          frames: 7,
          pixelSize: 2,
          scale: 0.8,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'crimson',
          seed: fxSeed(fx),
          layer: 'back',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'dash_gust',
          x: ev.x,
          y: ev.y,
          vx: ev.dx * 40,
          vy: ev.dy * 40,
          duration: 0.25,
          frames: 7,
          pixelSize: 2,
          scale: 1.0,
          facing: ev.dx >= 0 ? 1 : -1,
          dir: ev.dy < -0.35 ? 1 : ev.dy > 0.35 ? 2 : 0,
          angle: Math.atan2(ev.dy, ev.dx),
          variant: 0,
          palette: 'crimson',
          seed: fxSeed(fx),
          layer: 'front',
        });
        break;

      case 'silk_release':
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'collect_burst',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: -12,
          duration: 0.32,
          frames: 12,
          pixelSize: 2,
          scale: 0.72,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'silk',
          seed: fxSeed(fx),
          layer: 'front',
        });
        break;

      case 'slash': {
        if (ev.skill === Skill.Stab) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'thrust',
            x: ev.x,
            y: ev.y,
            vx: ev.dir === 0 ? ev.facing * 48 : ev.dir === 2 ? ev.facing * 24 : 0,
            vy: ev.dir === 1 ? -45 : ev.dir === 2 ? 42 : 0,
            duration: 0.24,
            frames: 9,
            pixelSize: 2,
            scale: ev.comboStep === 2 ? 0.98 : 0.85,
            facing: ev.facing,
            dir: ev.dir === 2 ? 3 : ev.dir,
            variant: ev.comboStep,
            palette: 'cyan',
            seed: fxSeed(fx),
            layer: 'front',
          });
        } else if (ev.skill === Skill.Slash) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'sword_slash',
            x: ev.x + (ev.dir === 0 ? ev.facing * 8 : 0),
            y: ev.y + (ev.dir === 1 ? -8 : ev.dir === 2 ? 8 : 0),
            vx: ev.dir === 0 ? ev.facing * 24 : 0,
            vy: ev.dir === 1 ? -22 : ev.dir === 2 ? 22 : 0,
            duration: 0.26,
            frames: 10,
            pixelSize: 2,
            scale: ev.comboStep === 2 ? 1.05 : 0.92,
            facing: ev.facing,
            dir: ev.dir,
            inverted: ev.comboStep % 2 === 1,
            variant: ev.comboStep,
            palette: ev.comboStep % 2 === 0 ? 'crimson' : 'gold',
            seed: fxSeed(fx),
            layer: 'front',
          });
        } else if (ev.skill === Skill.Swing) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'spin_slash',
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            duration: 0.34,
            frames: 11,
            pixelSize: 2,
            scale: 1.0,
            facing: ev.facing,
            dir: ev.dir,
            variant: ev.comboStep,
            palette: 'silk',
            seed: fxSeed(fx),
            layer: 'both',
          });
        }
        break;
      }

      case 'skill_link': {
        const color = ev.label === 'COMBO SAVED' ? SKILL_COLORS[Skill.Regen]
          : ev.label === 'LAUNCH' ? SKILL_COLORS[Skill.Slash] : SKILL_COLORS[Skill.Swing];
        // Separate rapid link callouts, including launch into an immediate swing.
        const y = ev.y - 63;
        for (const earlier of fx.texts) {
          if (earlier.isLink && Math.abs(earlier.x - ev.x) < 90 && Math.abs(earlier.y - y) < 18) {
            earlier.y = y - 18;
          }
        }
        fx.texts.push({
          x: ev.x, y, vy: -52, text: ev.label, isLink: true,
          color, size: 12, life: 0.64, maxLife: 0.64,
        });
        break;
      }

      case 'enemy_hit':
        spawnPixelVfx(fx.pixelVfx, {
          kind: ev.skill === Skill.Swing ? 'crit_hit' : 'hit_spark',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: -10,
          duration: ev.skill === Skill.Swing ? 0.34 : 0.24,
          frames: ev.skill === Skill.Swing ? 12 : 8,
          pixelSize: 2,
          scale: ev.skill === Skill.Swing ? 0.92 : 0.95,
          facing: p.facing,
          dir: 0,
          variant: ev.skill,
          palette: ev.skill === Skill.Stab ? 'cyan' : ev.skill === Skill.Slash ? 'gold' : 'silk',
          seed: fxSeed(fx),
          layer: 'front',
        });
        if (ev.skill === Skill.Slash) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'shock_ring',
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            duration: 0.2,
            frames: 7,
            pixelSize: 2,
            scale: 0.65,
            facing: 1,
            dir: 0,
            variant: 0,
            palette: 'gold',
            seed: fxSeed(fx),
            layer: 'front',
          });
        }
        break;

      case 'pogo':
        fx.squashX = 0.76;
        fx.squashY = 1.32;
        fx.shakeMag = Math.max(fx.shakeMag, 4.8);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'hit_spark',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 18,
          duration: 0.25,
          frames: 8,
          pixelSize: 2,
          scale: 1.0,
          facing: p.facing,
          dir: 2,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'front',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'shock_ring',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.22,
          frames: 7,
          pixelSize: 2,
          scale: 0.85,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'back',
        });
        break;

      case 'parry':
        fx.shakeMag = Math.max(fx.shakeMag, 7.5);
        fx.goldFlash = Math.max(fx.goldFlash, 0.25);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'parry',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.36,
          frames: 11,
          pixelSize: 2,
          scale: 1.1,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'gold',
          seed: fxSeed(fx),
          layer: 'front',
        });
        break;

      case 'bind_start':
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'mana_burst',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.34,
          frames: 13,
          pixelSize: 2,
          scale: 0.65,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'bind_heal':
        fx.tealFlash = Math.max(fx.tealFlash, 0.3);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'heal',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.56,
          frames: 13,
          pixelSize: 2,
          scale: 1.15,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'both',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'collect_burst',
          x: ev.x,
          y: ev.y - 6,
          vx: 0,
          vy: -14,
          duration: 0.42,
          frames: 12,
          pixelSize: 2,
          scale: 0.95,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'front',
        });
        fx.texts.push({
          x: ev.x,
          y: ev.y - 22,
          vy: -44,
          text: '+1 LIFE',
          color: '#A7F3D0',
          size: 13,
          life: 0.72,
          maxLife: 0.72,
        });
        break;

      case 'spring':
        fx.squashX = 0.68;
        fx.squashY = 1.42;
        fx.shakeMag = Math.max(fx.shakeMag, 4.5);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'mana_burst',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: -32,
          duration: 0.35,
          frames: 13,
          pixelSize: 2,
          scale: 0.85,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'cyan',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'crate_hit':
        fx.shakeMag = Math.max(fx.shakeMag, Math.min(8, 2 + ev.speed * 0.55));
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'debris',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.36,
          frames: 9,
          pixelSize: 2,
          scale: Math.min(1.25, 0.78 + ev.speed * 0.05),
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'gold',
          seed: fxSeed(fx),
          layer: 'both',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'hit_spark',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.22,
          frames: 8,
          pixelSize: 2,
          scale: 0.85,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'gold',
          seed: fxSeed(fx),
          layer: 'front',
        });
        break;

      case 'crumble_start':
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'debris',
          x: ev.x + ev.w * 0.5,
          y: ev.y + 8,
          vx: 0,
          vy: 14,
          duration: 0.32,
          frames: 9,
          pixelSize: 2,
          scale: 0.75,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'dust',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'crumble_break':
        fx.shakeMag = Math.max(fx.shakeMag, 3.5);
        for (let k = 0; k < 3; k++) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'debris',
            x: ev.x + (ev.w * (k + 0.5)) / 3,
            y: ev.y + ev.h * 0.5,
            vx: 0,
            vy: 18,
            duration: 0.38,
            frames: 9,
            pixelSize: 2,
            scale: 0.95,
            facing: 1,
            dir: 0,
            variant: k,
            palette: 'dust',
            seed: fxSeed(fx),
            layer: 'both',
          });
        }
        break;

      case 'bloom':
        fx.goldFlash = 0.28;
        fx.bannerLife = 1.45;
        fx.bannerText = 'THREE BLOOMS';
        fx.bannerSub = ev.healed ? '+1 MASK  ·  +1,000' : 'MASKS FULL  ·  +1,000';
        fx.bannerColor = '#FFD466';
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'heal',
          x: px + pw * 0.5,
          y: py + ph * 0.5,
          vx: 0,
          vy: 0,
          duration: 0.6,
          frames: 13,
          pixelSize: 2,
          scale: 1.25,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'gold',
          seed: fxSeed(fx),
          layer: 'both',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'collect_burst',
          x: px + pw * 0.5,
          y: py + ph * 0.5,
          vx: 0,
          vy: -20,
          duration: 0.55,
          frames: 12,
          pixelSize: 2,
          scale: 1.2,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'gold',
          seed: fxSeed(fx),
          layer: 'front',
        });
        break;

      case 'shard':
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'collect_burst',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: -12,
          duration: 0.38,
          frames: 12,
          pixelSize: 2,
          scale: ev.isCrystal ? 0.95 : 0.72,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: ev.isCrystal ? 'cyan' : 'gold',
          seed: fxSeed(fx),
          layer: 'front',
        });
        if (ev.isCrystal) fx.tealFlash = Math.max(fx.tealFlash, 0.2);
        fx.texts.push({
          x: ev.x,
          y: ev.y - 12,
          vy: -46,
          text: ev.isCrystal ? `SILK+ ${ev.points}` : `+${ev.points}`,
          color: ev.isCrystal ? '#A7F3D0' : '#FDE68A',
          size: ev.isCrystal ? 13 : 12,
          life: 0.58,
          maxLife: 0.58,
        });
        break;

      case 'drone_kill':
        fx.shakeMag = Math.max(fx.shakeMag, ev.method === 'crate' ? 11 : 7.5);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'explosion',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: -10,
          duration: 0.52,
          frames: 13,
          pixelSize: 2,
          scale: ev.method === 'crate' ? 1.15 : 0.9,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: ev.method === 'crate' ? 'fire' : 'crimson',
          seed: fxSeed(fx),
          layer: 'both',
        });
        fx.texts.push({
          x: ev.x,
          y: ev.y - 16,
          vy: -54,
          text: `+${ev.points}`,
          color: '#DCFCE7',
          size: 14,
          life: 0.72,
          maxLife: 0.72,
        });
        break;

      case 'boss_hit':
        fx.shakeMag = Math.max(fx.shakeMag, ev.dmg >= 2 ? 13 : 9);
        fx.goldFlash = Math.max(fx.goldFlash, ev.dmg >= 2 ? 0.34 : 0.2);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'explosion',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.44,
          frames: 13,
          pixelSize: 2,
          scale: ev.dmg >= 2 ? 1.15 : 0.88,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: ev.dmg >= 2 ? 'ember' : 'fire',
          seed: fxSeed(fx),
          layer: 'both',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'crit_hit',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.34,
          frames: 12,
          pixelSize: 2,
          scale: ev.dmg >= 2 ? 1.15 : 0.88,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'gold',
          seed: fxSeed(fx),
          layer: 'front',
        });
        fx.texts.push({
          x: ev.x,
          y: ev.y - 44,
          vy: -56,
          text: `-${ev.dmg} HP`,
          subtext: `+${ev.points}`,
          color: '#7E22CE',
          size: ev.dmg >= 2 ? 16 : 14,
          life: 0.85,
          maxLife: 0.85,
          isClutch: ev.dmg >= 2,
        });
        break;

      case 'boss_slam':
        fx.shakeMag = Math.max(fx.shakeMag, 11 + ev.phase * 2);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'heavy_landing',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.55,
          frames: 13,
          pixelSize: 2,
          scale: 1.15,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'dust',
          seed: fxSeed(fx),
          layer: 'both',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'shock_ring',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.34,
          frames: 7,
          pixelSize: 2,
          scale: 1.45,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'crimson',
          seed: fxSeed(fx),
          layer: 'back',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'debris',
          x: ev.x,
          y: ev.y - 4,
          vx: 0,
          vy: 0,
          duration: 0.4,
          frames: 9,
          pixelSize: 2,
          scale: 1.2,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'fire',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'boss_charge':
        fx.shakeMag = Math.max(fx.shakeMag, 5.5);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'dash_gust',
          x: ev.x - ev.dir * 34,
          y: ev.y + 20,
          vx: -ev.dir * 35,
          vy: -10,
          duration: 0.28,
          frames: 7,
          pixelSize: 2,
          scale: 1.25,
          facing: ev.dir,
          dir: 0,
          variant: 0,
          palette: 'fire',
          seed: fxSeed(fx),
          layer: 'front',
        });
        break;

      case 'boss_fire':
        fx.shakeMag = Math.max(fx.shakeMag, 3.2);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'mana_burst',
          x: ev.x,
          y: ev.y,
          vx: ev.dir * 30,
          vy: 0,
          duration: 0.32,
          frames: 13,
          pixelSize: 2,
          scale: 0.7,
          facing: ev.dir,
          dir: 0,
          variant: 0,
          palette: 'silk',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'boss_phase':
        fx.shakeMag = Math.max(fx.shakeMag, 12);
        fx.hitFlash = Math.max(fx.hitFlash, 0.28);
        fx.bannerText = `${ev.name} · PHASE ${ev.phase}`;
        fx.bannerSub = ev.phase === 3 ? 'OVERDRIVE' : 'SPORE VOLLEY';
        fx.bannerColor = '#9333EA';
        fx.bannerLife = 1.45;
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'mana_burst',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.6,
          frames: 13,
          pixelSize: 2,
          scale: 1.65,
          facing: 1,
          dir: 0,
          variant: ev.phase,
          palette: 'ember',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'boss_defeat':
        fx.shakeMag = Math.max(fx.shakeMag, 18);
        fx.goldFlash = 0.52;
        fx.bannerText = `${ev.name} DEFEATED`;
        fx.bannerSub = curr.bosses.some(b => b.alive)
          ? `${curr.bosses.find(b => b.alive)!.name} REMAINS`
          : 'GATE UNLOCKED →';
        fx.bannerColor = '#0D9488';
        fx.bannerLife = 1.85;
        // Multi-cluster Sprite Fusion pixel explosion finale
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'explosion',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: -12,
          duration: 0.68,
          frames: 13,
          pixelSize: 2,
          scale: 1.8,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'ember',
          seed: fxSeed(fx),
          layer: 'both',
        });
        for (const [ox, oy, pal] of [
          [-26, -18, 'fire'] as const,
          [28, -12, 'gold'] as const,
          [0, 18, 'silk'] as const,
        ]) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'explosion',
            x: ev.x + ox,
            y: ev.y + oy,
            vx: ox * 1.1,
            vy: oy * 1.1 - 16,
            duration: 0.58,
            frames: 13,
            pixelSize: 2,
            scale: 1.25,
            facing: 1,
            dir: 0,
            variant: 0,
            palette: pal,
            seed: fxSeed(fx),
            layer: 'both',
          });
        }
        fx.texts.push({
          x: ev.x,
          y: ev.y - 48,
          vy: -42,
          text: `BOSS KO +${ev.points}`,
          color: '#7E22CE',
          size: 17,
          life: 1.25,
          maxLife: 1.25,
          isClutch: true,
        });
        break;

      case 'checkpoint':
        if (ev.room) clearFx(fx, curr);
        fx.tealFlash = Math.max(fx.tealFlash, 0.22);
        fx.bannerText = ev.room ? `ROOM ${ev.sector}` : `SECTOR 0${ev.sector}`;
        fx.bannerSub = ev.room
          ? curr.simVersion >= 7 && ev.sector % 5 === 1 ? '+500  ·  MASK RECOVERY  ·  SILK FULL'
            : curr.bosses.length ? '+500  ·  BOSS GATE' : '+500  ·  INFINITE LOOM'
          : 'CHECKPOINT LOCKED';
        fx.bannerColor = '#0D9488';
        fx.bannerLife = 1.45;
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'collect_burst',
          x: ev.x,
          y: ev.y - 16,
          vx: 0,
          vy: -18,
          duration: 0.5,
          frames: 12,
          pixelSize: 2,
          scale: 1.15,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'front',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'shock_ring',
          x: ev.x,
          y: ev.y - 16,
          vx: 0,
          vy: 0,
          duration: 0.36,
          frames: 7,
          pixelSize: 2,
          scale: 1.2,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'emerald',
          seed: fxSeed(fx),
          layer: 'back',
        });
        break;

      case 'clutch': {
        const m = ev.moment;
        const silk = m.kind === 'SILK_COMBO';
        fx.goldFlash = Math.max(fx.goldFlash, m.intensity >= 3 ? 0.32 : 0.2);
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'collect_burst',
          x: m.x,
          y: m.y,
          vx: 0,
          vy: -14,
          duration: 0.44,
          frames: 12,
          pixelSize: 2,
          scale: m.intensity >= 3 ? 1.1 : 0.85,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: silk ? 'silk' : m.intensity >= 3 ? 'crimson' : 'gold',
          seed: fxSeed(fx),
          layer: 'front',
        });
        fx.texts.push({
          x: m.x,
          y: m.y - (silk ? 44 : 26),
          vy: -48,
          text: m.label,
          subtext: `${m.metric} · +${m.points}`,
          color: silk ? '#DDD6FE' : m.intensity >= 3 ? '#FF4D1A' : '#B46900',
          size: m.intensity >= 3 ? 14 : 12.5,
          life: 0.95,
          maxLife: 0.95,
          isClutch: true,
        });
        break;
      }

      case 'player_hit':
        fx.shakeMag = Math.max(fx.shakeMag, 14);
        fx.hitFlash = 0.48;
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'crit_hit',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.38,
          frames: 12,
          pixelSize: 2,
          scale: 1.15,
          facing: p.facing,
          dir: 0,
          variant: 0,
          palette: 'crimson',
          seed: fxSeed(fx),
          layer: 'front',
        });
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'explosion',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.42,
          frames: 13,
          pixelSize: 2,
          scale: 0.9,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'crimson',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'respawn':
        spawnPixelVfx(fx.pixelVfx, {
          kind: 'blink_in',
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          duration: 0.48,
          frames: 11,
          pixelSize: 2,
          scale: 1.1,
          facing: 1,
          dir: 0,
          variant: 0,
          palette: 'cyan',
          seed: fxSeed(fx),
          layer: 'both',
        });
        break;

      case 'victory':
        fx.shakeMag = Math.max(fx.shakeMag, 8);
        fx.goldFlash = 0.4;
        for (const [ox, oy, pal] of [
          [0, -18, 'gold'] as const,
          [-32, -32, 'emerald'] as const,
          [32, -28, 'crimson'] as const,
          [0, -48, 'cyan'] as const,
        ]) {
          spawnPixelVfx(fx.pixelVfx, {
            kind: 'collect_burst',
            x: ev.x + ox,
            y: ev.y + oy,
            vx: ox * 1.4,
            vy: -28 + oy * 0.4,
            duration: 0.62,
            frames: 12,
            pixelSize: 2,
            scale: 1.2,
            facing: 1,
            dir: 0,
            variant: 0,
            palette: pal,
            seed: fxSeed(fx),
            layer: 'front',
          });
        }
        break;
    }
  }
}

export function stepFx(
  fx: FxState,
  state: SimState,
  dtSec: number,
  targetZoom = 1,
  focusX?: number
): void {
  const dt = Math.min(0.05, Math.max(0, dtSec));
  if (dt === 0) return;

  // Smooth look-ahead side-scrolling camera clamped cleanly to course width
  const px = focusX !== undefined ? focusX : fromFP(state.player.x + (state.player.w >> 1)) + state.player.facing * 56;
  const maxCam = Math.max(0, state.levelW - INNER_W);
  const lockBossVault =
    focusX === undefined &&
    state.bosses[0]?.engaged;
  const desiredCam =
    state.levelW <= INNER_W + 60
      ? 0
      : lockBossVault
        ? Math.min(maxCam, fromFP(state.bosses[0].engageX) - 6)
        : Math.max(0, Math.min(maxCam, px - INNER_W * (focusX !== undefined ? 0.5 : 0.4)));
  const camRate = 1 - Math.exp(-8.5 * dt);
  fx.camX += (desiredCam - fx.camX) * camRate;

  const maxCamY = state.levelH <= 540 ? 0 : Math.max(0, state.levelH - INNER_H);
  const pyCenter = fromFP(state.player.y + (state.player.h >> 1));
  const desiredCamY =
    maxCamY === 0
      ? 0
      : lockBossVault
        ? Math.max(0, Math.min(maxCamY, fromFP(state.bosses[0].floorY) - INNER_H + 116))
        : Math.max(0, Math.min(maxCamY, pyCenter - INNER_H * 0.56));
  fx.camY += (desiredCamY - fx.camY) * camRate;

  const zoomRate = 1 - Math.exp(-7 * dt);
  fx.camZoom += (targetZoom - fx.camZoom) * zoomRate;

  // Spring squash-and-stretch back toward (1, 1)
  const sqRate = 1 - Math.exp(-15 * dt);
  fx.squashX += (1 - fx.squashX) * sqRate;
  fx.squashY += (1 - fx.squashY) * sqRate;

  if (fx.shakeMag > 0.1) {
    fx.shakeX = (fxRand(fx) * 2 - 1) * fx.shakeMag;
    fx.shakeY = (fxRand(fx) * 2 - 1) * fx.shakeMag;
    fx.shakeMag *= Math.pow(0.001, dt);
  } else {
    fx.shakeX = 0;
    fx.shakeY = 0;
    fx.shakeMag = 0;
  }

  fx.hitFlash = Math.max(0, fx.hitFlash - dt * 1.45);
  fx.goldFlash = Math.max(0, fx.goldFlash - dt * 1.3);
  fx.tealFlash = Math.max(0, fx.tealFlash - dt * 1.3);
  fx.bannerLife = Math.max(0, fx.bannerLife - dt);

  const drag = Math.pow(0.94, dt * 60);
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const pt = fx.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    pt.vy += pt.gravity * dt;
    pt.vx *= drag;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.angle += pt.spin * dt;
  }

  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i];
    r.life -= dt;
    if (r.life <= 0) {
      fx.rings.splice(i, 1);
      continue;
    }
    const t = 1 - r.life / r.maxLife;
    const ease = 1 - Math.pow(1 - t, 3);
    r.radius = r.maxRadius * ease;
  }

  for (let i = fx.afterimages.length - 1; i >= 0; i--) {
    const a = fx.afterimages[i];
    a.life -= dt;
    if (a.life <= 0) fx.afterimages.splice(i, 1);
  }

  for (let i = fx.texts.length - 1; i >= 0; i--) {
    const t = fx.texts[i];
    t.life -= dt;
    if (t.life <= 0) {
      fx.texts.splice(i, 1);
      continue;
    }
    t.y += t.vy * dt;
    t.vy *= Math.pow(0.92, dt * 60);
  }

  stepPixelVfx(fx.pixelVfx, dt);
}
