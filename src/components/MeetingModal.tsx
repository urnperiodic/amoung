import { useEffect, useRef, useState } from 'react';
import { Check, Megaphone, MessageSquare, Send, SkipForward, X } from 'lucide-react';
import { motion } from 'motion/react';
import { CREW_COLORS } from '../shared/constants';
import type { ChatMessage, PlayerState, RoomPublicState } from '../shared/types';
import { CrewmateAvatar } from './CrewmateAvatar';

interface MeetingModalProps {
  room: RoomPublicState;
  me: PlayerState;
  chatMessages: ChatMessage[];
  onVote: (targetId: string | 'SKIP') => void;
  onSendChat: (text: string) => void;
  onSkipDiscussion: () => void;
}

export function MeetingModal({
  room,
  me,
  chatMessages,
  onVote,
  onSendChat,
  onSkipDiscussion,
}: MeetingModalProps) {
  const [selectedTarget, setSelectedTarget] = useState<string | 'SKIP' | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [timeLeft, setTimeLeft] = useState(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const meeting = room.meeting;

  useEffect(() => {
    const update = () => {
      if (!meeting) return;
      const diff = Math.max(0, Math.ceil((meeting.phaseEndsAt - Date.now()) / 1000));
      setTimeLeft(diff);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [meeting?.phaseEndsAt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  useEffect(() => {
    setSelectedTarget(null);
  }, [room.phase]);

  if (!meeting) return null;

  // =========================================================================
  // AUTHENTIC AMONG US MEETING SPLASH (DEAD BODY REPORTED / EMERGENCY MEETING)
  // =========================================================================
  if (room.phase === 'MEETING_SPLASH') {
    const isReport = meeting.type === 'REPORT';
    const accent = isReport ? '#EF4444' : '#F59E0B';
    return (
      <div className="fixed inset-0 z-50 bg-black/88 flex flex-col items-center justify-center p-6 text-center overflow-hidden select-none">
        {/* Speed-line comic radial burst */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            background: `repeating-conic-gradient(from 0deg, ${accent} 0deg 6deg, transparent 6deg 18deg)`,
            maskImage: 'radial-gradient(circle at center, black 18%, transparent 72%)',
          }}
        />

        <motion.div
          initial={{ scale: 0.68, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex flex-col items-center gap-5 max-w-2xl w-full"
        >
          {/* Dramatic Slanted Impact Banner */}
          <div
            className={`w-full py-5 px-6 border-y-[5px] shadow-[0_16px_50px_rgba(0,0,0,0.85)] -skew-x-6 ${
              isReport
                ? 'bg-gradient-to-r from-red-950 via-red-700 to-red-950 border-red-300'
                : 'bg-gradient-to-r from-amber-950 via-amber-600 to-amber-950 border-amber-200'
            }`}
          >
            <h1
              className="skew-x-6 font-[family-name:var(--font-display)] text-4xl sm:text-6xl font-black tracking-wider text-white uppercase leading-none"
              style={{
                textShadow:
                  '0 4px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000',
              }}
            >
              {isReport ? 'DEAD BODY REPORTED' : 'EMERGENCY MEETING'}
            </h1>
          </div>

          {/* Caller (+ Victim if body report) showcase */}
          <div className="flex items-center justify-center gap-6 bg-black/75 border-[3px] border-white/85 rounded-2xl px-6 py-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <CrewmateAvatar colorIndex={meeting.callerColor} size={64} />
              <div className="text-left">
                <div className="text-xl font-black text-white">{meeting.callerName}</div>
                <div className="text-sm text-slate-300">
                  {isReport && meeting.locationName
                    ? `Reported in ${meeting.locationName}`
                    : 'Pressed the Emergency Button'}
                </div>
              </div>
            </div>

            {isReport && meeting.victimName && meeting.victimColor !== undefined && (
              <>
                <div className="w-[2px] h-12 bg-white/20" />
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <CrewmateAvatar colorIndex={meeting.victimColor} size={58} isGhost />
                    <span className="absolute inset-0 flex items-center justify-center text-red-500 font-black text-3xl drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)]">
                      ✕
                    </span>
                  </div>
                  <div className="text-left">
                    <div className="text-base font-extrabold text-red-300">{meeting.victimName}</div>
                    <div className="text-xs text-slate-400">Found Eliminated</div>
                  </div>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  const livingPlayers = room.players.filter((p) => p.alive);
  const canVote =
    room.phase === 'MEETING_VOTE' && me.alive && !meeting.votedIds.includes(me.id);
  const showResults = room.phase === 'MEETING_RESULTS';
  const hasVoted = meeting.votedIds.includes(me.id);

  const phaseLabel =
    room.phase === 'MEETING_DISCUSS'
      ? `Discussion · ${timeLeft}s`
      : room.phase === 'MEETING_VOTE'
        ? `Voting Ends · ${timeLeft}s`
        : `Proceeding · ${timeLeft}s`;

  // Group voters (full player info so we render authentic mini Crewmate icons!)
  const votersByTarget: Record<string, PlayerState[]> = {};
  if (showResults) {
    for (const [voterId, targetId] of Object.entries(meeting.votes)) {
      const voter = room.players.find((p) => p.id === voterId);
      if (!voter) continue;
      if (!votersByTarget[targetId]) votersByTarget[targetId] = [];
      votersByTarget[targetId].push(voter);
    }
  }

  const sortedPlayers = [...room.players].sort((a, b) => Number(b.alive) - Number(a.alive));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 select-none">
      {/* Authentic Brushed-Steel Among Us Handheld Voting Tablet */}
      <div className="relative w-full max-w-6xl h-[90vh] max-h-[710px] bg-gradient-to-b from-[#8A9BAE] via-[#66778B] to-[#4A586A] border-[4px] border-[#0F172A] rounded-[26px] p-2.5 sm:p-3.5 shadow-[0_32px_90px_rgba(0,0,0,0.9)] flex items-stretch gap-2">
        {/* Left Tablet Bezel Sensor */}
        <div className="hidden md:flex flex-col items-center justify-center gap-3 w-3 shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-900 border border-slate-400/70" />
          <span className="w-1.5 h-10 rounded-full bg-slate-900/60" />
        </div>

        {/* Inner Frosted-Blue Tablet Screen */}
        <div className="flex-1 min-w-0 bg-[#BACBD9] border-[3px] border-[#1E293B] rounded-[18px] overflow-hidden flex flex-col shadow-[inset_0_2px_10px_rgba(15,23,42,0.28)]">
          {/* Tablet Top Header Bar */}
          <div className="px-4 sm:px-5 py-3 bg-gradient-to-b from-[#33465E] to-[#233245] border-b-[3px] border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2
                className="font-[family-name:var(--font-display)] text-xl sm:text-2xl font-black tracking-wide text-white truncate"
                style={{ textShadow: '0 2px 0 #0F172A' }}
              >
                Who Is The Impostor?
              </h2>
              <span className="hidden sm:inline text-xs font-semibold text-slate-300 truncate">
                {meeting.type === 'REPORT' && meeting.locationName
                  ? `· Body in ${meeting.locationName} (Reported by ${meeting.callerName})`
                  : `· Emergency called by ${meeting.callerName}`}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {room.phase === 'MEETING_DISCUSS' && me.isHost && (
                <button
                  type="button"
                  onClick={onSkipDiscussion}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1FAF55] hover:bg-[#24C962] border-2 border-white text-white font-[family-name:var(--font-display)] font-extrabold text-xs uppercase tracking-wider shadow-[0_2px_0_rgba(0,0,0,0.4)] cursor-pointer whitespace-nowrap"
                >
                  Vote Now
                </button>
              )}
              <div className="font-mono text-sm font-black text-amber-300 tabular-nums whitespace-nowrap bg-[#0F172A]/70 border border-slate-500/70 rounded-lg px-3 py-1">
                {phaseLabel}
              </div>
            </div>
          </div>

          {/* Split Tablet Screen: Left Voting Roster, Right Live Crew Chat */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT: Authentic Among Us 2-Column Player Cards + Skip Bar */}
            <div className="lg:col-span-7 xl:col-span-8 p-3.5 sm:p-4 overflow-y-auto flex flex-col justify-between gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sortedPlayers.map((p) => {
                  const isCaller = p.id === meeting.callerId;
                  const playerVoted = meeting.votedIds.includes(p.id);
                  const isSelected = selectedTarget === p.id;
                  const showImpRed = me.role === 'IMPOSTOR' && p.role === 'IMPOSTOR';
                  const voters = votersByTarget[p.id] || [];
                  const isEjectedTarget = showResults && meeting.ejectedId === p.id;
                  const suitColor = CREW_COLORS[p.colorIndex]?.main || '#94A3B8';

                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (canVote && p.alive) {
                          setSelectedTarget(isSelected ? null : p.id);
                        }
                      }}
                      className={`relative rounded-xl px-3 py-2.5 border-[2.5px] transition-all flex flex-col gap-1.5 ${
                        !p.alive
                          ? 'bg-[#8694A4]/85 border-[#475569] opacity-75'
                          : isEjectedTarget
                            ? 'bg-[#FEE2E2] border-[#DC2626] ring-2 ring-red-500/60 shadow-[0_3px_0_rgba(185,28,28,0.4)]'
                            : isSelected
                              ? 'bg-[#E0F2FE] border-[#0284C7] shadow-[0_3px_0_rgba(2,132,199,0.45)] cursor-pointer'
                              : canVote
                                ? 'bg-[#F8FAFC] border-[#1E293B] hover:bg-white hover:border-[#0284C7] shadow-[0_3px_0_rgba(15,23,42,0.3)] cursor-pointer'
                                : 'bg-[#F1F5F9] border-[#334155] shadow-[0_2px_0_rgba(15,23,42,0.22)]'
                      }`}
                    >
                      {/* Iconic Angled Crimson "I VOTED" Stamp */}
                      {p.alive && playerVoted && (
                        <span className="pointer-events-none absolute -top-2 -left-1.5 -rotate-6 bg-[#DC2626] border-2 border-[#0F172A] text-white text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded shadow-sm">
                          I Voted
                        </span>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {/* Portrait Box */}
                          <div
                            className="relative w-12 h-12 rounded-lg border-2 border-[#1E293B]/80 flex items-center justify-center shrink-0 overflow-hidden"
                            style={{
                              backgroundColor: p.alive ? `${suitColor}22` : '#47556955',
                            }}
                          >
                            <CrewmateAvatar
                              colorIndex={p.colorIndex}
                              hat={p.hat}
                              size={44}
                              isGhost={!p.alive}
                            />
                            {!p.alive && (
                              <span className="absolute inset-0 flex items-center justify-center text-red-600 font-black text-3xl drop-shadow-[0_1px_1px_rgba(255,255,255,0.65)]">
                                ✕
                              </span>
                            )}
                          </div>

                          {/* Name + Role / Status */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-[family-name:var(--font-display)] text-base font-extrabold truncate leading-tight ${
                                  !p.alive
                                    ? 'text-slate-700 line-through'
                                    : showImpRed
                                      ? 'text-red-600'
                                      : 'text-slate-900'
                                }`}
                              >
                                {p.name}
                              </span>
                              {p.id === me.id && (
                                <span className="text-[11px] font-bold text-sky-700 shrink-0">(You)</span>
                              )}
                              {isCaller && (
                                <span
                                  title="Called this meeting"
                                  className="inline-flex items-center justify-center w-5 h-5 rounded bg-amber-400 border border-slate-900 text-slate-950 shrink-0"
                                >
                                  <Megaphone className="w-3 h-3 stroke-[2.6]" />
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] font-semibold text-slate-600 truncate">
                              {!p.alive
                                ? 'Eliminated'
                                : `${CREW_COLORS[p.colorIndex]?.name || 'Crew'}${p.isBot ? ' · Bot' : ''}`}
                            </div>
                          </div>
                        </div>

                        {/* Authentic Green Check / Red X Confirm Buttons */}
                        {isSelected && canVote && (
                          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                onVote(p.id);
                                setSelectedTarget(null);
                              }}
                              className="w-9 h-9 rounded-lg bg-[#16A34A] hover:bg-[#22C55E] border-2 border-[#0F172A] text-white flex items-center justify-center shadow-[0_2px_0_#0F172A] active:translate-y-0.5 cursor-pointer"
                              title={`Confirm vote for ${p.name}`}
                              aria-label={`Confirm vote for ${p.name}`}
                            >
                              <Check className="w-5 h-5 stroke-[3.2]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedTarget(null)}
                              className="w-9 h-9 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] border-2 border-[#0F172A] text-white flex items-center justify-center shadow-[0_2px_0_#0F172A] active:translate-y-0.5 cursor-pointer"
                              title="Cancel selection"
                              aria-label="Cancel selection"
                            >
                              <X className="w-5 h-5 stroke-[3.2]" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Revealed Mini Crewmate Voters during MEETING_RESULTS */}
                      {showResults && voters.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-300">
                          {voters.map((v) => (
                            <span
                              key={v.id}
                              title={`Voted by ${v.name}`}
                              className="inline-flex items-center justify-center"
                            >
                              <CrewmateAvatar colorIndex={v.colorIndex} hat={v.hat} size={24} />
                            </span>
                          ))}
                          <span className="ml-auto text-[11px] font-black text-slate-700 font-mono tabular-nums">
                            {voters.length} {voters.length === 1 ? 'vote' : 'votes'}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Bottom Skip Vote + Tally Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t-2 border-[#1E293B]/25">
                <div className="flex items-center gap-2.5">
                  {canVote ? (
                    selectedTarget === 'SKIP' ? (
                      <div className="flex items-center gap-2 bg-[#F8FAFC] border-[2.5px] border-[#0284C7] rounded-xl px-3 py-1.5 shadow-sm">
                        <span className="text-xs font-extrabold text-slate-900">Confirm Skip?</span>
                        <button
                          type="button"
                          onClick={() => {
                            onVote('SKIP');
                            setSelectedTarget(null);
                          }}
                          className="w-8 h-8 rounded-lg bg-[#16A34A] hover:bg-[#22C55E] border-2 border-[#0F172A] text-white flex items-center justify-center cursor-pointer"
                          title="Confirm Skip"
                          aria-label="Confirm Skip"
                        >
                          <Check className="w-4 h-4 stroke-[3.2]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTarget(null)}
                          className="w-8 h-8 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] border-2 border-[#0F172A] text-white flex items-center justify-center cursor-pointer"
                          title="Cancel Skip"
                          aria-label="Cancel Skip"
                        >
                          <X className="w-4 h-4 stroke-[3.2]" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedTarget('SKIP')}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F8FAFC] hover:bg-white border-[2.5px] border-[#1E293B] text-slate-900 font-[family-name:var(--font-display)] font-extrabold text-sm shadow-[0_3px_0_rgba(15,23,42,0.3)] active:translate-y-0.5 cursor-pointer whitespace-nowrap"
                      >
                        <SkipForward className="w-4 h-4 stroke-[2.5]" />
                        <span>Skip Vote</span>
                      </button>
                    )
                  ) : (
                    <span className="text-xs font-bold text-slate-800">
                      {!me.alive
                        ? 'Ghosts cannot vote.'
                        : hasVoted
                          ? 'Your vote is locked in.'
                          : room.phase === 'MEETING_DISCUSS'
                            ? 'Read crew reports — voting opens soon...'
                            : 'Tallying votes...'}
                    </span>
                  )}

                  {/* Progress count */}
                  {!showResults && (
                    <span className="text-xs font-mono font-bold text-slate-700 tabular-nums">
                      · {meeting.votedIds.length}/{livingPlayers.length} voted
                    </span>
                  )}
                </div>

                {/* Skipped Voters Revealed with Mini Crewmate Portraits */}
                {showResults && (votersByTarget['SKIP']?.length ?? 0) > 0 && (
                  <div className="flex items-center gap-1.5 bg-[#E2EBF3] border-2 border-[#334155]/60 rounded-xl px-3 py-1">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700 mr-1">
                      Skipped
                    </span>
                    {votersByTarget['SKIP'].map((v) => (
                      <span key={v.id} title={`${v.name} skipped`}>
                        <CrewmateAvatar colorIndex={v.colorIndex} hat={v.hat} size={22} />
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Authentic Among Us Speech-Card Meeting Chat */}
            <div className="lg:col-span-5 xl:col-span-4 flex flex-col bg-[#D5E1EC] border-t-[3px] lg:border-t-0 lg:border-l-[3px] border-[#1E293B] min-h-0">
              <div className="px-4 py-2.5 bg-[#2A3B50] border-b-2 border-[#1E293B] text-xs font-extrabold uppercase tracking-wider text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-sky-300" />
                  Crew Discussion
                </span>
                <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                  {!me.alive ? 'Ghost Channel' : `${chatMessages.length} msgs`}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                {chatMessages.map((msg) => {
                  const isMine = msg.senderId === me.id;
                  const senderPlayer = room.players.find((p) => p.id === msg.senderId);
                  const showSenderImp =
                    me.role === 'IMPOSTOR' && senderPlayer?.role === 'IMPOSTOR';

                  if (msg.isSystem) {
                    return (
                      <div
                        key={msg.id}
                        className="rounded-xl px-3 py-2 bg-[#FEF3C7] border-2 border-[#B45309]/70 text-[#78350F] text-xs font-bold text-center shadow-xs"
                      >
                        {msg.text}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl px-3 py-2 border-2 flex items-start gap-2.5 shadow-[0_2px_0_rgba(15,23,42,0.14)] ${
                        msg.isGhost
                          ? 'bg-[#E0F2FE]/90 border-[#0369A1]/60 text-slate-900'
                          : isMine
                            ? 'bg-[#EFF6FF] border-[#0284C7] text-slate-900'
                            : 'bg-white border-[#1E293B]/75 text-slate-900'
                      }`}
                    >
                      <div className="shrink-0 mt-0.5">
                        <CrewmateAvatar
                          colorIndex={msg.colorIndex}
                          hat={senderPlayer?.hat || 'none'}
                          size={30}
                          isGhost={msg.isGhost}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5 leading-tight">
                          <span
                            className={`text-xs font-black truncate ${
                              showSenderImp ? 'text-red-600' : 'text-slate-950'
                            }`}
                          >
                            {msg.senderName}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            {CREW_COLORS[msg.colorIndex]?.name}
                            {msg.isGhost ? ' · Ghost' : ''}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 leading-snug break-words mt-0.5">
                          {msg.text}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim()) return;
                  onSendChat(chatInput);
                  setChatInput('');
                }}
                className="p-2.5 bg-[#C5D5E4] border-t-2 border-[#1E293B]/35 flex items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={140}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={me.alive ? 'Tell the crew what you saw...' : 'Chat with ghosts...'}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border-2 border-[#1E293B]/80 text-slate-950 placeholder:text-slate-500 text-xs font-semibold focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="submit"
                  className="w-9 h-9 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] border-2 border-[#0F172A] text-white flex items-center justify-center shadow-[0_2px_0_#0F172A] active:translate-y-0.5 cursor-pointer shrink-0"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Right Tablet Bezel Physical Home Button */}
        <div className="hidden md:flex flex-col items-center justify-center w-6 shrink-0">
          <span className="w-5 h-5 rounded-full bg-[#334155] border-2 border-[#0F172A] shadow-inner" />
        </div>
      </div>
    </div>
  );
}
