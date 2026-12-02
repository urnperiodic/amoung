import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import type { KillEventPayload, PlayerState, RoomPublicState, SubRole } from '../shared/types';
import { CrewmateAvatar } from './CrewmateAvatar';

interface CutsceneOverlaysProps {
  room: RoomPublicState;
  me: PlayerState;
  onReturnLobby: () => void;
}

export function getSubRoleLabel(subRole: SubRole): string {
  switch (subRole) {
    case 'ENGINEER':
      return 'Engineer';
    case 'SCIENTIST':
      return 'Scientist';
    case 'SHAPESHIFTER':
      return 'Shapeshifter';
    case 'GUARDIAN_ANGEL':
      return 'Guardian Angel';
    default:
      return '';
  }
}

export function CutsceneOverlays({ room, me, onReturnLobby }: CutsceneOverlaysProps) {
  // 1. ROLE REVEAL CUTSCENE (with Special Roles spotlight!)
  if (room.phase === 'ROLE_REVEAL') {
    const isImp = me.role === 'IMPOSTOR';
    const impostorCount = room.players.length >= 7 ? room.settings.impostorCount : 1;
    const displayLineup = isImp
      ? room.players.filter((p) => p.role === 'IMPOSTOR')
      : room.players;

    const title =
      me.subRole === 'SHAPESHIFTER'
        ? 'SHAPESHIFTER'
        : me.subRole === 'ENGINEER'
          ? 'ENGINEER'
          : me.subRole === 'SCIENTIST'
            ? 'SCIENTIST'
            : isImp
              ? 'IMPOSTOR'
              : 'CREWMATE';

    const titleColor =
      me.subRole === 'SHAPESHIFTER'
        ? 'text-rose-500'
        : me.subRole === 'ENGINEER'
          ? 'text-cyan-400'
          : me.subRole === 'SCIENTIST'
            ? 'text-emerald-400'
            : isImp
              ? 'text-red-500'
              : 'text-sky-400';

    const glowColor =
      me.subRole === 'SHAPESHIFTER'
        ? 'rgba(225,29,72,0.32)'
        : me.subRole === 'ENGINEER'
          ? 'rgba(34,211,238,0.28)'
          : me.subRole === 'SCIENTIST'
            ? 'rgba(16,185,129,0.28)'
            : isImp
              ? 'rgba(220,38,38,0.28)'
              : 'rgba(56,189,248,0.25)';

    const abilityHint =
      me.subRole === 'SHAPESHIFTER'
        ? 'Impostor · Disguise as any Crewmate (X) to frame them for your kills.'
        : me.subRole === 'ENGINEER'
          ? 'Crewmate · Use ship vents (V) on a cooldown to travel and catch Impostors.'
          : me.subRole === 'SCIENTIST'
            ? 'Crewmate · Check portable Vitals (C) anytime to monitor crew heartbeats.'
            : isImp
              ? 'Sabotage ship systems and eliminate the crew without getting caught.'
              : `There ${impostorCount === 1 ? 'is 1 Impostor' : `are ${impostorCount} Impostors`} among us.`;

    return (
      <div className="fixed inset-0 z-50 bg-[#04070F] flex flex-col items-center justify-center p-6 text-center overflow-hidden select-none">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at center, ${glowColor} 0%, transparent 62%)`,
          }}
        />
        <motion.div
          initial={{ scale: 0.78, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex flex-col items-center gap-4"
        >
          <h1
            className={`font-[family-name:var(--font-display)] text-5xl sm:text-7xl font-black tracking-wider ${titleColor}`}
            style={{ textShadow: '0 6px 24px rgba(0,0,0,0.8)' }}
          >
            {title}
          </h1>
          <p className="text-slate-200 text-base sm:text-lg font-semibold max-w-xl">
            {abilityHint}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 mt-4 max-w-3xl">
            {displayLineup.map((p) => (
              <div key={p.id} className="flex flex-col items-center gap-1">
                <CrewmateAvatar
                  colorIndex={p.colorIndex}
                  hat={p.hat}
                  size={p.id === me.id ? 88 : 66}
                />
                <span
                  className={`text-xs font-bold ${
                    isImp ? 'text-red-300' : p.id === me.id ? 'text-amber-300' : 'text-slate-300'
                  }`}
                >
                  {p.name}
                </span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    );
  }

  // 2. DRAMATIC SPACE EJECTION CUTSCENE
  if (room.phase === 'EJECTION' && room.meeting) {
    return <EjectionSequence room={room} />;
  }

  // 3. GAME OVER VICTORY / DEFEAT SCREEN
  if (room.phase === 'GAME_OVER' && room.gameOver) {
    const didWin =
      (room.gameOver.winner === 'CREWMATE' && me.role === 'CREWMATE') ||
      (room.gameOver.winner === 'IMPOSTOR' && me.role === 'IMPOSTOR');

    const winners = room.players.filter((p) => p.role === room.gameOver!.winner);

    return (
      <div className="fixed inset-0 z-50 bg-[#050811] flex flex-col items-center justify-center p-6 text-center overflow-hidden select-none">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: didWin
              ? 'radial-gradient(circle at center, rgba(16,185,129,0.25) 0%, transparent 62%)'
              : 'radial-gradient(circle at center, rgba(220,38,38,0.28) 0%, transparent 62%)',
          }}
        />
        <motion.div
          initial={{ scale: 0.86, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex flex-col items-center gap-5 max-w-3xl"
        >
          <h1
            className={`font-[family-name:var(--font-display)] text-5xl sm:text-7xl font-black tracking-tight ${
              didWin ? 'text-emerald-400' : 'text-red-500'
            }`}
          >
            {didWin ? 'VICTORY' : 'DEFEAT'}
          </h1>
          <p className="text-base sm:text-lg font-medium text-slate-200">{room.gameOver.reason}</p>
          <p className="text-xs uppercase tracking-widest text-slate-400">
            {room.gameOver.winner === 'IMPOSTOR' ? 'Impostors Win' : 'Crewmates Win'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-5 my-3">
            {winners.map((p) => {
              const subLabel = getSubRoleLabel(p.subRole);
              return (
                <div key={p.id} className="flex flex-col items-center gap-1">
                  <CrewmateAvatar colorIndex={p.colorIndex} hat={p.hat} size={76} />
                  <span className="text-xs font-bold text-white">{p.name}</span>
                  <span
                    className={`text-[11px] font-semibold ${
                      p.role === 'IMPOSTOR' ? 'text-red-400' : 'text-sky-400'
                    }`}
                  >
                    {p.role === 'IMPOSTOR' ? 'Impostor' : 'Crewmate'}
                    {subLabel ? ` · ${subLabel}` : ''}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-4">
            {me.isHost ? (
              <button
                type="button"
                onClick={onReturnLobby}
                className="flex items-center gap-2 px-7 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 border-2 border-white text-slate-950 font-[family-name:var(--font-display)] font-black text-base cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-5 h-5" />
                <span>Play Again</span>
              </button>
            ) : (
              <p className="text-sm text-slate-400">Waiting for host to return to Dropship...</p>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  return null;
}

/**
 * Authentic Among Us Space Ejection Sequence:
 * Multi-depth scrolling starfield, spinning ejected Crewmate with hat, and typewriter reveal text.
 */
function EjectionSequence({ room }: { room: RoomPublicState }) {
  const m = room.meeting!;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  let fullHeadline = 'No one was ejected.';
  if (m.ejectReason === 'SKIPPED') fullHeadline = 'No one was ejected. (Skipped)';
  else if (m.ejectReason === 'TIE') fullHeadline = 'No one was ejected. (Tie)';
  else if (m.ejectReason === 'EJECTED' && m.ejectedName) {
    if (room.settings.confirmEjects) {
      fullHeadline =
        m.ejectedRole === 'IMPOSTOR'
          ? `${m.ejectedName} was An Impostor.`
          : `${m.ejectedName} was not An Impostor.`;
    } else {
      fullHeadline = `${m.ejectedName} was ejected.`;
    }
  }

  const [typedLen, setTypedLen] = useState(0);

  useEffect(() => {
    setTypedLen(0);
    const startDelay = setTimeout(() => {
      const iv = setInterval(() => {
        setTypedLen((prev) => {
          if (prev >= fullHeadline.length) {
            clearInterval(iv);
            return prev;
          }
          return prev + 1;
        });
      }, 42);
      return () => clearInterval(iv);
    }, 650);
    return () => clearTimeout(startDelay);
  }, [fullHeadline]);

  // Smooth scrolling deep-space starfield canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const stars = Array.from({ length: 140 }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: i % 5 === 0 ? 2.2 : i % 3 === 0 ? 1.5 : 0.9,
      speed: i % 5 === 0 ? 68 : i % 3 === 0 ? 36 : 16,
      alpha: 0.4 + (i % 6) * 0.1,
    }));

    let rafId = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#02040A';
      ctx.fillRect(0, 0, w, h);

      for (const s of stars) {
        s.x -= s.speed * dt;
        if (s.x < -4) {
          s.x = w + 4;
          s.y = Math.random() * h;
        }
        ctx.fillStyle = `rgba(241,245,249,${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const ejectedSubLabel = m.ejectedSubRole ? getSubRoleLabel(m.ejectedSubRole) : '';

  return (
    <div className="fixed inset-0 z-50 bg-[#02040A] flex flex-col items-center justify-center p-6 text-center overflow-hidden select-none">
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" aria-hidden="true" />

      {/* Spinning Ejected Crewmate flying across space */}
      {m.ejectReason === 'EJECTED' && m.ejectedColor !== null && (
        <motion.div
          initial={{ x: '-52vw', y: -18, rotate: -25, scale: 1.25 }}
          animate={{ x: '56vw', y: 24, rotate: 680, scale: 0.52 }}
          transition={{ duration: 4.1, ease: 'linear' }}
          className="relative z-10 mb-8 drop-shadow-[0_0_24px_rgba(255,255,255,0.22)]"
        >
          <CrewmateAvatar
            colorIndex={m.ejectedColor}
            hat={m.ejectedHat ?? 'none'}
            size={98}
          />
        </motion.div>
      )}

      {/* Iconic Typewriter Reveal Line */}
      <h2
        className="relative z-10 font-[family-name:var(--font-display)] text-2xl sm:text-4xl font-extrabold text-white tracking-wide min-h-[48px]"
        style={{ textShadow: '0 3px 12px rgba(0,0,0,0.9)' }}
      >
        {fullHeadline.slice(0, typedLen)}
        {typedLen < fullHeadline.length && <span className="animate-pulse text-sky-400">_</span>}
      </h2>

      {room.settings.confirmEjects && m.ejectReason === 'EJECTED' && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.7, duration: 0.45 }}
          className="relative z-10 mt-2 flex flex-col items-center gap-1"
        >
          {ejectedSubLabel && (
            <span className="text-xs font-mono uppercase tracking-widest text-sky-300">
              Role: {ejectedSubLabel}
            </span>
          )}
          <p className="text-slate-300 text-sm sm:text-base font-medium">
            {m.remainingImpostors}{' '}
            {m.remainingImpostors === 1 ? 'Impostor remains.' : 'Impostors remain.'}
          </p>
        </motion.div>
      )}
    </div>
  );
}

/**
 * Dramatic Iconic Among Us Kill Cutscene Overlay:
 * - For the VICTIM: Full 2.8s animated cutscene with 4 authentic styles
 *   (Tongue Hinged-Jaw Strike, Twin-Slash Knife Stab, Visor Laser Burn, Neck Snap Crunch).
 * - For the KILLER: Snappy non-blocking 0.95s animated strike vignette & mini-clash
 *   so killing feels genuinely visceral while movement stays 100% responsive!
 */
export function KillCutsceneOverlay({
  event,
  becameGuardian,
}: {
  event: KillEventPayload;
  becameGuardian: boolean;
}) {
  // Non-blocking animated kill impact banner & slash for the killer so escape/venting stays instant
  if (!event.isVictim) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 1, 0] }}
        transition={{ duration: 0.92, times: [0, 0.12, 0.72, 1], ease: 'easeOut' }}
        className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      >
        {/* Red edge pulse vignette */}
        <motion.div
          initial={{ opacity: 0.85 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.75 }}
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 40%, rgba(220, 38, 38, 0.58) 100%)',
          }}
        />

        {/* Animated diagonal slash / weapon flash across screen */}
        <svg viewBox="0 0 1000 600" className="w-full h-full">
          {event.style === 'KNIFE' && (
            <>
              <motion.line
                x1="210"
                y1="520"
                x2="790"
                y2="80"
                stroke="#EF4444"
                strokeWidth="26"
                strokeOpacity="0.48"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.22 }}
              />
              <motion.line
                x1="210"
                y1="520"
                x2="790"
                y2="80"
                stroke="#FFFFFF"
                strokeWidth="9"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.2 }}
              />
              <motion.line
                x1="270"
                y1="110"
                x2="730"
                y2="490"
                stroke="#FFFFFF"
                strokeWidth="7"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: [0, 1, 0] }}
                transition={{ delay: 0.12, duration: 0.28 }}
              />
            </>
          )}

          {event.style === 'TONGUE' && (
            <motion.path
              d="M 120 310 Q 430 250 790 295 L 860 300 L 775 268 L 795 300 L 775 332 L 860 300"
              fill="#EF4444"
              stroke="#090D16"
              strokeWidth="6"
              initial={{ scaleX: 0, originX: 0 }}
              animate={{ scaleX: [0, 1.08, 0.92, 0] }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            />
          )}

          {event.style === 'LASER' && (
            <motion.g
              initial={{ opacity: 0, scaleY: 0.2 }}
              animate={{ opacity: [0, 1, 0], scaleY: [0.2, 1.4, 0.4] }}
              transition={{ duration: 0.45 }}
            >
              <line x1="120" y1="300" x2="880" y2="300" stroke="#EF4444" strokeWidth="36" strokeOpacity="0.45" />
              <line x1="120" y1="300" x2="880" y2="300" stroke="#FEF08A" strokeWidth="14" />
              <line x1="120" y1="300" x2="880" y2="300" stroke="#FFFFFF" strokeWidth="6" />
            </motion.g>
          )}

          {event.style === 'NECK_SNAP' && (
            <motion.g
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: [0.3, 1.25, 1.05], opacity: [0, 1, 0] }}
              transition={{ duration: 0.48 }}
              style={{ transformOrigin: '500px 300px' }}
            >
              <polygon
                points="500,150 538,242 638,218 574,296 648,368 544,352 512,450 468,354 366,374 426,298 358,224 460,242"
                fill="#FACC15"
                stroke="#090D16"
                strokeWidth="7"
              />
            </motion.g>
          )}
        </svg>

        {/* Sleek Top-Center Non-Blocking Kill Confirmation Pill */}
        <motion.div
          initial={{ y: -24, scale: 0.85, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="absolute top-16 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2 rounded-xl bg-[#12070A]/92 border-2 border-red-500/90 shadow-[0_8px_32px_rgba(220,38,38,0.5)]"
        >
          <CrewmateAvatar colorIndex={event.killerColor} hat={event.killerHat} size={34} />
          <span className="font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wider text-red-400">
            ELIMINATED {event.victimName}
          </span>
          <div className="opacity-55 rotate-90">
            <CrewmateAvatar colorIndex={event.victimColor} hat={event.victimHat} size={30} />
          </div>
        </motion.div>
      </motion.div>
    );
  }

  // Full Dramatic Victim Kill Cutscene (4 classic Among Us styles!)
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/92 flex flex-col items-center justify-center p-6 overflow-hidden select-none"
    >
      {/* Dramatic red speed-line impact burst */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          background:
            'repeating-conic-gradient(from 8deg, #DC2626 0deg 5deg, transparent 5deg 16deg)',
          maskImage: 'radial-gradient(circle at center, black 22%, transparent 72%)',
        }}
      />

      {/* Cinematic Widescreen Stage */}
      <motion.div
        animate={{ x: [0, -8, 10, -6, 4, 0] }}
        transition={{ delay: 0.42, duration: 0.34 }}
        className="relative z-10 w-full max-w-2xl h-64 sm:h-72 bg-[#090B12] border-y-[5px] border-red-500 overflow-hidden flex items-center justify-center shadow-[0_20px_70px_rgba(220,38,38,0.5)]"
      >
        {/* Flash of white-red on impact */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0] }}
          transition={{ delay: 0.44, duration: 0.35 }}
          className="pointer-events-none absolute inset-0 bg-red-500/75 z-30"
        />

        {/* Killer (Left) lunges in */}
        <motion.div
          initial={{ x: -170, scale: 1.0 }}
          animate={
            event.style === 'NECK_SNAP'
              ? { x: [-170, 20, -10], scale: [1, 1.22, 1.15] }
              : { x: -56, scale: 1.18 }
          }
          transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-20"
        >
          <CrewmateAvatar colorIndex={event.killerColor} hat={event.killerHat} size={126} />
          {/* Hinged toothed Impostor jaw for TONGUE kill! */}
          {event.style === 'TONGUE' && (
            <motion.svg
              viewBox="0 0 80 80"
              className="w-16 h-16 absolute top-8 -right-4 overflow-visible"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: [0, 1.15, 1] }}
              transition={{ delay: 0.16, duration: 0.24 }}
            >
              <path d="M 8 10 Q 52 14 58 40 Q 52 66 8 70 Z" fill="#180408" stroke="#090D16" strokeWidth="4" />
              <polygon points="16,14 26,28 34,16 44,30 50,22" fill="#FFFFFF" stroke="#090D16" strokeWidth="2" />
              <polygon points="16,66 26,52 34,64 44,50 50,58" fill="#FFFFFF" stroke="#090D16" strokeWidth="2" />
            </motion.svg>
          )}
        </motion.div>

        {/* Weapon / Attack Animation Centerpiece */}
        <div className="relative z-20 w-44 h-44 -mx-8 flex items-center justify-center pointer-events-none">
          {event.style === 'TONGUE' && (
            <motion.svg
              viewBox="0 0 220 90"
              className="w-56 h-24 overflow-visible"
              initial={{ scaleX: 0, originX: 0 }}
              animate={{ scaleX: [0, 1.18, 0.96] }}
              transition={{ delay: 0.25, duration: 0.32, ease: 'easeOut' }}
            >
              <path
                d="M 6 45 Q 75 26 135 44 L 214 45 L 176 28 L 188 45 L 176 62 L 214 45"
                fill="#EF4444"
                stroke="#090D16"
                strokeWidth="5"
                strokeLinejoin="round"
              />
              <line x1="12" y1="45" x2="184" y2="45" stroke="#FCA5A5" strokeWidth="4" />
            </motion.svg>
          )}

          {event.style === 'KNIFE' && (
            <motion.svg
              viewBox="0 0 220 180"
              className="w-56 h-44 overflow-visible"
              initial={{ opacity: 0, scale: 0.5, rotate: -35 }}
              animate={{ opacity: [0, 1, 1], scale: [0.5, 1.28, 1.05], rotate: [-35, 14, 8] }}
              transition={{ delay: 0.24, duration: 0.32 }}
            >
              <path d="M 18 158 Q 110 80 208 16" fill="none" stroke="#EF4444" strokeWidth="28" strokeOpacity="0.48" strokeLinecap="round" />
              <path d="M 18 158 Q 110 80 208 16" fill="none" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" />
              <path d="M 32 30 Q 110 88 190 150" fill="none" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" opacity="0.88" />
              {/* Steel Dagger */}
              <polygon points="108,85 188,30 146,104" fill="#E2E8F0" stroke="#0F172A" strokeWidth="4" />
              <rect x="90" y="88" width="28" height="10" rx="3" transform="rotate(-35 104 93)" fill="#1E293B" />
            </motion.svg>
          )}

          {event.style === 'LASER' && (
            <motion.svg
              viewBox="0 0 240 80"
              className="w-60 h-20 overflow-visible"
              initial={{ scaleX: 0, originX: 0, opacity: 0 }}
              animate={{ scaleX: [0, 1, 1], opacity: [0, 1, 0.9] }}
              transition={{ delay: 0.24, duration: 0.28 }}
            >
              <circle cx="8" cy="40" r="14" fill="#FDE047" opacity="0.9" />
              <line x1="0" y1="40" x2="235" y2="40" stroke="#EF4444" strokeWidth="24" strokeOpacity="0.5" />
              <line x1="0" y1="40" x2="235" y2="40" stroke="#F87171" strokeWidth="11" />
              <line x1="0" y1="40" x2="235" y2="40" stroke="#FFFFFF" strokeWidth="4.5" />
              <circle cx="215" cy="40" r="22" fill="#FEF08A" opacity="0.9" />
            </motion.svg>
          )}

          {event.style === 'NECK_SNAP' && (
            <motion.svg
              viewBox="0 0 200 180"
              className="w-52 h-44 overflow-visible"
              initial={{ scale: 0, rotate: -25, opacity: 0 }}
              animate={{ scale: [0, 1.35, 1.05], rotate: [-25, 10, 4], opacity: [0, 1, 1] }}
              transition={{ delay: 0.34, duration: 0.32 }}
            >
              <polygon
                points="100,14 122,62 174,48 140,92 182,130 124,122 106,170 82,122 26,134 60,92 22,52 76,62"
                fill="#FACC15"
                stroke="#090D16"
                strokeWidth="5"
              />
              <text
                x="100"
                y="102"
                textAnchor="middle"
                fill="#DC2626"
                stroke="#090D16"
                strokeWidth="3"
                paintOrder="stroke"
                fontSize="30"
                fontWeight="900"
                fontFamily="Outfit, sans-serif"
              >
                SNAP!
              </text>
            </motion.svg>
          )}
        </div>

        {/* Victim (Right) knocked back & topples */}
        <motion.div
          initial={{ x: 65, rotate: 0, opacity: 1 }}
          animate={
            event.style === 'NECK_SNAP'
              ? { x: [65, 58, 125], rotate: [0, -18, 96], y: [0, -12, 42], opacity: [1, 1, 0.45] }
              : { x: [65, 92, 134], rotate: [0, 18, 88], y: [0, -10, 38], opacity: [1, 1, 0.45] }
          }
          transition={{ delay: 0.4, duration: 0.55, ease: 'easeOut' }}
          className="relative z-10"
        >
          <CrewmateAvatar colorIndex={event.victimColor} hat={event.victimHat} size={118} />
        </motion.div>
      </motion.div>

      {/* Caption Banner */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.55, duration: 0.35 }}
        className="relative z-10 mt-6 text-center"
      >
        <div
          className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-black tracking-wide text-red-400 uppercase"
          style={{ textShadow: '0 3px 0 #000' }}
        >
          Eliminated by {event.killerName}
        </div>
        <p className="text-sm sm:text-base text-slate-200 mt-1.5 font-medium">
          {becameGuardian
            ? 'You ascended as the GUARDIAN ANGEL — float near living Crewmates and press C to shield them!'
            : 'You are now a Ghost — float through walls and finish your remaining tasks.'}
        </p>
      </motion.div>
    </motion.div>
  );
}
