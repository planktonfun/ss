import { computeBotInput, computeRouteInput } from './bot';
import { formatShortHash } from './fixed';
import {
  cloneState,
  createInitialState,
  hashState,
  stepSimulationInPlace,
} from './sim';
import {
  ClutchMoment,
  INPUT_MASK_ALL,
  INPUT_RIGHT,
  INPUT_SKILL_REGEN,
  INPUT_SKILL_STAB,
  INPUT_SKILL_SWING,
  INPUT_USE,
  SIM_VERSION,
  Skill,
  ScenarioId,
  SimEvent,
  SimState,
} from './types';

export const CHECKPOINT_INTERVAL = 60;
// Bound work for imported tokens independently of playable run duration.
export const LOOM_IMPORT_TICKS = 60 * 60 * 60;

export type ReplayMarkerKind = 'clutch' | 'kill' | 'boss' | 'hit' | 'checkpoint' | 'victory';

export interface ReplayMarker {
  tick: number;
  kind: ReplayMarkerKind;
  label?: string;
}

export type TapeSource = 'player' | 'bot' | 'qa' | 'import' | 'lesson';

export interface ReplayTape {
  version: number;
  label: string;
  source: TapeSource;
  seed: number;
  scenario: ScenarioId;
  inputs: number[];
  checkpoints: Record<number, number>;
  finalHash: number;
  finalTick: number;
  score: number;
  victory: boolean;
  kills: number;
  crateKills: number;
  shardsTaken: number;
  maxCombo: number;
  sector: number;
  markers: ReplayMarker[];
  clutchMoments: ClutchMoment[];
}

function extractMarkers(tick: number, events: SimEvent[], out: ReplayMarker[]): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'clutch') {
      out.push({ tick, kind: 'clutch', label: `${ev.moment.label} (${ev.moment.metric})` });
    } else if (ev.type === 'player_hit') {
      out.push({ tick, kind: 'hit', label: 'DAMAGE' });
    } else if (ev.type === 'checkpoint') {
      out.push({ tick, kind: 'checkpoint', label: `${ev.room ? 'ROOM' : 'SECTOR'} ${ev.sector}` });
    } else if (ev.type === 'boss_hit' || ev.type === 'boss_defeat') {
      out.push({
        tick,
        kind: 'boss',
        label: ev.type === 'boss_defeat' ? 'BOSS DEFEATED' : `BOSS -${ev.dmg} HP`,
      });
    } else if (ev.type === 'victory') {
      out.push({ tick, kind: 'victory', label: 'GOAL CLEAR' });
    } else if (ev.type === 'drone_kill' && out.length < 450) {
      out.push({ tick, kind: 'kill', label: `KO (${ev.method.toUpperCase()})` });
    }
  }
}

export class RunRecorder {
  seed: number;
  scenario: ScenarioId;
  inputs: number[] = [];
  checkpoints: Record<number, number> = {};
  markers: ReplayMarker[] = [];

  constructor(seed: number, scenario: ScenarioId = 0, initialState?: SimState) {
    this.seed = seed;
    this.scenario = scenario;
    const s0 = initialState ?? createInitialState(seed, scenario);
    this.checkpoints[0] = hashState(s0);
  }

  recordTick(inputMask: number, postState: SimState, events: SimEvent[]): void {
    this.inputs.push(inputMask & INPUT_MASK_ALL);
    const t = postState.tick;
    if (t % CHECKPOINT_INTERVAL === 0) {
      this.checkpoints[t] = hashState(postState);
    }
    extractMarkers(t, events, this.markers);
  }

  seedFromPrefix(tape: ReplayTape, prefixTicks: number): void {
    const count = Math.max(0, Math.min(prefixTicks, tape.inputs.length));
    this.seed = tape.seed;
    this.scenario = tape.scenario;
    this.inputs = tape.inputs.slice(0, count);
    this.checkpoints = {};
    for (const [k, v] of Object.entries(tape.checkpoints)) {
      const tick = Number(k);
      if (tick <= count) this.checkpoints[tick] = v;
    }
    this.markers = tape.markers.filter((m) => m.tick <= count);
  }

  finalize(finalState: SimState, label: string, source: TapeSource = 'player'): ReplayTape {
    const finalHash = hashState(finalState);
    const checkpoints = { ...this.checkpoints, [finalState.tick]: finalHash };
    const clutchMoments = finalState.clutches.map((c) => ({
      ...c,
      endTick: Math.min(finalState.tick, c.endTick),
    }));
    return {
      version: finalState.simVersion,
      label,
      source,
      seed: this.seed,
      scenario: this.scenario,
      inputs: this.inputs.slice(),
      checkpoints,
      finalHash,
      finalTick: finalState.tick,
      score: finalState.score,
      victory: finalState.victory !== 0,
      kills: finalState.kills,
      crateKills: finalState.crateKills,
      shardsTaken: finalState.shardsTaken,
      maxCombo: finalState.maxCombo,
      sector: finalState.sector,
      markers: this.markers.slice(),
      clutchMoments,
    };
  }
}

export function buildTapeFromInputs(
  seed: number,
  scenario: ScenarioId,
  inputs: number[],
  label: string,
  source: TapeSource,
  version = SIM_VERSION
): ReplayTape {
  const state = createInitialState(seed, scenario, 1, version);
  const recorder = new RunRecorder(seed, scenario, state);
  for (let i = 0; i < inputs.length; i++) {
    if (state.gameOver !== 0 || state.victory !== 0) break;
    const mask = inputs[i] & INPUT_MASK_ALL;
    const events = stepSimulationInPlace(state, mask, true);
    recorder.recordTick(mask, state, events);
  }
  return recorder.finalize(state, label, source);
}

export function buildBotTape(
  seed: number,
  maxTicks: number,
  label: string,
  source: TapeSource = 'bot',
  scenario: ScenarioId = 0
): ReplayTape {
  const state = createInitialState(seed, scenario);
  const recorder = new RunRecorder(seed, scenario, state);
  for (let i = 0; i < maxTicks; i++) {
    if (state.gameOver !== 0 || state.victory !== 0) break;
    const mask = computeBotInput(state);
    const events = stepSimulationInPlace(state, mask, true);
    recorder.recordTick(mask, state, events);
  }
  return recorder.finalize(state, label, source);
}

// Each practice point pauses one tick before the input, so Take Over
// gives the player control of that move with all earlier hits intact.
export const SSS_STEPS = [
  { tick: 61, skill: Skill.Stab, hint: 'Stab to mark the enemy and earn Silk.' },
  { tick: 65, skill: Skill.Slash, hint: 'Slash the marked enemy to launch it.' },
  { tick: 70, skill: Skill.Swing, hint: 'Hold Swing to hit the enemy in the air.' },
  { tick: 88, skill: Skill.Stab, hint: 'Switch to Stab mid-swing for +2 damage.' },
  { tick: 107, skill: Skill.Regen, hint: 'Spend 4 Silk to heal and extend the chain.' },
] as const;

// A playable lesson on LV06. Every step uses normal controls, including the
// opening contact that leaves one mask missing for the midair heal.
export function buildSkillDemo(): ReplayTape {
  const [, , swing, strike, regen] = SSS_STEPS;
  const state = createInitialState(4821, 10);
  const recorder = new RunRecorder(state.seed, state.scenario, state);
  for (let tick = 1; tick <= 481; tick++) {
    let mask = computeRouteInput(state);
    if (tick <= 19) mask = INPUT_RIGHT;
    else if (tick < 57) mask = 0;
    // After the controller lands Stab → Slash, hold through Swing → Stab.
    else if (tick >= swing.tick && tick < strike.tick) {
      mask = INPUT_RIGHT | INPUT_USE | (tick === swing.tick ? INPUT_SKILL_SWING : 0);
    } else if (tick === strike.tick) mask = INPUT_SKILL_STAB | INPUT_USE;
    else if (tick === regen.tick) mask = INPUT_SKILL_REGEN | INPUT_USE;
    const events = stepSimulationInPlace(state, mask, true);
    recorder.recordTick(mask, state, events);
  }
  return recorder.finalize(state, 'SSS · NEEDLE + SILK', 'lesson');
}

export function verifyTape(tape: ReplayTape): {
  passed: boolean;
  clutchParity: boolean;
  ticksRun: number;
  durationMs: number;
  expectedHash: number;
  actualHash: number;
  divergenceTick: number | null;
  finalScore: number;
} {
  const t0 = performance.now();
  const state = createInitialState(tape.seed, tape.scenario, 1, tape.version);
  let divergenceTick: number | null = null;
  let expectedHash = tape.finalHash;
  let actualHash = 0;

  if (tape.checkpoints[0] !== undefined) {
    const h0 = hashState(state);
    if (h0 !== tape.checkpoints[0]) {
      return {
        passed: false,
        clutchParity: false,
        ticksRun: 0,
        durationMs: performance.now() - t0,
        expectedHash: tape.checkpoints[0],
        actualHash: h0,
        divergenceTick: 0,
        finalScore: 0,
      };
    }
  }

  for (let i = 0; i < tape.inputs.length; i++) {
    stepSimulationInPlace(state, tape.inputs[i], false);
    const cp = tape.checkpoints[state.tick];
    if (cp !== undefined) {
      const h = hashState(state);
      if (h !== cp && divergenceTick === null) {
        divergenceTick = state.tick;
        expectedHash = cp;
        actualHash = h;
      }
    }
  }

  const endHash = hashState(state);
  if (divergenceTick === null) {
    actualHash = endHash;
    if (endHash !== tape.finalHash) {
      divergenceTick = state.tick;
      expectedHash = tape.finalHash;
    }
  }

  const clutchParity =
    state.clutches.length === tape.clutchMoments.length &&
    state.clutches.every(
      (c, i) =>
        c.tick === tape.clutchMoments[i].tick &&
        c.kind === tape.clutchMoments[i].kind &&
        c.metric === tape.clutchMoments[i].metric
    );

  return {
    passed: divergenceTick === null && endHash === tape.finalHash && clutchParity,
    clutchParity,
    ticksRun: state.tick,
    durationMs: performance.now() - t0,
    expectedHash,
    actualHash,
    divergenceTick,
    finalScore: state.score,
  };
}

export class ReplayPlayer {
  tape: ReplayTape;
  keyframes: Map<number, SimState> = new Map();
  prevState: SimState;
  currState: SimState;
  cursor = 0;
  status: 'matched' | 'mismatch' = 'matched';
  lastCheckedHash: number;

  constructor(tape: ReplayTape) {
    this.tape = tape;
    const init = createInitialState(tape.seed, tape.scenario, 1, tape.version);
    this.keyframes.set(0, cloneState(init));
    this.prevState = cloneState(init);
    this.currState = cloneState(init);
    this.lastCheckedHash = hashState(init);
    this.validateCurrentTick();
  }

  // Keep long runs from accumulating thousands of world snapshots.
  private cacheKeyframe(): void {
    const interval = CHECKPOINT_INTERVAL * Math.max(1, Math.ceil(this.tape.finalTick / (240 * CHECKPOINT_INTERVAL)));
    if (this.cursor % interval === 0 && !this.keyframes.has(this.cursor)) {
      this.keyframes.set(this.cursor, cloneState(this.currState));
    }
  }

  private validateCurrentTick(): void {
    const h = hashState(this.currState);
    this.lastCheckedHash = h;
    const expected =
      this.cursor === this.tape.finalTick
        ? this.tape.finalHash
        : this.tape.checkpoints[this.cursor];
    if (expected !== undefined && h !== expected) {
      this.status = 'mismatch';
    }
  }

  get currentInputMask(): number {
    if (this.cursor <= 0 || this.cursor > this.tape.inputs.length) return 0;
    return this.tape.inputs[this.cursor - 1] ?? 0;
  }

  get isAtEnd(): boolean {
    return (
      this.cursor >= this.tape.inputs.length ||
      this.currState.gameOver !== 0 ||
      this.currState.victory !== 0
    );
  }

  getActiveClutch(windowBefore = 10, windowAfter = 24): ClutchMoment | null {
    if (this.tape.source === 'lesson') return null;
    const list = this.tape.clutchMoments;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      if (this.cursor >= c.tick - windowBefore && this.cursor <= c.tick + windowAfter) {
        return c;
      }
    }
    return null;
  }

  stepForward(collectEvents = true): SimEvent[] {
    if (this.isAtEnd) {
      this.prevState = cloneState(this.currState);
      return [];
    }
    this.prevState = cloneState(this.currState);
    const mask = this.tape.inputs[this.cursor];
    const events = stepSimulationInPlace(this.currState, mask, collectEvents);
    this.cursor += 1;
    this.cacheKeyframe();
    this.validateCurrentTick();
    return events;
  }

  seek(targetTick: number): void {
    const clamped = Math.max(0, Math.min(Math.trunc(targetTick), this.tape.inputs.length));
    let baseTick = 0;
    for (const k of this.keyframes.keys()) {
      if (k <= clamped && k > baseTick) baseTick = k;
    }
    const baseState = this.keyframes.get(baseTick);
    this.currState = baseState
      ? cloneState(baseState)
      : createInitialState(this.tape.seed, this.tape.scenario, 1, this.tape.version);
    this.prevState = cloneState(this.currState);
    this.cursor = baseTick;
    this.status = 'matched';

    while (
      this.cursor < clamped &&
      this.currState.gameOver === 0 &&
      this.currState.victory === 0
    ) {
      if (this.cursor === clamped - 1) {
        this.prevState = cloneState(this.currState);
      }
      stepSimulationInPlace(this.currState, this.tape.inputs[this.cursor], false);
      this.cursor += 1;
      this.cacheKeyframe();
      this.validateCurrentTick();
    }
    if (clamped === 0) {
      this.prevState = cloneState(this.currState);
    }
    this.validateCurrentTick();
  }
}

/**
 * Compact RLE encoding of 12-bit input masks:
 * Each run stores `[maskLow, maskHigh, LEB128(run - 1)]`.
 */
export function encodeInputsRLE(inputs: number[]): string {
  const bytes: number[] = [];
  let i = 0;
  while (i < inputs.length) {
    const mask = inputs[i] & INPUT_MASK_ALL;
    let run = 1;
    while (i + run < inputs.length && (inputs[i + run] & INPUT_MASK_ALL) === mask) {
      run += 1;
    }
    bytes.push(mask & 0xff, (mask >>> 8) & 0x0f);
    let v = run - 1;
    while (v >= 0x80) {
      bytes.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    bytes.push(v);
    i += run;
  }
  let bin = '';
  for (let b = 0; b < bytes.length; b++) {
    bin += String.fromCharCode(bytes[b]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeInputsRLE(encoded: string, maxFrames = 36000): number[] {
  if (!encoded) return [];
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const out: number[] = [];
  let i = 0;
  while (i + 1 < bin.length) {
    const low = bin.charCodeAt(i++);
    const high = bin.charCodeAt(i++);
    const mask = (low | (high << 8)) & INPUT_MASK_ALL;
    let shift = 0;
    let val = 0;
    while (i < bin.length) {
      const b = bin.charCodeAt(i++);
      val |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
      if (shift > 21) throw new Error('Invalid varint run length');
    }
    const count = val + 1;
    if (out.length + count > maxFrames) {
      throw new Error('Tape exceeds max tick length');
    }
    for (let k = 0; k < count; k++) {
      out.push(mask);
    }
  }
  return out;
}

export function encodeTapeToken(tape: ReplayTape): string {
  const payload = encodeInputsRLE(tape.inputs);
  const hashHex = formatShortHash(tape.finalHash);
  return `TL${tape.version}.${tape.seed}.${tape.scenario}.${hashHex}.${payload}`;
}

export function decodeTapeToken(
  token: string,
  label = 'IMPORTED TAPE'
): {
  tape: ReplayTape;
  hashMatched: boolean;
  claimedHashHex: string;
} {
  const trimmed = token.trim();
  const parts = trimmed.split('.');

  if (parts.length !== 5 || (parts[0] !== 'TL6' && parts[0] !== `TL${SIM_VERSION}`)) {
    throw new Error(`Expected TL${SIM_VERSION}.<seed>.<scenario>.<crc>.<payload>`);
  }
  const seed = Number.parseInt(parts[1], 10);
  const scenarioNum = Number.parseInt(parts[2], 10);
  const claimedHashHex = parts[3].toUpperCase();
  if (!Number.isFinite(seed) || seed < 0) throw new Error('Invalid seed');
  if (![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(scenarioNum)) throw new Error('Invalid scenario id');
  if (!/^[0-9A-F]{8}$/.test(claimedHashHex)) throw new Error('Invalid 32-bit CRC');
  const inputs = decodeInputsRLE(parts[4], scenarioNum === 12 ? LOOM_IMPORT_TICKS : undefined);
  const tape = buildTapeFromInputs(seed, scenarioNum as ScenarioId, inputs, label, 'import', Number(parts[0].slice(2)));
  return {
    tape,
    hashMatched: formatShortHash(tape.finalHash) === claimedHashHex,
    claimedHashHex,
  };
}
