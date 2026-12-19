import React, { useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Eye,
  FlaskConical,
  Loader2,
  Play,
  RotateCw,
  X,
  XCircle,
} from 'lucide-react';
import { QaTestResult } from '../game/qa';
import { STYLE_RANK_LABELS } from '../game/sim';
import { SoakReport } from '../game/soak';
import { ReplayTape, decodeTapeToken, encodeTapeToken } from '../game/replay';

interface QaDrawerProps {
  open: boolean;
  results: QaTestResult[];
  runningAll: boolean;
  soakReport: SoakReport | null;
  soakRunning: boolean;
  exportableTape: ReplayTape | null;
  onClose: () => void;
  onRunAll: () => void;
  onRunOne: (id: string) => void;
  onRunSoak: () => void;
  onWatchTape: (tape: ReplayTape, clutchIndex?: number) => void;
  onWatchImported: (tape: ReplayTape) => void;
}

const CATEGORY_STYLE: Record<string, string> = {
  determinism: 'text-teal-300 bg-teal-500/12 border-teal-500/30',
  physics: 'text-sky-300 bg-sky-500/12 border-sky-500/30',
  clutch: 'text-amber-300 bg-amber-500/12 border-amber-500/30',
  fault: 'text-orange-300 bg-orange-500/12 border-orange-500/30',
};

export const QaDrawer: React.FC<QaDrawerProps> = ({
  open,
  results,
  runningAll,
  soakReport,
  soakRunning,
  exportableTape,
  onClose,
  onRunAll,
  onRunOne,
  onRunSoak,
  onWatchTape,
  onWatchImported,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [tokenInput, setTokenInput] = useState('');
  const [tokenMsg, setTokenMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedExport, setCopiedExport] = useState(false);

  if (!open) return null;

  const passedCount = results.filter((r) => r.status === 'pass').length;
  const failedCount = results.filter((r) => r.status === 'fail').length;
  const doneCount = passedCount + failedCount;
  const totalTicks = results.reduce((sum, r) => sum + r.ticksRun, 0);
  const totalMs = results.reduce((sum, r) => sum + r.durationMs, 0);
  const throughput =
    totalTicks > 0 && totalMs > 0 ? Math.round((totalTicks / totalMs) * 1000) : 0;

  const handleCopyExport = async () => {
    if (!exportableTape) return;
    const token = encodeTapeToken(exportableTape);
    try {
      await navigator.clipboard.writeText(token);
      setCopiedExport(true);
      setTokenMsg({
        ok: true,
        text: `Copied ${token.length}B (${exportableTape.finalTick}T · ${exportableTape.clutchMoments.length} clutches)`,
      });
      window.setTimeout(() => setCopiedExport(false), 1800);
    } catch {
      setTokenInput(token);
      setTokenMsg({ ok: true, text: 'Token placed in input below.' });
    }
  };

  const handleLoadToken = () => {
    if (!tokenInput.trim()) return;
    try {
      const { tape, hashMatched, claimedHashHex } = decodeTapeToken(tokenInput);
      setTokenMsg({
        ok: hashMatched,
        text: hashMatched
          ? `CRC MATCH · ${tape.finalTick}T · ${tape.clutchMoments.length} clutches`
          : `Loaded (${tape.finalTick}T) · CRC differed from ${claimedHashHex}`,
      });
      onWatchImported(tape);
    } catch (err) {
      setTokenMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Invalid replay token',
      });
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-[372px] max-w-[94vw] flex-col border-l border-white/12 bg-[#1C2027]/96 shadow-2xl backdrop-blur-lg">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded border border-[#FF4D1A]/40 bg-[#FF4D1A]/15 text-[#FF4D1A]">
            <FlaskConical className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-xs font-bold tracking-[0.14em] text-[#F4F0E6]">
              QA PHYSICS &amp; REPLAY LAB
            </h2>
            <p className="font-mono-tech text-[10px] text-white/45">
              60HZ FIXED · Q24.8 AABB · FNV-1A CRC
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QA Lab"
          className="flex h-7 w-7 items-center justify-center rounded border border-white/12 text-white/65 transition hover:border-white/30 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-white/10 bg-[#16191F] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={runningAll || soakRunning}
            onClick={onRunAll}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded bg-[#FF4D1A] px-3 text-xs font-bold tracking-wider text-white transition hover:bg-[#FF6133] active:scale-[0.98] disabled:opacity-55"
          >
            {runningAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>{runningAll ? 'RUNNING SUITE...' : `RUN ALL (${results.length})`}</span>
          </button>

          <button
            type="button"
            disabled={runningAll || soakRunning}
            onClick={onRunSoak}
            title="Generate a fresh all-level soak with new random seeds"
            className="flex h-9 items-center gap-1.5 rounded border border-white/15 bg-[#232831] px-2.5 font-mono-tech text-[11px] font-semibold text-[#F4F0E6] transition hover:border-teal-400/50 hover:text-teal-200 active:scale-[0.98] disabled:opacity-55"
          >
            {soakRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-teal-400" />
            )}
            <span>{soakRunning ? 'SOAKING…' : soakReport ? 'RE-SOAK ALL' : 'SOAK ALL'}</span>
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between font-mono-tech text-[10px]">
          <span
            className={
              failedCount > 0
                ? 'font-semibold text-red-400'
                : doneCount === results.length && doneCount > 0
                  ? 'font-semibold text-emerald-400'
                  : 'text-white/50'
            }
          >
            {doneCount === 0
              ? `READY · ${results.length} ASSERTIONS`
              : `${passedCount}/${results.length} PASS${failedCount > 0 ? ` · ${failedCount} FAIL` : ''}`}
          </span>
          {throughput > 0 && (
            <span className="text-white/50">
              {totalTicks.toLocaleString()}T · {totalMs.toFixed(1)}ms ({Math.round(throughput / 1000)}k T/s)
            </span>
          )}
        </div>
      </div>

      <div className="thin-scroll flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {soakReport && (
          <div key={soakReport.runId} className="space-y-1.5 rounded-md border border-teal-500/35 bg-teal-950/30 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                {soakReport.passed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                )}
                <span className="truncate font-mono-tech text-[11px] font-bold text-teal-200">
                  ALL-LEVEL SOAK · {soakReport.passed ? 'VERIFIED' : 'FAILED'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onWatchTape(soakReport.bestTape)}
                className="flex shrink-0 items-center gap-1 rounded border border-teal-400/40 bg-teal-500/15 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-teal-200 transition hover:bg-teal-500/28"
              >
                <Eye className="h-3 w-3" />
                <span>BEST</span>
              </button>
            </div>
            <p className="font-mono-tech text-[9.5px] text-teal-200/70">
              RUN #{soakReport.runId} · SEED BASE {soakReport.seedBase} ·{' '}
              {new Date(soakReport.generatedAt).toLocaleTimeString([], {
                hour12: false,
              })}
            </p>
            <p className="font-mono-tech text-[10px] text-white/75">
              {soakReport.totalTicks.toLocaleString()}T · {soakReport.durationMs.toFixed(1)}ms ·{' '}
              <span className="text-teal-300">{soakReport.ticksPerSec.toLocaleString()} T/s</span>
            </p>
            <div className="space-y-1">
              {soakReport.levels.map((level) => (
                <div
                  key={level.courseId}
                  className="flex items-center justify-between gap-2 rounded border border-white/8 bg-black/18 px-2 py-1"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {level.passed ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3 w-3 shrink-0 text-red-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 truncate font-mono-tech text-[9.5px] font-bold text-[#F4F0E6]">
                        <span>LV{level.number} {level.name.toUpperCase()}</span>
                        <span className="text-white/38">{level.difficulty}</span>
                        <span
                          className={`rounded px-1 text-[8px] ${
                            level.passed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-red-500/20 text-red-300'
                          }`}
                        >
                          {level.courseId === 12 ? `ROOM ${level.bestTape.sector}` : level.fullClearCaptured ? 'CLEAR' : 'DNF'}
                        </span>
                      </div>
                      <div className="truncate font-mono-tech text-[8.5px] text-white/45">
                        {level.courseId === 12 ? `${level.runsCompleted} runs` : `${level.victories}/${level.runsCompleted} clears`} · rank {STYLE_RANK_LABELS[level.peakStyleRank]} ({level.peakComboHits}h) · {level.bestTape.finalTick}T · seeds {level.firstSeed}–{level.lastSeed}
                      </div>
                      <div className="flex items-center gap-2 font-mono-tech text-[9px] text-violet-200">
                        <span>{level.swings} {level.swings === 1 ? 'swing' : 'swings'}</span>
                        {level.silkHighlight && (
                          <button
                            type="button"
                            title={`Watch the best Silk combo in ${level.name}`}
                            onClick={() => {
                              const clip = level.silkHighlight;
                              if (clip) onWatchTape(clip.tape, clip.index);
                            }}
                            className="flex items-center gap-1 rounded border border-violet-300/30 bg-violet-400/10 px-1.5 py-1 font-bold hover:bg-violet-400/25"
                          >
                            <Play className="size-2.5 fill-current" />
                            SILK COMBO +{level.silkHighlight.points.toLocaleString()}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onWatchTape(level.bestTape)}
                    className="flex h-6 shrink-0 items-center gap-1 rounded border border-[#E59500]/35 bg-[#E59500]/12 px-1.5 font-mono-tech text-[9px] font-semibold text-[#FFD166] transition hover:bg-[#E59500]/24"
                    title={`Watch best ${level.name} soak tape`}
                  >
                    <Eye className="h-2.5 w-2.5" />
                    <span>WATCH</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {results.map((r) => {
          const isOpen = !!expanded[r.id];
          return (
            <div
              key={r.id}
              className={`rounded-md border transition-colors ${
                r.status === 'pass'
                  ? 'border-emerald-500/25 bg-[#232831]/90'
                  : r.status === 'fail'
                    ? 'border-red-500/45 bg-red-950/25'
                    : r.status === 'running'
                      ? 'border-amber-400/45 bg-[#262B35]'
                      : 'border-white/10 bg-[#22262E]/70'
              }`}
            >
              <div className="p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpanded((p) => ({ ...p, [r.id]: !p[r.id] }))}
                    className="flex min-w-0 flex-1 items-start gap-2 text-left"
                  >
                    <span className="mt-0.5 shrink-0">
                      {r.status === 'pass' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                      {r.status === 'fail' && <XCircle className="h-3.5 w-3.5 text-red-400" />}
                      {r.status === 'running' && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />}
                      {r.status === 'idle' && <span className="mt-0.5 block h-2.5 w-2.5 rounded-full border border-white/30" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded border px-1 py-[1px] font-mono-tech text-[9px] font-bold ${CATEGORY_STYLE[r.category]}`}
                        >
                          {r.code}
                        </span>
                        <span className="truncate text-[12px] font-semibold text-[#F4F0E6]">
                          {r.name}
                        </span>
                      </div>
                      <p className="mt-1 font-mono-tech text-[10px] leading-snug text-white/62">
                        {r.summary}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {r.tape && (
                      <button
                        type="button"
                        onClick={() => onWatchTape(r.tape!)}
                        className="flex h-6 items-center gap-1 rounded border border-[#E59500]/45 bg-[#E59500]/15 px-1.5 font-mono-tech text-[9px] font-semibold text-[#FFD166] transition hover:bg-[#E59500]/28"
                      >
                        <Eye className="h-2.5 w-2.5" />
                        <span>WATCH</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRunOne(r.id)}
                      title={`Run ${r.code}`}
                      className="flex h-6 w-6 items-center justify-center rounded border border-white/12 bg-black/20 text-white/60 transition hover:border-white/30 hover:text-white"
                    >
                      <RotateCw className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>

                {r.details.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpanded((p) => ({ ...p, [r.id]: !p[r.id] }))}
                    className="mt-1.5 flex w-full items-center justify-between border-t border-white/6 pt-1 font-mono-tech text-[9px] text-white/40 hover:text-white/70"
                  >
                    <span className="flex items-center gap-1">
                      {isOpen ? <ChevronDown className="h-2.5 w-2.5" /> : <ChevronRight className="h-2.5 w-2.5" />}
                      <span>{r.expectedHash ?? 'TRACE'}</span>
                    </span>
                    <span>{r.durationMs.toFixed(2)} ms</span>
                  </button>
                )}

                {isOpen && r.details.length > 0 && (
                  <div className="mt-1.5 space-y-0.5 rounded bg-[#14171C] px-2 py-1.5 font-mono-tech text-[10px] text-white/70">
                    {r.details.map((line, i) => (
                      <div key={i} className="leading-relaxed">
                        <span className="mr-1.5 text-emerald-400/70">›</span>
                        {line}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-white/10 bg-[#16191F] px-3.5 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono-tech text-[10px] font-semibold tracking-wider text-white/55">
            TL7 TAPE TOKEN (RLE + CRC)
          </span>
          <button
            type="button"
            disabled={!exportableTape}
            onClick={handleCopyExport}
            className="flex items-center gap-1 font-mono-tech text-[10px] font-semibold text-[#FFD166] transition hover:text-white disabled:opacity-35"
          >
            {copiedExport ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copiedExport ? 'COPIED' : 'EXPORT LAST'}</span>
          </button>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => {
              setTokenInput(e.target.value);
              setTokenMsg(null);
            }}
            placeholder="Paste TL7.<seed>.<scn>.<crc>..."
            className="h-7 min-w-0 flex-1 rounded border border-white/12 bg-[#111418] px-2 font-mono-tech text-[10px] text-[#F4F0E6] placeholder:text-white/28 focus:border-[#FF4D1A] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleLoadToken}
            disabled={!tokenInput.trim()}
            className="flex h-7 items-center gap-1 rounded border border-white/15 bg-[#262B34] px-2 font-mono-tech text-[10px] font-semibold text-[#F4F0E6] transition hover:border-[#FF4D1A]/60 hover:text-white disabled:opacity-35"
          >
            <ClipboardPaste className="h-3 w-3" />
            <span>VERIFY</span>
          </button>
        </div>
        {tokenMsg && (
          <p className={`mt-1 truncate font-mono-tech text-[10px] ${tokenMsg.ok ? 'text-emerald-400' : 'text-red-400'}`}>
            {tokenMsg.text}
          </p>
        )}
      </div>
    </div>
  );
};
