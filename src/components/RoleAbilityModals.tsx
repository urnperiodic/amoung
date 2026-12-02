import { Activity, Sparkles, X } from 'lucide-react';
import { CREW_COLORS, SCIENTIST_MAX_BATTERY_SEC } from '../shared/constants';
import type { PlayerState } from '../shared/types';
import { CrewmateAvatar } from './CrewmateAvatar';

interface VitalsModalProps {
  players: PlayerState[];
  batterySec: number;
  onClose: () => void;
}

/**
 * Authentic Among Us Scientist Portable Vitals Monitor with animated ECG heartbeats.
 */
export function VitalsModal({ players, batterySec, onClose }: VitalsModalProps) {
  const pct = Math.max(0, Math.min(100, Math.round((batterySec / SCIENTIST_MAX_BATTERY_SEC) * 100)));

  return (
    <div
      className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-gradient-to-b from-[#475569] to-[#263241] border-[4px] border-[#0F172A] rounded-2xl p-2.5 shadow-[0_28px_70px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Vitals"
          className="absolute -top-4 -left-4 z-10 w-10 h-10 rounded-full bg-slate-200 hover:bg-white border-[3px] border-slate-900 text-slate-900 flex items-center justify-center shadow-lg cursor-pointer"
        >
          <X className="w-5 h-5 stroke-[3]" />
        </button>

        <div className="bg-[#07151A] border-[3px] border-[#1E3A44] rounded-xl overflow-hidden flex flex-col max-h-[82vh]">
          {/* Monitor Header */}
          <div className="px-5 py-3 bg-[#0C2129] border-b-2 border-[#164E63] flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Activity className="w-5 h-5 text-emerald-400" />
              <h2 className="font-[family-name:var(--font-display)] text-lg font-extrabold tracking-wide text-emerald-300 uppercase">
                Portable Vitals
              </h2>
            </div>

            <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums">
              <span className="text-slate-300">BATTERY</span>
              <div className="w-24 h-3.5 rounded bg-slate-950 border border-emerald-500/60 p-0.5">
                <div
                  className={`h-full rounded-xs transition-all duration-200 ${
                    pct > 30 ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-emerald-300 font-bold w-8 text-right">{Math.ceil(batterySec)}s</span>
            </div>
          </div>

          {/* ECG Grid */}
          <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {players.map((p) => {
              const status = !p.connected ? 'DC' : p.alive ? 'OK' : 'DEAD';
              return (
                <div
                  key={p.id}
                  className={`rounded-xl px-3 py-2.5 border-2 flex items-center gap-3 ${
                    status === 'OK'
                      ? 'bg-[#0C232B] border-emerald-500/45'
                      : status === 'DEAD'
                        ? 'bg-[#260D12] border-red-500/70'
                        : 'bg-slate-900/80 border-slate-700 opacity-65'
                  }`}
                >
                  <div className="shrink-0">
                    <CrewmateAvatar colorIndex={p.colorIndex} hat={p.hat} size={38} isGhost={!p.alive} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white truncate">{p.name}</span>
                      <span
                        className={`font-mono text-[11px] font-black tracking-wider ${
                          status === 'OK'
                            ? 'text-emerald-400'
                            : status === 'DEAD'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {status}
                      </span>
                    </div>

                    {/* ECG Heartbeat Line */}
                    <svg viewBox="0 0 120 22" className="w-full h-5 mt-1 overflow-visible">
                      {status === 'OK' ? (
                        <polyline
                          fill="none"
                          stroke="#34D399"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points="0,12 22,12 29,12 34,3 40,20 46,7 51,12 76,12 83,12 88,3 94,20 100,7 105,12 120,12"
                        />
                      ) : status === 'DEAD' ? (
                        <line
                          x1="0"
                          y1="12"
                          x2="120"
                          y2="12"
                          stroke="#F87171"
                          strokeWidth="2.2"
                        />
                      ) : (
                        <line
                          x1="0"
                          y1="12"
                          x2="120"
                          y2="12"
                          stroke="#64748B"
                          strokeWidth="2"
                          strokeDasharray="5 5"
                        />
                      )}
                    </svg>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-5 py-2.5 bg-[#0C2129] border-t border-[#164E63] text-[11px] text-slate-300 flex items-center justify-between">
            <span>Complete Crewmate tasks to recharge Vitals battery (+6s each).</span>
            <span className="font-mono text-emerald-400">ESC to close</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ShapeshiftModalProps {
  players: PlayerState[];
  myId: string;
  onSelectTarget: (targetId: string) => void;
  onClose: () => void;
}

/**
 * Authentic Among Us Shapeshifter Disguise Selector.
 */
export function ShapeshiftModal({ players, myId, onSelectTarget, onClose }: ShapeshiftModalProps) {
  const candidates = players.filter((p) => p.alive && p.id !== myId);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-gradient-to-b from-[#3B1848] to-[#1A0B24] border-[4px] border-fuchsia-400/80 rounded-2xl p-2.5 shadow-[0_28px_70px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel Shapeshift"
          className="absolute -top-4 -left-4 z-10 w-10 h-10 rounded-full bg-slate-200 hover:bg-white border-[3px] border-slate-900 text-slate-900 flex items-center justify-center shadow-lg cursor-pointer"
        >
          <X className="w-5 h-5 stroke-[3]" />
        </button>

        <div className="bg-[#0F0717] border-2 border-fuchsia-300/35 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-fuchsia-400/25 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-fuchsia-400" />
              <h2 className="font-[family-name:var(--font-display)] text-lg font-extrabold tracking-wide text-white uppercase">
                Choose Disguise
              </h2>
            </div>
            <span className="text-xs font-mono text-fuchsia-300">22s duration</span>
          </div>

          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[65vh] overflow-y-auto">
            {candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectTarget(c.id);
                  onClose();
                }}
                className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-[#1C102B] hover:bg-fuchsia-950/80 border-2 border-fuchsia-300/25 hover:border-fuchsia-300 transition-all cursor-pointer active:scale-95"
              >
                <CrewmateAvatar colorIndex={c.colorIndex} hat={c.hat} size={54} />
                <span className="font-[family-name:var(--font-display)] text-sm font-extrabold text-white truncate max-w-full">
                  {c.name}
                </span>
                <span className="text-[11px] font-mono text-fuchsia-200/80">
                  {CREW_COLORS[c.colorIndex]?.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
