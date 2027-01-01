import {
  Copy,
  Flag,
  Handshake,
  LogOut,
  Microscope,
  RefreshCw,
  RotateCcw,
  Send,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalAuth } from '../auth/LocalAuthContext.tsx';
import { AnalysisEngine, formatEval } from '../chess/analysis.ts';
import { exportPgn, getCapturedPieces, makeMoveForced, parseFen, stateToFen } from '../chess/engine.ts';
import { BOARD_PRESETS, generateChess960Fen } from '../chess/presets.ts';
import { soundEngine } from '../chess/sounds.ts';
import type { AdminSecretPerks, Color, Coord, GameState, PieceType, VisualSettings } from '../chess/types.ts';
import { TIME_CONTROLS } from '../chess/types.ts';
import { apiUrl, isJsonResponse, wsUrl } from '../utils/serverUrl.ts';
import { ChessBoard } from './ChessBoard.tsx';
import { VictoryOverlay } from './VictoryOverlay.tsx';
import type { WsPacketLog } from './MultiplayerView.tsx';

interface RoomSummary {
  id: string;
  name: string;
  isPublic: boolean;
  rows: number;
  cols: number;
  timeInitialSec: number;
  timeIncrementSec: number;
  whiteName: string | null;
  blackName: string | null;
  spectatorCount: number;
  status: string;
  movesCount: number;
  updatedAt: number;
}

interface RoomChatMsg {
  id: string;
  sender: string;
  color: Color | 'spectator' | 'system';
  text: string;
  timestamp: number;
}

interface ActiveRoomPayload {
  id: string;
  name: string;
  isPublic: boolean;
  initialFen: string;
  rows: number;
  cols: number;
  timeInitialSec: number;
  timeIncrementSec: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  serverNow: number;
  state: GameState;
  fen: string;
  whitePlayer: { clientId: string; name: string; color: Color } | null;
  blackPlayer: { clientId: string; name: string; color: Color } | null;
  spectatorCount: number;
  chat: RoomChatMsg[];
  drawOfferBy: Color | null;
}

interface WsMultiplayerPanelProps {
  settings: VisualSettings;
  pendingCustomSetup?: { fen: string; rows: number; cols: number } | null;
  onConsumeCustomSetup?: () => void;
  onSendToAnalysis: (state: GameState) => void;
  onWsPacket?: (pkt: WsPacketLog) => void;
  adminToken?: string | null;
  secretPerks?: AdminSecretPerks;
  headerRightExtra?: React.ReactNode;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const WsMultiplayerPanel: React.FC<WsMultiplayerPanelProps> = ({
  settings,
  pendingCustomSetup,
  onConsumeCustomSetup,
  onSendToAnalysis,
  onWsPacket,
  adminToken = null,
  secretPerks,
  headerRightExtra,
}) => {
  const { localUser, saveLocalAccountGame, recordLocalAccountOutcome } = useLocalAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const mpPrefs = useMemo(() => {
    try {
      const raw = localStorage.getItem('ajedrez_infinito_mp_prefs_v1');
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, []);
  const initialPlayerToken = useMemo(() => {
    const saved = typeof mpPrefs.playerToken === 'string' ? mpPrefs.playerToken : '';
    if (saved.length >= 8) return saved;
    return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `p_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
  }, [mpPrefs.playerToken]);
  const playerTokenRef = useRef<string>(initialPlayerToken);
  const mpSecretEngineRef = useRef<AnalysisEngine>(new AnalysisEngine());
  const [mpSecretHint, setMpSecretHint] = useState<{ from: Coord; to: Coord; evalText: string } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [httpReachable, setHttpReachable] = useState(false);
  const [staticHostDetected, setStaticHostDetected] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [lobbyRooms, setLobbyRooms] = useState<RoomSummary[]>([]);
  const [playerName, setPlayerName] = useState(() =>
    typeof mpPrefs.playerName === 'string' && mpPrefs.playerName ? mpPrefs.playerName : 'Jugador',
  );
  const [roomName, setRoomName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [selectedTimeId, setSelectedTimeId] = useState(() =>
    typeof mpPrefs.selectedTimeId === 'string' ? mpPrefs.selectedTimeId : '5+3',
  );
  const [selectedPresetId, setSelectedPresetId] = useState(() =>
    typeof mpPrefs.selectedPresetId === 'string' ? mpPrefs.selectedPresetId : 'standard',
  );
  const [customFen, setCustomFen] = useState(() =>
    typeof mpPrefs.customFen === 'string' ? mpPrefs.customFen : '',
  );
  const [customRows, setCustomRows] = useState(() =>
    typeof mpPrefs.customRows === 'number' ? mpPrefs.customRows : 8,
  );
  const [customCols, setCustomCols] = useState(() =>
    typeof mpPrefs.customCols === 'number' ? mpPrefs.customCols : 8,
  );
  const [preferColor, setPreferColor] = useState<'random' | 'w' | 'b'>(() =>
    mpPrefs.preferColor === 'w' || mpPrefs.preferColor === 'b' ? mpPrefs.preferColor : 'random',
  );
  const [isPublic, setIsPublic] = useState(() =>
    typeof mpPrefs.isPublic === 'boolean' ? mpPrefs.isPublic : true,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeRoom, setActiveRoom] = useState<ActiveRoomPayload | null>(null);
  const [myRole, setMyRole] = useState<Color | 'spectator'>('spectator');
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [mpSecretFilter, setMpSecretFilter] = useState<'none' | 'matrix' | 'disco' | 'retro'>(() =>
    mpPrefs.mpSecretFilter === 'matrix' ||
    mpPrefs.mpSecretFilter === 'disco' ||
    mpPrefs.mpSecretFilter === 'retro'
      ? mpPrefs.mpSecretFilter
      : 'none',
  );
  const [mpShakeKey, setMpShakeKey] = useState(0);
  const [mpConfettiKey, setMpConfettiKey] = useState<number | null>(null);
  const [mpFlippedOverride, setMpFlippedOverride] = useState(() =>
    typeof mpPrefs.mpFlippedOverride === 'boolean' ? mpPrefs.mpFlippedOverride : false,
  );
  const [clockTick, setClockTick] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(
        'ajedrez_infinito_mp_prefs_v1',
        JSON.stringify({
          playerToken: playerTokenRef.current,
          playerName,
          selectedTimeId,
          selectedPresetId,
          customFen,
          customRows,
          customCols,
          preferColor,
          isPublic,
          mpSecretFilter,
          mpFlippedOverride,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [
    playerName,
    selectedTimeId,
    selectedPresetId,
    customFen,
    customRows,
    customCols,
    preferColor,
    isPublic,
    mpSecretFilter,
    mpFlippedOverride,
  ]);
  const roomRef = useRef<ActiveRoomPayload | null>(null);
  const syncedAtRef = useRef<number>(Date.now());
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const archivedWsRoomsRef = useRef<Set<string>>(new Set());
  const lastSoundPlyRef = useRef<number>(-1);
  const lastStatusRef = useRef<string | null>(null);
  const nameInitializedRef = useRef(false);

  const connected = wsConnected || httpReachable;

  useEffect(() => {
    if (!nameInitializedRef.current && localUser?.displayName) {
      nameInitializedRef.current = true;
      setPlayerName(localUser.displayName.slice(0, 24));
    }
  }, [localUser?.displayName]);

  useEffect(() => {
    if (pendingCustomSetup) {
      setCustomFen(pendingCustomSetup.fen);
      setCustomRows(pendingCustomSetup.rows);
      setCustomCols(pendingCustomSetup.cols);
      setSelectedPresetId('custom_editor');
      onConsumeCustomSetup?.();
    }
  }, [pendingCustomSetup, onConsumeCustomSetup]);

  const applyRoomUpdate = (
    room: ActiveRoomPayload,
    eventType: 'joined' | 'state' | 'move' | 'rematched',
    nextRole?: Color | 'spectator',
  ) => {
    if (!room?.state?.board) return;
    if (nextRole) setMyRole(nextRole);
    setActiveRoom(room);
    roomRef.current = room;
    syncedAtRef.current = Date.now();
    setErrorMsg(null);

    const history = Array.isArray(room.state.history) ? room.state.history : [];
    const ply = history.length;

    if (eventType === 'joined' || (eventType === 'rematched' && room.whitePlayer && room.blackPlayer)) {
      lastSoundPlyRef.current = ply;
      lastStatusRef.current = room.state.status;
      setVictoryDismissed(false);
      if (settings.soundEnabled) soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
      return;
    }

    if (ply > lastSoundPlyRef.current && lastSoundPlyRef.current >= 0) {
      const last = history[ply - 1];
      if (settings.soundEnabled && last) {
        if (
          room.state.status === 'checkmate' ||
          room.state.status === 'stalemate' ||
          room.state.status.startsWith('draw')
        ) {
          if (room.state.status === 'checkmate' && room.state.winner && myRole !== 'spectator' && room.state.winner === myRole) {
            soundEngine.play('victoryFanfare', settings.soundPack, settings.soundVolume);
          } else {
            soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
          }
        } else if (room.state.status === 'check') {
          soundEngine.play('check', settings.soundPack, settings.soundVolume);
        } else if (last.move.isCastling) {
          soundEngine.play('castle', settings.soundPack, settings.soundVolume);
        } else if (last.move.captured) {
          soundEngine.play('capture', settings.soundPack, settings.soundVolume);
        } else {
          soundEngine.play('move', settings.soundPack, settings.soundVolume);
        }
      }
    } else if (
      lastStatusRef.current &&
      lastStatusRef.current !== room.state.status &&
      room.state.status !== 'playing' &&
      room.state.status !== 'check'
    ) {
      if (settings.soundEnabled) soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
    }

    lastSoundPlyRef.current = ply;
    lastStatusRef.current = room.state.status;
  };

  const fetchJsonSafe = async (path: string, init?: RequestInit) => {
    const res = await fetch(apiUrl(path), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-player-token': playerTokenRef.current,
        ...(init?.headers || {}),
      },
    });
    const isJson = isJsonResponse(res);
    const text = await res.text();
    let data: Record<string, unknown> = {};
    if (isJson && text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = {};
      }
    }
    if (!isJson && (res.ok || res.status === 404 || res.status === 405)) {
      setStaticHostDetected(true);
      setHttpReachable(false);
      throw new Error('Alojamiento estático sin servidor propio activo.');
    }
    if (!res.ok) {
      throw new Error(String(data?.error || `Error del servidor (HTTP ${res.status}).`));
    }
    setStaticHostDetected(false);
    setHttpReachable(true);
    return data;
  };

  const refreshLobbyHttp = async () => {
    try {
      const data = await fetchJsonSafe('/api/rooms');
      if (!Array.isArray(data.rooms)) {
        setStaticHostDetected(true);
        setHttpReachable(false);
        return false;
      }
      setLobbyRooms(data.rooms as RoomSummary[]);
      if (typeof data.onlineCount === 'number') setOnlineCount(data.onlineCount);
      setErrorMsg((prev) =>
        prev && prev.startsWith('Sin conexión con el servidor') ? null : prev,
      );
      return true;
    } catch {
      setHttpReachable(false);
      return false;
    }
  };

  const sendWs = (payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      const fullPayload = { ...payload, playerToken: playerTokenRef.current };
      const raw = JSON.stringify(fullPayload);
      ws.send(raw);
      onWsPacket?.({
        id: `${Date.now()}-${Math.random()}`,
        dir: 'out',
        type: String(payload.type || 'unknown'),
        preview: raw.slice(0, 120),
        timestamp: Date.now(),
      });
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 2000;

    void refreshLobbyHttp();

    const connect = () => {
      if (closed) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl('/ws'));
        wsRef.current = ws;
      } catch {
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, retryDelayMs);
        retryDelayMs = Math.min(15000, Math.round(retryDelayMs * 1.5));
        return;
      }

      ws.onopen = () => {
        retryDelayMs = 2000;
        setWsConnected(true);
        setErrorMsg(null);
        try {
          ws.send(JSON.stringify({ type: 'lobby:list', playerToken: playerTokenRef.current }));
          if (roomRef.current?.id) {
            ws.send(
              JSON.stringify({
                type: 'room:reattach',
                roomId: roomRef.current.id,
                playerToken: playerTokenRef.current,
                playerName: playerName.trim() || 'Jugador',
              }),
            );
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
      };

      ws.onmessage = (ev) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        const type = String(data.type || '');
        onWsPacket?.({
          id: `${Date.now()}-${Math.random()}`,
          dir: 'in',
          type,
          preview: String(ev.data).slice(0, 120),
          timestamp: Date.now(),
        });

        try {
          if (type === 'connected') {
            if (typeof data.onlineCount === 'number') setOnlineCount(data.onlineCount);
          } else if (type === 'lobby:update') {
            setLobbyRooms(Array.isArray(data.rooms) ? (data.rooms as RoomSummary[]) : []);
            if (typeof data.onlineCount === 'number') setOnlineCount(data.onlineCount);
          } else if (type === 'room:joined') {
            applyRoomUpdate(
              data.room as ActiveRoomPayload,
              'joined',
              data.role as Color | 'spectator',
            );
          } else if (type === 'room:state') {
            applyRoomUpdate(data.room as ActiveRoomPayload, 'state');
          } else if (type === 'room:rematched') {
            applyRoomUpdate(data.room as ActiveRoomPayload, 'rematched');
          } else if (type === 'room:move_applied') {
            applyRoomUpdate(data.room as ActiveRoomPayload, 'move');
          } else if (type === 'room:chat_msg') {
            const msg = data.message as RoomChatMsg;
            if (!msg) return;
            setActiveRoom((prev) => {
              if (!prev) return null;
              if (prev.chat.some((c) => c.id === msg.id)) return prev;
              return { ...prev, chat: [...prev.chat, msg] };
            });
            if (settings.soundEnabled && msg.color !== 'system') {
              soundEngine.play('notify', settings.soundPack, settings.soundVolume * 0.5);
            }
          } else if (type === 'room:closed') {
            setActiveRoom(null);
            roomRef.current = null;
            setErrorMsg(String(data.reason || 'Sala cerrada.'));
          } else if (type === 'error') {
            setErrorMsg(String(data.message || 'Error del servidor.'));
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          void refreshLobbyHttp();
          reconnectTimer = setTimeout(connect, retryDelayMs);
          retryDelayMs = Math.min(15000, Math.round(retryDelayMs * 1.5));
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatic HTTP polling fallback when WebSocket is unavailable or blocked
  useEffect(() => {
    if (wsConnected) return;
    let cancelled = false;
    const intervalMs = activeRoom ? 1000 : 3000;

    const tick = async () => {
      if (cancelled) return;
      if (activeRoom?.id) {
        try {
          const data = await fetchJsonSafe(`/api/rooms/${encodeURIComponent(activeRoom.id)}`);
          if (cancelled) return;
          if (data.room) {
            applyRoomUpdate(
              data.room as ActiveRoomPayload,
              'state',
              (data.role as Color | 'spectator') || undefined,
            );
          }
        } catch (err) {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('no existe') || msg.includes('expiró')) {
            setActiveRoom(null);
            roomRef.current = null;
            setErrorMsg(msg);
          } else {
            setHttpReachable(false);
          }
        }
      } else {
        await refreshLobbyHttp();
      }
    };

    const timer = setInterval(() => void tick(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsConnected, activeRoom?.id]);

  // Archive finished WS game into independent user account if signed in
  useEffect(() => {
    if (!activeRoom || !localUser || myRole === 'spectator') return;
    const finished = activeRoom.state.status !== 'playing' && activeRoom.state.status !== 'check';
    if (!finished || activeRoom.state.history.length < 2) return;
    const key = `${activeRoom.id}_${activeRoom.state.history.length}`;
    if (archivedWsRoomsRef.current.has(key)) return;
    archivedWsRoomsRef.current.add(key);

    const result: '1-0' | '0-1' | '1/2-1/2' | '*' =
      activeRoom.state.winner === 'w'
        ? '1-0'
        : activeRoom.state.winner === 'b'
          ? '0-1'
          : activeRoom.state.status === 'stalemate' || activeRoom.state.status.startsWith('draw')
            ? '1/2-1/2'
            : '*';

    saveLocalAccountGame({
      id: `ws_${activeRoom.id}_${Date.now()}`,
      title: `En vivo · ${activeRoom.name}`.slice(0, 80),
      date: new Date().toLocaleDateString('es-ES'),
      fen: stateToFen(activeRoom.state),
      initialFen: activeRoom.initialFen,
      rows: activeRoom.rows,
      cols: activeRoom.cols,
      movesCount: activeRoom.state.history.length,
      result,
      pgn: exportPgn(activeRoom.state, {
        white: activeRoom.whitePlayer?.name || 'Blancas',
        black: activeRoom.blackPlayer?.name || 'Negras',
      }),
      mode: 'multiplayer',
      opponentName: myRole === 'w' ? activeRoom.blackPlayer?.name || 'Rival' : activeRoom.whitePlayer?.name || 'Rival',
    }).catch(() => {});

    const outcome: 'win' | 'loss' | 'draw' =
      activeRoom.state.winner === myRole
        ? 'win'
        : !activeRoom.state.winner
          ? 'draw'
          : 'loss';
    recordLocalAccountOutcome(outcome, true).catch(() => {});
  }, [activeRoom, localUser, myRole, saveLocalAccountGame, recordLocalAccountOutcome]);

  useEffect(() => {
    if (!activeRoom || activeRoom.timeInitialSec <= 0) return;
    if (activeRoom.state.status !== 'playing' && activeRoom.state.status !== 'check') return;
    if (!activeRoom.whitePlayer || !activeRoom.blackPlayer || activeRoom.state.history.length === 0) return;
    const id = setInterval(() => setClockTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [activeRoom]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeRoom?.chat.length]);

  const displayedClocks = useMemo(() => {
    if (!activeRoom) return { w: 0, b: 0 };
    void clockTick;
    let w = activeRoom.whiteTimeMs;
    let b = activeRoom.blackTimeMs;
    const running =
      activeRoom.timeInitialSec > 0 &&
      activeRoom.whitePlayer &&
      activeRoom.blackPlayer &&
      activeRoom.state.history.length > 0 &&
      (activeRoom.state.status === 'playing' || activeRoom.state.status === 'check');
    if (running) {
      const elapsed = Date.now() - syncedAtRef.current;
      if (activeRoom.state.turn === 'w') w = Math.max(0, w - elapsed);
      else b = Math.max(0, b - elapsed);
    }
    return { w, b };
  }, [activeRoom, clockTick]);

  const handleCreateRoom = async () => {
    const tc = TIME_CONTROLS.find((t) => t.id === selectedTimeId) ?? TIME_CONTROLS[5];
    let fen = '';
    let rows = 8;
    let cols = 8;

    if (selectedPresetId === 'custom_editor' && customFen) {
      fen = customFen;
      rows = customRows;
      cols = customCols;
    } else if (selectedPresetId === 'fischer960') {
      fen = generateChess960Fen();
    } else {
      const p = BOARD_PRESETS.find((x) => x.id === selectedPresetId) ?? BOARD_PRESETS[0];
      fen = p.fen;
      rows = p.rows;
      cols = p.cols;
    }

    const payload = {
      playerName: playerName.trim() || 'Jugador',
      roomName: roomName.trim() || `Sala ${selectedPresetId === 'custom_editor' ? `${cols}×${rows}` : ''}`.trim(),
      isPublic,
      rows,
      cols,
      fen,
      timeInitialSec: tc.initialSeconds,
      timeIncrementSec: tc.incrementSeconds,
      preferColor,
    };

    if (sendWs({ type: 'room:create', ...payload })) return;

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const data = await fetchJsonSafe('/api/rooms', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (data.room) {
        applyRoomUpdate(data.room as ActiveRoomPayload, 'joined', data.role as Color);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sin conexión con el servidor.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinRoom = async (code: string, spectator = false) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    const payload = {
      roomId: clean,
      playerName: playerName.trim() || 'Invitado',
      spectator,
    };
    if (sendWs({ type: 'room:join', ...payload })) return;

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const data = await fetchJsonSafe(`/api/rooms/${encodeURIComponent(clean)}/join`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (data.room) {
        applyRoomUpdate(
          data.room as ActiveRoomPayload,
          'joined',
          data.role as Color | 'spectator',
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo entrar en la sala.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveRoom = async () => {
    const currentId = activeRoom?.id;
    const sent = sendWs({ type: 'room:leave' });
    setActiveRoom(null);
    roomRef.current = null;
    if (!sent && currentId) {
      fetchJsonSafe(`/api/rooms/${encodeURIComponent(currentId)}/leave`, { method: 'POST' }).catch(() => {});
    }
  };

  const handleMove = async (from: Coord, to: Coord, promotion?: PieceType) => {
    const allowFree = Boolean(adminToken && secretPerks?.allowIllegalMoves);
    const keepTurn = Boolean(adminToken && secretPerks?.infiniteTurn);
    let moveState = activeRoom?.state;
    if (allowFree && moveState) {
      const forced = makeMoveForced(moveState, from, to, promotion);
      if (forced) {
        moveState = forced.state;
      }
    }
    if (
      sendWs({
        type: 'room:move',
        from,
        to,
        promotion,
        allowFree,
        keepTurn,
        adminToken: adminToken || undefined,
      })
    ) {
      return;
    }
    if (!activeRoom?.id) return;
    try {
      const data = await fetchJsonSafe(`/api/rooms/${encodeURIComponent(activeRoom.id)}/move`, {
        method: 'POST',
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
        body: JSON.stringify({ from, to, promotion, allowFree, keepTurn }),
      });
      if (data.room) applyRoomUpdate(data.room as ActiveRoomPayload, 'move');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar la jugada.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = chatText.trim();
    if (!t) return;
    setChatText('');
    const cmd = t.toLowerCase();
    if (cmd === '/matrix') {
      setMpSecretFilter((f) => (f === 'matrix' ? 'none' : 'matrix'));
      return;
    }
    if (cmd === '/disco') {
      setMpSecretFilter((f) => (f === 'disco' ? 'none' : 'disco'));
      return;
    }
    if (cmd === '/retro') {
      setMpSecretFilter((f) => (f === 'retro' ? 'none' : 'retro'));
      return;
    }
    if (cmd === '/shake') {
      setMpShakeKey(Date.now());
      return;
    }
    if (cmd === '/confetti' || cmd === '/gg') {
      setMpConfettiKey(Date.now());
      setTimeout(() => setMpConfettiKey(null), 1100);
      if (cmd === '/confetti') return;
    }
    if (cmd === '/flip') {
      setMpFlippedOverride((f) => !f);
      return;
    }
    if (sendWs({ type: 'room:chat', text: t })) return;
    if (!activeRoom?.id) return;
    try {
      const data = await fetchJsonSafe(`/api/rooms/${encodeURIComponent(activeRoom.id)}/chat`, {
        method: 'POST',
        body: JSON.stringify({ text: t, playerName: playerName.trim() || 'Jugador' }),
      });
      if (data.room) applyRoomUpdate(data.room as ActiveRoomPayload, 'state');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.');
    }
  };

  const handleRoomAction = async (
    wsType: 'room:resign' | 'room:offer_draw' | 'room:respond_draw' | 'room:rematch',
    httpPath: 'resign' | 'offer-draw' | 'respond-draw' | 'rematch',
    extra?: Record<string, unknown>,
  ) => {
    if (sendWs({ type: wsType, ...(extra || {}) })) return;
    if (!activeRoom?.id) return;
    try {
      const data = await fetchJsonSafe(`/api/rooms/${encodeURIComponent(activeRoom.id)}/${httpPath}`, {
        method: 'POST',
        body: JSON.stringify(extra || {}),
      });
      if (data.room) {
        applyRoomUpdate(
          data.room as ActiveRoomPayload,
          wsType === 'room:rematch' ? 'rematched' : 'state',
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  useEffect(() => {
    const active =
      Boolean(adminToken) &&
      Boolean(secretPerks && (secretPerks.secretGuideEnabled || secretPerks.subtleEvalCorner)) &&
      activeRoom !== null &&
      myRole !== 'spectator' &&
      (activeRoom.state.status === 'playing' || activeRoom.state.status === 'check') &&
      activeRoom.state.turn === myRole;

    if (!active || !activeRoom || !secretPerks) {
      mpSecretEngineRef.current.abort();
      setMpSecretHint(null);
      return;
    }

    let cancelled = false;
    const depth = secretPerks.hintDepth === 'fast' ? 1 : secretPerks.hintDepth === 'strong' ? 3 : 2;
    const maxNodes = secretPerks.hintDepth === 'fast' ? 2800 : secretPerks.hintDepth === 'strong' ? 18000 : 7500;
    const maxMs = secretPerks.hintDepth === 'fast' ? 30 : secretPerks.hintDepth === 'strong' ? 160 : 70;
    const snapshot = activeRoom.state;

    const timer = setTimeout(() => {
      if (cancelled) return;
      try {
        const eng = mpSecretEngineRef.current;
        eng.startSession();
        const res = eng.analyzeDepth(snapshot, depth, 1, maxNodes, maxMs);
        if (cancelled) return;
        if (res.bestMove) {
          setMpSecretHint({
            from: res.bestMove.from,
            to: res.bestMove.to,
            evalText: formatEval(res.evalCp, res.mate),
          });
        } else {
          setMpSecretHint(null);
        }
      } catch {
        setMpSecretHint(null);
      }
    }, 90);

    return () => {
      cancelled = true;
      mpSecretEngineRef.current.abort();
      clearTimeout(timer);
    };
  }, [
    adminToken,
    secretPerks,
    activeRoom?.fen,
    activeRoom?.state.status,
    activeRoom?.state.turn,
    myRole,
  ]);

  if (activeRoom) {
    const baseFlipped = myRole === 'b';
    const flipped = mpFlippedOverride ? !baseFlipped : baseFlipped;
    const isGameOver = activeRoom.state.status !== 'playing' && activeRoom.state.status !== 'check';
    const captured = getCapturedPieces(activeRoom.state);
    const opponentRole: Color = flipped ? 'w' : 'b';
    const selfRole: Color = flipped ? 'b' : 'w';
    const topPlayer = opponentRole === 'w' ? activeRoom.whitePlayer : activeRoom.blackPlayer;
    const bottomPlayer = selfRole === 'w' ? activeRoom.whitePlayer : activeRoom.blackPlayer;
    const topClock = opponentRole === 'w' ? displayedClocks.w : displayedClocks.b;
    const bottomClock = selfRole === 'w' ? displayedClocks.w : displayedClocks.b;

    const statusLabel = (() => {
      switch (activeRoom.state.status) {
        case 'checkmate':
          return `Jaque mate · Ganan ${activeRoom.state.winner === 'w' ? 'Blancas' : 'Negras'}`;
        case 'stalemate':
          return 'Tablas por ahogado';
        case 'draw_agreed':
          return 'Tablas por acuerdo';
        case 'draw_repetition':
          return 'Tablas por repetición';
        case 'draw_50':
          return 'Tablas (regla de 50)';
        case 'draw_insufficient':
          return 'Tablas (material insuficiente)';
        case 'resigned':
          return `Abandono · Ganan ${activeRoom.state.winner === 'w' ? 'Blancas' : 'Negras'}`;
        case 'timeout':
          return `Tiempo agotado · Ganan ${activeRoom.state.winner === 'w' ? 'Blancas' : 'Negras'}`;
        case 'check':
          return `Jaque · Turno de ${activeRoom.state.turn === 'w' ? 'Blancas' : 'Negras'}`;
        default:
          return `Turno de ${activeRoom.state.turn === 'w' ? 'Blancas' : 'Negras'}`;
      }
    })();

    return (
      <>
      {isGameOver &&
        !victoryDismissed &&
        !(Boolean(adminToken && secretPerks?.allowIllegalMoves) && activeRoom.state.status === 'checkmate') && (
          <VictoryOverlay
            status={activeRoom.state.status}
            winner={activeRoom.state.winner}
            viewerColor={myRole === 'spectator' ? 'both' : myRole}
            movesCount={activeRoom.state.history.length}
            materialAdvantage={
              myRole === 'w'
                ? captured.advantage
                : myRole === 'b'
                  ? -captured.advantage
                  : captured.advantage
            }
            opponentLabel={
              myRole === 'w'
                ? activeRoom.blackPlayer?.name
                : myRole === 'b'
                  ? activeRoom.whitePlayer?.name
                  : undefined
            }
            soundEnabled={settings.soundEnabled}
            soundPack={settings.soundPack}
            soundVolume={settings.soundVolume}
            pgn={exportPgn(activeRoom.state)}
            onRematch={() => {
              setVictoryDismissed(false);
              void handleRoomAction('room:rematch', 'rematch');
            }}
            onClose={() => setVictoryDismissed(true)}
          />
        )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>{activeRoom.name}</span>
                <span className="text-neutral-400">·</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400">
                  {activeRoom.id}
                </span>
                {(!activeRoom.whitePlayer || !activeRoom.blackPlayer || isGameOver) && (
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(activeRoom.id).catch(() => {});
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1400);
                    }}
                    className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white flex items-center gap-1"
                  >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedCode ? 'Copiado' : 'Copiar'}
                    </button>
                  )}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {activeRoom.cols}×{activeRoom.rows} ·{' '}
                  {myRole === 'spectator'
                    ? 'Modo espectador'
                    : `Juegas con ${myRole === 'w' ? 'Blancas' : 'Negras'}`}
                  {(!activeRoom.whitePlayer || !activeRoom.blackPlayer || isGameOver) &&
                    ` · ${activeRoom.spectatorCount} espect.`}
                </p>
              </div>
            <button
              onClick={() => void handleLeaveRoom()}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
            >
              <LogOut className="w-3.5 h-3.5" /> Salir
            </button>
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10">
            <div className="text-sm font-medium">
              {topPlayer ? topPlayer.name : 'Esperando oponente…'}
              <span className="ml-2 text-xs text-neutral-500">
                {opponentRole === 'w' ? 'Blancas' : 'Negras'}
              </span>
            </div>
            {activeRoom.timeInitialSec > 0 && (
              <div
                className={`font-mono text-base font-semibold tabular-nums px-2.5 py-0.5 rounded ${
                  activeRoom.state.turn === opponentRole && !isGameOver
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {formatClock(topClock)}
              </div>
            )}
          </div>

          <div className="w-full max-w-[620px] mx-auto -mx-1 sm:mx-auto">
            <ChessBoard
              state={activeRoom.state}
              settings={{ ...settings, showEvalBar: false, showBestMoveArrow: false }}
              flipped={flipped}
              interactive={
                myRole !== 'spectator' &&
                (!isGameOver ||
                  (Boolean(adminToken && secretPerks?.allowIllegalMoves) &&
                    activeRoom.state.status === 'checkmate')) &&
                activeRoom.state.turn === myRole
              }
              allowedColor={myRole === 'spectator' ? 'none' : myRole}
              onMove={(from, to, promo) => void handleMove(from, to, promo)}
              secretHint={
                adminToken && secretPerks?.secretGuideEnabled && mpSecretHint
                  ? {
                      from: mpSecretHint.from,
                      to: mpSecretHint.to,
                      style: secretPerks.hintStyle,
                      intensity: secretPerks.hintIntensity,
                    }
                  : null
              }
              secretEvalText={
                adminToken && secretPerks?.subtleEvalCorner && mpSecretHint
                  ? mpSecretHint.evalText
                  : null
              }
              allowIllegalMoves={Boolean(adminToken && secretPerks?.allowIllegalMoves)}
              boardShakeKey={mpShakeKey}
              confettiKey={mpConfettiKey}
              secretFilter={adminToken && secretPerks?.discoMode && mpSecretFilter === 'none' ? 'disco' : mpSecretFilter}
            />
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10">
            <div className="text-sm font-medium">
              {bottomPlayer ? bottomPlayer.name : 'Asiento libre'}
              <span className="ml-2 text-xs text-neutral-500">
                {selfRole === 'w' ? 'Blancas' : 'Negras'}
                {captured.advantage !== 0 &&
                  ((selfRole === 'w' && captured.advantage > 0) ||
                    (selfRole === 'b' && captured.advantage < 0)) && (
                    <span className="ml-1.5 font-mono text-emerald-600 dark:text-emerald-400">
                      +{Math.abs(captured.advantage)}
                    </span>
                  )}
              </span>
            </div>
            {activeRoom.timeInitialSec > 0 && (
              <div
                className={`font-mono text-base font-semibold tabular-nums px-2.5 py-0.5 rounded ${
                  activeRoom.state.turn === selfRole && !isGameOver
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {formatClock(bottomClock)}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-2 text-sm font-semibold pb-2 border-b border-black/8 dark:border-white/8">
            <span>{statusLabel}</span>
            <span className="text-[11px] font-normal text-neutral-500 flex items-center gap-1">
              <Wifi className={`w-3.5 h-3.5 ${wsConnected ? 'text-emerald-600' : 'text-amber-500'}`} />
              {wsConnected ? 'WS' : httpReachable ? 'HTTP' : 'Offline'}
            </span>
          </div>

          {errorMsg && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-lg">
              {errorMsg}
            </div>
          )}

          {activeRoom.drawOfferBy && myRole !== 'spectator' && activeRoom.drawOfferBy !== myRole && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-xs">
              <span>Tu oponente ofrece tablas</span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => void handleRoomAction('room:respond_draw', 'respond-draw', { accept: true })}
                  className="px-2.5 py-1 rounded bg-emerald-700 text-white font-medium"
                >
                  Aceptar
                </button>
                <button
                  onClick={() => void handleRoomAction('room:respond_draw', 'respond-draw', { accept: false })}
                  className="px-2.5 py-1 rounded border border-black/15 dark:border-white/15"
                >
                  Rechazar
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {!isGameOver && myRole !== 'spectator' && (
              <>
                <button
                  onClick={() => void handleRoomAction('room:offer_draw', 'offer-draw')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <Handshake className="w-3.5 h-3.5" /> Tablas
                </button>
                <button
                  onClick={() => void handleRoomAction('room:resign', 'resign')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-medium flex items-center gap-1.5 hover:bg-red-500/10"
                >
                  <Flag className="w-3.5 h-3.5" /> Rendirse
                </button>
              </>
            )}
            {isGameOver && myRole !== 'spectator' && (
              <button
                onClick={() => void handleRoomAction('room:rematch', 'rematch')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Revancha
              </button>
            )}
            {(isGameOver || (Boolean(adminToken) && Boolean(secretPerks?.unlockLiveAnalysis))) && (
              <button
                onClick={() => onSendToAnalysis(parseFen(activeRoom.fen, activeRoom.rows, activeRoom.cols))}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Microscope className="w-3.5 h-3.5" /> Analizar
              </button>
            )}
          </div>

          <div className="max-h-36 overflow-y-auto border border-black/8 dark:border-white/8 rounded-lg p-2 font-mono text-xs tabular-nums">
            {activeRoom.state.history.length === 0 ? (
              <span className="text-neutral-400">Sin jugadas todavía.</span>
            ) : (
              <div className="grid grid-cols-3 gap-y-1">
                {Array.from({ length: Math.ceil(activeRoom.state.history.length / 2) }, (_, i) => (
                  <React.Fragment key={i}>
                    <span className="text-neutral-400">{i + 1}.</span>
                    <span>{activeRoom.state.history[i * 2]?.san}</span>
                    <span>{activeRoom.state.history[i * 2 + 1]?.san ?? ''}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
              Chat en vivo (WebSocket)
            </h4>
            <div className="h-44 overflow-y-auto border border-black/8 dark:border-white/8 rounded-lg p-2.5 space-y-1.5 text-xs">
              {activeRoom.chat.map((m) => (
                <div key={m.id} className={m.color === 'system' ? 'text-neutral-500 italic' : ''}>
                  {m.color !== 'system' && <span className="font-semibold mr-1.5">{m.sender}:</span>}
                  <span>{m.text}</span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSendChat} className="flex gap-1.5">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Escribe un mensaje..."
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-black/15 dark:border-white/15 bg-transparent focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
              <button
                type="submit"
                className="min-w-[40px] min-h-[38px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center"
                aria-label="Enviar mensaje"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Multijugador en servidor propio</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Partidas sincronizadas por WebSocket sin depender de Firebase
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {headerRightExtra}
          <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
            {connected ? (
              <Wifi className={`w-4 h-4 ${wsConnected ? 'text-emerald-600' : 'text-amber-500'}`} />
            ) : (
              <WifiOff className="w-4 h-4 text-red-500" />
            )}
            <span>
              {wsConnected
                ? 'Conectado (WebSocket)'
                : httpReachable
                  ? 'Conectado (HTTP en vivo)'
                  : staticHostDetected
                    ? 'Sin servidor Node activo'
                    : 'Reconectando…'}
            </span>
            <span aria-hidden="true">·</span>
            <Users className="w-3.5 h-3.5" />
            <span className="tabular-nums">{onlineCount} en línea</span>
            {!connected && (
              <button
                type="button"
                onClick={() => void refreshLobbyHttp()}
                className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium"
              >
                <RefreshCw className="w-3 h-3" /> Reintentar
              </button>
            )}
          </div>
        </div>
      </div>

      {staticHostDetected && !connected && (
        <div className="text-xs text-amber-900 dark:text-amber-200 bg-amber-500/12 border border-amber-500/30 px-4 py-3 rounded-xl space-y-1">
          <p className="font-semibold">
            Este dominio ({typeof window !== 'undefined' ? window.location.hostname : 'estático'}) no ejecuta el servidor propio Node.js/WebSocket.
          </p>
          <p className="opacity-90 leading-relaxed">
            Alojamientos estáticos como Cloudflare Pages solo sirven la parte visual (HTML/JS). Para jugar en <strong>Servidor propio</strong>, abre la app desde el enlace publicado con servidor Node o conecta un backend en <code>VITE_SERVER_URL</code>.
          </p>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/20 px-3.5 py-2.5 rounded-lg">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-semibold">Crear nueva sala</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              Tu nombre
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
              />
            </label>
            <label className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              Nombre de sala (opcional)
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                maxLength={36}
                placeholder="Duelo rápido"
                className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              Ritmo de juego
              <select
                value={selectedTimeId}
                onChange={(e) => setSelectedTimeId(e.target.value)}
                className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#1a1d21]"
              >
                {TIME_CONTROLS.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.label} ({tc.category})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              Tablero / variante
              <select
                value={selectedPresetId}
                onChange={(e) => setSelectedPresetId(e.target.value)}
                className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#1a1d21]"
              >
                {customFen && (
                  <option value="custom_editor">
                    Posición del Editor ({customCols}×{customRows})
                  </option>
                )}
                {BOARD_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/5 dark:bg-white/5 text-xs">
              {(
                [
                  { id: 'w', label: 'Blancas' },
                  { id: 'random', label: 'Aleatorio' },
                  { id: 'b', label: 'Negras' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setPreferColor(opt.id)}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                    preferColor === opt.id
                      ? 'bg-white dark:bg-[#2c313a] shadow-sm text-neutral-900 dark:text-white'
                      : 'text-neutral-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="accent-emerald-600"
              />
              Sala pública
            </label>
          </div>

          <button
            onClick={() => void handleCreateRoom()}
            disabled={!connected || busyAction}
            className="w-full min-h-[44px] py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            {busyAction ? 'Creando sala…' : 'Crear y entrar en la sala'}
          </button>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-semibold">Unirse por código</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Ej. A7K9P2"
              maxLength={8}
              className="flex-1 min-w-0 px-3 py-2 text-sm font-mono uppercase rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
            />
            <button
              onClick={() => void handleJoinRoom(joinCode)}
              disabled={!connected || busyAction || !joinCode.trim()}
              className="min-h-[42px] px-4 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              Unirse
            </button>
          </div>

          <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Salas públicas abiertas</h4>
              <button
                onClick={() => {
                  if (!sendWs({ type: 'lobby:list' })) void refreshLobbyHttp();
                }}
                className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Actualizar
              </button>
            </div>
            {lobbyRooms.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">
                No hay salas públicas ahora mismo. Crea la primera y comparte el código.
              </p>
            ) : (
              <div className="divide-y divide-black/8 dark:divide-white/8 max-h-64 overflow-y-auto">
                {lobbyRooms.map((r) => {
                  const hasSeat = !r.whiteName || !r.blackName;
                  return (
                    <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {r.name}{' '}
                          <span className="font-mono text-neutral-500">({r.id})</span>
                        </div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          {r.cols}×{r.rows} ·{' '}
                          {r.timeInitialSec > 0
                            ? `${r.timeInitialSec / 60}+${r.timeIncrementSec}`
                            : 'Sin reloj'}{' '}
                          · {r.whiteName || 'Libre'} vs {r.blackName || 'Libre'}
                        </div>
                      </div>
                      <button
                        onClick={() => handleJoinRoom(r.id, !hasSeat)}
                        className="min-h-[34px] px-3 rounded-md border border-black/15 dark:border-white/15 hover:bg-emerald-700 hover:text-white hover:border-emerald-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        {hasSeat ? 'Jugar' : 'Ver'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
