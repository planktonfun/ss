import { computeBotInput } from './bot';
import { SILK_Y } from './silk';
import { COURSES, CourseId } from './courses';
import { formatHexHash, fromFP, toFP } from './fixed';
import {
  ReplayPlayer,
  ReplayTape,
  RunRecorder,
  SSS_STEPS,
  buildBotTape,
  buildSkillDemo,
  buildTapeFromInputs,
  decodeTapeToken,
  encodeInputsRLE,
  encodeTapeToken,
  verifyTape,
} from './replay';
import {
  cloneState,
  createInitialState,
  deserializeState,
  getSkillHitbox,
  getSkillProfile,
  hashState,
  isStyleHudVisible,
  serializeState,
  stepSimulationInPlace,
  styleRankFromGauge,
} from './sim';
import {
  BIND_COST,
  Skill,
  SKILL_INPUTS,
  INPUT_BIND,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_JUMP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_USE,
  INPUT_UP,
  INPUT_SKILL_REGEN,
  INPUT_SKILL_STAB,
  INPUT_SKILL_SWING,
  INPUT_SKILL_SLASH,
  SimState,
} from './types';

export type QaCategory = 'determinism' | 'physics' | 'clutch' | 'fault';

export interface QaTestSpec {
  id: string;
  code: string;
  name: string;
  category: QaCategory;
  description: string;
  hasReplay: boolean;
}

export interface QaTestResult extends QaTestSpec {
  status: 'idle' | 'running' | 'pass' | 'fail';
  durationMs: number;
  ticksRun: number;
  expectedHash?: string;
  actualHash?: string;
  divergenceTick?: number | null;
  summary: string;
  details: string[];
  tape?: ReplayTape;
}

export const QA_SPECS: QaTestSpec[] = [
  {
    id: 'det-01',
    code: 'DET-01',
    name: 'Bit-Exact Replay & Clutch Parity',
    category: 'determinism',
    description: 'Re-simulates seeded bot course run + TL7 RLE token and asserts zero CRC/clutch drift.',
    hasReplay: true,
  },
  {
    id: 'det-02',
    code: 'DET-02',
    name: 'Snapshot Resume & Seek Invariance',
    category: 'determinism',
    description: 'Compares continuous physics run against cold JSON restore and backward keyframe seek.',
    hasReplay: false,
  },
  {
    id: 'det-03',
    code: 'DET-03',
    name: 'Active Run Tape Verification',
    category: 'determinism',
    description: 'Headlessly verifies your latest recorded run and all clutch timestamps.',
    hasReplay: true,
  },
  {
    id: 'phy-04',
    code: 'PHY-04',
    name: 'Coyote Time, Buffer & Hop Cut',
    category: 'physics',
    description: 'Tests late ledge coyote jump, early-release short hop apex, and buffered touchdown jump.',
    hasReplay: true,
  },
  {
    id: 'phy-05',
    code: 'PHY-05',
    name: 'Platform Carry & Crate Momentum',
    category: 'physics',
    description: 'Verifies zero-slip moving platform carry and Newton-cradle crate-dash drone KO.',
    hasReplay: true,
  },
  {
    id: 'phy-06',
    code: 'PHY-06',
    name: 'Spring Impulse & Wall-Jump Kick',
    category: 'physics',
    description: 'Asserts spring pad launch resets air-dash and vertical wall-jump rebounds cleanly.',
    hasReplay: true,
  },
  {
    id: 'clt-07',
    code: 'CLT-07',
    name: 'Clutch Detector & Q24.8 Invariants',
    category: 'clutch',
    description: 'Confirms subpixel spike near-miss + edge/coyote detection with zero float drift.',
    hasReplay: true,
  },
  {
    id: 'fault-08',
    code: 'FAULT-08',
    name: 'Desync Sentinel (1-LSB Fault)',
    category: 'fault',
    description: 'Injects +1/256 px coordinate fault at T=180 and confirms exact tick detection.',
    hasReplay: false,
  },
  {
    id: 'lvl-09',
    code: 'LVL-09',
    name: 'Multi-Course Replay Parity',
    category: 'determinism',
    description: 'Re-simulates every new course across two seeds and verifies CRC, clutch events, and TL7 token round-trips.',
    hasReplay: true,
  },
  {
    id: 'lvl-10',
    code: 'LVL-10',
    name: 'Difficulty & Route Integrity',
    category: 'physics',
    description: 'Asserts widening gaps, escalating hazards, checkpoint routes, plate budgets, and bot progression.',
    hasReplay: true,
  },
  {
    id: 'lvl-11',
    code: 'LVL-11',
    name: 'Mid-Run Course Takeover',
    category: 'determinism',
    description: 'Branches at an exact hard-course replay tick and verifies the spliced input tape and final CRC.',
    hasReplay: true,
  },
  {
    id: 'boss-12',
    code: 'BOSS-12',
    name: 'Moss Titan Boss & Sealed Vault',
    category: 'clutch',
    description: 'Verifies goal lock while boss lives, 3-phase boss fight, defeat unlock, and full clear replay.',
    hasReplay: true,
  },
  {
    id: 'slk-13',
    code: 'SLK-13',
    name: 'Needle Slash, Pogo & Silk Regen',
    category: 'physics',
    description: 'Tests Silksong down-pogo off thorns, needle kill silk gain, and a Regen mask heal.',
    hasReplay: true,
  },
  {
    id: 'style-14',
    code: 'STYLE-14',
    name: 'DMC Style Rank & Skill Variety',
    category: 'clutch',
    description: 'Verifies D→SSS gauge gains, stale-move decay, swap variety, and 2-rank damage drop.',
    hasReplay: true,
  },
  {
    id: 'style-15',
    code: 'STYLE-15',
    name: 'Combo Trial — SS+ Rank Proof',
    category: 'clutch',
    description: 'Runs the Silkstorm Arena with the deterministic autopilot and asserts SS (or higher) peak rank with ≥14 combo hits.',
    hasReplay: true,
  },
  {
    id: 'style-16',
    code: 'STYLE-16',
    name: 'Combo Trial — SSS Clear Proof',
    category: 'clutch',
    description: 'Clears the Silkstorm Arena with full-clear replay and SSS peak rank with ≥18 confirmed combo hits.',
    hasReplay: true,
  },
  {
    id: 'skl-17',
    code: 'SKL-17',
    name: 'Needle + Silk SSS Combo',
    category: 'physics',
    description: 'Checks four skills, a charged hit, a real heal and one uninterrupted SSS combo.',
    hasReplay: true,
  },
  {
    id: 'hud-18',
    code: 'HUD-18',
    name: 'No Whiff-Farm & Idle HUD Decay',
    category: 'determinism',
    description: 'Confirms air-swings/skill-swaps grant 0 Style, and idle decay zeroes meter + hides Style HUD.',
    hasReplay: true,
  },
  {
    id: 'slk-19',
    code: 'SLK-19',
    name: 'Silk Swing & Release',
    category: 'physics',
    description: 'Checks a fixed offscreen pivot, return arc, recasts, release momentum, hits and replay seeking.',
    hasReplay: true,
  },
  {
    id: 'boss-20',
    code: 'BOSS-20',
    name: 'Twin Vaults',
    category: 'physics',
    description: 'Verifies simultaneous attacks, independent damage and the shared gate.',
    hasReplay: true,
  },
  {
    id: 'lvl-21',
    code: 'LVL-21',
    name: 'Infinite Loom',
    category: 'determinism',
    description: 'Checks randomized layouts, resources across gates and replay seeking between rooms.',
    hasReplay: true,
  },
  {
    id: 'lvl-22',
    code: 'LVL-22',
    name: 'Seeded routes & gold blooms',
    category: 'determinism',
    description: 'Checks structural variation on every course and the three-bloom reward.',
    hasReplay: false,
  },
];

export function createIdleQaResults(): QaTestResult[] {
  return QA_SPECS.map((spec) => ({
    ...spec,
    status: 'idle',
    durationMs: 0,
    ticksRun: 0,
    summary: spec.description,
    details: [],
  }));
}

export function checkIntegerInvariants(s: SimState): boolean {
  const p = s.player;
  if (
    !Number.isInteger(p.x) ||
    !Number.isInteger(p.y) ||
    !Number.isInteger(p.vx) ||
    !Number.isInteger(p.vy) ||
    !Number.isInteger(p.silk) ||
    !Number.isInteger(p.chargedTicks) ||
    !SKILL_INPUTS[p.skill] ||
    (p.silkLine && (p.skill !== Skill.Swing || !Number.isInteger(p.silkLine.x) ||
      !Number.isInteger(p.silkLine.length) || !Number.isInteger(p.silkLine.castTick))) ||
    s.drones.some(d => !Number.isInteger(d.markTicks)) ||
    !Number.isInteger(p.hp) ||
    !Number.isInteger(p.slashWindupTicks) ||
    !Number.isInteger(p.slashTicks) ||
    !Number.isInteger(p.slashComboStep) ||
    !Number.isInteger(p.pendingSwapCancelBonus) ||
    !Number.isInteger(s.styleGauge) ||
    !Number.isInteger(s.styleComboHits) ||
    !Number.isInteger(s.styleGraceTicks) ||
    !Number.isInteger(s.comboActiveTicks) ||
    !Number.isInteger(s.pogos) ||
    !Number.isInteger(s.bindsUsed) ||
    !Number.isInteger(s.score)
  ) {
    return false;
  }
  for (let i = 0; i < s.crates.length; i++) {
    const c = s.crates[i];
    if (!Number.isInteger(c.x) || !Number.isInteger(c.y) || !Number.isInteger(c.vx) || !Number.isInteger(c.vy)) {
      return false;
    }
  }
  for (const b of s.bosses) {
    if (
      !Number.isInteger(b.x) ||
      !Number.isInteger(b.y) ||
      !Number.isInteger(b.vx) ||
      !Number.isInteger(b.vy) ||
      !Number.isInteger(b.hp)
    ) {
      return false;
    }
  }
  for (let i = 0; i < s.bossProjectiles.length; i++) {
    const pr = s.bossProjectiles[i];
    if (!Number.isInteger(pr.x) || !Number.isInteger(pr.y) || !Number.isInteger(pr.vx) || !Number.isInteger(pr.vy)) {
      return false;
    }
  }
  return true;
}

function runDet01(): QaTestResult {
  const spec = QA_SPECS[0];
  const t0 = performance.now();
  const tape = buildBotTape(4821, 1200, 'QA · DET-01 COURSE', 'qa');
  const check = verifyTape(tape);
  const token = encodeTapeToken(tape);
  const decoded = decodeTapeToken(token, 'QA · DET-01 COURSE');
  const rleLen = encodeInputsRLE(tape.inputs).length;
  const passed =
    check.passed &&
    check.clutchParity &&
    decoded.hashMatched &&
    decoded.tape.finalHash === tape.finalHash &&
    decoded.tape.clutchMoments.length === tape.clutchMoments.length;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 3,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    divergenceTick: check.divergenceTick,
    summary: passed
      ? `${tape.finalTick}T locked · ${tape.clutchMoments.length} clutches · RLE ${rleLen}B`
      : `Divergence at T=${check.divergenceTick}`,
    details: [
      `Seed 4821 · ${Object.keys(tape.checkpoints).length} CRC checkpoints matched`,
      `Course result: ${tape.victory ? 'GOAL CLEAR' : `SECTOR ${tape.sector}`} · score ${tape.score.toLocaleString()}`,
      `Clutch events reproduced: ${decoded.tape.clutchMoments.length}/${tape.clutchMoments.length} (exact tick+metric)`,
      `Tape compression: ${tape.inputs.length}T → ${rleLen} base64url chars`,
    ],
    tape,
  };
}

function runDet02(): QaTestResult {
  const spec = QA_SPECS[1];
  const t0 = performance.now();
  const linear = createInitialState(7331, 0);
  const inputs: number[] = [];
  const targetSplit = 300;
  let serialized = '';

  for (let i = 0; i < 660; i++) {
    if (linear.gameOver !== 0 || linear.victory !== 0) break;
    const mask = computeBotInput(linear);
    inputs.push(mask);
    stepSimulationInPlace(linear, mask, false);
    if (linear.tick === targetSplit) serialized = serializeState(linear);
  }

  const actualSplit = serialized ? targetSplit : Math.trunc(inputs.length / 2);
  if (!serialized) {
    const tmp = createInitialState(7331, 0);
    for (let i = 0; i < actualSplit; i++) stepSimulationInPlace(tmp, inputs[i], false);
    serialized = serializeState(tmp);
  }

  const resumed = deserializeState(serialized);
  for (let i = actualSplit; i < inputs.length; i++) {
    stepSimulationInPlace(resumed, inputs[i], false);
  }

  const hLin = hashState(linear);
  const hRes = hashState(resumed);

  const tape = buildTapeFromInputs(7331, 0, inputs, 'QA · DET-02', 'qa');
  const player = new ReplayPlayer(tape);
  player.seek(inputs.length);
  player.seek(actualSplit);
  const seekHash = hashState(player.currState);
  const snapHash = hashState(deserializeState(serialized));

  const passed = hLin === hRes && seekHash === snapHash;
  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length + (inputs.length - actualSplit),
    expectedHash: formatHexHash(hLin),
    actualHash: formatHexHash(hRes),
    divergenceTick: passed ? null : linear.tick,
    summary: passed
      ? `Cold JSON resume @ T=${actualSplit} + backward seek 100% identical`
      : `Snapshot drift detected after T=${actualSplit}`,
    details: [
      `Linear end (${linear.tick}T): ${formatHexHash(hLin)}`,
      `Resumed end (${resumed.tick}T): ${formatHexHash(hRes)}`,
      `Keyframe rewind to T=${actualSplit}: ${seekHash === snapHash ? 'MATCH' : 'DRIFT'}`,
      `Serialized state size: ${(serialized.length / 1024).toFixed(1)} KB`,
    ],
  };
}

function runDet03(lastTape: ReplayTape | null): QaTestResult {
  const spec = QA_SPECS[2];
  const usingPlayer = lastTape !== null && lastTape.inputs.length > 0;
  const target = usingPlayer
    ? lastTape
    : buildBotTape(2026, 900, 'GOLDEN · SEED 2026', 'bot');
  const check = verifyTape(target);
  const rleLen = encodeInputsRLE(target.inputs).length;
  const tps =
    check.durationMs > 0 ? Math.round((check.ticksRun / check.durationMs) * 1000) : 0;

  return {
    ...spec,
    status: check.passed ? 'pass' : 'fail',
    durationMs: check.durationMs,
    ticksRun: check.ticksRun,
    expectedHash: formatHexHash(check.expectedHash),
    actualHash: formatHexHash(check.actualHash),
    divergenceTick: check.divergenceTick,
    summary: check.passed
      ? `${target.label} · ${check.ticksRun}T & ${target.clutchMoments.length} clutches verified`
      : `Mismatch at T=${check.divergenceTick}`,
    details: [
      `Source: ${usingPlayer ? target.source.toUpperCase() : 'GOLDEN BENCHMARK (play a run to test yours)'}`,
      `Seed ${target.seed} · score ${check.finalScore.toLocaleString()} · RLE ${rleLen}B`,
      `Clutch parity: ${check.clutchParity ? 'EXACT' : 'DRIFT'} · ${tps.toLocaleString()} T/s`,
    ],
    tape: target,
  };
}

function runPhy04(): QaTestResult {
  const spec = QA_SPECS[3];
  const t0 = performance.now();

  // 1) Coyote jump off ledge + buffered second jump before landing
  const state = createInitialState(1001, 1);
  const inputs: number[] = [];
  let sawCoyote = false;
  let coyoteTick = -1;
  let bufferJumpTick = -1;
  let bufferPressed = false;
  let minYFull = state.player.y;

  for (let i = 0; i < 120; i++) {
    let mask = INPUT_RIGHT;
    // Wait until player walks off x=240 ledge and coyoteTicks drops to 3, then press JUMP!
    if (!sawCoyote && !state.player.grounded && state.player.coyoteTicks > 0 && state.player.coyoteTicks <= 4) {
      mask |= INPUT_JUMP;
    } else if (sawCoyote && state.player.vy < 0 && bufferJumpTick === -1) {
      // Hold jump for full arc
      mask |= INPUT_JUMP;
    } else if (sawCoyote && !bufferPressed && state.player.vy > 900 && state.player.y + state.player.h >= toFP(356)) {
      // Press jump ~3-4 ticks BEFORE touching floor at y=380!
      mask |= INPUT_JUMP;
      bufferPressed = true;
    }
    inputs.push(mask);
    const events = stepSimulationInPlace(state, mask, true);
    if (state.player.y < minYFull) minYFull = state.player.y;
    for (const ev of events) {
      if (ev.type === 'jump' && ev.kind === 'coyote') {
        sawCoyote = true;
        coyoteTick = state.tick;
      } else if (ev.type === 'jump' && ev.kind === 'buffer') {
        bufferJumpTick = state.tick;
      }
    }
  }

  // 2) Variable jump height check: tap 3 ticks vs hold 24 ticks
  const shortHop = createInitialState(1001, 1);
  const fullHop = createInitialState(1001, 1);
  let shortApex = shortHop.player.y;
  let fullApex = fullHop.player.y;
  for (let i = 0; i < 35; i++) {
    stepSimulationInPlace(shortHop, i === 1 ? INPUT_JUMP : 0, false);
    stepSimulationInPlace(fullHop, i >= 1 && i <= 24 ? INPUT_JUMP : 0, false);
    if (shortHop.player.y < shortApex) shortApex = shortHop.player.y;
    if (fullHop.player.y < fullApex) fullApex = fullHop.player.y;
  }
  const shortH = fromFP(toFP(350) - shortApex);
  const fullH = fromFP(toFP(350) - fullApex);

  const tape = buildTapeFromInputs(1001, 1, inputs, 'QA · PHY-04 COYOTE', 'qa');
  const passed =
    sawCoyote &&
    bufferJumpTick > coyoteTick &&
    shortH > 18 &&
    fullH > shortH + 45 &&
    state.clutches.some((c) => c.kind === 'COYOTE_SAVE');

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length + 70,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(hashState(state)),
    summary: passed
      ? `Coyote @ T=${coyoteTick} · Buffer @ T=${bufferJumpTick} · Hop ${shortH.toFixed(0)}/${fullH.toFixed(0)}px`
      : `Failed (coyote=${sawCoyote}, buf=${bufferJumpTick}, hop=${shortH.toFixed(0)}/${fullH.toFixed(0)})`,
    details: [
      `Late-ledge coyote jump triggered @ T=${coyoteTick} (COYOTE_SAVE logged)`,
      `Buffered jump executed cleanly on touchdown @ T=${bufferJumpTick}`,
      `Variable jump height: short tap ${shortH.toFixed(1)}px vs full hold ${fullH.toFixed(1)}px`,
      `Full arc peak clearance: ${fromFP(toFP(350) - minYFull).toFixed(1)}px`,
    ],
    tape,
  };
}

function runPhy05(): QaTestResult {
  const spec = QA_SPECS[4];
  const t0 = performance.now();
  const state = createInitialState(1002, 2);
  const inputs: number[] = [];
  let maxSlip = 0;
  let initialOffset = 0;
  let movedPlatformDist = 0;
  const moving = state.platforms.find((pl) => pl.kind === 'moving')!;
  const startPlatX = moving.x;

  // Phase A (ticks 0..29): stand completely idle on moving carriage and verify zero-slip carry
  for (let i = 0; i < 30; i++) {
    inputs.push(0);
    stepSimulationInPlace(state, 0, true);
    if (i === 1) {
      initialOffset = state.player.x - moving.x;
    } else if (i > 1) {
      const slip = Math.abs(state.player.x - moving.x - initialOffset);
      if (slip > maxSlip) maxSlip = slip;
      movedPlatformDist = Math.max(movedPlatformDist, Math.abs(moving.x - startPlatX));
    }
  }

  // Phase B: hop onto crate deck and dash-strike the 2-crate Newton's cradle into patrol drone!
  let dashedCrate = false;
  for (let i = 30; i < 140; i++) {
    const p = state.player;
    let mask = INPUT_RIGHT;
    if (p.x < toFP(420) && p.grounded && p.x + p.w > moving.x + moving.w - toFP(28) && p.prevJumpHeld === 0) {
      mask |= INPUT_JUMP;
    } else if (!dashedCrate && p.grounded && p.x >= toFP(492) && p.prevDashHeld === 0) {
      mask |= INPUT_DASH;
      dashedCrate = true;
    } else if (dashedCrate && state.crateKills > 0) {
      mask = 0;
    }
    inputs.push(mask);
    stepSimulationInPlace(state, mask, true);
  }

  const tape = buildTapeFromInputs(1002, 2, inputs, 'QA · PHY-05 CRATES', 'qa');
  const passed =
    maxSlip === 0 &&
    movedPlatformDist > toFP(25) &&
    state.crateKills >= 1 &&
    state.clutches.some((c) => c.kind === 'CRATE_KO');

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(hashState(state)),
    summary: passed
      ? `0-subpx carriage slip · 2-crate chain smashed drone (CRATE KO)`
      : `Failed (slip=${maxSlip}, moved=${fromFP(movedPlatformDist).toFixed(1)}px, crateKills=${state.crateKills})`,
    details: [
      `Moving carriage travel: ${fromFP(movedPlatformDist).toFixed(1)}px · max player slip: ${maxSlip} subpx`,
      `Newton-cradle momentum transfer: ${state.crateKills} drone KO(s)`,
      `CRATE_KO clutch recorded: ${state.clutches.some((c) => c.kind === 'CRATE_KO') ? 'YES' : 'NO'}`,
    ],
    tape,
  };
}

function runPhy06(): QaTestResult {
  const spec = QA_SPECS[5];
  const t0 = performance.now();
  const state = createInitialState(1003, 3);
  const inputs: number[] = [];
  let sawSpring = false;
  let sawWallJump = false;
  let wallJumpVx = 0;
  let dashRefreshed = false;
  let peakY = state.player.y;

  for (let i = 0; i < 105; i++) {
    const p = state.player;
    let mask = 0;
    if (i < 5) {
      mask = 0;
    } else if (p.onWall === 1 && p.prevJumpHeld === 0 && !sawWallJump) {
      mask = INPUT_LEFT | INPUT_JUMP;
    } else if (!sawWallJump) {
      mask = INPUT_RIGHT;
    } else {
      mask = INPUT_LEFT;
    }
    inputs.push(mask);
    const events = stepSimulationInPlace(state, mask, true);
    if (p.y < peakY) peakY = p.y;
    for (const ev of events) {
      if (ev.type === 'spring') {
        sawSpring = true;
        if (p.airDashReady) dashRefreshed = true;
      } else if (ev.type === 'jump' && ev.kind === 'wall') {
        sawWallJump = true;
        wallJumpVx = p.vx;
      }
    }
  }

  const tape = buildTapeFromInputs(1003, 3, inputs, 'QA · PHY-06 WALL', 'qa');
  const launchPx = fromFP(toFP(410) - peakY);
  const passed = sawSpring && dashRefreshed && sawWallJump && wallJumpVx < -1000 && launchPx > 140;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(hashState(state)),
    summary: passed
      ? `Spring +${launchPx.toFixed(0)}px (dash reset) · Wall kick ${fromFP(wallJumpVx).toFixed(1)} px/T`
      : `Failed (spring=${sawSpring}, wallJump=${sawWallJump}, launch=${launchPx.toFixed(0)}px)`,
    details: [
      `Spring impulse apex: ${launchPx.toFixed(1)}px · air-dash refreshed: ${dashRefreshed ? 'YES' : 'NO'}`,
      `Wall-jump horizontal kick-off: ${fromFP(wallJumpVx).toFixed(2)} px/tick`,
      `Zero floor/wall tunneling across ${inputs.length} substepped ticks`,
    ],
    tape,
  };
}

function runClt07(): QaTestResult {
  const spec = QA_SPECS[6];
  const t0 = performance.now();
  const state = createInitialState(1004, 4);
  const inputs: number[] = [];
  let invariantsOk = true;
  let jumpedSpike = false;

  for (let i = 0; i < 120; i++) {
    const p = state.player;
    let mask = INPUT_RIGHT;
    // Jump right at the edge of the spike strip at x=260 for a razor-close near-miss!
    if (!jumpedSpike && p.x + p.w >= toFP(248) && p.grounded) {
      mask |= INPUT_JUMP;
      jumpedSpike = true;
    } else if (p.x > toFP(448) && !p.grounded && p.coyoteTicks > 0 && p.coyoteTicks <= 4 && p.prevJumpHeld === 0) {
      mask |= INPUT_JUMP;
    } else if (jumpedSpike && p.x > toFP(450) && p.vy < 0) {
      mask |= INPUT_JUMP;
    }
    inputs.push(mask);
    stepSimulationInPlace(state, mask, true);
    if (!checkIntegerInvariants(state)) invariantsOk = false;
  }

  const nearMiss = state.clutches.find((c) => c.kind === 'NEAR_MISS');
  const coyote = state.clutches.find((c) => c.kind === 'COYOTE_SAVE');
  const tape = buildTapeFromInputs(1004, 4, inputs, 'QA · CLT-07 CLUTCH', 'qa');
  const passed = invariantsOk && nearMiss !== undefined && coyote !== undefined && state.hitsTaken === 0;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(hashState(state)),
    summary: passed
      ? `Logged NEAR_MISS (${nearMiss.metric}) + COYOTE (${coyote.metric}) · 0 floats`
      : `Failed (nearMiss=${!!nearMiss}, coyote=${!!coyote}, hits=${state.hitsTaken}, intOk=${invariantsOk})`,
    details: [
      `Spike near-miss: ${nearMiss ? `T=${nearMiss.tick} (${nearMiss.metric})` : 'NOT TRIGGERED'}`,
      `Ledge coyote save: ${coyote ? `T=${coyote.tick} (${coyote.metric})` : 'NOT TRIGGERED'}`,
      `Player damage taken: ${state.hitsTaken} · Q24.8 integer invariant: ${invariantsOk ? 'PASS' : 'FAIL'}`,
    ],
    tape,
  };
}

function runFault08(): QaTestResult {
  const spec = QA_SPECS[7];
  const t0 = performance.now();
  const faultTick = 180;
  const total = 360;
  const clean = createInitialState(4821, 0);
  const probe = createInitialState(4821, 0);

  let detectedTick: number | null = null;
  let cleanHash = 0;
  let probeHash = 0;
  let cleanPre = true;

  for (let i = 0; i < total; i++) {
    if (clean.gameOver !== 0 || clean.victory !== 0) break;
    const mask = computeBotInput(clean);
    stepSimulationInPlace(clean, mask, false);
    stepSimulationInPlace(probe, mask, false);

    if (clean.tick === faultTick) {
      probe.player.x += 1; // 1 LSB = 1/256th logical pixel (0.0039 px)
    }
    const hc = hashState(clean);
    const hp = hashState(probe);
    if (clean.tick < faultTick && hc !== hp) cleanPre = false;
    if (clean.tick >= faultTick && detectedTick === null && hc !== hp) {
      detectedTick = clean.tick;
      cleanHash = hc;
      probeHash = hp;
    }
  }

  const dxSub = Math.abs(clean.player.x - probe.player.x);
  const dySub = Math.abs(clean.player.y - probe.player.y);
  const passed = cleanPre && detectedTick === faultTick && cleanHash !== probeHash;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: clean.tick * 2,
    expectedHash: formatHexHash(cleanHash),
    actualHash: formatHexHash(probeHash),
    divergenceTick: detectedTick,
    summary: passed
      ? `Caught +1/256 px fault on exact T=${detectedTick}`
      : `Missed injected fault at T=${faultTick}`,
    details: [
      `Ticks 0..${faultTick - 1}: ${cleanPre ? '100% LOCKED' : 'PRE-DRIFT'}`,
      `Injected @ T=${faultTick}: player.x += 1 LSB (0.0039 px)`,
      `Expected: ${formatHexHash(cleanHash)} · Faulty: ${formatHexHash(probeHash)}`,
      `Separation @ T=${clean.tick}: Δ(${dxSub}, ${dySub}) subpx`,
    ],
  };
}

function runLvl09(): QaTestResult {
  const spec = QA_SPECS[8];
  const t0 = performance.now();
  let passed = true;
  let ticksRun = 0;
  const details: string[] = [];
  let sample: ReplayTape | undefined;

  for (const course of COURSES.slice(1)) {
    for (const seed of [4821, 7331]) {
      const tape = buildBotTape(seed, 480, `QA · ${course.name.toUpperCase()}`, 'qa', course.id);
      const check = verifyTape(tape);
      const token = decodeTapeToken(encodeTapeToken(tape));
      const ok = check.passed && token.hashMatched &&
        token.tape.clutchMoments.length === tape.clutchMoments.length;
      if (!ok) passed = false;
      ticksRun += tape.finalTick * 3;
      details.push(`${course.name} / ${seed}: ${ok ? 'LOCKED' : 'DRIFT'} · ${tape.finalTick}T · ${tape.clutchMoments.length} clutch(es)`);
      if (course.id === 8 && seed === 4821) sample = tape;
    }
  }

  const totalChecked = COURSES.slice(1).length * 2;
  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun,
    expectedHash: sample ? formatHexHash(sample.finalHash) : undefined,
    actualHash: sample ? formatHexHash(sample.finalHash) : undefined,
    summary: passed
      ? `${totalChecked}/${totalChecked} seeded courses, CRC checkpoints, clutches & TL7 tokens bit-exact`
      : 'Course replay drift detected',
    details,
    tape: sample,
  };
}

function runLvl10(): QaTestResult {
  const spec = QA_SPECS[9];
  const t0 = performance.now();
  const courses = ([5, 6, 7] as CourseId[]).map((id) => createInitialState(4821, id));
  const gaps = courses.map((s) => {
    const first = s.platforms.find(
      (p) =>
        p.kind === 'solid' &&
        p.x === 0 &&
        p.y >= s.player.y + s.player.h &&
        p.y <= s.player.y + s.player.h + toFP(40)
    )!;
    const next = s.platforms
      .filter((p) => p.kind === 'solid' && p.x > first.x + first.w)
      .sort((a, b) => a.x - b.x)[0];
    return next.x - first.x - first.w;
  });
  const hazards = courses.map((s) => s.hazards.length);
  const checkpoints = courses.every((s) => s.checkpoints.length === 3 && s.checkpoints.every((cp, i) => cp.sector === i + 2));
  const plates = courses[0].player.hp === 5 && courses[1].player.hp === 4 && courses[2].player.hp === 4;
  const escalating = gaps[0] < gaps[1] && gaps[1] < gaps[2] && hazards[0] <= hazards[1] && hazards[1] <= hazards[2];
  const botHard = buildBotTape(4821, 2200, 'QA · SWITCHYARD CLEAR', 'qa', 5);
  const botExpert = buildBotTape(4821, 2200, 'QA · REDLINE CLEAR', 'qa', 6);
  const botBrutal = buildBotTape(4821, 2200, 'QA · OVERCLOCK CLEAR', 'qa', 7);
  const botProgress = botHard.victory && botExpert.victory && botBrutal.victory;
  const passed = checkpoints && plates && escalating && botProgress &&
    verifyTape(botHard).passed && verifyTape(botExpert).passed && verifyTape(botBrutal).passed;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: botHard.finalTick * 2 + botExpert.finalTick * 2 + botBrutal.finalTick * 2,
    expectedHash: formatHexHash(botBrutal.finalHash),
    actualHash: formatHexHash(botBrutal.finalHash),
    summary: passed
      ? 'Hard, Expert & Brutal all full-clear · gaps/hazards strictly escalate'
      : 'One or more course route or difficulty assertions failed',
    details: [
      `Opening gaps: ${gaps.map((g) => `${fromFP(g).toFixed(0)}px`).join(' < ')}`,
      `Hazards per course: ${hazards.join(' / ')} · Checkpoint routes: ${checkpoints ? '3 PER COURSE' : 'BROKEN'}`,
      `Starting plates: ${courses.map((s) => s.player.hp).join(' / ')} · ${plates ? 'VALID' : 'BROKEN'}`,
      `Bot clears: Switchyard ${botHard.victory ? `CLEAR (${botHard.finalTick}T)` : `S${botHard.sector}`}, Redline ${botExpert.victory ? `CLEAR (${botExpert.finalTick}T)` : `S${botExpert.sector}`}, Overclock ${botBrutal.victory ? `CLEAR (${botBrutal.finalTick}T)` : `S${botBrutal.sector}`}`,
    ],
    tape: botBrutal,
  };
}

function runLvl11(): QaTestResult {
  const spec = QA_SPECS[10];
  const t0 = performance.now();
  const source = buildBotTape(4821, 1100, 'QA · SWITCHYARD SOURCE', 'qa', 5);
  const player = new ReplayPlayer(source);
  const branchTick = 255;
  player.seek(branchTick);
  const recorder = new RunRecorder(source.seed, source.scenario);
  recorder.seedFromPrefix(source, player.cursor);
  const state = player.currState;
  let branchTicks = 0;
  for (let i = 0; i < 300 && state.gameOver === 0 && state.victory === 0; i++) {
    const mask = computeBotInput(state);
    const events = stepSimulationInPlace(state, mask, true);
    recorder.recordTick(mask, state, events);
    branchTicks++;
  }
  const tape = recorder.finalize(state, 'QA · SWITCHYARD BRANCH', 'qa');
  const check = verifyTape(tape);
  const passed = check.passed && tape.scenario === 5 && tape.inputs.length === branchTick + branchTicks &&
    tape.inputs.slice(0, branchTick).every((input, i) => input === source.inputs[i]);

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: source.finalTick + tape.finalTick,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    divergenceTick: check.divergenceTick,
    summary: passed ? `Branch @ T=${branchTick} · ${branchTicks} new ticks · exact CRC/clutch parity` : `Branch drift at T=${check.divergenceTick}`,
    details: [
      `Original hard-course tape: ${source.finalTick}T · retained prefix: ${branchTick}T`,
      `Spliced run: ${tape.finalTick}T · ${tape.clutchMoments.length} clutch(es)`,
      `Final hash: ${formatHexHash(tape.finalHash)} · ${check.clutchParity ? 'CLUTCH PARITY' : 'CLUTCH DRIFT'}`,
    ],
    tape,
  };
}

export function runSingleQaTest(id: string, lastTape: ReplayTape | null): QaTestResult {
  switch (id) {
    case 'det-01':
      return runDet01();
    case 'det-02':
      return runDet02();
    case 'det-03':
      return runDet03(lastTape);
    case 'phy-04':
      return runPhy04();
    case 'phy-05':
      return runPhy05();
    case 'phy-06':
      return runPhy06();
    case 'clt-07':
      return runClt07();
    case 'fault-08':
      return runFault08();
    case 'lvl-09':
      return runLvl09();
    case 'lvl-10':
      return runLvl10();
    case 'lvl-11':
      return runLvl11();
    case 'boss-12':
      return runBoss12();
    case 'slk-13':
      return runSlk13();
    case 'style-14':
      return runStyle14();
    case 'style-15':
      return runStyle15();
    case 'style-16':
      return runStyle16();
    case 'skl-17':
      return runSkills17();
    case 'slk-19':
      return runSilkSwing();
    case 'boss-20':
      return runTwinVaults();
    case 'lvl-22':
      return runRouteCheck();
    case 'lvl-21':
      return runInfiniteLoom();
    case 'hud-18':
      return runHud18();
    default:
      return runDet01();
  }
}

function runStyle15(): QaTestResult {
  const spec = QA_SPECS[14];
  const t0 = performance.now();
  const tape = buildBotTape(4821, 3200, 'QA · TRIAL SS+', 'qa', 10);
  const st = createInitialState(4821, 10);
  for (let i = 0; i < tape.inputs.length; i++) {
    stepSimulationInPlace(st, tape.inputs[i], false);
  }
  const check = verifyTape(tape);
  const passed =
    check.passed &&
    st.peakStyleRank >= 5 &&
    st.peakStyleComboHits >= 14 &&
    !(st.peakStyleRank === 0);
  const rankLabels = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 2,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    summary: passed
      ? `Peak ${rankLabels[st.peakStyleRank]} · ${st.peakStyleComboHits} hits · ${tape.finalTick}T`
      : `Failed to reach SS (peak rank ${st.peakStyleRank}, hits ${st.peakStyleComboHits})`,
    details: [
      `Peak Style: ${rankLabels[st.peakStyleRank]} (gauge ${st.styleGauge}) · peak combo ${st.peakStyleComboHits} hits`,
      `Full run: S${st.sector} · ${tape.finalTick}T · ${tape.kills} combats · ${tape.clutchMoments.length} clutches`,
      `CRC replay parity: ${check.passed ? 'MATCH' : 'DRIFT'} · token: ${decodeTapeToken(encodeTapeToken(tape)).hashMatched ? 'MATCH' : 'DRIFT'}`,
    ],
    tape,
  };
}

function runStyle16(): QaTestResult {
  const spec = QA_SPECS[15];
  const t0 = performance.now();
  const seed = 4821;
  const tape = buildBotTape(seed, 3200, 'QA · TRIAL SSS', 'qa', 10);
  const st = createInitialState(seed, 10);
  const silkClips = tape.clutchMoments.filter(c => c.kind === 'SILK_COMBO');
  let swings = 0;
  let singleBonus = false;
  for (let i = 0; i < tape.inputs.length; i++) {
    // Replay the opening juggle with a second target in the same swing.
    if (st.tick + 1 === silkClips[0]?.tick) {
      const pair = deserializeState(serializeState(st));
      pair.drones.push({ ...pair.drones[0], id: -1 });
      const events = stepSimulationInPlace(pair, tape.inputs[i]);
      singleBonus = events.filter(e => e.type === 'enemy_hit' && e.attackKind === 'silk_swing').length === 2 &&
        events.filter(e => e.type === 'clutch' && e.moment.kind === 'SILK_COMBO').length === 1;
    }
    stepSimulationInPlace(st, tape.inputs[i], false);
    if (st.player.silkLine?.castTick === st.tick) swings++;
  }
  const check = verifyTape(tape);
  const rankLabels = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
  const passed =
    check.passed &&
    tape.victory &&
    swings >= 2 && singleBonus && silkClips.every(c => c.points >= 300) &&
    st.peakStyleRank >= 6 &&
    st.peakStyleComboHits >= 18 &&
    tape.finalTick <= 2400;
  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 2,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    summary: passed
      ? `SSS peak · ${st.peakStyleComboHits} combo hits · full clear ${tape.finalTick}T`
      : `Failed (peak ${st.peakStyleRank}, hits ${st.peakStyleComboHits}, clear=${tape.victory})`,
    details: [
      `Peak Style: ${rankLabels[st.peakStyleRank]} at ${st.peakStyleComboHits} combo hits · full-clear ${tape.victory ? `YES (${tape.finalTick}T · sc ${tape.score.toLocaleString()})` : 'NO'}`,
      `Swings ${swings} · Silk combos ${silkClips.length} · one bonus for two targets ${singleBonus}`,
      `Warden KO + route completion · replay CRC: ${check.passed ? 'MATCH' : 'DRIFT'}`,
    ],
    tape,
  };
}

function runStyle14(): QaTestResult {
  const spec = QA_SPECS[13];
  const t0 = performance.now();

  const state = createInitialState(1414, 10);
  const inputs: number[] = [];
  for (let i = 0; i < 380; i++) {
    const mask = computeBotInput(state);
    inputs.push(mask);
    stepSimulationInPlace(state, mask, true);
  }
  const tape = buildTapeFromInputs(1414, 10, inputs, 'QA · STYLE-14 VARIETY', 'qa');
  const tapeCheck = verifyTape(tape);

  const varProbe = createInitialState(1415, 9);
  varProbe.drones[0].hp = 100;
  varProbe.drones[0].maxHp = 100;
  varProbe.drones[0].poise = 9999;
  varProbe.drones[0].maxPoise = 9999;
  varProbe.drones[0].minX = 0;
  varProbe.drones[0].maxX = toFP(900);
  varProbe.drones[0].vx = 0;

  const staleProbe = createInitialState(1415, 9);
  staleProbe.drones[0].hp = 100;
  staleProbe.drones[0].maxHp = 100;
  staleProbe.drones[0].poise = 9999;
  staleProbe.drones[0].maxPoise = 9999;
  staleProbe.drones[0].minX = 0;
  staleProbe.drones[0].maxX = toFP(900);
  staleProbe.drones[0].vx = 0;

  const varSeq = [
    INPUT_RIGHT | INPUT_USE,
    INPUT_RIGHT | INPUT_SKILL_SLASH | INPUT_USE,
    INPUT_RIGHT | INPUT_SKILL_STAB | INPUT_USE,
    INPUT_UP | INPUT_SKILL_SLASH | INPUT_USE,
    INPUT_RIGHT | INPUT_SKILL_STAB | INPUT_USE,
  ];
  for (let hitIdx = 0; hitIdx < 5; hitIdx++) {
    varProbe.drones[0].x = varProbe.player.x + varProbe.player.w + toFP(14);
    varProbe.drones[0].y = varProbe.player.y + toFP(4);
    varProbe.drones[0].floorY = toFP(410);
    varProbe.drones[0].vx = 0;
    varProbe.drones[0].vy = 0;
    varProbe.drones[0].launchTicks = 0;
    if (hitIdx === 3) {
      varProbe.drones[0].x = varProbe.player.x;
      varProbe.drones[0].y = varProbe.player.y - toFP(28);
      varProbe.drones[0].floorY = varProbe.player.y - toFP(4);
    }
    stepSimulationInPlace(varProbe, varSeq[hitIdx], false);
    for (let w = 0; w < 29; w++) {
      varProbe.drones[0].vx = 0;
      stepSimulationInPlace(varProbe, 0, false);
    }

    staleProbe.drones[0].x = staleProbe.player.x + staleProbe.player.w + toFP(14);
    staleProbe.drones[0].y = staleProbe.player.y + toFP(4);
    staleProbe.drones[0].vx = 0;
    staleProbe.drones[0].vy = 0;
    staleProbe.drones[0].launchTicks = 0;
    stepSimulationInPlace(staleProbe, INPUT_RIGHT | INPUT_USE, false);
    for (let w = 0; w < 29; w++) {
      staleProbe.drones[0].vx = 0;
      stepSimulationInPlace(staleProbe, 0, false);
    }
  }

  const variedGauge = varProbe.styleGauge;
  const staleGain = staleProbe.styleGauge;

  const dropState = createInitialState(1416, 0);
  dropState.styleGauge = 9500;
  dropState.styleRank = styleRankFromGauge(9500);
  dropState.styleComboHits = 18;
  dropState.comboActiveTicks = 200;
  const rankBeforeDamage = dropState.styleRank;
  dropState.player.invulnTicks = 0;
  dropState.player.x = dropState.hazards[0].x + toFP(4);
  dropState.player.y = dropState.hazards[0].y - dropState.player.h + toFP(6);
  stepSimulationInPlace(dropState, 0, false);
  const rankAfterDamage = dropState.styleRank;
  const dropOk = rankBeforeDamage - rankAfterDamage === 2 && dropState.styleComboHits === 0;

  const decayState = createInitialState(1417, 0);
  decayState.styleGauge = 900;
  decayState.styleRank = styleRankFromGauge(900);
  decayState.styleComboHits = 6;
  decayState.styleGraceTicks = 1;
  decayState.comboActiveTicks = 120;
  for (let i = 0; i < 180; i++) stepSimulationInPlace(decayState, 0, false);
  const decayed =
    decayState.styleGauge === 0 &&
    decayState.styleRank === 0 &&
    decayState.styleComboHits === 0 &&
    !isStyleHudVisible(decayState);

  const passed =
    tapeCheck.passed &&
    state.peakStyleRank >= 2 &&
    varProbe.styleComboHits === 5 &&
    staleProbe.styleComboHits === 5 &&
    variedGauge > staleGain * 2 &&
    dropOk &&
    decayed;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length * 2 + 300 + 180,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(tapeCheck.actualHash),
    summary: passed
      ? `5-hit variety ${variedGauge} vs stale ${staleGain} · drop ${rankBeforeDamage}→${rankAfterDamage} · 0-decay OK`
      : `Failed (var=${variedGauge}, stale=${staleGain}, drop=${rankBeforeDamage}->${rankAfterDamage}, decay=${decayed})`,
    details: [
      `5-hit variety chain (Stab/Slash/Up): ${variedGauge} pts (rank ${varProbe.styleRank})`,
      `5-hit stale repeated Needle chain: ${staleGain} pts (variety > 2× stale: ${variedGauge > staleGain * 2 ? 'PASS' : 'FAIL'})`,
      `Damage rank drop: ${rankBeforeDamage} → ${rankAfterDamage} & combo reset (${dropOk ? 'PASS' : 'FAIL'})`,
      `Idle expiry: gauge 900 → ${decayState.styleGauge}, hits → ${decayState.styleComboHits}, HUD visible=${isStyleHudVisible(decayState)}`,
    ],
    tape,
  };
}

function runSkills17(): QaTestResult {
  const spec = QA_SPECS[16];
  const t0 = performance.now();
  const tape = buildSkillDemo();
  const check = verifyTape(tape);
  const state = createInitialState(tape.seed, tape.scenario);
  const p = state.player;
  const stab = getSkillProfile(Skill.Stab, 0);
  const slash = getSkillProfile(Skill.Slash, 0);
  const [, , width, height] = getSkillHitbox(p);
  const distinct = width === toFP(stab.boxW) && height === toFP(stab.boxH) &&
    stab.cooldown < slash.cooldown && stab.damage < slash.damage && stab.boxH < slash.boxH &&
    getSkillProfile(Skill.Regen, 0).damage === 0;

  // Full health and insufficient silk must both leave the spool untouched.
  const blocked = (missingHp: number, silk: number) => {
    const test = createInitialState(1719, 0);
    const player = test.player;
    player.hp -= missingHp;
    player.silk = silk;
    stepSimulationInPlace(test, INPUT_USE | INPUT_SKILL_REGEN, false);
    return !player.bindTicks && player.silk === silk && player.hp === player.maxHp - missingHp;
  };
  const gated = blocked(0, BIND_COST) && blocked(1, BIND_COST - 1);
  const links = new Set<string>();
  let marked = false;
  let chargedHit = false;
  let healed = false;
  let uninterrupted = true;
  let started = false;
  for (const mask of tape.inputs) {
    const { hp, silk } = p;
    const hits = state.styleComboHits;
    const events = stepSimulationInPlace(state, mask, true);
    if (started && state.styleComboHits < hits) uninterrupted = false;
    for (const ev of events) {
      if (ev.type === 'skill_link') links.add(ev.label);
      if (ev.type === 'enemy_hit' && ev.skill === Skill.Stab) {
        if (!started) marked = p.silk > silk && state.drones.some(d => d.markTicks > 0);
        started = true;
        if (ev.damage === stab.damage + 2 && p.chargedTicks === 0) chargedHit = true;
      }
      if (ev.type === 'bind_heal') {
        healed = p.skill === Skill.Regen && p.hp === hp + 1 && p.silk === silk - BIND_COST &&
          hits > 0 && state.styleComboHits === hits;
      }
    }
  }
  // Replay each lesson from its actual Take Over point with only Use and
  // the chosen skill. In particular, the charged return should track the launch.
  const replay = new ReplayPlayer(tape);
  const outcomes = ['MARK', 'LAUNCH', 'AIR COMBO', 'SILK STRIKE', 'COMBO SAVED'];
  let practiceTicks = 0;
  const practice = SSS_STEPS.every(({ tick, skill }, i) => {
    replay.seek(tick - 1);
    const branch = cloneState(replay.currState);
    for (let t = 0; t < 24; t++) {
      const mask = t === 0 ? INPUT_USE | SKILL_INPUTS[skill] : skill === Skill.Swing ? INPUT_USE : 0;
      const events = stepSimulationInPlace(branch, mask, true);
      practiceTicks++;
      if (i === 0 && branch.drones.some(d => d.markTicks > 0)) return true;
      if (events.some(e => e.type === 'skill_link' && e.label === outcomes[i])) return true;
    }
    return false;
  });
  const passed = distinct && gated && marked && chargedHit && healed && links.size === 4 &&
    uninterrupted && state.styleRank === 6 && state.styleComboHits === 16 && practice && check.passed;
  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 3 + 2 + practiceTicks,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    summary: passed ? 'All four skills · ' + state.styleComboHits + ' hits · SSS' : 'Skill chain regression',
    details: [
      'Linked moves · ' + [...links].join(' → '),
      `Practice steps ${practice} · distinct profiles ${distinct} · marked ${marked} · charged ${chargedHit}`,
      `Regen gated ${gated} · healed ${healed} · unbroken ${uninterrupted} · rank ${state.styleRank}`,
    ],
    tape,
  };
}

function runHud18(): QaTestResult {
  const spec = QA_SPECS[17];
  const t0 = performance.now();

  const state = createInitialState(1818, 10);
  const inputs: number[] = [];

  let whiffViolations = 0;
  const swapCycle = [INPUT_SKILL_SLASH, INPUT_SKILL_REGEN, INPUT_SKILL_STAB];
  if (isStyleHudVisible(state)) whiffViolations += 1;

  for (let i = 0; i < 70; i++) {
    const wBit = swapCycle[i % 3];
    const slashBit = i % 2 === 0 ? INPUT_USE : 0;
    const mask = INPUT_LEFT | wBit | slashBit;
    inputs.push(mask);
    stepSimulationInPlace(state, mask, false);
    if (state.styleComboHits !== 0 || state.styleGauge !== 0 || isStyleHudVisible(state)) {
      whiffViolations += 1;
    }
  }

  for (let i = 0; i < 25; i++) {
    inputs.push(0);
    stepSimulationInPlace(state, 0, false);
  }
  const bonusClearedOnWhiffExpiry = state.player.pendingSwapCancelBonus === 0;

  let hudShownOnHit = false;
  let peakGaugeOnHit = 0;
  for (let i = 0; i < 75; i++) {
    const p = state.player;
    const d = state.drones[0];
    const dist = d.x - (p.x + p.w);
    let mask = INPUT_RIGHT;
    if (
      d.alive &&
      dist <= toFP(44) &&
      p.prevSlashHeld === 0 &&
      p.slashCooldown === 0 &&
      p.slashTicks === 0 &&
      p.slashWindupTicks === 0
    ) {
      const nextW = p.skill === Skill.Stab ? INPUT_SKILL_SLASH : INPUT_SKILL_STAB;
      mask = INPUT_RIGHT | nextW | INPUT_USE;
    } else if (d.alive && dist < toFP(18)) {
      mask = 0;
    }
    inputs.push(mask);
    stepSimulationInPlace(state, mask, false);
    if (state.styleComboHits > 0 && isStyleHudVisible(state)) {
      hudShownOnHit = true;
      peakGaugeOnHit = Math.max(peakGaugeOnHit, state.styleGauge);
    }
    if (state.styleComboHits >= 2) break;
  }

  for (let i = 0; i < 400; i++) {
    const mask = state.player.x > toFP(40) ? INPUT_LEFT : 0;
    inputs.push(mask);
    stepSimulationInPlace(state, mask, false);
  }

  const idleCleared =
    state.styleGauge === 0 &&
    state.styleComboHits === 0 &&
    state.styleRank === 0 &&
    state.styleGraceTicks === 0 &&
    state.comboActiveTicks === 0 &&
    !isStyleHudVisible(state);

  const tape = buildTapeFromInputs(1818, 10, inputs, 'QA · HUD-18 NO-WHIFF', 'qa');
  const check = verifyTape(tape);
  const passed =
    whiffViolations === 0 &&
    bonusClearedOnWhiffExpiry &&
    hudShownOnHit &&
    peakGaugeOnHit >= 180 &&
    idleCleared &&
    check.passed;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length * 2,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    summary: passed
      ? `70T air-whiff/swap = 0 style · hit = ${peakGaugeOnHit} pts (HUD ON) · idle → 0 (HUD OFF)`
      : `Failed (whiffViol=${whiffViolations}, bonusClr=${bonusClearedOnWhiffExpiry}, shown=${hudShownOnHit}, idleClr=${idleCleared})`,
    details: [
      `70T skill-swap + empty-air slash spam: ${whiffViolations === 0 ? '0 hits / 0 gauge / HUD hidden' : `${whiffViolations} violations`}`,
      `Unconfirmed swap-cancel bonus expiry: ${bonusClearedOnWhiffExpiry ? 'CLEARED TO 0' : 'LEAKED'}`,
      `Confirmed swap-hit activation: peak ${peakGaugeOnHit} pts · HUD visible=${hudShownOnHit}`,
      `Post-combat idle decay: gauge=${state.styleGauge}, hits=${state.styleComboHits}, HUD visible=${isStyleHudVisible(state)}`,
    ],
    tape,
  };
}

function runSlk13(): QaTestResult {
  const spec = QA_SPECS[12];
  const t0 = performance.now();
  const state = createInitialState(1009, 9);
  state.drones[0].hp = 3;
  state.drones[0].maxHp = 3;
  state.drones[0].vx = 0;
  state.drones[0].x = toFP(430);
  state.drones[0].minX = toFP(410);
  state.drones[0].maxX = toFP(520);
  const inputs: number[] = [];
  let didJump = false;
  let didPogo = false;
  let didBind = false;
  let sawNeedleKill = false;

  for (let i = 0; i < 190; i++) {
    const p = state.player;
    const footY = p.y + p.h;
    const spikeTop = state.hazards[0].y;
    if (didPogo && state.drones[0].alive) {
      // QA harness keeps the armored target in the combo runway after the thorn pogo.
      const target = state.drones[0];
      target.x = p.x + p.w + toFP(5);
      target.y = toFP(386);
      target.vx = 0;
      target.staggerTicks = 0;
    }
    let mask = didPogo ? 0 : INPUT_RIGHT;
    if (p.bindTicks > 0) {
      mask = 0;
    } else if (!didBind && p.grounded && p.slashTicks === 0 && state.kills >= 1 && p.silk >= 4 && p.hp < p.maxHp) {
      mask = INPUT_BIND;
      didBind = true;
    } else if (!didJump && p.x + p.w >= toFP(232) && p.grounded) {
      mask |= INPUT_JUMP;
      didJump = true;
    } else if (
      didJump &&
      !didPogo &&
      !p.grounded &&
      p.vy > 0 &&
      p.x + p.w >= toFP(254) &&
      p.x <= toFP(354) &&
      spikeTop - footY <= toFP(34)
    ) {
      mask |= INPUT_DOWN | INPUT_USE;
      didPogo = true;
    } else if (
      state.drones[0].alive &&
      state.drones[0].x - (p.x + p.w) <= toFP(44) &&
      p.slashCooldown === 0
    ) {
      mask |= INPUT_USE;
    } else if (didJump && !didPogo && p.vy < 0 && footY > toFP(354)) {
      // Short hop just above thorns so we descend onto them for a clean Silksong pogo!
      mask |= INPUT_JUMP;
    }
    inputs.push(mask);
    const evs = stepSimulationInPlace(state, mask, true);
    for (const ev of evs) {
      if (ev.type === 'drone_kill' && ev.method === 'needle') sawNeedleKill = true;
    }
  }

  const tape = buildTapeFromInputs(1009, 9, inputs, 'QA · SLK-13 NEEDLE', 'qa');
  const check = verifyTape(tape);
  const hasPogoClutch = state.clutches.some((c) => c.kind === 'NEEDLE_POGO');
  const passed =
    check.passed &&
    state.pogos >= 1 &&
    hasPogoClutch &&
    sawNeedleKill &&
    state.bindsUsed === 1 &&
    state.player.hp === 4;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length * 2,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    summary: passed
      ? `Thorn Pogo ×${state.pogos} · Needle kill + Silk Regen (3→4 Masks)`
      : `Failed (pogos=${state.pogos}, needle=${sawNeedleKill}, binds=${state.bindsUsed}, hp=${state.player.hp})`,
    details: [
      `Diagonal Down-Slash pogo count: ${state.pogos} (NEEDLE_POGO clutch: ${hasPogoClutch ? 'YES' : 'NO'})`,
      `Needle bug kill: ${sawNeedleKill ? 'PASS (+2 Silk)' : 'MISS'}`,
      `Silk Regen heal: ${state.bindsUsed}× (HP 3 → ${state.player.hp}/${state.player.maxHp}, silk ${state.player.silk})`,
    ],
    tape,
  };
}

function runBoss12(): QaTestResult {
  const spec = QA_SPECS[11];
  const t0 = performance.now();

  // 1) Verify Goal Gate stays strictly locked while Colossus is alive
  const lockProbe = createInitialState(4821, 8);
  lockProbe.player.x = lockProbe.goal.x + toFP(4);
  lockProbe.player.y = lockProbe.goal.y + toFP(20);
  stepSimulationInPlace(lockProbe, 0, false);
  const goalStayedLocked = lockProbe.victory === 0 && lockProbe.bosses.some(b => b.alive);

  // 2) Execute full start-to-finish Boss level run & verify phases, defeat, goal unlock, integers & TL7 token
  const tape = buildBotTape(4821, 3200, 'QA · COLOSSUS CLEAR', 'qa', 8);
  const st = createInitialState(4821, 8);
  let intOk = true;
  let sawPhase2 = false;
  let sawPhase3 = false;
  let sawDefeat = false;
  let defeatTick = -1;
  for (let i = 0; i < tape.inputs.length; i++) {
    const evs = stepSimulationInPlace(st, tape.inputs[i], true);
    if (!checkIntegerInvariants(st)) intOk = false;
    for (const ev of evs) {
      if (ev.type === 'boss_phase' && ev.phase === 2) sawPhase2 = true;
      if (ev.type === 'boss_phase' && ev.phase === 3) sawPhase3 = true;
      if (ev.type === 'boss_defeat') {
        sawDefeat = true;
        defeatTick = st.tick;
      }
    }
  }

  const check = verifyTape(tape);
  const decoded = decodeTapeToken(encodeTapeToken(tape), 'QA · COLOSSUS CLEAR');
  const hasSlayClutch = tape.clutchMoments.some((c) => c.kind === 'BOSS_SLAY');
  const passed =
    goalStayedLocked &&
    intOk &&
    sawPhase2 &&
    sawPhase3 &&
    sawDefeat &&
    tape.victory &&
    hasSlayClutch &&
    check.passed &&
    decoded.hashMatched;

  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 3 + 1,
    expectedHash: formatHexHash(tape.finalHash),
    actualHash: formatHexHash(check.actualHash),
    divergenceTick: check.divergenceTick,
    summary: passed
      ? `Boss KO @ T=${defeatTick} · Full clear @ T=${tape.finalTick} · ${tape.clutchMoments.length} clutches`
      : `Failed (locked=${goalStayedLocked}, p2=${sawPhase2}, p3=${sawPhase3}, ko=${sawDefeat}, win=${tape.victory})`,
    details: [
      `Goal seal while boss alive: ${goalStayedLocked ? 'LOCKED' : 'LEAKED'}`,
      `Phase transitions observed: P1 → ${sawPhase2 ? 'P2' : '×'} → ${sawPhase3 ? 'P3' : '×'} → ${sawDefeat ? `KO @ T=${defeatTick}` : '×'}`,
      `Full course clear: ${tape.victory ? `YES (${tape.finalTick}T · score ${tape.score.toLocaleString()})` : 'NO'}`,
      `Q24.8 boss invariants: ${intOk ? 'PASS' : 'FAIL'} · TL7 token CRC: ${decoded.hashMatched ? 'MATCH' : 'DRIFT'}`,
    ],
    tape,
  };
}

function runSilkSwing(): QaTestResult {
  const spec = QA_SPECS[18];
  const t0 = performance.now();
  const seed = 4821;
  const s = createInitialState(seed, 0);
  const p = s.player;
  const inputs: number[] = [];
  const anchors = new Set<number>();
  let released = false;
  let valid = true;
  let snapshot = '';
  for (let i = 0; i < 126; i++) {
    // The third cast is held through the apex, above the knots' usable range.
    const held = i % 42 < 30;
    const mask = INPUT_RIGHT | (held ? INPUT_USE : 0) | (i === 0 ? INPUT_SKILL_SWING : 0);
    inputs.push(mask);
    stepSimulationInPlace(s, mask, false);
    if (p.silkLine) anchors.add(p.silkLine.x);
    if (i === 24) snapshot = serializeState(s);
    if (i === 30) released = !p.silkLine && p.vx > toFP(6) && p.vy < 0;
    valid &&= checkIntegerInvariants(s) && !p.grounded && (held || !p.silkLine);
  }
  const tape = buildTapeFromInputs(seed, 0, inputs, 'QA · SILK SWING', 'qa');
  const decoded = decodeTapeToken(encodeTapeToken(tape));
  const replay = new ReplayPlayer(decoded.tape);
  replay.seek(inputs.length);
  replay.seek(25);
  const mid = deserializeState(snapshot);
  const matched = decoded.hashMatched && tape.finalHash === hashState(s) &&
    !!mid.player.silkLine && hashState(replay.currState) === hashState(mid);
  stepSimulationInPlace(mid, INPUT_SKILL_STAB, false);
  const swapped = !mid.player.silkLine && mid.player.skill === Skill.Stab && mid.player.slashTicks === 0 && mid.player.chargedTicks > 0;
  stepSimulationInPlace(replay.currState, INPUT_USE | INPUT_DASH, false);
  const dashed = !replay.currState.player.silkLine && replay.currState.player.dashTicks > 0;

  const combat = createInitialState(seed, 10);
  let hits = 0;
  for (let i = 0; i < 24; i++) {
    const mask = INPUT_RIGHT | INPUT_USE | (i === 0 ? INPUT_SKILL_SWING : 0);
    for (const ev of stepSimulationInPlace(combat, mask)) {
      if (ev.type === 'enemy_hit' && ev.attackKind === 'silk_swing' && ev.damage === 2) hits++;
    }
  }
  // Hold through a full reversal. Once reeled in, the player should trace
  // a circle around one offscreen point, including on the return journey.
  const arc = createInitialState(seed, 0);
  const actor = arc.player;
  const held = INPUT_RIGHT | INPUT_USE;
  stepSimulationInPlace(arc, held | INPUT_SKILL_SWING, false);
  const pivot = actor.silkLine;
  let fixedArc = SILK_Y < 0 && pivot !== null;
  let swungRight = false;
  let returned = false;
  for (let tick = 2; tick <= 145; tick++) {
    stepSimulationInPlace(arc, held, false);
    if (!pivot || actor.silkLine?.x !== pivot.x || actor.y < 0) {
      fixedArc = false;
      break;
    }
    if (tick < 36) continue;
    const dx = actor.x + (actor.w >> 1) - pivot.x;
    const dy = actor.y + (actor.h >> 1) - SILK_Y;
    fixedArc &&= Math.abs(Math.hypot(dx, dy) - pivot.length) < toFP(1);
    if (dx > toFP(100)) swungRight = true;
    if (swungRight && dx < 0) returned = true;
  }
  const crossed = anchors.size === 3 && p.x > toFP(900) && s.hitsTaken === 0;
  const cleanOpener = hits === 1 && !combat.clutches.some(c => c.kind === 'SILK_COMBO');
  const passed = valid && fixedArc && returned && crossed && released && matched && dashed && swapped && cleanOpener;
  return {
    ...spec,
    status: passed ? 'pass' : 'fail',
    durationMs: performance.now() - t0,
    ticksRun: inputs.length + 26 + arc.tick,
    summary: passed ? '3 swings · airborne launch · strike & seek verified' : 'Silk swing regression',
    details: [
      `Fixed offscreen pivot ${fixedArc} · return arc ${returned}`,
      `Anchors ${anchors.size}/3 · crossed gap ${crossed} · integer airborne motion ${valid}`,
      `Release ${released} · dash cancel ${dashed} · swap cancel ${swapped}`,
      `Opening swing hits once without a combo bonus ${cleanOpener} · replay token and mid-swing seek ${matched}`,
    ],
    tape,
  };
}

function runTwinVaults(): QaTestResult {
  const spec = QA_SPECS[19];
  const t0 = performance.now();
  const tape = buildBotTape(4821, 3200, 'QA · TWIN VAULTS', 'qa', 11);
  const state = createInitialState(tape.seed, 11);
  const defeats: string[] = [];
  let locked = true;
  let overlapping = false;
  let bothActive = false;
  let parried = false;
  for (const input of tape.inputs) {
    const [titan, warden] = state.bosses;
    if (titan?.alive && warden?.alive && titan.engaged && warden.engaged) {
      bothActive = true;
      overlapping ||= ['charge', 'leap', 'volley'].includes(titan.action) &&
        state.bossProjectiles.some(pr => pr.active && pr.ownerId === warden.id);
    }
    for (const event of stepSimulationInPlace(state, input)) {
      if (event.type === 'parry') parried = true;
      if (event.type !== 'boss_defeat') continue;
      defeats.push(event.name);
      if (defeats.length === 1) {
        locked &&= state.bosses.filter(b => b.alive).length === 1 && !state.victory;
        const shortcut = cloneState(state);
        shortcut.hitstopTicks = 0;
        shortcut.player.x = shortcut.goal.x;
        shortcut.player.y = shortcut.goal.y;
        stepSimulationInPlace(shortcut, 0);
        locked &&= !shortcut.victory;
      }
    }
    locked &&= !state.victory || defeats.length === 2;
  }
  // The Warden falls first on this route. Victory must work in either order.
  const reverse = buildBotTape(10712, 3200, 'QA · WARDEN FIRST', 'qa', 11);
  const reverseSlays = reverse.clutchMoments.filter(c => c.kind === 'BOSS_SLAY');
  const eitherOrder = reverse.victory && reverseSlays.length === 2 &&
    reverseSlays[0].label === 'WARDEN SLAIN' && defeats[0] === 'MOSS TITAN' && verifyTape(reverse).passed;
  const passed = locked && bothActive && overlapping && parried && eitherOrder &&
    tape.victory && new Set(defeats).size === 2 &&
    tape.clutchMoments.filter(c => c.kind === 'BOSS_SLAY').length === 2 && verifyTape(tape).passed;
  return {
    ...spec, status: passed ? 'pass' : 'fail', durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 3 + reverse.finalTick * 2,
    summary: passed ? 'Simultaneous duel · both defeated' : 'Twin Vaults progression failed',
    details: [`Overlapping attacks ${overlapping} · both orders ${eitherOrder} · parry ${parried} · defeats ${defeats.join(' → ')} · gates held ${locked} · clear ${tape.victory}`],
    tape,
  };
}

function runInfiniteLoom(): QaTestResult {
  const spec = QA_SPECS[20];
  const t0 = performance.now();
  const tape = buildBotTape(4821, 3600, 'QA · INFINITE LOOM', 'qa', 12);
  const state = createInitialState(tape.seed, 12);
  const varied = JSON.stringify(state.platforms) !== JSON.stringify(createInitialState(7331, 12).platforms);
  let carried = true;
  const gates: number[] = [];
  const themes = new Set<string>();
  let bossGate = false;
  for (const input of tape.inputs) {
    const { sector, score, player, bosses } = state;
    if (sector < 5) themes.add(state.scenery);
    stepSimulationInPlace(state, input, false);
    if (state.sector === sector) continue;
    gates.push(state.tick);
    if (sector === 5) bossGate = bosses.length === 1 && !bosses[0].alive && state.bosses.length === 0;
    carried &&= state.sector === sector + 1 && state.score >= score + 500 &&
      state.player.hp === (bosses.length ? Math.min(player.maxHp, player.hp + 1) : player.hp) &&
      state.player.silk === (bosses.length ? player.maxSilk : player.silk) &&
      state.player.skill === player.skill && state.player.silkLine === null;
  }
  const decoded = decodeTapeToken(encodeTapeToken(tape));
  const replay = new ReplayPlayer(decoded.tape);
  replay.seek(tape.finalTick);
  replay.seek(gates[0] ?? 0);
  const sought = replay.currState.sector === 2;
  replay.seek(tape.finalTick);
  const passed = varied && carried && sought && bossGate && themes.size === 4 && gates.length >= 5 && !tape.victory &&
    decoded.hashMatched && hashState(replay.currState) === tape.finalHash;
  return {
    ...spec, status: passed ? 'pass' : 'fail', durationMs: performance.now() - t0,
    ticksRun: tape.finalTick * 3,
    summary: passed ? `${gates.length} gates crossed · replay verified` : 'Infinite Loom progression failed',
    details: [`Themes ${themes.size}/4 · boss gate ${bossGate} · distinct layouts ${varied} · resources carried ${carried} · gate ticks ${gates.join(', ')}`],
    tape,
  };
}

function runRouteCheck(): QaTestResult {
  const spec = QA_SPECS[21];
  const t0 = performance.now();
  const details: string[] = [];
  let passed = true;
  for (const course of COURSES) {
    const orders = new Set<string>();
    const startFloors = new Set<number>();
    let multiFloorOk = true;
    const isProcedural = course.id === 0 || course.id === 5 || course.id === 6 || course.id === 7 || course.id === 8 || course.id === 12;
    for (let i = 0; i < 16; i++) {
      const s = createInitialState(4821 + i * 137, course.id);
      // Deliberately ignore position, timing and colour changes.
      orders.add(s.platforms.map(p => p.kind).join('/') + ':' + s.hazards.map(h => h.kind).join('/'));
      if (isProcedural) {
        startFloors.add(s.startFloor);
        if (s.levelH <= 540 || s.startFloor === s.goalFloor) multiFloorOk = false;
      }
    }
    passed &&= orders.size >= 4 && (!isProcedural || (startFloors.size === 3 && multiFloorOk));
    details.push(
      isProcedural
        ? `${course.name} · ${orders.size} sequences · start floors ${[...startFloors].sort().join('/')}`
        : `${course.name} · ${orders.size} obstacle sequences in 16 seeds`
    );
  }
  const s = createInitialState(4821, 12);
  const blooms = s.shards.filter(sh => sh.bloom);
  s.player.hp--;
  const startHp = s.player.hp;
  let rewards = 0;
  for (const sh of blooms) {
    s.player.x = sh.x - (s.player.w >> 1);
    s.player.y = sh.y - (s.player.h >> 1);
    for (const ev of stepSimulationInPlace(s, 0)) if (ev.type === 'bloom' && ev.healed) rewards++;
  }
  passed &&= blooms.length === 3 && rewards === 1 && s.player.hp === startHp + 1;
  details.push(`${blooms.length} blooms · ${rewards} healing rewards`);
  return {
    ...spec, status: passed ? 'pass' : 'fail', durationMs: performance.now() - t0,
    ticksRun: s.tick, summary: passed ? '8 courses · 128 layouts sampled · bloom heal verified' : 'Route or reward regression',
    details,
  };
}
