import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Camera,
  Check,
  DoorClosed,
  LogOut,
  Map as MapIcon,
  Play,
  Settings2,
  Shield,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { SkeldRenderer, type RenderPlayer } from '../game/skeldRenderer';
import { getTransport, type TransportMode } from '../game/transport';
import { soundEngine } from '../game/sound';
import {
  BASE_PLAYER_SPEED,
  KILL_RANGE,
  PLAYER_RADIUS,
  PROTECT_RANGE,
  REPORT_RANGE,
  USE_RANGE,
  VENT_RANGE,
} from '../shared/constants';
import {
  ADMIN_MAP_CONSOLE,
  EMERGENCY_BUTTON_POS,
  getRoomNameAt,
  LOBBY_LAPTOP,
  resolveMovement,
  SABOTAGE_CONSOLES,
  SECURITY_CAMERAS,
  SECURITY_CAMS_CONSOLE,
  SKELD_ROOMS,
  SKELD_VENTS,
} from '../shared/mapData';
import type {
  ChatMessage,
  DoorZoneId,
  GameSettings,
  HatId,
  KillEventPayload,
  RoomPublicState,
  SabotageType,
  TickBroadcast,
  WorldKillFxPayload,
} from '../shared/types';
import { CutsceneOverlays, getSubRoleLabel, KillCutsceneOverlay } from './CutsceneOverlays';
import { LobbyPanel, ROLE_PREF_OPTIONS } from './LobbyPanel';
import { MapOverlay } from './MapOverlay';
import { MeetingModal } from './MeetingModal';
import { ShapeshiftModal, VitalsModal } from './RoleAbilityModals';
import { TaskModal, type ActiveTaskModalTarget } from './TaskModal';

interface GameViewProps {
  room: RoomPublicState;
  myId: string;
  transportMode: TransportMode;
  pingMs: number;
  chatMessages: ChatMessage[];
  killEvent: KillEventPayload | null;
  shieldBanner: { targetName: string; isTarget: boolean } | null;
  startError: string | null;
  onLeaveRoom: () => void;
  onCustomize: (data: { name?: string; colorIndex?: number; hat?: HatId }) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onAddBot: () => void;
  onRemoveBot: (botId?: string) => void;
  onFillBots: (targetTotal: number) => void;
  onStartGame: () => void;
  onReturnLobby: () => void;
}

interface SmoothEntity {
  renderX: number;
  renderY: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  isMoving: boolean;
  inVent: boolean;
  scanning: boolean;
  walkPhase: number;
}

interface NearbyState {
  taskId: string | null;
  taskLabel: string | null;
  sabotageConsoleId: string | null;
  sabotageLabel: string | null;
  special: 'EMERGENCY' | 'ADMIN' | 'CAMERAS' | 'LAPTOP' | null;
  canReport: boolean;
  killTargetId: string | null;
  protectTargetId: string | null;
  canVent: boolean;
}

const EMPTY_NEARBY: NearbyState = {
  taskId: null,
  taskLabel: null,
  sabotageConsoleId: null,
  sabotageLabel: null,
  special: null,
  canReport: false,
  killTargetId: null,
  protectTargetId: null,
  canVent: false,
};

export function GameView({
  room,
  myId,
  transportMode,
  pingMs,
  chatMessages,
  killEvent,
  shieldBanner,
  startError,
  onLeaveRoom,
  onCustomize,
  onUpdateSettings,
  onAddBot,
  onRemoveBot,
  onFillBots,
  onStartGame,
  onReturnLobby,
}: GameViewProps) {
  const socket = getTransport();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<SkeldRenderer | null>(null);

  const [muted, setMuted] = useState(soundEngine.muted);
  const [showLobbyPanel, setShowLobbyPanel] = useState(false);
  const [lobbyPanelTab, setLobbyPanelTab] = useState<'CREW' | 'CUSTOMIZE' | 'RULES'>('CUSTOMIZE');
  const [mapMode, setMapMode] = useState<'CREW' | 'SABOTAGE' | 'ADMIN' | null>(null);
  const [activeTaskModal, setActiveTaskModal] = useState<ActiveTaskModalTarget | null>(null);
  const [viewingCam, setViewingCam] = useState<number | null>(null);
  const [showVitals, setShowVitals] = useState(false);
  const [showShapeshift, setShowShapeshift] = useState(false);
  const [liveKillCd, setLiveKillCd] = useState(0);
  const [liveAbilityCd, setLiveAbilityCd] = useState(0);
  const [liveAbilityRem, setLiveAbilityRem] = useState(0);
  const [liveVitalsBat, setLiveVitalsBat] = useState(15);
  const [currentRoomLabel, setCurrentRoomLabel] = useState('Cafeteria');
  const [nearby, setNearby] = useState<NearbyState>(EMPTY_NEARBY);

  // Refs synced immediately so the 60fps requestAnimationFrame loop NEVER restarts or re-allocates!
  const roomRef = useRef(room);
  roomRef.current = room;
  const activeTaskModalRef = useRef(activeTaskModal);
  activeTaskModalRef.current = activeTaskModal;
  const showLobbyPanelRef = useRef(showLobbyPanel);
  showLobbyPanelRef.current = showLobbyPanel;
  const mapModeRef = useRef(mapMode);
  mapModeRef.current = mapMode;
  const viewingCamRef = useRef(viewingCam);
  viewingCamRef.current = viewingCam;
  const showVitalsRef = useRef(showVitals);
  showVitalsRef.current = showVitals;
  const showShapeshiftRef = useRef(showShapeshift);
  showShapeshiftRef.current = showShapeshift;
  const nearbyRef = useRef(nearby);
  nearbyRef.current = nearby;

  // Canvas dimensions tracked via ResizeObserver (zero getBoundingClientRect() reflows per frame!)
  const canvasSizeRef = useRef({ w: 1280, h: 720, dpr: 1 });

  const entitiesRef = useRef<Map<string, SmoothEntity>>(new Map());
  const keysRef = useRef<Set<string>>(new Set());
  const joyVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerMoveRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const seqRef = useRef(0);
  const lastSendRef = useRef(0);
  const lastWasMovingRef = useRef(false);

  const me = useMemo(
    () => room.players.find((p) => p.id === myId) ?? room.players[0],
    [room.players, myId]
  );

  // Track canvas size cleanly via ResizeObserver with capped DPR (1.5x max for blazing Canvas 2D fps)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncSize = () => {
      const w = Math.max(1, Math.floor(canvas.clientWidth));
      const h = Math.max(1, Math.floor(canvas.clientHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvasSizeRef.current = { w, h, dpr };
      const bw = Math.floor(w * dpr);
      const bh = Math.floor(h * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  // Close overlays automatically on phase change
  useEffect(() => {
    if (room.phase !== 'PLAYING') {
      setActiveTaskModal(null);
      setMapMode(null);
      setShowShapeshift(false);
      if (showVitalsRef.current) {
        setShowVitals(false);
        socket.emit('player:vitals', false);
      }
      if (viewingCamRef.current !== null) {
        setViewingCam(null);
        socket.emit('player:cameras', false);
      }
    }
    if (room.phase !== 'LOBBY') {
      setShowLobbyPanel(false);
    }
  }, [room.phase, socket]);

  // Listen for live in-world kill impact FX (rendered for killer & nearby eyewitnesses in LOS)
  useEffect(() => {
    const onWorldKillFx = (fx: WorldKillFxPayload) => {
      const localEnt = entitiesRef.current.get(myId);
      const isClose = localEnt ? Math.hypot(localEnt.renderX - fx.x, localEnt.renderY - fx.y) <= 240 : false;
      rendererRef.current?.triggerKillFx(fx, isClose);
    };
    socket.on('world:killFx', onWorldKillFx);
    return () => {
      socket.off('world:killFx', onWorldKillFx);
    };
  }, [myId, socket]);

  // Smooth local countdown ticker for Special Role timers & Scientist battery
  useEffect(() => {
    if (!me) return;
    setLiveAbilityCd(Math.ceil(me.abilityCooldown));
    setLiveVitalsBat(me.vitalsBattery);
    const id = setInterval(() => {
      const p = roomRef.current.players.find((pl) => pl.id === myId);
      if (!p || roomRef.current.phase !== 'PLAYING') return;
      if (!p.inVent && !p.shapeshiftTargetId) {
        setLiveAbilityCd((prev) => Math.max(0, prev - 0.25));
      }
      if (p.abilityActiveUntil > 0) {
        const rem = Math.max(0, Math.ceil((p.abilityActiveUntil - Date.now()) / 1000));
        setLiveAbilityRem(rem);
      } else {
        setLiveAbilityRem(0);
      }
      if (showVitalsRef.current) {
        setLiveVitalsBat((prev) => {
          const next = Math.max(0, prev - 0.25);
          if (next <= 0) {
            setShowVitals(false);
            socket.emit('player:vitals', false);
          }
          return next;
        });
      }
    }, 250);
    return () => clearInterval(id);
  }, [me?.abilityCooldown, me?.abilityActiveUntil, me?.vitalsBattery, me?.inVent, me?.shapeshiftTargetId, myId, socket]);

  // Seed / sync entities when full room:state arrives
  useEffect(() => {
    const map = entitiesRef.current;
    const activeIds = new Set<string>();
    for (const p of room.players) {
      activeIds.add(p.id);
      const existing = map.get(p.id);
      if (!existing) {
        map.set(p.id, {
          renderX: p.x,
          renderY: p.y,
          targetX: p.x,
          targetY: p.y,
          vx: p.vx,
          vy: p.vy,
          facing: p.facing,
          isMoving: p.isMoving,
          inVent: p.inVent,
          scanning: p.scanning,
          walkPhase: Math.random() * Math.PI * 2,
        });
      } else {
        existing.targetX = p.x;
        existing.targetY = p.y;
        existing.inVent = p.inVent;
        existing.scanning = p.scanning;
        if (Math.hypot(p.x - existing.renderX, p.y - existing.renderY) > 130) {
          existing.renderX = p.x;
          existing.renderY = p.y;
        }
      }
    }
    for (const id of Array.from(map.keys())) {
      if (!activeIds.has(id)) map.delete(id);
    }
    if (me) setLiveKillCd(Math.ceil(me.killCooldown));
  }, [room.players, room.phase, me]);

  // Listen to compact 30Hz tuple game:tick broadcasts
  useEffect(() => {
    const onTick = (tick: TickBroadcast) => {
      const map = entitiesRef.current;
      for (let i = 0; i < tick.p.length; i++) {
        const tuple = tick.p[i];
        const id = tuple[0];
        const x = tuple[1];
        const y = tuple[2];
        const vx = tuple[3];
        const vy = tuple[4];
        const flags = tuple[5];
        const kcTenths = tuple[6];

        const facing: 1 | -1 = (flags & 1) !== 0 ? 1 : -1;
        const moving = (flags & 2) !== 0;
        const inVent = (flags & 4) !== 0;
        const scanning = (flags & 8) !== 0;

        const ent = map.get(id);
        if (!ent) continue;

        if (id === myId) {
          const roundedKc = Math.ceil(kcTenths / 10);
          setLiveKillCd((prev) => (prev === roundedKc ? prev : roundedKc));
          ent.inVent = inVent;
          ent.scanning = scanning;
          const drift = Math.hypot(x - ent.renderX, y - ent.renderY);
          if (drift > 72) {
            ent.renderX = x;
            ent.renderY = y;
          } else if (drift > 28 && !lastWasMovingRef.current) {
            ent.renderX += (x - ent.renderX) * 0.35;
            ent.renderY += (y - ent.renderY) * 0.35;
          }
        } else {
          // Slight velocity look-ahead compensates for half a server tick (~16ms) for silky motion
          ent.targetX = x + vx * 0.018;
          ent.targetY = y + vy * 0.018;
          ent.vx = vx;
          ent.vy = vy;
          ent.facing = facing;
          ent.isMoving = moving;
          ent.inVent = inVent;
          ent.scanning = scanning;
        }
      }
    };

    socket.on('game:tick', onTick);
    return () => {
      socket.off('game:tick', onTick);
    };
  }, [socket, myId]);

  // Action handlers
  const triggerUseAction = useCallback(() => {
    const r = roomRef.current;
    const nb = nearbyRef.current;
    const player = r.players.find((p) => p.id === myId);
    if (!player) return;

    if (r.phase === 'LOBBY') {
      if (nb.special === 'LAPTOP') {
        soundEngine.play('click');
        setShowLobbyPanel(true);
      }
      return;
    }

    if (r.phase !== 'PLAYING' || player.inVent) return;

    if (nb.sabotageConsoleId && r.sabotage) {
      const sc = SABOTAGE_CONSOLES.find((c) => c.id === nb.sabotageConsoleId);
      if (sc) {
        soundEngine.play('click');
        setActiveTaskModal({
          kind: 'SABOTAGE',
          sabotageType: sc.sabotageType,
          panelKey: sc.panelKey,
          label: sc.label,
        });
        return;
      }
    }

    if (nb.taskId && player.role === 'CREWMATE') {
      const task = player.tasks.find((t) => t.id === nb.taskId && !t.completed);
      if (task) {
        soundEngine.play('click');
        setActiveTaskModal({ kind: 'TASK', task });
        return;
      }
    }

    if (nb.special === 'EMERGENCY' && player.alive) {
      socket.emit('meeting:call', 'EMERGENCY');
      return;
    }

    if (nb.special === 'ADMIN') {
      soundEngine.play('click');
      setMapMode('ADMIN');
      return;
    }

    if (nb.special === 'CAMERAS' && player.alive && r.sabotage?.type !== 'COMMS') {
      soundEngine.play('click');
      setViewingCam(0);
      socket.emit('player:cameras', true);
    }
  }, [myId, socket]);

  const triggerReport = useCallback(() => {
    if (!nearbyRef.current.canReport) return;
    socket.emit('meeting:call', 'REPORT');
  }, [socket]);

  const triggerKill = useCallback(() => {
    const target = nearbyRef.current.killTargetId;
    if (!target || liveKillCd > 0) return;
    socket.emit('player:kill', target);
  }, [liveKillCd, socket]);

  const triggerVent = useCallback(() => {
    const player = roomRef.current.players.find((p) => p.id === myId);
    if (!player) return;
    if (player.subRole === 'ENGINEER' && !player.inVent && liveAbilityCd > 0) return;
    if (!nearbyRef.current.canVent && !player.inVent) return;
    socket.emit('player:ventToggle');
  }, [myId, liveAbilityCd, socket]);

  const triggerShapeshiftAction = useCallback(() => {
    const player = roomRef.current.players.find((p) => p.id === myId);
    if (!player || !player.alive || player.subRole !== 'SHAPESHIFTER' || player.inVent) return;
    if (player.shapeshiftTargetId) {
      socket.emit('player:shapeshift', null);
      return;
    }
    if (liveAbilityCd > 0) return;
    soundEngine.play('click');
    setShowShapeshift((prev) => !prev);
  }, [myId, liveAbilityCd, socket]);

  const triggerVitalsOrProtect = useCallback(() => {
    const player = roomRef.current.players.find((p) => p.id === myId);
    if (!player || roomRef.current.phase !== 'PLAYING') return;
    if (player.alive && player.subRole === 'SCIENTIST') {
      if (showVitalsRef.current) {
        setShowVitals(false);
        socket.emit('player:vitals', false);
      } else if (liveVitalsBat > 0.2) {
        soundEngine.play('click');
        setShowVitals(true);
        socket.emit('player:vitals', true);
      }
      return;
    }
    if (!player.alive && player.subRole === 'GUARDIAN_ANGEL') {
      const target = nearbyRef.current.protectTargetId;
      if (target && liveAbilityCd <= 0) {
        socket.emit('player:protect', target);
      }
    }
  }, [myId, liveAbilityCd, liveVitalsBat, socket]);

  // Keyboard listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const k = e.key.toLowerCase();
      keysRef.current.add(k);

      if (k === 'escape') {
        setActiveTaskModal(null);
        setMapMode(null);
        setShowLobbyPanel(false);
        setShowShapeshift(false);
        if (showVitalsRef.current) {
          setShowVitals(false);
          socket.emit('player:vitals', false);
        }
        if (viewingCamRef.current !== null) {
          setViewingCam(null);
          socket.emit('player:cameras', false);
        }
        return;
      }

      if (activeTaskModalRef.current || showLobbyPanelRef.current || showShapeshiftRef.current) return;

      if (k === 'm' || k === 'tab') {
        if (roomRef.current.phase === 'PLAYING') {
          e.preventDefault();
          setMapMode((prev) => (prev ? null : 'CREW'));
        }
      } else if (k === 'e' || k === ' ') {
        e.preventDefault();
        triggerUseAction();
      } else if (k === 'r') {
        triggerReport();
      } else if (k === 'q') {
        triggerKill();
      } else if (k === 'v') {
        triggerVent();
      } else if (k === 'x') {
        triggerShapeshiftAction();
      } else if (k === 'c') {
        triggerVitalsOrProtect();
      } else if (k === 'f') {
        const player = roomRef.current.players.find((p) => p.id === myId);
        if (player?.role === 'IMPOSTOR' && roomRef.current.phase === 'PLAYING') {
          setMapMode((prev) => (prev === 'SABOTAGE' ? null : 'SABOTAGE'));
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
      pointerMoveRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [myId, socket, triggerUseAction, triggerReport, triggerKill, triggerVent, triggerShapeshiftAction, triggerVitalsOrProtect]);

  // Persistent 60fps/120fps Simulation + Render Loop (NEVER tears down during gameplay!)
  useEffect(() => {
    if (!rendererRef.current) {
      rendererRef.current = new SkeldRenderer();
    }
    let rafId = 0;
    let lastTime = performance.now();
    let nearbyCheckAccum = 0;
    let lastRoomLabel = '';

    const frame = (nowPerf: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowPerf - lastTime) / 1000));
      lastTime = nowPerf;
      const nowMs = Date.now();
      const r = roomRef.current;
      const isLobby = r.phase === 'LOBBY';
      const isPlaying = r.phase === 'PLAYING';
      const canMove =
        (isLobby || isPlaying) &&
        !activeTaskModalRef.current &&
        !showLobbyPanelRef.current &&
        viewingCamRef.current === null &&
        mapModeRef.current !== 'ADMIN';

      const entities = entitiesRef.current;
      const localPlayerState = r.players.find((p) => p.id === myId) ?? null;

      // 1. Local Client-Side Predicted Movement (0ms input lag)
      if (localPlayerState && !localPlayerState.inVent) {
        const localEnt = entities.get(myId);
        if (localEnt) {
          let ix = 0;
          let iy = 0;
          if (canMove) {
            const keys = keysRef.current;
            if (keys.has('w') || keys.has('arrowup')) iy -= 1;
            if (keys.has('s') || keys.has('arrowdown')) iy += 1;
            if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
            if (keys.has('d') || keys.has('arrowright')) ix += 1;
            if (ix === 0 && iy === 0 && (joyVecRef.current.x !== 0 || joyVecRef.current.y !== 0)) {
              ix = joyVecRef.current.x;
              iy = joyVecRef.current.y;
            }
            if (ix === 0 && iy === 0 && pointerMoveRef.current.active) {
              const { w, h } = canvasSizeRef.current;
              const dxp = pointerMoveRef.current.x - w / 2;
              const dyp = pointerMoveRef.current.y - h / 2;
              if (Math.hypot(dxp, dyp) > 22) {
                ix = dxp;
                iy = dyp;
              }
            }
          }

          const mag = Math.hypot(ix, iy);
          const moving = mag > 0.08;
          let vx = 0;
          let vy = 0;

          if (moving) {
            const speed = BASE_PLAYER_SPEED * r.settings.playerSpeed;
            vx = (ix / mag) * speed;
            vy = (iy / mag) * speed;
            const resolved = resolveMovement(
              localEnt.renderX,
              localEnt.renderY,
              vx * dt,
              vy * dt,
              PLAYER_RADIUS,
              isLobby,
              !localPlayerState.alive && !isLobby,
              isLobby ? undefined : r.doors,
              nowMs
            );
            localEnt.renderX = resolved.x;
            localEnt.renderY = resolved.y;
            if (Math.abs(vx) > 2) localEnt.facing = vx >= 0 ? 1 : -1;
            localEnt.walkPhase += dt * 13.5;
          } else if (!localPlayerState.alive && !isLobby) {
            localEnt.walkPhase += dt * 4;
          }

          localEnt.vx = vx;
          localEnt.vy = vy;
          localEnt.isMoving = moving;

          // Send compact movement updates at ~30Hz while moving, immediate emit on stop
          const shouldSend =
            (moving && nowPerf - lastSendRef.current >= 32) ||
            (!moving && lastWasMovingRef.current);
          if (shouldSend) {
            lastSendRef.current = nowPerf;
            seqRef.current += 1;
            socket.emit('player:move', {
              x: Math.round(localEnt.renderX * 10) / 10,
              y: Math.round(localEnt.renderY * 10) / 10,
              vx: Math.round(vx),
              vy: Math.round(vy),
              facing: localEnt.facing,
              moving,
              seq: seqRef.current,
            });
          }
          lastWasMovingRef.current = moving;
        }
      }

      // 2. Silky Smooth Interpolation for Remote Players & Bots
      const lerpFactor = 1 - Math.exp(-20 * dt);
      for (let i = 0; i < r.players.length; i++) {
        const p = r.players[i];
        if (p.id === myId) continue;
        const ent = entities.get(p.id);
        if (!ent) continue;
        ent.renderX += (ent.targetX - ent.renderX) * lerpFactor;
        ent.renderY += (ent.targetY - ent.renderY) * lerpFactor;
        if (ent.isMoving) {
          ent.walkPhase += dt * 13;
        } else if (!p.alive && !isLobby) {
          ent.walkPhase += dt * 4;
        }
      }

      // 3. Throttled Proximity Check (~8Hz) for Context Buttons
      nearbyCheckAccum += dt;
      if (nearbyCheckAccum >= 0.12 && localPlayerState) {
        nearbyCheckAccum = 0;
        const myEnt = entities.get(myId);
        if (myEnt) {
          const px = myEnt.renderX;
          const py = myEnt.renderY;

          const roomName = isLobby ? 'Dropship' : getRoomNameAt(px, py);
          if (roomName !== lastRoomLabel) {
            lastRoomLabel = roomName;
            setCurrentRoomLabel(roomName);
          }

          let taskId: string | null = null;
          let taskLabel: string | null = null;
          let sabotageConsoleId: string | null = null;
          let sabotageLabel: string | null = null;
          let special: 'EMERGENCY' | 'ADMIN' | 'CAMERAS' | 'LAPTOP' | null = null;
          let canReport = false;
          let killTargetId: string | null = null;
          let protectTargetId: string | null = null;
          let canVent = false;

          if (isLobby) {
            if (Math.hypot(px - LOBBY_LAPTOP.x, py - LOBBY_LAPTOP.y) < USE_RANGE + 20) {
              special = 'LAPTOP';
            }
          } else if (isPlaying) {
            if (r.sabotage && localPlayerState.alive) {
              for (const sc of SABOTAGE_CONSOLES) {
                if (sc.sabotageType !== r.sabotage.type) continue;
                if (r.sabotage.type === 'O2' && r.sabotage.o2FixedPanels?.includes(sc.panelKey)) continue;
                if (Math.hypot(px - sc.x, py - sc.y) < USE_RANGE) {
                  sabotageConsoleId = sc.id;
                  sabotageLabel = sc.label;
                  break;
                }
              }
            }

            if (localPlayerState.role === 'CREWMATE') {
              for (const t of localPlayerState.tasks) {
                if (t.completed) continue;
                if (Math.hypot(px - t.x, py - t.y) < USE_RANGE) {
                  taskId = t.id;
                  taskLabel = t.label;
                  break;
                }
              }
            }

            if (localPlayerState.alive && Math.hypot(px - EMERGENCY_BUTTON_POS.x, py - EMERGENCY_BUTTON_POS.y) < USE_RANGE + 15) {
              special = 'EMERGENCY';
            } else if (Math.hypot(px - ADMIN_MAP_CONSOLE.x, py - ADMIN_MAP_CONSOLE.y) < USE_RANGE + 15) {
              special = 'ADMIN';
            } else if (localPlayerState.alive && Math.hypot(px - SECURITY_CAMS_CONSOLE.x, py - SECURITY_CAMS_CONSOLE.y) < USE_RANGE) {
              special = 'CAMERAS';
            }

            if (localPlayerState.alive && !localPlayerState.inVent) {
              for (const b of r.bodies) {
                if (!b.reported && Math.hypot(px - b.x, py - b.y) <= REPORT_RANGE) {
                  canReport = true;
                  break;
                }
              }
            }

            // Vents available to Impostors AND Engineers!
            if (localPlayerState.alive && (localPlayerState.role === 'IMPOSTOR' || localPlayerState.subRole === 'ENGINEER')) {
              for (const v of SKELD_VENTS) {
                if (Math.hypot(px - v.x, py - v.y) <= VENT_RANGE) {
                  canVent = true;
                  break;
                }
              }
            }

            if (localPlayerState.alive && localPlayerState.role === 'IMPOSTOR' && !localPlayerState.inVent) {
              let bestD = KILL_RANGE;
              for (const other of r.players) {
                if (other.id === myId || !other.alive || other.role === 'IMPOSTOR') continue;
                const oEnt = entities.get(other.id);
                const ox = oEnt?.renderX ?? other.x;
                const oy = oEnt?.renderY ?? other.y;
                const d = Math.hypot(px - ox, py - oy);
                if (d <= bestD) {
                  bestD = d;
                  killTargetId = other.id;
                }
              }
            }

            // Guardian Angel ghost can protect any living Crewmate nearby
            if (!localPlayerState.alive && localPlayerState.subRole === 'GUARDIAN_ANGEL') {
              let bestD = PROTECT_RANGE;
              for (const other of r.players) {
                if (other.id === myId || !other.alive) continue;
                const oEnt = entities.get(other.id);
                const ox = oEnt?.renderX ?? other.x;
                const oy = oEnt?.renderY ?? other.y;
                const d = Math.hypot(px - ox, py - oy);
                if (d <= bestD) {
                  bestD = d;
                  protectTargetId = other.id;
                }
              }
            }
          }

          const prev = nearbyRef.current;
          if (
            prev.taskId !== taskId ||
            prev.sabotageConsoleId !== sabotageConsoleId ||
            prev.special !== special ||
            prev.canReport !== canReport ||
            prev.killTargetId !== killTargetId ||
            prev.protectTargetId !== protectTargetId ||
            prev.canVent !== canVent
          ) {
            const nextNearby: NearbyState = {
              taskId,
              taskLabel,
              sabotageConsoleId,
              sabotageLabel,
              special,
              canReport,
              killTargetId,
              protectTargetId,
              canVent,
            };
            nearbyRef.current = nextNearby;
            setNearby(nextNearby);
          }
        }
      }

      // 4. Render World Canvas (zero layout reflows!)
      const canvas = canvasRef.current;
      if (canvas && rendererRef.current) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const { w, h, dpr } = canvasSizeRef.current;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const renderPlayers: RenderPlayer[] = r.players.map((p) => {
            const ent = entities.get(p.id);
            return {
              ...p,
              renderX: ent?.renderX ?? p.x,
              renderY: ent?.renderY ?? p.y,
              facing: ent?.facing ?? p.facing,
              isMoving: ent?.isMoving ?? p.isMoving,
              inVent: ent?.inVent ?? p.inVent,
              scanning: ent?.scanning ?? p.scanning,
              walkPhase: ent?.walkPhase ?? 0,
            };
          });
          const localRP = renderPlayers.find((p) => p.id === myId) ?? null;

          const baseVision =
            localRP?.role === 'IMPOSTOR' ? r.settings.impostorVision : r.settings.crewVision;
          const effVision =
            localRP?.role === 'CREWMATE' && r.sabotage?.type === 'LIGHTS'
              ? Math.max(140, baseVision * 0.42)
              : baseVision;

          const nb = nearbyRef.current;
          rendererRef.current.render({
            ctx,
            width: w,
            height: h,
            timeSec: nowPerf / 1000,
            nowMs,
            dt,
            isLobby,
            localPlayer: localRP,
            players: renderPlayers,
            bodies: r.bodies,
            shapeshiftEvidence: r.shapeshiftEvidence,
            sabotage: r.sabotage,
            doors: r.doors,
            camerasInUse: r.camerasInUse,
            viewingCameraIndex: viewingCamRef.current,
            visionRadius: effVision,
            highlightedTaskId: nb.taskId,
            highlightedSabotageId: nb.sabotageConsoleId,
            highlightedSpecial: nb.special,
          });
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [myId, socket]);

  const connectedVents = useMemo(() => {
    if (!me?.inVent || !me.ventId) return [];
    const curr = SKELD_VENTS.find((v) => v.id === me.ventId);
    if (!curr) return [];
    return curr.links
      .map((id) => SKELD_VENTS.find((v) => v.id === id))
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
  }, [me?.inVent, me?.ventId]);

  const taskPct =
    room.taskProgress.total > 0
      ? Math.round((room.taskProgress.completed / room.taskProgress.total) * 100)
      : 0;

  const isLobby = room.phase === 'LOBBY';
  const isPlaying = room.phase === 'PLAYING';
  const commsSabotaged = room.sabotage?.type === 'COMMS';

  const useButtonActive =
    Boolean(nearby.sabotageConsoleId) ||
    Boolean(nearby.taskId) ||
    Boolean(nearby.special);

  const useButtonLabel = nearby.sabotageConsoleId
    ? 'FIX'
    : nearby.taskId
      ? 'TASK'
      : nearby.special === 'EMERGENCY'
        ? 'MEETING'
        : nearby.special === 'ADMIN'
          ? 'ADMIN'
          : nearby.special === 'CAMERAS'
            ? 'CAMS'
            : nearby.special === 'LAPTOP'
              ? 'CUSTOMIZE'
              : 'USE';

  const humanCount = room.players.filter((p) => !p.isBot).length;
  const botCount = room.players.filter((p) => p.isBot).length;
  const isSoloWithBots = humanCount === 1 && botCount > 0;
  const selectedRoleLabel =
    ROLE_PREF_OPTIONS.find((o) => o.id === room.settings.soloRolePreference)?.label ?? 'Random';

  const handleCloseTaskModal = useCallback(() => setActiveTaskModal(null), []);
  const handleCompleteTask = useCallback(
    (taskId: string) => socket.emit('task:complete', taskId),
    [socket]
  );
  const handleSetScanning = useCallback(
    (scanning: boolean) => socket.emit('player:scan', scanning),
    [socket]
  );
  const handleFixSabotage = useCallback(
    (payload: { type: SabotageType; switchIndex?: number; panelKey?: string; holding?: boolean }) =>
      socket.emit('sabotage:fix', payload),
    [socket]
  );

  if (!me) return null;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#060A13] select-none">
      {/* Main 60fps Canvas (supports both WASD/Arrows AND hold-click steering!) */}
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          pointerMoveRef.current = { active: true, x: e.clientX - rect.left, y: e.clientY - rect.top };
        }}
        onPointerMove={(e) => {
          if (!pointerMoveRef.current.active) return;
          const rect = e.currentTarget.getBoundingClientRect();
          pointerMoveRef.current.x = e.clientX - rect.left;
          pointerMoveRef.current.y = e.clientY - rect.top;
        }}
        onPointerUp={() => {
          pointerMoveRef.current.active = false;
        }}
        onPointerLeave={() => {
          pointerMoveRef.current.active = false;
        }}
        onPointerCancel={() => {
          pointerMoveRef.current.active = false;
        }}
        className="w-full h-full block touch-none"
      />

      {/* TOP-LEFT HUD */}
      <div className="pointer-events-none fixed top-3 left-3 z-20 flex flex-col gap-2.5 max-w-xs">
        {isPlaying && (
          <>
            <div className="bg-[#0B1220]/90 border border-slate-700/90 rounded-xl px-3.5 py-2.5 shadow-lg">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-200 mb-1.5">
                <span>TOTAL TASKS COMPLETED</span>
                {!commsSabotaged && (
                  <span className="font-mono text-emerald-400 tabular-nums">{taskPct}%</span>
                )}
              </div>
              <div className="w-56 h-3.5 rounded bg-slate-900 border border-slate-700 overflow-hidden relative">
                {commsSabotaged ? (
                  <div className="w-full h-full bg-red-900/60 flex items-center justify-center text-[9px] font-mono text-red-200">
                    COMMS SABOTAGED
                  </div>
                ) : (
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${taskPct}%` }}
                  />
                )}
              </div>
            </div>

            {room.sabotage && (
              <div className="bg-red-950/90 border border-red-500 rounded-xl px-3.5 py-2.5 text-xs text-red-100 shadow-lg flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 animate-pulse" />
                <div className="font-bold text-red-200">
                  {room.sabotage.type === 'LIGHTS'
                    ? 'Fix Lights in Electrical'
                    : room.sabotage.type === 'REACTOR'
                      ? `Reactor Meltdown · ${Math.ceil(room.sabotage.timeRemaining)}s`
                      : room.sabotage.type === 'O2'
                        ? `Oxygen Depleted · ${Math.ceil(room.sabotage.timeRemaining)}s`
                        : 'Communications Sabotaged'}
                </div>
              </div>
            )}

            <div className="bg-[#0B1220]/82 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs shadow-lg">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className={`font-bold ${
                    me.role === 'IMPOSTOR' ? 'text-red-400' : 'text-sky-300'
                  }`}
                >
                  {me.role === 'IMPOSTOR'
                    ? 'Fake Tasks (Impostor)'
                    : me.alive
                      ? 'Your Tasks'
                      : 'Ghost Tasks'}
                  {me.subRole !== 'NONE' && (
                    <span className="text-amber-300"> · {getSubRoleLabel(me.subRole)}</span>
                  )}
                </span>
              </div>
              {commsSabotaged ? (
                <p className="text-red-300/90 text-[11px]">Signal disrupted. Fix Comms to view tasks.</p>
              ) : (
                <ul className="space-y-1">
                  {me.tasks.map((t) => (
                    <li
                      key={t.id}
                      className={`flex items-center justify-between gap-2 text-[11px] ${
                        t.completed ? 'text-emerald-400 line-through opacity-75' : 'text-slate-200'
                      }`}
                    >
                      <span className="truncate">
                        {t.roomName}: {t.label}
                      </span>
                      {t.completed && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {isLobby && (
          <div className="pointer-events-auto bg-[#0B1220]/90 border border-slate-700/90 rounded-xl px-4 py-3 shadow-lg flex flex-col gap-1">
            <div className="text-xs font-bold text-white">
              The Skeld · Public Dropship
            </div>
            <div className="text-xs text-slate-300 tabular-nums">
              {room.players.length}/{room.settings.maxPlayers} Aboard · {humanCount}{' '}
              {humanCount === 1 ? 'Human' : 'Humans'} · {botCount === 0 ? 'No Bots' : `${botCount} Bots`}
            </div>
            {isSoloWithBots && (
              <div className="text-xs text-amber-300 font-semibold">
                Your Role: {selectedRoleLabel}
              </div>
            )}
          </div>
        )}
      </div>

      {/* TOP-RIGHT HUD */}
      <div className="fixed top-3 right-3 z-20 flex items-center gap-2">
        <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B1220]/85 border border-slate-700/80 text-xs font-mono text-slate-300 tabular-nums">
          <span>{currentRoomLabel}</span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-400">{transportMode === 'static' ? 'Local' : `${pingMs}ms`}</span>
        </div>

        {isPlaying && (
          <button
            type="button"
            onClick={() => setMapMode((prev) => (prev === 'CREW' ? null : 'CREW'))}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B1220]/90 hover:bg-slate-800 border border-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
            title="Toggle Map (M)"
          >
            <MapIcon className="w-4 h-4 text-sky-400" />
            <span className="hidden sm:inline">Map</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.muted = !soundEngine.muted;
            setMuted(soundEngine.muted);
          }}
          className="p-2 rounded-lg bg-[#0B1220]/90 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          title={muted ? 'Unmute Sound' : 'Mute Sound'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
        </button>

        <button
          type="button"
          onClick={onLeaveRoom}
          className="p-2 rounded-lg bg-[#0B1220]/90 hover:bg-red-950 border border-slate-700 hover:border-red-700 text-slate-200 cursor-pointer"
          title="Leave Ship"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>

      {/* BOTTOM-CENTER: LOBBY CONTROLS */}
      {isLobby && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-[#0B1220]/92 border border-slate-700 rounded-xl px-4 py-2.5 shadow-2xl">
          <button
            type="button"
            onClick={() => {
              setLobbyPanelTab('CUSTOMIZE');
              setShowLobbyPanel(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4 text-sky-400" />
            <span>Customize &amp; Rules</span>
          </button>

          {me.isHost && (
            <>
              <button
                type="button"
                disabled={room.players.length >= room.settings.maxPlayers}
                onClick={onAddBot}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 disabled:opacity-40 text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-4 h-4" />
                <span>+ Add Bot</span>
              </button>

              {room.players.length < 6 && (
                <button
                  type="button"
                  onClick={() => onFillBots(6)}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Fill to 6
                </button>
              )}

              {isSoloWithBots && (
                <button
                  type="button"
                  onClick={() => {
                    setLobbyPanelTab('RULES');
                    setShowLobbyPanel(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Role: {selectedRoleLabel}</span>
                </button>
              )}

              <button
                type="button"
                disabled={room.players.length < 4}
                onClick={onStartGame}
                className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Game ({room.players.length}/{room.settings.maxPlayers})</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Vent Travel Bar (Impostor + Engineer) */}
      {isPlaying && me.inVent && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-2 rounded-xl px-4 py-2.5 shadow-2xl border ${
            me.subRole === 'ENGINEER'
              ? 'bg-[#081A22]/95 border-cyan-400/80'
              : 'bg-[#1A0D10]/95 border-red-600/80'
          }`}
        >
          <span
            className={`text-xs font-bold mr-1 font-mono tabular-nums ${
              me.subRole === 'ENGINEER' ? 'text-cyan-300' : 'text-red-400'
            }`}
          >
            {me.subRole === 'ENGINEER' ? `ENGINEER VENT · ${liveAbilityRem}s` : 'IN VENT:'}
          </span>
          {connectedVents.map((v) => {
            const roomName = SKELD_ROOMS.find((rm) => rm.id === v.roomId)?.name ?? 'Hallway';
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => socket.emit('player:ventMove', v.id)}
                className={`px-3.5 py-1.5 rounded-lg text-white font-semibold text-xs cursor-pointer whitespace-nowrap ${
                  me.subRole === 'ENGINEER'
                    ? 'bg-cyan-600 hover:bg-cyan-500'
                    : 'bg-red-600 hover:bg-red-500'
                }`}
              >
                Jump to {roomName}
              </button>
            );
          })}
          <button
            type="button"
            onClick={triggerVent}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs cursor-pointer"
          >
            Exit Vent (V)
          </button>
        </div>
      )}

      {/* Security Cameras Switcher */}
      {isPlaying && viewingCam !== null && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2 bg-[#07111C]/95 border-2 border-sky-500/80 rounded-xl px-4 py-3 shadow-2xl">
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-red-400 mr-2">
            <Camera className="w-4 h-4" />
            <span>REC · {SECURITY_CAMERAS[viewingCam]?.label}</span>
          </div>
          {SECURITY_CAMERAS.map((cam, idx) => (
            <button
              key={cam.id}
              type="button"
              onClick={() => setViewingCam(idx)}
              className={`px-3 py-1.5 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                viewingCam === idx
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              CAM 0{idx + 1}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setViewingCam(null);
              socket.emit('player:cameras', false);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs cursor-pointer"
          >
            Exit Cams
          </button>
        </div>
      )}

      {/* Touch D-Pad for Mobile */}
      {(isLobby || isPlaying) && viewingCam === null && (
        <div className="fixed bottom-5 left-5 z-20 grid grid-cols-3 gap-1.5 sm:hidden">
          <div />
          <TouchPadButton label="▲" onVec={(active) => (joyVecRef.current = active ? { x: 0, y: -1 } : { x: 0, y: 0 })} />
          <div />
          <TouchPadButton label="◀" onVec={(active) => (joyVecRef.current = active ? { x: -1, y: 0 } : { x: 0, y: 0 })} />
          <TouchPadButton label="▼" onVec={(active) => (joyVecRef.current = active ? { x: 0, y: 1 } : { x: 0, y: 0 })} />
          <TouchPadButton label="▶" onVec={(active) => (joyVecRef.current = active ? { x: 1, y: 0 } : { x: 0, y: 0 })} />
        </div>
      )}

      {/* BOTTOM-RIGHT ACTION BUTTONS */}
      {(isLobby || isPlaying) && viewingCam === null && (
        <div className="fixed bottom-5 right-5 z-20 flex items-end gap-2.5 sm:gap-3">
          {isPlaying && me.role === 'IMPOSTOR' && (
            <>
              <ActionCircleButton
                label="SABOTAGE"
                hotkey="F"
                active={true}
                variant="danger"
                icon={<DoorClosed className="w-6 h-6" />}
                onClick={() => setMapMode((prev) => (prev === 'SABOTAGE' ? null : 'SABOTAGE'))}
              />
              {me.alive && me.subRole === 'SHAPESHIFTER' && (
                <ActionCircleButton
                  label={
                    me.shapeshiftTargetId
                      ? `UNSHIFT ${liveAbilityRem > 0 ? `${liveAbilityRem}s` : ''}`
                      : liveAbilityCd > 0
                        ? `${Math.ceil(liveAbilityCd)}s`
                        : 'SHIFT'
                  }
                  hotkey="X"
                  active={!me.inVent && (Boolean(me.shapeshiftTargetId) || liveAbilityCd <= 0)}
                  variant="special"
                  icon={<Sparkles className="w-6 h-6" />}
                  onClick={triggerShapeshiftAction}
                />
              )}
              {me.alive && (
                <>
                  <ActionCircleButton
                    label={me.inVent ? 'EXIT' : 'VENT'}
                    hotkey="V"
                    active={nearby.canVent || me.inVent}
                    variant="danger"
                    icon={<Wrench className="w-6 h-6" />}
                    onClick={triggerVent}
                  />
                  <ActionCircleButton
                    label={liveKillCd > 0 ? `${liveKillCd}s` : 'KILL'}
                    hotkey="Q"
                    active={Boolean(nearby.killTargetId) && liveKillCd <= 0}
                    variant="kill"
                    icon={<Skull className="w-7 h-7" />}
                    onClick={triggerKill}
                  />
                </>
              )}
            </>
          )}

          {/* Special Crewmate Role Abilities: Engineer Vent, Scientist Vitals, Guardian Angel Protect */}
          {isPlaying && me.alive && me.subRole === 'ENGINEER' && (
            <ActionCircleButton
              label={
                me.inVent
                  ? `EXIT ${liveAbilityRem > 0 ? `${liveAbilityRem}s` : ''}`
                  : liveAbilityCd > 0
                    ? `${Math.ceil(liveAbilityCd)}s`
                    : 'VENT'
              }
              hotkey="V"
              active={me.inVent || (nearby.canVent && liveAbilityCd <= 0)}
              variant="special"
              icon={<Wrench className="w-6 h-6" />}
              onClick={triggerVent}
            />
          )}

          {isPlaying && me.alive && me.subRole === 'SCIENTIST' && (
            <ActionCircleButton
              label={liveVitalsBat > 0.2 ? `VITALS ${Math.ceil(liveVitalsBat)}s` : 'EMPTY'}
              hotkey="C"
              active={showVitals || liveVitalsBat > 0.2}
              variant="special"
              icon={<Activity className="w-6 h-6" />}
              onClick={triggerVitalsOrProtect}
            />
          )}

          {isPlaying && !me.alive && me.subRole === 'GUARDIAN_ANGEL' && (
            <ActionCircleButton
              label={liveAbilityCd > 0 ? `${Math.ceil(liveAbilityCd)}s` : 'PROTECT'}
              hotkey="C"
              active={Boolean(nearby.protectTargetId) && liveAbilityCd <= 0}
              variant="special"
              icon={<Shield className="w-6 h-6" />}
              onClick={triggerVitalsOrProtect}
            />
          )}

          {isPlaying && me.alive && (
            <ActionCircleButton
              label="REPORT"
              hotkey="R"
              active={nearby.canReport}
              variant="warn"
              icon={<AlertTriangle className="w-6 h-6" />}
              onClick={triggerReport}
            />
          )}

          <ActionCircleButton
            label={useButtonLabel}
            hotkey="E"
            active={useButtonActive}
            variant="primary"
            icon={<Wrench className="w-6 h-6" />}
            onClick={triggerUseAction}
          />
        </div>
      )}

      {/* Guardian Angel Shield Blocked Toast */}
      {shieldBanner && isPlaying && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
          <div className="px-6 py-3 rounded-xl bg-sky-950/95 border-2 border-cyan-300 text-center shadow-2xl flex items-center gap-3">
            <Shield className="w-6 h-6 text-cyan-300 shrink-0" />
            <div className="text-left">
              <div className="font-[family-name:var(--font-display)] text-base font-black text-cyan-200 uppercase">
                Guardian Shield Blocked the Attack!
              </div>
              <div className="text-xs text-slate-200">
                {shieldBanner.isTarget
                  ? 'A Guardian Angel just saved your life!'
                  : `${shieldBanner.targetName} was protected by a Guardian Angel shield!`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALS & CUTSCENES */}
      {showLobbyPanel && isLobby && (
        <LobbyPanel
          room={room}
          me={me}
          initialTab={lobbyPanelTab}
          onClose={() => setShowLobbyPanel(false)}
          onCustomize={onCustomize}
          onUpdateSettings={onUpdateSettings}
          onAddBot={onAddBot}
          onRemoveBot={onRemoveBot}
          onFillBots={onFillBots}
          onStartGame={onStartGame}
          startError={startError}
        />
      )}

      {mapMode && isPlaying && (
        <MapOverlay
          mode={mapMode}
          room={room}
          me={me}
          playerPositions={room.players.map((p) => {
            const ent = entitiesRef.current.get(p.id);
            return {
              id: p.id,
              x: ent?.renderX ?? p.x,
              y: ent?.renderY ?? p.y,
              alive: p.alive,
              inVent: ent?.inVent ?? p.inVent,
            };
          })}
          onClose={() => setMapMode(null)}
          onTriggerSabotage={(type: SabotageType) => socket.emit('sabotage:trigger', type)}
          onCloseDoor={(zoneId: DoorZoneId) => socket.emit('sabotage:door', zoneId)}
        />
      )}

      {activeTaskModal && isPlaying && (
        <TaskModal
          target={activeTaskModal}
          sabotage={room.sabotage}
          onClose={handleCloseTaskModal}
          onCompleteTask={handleCompleteTask}
          onSetScanning={handleSetScanning}
          onFixSabotage={handleFixSabotage}
        />
      )}

      {(room.phase === 'MEETING_SPLASH' ||
        room.phase === 'MEETING_DISCUSS' ||
        room.phase === 'MEETING_VOTE' ||
        room.phase === 'MEETING_RESULTS') && (
        <MeetingModal
          room={room}
          me={me}
          chatMessages={chatMessages}
          onVote={(targetId) => socket.emit('meeting:vote', targetId)}
          onSendChat={(text) => socket.emit('chat:send', text)}
          onSkipDiscussion={() => socket.emit('meeting:skipDiscussion')}
        />
      )}

      {showVitals && isPlaying && (
        <VitalsModal
          players={room.players}
          batterySec={liveVitalsBat}
          onClose={() => {
            setShowVitals(false);
            socket.emit('player:vitals', false);
          }}
        />
      )}

      {showShapeshift && isPlaying && (
        <ShapeshiftModal
          players={room.players}
          myId={myId}
          onSelectTarget={(targetId) => socket.emit('player:shapeshift', targetId)}
          onClose={() => setShowShapeshift(false)}
        />
      )}

      {killEvent && isPlaying && (
        <KillCutsceneOverlay
          event={killEvent}
          becameGuardian={me.subRole === 'GUARDIAN_ANGEL'}
        />
      )}

      <CutsceneOverlays room={room} me={me} onReturnLobby={onReturnLobby} />
    </div>
  );
}

function ActionCircleButton({
  label,
  hotkey,
  active,
  variant,
  icon,
  onClick,
}: {
  label: string;
  hotkey: string;
  active: boolean;
  variant: 'primary' | 'warn' | 'danger' | 'kill' | 'special';
  icon: React.ReactNode;
  onClick: () => void;
}) {
  const styles = {
    primary: active
      ? 'bg-sky-500 hover:bg-sky-400 border-white text-slate-950 shadow-sky-500/30'
      : 'bg-[#101829]/80 border-slate-700 text-slate-500',
    warn: active
      ? 'bg-amber-500 hover:bg-amber-400 border-white text-slate-950 shadow-amber-500/30'
      : 'bg-[#101829]/80 border-slate-700 text-slate-500',
    danger: active
      ? 'bg-red-600 hover:bg-red-500 border-red-200 text-white shadow-red-600/30'
      : 'bg-[#101829]/80 border-slate-700 text-slate-500',
    kill: active
      ? 'bg-red-600 hover:bg-red-500 border-white text-white shadow-red-500/40 scale-105'
      : 'bg-[#101829]/85 border-red-900/70 text-red-400/70',
    special: active
      ? 'bg-cyan-400 hover:bg-cyan-300 border-white text-slate-950 shadow-cyan-400/35'
      : 'bg-[#101829]/85 border-cyan-900/70 text-cyan-400/60',
  };

  return (
    <button
      type="button"
      disabled={!active}
      onClick={onClick}
      className={`relative w-[76px] h-[76px] sm:w-[86px] sm:h-[86px] rounded-full border-3 flex flex-col items-center justify-center gap-0.5 shadow-xl transition-all cursor-pointer disabled:cursor-not-allowed ${styles[variant]}`}
    >
      {icon}
      <span className="font-[family-name:var(--font-display)] text-[10px] font-extrabold tracking-wide leading-none text-center px-1">
        {label}
      </span>
      <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-slate-950 border border-slate-600 text-[10px] font-mono font-bold text-slate-200 flex items-center justify-center">
        {hotkey}
      </span>
    </button>
  );
}

function TouchPadButton({ label, onVec }: { label: string; onVec: (pressed: boolean) => void }) {
  return (
    <button
      type="button"
      onPointerDown={() => onVec(true)}
      onPointerUp={() => onVec(false)}
      onPointerLeave={() => onVec(false)}
      onPointerCancel={() => onVec(false)}
      className="w-12 h-12 rounded-xl bg-slate-900/80 border border-slate-600 text-white font-bold text-lg active:bg-sky-500 active:text-slate-950"
    >
      {label}
    </button>
  );
}
