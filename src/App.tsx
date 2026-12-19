import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Compass,
  Copy,
  Dices,
  Film,
  FlaskConical,
  Home,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { QaDrawer } from './components/QaDrawer';
import { PLAYBACK_SPEEDS, PlaybackSpeed, ReplayDock } from './components/ReplayDock';
import { SkillBar, SkillIcon, SKILL_HINTS } from './components/SkillBar';
import { ScoresModal } from './components/ScoresModal';
import { soundEngine } from './game/audio';
import { computeBotInput } from './game/bot';
import { COURSES, CourseId, getCourse, isCourseId } from './game/courses';
import { formatShortHash } from './game/fixed';
import { FxState, clearFx, createFxState, ingestSimTickFx, snapCameraToState, stepFx } from './game/fx';
import {
  QA_SPECS,
  QaTestResult,
  createIdleQaResults,
  runSingleQaTest,
} from './game/qa';
import { SoakReport, runEnduranceSoak } from './game/soak';
import { renderPlatformer } from './game/renderer';
import {
  ReplayMarker,
  ReplayPlayer,
  ReplayTape,
  RunRecorder,
  SSS_STEPS,
  buildBotTape,
  buildSkillDemo,
  decodeTapeToken,
  encodeTapeToken,
} from './game/replay';
import {
  cloneState,
  createInitialState,
  hashState,
  isStyleHudVisible,
  styleRankFromGauge,
  stepSimulationInPlace,
} from './game/sim';
import {
  HighScoreEntry,
  clearHighScores,
  loadHighScores,
  loadMutedPref,
  saveHighScoreFromTape,
  saveMutedPref,
} from './game/storage';
import {
  BIND_COST,
  COMBO_MAX_TIMER,
  ClutchMoment,
  FIXED_DT_MS,
  INPUT_BIND,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_JUMP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_USE,
  INPUT_UP,
  Skill,
  SKILL_COLORS,
  SKILL_COUNT,
  SKILL_INPUTS,
  SKILL_NAMES,
  SkillId,
  ScenarioId,
  SimState,
  VIEW_H,
  VIEW_W,
} from './game/types';

type GameMode = 'start' | 'playing' | 'paused' | 'gameover' | 'victory' | 'replay';

interface HudSnapshot {
  tick: number;
  seed: number;
  scenario: ScenarioId;
  score: number;
  multiplier: number;
  comboRatio: number;
  hp: number;
  maxHp: number;
  silk: number;
  maxSilk: number;
  sector: number;
  clutchCount: number;
  shardsTaken: number;
  totalShards: number;
  hashHex: string;
  dashReady: boolean;
  skill: SkillId;
  styleHudVisible: boolean;
  styleGauge: number;
  styleRank: number;
  styleComboHits: number;
  stylePulseTicks: number;
}

interface ReplayUiSnapshot {
  label: string;
  tick: number;
  totalTicks: number;
  playing: boolean;
  speed: PlaybackSpeed;
  inputMask: number;
  status: 'matched' | 'mismatch';
  canTakeOver: boolean;
  markers: ReplayMarker[];
  clutchMoments: ClutchMoment[];
  activeClutchId: number | null;
  reelActive: boolean;
}

interface EndSummary {
  victory: boolean;
  scenario: ScenarioId;
  score: number;
  bonus: number;
  seed: number;
  ticks: number;
  sector: number;
  kills: number;
  crateKills: number;
  shardsTaken: number;
  totalShards: number;
  maxCombo: number;
  clutchMoments: ClutchMoment[];
  hashHex: string;
  isNewBest: boolean;
  entryId: string;
}

function makeFreshSeed(prev: number): number {
  const mixed = ((Math.imul(prev ^ 0x5bd1e995, 1597334677) >>> 0) + (Date.now() & 0xfff)) % 9000;
  return 1000 + (1000 + mixed === prev ? (mixed + 1) % 9000 : mixed);
}

function randomLoomSeed(previous: number): number {
  const roll = 1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 998999;
  return roll === previous ? (roll === 999998 ? 1000 : roll + 1) : roll;
}

function toHud(state: SimState, hash: number): HudSnapshot {
  return {
    tick: state.tick,
    seed: state.seed,
    scenario: state.scenario,
    score: state.score,
    multiplier: state.multiplier,
    comboRatio: state.comboTimer / COMBO_MAX_TIMER,
    hp: state.player.hp,
    maxHp: state.player.maxHp,
    silk: state.player.silk,
    maxSilk: state.player.maxSilk,
    sector: state.sector,
    clutchCount: state.clutchCount,
    shardsTaken: state.shardsTaken,
    totalShards: state.totalShards,
    hashHex: formatShortHash(hash),
    dashReady: state.player.dashCooldown === 0 && (state.player.grounded || state.player.airDashReady),
    skill: state.player.skill,
    styleHudVisible: isStyleHudVisible(state),
    styleGauge: state.styleGauge,
    styleRank: state.styleRank,
    styleComboHits: state.styleComboHits,
    stylePulseTicks: state.stylePulseTicks,
  };
}

export function App() {
  const [selectedLevel, setSelectedLevel] = useState<CourseId>(0);
  const [startingSkill, setStartingSkill] = useState<SkillId>(Skill.Stab);
  const [selectedSeed, setSelectedSeed] = useState<number>(4821);
  // Show the actual selected route, including a player's last endless seed.
  const benchmarkTape = useMemo(
    () =>
      buildBotTape(
        selectedSeed,
        selectedLevel >= 8 ? 3200 : 2200,
        `${getCourse(selectedLevel).name.toUpperCase()} · ${selectedSeed}`,
        'bot',
        selectedLevel
      ),
    [selectedLevel, selectedSeed]
  );

  const [mode, setMode] = useState<GameMode>('start');
  const [showVectors, setShowVectors] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => {
    const m = loadMutedPref();
    soundEngine.setMuted(m);
    return m;
  });
  const [highScores, setHighScores] = useState<HighScoreEntry[]>(() => loadHighScores());
  const [scoresOpen, setScoresOpen] = useState(false);
  const [qaOpen, setQaOpen] = useState(false);
  const [qaResults, setQaResults] = useState<QaTestResult[]>(() => createIdleQaResults());
  const [qaRunningAll, setQaRunningAll] = useState(false);
  const [soakReport, setSoakReport] = useState<SoakReport | null>(null);
  const [soakRunning, setSoakRunning] = useState(false);
  const [hasTouchCap, setHasTouchCap] = useState(false);
  const [lastTape, setLastTape] = useState<ReplayTape | null>(null);
  const [endInfo, setEndInfo] = useState<EndSummary | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const initialSim = useMemo(() => createInitialState(4821, 0), []);
  const [hud, setHud] = useState<HudSnapshot>(() => toHud(initialSim, hashState(initialSim)));
  const [replayUi, setReplayUi] = useState<ReplayUiSnapshot>({
    label: 'REPLAY',
    tick: 0,
    totalTicks: 0,
    playing: true,
    speed: 1,
    inputMask: 0,
    status: 'matched',
    canTakeOver: false,
    markers: [],
    clutchMoments: [],
    activeClutchId: null,
    reelActive: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<GameMode>('start');
  const showVectorsRef = useRef<boolean>(false);
  const prevStateRef = useRef<SimState>(cloneState(initialSim));
  const currStateRef = useRef<SimState>(cloneState(initialSim));
  const liveHashRef = useRef<number>(hashState(initialSim));
  const fxRef = useRef<FxState>(createFxState(4821, 84, 380));
  const recorderRef = useRef<RunRecorder>(new RunRecorder(4821, 0, initialSim));
  const replayRef = useRef<ReplayPlayer | null>(null);
  const replayPlayingRef = useRef<boolean>(true);
  const replaySpeedRef = useRef<PlaybackSpeed>(1);
  const reelActiveRef = useRef<boolean>(false);
  const reelIndexRef = useRef<number>(0);
  const returnModeRef = useRef<GameMode>('start');
  const pausedSnapshotRef = useRef<SimState | null>(null);
  const lastTapeRef = useRef<ReplayTape | null>(null);
  const attractSeedRef = useRef<number>(4821);
  const qaHasRunRef = useRef<boolean>(false);
  const soakRunningRef = useRef<boolean>(false);

  // Latest-press keyboard & touch input refs
  const keysRef = useRef({
    left: false,
    right: false,
    up: false,
    down: false,
    jumpSpace: false,
    jumpUp: false,
    dash: false,
    slash: false,
    bind: false,
    lastH: 0 as -1 | 0 | 1,
  });
  const touchRef = useRef({
    left: false,
    right: false,
    jump: false,
    dash: false,
    slash: false,
  });
  const skillPointerRef = useRef<number | null>(null);
  const practiceReadyRef = useRef(false);
  const jumpLatchRef = useRef(false);
  const dashLatchRef = useRef(false);
  const slashLatchRef = useRef(false);
  const bindLatchRef = useRef(false);
  const skillSwitchLatchRef = useRef<SkillId | null>(null);

  const cycleSkill = useCallback((dir: number) => {
    const current = skillSwitchLatchRef.current ?? currStateRef.current.player.skill;
    skillSwitchLatchRef.current = ((current + dir + SKILL_COUNT) % SKILL_COUNT) as SkillId;
  }, []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    showVectorsRef.current = showVectors;
  }, [showVectors]);

  useEffect(() => {
    lastTapeRef.current = lastTape;
  }, [lastTape]);

  useEffect(() => {
    const coarse =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
    setHasTouchCap(coarse);
  }, []);

  const clearInputs = useCallback(() => {
    keysRef.current = {
      left: false,
      right: false,
      up: false,
      down: false,
      jumpSpace: false,
      jumpUp: false,
      dash: false,
      slash: false,
      bind: false,
      lastH: 0,
    };
    touchRef.current = { left: false, right: false, jump: false, dash: false, slash: false };
    skillPointerRef.current = null;
    practiceReadyRef.current = false;
    jumpLatchRef.current = false;
    dashLatchRef.current = false;
    slashLatchRef.current = false;
    bindLatchRef.current = false;
    skillSwitchLatchRef.current = null;
  }, []);

  const syncHudNow = useCallback(() => {
    const st = currStateRef.current;
    const h = hashState(st);
    liveHashRef.current = h;
    setHud(toHud(st, h));
  }, []);

  const syncReplayUiNow = useCallback(() => {
    const rp = replayRef.current;
    if (!rp) return;
    const active = rp.getActiveClutch(16, 26);
    setReplayUi({
      label: rp.tape.label,
      tick: rp.cursor,
      totalTicks: rp.tape.inputs.length,
      playing: replayPlayingRef.current,
      speed: replaySpeedRef.current,
      inputMask: rp.currentInputMask,
      status: rp.status,
      canTakeOver:
        isCourseId(rp.tape.scenario) &&
        (active !== null || (rp.currState.gameOver === 0 && rp.currState.victory === 0)),
      markers: rp.tape.markers,
      clutchMoments: rp.tape.clutchMoments,
      activeClutchId: active ? active.id : null,
      reelActive: reelActiveRef.current,
    });
  }, []);

  const resetAttract = useCallback((seed: number, course: CourseId = selectedLevel) => {
    attractSeedRef.current = seed;
    const fresh = createInitialState(seed, course);
    prevStateRef.current = cloneState(fresh);
    currStateRef.current = fresh;
    liveHashRef.current = hashState(fresh);
    fxRef.current = createFxState(seed, 84, 380);
    snapCameraToState(fxRef.current, fresh);
    setHud(toHud(fresh, liveHashRef.current));
  }, [selectedLevel]);

  const startNewRun = useCallback(
    (requestedSeed: number, course: CourseId = selectedLevel) => {
      // Roll only on a new playthrough. Replay and takeover keep the recorded seed.
      const seed = course === 12 ? randomLoomSeed(selectedSeed) : requestedSeed;
      soundEngine.unlock();
      soundEngine.playClick();
      clearInputs();
      skillSwitchLatchRef.current = startingSkill;
      const fresh = createInitialState(seed, course);
      prevStateRef.current = cloneState(fresh);
      currStateRef.current = fresh;
      liveHashRef.current = hashState(fresh);
      fxRef.current = createFxState(seed, 84, 380);
      snapCameraToState(fxRef.current, fresh);
      recorderRef.current = new RunRecorder(seed, course, fresh);
      replayRef.current = null;
      reelActiveRef.current = false;
      pausedSnapshotRef.current = null;
      setSelectedSeed(seed);
      setSelectedLevel(course);
      setEndInfo(null);
      setScoresOpen(false);
      setQaOpen(false);
      setMode('playing');
      modeRef.current = 'playing';
      setHud(toHud(fresh, liveHashRef.current));
    },
    [clearInputs, selectedLevel, selectedSeed, startingSkill]
  );

  const goToTitle = useCallback(() => {
    soundEngine.playClick();
    clearInputs();
    replayRef.current = null;
    reelActiveRef.current = false;
    pausedSnapshotRef.current = null;
    setEndInfo(null);
    setScoresOpen(false);
    setMode('start');
    modeRef.current = 'start';
    resetAttract(selectedSeed);
  }, [clearInputs, resetAttract, selectedSeed]);

  const enterReplay = useCallback(
    (
      tape: ReplayTape,
      opts?: { returnTo?: GameMode; closeQa?: boolean; speed?: PlaybackSpeed; startReel?: boolean; clutchIndex?: number }
    ) => {
      soundEngine.unlock();
      soundEngine.playClick();
      clearInputs();
      const prevMode = modeRef.current;
      if (prevMode === 'paused' && !pausedSnapshotRef.current) {
        pausedSnapshotRef.current = cloneState(currStateRef.current);
      }
      returnModeRef.current =
        opts?.returnTo ?? (prevMode === 'replay' ? returnModeRef.current : prevMode);
      const player = new ReplayPlayer(tape);
      replayRef.current = player;
      replayPlayingRef.current = true;
      replaySpeedRef.current = opts?.speed ?? (isCourseId(tape.scenario) ? 1 : 0.5);

      const wantReel = !!opts?.startReel && tape.clutchMoments.length > 0;
      const startIdx =
        opts?.clutchIndex !== undefined && tape.clutchMoments[opts.clutchIndex]
          ? opts.clutchIndex
          : wantReel
            ? 0
            : -1;

      if (startIdx >= 0) {
        const cl = tape.clutchMoments[startIdx];
        reelActiveRef.current = wantReel;
        reelIndexRef.current = startIdx;
        if (!wantReel) replaySpeedRef.current = 0.5;
        player.seek(cl.startTick);
      } else {
        reelActiveRef.current = false;
        reelIndexRef.current = 0;
      }

      prevStateRef.current = cloneState(player.prevState);
      currStateRef.current = cloneState(player.currState);
      liveHashRef.current = player.lastCheckedHash;
      fxRef.current = createFxState(tape.seed);
      snapCameraToState(fxRef.current, player.currState);
      setScoresOpen(false);
      if (opts?.closeQa !== false) setQaOpen(false);
      setMode('replay');
      modeRef.current = 'replay';
      syncHudNow();
      syncReplayUiNow();
    },
    [clearInputs, syncHudNow, syncReplayUiNow]
  );

  const exitReplay = useCallback(() => {
    soundEngine.playClick();
    replayRef.current = null;
    reelActiveRef.current = false;
    const target = returnModeRef.current;
    if (target === 'paused' && pausedSnapshotRef.current) {
      const restored = cloneState(pausedSnapshotRef.current);
      pausedSnapshotRef.current = null;
      prevStateRef.current = cloneState(restored);
      currStateRef.current = restored;
      clearFx(fxRef.current, restored);
      setMode('paused');
      modeRef.current = 'paused';
      syncHudNow();
      return;
    }
    pausedSnapshotRef.current = null;
    if ((target === 'gameover' || target === 'victory') && lastTapeRef.current) {
      const rp = new ReplayPlayer(lastTapeRef.current);
      rp.seek(lastTapeRef.current.inputs.length);
      prevStateRef.current = cloneState(rp.currState);
      currStateRef.current = cloneState(rp.currState);
      clearFx(fxRef.current, rp.currState);
      setMode(target);
      modeRef.current = target;
      syncHudNow();
      return;
    }
    setMode('start');
    modeRef.current = 'start';
    resetAttract(selectedSeed);
  }, [resetAttract, selectedSeed, syncHudNow]);

  const handleReplayToggle = useCallback(() => {
    const rp = replayRef.current;
    if (!rp) return;
    soundEngine.unlock();
    soundEngine.playClick();
    if (rp.isAtEnd) {
      if (reelActiveRef.current && rp.tape.clutchMoments.length > 0) {
        reelIndexRef.current = 0;
        rp.seek(rp.tape.clutchMoments[0].startTick);
      } else {
        rp.seek(0);
      }
      prevStateRef.current = cloneState(rp.prevState);
      currStateRef.current = cloneState(rp.currState);
      clearFx(fxRef.current, rp.currState);
      replayPlayingRef.current = true;
      syncHudNow();
      syncReplayUiNow();
      return;
    }
    replayPlayingRef.current = !replayPlayingRef.current;
    syncReplayUiNow();
  }, [syncHudNow, syncReplayUiNow]);

  const handleReplaySeek = useCallback(
    (targetTick: number) => {
      const rp = replayRef.current;
      if (!rp) return;
      reelActiveRef.current = false;
      replayPlayingRef.current = false;
      rp.seek(targetTick);
      prevStateRef.current = cloneState(rp.prevState);
      currStateRef.current = cloneState(rp.currState);
      clearFx(fxRef.current, rp.currState);
      syncHudNow();
      syncReplayUiNow();
    },
    [syncHudNow, syncReplayUiNow]
  );

  const handleJumpClutch = useCallback(
    (index: number) => {
      const rp = replayRef.current;
      if (!rp) return;
      const cl = rp.tape.clutchMoments[index];
      if (!cl) return;
      soundEngine.unlock();
      soundEngine.playClick();
      reelIndexRef.current = index;
      replaySpeedRef.current = 0.5;
      replayPlayingRef.current = true;
      rp.seek(cl.startTick);
      prevStateRef.current = cloneState(rp.prevState);
      currStateRef.current = cloneState(rp.currState);
      clearFx(fxRef.current, rp.currState);
      syncHudNow();
      syncReplayUiNow();
    },
    [syncHudNow, syncReplayUiNow]
  );

  const handleToggleReel = useCallback(() => {
    const rp = replayRef.current;
    if (!rp || rp.tape.clutchMoments.length === 0) return;
    soundEngine.unlock();
    soundEngine.playClick();
    if (reelActiveRef.current) {
      reelActiveRef.current = false;
      replaySpeedRef.current = 1;
      syncReplayUiNow();
    } else {
      reelActiveRef.current = true;
      reelIndexRef.current = 0;
      replayPlayingRef.current = true;
      rp.seek(rp.tape.clutchMoments[0].startTick);
      prevStateRef.current = cloneState(rp.prevState);
      currStateRef.current = cloneState(rp.currState);
      clearFx(fxRef.current, rp.currState);
      syncHudNow();
      syncReplayUiNow();
    }
  }, [syncHudNow, syncReplayUiNow]);

  const handleReplayStep = useCallback(
    (delta: number) => {
      const rp = replayRef.current;
      if (!rp) return;
      soundEngine.unlock();
      soundEngine.playClick();
      reelActiveRef.current = false;
      replayPlayingRef.current = false;
      if (delta === 1 && !rp.isAtEnd) {
        const events = rp.stepForward(true);
        prevStateRef.current = cloneState(rp.prevState);
        currStateRef.current = cloneState(rp.currState);
        ingestSimTickFx(fxRef.current, currStateRef.current, events);
        stepFx(fxRef.current, currStateRef.current, 1 / 60, 1);
        soundEngine.handleEvents(events, 0.7);
      } else {
        rp.seek(rp.cursor + delta);
        prevStateRef.current = cloneState(rp.prevState);
        currStateRef.current = cloneState(rp.currState);
        clearFx(fxRef.current, rp.currState);
      }
      syncHudNow();
      syncReplayUiNow();
    },
    [syncHudNow, syncReplayUiNow]
  );

  const handleReplaySpeed = useCallback(
    (speed: PlaybackSpeed) => {
      soundEngine.playClick();
      reelActiveRef.current = false;
      replaySpeedRef.current = speed;
      syncReplayUiNow();
    },
    [syncReplayUiNow]
  );

  const handleTakeOver = useCallback(() => {
    const rp = replayRef.current;
    if (!rp || !isCourseId(rp.tape.scenario)) return;
    soundEngine.unlock();
    soundEngine.playClick();
    clearInputs();

    // If focused right on a clutch clip, jump just before the clutch so the player gets a fair run-up!
    const active = rp.getActiveClutch(16, 26);
    if (active) {
      const leadTick = Math.max(0, active.tick - 34);
      rp.seek(leadTick);
    }
    if (rp.currState.gameOver !== 0 || rp.currState.victory !== 0) return;

    const rec = new RunRecorder(rp.tape.seed, rp.tape.scenario);
    rec.seedFromPrefix(rp.tape, rp.cursor);
    recorderRef.current = rec;
    const branched = cloneState(rp.currState);
    // Keep input edge flags intact: a branch must start from the exact taped state.
    prevStateRef.current = cloneState(branched);
    currStateRef.current = branched;
    liveHashRef.current = hashState(branched);
    replayRef.current = null;
    reelActiveRef.current = false;
    pausedSnapshotRef.current = null;
    setSelectedSeed(rp.tape.seed);
    setSelectedLevel(rp.tape.scenario);
    setEndInfo(null);
    setQaOpen(false);
    setMode('playing');
    modeRef.current = 'playing';
    clearFx(fxRef.current, branched);
    fxRef.current.tealFlash = 0.28;
    fxRef.current.bannerText = active ? `RETRY: ${active.label}` : `BRANCH @ T-${rp.cursor}`;
    fxRef.current.bannerSub = 'LIVE CONTROL ACTIVE';
    fxRef.current.bannerColor = '#FF4D1A';
    fxRef.current.bannerLife = 1.35;
    const step = rp.tape.source === 'lesson' && SSS_STEPS.find(item => item.tick - 1 === rp.cursor);
    if (step) {
      // Pause on the exact frame before the move. The player's first input
      // starts the branch and is recorded in the same way as a live switch.
      practiceReadyRef.current = true;
      skillSwitchLatchRef.current = step.skill;
      fxRef.current.bannerLife = 0;
    }
    syncHudNow();
  }, [clearInputs, syncHudNow]);

  const copyTapeToken = useCallback(async (tape: ReplayTape | null) => {
    if (!tape) return;
    try {
      await navigator.clipboard.writeText(encodeTapeToken(tape));
      setCopiedToken(true);
      soundEngine.playClick();
      window.setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      setQaOpen(true);
    }
  }, []);

  const runAllQa = useCallback(() => {
    if (qaRunningAll) return;
    soundEngine.unlock();
    soundEngine.playClick();
    qaHasRunRef.current = true;
    setQaRunningAll(true);
    setQaResults(
      QA_SPECS.map((s) => ({
        ...s,
        status: 'running',
        durationMs: 0,
        ticksRun: 0,
        summary: 'Running deterministic physics check...',
        details: [],
      }))
    );
    const collected: QaTestResult[] = [];
    QA_SPECS.forEach((spec, idx) => {
      window.setTimeout(() => {
        const res = runSingleQaTest(spec.id, lastTapeRef.current);
        collected[idx] = res;
        setQaResults((prev) => prev.map((it, i) => (i === idx ? res : it)));
        if (idx === QA_SPECS.length - 1) {
          setQaRunningAll(false);
          soundEngine.playQaComplete(collected.every((c) => c.status === 'pass'));
        }
      }, 40 + idx * 50);
    });
  }, [qaRunningAll]);

  const runOneQa = useCallback((id: string) => {
    soundEngine.unlock();
    soundEngine.playClick();
    qaHasRunRef.current = true;
    setQaResults((prev) => prev.map((it) => (it.id === id ? { ...it, status: 'running' } : it)));
    window.setTimeout(() => {
      const res = runSingleQaTest(id, lastTapeRef.current);
      setQaResults((prev) => prev.map((it) => (it.id === id ? res : it)));
      soundEngine.playQaComplete(res.status === 'pass');
    }, 25);
  }, []);

  const handleRunSoak = useCallback(() => {
    if (soakRunningRef.current) return;
    soakRunningRef.current = true;
    soundEngine.unlock();
    soundEngine.playClick();
    // Clear the previous result immediately so a re-press visibly regenerates
    // instead of leaving the identical old report on screen.
    setSoakReport(null);
    setSoakRunning(true);
    window.setTimeout(() => {
      try {
        const report = runEnduranceSoak(4200);
        setSoakReport(report);
        soundEngine.playQaComplete(report.passed);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[SOAK] failed to generate report', err);
        setSoakReport(null);
      } finally {
        soakRunningRef.current = false;
        setSoakRunning(false);
      }
    }, 30);
  }, []);

  const openQaLab = useCallback(
    (forceRun = false) => {
      soundEngine.unlock();
      soundEngine.playClick();
      if (modeRef.current === 'playing') {
        clearInputs();
        setMode('paused');
        modeRef.current = 'paused';
      }
      setScoresOpen(false);
      setQaOpen(true);
      if (forceRun || !qaHasRunRef.current) {
        window.setTimeout(() => runAllQa(), 55);
      }
    },
    [clearInputs, runAllQa]
  );

  const togglePause = useCallback(() => {
    if (modeRef.current === 'playing') {
      soundEngine.playClick();
      clearInputs();
      setMode('paused');
      modeRef.current = 'paused';
      syncHudNow();
    } else if (modeRef.current === 'paused') {
      soundEngine.unlock();
      soundEngine.playClick();
      setQaOpen(false);
      setMode('playing');
      modeRef.current = 'playing';
    } else if (modeRef.current === 'replay') {
      handleReplayToggle();
    }
  }, [clearInputs, handleReplayToggle, syncHudNow]);

  const handleScrubPausedRun = useCallback(() => {
    const snap = recorderRef.current.finalize(
      currStateRef.current,
      `RUN · SEED ${currStateRef.current.seed}`,
      'player'
    );
    if (snap.inputs.length === 0) return;
    setLastTape(snap);
    enterReplay(snap, { returnTo: 'paused', closeQa: true });
  }, [enterReplay]);

  const handleReplayScoreEntry = useCallback(
    (entry: HighScoreEntry, startReel: boolean) => {
      if (!entry.tapeToken) return;
      try {
        const { tape } = decodeTapeToken(entry.tapeToken, `BEST · ${entry.score.toLocaleString()}`);
        enterReplay(tape, { startReel, closeQa: true });
      } catch {
        // Ignore corrupt entry
      }
    },
    [enterReplay]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      saveMutedPref(next);
      if (!next) {
        soundEngine.unlock();
        soundEngine.playClick();
      }
      return next;
    });
  }, []);

  const sampleInput = useCallback((): number => {
    const k = keysRef.current;
    const t = touchRef.current;
    let mask = 0;

    const wantL = k.left || t.left;
    const wantR = k.right || t.right;
    if (wantL && wantR) {
      mask |= k.lastH < 0 ? INPUT_LEFT : INPUT_RIGHT;
    } else if (wantL) {
      mask |= INPUT_LEFT;
    } else if (wantR) {
      mask |= INPUT_RIGHT;
    }

    if (k.up) mask |= INPUT_UP;
    if (k.down) mask |= INPUT_DOWN;

    if (k.jumpSpace || k.jumpUp || t.jump || jumpLatchRef.current) {
      mask |= INPUT_JUMP;
      jumpLatchRef.current = false;
    }
    if (k.dash || t.dash || dashLatchRef.current) {
      mask |= INPUT_DASH;
      dashLatchRef.current = false;
    }
    if (k.slash || t.slash || skillPointerRef.current !== null || slashLatchRef.current) {
      mask |= INPUT_USE;
      slashLatchRef.current = false;
    }
    if (k.bind || bindLatchRef.current) {
      mask |= INPUT_BIND;
      bindLatchRef.current = false;
    }
    if (skillSwitchLatchRef.current !== null) {
      mask |= SKILL_INPUTS[skillSwitchLatchRef.current];
      skillSwitchLatchRef.current = null;
    }
    return mask;
  }, []);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      const m = modeRef.current;

      if (code === 'Escape') {
        if (qaOpen) {
          setQaOpen(false);
          return;
        }
        if (scoresOpen) {
          setScoresOpen(false);
          return;
        }
        if (m === 'replay') {
          exitReplay();
          return;
        }
        if (m === 'playing' || m === 'paused') {
          togglePause();
        }
        return;
      }

      if (code === 'KeyP' && (m === 'playing' || m === 'paused')) {
        togglePause();
        return;
      }
      if (code === 'KeyM' && !e.repeat) {
        toggleMute();
        return;
      }
      if (code === 'KeyV' && !e.repeat) {
        setShowVectors((v) => !v);
        return;
      }
      if (code === 'KeyR' && !e.repeat && (m === 'playing' || m === 'paused' || m === 'gameover' || m === 'victory')) {
        startNewRun(selectedSeed);
        return;
      }

      if (m === 'start' && !scoresOpen && !qaOpen && !e.repeat && (code === 'Space' || code === 'Enter')) {
        startNewRun(selectedSeed);
        return;
      }
      if ((m === 'gameover' || m === 'victory') && !scoresOpen && !qaOpen && !e.repeat && (code === 'Space' || code === 'Enter')) {
        startNewRun(makeFreshSeed(selectedSeed));
        return;
      }

      if (m === 'replay' && !qaOpen) {
        if (code === 'Space' && !e.repeat) handleReplayToggle();
        else if (code === 'ArrowLeft') handleReplayStep(-1);
        else if (code === 'ArrowRight') handleReplayStep(1);
        else if (code === 'BracketLeft' || code === 'BracketRight') {
          const idx = PLAYBACK_SPEEDS.indexOf(replaySpeedRef.current);
          const next = PLAYBACK_SPEEDS[Math.max(0, Math.min(PLAYBACK_SPEEDS.length - 1, idx + (code === 'BracketRight' ? 1 : -1)))];
          handleReplaySpeed(next);
        }
        return;
      }

      if (qaOpen || scoresOpen) return;
      if (!e.repeat && (m === 'start' || m === 'playing')) {
        const index = /^Digit[1-4]$/.test(code) ? Number(code[5]) - 1 : -1;
        const cycle = code === 'KeyQ' ? -1 : code === 'KeyE' ? 1 : 0;
        if (index >= 0 || cycle) {
          if (m === 'start') {
            setStartingSkill(id => (index >= 0 ? index : (id + cycle + SKILL_COUNT) % SKILL_COUNT) as SkillId);
          } else if (cycle) cycleSkill(cycle);
          else skillSwitchLatchRef.current = index as SkillId;
          return;
        }
      }
      if (m !== 'playing') return;
      const k = keysRef.current;
      if (code === 'KeyA' || code === 'ArrowLeft') {
        k.left = true;
        k.lastH = -1;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        k.right = true;
        k.lastH = 1;
      } else if (code === 'KeyW' || code === 'ArrowUp') {
        k.up = true;
        if (!k.jumpUp && !k.jumpSpace && !e.repeat) jumpLatchRef.current = true;
        k.jumpUp = true;
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        k.down = true;
      } else if (code === 'Space') {
        if (!k.jumpSpace && !k.jumpUp && !e.repeat) jumpLatchRef.current = true;
        k.jumpSpace = true;
      } else if (
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'KeyX' ||
        code === 'KeyK'
      ) {
        if (!k.dash && !e.repeat) dashLatchRef.current = true;
        k.dash = true;
      } else if (code === 'KeyJ' || code === 'KeyZ' || code === 'KeyF') {
        if (!k.slash && !e.repeat) slashLatchRef.current = true;
        k.slash = true;
      } else if (code === 'KeyH' || code === 'KeyC') {
        if (!k.bind && !e.repeat) bindLatchRef.current = true;
        k.bind = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const k = keysRef.current;
      if (code === 'KeyA' || code === 'ArrowLeft') {
        k.left = false;
        if (k.right) k.lastH = 1;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        k.right = false;
        if (k.left) k.lastH = -1;
      } else if (code === 'KeyW' || code === 'ArrowUp') {
        k.up = false;
        k.jumpUp = false;
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        k.down = false;
      } else if (code === 'Space') {
        k.jumpSpace = false;
      } else if (
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'KeyX' ||
        code === 'KeyK'
      ) {
        k.dash = false;
      } else if (code === 'KeyJ' || code === 'KeyZ' || code === 'KeyF') {
        k.slash = false;
      } else if (code === 'KeyH' || code === 'KeyC') {
        k.bind = false;
      }
    };

    const onBlur = () => {
      clearInputs();
      if (modeRef.current === 'playing') {
        setMode('paused');
        modeRef.current = 'paused';
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    clearInputs,
    cycleSkill,
    exitReplay,
    handleReplaySpeed,
    handleReplayStep,
    handleReplayToggle,
    qaOpen,
    scoresOpen,
    selectedSeed,
    startNewRun,
    toggleMute,
    togglePause,
  ]);

  // Responsive 16:9 high-DPI canvas sizing
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const resize = () => {
      const r = stage.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const aspect = VIEW_W / VIEW_H;
      let w = r.width;
      let h = w / aspect;
      if (h > r.height) {
        h = r.height;
        w = h * aspect;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${Math.floor(w)}px`;
      canvas.style.height = `${Math.floor(h)}px`;
      const bw = Math.max(1, Math.round(w * dpr));
      const bh = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [mode]);

  // 60Hz deterministic fixed-timestep simulation + render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    let lastHudMs = 0;

    const loop = (now: number) => {
      const rawDt = now - lastTime;
      lastTime = now;
      const dtMs = Math.min(100, Math.max(0, rawDt));
      const m = modeRef.current;
      let alpha = 1;
      let activeClutch: ClutchMoment | null = null;

      if (m === 'start') {
        acc += dtMs;
        let stepped = 0;
        while (acc >= FIXED_DT_MS && stepped < 4) {
          acc -= FIXED_DT_MS;
          stepped += 1;
          const curr = currStateRef.current;
          if (curr.gameOver !== 0 || curr.victory !== 0 || curr.tick >= 2400) {
            const nextSeed = ((attractSeedRef.current + 137) % 8999) + 1000;
            resetAttract(nextSeed, curr.scenario as CourseId);
            break;
          }
          prevStateRef.current = cloneState(curr);
          const mask = computeBotInput(curr);
          const events = stepSimulationInPlace(curr, mask, true);
          liveHashRef.current = hashState(curr);
          ingestSimTickFx(fxRef.current, curr, events);
        }
        stepFx(fxRef.current, currStateRef.current, dtMs / 1000, 1);
        alpha = acc / FIXED_DT_MS;
      } else if (m === 'playing') {
        acc += dtMs;
        let stepped = 0;
        while (acc >= FIXED_DT_MS && stepped < 5 && modeRef.current === 'playing') {
          acc -= FIXED_DT_MS;
          stepped += 1;
          const curr = currStateRef.current;
          prevStateRef.current = cloneState(curr);
          if (practiceReadyRef.current) {
            if (!(slashLatchRef.current || bindLatchRef.current || dashLatchRef.current || jumpLatchRef.current)) {
              acc = 0;
              break;
            }
            practiceReadyRef.current = false;
          }
          const mask = sampleInput();
          const events = stepSimulationInPlace(curr, mask, true);
          recorderRef.current.recordTick(mask, curr, events);
          liveHashRef.current = hashState(curr);
          ingestSimTickFx(fxRef.current, curr, events);
          soundEngine.handleEvents(events, 1, styleRankFromGauge(curr.styleGauge));

          if (curr.gameOver !== 0 || curr.victory !== 0) {
            const isWin = curr.victory !== 0;
            const tape = recorderRef.current.finalize(
              curr,
              `${isWin ? 'CLEAR' : 'RUN'} · ${curr.seed}`,
              'player'
            );
            lastTapeRef.current = tape;
            setLastTape(tape);
            const saved = saveHighScoreFromTape(tape);
            setHighScores(saved.entries);
            setEndInfo({
              victory: isWin,
              scenario: tape.scenario,
              score: tape.score,
              bonus: curr.finishBonus,
              seed: tape.seed,
              ticks: tape.finalTick,
              sector: tape.sector,
              kills: tape.kills,
              crateKills: tape.crateKills,
              shardsTaken: tape.shardsTaken,
              totalShards: curr.totalShards,
              maxCombo: tape.maxCombo,
              clutchMoments: tape.clutchMoments,
              hashHex: formatShortHash(tape.finalHash),
              isNewBest: saved.isNewBest,
              entryId: saved.entryId,
            });
            const nextMode: GameMode = isWin ? 'victory' : 'gameover';
            modeRef.current = nextMode;
            setMode(nextMode);
            setHud(toHud(curr, liveHashRef.current));
            acc = 0;
            break;
          }
        }
        stepFx(fxRef.current, currStateRef.current, dtMs / 1000, 1);
        alpha = modeRef.current === 'playing' ? acc / FIXED_DT_MS : 1;
      } else if (m === 'replay') {
        const rp = replayRef.current;
        if (rp) {
          activeClutch = rp.getActiveClutch(12, 22);
          const inReel = reelActiveRef.current && rp.tape.clutchMoments.length > 0;
          const currentClip = inReel ? rp.tape.clutchMoments[reelIndexRef.current] : null;
          if (currentClip) {
            const nearPeak = rp.cursor >= currentClip.tick - 12 && rp.cursor <= currentClip.tick + 18;
            if (nearPeak) activeClutch = currentClip;
          }

          if (replayPlayingRef.current && !rp.isAtEnd) {
            const effSpeed = inReel
              ? activeClutch
                ? 0.35
                : 0.9
              : replaySpeedRef.current;
            acc += dtMs * effSpeed;
            let steps = 0;
            const maxSteps = Math.max(4, Math.ceil(effSpeed * 4));
            while (acc >= FIXED_DT_MS && steps < maxSteps && !rp.isAtEnd) {
              acc -= FIXED_DT_MS;
              steps += 1;
              const events = rp.stepForward(true);
              prevStateRef.current = cloneState(rp.prevState);
              currStateRef.current = cloneState(rp.currState);
              liveHashRef.current = rp.lastCheckedHash;
              ingestSimTickFx(fxRef.current, currStateRef.current, events);
              if (steps <= 2 && effSpeed <= 2) {
                soundEngine.handleEvents(events, effSpeed >= 2 ? 0.45 : 0.8);
              }
              // Auto-advance Clutch Reel montage to next clutch moment clip!
              if (inReel && currentClip && rp.cursor >= currentClip.endTick) {
                const nextIdx = (reelIndexRef.current + 1) % rp.tape.clutchMoments.length;
                reelIndexRef.current = nextIdx;
                const nextClip = rp.tape.clutchMoments[nextIdx];
                rp.seek(nextClip.startTick);
                prevStateRef.current = cloneState(rp.prevState);
                currStateRef.current = cloneState(rp.currState);
                clearFx(fxRef.current, rp.currState);
                acc = 0;
                syncReplayUiNow();
                break;
              }
            }
            if (rp.isAtEnd) {
              if (inReel && rp.tape.clutchMoments.length > 0) {
                const nextIdx = (reelIndexRef.current + 1) % rp.tape.clutchMoments.length;
                reelIndexRef.current = nextIdx;
                rp.seek(rp.tape.clutchMoments[nextIdx].startTick);
                prevStateRef.current = cloneState(rp.prevState);
                currStateRef.current = cloneState(rp.currState);
                clearFx(fxRef.current, rp.currState);
                acc = 0;
                syncReplayUiNow();
              } else {
                replayPlayingRef.current = false;
                acc = 0;
                syncReplayUiNow();
              }
            }
            const zoomTarget = activeClutch && (inReel || replaySpeedRef.current <= 0.5) ? 1.18 : 1;
            stepFx(
              fxRef.current,
              currStateRef.current,
              (dtMs / 1000) * Math.min(effSpeed, 2),
              zoomTarget,
              zoomTarget > 1 && activeClutch ? activeClutch.x : undefined
            );
            alpha = replayPlayingRef.current ? acc / FIXED_DT_MS : 1;
          } else {
            acc = 0;
            alpha = 1;
            stepFx(fxRef.current, currStateRef.current, dtMs / 1000, activeClutch ? 1.12 : 1);
          }
        }
      } else if (m === 'gameover' || m === 'victory') {
        stepFx(fxRef.current, currStateRef.current, dtMs / 1000, 1);
        acc = 0;
        alpha = 1;
      } else {
        acc = 0;
        alpha = 1;
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
          renderPlatformer(ctx, prevStateRef.current, currStateRef.current, fxRef.current, {
            mode: modeRef.current,
            alpha: Math.max(0, Math.min(1, alpha)),
            liveHash: liveHashRef.current,
            showVectors: showVectorsRef.current,
            replayStatus: replayRef.current?.status,
            replayLabel: replayRef.current?.tape.label,
            activeClutch,
            reelActive: reelActiveRef.current,
            reelIndex: reelIndexRef.current,
            reelTotal: replayRef.current?.tape.clutchMoments.length ?? 0,
            isAutopilot: modeRef.current === 'start',
            tapeClutches: replayRef.current?.tape.clutchMoments,
          });
        }
      }

      if (now - lastHudMs >= 45 && (m === 'playing' || m === 'replay' || m === 'start')) {
        lastHudMs = now;
        setHud(toHud(currStateRef.current, liveHashRef.current));
        if (m === 'replay' && replayRef.current) syncReplayUiNow();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [resetAttract, sampleInput, syncReplayUiNow]);

  const activeSkill = practiceReadyRef.current ? skillSwitchLatchRef.current ?? hud.skill : hud.skill;
  const qaPassed = qaResults.filter((r) => r.status === 'pass').length;
  const qaFailed = qaResults.filter((r) => r.status === 'fail').length;
  const qaAnyDone = qaPassed + qaFailed > 0;
  const activeTape =
    mode === 'replay' && replayRef.current ? replayRef.current.tape : lastTape ?? benchmarkTape;
  const bestScore = Math.max(0, ...highScores.filter((e) => (e.scenario ?? 0) === selectedLevel).map((e) => e.score));

  return (
    <div className="flex h-dvh w-screen select-none flex-col overflow-hidden bg-[#0B140F] text-[#F4F2EA]">
      {/* Top moss-obsidian instrument bar */}
      <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-emerald-400/15 bg-[#101C15] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={goToTitle}
            aria-label="SILKWEAVE home"
            className="flex shrink-0 items-center gap-2 rounded py-1 transition hover:opacity-85"
          >
            <span className="h-3.5 w-3.5 rounded-[2px] bg-[#D93848] shadow-[0_0_10px_rgba(217,56,72,0.55)]" />
            <span className={`text-sm font-bold tracking-[0.16em] text-[#F4F2EA] ${mode !== 'start' ? 'max-sm:hidden' : ''}`}>SILKWEAVE</span>
          </button>

          {mode !== 'start' && (
            <span className="hidden whitespace-nowrap border-l border-white/15 pl-2.5 font-mono-tech text-[10px] font-bold tracking-wider text-[#FFD166] md:inline">
              {getCourse(hud.scenario).number} / {getCourse(hud.scenario).name.toUpperCase()}
            </span>
          )}

          <div className="hidden items-center gap-1.5 rounded border border-white/10 bg-[#15181E] px-2 py-0.5 font-mono-tech text-[10px] text-white/60 xl:flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                mode === 'replay'
                  ? 'bg-[#E59500]'
                  : mode === 'paused'
                    ? 'bg-sky-400'
                    : 'bg-emerald-400 animate-pulse-soft'
              }`}
            />
            <span>T-{String(hud.tick).padStart(4, '0')}</span>
            <span className="text-white/25">|</span>
            <span className="text-white/80">#{hud.hashHex}</span>
          </div>
        </div>

        {/* Center live gameplay counters */}
        <div className="flex items-center gap-3 sm:gap-4">
          {mode !== 'start' ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="tabular text-lg font-bold tracking-tight text-[#F4F0E6] sm:text-xl">
                  {hud.score.toLocaleString()}
                </span>
                <div className="flex flex-col items-center">
                  <span
                    className={`rounded px-1.5 py-[1px] font-mono-tech text-[10.5px] font-bold ${
                      hud.multiplier >= 6
                        ? 'bg-[#FF4D1A] text-white'
                        : hud.multiplier >= 2
                          ? 'bg-[#E59500] text-[#1C2026]'
                          : 'bg-white/10 text-white/60'
                    }`}
                  >
                    ×{hud.multiplier}
                  </span>
                  <span className="mt-0.5 h-[2px] w-full overflow-hidden rounded-full bg-white/10">
                    <span
                      className={`block h-full ${hud.multiplier >= 6 ? 'bg-[#FF4D1A]' : 'bg-[#FFD166]'}`}
                      style={{ width: `${Math.round(hud.comboRatio * 100)}%` }}
                    />
                  </span>
                </div>
              </div>

              <div
                className="hidden items-center gap-1 rounded border border-[#E59500]/30 bg-[#E59500]/10 px-2 py-0.5 font-mono-tech text-[10.5px] font-bold text-[#FFD166] sm:flex"
                title="Deterministic clutch moments logged this run"
              >
                <span>◆</span>
                <span>{hud.clutchCount}</span>
              </div>

              <div
                className="hidden rounded border border-white/15 bg-black/30 px-2 py-0.5 font-mono-tech text-[10px] font-bold text-emerald-100 sm:block"
                title={SKILL_HINTS[activeSkill]}
                style={{ color: SKILL_COLORS[activeSkill] }}
              >
                {SKILL_NAMES[activeSkill]}
              </div>

              <div className="flex items-center gap-1" aria-label={`Masks ${hud.hp} of ${hud.maxHp}`}>
                {Array.from({ length: hud.maxHp }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-3 w-2.5 rounded-[2px] border transition-all ${
                      i < hud.hp
                        ? 'border-[#F4F2EA] bg-[#F4F2EA] shadow-[0_0_8px_rgba(244,242,234,0.45)]'
                        : 'border-white/15 bg-[#2A151B]'
                    }`}
                  />
                ))}
                <span
                  className={`ml-1.5 whitespace-nowrap rounded border px-1.5 max-sm:hidden py-[1px] font-mono-tech text-[9.5px] font-bold ${
                    hud.silk >= BIND_COST && hud.hp < hud.maxHp
                      ? 'border-emerald-300/70 bg-emerald-400/20 text-emerald-200'
                      : 'border-white/15 bg-black/30 text-white/75'
                  }`}
                  title="Spend 4 Silk with Regen to heal one life"
                >
                  SILK {hud.silk}/{hud.maxSilk}
                </span>
              </div>
            </>
          ) : (
            bestScore > 0 && (
              <div className="hidden items-center gap-1.5 font-mono-tech text-[11px] text-[#FFD166]/90 sm:flex">
                <Trophy className="h-3.5 w-3.5" />
                <span>BEST {bestScore.toLocaleString()}</span>
              </div>
            )
          )}
        </div>

        {/* Right utility buttons */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowVectors((v) => !v)}
            title="Toggle deterministic physics vectors & AABBs (V)"
            className={`hidden h-8 items-center gap-1 rounded border px-2 font-mono-tech text-[10px] font-semibold transition sm:flex ${
              showVectors
                ? 'border-teal-400/70 bg-teal-500/20 text-teal-200'
                : 'border-white/12 bg-[#16191E] text-white/65 hover:border-white/30 hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>VEC</span>
          </button>

          {mode !== 'replay' && (lastTape || mode === 'start') && (
            <button
              type="button"
              onClick={() => enterReplay(lastTape ?? benchmarkTape, { startReel: (lastTape ?? benchmarkTape).clutchMoments.length > 0 })}
              title="Watch slow-motion Clutch Moments Replay"
              className="hidden h-8 items-center gap-1 rounded border border-[#E59500]/35 bg-[#E59500]/12 px-2.5 font-mono-tech text-[10px] font-semibold text-[#FFD166] transition hover:bg-[#E59500]/24 md:flex"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>REEL</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => (qaOpen ? setQaOpen(false) : openQaLab(false))}
            className={`flex h-8 items-center gap-1 rounded border px-2.5 font-mono-tech text-[10px] font-semibold transition ${
              qaOpen
                ? 'border-[#FF4D1A] bg-[#FF4D1A]/20 text-white'
                : 'border-white/12 bg-[#16191E] text-white/80 hover:border-white/30 hover:text-white'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5 text-[#FF4D1A]" />
            <span>QA</span>
            {qaAnyDone && (
              <span
                className={`rounded px-1 text-[9px] font-bold ${
                  qaFailed > 0 ? 'bg-red-500/25 text-red-300' : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {qaPassed}/{QA_SPECS.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="flex h-8 w-8 items-center justify-center rounded border border-white/12 bg-[#16191E] text-white/75 transition hover:border-white/30 hover:text-white"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          {(mode === 'playing' || mode === 'paused') && (
            <button
              type="button"
              onClick={togglePause}
              aria-label={mode === 'paused' ? 'Resume' : 'Pause'}
              className="flex h-8 w-8 items-center justify-center rounded border border-white/12 bg-[#16191E] text-white/85 transition hover:border-white/30 hover:text-white"
            >
              {mode === 'paused' ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </header>

      {/* Main side-scrolling viewport stage */}
      <main className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-2 sm:p-3">
        <div ref={stageRef} className="relative flex min-h-0 w-full flex-1 items-center justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                setHasTouchCap(true);
              } else if (e.button === 0 && modeRef.current === 'playing') {
                soundEngine.unlock();
                e.currentTarget.setPointerCapture(e.pointerId);
                slashLatchRef.current = true;
                touchRef.current.slash = true;
              }
            }}
            onLostPointerCapture={(e) => {
              if (e.pointerType !== 'touch') touchRef.current.slash = false;
            }}
            className="block touch-none rounded-lg shadow-[0_24px_64px_rgba(0,0,0,0.68)]"
          />

          {mode === 'playing' && practiceReadyRef.current && (
            <div className="pointer-events-none absolute top-[18%] rounded-lg border bg-black/90 px-4 py-2 text-center font-mono-tech text-xs font-bold"
              style={{ color: SKILL_COLORS[activeSkill] }}>
              {hasTouchCap ? 'HOLD' : 'HOLD J'} · {SKILL_NAMES[activeSkill]} TO START
            </div>
          )}

          {/* Tactile touch controls on mobile / coarse-pointer devices */}
          {hasTouchCap && mode === 'playing' && (
            <>
              <div className="touch-pad fixed bottom-5 left-4 z-20 flex items-center gap-2.5 max-sm:left-2 max-sm:gap-1 max-sm:[&>button]:size-[15vw]">
                <button
                  type="button"
                  aria-label="Move Left"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    touchRef.current.left = true;
                    keysRef.current.lastH = -1;
                  }}
                  onPointerUp={() => {
                    touchRef.current.left = false;
                  }}
                  onPointerCancel={() => {
                    touchRef.current.left = false;
                  }}
                  onPointerLeave={() => {
                    touchRef.current.left = false;
                  }}
                  className="flex h-16 w-16 touch-none items-center justify-center rounded-2xl border border-white/25 bg-[#1C2026]/80 text-[#F4F0E6] shadow-xl active:scale-95 active:bg-[#F4F0E6] active:text-[#1C2026]"
                >
                  <ArrowLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  aria-label="Move Right"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    touchRef.current.right = true;
                    keysRef.current.lastH = 1;
                  }}
                  onPointerUp={() => {
                    touchRef.current.right = false;
                  }}
                  onPointerCancel={() => {
                    touchRef.current.right = false;
                  }}
                  onPointerLeave={() => {
                    touchRef.current.right = false;
                  }}
                  className="flex h-16 w-16 touch-none items-center justify-center rounded-2xl border border-white/25 bg-[#1C2026]/80 text-[#F4F0E6] shadow-xl active:scale-95 active:bg-[#F4F0E6] active:text-[#1C2026]"
                >
                  <ArrowRight className="h-6 w-6" />
                </button>
              </div>

              <div className="touch-pad fixed bottom-5 right-4 z-20 flex items-end gap-2 max-sm:right-2 max-sm:gap-1 max-sm:[&>button]:size-[15vw]">
                <button
                  type="button"
                  aria-label={activeSkill === Skill.Swing ? 'Hold to swing' : 'Use ' + SKILL_NAMES[activeSkill]}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    slashLatchRef.current = true;
                    touchRef.current.slash = true;
                  }}
                  onPointerUp={() => {
                    touchRef.current.slash = false;
                  }}
                  onPointerCancel={() => {
                    touchRef.current.slash = false;
                  }}
                  onLostPointerCapture={() => { touchRef.current.slash = false; }}
                  className="flex h-15 w-15 touch-none flex-col items-center justify-center rounded-full border-2 bg-[#101C15]/95 text-[9.5px] font-bold shadow-xl active:scale-90"
                  style={{ color: SKILL_COLORS[activeSkill], borderColor: SKILL_COLORS[activeSkill] }}
                >
                  <SkillIcon skill={activeSkill} />
                  <span>{SKILL_NAMES[activeSkill]}</span>
                </button>
                <button
                  type="button"
                  aria-label="Dash"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    dashLatchRef.current = true;
                    touchRef.current.dash = true;
                  }}
                  onPointerUp={() => {
                    touchRef.current.dash = false;
                  }}
                  onPointerCancel={() => {
                    touchRef.current.dash = false;
                  }}
                  className={`flex h-15 w-15 touch-none flex-col items-center justify-center rounded-full border-2 text-[9.5px] font-bold shadow-xl active:scale-90 ${
                    hud.dashReady
                      ? 'border-[#F4F2EA] bg-[#D93848]/90 text-white'
                      : 'border-white/20 bg-[#0D1711]/75 text-white/45'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                  <span>DASH</span>
                </button>
                <button
                  type="button"
                  aria-label="Jump"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    jumpLatchRef.current = true;
                    touchRef.current.jump = true;
                  }}
                  onPointerUp={() => {
                    touchRef.current.jump = false;
                  }}
                  onPointerCancel={() => {
                    touchRef.current.jump = false;
                  }}
                  className="flex h-18 w-18 touch-none flex-col items-center justify-center rounded-full border-2 border-emerald-300 bg-[#15803D]/90 text-[10px] font-bold text-white shadow-xl active:scale-90"
                >
                  <ArrowUp className="h-5 w-5" />
                  <span>JUMP</span>
                </button>
              </div>
            </>
          )}

          {/* START OVERLAY hovering over live autopilot 2D platformer */}
          {mode === 'start' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
              <div className="start-panel animate-modal-pop thin-scroll pointer-events-auto max-h-[calc(100dvh-68px)] w-full max-w-[520px] overflow-y-auto rounded-2xl border border-emerald-400/20 bg-[#0D1A12]/90 px-5 py-4 text-center shadow-[0_28px_72px_rgba(4,12,7,0.72)] backdrop-blur-md sm:px-6 sm:py-5">
                <div className="mb-1.5 inline-flex [@media(max-height:500px)]:hidden items-center gap-1.5 rounded-full border border-emerald-300/20 bg-black/30 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold tracking-wider text-emerald-200/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#D93848]" />
                  <span>NEEDLE + SILK</span>
                </div>

                <h1 className="font-display text-4xl font-bold tracking-[0.16em] text-[#F4F2EA] sm:text-[42px] [@media(max-height:500px)]:text-xl">
                  SILKWEAVE
                </h1>

                <p className="menu-subtitle mt-1 text-xs font-medium text-emerald-100/80">
                  {hasTouchCap ? 'Tap a skill to use it. Hold Swing to stay on the thread.'
                    : 'Choose with 1–4. Hold J and switch skills to chain attacks.'}
                </p>
                <SkillBar selected={startingSkill} onSelect={setStartingSkill} />
                <p className="mt-2 text-[11px] font-medium" style={{ color: SKILL_COLORS[startingSkill] }}>
                  {SKILL_HINTS[startingSkill]}
                </p>

                <div className="mt-4 text-left [@media(max-height:500px)]:mt-1">
                  <div className="mb-1.5 flex items-center justify-between font-mono-tech text-[9px] font-semibold tracking-[0.16em] text-emerald-200/55">
                    <span>SELECT COURSE</span>
                    <span style={{ color: getCourse(selectedLevel).accent }}>{getCourse(selectedLevel).difficulty} · {getCourse(selectedLevel).plates} MASKS</span>
                  </div>
                  <div className="course-selector grid grid-cols-4 gap-1 rounded-lg border border-white/12 bg-[#14171C] p-1" role="group" aria-label="Select course difficulty">
                    {COURSES.map((course) => (
                      <button
                        key={course.id}
                        type="button"
                        aria-pressed={selectedLevel === course.id}
                        onClick={() => {
                          soundEngine.playClick();
                          setSelectedLevel(course.id);
                          resetAttract(course.id === 12 ? randomLoomSeed(selectedSeed) : selectedSeed, course.id);
                        }}
                        className={`flex min-w-0 flex-col items-center rounded px-1 py-1.5 transition active:scale-95 ${selectedLevel === course.id ? 'bg-[#30343B] text-white shadow-sm' : 'text-white/55 hover:bg-white/7 hover:text-white'}`}
                        style={selectedLevel === course.id ? { boxShadow: `inset 0 -2px ${course.accent}` } : undefined}
                      >
                        <span className="font-mono-tech text-[9px] font-bold tracking-wider" style={selectedLevel === course.id ? { color: course.accent } : undefined}>LV {course.number}</span>
                        <span className="course-name mt-0.5 text-center text-[9.5px] font-bold sm:text-[10.5px]">{course.name}</span>
                      </button>
                    ))}
                  </div>
                  <p className="course-description mt-2 min-h-4 text-center font-mono-tech text-[10px] text-white/55">{getCourse(selectedLevel).description}</p>
                </div>

                <div className="mt-3 flex gap-2 [@media(max-height:500px)]:mt-1">
                  <button
                    type="button"
                    onClick={() => startNewRun(selectedSeed)}
                    className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#FF4D1A] text-sm font-bold tracking-[0.14em] text-white shadow-[0_10px_26px_rgba(255,77,26,0.42)] transition hover:bg-[#FF6032] active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>PLAY LEVEL {getCourse(selectedLevel).number}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => enterReplay(buildSkillDemo(), { speed: 0.5 })}
                    title="Watch a 16-hit combo at half speed. Take over to try it yourself."
                    className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-[#E59500]/50 bg-[#E59500]/16 px-3 font-mono-tech text-[11px] font-bold text-[#FFD166] transition hover:bg-[#E59500]/28 active:scale-[0.98]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>WATCH SSS</span>
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      const next = makeFreshSeed(selectedSeed);
                      setSelectedSeed(next);
                      resetAttract(next);
                    }}
                    disabled={selectedLevel === 12}
                    title={selectedLevel === 12 ? 'A fresh seed is rolled on every run' : 'Roll deterministic level seed'}
                    className="flex h-9 items-center justify-center gap-1 rounded-lg border border-white/14 bg-white/5 px-2 font-mono-tech text-[10px] font-semibold text-[#F4F0E6] transition hover:bg-white/10 active:scale-95"
                  >
                    <Dices className="h-3.5 w-3.5 text-[#FFD166]" />
                    <span>{selectedLevel === 12 ? 'RANDOM' : selectedSeed}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setScoresOpen(true);
                    }}
                    className="flex h-9 items-center justify-center gap-1 rounded-lg border border-white/14 bg-white/5 px-2 font-mono-tech text-[10px] font-semibold text-[#F4F0E6] transition hover:border-[#FFD166]/50 hover:text-[#FFD166] active:scale-95"
                  >
                    <Trophy className="h-3.5 w-3.5 text-[#FFD166]" />
                    <span>SCORES</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openQaLab(false)}
                    className="flex h-9 items-center justify-center gap-1 rounded-lg border border-white/14 bg-white/5 px-2 font-mono-tech text-[10px] font-semibold text-[#F4F0E6] transition hover:border-emerald-400/50 hover:text-emerald-300 active:scale-95"
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-emerald-400" />
                    <span>QA LAB</span>
                  </button>
                </div>

                <div className="keyboard-guide mt-3.5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 border-t border-emerald-300/15 pt-2.5 font-mono-tech text-[9.5px] text-emerald-100/55">
                  <span>A/D MOVE</span>
                  <span>·</span>
                  <span>SPACE JUMP</span>
                  <span>·</span>
                  <span>J / CLICK SKILL</span>
                  <span>·</span>
                  <span>Q/E SWITCH</span>
                  <span>·</span>
                  <span>S+J POGO · K DASH</span>
                  <span>·</span>
                  <span>H REGEN</span>
                </div>
              </div>
            </div>
          )}

          {/* PAUSE OVERLAY */}
          {mode === 'paused' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#14171C]/45 p-4 backdrop-blur-[2px]">
              <div className="animate-modal-pop w-full max-w-[320px] rounded-2xl border border-white/15 bg-[#1D2128]/95 p-5 text-center shadow-2xl">
                <h2 className="text-xl font-bold tracking-[0.18em] text-[#F7F3EA]">PAUSED</h2>
                <p className="mt-1 font-mono-tech text-[10px] text-white/50">
                  {hud.scenario === 12 && `SEED ${hud.seed} · ROOM ${hud.sector} · `}FROZEN @ T-{String(hud.tick).padStart(4, '0')} · ◆{hud.clutchCount} CLUTCH · #{hud.hashHex}
                </p>

                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={togglePause}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#FF4D1A] text-xs font-bold tracking-[0.14em] text-white transition hover:bg-[#FF6032]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>RESUME</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => startNewRun(selectedSeed)}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 text-xs font-semibold text-[#F4F0E6] transition hover:bg-white/12"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{selectedLevel === 12 ? 'NEW RUN [R]' : 'RETRY [R]'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={hud.tick === 0}
                      onClick={handleScrubPausedRun}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E59500]/40 bg-[#E59500]/12 text-xs font-semibold text-[#FFD166] transition hover:bg-[#E59500]/22 disabled:opacity-40"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>SCRUB RUN</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openQaLab(false)}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/4 text-xs font-semibold text-white/80 transition hover:bg-white/10"
                    >
                      <FlaskConical className="h-3.5 w-3.5 text-emerald-400" />
                      <span>QA LAB</span>
                    </button>

                    <button
                      type="button"
                      onClick={goToTitle}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/4 text-xs font-semibold text-white/80 transition hover:bg-white/10"
                    >
                      <Home className="h-3.5 w-3.5" />
                      <span>TITLE</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VICTORY / GAME OVER OVERLAY with instant Clutch Moments Reel */}
          {(mode === 'gameover' || mode === 'victory') && endInfo && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#14171C]/50 p-3 backdrop-blur-[2px]">
              <div className="animate-modal-pop w-full max-w-[432px] rounded-2xl border border-white/15 bg-[#1D2128]/96 p-5 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-mono-tech text-[10px] font-bold tracking-[0.18em] ${
                      endInfo.victory ? 'text-emerald-400' : 'text-[#F87171]'
                    }`}
                  >
                    {getCourse(endInfo.scenario).name.toUpperCase()} · {endInfo.victory ? 'COURSE CLEARED' : 'RUN COMPLETE'}
                  </span>
                  {endInfo.isNewBest && (
                    <span className="rounded bg-[#E59500] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#1C2026]">
                      NEW BEST
                    </span>
                  )}
                </div>

                <div className="mt-1 flex items-baseline justify-between">
                  <div className="tabular text-4xl font-bold tracking-tight text-[#F7F3EA]">
                    {endInfo.score.toLocaleString()}
                  </div>
                  <div className="font-mono-tech text-[11px] text-white/50">
                    {(endInfo.ticks / 60).toFixed(2)}s · {endInfo.ticks}T
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-4 gap-1.5 rounded-lg border border-white/10 bg-[#14171C] p-2 text-center">
                  <div>
                    <div className="font-mono-tech text-[9px] text-white/40">CLUTCH</div>
                    <div className="font-mono-tech text-xs font-bold text-[#FFD166]">
                      ◆{endInfo.clutchMoments.length}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono-tech text-[9px] text-white/40">PEAK</div>
                    <div className="font-mono-tech text-xs font-bold text-[#FF764D]">
                      ×{endInfo.maxCombo}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono-tech text-[9px] text-white/40">SHARDS</div>
                    <div className="font-mono-tech text-xs font-bold text-[#F4F0E6]">
                      {endInfo.shardsTaken}/{endInfo.totalShards}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono-tech text-[9px] text-white/40">{endInfo.scenario === 12 ? 'ROOM' : 'SECTOR'}</div>
                    <div className="font-mono-tech text-xs font-bold text-teal-300">
                      {endInfo.scenario === 12 ? endInfo.sector : `0${endInfo.sector}/04`}
                    </div>
                  </div>
                </div>

                {/* Clickable Clutch Moment clips from this exact run */}
                {endInfo.clutchMoments.length > 0 && lastTape && (
                  <div className="mt-2.5">
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[9px] tracking-wider text-[#FFD166]/80">
                      <span>CLUTCH MOMENTS ({endInfo.clutchMoments.length})</span>
                      <span>TAP CLIP FOR SLO-MO</span>
                    </div>
                    <div className="thin-scroll flex gap-1.5 overflow-x-auto pb-1">
                      {endInfo.clutchMoments.map((cl, idx) => (
                        <button
                          key={cl.id}
                          type="button"
                          onClick={() =>
                            enterReplay(lastTape, {
                              returnTo: mode,
                              clutchIndex: idx,
                              closeQa: true,
                            })
                          }
                          className="flex shrink-0 items-center gap-1 rounded border border-[#E59500]/40 bg-[#E59500]/12 px-2 py-1 font-mono-tech text-[9.5px] font-semibold text-[#FFD166] transition hover:bg-[#E59500]/26"
                        >
                          <span className={cl.intensity >= 3 ? 'text-[#FF4D1A]' : 'text-[#FFD166]'}>◆</span>
                          <span>{cl.label}</span>
                          <span className="text-white/50">{cl.metric}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* CRC & tape token receipt */}
                <div className="mt-2 flex items-center justify-between rounded border border-white/8 bg-black/25 px-2.5 py-1 font-mono-tech text-[10px] text-white/58">
                  <span>
                    SEED {endInfo.seed} · CRC <span className="text-emerald-300">#{endInfo.hashHex}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyTapeToken(lastTape)}
                    className="flex items-center gap-1 text-[#FFD166] hover:text-white"
                  >
                    {copiedToken ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedToken ? 'COPIED' : 'TAPE'}</span>
                  </button>
                </div>

                <div className={`mt-3 grid gap-2 ${endInfo.scenario === 12 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  <button
                    type="button"
                    onClick={() => startNewRun(endInfo.seed)}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#FF4D1A] text-xs font-bold tracking-wider text-white shadow-[0_8px_20px_rgba(255,77,26,0.38)] transition hover:bg-[#FF6032]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{selectedLevel === 12 ? 'NEW RUN [R]' : 'RETRY [R]'}</span>
                  </button>
                  {endInfo.scenario !== 12 && <button
                    type="button"
                    onClick={() => {
                      const index = COURSES.findIndex((c) => c.id === endInfo.scenario);
                      const next = endInfo.victory && index >= 0 && index < COURSES.length - 1
                        ? COURSES[index + 1].id
                        : endInfo.scenario;
                      startNewRun(makeFreshSeed(endInfo.seed), isCourseId(next) ? next : 0);
                    }}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#F4F0E6] text-xs font-bold tracking-wider text-[#1C2026] transition hover:bg-white"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>{endInfo.victory ? 'NEXT LEVEL' : 'NEW SEED'}</span>
                  </button>}
                </div>

                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={!lastTape}
                    onClick={() =>
                      lastTape &&
                      enterReplay(lastTape, {
                        returnTo: mode,
                        startReel: lastTape.clutchMoments.length > 0,
                      })
                    }
                    className="flex h-8 items-center justify-center gap-1 rounded-lg border border-[#E59500]/45 bg-[#E59500]/14 font-mono-tech text-[10px] font-semibold text-[#FFD166] transition hover:bg-[#E59500]/26 disabled:opacity-40"
                  >
                    {endInfo.clutchMoments.length > 0 ? (
                      <>
                        <Sparkles className="h-3 w-3" />
                        <span>CLUTCH REEL</span>
                      </>
                    ) : (
                      <>
                        <Film className="h-3 w-3" />
                        <span>REPLAY</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openQaLab(true)}
                    className="flex h-8 items-center justify-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 font-mono-tech text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/22"
                  >
                    <ShieldCheck className="h-3 w-3" />
                    <span>VERIFY QA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScoresOpen(true)}
                    className="flex h-8 items-center justify-center gap-1 rounded-lg border border-white/14 bg-white/5 font-mono-tech text-[10px] font-semibold text-white/80 transition hover:bg-white/12"
                  >
                    <Trophy className="h-3 w-3 text-[#FFD166]" />
                    <span>SCORES</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {mode === 'playing' && (
          <SkillBar
            selected={activeSkill}
            onSelect={id => { skillSwitchLatchRef.current = id; }}
            onCast={(id, pointerId) => {
              soundEngine.unlock();
              skillSwitchLatchRef.current = id;
              skillPointerRef.current = pointerId;
              slashLatchRef.current = true;
            }}
            onRelease={pointerId => {
              if (skillPointerRef.current === pointerId) skillPointerRef.current = null;
            }}
          />
        )}

        {/* Frame-accurate Replay & Clutch Moments dock */}
        {mode === 'replay' && (
          <ReplayDock
            lesson={activeTape.source === 'lesson'}
            label={replayUi.label}
            tick={replayUi.tick}
            totalTicks={replayUi.totalTicks}
            playing={replayUi.playing}
            speed={replayUi.speed}
            inputMask={replayUi.inputMask}
            status={replayUi.status}
            canTakeOver={replayUi.canTakeOver}
            markers={replayUi.markers}
            clutchMoments={activeTape.source === 'lesson' ? [] : replayUi.clutchMoments}
            activeClutchId={replayUi.activeClutchId}
            reelActive={replayUi.reelActive}
            copied={copiedToken}
            onTogglePlay={handleReplayToggle}
            onStep={handleReplayStep}
            onSeek={handleReplaySeek}
            onSpeedChange={handleReplaySpeed}
            onJumpClutch={handleJumpClutch}
            onToggleReel={handleToggleReel}
            onTakeOver={handleTakeOver}
            onCopyToken={() => copyTapeToken(replayRef.current?.tape ?? null)}
            onExit={exitReplay}
          />
        )}
      </main>

      <QaDrawer
        open={qaOpen}
        results={qaResults}
        runningAll={qaRunningAll}
        soakReport={soakReport}
        soakRunning={soakRunning}
        exportableTape={activeTape}
        onClose={() => setQaOpen(false)}
        onRunAll={runAllQa}
        onRunOne={runOneQa}
        onRunSoak={handleRunSoak}
        onWatchTape={(tape, clutchIndex) => enterReplay(tape, {
          clutchIndex,
          closeQa: clutchIndex !== undefined || window.innerWidth < 1180,
        })}
        onWatchImported={(tape) => enterReplay(tape, { closeQa: true })}
      />

      <ScoresModal
        open={scoresOpen}
        entries={highScores}
        benchmarkTape={benchmarkTape}
        onClose={() => setScoresOpen(false)}
        onReplayEntry={handleReplayScoreEntry}
        onReplayBenchmark={(startReel) => enterReplay(benchmarkTape, { startReel })}
        onClearScores={() => {
          soundEngine.playClick();
          clearHighScores();
          setHighScores([]);
        }}
      />
    </div>
  );
}

export default App;
