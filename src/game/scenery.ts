import { normalizeSeed } from './fixed';
import {
  PX,
  pxDisc,
  pxLine,
  pxQuadCurve,
  pxRect,
  pxStepBand,
  pxTri,
  snap,
} from './pixelArt';
import type { Scenery, SimState } from './types';

export const groundColors: Record<Scenery, [string, string, string]> = {
  grove: ['#23530D', '#4B9619', '#7BD42A'],
  forge: ['#702F1F', '#D46826', '#FFBD58'],
  frost: ['#25638F', '#79BFE4', '#DEFAFF'],
  docks: ['#154956', '#289392', '#7EF5D6'],
  eclipse: ['#622046', '#B9436E', '#FF97A6'],
  orchid: ['#55337A', '#9D69D4', '#FDB4F0'],
};

// Sky, mid-sky, glow-horizon, far ridge, near silhouette, light.
const skyColors = {
  forge: ['#210F23', '#6E2B2E', '#F59042', '#893932', '#421D27', '#FFDC87'],
  frost: ['#101936', '#2F5587', '#99E0F5', '#4D7DB0', '#233E6B', '#E3FFFD'],
  docks: ['#081426', '#1C445D', '#48879D', '#23516A', '#102E40', '#FFC475'],
  eclipse: ['#170E28', '#5E2440', '#CE505B', '#72324D', '#32172D', '#FFAF72'],
  orchid: ['#191331', '#5B3972', '#B980BD', '#654886', '#291E46', '#FFE0F7'],
};

type Pen = CanvasRenderingContext2D;
type NonGroveScene = Exclude<Scenery, 'grove'>;

const skyCache = new Map<string, HTMLCanvasElement>();
const mistCache = new Map<string, HTMLCanvasElement>();
const sunCache = new Map<string, HTMLCanvasElement>();
const parallaxCache = new Map<string, { canvas: HTMLCanvasElement; span: number; stripW: number }>();

function getPixelSky(scene: NonGroveScene, w: number, h: number): HTMLCanvasElement {
  const key = `${scene}:${w}x${h}`;
  const hit = skyCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    const [sky, mid, glow, , near] = skyColors[scene];
    const upperH = Math.round(h * 0.84);
    pxStepBand(g, 0, 0, w, upperH, [sky, mid, glow], 14, PX);
    pxStepBand(g, 0, upperH, w, h - upperH, [glow, near], 4, PX);
  }
  skyCache.set(key, canvas);
  return canvas;
}

function getPixelMist(scene: NonGroveScene, w: number, mistH = 144): HTMLCanvasElement {
  const key = `${scene}:${w}x${mistH}`;
  const hit = mistCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = mistH;
  const g = canvas.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    const [, , glow] = skyColors[scene];
    g.fillStyle = glow;
    const bands = 5;
    for (let b = 0; b < bands; b++) {
      const y0 = snap((b / bands) * mistH, PX);
      const y1 = b === bands - 1 ? mistH : snap(((b + 1) / bands) * mistH, PX);
      g.globalAlpha = ((b + 1) / bands) * 0.28;
      g.fillRect(0, y0, w, y1 - y0);
    }
  }
  mistCache.set(key, canvas);
  return canvas;
}

function getSunStamp(scene: NonGroveScene, radius: number): HTMLCanvasElement {
  const key = `${scene}:${radius}`;
  const hit = sunCache.get(key);
  if (hit) return hit;

  const pad = 42;
  const half = snap(radius + pad, PX);
  const size = half * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    const [sky, , , , , light] = skyColors[scene];
    g.globalAlpha = 0.16;
    pxDisc(g, half, half, radius + 34, light, undefined, PX);
    g.globalAlpha = 0.28;
    pxDisc(g, half, half, radius + 16, light, undefined, PX);
    g.globalAlpha = 0.85;
    pxDisc(g, half, half, radius, light, undefined, PX);
    if (scene === 'eclipse') {
      g.globalAlpha = 1;
      pxDisc(g, half + PX, half - PX, radius - PX * 2, sky, undefined, PX);
      g.fillStyle = light;
      g.globalAlpha = 0.45;
      for (const r of [78, 84]) {
        const steps = 48;
        for (let k = 0; k < steps; k++) {
          const a = (k / steps) * Math.PI * 2;
          g.fillRect(snap(half + Math.cos(a) * r, PX), snap(half + Math.sin(a) * r, PX), PX, PX);
        }
      }
    }
  }
  sunCache.set(key, canvas);
  return canvas;
}

function pxWindowLight(c: Pen, x: number, y: number, color: string): void {
  const sx = snap(x, PX);
  const sy = snap(y, PX);
  c.save();
  c.globalAlpha = 0.24;
  pxDisc(c, sx, sy, 8, color, undefined, PX);
  c.restore();
  pxRect(c, sx - PX, sy - PX * 2, PX * 2, PX * 4, color, PX);
  pxRect(c, sx, sy - PX, PX, PX * 2, '#FFFFFF', PX);
}

const TILE_MOTIFS = 6;
const STRIP_H = 720;

function getParallaxStrip(
  scene: NonGroveScene,
  seed: number,
  layer: 0 | 1
): { canvas: HTMLCanvasElement; span: number; stripW: number } {
  const key = `${scene}:${layer}:${seed}`;
  const hit = parallaxCache.get(key);
  if (hit) return hit;

  const span = layer ? 230 : 144;
  const stripW = span * TILE_MOTIFS;
  const canvas = document.createElement('canvas');
  canvas.width = stripW;
  canvas.height = STRIP_H;
  const c = canvas.getContext('2d');

  if (c) {
    c.imageSmoothingEnabled = false;
    const [sky, , , far, near, light] = skyColors[scene];
    const color = layer ? near : far;

    // Draw k = -1..TILE_MOTIFS so silhouettes & cables wrap seamlessly across strip edges
    for (let k = -1; k <= TILE_MOTIFS; k++) {
      const wrappedI = ((k % TILE_MOTIFS) + TILE_MOTIFS) % TILE_MOTIFS;
      const x = snap(k * span, PX);
      const hash = normalizeSeed(seed + wrappedI * 97 + layer * 511);
      const y = snap(126 + (hash % 126) + layer * 65, PX);

      if (scene === 'frost') {
        pxTri(c, x - span * 0.9, STRIP_H, x, y, x + span * 0.9, STRIP_H, color, undefined, PX);
        pxTri(c, x - span * 0.26, y + 74, x, y, x + span * 0.26, y + 74, layer ? '#4B75A7' : '#96C5E3', undefined, PX);
        c.save();
        c.globalAlpha = 0.22;
        pxTri(c, x, y, x + span * 0.9, STRIP_H, x + 24, STRIP_H, '#D4FCFF', undefined, PX);
        c.restore();
        pxTri(c, x - 92, STRIP_H, x - 51, y + 63, x - 10, STRIP_H, color, undefined, PX);
      } else if (scene === 'docks') {
        pxRect(c, x - 3, y - 52, 6, STRIP_H - y + 52, color, PX);
        const sailBot = 414;
        const sailTop = y - 40;
        const sailRows = Math.max(4, Math.round((sailBot - sailTop) / (PX * 2)));
        c.fillStyle = color;
        for (let sr = 0; sr < sailRows; sr++) {
          const frac = sr / sailRows;
          const sy = snap(sailTop + frac * (sailBot - sailTop), PX);
          const arch = Math.sin(frac * Math.PI) * 34;
          const rightX = snap(x + 6 + frac * span * 0.64 + arch * 0.4, PX);
          const leftX = snap(x + 6 + arch * 0.55, PX);
          if (rightX > leftX) {
            c.fillRect(leftX, sy, rightX - leftX, PX * 2);
          }
        }
        if (layer) {
          pxQuadCurve(c, x, 182, x + span / 2, 278, x + span, 182, color, 1, PX);
          pxWindowLight(c, x + span / 2, 237, light);
        }
      } else if (scene === 'orchid') {
        pxQuadCurve(c, x, STRIP_H, x - 56, y + 125, x + 25, y, color, layer ? 5 : 4, PX);
        pxLine(c, x - 10, y + 86, x + 70, y + 29, color, layer ? 4 : 3, PX);
        for (let n = 0; n < 8; n++) {
          const cx = snap(x - 44 + n * 18, PX);
          const cy = snap(y + 32 * Math.sin(n * 1.3 + wrappedI), PX);
          pxDisc(c, cx, cy, 30, color, undefined, PX);
          c.save();
          c.globalAlpha = 0.2;
          pxDisc(c, cx, cy - 14, 18, '#E78CD2', undefined, PX);
          c.restore();
        }
        if (layer) {
          pxRect(c, x + 80, y + 10, PX, 70, color, PX);
          pxWindowLight(c, x + 82, y + 80, light);
        }
      } else {
        pxRect(c, x - 40, y + 52, 80, STRIP_H - y - 52, color, PX);
        for (const dx of [-28, 28]) {
          pxRect(c, x + dx - 8, y, 16, STRIP_H - y, color, PX);
          if (scene === 'forge') {
            pxRect(c, x + dx - 12, y, 24, 8, color, PX);
            for (let s = 0; s < 6; s++) {
              c.save();
              c.globalAlpha = 0.34;
              pxDisc(c, x + dx + s * 8, y - 10 - s * 13, 8 + s * 3, color, undefined, PX);
              c.restore();
            }
          } else {
            pxTri(c, x + dx - 13, y, x + dx, y - 70, x + dx + 13, y, color, undefined, PX);
            pxTri(c, x - 25, y + 54, x, y - 18, x + 25, y + 54, color, undefined, PX);
          }
          if (layer) pxWindowLight(c, x + dx, y + 27, light);
        }
        if (layer) {
          pxDisc(c, x, y + 82, 18, sky, undefined, PX);
          c.save();
          c.globalAlpha = 0.48;
          pxDisc(c, x, y + 82, 12, light, undefined, PX);
          c.restore();
          for (let n = 0; n < 4; n++) {
            const angle = (n * Math.PI) / 4;
            const a = 15 * Math.cos(angle);
            const b = 15 * Math.sin(angle);
            pxLine(c, x - a, y + 82 - b, x + a, y + 82 + b, color, 2, PX);
          }
          pxQuadCurve(c, x, 222, x + span / 2, 346, x + span, 222, color, 1, PX);
        }
      }
    }
  }

  if (parallaxCache.size > 24) {
    const oldest = parallaxCache.keys().next().value;
    if (oldest) parallaxCache.delete(oldest);
  }
  const entry = { canvas, span, stripW };
  parallaxCache.set(key, entry);
  return entry;
}

// Layers scroll at different speeds in crisp pixel art. All silhouettes sit
// behind the collision plane with lower contrast than playable platforms.
export function drawScenery(c: Pen, state: SimState, cam: number, w: number, h: number, camY = 0) {
  const scene = state.scenery;
  if (scene === 'grove') return;

  const [sky, , glow, far, , light] = skyColors[scene];
  const seed = normalizeSeed(state.seed ^ (state.scenario === 12 ? state.sector : 0));
  const t = state.tick;
  const horizon = snap(state.levelH > 540 ? Math.max(240, state.levelH - 44 - camY) : h - 44, PX);

  c.save();
  c.imageSmoothingEnabled = false;

  // Ordered-dithered pixel sky bands (cached offscreen)
  c.drawImage(getPixelSky(scene, w, h), 0, 0);

  // Crisp pixel stars (batched, no save/restore in loop)
  c.fillStyle = 'rgba(255,255,255,0.34)';
  for (let i = 0; i < 64; i++) {
    if (i % 3 === 0) continue;
    const sx = snap(((seed + i * 163 - cam * 0.05) % w + w) % w, PX);
    const sy = snap((i * i * 31 + seed) % 202, PX);
    c.fillRect(sx, sy, PX, PX);
  }
  c.fillStyle = 'rgba(255,255,255,0.64)';
  for (let i = 0; i < 64; i += 3) {
    const sx = snap(((seed + i * 163 - cam * 0.05) % w + w) % w, PX);
    const sy = snap((i * i * 31 + seed) % 202, PX);
    c.fillRect(sx, sy, PX, PX);
    if (i % 11 === 0) {
      c.fillRect(sx - PX, sy, PX * 3, PX);
      c.fillRect(sx, sy - PX, PX, PX * 3);
    }
  }

  // Cached Pixel Sun / Eclipse Moon stamp
  const sunX = snap(325 + (seed % 430) - cam * 0.034, PX);
  const sunY = snap(122 + ((seed >>> 12) % 65) - camY * 0.14, PX);
  const radius = scene === 'eclipse' ? 66 : 40 + (seed % 18);
  const sunStamp = getSunStamp(scene, radius);
  c.drawImage(sunStamp, sunX - sunStamp.width * 0.5, sunY - sunStamp.height * 0.5);

  // Stepped pixel cloud wisps (batched alpha)
  c.globalAlpha = 0.36;
  c.fillStyle = far;
  for (let i = 0; i < 9; i++) {
    const cx = snap((((i * 237 + seed + t * 0.09 - cam * 0.09) % (w + 400)) + (w + 400)) % (w + 400) - 200, PX);
    const cy = snap(104 + i * 16, PX);
    const cw = snap(78 + i * 14, PX);
    c.fillRect(cx - cw * 0.5, cy, cw, PX * 2);
    c.fillRect(cx - cw * 0.32, cy - PX * 2, cw * 0.64, PX * 2);
  }
  c.globalAlpha = 1;

  // Far (0.14x) and Near (0.30x) cached pixel-art biome silhouette strips
  const drawHeight = Math.min(STRIP_H, Math.max(PX, horizon));
  for (const layer of [0, 1] as const) {
    const { canvas: strip, stripW } = getParallaxStrip(scene, seed, layer);
    const offset = cam * (layer ? 0.3 : 0.14) + (seed % 640);
    const startX = -((snap(offset, PX) % stripW + stripW) % stripW);
    for (let x = startX; x < w; x += stripW) {
      c.drawImage(strip, 0, 0, stripW, drawHeight, x, 0, stripW, drawHeight);
    }
  }

  // Bayer-dithered pixel mist at the horizon (cached offscreen)
  const mistBottom = Math.min(h, horizon);
  const mistTop = snap(mistBottom - 144, PX);
  c.drawImage(getPixelMist(scene, w, 144), 0, mistTop);

  // Lower pixel abyss / shimmering water surface
  if (horizon < h) {
    c.fillStyle = sky;
    c.fillRect(0, horizon, w, h - horizon);
    c.globalAlpha = 0.72;
    c.fillStyle = glow;
    c.fillRect(0, horizon, w, PX);
    c.globalAlpha = 0.36;
    for (let i = 0; i < 36; i++) {
      const rx = snap((((seed + i * 157 + t * 0.35 - cam * 0.61) % w) + w) % w, PX);
      const ry = snap(horizon + PX * 2 + ((i * 17) % 36), PX);
      c.fillRect(rx, ry, snap(10 + i, PX), PX);
    }
    c.globalAlpha = 1;
  }

  // Pixel biome ambient motes / rain / petals / embers (batched)
  if (scene === 'docks') {
    c.globalAlpha = 0.38;
    c.fillStyle = '#CFFAFE';
    for (let i = 0; i < 54; i++) {
      const x = snap((((seed + i * 197 + Math.sin(i + t / 65) * 16 - cam * 0.48) % w) + w) % w, PX);
      const y = snap((((i * 71 + t * 5.2) % horizon) + horizon) % horizon, PX);
      c.fillRect(x, y, PX, PX * 2);
      c.fillRect(x - PX, y + PX * 2, PX, PX * 2);
      c.fillRect(x - PX * 2, y + PX * 4, PX, PX * 2);
    }
  } else if (scene === 'orchid') {
    c.globalAlpha = 0.65;
    c.fillStyle = light;
    for (let i = 0; i < 54; i++) {
      const x = snap((((seed + i * 197 + Math.sin(i + t / 65) * 16 - cam * 0.48) % w) + w) % w, PX);
      const y = snap((((i * 71 + t * 0.56) % horizon) + horizon) % horizon, PX);
      const flip = ((t >> 3) + i) % 2 === 0;
      c.fillRect(x, y, flip ? PX * 2 : PX, flip ? PX : PX * 2);
    }
  } else {
    c.globalAlpha = 0.62;
    c.fillStyle = light;
    const speed = scene === 'forge' ? -0.9 : 0.56;
    for (let i = 0; i < 54; i++) {
      const x = snap((((seed + i * 197 + Math.sin(i + t / 65) * 16 - cam * 0.48) % w) + w) % w, PX);
      const y = snap((((i * 71 + t * speed) % horizon) + horizon) % horizon, PX);
      c.fillRect(x, y, i % 3 === 0 ? PX * 2 : PX, PX);
    }
  }

  c.restore();
}
