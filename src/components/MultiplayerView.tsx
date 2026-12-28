import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Clock,
  Copy,
  Flag,
  Handshake,
  LogIn,
  LogOut,
  Microscope,
  RotateCcw,
  Send,
  Sparkles,
  Users,
  Wifi,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalysisEngine, formatEval } from '../chess/analysis.ts';
import {
  getCapturedPieces,
  makeMove,
  parseFen,
  replaySanMoves,
  stateToFen,
} from '../chess/engine.ts';
import { BOARD_PRESETS, generateChess960Fen } from '../chess/presets.ts';
import { soundEngine } from '../chess/sounds.ts';
import type {
  AdminSecretPerks,
  Color,
  Coord,
  GameState,
  GameStatus,
  PieceType,
  VisualSettings,
} from '../chess/types.ts';
import { TIME_CONTROLS } from '../chess/types.ts';
import { useLocalAuth } from '../auth/LocalAuthContext.tsx';
import { useFirebase } from '../firebase/FirebaseContext.tsx';
import { OperationType, db, handleFirestoreError } from '../firebase/client.ts';
import { ChessBoard } from './ChessBoard.tsx';
import { WsMultiplayerPanel } from './WsMultiplayerPanel.tsx';

export interface WsPacketLog {
  id: string;
  dir: 'in' | 'out';
  type: string;
  preview: string;
  timestamp: number;
}

interface FirestoreRoomDoc {
  id: string;
  hostUid: string;
  name: string;
  isPublic: boolean;
  rows: number;
  cols: number;
  initialFen: string;
  fen: string;
  pgn: string;
  turn: Color;
  status: GameStatus;
  winner: '' | Color;
  lastMoveSan: string;
  lastFrom: string;
  lastTo: string;
  movesCount: number;
  timeInitialSec: number;
  timeIncrementSec: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  whiteUid: string;
  whiteName: string;
  blackUid: string;
  blackName: string;
  drawOfferBy: '' | Color;
  lastMoveAtMs: number;
}

interface RoomChatMsg {
  id: string;
  senderUid: string;
  senderName: string;
  role: Color | 'spectator' | 'system';
  text: string;
  rematchRoomId: string;
}

interface MultiplayerViewProps {
  settings: VisualSettings;
  pendingCustomSetup?: { fen: string; rows: number; cols: number } | null;
  onConsumeCustomSetup?: () => void;
  onSendToAnalysis: (state: GameState) => void;
  onWsPacket?: (pkt: WsPacketLog) => void;
  adminToken?: string | null;
  secretPerks?: AdminSecretPerks;
  onToast?: (msg: string) => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function formatMovesPgnBody(state: GameState): string {
  const parts: string[] = [];
  for (let i = 0; i < state.history.length; i += 2) {
    const num = i / 2 + 1;
    const w = state.history[i]?.san ?? '';
    const b = state.history[i + 1]?.san ?? '';
    parts.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
  }
  return parts.join(' ').slice(0, 19950);
}

export const MultiplayerView: React.FC<MultiplayerViewProps> = ({
  settings,
  pendingCustomSetup,
  onConsumeCustomSetup,
  onSendToAnalysis,
  onWsPacket,
  adminToken = null,
  secretPerks,
  onToast,
}) => {
  const {
    authReady,
    user,
    profile,
    signingIn,
    authError,
    signInWithGoogle,
    saveCloudGame,
    recordMatchOutcome,
  } = useFirebase();
  const { localUser } = useLocalAuth();

  const [mpBackend, setMpBackend] = useState<'firebase' | 'ws'>('firebase');
  const mpSecretEngineRef = useRef<AnalysisEngine>(new AnalysisEngine());
  const [mpSecretHint, setMpSecretHint] = useState<{ from: Coord; to: Coord; evalText: string } | null>(null);

  useEffect(() => {
    if (!user && localUser) {
      setMpBackend('ws');
    } else if (user && !localUser) {
      setMpBackend('firebase');
    }
  }, [user, localUser]);

  const [lobbyRooms, setLobbyRooms] = useState<FirestoreRoomDoc[]>([]);
  const [myRooms, setMyRooms] = useState<FirestoreRoomDoc[]>([]);
  const [playerName, setPlayerName] = useState('Jugador');
  const [roomName, setRoomName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [selectedTimeId, setSelectedTimeId] = useState('5+3');
  const [selectedPresetId, setSelectedPresetId] = useState('standard');
  const [customFen, setCustomFen] = useState('');
  const [customRows, setCustomRows] = useState(8);
  const [customCols, setCustomCols] = useState(8);
  const [preferColor, setPreferColor] = useState<'random' | 'w' | 'b'>('random');
  const [isPublic, setIsPublic] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<FirestoreRoomDoc | null>(null);
  const [roomMessages, setRoomMessages] = useState<RoomChatMsg[]>([]);
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [clockTick, setClockTick] = useState(0);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const prevMovesCountRef = useRef<number>(-1);
  const prevStatusRef = useRef<GameStatus | null>(null);
  const archivedRoomIdsRef = useRef<Set<string>>(new Set());

  // Sync display name from Firebase profile
  useEffect(() => {
    const candidate = profile?.displayName || user?.displayName;
    if (candidate && playerName === 'Jugador') {
      setPlayerName(candidate.slice(0, 24));
    }
  }, [profile?.displayName, user?.displayName, playerName]);

  useEffect(() => {
    if (pendingCustomSetup) {
      setCustomFen(pendingCustomSetup.fen);
      setCustomRows(pendingCustomSetup.rows);
      setCustomCols(pendingCustomSetup.cols);
      setSelectedPresetId('custom_editor');
      onConsumeCustomSetup?.();
    }
  }, [pendingCustomSetup, onConsumeCustomSetup]);

  const emitLog = useCallback(
    (dir: 'in' | 'out', type: string, preview: string) => {
      onWsPacket?.({
        id: `${Date.now()}-${Math.random()}`,
        dir,
        type,
        preview: preview.slice(0, 120),
        timestamp: Date.now(),
      });
    },
    [onWsPacket],
  );

  // Subscribe to public rooms & user's own hosted rooms when in lobby
  useEffect(() => {
    if (!authReady || !user || activeRoomId) return;

    const publicQuery = query(collection(db, 'rooms'), where('isPublic', '==', true), limit(25));
    const unsubPublic = onSnapshot(
      publicQuery,
      (snap) => {
        const rows: FirestoreRoomDoc[] = snap.docs.map((d) => d.data() as FirestoreRoomDoc);
        rows.sort((a, b) => (b.lastMoveAtMs || 0) - (a.lastMoveAtMs || 0));
        setLobbyRooms(rows);
        emitLog('in', 'firestore:lobby', `${rows.length} salas públicas`);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'rooms');
      },
    );

    const mineQuery = query(collection(db, 'rooms'), where('hostUid', '==', user.uid), limit(12));
    const unsubMine = onSnapshot(
      mineQuery,
      (snap) => {
        const rows: FirestoreRoomDoc[] = snap.docs.map((d) => d.data() as FirestoreRoomDoc);
        rows.sort((a, b) => (b.lastMoveAtMs || 0) - (a.lastMoveAtMs || 0));
        setMyRooms(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'rooms');
      },
    );

    return () => {
      unsubPublic();
      unsubMine();
    };
  }, [authReady, user, activeRoomId, emitLog]);

  // Subscribe to active room document
  useEffect(() => {
    if (!authReady || !user || !activeRoomId) return;
    prevMovesCountRef.current = -1;
    prevStatusRef.current = null;

    const roomPath = `rooms/${activeRoomId}`;
    const unsubRoom = onSnapshot(
      doc(db, 'rooms', activeRoomId),
      (snap) => {
        if (!snap.exists()) {
          setActiveRoom(null);
          setActiveRoomId(null);
          setErrorMsg('La sala ya no existe o fue cerrada.');
          return;
        }
        const data = snap.data() as FirestoreRoomDoc;
        setActiveRoom(data);
        emitLog('in', 'firestore:room', `${data.id} · jug.${data.movesCount} · ${data.status}`);

        // Audio cues for incoming moves/endings
        if (prevMovesCountRef.current >= 0 && data.movesCount > prevMovesCountRef.current) {
          if (settings.soundEnabled) {
            if (
              data.status === 'checkmate' ||
              data.status === 'stalemate' ||
              data.status.startsWith('draw')
            ) {
              soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
            } else if (data.status === 'check') {
              soundEngine.play('check', settings.soundPack, settings.soundVolume);
            } else if (data.lastMoveSan.includes('O-O')) {
              soundEngine.play('castle', settings.soundPack, settings.soundVolume);
            } else if (data.lastMoveSan.includes('x')) {
              soundEngine.play('capture', settings.soundPack, settings.soundVolume);
            } else {
              soundEngine.play('move', settings.soundPack, settings.soundVolume);
            }
          }
        } else if (
          prevStatusRef.current &&
          prevStatusRef.current !== data.status &&
          data.status !== 'playing' &&
          data.status !== 'check'
        ) {
          if (settings.soundEnabled) {
            soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
          }
        }

        prevMovesCountRef.current = data.movesCount;
        prevStatusRef.current = data.status;
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, roomPath);
      },
    );

    return () => unsubRoom();
  }, [
    authReady,
    user,
    activeRoomId,
    emitLog,
    settings.soundEnabled,
    settings.soundPack,
    settings.soundVolume,
  ]);

  // Subscribe to room chat messages (when allowed by Master Gate)
  const canAccessRoomChat = Boolean(
    activeRoom &&
      user &&
      (activeRoom.isPublic ||
        activeRoom.hostUid === user.uid ||
        activeRoom.whiteUid === user.uid ||
        activeRoom.blackUid === user.uid),
  );

  useEffect(() => {
    if (!authReady || !user || !activeRoomId || !canAccessRoomChat) {
      setRoomMessages([]);
      return;
    }
    const msgPath = `rooms/${activeRoomId}/messages`;
    const q = query(collection(db, 'rooms', activeRoomId, 'messages'), orderBy('createdAt', 'asc'), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: RoomChatMsg[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            senderUid: String(data.senderUid || ''),
            senderName: String(data.senderName || 'Jugador'),
            role: (['w', 'b', 'spectator', 'system'].includes(String(data.role))
              ? String(data.role)
              : 'spectator') as RoomChatMsg['role'],
            text: String(data.text || ''),
            rematchRoomId: String(data.rematchRoomId || ''),
          };
        });
        setRoomMessages(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, msgPath);
      },
    );
    return () => unsub();
  }, [authReady, user, activeRoomId, canAccessRoomChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages.length]);

  // Reconstruct full GameState from room's initialFen + pgn
  const reconstructedState = useMemo<GameState | null>(() => {
    if (!activeRoom) return null;
    try {
      const res = replaySanMoves(
        activeRoom.initialFen,
        activeRoom.rows,
        activeRoom.cols,
        activeRoom.pgn,
        activeRoom.status,
        activeRoom.winner ? (activeRoom.winner as Color) : null,
      );
      return res.finalState;
    } catch {
      return parseFen(activeRoom.fen, activeRoom.rows, activeRoom.cols);
    }
  }, [activeRoom]);

  const myRole: Color | 'spectator' = useMemo(() => {
    if (!activeRoom || !user) return 'spectator';
    if (activeRoom.whiteUid === user.uid) return 'w';
    if (activeRoom.blackUid === user.uid) return 'b';
    return 'spectator';
  }, [activeRoom, user]);

  // Auto-save finished multiplayer game to cloud archive & update user stats once
  useEffect(() => {
    if (!activeRoom || !reconstructedState || !user || myRole === 'spectator') return;
    const finished =
      activeRoom.status !== 'playing' && activeRoom.status !== 'check';
    if (!finished || activeRoom.movesCount < 1) return;
    if (archivedRoomIdsRef.current.has(activeRoom.id)) return;
    archivedRoomIdsRef.current.add(activeRoom.id);

    const result: '1-0' | '0-1' | '1/2-1/2' | '*' =
      activeRoom.winner === 'w'
        ? '1-0'
        : activeRoom.winner === 'b'
          ? '0-1'
          : activeRoom.status === 'stalemate' || activeRoom.status.startsWith('draw')
            ? '1/2-1/2'
            : '*';

    const opponentName =
      myRole === 'w' ? activeRoom.blackName || 'Rival' : activeRoom.whiteName || 'Rival';

    const pgn = `[Event "${activeRoom.name}"]\n[White "${activeRoom.whiteName || 'Blancas'}"]\n[Black "${activeRoom.blackName || 'Negras'}"]\n[BoardSize "${activeRoom.cols}x${activeRoom.rows}"]\n[FEN "${activeRoom.initialFen}"]\n[Result "${result}"]\n\n${activeRoom.pgn} ${result}`.trim();

    saveCloudGame({
      id: `mp_${activeRoom.id}`,
      title: `En vivo · ${activeRoom.name}`.slice(0, 80),
      date: new Date().toLocaleDateString('es-ES'),
      fen: activeRoom.fen,
      initialFen: activeRoom.initialFen,
      rows: activeRoom.rows,
      cols: activeRoom.cols,
      movesCount: activeRoom.movesCount,
      result,
      pgn,
      mode: 'multiplayer',
      opponentName,
    }).catch(() => {});

    const outcome: 'win' | 'loss' | 'draw' =
      activeRoom.winner === myRole
        ? 'win'
        : activeRoom.winner === ''
          ? 'draw'
          : 'loss';

    recordMatchOutcome(outcome, true).catch(() => {});
  }, [activeRoom, reconstructedState, user, myRole, saveCloudGame, recordMatchOutcome]);

  // Smooth local clock ticker
  useEffect(() => {
    if (!activeRoom || activeRoom.timeInitialSec <= 0) return;
    if (activeRoom.status !== 'playing' && activeRoom.status !== 'check') return;
    if (!activeRoom.whiteUid || !activeRoom.blackUid || activeRoom.movesCount === 0) return;
    const id = setInterval(() => setClockTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [activeRoom]);

  const displayedClocks = useMemo(() => {
    if (!activeRoom) return { w: 0, b: 0 };
    void clockTick;
    let w = activeRoom.whiteTimeMs;
    let b = activeRoom.blackTimeMs;
    const running =
      activeRoom.timeInitialSec > 0 &&
      Boolean(activeRoom.whiteUid) &&
      Boolean(activeRoom.blackUid) &&
      activeRoom.movesCount > 0 &&
      (activeRoom.status === 'playing' || activeRoom.status === 'check');
    if (running) {
      const elapsed = Math.max(0, Date.now() - (activeRoom.lastMoveAtMs || Date.now()));
      if (activeRoom.turn === 'w') w = Math.max(0, w - elapsed);
      else b = Math.max(0, b - elapsed);
    }
    return { w, b };
  }, [activeRoom, clockTick]);

  // Secret admin guide bot (only when authenticated admin enables it)
  useEffect(() => {
    const active =
      Boolean(adminToken) &&
      Boolean(secretPerks && (secretPerks.secretGuideEnabled || secretPerks.subtleEvalCorner)) &&
      activeRoom !== null &&
      reconstructedState !== null &&
      myRole !== 'spectator' &&
      (activeRoom.status === 'playing' || activeRoom.status === 'check') &&
      activeRoom.turn === myRole;

    if (!active || !reconstructedState || !secretPerks) {
      mpSecretEngineRef.current.abort();
      setMpSecretHint(null);
      return;
    }

    let cancelled = false;
    const depth = secretPerks.hintDepth === 'fast' ? 1 : secretPerks.hintDepth === 'strong' ? 3 : 2;
    const maxNodes = secretPerks.hintDepth === 'fast' ? 2800 : secretPerks.hintDepth === 'strong' ? 18000 : 7500;
    const maxMs = secretPerks.hintDepth === 'fast' ? 30 : secretPerks.hintDepth === 'strong' ? 160 : 70;

    const timer = setTimeout(() => {
      if (cancelled) return;
      try {
        const eng = mpSecretEngineRef.current;
        eng.startSession();
        const res = eng.analyzeDepth(reconstructedState, depth, 1, maxNodes, maxMs);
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
  }, [adminToken, secretPerks, activeRoom, reconstructedState, myRole]);

  const handleCreateRoom = async (opts?: {
    overrideForceColor?: Color;
    overrideRoomName?: string;
    overridePreset?: { fen: string; rows: number; cols: number; timeInitialSec: number; timeIncrementSec: number; isPublic: boolean };
  }): Promise<string | null> => {
    if (!user) return null;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const tc = TIME_CONTROLS.find((t) => t.id === selectedTimeId) ?? TIME_CONTROLS[5];
      let fen = '';
      let rows = 8;
      let cols = 8;
      let timeInitialSec = tc.initialSeconds;
      let timeIncrementSec = tc.incrementSeconds;
      let roomIsPublic = isPublic;

      if (opts?.overridePreset) {
        fen = opts.overridePreset.fen;
        rows = opts.overridePreset.rows;
        cols = opts.overridePreset.cols;
        timeInitialSec = opts.overridePreset.timeInitialSec;
        timeIncrementSec = opts.overridePreset.timeIncrementSec;
        roomIsPublic = opts.overridePreset.isPublic;
      } else if (selectedPresetId === 'custom_editor' && customFen) {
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

      const parsedInit = parseFen(fen, rows, cols);
      const cleanName = (
        opts?.overrideRoomName ||
        roomName.trim() ||
        `Sala ${cols}×${rows}`
      ).slice(0, 48);
      const safePlayer = (playerName.trim() || user.displayName || 'Jugador').slice(0, 40);
      const seatColor: Color =
        opts?.overrideForceColor ||
        (preferColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : preferColor);

      const code = generateRoomCode();
      const docPayload: FirestoreRoomDoc = {
        id: code,
        hostUid: user.uid,
        name: cleanName,
        isPublic: roomIsPublic,
        rows,
        cols,
        initialFen: fen.slice(0, 300),
        fen: stateToFen(parsedInit).slice(0, 300),
        pgn: '',
        turn: parsedInit.turn,
        status: 'playing',
        winner: '',
        lastMoveSan: '',
        lastFrom: '',
        lastTo: '',
        movesCount: 0,
        timeInitialSec,
        timeIncrementSec,
        whiteTimeMs: timeInitialSec * 1000,
        blackTimeMs: timeInitialSec * 1000,
        whiteUid: seatColor === 'w' ? user.uid : '',
        whiteName: seatColor === 'w' ? safePlayer : '',
        blackUid: seatColor === 'b' ? user.uid : '',
        blackName: seatColor === 'b' ? safePlayer : '',
        drawOfferBy: '',
        lastMoveAtMs: Date.now(),
      };

      const path = `rooms/${code}`;
      try {
        await setDoc(doc(db, 'rooms', code), {
          ...docPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        emitLog('out', 'firestore:create_room', `${code} (${cleanName})`);
        setActiveRoomId(code);
        if (settings.soundEnabled) {
          soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
        }
        return code;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    } finally {
      setBusyAction(false);
    }
    return null;
  };

  const handleJoinRoom = async (codeRaw: string, spectatorOnly = false) => {
    if (!user) return;
    const cleanCode = codeRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanCode) return;
    setBusyAction(true);
    setErrorMsg(null);
    const path = `rooms/${cleanCode}`;
    try {
      const safePlayer = (playerName.trim() || user.displayName || 'Invitado').slice(0, 40);
      let joined = false;

      if (spectatorOnly) {
        const snap = await getDoc(doc(db, 'rooms', cleanCode));
        if (!snap.exists()) {
          setErrorMsg(`No existe ninguna sala con código ${cleanCode}.`);
          return;
        }
        joined = true;
      } else {
        await runTransaction(db, async (tx) => {
          const ref = doc(db, 'rooms', cleanCode);
          const snap = await tx.get(ref);
          if (!snap.exists()) {
            throw new Error('ROOM_NOT_FOUND');
          }
          const data = snap.data() as FirestoreRoomDoc;
          const isAlreadySeated = data.whiteUid === user.uid || data.blackUid === user.uid;
          const isActive = data.status === 'playing' || data.status === 'check';
          if (!isAlreadySeated && isActive) {
            if (!data.whiteUid) {
              tx.update(ref, {
                whiteUid: user.uid,
                whiteName: safePlayer,
                updatedAt: serverTimestamp(),
              });
            } else if (!data.blackUid) {
              tx.update(ref, {
                blackUid: user.uid,
                blackName: safePlayer,
                updatedAt: serverTimestamp(),
              });
            }
          }
          joined = true;
        });
      }

      if (joined) {
        emitLog('out', 'firestore:join_room', cleanCode);
        setActiveRoomId(cleanCode);
        if (settings.soundEnabled) {
          soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'ROOM_NOT_FOUND') {
        setErrorMsg(`No existe ninguna sala con código ${cleanCode}.`);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleMove = async (from: Coord, to: Coord, promotion?: PieceType) => {
    if (!activeRoom || !reconstructedState || !user || myRole === 'spectator') return;
    if (activeRoom.turn !== myRole) return;
    if (activeRoom.status !== 'playing' && activeRoom.status !== 'check') return;

    const result = makeMove(reconstructedState, from, to, promotion);
    if (!result) return;

    const nowMs = Date.now();
    let whiteTimeMs = activeRoom.whiteTimeMs;
    let blackTimeMs = activeRoom.blackTimeMs;

    if (activeRoom.timeInitialSec > 0 && activeRoom.movesCount > 0) {
      const elapsed = Math.max(0, nowMs - (activeRoom.lastMoveAtMs || nowMs));
      const incMs = activeRoom.timeIncrementSec * 1000;
      if (myRole === 'w') {
        whiteTimeMs = Math.max(0, whiteTimeMs - elapsed);
        if (whiteTimeMs > 0 && result.state.status !== 'checkmate') whiteTimeMs += incMs;
      } else {
        blackTimeMs = Math.max(0, blackTimeMs - elapsed);
        if (blackTimeMs > 0 && result.state.status !== 'checkmate') blackTimeMs += incMs;
      }
    }

    const nextStatus = result.state.status;
    const nextWinner: '' | Color = result.state.winner ?? '';
    const pgnBody = formatMovesPgnBody(result.state);
    const san = (result.move.san || '').slice(0, 20);
    const path = `rooms/${activeRoom.id}`;

    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        fen: stateToFen(result.state).slice(0, 300),
        pgn: pgnBody,
        turn: result.state.turn,
        status: nextStatus,
        winner: nextWinner,
        lastMoveSan: san,
        lastFrom: `${from.r},${from.c}`,
        lastTo: `${to.r},${to.c}`,
        movesCount: result.state.history.length,
        whiteTimeMs,
        blackTimeMs,
        drawOfferBy: '',
        lastMoveAtMs: nowMs,
        updatedAt: serverTimestamp(),
      });
      emitLog('out', 'firestore:move', `${activeRoom.id} · ${san}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleOfferDraw = async () => {
    if (!activeRoom || myRole === 'spectator') return;
    const path = `rooms/${activeRoom.id}`;
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        drawOfferBy: myRole,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleRespondDraw = async (accept: boolean) => {
    if (!activeRoom || myRole === 'spectator') return;
    const path = `rooms/${activeRoom.id}`;
    try {
      if (accept) {
        await updateDoc(doc(db, 'rooms', activeRoom.id), {
          status: 'draw_agreed',
          winner: '',
          drawOfferBy: '',
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'rooms', activeRoom.id), {
          drawOfferBy: '',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleResign = async () => {
    if (!activeRoom || myRole === 'spectator') return;
    const path = `rooms/${activeRoom.id}`;
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        status: 'resigned',
        winner: myRole === 'w' ? 'b' : 'w',
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleClaimTimeout = async () => {
    if (!activeRoom || myRole === 'spectator' || activeRoom.timeInitialSec <= 0) return;
    const oppRole: Color = myRole === 'w' ? 'b' : 'w';
    if (activeRoom.turn !== oppRole || displayedClocks[oppRole] > 0) return;
    const path = `rooms/${activeRoom.id}`;
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        status: 'timeout',
        winner: myRole,
        drawOfferBy: '',
        whiteTimeMs: oppRole === 'w' ? 0 : activeRoom.whiteTimeMs,
        blackTimeMs: oppRole === 'b' ? 0 : activeRoom.blackTimeMs,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleRematch = async () => {
    if (!activeRoom || !user || myRole === 'spectator') return;
    const prevRoomId = activeRoom.id;
    const nextCode = await handleCreateRoom({
      overrideForceColor: myRole === 'w' ? 'b' : 'w',
      overrideRoomName: `Revancha · ${activeRoom.name}`.slice(0, 48),
      overridePreset: {
        fen: activeRoom.initialFen,
        rows: activeRoom.rows,
        cols: activeRoom.cols,
        timeInitialSec: activeRoom.timeInitialSec,
        timeIncrementSec: activeRoom.timeIncrementSec,
        isPublic: activeRoom.isPublic,
      },
    });
    if (nextCode) {
      const msgPath = `rooms/${prevRoomId}/messages`;
      try {
        await addDoc(collection(db, 'rooms', prevRoomId, 'messages'), {
          senderUid: user.uid,
          senderName: (playerName.trim() || user.displayName || 'Jugador').slice(0, 40),
          role: 'system',
          text: `Revancha creada (${nextCode}). ¡Pulsa para unirte!`,
          rematchRoomId: nextCode,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
      onToast?.(`Sala de revancha creada: ${nextCode}`);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !user) return;
    const clean = chatText.trim().slice(0, 300);
    if (!clean) return;
    setChatText('');
    const msgPath = `rooms/${activeRoom.id}/messages`;
    try {
      await addDoc(collection(db, 'rooms', activeRoom.id, 'messages'), {
        senderUid: user.uid,
        senderName: (playerName.trim() || user.displayName || 'Jugador').slice(0, 40),
        role: myRole,
        text: clean,
        rematchRoomId: '',
        createdAt: serverTimestamp(),
      });
      emitLog('out', 'firestore:chat', clean);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, msgPath);
    }
  };

  const backendSwitcher = (
    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/5 dark:bg-white/5 text-xs">
      <button
        type="button"
        onClick={() => setMpBackend('firebase')}
        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
          mpBackend === 'firebase'
            ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
            : 'text-neutral-500'
        }`}
      >
        Firebase
      </button>
      <button
        type="button"
        onClick={() => setMpBackend('ws')}
        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
          mpBackend === 'ws'
            ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
            : 'text-neutral-500'
        }`}
      >
        Servidor propio
      </button>
    </div>
  );

  if (mpBackend === 'ws') {
    return (
      <WsMultiplayerPanel
        settings={settings}
        pendingCustomSetup={pendingCustomSetup}
        onConsumeCustomSetup={onConsumeCustomSetup}
        onSendToAnalysis={onSendToAnalysis}
        onWsPacket={onWsPacket}
        adminToken={adminToken}
        secretPerks={secretPerks}
        headerRightExtra={backendSwitcher}
      />
    );
  }

  // Sign-In Gate for Firebase Multiplayer
  if (!authReady) {
    return (
      <div className="py-12 text-center text-sm text-neutral-500">
        Conectando con Firebase…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-8 space-y-4">
        <div className="flex justify-center">{backendSwitcher}</div>
        <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-6 space-y-4 text-center">
          <div className="w-11 h-11 rounded-xl bg-emerald-700/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <Users className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight">Multijugador con Firebase</h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Inicia sesión con Google para usar salas en Firestore entre dispositivos, o cambia a «Servidor propio» para jugar por WebSocket sin Firebase.
            </p>
          </div>
          {authError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-lg">
              {authError}
            </div>
          )}
          <div className="space-y-2">
            <button
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? 'Abriendo Google…' : 'Iniciar sesión con Google'}
            </button>
            <button
              onClick={() => setMpBackend('ws')}
              className="w-full min-h-[38px] px-4 py-2 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium"
            >
              Jugar sin Firebase (Servidor propio WebSocket)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeRoom && reconstructedState) {
    const flipped = myRole === 'b';
    const isGameOver = activeRoom.status !== 'playing' && activeRoom.status !== 'check';
    const captured = getCapturedPieces(reconstructedState);
    const opponentRole: Color = flipped ? 'w' : 'b';
    const selfRole: Color = flipped ? 'b' : 'w';
    const topName = opponentRole === 'w' ? activeRoom.whiteName : activeRoom.blackName;
    const bottomName = selfRole === 'w' ? activeRoom.whiteName : activeRoom.blackName;
    const topClock = opponentRole === 'w' ? displayedClocks.w : displayedClocks.b;
    const bottomClock = selfRole === 'w' ? displayedClocks.w : displayedClocks.b;
    const canClaimTimeout =
      !isGameOver &&
      myRole !== 'spectator' &&
      activeRoom.timeInitialSec > 0 &&
      activeRoom.movesCount > 0 &&
      activeRoom.turn === opponentRole &&
      topClock <= 0;

    const latestRematchMsg = [...roomMessages]
      .reverse()
      .find((m) => m.rematchRoomId && m.rematchRoomId !== activeRoom.id);

    const statusLabel = (() => {
      switch (activeRoom.status) {
        case 'checkmate':
          return `Jaque mate · Ganan ${activeRoom.winner === 'w' ? 'Blancas' : 'Negras'}`;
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
          return `Abandono · Ganan ${activeRoom.winner === 'w' ? 'Blancas' : 'Negras'}`;
        case 'timeout':
          return `Tiempo agotado · Ganan ${activeRoom.winner === 'w' ? 'Blancas' : 'Negras'}`;
        case 'check':
          return `Jaque · Turno de ${activeRoom.turn === 'w' ? 'Blancas' : 'Negras'}`;
        default:
          return `Turno de ${activeRoom.turn === 'w' ? 'Blancas' : 'Negras'}`;
      }
    })();

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {/* Room Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>{activeRoom.name}</span>
                <span className="text-neutral-400">·</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400">
                  {activeRoom.id}
                </span>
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
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {activeRoom.cols}×{activeRoom.rows} ·{' '}
                {myRole === 'spectator'
                  ? 'Modo espectador'
                  : `Juegas con ${myRole === 'w' ? 'Blancas' : 'Negras'}`}{' '}
                · {activeRoom.isPublic ? 'Sala pública' : 'Sala privada'}
              </p>
            </div>
            <button
              onClick={() => {
                setActiveRoomId(null);
                setActiveRoom(null);
                setRoomMessages([]);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
            >
              <LogOut className="w-3.5 h-3.5" /> Salir
            </button>
          </div>

          {/* Opponent Bar */}
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10">
            <div className="text-sm font-medium">
              {topName || 'Esperando oponente…'}
              <span className="ml-2 text-xs text-neutral-500">
                {opponentRole === 'w' ? 'Blancas' : 'Negras'}
              </span>
            </div>
            {activeRoom.timeInitialSec > 0 && (
              <div
                className={`font-mono text-base font-semibold tabular-nums px-2.5 py-0.5 rounded ${
                  activeRoom.turn === opponentRole && !isGameOver
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {formatClock(topClock)}
              </div>
            )}
          </div>

          {/* Board */}
          <div className="max-w-[580px] w-full mx-auto">
            <ChessBoard
              state={reconstructedState}
              settings={{ ...settings, showEvalBar: false, showBestMoveArrow: false }}
              flipped={flipped}
              interactive={myRole !== 'spectator' && !isGameOver && activeRoom.turn === myRole}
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
            />
          </div>

          {/* Self Bar */}
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10">
            <div className="text-sm font-medium">
              {bottomName || 'Asiento libre'}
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
                  activeRoom.turn === selfRole && !isGameOver
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {formatClock(bottomClock)}
              </div>
            )}
          </div>
        </div>

        {/* Right: Status, Actions, Moves & Chat */}
        <div className="lg:col-span-5 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-4">
          <div className="text-sm font-semibold pb-2 border-b border-black/8 dark:border-white/8">
            {statusLabel}
          </div>

          {errorMsg && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Rematch banner if opponent created a rematch room */}
          {latestRematchMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-600/30 flex items-center justify-between gap-2 text-xs">
              <span>Nueva sala de revancha: <strong className="font-mono">{latestRematchMsg.rematchRoomId}</strong></span>
              <button
                onClick={() => void handleJoinRoom(latestRematchMsg.rematchRoomId)}
                className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-medium shrink-0"
              >
                Unirse
              </button>
            </div>
          )}

          {/* Draw Offer Response */}
          {activeRoom.drawOfferBy && myRole !== 'spectator' && activeRoom.drawOfferBy !== myRole && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-xs">
              <span>Tu oponente ofrece tablas</span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => void handleRespondDraw(true)}
                  className="px-2.5 py-1 rounded bg-emerald-700 text-white font-medium"
                >
                  Aceptar
                </button>
                <button
                  onClick={() => void handleRespondDraw(false)}
                  className="px-2.5 py-1 rounded border border-black/15 dark:border-white/15"
                >
                  Rechazar
                </button>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="flex flex-wrap gap-2">
            {!isGameOver && myRole !== 'spectator' && (
              <>
                <button
                  onClick={() => void handleOfferDraw()}
                  disabled={activeRoom.drawOfferBy === myRole}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 disabled:opacity-45 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <Handshake className="w-3.5 h-3.5" />
                  {activeRoom.drawOfferBy === myRole ? 'Tablas ofrecidas' : 'Tablas'}
                </button>
                <button
                  onClick={() => void handleResign()}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-medium flex items-center gap-1.5 hover:bg-red-500/10"
                >
                  <Flag className="w-3.5 h-3.5" /> Rendirse
                </button>
                {canClaimTimeout && (
                  <button
                    onClick={() => void handleClaimTimeout()}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5" /> Reclamar tiempo
                  </button>
                )}
              </>
            )}
            {isGameOver && myRole !== 'spectator' && (
              <button
                onClick={() => void handleRematch()}
                disabled={busyAction}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Revancha
              </button>
            )}
            {(isGameOver || (Boolean(adminToken) && Boolean(secretPerks?.unlockLiveAnalysis))) && (
              <button
                onClick={() => onSendToAnalysis(reconstructedState)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Microscope className="w-3.5 h-3.5" /> Analizar
              </button>
            )}
          </div>

          {/* Move list */}
          <div className="max-h-36 overflow-y-auto border border-black/8 dark:border-white/8 rounded-lg p-2 font-mono text-xs tabular-nums">
            {reconstructedState.history.length === 0 ? (
              <span className="text-neutral-400">Sin jugadas todavía.</span>
            ) : (
              <div className="grid grid-cols-3 gap-y-1">
                {Array.from({ length: Math.ceil(reconstructedState.history.length / 2) }, (_, i) => (
                  <React.Fragment key={i}>
                    <span className="text-neutral-400">{i + 1}.</span>
                    <span>{reconstructedState.history[i * 2]?.san}</span>
                    <span>{reconstructedState.history[i * 2 + 1]?.san ?? ''}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {/* Chat */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
              Chat en vivo (Firestore)
            </h4>
            <div className="h-44 overflow-y-auto border border-black/8 dark:border-white/8 rounded-lg p-2.5 space-y-1.5 text-xs">
              {!canAccessRoomChat ? (
                <p className="text-neutral-400 italic">
                  Chat privado restringido a los jugadores de la sala.
                </p>
              ) : roomMessages.length === 0 ? (
                <p className="text-neutral-400 italic">Sin mensajes aún.</p>
              ) : (
                roomMessages.map((m) => (
                  <div key={m.id} className={m.role === 'system' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                    {m.role !== 'system' && (
                      <span className="font-semibold mr-1.5">{m.senderName}:</span>
                    )}
                    <span>{m.text}</span>
                    {m.rematchRoomId && (
                      <button
                        onClick={() => void handleJoinRoom(m.rematchRoomId)}
                        className="ml-2 underline font-mono text-emerald-700 dark:text-emerald-400"
                      >
                        Ir a {m.rematchRoomId}
                      </button>
                    )}
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
            {canAccessRoomChat && (
              <form onSubmit={(e) => void handleSendChat(e)} className="flex gap-1.5">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  maxLength={300}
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
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Multijugador con Firebase</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Partidas sincronizadas en tiempo real entre dispositivos mediante Cloud Firestore
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {backendSwitcher}
          <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
            <Wifi className="w-4 h-4 text-emerald-600" />
            <span>Conectado · {user.displayName || user.email}</span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/20 px-3.5 py-2.5 rounded-lg">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Create Room */}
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
            disabled={busyAction}
            className="w-full min-h-[44px] py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {busyAction ? 'Creando sala…' : 'Crear y entrar en la sala'}
          </button>
        </div>

        {/* Join & Public Lobby */}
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
              disabled={busyAction || !joinCode.trim()}
              className="min-h-[42px] px-4 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              Unirse
            </button>
          </div>

          {myRooms.length > 0 && (
            <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-1.5">
              <h4 className="text-xs font-semibold text-neutral-500">Tus salas recientes</h4>
              <div className="divide-y divide-black/8 dark:divide-white/8 max-h-36 overflow-y-auto">
                {myRooms.slice(0, 5).map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {r.name} <span className="font-mono text-neutral-500">({r.id})</span>
                      </div>
                      <div className="text-[11px] text-neutral-500 tabular-nums">
                        {r.isPublic ? 'Pública' : 'Privada'} · {r.movesCount} jug. · {r.status}
                      </div>
                    </div>
                    <button
                      onClick={() => void handleJoinRoom(r.id)}
                      className="min-h-[30px] px-2.5 rounded-md border border-black/15 dark:border-white/15 hover:bg-emerald-700 hover:text-white text-xs font-medium shrink-0"
                    >
                      Entrar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Salas públicas abiertas</h4>
              <span className="text-[11px] text-neutral-500 tabular-nums">
                {lobbyRooms.length} disponibles
              </span>
            </div>
            {lobbyRooms.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">
                No hay salas públicas ahora mismo. Crea la primera y comparte el código.
              </p>
            ) : (
              <div className="divide-y divide-black/8 dark:divide-white/8 max-h-64 overflow-y-auto">
                {lobbyRooms.map((r) => {
                  const hasSeat = !r.whiteUid || !r.blackUid;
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
                        onClick={() => void handleJoinRoom(r.id, !hasSeat)}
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
