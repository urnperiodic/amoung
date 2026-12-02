import { useEffect, useRef, useState } from 'react';
import { Palette, RefreshCw, Users, X } from 'lucide-react';
import { drawCrewmate } from '../game/spriteRenderer';
import type { TransportMode } from '../game/transport';
import { CREW_COLORS, HATS } from '../shared/constants';
import type { HatId, PublicLobbySummary } from '../shared/types';
import { CrewmateAvatar } from './CrewmateAvatar';

interface TitleScreenProps {
  connected: boolean;
  transportMode: TransportMode;
  pingMs: number;
  lobbies: PublicLobbySummary[];
  initialName: string;
  initialColor: number;
  initialHat: HatId;
  errorMsg: string | null;
  onCreateRoom: (opts: { name: string; colorIndex: number; hat: HatId; botCount: number }) => void;
  onJoinRoom: (opts: { code: string; name: string; colorIndex: number; hat: HatId }) => void;
  onRefreshLobbies: () => void;
}

interface FloatingCrew {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  colorIndex: number;
  hat: HatId;
  scale: number;
  facing: 1 | -1;
}

interface Star {
  x: number;
  y: number;
  r: number;
  speed: number;
  alpha: number;
  twinkleOffset: number;
}

export function TitleScreen({
  connected,
  transportMode,
  pingMs,
  lobbies,
  initialName,
  initialColor,
  initialHat,
  errorMsg,
  onCreateRoom,
  onJoinRoom,
  onRefreshLobbies,
}: TitleScreenProps) {
  const isStatic = transportMode === 'static';
  const [name, setName] = useState(initialName);
  const [colorIndex, setColorIndex] = useState(initialColor);
  const [hat, setHat] = useState<HatId>(initialHat);
  const [showWardrobe, setShowWardrobe] = useState(false);

  const safeName = name.trim() || 'Crewmate';

  return (
    <div className="relative w-full h-full overflow-y-auto bg-[#02040A] text-white flex flex-col select-none">
      {/* Authentic Among Us Deep-Space Starfield & Floating Crewmates Canvas */}
      <SpaceBackdrop />

      {/* Top Subtle Status Row */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-5 pt-4 pb-1 flex items-center justify-between gap-4 text-xs text-slate-300/90">
        <div className="font-mono tracking-wider uppercase text-slate-400">
          The Skeld · 1–10 Players
        </div>
        <div className="font-mono tabular-nums text-slate-300">
          {isStatic
            ? 'Static Mode · Solo + Bots'
            : connected
              ? `Online · ${pingMs}ms`
              : 'Connecting...'}
        </div>
      </header>

      {/* Center Stage: Iconic Among Us Online / Join Lobby Layout */}
      <main className="relative z-10 flex-1 w-full max-w-4xl mx-auto px-5 py-4 flex flex-col items-center justify-center gap-5">
        {/* Iconic AMONG US Title Lockup */}
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center justify-center gap-3">
            <h1
              className="font-[family-name:var(--font-display)] text-5xl sm:text-6xl font-black tracking-[0.14em] text-white uppercase leading-none"
              style={{
                textShadow:
                  '0 4px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 12px 32px rgba(0,0,0,0.8)',
              }}
            >
              AMONG US
            </h1>
          </div>
        </div>

        {/* Authentic Top Name Input + Suit Preview Bar */}
        <div className="w-full max-w-xl flex items-center gap-3 bg-black/85 border-[3px] border-white/95 rounded-2xl px-4 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.75)]">
          <button
            type="button"
            onClick={() => setShowWardrobe(true)}
            title="Customize color & hat"
            className="w-13 h-13 rounded-xl bg-slate-900/90 border-2 border-white/30 hover:border-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <CrewmateAvatar colorIndex={colorIndex} hat={hat} size={46} />
          </button>

          <div className="flex-1 min-w-0">
            <label
              htmlFor="player-name"
              className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5"
            >
              Crewmate Name
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={14}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter Name"
              className="w-full bg-transparent text-white font-[family-name:var(--font-display)] font-bold text-xl tracking-wide focus:outline-none placeholder:text-slate-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowWardrobe(true)}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-black hover:bg-white hover:text-black border-2 border-white/90 text-white font-[family-name:var(--font-display)] font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Palette className="w-4 h-4" />
            <span>Suit</span>
          </button>
        </div>

        {errorMsg && (
          <div className="w-full max-w-xl px-4 py-2.5 rounded-xl bg-red-950/90 border-2 border-red-400 text-red-100 text-sm font-semibold text-center shadow-lg">
            {errorMsg}
          </div>
        )}

        {/* Authentic 2-Box Among Us Online Menu: HOST | PUBLIC (No Private Codes) */}
        <div className="w-full grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          {/* BOX 1: HOST (Starts with Humans Only) */}
          <section className="md:col-span-5 bg-black/82 border-[3px] border-white/95 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-[0_12px_36px_rgba(0,0,0,0.8)]">
            <div className="flex flex-col items-center text-center gap-1.5">
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-wide text-white uppercase">
                Host
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isStatic
                  ? 'Launch the Dropship — add AI bots and pick your role inside.'
                  : 'Open a public ship on The Skeld. Starts with humans only.'}
              </p>
            </div>

            {/* Big Authentic Create Game Button */}
            <button
              type="button"
              disabled={!connected}
              onClick={() =>
                onCreateRoom({
                  name: safeName,
                  colorIndex,
                  hat,
                  botCount: 0,
                })
              }
              className="w-full py-4 px-5 rounded-xl bg-black hover:bg-emerald-500 border-[3px] border-white hover:border-emerald-200 disabled:opacity-45 text-white hover:text-slate-950 font-[family-name:var(--font-display)] font-extrabold text-xl tracking-wide transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shadow-[0_4px_0_rgba(255,255,255,0.2)]"
            >
              Create Game
            </button>

            <div className="pt-3 border-t border-white/15 text-center text-xs text-slate-400">
              Starts with <span className="text-white font-semibold">humans only</span> · Add AI bots anytime in the
              Dropship
            </div>
          </section>

          {/* BOX 2: PUBLIC (Find Game / Open Ships) */}
          <section className="md:col-span-7 bg-black/82 border-[3px] border-white/95 rounded-2xl p-6 flex flex-col gap-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.8)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-wide text-white uppercase">
                  Public
                </h2>
                <span className="text-xs text-slate-400 font-mono">
                  · {isStatic ? 'Local Engine' : `${lobbies.length} Open`}
                </span>
              </div>
              {!isStatic && (
                <button
                  type="button"
                  onClick={onRefreshLobbies}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black hover:bg-white hover:text-black border-2 border-white/80 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Find Game</span>
                </button>
              )}
            </div>

            {isStatic ? (
              <div className="flex-1 flex flex-col justify-center py-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  Running directly in your browser on static hosting — press{' '}
                  <span className="text-white font-bold">Create Game</span> to enter the Dropship, add AI bots, and
                  pick any role you want to play.
                </p>
              </div>
            ) : lobbies.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 text-center border-2 border-dashed border-white/15 rounded-xl px-4">
                <Users className="w-6 h-6 text-slate-400 mb-1.5" />
                <p className="text-sm font-semibold text-slate-200">No open ships detected</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Press <span className="text-white font-bold">Create Game</span> to open a public ship.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
                {lobbies.map((l) => (
                  <div
                    key={l.code}
                    className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-950/90 border-2 border-white/30 hover:border-white/90 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">
                        {l.hostName}&apos;s Ship
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                        The Skeld · {l.playerCount}/{l.maxPlayers} aboard ·{' '}
                        {l.botCount === 0 ? 'Humans only' : `${l.botCount} bots`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinRoom({ code: l.code, name: safeName, colorIndex, hat })}
                      className="px-4 py-1.5 rounded-lg bg-black hover:bg-emerald-500 border-2 border-white hover:border-emerald-200 text-white hover:text-slate-950 font-[family-name:var(--font-display)] font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Minimal Bottom Controls Hint */}
      <footer className="relative z-10 w-full max-w-4xl mx-auto px-5 pb-4 pt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-slate-400">
        <span><strong className="text-slate-200">WASD</strong> Move</span>
        <span><strong className="text-slate-200">E</strong> Use / Task</span>
        <span><strong className="text-slate-200">R</strong> Report</span>
        <span><strong className="text-slate-200">Q</strong> Kill</span>
        <span><strong className="text-slate-200">V</strong> Vent</span>
        <span><strong className="text-slate-200">M</strong> Map</span>
      </footer>

      {/* Authentic Crewmate Wardrobe Modal */}
      {showWardrobe && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowWardrobe(false)}
        >
          <div
            className="relative w-full max-w-2xl bg-[#1A212C] border-[4px] border-slate-400 rounded-2xl p-2 shadow-[0_24px_60px_rgba(0,0,0,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Floating Top-Left Authentic Close Button */}
            <button
              type="button"
              onClick={() => setShowWardrobe(false)}
              aria-label="Close wardrobe"
              className="absolute -top-4 -left-4 z-10 w-10 h-10 rounded-full bg-slate-200 hover:bg-white border-[3px] border-slate-900 text-slate-900 flex items-center justify-center shadow-lg cursor-pointer"
            >
              <X className="w-5 h-5 stroke-[3]" />
            </button>

            <div className="bg-[#080D16] border-[3px] border-white/90 rounded-xl p-5 flex flex-col gap-5 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-extrabold uppercase tracking-wider text-white">
                  Customize Crewmate
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  {CREW_COLORS[colorIndex]?.name} · {HATS.find((h) => h.id === hat)?.label}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                {/* Illuminated Pedestal Preview */}
                <div className="sm:col-span-4 flex flex-col items-center justify-center bg-[#0D1624] border-2 border-white/25 rounded-xl py-6 px-4 relative overflow-hidden">
                  <div
                    className="absolute inset-x-6 bottom-5 h-5 rounded-full opacity-50 blur-md"
                    style={{ backgroundColor: CREW_COLORS[colorIndex]?.main }}
                  />
                  <CrewmateAvatar colorIndex={colorIndex} hat={hat} size={112} />
                  <div className="mt-2 font-[family-name:var(--font-display)] font-bold text-base text-white truncate max-w-full">
                    {safeName}
                  </div>
                </div>

                {/* Color Grid */}
                <div className="sm:col-span-8 flex flex-col gap-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                      Suit Color
                    </div>
                    <div className="grid grid-cols-6 gap-2.5">
                      {CREW_COLORS.map((c, idx) => {
                        const selected = idx === colorIndex;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setColorIndex(idx)}
                            title={c.name}
                            aria-label={`Select color ${c.name}`}
                            className={`h-11 rounded-xl border-[3px] transition-transform cursor-pointer relative overflow-hidden ${
                              selected
                                ? 'border-white scale-105 shadow-[0_0_12px_rgba(255,255,255,0.65)]'
                                : 'border-black/80 hover:scale-105 hover:border-white/60'
                            }`}
                            style={{ backgroundColor: c.main }}
                          >
                            <span
                              className="absolute inset-x-0 bottom-0 h-3 opacity-40"
                              style={{ backgroundColor: c.shadow }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Visual Hat Picker */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                  Hat
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {HATS.map((h) => {
                    const selected = hat === h.id;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setHat(h.id)}
                        className={`flex flex-col items-center justify-center gap-1 p-2 rounded-xl border-2 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-sky-500/20 border-white text-white'
                            : 'bg-[#0F1726] border-white/15 text-slate-300 hover:border-white/50'
                        }`}
                      >
                        <CrewmateAvatar colorIndex={colorIndex} hat={h.id} size={42} />
                        <span className="text-[11px] font-bold truncate max-w-full">{h.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setShowWardrobe(false)}
                  className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 border-2 border-white text-slate-950 font-[family-name:var(--font-display)] font-extrabold text-sm uppercase tracking-wider cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Iconic Among Us animated deep-space starfield with colorful Crewmates slowly
 * drifting and tumbling through zero gravity behind the join lobby UI.
 */
function SpaceBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const stars: Star[] = Array.from({ length: 130 }, (_, i) => ({
      x: ((i * 197.3) % 1000) / 1000 * width,
      y: ((i * 353.7) % 1000) / 1000 * height,
      r: (i % 5 === 0 ? 2.1 : i % 3 === 0 ? 1.4 : 0.9),
      speed: (i % 5 === 0 ? 20 : i % 3 === 0 ? 12 : 6),
      alpha: 0.45 + (i % 6) * 0.09,
      twinkleOffset: i * 1.1,
    }));

    const featuredHats: HatId[] = [
      'crown',
      'sprout',
      'captain',
      'party',
      'astronaut',
      'halo',
      'tophat',
      'beanie',
      'horns',
    ];
    const crewmates: FloatingCrew[] = Array.from({ length: 9 }, (_, i) => ({
      x: ((i + 0.3) / 9) * (width + 240) - 120,
      y: 80 + ((i * 173) % Math.max(240, height - 160)),
      vx: 16 + (i % 4) * 7,
      vy: ((i % 2 === 0 ? 1 : -1) * (3 + (i % 3) * 2)),
      rot: i * 0.7,
      vrot: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 3) * 0.14),
      colorIndex: i % CREW_COLORS.length,
      hat: featuredHats[i % featuredHats.length],
      scale: 0.95 + (i % 3) * 0.28,
      facing: i % 2 === 0 ? 1 : -1,
    }));

    let rafId = 0;
    let lastTime = performance.now();

    const drawFrame = (now: number) => {
      const dt = reducedMotion ? 0 : Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#02040A';
      ctx.fillRect(0, 0, width, height);

      // Stars drifting smoothly left-to-right like the real Among Us menu
      for (const s of stars) {
        s.x += s.speed * dt;
        if (s.x > width + 4) {
          s.x = -4;
          s.y = Math.random() * height;
        }
        const twinkle = reducedMotion ? 1 : 0.72 + Math.sin(now * 0.002 + s.twinkleOffset) * 0.28;
        ctx.fillStyle = `rgba(241, 245, 249, ${(s.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tumbling floating crewmates in space
      for (const c of crewmates) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;

        if (c.x > width + 110) {
          c.x = -110;
          c.y = 60 + Math.random() * Math.max(120, height - 120);
        }
        if (c.y < -80) c.y = height + 80;
        if (c.y > height + 80) c.y = -80;

        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        drawCrewmate(ctx, {
          x: 0,
          y: 0,
          colorIndex: c.colorIndex,
          hat: c.hat,
          facing: c.facing,
          scale: c.scale,
          noShadow: true,
        });
        ctx.restore();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" />;
}
