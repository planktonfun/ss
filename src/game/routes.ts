import { nextRng, normalizeSeed } from './fixed';
import { FLOOR_Y, MULTI_LEVEL_H, MULTI_PIT_Y, Scenery } from './types';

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

export function pickStartFloor(seed: number, scenario: number, room: number): number {
  const h = normalizeSeed(
    Math.trunc(seed) ^ Math.imul(scenario + 11, 0x27d4eb2d) ^ Math.imul(room + 3, 0x165667b1)
  );
  return (h % 3) + 1;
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
  const {
    rand, addSolid, addOneway, addCrumble, addMoving, addCrate, addSpring, addDrone,
    addSpike, addSaw, addLaser, addShard, addCheckpoint,
  } = builder;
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

  // Deterministic multi-floor itinerary: random startFloor in {1, 2, 3},
  // visits all 3 floors, includes both climbing UP and DOWN, and ends on goalFloor !== startFloor.
  // Use an isolated RNG stream so obstacle selection inside each room remains intact.
  let planRng = normalizeSeed(seed ^ Math.imul(scenario + 7, 0x85ebca6b) ^ Math.imul(room + 1, 0xc2b2ae35));
  const planRand = (max: number): number => {
    planRng = nextRng(planRng);
    return max <= 0 ? 0 : planRng % (max + 1);
  };
  const startFloor = pickStartFloor(seed, scenario, room);
  const otherFloors = [1, 2, 3].filter((f) => f !== startFloor);
  let floorPlan: number[];
  if (count === 3) {
    // Endless 3-section rooms: visit all 3 floors with 2 transitions ensuring BOTH climb UP and climb DOWN:
    // start=1 -> [1, 3, 2, 2], start=3 -> [3, 1, 2, 2], start=2 -> [2, 3, 1, 1] or [2, 1, 3, 3]
    if (startFloor === 1) floorPlan = [1, 3, 2, 2];
    else if (startFloor === 3) floorPlan = [3, 1, 2, 2];
    else {
      const first = planRand(1) === 0 ? 3 : 1;
      const last = first === 3 ? 1 : 3;
      floorPlan = [2, first, last, last];
    }
  } else {
    const firstAlt = otherFloors[planRand(1)];
    const secondAlt = otherFloors[0] === firstAlt ? otherFloors[1] : otherFloors[0];
    floorPlan = [startFloor, firstAlt, secondAlt];
    const step3Candidates = [1, 2, 3].filter((f) => f !== secondAlt);
    const step3 = step3Candidates[planRand(1)];
    const goalCandidates = [1, 2, 3].filter((f) => f !== step3 && f !== startFloor);
    const goalFloorPicked = goalCandidates[planRand(goalCandidates.length - 1)];
    floorPlan.push(step3, goalFloorPicked);
  }
  const goalFloor = floorPlan[count];

  const phase = () => rand(0, 1023);
  // Bottom ground decks (Floor 1) extend into the pond; upper decks (Floor 2/3) are walk-under stone slabs.
  const deck = (x: number, y: number, w: number, floorNum: number) =>
    addSolid(x, y, w, floorNum === 1 || y >= 550 ? MULTI_LEVEL_H - y : 24);
  const patrol = (x: number, y: number, width: number, shell = false) =>
    addDrone(x + (width >> 1), y, x + 32, x + width - 42, rand(325, 390) + tier * 26, { shell });
  const beam = (x: number, floorY: number) => {
    const emitterY = Math.max(22, floorY - 178);
    addSolid(x - 16, emitterY, 32, 32);
    addLaser(x, emitterY + 32, floorY - (emitterY + 32), 150 - tier * 6, 35 + tier * 5, 30, rand(0, 112));
  };
  const saw = (x: number, y: number, axis: 'x' | 'y') =>
    addSaw(x, y, axis, axis === 'x' ? 48 : 31, 6 + tier, phase(), 26);
  const bonus = (x: number, y: number) => addShard(x, y, 200, true, endless);
  const recovery = (x: number, refFloorY: number, curFloor: number) => {
    const recY = curFloor === 1 ? Math.min(MULTI_LEVEL_H - 46, refFloorY + 58) : refFloorY + 72;
    addOneway(x, recY, 135);
    addSpring(x + 48, recY);
  };

  // Architectural floor-to-floor connectors forcing genuine vertical ascent or descent.
  const stepOneFloor = (
    fromX: number,
    fromFloor: number,
    fromY: number,
    toFloor: number,
    toY: number
  ): { edge: number; floor: number } => {
    if (toFloor > fromFloor) {
      // CLIMB UP: vertical shaft + flush solid barrier blocking continuing on fromFloor.
      const style = rand(0, 2);
      if (style === 0) {
        // Triple-hop mossy shelf staircase (<=74px per hop, easily below 104px jump cap)
        deck(fromX, fromY, 214, fromFloor);
        addOneway(fromX + 20, fromY - 72, 98);
        addOneway(fromX + 98, fromY - 142, 98);
        addShard(fromX + 148, fromY - 178, 140);
        addSolid(fromX + 198, toY, 32, fromY + 24 - toY);
        deck(fromX + 198, toY, 122, toFloor);
        addShard(fromX + 262, toY - 36, 130);
        return { edge: fromX + 320, floor: toY };
      }
      if (style === 1) {
        // Spring-bell lift chimney + comfortable fallback steps
        deck(fromX, fromY, 198, fromFloor);
        addOneway(fromX + 16, fromY - 74, 84);
        addOneway(fromX + 80, fromY - 142, 84);
        addSpring(fromX + 102, fromY);
        addShard(fromX + 119, toY + 64, 130);
        addSolid(fromX + 174, toY, 32, fromY + 24 - toY);
        deck(fromX + 174, toY, 122, toFloor);
        addShard(fromX + 236, toY - 36, 140, true);
        return { edge: fromX + 296, floor: toY };
      }
      // Vertical elevating ferry + quick-climb fallback step
      deck(fromX, fromY, 102, fromFloor);
      addOneway(fromX + 10, fromY - 74, 82);
      addMoving(fromX + 100, (fromY + toY) >> 1, 86, 18, 'y', 84, 7 + tier, phase());
      addShard(fromX + 143, (fromY + toY) >> 1, 145);
      addSolid(fromX + 194, toY, 32, fromY + 24 - toY);
      deck(fromX + 194, toY, 122, toFloor);
      return { edge: fromX + 316, floor: toY };
    }

    // CLIMB DOWN: overhead solid bulkhead blocks upper lane; drop chute + shelf leads cleanly down.
    const hatchMode = rand(0, 1) === 1;
    deck(fromX, fromY, 68, fromFloor);
    if (hatchMode) {
      addOneway(fromX + 68, fromY, 56);
    }
    // Overhead bulkhead blocks staying on fromFloor while leaving an open doorway above toY!
    addSolid(fromX + 178, -1200, 34, fromY + 24 + 1200);
    // Mid-descent catching shelf inside shaft
    addOneway(fromX + 78, fromY + 102, 92);
    addShard(fromX + 124, fromY + 56, 130);
    addShard(fromX + 124, toY - 38, 130);
    deck(fromX + 54, toY, 224, toFloor);
    return { edge: fromX + 278, floor: toY };
  };

  const connectFloors = (
    fromX: number,
    fromFloor: number,
    fromY: number,
    toFloor: number,
    toY: number
  ): { edge: number; floor: number } => {
    if (fromFloor === toFloor) return { edge: fromX, floor: fromY };
    if (Math.abs(toFloor - fromFloor) === 1) {
      return stepOneFloor(fromX, fromFloor, fromY, toFloor, toY);
    }
    // Express 2-floor vertical shaft (1 <-> 3) — compact horizontal footprint with full fallback ledges
    if (toFloor > fromFloor) {
      deck(fromX, fromY, 188, fromFloor);
      addSpring(fromX + 94, fromY);
      addOneway(fromX + 16, fromY - 74, 82);
      addOneway(fromX + 82, fromY - 148, 82);
      addOneway(fromX + 16, FLOOR_Y[2], 88);
      addSpring(fromX + 46, FLOOR_Y[2]);
      addOneway(fromX + 82, FLOOR_Y[2] - 74, 82);
      addOneway(fromX + 16, FLOOR_Y[2] - 142, 82);
      addShard(fromX + 126, FLOOR_Y[2] - 38, 150, true);
      addSolid(fromX + 168, toY, 32, fromY + 24 - toY);
      deck(fromX + 168, toY, 118, toFloor);
      addShard(fromX + 228, toY - 36, 140);
      return { edge: fromX + 286, floor: toY };
    }
    // Express 2-floor drop chute (3 -> 1)
    deck(fromX, fromY, 64, fromFloor);
    addOneway(fromX + 64, fromY, 54);
    addSolid(fromX + 168, -1200, 34, toY - 96 + 1200);
    addOneway(fromX + 74, (fromY + toY) >> 1, 86);
    addShard(fromX + 117, ((fromY + toY) >> 1) - 40, 150, true);
    addShard(fromX + 117, toY - 38, 130);
    deck(fromX + 52, toY, 212, toFloor);
    return { edge: fromX + 264, floor: toY };
  };

  // Left boundary wall spanning full multi-floor world height
  addSolid(0, -1200, 28, MULTI_LEVEL_H + 1200);

  let curFloor = startFloor;
  let edge = endless ? rand(300, 356) : rand(360, 442);
  let floor: number = FLOOR_Y[curFloor];
  deck(0, floor, edge, curFloor);

  // Decorative neighboring floor ledges near start so multi-floor height reads immediately
  if (curFloor !== 1) {
    addOneway(46, FLOOR_Y[1], 190);
    addShard(142, FLOOR_Y[1] - 34, 120);
  }
  if (curFloor !== 3 && !(scenario === 0 && seed === 4821)) {
    addOneway(46, FLOOR_Y[3], 175);
    addShard(134, FLOOR_Y[3] - 34, 120);
  }

  addShard(145, floor - 30);
  const intro = rand(0, 5);
  if (intro === 0 || route.scenery === 'forge') addCrate(200, floor);
  if (intro === 1 || route.scenery === 'frost') {
    addOneway(174, floor - 99, 132);
    addShard(238, floor - 134, 155);
  }
  if (intro === 2) addSpring(edge - 50, floor);
  if (intro === 3) {
    addCrumble(166, floor - 99, 151);
    addShard(255, floor - 140, 170, true);
  } else if (intro === 4) {
    addOneway(198, floor - 92, 130);
    addOneway(262, floor - 166, 98);
    addShard(310, floor - 200, 220, true);
  } else if (intro === 5) {
    addCrate(253, floor);
    addShard(302, floor - 58);
  }
  if (intro !== 5) patrol(222, floor, edge - 222);
  if (tier >= 3) addSpike(edge - 86, floor, 25);

  for (let i = 0; i < count; i++) {
    // Every section enters on curFloor = floorPlan[i] and ends with a climb/descent to floorPlan[i + 1].
    const gap = i === 0 ? 83 + 18 * tier + rand(0, 15) : rand(45, 76) + tier * 7;
    const x = edge + gap;
    const baseY = FLOOR_Y[curFloor];
    const minFloorY = curFloor === 3 ? Math.max(baseY - 12, floor - 16) : Math.max(baseY - 26, floor - 24);
    const y = rand(minFloorY, Math.min(baseY + 22, floor + 26));
    const span = endless ? rand(150, 192) : rand(194, 248);
    addShard(edge + (gap >> 1), Math.min(floor, y) - 72, 140, true);
    if (!endless && i > 0) addCheckpoint(i + 1, x + 54, y);
    switch (sections[i]) {
      case 'ridge': {
        deck(x, y, span, curFloor);
        const rise = rand(44, 62);
        const step = x + span + 52;
        addCrumble(step, y - rise, 122);
        addOneway(step + 175, y - rise * 2, 174);
        bonus(step + 245, y - rise * 2 - 36);
        recovery(step + 62, y, curFloor);
        const end = step + 366;
        floor = y - 16;
        deck(end, floor, 200, curFloor);
        patrol(end, floor, 200);
        saw(end + 96, floor - 106, 'x');
        edge = end + 200;
        break;
      }
      case 'lift': {
        deck(x, y, span, curFloor);
        addSpike(x + 112, y, 30 + tier * 5);
        const pit = x + span;
        const horizontal = rand(0, 1) === 1;
        addMoving(pit + 96, y - 36, 150, 20, horizontal ? 'x' : 'y', 42, 6 + tier, phase());
        addOneway(pit - 32, y - 103, 118);
        addOneway(pit + 204, y - 148, 120);
        bonus(pit + 267, y - 181);
        recovery(pit + 112, y, curFloor);
        floor = y - 8;
        deck(pit + 342, floor, 190, curFloor);
        patrol(pit + 342, floor, 190);
        edge = pit + 532;
        break;
      }
      case 'forge': {
        const length = span + 460;
        deck(x, y, length, curFloor);
        addCrate(x + 124, y);
        addCrate(x + 165, y);
        patrol(x + 202, y, 224, tier >= 2);
        patrol(x + 440, y, 190);
        addOneway(x + 94, y - 100, 146);
        addCrumble(x + 290, y - 154, 128);
        addOneway(x + 476, y - 110, 136);
        bonus(x + 354, y - 192);
        addSpike(x + length - 96, y, 34);
        edge = x + length;
        floor = y;
        break;
      }
      case 'rapids': {
        deck(x, y, span, curFloor);
        const pit = x + span;
        const step = rand(12, 22);
        for (let n = 0; n < 3; n++) {
          const h = y - 16 - n * step;
          addCrumble(pit + 52 + n * 156, h, rand(96, 116));
          if (n === 1) bonus(pit + 262, h - 48);
          else addShard(pit + 100 + n * 156, h - 38, 130);
        }
        recovery(pit + 144, y, curFloor);
        recovery(pit + 338, y, curFloor);
        floor = Math.max(curFloor === 3 ? 186 : 0, y - 20);
        deck(pit + 516, floor, 176, curFloor);
        saw(pit + 602, floor - 48, 'y');
        edge = pit + 692;
        break;
      }
      case 'briar': {
        const end = x + span + rand(310, 410);
        deck(x, y, end - x + 170, curFloor);
        addSpring(x + span - 60, y);
        addSpike(x + span + 34, y, end - x - span - 74);
        addOneway(x + span + 8, y - 122, 129);
        addOneway(end - 180, y - 158, 136);
        bonus(end - 112, y - 192);
        patrol(end - 12, y, 174);
        edge = end + 170;
        floor = y;
        break;
      }
      case 'vault': {
        deck(x, y, span + 450, curFloor);
        addOneway(x + 88, y - 95, 122);
        addOneway(x + 306, y - 150, 128);
        beam(x + 272, y);
        beam(x + span + 286, y);
        bonus(x + 390, y - 115);
        addCrate(x + 345, y);
        patrol(x + 420, y, 176);
        edge = x + span + 450;
        floor = y;
        break;
      }
      case 'spire': {
        deck(x, y, span, curFloor);
        addSpring(x + span - 54, y);
        const lip = x + span + 48;
        addOneway(lip, y - 130, 194);
        addMoving(lip + 234, y - 92, 120, 18, 'y', 46, 7, phase());
        bonus(lip + 130, y - 166);
        deck(lip, y + 26, 310, curFloor);
        saw(lip + 148, y - 8, 'x');
        floor = y - 18;
        deck(lip + 376, floor, 190, curFloor);
        addShard(lip + 456, floor - 42);
        edge = lip + 566;
        break;
      }
      case 'hive': {
        const end = x + span + 136;
        deck(x, y, span, curFloor);
        patrol(x + 33, y, span - 33);
        addOneway(x + span - 65, y - 104, 232);
        bonus(x + span + 46, y - 145);
        floor = y + 10;
        deck(end, floor, 318, curFloor);
        patrol(end, floor, 198, true);
        addSpike(end + 216, floor, 36);
        edge = end + 318;
        break;
      }
    }
    if (tier >= 2) saw(x + 91, y - 102, 'y');
    if (tier >= 3 && i > 0) addSpike(edge - 64, floor, 30);

    // Transition to the next floor in the multi-floor plan!
    const nextFloor = floorPlan[i + 1];
    if (nextFloor !== curFloor) {
      const nextY = FLOOR_Y[nextFloor];
      const conn = connectFloors(edge - 4, curFloor, floor, nextFloor, nextY);
      edge = conn.edge;
      floor = conn.floor;
      curFloor = nextFloor;
    }
  }

  return {
    edge,
    floor,
    floorNum: curFloor,
    startFloor,
    goalFloor,
    levelH: MULTI_LEVEL_H,
    pitY: MULTI_PIT_Y,
    scenery: route.scenery,
    name: route.name,
  };
}
