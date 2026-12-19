import React from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { ReplayMarker, SSS_STEPS } from '../game/replay';
import {
  ClutchMoment,
  INPUT_BIND,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_JUMP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_USE,
  INPUT_UP,
  SKILL_COLORS,
  SKILL_NAMES,
  skillFromInput,
} from '../game/types';

export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2, 4] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

interface ReplayDockProps {
  lesson: boolean;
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
  copied: boolean;
  onTogglePlay: () => void;
  onStep: (delta: number) => void;
  onSeek: (tick: number) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onJumpClutch: (index: number) => void;
  onToggleReel: () => void;
  onTakeOver: () => void;
  onCopyToken: () => void;
  onExit: () => void;
}

function InputLamps({ mask }: { mask: number }) {
  const left = (mask & INPUT_LEFT) !== 0;
  const right = (mask & INPUT_RIGHT) !== 0;
  const up = (mask & INPUT_UP) !== 0;
  const down = (mask & INPUT_DOWN) !== 0;
  const jump = (mask & INPUT_JUMP) !== 0;
  const dash = (mask & INPUT_DASH) !== 0;
  const slash = (mask & INPUT_USE) !== 0;
  const bind = (mask & INPUT_BIND) !== 0;
  const skill = skillFromInput(mask);

  const pill = (on: boolean, activeCls: string) =>
    `flex h-6 items-center justify-center rounded-[2px] border px-1.5 font-mono-tech text-[9px] font-bold transition-colors ${
      on ? activeCls : 'border-white/12 bg-black/30 text-white/28'
    }`;

  return (
    <div
      className="hidden items-center gap-0.5 rounded border border-white/10 bg-[#0D1711] px-1.5 py-0.5 lg:flex"
      title="Decoded 12-bit deterministic tick input mask"
    >
      <span className={pill(left, 'border-[#F4F2EA] bg-[#F4F2EA] text-[#0B140F]')}>◄</span>
      <span className={pill(up, 'border-[#F4F2EA] bg-[#F4F2EA] text-[#0B140F]')}>▲</span>
      <span className={pill(down, 'border-[#F4F2EA] bg-[#F4F2EA] text-[#0B140F]')}>▼</span>
      <span className={pill(right, 'border-[#F4F2EA] bg-[#F4F2EA] text-[#0B140F]')}>►</span>
      <span className={`ml-0.5 ${pill(jump, 'border-emerald-400 bg-emerald-500 text-[#07140C]')}`}>JMP</span>
      <span className={pill(dash, 'border-[#D93848] bg-[#D93848] text-white')}>DSH</span>
      <span className={pill(slash, 'border-[#F4F2EA] bg-[#F4F2EA] text-[#0B140F]')}>USE</span>
      <span className={pill(bind, 'border-teal-300 bg-teal-400 text-[#07140C]')}>HP</span>
      <span className={`ml-0.5 ${pill(skill === 0, 'border-cyan-300 bg-cyan-400 text-[#07140C]')}`}>STB</span>
      <span className={pill(skill === 1, 'border-amber-300 bg-amber-400 text-[#160B2E]')}>SLS</span>
      <span className={pill(skill === 2, 'border-violet-300 bg-violet-400 text-[#2A1604]')}>SWG</span>
      <span className={pill(skill === 3, 'border-green-300 bg-green-400 text-[#200B2E]')}>REG</span>
    </div>
  );
}

export const ReplayDock: React.FC<ReplayDockProps> = ({
  lesson,
  label,
  tick,
  totalTicks,
  playing,
  speed,
  inputMask,
  status,
  canTakeOver,
  markers,
  clutchMoments,
  activeClutchId,
  reelActive,
  copied,
  onTogglePlay,
  onStep,
  onSeek,
  onSpeedChange,
  onJumpClutch,
  onToggleReel,
  onTakeOver,
  onCopyToken,
  onExit,
}) => {
  const safeTotal = Math.max(1, totalTicks);
  const practiceStep = SSS_STEPS.findIndex((step, i) =>
    tick >= step.tick - 1 && tick < (SSS_STEPS[i + 1]?.tick ?? 126) - 1);
  const pct = Math.min(100, (tick / safeTotal) * 100);

  return (
    <div className="w-full max-w-[1040px] shrink-0 rounded-lg border border-[#E59500]/35 bg-[#20242C]/96 px-3 py-2 shadow-2xl backdrop-blur-md">
      {lesson && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1 border-b border-white/10 pb-1.5 font-mono-tech text-[10.5px]">
          {SSS_STEPS.map(({ tick: target, skill, hint }, i) => (
            <button key={target} type="button" onClick={() => onSeek(target - 1)}
              className="h-7 flex-1 whitespace-nowrap rounded border bg-black/20 px-1 font-bold hover:bg-white/10 sm:flex-none sm:px-2"
              aria-pressed={i === practiceStep}
              title={hint}
              style={{ color: SKILL_COLORS[skill], borderColor: i === practiceStep ? SKILL_COLORS[skill] : '#ffffff20' }}>
              {skill + 1} {SKILL_NAMES[skill]}{i === 3 ? ' +2' : ''}
            </button>
          ))}
          <span className="mx-auto text-emerald-50/85 sm:ml-2">
            {SSS_STEPS[practiceStep]?.hint ?? 'Choose a move, then Take Over to practice.'}
          </span>
        </div>
      )}
      {/* Clutch Moments horizontal jump-strip (when tape contains clutch highlights) */}
      {clutchMoments.length > 0 && (
        <div className="mb-1.5 flex items-center gap-1.5 border-b border-white/8 pb-1.5">
          <button
            type="button"
            onClick={onToggleReel}
            className={`flex h-6 shrink-0 items-center gap-1 rounded border px-2 font-mono-tech text-[10px] font-bold tracking-wider transition active:scale-95 ${
              reelActive
                ? 'border-[#FF4D1A] bg-[#FF4D1A] text-white shadow-[0_0_12px_rgba(255,77,26,0.45)]'
                : 'border-[#E59500]/50 bg-[#E59500]/16 text-[#FFD166] hover:bg-[#E59500]/28'
            }`}
            title="Auto-play slow-motion highlight montage of all clutch moments"
          >
            <Sparkles className="h-3 w-3" />
            <span>{reelActive ? 'REEL ON' : `REEL (${clutchMoments.length})`}</span>
          </button>

          <div className="thin-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5">
            {clutchMoments.map((c, idx) => {
              const active = c.id === activeClutchId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onJumpClutch(idx)}
                  className={`flex h-6 shrink-0 items-center gap-1 rounded border px-2 font-mono-tech text-[9.5px] font-semibold transition active:scale-95 ${
                    active
                      ? 'border-[#FFD166] bg-[#E59500]/30 text-[#FFF8E1]'
                      : 'border-white/12 bg-[#16191F] text-white/75 hover:border-[#FFD166]/55 hover:text-[#FFD166]'
                  }`}
                >
                  <span className={c.intensity >= 3 ? 'text-[#FF4D1A]' : 'text-[#FFD166]'}>◆</span>
                  <span>{c.label}</span>
                  <span className="text-white/45">{c.metric}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Timeline scrubber with event ticks & gold diamond clutch pins */}
      <div className="flex items-center gap-2.5">
        <span className="hidden max-w-[148px] truncate font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#FFD166] sm:inline">
          {label}
        </span>

        <div className="relative flex h-6 flex-1 items-center">
          <div className="pointer-events-none absolute inset-x-0 h-2.5 overflow-hidden rounded-[3px] border border-white/10 bg-[#14171C]">
            <div
              className="h-full bg-[#E59500]/42"
              style={{ width: `${pct}%` }}
            />
            {markers.map((m, idx) => {
              if (m.kind === 'clutch') return null;
              const left = `${(m.tick / safeTotal) * 100}%`;
              const cls =
                m.kind === 'hit'
                  ? 'bg-[#EF4444] w-[2px] h-full'
                  : m.kind === 'boss'
                    ? 'bg-[#A855F7] w-[2.5px] h-full'
                    : m.kind === 'checkpoint'
                      ? 'bg-[#2DD4BF] w-[2px] h-full'
                      : m.kind === 'victory'
                        ? 'bg-[#10B981] w-[3px] h-full'
                        : 'bg-white/50 w-[1px] h-1.5';
              return (
                <span
                  key={`${m.tick}-${m.kind}-${idx}`}
                  className={`absolute bottom-0 ${cls}`}
                  style={{ left }}
                />
              );
            })}
          </div>

          {/* Clickable gold diamond clutch pins anchored directly on scrubber rail */}
          {clutchMoments.map((c, idx) => (
            <button
              key={`pin-${c.id}`}
              type="button"
              onClick={() => onJumpClutch(idx)}
              title={`${c.label} (${c.metric}) @ T-${c.tick}`}
              className={`absolute top-0.5 z-20 h-2 w-2 -translate-x-1/2 rotate-45 border border-[#14171C] transition-transform hover:scale-150 ${
                c.intensity >= 3 ? 'bg-[#FF4D1A]' : 'bg-[#FFD166]'
              }`}
              style={{ left: `${(c.tick / safeTotal) * 100}%` }}
            />
          ))}

          <input
            type="range"
            aria-label="Replay tick scrubber"
            min={0}
            max={totalTicks}
            value={tick}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="tick-scrubber relative z-10 w-full"
          />
        </div>

        <span className="w-[88px] shrink-0 text-right font-mono-tech text-[11px] font-semibold text-[#F4F0E6]">
          {String(tick).padStart(4, '0')}
          <span className="text-white/35">/{String(totalTicks).padStart(4, '0')}</span>
        </span>
      </div>

      {/* Transport controls, speed chips, 12-bit input lamps, CRC verify & live Take Over */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onStep(-1)}
            title="Step back 1 tick (←)"
            className="flex h-7 items-center gap-0.5 rounded border border-white/12 bg-[#16191F] px-1.5 font-mono-tech text-[10px] font-semibold text-[#F4F0E6] transition hover:border-white/30 active:scale-95"
          >
            <SkipBack className="h-3 w-3" />
            <span>1T</span>
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex h-7 w-9 items-center justify-center rounded bg-[#E59500] text-[#1C2026] transition hover:bg-[#F5A614] active:scale-95"
            title={playing ? 'Pause replay (Space)' : 'Play replay (Space)'}
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onStep(1)}
            title="Step forward 1 tick (→)"
            className="flex h-7 items-center gap-0.5 rounded border border-white/12 bg-[#16191F] px-1.5 font-mono-tech text-[10px] font-semibold text-[#F4F0E6] transition hover:border-white/30 active:scale-95"
          >
            <span>1T</span>
            <SkipForward className="h-3 w-3" />
          </button>

          <div className="ml-1 flex items-center overflow-hidden rounded border border-white/12 bg-[#16191F]">
            {PLAYBACK_SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSpeedChange(s)}
                className={`h-7 px-1.5 font-mono-tech text-[10px] font-semibold transition ${
                  speed === s && !reelActive
                    ? 'bg-[#F4F0E6] text-[#1C2026]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>

        <InputLamps mask={inputMask} />

        <div className="flex items-center gap-1.5">
          <div
            className={`flex h-7 items-center gap-1 rounded border px-2 font-mono-tech text-[10px] font-semibold ${
              status === 'matched'
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                : 'border-red-500/50 bg-red-500/15 text-red-300'
            }`}
          >
            {status === 'matched' ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                <span className="hidden sm:inline">CRC OK</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3" />
                <span>DESYNC</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onCopyToken}
            title="Copy compressed TL7 replay token"
            className="flex h-7 items-center gap-1 rounded border border-white/12 bg-[#0D1711] px-2 font-mono-tech text-[10px] font-semibold text-white/80 transition hover:border-white/30 hover:text-white active:scale-95"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span className="hidden sm:inline">{copied ? 'COPIED' : 'TAPE'}</span>
          </button>

          {canTakeOver && (
            <button
              type="button"
              onClick={onTakeOver}
              title="Branch live gameplay right from this tick"
              className="flex h-7 items-center gap-1 rounded bg-[#FF4D1A] px-2.5 text-[10.5px] font-bold tracking-wide text-white transition hover:bg-[#FF6133] active:scale-95"
            >
              <Crosshair className="h-3 w-3" />
              <span>{activeClutchId !== null ? 'RETRY CLIP' : 'TAKE OVER'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            title="Exit replay (Esc)"
            className="flex h-7 w-7 items-center justify-center rounded border border-white/12 bg-[#16191F] text-white/70 transition hover:border-white/30 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
