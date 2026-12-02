import { Lock, Radio, Wind, X, Zap, Flame } from 'lucide-react';
import {
  DOOR_ZONE_LABELS,
  getRoomAt,
  MAP_HEIGHT,
  MAP_WIDTH,
  SABOTAGE_CONSOLES,
  SKELD_CORRIDORS,
  SKELD_HULL_POLYGON,
  SKELD_ROOMS,
  SKELD_SCALE,
} from '../shared/mapData';
import type { DoorZoneId, PlayerState, RoomPublicState, SabotageType } from '../shared/types';

interface MapOverlayProps {
  mode: 'CREW' | 'SABOTAGE' | 'ADMIN';
  room: RoomPublicState;
  me: PlayerState;
  playerPositions: { id: string; x: number; y: number; alive: boolean; inVent: boolean }[];
  onClose: () => void;
  onTriggerSabotage: (type: SabotageType) => void;
  onCloseDoor: (zoneId: DoorZoneId) => void;
}

export function MapOverlay({
  mode,
  room,
  me,
  playerPositions,
  onClose,
  onTriggerSabotage,
  onCloseDoor,
}: MapOverlayProps) {
  const now = Date.now();
  const isSabotage = mode === 'SABOTAGE';
  const isAdmin = mode === 'ADMIN';
  const commsDown = room.sabotage?.type === 'COMMS';

  // Count anonymous players per room for Admin Map
  const roomCounts = new Map<string, number>();
  if (isAdmin && !commsDown) {
    for (const p of playerPositions) {
      if (!p.alive) continue;
      const r = getRoomAt(p.x, p.y);
      if (r) {
        roomCounts.set(r.id, (roomCounts.get(r.id) ?? 0) + 1);
      }
    }
  }

  const myPos = playerPositions.find((p) => p.id === me.id) || me;

  const canTriggerSab = !room.sabotage && room.sabotageCooldown <= 0;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-4xl rounded-2xl border-2 overflow-hidden shadow-2xl ${
          isSabotage
            ? 'bg-[#170B0E] border-red-700/80'
            : isAdmin
              ? 'bg-[#071813] border-emerald-600/80'
              : 'bg-[#0C1628] border-sky-700/70'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <h2
              className={`font-[family-name:var(--font-display)] text-lg font-bold ${
                isSabotage ? 'text-red-400' : isAdmin ? 'text-emerald-400' : 'text-sky-300'
              }`}
            >
              {isSabotage
                ? 'Sabotage Systems · The Skeld'
                : isAdmin
                  ? 'Admin Room Occupancy Radar'
                  : 'The Skeld · Tactical Map'}
            </h2>
            <p className="text-xs text-slate-400">
              {isSabotage
                ? canTriggerSab
                  ? 'Trigger a critical sabotage or lock corridor doors.'
                  : room.sabotage
                    ? `Active sabotage: ${room.sabotage.type}`
                    : `Sabotage ready in ${room.sabotageCooldown}s`
                : isAdmin
                  ? commsDown
                    ? 'Communications sabotaged — signal lost.'
                    : 'Live anonymous crewmate signatures detected per room.'
                  : 'Gold markers show your remaining tasks.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close map"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* SVG Floorplan */}
        <div className="relative p-4">
          <svg
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            className="w-full h-auto max-h-[68vh] select-none"
          >
            {/* Authentic 1-to-1 Skeld Outer Armored Hull Silhouette */}
            <polygon
              points={SKELD_HULL_POLYGON.map(([x, y]) => `${x},${y}`).join(' ')}
              fill={isSabotage ? '#1C090D' : isAdmin ? '#041A14' : '#0E1B30'}
              stroke={isSabotage ? '#7F1D1D' : isAdmin ? '#059669' : '#1E40AF'}
              strokeWidth={14}
              strokeLinejoin="round"
            />
            {/* Rear Thrusters & Starboard Cannons Silhouette */}
            <g
              transform={`scale(${SKELD_SCALE})`}
              fill={isSabotage ? '#2B0E14' : isAdmin ? '#06281E' : '#132642'}
              stroke={isSabotage ? '#7F1D1D' : isAdmin ? '#059669' : '#2563EB'}
              strokeWidth={5}
            >
              <rect x={180} y={240} width={110} height={150} rx={16} />
              <rect x={4} y={680} width={52} height={220} rx={14} />
              <rect x={180} y={1170} width={110} height={150} rx={16} />
              <rect x={2175} y={350} width={65} height={12} rx={3} />
              <rect x={2175} y={380} width={65} height={12} rx={3} />
            </g>

            {/* Corridors */}
            {SKELD_CORRIDORS.map((c, idx) => (
              <rect
                key={`cor_${idx}`}
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                fill={isSabotage ? '#3B141A' : isAdmin ? '#0B3529' : '#1E3352'}
                stroke={isSabotage ? '#7F1D1D' : isAdmin ? '#10B981' : '#38BDF8'}
                strokeWidth={7}
              />
            ))}

            {/* 14 True 1-to-1 Chamfered / Octagonal Rooms */}
            {SKELD_ROOMS.map((r) => (
              <g key={r.id}>
                <polygon
                  points={r.polygon.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill={isSabotage ? '#2B0E14' : isAdmin ? '#082920' : '#162844'}
                  stroke={isSabotage ? '#DC2626' : isAdmin ? '#34D399' : '#60A5FA'}
                  strokeWidth={10}
                  strokeLinejoin="round"
                />
                <text
                  x={r.labelPos.x}
                  y={r.rect.y + 72}
                  textAnchor="middle"
                  fill={isSabotage ? '#FCA5A5' : isAdmin ? '#A7F3D0' : '#E2E8F0'}
                  fontSize="50"
                  fontWeight="800"
                  fontFamily="Outfit, sans-serif"
                >
                  {r.name}
                </text>

                {/* Admin Radar Live Anonymous Icons */}
                {isAdmin && !commsDown && (roomCounts.get(r.id) ?? 0) > 0 && (
                  <g>
                    {Array.from({ length: roomCounts.get(r.id) || 0 }).map((_, idx) => {
                      const cols = Math.min(4, roomCounts.get(r.id) || 1);
                      const ox = (idx % cols) * 68 - ((cols - 1) * 68) / 2;
                      const oy = Math.floor(idx / cols) * 74;
                      const cx = r.rect.x + r.rect.w / 2 + ox;
                      const cy = r.rect.y + r.rect.h / 2 + 26 + oy;
                      return (
                        <g key={idx}>
                          <rect
                            x={cx - 21}
                            y={cy - 27}
                            width={42}
                            height={52}
                            rx={18}
                            fill="#34D399"
                            stroke="#064E3B"
                            strokeWidth={6}
                          />
                          <rect x={cx} y={cy - 18} width={21} height={14} rx={6} fill="#D1FAE5" />
                        </g>
                      );
                    })}
                  </g>
                )}
              </g>
            ))}

            {/* Crewmate Task Markers */}
            {!isSabotage &&
              !isAdmin &&
              me.role === 'CREWMATE' &&
              !commsDown &&
              me.tasks
                .filter((t) => !t.completed)
                .map((t) => (
                  <g key={t.id}>
                    <circle cx={t.x} cy={t.y} r={52} fill="rgba(250, 204, 21, 0.25)" />
                    <circle
                      cx={t.x}
                      cy={t.y}
                      r={28}
                      fill="#FACC15"
                      stroke="#090D16"
                      strokeWidth={7}
                    />
                  </g>
                ))}

            {/* Active Sabotage Alert Markers */}
            {room.sabotage &&
              SABOTAGE_CONSOLES.filter((c) => c.sabotageType === room.sabotage!.type).map((sc) => (
                <g key={sc.id}>
                  <circle cx={sc.x} cy={sc.y} r={64} fill="rgba(239, 68, 68, 0.35)" />
                  <circle cx={sc.x} cy={sc.y} r={34} fill="#EF4444" stroke="#FFF" strokeWidth={6} />
                </g>
              ))}

            {/* Player Current Position Marker */}
            {!isAdmin && (
              <g>
                <circle
                  cx={myPos.x}
                  cy={myPos.y}
                  r={40}
                  fill="#38BDF8"
                  stroke="#FFFFFF"
                  strokeWidth={10}
                />
              </g>
            )}

            {/* Door Lock Buttons on Sabotage Map */}
            {isSabotage &&
              (Object.keys(DOOR_ZONE_LABELS) as DoorZoneId[]).map((zoneId) => {
                const pos = DOOR_ZONE_LABELS[zoneId];
                const ds = room.doors[zoneId];
                const cooling = ds && ds.cooldownUntil > now;
                const closed = ds && ds.closedUntil > now;
                return (
                  <g
                    key={zoneId}
                    onClick={() => !cooling && onCloseDoor(zoneId)}
                    style={{ cursor: cooling ? 'not-allowed' : 'pointer' }}
                  >
                    <circle
                      cx={pos.x}
                      cy={pos.y + 46}
                      r={68}
                      fill={closed ? '#F59E0B' : cooling ? '#334155' : '#991B1B'}
                      stroke={closed ? '#FEF08A' : '#FCA5A5'}
                      strokeWidth={9}
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 64}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="50"
                      fontWeight="800"
                    >
                      {closed ? 'LOCK' : '✕'}
                    </text>
                  </g>
                );
              })}
          </svg>

          {/* Bottom Impostor Sabotage Action Strip */}
          {isSabotage && (
            <div className="mt-4 pt-4 border-t border-red-900/60 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                disabled={!canTriggerSab}
                onClick={() => {
                  onTriggerSabotage('LIGHTS');
                  onClose();
                }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-bold text-xs cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>Fix Lights</span>
              </button>
              <button
                type="button"
                disabled={!canTriggerSab}
                onClick={() => {
                  onTriggerSabotage('REACTOR');
                  onClose();
                }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-bold text-xs cursor-pointer"
              >
                <Flame className="w-4 h-4" />
                <span>Reactor Meltdown</span>
              </button>
              <button
                type="button"
                disabled={!canTriggerSab}
                onClick={() => {
                  onTriggerSabotage('O2');
                  onClose();
                }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-bold text-xs cursor-pointer"
              >
                <Wind className="w-4 h-4" />
                <span>O2 Depletion</span>
              </button>
              <button
                type="button"
                disabled={!canTriggerSab}
                onClick={() => {
                  onTriggerSabotage('COMMS');
                  onClose();
                }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-bold text-xs cursor-pointer"
              >
                <Radio className="w-4 h-4" />
                <span>Comms Sabotage</span>
              </button>
            </div>
          )}

          {isSabotage && (
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-red-300/80">
              <Lock className="w-3.5 h-3.5" />
              <span>Click any red ✕ marker on the map to slam doors shut for 10 seconds.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
