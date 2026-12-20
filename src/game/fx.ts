import { fromFP } from './fixed';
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
  scarf: ScarfNode[];
  rng: number;
}

const MAX_PARTICLES = 220;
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

function burst(
  fx: FxState,
  x: number,
  y: number,
  count: number,
  colors: string[],
  sMin: number,
  sMax: number,
  sizeMin: number,
  sizeMax: number,
  gravity = 360,
  biasVx = 0,
  biasVy = 0,
  shape: 'tri' | 'rect' | 'dot' = 'tri'
): void {
  for (let i = 0; i < count; i++) {
    if (fx.particles.length >= MAX_PARTICLES) fx.particles.shift();
    const a = fxRand(fx) * Math.PI * 2;
    const spd = sMin + fxRand(fx) * (sMax - sMin);
    const maxLife = 0.22 + fxRand(fx) * 0.32;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd + biasVx,
      vy: Math.sin(a) * spd + biasVy,
      size: sizeMin + fxRand(fx) * (sizeMax - sizeMin),
      angle: fxRand(fx) * Math.PI * 2,
      spin: (fxRand(fx) - 0.5) * 16,
      life: maxLife,
      maxLife,
      color: colors[i % colors.length],
      gravity,
      shape,
    });
  }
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
      color: '#FF4D1A',
    });
  }

  // Wall slide friction dust ticks
  if (curr.hitstopTicks === 0 && !p.grounded && p.onWall !== 0 && p.vy > 280 && curr.tick % 3 === 0) {
    burst(
      fx,
      p.onWall > 0 ? px + pw : px,
      py + ph * 0.6,
      1,
      ['#6B7280', '#D1C7B2'],
      18,
      52,
      2.2,
      3.8,
      -40,
      -p.onWall * 30,
      -45,
      'dot'
    );
  }

  // Running footstep puff
  if (curr.hitstopTicks === 0 && p.grounded && Math.abs(fromFP(p.vx)) > 3.2 && curr.tick % 8 === 0) {
    burst(
      fx,
      px + pw * 0.5,
      py + ph,
      1,
      ['#C8BEAA', '#9B9281'],
      15,
      48,
      2.2,
      3.8,
      -30,
      -fromFP(p.vx) * 8,
      -28,
      'dot'
    );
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
        burst(
          fx,
          ev.x,
          ev.y,
          ev.kind === 'coyote' ? 9 : 6,
          ev.kind === 'coyote' ? ['#FFD166', '#E59500', '#FFFFFF'] : ['#C4B9A3', '#1C2026'],
          35,
          120,
          2.4,
          4.8,
          60,
          ev.kind === 'wall' ? ev.dir * 60 : 0,
          ev.kind === 'wall' ? -20 : -35,
          'dot'
        );
        if (ev.kind === 'coyote') {
          fx.rings.push({
            x: ev.x,
            y: ev.y,
            radius: 5,
            maxRadius: 34,
            life: 0.25,
            maxLife: 0.25,
            color: '#E59500',
            width: 2,
          });
        }
        break;

      case 'land':
        fx.squashX = 1 + ev.impact * 0.32;
        fx.squashY = 1 - ev.impact * 0.26;
        if (ev.impact > 0.65) fx.shakeMag = Math.max(fx.shakeMag, ev.impact * 3.8);
        burst(
          fx,
          ev.x,
          ev.y,
          Math.round(4 + ev.impact * 6),
          ['#B8AE98', '#78716C'],
          30,
          115,
          2.2,
          4.5,
          40,
          0,
          -32,
          'dot'
        );
        break;

      case 'dash':
        fx.squashX = Math.abs(ev.dx) > Math.abs(ev.dy) ? 1.38 : 0.76;
        fx.squashY = Math.abs(ev.dx) > Math.abs(ev.dy) ? 0.72 : 1.35;
        fx.shakeMag = Math.max(fx.shakeMag, 4.2);
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 8,
          maxRadius: 38,
          life: 0.2,
          maxLife: 0.2,
          color: '#F4F2EA',
          width: 2.2,
        });
        burst(
          fx,
          ev.x,
          ev.y,
          10,
          ['#D93848', '#F4F2EA', '#94F2B5'],
          70,
          220,
          2.8,
          5.5,
          120,
          -ev.dx * 160,
          -ev.dy * 160,
          'rect'
        );
        break;

      case 'silk_release':
        burst(fx, ev.x, ev.y, 9, ['#EDE9FE', '#C4B5FD'], 75, 180, 1.4, 3.2, 50, 0, 20, 'tri');
        break;

      case 'slash': {
        if (ev.skill === Skill.Stab) {
          // Needle: tight high-speed cyan/white piercing thrust sparks
          const tipX = ev.x + (ev.dir === 0 ? ev.facing * 34 : 0);
          const tipY = ev.y + (ev.dir === 1 ? -28 : ev.dir === 2 ? 22 : -2);
          burst(
            fx,
            tipX,
            tipY,
            6 + ev.comboStep,
            ['#FFFFFF', '#67E8F9', '#38BDF8', '#E0F2FE'],
            95,
            240,
            1.8,
            3.6,
            0,
            ev.dir === 0 ? ev.facing * 170 : 0,
            ev.dir === 1 ? -160 : ev.dir === 2 ? 150 : 0,
            'rect'
          );
        } else if (ev.skill === Skill.Slash) {
          // Needle Slash leaves gold flecks along its arc
          fx.rings.push({
            x: ev.x + (ev.dir === 0 ? ev.facing * 14 : 0),
            y: ev.y + (ev.dir === 1 ? -14 : ev.dir === 2 ? 14 : 0),
            radius: 14,
            maxRadius: 56,
            life: 0.24,
            maxLife: 0.24,
            color: ev.comboStep % 2 === 0 ? '#E11D48' : '#FBBF24',
            width: 2.2,
          });
          burst(
            fx,
            ev.x + (ev.dir === 0 ? ev.facing * 26 : 0),
            ev.y + (ev.dir === 1 ? -22 : ev.dir === 2 ? 20 : 0),
            10,
            ['#E11D48', '#FBBF24', '#FDE68A', '#FFFBEB'],
            55,
            175,
            2.2,
            4.5,
            25,
            -ev.facing * 45,
            -20,
            'tri'
          );
        } else if (ev.skill === Skill.Swing) {
          burst(fx, ev.x, ev.y, 10, ['#FAF5FF', '#C4B5FD', '#A78BFA'], 60, 185, 1.5, 3, 30, 0, -60, 'tri');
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
        if (ev.skill === Skill.Stab) {
          burst(fx, ev.x, ev.y, 7, ['#FFFFFF', '#67E8F9', '#38BDF8'], 80, 220, 2, 4.2, 60, 0, -30, 'tri');
        } else if (ev.skill === Skill.Slash) {
          fx.rings.push({
            x: ev.x,
            y: ev.y,
            radius: 26,
            maxRadius: 8,
            life: 0.18,
            maxLife: 0.18,
            color: '#FBBF24',
            width: 2,
          });
          burst(fx, ev.x, ev.y, 9, ['#E11D48', '#FBBF24', '#FFFBEB'], 65, 190, 2.4, 4.8, 90, 0, -40, 'tri');
        } else if (ev.skill === Skill.Swing) {
          burst(fx, ev.x, ev.y, 12, ['#C4B5FD', '#FFFFFF'], 110, 260, 2, 4, 100, 0, -20, 'tri');
        }
        break;

      case 'pogo':
        fx.squashX = 0.76;
        fx.squashY = 1.32;
        fx.shakeMag = Math.max(fx.shakeMag, 4.8);
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 6,
          maxRadius: 42,
          life: 0.22,
          maxLife: 0.22,
          color: '#FFFFFF',
          width: 2.4,
        });
        burst(fx, ev.x, ev.y, 9, ['#FFFFFF', '#86EFAC', '#D93848'], 65, 195, 2.5, 5, 180, 0, 50, 'tri');
        break;

      case 'parry':
        fx.shakeMag = Math.max(fx.shakeMag, 7.5);
        fx.goldFlash = Math.max(fx.goldFlash, 0.25);
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 6,
          maxRadius: 56,
          life: 0.26,
          maxLife: 0.26,
          color: '#FFFFFF',
          width: 3,
        });
        burst(fx, ev.x, ev.y, 12, ['#FFFFFF', '#FFD166', '#D93848'], 90, 260, 3, 6, 120, 0, -40, 'tri');
        break;

      case 'bind_start':
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 42,
          maxRadius: 10,
          life: 0.26,
          maxLife: 0.26,
          color: '#F4F2EA',
          width: 2.2,
        });
        break;

      case 'bind_heal':
        fx.tealFlash = Math.max(fx.tealFlash, 0.3);
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 10,
          maxRadius: 68,
          life: 0.38,
          maxLife: 0.38,
          color: '#F4F2EA',
          width: 3.2,
        });
        burst(fx, ev.x, ev.y, 16, ['#FFFFFF', '#A7F3D0', '#FDE68A'], 65, 210, 2.8, 5.5, -40, 0, -60, 'tri');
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 10,
          maxRadius: 50,
          life: 0.28,
          maxLife: 0.28,
          color: '#0D9488',
          width: 2.5,
        });
        burst(fx, ev.x, ev.y, 10, ['#0D9488', '#5EEAD4', '#E59500'], 60, 190, 3, 6, 180, 0, -140, 'rect');
        break;

      case 'crate_hit':
        fx.shakeMag = Math.max(fx.shakeMag, Math.min(8, 2 + ev.speed * 0.55));
        burst(
          fx,
          ev.x,
          ev.y,
          Math.min(12, Math.round(4 + ev.speed * 0.7)),
          ['#D97706', '#FDE68A', '#1C2026'],
          60,
          210,
          2.5,
          5.5,
          420,
          0,
          -60,
          'rect'
        );
        break;

      case 'crumble_start':
        burst(fx, ev.x + ev.w * 0.5, ev.y + 8, 5, ['#D97706', '#78716C'], 20, 80, 2, 4, 320, 0, 20, 'rect');
        break;

      case 'crumble_break':
        fx.shakeMag = Math.max(fx.shakeMag, 3.5);
        for (let k = 0; k < 4; k++) {
          burst(
            fx,
            ev.x + (ev.w * (k + 0.5)) / 4,
            ev.y + ev.h * 0.5,
            3,
            ['#1C2026', '#E59500', '#78716C'],
            30,
            110,
            4,
            7.5,
            540,
            0,
            30,
            'rect'
          );
        }
        break;

      case 'bloom':
        fx.goldFlash = 0.28;
        fx.bannerLife = 1.45;
        fx.bannerText = 'THREE BLOOMS';
        fx.bannerSub = ev.healed ? '+1 MASK  ·  +1,000' : 'MASKS FULL  ·  +1,000';
        fx.bannerColor = '#FFD466';
        break;

      case 'shard':
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 6,
          maxRadius: ev.isCrystal ? 48 : 34,
          life: 0.26,
          maxLife: 0.26,
          color: ev.isCrystal ? '#0D9488' : '#E59500',
          width: 2,
        });
        burst(
          fx,
          ev.x,
          ev.y,
          ev.isCrystal ? 12 : 8,
          ev.isCrystal ? ['#0D9488', '#5EEAD4', '#FFFFFF'] : ['#FFD166', '#E59500', '#FFFFFF'],
          55,
          175,
          2.8,
          5.5,
          140,
          0,
          -30,
          'tri'
        );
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 8,
          maxRadius: ev.method === 'crate' ? 78 : 56,
          life: 0.34,
          maxLife: 0.34,
          color: ev.method === 'crate' ? '#E59500' : '#D62839',
          width: 2.8,
        });
        burst(
          fx,
          ev.x,
          ev.y,
          16,
          ['#D62839', '#1C2026', '#FF4D1A', '#F4F0E6'],
          90,
          310,
          3.5,
          8.5,
          460,
          0,
          -90,
          'tri'
        );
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 16,
          maxRadius: ev.dmg >= 2 ? 108 : 78,
          life: 0.38,
          maxLife: 0.38,
          color: ev.dmg >= 2 ? '#9333EA' : '#FF4D1A',
          width: 3.4,
        });
        burst(
          fx,
          ev.x,
          ev.y,
          ev.dmg >= 2 ? 22 : 14,
          ['#9333EA', '#FFD166', '#FF4D1A', '#1C2026', '#FFFFFF'],
          95,
          330,
          3.5,
          8.5,
          440,
          0,
          -100,
          'tri'
        );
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 14,
          maxRadius: 118,
          life: 0.36,
          maxLife: 0.36,
          color: '#D62839',
          width: 3.2,
        });
        burst(
          fx,
          ev.x,
          ev.y,
          18,
          ['#1C2026', '#E59500', '#D62839', '#C4B9A3'],
          80,
          290,
          3.2,
          7.2,
          480,
          0,
          -140,
          'rect'
        );
        break;

      case 'boss_charge':
        fx.shakeMag = Math.max(fx.shakeMag, 5.5);
        burst(
          fx,
          ev.x - ev.dir * 34,
          ev.y + 24,
          12,
          ['#FF4D1A', '#FFD166', '#9333EA'],
          70,
          230,
          3,
          6,
          180,
          -ev.dir * 160,
          -50,
          'tri'
        );
        break;

      case 'boss_fire':
        fx.shakeMag = Math.max(fx.shakeMag, 3.2);
        burst(fx, ev.x, ev.y, 7, ['#9333EA', '#FF4D1A', '#FFFFFF'], 50, 160, 2.5, 5, 60, ev.dir * 90, 0, 'dot');
        break;

      case 'boss_phase':
        fx.shakeMag = Math.max(fx.shakeMag, 12);
        fx.hitFlash = Math.max(fx.hitFlash, 0.28);
        fx.bannerText = `${ev.name} · PHASE ${ev.phase}`;
        fx.bannerSub = ev.phase === 3 ? 'OVERDRIVE' : 'SPORE VOLLEY';
        fx.bannerColor = '#9333EA';
        fx.bannerLife = 1.45;
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 20,
          maxRadius: 160,
          life: 0.48,
          maxLife: 0.48,
          color: '#9333EA',
          width: 3.6,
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 16,
          maxRadius: 230,
          life: 0.68,
          maxLife: 0.68,
          color: '#9333EA',
          width: 4.5,
        });
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 8,
          maxRadius: 160,
          life: 0.5,
          maxLife: 0.5,
          color: '#FFD166',
          width: 3.2,
        });
        burst(
          fx,
          ev.x,
          ev.y,
          44,
          ['#9333EA', '#FF4D1A', '#FFD166', '#1C2026', '#FFFFFF', '#0D9488'],
          110,
          420,
          4.5,
          10.5,
          360,
          0,
          -160,
          'tri'
        );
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 10,
          maxRadius: 92,
          life: 0.44,
          maxLife: 0.44,
          color: '#0D9488',
          width: 2.5,
        });
        burst(fx, ev.x, ev.y, 14, ['#0D9488', '#5EEAD4', '#FFD166'], 70, 220, 3, 6, 180, 0, -80, 'tri');
        break;

      case 'clutch': {
        const m = ev.moment;
        const silk = m.kind === 'SILK_COMBO';
        const accent = silk ? SKILL_COLORS[Skill.Swing] : m.intensity >= 3 ? '#FF4D1A' : '#E59500';
        fx.goldFlash = Math.max(fx.goldFlash, m.intensity >= 3 ? 0.32 : 0.2);
        fx.rings.push({
          x: m.x,
          y: m.y,
          radius: 10,
          maxRadius: m.intensity >= 3 ? 72 : 52,
          life: 0.38,
          maxLife: 0.38,
          color: accent,
          width: 2.6,
        });
        burst(
          fx,
          m.x,
          m.y,
          m.intensity >= 3 ? 14 : 9,
          ['#FFD166', '#FF4D1A', '#FFF8E1'],
          75,
          230,
          2.8,
          5.8,
          120,
          0,
          -40,
          'tri'
        );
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
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 12,
          maxRadius: 120,
          life: 0.42,
          maxLife: 0.42,
          color: '#D62839',
          width: 3.5,
        });
        burst(fx, ev.x, ev.y, 20, ['#D62839', '#FF4D1A', '#FFFFFF', '#1C2026'], 100, 340, 3.5, 8.5, 380, 0, -90, 'tri');
        break;

      case 'respawn':
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 46,
          maxRadius: 8,
          life: 0.26,
          maxLife: 0.26,
          color: '#0D9488',
          width: 2.2,
        });
        break;

      case 'victory':
        fx.shakeMag = Math.max(fx.shakeMag, 8);
        fx.goldFlash = 0.4;
        fx.rings.push({
          x: ev.x,
          y: ev.y,
          radius: 12,
          maxRadius: 210,
          life: 0.65,
          maxLife: 0.65,
          color: '#E59500',
          width: 3.5,
        });
        burst(fx, ev.x, ev.y, 32, ['#FFD166', '#E59500', '#0D9488', '#FF4D1A', '#FFFFFF'], 90, 380, 4, 9, 260, 0, -140, 'tri');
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
}
