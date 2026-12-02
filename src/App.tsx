/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { GameView } from './components/GameView';
import { TitleScreen } from './components/TitleScreen';
import { getTransport, type TransportMode } from './game/transport';
import { soundEngine, type SoundEffect } from './game/sound';
import type {
  ChatMessage,
  GameSettings,
  HatId,
  KillEventPayload,
  PublicLobbySummary,
  RoomPublicState,
  TickBroadcast,
} from './shared/types';

export default function App() {
  const [connected, setConnected] = useState(false);
  const [transportMode, setTransportMode] = useState<TransportMode>('connecting');
  const [myId, setMyId] = useState('');
  const [pingMs, setPingMs] = useState(12);
  const [lobbies, setLobbies] = useState<PublicLobbySummary[]>([]);
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [killEvent, setKillEvent] = useState<KillEventPayload | null>(null);
  const [shieldBanner, setShieldBanner] = useState<{ targetName: string; isTarget: boolean } | null>(null);

  const [savedProfile, setSavedProfile] = useState<{ name: string; colorIndex: number; hat: HatId }>({
    name: 'Player',
    colorIndex: 0,
    hat: 'none',
  });

  useEffect(() => {
    const socket = getTransport();
    setTransportMode(socket.mode);

    const onConnect = () => {
      setConnected(true);
      setTransportMode(socket.mode);
      setMyId(socket.id || '');
      if (socket.mode === 'static') setPingMs(0);
    };
    const onDisconnect = () => {
      setConnected(false);
    };
    const onModeChange = (mode: TransportMode) => {
      setTransportMode(mode);
      if (mode === 'static') setPingMs(0);
    };
    const onLobbies = (list: PublicLobbySummary[]) => {
      setLobbies(list);
    };
    const onRoomState = (state: RoomPublicState) => {
      setRoom(state);
      setChatMessages(state.chat);
      setStartError(null);
      if (state.phase === 'LOBBY' || state.phase === 'ROLE_REVEAL') {
        setKillEvent(null);
        setShieldBanner(null);
      }
    };
    const onTick = (tick: TickBroadcast) => {
      // Only update React state if server explicitly included a changed HUD delta field
      if (
        tick.sab === undefined &&
        tick.sc === undefined &&
        tick.cam === undefined &&
        tick.tp === undefined &&
        tick.doors === undefined
      ) {
        return;
      }
      setRoom((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sabotage: tick.sab !== undefined ? tick.sab : prev.sabotage,
          sabotageCooldown: tick.sc !== undefined ? tick.sc : prev.sabotageCooldown,
          camerasInUse: tick.cam !== undefined ? tick.cam : prev.camerasInUse,
          taskProgress: tick.tp !== undefined ? tick.tp : prev.taskProgress,
          doors: tick.doors !== undefined ? tick.doors : prev.doors,
        };
      });
    };
    const onChat = (msg: ChatMessage) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    };
    const onSfx = (sfx: SoundEffect) => {
      soundEngine.play(sfx);
    };
    const onKilled = (info: KillEventPayload) => {
      setKillEvent(info);
      setTimeout(() => setKillEvent(null), info.isVictim ? 2900 : 950);
    };
    const onShieldBlocked = (info: { targetName: string; isTarget: boolean }) => {
      setShieldBanner(info);
      setTimeout(() => setShieldBanner(null), 2600);
    };

    if (socket.connected) onConnect();

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('mode:change', onModeChange);
    socket.on('lobbies:list', onLobbies);
    socket.on('room:state', onRoomState);
    socket.on('game:tick', onTick);
    socket.on('chat:message', onChat);
    socket.on('sfx:play', onSfx);
    socket.on('player:killed', onKilled);
    socket.on('player:shieldBlocked', onShieldBlocked);

    // Measure RTT ping every 3 seconds
    const pingTimer = setInterval(() => {
      if (!socket.connected) return;
      if (socket.mode === 'static') {
        setPingMs(0);
        return;
      }
      const t0 = performance.now();
      socket.emit('ping:check', t0, (echo: number) => {
        setPingMs(Math.max(1, Math.round(performance.now() - echo)));
      });
    }, 3000);

    return () => {
      clearInterval(pingTimer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('mode:change', onModeChange);
      socket.off('lobbies:list', onLobbies);
      socket.off('room:state', onRoomState);
      socket.off('game:tick', onTick);
      socket.off('chat:message', onChat);
      socket.off('sfx:play', onSfx);
      socket.off('player:killed', onKilled);
      socket.off('player:shieldBlocked', onShieldBlocked);
    };
  }, []);

  const handleCreateRoom = useCallback(
    (opts: { name: string; colorIndex: number; hat: HatId; botCount: number }) => {
      setErrorMsg(null);
      setSavedProfile({ name: opts.name, colorIndex: opts.colorIndex, hat: opts.hat });
      soundEngine.play('click');
      getTransport().emit('room:create', opts, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) setErrorMsg(res?.error || 'Could not create room.');
      });
    },
    []
  );

  const handleJoinRoom = useCallback(
    (opts: { code: string; name: string; colorIndex: number; hat: HatId }) => {
      setErrorMsg(null);
      setSavedProfile({ name: opts.name, colorIndex: opts.colorIndex, hat: opts.hat });
      soundEngine.play('click');
      getTransport().emit('room:join', opts, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) setErrorMsg(res?.error || 'Could not join room.');
      });
    },
    []
  );

  const handleLeaveRoom = useCallback(() => {
    soundEngine.play('click');
    getTransport().emit('room:leave');
    setRoom(null);
    setChatMessages([]);
    setKillEvent(null);
    setShieldBanner(null);
    setStartError(null);
  }, []);

  const handleCustomize = useCallback((data: { name?: string; colorIndex?: number; hat?: HatId }) => {
    getTransport().emit('room:customize', data);
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<GameSettings>) => {
    getTransport().emit('room:settings', partial);
  }, []);

  const handleAddBot = useCallback(() => {
    soundEngine.play('click');
    getTransport().emit('room:addBot');
  }, []);

  const handleRemoveBot = useCallback((botId?: string) => {
    soundEngine.play('click');
    getTransport().emit('room:removeBot', botId);
  }, []);

  const handleFillBots = useCallback((targetTotal: number) => {
    soundEngine.play('click');
    getTransport().emit('room:fillBots', targetTotal);
  }, []);

  const handleStartGame = useCallback(() => {
    setStartError(null);
    soundEngine.play('click');
    getTransport().emit('room:start', (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) setStartError(res?.error || 'Could not start match.');
    });
  }, []);

  const handleReturnLobby = useCallback(() => {
    soundEngine.play('click');
    getTransport().emit('room:returnLobby');
  }, []);

  const handleRefreshLobbies = useCallback(() => {
    getTransport().emit('lobbies:refresh');
  }, []);

  if (!room) {
    return (
      <TitleScreen
        connected={connected}
        transportMode={transportMode}
        pingMs={pingMs}
        lobbies={lobbies}
        initialName={savedProfile.name}
        initialColor={savedProfile.colorIndex}
        initialHat={savedProfile.hat}
        errorMsg={errorMsg}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onRefreshLobbies={handleRefreshLobbies}
      />
    );
  }

  return (
    <GameView
      room={room}
      myId={myId}
      transportMode={transportMode}
      pingMs={pingMs}
      chatMessages={chatMessages}
      killEvent={killEvent}
      shieldBanner={shieldBanner}
      startError={startError}
      onLeaveRoom={handleLeaveRoom}
      onCustomize={handleCustomize}
      onUpdateSettings={handleUpdateSettings}
      onAddBot={handleAddBot}
      onRemoveBot={handleRemoveBot}
      onFillBots={handleFillBots}
      onStartGame={handleStartGame}
      onReturnLobby={handleReturnLobby}
    />
  );
}
