import { formatHexHash } from './fixed';
import { checkIntegerInvariants } from './qa';
import { createInitialState, hashState, stepSimulationInPlace } from './sim';
import { buildBotTape, ReplayTape } from './replay';
import { COURSES } from './courses';

export interface LevelSoakReport {
  courseId: number;
  number: string;
  name: string;
  difficulty: string;
  passed: boolean;
  fullClearCaptured: boolean;
  seedBase: number;
  firstSeed: number;
  lastSeed: number;
  targetTicks: number;
  ticksRun: number;
  runsCompleted: number;
  victories: number;
  totalClutches: number;
  peakScore: number;
  peakStyleRank: number;
  peakComboHits: number;
  swings: number;
  silkHighlight: { tape: ReplayTape; index: number; points: number } | null;
  finalHash: string;
  bestTape: ReplayTape;
}

export interface SoakReport {
  runId: number;
  seedBase: number;
  generatedAt: number;
  passed: boolean;
  totalTicks: number;
  durationMs: number;
  ticksPerSec: number;
  runsCompleted: number;
  victories: number;
  totalClutches: number;
  peakScore: number;
  finalHash: string;
  bestTape: ReplayTape;
  levels: LevelSoakReport[];
}

let soakRunCounter = 0;

function isBetterSoakTape(candidate: ReplayTape, current: ReplayTape | null): boolean {
  if (current === null) return true;
  if (candidate.scenario === 12 && current.scenario === 12 && candidate.sector !== current.sector) {
    return candidate.sector > current.sector;
  }
  // Always prefer a complete start-to-finish clear over an incomplete/defeated run
  if (candidate.victory !== current.victory) return candidate.victory;
  return candidate.score >= current.score;
}

/**
 * Runs full start-to-finish deterministic soak runs across every course.
 * Individual runs are never truncated by the remaining tick budget, and every level
 * with a finish requires a verified victory. Endless runs must defeat the first guardian and reach room six.
 */
export function runEnduranceSoak(ticksPerCourse = 3600, seedBaseOverride?: number): SoakReport {
  const t0 = performance.now();
  // Every invocation gets a fresh seed base so pressing SOAK again regenerates
  // genuinely new runs instead of replaying byte-identical tapes. The simulated
  // runs themselves remain fully deterministic for a given seed.
  soakRunCounter += 1;
  const runId = soakRunCounter;
  const generatedAt = Date.now();
  const rawSeedBase =
    seedBaseOverride ??
    (generatedAt ^ Math.imul(runId + 1, 2654435761) ^ Math.floor(performance.now() * 7919));
  const seedBase = 1000 + (Math.abs(Math.trunc(rawSeedBase)) % 880000);
  const levels: LevelSoakReport[] = [];
  let totalTicks = 0;
  let runsCompleted = 0;
  let victories = 0;
  let totalClutches = 0;
  let peakScore = 0;
  let bestTape: ReplayTape | null = null;
  let passed = true;

  let courseIndex = 0;
  for (const course of COURSES) {
    const levelStart = performance.now();
    const endless = course.id === 12;
    const maxRunTicks = endless ? 3600 : course.id >= 8 ? 3200 : 2200;
    const maxAttempts = Math.max(24, Math.ceil(ticksPerCourse / 250) + 12);
    let remaining = ticksPerCourse;
    let seed = seedBase + courseIndex * 10007;
    courseIndex += 1;
    const firstSeed = seed;
    let lastSeed = seed;
    let ticksRun = 0;
    let levelRuns = 0;
    let levelWins = 0;
    let crossedBossGate = false;
    let levelClutches = 0;
    let swings = 0;
    let silkHighlight: LevelSoakReport['silkHighlight'] = null;
    let levelPeakRank = 0;
    let levelPeakCombo = 0;
    let levelOk = true;
    let levelBest: ReplayTape | null = null;

    while ((remaining > 0 || (endless ? !crossedBossGate : levelWins === 0)) && levelRuns < maxAttempts) {
      lastSeed = seed;
      const label = `SOAK · ${course.name.toUpperCase()} · ${seed}`;
      const tape = buildBotTape(seed, maxRunTicks, label, 'qa', course.id);
      if (tape.victory) {
        tape.label = `CLEAR · ${course.name.toUpperCase()} · ${seed}`;
      }
      if (endless) tape.label = `INFINITE LOOM · ROOM ${tape.sector} · ${seed}`;
      const state = createInitialState(seed, course.id);

      for (let i = 0; i < tape.inputs.length; i++) {
        stepSimulationInPlace(state, tape.inputs[i], false);
        // Count actual attachments, excluding queued casts and repeated hold frames.
        if (state.player.silkLine?.castTick === state.tick) swings++;
        if (!checkIntegerInvariants(state)) levelOk = false;
        const cp = tape.checkpoints[state.tick];
        if (cp !== undefined && hashState(state) !== cp) levelOk = false;
      }

      if (hashState(state) !== tape.finalHash) levelOk = false;
      if (state.clutches.length !== tape.clutchMoments.length) levelOk = false;
      if (tape.victory) levelWins += 1;
      if (endless && state.sector >= 6 && state.clutches.some(c => c.kind === 'BOSS_SLAY')) crossedBossGate = true;
      if (endless && tape.victory) levelOk = false;
      if (tape.victory || endless) {
        // Keep the best Silk moment independently of the highest scoring clear.
        for (const [index, moment] of tape.clutchMoments.entries()) {
          if (moment.kind === 'SILK_COMBO' && moment.points > (silkHighlight?.points ?? 0)) {
            silkHighlight = { tape, index, points: moment.points };
          }
        }
      }
      levelClutches += tape.clutchMoments.length;
      if (state.peakStyleRank > levelPeakRank) levelPeakRank = state.peakStyleRank;
      if (state.peakStyleComboHits > levelPeakCombo) levelPeakCombo = state.peakStyleComboHits;
      if (isBetterSoakTape(tape, levelBest)) {
        levelBest = tape;
      }

      // Count both the recorded bot pass and the independent verification pass.
      ticksRun += tape.finalTick * 2;
      remaining -= Math.max(1, tape.finalTick);
      levelRuns += 1;
      seed += 137;
    }

    const fullClearCaptured = levelBest !== null && levelBest.victory;
    if (endless ? !crossedBossGate : !fullClearCaptured) levelOk = false;
    const levelPeak = levelBest ? levelBest.score : 0;

    if (!levelOk) passed = false;
    totalTicks += ticksRun;
    runsCompleted += levelRuns;
    victories += levelWins;
    totalClutches += levelClutches;
    if (levelBest && isBetterSoakTape(levelBest, bestTape)) {
      bestTape = levelBest;
      peakScore = levelBest.score;
    }

    levels.push({
      courseId: course.id,
      number: course.number,
      name: course.name,
      difficulty: course.difficulty,
      passed: levelOk,
      fullClearCaptured,
      seedBase,
      firstSeed,
      lastSeed,
      targetTicks: ticksPerCourse,
      ticksRun,
      runsCompleted: levelRuns,
      victories: levelWins,
      totalClutches: levelClutches,
      swings,
      silkHighlight,
      peakScore: levelPeak,
      peakStyleRank: levelPeakRank,
      peakComboHits: levelPeakCombo,
      finalHash: formatHexHash(levelBest!.finalHash),
      bestTape: levelBest!,
    });

    const result = endless
      ? `room ${levelBest?.sector}`
      : `${levelWins}/${levelRuns} clears · best=${fullClearCaptured ? `CLEAR ${levelBest!.finalTick}T` : 'INCOMPLETE'}`;
    // eslint-disable-next-line no-console
    console.info(
      `[SOAK] LV${course.number} ${course.name}: ${levelOk ? 'PASS' : 'FAIL'} · ${ticksRun} ticks · ${(performance.now() - levelStart).toFixed(1)}ms · ${result}`
    );
  }

  const durationMs = performance.now() - t0;
  const ticksPerSec = Math.round((totalTicks / Math.max(0.1, durationMs)) * 1000);

  return {
    runId,
    seedBase,
    generatedAt,
    passed,
    totalTicks,
    durationMs,
    ticksPerSec,
    runsCompleted,
    victories,
    totalClutches,
    peakScore,
    finalHash: formatHexHash(bestTape!.finalHash),
    bestTape: bestTape!,
    levels,
  };
}
