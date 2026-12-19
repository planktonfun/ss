import React from 'react';
import { Bot, Play, Sparkles, Trash2, Trophy, X } from 'lucide-react';
import { formatShortHash } from '../game/fixed';
import { getCourse } from '../game/courses';
import { ReplayTape } from '../game/replay';
import { HighScoreEntry } from '../game/storage';
import { SIM_VERSION } from '../game/types';

function canReplay(token: string): boolean {
  return token.startsWith('TL6.') || token.startsWith(`TL${SIM_VERSION}.`);
}

interface ScoresModalProps {
  open: boolean;
  entries: HighScoreEntry[];
  benchmarkTape: ReplayTape;
  onClose: () => void;
  onReplayEntry: (entry: HighScoreEntry, startReel: boolean) => void;
  onReplayBenchmark: (startReel: boolean) => void;
  onClearScores: () => void;
}

export const ScoresModal: React.FC<ScoresModalProps> = ({
  open,
  entries,
  benchmarkTape,
  onClose,
  onReplayEntry,
  onReplayBenchmark,
  onClearScores,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-[540px] rounded-xl border border-white/15 bg-[#20242C]/96 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded border border-[#E59500]/45 bg-[#E59500]/15 text-[#FFD166]">
              <Trophy className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold tracking-[0.12em] text-[#F4F0E6]">
                LOCAL HIGH SCORES
              </h2>
              <p className="font-mono-tech text-[10px] text-white/45">
                ARCHIVED WITH VERIFIABLE INPUT TAPES &amp; CLUTCH REELS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close high scores"
            className="flex h-7 w-7 items-center justify-center rounded border border-white/12 text-white/65 transition hover:border-white/30 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="thin-scroll max-h-[340px] overflow-y-auto px-4 py-3">
          {entries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/12 bg-[#171A20]/70 px-4 py-6 text-center">
              <p className="text-sm font-semibold text-white/75">No local runs recorded yet</p>
              <p className="mt-1 font-mono-tech text-[11px] text-white/40">
                Finish a run to save your score, replay tape, and clutch moments.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {entries.map((entry, idx) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#181B21] px-3 py-2 transition hover:border-white/20"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`w-5 text-center font-mono-tech text-xs font-bold ${
                        idx === 0 ? 'text-[#FFD166]' : idx === 1 ? 'text-[#E5E7EB]' : idx === 2 ? 'text-[#F59E0B]' : 'text-white/35'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular text-base font-bold text-[#F4F0E6]">
                          {entry.score.toLocaleString()}
                        </span>
                        <span className="font-mono-tech text-[9px] font-bold" style={{ color: getCourse(entry.scenario ?? 0).accent }}>
                          LV {getCourse(entry.scenario ?? 0).number}
                        </span>
                        <span
                          className={`rounded px-1.5 py-[1px] font-mono-tech text-[9px] font-bold ${
                            entry.victory
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/10 text-white/55'
                          }`}
                        >
                          {entry.victory ? 'CLEAR' : entry.scenario === 12 ? `ROOM ${entry.sector}` : `S0${entry.sector}`}
                        </span>
                        <span className="font-mono-tech text-[10px] text-[#FFD166]">
                          ◆{entry.clutches} clutch
                        </span>
                      </div>
                      <div className="font-mono-tech text-[9.5px] text-white/40">
                        {getCourse(entry.scenario ?? 0).name.toUpperCase()} · SEED {entry.seed} · {(entry.ticks / 60).toFixed(1)}s · ×{entry.maxCombo} · #{entry.hashHex}
                      </div>
                    </div>
                  </div>
                  {entry.tapeToken && !canReplay(entry.tapeToken) && (
                    <span className="text-[10px] text-white/50">LEGACY SCORE</span>
                  )}
                  {canReplay(entry.tapeToken) && (
                    <div className="flex shrink-0 items-center gap-1">
                      {entry.clutches > 0 && (
                        <button
                          type="button"
                          onClick={() => onReplayEntry(entry, true)}
                          className="flex h-7 items-center gap-1 rounded border border-[#FF4D1A]/45 bg-[#FF4D1A]/15 px-2 font-mono-tech text-[9.5px] font-semibold text-[#FF9B7D] transition hover:bg-[#FF4D1A]/28"
                          title="Watch slow-mo Clutch Reel"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>REEL</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onReplayEntry(entry, false)}
                        className="flex h-7 items-center gap-1 rounded border border-[#E59500]/45 bg-[#E59500]/14 px-2 font-mono-tech text-[9.5px] font-semibold text-[#FFD166] transition hover:bg-[#E59500]/28"
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        <span>RUN</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Reference Golden Bot course run always available */}
          <div className="mt-3 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-500/25 bg-teal-950/20 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <Bot className="h-4 w-4 shrink-0 text-teal-300" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tracking-wider text-teal-200">
                      {getCourse(benchmarkTape.scenario).name.toUpperCase()} BOT
                    </span>
                    <span className="tabular font-mono-tech text-xs font-bold text-[#F4F0E6]">
                      {benchmarkTape.score.toLocaleString()}
                    </span>
                    <span className="font-mono-tech text-[10px] text-[#FFD166]">
                      ◆{benchmarkTape.clutchMoments.length}
                    </span>
                  </div>
                  <div className="font-mono-tech text-[9.5px] text-white/45">
                    SEED {benchmarkTape.seed} · {benchmarkTape.finalTick}T · #{formatShortHash(benchmarkTape.finalHash)}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {benchmarkTape.clutchMoments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onReplayBenchmark(true)}
                    className="flex h-7 items-center gap-1 rounded border border-[#FF4D1A]/45 bg-[#FF4D1A]/15 px-2 font-mono-tech text-[9.5px] font-semibold text-[#FF9B7D] transition hover:bg-[#FF4D1A]/28"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>REEL</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onReplayBenchmark(false)}
                  className="flex h-7 items-center gap-1 rounded border border-teal-400/40 bg-teal-500/15 px-2 font-mono-tech text-[9.5px] font-semibold text-teal-200 transition hover:bg-teal-500/28"
                >
                  <Play className="h-2.5 w-2.5 fill-current" />
                  <span>RUN</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-5 py-2.5">
          {entries.length > 0 ? (
            <button
              type="button"
              onClick={onClearScores}
              className="flex items-center gap-1 font-mono-tech text-[10px] text-white/40 transition hover:text-red-400"
            >
              <Trash2 className="h-3 w-3" />
              <span>CLEAR SCORES</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/15 bg-white/6 px-3 py-1 text-xs font-semibold text-[#F4F0E6] transition hover:bg-white/14"
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};
