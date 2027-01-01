import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Flag,
  FlipVertical2,
  GraduationCap,
  History,
  Home,
  Lightbulb,
  Lock,
  Maximize2,
  MessageSquareText,
  Microscope,
  Minimize2,
  Palette,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnalysisEngine,
  CLASSIFICATION_META,
  buildGameReviewReport,
  detectOpening,
  evaluatePosition,
  formatEval,
  getInitialNonPawnMaterial,
  getOpeningBookCandidates,
  reviewSingleMoveDetailed,
} from './chess/analysis.ts';
import {
  cloneGameState,
  cloneStateWithoutHistory,
  coordToAlgebraic,
  createStandardState,
  exportPgn,
  formatMoveSan,
  getCapturedPieces,
  getLegalMoves,
  makeMove,
  makeMoveForced,
  parseFen,
  stateToFen,
} from './chess/engine.ts';
import { downloadAinf, exportAinf } from './chess/ainf.ts';
import { BOT_LEVELS } from './chess/presets.ts';
import { soundEngine } from './chess/sounds.ts';
import { ClassificationIconSvg, ScrollDocumentSvg, TrophySvg } from './components/SymbolIcons.tsx';
import type {
  AdminSecretPerks,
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
import { DEFAULT_ADMIN_PERKS, DEFAULT_VISUAL_SETTINGS, PIECE_NAMES_ES } from './chess/types.ts';
import { AcademiaView, type AcademiaSection } from './components/AcademiaView.tsx';
import { AdminCheatToolbar } from './components/AdminCheatToolbar.tsx';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { ApiCommentaryCard, type ApiCommentaryData } from './components/ApiCommentaryCard.tsx';
import { BoardEditorView } from './components/BoardEditorView.tsx';
import { BoardFitFrame } from './components/BoardFitFrame.tsx';
import { ChessBoard } from './components/ChessBoard.tsx';
import { ChessPiece } from './components/ChessPiece.tsx';
import { EvalSparkline } from './components/EvalSparkline.tsx';
import { GameReviewView } from './components/GameReviewView.tsx';
import { MainMenuView } from './components/MainMenuView.tsx';
import type { WsPacketLog } from './components/MultiplayerView.tsx';
import { MultiplayerView } from './components/MultiplayerView.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { QuizGeneratorView } from './components/QuizGeneratorView.tsx';
import { VictoryOverlay } from './components/VictoryOverlay.tsx';
import { VisualCustomizer } from './components/VisualCustomizer.tsx';
import { LocalAuthProvider, useLocalAuth } from './auth/LocalAuthContext.tsx';
import { FirebaseAccountButton } from './components/FirebaseAccountButton.tsx';
import { FirebaseProvider, useFirebase } from './firebase/FirebaseContext.tsx';
import { TACTICAL_PUZZLES, algebraicToCoord } from './chess/puzzles.ts';
import { apiUrl, isJsonResponse } from './utils/serverUrl.ts';

type AppTab = 'menu' | 'play' | 'academia' | 'review' | 'analysis' | 'customize' | 'multiplayer' | 'admin';
type PlayMode = 'bot' | 'local' | 'analysis';
type DockTab = 'analysis' | 'moves' | 'bot' | 'puzzles' | 'saved';

const STORAGE_PUZZLES_KEY = 'ajedrez_infinito_puzzles_v1';
const STORAGE_WIN_STREAK_KEY = 'ajedrez_infinito_win_streak_v1';
const LOCAL_CLOCK_PRESETS = [
  { id: 'off', label: 'Sin reloj', seconds: 0, inc: 0 },
  { id: '1+0', label: '1+0', seconds: 60, inc: 0 },
  { id: '3+2', label: '3+2', seconds: 180, inc: 2 },
  { id: '5+0', label: '5+0', seconds: 300, inc: 0 },
  { id: '10+5', label: '10+5', seconds: 600, inc: 5 },
] as const;

function formatClockTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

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
const STORAGE_SESSION_KEY = 'ajedrez_infinito_progress_v1';

interface LocalProgressSnapshot {
  initialState?: GameState;
  liveState?: GameState;
  viewPly?: number;
  playMode?: PlayMode;
  playerColor?: Color;
  botLevelId?: string;
  flipped?: boolean;
  activeTab?: AppTab;
  dockTab?: DockTab;
  clockPresetId?: string;
  clockWhiteSec?: number;
  clockBlackSec?: number;
  activePuzzleId?: string | null;
  secretFilter?: 'none' | 'matrix' | 'disco' | 'retro';
  mobileFocusMode?: boolean;
}

function isValidGameState(st: unknown): st is GameState {
  if (!st || typeof st !== 'object') return false;
  const g = st as Partial<GameState>;
  if (
    typeof g.rows !== 'number' ||
    typeof g.cols !== 'number' ||
    g.rows < 4 ||
    g.rows > 16 ||
    g.cols < 4 ||
    g.cols > 16 ||
    !Array.isArray(g.board) ||
    g.board.length !== g.rows ||
    !Array.isArray(g.history) ||
    (g.turn !== 'w' && g.turn !== 'b') ||
    typeof g.status !== 'string'
  ) {
    return false;
  }
  for (let r = 0; r < g.rows; r++) {
    const row = g.board[r];
    if (!Array.isArray(row) || row.length !== g.cols) return false;
  }
  for (let i = 0; i < g.history.length; i++) {
    const h = g.history[i];
    if (!h || typeof h !== 'object' || !h.move || !h.move.from || !h.move.to || typeof h.san !== 'string') {
      return false;
    }
  }
  return true;
}

const VALID_APP_TABS: ReadonlySet<string> = new Set(['menu', 'play', 'review', 'analysis', 'customize', 'multiplayer', 'admin']);
const VALID_PLAY_MODES: ReadonlySet<string> = new Set(['bot', 'local', 'analysis']);
const VALID_DOCK_TABS: ReadonlySet<string> = new Set(['analysis', 'moves', 'bot', 'puzzles', 'saved']);
const VALID_SECRET_FILTERS: ReadonlySet<string> = new Set(['none', 'matrix', 'disco', 'retro']);

function loadLocalProgress(): LocalProgressSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalProgressSnapshot;
    if (!parsed || typeof parsed !== 'object') return {};
    const validInit = isValidGameState(parsed.initialState) ? parsed.initialState : undefined;
    const validLive = isValidGameState(parsed.liveState) ? parsed.liveState : undefined;
    const sameDims = Boolean(validInit && validLive && validInit.rows === validLive.rows && validInit.cols === validLive.cols);
    return {
      ...parsed,
      initialState: sameDims ? validInit : undefined,
      liveState: sameDims ? validLive : undefined,
      activeTab: parsed.activeTab && VALID_APP_TABS.has(parsed.activeTab) && parsed.activeTab !== 'admin' ? parsed.activeTab : undefined,
      playMode: parsed.playMode && VALID_PLAY_MODES.has(parsed.playMode) ? parsed.playMode : undefined,
      dockTab: parsed.dockTab && VALID_DOCK_TABS.has(parsed.dockTab) ? parsed.dockTab : undefined,
      playerColor: parsed.playerColor === 'w' || parsed.playerColor === 'b' ? parsed.playerColor : undefined,
      secretFilter: parsed.secretFilter && VALID_SECRET_FILTERS.has(parsed.secretFilter) ? parsed.secretFilter : undefined,
      clockWhiteSec: typeof parsed.clockWhiteSec === 'number' && Number.isFinite(parsed.clockWhiteSec) ? Math.max(0, parsed.clockWhiteSec) : undefined,
      clockBlackSec: typeof parsed.clockBlackSec === 'number' && Number.isFinite(parsed.clockBlackSec) ? Math.max(0, parsed.clockBlackSec) : undefined,
    };
  } catch {
    return {};
  }
}

function loadSettings(): VisualSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_VISUAL_SETTINGS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_VISUAL_SETTINGS;
    return { ...DEFAULT_VISUAL_SETTINGS, ...parsed };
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
  return (
    <LocalAuthProvider>
      <FirebaseProvider>
        <AppContent />
      </FirebaseProvider>
    </LocalAuthProvider>
  );
}

function AppContent() {
  const {
    user,
    profile,
    cloudGames,
    saveCloudSettings,
    saveCloudGame,
    deleteCloudGame,
    recordMatchOutcome,
  } = useFirebase();
  const {
    localUser,
    saveLocalAccountSettings,
    saveLocalAccountGame,
    deleteLocalAccountGame,
    recordLocalAccountOutcome,
    saveLocalAccountProgress,
    loadLocalAccountProgress,
  } = useLocalAuth();
  const savedProgress = useMemo(() => loadLocalProgress(), []);
  const [settings, setSettings] = useState<VisualSettings>(loadSettings);
  const [activeTab, setActiveTab] = useState<AppTab>('menu');
  const [customizeSubTab, setCustomizeSubTab] = useState<'editor' | 'visuals'>('editor');
  const [dockTab, setDockTab] = useState<DockTab>(() => savedProgress.dockTab ?? 'analysis');

  // Core game & navigation state (hydrated from localStorage)
  const [initialState, setInitialState] = useState<GameState>(
    () => savedProgress.initialState ?? createStandardState(),
  );
  const [liveState, setLiveState] = useState<GameState>(
    () => savedProgress.liveState ?? createStandardState(),
  );
  const [viewPly, setViewPly] = useState<number>(() => {
    const len = savedProgress.liveState?.history.length ?? 0;
    const savedPly = savedProgress.viewPly;
    return typeof savedPly === 'number' && savedPly >= 0 && savedPly <= len ? savedPly : len;
  });
  const [playMode, setPlayMode] = useState<PlayMode>(() => savedProgress.playMode ?? 'bot');
  const [playerColor, setPlayerColor] = useState<Color>(() => savedProgress.playerColor ?? 'w');
  const [botLevelId, setBotLevelId] = useState<string>(() => savedProgress.botLevelId ?? 'starter');
  const [flipped, setFlipped] = useState<boolean>(() => Boolean(savedProgress.flipped));
  const [academiaSection, setAcademiaSection] = useState<AcademiaSection>('openings');
  const [drawMode, setDrawMode] = useState(false);
  const [customArrows, setCustomArrows] = useState<Arrow[]>([]);
  const [botThinking, setBotThinking] = useState(false);

  // Infinite Analysis state
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [analysisSnap, setAnalysisSnap] = useState<AnalysisSnapshot | null>(null);
  const [analysisSource, setAnalysisSource] = useState<'api' | 'local' | null>(null);
  const [apiCommentaryByFen, setApiCommentaryByFen] = useState<
    Record<string, { data: ApiCommentaryData; fromKv: boolean }>
  >({});
  const [apiCommentaryLoading, setApiCommentaryLoading] = useState(false);
  const [apiCommentaryError, setApiCommentaryError] = useState<string | null>(null);
  const commentaryAbortRef = useRef<AbortController | null>(null);
  const [reviewEvals, setReviewEvals] = useState<number[]>([]);
  const [reviewClasses, setReviewClasses] = useState<MoveClassification[]>([]);
  const [reviewAccuracy, setReviewAccuracy] = useState<{ w: number; b: number } | null>(null);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);
  const [reviewDepth, setReviewDepth] = useState<ReviewDepth>('standard');
  const [reviewing, setReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number } | null>(null);
  const engineRef = useRef<AnalysisEngine>(new AnalysisEngine());
  const secretEngineRef = useRef<AnalysisEngine>(new AnalysisEngine());
  const analysisTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewCancelRef = useRef(false);

  // Authenticated Admin session & secret perks (memory only — never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminPerks, setAdminPerks] = useState<AdminSecretPerks>(DEFAULT_ADMIN_PERKS);
  const [secretHint, setSecretHint] = useState<{
    from: Coord;
    to: Coord;
    evalText: string;
  } | null>(null);

  // Active Cheat States
  const [laserAiming, setLaserAiming] = useState(false);
  const [laserBeam, setLaserBeam] = useState<{ at: Coord; key: number } | null>(null);
  const [nuclearBlast, setNuclearBlast] = useState<{ at: Coord; key: number } | null>(null);
  const [boardShakeKey, setBoardShakeKey] = useState<number>(0);
  const [summoningPiece, setSummoningPiece] = useState<PieceType | null>(null);
  const [hiddenReservePieces, setHiddenReservePieces] = useState<Record<string, Color>>({});
  const [rivalPanicText, setRivalPanicText] = useState<string | null>(null);
  const [showBribeModal, setShowBribeModal] = useState(false);
  const [confettiKey, setConfettiKey] = useState<number | null>(null);
  const [victoryOverlayDismissed, setVictoryOverlayDismissed] = useState(false);
  const [winStreak, setWinStreak] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(STORAGE_WIN_STREAK_KEY) || '0');
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    } catch {
      return 0;
    }
  });
  const streakRecordedRef = useRef<string | null>(null);
  const [secretFilter, setSecretFilter] = useState<'none' | 'matrix' | 'disco' | 'retro'>(
    () => savedProgress.secretFilter ?? 'none',
  );
  const [stealthToolbarHidden, setStealthToolbarHidden] = useState(false);
  const [mobileDockOpen, setMobileDockOpen] = useState(false);
  const [mobileFocusMode, setMobileFocusMode] = useState<boolean>(() =>
    Boolean(savedProgress.mobileFocusMode),
  );
  const titleTapCountRef = useRef<{ count: number; last: number }>({ count: 0, last: 0 });
  const konamiIdxRef = useRef(0);

  // Local Clock state (optional, for bot & 2 jug.)
  const [clockPresetId, setClockPresetId] = useState<string>(
    () => savedProgress.clockPresetId ?? 'off',
  );
  const [clockWhiteSec, setClockWhiteSec] = useState<number>(
    () => savedProgress.clockWhiteSec ?? 0,
  );
  const [clockBlackSec, setClockBlackSec] = useState<number>(
    () => savedProgress.clockBlackSec ?? 0,
  );

  // Auto-replay state
  const [autoReplaying, setAutoReplaying] = useState(false);

  // Tactical Puzzles state
  const [activePuzzleId, setActivePuzzleId] = useState<string | null>(
    () => savedProgress.activePuzzleId ?? null,
  );
  const [puzzleHintVisible, setPuzzleHintVisible] = useState(false);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [solvedPuzzles, setSolvedPuzzles] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PUZZLES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // History archive (local fallback + Firebase cloud + independent server account)
  const [localSavedGames, setLocalSavedGames] = useState<SavedGame[]>(loadSavedGames);
  const savedGames = useMemo<SavedGame[]>(() => {
    const seen = new Set<string>();
    const merged: SavedGame[] = [];
    const pushGame = (g: SavedGame) => {
      if (seen.has(g.id)) return;
      seen.add(g.id);
      merged.push(g);
    };
    if (user && cloudGames.length > 0) {
      for (const cg of cloudGames) {
        pushGame({
          id: cg.id,
          title: cg.title,
          date: cg.date,
          fen: cg.fen,
          initialFen: cg.initialFen,
          rows: cg.rows,
          cols: cg.cols,
          movesCount: cg.movesCount,
          result: cg.result,
          pgn: cg.pgn,
        });
      }
    }
    if (localUser && localUser.games.length > 0) {
      for (const sg of localUser.games) {
        pushGame({
          id: sg.id,
          title: sg.title,
          date: sg.date,
          fen: sg.fen,
          initialFen: sg.initialFen,
          rows: sg.rows,
          cols: sg.cols,
          movesCount: sg.movesCount,
          result: sg.result,
          pgn: sg.pgn,
        });
      }
    }
    for (const lg of localSavedGames) {
      pushGame(lg);
    }
    return merged.slice(0, 40);
  }, [user, cloudGames, localUser, localSavedGames]);
  const [toast, setToast] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [maxBoardDimension, setMaxBoardDimension] = useState(12);
  const [pendingMpSetup, setPendingMpSetup] = useState<{ fen: string; rows: number; cols: number } | null>(null);
  const [wsPackets, setWsPackets] = useState<WsPacketLog[]>([]);
  const wsPacketsRef = useRef<WsPacketLog[]>([]);
  const hydratedProfileUidRef = useRef<string | null>(null);
  const hydratedLocalUidRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Hydrate visual settings once per login from Firestore profile
  useEffect(() => {
    if (!profile) {
      hydratedProfileUidRef.current = null;
      return;
    }
    if (hydratedProfileUidRef.current !== profile.uid) {
      hydratedProfileUidRef.current = profile.uid;
      setSettings(profile.settings);
    }
  }, [profile]);

  // Hydrate visual settings once per login from independent server account (when Firebase isn't overriding)
  useEffect(() => {
    if (!localUser) {
      hydratedLocalUidRef.current = null;
      return;
    }
    if (hydratedLocalUidRef.current !== localUser.id) {
      hydratedLocalUidRef.current = localUser.id;
      if (!profile && localUser.settings) {
        setSettings(localUser.settings);
      }
    }
  }, [localUser, profile]);

  // Persist visual settings to localStorage & debounced cloud/server sync
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
    const serialized = JSON.stringify(settings);
    const needCloud = Boolean(user && profile && serialized !== JSON.stringify(profile.settings));
    const needLocalServer = Boolean(
      localUser && (!localUser.settings || serialized !== JSON.stringify(localUser.settings)),
    );
    if (!needCloud && !needLocalServer) return;
    const timer = setTimeout(() => {
      if (needCloud) saveCloudSettings(settings).catch(() => {});
      if (needLocalServer) saveLocalAccountSettings(settings).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [settings, user, profile, localUser, saveCloudSettings, saveLocalAccountSettings]);

  // Persist active match, move history, clock, puzzle & view state locally (never admin tokens/passwords)
  useEffect(() => {
    try {
      const payload: LocalProgressSnapshot = {
        initialState,
        liveState,
        viewPly: Math.max(0, Math.min(viewPly, liveState.history.length)),
        playMode,
        playerColor,
        botLevelId,
        flipped,
        activeTab: activeTab === 'admin' ? 'menu' : activeTab,
        dockTab,
        clockPresetId,
        clockWhiteSec,
        clockBlackSec,
        activePuzzleId,
        secretFilter,
        mobileFocusMode,
      };
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    initialState,
    liveState,
    viewPly,
    playMode,
    playerColor,
    botLevelId,
    flipped,
    activeTab,
    dockTab,
    clockPresetId,
    clockWhiteSec,
    clockBlackSec,
    activePuzzleId,
    secretFilter,
    mobileFocusMode,
  ]);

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
    fetch(apiUrl('/api/config'))
      .then((r) => (r.ok && isJsonResponse(r) ? r.json() : null))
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

  const currentOpening = useMemo(
    () =>
      detectOpening(
        displayedState.history.map((h) => h.san),
        displayedState.rows,
        displayedState.cols,
      ),
    [displayedState.history, displayedState.rows, displayedState.cols],
  );

  const bookCandidates = useMemo(
    () =>
      getOpeningBookCandidates(
        displayedState.history.map((h) => h.san),
        displayedState.rows,
        displayedState.cols,
      ),
    [displayedState.history, displayedState.rows, displayedState.cols],
  );

  // Analysis lock: only available when game ends (or no moves yet), unless admin overrides
  const isLiveGameFinished =
    liveState.status === 'checkmate' ||
    liveState.status === 'stalemate' ||
    liveState.status === 'resigned' ||
    liveState.status === 'timeout' ||
    liveState.status.startsWith('draw');

  const isGameInProgress =
    (liveState.status === 'playing' || liveState.status === 'check') &&
    liveState.history.length > 0;

  const adminUnlockedAnalysis = Boolean(adminToken && adminPerks.unlockLiveAnalysis);
  const canUseLiveAnalysis = !isGameInProgress || isLiveGameFinished || adminUnlockedAnalysis;
  const inActiveMatch = isGameInProgress && !isLiveGameFinished;
  const canUndoNow =
    liveState.history.length > 0 &&
    (playMode !== 'bot' ||
      !isGameInProgress ||
      isLiveGameFinished ||
      Boolean(adminToken && adminPerks.extraUndoEnabled));

  // Automatically hide the locked analysis tab while a match is underway
  useEffect(() => {
    if (inActiveMatch && !canUseLiveAnalysis && (dockTab === 'analysis' || dockTab === 'saved' || dockTab === 'puzzles')) {
      setDockTab('moves');
    }
  }, [inActiveMatch, canUseLiveAnalysis, dockTab]);

  // Local Clock ticking & timeout detection
  useEffect(() => {
    const preset = LOCAL_CLOCK_PRESETS.find((p) => p.id === clockPresetId);
    if (!preset || preset.seconds <= 0 || !inActiveMatch || activePuzzleId || playMode === 'analysis') return;
    if (viewPly < liveState.history.length) return;
    const id = setInterval(() => {
      if (liveState.turn === 'w') {
        setClockWhiteSec((prev) => {
          if (prev <= 1) {
            setLiveState((st) => ({ ...st, status: 'timeout', winner: 'b' }));
            showToast('Tiempo agotado para Blancas.');
            return 0;
          }
          return prev - 1;
        });
      } else {
        setClockBlackSec((prev) => {
          if (prev <= 1) {
            setLiveState((st) => ({ ...st, status: 'timeout', winner: 'w' }));
            showToast('Tiempo agotado para Negras.');
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [clockPresetId, inActiveMatch, activePuzzleId, playMode, viewPly, liveState.history.length, liveState.turn, showToast]);

  // Auto-replay stepping timer
  useEffect(() => {
    if (!autoReplaying) return;
    if (viewPly >= liveState.history.length) {
      setAutoReplaying(false);
      return;
    }
    const id = setTimeout(() => {
      setViewPly((p) => Math.min(liveState.history.length, p + 1));
    }, 850);
    return () => clearTimeout(id);
  }, [autoReplaying, viewPly, liveState.history.length]);

  const updateSettings = useCallback((patch: Partial<VisualSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Play sound for a move
  const triggerMoveSound = useCallback(
    (nextState: GameState, isCapture: boolean, isCastling: boolean, isPromotion: boolean) => {
      if (!settings.soundEnabled) return;

      // Meme sound pack override
      if (adminToken && adminPerks.memeSounds) {
        if (
          nextState.status === 'checkmate' ||
          nextState.status === 'stalemate' ||
          nextState.status.startsWith('draw')
        ) {
          soundEngine.playMeme('victory', settings.soundVolume);
          return;
        }
        if (nextState.status === 'check') {
          soundEngine.playMeme('airhorn', settings.soundVolume);
          return;
        }
        if (isPromotion) {
          soundEngine.playMeme('magic', settings.soundVolume);
          return;
        }
        if (isCapture) {
          soundEngine.playMeme('bonk', settings.soundVolume);
          return;
        }
      }

      if (
        nextState.status === 'checkmate' ||
        nextState.status === 'resigned' ||
        nextState.status === 'timeout'
      ) {
        const playerWon =
          playMode === 'bot' ? nextState.winner === playerColor : nextState.winner !== null;
        if (playerWon) {
          soundEngine.play('victoryFanfare', settings.soundPack, settings.soundVolume);
        } else {
          soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
        }
      } else if (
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
    [settings.soundEnabled, settings.soundPack, settings.soundVolume, adminToken, adminPerks.memeSounds],
  );

  const archiveCurrentGame = useCallback(
    (st: GameState, initSt: GameState, trackOutcome = false) => {
      if (trackOutcome) {
        const endKey = `${st.history.length}_${st.status}_${st.winner ?? 'd'}`;
        if (streakRecordedRef.current !== endKey) {
          streakRecordedRef.current = endKey;
          const isWin =
            (st.status === 'checkmate' || st.status === 'resigned' || st.status === 'timeout') &&
            (playMode === 'bot' ? st.winner === playerColor : st.winner !== null);
          const isLoss =
            playMode === 'bot' &&
            (st.status === 'checkmate' || st.status === 'resigned' || st.status === 'timeout') &&
            st.winner !== playerColor;
          setWinStreak((prev) => {
            const nextVal = isWin ? prev + 1 : isLoss ? 0 : prev;
            try {
              localStorage.setItem(STORAGE_WIN_STREAK_KEY, String(nextVal));
            } catch {
              // ignore storage errors
            }
            return nextVal;
          });
          setVictoryOverlayDismissed(false);
        }
      }
      if (st.history.length < 2) return;
      const result: '1-0' | '0-1' | '1/2-1/2' | '*' =
        st.status === 'checkmate' || st.status === 'resigned' || st.status === 'timeout'
          ? st.winner === 'w'
            ? '1-0'
            : '0-1'
          : st.status.startsWith('draw') || st.status === 'stalemate'
            ? '1/2-1/2'
            : '*';
      const entryId = `g_${Date.now()}`;
      const botObj = playMode === 'bot' ? (BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[1]) : null;
      const opponentName = botObj ? `Bot ${botObj.name} (${botObj.elo})` : 'Partida local';
      const entry: SavedGame = {
        id: entryId,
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
      setLocalSavedGames((prev) => {
        const next = [entry, ...prev].slice(0, 25);
        try {
          localStorage.setItem(STORAGE_GAMES_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });

      if (user) {
        saveCloudGame({
          ...entry,
          result,
          mode: playMode,
          opponentName,
        }).catch(() => {});
      }
      if (localUser) {
        saveLocalAccountGame({
          ...entry,
          result,
          mode: playMode,
          opponentName,
        }).catch(() => {});
      }

      if (trackOutcome && playMode === 'bot' && result !== '*') {
        const outcome: 'win' | 'loss' | 'draw' =
          result === '1/2-1/2'
            ? 'draw'
            : (result === '1-0' && playerColor === 'w') || (result === '0-1' && playerColor === 'b')
              ? 'win'
              : 'loss';
        if (user) recordMatchOutcome(outcome, false).catch(() => {});
        if (localUser) recordLocalAccountOutcome(outcome, false).catch(() => {});
      }
    },
    [
      playMode,
      botLevelId,
      playerColor,
      user,
      localUser,
      saveCloudGame,
      saveLocalAccountGame,
      recordMatchOutcome,
      recordLocalAccountOutcome,
    ],
  );

  const PANIC_QUOTES = useMemo(
    () => [
      '¿Eso era un peón o un misil balístico?!',
      '¡Mamá, ven a buscarme!',
      'No me comas la dama, por favor...',
      'Mi algoritmo no contemplaba esta salvajada.',
      '¡Árbitro! ¡Esa pieza acaba de romper las leyes de la física!',
      'Creo que apagué el horno... o quizá no.',
      'Calculando probabilidad de victoria: 0.000001%.',
      '¿Se puede pedir tablas por lloriqueo?',
      '¡Esto no sale en el libro de aperturas!',
      'Siento una perturbación en el tablero...',
      '¿De verdad acaba de hacer eso?!',
    ],
    [],
  );

  const handleUserMove = useCallback(
    (from: Coord, to: Coord, promotion?: PieceType) => {
      // Allow branching from historical ply in analysis mode
      const baseState = viewPly < liveState.history.length ? displayedState : liveState;
      const allowFree = Boolean(adminToken && adminPerks.allowIllegalMoves);
      const result = allowFree
        ? makeMoveForced(baseState, from, to, promotion)
        : makeMove(baseState, from, to, promotion);
      if (!result) return;

      let nextGameState = result.state;

      // Nuclear Pawn 3x3 blast effect
      if (adminToken && adminPerks.nuclearPawn && result.move.piece.type === 'p' && result.move.captured) {
        const blastState = cloneGameState(result.state);
        let vaporizedCount = 0;
        const blastTo = result.move.to;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = blastTo.r + dr;
            const nc = blastTo.c + dc;
            if (nr >= 0 && nr < blastState.rows && nc >= 0 && nc < blastState.cols) {
              const target = blastState.board[nr][nc];
              if (target && target.color !== result.move.piece.color) {
                blastState.board[nr][nc] = null;
                vaporizedCount++;
              }
            }
          }
        }
        setNuclearBlast({ at: blastTo, key: Date.now() });
        setBoardShakeKey(Date.now());
        setTimeout(() => setNuclearBlast(null), 800);
        soundEngine.playMeme('boom', 0.95);
        showToast(`¡DETONACIÓN NUCLEAR TÁCTICA! (${vaporizedCount} piezas enemigas vaporizadas)`);
        nextGameState = blastState;
      }

      // Pawn Turbo: auto-promote every moved pawn to a Queen
      if (adminToken && adminPerks.pawnTurbo && result.move.piece.type === 'p' && !result.move.promotion) {
        const promoState = cloneGameState(nextGameState);
        promoState.board[result.move.to.r][result.move.to.c] = {
          type: 'q',
          color: result.move.piece.color,
        };
        nextGameState = promoState;
        soundEngine.playMeme('magic', 0.6);
      }

      // Infinite Turn: keep the turn on the same player
      if (
        adminToken &&
        adminPerks.infiniteTurn &&
        (nextGameState.status === 'playing' || nextGameState.status === 'check')
      ) {
        const keepState = cloneGameState(nextGameState);
        keepState.turn = baseState.turn;
        nextGameState = keepState;
      }

      // Confetti Blast on capture or check
      if (
        adminToken &&
        adminPerks.confettiBlast &&
        (result.move.captured || nextGameState.status === 'check' || nextGameState.status === 'checkmate')
      ) {
        setConfettiKey(Date.now());
        setTimeout(() => setConfettiKey(null), 1100);
      }

      // Rival Panic quote
      if (adminToken && adminPerks.rivalPanic) {
        const randomQuote = PANIC_QUOTES[Math.floor(Math.random() * PANIC_QUOTES.length)];
        setRivalPanicText(randomQuote);
        setTimeout(() => setRivalPanicText(null), 6000);
      }

      // Tactical puzzle validation
      if (activePuzzleId) {
        const puzzle = TACTICAL_PUZZLES.find((p) => p.id === activePuzzleId);
        if (puzzle) {
          const expFrom = algebraicToCoord(puzzle.solutionFrom, baseState.rows);
          const expTo = algebraicToCoord(puzzle.solutionTo, baseState.rows);
          if (from.r === expFrom.r && from.c === expFrom.c && to.r === expTo.r && to.c === expTo.c) {
            setSolvedPuzzles((prev) => {
              if (prev.includes(puzzle.id)) return prev;
              const next = [...prev, puzzle.id];
              try {
                localStorage.setItem(STORAGE_PUZZLES_KEY, JSON.stringify(next));
              } catch {
                // ignore
              }
              return next;
            });
            setConfettiKey(Date.now());
            setTimeout(() => setConfettiKey(null), 1100);
            soundEngine.playMeme('victory', 0.65);
            showToast(`¡Puzzle resuelto! ${puzzle.explanation}`);
          } else {
            showToast('No es la mejor jugada. Prueba otra o pulsa Pista.');
            return;
          }
        }
      }

      // Add clock increment for local timed games
      const clockPreset = LOCAL_CLOCK_PRESETS.find((p) => p.id === clockPresetId);
      if (clockPreset && clockPreset.inc > 0 && !activePuzzleId) {
        if (baseState.turn === 'w') setClockWhiteSec((s) => s + clockPreset.inc);
        else setClockBlackSec((s) => s + clockPreset.inc);
      }

      setLiveState(nextGameState);
      setViewPly(nextGameState.history.length);
      setCustomArrows([]);
      setAnalysisSnap(null);
      setHiddenReservePieces((prev) => {
        const fromKey = `${from.r},${from.c}`;
        const toKey = `${to.r},${to.c}`;
        if (!prev[fromKey] && !prev[toKey]) return prev;
        const next = { ...prev };
        delete next[fromKey];
        delete next[toKey];
        return next;
      });

      triggerMoveSound(
        nextGameState,
        Boolean(result.move.captured),
        Boolean(result.move.isCastling),
        Boolean(result.move.promotion),
      );

      if (playMode === 'local' && settings.flipOnTurnLocal) {
        setFlipped(nextGameState.turn === 'b');
      }

      if (
        !activePuzzleId &&
        (nextGameState.status === 'checkmate' ||
          nextGameState.status === 'stalemate' ||
          nextGameState.status.startsWith('draw'))
      ) {
        archiveCurrentGame(nextGameState, initialState, true);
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
      adminToken,
      adminPerks.allowIllegalMoves,
      adminPerks.nuclearPawn,
      adminPerks.rivalPanic,
      adminPerks.pawnTurbo,
      adminPerks.infiniteTurn,
      adminPerks.confettiBlast,
      activePuzzleId,
      clockPresetId,
      PANIC_QUOTES,
      showToast,
    ],
  );

  const handleLaserClick = (coord: Coord) => {
    const targetPiece = liveState.board[coord.r]?.[coord.c];
    if (!targetPiece) {
      showToast('Apunta a una pieza para disparar.');
      return;
    }
    setLaserBeam({ at: coord, key: Date.now() });
    setBoardShakeKey(Date.now());
    soundEngine.playMeme('laser', 0.9);
    setTimeout(() => setLaserBeam(null), 400);

    const nextState = cloneGameState(liveState);
    nextState.board[coord.r][coord.c] = null;
    setLiveState(nextState);
    showToast(
      `¡${PIECE_NAMES_ES[targetPiece.type]} ${targetPiece.color === 'w' ? 'blanca' : 'negra'} desintegrada por el rayo orbital!`,
    );
    setLaserAiming(false);
  };

  const handleTransmutePiece = (coord: Coord) => {
    const p = liveState.board[coord.r]?.[coord.c];
    if (!p) return;
    const nextState = cloneGameState(liveState);
    const nextType: PieceType =
      p.type === 'p' ? 'q' : p.type === 'q' ? 'c' : p.type === 'c' ? 'a' : 'q';
    nextState.board[coord.r][coord.c] = { ...p, type: nextType };
    setLiveState(nextState);
    soundEngine.playMeme('magic', 0.85);
    showToast(`¡Alquimia Divina! Pieza transmutada a ${PIECE_NAMES_ES[nextType]}.`);
  };

  const handleSummonDrop = (coord: Coord) => {
    if (!summoningPiece) return;
    if (liveState.board[coord.r]?.[coord.c]) {
      showToast('Esa casilla está ocupada.');
      return;
    }
    const ownerColor: Color = playMode === 'local' ? liveState.turn : playerColor;
    const nextState = cloneGameState(liveState);
    nextState.board[coord.r][coord.c] = {
      type: summoningPiece,
      color: ownerColor,
    };
    setLiveState(nextState);
    setHiddenReservePieces((prev) => ({
      ...prev,
      [`${coord.r},${coord.c}`]: ownerColor,
    }));
    soundEngine.playMeme('bonk', 0.8);
    showToast(
      `¡${PIECE_NAMES_ES[summoningPiece]} de reserva oculto en ${coordToAlgebraic(coord, nextState.rows)} hasta que se mueva!`,
    );
    setSummoningPiece(null);
  };

  const handleZaWarudo = () => {
    setBoardShakeKey(Date.now());
    soundEngine.playMeme('teleport', 0.9);
    soundEngine.playMeme('bonk', 0.8);
    if (botThinking) {
      setBotThinking(false);
    }
    setRivalPanicText('¡¿EL TIEMPO SE HA DETENIDO?! ¡NO ME PUEDO MOVER!');
    showToast('¡ZA WARUDO! El rival ha quedado aturdido y paralizado en su cálculo.');
  };

  const handleBribeReferee = () => {
    soundEngine.playMeme('victory', 0.95);
    const nextState = cloneGameState(liveState);
    nextState.status = 'resigned';
    nextState.winner = playerColor;
    setLiveState(nextState);
    setShowBribeModal(true);
    showToast('¡Soborno procesado! Victoria legal concedida por el Comité Arbitral.');
  };

  const handleFlipTable = () => {
    setBoardShakeKey(Date.now());
    soundEngine.playMeme('boom', 0.9);
    const oppColor = playerColor === 'w' ? 'b' : 'w';
    const nextState = cloneGameState(liveState);
    let removed = 0;
    for (let r = 0; r < nextState.rows; r++) {
      for (let c = 0; c < nextState.cols; c++) {
        const p = nextState.board[r][c];
        if (p && p.color === oppColor && p.type !== 'k') {
          nextState.board[r][c] = null;
          removed++;
        }
      }
    }
    setLiveState(nextState);
    setRivalPanicText('¡EL RIVAL HA VOLCADO EL TABLERO!');
    showToast(`¡Has volcado el tablero! ${removed} piezas rivales salieron volando.`);
  };

  const triggerConfetti = useCallback(() => {
    setConfettiKey(Date.now());
    setTimeout(() => setConfettiKey(null), 1100);
    soundEngine.playMeme('magic', 0.45);
  }, []);

  const cycleSecretFilter = useCallback(() => {
    setSecretFilter((prev) => {
      const order: ('none' | 'matrix' | 'disco' | 'retro')[] = ['none', 'matrix', 'disco', 'retro'];
      const next = order[(order.indexOf(prev) + 1) % order.length];
      const labels: Record<typeof next, string> = {
        none: 'Perfil visual restaurado.',
        matrix: 'Perfil oculto: Matrix CRT activado.',
        disco: 'Perfil oculto: Neón Discoteca activado.',
        retro: 'Perfil oculto: Arcade Retro activado.',
      };
      showToast(labels[next]);
      return next;
    });
  }, [showToast]);

  const handleTitleTap = () => {
    const now = Date.now();
    if (now - titleTapCountRef.current.last > 650) {
      titleTapCountRef.current = { count: 1, last: now };
    } else {
      titleTapCountRef.current.count += 1;
      titleTapCountRef.current.last = now;
    }
    if (titleTapCountRef.current.count >= 3) {
      titleTapCountRef.current = { count: 0, last: 0 };
      if (adminToken) {
        setStealthToolbarHidden((h) => {
          showToast(h ? 'Visor mostrado.' : 'Visor ocultado.');
          return !h;
        });
      } else {
        cycleSecretFilter();
      }
      return;
    }
    switchTab('menu');
  };

  // Easter eggs & secret keyboard shortcuts (Konami code, Ctrl+Shift+H stealth, C confetti)
  useEffect(() => {
    const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setStealthToolbarHidden((h) => !h);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'c') {
        triggerConfetti();
        return;
      }

      const expected = seq[konamiIdxRef.current];
      if (e.key === expected || e.key.toLowerCase() === expected.toLowerCase()) {
        konamiIdxRef.current += 1;
        if (konamiIdxRef.current === seq.length) {
          konamiIdxRef.current = 0;
          setSecretFilter((prev) => (prev === 'matrix' ? 'disco' : 'matrix'));
          setConfettiKey(Date.now());
          setTimeout(() => setConfettiKey(null), 1100);
          soundEngine.playMeme('victory', 0.7);
          showToast('Código secreto desbloqueado.');
        }
      } else {
        konamiIdxRef.current = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [triggerConfetti, showToast]);

  // Bot turn runner
  useEffect(() => {
    if (activeTab !== 'play' || playMode !== 'bot') return;
    if (viewPly < liveState.history.length) return;
    if (liveState.status !== 'playing' && liveState.status !== 'check') return;
    if (liveState.turn === playerColor) return;

    const bot = BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[1];
    setBotThinking(true);
    const timer = setTimeout(() => {
      try {
        const botEngine = new AnalysisEngine();
        let stateForBot = liveState;
        const hiddenEntries = Object.entries(hiddenReservePieces);
        if (hiddenEntries.length > 0) {
          const masked = cloneGameState(liveState);
          let changed = false;
          for (const [key, owner] of hiddenEntries) {
            if (owner === playerColor) {
              const [rs, cs] = key.split(',');
              const r = Number(rs);
              const c = Number(cs);
              if (masked.board[r]?.[c]) {
                masked.board[r][c] = null;
                changed = true;
              }
            }
          }
          if (changed) stateForBot = masked;
        }
        const pick = botEngine.pickBotMove(stateForBot, bot.depth, bot.randomness, {
          blunderChance: bot.blunderChance,
          multiPv: bot.multiPv,
          useQuiescence: bot.useQuiescence,
          maxNodes: bot.maxNodes,
          maxMs: bot.maxMs,
        });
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
              archiveCurrentGame(res.state, initialState, true);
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
    hiddenReservePieces,
  ]);

  // Infinite Depth-Iterative Analysis Loop via server API (with seamless local offline fallback)
  useEffect(() => {
    const shouldRun =
      canUseLiveAnalysis && analysisRunning && (activeTab === 'analysis' || activeTab === 'play');
    if (!shouldRun) {
      engineRef.current.abort();
      if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
      if (!canUseLiveAnalysis) {
        setAnalysisSnap(null);
        setAnalysisSource(null);
      }
      return;
    }

    const engine = engineRef.current;
    engine.startSession();
    let cancelled = false;
    let useLocalFallback = false;
    let currentDepth = 1;
    let activeController: AbortController | null = null;
    const isLargeBoard = displayedState.rows * displayedState.cols > 64;
    const maxCap = isLargeBoard ? 3 : 6;
    const fen = stateToFen(displayedState);

    const step = async () => {
      if (cancelled) return;
      const maxNodes = isLargeBoard ? 6000 : currentDepth <= 3 ? 12000 : 18000;
      const maxMs = isLargeBoard ? 65 : 100;

      try {
        let snap: AnalysisSnapshot | null = null;

        if (!useLocalFallback) {
          activeController = new AbortController();
          const timeoutId = setTimeout(() => activeController?.abort(), 3500);
          try {
            const res = await fetch(apiUrl('/api/analyze'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: activeController.signal,
              body: JSON.stringify({
                fen,
                rows: displayedState.rows,
                cols: displayedState.cols,
                depth: currentDepth,
                multiPv: 3,
                maxNodes,
                maxMs,
              }),
            });
            clearTimeout(timeoutId);
            if (res.ok && isJsonResponse(res)) {
              const data = (await res.json()) as { snapshot?: AnalysisSnapshot };
              if (data?.snapshot) {
                snap = data.snapshot;
                if (!cancelled) setAnalysisSource('api');
              }
            } else {
              useLocalFallback = true;
            }
          } catch {
            clearTimeout(timeoutId);
            if (cancelled) return;
            useLocalFallback = true;
          }
        }

        if (!snap && !cancelled) {
          snap = engine.analyzeDepth(displayedState, currentDepth, 3, maxNodes, maxMs);
          setAnalysisSource('local');
        }

        if (cancelled || !snap) return;
        setAnalysisSnap({ ...snap, isRunning: currentDepth < maxCap });

        if (snap.mate !== null || currentDepth >= maxCap) {
          return;
        }
        currentDepth++;
        analysisTimerRef.current = setTimeout(step, useLocalFallback ? 80 : 110);
      } catch (err) {
        console.error('Error en análisis:', err);
        setAnalysisRunning(false);
      }
    };

    analysisTimerRef.current = setTimeout(step, 60);

    return () => {
      cancelled = true;
      activeController?.abort();
      engine.abort();
      if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
    };
  }, [canUseLiveAnalysis, analysisRunning, activeTab, displayedState]);

  // Secret Admin Guide Bot (runs silently only when authenticated admin enables it)
  useEffect(() => {
    const active =
      Boolean(adminToken) &&
      (adminPerks.secretGuideEnabled || adminPerks.subtleEvalCorner) &&
      (activeTab === 'play' || activeTab === 'analysis') &&
      (displayedState.status === 'playing' || displayedState.status === 'check') &&
      (playMode !== 'bot' || displayedState.turn === playerColor) &&
      viewPly === liveState.history.length;

    if (!active) {
      secretEngineRef.current.abort();
      setSecretHint(null);
      return;
    }

    let cancelled = false;
    const depth = adminPerks.hintDepth === 'fast' ? 1 : adminPerks.hintDepth === 'strong' ? 3 : 2;
    const maxNodes = adminPerks.hintDepth === 'fast' ? 2800 : adminPerks.hintDepth === 'strong' ? 18000 : 7500;
    const maxMs = adminPerks.hintDepth === 'fast' ? 30 : adminPerks.hintDepth === 'strong' ? 160 : 70;

    const timer = setTimeout(() => {
      if (cancelled) return;
      try {
        const eng = secretEngineRef.current;
        eng.startSession();
        const snap = eng.analyzeDepth(displayedState, depth, 1, maxNodes, maxMs);
        if (cancelled) return;
        if (snap.bestMove) {
          setSecretHint({
            from: snap.bestMove.from,
            to: snap.bestMove.to,
            evalText: formatEval(snap.evalCp, snap.mate),
          });
        } else {
          setSecretHint(null);
        }
      } catch {
        setSecretHint(null);
      }
    }, 90);

    return () => {
      cancelled = true;
      secretEngineRef.current.abort();
      clearTimeout(timer);
    };
  }, [
    adminToken,
    adminPerks.secretGuideEnabled,
    adminPerks.subtleEvalCorner,
    adminPerks.hintDepth,
    activeTab,
    displayedState,
    playMode,
    playerColor,
    viewPly,
    liveState.history.length,
  ]);

  // Auto-enable analysis when switching to Análisis tab (only if allowed)
  const switchTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab === 'analysis') {
      if (canUseLiveAnalysis) {
        setPlayMode('analysis');
        setAnalysisRunning(true);
      } else {
        setDockTab('analysis');
        showToast('El análisis se desbloquea al terminar la partida.');
      }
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
      setHiddenReservePieces({});
      setSummoningPiece(null);
      setVictoryOverlayDismissed(false);
      streakRecordedRef.current = null;
      setAnalysisSnap(null);
      setReviewEvals([]);
      setReviewClasses([]);
      setReviewAccuracy(null);
      setReviewReport(null);
      reviewCancelRef.current = true;
      setReviewing(false);
      setReviewProgress(null);
      setActivePuzzleId(null);
      setPuzzleHintVisible(false);
      setAutoReplaying(false);
      const cp = LOCAL_CLOCK_PRESETS.find((p) => p.id === clockPresetId);
      setClockWhiteSec(cp?.seconds ?? 0);
      setClockBlackSec(cp?.seconds ?? 0);
      if (modeOverride) setPlayMode(modeOverride);
      if (modeOverride === 'analysis') setAnalysisRunning(true);
      if (settings.soundEnabled) soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
    },
    [settings.soundEnabled, settings.soundPack, settings.soundVolume, clockPresetId],
  );

  const loadTacticalPuzzle = useCallback(
    (puzzleId: string) => {
      const p = TACTICAL_PUZZLES.find((item) => item.id === puzzleId);
      if (!p) return;
      const st = parseFen(p.fen, 8, 8);
      setInitialState(cloneGameState(st));
      setLiveState(st);
      setViewPly(0);
      setPlayMode('analysis');
      setPlayerColor(st.turn);
      setFlipped(st.turn === 'b');
      setActivePuzzleId(p.id);
      setPuzzleHintVisible(false);
      setCustomArrows([]);
      setAnalysisSnap(null);
      setAnalysisRunning(false);
      setAutoReplaying(false);
      setDockTab('puzzles');
      showToast(`Puzzle: ${p.title}`);
    },
    [showToast],
  );

  const currentDisplayedFen = useMemo(() => stateToFen(displayedState), [displayedState]);
  const currentApiCommentaryEntry = apiCommentaryByFen[currentDisplayedFen] ?? null;
  const currentApiCommentary = currentApiCommentaryEntry?.data ?? null;

  useEffect(() => {
    setApiCommentaryError(null);
  }, [currentDisplayedFen]);

  useEffect(() => {
    return () => {
      commentaryAbortRef.current?.abort();
    };
  }, []);

  // Load/sync puzzle progress from KV when signed into independent account
  useEffect(() => {
    if (!localUser) return;
    let cancelled = false;
    (async () => {
      const remote = await loadLocalAccountProgress();
      if (cancelled || !remote) return;
      if (Array.isArray(remote.solvedPuzzles) && remote.solvedPuzzles.length > 0) {
        setSolvedPuzzles((prev) => {
          const merged = Array.from(new Set([...prev, ...(remote.solvedPuzzles as string[])]));
          try {
            localStorage.setItem(STORAGE_PUZZLES_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [localUser, loadLocalAccountProgress]);

  useEffect(() => {
    if (!localUser) return;
    const t = setTimeout(() => {
      let quizHistory: unknown[] | undefined;
      try {
        const raw = localStorage.getItem('ajedrez_infinito_quizzes_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) quizHistory = parsed;
        }
      } catch {
        // ignore
      }
      void saveLocalAccountProgress({
        solvedPuzzles,
        quizHistory,
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [localUser, solvedPuzzles, saveLocalAccountProgress]);

  const handleRequestApiCommentary = useCallback(async (force = false) => {
    const fen = currentDisplayedFen;
    if (!force && apiCommentaryByFen[fen]) return;
    commentaryAbortRef.current?.abort();
    const ctrl = new AbortController();
    commentaryAbortRef.current = ctrl;
    setApiCommentaryLoading(true);
    setApiCommentaryError(null);

    try {
      const topLine = analysisSnap?.lines?.[0];
      const lastMove = displayedState.history[displayedState.history.length - 1];
      const res = await fetch(apiUrl('/api/analyze/commentary'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fen,
          force,
          rows: displayedState.rows,
          cols: displayedState.cols,
          lastMoveSan: lastMove?.san,
          evalCp: analysisSnap?.evalCp ?? reviewEvals[viewPly] ?? null,
          mate: analysisSnap?.mate ?? null,
          pvSan: topLine?.pvSan,
          openingName: currentOpening.name
            ? `${currentOpening.eco ? `${currentOpening.eco} · ` : ''}${currentOpening.name}`
            : undefined,
          mode: 'position',
        }),
        signal: ctrl.signal,
      });

      if (!isJsonResponse(res)) {
        throw new Error('El servidor no devolvió una respuesta válida.');
      }
      const data = (await res.json()) as {
        ok?: boolean;
        commentary?: ApiCommentaryData;
        cached?: boolean;
        storage?: string;
        error?: string;
      };
      if (!res.ok || !data.commentary) {
        throw new Error(data.error || 'No se pudo generar el comentario.');
      }
      setApiCommentaryByFen((prev) => ({
        ...prev,
        [fen]: {
          data: data.commentary!,
          fromKv: Boolean(data.cached || data.storage === 'kv'),
        },
      }));
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setApiCommentaryError(
        err instanceof Error ? err.message : 'No se pudo conectar con la API.',
      );
    } finally {
      if (commentaryAbortRef.current === ctrl) {
        setApiCommentaryLoading(false);
      }
    }
  }, [
    currentDisplayedFen,
    apiCommentaryByFen,
    analysisSnap,
    displayedState.history,
    displayedState.rows,
    displayedState.cols,
    reviewEvals,
    viewPly,
    currentOpening.eco,
    currentOpening.name,
  ]);

  const lastAutoCommentFenRef = useRef<string | null>(null);
  useEffect(() => {
    if (!canUseLiveAnalysis || (activeTab !== 'play' && activeTab !== 'analysis')) return;
    if (dockTab !== 'analysis' || !analysisRunning || !analysisSnap) return;
    const fen = currentDisplayedFen;
    if (apiCommentaryByFen[fen] || lastAutoCommentFenRef.current === fen) return;
    const timer = setTimeout(() => {
      lastAutoCommentFenRef.current = fen;
      void handleRequestApiCommentary(false);
    }, 800);
    return () => clearTimeout(timer);
  }, [
    canUseLiveAnalysis,
    activeTab,
    dockTab,
    analysisRunning,
    analysisSnap,
    currentDisplayedFen,
    apiCommentaryByFen,
    handleRequestApiCommentary,
  ]);

  const handleQuickHint = useCallback(async () => {
    if (activePuzzleId) {
      const p = TACTICAL_PUZZLES.find((item) => item.id === activePuzzleId);
      if (p) {
        const from = algebraicToCoord(p.solutionFrom, displayedState.rows);
        const to = algebraicToCoord(p.solutionTo, displayedState.rows);
        setPuzzleHintVisible(true);
        setCustomArrows([{ from, to, color: '#10b981', dashed: true }]);
        showToast(p.hint);
      }
      return;
    }
    if (!canUseLiveAnalysis) return;
    let snap: AnalysisSnapshot | null = null;
    try {
      const res = await fetch(apiUrl('/api/analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fen: stateToFen(displayedState),
          rows: displayedState.rows,
          cols: displayedState.cols,
          depth: 3,
          multiPv: 1,
          maxNodes: 10000,
          maxMs: 120,
        }),
      });
      if (res.ok && isJsonResponse(res)) {
        const data = (await res.json()) as { snapshot?: AnalysisSnapshot };
        if (data?.snapshot) snap = data.snapshot;
      }
    } catch {
      // Fallback to local engine below
    }
    if (!snap) {
      const eng = secretEngineRef.current;
      eng.startSession();
      snap = eng.analyzeDepth(displayedState, 2, 1, 8000, 90);
    }
    if (snap?.bestMove) {
      setCustomArrows([
        { from: snap.bestMove.from, to: snap.bestMove.to, color: '#10b981', dashed: true },
      ]);
      showToast('Pista mostrada en el tablero.');
    }
  }, [activePuzzleId, canUseLiveAnalysis, displayedState, showToast]);

  const handleUndoMove = () => {
    if (!canUndoNow) {
      showToast('Retroceder no está disponible durante la partida contra el bot.');
      return;
    }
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

  const handleResign = useCallback(() => {
    if (!isGameInProgress || isLiveGameFinished) return;
    const next = cloneGameState(liveState);
    const loser: Color = playMode === 'bot' ? playerColor : next.turn;
    next.status = 'resigned';
    next.winner = loser === 'w' ? 'b' : 'w';
    setLiveState(next);
    setViewPly(next.history.length);
    setBotThinking(false);
    setAnalysisSnap(null);
    archiveCurrentGame(next, initialState, true);
    if (settings.soundEnabled) {
      soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
    }
    showToast('Partida finalizada. Análisis y revisión desbloqueados.');
  }, [
    isGameInProgress,
    isLiveGameFinished,
    liveState,
    playMode,
    playerColor,
    archiveCurrentGame,
    initialState,
    settings.soundEnabled,
    settings.soundPack,
    settings.soundVolume,
    showToast,
  ]);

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
          const sanHistoryBefore = targetFinal.history.slice(0, idx).map((h) => h.san);
          const detail = reviewSingleMoveDetailed(
            engine,
            sim,
            moves[idx],
            idx + 1,
            initMaterial,
            depth,
            sanHistoryBefore,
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
      else if (e.key.toLowerCase() === 'h' && canUseLiveAnalysis) {
        handleQuickHint();
      } else if (e.key.toLowerCase() === 'z' && (activeTab === 'play' || activeTab === 'analysis')) {
        setMobileFocusMode((m) => !m);
      } else if (e.key === ' ' && activeTab !== 'review') {
        e.preventDefault();
        if (canUseLiveAnalysis) setAnalysisRunning((r) => !r);
        else showToast('El análisis se desbloquea al terminar la partida.');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, liveState.history.length, canUseLiveAnalysis, showToast, handleQuickHint]);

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

  const handleSaveAinf = (ext: 'ainf' | 'txt') => {
    const content = exportAinf({
      initialState,
      liveState,
      report: reviewReport,
    });
    downloadAinf(content, ext, `ajedrez-infinito-${Date.now()}`);
    showToast(`Archivo .${ext} descargado.`);
  };

  const captured = useMemo(() => getCapturedPieces(displayedState), [displayedState]);

  const statusText = useMemo(() => {
    const s = displayedState.status;
    if (s === 'checkmate') {
      return `Jaque mate · Ganan ${displayedState.winner === 'w' ? 'Blancas' : 'Negras'}`;
    }
    if (s === 'resigned') {
      return `Rendición · Ganan ${displayedState.winner === 'w' ? 'Blancas' : 'Negras'}`;
    }
    if (s === 'timeout') {
      return `Tiempo agotado · Ganan ${displayedState.winner === 'w' ? 'Blancas' : 'Negras'}`;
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
    { id: 'academia', label: 'Academia', mobileLabel: 'Academia', Icon: GraduationCap },
    { id: 'review', label: 'Revisión', mobileLabel: 'Revisión', Icon: ClipboardCheck },
    { id: 'analysis', label: 'Análisis', mobileLabel: 'Análisis', Icon: Microscope },
    { id: 'customize', label: 'Personalizar', mobileLabel: 'Ajustes', Icon: SlidersHorizontal },
    { id: 'multiplayer', label: 'En vivo', mobileLabel: 'En vivo', Icon: Users },
    { id: 'admin', label: 'Admin', mobileLabel: 'Admin', Icon: Shield },
  ];

  const isLockedViewport = activeTab === 'play' || activeTab === 'analysis' || activeTab === 'review';

  return (
    <div
      className={`${
        isLockedViewport ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      } flex flex-col bg-[#f6f5f2] dark:bg-[#121417] text-[#141619] dark:text-[#f2f4f7] transition-colors duration-200`}
    >
      {/* Top Bar Contract: 3 zones (Wordmark — Nav Links — Primary Action) */}
      <header
        className={`relative shrink-0 z-30 h-11 sm:h-12 bg-[#f6f5f2] dark:bg-[#121417] border-b border-black/10 dark:border-white/10 ${
          mobileFocusMode && isPlayOrAnalysis ? 'hidden lg:block' : ''
        }`}
      >
        <div className="max-w-7xl h-full mx-auto px-2.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
            {activeTab !== 'menu' && (
              <button
                type="button"
                onClick={() => switchTab('menu')}
                aria-label="Volver al menú"
                title="Menú principal"
                className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 sm:px-2.5 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-neutral-700 dark:text-neutral-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Menú</span>
              </button>
            )}
            <button
              onClick={handleTitleTap}
              className="font-display text-sm sm:text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 text-left select-none"
            >
              Ajedrez Infinito
            </button>
          </div>

          {activeTab !== 'menu' && (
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
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {(!inActiveMatch || activeTab === 'menu') && <PWAInstallButton />}
            {activeTab !== 'menu' && <FirebaseAccountButton />}
            {activeTab !== 'menu' && (
              <button
                onClick={() => {
                  startNewStandardGame(undefined, 'bot');
                  setActiveTab('play');
                }}
                className="min-h-[34px] px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                Nueva partida
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Global Admin Announcement Banner (hidden during active game) */}
      {announcement && !inActiveMatch && (
        <div className="shrink-0 bg-emerald-700 text-white text-xs px-4 py-1.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <span className="truncate">{announcement}</span>
            <button
              onClick={() => setAnnouncement(null)}
              className="p-0.5 hover:opacity-80 shrink-0"
              aria-label="Cerrar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        className={`flex-1 w-full max-w-6xl lg:max-w-[1440px] mx-auto ${
          isLockedViewport
            ? 'min-h-0 flex flex-col overflow-hidden px-1 sm:px-4 lg:px-6 pt-1 sm:pt-2 lg:pt-3 pb-1 sm:pb-2 lg:pb-4'
            : 'px-3 sm:px-6 pt-4 pb-8'
        }`}
      >
        {activeTab === 'menu' && (
          <MainMenuView
            hasActiveGame={inActiveMatch}
            activeMovesCount={liveState.history.length}
            activeTurn={liveState.turn}
            activeModeLabel={
              playMode === 'bot'
                ? 'Vs. motor'
                : playMode === 'local'
                  ? '2 jugadores'
                  : 'Análisis'
            }
            activeBoardDims={`${liveState.rows}×${liveState.cols}`}
            solvedPuzzlesCount={solvedPuzzles.length}
            savedGamesCount={savedGames.length}
            canUseLiveAnalysis={canUseLiveAnalysis}
            onSelectDestination={(tab) => switchTab(tab)}
            onOpenAcademiaSection={(section) => {
              setAcademiaSection(section);
              switchTab('academia');
            }}
            onContinueGame={() => switchTab('play')}
            onNewGame={() => {
              startNewStandardGame(undefined, 'bot');
              setActiveTab('play');
            }}
            onOpenQuiz={() => setShowQuizModal(true)}
          />
        )}

        {activeTab === 'academia' && (
          <AcademiaView
            settings={settings}
            winStreak={winStreak}
            solvedPuzzlesCount={solvedPuzzles.length}
            savedGamesCount={savedGames.length}
            initialSection={academiaSection}
            onPracticePosition={(st, label) => {
              startNewStandardGame(st, 'bot');
              setActiveTab('play');
              showToast(`Practicando: ${label}`);
            }}
            onAnalyzePosition={(st, label) => {
              startNewStandardGame(st, 'analysis');
              setActiveTab('analysis');
              showToast(`Analizando: ${label}`);
            }}
          />
        )}

        {isPlayOrAnalysis && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-1.5 sm:gap-2 lg:gap-6 overflow-hidden">
            {/* LEFT / TOP COLUMN: Mode Bar + Board + Playback */}
            <div className="flex-1 min-h-0 min-w-0 flex flex-col gap-1 sm:gap-2">
            {/* Compact Top Mode & Status Bar */}
            <div className={`shrink-0 items-center justify-between gap-1.5 px-1 sm:px-0 ${mobileFocusMode ? 'hidden lg:flex' : 'flex'}`}>
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/5 dark:bg-white/5 overflow-x-auto">
                {(
                  [
                    { id: 'bot', label: 'Motor' },
                    { id: 'local', label: '2 jug.' },
                    ...(!inActiveMatch || canUseLiveAnalysis ? ([{ id: 'analysis', label: 'Análisis' }] as const) : []),
                  ] as const
                ).map((m) => {
                  const locked = m.id === 'analysis' && !canUseLiveAnalysis;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        if (locked) {
                          showToast('El análisis se desbloquea al terminar la partida.');
                          setDockTab('analysis');
                          return;
                        }
                        setPlayMode(m.id);
                        if (m.id === 'analysis') {
                          setAnalysisRunning(true);
                          setDockTab('analysis');
                        }
                      }}
                      className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                        playMode === m.id
                          ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                          : locked
                            ? 'text-neutral-400 dark:text-neutral-500'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {locked && <Lock className="w-3 h-3" />}
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-neutral-600 dark:text-neutral-400 min-w-0">
                {playMode === 'bot' && (
                  <button
                    onClick={() => setDockTab('bot')}
                    className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                    title="Cambiar nivel del bot"
                  >
                    {(BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[1]).name}{' '}
                    {(BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[1]).elo}
                  </button>
                )}
                {playMode === 'bot' && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onDoubleClick={cycleSecretFilter}
                  title="Doble toque para cambiar perfil visual"
                  className="font-mono font-semibold text-neutral-900 dark:text-white tabular-nums shrink-0 select-none"
                >
                  {displayedState.cols}×{displayedState.rows}
                </button>
                {captured.advantage !== 0 && (
                  <span
                    className={`font-mono font-semibold tabular-nums shrink-0 px-1 rounded text-[10px] ${
                      captured.advantage > 0
                        ? 'bg-neutral-200 dark:bg-neutral-700 text-neutral-900 dark:text-white'
                        : 'bg-neutral-800 dark:bg-neutral-200 text-white dark:text-neutral-900'
                    }`}
                    title="Ventaja de material"
                  >
                    {captured.advantage > 0 ? `+${captured.advantage}` : captured.advantage}
                  </span>
                )}
                {clockPresetId !== 'off' && !activePuzzleId && playMode !== 'analysis' && (
                  <span
                    className="font-mono text-[10px] sm:text-[11px] font-semibold tabular-nums shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10"
                    title="Reloj de partida"
                  >
                    <Clock className="w-3 h-3 text-emerald-600" />
                    <span className={liveState.turn === 'w' ? 'text-emerald-700 dark:text-emerald-400 underline' : ''}>
                      {formatClockTime(clockWhiteSec)}
                    </span>
                    <span className="text-neutral-400">/</span>
                    <span className={liveState.turn === 'b' ? 'text-emerald-700 dark:text-emerald-400 underline' : ''}>
                      {formatClockTime(clockBlackSec)}
                    </span>
                  </span>
                )}
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="truncate hidden sm:inline">{statusText}</span>
              </div>
            </div>

            {/* TOP ZONE: Auto-Fitting ChessBoard */}
            {/* Admin Superpowers Floating Toolbar */}
            <AdminCheatToolbar
              adminToken={adminToken}
              perks={adminPerks}
              gameState={displayedState}
              playerColor={playerColor}
              laserAiming={laserAiming}
              onToggleLaser={setLaserAiming}
              onZaWarudo={handleZaWarudo}
              onBribeReferee={handleBribeReferee}
              onSummonPieceSelect={setSummoningPiece}
              summoningPiece={summoningPiece}
              onFlipTable={handleFlipTable}
              onCycleVisualFilter={cycleSecretFilter}
              onTriggerConfetti={triggerConfetti}
              stealthHidden={stealthToolbarHidden}
              onToast={showToast}
            />

            <BoardFitFrame
              rows={displayedState.rows}
              cols={displayedState.cols}
              showEvalBar={canUseLiveAnalysis && settings.showEvalBar}
            >
              <ChessBoard
                state={displayedState}
                settings={{
                  ...settings,
                  showEvalBar: canUseLiveAnalysis && settings.showEvalBar,
                  showBestMoveArrow: canUseLiveAnalysis && settings.showBestMoveArrow,
                }}
                flipped={flipped}
                interactive={
                  displayedState.status === 'playing' ||
                  displayedState.status === 'check' ||
                  Boolean(adminToken && adminPerks.allowIllegalMoves && displayedState.status === 'checkmate')
                }
                allowedColor={
                  playMode === 'bot'
                    ? viewPly < liveState.history.length
                      ? 'both'
                      : playerColor
                    : 'both'
                }
                bestMove={canUseLiveAnalysis && analysisRunning ? analysisSnap?.bestMove ?? null : null}
                customArrows={customArrows}
                onArrowsChange={setCustomArrows}
                onMove={handleUserMove}
                drawMode={drawMode}
                evalCp={canUseLiveAnalysis ? currentEvalCp : 0}
                evalMate={canUseLiveAnalysis ? currentEvalMate : null}
                secretHint={
                  adminToken && adminPerks.secretGuideEnabled && secretHint
                    ? {
                        from: secretHint.from,
                        to: secretHint.to,
                        style: adminPerks.hintStyle,
                        intensity: adminPerks.hintIntensity,
                      }
                    : null
                }
                secretEvalText={
                  adminToken && adminPerks.subtleEvalCorner && secretHint
                    ? secretHint.evalText
                    : null
                }
                allowIllegalMoves={Boolean(adminToken && adminPerks.allowIllegalMoves)}
                nuclearBlast={nuclearBlast}
                laserBeam={laserBeam}
                laserMode={laserAiming}
                laserSniperActive={Boolean(adminToken && adminPerks.laserSniper)}
                onLaserClick={handleLaserClick}
                quantumKingActive={Boolean(adminToken && adminPerks.quantumKing)}
                clickPromoteActive={Boolean(adminToken && adminPerks.clickPromote)}
                onTransmutePiece={handleTransmutePiece}
                rivalPanicText={adminToken && adminPerks.rivalPanic ? rivalPanicText : null}
                boardShakeKey={boardShakeKey}
                summoningPiece={summoningPiece}
                onSummonDrop={handleSummonDrop}
                hiddenSquareKeys={
                  playMode === 'local'
                    ? Object.entries(hiddenReservePieces)
                        .filter(([, owner]) => owner !== displayedState.turn)
                        .map(([key]) => key)
                    : []
                }
                cloakedSquareKeys={
                  playMode === 'local'
                    ? Object.entries(hiddenReservePieces)
                        .filter(([, owner]) => owner === displayedState.turn)
                        .map(([key]) => key)
                    : Object.keys(hiddenReservePieces)
                }
                secretFilter={
                  adminToken && adminPerks.discoMode && secretFilter === 'none'
                    ? 'disco'
                    : secretFilter
                }
                confettiKey={confettiKey}
              />
            </BoardFitFrame>

            {/* Compact Playback & Quick Actions Strip */}
            <div className="shrink-0 flex items-center justify-between gap-1 px-0.5 sm:px-0 max-w-3xl w-full mx-auto">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setViewPly(0)}
                  disabled={viewPly === 0}
                  className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                  aria-label="Inicio"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                  disabled={viewPly === 0}
                  className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                  aria-label="Jugada anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewPly((p) => Math.min(liveState.history.length, p + 1))}
                  disabled={viewPly >= liveState.history.length}
                  className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                  aria-label="Jugada siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewPly(liveState.history.length)}
                  disabled={viewPly >= liveState.history.length}
                  className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                  aria-label="Final"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
                {liveState.history.length > 0 && !inActiveMatch && (
                  <button
                    onClick={() => {
                      if (!autoReplaying && viewPly >= liveState.history.length) {
                        setViewPly(0);
                      }
                      setAutoReplaying((r) => !r);
                    }}
                    className={`min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] rounded-lg border flex items-center justify-center transition-colors ${
                      autoReplaying
                        ? 'border-emerald-600 bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                    title={autoReplaying ? 'Pausar reproducción' : 'Reproducir partida'}
                    aria-label={autoReplaying ? 'Pausar reproducción' : 'Reproducir partida'}
                  >
                    {autoReplaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                )}
                {isLiveGameFinished &&
                  victoryOverlayDismissed &&
                  !(Boolean(adminToken && adminPerks.allowIllegalMoves) && liveState.status === 'checkmate') && (
                    <button
                      type="button"
                      onClick={() => setVictoryOverlayDismissed(false)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-emerald-600/35 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-600/20 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Resultado</span>
                    </button>
                  )}
              </div>

              <div className="flex items-center gap-1">
                {(canUseLiveAnalysis || activePuzzleId) &&
                  (displayedState.status === 'playing' || displayedState.status === 'check') && (
                    <button
                      onClick={handleQuickHint}
                      className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] px-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center gap-1 text-xs font-medium"
                      title="Mostrar pista rápida"
                      aria-label="Mostrar pista rápida"
                    >
                      <Lightbulb className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      <span className="hidden sm:inline">Pista</span>
                    </button>
                  )}
                <button
                  onClick={() => setMobileFocusMode((v) => !v)}
                  className="lg:hidden min-w-[36px] h-[36px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center text-xs font-medium"
                  title={mobileFocusMode ? 'Salir de pantalla completa' : 'Ampliar tablero'}
                  aria-label={mobileFocusMode ? 'Salir de pantalla completa' : 'Ampliar tablero'}
                >
                  {mobileFocusMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setFlipped((f) => !f)}
                  className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] px-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1 text-xs font-medium"
                  title="Girar tablero (tecla F)"
                >
                  <FlipVertical2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">Girar</span>
                </button>
                <button
                  onClick={() => setDrawMode((d) => !d)}
                  className={`min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] px-2 rounded-lg border flex items-center gap-1 text-xs font-medium transition-colors ${
                    drawMode
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  title="Dibujar flechas"
                >
                  <PenTool className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">Flechas</span>
                </button>
                {canUndoNow && (
                  <button
                    onClick={handleUndoMove}
                    className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] px-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1 text-xs font-medium"
                    title="Deshacer jugada"
                  >
                    <Undo2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Deshacer</span>
                  </button>
                )}
                {inActiveMatch && (
                  <button
                    onClick={handleResign}
                    className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] px-2 rounded-lg border border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-500/10 flex items-center gap-1 text-xs font-medium"
                    title="Rendirse y desbloquear análisis"
                  >
                    <Flag className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Rendirse</span>
                  </button>
                )}
                {!inActiveMatch && (
                  <button
                    onClick={() => startNewStandardGame(initialState)}
                    className="min-w-[36px] h-[36px] sm:min-w-[34px] sm:h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center"
                    title="Reiniciar esta posición"
                    aria-label="Reiniciar posición"
                  >
                    <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                )}
              </div>
            </div>
            </div>

            {/* BOTTOM (Mobile collapsible for giant board!) / RIGHT SIDEBAR (Desktop) Panel */}
            <section
              className={`shrink-0 ${
                mobileFocusMode
                  ? 'hidden lg:flex'
                  : mobileDockOpen
                    ? 'flex h-[34%] sm:h-[32%] min-h-[168px] max-h-[260px]'
                    : 'flex h-auto lg:h-full'
              } max-w-4xl w-full mx-auto lg:h-full lg:max-h-none lg:w-[400px] xl:w-[440px] lg:mx-0 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl flex-col overflow-hidden`}
            >
              {/* Dock Tab Bar */}
              <div className="shrink-0 flex items-center justify-between gap-1.5 px-2 lg:px-3 py-1 lg:py-2 border-b border-black/8 dark:border-white/8 bg-black/[0.015] dark:bg-white/[0.02]">
                <div className="flex items-center gap-0.5 overflow-x-auto">
                  {(
                    [
                      ...(canUseLiveAnalysis ? ([{ id: 'analysis', label: 'Análisis' }] as const) : []),
                      { id: 'moves', label: `Jugadas (${liveState.history.length})` },
                      ...(playMode === 'bot' ? ([{ id: 'bot', label: 'Motor' }] as const) : []),
                      ...(!inActiveMatch ? ([{ id: 'puzzles', label: `Táctica (${solvedPuzzles.length}/${TACTICAL_PUZZLES.length})` }] as const) : []),
                      ...(!inActiveMatch && savedGames.length > 0 ? ([{ id: 'saved', label: 'Guardadas' }] as const) : []),
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setDockTab(t.id);
                        setMobileDockOpen(true);
                      }}
                      className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                        dockTab === t.id && mobileDockOpen
                          ? 'bg-emerald-700/12 text-emerald-800 dark:text-emerald-300'
                          : dockTab === t.id
                            ? 'lg:bg-emerald-700/12 lg:text-emerald-800 lg:dark:text-emerald-300 text-neutral-700 dark:text-neutral-200'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileDockOpen((o) => !o)}
                    className="lg:hidden min-h-[28px] min-w-[28px] rounded-md border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center text-neutral-500"
                    title={mobileDockOpen ? 'Plegar panel' : 'Desplegar panel'}
                    aria-label={mobileDockOpen ? 'Plegar panel' : 'Desplegar panel'}
                  >
                    {mobileDockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                  </button>
                  {canUseLiveAnalysis && (
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums px-2 py-0.5 rounded ${
                        currentEvalCp >= 0
                          ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white'
                          : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                      }`}
                    >
                      {evalText}
                    </span>
                  )}
                  {canUseLiveAnalysis && (
                    <button
                      onClick={() => {
                        setActiveTab('review');
                        if (!reviewing && !reviewReport && liveState.history.length > 0) {
                          runFullGameReview(reviewDepth);
                        }
                      }}
                      disabled={liveState.history.length === 0 && !reviewReport}
                      className="min-h-[28px] px-2 rounded-md border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      <span className="hidden sm:inline">
                        {reviewing ? 'Revisando…' : reviewReport ? 'Ver revisión' : 'Revisar'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Dock Content Body (Internal scroll only if needed; collapsed on mobile by default so board is huge) */}
              <div className={`${mobileDockOpen ? 'block' : 'hidden lg:block'} flex-1 min-h-0 overflow-y-auto px-3 py-2`}>
                {dockTab === 'analysis' && !canUseLiveAnalysis ? (
                  <div className="h-full flex flex-col sm:flex-row items-center justify-between gap-3 px-2 py-2">
                    <div className="flex items-start gap-2.5 max-w-md">
                      <div className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/8 flex items-center justify-center shrink-0 mt-0.5">
                        <Lock className="w-4 h-4 text-neutral-500" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                          Análisis disponible al final de la partida
                        </div>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          El motor, la barra de evaluación y el libro de aperturas permanecen ocultos hasta que termine la partida.
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={handleResign}
                      className="min-h-[34px] px-3 rounded-lg border border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-500/10 text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      Rendirse y analizar
                    </button>
                  </div>
                ) : dockTab === 'analysis' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 lg:grid-cols-1 gap-2.5 lg:gap-4 h-full lg:h-auto items-start lg:p-1">
                    <div className="sm:col-span-7 lg:col-span-1 space-y-1.5 lg:space-y-2.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-neutral-500 font-mono tabular-nums truncate">
                          {analysisSnap
                            ? `Prof. ${analysisSnap.depth} · ${analysisSnap.nps.toLocaleString()} n/s${analysisSource === 'api' ? ' · API' : analysisSource === 'local' ? ' · Local' : ''}`
                            : 'Motor en pausa'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRequestApiCommentary(Boolean(currentApiCommentary))}
                            disabled={apiCommentaryLoading}
                            className="min-h-[28px] px-2 rounded-md border border-emerald-700/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-700/10 disabled:opacity-60 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <MessageSquareText className="w-3 h-3 shrink-0" />
                            <span>{currentApiCommentary ? 'Nuevo' : 'Comentar'}</span>
                          </button>
                          <button
                            onClick={() => setAnalysisRunning((r) => !r)}
                            className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                              analysisRunning
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            }`}
                          >
                            {analysisRunning ? (
                              <>
                                <Pause className="w-3 h-3" /> Pausar
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3" /> Analizar
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {(currentOpening.name || bookCandidates.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-amber-500/8 dark:bg-amber-400/10 border border-amber-600/20 rounded-md px-2 py-1">
                          <BookOpen className="w-3.5 h-3.5 text-amber-800 dark:text-amber-400 shrink-0" />
                          {currentOpening.name ? (
                            <span className="font-medium text-amber-900 dark:text-amber-200 truncate">
                              {currentOpening.eco ? `${currentOpening.eco} · ` : ''}
                              {currentOpening.name}
                            </span>
                          ) : (
                            <span className="font-medium text-amber-900 dark:text-amber-200">
                              Libro de aperturas
                            </span>
                          )}
                          {bookCandidates.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 ml-auto">
                              {bookCandidates.slice(0, 5).map((cand) => (
                                <button
                                  key={cand.san}
                                  type="button"
                                  onClick={() => {
                                    if (playMode === 'bot' && displayedState.turn !== playerColor) return;
                                    const legal = getLegalMoves(displayedState);
                                    const targetClean = cand.san.replace(/[+#!?]+$/g, '');
                                    const match = legal.find(
                                      (m) => formatMoveSan(displayedState, m).replace(/[+#!?]+$/g, '') === targetClean,
                                    );
                                    if (match) handleUserMove(match.from, match.to, match.promotion);
                                  }}
                                  title={`${cand.eco} · ${cand.openingName}`}
                                  className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-[#23272e] border border-amber-700/25 hover:border-amber-600 text-[10px] font-mono font-semibold text-amber-950 dark:text-amber-200 transition-colors"
                                >
                                  {cand.san}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {analysisRunning && analysisSnap && analysisSnap.lines.length > 0 ? (
                        <div className="space-y-1">
                          {analysisSnap.lines.map((line, idx) => (
                            <div
                              key={idx}
                              className="flex items-start gap-2 text-[11px] font-mono py-1 px-2 rounded bg-black/3 dark:bg-white/4"
                            >
                              <span className="font-semibold tabular-nums w-11 shrink-0 text-emerald-700 dark:text-emerald-400">
                                {formatEval(line.score, line.mate)}
                              </span>
                              <span className="text-neutral-700 dark:text-neutral-300 truncate">
                                {line.pvSan.join(' ')}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-neutral-500 pt-1">
                          Pulsa «Analizar» para ver las 3 mejores variantes en tiempo real y la flecha recomendada sobre el tablero.
                        </p>
                      )}

                      <ApiCommentaryCard
                        commentary={currentApiCommentary}
                        loading={apiCommentaryLoading}
                        error={apiCommentaryError}
                        fromKv={Boolean(currentApiCommentaryEntry?.fromKv)}
                        onRetry={() => handleRequestApiCommentary(true)}
                        compact
                      />
                    </div>

                    <div className="sm:col-span-5 lg:col-span-1 space-y-1.5 lg:space-y-2.5 min-w-0 lg:pt-3 lg:border-t lg:border-black/8 lg:dark:border-white/8">
                      <div className="flex items-center justify-between text-[11px] text-neutral-500">
                        <span>Curva de ventaja</span>
                        {reviewAccuracy && (
                          <span className="font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                            B <strong>{reviewAccuracy.w}%</strong> · N <strong>{reviewAccuracy.b}%</strong>
                          </span>
                        )}
                      </div>
                      <EvalSparkline
                        evals={reviewEvals}
                        activePly={viewPly}
                        onSelectPly={(p) => setViewPly(Math.min(liveState.history.length, p))}
                        compact
                      />
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-500">
                        <span>
                          {captured.advantage === 0
                            ? 'Material igualado'
                            : `Ventaja ${captured.advantage > 0 ? 'B' : 'N'} +${Math.abs(captured.advantage)}`}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              navigator.clipboard?.writeText(stateToFen(displayedState)).catch(() => {});
                              showToast('FEN copiado.');
                            }}
                            className="hover:text-neutral-900 dark:hover:text-white flex items-center gap-0.5"
                          >
                            <Copy className="w-3 h-3" /> FEN
                          </button>
                          <button
                            onClick={handleSavePgn}
                            className="hover:text-neutral-900 dark:hover:text-white flex items-center gap-0.5"
                          >
                            <Download className="w-3 h-3" /> PGN
                          </button>
                          <button
                            onClick={() => handleSaveAinf('ainf')}
                            className="hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center gap-0.5 font-medium"
                            title="Descargar en formato .ainf para análisis IA"
                          >
                            <Download className="w-3 h-3" /> .ainf
                          </button>
                          <button
                            onClick={() => handleSaveAinf('txt')}
                            className="hover:text-neutral-900 dark:hover:text-white flex items-center gap-0.5"
                            title="Descargar archivo .ainf como .txt"
                          >
                            <Download className="w-3 h-3" /> .txt
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {dockTab === 'moves' && (
                  <div className="space-y-2 h-full flex flex-col">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono tabular-nums text-neutral-500">
                        {captured.advantage === 0
                          ? 'Material igualado'
                          : `Ventaja ${captured.advantage > 0 ? 'B' : 'N'} +${Math.abs(captured.advantage)}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(stateToFen(displayedState)).catch(() => {});
                            showToast('FEN copiado.');
                          }}
                          className="px-2 py-0.5 rounded border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" /> FEN
                        </button>
                        <button
                          onClick={handleSavePgn}
                          className="px-2 py-0.5 rounded border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" /> PGN
                        </button>
                        <button
                          onClick={() => handleSaveAinf('ainf')}
                          className="px-2 py-0.5 rounded border border-emerald-700/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-700/10 flex items-center gap-1"
                          title="Descargar .ainf detallado para IA"
                        >
                          <Download className="w-3 h-3" /> .ainf
                        </button>
                        <button
                          onClick={() => handleSaveAinf('txt')}
                          className="px-2 py-0.5 rounded border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1"
                          title="Descargar .ainf como texto .txt"
                        >
                          <Download className="w-3 h-3" /> .txt
                        </button>
                        <button
                          onClick={() => {
                            archiveCurrentGame(liveState, initialState);
                            showToast('Partida guardada.');
                          }}
                          disabled={liveState.history.length < 2}
                          className="px-2 py-0.5 rounded border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 flex items-center gap-1"
                        >
                          <History className="w-3 h-3" /> Guardar
                        </button>
                      </div>
                    </div>

                    {(captured.white.length > 0 || captured.black.length > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded-lg bg-black/[0.025] dark:bg-white/[0.03] border border-black/5 dark:border-white/5">
                        <div className="flex items-center -space-x-1.5 min-h-[20px]">
                          {captured.white.map((pt, idx) => (
                            <span key={`w-${idx}`} className="w-4.5 h-4.5 inline-block">
                              <ChessPiece type={pt} color="b" pieceSet={settings.pieceSet} />
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center -space-x-1.5 min-h-[20px]">
                          {captured.black.map((pt, idx) => (
                            <span key={`b-${idx}`} className="w-4.5 h-4.5 inline-block">
                              <ChessPiece type={pt} color="w" pieceSet={settings.pieceSet} />
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {liveState.history.length === 0 ? (
                      <p className="text-xs text-neutral-500 py-4 text-center">
                        Realiza la primera jugada en el tablero.
                      </p>
                    ) : (
                      <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-1 text-[11px] font-mono tabular-nums content-start">
                        {Array.from({ length: Math.ceil(liveState.history.length / 2) }, (_, i) => {
                          const wIdx = i * 2;
                          const bIdx = i * 2 + 1;
                          const wMove = liveState.history[wIdx];
                          const bMove = liveState.history[bIdx];
                          const wCls = reviewClasses[wIdx];
                          const bCls = reviewClasses[bIdx];
                          return (
                            <div key={i} className="flex items-center gap-0.5 bg-black/[0.02] dark:bg-white/[0.03] rounded px-1 py-0.5">
                              <span className="text-neutral-400 text-[10px] mr-0.5">{i + 1}.</span>
                              <button
                                onClick={() => setViewPly(wIdx + 1)}
                                className={`flex-1 text-left px-1 rounded truncate ${
                                  viewPly === wIdx + 1
                                    ? 'bg-emerald-600/20 text-emerald-900 dark:text-emerald-200 font-semibold'
                                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                {wMove?.san}
                                {wCls && wCls !== 'buena' && (
                                  <span
                                    className={`inline-flex items-center align-middle ml-0.5 ${CLASSIFICATION_META[wCls].colorClass}`}
                                    title={CLASSIFICATION_META[wCls].label}
                                  >
                                    <ClassificationIconSvg classification={wCls} className="w-3 h-3" />
                                  </span>
                                )}
                              </button>
                              {bMove && (
                                <button
                                  onClick={() => setViewPly(bIdx + 1)}
                                  className={`flex-1 text-left px-1 rounded truncate ${
                                    viewPly === bIdx + 1
                                      ? 'bg-emerald-600/20 text-emerald-900 dark:text-emerald-200 font-semibold'
                                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                                  }`}
                                >
                                  {bMove.san}
                                  {bCls && bCls !== 'buena' && (
                                    <span
                                      className={`inline-flex items-center align-middle ml-0.5 ${CLASSIFICATION_META[bCls].colorClass}`}
                                      title={CLASSIFICATION_META[bCls].label}
                                    >
                                      <ClassificationIconSvg classification={bCls} className="w-3 h-3" />
                                    </span>
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {dockTab === 'bot' && playMode === 'bot' && (
                  <div className="space-y-2.5 max-w-2xl">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium">
                        Nivel del bot ·{' '}
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {(BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[1]).name}{' '}
                          ({(BOT_LEVELS.find((b) => b.id === botLevelId) ?? BOT_LEVELS[1]).elo} Elo)
                        </span>
                      </span>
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
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {BOT_LEVELS.map((lv) => (
                        <button
                          key={lv.id}
                          onClick={() => {
                            setBotLevelId(lv.id);
                            showToast(`Bot ajustado a ${lv.name} (${lv.elo} Elo).`);
                          }}
                          className={`py-1.5 rounded-lg text-center transition-colors border ${
                            botLevelId === lv.id
                              ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300'
                              : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          <div className="text-xs font-mono font-semibold tabular-nums">{lv.elo}</div>
                          <div className="text-[10px] text-neutral-500 truncate px-1">{lv.name}</div>
                        </button>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-black/8 dark:border-white/8 flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-medium flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
                        <Clock className="w-3.5 h-3.5 text-emerald-600" /> Reloj local
                      </span>
                      <div className="flex items-center gap-1 flex-wrap">
                        {LOCAL_CLOCK_PRESETS.map((cp) => (
                          <button
                            key={cp.id}
                            onClick={() => {
                              setClockPresetId(cp.id);
                              setClockWhiteSec(cp.seconds);
                              setClockBlackSec(cp.seconds);
                              showToast(cp.id === 'off' ? 'Reloj desactivado.' : `Reloj ajustado a ${cp.label}.`);
                            }}
                            className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                              clockPresetId === cp.id
                                ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300 font-semibold'
                                : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            {cp.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {dockTab === 'puzzles' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                      <span className="font-semibold">
                        Entrenamiento táctico ({solvedPuzzles.length}/{TACTICAL_PUZZLES.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowQuizModal(true)}
                          className="px-2 py-1 rounded-md border border-emerald-600/35 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-800 dark:text-emerald-300 text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Sparkles className="w-3 h-3" />
                          Quiz
                        </button>
                        {activePuzzleId && (
                          <button
                            onClick={() => {
                              const idx = TACTICAL_PUZZLES.findIndex((p) => p.id === activePuzzleId);
                              const next = TACTICAL_PUZZLES[(idx + 1) % TACTICAL_PUZZLES.length];
                              loadTacticalPuzzle(next.id);
                            }}
                            className="px-2 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium"
                          >
                            Siguiente
                          </button>
                        )}
                      </div>
                    </div>
                    {activePuzzleId && puzzleHintVisible && (
                      <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-900 dark:text-emerald-200">
                        {TACTICAL_PUZZLES.find((p) => p.id === activePuzzleId)?.hint}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {TACTICAL_PUZZLES.map((p) => {
                        const solved = solvedPuzzles.includes(p.id);
                        const active = activePuzzleId === p.id;
                        return (
                          <button
                            key={p.id}
                            onClick={() => loadTacticalPuzzle(p.id)}
                            className={`text-left p-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                              active
                                ? 'border-emerald-600 bg-emerald-600/12'
                                : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate">{p.title}</div>
                              <div className="text-[10px] text-neutral-500">
                                {p.theme} · {p.difficulty}
                              </div>
                            </div>
                            {solved && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {dockTab === 'saved' && savedGames.length > 0 && (
                  <div className="divide-y divide-black/8 dark:divide-white/8">
                    {savedGames.slice(0, 12).map((g) => {
                      const inCloud = Boolean(user && cloudGames.some((cg) => cg.id === g.id));
                      const inLocalAcc = Boolean(localUser && localUser.games.some((lg) => lg.id === g.id));
                      return (
                        <div key={g.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-medium">{g.title}</span>
                            {(inCloud || inLocalAcc) && (
                              <span className="ml-1.5 text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">
                                {inCloud ? 'Firebase' : 'Servidor'}
                              </span>
                            )}
                            <span className="text-neutral-500 font-mono ml-1.5">
                              {g.result} · {g.date} · {g.movesCount} jug.
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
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
                              className="text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
                            >
                              Analizar
                            </button>
                            {(inCloud || inLocalAcc) && (
                              <button
                                onClick={() => {
                                  if (inCloud) void deleteCloudGame(g.id);
                                  if (inLocalAcc) void deleteLocalAccountGame(g.id);
                                  setLocalSavedGames((prev) => {
                                    const next = prev.filter((item) => item.id !== g.id);
                                    try {
                                      localStorage.setItem(STORAGE_GAMES_KEY, JSON.stringify(next));
                                    } catch {
                                      // ignore
                                    }
                                    return next;
                                  });
                                }}
                                className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap"
                                title="Eliminar partida guardada"
                              >
                                Borrar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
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
            onStartReview={(d) => {
              if (!canUseLiveAnalysis) {
                showToast('Termina o ríndete en la partida para revisarla.');
                return;
              }
              runFullGameReview(d);
            }}
            onCancelReview={cancelGameReview}
            reviewLocked={!canUseLiveAnalysis}
            onResignToReview={handleResign}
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

        {/* Multiplayer Tab (Firebase Firestore Real-Time) */}
        {activeTab === 'multiplayer' && (
          <MultiplayerView
            settings={settings}
            pendingCustomSetup={pendingMpSetup}
            onConsumeCustomSetup={() => setPendingMpSetup(null)}
            onSendToAnalysis={(st) => {
              startNewStandardGame(st, 'analysis');
              setActiveTab('analysis');
            }}
            onWsPacket={(pkt) => {
              wsPacketsRef.current = [pkt, ...wsPacketsRef.current].slice(0, 60);
            }}
            adminToken={adminToken}
            secretPerks={adminPerks}
            onToast={showToast}
          />
        )}

        {/* Encrypted Admin Dashboard & DevTools */}
        {activeTab === 'admin' && (
          <AdminDashboardView
            settings={settings}
            wsPackets={wsPackets}
            currentFen={stateToFen(displayedState)}
            token={adminToken}
            onTokenChange={setAdminToken}
            secretPerks={adminPerks}
            onSecretPerksChange={setAdminPerks}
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

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Hilarious Bribe Referee FIDE Certificate Modal */}
      {showBribeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1d21] border-2 border-amber-500/80 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ScrollDocumentSvg className="w-6 h-6" />
                </span>
                <div>
                  <h3 className="text-sm font-bold tracking-wide uppercase text-amber-700 dark:text-amber-400">
                    Acta Arbitral Extraordinaria
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Comité de Homologación Exprés y Sobornos Legales FIDE 2026
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBribeModal(false)}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-neutral-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl p-3.5 text-xs space-y-2 text-neutral-700 dark:text-neutral-300">
              <div className="font-semibold text-amber-900 dark:text-amber-200">
                Dictamen Oficial Inapelable:
              </div>
              <p>
                Tras una exhaustiva deliberación de 0.4 segundos y la oportuna recepción de ciertos "donativos desinteresados", se decreta la <strong>victoria inmediata por 1-0</strong> en favor del Administrador Supremo.
              </p>
              <div className="pt-1 text-[11px] space-y-1">
                <div className="font-medium text-neutral-900 dark:text-white">Causas de descalificación del rival:</div>
                <ul className="list-disc list-inside space-y-0.5 text-neutral-600 dark:text-neutral-400">
                  <li>Sospecha de pestañear en notación algebraica prohibida.</li>
                  <li>Utilización de peones con aerodinámica sospechosa.</li>
                  <li>Falta de tributo y reverencia al Gran Maestro de la Sala.</li>
                </ul>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowBribeModal(false);
                  soundEngine.playMeme('victory', 0.8);
                }}
                className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <span>Aceptar la justa e incuestionable victoria</span>
                <TrophySvg className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quiz Generator Modal */}
      {showQuizModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <QuizGeneratorView
            settings={settings}
            onClose={() => setShowQuizModal(false)}
            onOpenFenOnBoard={(fen) => {
              try {
                const parsed = parseFen(fen, 8, 8);
                startNewStandardGame(parsed, 'analysis');
                setActiveTab('analysis');
                setShowQuizModal(false);
                showToast('Posición del quiz cargada en el tablero.');
              } catch {
                showToast('No se pudo cargar esa posición.');
              }
            }}
          />
        </div>
      )}

      {/* Victory / Draw / End-of-Game Celebratory Overlay */}
      {activeTab === 'play' &&
        isLiveGameFinished &&
        !victoryOverlayDismissed &&
        !(Boolean(adminToken && adminPerks.allowIllegalMoves) && liveState.status === 'checkmate') && (
          <VictoryOverlay
            status={liveState.status}
            winner={liveState.winner}
            viewerColor={playMode === 'bot' ? playerColor : 'both'}
            movesCount={liveState.history.length}
            materialAdvantage={(() => {
              const adv = getCapturedPieces(liveState).advantage;
              return playMode === 'bot' ? (playerColor === 'w' ? adv : -adv) : adv;
            })()}
            winStreak={winStreak}
            opponentLabel={
              playMode === 'bot'
                ? (BOT_LEVELS.find((b) => b.id === botLevelId)?.name ?? 'Bot')
                : 'Partida local'
            }
            soundEnabled={settings.soundEnabled}
            soundPack={settings.soundPack}
            soundVolume={settings.soundVolume}
            pgn={exportPgn(liveState)}
            onRematch={() => startNewStandardGame(initialState)}
            onReview={() => {
              setVictoryOverlayDismissed(true);
              setActiveTab('review');
              if (!reviewing && !reviewReport && liveState.history.length > 0) {
                runFullGameReview(reviewDepth);
              }
            }}
            onClose={() => setVictoryOverlayDismissed(true)}
          />
        )}

      {/* Quiet Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 md:bottom-6 right-4 z-50 px-4 py-2.5 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
