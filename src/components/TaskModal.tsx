import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { soundEngine } from '../game/sound';
import type { ActiveSabotage, PlayerTask, SabotageType } from '../shared/types';

export type ActiveTaskModalTarget =
  | { kind: 'TASK'; task: PlayerTask }
  | { kind: 'SABOTAGE'; sabotageType: SabotageType; panelKey: string; label: string };

interface TaskModalProps {
  target: ActiveTaskModalTarget;
  sabotage: ActiveSabotage | null;
  onClose: () => void;
  onCompleteTask: (taskId: string) => void;
  onSetScanning: (scanning: boolean) => void;
  onFixSabotage: (payload: {
    type: SabotageType;
    switchIndex?: number;
    panelKey?: string;
    holding?: boolean;
  }) => void;
}

export function TaskModal({
  target,
  sabotage,
  onClose,
  onCompleteTask,
  onSetScanning,
  onFixSabotage,
}: TaskModalProps) {
  const [completedBanner, setCompletedBanner] = useState(false);

  const title =
    target.kind === 'TASK' ? target.task.label : target.label;
  const subtitle =
    target.kind === 'TASK' ? target.task.roomName : 'Emergency Override';

  const handleSuccess = useCallback(() => {
    setCompletedBanner(true);
    setTimeout(() => {
      if (target.kind === 'TASK') {
        onCompleteTask(target.task.id);
      }
      onClose();
    }, 520);
  }, [target, onCompleteTask, onClose]);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl"
      >
        {/* Classic Among Us floating circular Close (X) button on top-left */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close task panel"
          className="absolute -top-4 -left-4 z-20 w-11 h-11 rounded-full bg-[#1C2536] hover:bg-[#2A3750] border-[3px] border-slate-200 text-white shadow-xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
        >
          <X className="w-6 h-6 stroke-[3]" />
        </button>

        {/* Heavy Brushed-Steel Spaceship Hardware Console Housing */}
        <div className="bg-gradient-to-b from-[#495870] via-[#344156] to-[#263142] p-3 rounded-2xl border-[3px] border-[#0C111C] shadow-[0_24px_64px_rgba(0,0,0,0.85)] relative">
          {/* Corner industrial bolts */}
          <span className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-400/50" />
          <span className="pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-400/50" />
          <span className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-400/50" />
          <span className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-400/50" />

          {/* Recessed Dark Console Interior */}
          <div className="bg-[#121A29] border-2 border-[#0B101A] rounded-xl overflow-hidden shadow-inner">
            {/* Console Nameplate Strip */}
            <div className="px-5 py-3 bg-[#1A2438] border-b-2 border-[#0B101A] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-[family-name:var(--font-display)] text-lg font-extrabold tracking-tight text-white truncate">
                  {title}
                </h3>
              </div>
              <span className="text-xs font-mono font-bold text-slate-400 whitespace-nowrap shrink-0">
                {subtitle}
              </span>
            </div>

            {/* Interactive Mini-Game Area */}
            <div className="p-5 relative">
              {target.kind === 'SABOTAGE' ? (
                <SabotageFixBody
                  sabotageType={target.sabotageType}
                  panelKey={target.panelKey}
                  sabotage={sabotage}
                  onFix={onFixSabotage}
                  onClose={onClose}
                />
              ) : (
                <TaskMiniGameBody
                  task={target.task}
                  onComplete={handleSuccess}
                  onSetScanning={onSetScanning}
                />
              )}

              {/* Classic Among Us "Task Completed!" Banner */}
              {completedBanner && (
                <div className="absolute inset-0 z-30 bg-black/55 flex items-center justify-center animate-[fadeIn_120ms_ease-out]">
                  <div className="px-8 py-4 rounded-xl bg-[#0B1914]/95 border-[3px] border-emerald-400 shadow-2xl text-center">
                    <div className="font-[family-name:var(--font-display)] text-2xl font-extrabold text-emerald-300 tracking-wide">
                      Task Completed!
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4 AUTHENTIC SABOTAGE FIX HARDWARE PANELS
// ============================================================================
function SabotageFixBody({
  sabotageType,
  panelKey,
  sabotage,
  onFix,
  onClose,
}: {
  sabotageType: SabotageType;
  panelKey: string;
  sabotage: ActiveSabotage | null;
  onFix: TaskModalProps['onFixSabotage'];
  onClose: () => void;
}) {
  const [o2Code] = useState(() => String(Math.floor(10000 + Math.random() * 89999)));
  const [o2Input, setO2Input] = useState('');
  const [commsTarget] = useState(() => Math.floor(20 + Math.random() * 60));
  const [commsVal, setCommsVal] = useState(50);
  const [holdingReactor, setHoldingReactor] = useState(false);
  const holdingRef = useRef(false);
  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  useEffect(() => {
    if (!sabotage || sabotage.type !== sabotageType) {
      onClose();
    }
  }, [sabotage, sabotageType, onClose]);

  // Only release Reactor hold on actual component unmount — never on tick re-renders!
  useEffect(() => {
    return () => {
      if (holdingRef.current) {
        holdingRef.current = false;
        onFixRef.current({ type: 'REACTOR', holding: false });
      }
    };
  }, []);

  const setReactorHold = useCallback((nextHold: boolean) => {
    if (holdingRef.current === nextHold) return;
    holdingRef.current = nextHold;
    setHoldingReactor(nextHold);
    if (nextHold) soundEngine.play('click');
    onFixRef.current({ type: 'REACTOR', holding: nextHold });
  }, []);

  // Support holding Spacebar to stabilize Reactor as well as mouse/touch
  useEffect(() => {
    if (sabotageType !== 'REACTOR') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setReactorHold(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setReactorHold(false);
      }
    };
    const onBlur = () => setReactorHold(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [sabotageType, setReactorHold]);

  // 1. ELECTRICAL LIGHTS BREAKER BOX
  if (sabotageType === 'LIGHTS') {
    const switches = sabotage?.switches ?? [false, false, false, false, false];
    return (
      <div className="flex flex-col items-center gap-5">
        <p className="text-xs text-slate-300 text-center">
          Flip all 5 electrical switches <strong className="text-emerald-400">UP</strong> to restore lights.
        </p>
        <div className="w-full bg-[#1C2330] border-2 border-slate-700 rounded-xl p-5 shadow-inner flex items-center justify-around gap-3">
          {switches.map((isOn, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                soundEngine.play('click');
                onFix({ type: 'LIGHTS', switchIndex: idx });
              }}
              className="flex flex-col items-center gap-3 cursor-pointer group"
            >
              {/* Recessed switch slot */}
              <div className="w-12 h-24 rounded-lg bg-[#0A0E17] border-2 border-slate-700 p-1.5 relative shadow-inner">
                <div
                  className={`w-full h-10 rounded-md border-2 border-slate-950 shadow-md transition-transform duration-150 ${
                    isOn
                      ? 'translate-y-0 bg-gradient-to-b from-slate-200 to-slate-400'
                      : 'translate-y-10 bg-gradient-to-b from-slate-500 to-slate-700'
                  }`}
                >
                  <div className="w-6 h-1 bg-slate-800/40 mx-auto mt-4 rounded-full" />
                </div>
              </div>
              {/* Physical LED Bulb below each switch */}
              <div
                className={`w-5 h-5 rounded-full border-2 border-slate-950 transition-colors ${
                  isOn
                    ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                    : 'bg-slate-800'
                }`}
              />
              <span className={`text-[11px] font-mono font-bold ${isOn ? 'text-emerald-400' : 'text-slate-500'}`}>
                {isOn ? 'ON' : 'OFF'}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 2. REACTOR MELTDOWN BIOMETRIC HANDPRINT PAD
  if (sabotageType === 'REACTOR') {
    const prog = Math.round(sabotage?.reactorProgress ?? 0);
    const holderCount = sabotage?.reactorHolders?.length ?? 0;
    return (
      <div className="flex flex-col items-center gap-5">
        <p className="text-xs text-slate-300 text-center">
          Press and hold the handprint scanner (or hold <strong className="text-sky-300">SPACE</strong>) to stabilize the Reactor core.
        </p>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore if synthetic pointer
            }
            setReactorHold(true);
          }}
          onPointerUp={(e) => {
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // ignore
            }
            setReactorHold(false);
          }}
          onPointerCancel={() => setReactorHold(false)}
          onLostPointerCapture={() => setReactorHold(false)}
          className={`relative w-52 h-56 rounded-2xl border-4 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer overflow-hidden touch-none select-none ${
            holdingReactor
              ? 'bg-[#09293D] border-sky-400 shadow-[0_0_32px_rgba(56,189,248,0.45)] scale-[0.98]'
              : 'bg-[#2B0D14] border-red-500 hover:bg-[#3A111A]'
          }`}
        >
          {/* SVG Palm Handprint */}
          <svg viewBox="0 0 100 120" className="w-24 h-28 opacity-90 pointer-events-none">
            <g fill={holdingReactor ? '#38BDF8' : '#F87171'}>
              <rect x="20" y="28" width="10" height="36" rx="5" />
              <rect x="34" y="16" width="11" height="46" rx="5.5" />
              <rect x="49" y="14" width="11" height="48" rx="5.5" />
              <rect x="64" y="22" width="10" height="42" rx="5" />
              <rect x="10" y="54" width="11" height="28" rx="5.5" transform="rotate(-28 15 68)" />
              <rect x="22" y="56" width="52" height="44" rx="18" />
            </g>
          </svg>
          {holdingReactor && (
            <div className="pointer-events-none absolute inset-x-0 h-1.5 bg-sky-300 shadow-[0_0_16px_#38BDF8] animate-bounce top-1/2" />
          )}
          <span className="font-mono text-sm font-bold text-white tracking-wide pointer-events-none">
            {holdingReactor ? `STABILIZING · ${prog}%` : 'HOLD HAND HERE'}
          </span>
        </button>

        <div className="w-full space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
            <span>{holderCount > 0 ? `Scanners active: ${holderCount}/2` : 'Waiting for handprint...'}</span>
            <span className="font-bold text-sky-300">{prog}%</span>
          </div>
          <div className="w-full h-4 bg-[#070B14] rounded-md overflow-hidden border-2 border-slate-700 p-0.5">
            <div
              className="h-full rounded-xs bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-100"
              style={{ width: `${prog}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  // 3. O2 DEPLETED KEYPAD + STICKY NOTE
  if (sabotageType === 'O2') {
    const pushDigit = (d: string) => {
      if (o2Input.length >= 5) return;
      soundEngine.play('click');
      setO2Input((prev) => prev + d);
    };
    const submitO2 = () => {
      if (o2Input === o2Code) {
        soundEngine.play('card_ok');
        onFix({ type: 'O2', panelKey });
        onClose();
      } else {
        soundEngine.play('card_bad');
        setO2Input('');
      }
    };
    return (
      <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
        {/* Authentic Yellow Sticky Note pinned at an angle */}
        <div className="w-40 bg-[#FEF08A] text-slate-900 p-4 rounded-xs shadow-xl border border-amber-400 -rotate-3 flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900/80">
            Today&apos;s Code
          </span>
          <span className="font-mono text-2xl font-black tracking-widest text-slate-900">
            {o2Code}
          </span>
          <span className="text-[10px] text-amber-900/70 mt-1">
            Enter on keypad &amp; press OK
          </span>
        </div>

        {/* Rugged Keypad Unit */}
        <div className="w-60 bg-[#253044] p-3.5 rounded-xl border-2 border-slate-700 shadow-inner flex flex-col gap-3">
          <div className="px-3 py-2.5 rounded-md bg-[#0A1F18] border-2 border-slate-900 font-mono text-2xl font-bold tracking-[0.28em] text-center text-emerald-400 min-h-[48px]">
            {o2Input.padEnd(5, '_')}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pushDigit(d)}
                className="h-11 rounded-md bg-gradient-to-b from-slate-200 to-slate-400 hover:from-white hover:to-slate-300 active:translate-y-0.5 text-slate-950 font-mono font-extrabold text-lg border-b-4 border-slate-600 cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setO2Input('')}
              className="h-11 rounded-md bg-red-600 hover:bg-red-500 active:translate-y-0.5 text-white font-bold text-xs border-b-4 border-red-900 cursor-pointer"
            >
              CLR
            </button>
            <button
              type="button"
              onClick={() => pushDigit('0')}
              className="h-11 rounded-md bg-gradient-to-b from-slate-200 to-slate-400 hover:from-white hover:to-slate-300 active:translate-y-0.5 text-slate-950 font-mono font-extrabold text-lg border-b-4 border-slate-600 cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={submitO2}
              className="h-11 rounded-md bg-emerald-500 hover:bg-emerald-400 active:translate-y-0.5 text-slate-950 font-extrabold text-xs border-b-4 border-emerald-800 cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. COMMS DUAL-WAVE OSCILLOSCOPE TUNER
  const diff = Math.abs(commsVal - commsTarget);
  const aligned = diff <= 4;
  const makeWave = (freqVal: number) => {
    const pts: string[] = [];
    const cycles = 1.4 + (freqVal / 100) * 4.2;
    for (let x = 0; x <= 320; x += 6) {
      const y = 48 + Math.sin((x / 320) * Math.PI * 2 * cycles) * 28;
      pts.push(`${x},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-xs text-slate-300 text-center">
        Match your live waveform to the target green frequency wave.
      </p>
      <div className="w-full bg-[#061410] border-2 border-slate-700 rounded-xl p-3 relative overflow-hidden">
        <svg viewBox="0 0 320 96" className="w-full h-28">
          <line x1="0" y1="48" x2="320" y2="48" stroke="rgba(52,211,153,0.18)" strokeDasharray="4 4" />
          {/* Target wave */}
          <polyline
            fill="none"
            stroke="rgba(52, 211, 153, 0.5)"
            strokeWidth="3"
            points={makeWave(commsTarget)}
          />
          {/* Player tuned wave */}
          <polyline
            fill="none"
            stroke={aligned ? '#34D399' : '#F87171'}
            strokeWidth="3.5"
            points={makeWave(commsVal)}
          />
        </svg>
        <div
          className={`absolute top-2.5 right-3 font-mono text-xs font-bold ${
            aligned ? 'text-emerald-400' : 'text-red-400'
          }`}
        >
          {aligned ? 'FREQUENCY LOCKED' : 'SIGNAL MISMATCH'}
        </div>
      </div>
      <div className="w-full px-2">
        <input
          type="range"
          min={0}
          max={100}
          value={commsVal}
          onChange={(e) => setCommsVal(Number(e.target.value))}
          className="w-full h-3 accent-emerald-400 cursor-pointer"
        />
      </div>
      <button
        type="button"
        disabled={!aligned}
        onClick={() => {
          soundEngine.play('task_complete');
          onFix({ type: 'COMMS' });
          onClose();
        }}
        className="px-7 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 text-slate-950 font-bold text-sm cursor-pointer"
      >
        Restore Comms
      </button>
    </div>
  );
}

// ============================================================================
// 12 AUTHENTIC HAND-CRAFTED AMONG US TASK MINI-GAMES
// ============================================================================
function TaskMiniGameBody({
  task,
  onComplete,
  onSetScanning,
}: {
  task: PlayerTask;
  onComplete: () => void;
  onSetScanning: (s: boolean) => void;
}) {
  switch (task.type) {
    case 'FIX_WIRING':
      return <FixWiringGame onComplete={onComplete} />;
    case 'SWIPE_CARD':
      return <SwipeCardGame onComplete={onComplete} />;
    case 'UNLOCK_MANIFOLDS':
      return <UnlockManifoldsGame onComplete={onComplete} />;
    case 'START_REACTOR':
      return <StartReactorGame onComplete={onComplete} />;
    case 'CLEAR_ASTEROIDS':
      return <ClearAsteroidsGame onComplete={onComplete} />;
    case 'PRIME_SHIELDS':
      return <PrimeShieldsGame onComplete={onComplete} />;
    case 'SUBMIT_SCAN':
      return <SubmitScanGame onComplete={onComplete} onSetScanning={onSetScanning} />;
    case 'STABILIZE_STEERING':
      return <StabilizeSteeringGame onComplete={onComplete} />;
    case 'EMPTY_GARBAGE':
      return <EmptyGarbageGame onComplete={onComplete} />;
    case 'FUEL_ENGINES':
      return <FuelEnginesGame onComplete={onComplete} />;
    case 'CALIBRATE_DISTRIBUTOR':
      return <CalibrateDistributorGame onComplete={onComplete} />;
    case 'DOWNLOAD_DATA':
    default:
      return <DownloadDataGame onComplete={onComplete} />;
  }
}

// 1. FIX WIRING — Real Pointer Drag-and-Drop + Click-to-Connect + Colorblind Symbols!
function FixWiringGame({ onComplete }: { onComplete: () => void }) {
  const wires = [
    { hex: '#EF4444', dark: '#991B1B', symbol: '★', name: 'Red' },
    { hex: '#3B82F6', dark: '#1D4ED8', symbol: '▲', name: 'Blue' },
    { hex: '#FACC15', dark: '#A16207', symbol: '●', name: 'Yellow' },
    { hex: '#EC4899', dark: '#9D174D', symbol: '■', name: 'Pink' },
  ];
  const rightOrder = useMemo(() => [0, 1, 2, 3].sort(() => Math.random() - 0.5), []);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const [selectedLeft, setSelectedLeft] = useState<number | null>(null);
  const [dragging, setDragging] = useState<{ colorIdx: number; x: number; y: number } | null>(null);
  const [matched, setMatched] = useState<number[]>([]);

  const rowY = (rowIdx: number) => 42 + rowIdx * 64;

  const completeWire = (leftIdx: number, rightColorIdx: number) => {
    if (leftIdx === rightColorIdx && !matched.includes(leftIdx)) {
      soundEngine.play('card_ok');
      const next = [...matched, leftIdx];
      setMatched(next);
      setSelectedLeft(null);
      if (next.length === 4) setTimeout(onComplete, 220);
    } else {
      soundEngine.play('card_bad');
      setSelectedLeft(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    setDragging({
      colorIdx: dragging.colorIdx,
      x: Math.max(40, Math.min(rect.width - 20, e.clientX - rect.left)),
      y: Math.max(12, Math.min(rect.height - 12, e.clientY - rect.top)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px > rect.width * 0.65) {
      let bestRow = -1;
      let bestDist = 38;
      for (let r = 0; r < 4; r++) {
        const d = Math.abs(py - rowY(r));
        if (d < bestDist) {
          bestDist = d;
          bestRow = r;
        }
      }
      if (bestRow >= 0) {
        completeWire(dragging.colorIdx, rightOrder[bestRow]);
      }
    }
    setDragging(null);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate-300 text-center">
        Drag each colored wire across to its matching socket (or click left then right).
      </p>
      <div
        ref={boxRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => setDragging(null)}
        className="relative h-[278px] bg-[#18202F] rounded-xl border-2 border-[#090D16] overflow-hidden touch-none shadow-inner"
      >
        {/* Background steel electrical box texture */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-[#242F42] border-r-2 border-slate-900" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-[#242F42] border-l-2 border-slate-900" />

        {/* SVG wires (connected + live dragged cable) */}
        <svg className="pointer-events-none absolute inset-0 w-full h-full">
          {matched.map((cIdx) => {
            const y1 = rowY(cIdx);
            const y2 = rowY(rightOrder.indexOf(cIdx));
            return (
              <g key={cIdx}>
                <line x1="15%" y1={y1} x2="85%" y2={y2} stroke="#090D16" strokeWidth="18" strokeLinecap="round" />
                <line x1="15%" y1={y1} x2="85%" y2={y2} stroke={wires[cIdx].hex} strokeWidth="12" strokeLinecap="round" />
              </g>
            );
          })}
          {dragging && (
            <g>
              <line
                x1="15%"
                y1={rowY(dragging.colorIdx)}
                x2={dragging.x}
                y2={dragging.y}
                stroke="#090D16"
                strokeWidth="18"
                strokeLinecap="round"
              />
              <line
                x1="15%"
                y1={rowY(dragging.colorIdx)}
                x2={dragging.x}
                y2={dragging.y}
                stroke={wires[dragging.colorIdx].hex}
                strokeWidth="12"
                strokeLinecap="round"
              />
            </g>
          )}
        </svg>

        {/* Left Wire Plugs */}
        {wires.map((w, idx) => {
          const isDone = matched.includes(idx);
          const isSel = selectedLeft === idx || dragging?.colorIdx === idx;
          return (
            <button
              key={w.name}
              type="button"
              disabled={isDone}
              onPointerDown={(e) => {
                if (isDone) return;
                soundEngine.play('click');
                setSelectedLeft(idx);
                if (boxRef.current) {
                  const rect = boxRef.current.getBoundingClientRect();
                  setDragging({
                    colorIdx: idx,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                  });
                }
              }}
              style={{ top: rowY(idx) - 20, backgroundColor: w.hex }}
              className={`absolute left-3 w-16 h-10 rounded-r-lg border-2 flex items-center justify-between px-2.5 text-slate-950 font-black text-sm shadow-md cursor-grab active:cursor-grabbing transition-transform ${
                isSel ? 'border-white scale-105 ring-2 ring-white/50' : 'border-slate-950'
              }`}
            >
              <span>{w.symbol}</span>
              <span className="w-2.5 h-5 bg-amber-300 border border-slate-900 rounded-xs" />
            </button>
          );
        })}

        {/* Right Wire Sockets */}
        {rightOrder.map((cIdx, rowIdx) => {
          const w = wires[cIdx];
          const isDone = matched.includes(cIdx);
          return (
            <div
              key={cIdx}
              style={{ top: rowY(rowIdx) - 20 }}
              className="absolute right-3 flex items-center gap-2"
            >
              <button
                type="button"
                disabled={isDone}
                onClick={() => {
                  if (selectedLeft !== null) completeWire(selectedLeft, cIdx);
                }}
                style={{ backgroundColor: w.hex }}
                className="w-16 h-10 rounded-l-lg border-2 border-slate-950 hover:brightness-110 flex items-center justify-between px-2.5 text-slate-950 font-black text-sm shadow-md cursor-pointer"
              >
                <span className="w-2.5 h-5 bg-amber-300 border border-slate-900 rounded-xs" />
                <span>{w.symbol}</span>
              </button>
              {/* Status Indicator Lamp */}
              <span
                className={`w-3.5 h-3.5 rounded-full border border-slate-950 ${
                  isDone ? 'bg-amber-300 shadow-[0_0_8px_#FDE047]' : 'bg-slate-800'
                }`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 2. SWIPE CARD — Real Draggable Crewmate ID Card Across Authentic Admin Reader!
function SwipeCardGame({ onComplete }: { onComplete: () => void }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [pct, setPct] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [ledState, setLedState] = useState<'idle' | 'ok' | 'bad'>('idle');
  const [status, setStatus] = useState('PLEASE SWIPE CARD');
  const startTimeRef = useRef<number | null>(null);

  const finishSwipe = (finalPct: number) => {
    setDragging(false);
    if (finalPct >= 92 && startTimeRef.current !== null) {
      const elapsed = performance.now() - startTimeRef.current;
      startTimeRef.current = null;
      if (elapsed < 230) {
        soundEngine.play('card_bad');
        setLedState('bad');
        setStatus('TOO FAST. TRY AGAIN.');
        setPct(0);
      } else if (elapsed > 1550) {
        soundEngine.play('card_bad');
        setLedState('bad');
        setStatus('TOO SLOW. TRY AGAIN.');
        setPct(0);
      } else {
        soundEngine.play('card_ok');
        setLedState('ok');
        setStatus('ACCEPTED. THANK YOU.');
        setPct(100);
        setTimeout(onComplete, 260);
      }
    } else {
      startTimeRef.current = null;
      soundEngine.play('card_bad');
      setLedState('bad');
      setStatus('BAD READ. TRY AGAIN.');
      setPct(0);
    }
  };

  const updateFromClientX = (clientX: number) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const cardW = 112;
    const usable = Math.max(1, rect.width - cardW);
    const nextPct = Math.max(0, Math.min(100, ((clientX - rect.left - cardW / 2) / usable) * 100));
    if (startTimeRef.current === null && nextPct > 6) {
      startTimeRef.current = performance.now();
    }
    setPct(nextPct);
    if (nextPct >= 96) {
      finishSwipe(nextPct);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Upper metallic reader head with green LCD + Red/Green physical LEDs */}
      <div className="w-full bg-[#2E3A4D] border-2 border-[#0A0E17] rounded-xl p-4 shadow-inner">
        <div className="flex items-center justify-between gap-3 bg-[#091F18] border-2 border-slate-900 rounded-lg px-4 py-3">
          <span
            className={`font-mono text-sm font-bold tracking-wider ${
              ledState === 'bad' ? 'text-red-400' : 'text-emerald-300'
            }`}
          >
            {status}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`w-3.5 h-3.5 rounded-full border border-slate-950 ${
                ledState === 'bad' ? 'bg-red-500 shadow-[0_0_10px_#EF4444]' : 'bg-red-950'
              }`}
            />
            <span
              className={`w-3.5 h-3.5 rounded-full border border-slate-950 ${
                ledState === 'ok' ? 'bg-emerald-400 shadow-[0_0_10px_#34D399]' : 'bg-emerald-950'
              }`}
            />
          </div>
        </div>

        {/* Recessed magnetic swipe slot */}
        <div
          ref={trackRef}
          onPointerMove={(e) => {
            if (dragging) updateFromClientX(e.clientX);
          }}
          onPointerUp={() => {
            if (dragging) finishSwipe(pct);
          }}
          onPointerLeave={() => {
            if (dragging) finishSwipe(pct);
          }}
          className="relative mt-4 h-24 rounded-lg bg-[#0D131F] border-y-4 border-slate-950 flex items-center touch-none overflow-hidden"
        >
          {/* Swipe direction chevrons */}
          <div className="pointer-events-none w-full text-center font-mono text-xs text-slate-600 tracking-[0.4em]">
            &gt; &gt; &gt; SLIDE ID CARD &gt; &gt; &gt;
          </div>

          {/* Physical Draggable Crewmate ID Card */}
          <div
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              setLedState('idle');
              startTimeRef.current = null;
              updateFromClientX(e.clientX);
            }}
            style={{ left: `calc(${pct}% - ${(pct / 100) * 112}px)` }}
            className="absolute top-2 bottom-2 w-28 rounded-lg bg-gradient-to-br from-slate-100 to-slate-300 border-2 border-slate-900 shadow-xl p-2 flex flex-col justify-between cursor-grab active:cursor-grabbing"
          >
            <div className="h-2.5 w-full bg-slate-900 rounded-xs" />
            <div className="flex items-center gap-2">
              <div className="w-7 h-8 rounded-xs bg-sky-500 border border-slate-900 shrink-0" />
              <div className="flex flex-col gap-1 flex-1">
                <div className="h-1.5 bg-slate-800 rounded w-full" />
                <div className="h-1.5 bg-slate-500 rounded w-3/4" />
                <div className="h-1.5 bg-sky-700 rounded w-1/2" />
              </div>
            </div>
            <div className="text-[8px] font-mono font-black text-slate-700 tracking-wider">
              SKELD CREW ID
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// 3. UNLOCK MANIFOLDS — Authentic Reactor Brushed Blue Glass Keypad (1–10)
function UnlockManifoldsGame({ onComplete }: { onComplete: () => void }) {
  const nums = useMemo(() => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].sort(() => Math.random() - 0.5), []);
  const [nextNum, setNextNum] = useState(1);
  const [errorFlash, setErrorFlash] = useState(false);

  const clickNum = (n: number) => {
    if (n === nextNum) {
      soundEngine.play('click');
      if (n === 10) {
        setNextNum(11);
        setTimeout(onComplete, 200);
      } else {
        setNextNum(n + 1);
      }
    } else {
      soundEngine.play('card_bad');
      setErrorFlash(true);
      setTimeout(() => setErrorFlash(false), 320);
      setNextNum(1);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-xs text-slate-300 px-1">
        <span>Press manifolds in ascending order (1 to 10)</span>
        <span className="font-mono font-bold text-sky-400 tabular-nums">
          Next: {Math.min(10, nextNum)}
        </span>
      </div>
      <div
        className={`p-3.5 rounded-xl border-4 transition-colors shadow-inner ${
          errorFlash ? 'bg-red-950/70 border-red-500' : 'bg-[#2C4259] border-[#1A293A]'
        }`}
      >
        <div className="grid grid-cols-5 gap-2.5">
          {nums.map((n) => {
            const done = n < nextNum;
            return (
              <button
                key={n}
                type="button"
                onClick={() => clickNum(n)}
                className={`h-16 rounded-lg font-[family-name:var(--font-display)] text-2xl font-extrabold border-2 border-b-4 transition-all active:translate-y-0.5 cursor-pointer ${
                  done
                    ? 'bg-emerald-500 border-emerald-300 border-b-emerald-800 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.55)]'
                    : 'bg-gradient-to-b from-[#7EB2DD] to-[#578BB8] hover:from-[#92C2EA] hover:to-[#669BC7] border-[#B6D9F5] border-b-[#2B4E6E] text-[#0B1C2E]'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 4. START REACTOR — Authentic Dual-Panel Simon Says (Left Monitor + Right Keypad)
function StartReactorGame({ onComplete }: { onComplete: () => void }) {
  const sequence = useMemo(
    () => Array.from({ length: 4 }, () => Math.floor(Math.random() * 9)),
    []
  );
  const [step, setStep] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [errorFlash, setErrorFlash] = useState(false);
  const [showingIdx, setShowingIdx] = useState<number | null>(null);
  const [pressedIdx, setPressedIdx] = useState<number | null>(null);
  const [isPlayback, setIsPlayback] = useState(true);
  const [inputIdx, setInputIdx] = useState(0);

  useEffect(() => {
    setIsPlayback(true);
    setInputIdx(0);
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const startDelay = retryCount > 0 ? 600 : 420;

    for (let i = 0; i < step; i++) {
      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          setShowingIdx(sequence[i]);
          soundEngine.play('click');
        }, startDelay + i * 500)
      );
      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          setShowingIdx(null);
        }, startDelay + 280 + i * 500)
      );
    }
    timers.push(
      setTimeout(() => {
        if (!cancelled) setIsPlayback(false);
      }, startDelay + 30 + step * 500)
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [step, retryCount, sequence]);

  const pressCell = (idx: number) => {
    if (isPlayback) return;
    setPressedIdx(idx);
    setTimeout(() => setPressedIdx(null), 160);

    if (idx === sequence[inputIdx]) {
      soundEngine.play('card_ok');
      const nextIn = inputIdx + 1;
      if (nextIn === step) {
        if (step === sequence.length) {
          setTimeout(onComplete, 220);
        } else {
          setStep((s) => s + 1);
        }
      } else {
        setInputIdx(nextIn);
      }
    } else {
      soundEngine.play('card_bad');
      setErrorFlash(true);
      setTimeout(() => setErrorFlash(false), 380);
      setStep(1);
      setRetryCount((r) => r + 1);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className={`text-xs font-semibold ${errorFlash ? 'text-red-400' : 'text-slate-300'}`}>
        {errorFlash
          ? 'Wrong tile! Resetting sequence...'
          : isPlayback
            ? 'Watch the left monitor sequence...'
            : 'Repeat the sequence on the right keypad!'}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
        {/* Left CRT Monitor */}
        <div className="bg-[#1C2536] border-2 border-slate-700 rounded-xl p-3.5 flex flex-col items-center gap-3">
          <div className="flex items-center gap-2">
            {sequence.map((_, i) => (
              <span
                key={i}
                className={`w-3.5 h-3.5 rounded-full border border-slate-950 ${
                  errorFlash
                    ? 'bg-red-500 shadow-[0_0_8px_#EF4444]'
                    : i < step
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]'
                      : 'bg-slate-800'
                }`}
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#070C14] rounded-lg border-2 border-slate-900">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div
                key={idx}
                className={`w-12 h-12 rounded-md border transition-colors ${
                  errorFlash
                    ? 'bg-red-500/70 border-red-300'
                    : showingIdx === idx
                      ? 'bg-sky-400 border-white shadow-[0_0_16px_#38BDF8]'
                      : 'bg-[#0F1B2B] border-slate-800'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Right Physical Keypad */}
        <div className="bg-[#2B374B] border-2 border-slate-700 rounded-xl p-3.5 flex flex-col items-center gap-3">
          <div className="flex items-center gap-2">
            {sequence.map((_, i) => (
              <span
                key={i}
                className={`w-3.5 h-3.5 rounded-full border border-slate-950 ${
                  errorFlash
                    ? 'bg-red-500 shadow-[0_0_8px_#EF4444]'
                    : i < inputIdx
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]'
                      : 'bg-slate-800'
                }`}
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#1B2434] rounded-lg border-2 border-slate-900">
            {Array.from({ length: 9 }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                disabled={isPlayback}
                onClick={() => pressCell(idx)}
                className={`w-12 h-12 rounded-md border-2 border-b-4 transition-all active:translate-y-0.5 cursor-pointer disabled:opacity-65 ${
                  errorFlash
                    ? 'bg-red-500 border-red-300 border-b-red-800'
                    : pressedIdx === idx
                      ? 'bg-sky-400 border-white border-b-sky-700'
                      : 'bg-slate-400 hover:bg-slate-300 border-slate-200 border-b-slate-700'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// 5. CLEAR ASTEROIDS — Weapons Green CRT Targeting Radar with Moving Rocks & Dual Lasers!
function ClearAsteroidsGame({ onComplete }: { onComplete: () => void }) {
  const [destroyed, setDestroyed] = useState(0);
  const [laserTarget, setLaserTarget] = useState<{ x: number; y: number } | null>(null);
  const [rocks, setRocks] = useState<{ id: number; x: number; y: number; vx: number; vy: number; r: number }[]>(() =>
    Array.from({ length: 5 }, (_, i) => ({
      id: i,
      x: 15 + Math.random() * 70,
      y: 15 + Math.random() * 70,
      vx: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 14),
      vy: (Math.random() - 0.5) * 14,
      r: 18 + Math.random() * 8,
    }))
  );
  const nextId = useRef(20);

  // Smooth drifting asteroids
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setRocks((prev) =>
        prev.map((rk) => {
          let nx = rk.x + rk.vx * dt;
          let ny = rk.y + rk.vy * dt;
          if (nx < 6) nx = 94;
          if (nx > 94) nx = 6;
          if (ny < 8) ny = 92;
          if (ny > 92) ny = 8;
          return { ...rk, x: nx, y: ny };
        })
      );
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const shoot = (rk: { id: number; x: number; y: number }) => {
    soundEngine.play('laser');
    setLaserTarget({ x: rk.x, y: rk.y });
    setTimeout(() => setLaserTarget(null), 130);

    const nextCount = destroyed + 1;
    setDestroyed(nextCount);
    if (nextCount >= 10) {
      setTimeout(onComplete, 180);
      return;
    }
    setRocks((prev) =>
      prev.map((t) =>
        t.id === rk.id
          ? {
              id: nextId.current++,
              x: Math.random() > 0.5 ? 10 : 90,
              y: 15 + Math.random() * 70,
              vx: (Math.random() > 0.5 ? 1 : -1) * (12 + Math.random() * 15),
              vy: (Math.random() - 0.5) * 16,
              r: 18 + Math.random() * 8,
            }
          : t
      )
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-xs font-mono font-bold text-emerald-300">
        <span>WEAPONS TURRET</span>
        <span className="tabular-nums">DESTROYED: {destroyed} / 10</span>
      </div>
      <div className="relative w-full h-72 rounded-xl bg-[#04150E] border-4 border-[#1A3D2E] overflow-hidden cursor-crosshair shadow-inner">
        {/* Radar concentric circles & crosshair lines */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-56 h-56 rounded-full border border-emerald-500/20" />
          <div className="absolute w-32 h-32 rounded-full border border-emerald-500/20" />
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-emerald-500/20" />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-emerald-500/20" />

        {/* Dual Green Turret Laser Beams */}
        {laserTarget && (
          <svg className="pointer-events-none absolute inset-0 w-full h-full">
            <line x1="0%" y1="100%" x2={`${laserTarget.x}%`} y2={`${laserTarget.y}%`} stroke="#34D399" strokeWidth="4" />
            <line x1="100%" y1="100%" x2={`${laserTarget.x}%`} y2={`${laserTarget.y}%`} stroke="#34D399" strokeWidth="4" />
            <circle cx={`${laserTarget.x}%`} cy={`${laserTarget.y}%`} r="16" fill="rgba(52,211,153,0.45)" />
          </svg>
        )}

        {/* Moving SVG Jagged Asteroids */}
        {rocks.map((rk) => (
          <button
            key={rk.id}
            type="button"
            onClick={() => shoot(rk)}
            style={{ left: `${rk.x}%`, top: `${rk.y}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 flex items-center justify-center cursor-crosshair hover:scale-110 transition-transform"
          >
            <svg viewBox="0 0 60 60" className="w-12 h-12 drop-shadow-[0_0_6px_rgba(16,185,129,0.5)]">
              <polygon
                points="14,8 36,5 52,18 54,40 38,54 16,50 6,34 8,18"
                fill="#1D4D38"
                stroke="#34D399"
                strokeWidth="3"
              />
              <circle cx="24" cy="24" r="5" fill="#0E2E20" />
              <circle cx="39" cy="36" r="4" fill="#0E2E20" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

// 6. PRIME SHIELDS — Authentic 7-Hexagon Honeycomb Shield Cluster!
function PrimeShieldsGame({ onComplete }: { onComplete: () => void }) {
  const [panels, setPanels] = useState<boolean[]>(() => {
    const arr = [false, true, false, false, true, false, false];
    return arr.sort(() => Math.random() - 0.5);
  });

  // Exact 7-hex honeycomb positions (center + 6 surrounding)
  const hexCoords = [
    { x: 150, y: 120 }, // center
    { x: 150, y: 46 },  // top
    { x: 214, y: 83 },  // top-right
    { x: 214, y: 157 }, // bottom-right
    { x: 150, y: 194 }, // bottom
    { x: 86, y: 157 },  // bottom-left
    { x: 86, y: 83 },   // top-left
  ];

  const toggle = (idx: number) => {
    soundEngine.play('click');
    const next = panels.map((v, i) => (i === idx ? !v : v));
    setPanels(next);
    if (next.every(Boolean)) {
      setTimeout(onComplete, 220);
    }
  };

  const hexPoints = (cx: number, cy: number, r = 34) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2;
      return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
    }).join(' ');

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-xs text-slate-300">Tap every red hex cell to bring Shields online.</p>
      <div className="bg-[#1B2536] border-2 border-slate-700 rounded-xl p-3 flex items-center justify-center w-full">
        <svg viewBox="0 0 300 240" className="w-72 h-56">
          {hexCoords.map((pos, idx) => {
            const lit = panels[idx];
            return (
              <g
                key={idx}
                onClick={() => toggle(idx)}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <polygon
                  points={hexPoints(pos.x, pos.y, 34)}
                  fill={lit ? '#E0F2FE' : '#C81E1E'}
                  stroke="#0F172A"
                  strokeWidth="4"
                />
                <polygon
                  points={hexPoints(pos.x, pos.y, 25)}
                  fill={lit ? '#7DD3FC' : '#EF4444'}
                  opacity="0.65"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// 7. SUBMIT MEDBAY SCAN — Authentic Green Holographic Biometric Scanner!
function SubmitScanGame({
  onComplete,
  onSetScanning,
}: {
  onComplete: () => void;
  onSetScanning: (s: boolean) => void;
}) {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    onSetScanning(true);
    const id = setInterval(() => {
      setPct((p) => {
        if (p >= 100) {
          clearInterval(id);
          return 100;
        }
        return p + 4;
      });
    }, 170);
    return () => {
      clearInterval(id);
      onSetScanning(false);
    };
  }, [onSetScanning]);

  useEffect(() => {
    if (pct >= 100) {
      const t = setTimeout(onComplete, 220);
      return () => clearTimeout(t);
    }
  }, [pct, onComplete]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4 p-4 rounded-xl bg-[#051814] border-2 border-emerald-600/80 shadow-inner items-center">
        {/* Animated Hologram Crewmate Silhouette */}
        <div className="relative h-32 rounded-lg bg-[#04241D] border border-emerald-500/40 flex items-center justify-center overflow-hidden">
          <svg viewBox="0 0 60 80" className="w-16 h-24 opacity-85">
            <rect x="8" y="28" width="10" height="28" rx="4" fill="#10B981" />
            <rect x="16" y="14" width="30" height="48" rx="14" fill="#34D399" />
            <rect x="26" y="22" width="22" height="13" rx="6" fill="#A7F3D0" />
            <rect x="18" y="56" width="11" height="14" rx="4" fill="#34D399" />
            <rect x="33" y="56" width="11" height="14" rx="4" fill="#34D399" />
          </svg>
          <div
            className="absolute inset-x-0 h-1 bg-emerald-300 shadow-[0_0_12px_#34D399]"
            style={{ top: `${pct}%` }}
          />
        </div>

        {/* Biometric Readout */}
        <div className="col-span-2 font-mono text-xs text-emerald-300 space-y-1.5">
          <div className="text-emerald-200 font-bold text-sm">MEDBAY SCANNER</div>
          <div>ID: SKELD-CREW</div>
          <div>HT: 3&apos; 6&quot; · WT: 92 LB</div>
          <div>BLOOD TYPE: O- · STATUS: CLEAR</div>
          <div className="text-emerald-400 font-bold pt-1 tabular-nums">
            SCAN COMPLETE IN {Math.max(0, Math.ceil((100 - pct) / 25))}s ({pct}%)
          </div>
        </div>
      </div>

      <div className="w-full h-4 rounded-md bg-[#070B14] border-2 border-slate-700 p-0.5 overflow-hidden">
        <div className="h-full bg-emerald-400 rounded-xs transition-all duration-150" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// 8. STABILIZE STEERING — Authentic Navigation Cockpit Radar Dome
function StabilizeSteeringGame({ onComplete }: { onComplete: () => void }) {
  const [pos, setPos] = useState({ x: 24, y: 74 });
  const aligned = Math.hypot(pos.x - 50, pos.y - 50) < 8;

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-xs text-slate-300">Align the navigation crosshair onto the center bullseye.</p>
      <div
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 100;
          const y = ((e.clientY - rect.top) / rect.height) * 100;
          setPos({ x, y });
          if (Math.hypot(x - 50, y - 50) < 9) {
            soundEngine.play('card_ok');
            setPos({ x: 50, y: 50 });
            setTimeout(onComplete, 240);
          } else {
            soundEngine.play('click');
          }
        }}
        className="relative w-64 h-64 rounded-full bg-[#061224] border-[6px] border-[#3B516E] shadow-[inset_0_0_32px_rgba(14,165,233,0.28)] cursor-crosshair overflow-hidden"
      >
        {/* Radar rings */}
        <div className="pointer-events-none absolute inset-6 rounded-full border border-sky-400/25" />
        <div className="pointer-events-none absolute inset-16 rounded-full border border-sky-400/35" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-12 h-12 rounded-full border-2 border-emerald-400/80" />
        </div>
        <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px bg-sky-400/30" />
        <div className="pointer-events-none absolute top-1/2 left-0 right-0 h-px bg-sky-400/30" />

        {/* Crosshair Reticle */}
        <div
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full border-2 pointer-events-none flex items-center justify-center transition-all duration-100 ${
            aligned ? 'border-emerald-400 bg-emerald-400/25' : 'border-sky-300 bg-sky-400/15'
          }`}
        >
          <div className={`w-2 h-2 rounded-full ${aligned ? 'bg-emerald-400' : 'bg-sky-300'}`} />
        </div>
      </div>
    </div>
  );
}

// 9. EMPTY GARBAGE — Physical Red Lever + Falling Debris Window!
function EmptyGarbageGame({ onComplete }: { onComplete: () => void }) {
  const [holding, setHolding] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (!holding) return;
    const id = setInterval(() => {
      setPct((p) => {
        const next = Math.min(100, p + 3);
        if (next >= 100) {
          clearInterval(id);
          setTimeout(onComplete, 180);
        }
        return next;
      });
    }, 55);
    return () => clearInterval(id);
  }, [holding, onComplete]);

  return (
    <div className="flex items-center justify-center gap-6">
      {/* Chute Glass Window with Trash Dropping Out */}
      <div className="w-56 h-56 rounded-xl bg-[#0D1422] border-4 border-slate-600 relative overflow-hidden shadow-inner">
        <div
          className="absolute inset-x-3 bottom-2 transition-transform duration-100 flex flex-wrap gap-2 justify-center"
          style={{ transform: `translateY(${pct * 1.9}px)` }}
        >
          {['#15803D', '#CA8A04', '#64748B', '#16A34A', '#92400E', '#475569', '#22C55E', '#D97706'].map((col, idx) => (
            <div
              key={idx}
              style={{ backgroundColor: col, transform: `rotate(${idx * 29}deg)` }}
              className="w-10 h-7 rounded-sm border-2 border-slate-950"
            />
          ))}
        </div>
        <div className="absolute top-2 inset-x-0 text-center font-mono text-[11px] font-bold text-slate-400">
          {holding ? 'CHUTE OPEN' : 'AIRLOCK SEALED'}
        </div>
      </div>

      {/* Physical Pull-Down Red Lever */}
      <div className="flex flex-col items-center gap-3">
        <div className="w-14 h-44 rounded-xl bg-[#1A2232] border-2 border-slate-700 p-2 relative flex flex-col items-center justify-between">
          <div className="w-3 h-full rounded-full bg-slate-950" />
          <button
            type="button"
            onPointerDown={() => {
              soundEngine.play('click');
              setHolding(true);
            }}
            onPointerUp={() => setHolding(false)}
            onPointerLeave={() => setHolding(false)}
            className={`absolute left-1/2 -translate-x-1/2 w-20 h-14 rounded-lg bg-gradient-to-b from-red-500 to-red-700 border-2 border-slate-950 shadow-xl flex items-center justify-center font-bold text-[11px] text-white cursor-grab active:cursor-grabbing transition-all duration-150 ${
              holding ? 'top-[106px]' : 'top-3'
            }`}
          >
            {holding ? 'DUMPING' : 'HOLD'}
          </button>
        </div>
        <span className="font-mono text-xs text-slate-300 tabular-nums">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}

// 10. FUEL ENGINES — Red Jerrycan Sight-Gauge Rising Golden Fuel!
function FuelEnginesGame({ onComplete }: { onComplete: () => void }) {
  const [holding, setHolding] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (!holding) return;
    const id = setInterval(() => {
      setPct((p) => {
        const next = Math.min(100, p + 2.6);
        if (next >= 100) {
          clearInterval(id);
          setTimeout(onComplete, 180);
        }
        return next;
      });
    }, 55);
    return () => clearInterval(id);
  }, [holding, onComplete]);

  return (
    <div className="flex items-center justify-center gap-7">
      {/* Iconic Red Fuel Canister with Transparent Fuel Level */}
      <div className="w-40 h-52 rounded-2xl bg-red-700 border-4 border-slate-950 p-3 flex flex-col justify-between shadow-xl relative">
        <div className="h-4 w-16 mx-auto rounded bg-slate-900" />
        <div className="flex-1 my-2 rounded-lg bg-[#0D131F] border-2 border-slate-900 overflow-hidden relative">
          <div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-amber-600 via-amber-400 to-yellow-300 transition-all duration-75"
            style={{ height: `${pct}%` }}
          />
          <div className="absolute inset-0 flex items-center justify-center font-mono text-sm font-black text-white drop-shadow tabular-nums">
            {Math.round(pct)}%
          </div>
        </div>
      </div>

      {/* Industrial Refuel Trigger Button + Indicator Light */}
      <div className="flex flex-col items-center gap-4">
        <div className="flex items-center gap-2">
          <span className={`w-4 h-4 rounded-full border border-slate-950 ${pct >= 100 ? 'bg-emerald-400 shadow-[0_0_10px_#34D399]' : 'bg-slate-800'}`} />
          <span className={`w-4 h-4 rounded-full border border-slate-950 ${holding ? 'bg-amber-400 shadow-[0_0_10px_#FACC15]' : 'bg-slate-800'}`} />
        </div>
        <button
          type="button"
          onPointerDown={() => {
            soundEngine.play('click');
            setHolding(true);
          }}
          onPointerUp={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
          className={`w-28 h-28 rounded-full border-4 border-slate-950 font-[family-name:var(--font-display)] font-extrabold text-sm shadow-xl transition-transform cursor-pointer ${
            holding
              ? 'bg-amber-400 text-slate-950 scale-95'
              : 'bg-slate-300 hover:bg-white text-slate-950'
          }`}
        >
          HOLD TO FUEL
        </button>
      </div>
    </div>
  );
}

// 11. CALIBRATE DISTRIBUTOR — Authentic 3-Rotor Electrical Calibration Panel!
function CalibrateDistributorGame({ onComplete }: { onComplete: () => void }) {
  const [stage, setStage] = useState(0);
  const [angle, setAngle] = useState(0);
  const rotorColors = ['#FACC15', '#38BDF8', '#22D3EE'];

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setAngle((a) => (a + dt * (185 + stage * 32)) % 360);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  // Target contact is on the RIGHT (90deg) like real Among Us!
  const isInZone = angle >= 64 && angle <= 116;

  const lock = () => {
    if (isInZone) {
      soundEngine.play('card_ok');
      if (stage >= 2) {
        setTimeout(onComplete, 200);
      } else {
        setStage((s) => s + 1);
      }
    } else {
      soundEngine.play('card_bad');
      setStage(0);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate-300 text-center">
        Press the matching button when the spinning notch hits the right contact!
      </p>
      <div className="flex flex-col gap-2.5 bg-[#1B2433] p-3.5 rounded-xl border-2 border-slate-700">
        {rotorColors.map((col, idx) => {
          const isLocked = idx < stage;
          const isActive = idx === stage;
          const rot = isLocked ? 90 : isActive ? angle : 220;
          return (
            <div key={col} className="flex items-center justify-between gap-4 bg-[#101724] px-4 py-2 rounded-lg border border-slate-800">
              {/* Spinning Rotor Wheel */}
              <div className="relative w-16 h-16 rounded-full border-4 border-slate-600 bg-[#070B14] flex items-center justify-center shrink-0">
                <div className="absolute -right-2 w-3.5 h-4 rounded-xs bg-emerald-400 border border-slate-950" />
                <div
                  className="absolute inset-0"
                  style={{ transform: `rotate(${rot}deg)` }}
                >
                  <div
                    className="mx-auto mt-1 w-3 h-6 rounded-xs"
                    style={{ backgroundColor: col }}
                  />
                </div>
              </div>

              {/* Live Power Bar */}
              <div className="flex-1 h-5 rounded bg-slate-950 border border-slate-700 overflow-hidden p-0.5">
                <div
                  className="h-full rounded-xs transition-all duration-75"
                  style={{
                    backgroundColor: col,
                    width: isLocked ? '100%' : isActive && isInZone ? '92%' : '18%',
                  }}
                />
              </div>

              {/* Lock Button */}
              <button
                type="button"
                disabled={!isActive}
                onClick={lock}
                className={`px-4 py-2.5 rounded-md font-mono text-xs font-extrabold border-b-4 transition-all cursor-pointer disabled:opacity-35 ${
                  isLocked
                    ? 'bg-emerald-500 border-emerald-800 text-slate-950'
                    : 'bg-slate-300 hover:bg-white border-slate-600 text-slate-950 active:translate-y-0.5'
                }`}
              >
                {isLocked ? 'OK' : 'LOCK'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 12. DOWNLOAD DATA — Authentic Among Us Sky Folder Transfer with Running Crewmate!
function DownloadDataGame({ onComplete }: { onComplete: () => void }) {
  const [started, setStarted] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => {
      setPct((p) => {
        if (p >= 100) {
          clearInterval(id);
          setTimeout(onComplete, 240);
          return 100;
        }
        return p + 5;
      });
    }, 150);
    return () => clearInterval(id);
  }, [started, onComplete]);

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Classic Among Us Blue Sky Transfer Graphic */}
      <div className="w-full h-36 rounded-xl bg-gradient-to-b from-[#38BDF8] via-[#7DD3FC] to-[#BAE6FD] border-2 border-slate-900 relative overflow-hidden flex items-center justify-between px-8 shadow-inner">
        {/* Left Folder */}
        <div className="w-16 h-14 rounded-lg bg-amber-400 border-2 border-slate-900 shadow-md flex items-center justify-center font-mono text-[10px] font-black text-slate-900">
          SHIP
        </div>

        {/* Animated Data Packet Flying Across */}
        {started && pct < 100 && (
          <div
            className="absolute top-1/2 -translate-y-1/2 w-8 h-6 rounded bg-white border-2 border-slate-900 shadow flex items-center justify-center font-mono text-[9px] font-bold text-slate-900 transition-all duration-150"
            style={{ left: `${22 + ((pct * 3) % 52)}%` }}
          >
            DAT
          </div>
        )}

        {/* Right Tablet */}
        <div className="w-16 h-14 rounded-lg bg-slate-800 border-2 border-slate-950 shadow-md flex items-center justify-center font-mono text-[10px] font-bold text-emerald-400">
          PAD
        </div>
      </div>

      {/* Progress Bar & Status */}
      <div className="w-full flex flex-col gap-2">
        <div className="w-full h-4 rounded-md bg-[#070B14] border-2 border-slate-700 overflow-hidden p-0.5">
          <div className="h-full bg-emerald-400 rounded-xs transition-all duration-100" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex items-center justify-between font-mono text-xs text-slate-300 tabular-nums">
          <span>
            {pct >= 100 ? 'Complete!' : started ? `Estimated Time: ${Math.max(1, Math.ceil((100 - pct) / 25))}s` : 'Ready'}
          </span>
          <span>{pct}%</span>
        </div>
      </div>

      {!started && (
        <button
          type="button"
          onClick={() => {
            soundEngine.play('click');
            setStarted(true);
          }}
          className="px-8 py-2.5 rounded-lg bg-gradient-to-b from-slate-100 to-slate-300 hover:from-white hover:to-slate-200 border-2 border-slate-950 text-slate-950 font-[family-name:var(--font-display)] font-extrabold text-sm cursor-pointer shadow-md"
        >
          Download
        </button>
      )}
    </div>
  );
}
