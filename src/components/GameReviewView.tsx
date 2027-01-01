import {
  AlertTriangle,
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  FlipVertical2,
  Loader2,
  Lock,
  MessageSquareText,
  Microscope,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  formatEval,
  selectMovesForCommentary,
} from '../chess/analysis.ts';
import { ClassificationIconSvg } from './SymbolIcons.tsx';
import {
  downloadAinf,
  exportAinf,
  parseAinf,
} from '../chess/ainf.ts';
import {
  cloneGameState,
  exportAnnotatedPgn,
  importPgn,
  makeMove,
  parseFen,
  replaySanMoves,
} from '../chess/engine.ts';
import type {
  Arrow,
  GamePhase,
  GameReviewReport,
  GameState,
  MoveClassification,
  ReviewDepth,
  ReviewMoveDetail,
  VisualSettings,
} from '../chess/types.ts';
import { BoardFitFrame } from './BoardFitFrame.tsx';
import { ChessBoard } from './ChessBoard.tsx';
import { ApiCommentaryCard, type ApiCommentaryData } from './ApiCommentaryCard.tsx';
import { apiUrl, isJsonResponse } from '../utils/serverUrl.ts';

export interface SavedGameRef {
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

interface GameReviewViewProps {
  settings: VisualSettings;
  initialState: GameState;
  liveState: GameState;
  viewPly: number;
  onChangePly: (ply: number) => void;
  report: GameReviewReport | null;
  reviewing: boolean;
  reviewProgress: { done: number; total: number } | null;
  reviewDepth: ReviewDepth;
  onChangeDepth: (depth: ReviewDepth) => void;
  onStartReview: (depth?: ReviewDepth) => void;
  onCancelReview: () => void;
  reviewLocked?: boolean;
  onResignToReview?: () => void;
  savedGames: SavedGameRef[];
  onLoadGame: (initial: GameState, final: GameState, autoReview?: boolean) => void;
  onOpenAnalysis: (state: GameState) => void;
  onGoPlay: () => void;
  onToast: (msg: string) => void;
}

type DockTab = 'coach' | 'graph' | 'moves' | 'moments' | 'summary';
type MoveFilter = 'all' | 'issues' | 'great' | MoveClassification;

const PHASE_LABELS: Record<GamePhase, string> = {
  apertura: 'Apertura',
  mediojuego: 'Mediojuego',
  final: 'Final',
};

const DEPTH_OPTIONS: { id: ReviewDepth; label: string; short: string; hint: string }[] = [
  { id: 'fast', label: 'Rápido', short: 'Ráp.', hint: 'Ideal en móvil' },
  { id: 'standard', label: 'Estándar', short: 'Est.', hint: 'Equilibrio precisión/velocidad' },
  { id: 'deep', label: 'Profundo', short: 'Prof.', hint: 'Mayor cálculo táctico' },
];

export const GameReviewView: React.FC<GameReviewViewProps> = ({
  settings,
  initialState,
  liveState,
  viewPly,
  onChangePly,
  report,
  reviewing,
  reviewProgress,
  reviewDepth,
  onChangeDepth,
  onStartReview,
  onCancelReview,
  reviewLocked = false,
  onResignToReview,
  savedGames,
  onLoadGame,
  onOpenAnalysis,
  onGoPlay,
  onToast,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>('coach');
  const [moveFilter, setMoveFilter] = useState<MoveFilter>('all');
  const [previewBest, setPreviewBest] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [pgnInput, setPgnInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [hoverPly, setHoverPly] = useState<number | null>(null);
  const [apiCommentsByPly, setApiCommentsByPly] = useState<
    Record<number, { data: ApiCommentaryData; fromKv: boolean }>
  >({});
  const [apiCommentLoading, setApiCommentLoading] = useState(false);
  const [batchCommentLoading, setBatchCommentLoading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [batchOverlayDismissed, setBatchOverlayDismissed] = useState(false);
  const [apiCommentError, setApiCommentError] = useState<string | null>(null);
  const commentAbortRef = useRef<AbortController | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const scrubbingRef = useRef(false);

  const totalMoves = liveState.history.length;

  useEffect(() => {
    setPreviewBest(false);
    commentAbortRef.current?.abort();
    commentAbortRef.current = null;
    setApiCommentLoading(false);
    setApiCommentError(null);
  }, [viewPly]);

  useEffect(() => {
    return () => {
      commentAbortRef.current?.abort();
      batchAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!autoPlay) return;
    if (viewPly >= totalMoves) {
      setAutoPlay(false);
      return;
    }
    const timer = setTimeout(() => {
      onChangePly(Math.min(totalMoves, viewPly + 1));
    }, 1350);
    return () => clearTimeout(timer);
  }, [autoPlay, viewPly, totalMoves, onChangePly]);

  useEffect(() => {
    activeMoveRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [viewPly, dockTab]);

  const activeDetail: ReviewMoveDetail | null = useMemo(() => {
    if (!report || viewPly <= 0) return null;
    return report.moves[viewPly - 1] ?? null;
  }, [report, viewPly]);

  const batchReportRef = useRef<GameReviewReport | null>(null);
  const ratingAbortRef = useRef<AbortController | null>(null);
  const [aiRating, setAiRating] = useState<{
    whiteElo: number;
    blackElo: number;
    summary: string;
    model?: string;
    cached?: boolean;
  } | null>(null);
  const [aiRatingLoading, setAiRatingLoading] = useState(false);
  const [aiRatingError, setAiRatingError] = useState<string | null>(null);
  const [ainfAnalyzing, setAinfAnalyzing] = useState(false);
  const [ainfSummary, setAinfSummary] = useState<{
    overallSummary: string;
    strengths: string[];
    weaknesses: string[];
    model?: string;
    cached?: boolean;
  } | null>(null);

  const handleRequestAiRating = useCallback(async (force = false) => {
    if (!report || report.moves.length === 0) return;
    ratingAbortRef.current?.abort();
    const ctrl = new AbortController();
    ratingAbortRef.current = ctrl;
    setAiRatingLoading(true);
    setAiRatingError(null);
    try {
      const sample = report.moves
        .slice(0, 36)
        .map((m) => (m.turn === 'w' ? `${m.moveNumber}.${m.san}` : m.san))
        .join(' ');
      const res = await fetch(apiUrl('/api/analyze/rating'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          force,
          whiteAccuracy: report.whiteAccuracy,
          blackAccuracy: report.blackAccuracy,
          whiteAcpl: report.whiteAcpl,
          blackAcpl: report.blackAcpl,
          whiteMaxLoss: report.whiteMaxLoss,
          blackMaxLoss: report.blackMaxLoss,
          totalMoves: report.moves.length,
          openingName: report.openingName,
          counts: report.counts,
          movesSample: sample,
        }),
        signal: ctrl.signal,
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        rating?: { whiteElo: number; blackElo: number; summary: string };
        model?: string;
        cached?: boolean;
        error?: string;
      };
      if (ctrl.signal.aborted) return;
      if (!res.ok || !json.rating) {
        setAiRatingError(json.error || 'No se pudo obtener el Elo de la API.');
        return;
      }
      setAiRating({
        whiteElo: json.rating.whiteElo,
        blackElo: json.rating.blackElo,
        summary: json.rating.summary,
        model: json.model,
        cached: json.cached,
      });
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setAiRatingError(err instanceof Error ? err.message : 'Error de red al calcular el Elo.');
    } finally {
      if (ratingAbortRef.current === ctrl) {
        setAiRatingLoading(false);
      }
    }
  }, [report]);

  const handleRequestAllCommentary = useCallback(async (force = false) => {
    if (!report || report.moves.length === 0) return;
    batchAbortRef.current?.abort();
    const ctrl = new AbortController();
    batchAbortRef.current = ctrl;

    const selectedMoves = selectMovesForCommentary(report.moves);
    if (selectedMoves.length === 0) {
      setBatchCommentLoading(false);
      setBatchProgress(null);
      return;
    }
    const total = selectedMoves.length;
    const CHUNK_SIZE = 8;
    const MAX_CONCURRENCY = 4;

    const chunks: ReviewMoveDetail[][] = [];
    for (let i = 0; i < selectedMoves.length; i += CHUNK_SIZE) {
      chunks.push(selectedMoves.slice(i, i + CHUNK_SIZE));
    }

    if (force) setApiCommentsByPly({});
    setBatchCommentLoading(true);
    setBatchOverlayDismissed(false);
    setBatchProgress({ done: 0, total });
    setApiCommentError(null);

    let doneCount = 0;
    let firstError: string | null = null;
    let cursor = 0;

    const fetchChunk = async (chunk: ReviewMoveDetail[]) => {
      const res = await fetch(apiUrl('/api/analyze/commentary/batch'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          force,
          moves: chunk.map((m) => ({
            ply: m.ply,
            fen: m.fenAfter,
            rows: liveState.rows,
            cols: liveState.cols,
            playedMoveSan: m.san,
            bestMoveSan: m.bestMoveSan ?? undefined,
            classification: CLASSIFICATION_META[m.classification].label,
            phase: PHASE_LABELS[m.phase],
            accuracy: m.accuracy,
            evalBefore: m.evalBefore,
            evalAfter: m.evalAfter,
            mate: m.mateAfter,
            pvSan: m.bestPvSan,
            mode: 'move',
          })),
        }),
        signal: ctrl.signal,
      });
      if (!isJsonResponse(res)) {
        throw new Error('El servidor no devolvió una respuesta válida.');
      }
      const data = (await res.json()) as {
        items?: Array<{ ply: number; commentary: ApiCommentaryData; cached?: boolean }>;
        storage?: string;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.items)) {
        throw new Error(data.error || 'No se pudieron generar los comentarios.');
      }
      if (ctrl.signal.aborted) return;
      setApiCommentsByPly((prev) => {
        const next = { ...prev };
        for (const item of data.items!) {
          if (item && item.commentary && Number.isFinite(item.ply)) {
            next[item.ply] = {
              data: item.commentary,
              fromKv: Boolean(item.cached || data.storage === 'kv'),
            };
          }
        }
        return next;
      });
      doneCount = Math.min(total, doneCount + chunk.length);
      setBatchProgress({ done: doneCount, total });
    };

    try {
      const workerCount = Math.min(MAX_CONCURRENCY, chunks.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < chunks.length && !ctrl.signal.aborted) {
          const idx = cursor++;
          try {
            await fetchChunk(chunks[idx]);
          } catch (err) {
            if ((err as { name?: string })?.name === 'AbortError') return;
            if (!firstError) {
              firstError =
                err instanceof Error ? err.message : 'No se pudo conectar con la API.';
            }
          }
        }
      });
      await Promise.all(workers);
      if (ctrl.signal.aborted) return;
      if (firstError) {
        setApiCommentError(firstError);
      } else {
        setBatchProgress({ done: total, total });
      }
    } finally {
      if (batchAbortRef.current === ctrl) {
        setBatchCommentLoading(false);
      }
    }
  }, [report, liveState.rows, liveState.cols]);

  // Reset and automatically generate ALL concise move comments at once whenever a new report arrives
  useEffect(() => {
    if (batchReportRef.current === report) return;
    batchReportRef.current = report;
    batchAbortRef.current?.abort();
    ratingAbortRef.current?.abort();
    setApiCommentsByPly({});
    setApiCommentError(null);
    setBatchProgress(null);
    setBatchOverlayDismissed(false);
    setAiRating(null);
    setAiRatingError(null);
    setAinfSummary(null);
    if (report && report.moves.length > 0) {
      void handleRequestAllCommentary(false);
      void handleRequestAiRating(false);
    }
  }, [report, handleRequestAllCommentary, handleRequestAiRating]);

  const apiCommentsRef = useRef(apiCommentsByPly);
  useEffect(() => {
    apiCommentsRef.current = apiCommentsByPly;
  }, [apiCommentsByPly]);

  const handleRequestMoveCommentary = useCallback(async (force = false) => {
    if (!activeDetail) return;
    if (!force && apiCommentsRef.current[activeDetail.ply]) return;
    commentAbortRef.current?.abort();
    const ctrl = new AbortController();
    commentAbortRef.current = ctrl;
    setApiCommentLoading(true);
    setApiCommentError(null);
    try {
      const res = await fetch(apiUrl('/api/analyze/commentary'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fen: activeDetail.fenAfter,
          force,
          rows: liveState.rows,
          cols: liveState.cols,
          playedMoveSan: activeDetail.san,
          bestMoveSan: activeDetail.bestMoveSan ?? undefined,
          classification: CLASSIFICATION_META[activeDetail.classification].label,
          phase: PHASE_LABELS[activeDetail.phase],
          accuracy: activeDetail.accuracy,
          evalBefore: activeDetail.evalBefore,
          evalAfter: activeDetail.evalAfter,
          mate: activeDetail.mateAfter,
          pvSan: activeDetail.bestPvSan,
          mode: 'move',
        }),
        signal: ctrl.signal,
      });
      if (!isJsonResponse(res)) {
        throw new Error('El servidor no devolvió una respuesta válida.');
      }
      const data = (await res.json()) as {
        commentary?: ApiCommentaryData;
        cached?: boolean;
        storage?: string;
        error?: string;
      };
      if (!res.ok || !data.commentary) {
        throw new Error(data.error || 'No se pudo generar el comentario.');
      }
      setApiCommentsByPly((prev) => ({
        ...prev,
        [activeDetail.ply]: {
          data: data.commentary!,
          fromKv: Boolean(data.cached || data.storage === 'kv'),
        },
      }));
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setApiCommentError(
        err instanceof Error ? err.message : 'No se pudo conectar con la API.',
      );
    } finally {
      if (commentAbortRef.current === ctrl) setApiCommentLoading(false);
    }
  }, [activeDetail, liveState.rows, liveState.cols]);

  const displayedState = useMemo(() => {
    if (previewBest && activeDetail?.bestMove) {
      try {
        const base = parseFen(activeDetail.fenBefore, liveState.rows, liveState.cols);
        const res = makeMove(
          base,
          activeDetail.bestMove.from,
          activeDetail.bestMove.to,
          activeDetail.bestMove.promotion,
        );
        if (res) return res.state;
      } catch {
        // fallback below
      }
    }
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
  }, [previewBest, activeDetail, viewPly, liveState, initialState]);

  const boardArrows: Arrow[] = useMemo(() => {
    if (!activeDetail) return [];
    const list: Arrow[] = [];
    const meta = CLASSIFICATION_META[activeDetail.classification];

    if (previewBest && activeDetail.bestMove) {
      list.push({
        from: activeDetail.bestMove.from,
        to: activeDetail.bestMove.to,
        color: '#059669',
      });
      return list;
    }

    list.push({
      from: activeDetail.move.from,
      to: activeDetail.move.to,
      color: meta.arrowColor,
    });

    if (
      activeDetail.bestMove &&
      (activeDetail.bestMove.from.r !== activeDetail.move.from.r ||
        activeDetail.bestMove.from.c !== activeDetail.move.from.c ||
        activeDetail.bestMove.to.r !== activeDetail.move.to.r ||
        activeDetail.bestMove.to.c !== activeDetail.move.to.c) &&
      activeDetail.classification !== 'mejor' &&
      activeDetail.classification !== 'brillante' &&
      activeDetail.classification !== 'unica' &&
      activeDetail.classification !== 'libro'
    ) {
      list.push({
        from: activeDetail.bestMove.from,
        to: activeDetail.bestMove.to,
        color: '#059669',
        dashed: true,
      });
    }
    return list;
  }, [activeDetail, previewBest]);

  const moveBadge = useMemo(() => {
    if (!activeDetail) return null;
    if (previewBest && activeDetail.bestMove) {
      return {
        coord: activeDetail.bestMove.to,
        symbol: '',
        classification: 'mejor' as const,
        bg: '#047857',
        title: `Mejor jugada: ${activeDetail.bestMoveSan ?? ''}`,
      };
    }
    const meta = CLASSIFICATION_META[activeDetail.classification];
    return {
      coord: activeDetail.move.to,
      symbol: meta.symbol,
      classification: activeDetail.classification,
      bg: meta.badgeBg,
      title: `${meta.label}: ${activeDetail.san}`,
    };
  }, [activeDetail, previewBest]);

  const evalsSeries = useMemo(() => {
    if (!report) return [];
    return [report.initialEval, ...report.moves.map((m) => m.evalAfter)];
  }, [report]);

  const currentEvalCp = activeDetail
    ? previewBest
      ? activeDetail.bestEvalCp
      : activeDetail.evalAfter
    : report?.initialEval ?? 0;
  const currentEvalMate = activeDetail
    ? previewBest
      ? activeDetail.bestMate
      : activeDetail.mateAfter
    : null;

  const gameResult = useMemo(() => {
    if (liveState.status === 'checkmate' || liveState.status === 'resigned' || liveState.status === 'timeout') {
      return liveState.winner === 'w' ? '1-0' : '0-1';
    }
    if (liveState.status.startsWith('draw') || liveState.status === 'stalemate') {
      return '1/2-1/2';
    }
    return 'En curso';
  }, [liveState.status, liveState.winner]);

  const jumpToIssue = (dir: -1 | 1) => {
    if (!report || report.moves.length === 0) return;
    const isIssue = (m: ReviewMoveDetail) =>
      m.classification === 'grave' || m.classification === 'error' || m.classification === 'imprecision';
    if (dir === 1) {
      const next = report.moves.find((m) => m.ply > viewPly && isIssue(m));
      if (next) onChangePly(next.ply);
      else onToast('No hay más errores o imprecisiones después.');
    } else {
      for (let i = report.moves.length - 1; i >= 0; i--) {
        const m = report.moves[i];
        if (m.ply < viewPly && isIssue(m)) {
          onChangePly(m.ply);
          return;
        }
      }
      onToast('No hay errores o imprecisiones antes.');
    }
  };

  const handleImportPgn = () => {
    setImportError(null);
    const trimmed = pgnInput.trim();
    if (!trimmed) {
      setImportError('Pega un texto PGN con jugadas válidas.');
      return;
    }
    if (trimmed.includes('[API_JSON]') || trimmed.startsWith('AINF/') || trimmed.startsWith('# Ajedrez Infinito')) {
      const ainfParsed = parseAinf(trimmed);
      if (!ainfParsed.payload) {
        setImportError(ainfParsed.error || 'El archivo .ainf no es válido.');
        return;
      }
      const p = ainfParsed.payload;
      const sanMoves = p.moves.map((m) => m.san).join(' ');
      const replayed = replaySanMoves(p.initialFen, p.board.rows, p.board.cols, sanMoves);
      const loadedComments: Record<number, { data: ApiCommentaryData; fromKv: boolean }> = {};
      for (const m of p.moves) {
        if (m.aiHeadline || m.aiComment) {
          loadedComments[m.ply] = {
            data: {
              headline: m.aiHeadline || 'Análisis IA',
              comment: m.aiComment || '',
              plan: m.aiPlan || '',
              tone: 'neutral',
            },
            fromKv: true,
          };
        }
      }
      setShowImport(false);
      setPgnInput('');
      onLoadGame(replayed.initialState, replayed.finalState, true);
      if (Object.keys(loadedComments).length > 0) {
        setApiCommentsByPly(loadedComments);
      }
      if (p.meta.whiteEloAi && p.meta.blackEloAi) {
        setAiRating({
          whiteElo: p.meta.whiteEloAi,
          blackElo: p.meta.blackEloAi,
          summary: p.meta.eloSummaryAi || 'Cargado desde archivo .ainf',
          cached: true,
        });
      }
      onToast(`Archivo .ainf cargado (${replayed.finalState.history.length} jugadas).`);
      return;
    }

    const parsed = importPgn(trimmed);
    if (parsed.finalState.history.length === 0) {
      setImportError(parsed.error || 'No se pudo cargar la partida.');
      return;
    }
    setShowImport(false);
    setPgnInput('');
    onLoadGame(parsed.initialState, parsed.finalState, true);
    if (parsed.error) onToast(parsed.error);
    else onToast(`PGN cargado (${parsed.finalState.history.length} jugadas).`);
  };

  const buildCurrentAinfText = useCallback(() => {
    return exportAinf({
      initialState,
      liveState,
      report,
      aiCommentsByPly: apiCommentsByPly,
      aiRating,
    });
  }, [initialState, liveState, report, apiCommentsByPly, aiRating]);

  const handleExportAinf = (ext: 'ainf' | 'txt') => {
    const content = buildCurrentAinfText();
    downloadAinf(content, ext, `partida-ajedrez-${Date.now()}`);
    onToast(`Archivo .${ext} descargado (listo para analizar con IA).`);
  };

  const handleAnalyzeAinfWithGemini = async () => {
    if (liveState.history.length === 0) {
      onToast('No hay jugadas para analizar.');
      return;
    }
    setAinfAnalyzing(true);
    setApiCommentError(null);
    try {
      const ainfText = buildCurrentAinfText();
      const res = await fetch(apiUrl('/api/analyze/ainf'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ainf: ainfText }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        analysis?: {
          whiteElo: number;
          blackElo: number;
          overallSummary: string;
          strengths: string[];
          weaknesses: string[];
          moveAnalyses: Array<{
            ply: number;
            headline: string;
            comment: string;
            plan: string;
            tone: ApiCommentaryData['tone'];
          }>;
        };
        model?: string;
        cached?: boolean;
        error?: string;
      };
      if (!res.ok || !json.analysis) {
        setApiCommentError(json.error || 'No se pudo analizar el archivo .ainf con Gemini.');
        onToast(json.error || 'Error al analizar .ainf con IA.');
        return;
      }
      const nextComments: Record<number, { data: ApiCommentaryData; fromKv: boolean }> = {};
      for (const m of json.analysis.moveAnalyses) {
        nextComments[m.ply] = {
          data: {
            headline: m.headline,
            comment: m.comment,
            plan: m.plan,
            tone: m.tone,
          },
          fromKv: Boolean(json.cached),
        };
      }
      if (Object.keys(nextComments).length > 0) {
        setApiCommentsByPly((prev) => ({ ...prev, ...nextComments }));
      }
      setAiRating({
        whiteElo: json.analysis.whiteElo,
        blackElo: json.analysis.blackElo,
        summary: json.analysis.overallSummary,
        model: json.model,
        cached: json.cached,
      });
      setAinfSummary({
        overallSummary: json.analysis.overallSummary,
        strengths: json.analysis.strengths,
        weaknesses: json.analysis.weaknesses,
        model: json.model,
        cached: json.cached,
      });
      onToast(
        `Análisis .ainf completado con IA (${json.analysis.moveAnalyses.length} jugadas).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de red al analizar .ainf.';
      setApiCommentError(msg);
      onToast(msg);
    } finally {
      setAinfAnalyzing(false);
    }
  };

  const handleExportAnnotated = () => {
    if (!report) {
      onToast('Ejecuta primero la revisión.');
      return;
    }
    const pgn = exportAnnotatedPgn(
      liveState,
      report.moves.map((m) => {
        const ai = apiCommentsByPly[m.ply]?.data;
        const label = CLASSIFICATION_META[m.classification].label;
        return {
          evalText: formatEval(m.evalAfter, m.mateAfter),
          symbol: m.classification === 'libro' ? '' : CLASSIFICATION_META[m.classification].symbol,
          comment: ai
            ? `${label}. ${ai.headline}: ${ai.comment}${ai.plan ? ` Plan: ${ai.plan}` : ''}`
            : label,
        };
      }),
      {
        whiteAccuracy: report.whiteAccuracy,
        blackAccuracy: report.blackAccuracy,
      },
    );
    const blob = new Blob([pgn], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revision-ajedrez-${Date.now()}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('PGN anotado descargado.');
  };

  const handleChartPointer = (clientX: number, commit: boolean) => {
    const svg = chartSvgRef.current;
    if (!svg || evalsSeries.length < 2) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.round(frac * (evalsSeries.length - 1));
    setHoverPly(idx);
    if (commit) onChangePly(Math.min(totalMoves, idx));
  };

  const filteredMoveRows = useMemo(() => {
    const pairs: { moveNumber: number; w?: GameState['history'][number]; b?: GameState['history'][number]; wIdx: number; bIdx: number }[] = [];
    for (let i = 0; i < liveState.history.length; i += 2) {
      pairs.push({
        moveNumber: i / 2 + 1,
        w: liveState.history[i],
        b: liveState.history[i + 1],
        wIdx: i,
        bIdx: i + 1,
      });
    }
    if (moveFilter === 'all' || !report) return pairs;
    const matches = (idx: number) => {
      const d = report.moves[idx];
      if (!d) return false;
      if (moveFilter === 'issues') {
        return d.classification === 'imprecision' || d.classification === 'error' || d.classification === 'grave';
      }
      if (moveFilter === 'great') {
        return d.classification === 'brillante' || d.classification === 'mejor' || d.classification === 'excelente';
      }
      return d.classification === moveFilter;
    };
    return pairs.filter((p) => matches(p.wIdx) || (p.b && matches(p.bIdx)));
  }, [liveState.history, moveFilter, report]);

  const progressPct =
    reviewProgress && reviewProgress.total > 0
      ? Math.min(1, reviewProgress.done / reviewProgress.total)
      : 0;

  const hoverDetail =
    hoverPly !== null && report && hoverPly > 0 ? report.moves[hoverPly - 1] ?? null : null;

  const chartW = 720;
  const chartH = 112;
  const chartMidY = chartH / 2;
  const mapChartY = (cp: number) => chartMidY - Math.tanh(cp / 480) * (chartH * 0.43);

  const chartPoints = useMemo(() => {
    if (evalsSeries.length < 2) return [];
    return evalsSeries.map((cp, i) => ({
      x: (i / Math.max(1, evalsSeries.length - 1)) * chartW,
      y: mapChartY(cp),
      i,
      cp,
    }));
  }, [evalsSeries]);

  const chartLinePath = chartPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const chartAreaPath = chartPoints.length
    ? `${chartLinePath} L ${chartW} ${chartMidY} L 0 ${chartMidY} Z`
    : '';

  const maxCountForBar = useMemo(() => {
    if (!report) return 1;
    let m = 1;
    for (const c of CLASSIFICATION_ORDER) {
      m = Math.max(m, report.counts.w[c], report.counts.b[c]);
    }
    return m;
  }, [report]);

  const handleOpenInAnalysis = () => {
    if (activeDetail) {
      try {
        const st = parseFen(activeDetail.fenBefore, liveState.rows, liveState.cols);
        onOpenAnalysis(st);
        return;
      } catch {
        // fallback
      }
    }
    onOpenAnalysis(displayedState);
  };

  const hasIssuesCount = report
    ? report.counts.w.grave +
      report.counts.b.grave +
      report.counts.w.error +
      report.counts.b.error +
      report.counts.w.imprecision +
      report.counts.b.imprecision
    : 0;

  const showFullLoadingOverlay =
    !batchOverlayDismissed &&
    Boolean(report && report.moves.length > 0) &&
    (batchCommentLoading || Boolean(apiCommentError && batchProgress && batchProgress.done < batchProgress.total));

  const batchPct =
    batchProgress && batchProgress.total > 0
      ? Math.max(0, Math.min(1, batchProgress.done / batchProgress.total))
      : 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden relative">
      {/* Full-Screen Commentary Loading Overlay */}
      {showFullLoadingOverlay && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#f4f2ee]/92 dark:bg-[#0f1114]/92 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cargando comentarios de la partida"
        >
          <div className="w-full max-w-sm rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#181b20] shadow-xl p-6 text-center space-y-4">
            {batchCommentLoading ? (
              <>
                <div className="mx-auto w-11 h-11 rounded-full bg-emerald-600/12 dark:bg-emerald-500/15 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-700 dark:text-emerald-400" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-semibold text-neutral-900 dark:text-white">
                    Cargando comentarios
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Analizando las jugadas más importantes de la partida…
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="h-2 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full w-full bg-emerald-600 origin-left transition-transform duration-200 ease-out"
                      style={{ transform: `scaleX(${Math.max(0.06, batchPct)})` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                    <span>
                      {batchProgress?.done ?? 0} / {batchProgress?.total ?? 0} jugadas clave
                    </span>
                    <span>{Math.round(batchPct * 100)}%</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="mx-auto w-11 h-11 rounded-full bg-red-500/12 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-semibold text-neutral-900 dark:text-white">
                    No se completaron todos
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {apiCommentError}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleRequestAllCommentary(false)}
                    className="min-h-[36px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
                  >
                    Reintentar
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchOverlayDismissed(true)}
                    className="min-h-[36px] px-4 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium"
                  >
                    Entrar igualmente
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Compact 1-Line Review Toolbar */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs min-w-0">
          <span className="font-display text-sm sm:text-base font-semibold whitespace-nowrap">
            Revisión
          </span>
          <span className="text-neutral-500 font-mono tabular-nums truncate text-[11px]">
            {liveState.cols}×{liveState.rows} · {totalMoves} jug. · {gameResult}
            {report?.openingName ? ` · ${report.openingName}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/5 dark:bg-white/5">
            {DEPTH_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                onClick={() => onChangeDepth(opt.id)}
                disabled={reviewing}
                title={opt.hint}
                className={`min-h-[28px] px-2 rounded-md text-[11px] font-medium whitespace-nowrap disabled:opacity-50 ${
                  reviewDepth === opt.id
                    ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <span className="hidden sm:inline">{opt.label}</span>
                <span className="sm:hidden">{opt.short}</span>
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowImport(true)}
            className="min-h-[30px] px-2 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            title="Importar partida PGN"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Importar</span>
          </button>

          {report && (
            <>
              <button
                onClick={handleExportAnnotated}
                className="min-h-[30px] px-2 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                title="Descargar PGN anotado"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">PGN</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportAinf('ainf')}
                className="min-h-[30px] px-2 rounded-lg border border-emerald-700/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-700/10 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                title="Descargar archivo .ainf detallado (formato para análisis IA)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.ainf</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportAinf('txt')}
                className="min-h-[30px] px-2 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                title="Descargar informe .ainf como archivo de texto (.txt)"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">.txt</span>
              </button>
              <button
                type="button"
                onClick={() => void handleAnalyzeAinfWithGemini()}
                disabled={ainfAnalyzing}
                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                title="Enviar el formato .ainf completo a la API de Gemini para analizar todos los movimientos"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{ainfAnalyzing ? 'Analizando…' : 'IA .ainf'}</span>
              </button>
            </>
          )}

          {reviewing ? (
            <button
              onClick={onCancelReview}
              className="min-h-[30px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Pause className="w-3 h-3" />
              <span>{reviewProgress?.done ?? 0}/{reviewProgress?.total ?? totalMoves}</span>
            </button>
          ) : reviewLocked ? (
            <button
              onClick={onResignToReview}
              className="min-h-[30px] px-2.5 sm:px-3 rounded-lg border border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-500/10 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Lock className="w-3 h-3" />
              <span className="hidden sm:inline">Rendirse y revisar</span>
              <span className="sm:hidden">Bloqueado</span>
            </button>
          ) : (
            <button
              onClick={() => onStartReview(reviewDepth)}
              disabled={totalMoves === 0}
              className="min-h-[30px] px-2.5 sm:px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              <span>{report ? 'Reanalizar' : 'Revisar'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Slim GPU Progress Bar */}
      {reviewing && (
        <div className="shrink-0 h-1 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full w-full bg-emerald-600 origin-left transition-transform duration-150"
            style={{ transform: `scaleX(${progressPct})` }}
          />
        </div>
      )}

      {/* Empty State when no moves exist */}
      {totalMoves === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="max-w-md w-full bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-6 text-center space-y-4">
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold">No hay partida para revisar</h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Juega unas jugadas, importa un PGN o carga una partida guardada para ver el análisis completo.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={onGoPlay}
                className="min-h-[38px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
              >
                Ir a jugar
              </button>
              <button
                onClick={() => setShowImport(true)}
                className="min-h-[38px] px-4 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium"
              >
                Importar PGN
              </button>
            </div>
            {savedGames.length > 0 && (
              <div className="pt-3 border-t border-black/8 dark:border-white/8 text-left space-y-1.5 max-h-40 overflow-y-auto">
                <h3 className="text-[11px] font-semibold text-neutral-500">Partidas guardadas</h3>
                {savedGames.slice(0, 6).map((g) => (
                  <div key={g.id} className="flex items-center justify-between gap-2 text-xs py-1">
                    <span className="truncate">
                      {g.title} · <span className="font-mono">{g.result}</span> · {g.movesCount} jug.
                    </span>
                    <button
                      onClick={() => {
                        const parsed = importPgn(g.pgn);
                        if (parsed.finalState.history.length > 0) {
                          onLoadGame(parsed.initialState, parsed.finalState, true);
                        } else {
                          try {
                            onOpenAnalysis(parseFen(g.initialFen, g.rows, g.cols));
                          } catch {
                            onToast('No se pudo cargar esa partida.');
                          }
                        }
                      }}
                      className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline shrink-0"
                    >
                      Revisar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-1.5 lg:gap-6 overflow-hidden">
          {/* LEFT / TOP COLUMN: Board + Playback */}
          <div className="flex-1 min-h-0 min-w-0 flex flex-col gap-1.5 lg:gap-2.5">
          {/* TOP ZONE: Auto-Fitting ChessBoard */}
          <BoardFitFrame
            rows={displayedState.rows}
            cols={displayedState.cols}
            showEvalBar={true}
          >
            <ChessBoard
              state={displayedState}
              settings={{ ...settings, showEvalBar: true }}
              flipped={flipped}
              interactive={false}
              allowedColor="none"
              customArrows={boardArrows}
              evalCp={currentEvalCp}
              evalMate={currentEvalMate}
              moveBadge={moveBadge}
            />
          </BoardFitFrame>

          {/* Compact Playback & Quick Error Navigation Strip */}
          <div className="shrink-0 flex items-center justify-between gap-1.5 max-w-3xl w-full mx-auto">
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setAutoPlay(false);
                  onChangePly(0);
                }}
                disabled={viewPly === 0}
                className="min-w-[34px] h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                aria-label="Inicio"
              >
                <ChevronFirst className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setAutoPlay(false);
                  onChangePly(Math.max(0, viewPly - 1));
                }}
                disabled={viewPly === 0}
                className="min-w-[34px] h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                aria-label="Anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  if (!autoPlay && viewPly >= totalMoves) onChangePly(0);
                  setAutoPlay((p) => !p);
                }}
                className={`h-[34px] px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
                  autoPlay
                    ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{autoPlay ? 'Pausar' : 'Reproducir'}</span>
              </button>
              <button
                onClick={() => {
                  setAutoPlay(false);
                  onChangePly(Math.min(totalMoves, viewPly + 1));
                }}
                disabled={viewPly >= totalMoves}
                className="min-w-[34px] h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                aria-label="Siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setAutoPlay(false);
                  onChangePly(totalMoves);
                }}
                disabled={viewPly >= totalMoves}
                className="min-w-[34px] h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                aria-label="Final"
              >
                <ChevronLast className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              {report && hasIssuesCount > 0 && (
                <>
                  <button
                    onClick={() => jumpToIssue(-1)}
                    className="h-[34px] px-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                    title="Error anterior"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Error</span>
                  </button>
                  <button
                    onClick={() => jumpToIssue(1)}
                    className="h-[34px] px-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                    title="Siguiente error"
                  >
                    <span className="hidden sm:inline">Sig. error</span>
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                onClick={() => setFlipped((f) => !f)}
                className="min-w-[34px] h-[34px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center"
                title="Girar tablero"
                aria-label="Girar tablero"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          </div>

          {/* BOTTOM (Mobile) / RIGHT SIDEBAR (Desktop) Review Panel */}
          <section className="shrink-0 h-[38%] sm:h-[36%] min-h-[180px] max-h-[280px] max-w-4xl w-full mx-auto lg:h-full lg:max-h-none lg:w-[420px] xl:w-[460px] lg:mx-0 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl flex flex-col overflow-hidden">
            {/* Tab Bar */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-2 lg:px-3 py-1 lg:py-2 border-b border-black/8 dark:border-white/8 bg-black/[0.015] dark:bg-white/[0.02]">
              <div className="flex items-center gap-0.5 overflow-x-auto">
                {(
                  [
                    { id: 'coach', label: 'Comentario' },
                    { id: 'graph', label: 'Gráfica' },
                    { id: 'moves', label: 'Jugadas' },
                    { id: 'moments', label: `Claves${report ? ` (${report.keyMoments.length})` : ''}` },
                    { id: 'summary', label: 'Resumen' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setDockTab(t.id)}
                    className={`min-h-[28px] px-2 sm:px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      dockTab === t.id
                        ? 'bg-emerald-700/12 text-emerald-800 dark:text-emerald-300'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {report && (
                <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300 shrink-0 pr-1">
                  <span>B <strong>{report.whiteAccuracy.toFixed(1)}%</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>N <strong>{report.blackAccuracy.toFixed(1)}%</strong></span>
                </div>
              )}
            </div>

            {/* Active Tab Body (Internal Scroll Only) */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3 lg:px-4 py-2.5 lg:py-3.5">
              {dockTab === 'coach' && (
                <>
                  {activeDetail ? (
                    <div className="grid grid-cols-1 md:grid-cols-12 lg:grid-cols-1 gap-3 lg:gap-4 h-full lg:h-auto items-start">
                      <div className="md:col-span-7 lg:col-span-1 space-y-1.5 lg:space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-sm sm:text-base font-semibold tabular-nums">
                              {activeDetail.moveNumber}
                              {activeDetail.turn === 'w' ? '.' : '...'} {activeDetail.san}
                            </span>
                            <span className={`inline-flex items-center gap-1 text-xs font-semibold ${CLASSIFICATION_META[activeDetail.classification].colorClass}`}>
                              <ClassificationIconSvg
                                classification={activeDetail.classification}
                                className="w-3.5 h-3.5 shrink-0"
                              />
                              {CLASSIFICATION_META[activeDetail.classification].label}
                            </span>
                            <span className="text-[11px] text-neutral-500 font-mono tabular-nums">
                              · {PHASE_LABELS[activeDetail.phase]} · {activeDetail.accuracy.toFixed(0)}%
                            </span>
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums">
                            {formatEval(activeDetail.evalBefore, activeDetail.mateBefore)} →{' '}
                            {formatEval(activeDetail.evalAfter, activeDetail.mateAfter)}
                          </span>
                        </div>
                        {apiCommentsByPly[activeDetail.ply] || apiCommentLoading || (batchCommentLoading && !apiCommentsByPly[activeDetail.ply]) || apiCommentError ? (
                          <ApiCommentaryCard
                            commentary={apiCommentsByPly[activeDetail.ply]?.data ?? null}
                            loading={apiCommentLoading || (batchCommentLoading && !apiCommentsByPly[activeDetail.ply])}
                            error={apiCommentError}
                            fromKv={Boolean(apiCommentsByPly[activeDetail.ply]?.fromKv)}
                            onRetry={() => void handleRequestMoveCommentary(true)}
                            compact
                          />
                        ) : activeDetail.classification === 'libro' ? (
                          <div className="rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] px-2.5 py-1.5 flex items-center gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                            <BookOpen className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                            <span>
                              Jugada de libro{activeDetail.ply <= 6 ? ' (apertura)' : ''}. Sin comentario automático para enfocarse en los momentos clave.
                            </span>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                            <span>Jugada tranquila, no seleccionada por la IA.</span>
                            <button
                              type="button"
                              onClick={() => void handleRequestMoveCommentary(false)}
                              className="shrink-0 px-2 py-0.5 rounded border border-emerald-700/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-700/10 text-[10px] font-medium transition-colors whitespace-nowrap"
                            >
                              Comentar jugada
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="md:col-span-5 lg:col-span-1 space-y-1.5 lg:space-y-2 min-w-0 lg:pt-3 lg:border-t lg:border-black/8 lg:dark:border-white/8">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeDetail.bestMoveSan && activeDetail.bestMoveSan !== activeDetail.san && (
                            <button
                              onClick={() => setPreviewBest((v) => !v)}
                              className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                                previewBest
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'border-emerald-700/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-700/10'
                              }`}
                            >
                              {previewBest ? 'Ver jugada real' : `Ver mejor (${activeDetail.bestMoveSan})`}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRequestAllCommentary(true)}
                            disabled={batchCommentLoading || apiCommentLoading}
                            className="min-h-[28px] px-2.5 rounded-md border border-emerald-700/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-700/10 disabled:opacity-60 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <MessageSquareText className="w-3 h-3" />
                            {batchCommentLoading ? 'Generando...' : 'Regenerar clave'}
                          </button>
                          <button
                            onClick={handleOpenInAnalysis}
                            className="min-h-[28px] px-2.5 rounded-md border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                          >
                            <Microscope className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                            Explorar
                          </button>
                        </div>

                        {activeDetail.bestPvSan.length > 0 && (
                          <div className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400 bg-black/3 dark:bg-white/4 rounded px-2 py-1 truncate">
                            <span className="font-sans font-medium text-neutral-500 mr-1">Ideal:</span>
                            {activeDetail.bestPvSan.slice(0, 6).join(' ')}
                          </div>
                        )}
                        {activeDetail.playedPvSan.length > 0 &&
                          activeDetail.bestMoveSan !== activeDetail.san && (
                            <div className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400 bg-black/3 dark:bg-white/4 rounded px-2 py-1 truncate">
                              <span className="font-sans font-medium text-neutral-500 mr-1">Tras {activeDetail.san}:</span>
                              {activeDetail.playedPvSan.slice(0, 5).join(' ')}
                            </div>
                          )}
                      </div>
                    </div>
                  ) : report ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 h-full items-center">
                      <div className="p-2.5 rounded-lg bg-black/3 dark:bg-white/4">
                        <div className="text-[10px] text-neutral-500">Blancas</div>
                        <div className="font-mono text-xl font-semibold tabular-nums">
                          {report.whiteAccuracy.toFixed(1)}%
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500">
                          {aiRating
                            ? `~${aiRating.whiteElo} Elo IA · ACPL ${report.whiteAcpl}`
                            : aiRatingLoading
                              ? `Elo IA… · ACPL ${report.whiteAcpl}`
                              : `Sin Elo IA · ACPL ${report.whiteAcpl}`}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-black/3 dark:bg-white/4">
                        <div className="text-[10px] text-neutral-500">Negras</div>
                        <div className="font-mono text-xl font-semibold tabular-nums">
                          {report.blackAccuracy.toFixed(1)}%
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500">
                          {aiRating
                            ? `~${aiRating.blackElo} Elo IA · ACPL ${report.blackAcpl}`
                            : aiRatingLoading
                              ? `Elo IA… · ACPL ${report.blackAcpl}`
                              : `Sin Elo IA · ACPL ${report.blackAcpl}`}
                        </div>
                      </div>
                      <div className="col-span-2 flex flex-col gap-2">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          Avanza con las flechas o elige una jugada para ver el comentario detallado y las líneas recomendadas.
                        </p>
                        {report.keyMoments.length > 0 && (
                          <button
                            onClick={() => onChangePly(report.keyMoments[0].ply)}
                            className="w-fit min-h-[32px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium flex items-center gap-1.5"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            Primer momento clave ({report.keyMoments[0].moveNumber}
                            {report.keyMoments[0].turn === 'w' ? '.' : '...'} {report.keyMoments[0].san})
                          </button>
                        )}
                      </div>
                    </div>
                  ) : reviewLocked ? (
                    <div className="h-full flex flex-col sm:flex-row items-center justify-between gap-3 px-2">
                      <div className="flex items-start gap-2.5 max-w-md">
                        <Lock className="w-4 h-4 text-neutral-500 shrink-0 mt-0.5" />
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          La revisión detallada solo está disponible al terminar la partida. Finaliza la partida o importa otro PGN.
                        </p>
                      </div>
                      {onResignToReview && (
                        <button
                          onClick={onResignToReview}
                          className="min-h-[36px] px-4 rounded-lg border border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-500/10 text-xs font-medium flex items-center gap-1.5 shrink-0"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          Rendirse y revisar
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="h-full flex flex-col sm:flex-row items-center justify-between gap-3 px-2">
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-md text-center sm:text-left">
                        Pulsa «Revisar» para analizar toda la partida: precisión, curva de ventaja, fases, errores graves y mejores alternativas.
                      </p>
                      <button
                        onClick={() => onStartReview(reviewDepth)}
                        disabled={reviewing}
                        className="min-h-[36px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {reviewing ? 'Revisando…' : 'Iniciar revisión'}
                      </button>
                    </div>
                  )}
                </>
              )}

              {dockTab === 'graph' && (
                <div className="h-full flex flex-col gap-1.5">
                  <div className="shrink-0 flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                    <span className="font-mono tabular-nums truncate">
                      {hoverDetail
                        ? `${hoverDetail.moveNumber}${hoverDetail.turn === 'w' ? '.' : '...'} ${hoverDetail.san} · ${formatEval(hoverDetail.evalAfter, hoverDetail.mateAfter)} · ${CLASSIFICATION_META[hoverDetail.classification].label}`
                        : activeDetail
                          ? `${activeDetail.moveNumber}${activeDetail.turn === 'w' ? '.' : '...'} ${activeDetail.san} · ${formatEval(activeDetail.evalAfter, activeDetail.mateAfter)}`
                          : 'Haz clic o arrastra sobre la curva'}
                    </span>
                    {report && (
                      <span className="hidden sm:inline text-[10px] text-neutral-500 shrink-0">
                        {(['apertura', 'mediojuego', 'final'] as GamePhase[])
                          .filter((ph) => report.phases[ph].startPly !== null)
                          .map((ph) => `${PHASE_LABELS[ph]} (${Math.ceil((report.phases[ph].startPly ?? 1) / 2)}–${Math.ceil((report.phases[ph].endPly ?? 1) / 2)})`)
                          .join(' · ')}
                      </span>
                    )}
                  </div>
                  {chartPoints.length >= 2 ? (
                    <div className="flex-1 min-h-[82px] relative rounded-lg overflow-hidden border border-black/10 dark:border-white/10 bg-[#1a1c20] select-none touch-none">
                      <svg
                        ref={chartSvgRef}
                        viewBox={`0 0 ${chartW} ${chartH}`}
                        className="w-full h-full block cursor-crosshair"
                        preserveAspectRatio="none"
                        onPointerDown={(e) => {
                          scrubbingRef.current = true;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          handleChartPointer(e.clientX, true);
                        }}
                        onPointerMove={(e) => handleChartPointer(e.clientX, scrubbingRef.current)}
                        onPointerUp={() => {
                          scrubbingRef.current = false;
                        }}
                        onPointerLeave={() => {
                          scrubbingRef.current = false;
                          setHoverPly(null);
                        }}
                      >
                        {report &&
                          (['apertura', 'mediojuego', 'final'] as GamePhase[]).map((ph, idx) => {
                            const ps = report.phases[ph];
                            if (ps.startPly === null || ps.endPly === null) return null;
                            const x1 = (Math.max(0, ps.startPly - 1) / Math.max(1, evalsSeries.length - 1)) * chartW;
                            const x2 = (ps.endPly / Math.max(1, evalsSeries.length - 1)) * chartW;
                            return (
                              <rect
                                key={ph}
                                x={x1}
                                y={0}
                                width={Math.max(0, x2 - x1)}
                                height={chartH}
                                fill={idx === 1 ? '#ffffff' : 'transparent'}
                                fillOpacity={idx === 1 ? '0.04' : '0'}
                              />
                            );
                          })}
                        {[-300, -100, 100, 300].map((cp) => (
                          <line
                            key={cp}
                            x1={0}
                            y1={mapChartY(cp)}
                            x2={chartW}
                            y2={mapChartY(cp)}
                            stroke="#ffffff"
                            strokeOpacity="0.08"
                            strokeWidth="1"
                          />
                        ))}
                        <path d={chartAreaPath} fill="#f4f3ef" fillOpacity="0.9" />
                        <line
                          x1={0}
                          y1={chartMidY}
                          x2={chartW}
                          y2={chartMidY}
                          stroke="#10b981"
                          strokeOpacity="0.7"
                          strokeWidth="1.2"
                          strokeDasharray="4 3"
                        />
                        <path d={chartLinePath} fill="none" stroke="#10b981" strokeWidth="2.2" />
                        {report?.moves.map((m) => {
                          if (m.classification !== 'brillante' && m.classification !== 'grave' && m.classification !== 'error') {
                            return null;
                          }
                          const pt = chartPoints[m.ply];
                          if (!pt) return null;
                          return (
                            <circle
                              key={`dot-${m.ply}`}
                              cx={pt.x}
                              cy={pt.y}
                              r={m.classification === 'grave' || m.classification === 'brillante' ? 4.2 : 3}
                              fill={CLASSIFICATION_META[m.classification].badgeBg}
                              stroke="#111317"
                              strokeWidth="1.2"
                            />
                          );
                        })}
                        {hoverPly !== null && chartPoints[hoverPly] && (
                          <line
                            x1={chartPoints[hoverPly].x}
                            y1={0}
                            x2={chartPoints[hoverPly].x}
                            y2={chartH}
                            stroke="#ffffff"
                            strokeOpacity="0.35"
                            strokeWidth="1"
                          />
                        )}
                        {chartPoints[Math.min(chartPoints.length - 1, Math.max(0, viewPly))] && (
                          <>
                            <line
                              x1={chartPoints[Math.min(chartPoints.length - 1, Math.max(0, viewPly))].x}
                              y1={0}
                              x2={chartPoints[Math.min(chartPoints.length - 1, Math.max(0, viewPly))].x}
                              y2={chartH}
                              stroke="#eab308"
                              strokeWidth="1.8"
                            />
                            <circle
                              cx={chartPoints[Math.min(chartPoints.length - 1, Math.max(0, viewPly))].x}
                              cy={chartPoints[Math.min(chartPoints.length - 1, Math.max(0, viewPly))].y}
                              r="4.5"
                              fill="#eab308"
                              stroke="#111317"
                              strokeWidth="1.5"
                            />
                          </>
                        )}
                      </svg>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-neutral-500 border border-dashed border-black/15 dark:border-white/15 rounded-lg">
                      Inicia la revisión para generar la curva de ventaja.
                    </div>
                  )}
                </div>
              )}

              {dockTab === 'moves' && (
                <div className="h-full flex flex-col gap-2">
                  {report && (
                    <div className="shrink-0 flex flex-wrap items-center gap-1 text-[10px]">
                      {(
                        [
                          { id: 'all', label: 'Todas' },
                          { id: 'issues', label: `Errores (${hasIssuesCount})` },
                          { id: 'great', label: 'Mejores' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setMoveFilter(f.id)}
                          className={`px-2 py-0.5 rounded border transition-colors ${
                            moveFilter === f.id
                              ? 'border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 font-medium'
                              : 'border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                      {moveFilter !== 'all' && moveFilter !== 'issues' && moveFilter !== 'great' && (
                        <button
                          onClick={() => setMoveFilter('all')}
                          className="px-2 py-0.5 rounded border border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-1"
                        >
                          {CLASSIFICATION_META[moveFilter].label} <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-2 gap-1 lg:gap-1.5 text-[11px] lg:text-xs font-mono tabular-nums content-start">
                    {filteredMoveRows.length === 0 ? (
                      <p className="col-span-full text-xs text-neutral-500 py-4 text-center">
                        Sin jugadas para este filtro.
                      </p>
                    ) : (
                      filteredMoveRows.map((row) => {
                        const wDet = report?.moves[row.wIdx];
                        const bDet = report?.moves[row.bIdx];
                        return (
                          <div key={row.moveNumber} className="flex items-center gap-0.5 bg-black/[0.02] dark:bg-white/[0.03] rounded px-1 py-0.5">
                            <span className="text-neutral-400 text-[10px] mr-0.5">{row.moveNumber}.</span>
                            {row.w && (
                              <button
                                ref={viewPly === row.wIdx + 1 ? activeMoveRef : undefined}
                                onClick={() => {
                                  setAutoPlay(false);
                                  onChangePly(row.wIdx + 1);
                                  setDockTab('coach');
                                }}
                                className={`flex-1 text-left px-1 rounded truncate ${
                                  viewPly === row.wIdx + 1
                                    ? 'bg-emerald-600/20 text-emerald-900 dark:text-emerald-200 font-semibold'
                                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                {row.w.san}
                                {wDet && wDet.classification !== 'buena' && (
                                  <span
                                    className={`inline-flex items-center align-middle ml-0.5 ${CLASSIFICATION_META[wDet.classification].colorClass}`}
                                    title={CLASSIFICATION_META[wDet.classification].label}
                                  >
                                    <ClassificationIconSvg classification={wDet.classification} className="w-3 h-3" />
                                  </span>
                                )}
                                {apiCommentsByPly[row.wIdx + 1] && (
                                  <span
                                    className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 ml-1 align-middle"
                                    title="Comentario de IA"
                                  />
                                )}
                              </button>
                            )}
                            {row.b && (
                              <button
                                ref={viewPly === row.bIdx + 1 ? activeMoveRef : undefined}
                                onClick={() => {
                                  setAutoPlay(false);
                                  onChangePly(row.bIdx + 1);
                                  setDockTab('coach');
                                }}
                                className={`flex-1 text-left px-1 rounded truncate ${
                                  viewPly === row.bIdx + 1
                                    ? 'bg-emerald-600/20 text-emerald-900 dark:text-emerald-200 font-semibold'
                                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                {row.b.san}
                                {bDet && bDet.classification !== 'buena' && (
                                  <span
                                    className={`inline-flex items-center align-middle ml-0.5 ${CLASSIFICATION_META[bDet.classification].colorClass}`}
                                    title={CLASSIFICATION_META[bDet.classification].label}
                                  >
                                    <ClassificationIconSvg classification={bDet.classification} className="w-3 h-3" />
                                  </span>
                                )}
                                {apiCommentsByPly[row.bIdx + 1] && (
                                  <span
                                    className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 ml-1 align-middle"
                                    title="Comentario de IA"
                                  />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {dockTab === 'moments' && (
                <div className="divide-y divide-black/8 dark:divide-white/8">
                  {!report ? (
                    <p className="text-xs text-neutral-500 py-6 text-center">
                      Inicia la revisión para detectar los puntos clave.
                    </p>
                  ) : report.keyMoments.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-6 text-center">
                      Partida muy estable: sin giros bruscos ni errores graves.
                    </p>
                  ) : (
                    report.keyMoments.map((km) => {
                      const meta = CLASSIFICATION_META[km.classification];
                      return (
                        <button
                          key={km.ply}
                          onClick={() => {
                            setAutoPlay(false);
                            onChangePly(km.ply);
                            setDockTab('coach');
                          }}
                          className={`w-full text-left py-1.5 px-2 rounded hover:bg-black/4 dark:hover:bg-white/4 flex items-center justify-between gap-3 text-xs ${
                            viewPly === km.ply ? 'bg-emerald-600/10' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold tabular-nums inline-flex items-center gap-1">
                              <span>
                                {km.moveNumber}
                                {km.turn === 'w' ? '.' : '...'} {km.san}
                              </span>
                              <span className={meta.colorClass} title={meta.label}>
                                <ClassificationIconSvg classification={km.classification} className="w-3.5 h-3.5" />
                              </span>
                            </span>
                            <span className="text-neutral-500 ml-2">{km.label}</span>
                          </div>
                          <span className="font-mono text-[11px] tabular-nums text-neutral-500 shrink-0">
                            {formatEval(km.evalBefore, null)} → {formatEval(km.evalAfter, null)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {dockTab === 'summary' && (
                <>
                  {!report ? (
                    <p className="text-xs text-neutral-500 py-6 text-center">
                      Ejecuta la revisión para ver precisión, fases y distribución de jugadas.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-12 lg:grid-cols-1 gap-4 items-start">
                      <div className="md:col-span-7 lg:col-span-1 space-y-1 lg:space-y-1.5">
                        {CLASSIFICATION_ORDER.map((c) => {
                          const meta = CLASSIFICATION_META[c];
                          const wc = report.counts.w[c];
                          const bc = report.counts.b[c];
                          return (
                            <button
                              key={c}
                              onClick={() => {
                                setMoveFilter(c);
                                setDockTab('moves');
                              }}
                              className="w-full grid grid-cols-12 items-center gap-1.5 text-[11px] hover:bg-black/3 dark:hover:bg-white/4 px-1 py-0.5 rounded"
                            >
                              <span className="col-span-4 text-left flex items-center gap-1.5 min-w-0">
                                <span className={`w-4 h-4 shrink-0 inline-flex items-center justify-center ${meta.colorClass}`}>
                                  <ClassificationIconSvg classification={c} className="w-3.5 h-3.5" />
                                </span>
                                <span className="truncate">{meta.label}</span>
                              </span>
                              <div className="col-span-4 flex items-center justify-end gap-1.5">
                                <span className="font-mono tabular-nums w-4 text-right">{wc}</span>
                                <div className="flex-1 h-1.5 rounded-full bg-black/6 dark:bg-white/8 overflow-hidden flex justify-end">
                                  <div
                                    className="h-full w-full origin-right"
                                    style={{ backgroundColor: meta.barColor, transform: `scaleX(${wc / maxCountForBar})` }}
                                  />
                                </div>
                              </div>
                              <div className="col-span-4 flex items-center gap-1.5">
                                <div className="flex-1 h-1.5 rounded-full bg-black/6 dark:bg-white/8 overflow-hidden">
                                  <div
                                    className="h-full w-full origin-left"
                                    style={{ backgroundColor: meta.barColor, transform: `scaleX(${bc / maxCountForBar})` }}
                                  />
                                </div>
                                <span className="font-mono tabular-nums w-4 text-left">{bc}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="md:col-span-5 lg:col-span-1 space-y-2 text-[11px] lg:text-xs lg:pt-3 lg:border-t lg:border-black/8 lg:dark:border-white/8">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="p-2 rounded bg-black/3 dark:bg-white/4">
                            <div className="text-[10px] text-neutral-500">Blancas · ACPL {report.whiteAcpl}</div>
                            <div className="font-mono text-sm font-semibold tabular-nums">
                              {report.whiteAccuracy.toFixed(1)}% ·{' '}
                              {aiRating
                                ? `~${aiRating.whiteElo} IA`
                                : aiRatingLoading
                                  ? 'IA…'
                                  : '—'}
                            </div>
                          </div>
                          <div className="p-2 rounded bg-black/3 dark:bg-white/4">
                            <div className="text-[10px] text-neutral-500">Negras · ACPL {report.blackAcpl}</div>
                            <div className="font-mono text-sm font-semibold tabular-nums">
                              {report.blackAccuracy.toFixed(1)}% ·{' '}
                              {aiRating
                                ? `~${aiRating.blackElo} IA`
                                : aiRatingLoading
                                  ? 'IA…'
                                  : '—'}
                            </div>
                          </div>
                        </div>
                        {ainfSummary && (
                          <div className="rounded-md border border-emerald-600/25 bg-emerald-500/8 p-2 space-y-1 text-[10px]">
                            <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                              Informe .ainf (Gemini API)
                            </div>
                            <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed">
                              {ainfSummary.overallSummary}
                            </p>
                            {ainfSummary.strengths.length > 0 && (
                              <div className="text-emerald-700 dark:text-emerald-400">
                                <strong>Puntos fuertes:</strong> {ainfSummary.strengths.join(' · ')}
                              </div>
                            )}
                            {ainfSummary.weaknesses.length > 0 && (
                              <div className="text-amber-700 dark:text-amber-400">
                                <strong>A mejorar:</strong> {ainfSummary.weaknesses.join(' · ')}
                              </div>
                            )}
                          </div>
                        )}
                        {!ainfSummary && aiRating?.summary && (
                          <div className="text-[10px] text-emerald-800 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-600/20 rounded-md px-2 py-1">
                            {aiRating.summary}
                          </div>
                        )}
                        {!aiRating && aiRatingError && (
                          <button
                            type="button"
                            onClick={() => void handleRequestAiRating(true)}
                            className="w-full text-left text-[10px] text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-md px-2 py-1 hover:bg-rose-500/15"
                          >
                            Reintentar Elo IA: {aiRatingError}
                          </button>
                        )}
                        <div className="divide-y divide-black/8 dark:divide-white/8">
                          {(['apertura', 'mediojuego', 'final'] as GamePhase[]).map((ph) => {
                            const ps = report.phases[ph];
                            return (
                              <div key={ph} className="py-1 flex items-center justify-between font-mono tabular-nums">
                                <span className="font-sans text-neutral-600 dark:text-neutral-400">
                                  {PHASE_LABELS[ph]}
                                </span>
                                <span>
                                  {ps.w !== null ? `${ps.w.toFixed(0)}%` : '—'} / {ps.b !== null ? `${ps.b.toFixed(0)}%` : '—'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* PGN Import Modal Overlay (does not shift layout or trigger page scroll) */}
      {showImport && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Importar partida (PGN, .ainf o .txt)</h2>
              <button
                onClick={() => {
                  setShowImport(false);
                  setImportError(null);
                }}
                className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Cargar archivo .ainf / .txt / .pgn</span>
              <input
                type="file"
                accept=".ainf,.txt,.pgn,text/plain"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const txt = await file.text();
                  setPgnInput(txt);
                  setImportError(null);
                }}
              />
            </label>
            <textarea
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              rows={5}
              placeholder="Pega aquí un texto PGN o el contenido completo de un archivo .ainf…"
              className="w-full rounded-lg border border-black/12 dark:border-white/12 bg-[#f9f8f6] dark:bg-[#121417] p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
            {importError && <p className="text-xs text-red-600 dark:text-red-400">{importError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setShowImport(false)}
                className="min-h-[36px] px-3 rounded-lg text-xs text-neutral-600 dark:text-neutral-400 hover:bg-black/5 dark:hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                onClick={handleImportPgn}
                className="min-h-[36px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
              >
                Cargar y revisar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
