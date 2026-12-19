import { nextRng, normalizeSeed } from './fixed';
import type { Scenery } from './types';

type Section = 'lift' | 'ridge' | 'forge' | 'rapids' | 'briar' | 'vault' | 'spire' | 'hive';
interface Route {
  name: string;
  scenery: Scenery;
  sections: Section[];
}

// Keep a signature traversal in every course. The rest of the route comes
// from a shuffled pool, so the same challenge never occurs twice in a room.
const routes: Route[] = [
  { name: 'Moss Grotto', scenery: 'grove', sections: ['briar', 'lift', 'ridge', 'forge', 'spire', 'rapids'] },
  { name: 'Bonebottom', scenery: 'forge', sections: ['forge', 'ridge', 'rapids', 'hive', 'spire', 'briar'] },
  { name: 'Marrow Steps', scenery: 'frost', sections: ['ridge', 'lift', 'vault', 'spire', 'rapids', 'hive'] },
  { name: 'Deep Docks', scenery: 'docks', sections: ['vault', 'rapids', 'briar', 'hive', 'lift', 'forge'] },
  { name: 'Moss Titan', scenery: 'grove', sections: ['spire', 'vault', 'lift', 'briar', 'rapids'] },
];

const loom: Route[] = [
  { name: 'Glass Ascent', scenery: 'frost', sections: ['ridge', 'spire', 'lift', 'rapids', 'hive'] },
  { name: 'Ember Mill', scenery: 'forge', sections: ['forge', 'hive', 'vault', 'lift', 'briar'] },
  { name: 'Floodgates', scenery: 'docks', sections: ['rapids', 'vault', 'lift', 'ridge', 'forge'] },
  { name: 'Briar Crown', scenery: 'grove', sections: ['briar', 'hive', 'spire', 'rapids', 'ridge'] },
];

// A bag of four different rooms between boss gates. Derive its order from
// the cycle seed, independently of the number of draws inside each room.
function loomRoute(seed: number, room: number): Route {
  const order = [...loom];
  let rng = normalizeSeed(seed ^ Math.imul(Math.floor((room - 1) / 5) + 1, 0x51ed270b));
  for (let i = order.length - 1; i > 0; i--) {
    rng = nextRng(rng);
    const j = rng % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  // The fifth room is built separately as an arena.
  return order[(room - 1) % 5];
}

interface Builder {
  rand: (min: number, max: number) => number;
  addSolid: (x: number, y: number, w: number, h: number) => void;
  addOneway: (x: number, y: number, w: number) => void;
  addCrumble: (x: number, y: number, w: number) => void;
  addMoving: (x: number, y: number, w: number, h: number, axis: 'x' | 'y', amp: number, speed: number, phase: number) => void;
  addCrate: (x: number, floor: number) => void;
  addSpring: (x: number, floor: number) => void;
  addDrone: (x: number, y: number, left: number, right: number, speed: number, options?: { shell: boolean }) => void;
  addSpike: (x: number, floor: number, width: number) => void;
  addSaw: (x: number, y: number, axis: 'x' | 'y', amp: number, speed: number, phase: number, size: number) => void;
  addLaser: (x: number, y: number, h: number, period: number, on: number, warn: number, phase: number) => void;
  addShard: (x: number, y: number, value?: number, crystal?: boolean, bloom?: boolean) => void;
  addCheckpoint: (sector: number, x: number, floor: number) => void;
}

export function buildRoute(builder: Builder, scenario: number, seed: number, room: number) {
  const { rand, addSolid, addOneway, addCrumble, addMoving, addCrate, addSpring, addDrone,
    addSpike, addSaw, addLaser, addShard, addCheckpoint } = builder;
  const endless = scenario === 12;
  const approach = scenario === 8;
  const route = endless ? loomRoute(seed, room) : routes[scenario === 0 ? 0 : scenario - 4];
  const tier = endless ? Math.min(4, Math.floor(room / 3)) : approach ? 1 : Math.max(0, scenario - 4);
  const count = endless ? 3 : approach ? 2 : 4;
  const pool = route.sections.slice(1);
  const sections = [route.sections[0]];
  while (sections.length < count) sections.push(pool.splice(rand(0, pool.length - 1), 1)[0]);
  // On endless runs the opening landmark identifies the room's challenge.
  if (!endless) {
    const index = rand(0, count - 1);
    [sections[0], sections[index]] = [sections[index], sections[0]];
  }
  const phase = () => rand(0, 1023);
  const ground = (x: number, y: number, w: number) => addSolid(x, y, w, 540 - y);
  const patrol = (x: number, y: number, width: number, shell = false) =>
    addDrone(x + (width >> 1), y, x + 32, x + width - 42, rand(325, 390) + tier * 26, { shell });
  const beam = (x: number, floor: number) => {
    addSolid(x - 18, 82, 46, 67);
    addLaser(x, 149, floor - 149, 150 - tier * 6, 35 + tier * 5, 30, rand(0, 112));
  };
  const saw = (x: number, y: number, axis: 'x' | 'y') =>
    addSaw(x, y, axis, axis === 'x' ? 48 : 31, 6 + tier, phase(), 26);
  const bonus = (x: number, y: number) => addShard(x, y, 200, true, endless);
  const recovery = (x: number) => {
    addOneway(x, 474, 135);
    addSpring(x + 48, 474);
  };

  addSolid(0, -128, 28, 668);
  let edge = rand(360, 442);
  let floor = 410;
  ground(0, floor, edge);
  addShard(145, 380);
  const intro = rand(0, 5);
  if (intro === 0 || route.scenery === 'forge') addCrate(200, floor);
  if (intro === 1 || route.scenery === 'frost') {
    addOneway(174, 311, 132);
    addShard(238, 276, 155);
  }
  if (intro === 2) addSpring(edge - 50, floor);
  if (intro === 3) {
    addCrumble(166, 311, 151);
    addShard(255, 270, 170, true);
  } else if (intro === 4) {
    addOneway(244, 318, 154);
    addOneway(396, 244, 144);
    addShard(464, 209, 220, true);
  } else if (intro === 5) {
    addCrate(253, floor);
    addShard(302, 352);
  }
  if (intro !== 5) patrol(222, floor, edge - 222);
  if (tier >= 3) addSpike(edge - 86, floor, 25);

  for (let i = 0; i < count; i++) {
    // Every section starts on a safe landing and ends at a known floor.
    const gap = i === 0 ? 83 + 18 * tier + rand(0, 15) : rand(45, 82) + tier * 8;
    const x = edge + gap;
    const y = rand(Math.max(350, floor - 44), Math.min(416, floor + 56));
    const span = rand(198, 262);
    addShard(edge + (gap >> 1), Math.min(floor, y) - 72, 140, true);
    if (!endless && i > 0) addCheckpoint(i + 1, x + 54, y);
    switch (sections[i]) {
      case 'ridge': {
        // Climb three shelves before dropping onto a patrolled landing.
        ground(x, y, span);
        const rise = rand(44, 64);
        const step = x + span + 52;
        addCrumble(step, y - rise, 122);
        addOneway(step + 175, y - rise * 2, 174);
        bonus(step + 245, y - rise * 2 - 36);
        recovery(step + 62);
        const end = step + 366;
        floor = y - 24;
        ground(end, floor, 215);
        patrol(end, floor, 215);
        saw(end + 103, floor - 110, 'x');
        edge = end + 215;
        break;
      }
      case 'lift': {
        // Moving ferry and a pair of high ledges above a recovery spring.
        ground(x, y, span);
        addSpike(x + 112, y, 30 + tier * 5);
        const pit = x + span;
        const horizontal = rand(0, 1) === 1;
        addMoving(pit + 96, y - 36, 150, 20, horizontal ? 'x' : 'y', 43, 6 + tier, phase());
        addOneway(pit - 32, y - 103, 118);
        addOneway(pit + 204, y - 151, 120);
        bonus(pit + 267, y - 184);
        recovery(pit + 112);
        floor = y - 10;
        ground(pit + 342, floor, 200);
        patrol(pit + 342, floor, 200);
        edge = pit + 542;
        break;
      }
      case 'forge': {
        // Crate chain below, a collapsing path across the rafters above.
        const length = span + 510;
        ground(x, y, length);
        addCrate(x + 124, y);
        addCrate(x + 165, y);
        patrol(x + 202, y, 244, tier >= 2);
        patrol(x + 469, y, 211);
        addOneway(x + 94, y - 100, 146);
        addCrumble(x + 300, y - 158, 128);
        addOneway(x + 512, y - 110, 141);
        bonus(x + 365, y - 196);
        addSpike(x + length - 96, y, 34);
        edge = x + length;
        floor = y;
        break;
      }
      case 'rapids': {
        // A chain of sinking platforms, with an optional lower spring route.
        ground(x, y, span);
        const pit = x + span;
        const step = rand(12, 24);
        for (let n = 0; n < 3; n++) {
          const h = y - 16 - n * step;
          addCrumble(pit + 52 + n * 160, h, rand(96, 118));
          if (n === 1) bonus(pit + 266, h - 48);
          else addShard(pit + 100 + n * 160, h - 38, 130);
        }
        recovery(pit + 146);
        recovery(pit + 344);
        floor = y - 26;
        ground(pit + 530, floor, 182);
        saw(pit + 622, floor - 48, 'y');
        edge = pit + 712;
        break;
      }
      case 'briar': {
        // A spring sends the player above a long bed of pogo thorns.
        const end = x + span + rand(340, 456);
        ground(x, y, end - x + 175);
        addSpring(x + span - 60, y);
        addSpike(x + span + 34, y, end - x - span - 74);
        addOneway(x + span + 8, y - 126, 129);
        addOneway(end - 180, y - 167, 136);
        bonus(end - 112, y - 201);
        patrol(end - 12, y, 179);
        edge = end + 175;
        floor = y;
        break;
      }
      case 'vault': {
        // Two timed beams guard the lower lane and a bloom floats between them.
        ground(x, y, span + 490);
        addOneway(x + 88, y - 95, 122);
        addOneway(x + 246, y - 183, 160);
        beam(x + 280, y);
        beam(x + span + 320, y);
        bonus(x + 411, y - 115);
        addCrate(x + 360, y);
        patrol(x + 441, y, 190);
        edge = x + span + 490;
        floor = y;
        break;
      }
      case 'spire': {
        ground(x, y, span);
        addSpring(x + span - 54, y);
        const lip = x + span + 48;
        addOneway(lip, y - 135, 198);
        addMoving(lip + 240, y - 92, 120, 18, 'y', 48, 7, phase());
        bonus(lip + 132, y - 171);
        // A lower path stays open even if the spring is missed.
        ground(lip, y + 30, 321);
        saw(lip + 152, y - 5, 'x');
        floor = y - 24;
        ground(lip + 392, floor, 206);
        addShard(lip + 474, floor - 42);
        edge = lip + 598;
        break;
      }
      case 'hive': {
        const end = x + span + 140;
        ground(x, y, span);
        patrol(x + 33, y, span - 33);
        addOneway(x + span - 65, y - 104, 243);
        bonus(x + span + 50, y - 145);
        floor = y + 12;
        ground(end, floor, 334);
        patrol(end, floor, 210, true);
        addSpike(end + 228, floor, 37);
        edge = end + 334;
        break;
      }
    }
    if (tier >= 2) saw(x + 91, y - 102, 'y');
    if (tier >= 3 && i > 0) addSpike(edge - 64, floor, 30);
  }
  return { edge, floor, scenery: route.scenery, name: route.name };
}
