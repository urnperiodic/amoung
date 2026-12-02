import { useState } from 'react';
import { Bot, Play, Plus, Sliders, Sparkles, Trash2, User, X } from 'lucide-react';
import { CREW_COLORS, HATS } from '../shared/constants';
import type { GameSettings, HatId, PlayerState, RolePreference, RoomPublicState } from '../shared/types';
import { CrewmateAvatar } from './CrewmateAvatar';

export const ROLE_PREF_OPTIONS: { id: RolePreference; label: string; team: 'neutral' | 'crew' | 'imp' }[] = [
  { id: 'RANDOM', label: 'Random', team: 'neutral' },
  { id: 'CREWMATE', label: 'Crewmate', team: 'crew' },
  { id: 'ENGINEER', label: 'Engineer', team: 'crew' },
  { id: 'SCIENTIST', label: 'Scientist', team: 'crew' },
  { id: 'IMPOSTOR', label: 'Impostor', team: 'imp' },
  { id: 'SHAPESHIFTER', label: 'Shapeshifter', team: 'imp' },
];

interface LobbyPanelProps {
  room: RoomPublicState;
  me: PlayerState;
  initialTab?: 'CREW' | 'CUSTOMIZE' | 'RULES';
  onClose: () => void;
  onCustomize: (data: { name?: string; colorIndex?: number; hat?: HatId }) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onAddBot: () => void;
  onRemoveBot: (botId?: string) => void;
  onFillBots: (targetTotal: number) => void;
  onStartGame: () => void;
  startError: string | null;
}

export function LobbyPanel({
  room,
  me,
  initialTab = 'CUSTOMIZE',
  onClose,
  onCustomize,
  onUpdateSettings,
  onAddBot,
  onRemoveBot,
  onFillBots,
  onStartGame,
  startError,
}: LobbyPanelProps) {
  const [tab, setTab] = useState<'CREW' | 'CUSTOMIZE' | 'RULES'>(initialTab);
  const [nameInput, setNameInput] = useState(me.name);

  const takenColors = new Set(room.players.filter((p) => p.id !== me.id).map((p) => p.colorIndex));
  const humanCount = room.players.filter((p) => !p.isBot).length;
  const botCount = room.players.filter((p) => p.isBot).length;
  const isSoloLobby = humanCount === 1;
  const canPickRole = me.isHost && isSoloLobby;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/72 backdrop-blur-xs flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      {/* Authentic Among Us Dropship Customize Laptop Frame */}
      <div
        className="relative w-full max-w-3xl bg-[#27313F] border-[4px] border-[#64748B] rounded-2xl p-2.5 shadow-[0_28px_70px_rgba(0,0,0,0.9)] flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Laptop Camera Dot */}
        <div className="mx-auto mb-1.5 w-2.5 h-2.5 rounded-full bg-slate-900 border border-slate-500" />

        {/* Iconic Top-Left Floating Circular X Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-4 -left-4 z-10 w-11 h-11 rounded-full bg-slate-200 hover:bg-white border-[3px] border-slate-900 text-slate-900 flex items-center justify-center shadow-lg cursor-pointer"
          aria-label="Close terminal"
        >
          <X className="w-6 h-6 stroke-[3]" />
        </button>

        {/* Recessed Illuminated Laptop Screen */}
        <div className="bg-[#090E17] border-[3px] border-white/90 rounded-xl overflow-hidden flex flex-col flex-1 min-h-0">
          {/* Top Bar: Tabs + Authentic Ship Code */}
          <div className="px-4 pt-3 pb-0 bg-[#111927] border-b-[2.5px] border-white/25 flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-end gap-1.5">
              <LaptopTab
                active={tab === 'CUSTOMIZE'}
                onClick={() => setTab('CUSTOMIZE')}
                icon={<User className="w-4 h-4" />}
                label="Color & Hat"
              />
              <LaptopTab
                active={tab === 'CREW'}
                onClick={() => setTab('CREW')}
                icon={<Bot className="w-4 h-4" />}
                label={`Crew (${room.players.length}/${room.settings.maxPlayers})`}
              />
              <LaptopTab
                active={tab === 'RULES'}
                onClick={() => setTab('RULES')}
                icon={<Sliders className="w-4 h-4" />}
                label="Game"
              />
            </div>

            <div className="mb-2.5 text-xs font-mono text-slate-300 tabular-nums whitespace-nowrap">
              {humanCount} {humanCount === 1 ? 'Human' : 'Humans'} · {botCount === 0 ? 'No Bots' : `${botCount} Bots`}
            </div>
          </div>

          {/* Screen Body */}
          <div className="p-5 overflow-y-auto flex-1">
            {tab === 'CUSTOMIZE' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                {/* Left Illuminated Pedestal + Name */}
                <div className="md:col-span-4 flex flex-col gap-3">
                  <div className="flex-1 min-h-[190px] rounded-xl bg-[#0F1826] border-2 border-white/25 flex flex-col items-center justify-center p-4 relative overflow-hidden">
                    <div
                      className="absolute inset-x-8 bottom-7 h-5 rounded-full opacity-55 blur-md"
                      style={{ backgroundColor: CREW_COLORS[me.colorIndex]?.main }}
                    />
                    <CrewmateAvatar colorIndex={me.colorIndex} hat={me.hat} size={114} />
                    <div className="mt-2 font-[family-name:var(--font-display)] font-extrabold text-lg text-white truncate max-w-full">
                      {me.name}
                    </div>
                    <div className="text-xs font-mono text-slate-400">
                      {CREW_COLORS[me.colorIndex]?.name}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onCustomize({ name: nameInput });
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={14}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black border-2 border-white/50 text-white text-sm font-bold focus:outline-none focus:border-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-lg bg-black hover:bg-white hover:text-black border-2 border-white/80 text-white text-xs font-extrabold uppercase cursor-pointer whitespace-nowrap"
                    >
                      Save
                    </button>
                  </form>
                </div>

                {/* Right Colors + Visual Hats */}
                <div className="md:col-span-8 flex flex-col gap-5">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                        Color
                      </span>
                      <span className="text-xs text-slate-400">Taken colors show an X</span>
                    </div>
                    <div className="grid grid-cols-6 gap-2.5">
                      {CREW_COLORS.map((c, idx) => {
                        const isMine = me.colorIndex === idx;
                        const taken = takenColors.has(idx);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={taken}
                            onClick={() => onCustomize({ colorIndex: idx })}
                            className={`relative h-12 rounded-xl border-[3px] transition-transform cursor-pointer disabled:cursor-not-allowed overflow-hidden ${
                              isMine
                                ? 'border-white scale-105 shadow-[0_0_12px_rgba(255,255,255,0.7)]'
                                : taken
                                  ? 'border-black/80 opacity-45'
                                  : 'border-black/80 hover:scale-105 hover:border-white/70'
                            }`}
                            style={{ backgroundColor: c.main }}
                            title={taken ? `${c.name} (Taken)` : c.name}
                          >
                            <span
                              className="absolute inset-x-0 bottom-0 h-3 opacity-35"
                              style={{ backgroundColor: c.shadow }}
                            />
                            {taken && (
                              <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                                <X className="w-7 h-7 text-red-400 stroke-[3.5]" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-200 mb-2">
                      Hat
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {HATS.map((h) => {
                        const selected = me.hat === h.id;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => onCustomize({ hat: h.id })}
                            className={`flex flex-col items-center justify-center gap-0.5 p-1.5 rounded-xl border-2 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-sky-500/20 border-white text-white'
                                : 'bg-[#0F1726] border-white/15 text-slate-300 hover:border-white/50'
                            }`}
                          >
                            <CrewmateAvatar colorIndex={me.colorIndex} hat={h.id} size={38} />
                            <span className="text-[10px] font-bold truncate max-w-full">{h.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'CREW' && (
              <div className="flex flex-col gap-4">
                {me.isHost && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/15">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={room.players.length >= room.settings.maxPlayers}
                        onClick={onAddBot}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-black hover:bg-white hover:text-black disabled:opacity-35 border-2 border-white text-white font-extrabold text-xs uppercase tracking-wide cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4 stroke-[3]" />
                        <span>Add Bot</span>
                      </button>
                      <button
                        type="button"
                        disabled={room.players.length >= 6}
                        onClick={() => onFillBots(6)}
                        className="px-3 py-2 rounded-lg bg-[#111927] hover:bg-slate-800 disabled:opacity-35 border-2 border-white/30 hover:border-white/80 text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                      >
                        Fill to 6
                      </button>
                      <button
                        type="button"
                        disabled={room.players.length >= 10}
                        onClick={() => onFillBots(10)}
                        className="px-3 py-2 rounded-lg bg-[#111927] hover:bg-slate-800 disabled:opacity-35 border-2 border-white/30 hover:border-white/80 text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                      >
                        Fill to 10
                      </button>
                    </div>
                    <span className="text-xs font-mono text-slate-400">Min 4 aboard to start</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {room.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#111927] border-2 border-white/20"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CrewmateAvatar colorIndex={p.colorIndex} hat={p.hat} size={40} />
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-white truncate">
                            {p.name}
                            {p.id === me.id && <span className="text-sky-400 text-xs ml-1.5">(You)</span>}
                          </div>
                          <div className="text-xs text-slate-400 font-mono">
                            {p.isHost ? 'Host' : p.isBot ? 'AI Bot' : 'Player'} · {CREW_COLORS[p.colorIndex]?.name}
                          </div>
                        </div>
                      </div>
                      {me.isHost && p.isBot && (
                        <button
                          type="button"
                          onClick={() => onRemoveBot(p.id)}
                          className="p-2 rounded-lg border border-white/15 text-slate-400 hover:text-red-400 hover:border-red-400/70 hover:bg-red-950/40 cursor-pointer"
                          title={`Remove ${p.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'RULES' && (
              <div className="flex flex-col gap-4 text-sm">
                {/* Solo vs AI Bots Role Selector */}
                <div className="p-4 rounded-xl bg-[#111927] border-2 border-white/25 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="text-white font-extrabold text-xs uppercase tracking-wider">
                        Choose Your Role
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {!isSoloLobby
                        ? 'Disabled with multiple humans'
                        : botCount === 0
                          ? 'Applies once AI bots are added'
                          : 'Solo vs AI Bots'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                    {ROLE_PREF_OPTIONS.map((opt) => {
                      const active =
                        (isSoloLobby ? room.settings.soloRolePreference : 'RANDOM') === opt.id;
                      const activeStyle =
                        opt.team === 'imp'
                          ? 'bg-red-600 border-white text-white'
                          : opt.team === 'crew'
                            ? 'bg-sky-400 border-white text-slate-950'
                            : 'bg-white border-white text-slate-950';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canPickRole}
                          onClick={() => onUpdateSettings({ soloRolePreference: opt.id })}
                          className={`px-2.5 py-2 rounded-lg border-2 text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                            active
                              ? activeStyle
                              : 'bg-black/70 border-white/25 text-slate-200 hover:border-white/75'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingRow
                  label="Impostors"
                  value={`${room.settings.impostorCount}`}
                  canEdit={me.isHost}
                  onDec={() => onUpdateSettings({ impostorCount: 1 })}
                  onInc={() => onUpdateSettings({ impostorCount: 2 })}
                />
                <SettingRow
                  label="Kill Cooldown"
                  value={`${room.settings.killCooldown}s`}
                  canEdit={me.isHost}
                  onDec={() => onUpdateSettings({ killCooldown: room.settings.killCooldown - 5 })}
                  onInc={() => onUpdateSettings({ killCooldown: room.settings.killCooldown + 5 })}
                />
                <SettingRow
                  label="Player Speed"
                  value={`${room.settings.playerSpeed.toFixed(2)}x`}
                  canEdit={me.isHost}
                  onDec={() =>
                    onUpdateSettings({ playerSpeed: Math.round((room.settings.playerSpeed - 0.25) * 100) / 100 })
                  }
                  onInc={() =>
                    onUpdateSettings({ playerSpeed: Math.round((room.settings.playerSpeed + 0.25) * 100) / 100 })
                  }
                />
                <SettingRow
                  label="Tasks per Player"
                  value={`${room.settings.tasksPerPlayer}`}
                  canEdit={me.isHost}
                  onDec={() => onUpdateSettings({ tasksPerPlayer: room.settings.tasksPerPlayer - 1 })}
                  onInc={() => onUpdateSettings({ tasksPerPlayer: room.settings.tasksPerPlayer + 1 })}
                />
                <SettingRow
                  label="Discussion Time"
                  value={`${room.settings.discussionTime}s`}
                  canEdit={me.isHost}
                  onDec={() => onUpdateSettings({ discussionTime: room.settings.discussionTime - 5 })}
                  onInc={() => onUpdateSettings({ discussionTime: room.settings.discussionTime + 5 })}
                />
                <SettingRow
                  label="Voting Time"
                  value={`${room.settings.votingTime}s`}
                  canEdit={me.isHost}
                  onDec={() => onUpdateSettings({ votingTime: room.settings.votingTime - 15 })}
                  onInc={() => onUpdateSettings({ votingTime: room.settings.votingTime + 15 })}
                />
                <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#111927] border-2 border-white/20">
                  <span className="text-slate-100 font-bold text-xs uppercase tracking-wide">Confirm Ejects</span>
                  <button
                    type="button"
                    disabled={!me.isHost}
                    onClick={() => onUpdateSettings({ confirmEjects: !room.settings.confirmEjects })}
                    className={`px-4 py-1.5 rounded-lg border-2 text-xs font-extrabold uppercase cursor-pointer disabled:opacity-45 ${
                      room.settings.confirmEjects
                        ? 'bg-emerald-500 border-white text-slate-950'
                        : 'bg-black border-white/40 text-slate-300'
                    }`}
                  >
                    {room.settings.confirmEjects ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#111927] border-2 border-white/20">
                  <div>
                    <div className="text-slate-100 font-bold text-xs uppercase tracking-wide">Special Roles</div>
                    <div className="text-[10px] text-slate-400">Engineer · Scientist · Shapeshifter · Angel</div>
                  </div>
                  <button
                    type="button"
                    disabled={!me.isHost}
                    onClick={() => onUpdateSettings({ specialRoles: !room.settings.specialRoles })}
                    className={`px-4 py-1.5 rounded-lg border-2 text-xs font-extrabold uppercase cursor-pointer disabled:opacity-45 ${
                      room.settings.specialRoles
                        ? 'bg-sky-400 border-white text-slate-950'
                        : 'bg-black border-white/40 text-slate-300'
                    }`}
                  >
                    {room.settings.specialRoles ? 'On' : 'Off'}
                  </button>
                </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Bar: Walk Around + Iconic Bold Green START Button */}
          <div className="px-5 py-3.5 border-t-[2.5px] border-white/20 bg-[#111927] flex flex-wrap items-center justify-between gap-3">
            {startError ? (
              <span className="text-xs text-red-400 font-bold">{startError}</span>
            ) : (
              <span className="text-xs text-slate-300">
                {me.isHost
                  ? 'Wait for public players or add AI bots, then press START.'
                  : 'Waiting for the host to launch.'}
              </span>
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-black hover:bg-slate-800 border-2 border-white/70 text-white text-xs font-extrabold uppercase tracking-wide cursor-pointer whitespace-nowrap"
              >
                Walk Around
              </button>
              {me.isHost && (
                <button
                  type="button"
                  disabled={room.players.length < 4}
                  onClick={onStartGame}
                  className="flex items-center gap-2 px-6 py-2 rounded-xl bg-[#1FAF55] hover:bg-[#24C962] disabled:opacity-40 border-[2.5px] border-white text-white font-[family-name:var(--font-display)] font-black text-sm uppercase tracking-widest cursor-pointer whitespace-nowrap shadow-[0_3px_0_rgba(0,0,0,0.45)]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LaptopTab({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 px-4 py-2.5 rounded-t-xl border-x-2 border-t-2 text-xs font-extrabold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
        active
          ? 'bg-[#090E17] border-white/85 text-white -mb-[2.5px] pb-3'
          : 'bg-black/40 border-white/15 text-slate-400 hover:text-white hover:border-white/40'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function SettingRow({
  label,
  value,
  canEdit,
  onDec,
  onInc,
}: {
  label: string;
  value: string;
  canEdit: boolean;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#111927] border-2 border-white/20">
      <span className="text-slate-100 text-xs font-bold uppercase tracking-wide">{label}</span>
      <div className="flex items-center gap-2">
        {canEdit && (
          <button
            type="button"
            onClick={onDec}
            className="w-7 h-7 rounded-lg bg-black hover:bg-white hover:text-black border-2 border-white/75 text-white font-extrabold text-sm cursor-pointer flex items-center justify-center"
          >
            −
          </button>
        )}
        <span className="font-mono text-xs font-extrabold text-white w-12 text-center tabular-nums">{value}</span>
        {canEdit && (
          <button
            type="button"
            onClick={onInc}
            className="w-7 h-7 rounded-lg bg-black hover:bg-white hover:text-black border-2 border-white/75 text-white font-extrabold text-sm cursor-pointer flex items-center justify-center"
          >
            +
          </button>
        )}
      </div>
    </div>
  );
}
