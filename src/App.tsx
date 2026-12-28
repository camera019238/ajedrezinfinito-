import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  FlipVertical2,
  History,
  Microscope,
  Palette,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnalysisEngine,
  CLASSIFICATION_META,
  buildGameReviewReport,
  evaluatePosition,
  formatEval,
  getInitialNonPawnMaterial,
  reviewSingleMoveDetailed,
} from './chess/analysis.ts';
import {
  cloneGameState,
  cloneStateWithoutHistory,
  createStandardState,
  exportPgn,
  getCapturedPieces,
  makeMove,
  parseFen,
  stateToFen,
} from './chess/engine.ts';
import { BOT_LEVELS } from './chess/presets.ts';
import { soundEngine } from './chess/sounds.ts';
import type {
  AnalysisSnapshot,
  Arrow,
  Color,
  Coord,
  GameReviewReport,
  GameState,
  MoveClassification,
  PieceType,
  ReviewDepth,
  ReviewMoveDetail,
  VisualSettings,
} from './chess/types.ts';
import { DEFAULT_VISUAL_SETTINGS } from './chess/types.ts';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { BoardEditorView } from './components/BoardEditorView.tsx';
import { ChessBoard } from './components/ChessBoard.tsx';
import { EvalSparkline } from './components/EvalSparkline.tsx';
import { GameReviewView } from './components/GameReviewView.tsx';
import type { WsPacketLog } from './components/MultiplayerView.tsx';
import { MultiplayerView } from './components/MultiplayerView.tsx';
import { VisualCustomizer } from './components/VisualCustomizer.tsx';

type AppTab = 'play' | 'review' | 'analysis' | 'customize' | 'multiplayer' | 'admin';
type PlayMode = 'bot' | 'local' | 'analysis';

interface SavedGame {
  id: string;
  title: string;
  date: string;
  fen: string;
  initialFen: string;
  rows: number;
  cols: number;
  movesCount: number;
  result: string;
  pgn: string;
}

const STORAGE_SETTINGS_KEY = 'ajedrez_infinito_settings_v1';
const STORAGE_GAMES_KEY = 'ajedrez_infinito_games_v1';

function loadSettings(): VisualSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_VISUAL_SETTINGS;
    return { ...DEFAULT_VISUAL_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_VISUAL_SETTINGS;
  }
}

function loadSavedGames(): SavedGame[] {
  try {
    const raw = localStorage.getItem(STORAGE_GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [settings, setSettings] = useState<VisualSettings>(loadSettings);
  const [activeTab, setActiveTab] = useState<AppTab>('play');
  const [customizeSubTab, setCustomizeSubTab] = useState<'editor' | 'visuals'>('editor');

  // Core game & navigation state
  const [initialState, setInitialState] = useState<GameState>(() => createStandardState());
  const [liveState, setLiveState] = useState<GameState>(() => createStandardState());
  const [viewPly, setViewPly] = useState<number>(0); // 0 = initial, history.length = latest
  const [playMode, setPlayMode] = useState<PlayMode>('bot');
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [botLevelId, setBotLevelId] = useState('intermediate');
  const [flipped, setFlipped] = useState(false);
  const [drawMode, setDrawMode] = useState(false);
  const [customArrows, setCustomArrows] = useState<Arrow[]>([]);
  const [botThinking, setBotThinking] = useState(false);

  // Infinite Analysis state
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [analysisSnap, setAnalysisSnap] = useState<AnalysisSnapshot | null>(null);
  const [reviewEvals, setReviewEvals] = useState<number[]>([]);
  const [reviewClasses, setReviewClasses] = useState<MoveClassification[]>([]);
  const [reviewAccuracy, setReviewAccuracy] = useState<{ w: number; b: number } | null>(null);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);
  const [reviewDepth, setReviewDepth] = useState<ReviewDepth>('standard');
  const [reviewing, setReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number } | null>(null);
  const engineRef = useRef<AnalysisEngine>(new AnalysisEngine());
  const analysisTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewCancelRef = useRef(false);

  // History archive
  const [savedGames, setSavedGames] = useState<SavedGame[]>(loadSavedGames);
  const [toast, setToast] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [maxBoardDimension, setMaxBoardDimension] = useState(12);
  const [pendingMpSetup, setPendingMpSetup] = useState<{ fen: string; rows: number; cols: number } | null>(null);
  const [wsPackets, setWsPackets] = useState<WsPacketLog[]>([]);
  const wsPacketsRef = useRef<WsPacketLog[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Persist visual settings
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Automatic Dark Mode sync with prefers-color-scheme
  useEffect(() => {
    try {
      const mq = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
      const apply = () => {
        const shouldDark =
          settings.themeMode === 'dark' || (settings.themeMode === 'auto' && Boolean(mq?.matches));
        document.documentElement.classList.toggle('dark', shouldDark);
      };
      apply();
      if (mq && typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', apply);
        return () => mq.removeEventListener('change', apply);
      }
    } catch {
      document.documentElement.classList.toggle('dark', settings.themeMode === 'dark');
    }
  }, [settings.themeMode]);

  // Fetch initial public server config
  useEffect(() => {
    fetch('/api/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg) return;
        if (typeof cfg.maxBoardDimension === 'number') setMaxBoardDimension(cfg.maxBoardDimension);
        if (typeof cfg.announcement === 'string' && cfg.announcement) setAnnouncement(cfg.announcement);
      })
      .catch(() => {});
  }, []);

  // Compute displayed GameState for viewPly safely
  const displayedState = useMemo(() => {
    if (viewPly >= liveState.history.length) return liveState;
    if (viewPly <= 0) return cloneGameState(initialState);
    try {
      const snap = liveState.history[viewPly - 1];
      if (!snap?.fen) return liveState;
      const parsed = parseFen(snap.fen, liveState.rows, liveState.cols);
      parsed.history = liveState.history.slice(0, viewPly);
      return parsed;
    } catch {
      return liveState;
    }
  }, [liveState, initialState, viewPly]);

  const updateSettings = useCallback((patch: Partial<VisualSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Play sound for a move
  const triggerMoveSound = useCallback(
    (nextState: GameState, isCapture: boolean, isCastling: boolean, isPromotion: boolean) => {
      if (!settings.soundEnabled) return;
      if (
        nextState.status === 'checkmate' ||
        nextState.status === 'stalemate' ||
        nextState.status.startsWith('draw')
      ) {
        soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
      } else if (nextState.status === 'check') {
        soundEngine.play('check', settings.soundPack, settings.soundVolume);
      } else if (isPromotion) {
        soundEngine.play('promote', settings.soundPack, settings.soundVolume);
      } else if (isCastling) {
        soundEngine.play('castle', settings.soundPack, settings.soundVolume);
      } else if (isCapture) {
        soundEngine.play('capture', settings.soundPack, settings.soundVolume);
      } else {
        soundEngine.play('move', settings.soundPack, settings.soundVolume);
      }
    },
    [settings.soundEnabled, settings.soundPack, settings.soundVolume],
  );

  const archiveCurrentGame = useCallback(
    (st: GameState, initSt: GameState) => {
      if (st.history.length < 2) return;
      const result =
        st.status === 'checkmate'
          ? st.winner === 'w'
            ? '1-0'
            : '0-1'
          : st.status.startsWith('draw') || st.status === 'stalemate'
            ? '1/2-1/2'
            : '*';
      const entry: SavedGame = {
        id: `${Date.now()}`,
        title: `Partida ${st.cols}×${st.rows}`,
        date: new Date().toLocaleDateString('es-ES'),
        fen: stateToFen(st),
        initialFen: stateToFen(initSt),
        rows: st.rows,
        cols: st.cols,
        movesCount: st.history.length,
        result,
        pgn: exportPgn(st),
      };
      setSavedGames((prev) => {
        const next = [entry, ...prev].slice(0, 25);
        try {
          localStorage.setItem(STORAGE_GAMES_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [],
  );

  const handleUserMove = useCallback(
    (from: Coord, to: Coord, promotion?: PieceType) => {
      // Allow branching from historical ply in analysis mode
      const baseState = viewPly < liveState.history.length ? displayedState : liveState;
      const result = makeMove(baseState, from, to, promotion);
      if (!result) return;

      setLiveState(result.state);
      setViewPly(result.state.history.length);
      setCustomArrows([]);
      setAnalysisSnap(null);

      triggerMoveSound(
        result.state,
        Boolean(result.move.captured),
        Boolean(result.move.isCastling),
        Boolean(result.move.promotion),
      );

      if (playMode === 'local' && settings.flipOnTurnLocal) {
        setFlipped(result.state.turn === 'b');
      }

      if (
        result.state.status === 'checkmate' ||
        result.state.status === 'stalemate' ||
        result.state.status.startsWith('draw')
      ) {
        archiveCurrentGame(result.state, initialState);
      }
    },
    [
      viewPly,
      liveState,
      displayedState,
      triggerMoveSound,
      playMode,
      settings.flipOnTurnLocal,
      archiveCurrentGame,
      initialState,
    ],
  );

  // Bot turn runner
  useEffect(() => {
    if (activeTab !== 'play' || playMode !== 'bot') return;
    if (viewPly < liveState.history.length) return;
    if (liveState.status !== 'playing' && liveState.status !== 'check') return;
    if (liveState.turn === playerColor) return;

    const bot = BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[2];
    setBotThinking(true);
    const timer = setTimeout(() => {
      try {
        const botEngine = new AnalysisEngine();
        const pick = botEngine.pickBotMove(liveState, bot.depth, bot.randomness);
        setBotThinking(false);
        if (pick) {
          const res = makeMove(liveState, pick.move.from, pick.move.to, pick.move.promotion);
          if (res) {
            setLiveState(res.state);
            setViewPly(res.state.history.length);
            triggerMoveSound(
              res.state,
              Boolean(res.move.captured),
              Boolean(res.move.isCastling),
              Boolean(res.move.promotion),
            );
            if (
              res.state.status === 'checkmate' ||
              res.state.status === 'stalemate' ||
              res.state.status.startsWith('draw')
            ) {
              archiveCurrentGame(res.state, initialState);
            }
          }
        }
      } catch (err) {
        console.error('Error en el motor:', err);
        setBotThinking(false);
      }
    }, bot.delayMs);

    return () => {
      clearTimeout(timer);
      setBotThinking(false);
    };
  }, [
    activeTab,
    playMode,
    viewPly,
    liveState,
    playerColor,
    botLevelId,
    triggerMoveSound,
    archiveCurrentGame,
    initialState,
  ]);

  // Infinite Depth-Iterative Analysis Loop (strictly time-sliced & safe)
  useEffect(() => {
    const shouldRun =
      analysisRunning && (activeTab === 'analysis' || activeTab === 'play');
    if (!shouldRun) {
      engineRef.current.abort();
      if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
      return;
    }

    const engine = engineRef.current;
    engine.startSession();
    let cancelled = false;
    let currentDepth = 1;
    const isLargeBoard = displayedState.rows * displayedState.cols > 64;
    const maxCap = isLargeBoard ? 3 : 6;

    const step = () => {
      if (cancelled) return;
      try {
        const snap = engine.analyzeDepth(
          displayedState,
          currentDepth,
          3,
          isLargeBoard ? 6000 : currentDepth <= 3 ? 12000 : 18000,
          isLargeBoard ? 65 : 85,
        );
        if (cancelled) return;
        setAnalysisSnap({ ...snap, isRunning: currentDepth < maxCap });

        if (snap.mate !== null || currentDepth >= maxCap) {
          return;
        }
        currentDepth++;
        analysisTimerRef.current = setTimeout(step, 80);
      } catch (err) {
        console.error('Error en análisis:', err);
        setAnalysisRunning(false);
      }
    };

    analysisTimerRef.current = setTimeout(step, 60);

    return () => {
      cancelled = true;
      engine.abort();
      if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
    };
  }, [analysisRunning, activeTab, displayedState]);

  // Auto-enable analysis when switching to Análisis tab
  const switchTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab === 'analysis') {
      setPlayMode('analysis');
      setAnalysisRunning(true);
    } else if (tab === 'admin') {
      setWsPackets([...wsPacketsRef.current]);
    }
  };

  // Start a new standard game
  const startNewStandardGame = useCallback(
    (customInit?: GameState, modeOverride?: PlayMode) => {
      const next = customInit ? cloneGameState(customInit) : createStandardState();
      setInitialState(cloneGameState(next));
      setLiveState(next);
      setViewPly(0);
      setCustomArrows([]);
      setAnalysisSnap(null);
      setReviewEvals([]);
      setReviewClasses([]);
      setReviewAccuracy(null);
      setReviewReport(null);
      reviewCancelRef.current = true;
      setReviewing(false);
      setReviewProgress(null);
      if (modeOverride) setPlayMode(modeOverride);
      if (modeOverride === 'analysis') setAnalysisRunning(true);
      if (settings.soundEnabled) soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
    },
    [settings.soundEnabled, settings.soundPack, settings.soundVolume],
  );

  const handleUndoMove = () => {
    if (liveState.history.length === 0) return;
    const stepsBack = playMode === 'bot' && liveState.history.length >= 2 && liveState.turn === playerColor ? 2 : 1;
    const targetPly = Math.max(0, liveState.history.length - stepsBack);
    if (targetPly === 0) {
      setLiveState(cloneGameState(initialState));
      setViewPly(0);
    } else {
      const snap = liveState.history[targetPly - 1];
      const restored = parseFen(snap.fen, liveState.rows, liveState.cols);
      restored.history = liveState.history.slice(0, targetPly);
      setLiveState(restored);
      setViewPly(targetPly);
    }
    setAnalysisSnap(null);
  };

  const cancelGameReview = useCallback(() => {
    reviewCancelRef.current = true;
    setReviewing(false);
    setReviewProgress(null);
  }, []);

  const runFullGameReview = useCallback(
    (
      depthOverride?: ReviewDepth,
      initOverride?: GameState,
      finalOverride?: GameState,
    ) => {
      const targetInit = initOverride ?? initialState;
      const targetFinal = finalOverride ?? liveState;
      const depth = depthOverride ?? reviewDepth;

      if (targetFinal.history.length === 0) {
        showToast('Juega algunas jugadas antes de revisar la partida.');
        return;
      }

      reviewCancelRef.current = false;
      setReviewing(true);
      setAnalysisRunning(false);
      const moves = targetFinal.history.map((h) => h.move);
      const sim = cloneStateWithoutHistory(targetInit);
      const initMaterial = getInitialNonPawnMaterial(sim);
      const initEval = evaluatePosition(sim);
      const engine = new AnalysisEngine();
      const evals: number[] = [initEval];
      const classes: MoveClassification[] = [];
      const details: ReviewMoveDetail[] = [];
      let idx = 0;

      setReviewProgress({ done: 0, total: moves.length });
      setReviewReport(null);

      const processNext = () => {
        if (reviewCancelRef.current) return;
        if (idx >= moves.length) {
          const finalReport = buildGameReviewReport(
            details,
            initEval,
            depth,
            targetInit.rows,
            targetInit.cols,
            true,
          );
          setReviewReport(finalReport);
          setReviewEvals(evals);
          setReviewClasses(classes);
          setReviewAccuracy({
            w: finalReport.whiteAccuracy,
            b: finalReport.blackAccuracy,
          });
          setReviewing(false);
          setReviewProgress(null);
          showToast('Revisión detallada lista.');
          return;
        }

        try {
          const detail = reviewSingleMoveDetailed(
            engine,
            sim,
            moves[idx],
            idx + 1,
            initMaterial,
            depth,
          );
          details.push(detail);
          evals.push(detail.evalAfter);
          classes.push(detail.classification);
        } catch {
          // Keep moving safely if any single move fails review
        }

        idx++;
        setReviewProgress({ done: idx, total: moves.length });
        if (idx % 2 === 0 || idx === moves.length) {
          const partial = buildGameReviewReport(
            details,
            initEval,
            depth,
            targetInit.rows,
            targetInit.cols,
            false,
          );
          setReviewReport(partial);
          setReviewEvals([...evals]);
          setReviewClasses([...classes]);
          setReviewAccuracy({
            w: partial.whiteAccuracy,
            b: partial.blackAccuracy,
          });
        }
        setTimeout(processNext, 12);
      };

      setTimeout(processNext, 16);
    },
    [initialState, liveState, reviewDepth, showToast],
  );

  // Keyboard shortcuts for Chromebook
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (activeTab !== 'play' && activeTab !== 'analysis' && activeTab !== 'review') return;
      if (e.key === 'ArrowLeft') setViewPly((p) => Math.max(0, p - 1));
      else if (e.key === 'ArrowRight') setViewPly((p) => Math.min(liveState.history.length, p + 1));
      else if (e.key === 'Home') setViewPly(0);
      else if (e.key === 'End') setViewPly(liveState.history.length);
      else if (e.key.toLowerCase() === 'f') setFlipped((f) => !f);
      else if (e.key === ' ' && activeTab !== 'review') {
        e.preventDefault();
        setAnalysisRunning((r) => !r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, liveState.history.length]);

  const handleSavePgn = () => {
    const pgn = exportPgn(liveState);
    const blob = new Blob([pgn], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ajedrez-infinito-${Date.now()}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Archivo PGN descargado.');
  };

  const captured = useMemo(() => getCapturedPieces(displayedState), [displayedState]);

  const statusText = useMemo(() => {
    const s = displayedState.status;
    if (s === 'checkmate') {
      return `Jaque mate · Ganan ${displayedState.winner === 'w' ? 'Blancas' : 'Negras'}`;
    }
    if (s === 'stalemate') return 'Tablas por ahogado';
    if (s === 'draw_repetition') return 'Tablas por repetición';
    if (s === 'draw_50') return 'Tablas (regla de 50)';
    if (s === 'draw_insufficient') return 'Tablas (material insuficiente)';
    if (s === 'check') return `Jaque · Mueven ${displayedState.turn === 'w' ? 'Blancas' : 'Negras'}`;
    if (botThinking) return 'El motor está pensando…';
    return `Turno de ${displayedState.turn === 'w' ? 'Blancas' : 'Negras'}`;
  }, [displayedState, botThinking]);

  const evalText = analysisSnap
    ? formatEval(analysisSnap.evalCp, analysisSnap.mate)
    : reviewEvals[viewPly] !== undefined
      ? formatEval(reviewEvals[viewPly], null)
      : '0.00';

  const currentEvalCp = analysisSnap?.evalCp ?? reviewEvals[viewPly] ?? 0;
  const currentEvalMate = analysisSnap?.mate ?? null;

  const isPlayOrAnalysis = activeTab === 'play' || activeTab === 'analysis';
  const navItems: { id: AppTab; label: string; mobileLabel: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'play', label: 'Jugar', mobileLabel: 'Jugar', Icon: Swords },
    { id: 'review', label: 'Revisión', mobileLabel: 'Revisión', Icon: ClipboardCheck },
    { id: 'analysis', label: 'Análisis', mobileLabel: 'Análisis', Icon: Microscope },
    { id: 'customize', label: 'Personalizar', mobileLabel: 'Ajustes', Icon: SlidersHorizontal },
    { id: 'multiplayer', label: 'En vivo', mobileLabel: 'En vivo', Icon: Users },
    { id: 'admin', label: 'Admin', mobileLabel: 'Admin', Icon: Shield },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f5f2] dark:bg-[#121417] text-[#141619] dark:text-[#f2f4f7] transition-colors duration-200">
      {/* Top Bar Contract: 3 zones (Wordmark — Nav Links — Primary Action) */}
      <header className="sticky top-0 z-30 h-14 bg-[#f6f5f2]/92 dark:bg-[#121417]/92 backdrop-blur-md border-b border-black/10 dark:border-white/10">
        <div className="max-w-7xl h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            onClick={() => switchTab('play')}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 text-left"
          >
            Ajedrez Infinito
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-600 dark:text-neutral-400">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => switchTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-neutral-900 dark:text-white border-emerald-700 dark:border-emerald-500'
                      : 'border-transparent hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              onClick={() => {
                startNewStandardGame(undefined, 'bot');
                setActiveTab('play');
              }}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              Nueva partida
            </button>
          </div>
        </div>
      </header>

      {/* Global Admin Announcement Banner */}
      {announcement && (
        <div className="bg-emerald-700 text-white text-xs px-4 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <span>{announcement}</span>
            <button
              onClick={() => setAnnouncement(null)}
              className="p-0.5 hover:opacity-80"
              aria-label="Cerrar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-24 md:pb-10">
        {isPlayOrAnalysis && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
            {/* Board Column */}
            <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-2.5">
              {/* Top Mode / Info Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5">
                  {(
                    [
                      { id: 'bot', label: 'Contra motor' },
                      { id: 'local', label: '2 jugadores' },
                      { id: 'analysis', label: 'Análisis libre' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        setPlayMode(m.id);
                        if (m.id === 'analysis') setAnalysisRunning(true);
                      }}
                      className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        playMode === m.id
                          ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-neutral-900 dark:text-white tabular-nums">
                    {displayedState.cols}×{displayedState.rows}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{statusText}</span>
                </div>
              </div>

              {/* Interactive Board */}
              <div className="max-w-[660px] w-full mx-auto">
                <ChessBoard
                  state={displayedState}
                  settings={settings}
                  flipped={flipped}
                  interactive={displayedState.status === 'playing' || displayedState.status === 'check'}
                  allowedColor={
                    playMode === 'bot'
                      ? viewPly < liveState.history.length
                        ? 'both'
                        : playerColor
                      : 'both'
                  }
                  bestMove={analysisRunning ? analysisSnap?.bestMove ?? null : null}
                  customArrows={customArrows}
                  onArrowsChange={setCustomArrows}
                  onMove={handleUserMove}
                  drawMode={drawMode}
                  evalCp={currentEvalCp}
                  evalMate={currentEvalMate}
                />
              </div>

              {/* Material & Quick Board Controls */}
              <div className="max-w-[660px] w-full mx-auto flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setViewPly(0)}
                    disabled={viewPly === 0}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Inicio"
                  >
                    <ChevronFirst className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                    disabled={viewPly === 0}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Jugada anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setViewPly((p) => Math.min(liveState.history.length, p + 1))}
                    disabled={viewPly >= liveState.history.length}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Jugada siguiente"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setViewPly(liveState.history.length)}
                    disabled={viewPly >= liveState.history.length}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Final"
                  >
                    <ChevronLast className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setFlipped((f) => !f)}
                    className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1.5 text-xs font-medium"
                    title="Girar tablero (tecla F)"
                  >
                    <FlipVertical2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Girar</span>
                  </button>
                  <button
                    onClick={() => setDrawMode((d) => !d)}
                    className={`min-w-[40px] min-h-[40px] px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-medium transition-colors ${
                      drawMode
                        ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                    title="Dibujar flechas y casillas (útil en móvil)"
                  >
                    <PenTool className="w-4 h-4" />
                    <span className="hidden sm:inline">Flechas</span>
                  </button>
                  <button
                    onClick={handleUndoMove}
                    disabled={liveState.history.length === 0}
                    className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center gap-1.5 text-xs font-medium"
                    title="Deshacer jugada"
                  >
                    <Undo2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Deshacer</span>
                  </button>
                  <button
                    onClick={() => startNewStandardGame(initialState)}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center"
                    title="Reiniciar esta posición"
                    aria-label="Reiniciar posición"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Side Panel: Engine Analysis, Controls, Moves & History */}
            <aside className="lg:col-span-5 xl:col-span-4 space-y-4">
              {/* Bot Settings when playing vs engine */}
              {playMode === 'bot' && (
                <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Oponente motor</h2>
                    <div className="flex p-0.5 rounded-md bg-black/5 dark:bg-white/5 text-xs">
                      {(['w', 'b'] as const).map((c) => (
                        <button
                          key={c}
                          onClick={() => {
                            setPlayerColor(c);
                            setFlipped(c === 'b');
                          }}
                          className={`px-2.5 py-1 rounded font-medium ${
                            playerColor === c
                              ? 'bg-white dark:bg-[#2c313a] shadow-sm text-neutral-900 dark:text-white'
                              : 'text-neutral-500'
                          }`}
                        >
                          {c === 'w' ? 'Blancas' : 'Negras'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {BOT_LEVELS.map((lv) => (
                      <button
                        key={lv.id}
                        onClick={() => setBotLevelId(lv.id)}
                        className={`py-1.5 rounded-md text-center transition-colors border ${
                          botLevelId === lv.id
                            ? 'border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300'
                            : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <div className="text-[11px] font-mono font-semibold tabular-nums">
                          {lv.elo}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Infinite Analysis Panel */}
              <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">Análisis infinito</h2>
                    <p className="text-[11px] text-neutral-500 tabular-nums font-mono">
                      {analysisSnap
                        ? `Prof. ${analysisSnap.depth} · ${analysisSnap.nps.toLocaleString()} n/s`
                        : 'En pausa'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-base font-semibold tabular-nums px-2.5 py-0.5 rounded-md ${
                        currentEvalCp >= 0
                          ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white'
                          : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                      }`}
                    >
                      {evalText}
                    </span>
                    <button
                      onClick={() => setAnalysisRunning((r) => !r)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                        analysisRunning
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                          : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      }`}
                    >
                      {analysisRunning ? (
                        <>
                          <Pause className="w-3.5 h-3.5" /> Pausar
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" /> Analizar
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Multi-PV Top 3 Lines */}
                {analysisRunning && analysisSnap && analysisSnap.lines.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-black/8 dark:border-white/8">
                    {analysisSnap.lines.map((line, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 text-xs font-mono py-1 px-2 rounded-md bg-black/3 dark:bg-white/4"
                      >
                        <span className="font-semibold tabular-nums w-12 shrink-0 text-emerald-700 dark:text-emerald-400">
                          {formatEval(line.score, line.mate)}
                        </span>
                        <span className="text-neutral-700 dark:text-neutral-300 leading-snug break-words">
                          {line.pvSan.join(' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Game Review & Advantage Graph */}
                <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      onClick={() => {
                        setActiveTab('review');
                        if (!reviewing && !reviewReport && liveState.history.length > 0) {
                          runFullGameReview(reviewDepth);
                        }
                      }}
                      disabled={liveState.history.length === 0 && !reviewReport}
                      className="min-h-[36px] px-3 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      {reviewing
                        ? reviewProgress
                          ? `Revisando (${reviewProgress.done}/${reviewProgress.total})`
                          : 'Revisando…'
                        : reviewReport
                          ? 'Ver revisión'
                          : 'Revisar partida'}
                    </button>
                    {reviewAccuracy && (
                      <div className="text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                        B: <strong>{reviewAccuracy.w}%</strong> · N:{' '}
                        <strong>{reviewAccuracy.b}%</strong>
                      </div>
                    )}
                  </div>
                  <EvalSparkline
                    evals={reviewEvals}
                    activePly={viewPly}
                    onSelectPly={(p) => setViewPly(Math.min(liveState.history.length, p))}
                  />
                </div>
              </div>

              {/* Move History & Material */}
              <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Jugadas</h2>
                  <span className="text-xs font-mono tabular-nums text-neutral-500">
                    {captured.advantage === 0
                      ? 'Material igualado'
                      : `Ventaja ${captured.advantage > 0 ? 'B' : 'N'} +${Math.abs(captured.advantage)}`}
                  </span>
                </div>

                <div className="max-h-52 overflow-y-auto border border-black/8 dark:border-white/8 rounded-lg p-2">
                  {liveState.history.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-4 text-center">
                      Realiza la primera jugada en el tablero.
                    </p>
                  ) : (
                    <div className="space-y-0.5 text-xs font-mono tabular-nums">
                      {Array.from({ length: Math.ceil(liveState.history.length / 2) }, (_, i) => {
                        const wIdx = i * 2;
                        const bIdx = i * 2 + 1;
                        const wMove = liveState.history[wIdx];
                        const bMove = liveState.history[bIdx];
                        const wCls = reviewClasses[wIdx];
                        const bCls = reviewClasses[bIdx];
                        return (
                          <div key={i} className="grid grid-cols-12 items-center gap-1">
                            <span className="col-span-2 text-neutral-400 pl-1">{i + 1}.</span>
                            <button
                              onClick={() => setViewPly(wIdx + 1)}
                              className={`col-span-5 text-left px-2 py-1 rounded flex items-center justify-between ${
                                viewPly === wIdx + 1
                                  ? 'bg-emerald-600/18 text-emerald-900 dark:text-emerald-200 font-semibold'
                                  : 'hover:bg-black/5 dark:hover:bg-white/5'
                              }`}
                            >
                              <span>{wMove?.san}</span>
                              {wCls && wCls !== 'buena' && (
                                <span className={`text-[10px] ${CLASSIFICATION_META[wCls].colorClass}`}>
                                  {CLASSIFICATION_META[wCls].symbol}
                                </span>
                              )}
                            </button>
                            {bMove ? (
                              <button
                                onClick={() => setViewPly(bIdx + 1)}
                                className={`col-span-5 text-left px-2 py-1 rounded flex items-center justify-between ${
                                  viewPly === bIdx + 1
                                    ? 'bg-emerald-600/18 text-emerald-900 dark:text-emerald-200 font-semibold'
                                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <span>{bMove.san}</span>
                                {bCls && bCls !== 'buena' && (
                                  <span className={`text-[10px] ${CLASSIFICATION_META[bCls].colorClass}`}>
                                    {CLASSIFICATION_META[bCls].symbol}
                                  </span>
                                )}
                              </button>
                            ) : (
                              <span className="col-span-5" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(stateToFen(displayedState)).catch(() => {});
                      showToast('FEN copiado al portapapeles.');
                    }}
                    className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-black/12 dark:border-white/12 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Copy className="w-3.5 h-3.5" /> FEN
                  </button>
                  <button
                    onClick={handleSavePgn}
                    className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-black/12 dark:border-white/12 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Download className="w-3.5 h-3.5" /> PGN
                  </button>
                  <button
                    onClick={() => {
                      archiveCurrentGame(liveState, initialState);
                      showToast('Partida guardada en el historial.');
                    }}
                    disabled={liveState.history.length < 2}
                    className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-black/12 dark:border-white/12 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40"
                  >
                    <History className="w-3.5 h-3.5" /> Guardar
                  </button>
                </div>
              </div>

              {/* Saved Games Archive */}
              {savedGames.length > 0 && (
                <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-2">
                  <h2 className="text-sm font-semibold">Partidas guardadas</h2>
                  <div className="divide-y divide-black/8 dark:divide-white/8 max-h-40 overflow-y-auto">
                    {savedGames.slice(0, 8).map((g) => (
                      <div key={g.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {g.title} · <span className="font-mono">{g.result}</span>
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {g.date} · {g.movesCount} jug.
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            try {
                              const parsed = parseFen(g.fen, g.rows, g.cols);
                              startNewStandardGame(parsed, 'analysis');
                              setActiveTab('analysis');
                            } catch {
                              showToast('No se pudo cargar la posición.');
                            }
                          }}
                          className="text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          Analizar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* Dedicated Game Review Tab */}
        {activeTab === 'review' && (
          <GameReviewView
            settings={settings}
            initialState={initialState}
            liveState={liveState}
            viewPly={viewPly}
            onChangePly={(p) => setViewPly(Math.max(0, Math.min(liveState.history.length, p)))}
            report={reviewReport}
            reviewing={reviewing}
            reviewProgress={reviewProgress}
            reviewDepth={reviewDepth}
            onChangeDepth={setReviewDepth}
            onStartReview={(d) => runFullGameReview(d)}
            onCancelReview={cancelGameReview}
            savedGames={savedGames}
            onLoadGame={(initSt, finalSt, autoReview) => {
              reviewCancelRef.current = true;
              setReviewing(false);
              setReviewProgress(null);
              setInitialState(cloneGameState(initSt));
              setLiveState(cloneGameState(finalSt));
              setViewPly(0);
              setReviewReport(null);
              setReviewEvals([]);
              setReviewClasses([]);
              setReviewAccuracy(null);
              if (autoReview && finalSt.history.length > 0) {
                setTimeout(() => runFullGameReview(reviewDepth, initSt, finalSt), 30);
              }
            }}
            onOpenAnalysis={(st) => {
              startNewStandardGame(st, 'analysis');
              setActiveTab('analysis');
            }}
            onGoPlay={() => setActiveTab('play')}
            onToast={showToast}
          />
        )}

        {/* Customize Tab: Board Dimensions/Editor + Visual/Audio Settings */}
        {activeTab === 'customize' && (
          <div className="space-y-5">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5 w-fit">
              <button
                onClick={() => setCustomizeSubTab('editor')}
                className={`min-h-[38px] px-4 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors ${
                  customizeSubTab === 'editor'
                    ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Tablero y posiciones
              </button>
              <button
                onClick={() => setCustomizeSubTab('visuals')}
                className={`min-h-[38px] px-4 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors ${
                  customizeSubTab === 'visuals'
                    ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <Palette className="w-3.5 h-3.5" /> Visuales, animaciones y sonidos
              </button>
            </div>

            {customizeSubTab === 'editor' ? (
              <BoardEditorView
                settings={settings}
                maxDimension={maxBoardDimension}
                onStartPlay={(st) => {
                  startNewStandardGame(st, 'local');
                  setActiveTab('play');
                }}
                onStartAnalysis={(st) => {
                  startNewStandardGame(st, 'analysis');
                  setActiveTab('analysis');
                }}
                onCreateMultiplayer={(fen, rows, cols) => {
                  setPendingMpSetup({ fen, rows, cols });
                  setActiveTab('multiplayer');
                }}
              />
            ) : (
              <div className="max-w-3xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 sm:p-6">
                <VisualCustomizer
                  settings={settings}
                  onChange={updateSettings}
                  onReset={() => setSettings(DEFAULT_VISUAL_SETTINGS)}
                />
              </div>
            )}
          </div>
        )}

        {/* Multiplayer Tab */}
        {activeTab === 'multiplayer' && (
          <MultiplayerView
            settings={settings}
            pendingCustomSetup={pendingMpSetup}
            onConsumeCustomSetup={() => setPendingMpSetup(null)}
            onSendToAnalysis={(st) => {
              startNewStandardGame(st, 'analysis');
              setActiveTab('analysis');
            }}
            onAnnouncement={(msg) => setAnnouncement(msg)}
            onWsPacket={(pkt) => {
              wsPacketsRef.current = [pkt, ...wsPacketsRef.current].slice(0, 60);
            }}
            onRemoteConfig={(cfg) => {
              if (typeof cfg.maxBoardDimension === 'number') setMaxBoardDimension(cfg.maxBoardDimension);
              if (typeof cfg.announcement === 'string' && cfg.announcement) setAnnouncement(cfg.announcement);
            }}
          />
        )}

        {/* Encrypted Admin Dashboard & DevTools */}
        {activeTab === 'admin' && (
          <AdminDashboardView
            settings={settings}
            wsPackets={wsPackets}
            currentFen={stateToFen(displayedState)}
            onInjectFen={(fen) => {
              try {
                const parsed = parseFen(fen);
                startNewStandardGame(parsed, 'analysis');
                setActiveTab('analysis');
                showToast('Posición FEN inyectada en el tablero.');
              } catch {
                showToast('FEN inválido.');
              }
            }}
            onSettingsChange={updateSettings}
            onClearPackets={() => {
              wsPacketsRef.current = [];
              setWsPackets([]);
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Thumb-friendly >=44px targets) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#f6f5f2]/95 dark:bg-[#121417]/95 backdrop-blur-md border-t border-black/10 dark:border-white/10 grid grid-cols-6 pb-safe"
      >
        {navItems.map(({ id, mobileLabel, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => switchTab(id)}
              className={`min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors px-0.5 ${
                active ? 'text-emerald-700 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <Icon className="w-4.5 h-4.5" />
              <span className="truncate max-w-full">{mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Quiet Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 px-4 py-2.5 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
