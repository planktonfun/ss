import { normalizeSeed } from './fixed';
import type { Scenery, SimState } from './types';

export const groundColors: Record<Scenery, [string, string, string]> = {
  grove: ['#23530D', '#4B9619', '#7BD42A'],
  forge: ['#702F1F', '#D46826', '#FFBD58'],
  frost: ['#25638F', '#79BFE4', '#DEFAFF'],
  docks: ['#154956', '#289392', '#7EF5D6'],
  eclipse: ['#622046', '#B9436E', '#FF97A6'],
  orchid: ['#55337A', '#9D69D4', '#FDB4F0'],
};

// Sky, horizon, far ridge, near silhouette, light.
const skyColors = {
  forge: ['#210F23', '#F59042', '#893932', '#421D27', '#FFDC87'],
  frost: ['#101936', '#99E0F5', '#4D7DB0', '#233E6B', '#E3FFFD'],
  docks: ['#081426', '#48879D', '#23516A', '#102E40', '#FFC475'],
  eclipse: ['#170E28', '#CE505B', '#72324D', '#32172D', '#FFAF72'],
  orchid: ['#191331', '#B980BD', '#654886', '#291E46', '#FFE0F7'],
};

type Pen = CanvasRenderingContext2D;
const tau = Math.PI * 2;

function disc(c: Pen, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

function peak(c: Pen, x: number, y: number, width: number, bottom: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(x - width, bottom);
  c.lineTo(x, y);
  c.lineTo(x + width, bottom);
  c.fill();
}

function cable(c: Pen, x: number, y: number, span: number, dip: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + span / 2, y + dip * 2, x + span, y);
  c.stroke();
}

function windowLight(c: Pen, x: number, y: number, color: string) {
  disc(c, x, y, 10, color + '20');
  c.fillStyle = color;
  c.fillRect(x - 1.5, y - 4, 3, 8);
}

// Layers scroll at different speeds. All silhouettes sit behind the collision
// plane and use lower contrast than the inked edges of playable platforms.
export function drawScenery(c: Pen, state: SimState, cam: number, w: number, h: number, camY = 0) {
  const scene = state.scenery;
  if (scene === 'grove') return;
  const [sky, glow, far, near, light] = skyColors[scene];
  const seed = normalizeSeed(state.seed ^ (state.scenario === 12 ? state.sector : 0));
  const t = state.tick;
  const horizon = state.levelH > 540 ? Math.max(240, state.levelH - 44 - camY) : h - 44;
  c.save();
  const gradient = c.createLinearGradient(0, 0, 0, Math.max(h, horizon));
  gradient.addColorStop(0, sky);
  gradient.addColorStop(0.84, glow);
  gradient.addColorStop(1, near);
  c.fillStyle = gradient;
  c.fillRect(0, 0, w, h);
  const sunX = 325 + seed % 430 - cam * 0.034;
  const sunY = 122 + (seed >>> 12) % 65 - camY * 0.14;
  const halo = c.createRadialGradient(sunX, sunY, 25, sunX, sunY, 222);
  halo.addColorStop(0, light + '84');
  halo.addColorStop(1, light + '00');
  c.fillStyle = halo;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    c.fillStyle = i % 3 ? '#ffffff47' : '#ffffff89';
    c.fillRect((seed + i * 163 - cam * 0.05) % w, (i * i * 31 + seed) % 202, 1.3, 1.3);
  }
  const radius = scene === 'eclipse' ? 68 : 42 + seed % 18;
  disc(c, sunX, sunY, radius, light + 'C9');
  if (scene === 'eclipse') {
    disc(c, sunX + 2, sunY - 2, radius - 4, sky);
    c.strokeStyle = light + '78';
    c.lineWidth = 1;
    for (const r of [80, 85]) {
      c.beginPath();
      c.arc(sunX, sunY, r, 0, tau);
      c.stroke();
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = (i * 237 + seed + t * 0.09 - cam * 0.09) % (w + 400) - 200;
    c.fillStyle = far + '59';
    c.beginPath();
    c.ellipse(x, 108 + i * 15, 65 + i * 11, 3 + i % 5, 0, 0, tau);
    c.fill();
  }

  for (let layer = 0; layer < 2; layer++) {
    const span = layer ? 230 : 144;
    const offset = cam * (layer ? 0.30 : 0.14) + seed % 640;
    const color = layer ? near : far;
    for (let i = Math.floor(offset / span) - 1; i <= Math.ceil((w + offset) / span) + 1; i++) {
      const x = i * span - offset;
      const hash = normalizeSeed(seed + i * 97 + layer * 511);
      const y = 126 + hash % 126 + layer * 65;
      if (scene === 'frost') {
        // Fractured crystal ridges with two differently lit facets.
        peak(c, x, y, span * 0.93, horizon, color);
        peak(c, x, y, span * 0.27, y + 74, layer ? '#4B75A7' : '#96C5E3');
        c.fillStyle = '#D4FCFF32';
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + span * 0.93, horizon);
        c.lineTo(x + 24, horizon);
        c.fill();
        peak(c, x - 51, y + 63, 42, horizon, color);
      } else if (scene === 'docks') {
        // Slung ropes, lanterns, and curved lateen sails.
        c.fillStyle = color;
        c.fillRect(x - 3, y - 52, 6, horizon - y + 52);
        c.beginPath();
        c.moveTo(x + 6, y - 40);
        c.quadraticCurveTo(x + 44, y + 50, x + span * 0.72, horizon - 70);
        c.lineTo(x + 6, horizon - 44);
        c.quadraticCurveTo(x + 34, y + 32, x + 6, y - 40);
        c.fill();
        if (layer) {
          cable(c, x, 182, span, 48, color);
          windowLight(c, x + span / 2, 237, light);
        }
      } else if (scene === 'orchid') {
        c.strokeStyle = color;
        c.lineWidth = 12 + layer * 7;
        c.beginPath();
        c.moveTo(x, horizon);
        c.quadraticCurveTo(x - 56, y + 125, x + 25, y);
        c.moveTo(x - 10, y + 86);
        c.lineTo(x + 70, y + 29);
        c.stroke();
        for (let n = 0; n < 8; n++) {
          const cx = x - 44 + n * 18;
          const cy = y + 32 * Math.sin(n * 1.3 + i);
          disc(c, cx, cy, 31, color);
          disc(c, cx, cy - 14, 20, '#E78CD22B');
        }
        if (layer) {
          c.fillStyle = color;
          c.fillRect(x + 81, y + 10, 2, 70);
          windowLight(c, x + 82, y + 80, light);
        }
      } else {
        // Kilns and smokestacks in the mill, paired spires in the vault.
        c.fillStyle = color;
        c.fillRect(x - 40, y + 52, 80, horizon - y - 52);
        for (const dx of [-28, 28]) {
          c.fillStyle = color;
          c.fillRect(x + dx - 8, y, 16, horizon - y);
          if (scene === 'forge') {
            c.fillRect(x + dx - 12, y, 24, 7);
            for (let k = 0; k < 6; k++) {
              disc(c, x + dx + k * 8, y - 10 - k * 13, 9 + k * 3, color + '52');
            }
          } else {
            peak(c, x + dx, y - 70, 13, y, color);
            peak(c, x, y - 18, 25, y + 54, color);
          }
          if (layer) windowLight(c, x + dx, y + 27, light);
        }
        if (layer) {
          disc(c, x, y + 82, 19, sky);
          disc(c, x, y + 82, 13, light + '7A');
          c.strokeStyle = color;
          c.lineWidth = 3;
          c.beginPath();
          for (let n = 0; n < 4; n++) {
            const angle = n * Math.PI / 4 + (scene === 'forge' ? t * 0.012 : 0);
            const a = 15 * Math.cos(angle), b = 15 * Math.sin(angle);
            c.moveTo(x - a, y + 82 - b);
            c.lineTo(x + a, y + 82 + b);
          }
          c.stroke();
          cable(c, x, 222, span, 62, color);
        }
      }
    }
  }
  const mistTop = Math.min(h, horizon) - 172;
  const mistBottom = Math.min(h, horizon);
  const mist = c.createLinearGradient(0, mistTop, 0, mistBottom);
  mist.addColorStop(0, glow + '00');
  mist.addColorStop(1, glow + '86');
  c.fillStyle = mist;
  c.fillRect(0, mistTop, w, 172);
  if (horizon < h) {
    c.fillStyle = sky;
    c.fillRect(0, horizon, w, h - horizon);
    c.fillStyle = glow + 'B8';
    c.fillRect(0, horizon, w, 2);
    for (let i = 0; i < 38; i++) {
      c.fillStyle = glow + '5C';
      c.fillRect((seed + i * 157 + t * 0.35 - cam * 0.61) % w, horizon + (i * 17) % 40, 9 + i, 1);
    }
  }
  for (let i = 0; i < 58; i++) {
    const speed = scene === 'docks' ? 5.2 : scene === 'forge' ? -0.9 : 0.56;
    const x = (seed + i * 197 + Math.sin(i + t / 65) * 16 - cam * 0.48) % w;
    const y = ((i * 71 + t * speed) % horizon + horizon) % horizon;
    c.fillStyle = light + '9C';
    if (scene === 'docks') {
      c.strokeStyle = '#CFFAFE55';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 3, y + 13);
      c.stroke();
    } else if (scene === 'orchid') {
      c.beginPath();
      c.ellipse(x, y, 3.4, 1.7, t * 0.035 + i, 0, tau);
      c.fill();
    } else c.fillRect(x, y, 1 + i % 2, 2);
  }
  c.restore();
}
