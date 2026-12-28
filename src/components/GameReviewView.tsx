import {
  AlertTriangle,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Download,
  FlipVertical2,
  Microscope,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  formatEval,
} from '../chess/analysis.ts';
import {
  cloneGameState,
  exportAnnotatedPgn,
  importPgn,
  makeMove,
  parseFen,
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
import { ChessBoard } from './ChessBoard.tsx';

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
  savedGames: SavedGameRef[];
  onLoadGame: (initial: GameState, final: GameState, autoReview?: boolean) => void;
  onOpenAnalysis: (state: GameState) => void;
  onGoPlay: () => void;
  onToast: (msg: string) => void;
}

type RightTab = 'moves' | 'moments' | 'summary';
type MoveFilter = 'all' | 'issues' | 'great' | MoveClassification;

const PHASE_LABELS: Record<GamePhase, string> = {
  apertura: 'Apertura',
  mediojuego: 'Mediojuego',
  final: 'Final',
};

const DEPTH_OPTIONS: { id: ReviewDepth; label: string; hint: string }[] = [
  { id: 'fast', label: 'Rápido', hint: 'Ideal en móvil' },
  { id: 'standard', label: 'Estándar', hint: 'Equilibrio precisión/velocidad' },
  { id: 'deep', label: 'Profundo', hint: 'Mayor cálculo táctico' },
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
  savedGames,
  onLoadGame,
  onOpenAnalysis,
  onGoPlay,
  onToast,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('moves');
  const [moveFilter, setMoveFilter] = useState<MoveFilter>('all');
  const [previewBest, setPreviewBest] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [pgnInput, setPgnInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [hoverPly, setHoverPly] = useState<number | null>(null);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const scrubbingRef = useRef(false);

  const totalMoves = liveState.history.length;

  // Reset best-move preview whenever ply changes
  useEffect(() => {
    setPreviewBest(false);
  }, [viewPly]);

  // Auto-playback timer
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

  // Keep active move visible in list
  useEffect(() => {
    activeMoveRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [viewPly, rightTab]);

  // Selected review move detail (viewPly is 1-based for played moves, 0 = start position)
  const activeDetail: ReviewMoveDetail | null = useMemo(() => {
    if (!report || viewPly <= 0) return null;
    return report.moves[viewPly - 1] ?? null;
  }, [report, viewPly]);

  // Compute displayed board state (either played position or preview of engine's best alternative)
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

  // Compute arrows for played move and engine best move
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
      activeDetail.classification !== 'unica'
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

  // Corner badge on target square
  const moveBadge = useMemo(() => {
    if (!activeDetail) return null;
    if (previewBest && activeDetail.bestMove) {
      return {
        coord: activeDetail.bestMove.to,
        symbol: '★',
        bg: '#047857',
        title: `Mejor jugada: ${activeDetail.bestMoveSan ?? ''}`,
      };
    }
    const meta = CLASSIFICATION_META[activeDetail.classification];
    return {
      coord: activeDetail.move.to,
      symbol: meta.symbol,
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

  // Jump to previous / next error or grave mistake
  const jumpToIssue = (dir: -1 | 1) => {
    if (!report || report.moves.length === 0) return;
    const isIssue = (m: ReviewMoveDetail) =>
      m.classification === 'grave' || m.classification === 'error' || m.classification === 'imprecision';
    if (dir === 1) {
      const next = report.moves.find((m) => m.ply > viewPly && isIssue(m));
      if (next) onChangePly(next.ply);
      else onToast('No hay más errores o imprecisiones después de esta jugada.');
    } else {
      for (let i = report.moves.length - 1; i >= 0; i--) {
        const m = report.moves[i];
        if (m.ply < viewPly && isIssue(m)) {
          onChangePly(m.ply);
          return;
        }
      }
      onToast('No hay errores o imprecisiones antes de esta jugada.');
    }
  };

  const handleImportPgn = () => {
    setImportError(null);
    const trimmed = pgnInput.trim();
    if (!trimmed) {
      setImportError('Pega un texto PGN con jugadas válidas.');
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
    if (parsed.error) {
      onToast(parsed.error);
    } else {
      onToast(`PGN cargado (${parsed.finalState.history.length} jugadas). Iniciando revisión…`);
    }
  };

  const handleExportAnnotated = () => {
    if (!report) {
      onToast('Ejecuta primero la revisión para exportar el PGN anotado.');
      return;
    }
    const pgn = exportAnnotatedPgn(
      liveState,
      report.moves.map((m) => ({
        evalText: formatEval(m.evalAfter, m.mateAfter),
        symbol: CLASSIFICATION_META[m.classification].symbol,
        comment: `${CLASSIFICATION_META[m.classification].label}. ${m.explanation}`,
      })),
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

  // Chart geometry helpers
  const chartW = 720;
  const chartH = 148;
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

  return (
    <div className="space-y-6">
      {/* Header Control Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-black/10 dark:border-white/10">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
            Revisión de partida
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-600 dark:text-neutral-400">
            <span className="font-mono tabular-nums">{liveState.cols}×{liveState.rows}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{totalMoves} jugadas</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{gameResult}</span>
            {report?.openingName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium">
                  {report.openingEco ? `${report.openingEco} · ` : ''}
                  {report.openingName}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Review Depth Selector */}
          <div className="flex items-center gap-0.5 p-1 rounded-lg bg-black/5 dark:bg-white/5" role="group" aria-label="Profundidad de revisión">
            {DEPTH_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                onClick={() => onChangeDepth(opt.id)}
                title={opt.hint}
                disabled={reviewing}
                className={`min-h-[34px] px-2.5 sm:px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                  reviewDepth === opt.id
                    ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowImport((v) => !v)}
            className="min-h-[40px] px-3 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" /> Importar PGN
          </button>

          {report && (
            <button
              onClick={handleExportAnnotated}
              className="min-h-[40px] px-3 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> PGN anotado
            </button>
          )}

          {reviewing ? (
            <button
              onClick={onCancelReview}
              className="min-h-[40px] px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Pause className="w-3.5 h-3.5" />
              Detener ({reviewProgress?.done ?? 0}/{reviewProgress?.total ?? totalMoves})
            </button>
          ) : (
            <button
              onClick={() => onStartReview(reviewDepth)}
              disabled={totalMoves === 0}
              className="min-h-[40px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {report ? 'Reanalizar' : 'Iniciar revisión'}
            </button>
          )}
        </div>
      </div>

      {/* Live Progress Bar during chunked analysis */}
      {reviewing && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
            <span>Analizando jugada por jugada…</span>
            <span className="font-mono tabular-nums">
              {reviewProgress?.done ?? 0} / {reviewProgress?.total ?? totalMoves} ({Math.round(progressPct * 100)}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full w-full bg-emerald-600 origin-left transition-transform duration-150"
              style={{ transform: `scaleX(${progressPct})` }}
            />
          </div>
        </div>
      )}

      {/* Expandable PGN Importer */}
      {showImport && (
        <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Importar partida en formato PGN</h2>
            <button
              onClick={() => {
                setShowImport(false);
                setImportError(null);
              }}
              className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              aria-label="Cerrar importador PGN"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            rows={4}
            placeholder="Pega aquí las jugadas PGN (por ejemplo: 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...)"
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
      )}

      {/* Empty State when current game has no moves */}
      {totalMoves === 0 ? (
        <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-8 sm:p-12 text-center space-y-5">
          <div className="max-w-md mx-auto space-y-2">
            <h2 className="font-display text-xl font-semibold">Todavía no hay una partida para revisar</h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Juega algunas jugadas, importa un PGN o abre una partida guardada para obtener el informe detallado con precisión, momentos clave y comentarios jugada a jugada.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              onClick={onGoPlay}
              className="min-h-[42px] px-5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium whitespace-nowrap"
            >
              Ir a jugar
            </button>
            <button
              onClick={() => setShowImport(true)}
              className="min-h-[42px] px-5 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-sm font-medium whitespace-nowrap"
            >
              Importar PGN
            </button>
          </div>
          {savedGames.length > 0 && (
            <div className="max-w-lg mx-auto pt-4 border-t border-black/8 dark:border-white/8 text-left space-y-2">
              <h3 className="text-xs font-semibold text-neutral-500">Partidas guardadas</h3>
              <div className="divide-y divide-black/8 dark:divide-white/8">
                {savedGames.slice(0, 6).map((g) => (
                  <div key={g.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {g.title} · <span className="font-mono">{g.result}</span>
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {g.date} · {g.movesCount} jugadas
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        const parsed = importPgn(g.pgn);
                        if (parsed.finalState.history.length > 0) {
                          onLoadGame(parsed.initialState, parsed.finalState, true);
                        } else {
                          try {
                            const st = parseFen(g.initialFen, g.rows, g.cols);
                            onOpenAnalysis(st);
                          } catch {
                            onToast('No se pudo cargar esa partida.');
                          }
                        }
                      }}
                      className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline whitespace-nowrap shrink-0"
                    >
                      Revisar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Main 2-Column Interactive Review Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
            {/* Board + Playback + Full Advantage Chart */}
            <div className="lg:col-span-7 flex flex-col gap-3">
              <div className="max-w-[620px] w-full mx-auto">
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
              </div>

              {/* Playback & Error Navigation Controls */}
              <div className="max-w-[620px] w-full mx-auto flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setAutoPlay(false);
                      onChangePly(0);
                    }}
                    disabled={viewPly === 0}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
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
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Jugada anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (!autoPlay && viewPly >= totalMoves) onChangePly(0);
                      setAutoPlay((p) => !p);
                    }}
                    className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      autoPlay
                        ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{autoPlay ? 'Pausar' : 'Reproducir'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setAutoPlay(false);
                      onChangePly(Math.min(totalMoves, viewPly + 1));
                    }}
                    disabled={viewPly >= totalMoves}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Jugada siguiente"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      setAutoPlay(false);
                      onChangePly(totalMoves);
                    }}
                    disabled={viewPly >= totalMoves}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 flex items-center justify-center"
                    aria-label="Final"
                  >
                    <ChevronLast className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {report && hasIssuesCount > 0 && (
                    <>
                      <button
                        onClick={() => jumpToIssue(-1)}
                        className="min-h-[40px] px-2.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                        title="Ir al error o imprecisión anterior"
                      >
                        <SkipBack className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Error</span>
                      </button>
                      <button
                        onClick={() => jumpToIssue(1)}
                        className="min-h-[40px] px-2.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                        title="Ir al siguiente error o imprecisión"
                      >
                        <span className="hidden sm:inline">Siguiente</span>
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setFlipped((f) => !f)}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center"
                    title="Girar tablero"
                    aria-label="Girar tablero"
                  >
                    <FlipVertical2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Full Interactive Advantage Graph with Phases & Turning Points */}
              <div className="max-w-[620px] w-full mx-auto bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">Curva de ventaja</span>
                  <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-400 truncate">
                    {hoverDetail
                      ? `${hoverDetail.moveNumber}${hoverDetail.turn === 'w' ? '.' : '...'} ${hoverDetail.san} · ${formatEval(hoverDetail.evalAfter, hoverDetail.mateAfter)} · ${CLASSIFICATION_META[hoverDetail.classification].label}`
                      : activeDetail
                        ? `${activeDetail.moveNumber}${activeDetail.turn === 'w' ? '.' : '...'} ${activeDetail.san} · ${formatEval(activeDetail.evalAfter, activeDetail.mateAfter)}`
                        : evalsSeries.length >= 2
                          ? `Inicio · ${formatEval(evalsSeries[0], null)}`
                          : 'Sin revisión aún'}
                  </span>
                </div>

                {chartPoints.length >= 2 ? (
                  <div className="space-y-1.5">
                    <div className="relative rounded-lg overflow-hidden border border-black/10 dark:border-white/10 bg-[#1a1c20] select-none touch-none">
                      <svg
                        ref={chartSvgRef}
                        viewBox={`0 0 ${chartW} ${chartH}`}
                        className="w-full h-36 sm:h-40 block cursor-crosshair"
                        preserveAspectRatio="none"
                        onPointerDown={(e) => {
                          scrubbingRef.current = true;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          handleChartPointer(e.clientX, true);
                        }}
                        onPointerMove={(e) => {
                          handleChartPointer(e.clientX, scrubbingRef.current);
                        }}
                        onPointerUp={() => {
                          scrubbingRef.current = false;
                        }}
                        onPointerLeave={() => {
                          scrubbingRef.current = false;
                          setHoverPly(null);
                        }}
                      >
                        {/* Phase divider shading */}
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

                        {/* Reference grid lines (+3, +1, 0, -1, -3) */}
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

                        {/* White advantage area */}
                        <path d={chartAreaPath} fill="#f4f3ef" fillOpacity="0.9" />

                        {/* Zero equality line */}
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

                        {/* Main curve */}
                        <path d={chartLinePath} fill="none" stroke="#10b981" strokeWidth="2.2" />

                        {/* Key moment dots */}
                        {report?.moves.map((m) => {
                          if (
                            m.classification !== 'brillante' &&
                            m.classification !== 'grave' &&
                            m.classification !== 'error'
                          ) {
                            return null;
                          }
                          const pt = chartPoints[m.ply];
                          if (!pt) return null;
                          return (
                            <circle
                              key={`dot-${m.ply}`}
                              cx={pt.x}
                              cy={pt.y}
                              r={m.classification === 'grave' || m.classification === 'brillante' ? 4.4 : 3.2}
                              fill={CLASSIFICATION_META[m.classification].badgeBg}
                              stroke="#111317"
                              strokeWidth="1.2"
                            />
                          );
                        })}

                        {/* Hover line */}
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

                        {/* Active ply marker */}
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
                              r="4.8"
                              fill="#eab308"
                              stroke="#111317"
                              strokeWidth="1.5"
                            />
                          </>
                        )}
                      </svg>
                    </div>

                    {/* Phase legend below graph */}
                    {report && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {(['apertura', 'mediojuego', 'final'] as GamePhase[]).map((ph) => {
                            const ps = report.phases[ph];
                            if (ps.startPly === null || ps.endPly === null) return null;
                            return (
                              <span key={ph} className="tabular-nums">
                                {PHASE_LABELS[ph]}: jug. {Math.ceil(ps.startPly / 2)}–{Math.ceil(ps.endPly / 2)}
                              </span>
                            );
                          })}
                        </div>
                        <span className="text-[11px]">Haz clic o arrastra para navegar</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="h-32 rounded-lg border border-dashed border-black/15 dark:border-white/15 flex flex-col items-center justify-center gap-2 text-xs text-neutral-500 px-4 text-center">
                    <span>Pulsa «Iniciar revisión» para trazar la curva completa y detectar los momentos decisivos.</span>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Live Move Coach + Moves / Moments / Summary */}
            <aside className="lg:col-span-5 space-y-4">
              {/* Live Move Coach Card */}
              <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 sm:p-5 space-y-3.5">
                {activeDetail ? (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-lg font-semibold tabular-nums">
                            {activeDetail.moveNumber}
                            {activeDetail.turn === 'w' ? '.' : '...'} {activeDetail.san}
                          </span>
                          <span
                            className={`text-xs font-semibold ${CLASSIFICATION_META[activeDetail.classification].colorClass}`}
                          >
                            {CLASSIFICATION_META[activeDetail.classification].symbol}{' '}
                            {CLASSIFICATION_META[activeDetail.classification].label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                          <span>{PHASE_LABELS[activeDetail.phase]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Precisión {activeDetail.accuracy.toFixed(0)}%
                          </span>
                          {activeDetail.cpLoss > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                -{(activeDetail.cpLoss / 100).toFixed(2)} peones
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold tabular-nums">
                          {formatEval(activeDetail.evalAfter, activeDetail.mateAfter)}
                        </div>
                        <div className="font-mono text-[11px] text-neutral-500 tabular-nums">
                          antes {formatEval(activeDetail.evalBefore, activeDetail.mateBefore)}
                        </div>
                      </div>
                    </div>

                    <p className="text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                      {activeDetail.explanation}
                    </p>

                    {activeDetail.tip && (
                      <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 pt-2 border-t border-black/8 dark:border-white/8">
                        <strong className="text-neutral-800 dark:text-neutral-200">Sugerencia: </strong>
                        {activeDetail.tip}
                      </p>
                    )}

                    {/* Best move comparison & continuations */}
                    <div className="space-y-2 pt-2 border-t border-black/8 dark:border-white/8">
                      {activeDetail.bestMoveSan && activeDetail.bestMoveSan !== activeDetail.san && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-neutral-600 dark:text-neutral-400">
                            Mejor alternativa:{' '}
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                              {activeDetail.bestMoveSan}
                            </strong>{' '}
                            <span className="font-mono tabular-nums text-neutral-500">
                              ({formatEval(activeDetail.bestEvalCp, activeDetail.bestMate)})
                            </span>
                          </span>
                          <button
                            onClick={() => setPreviewBest((v) => !v)}
                            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                              previewBest
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'border-emerald-700/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-700/10'
                            }`}
                          >
                            {previewBest ? 'Ver jugada real' : 'Ver mejor jugada'}
                          </button>
                        </div>
                      )}

                      {activeDetail.bestPvSan.length > 0 && (
                        <div className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400 leading-snug bg-black/3 dark:bg-white/4 rounded-lg px-2.5 py-2">
                          <span className="text-neutral-500 mr-1.5 font-sans font-medium">Línea ideal:</span>
                          {activeDetail.bestPvSan.slice(0, 6).join(' ')}
                        </div>
                      )}

                      {activeDetail.playedPvSan.length > 0 &&
                        activeDetail.bestMoveSan !== activeDetail.san && (
                          <div className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400 leading-snug bg-black/3 dark:bg-white/4 rounded-lg px-2.5 py-2">
                            <span className="text-neutral-500 mr-1.5 font-sans font-medium">Tras {activeDetail.san}:</span>
                            {activeDetail.playedPvSan.slice(0, 5).join(' ')}
                          </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        onClick={handleOpenInAnalysis}
                        className="min-h-[36px] px-3 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Microscope className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        Explorar en análisis
                      </button>
                      <button
                        onClick={() => setPreviewBest(false)}
                        disabled={!previewBest}
                        className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white disabled:opacity-0 flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Restablecer vista
                      </button>
                    </div>
                  </>
                ) : report ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold">Resumen de precisión</h2>
                      <span className="text-[11px] text-neutral-500">
                        Prof. {reviewDepth === 'deep' ? '3' : reviewDepth === 'standard' ? '2' : '1'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="p-3 rounded-lg bg-black/3 dark:bg-white/4">
                        <div className="text-[11px] text-neutral-500">Blancas</div>
                        <div className="font-mono text-2xl font-semibold tabular-nums">
                          {report.whiteAccuracy.toFixed(1)}%
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-neutral-500">
                          ACPL {report.whiteAcpl} · ~{report.whiteEloEstimate} Elo
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-black/3 dark:bg-white/4">
                        <div className="text-[11px] text-neutral-500">Negras</div>
                        <div className="font-mono text-2xl font-semibold tabular-nums">
                          {report.blackAccuracy.toFixed(1)}%
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-neutral-500">
                          ACPL {report.blackAcpl} · ~{report.blackEloEstimate} Elo
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      Selecciona cualquier jugada en la lista o avanza con las flechas para ver la evaluación, las líneas recomendadas y el comentario detallado.
                    </p>
                    {report.keyMoments.length > 0 && (
                      <button
                        onClick={() => onChangePly(report.keyMoments[0].ply)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Ir al primer momento clave ({report.keyMoments[0].moveNumber}
                        {report.keyMoments[0].turn === 'w' ? '.' : '...'} {report.keyMoments[0].san})
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h2 className="font-display text-lg font-semibold">Análisis detallado por jugada</h2>
                    <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Al iniciar la revisión, el motor evaluará cada movimiento para calcular la precisión global, el rendimiento aproximado, las fases de la partida y qué alternativas habrían sido más fuertes.
                    </p>
                    <button
                      onClick={() => onStartReview(reviewDepth)}
                      disabled={reviewing}
                      className="min-h-[40px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {reviewing ? 'Revisando…' : 'Iniciar revisión completa'}
                    </button>
                  </div>
                )}
              </div>

              {/* Right Sub-Tabs: Jugadas / Momentos clave / Resumen */}
              <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5">
                  {(
                    [
                      { id: 'moves', label: 'Jugadas' },
                      { id: 'moments', label: `Claves${report ? ` (${report.keyMoments.length})` : ''}` },
                      { id: 'summary', label: 'Resumen' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setRightTab(t.id)}
                      className={`flex-1 min-h-[34px] px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        rightTab === t.id
                          ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {rightTab === 'moves' && (
                  <div className="space-y-2.5">
                    {report && (
                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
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
                            className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap ${
                              moveFilter === f.id
                                ? 'border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 font-medium'
                                : 'border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400 hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                        {moveFilter !== 'all' && moveFilter !== 'issues' && moveFilter !== 'great' && (
                          <button
                            onClick={() => setMoveFilter('all')}
                            className="px-2 py-1 rounded-md border border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-1"
                          >
                            {CLASSIFICATION_META[moveFilter].label}
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="max-h-72 overflow-y-auto border border-black/8 dark:border-white/8 rounded-lg p-1.5">
                      {filteredMoveRows.length === 0 ? (
                        <p className="text-xs text-neutral-500 py-6 text-center">
                          No hay jugadas que coincidan con este filtro.
                        </p>
                      ) : (
                        <div className="space-y-0.5 text-xs font-mono tabular-nums">
                          {filteredMoveRows.map((row) => {
                            const wDet = report?.moves[row.wIdx];
                            const bDet = report?.moves[row.bIdx];
                            return (
                              <div key={row.moveNumber} className="grid grid-cols-12 items-center gap-1">
                                <span className="col-span-2 text-neutral-400 pl-1.5">
                                  {row.moveNumber}.
                                </span>
                                {row.w ? (
                                  <button
                                    ref={viewPly === row.wIdx + 1 ? activeMoveRef : undefined}
                                    onClick={() => {
                                      setAutoPlay(false);
                                      onChangePly(row.wIdx + 1);
                                    }}
                                    className={`col-span-5 text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-1 transition-colors ${
                                      viewPly === row.wIdx + 1
                                        ? 'bg-emerald-600/18 text-emerald-900 dark:text-emerald-200 font-semibold'
                                        : 'hover:bg-black/5 dark:hover:bg-white/5'
                                    }`}
                                  >
                                    <span className="truncate">{row.w.san}</span>
                                    {wDet && (
                                      <span
                                        className={`text-[10px] shrink-0 ${CLASSIFICATION_META[wDet.classification].colorClass}`}
                                        title={CLASSIFICATION_META[wDet.classification].label}
                                      >
                                        {CLASSIFICATION_META[wDet.classification].symbol !== '·'
                                          ? CLASSIFICATION_META[wDet.classification].symbol
                                          : ''}
                                      </span>
                                    )}
                                  </button>
                                ) : (
                                  <span className="col-span-5" />
                                )}

                                {row.b ? (
                                  <button
                                    ref={viewPly === row.bIdx + 1 ? activeMoveRef : undefined}
                                    onClick={() => {
                                      setAutoPlay(false);
                                      onChangePly(row.bIdx + 1);
                                    }}
                                    className={`col-span-5 text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-1 transition-colors ${
                                      viewPly === row.bIdx + 1
                                        ? 'bg-emerald-600/18 text-emerald-900 dark:text-emerald-200 font-semibold'
                                        : 'hover:bg-black/5 dark:hover:bg-white/5'
                                    }`}
                                  >
                                    <span className="truncate">{row.b.san}</span>
                                    {bDet && (
                                      <span
                                        className={`text-[10px] shrink-0 ${CLASSIFICATION_META[bDet.classification].colorClass}`}
                                        title={CLASSIFICATION_META[bDet.classification].label}
                                      >
                                        {CLASSIFICATION_META[bDet.classification].symbol !== '·'
                                          ? CLASSIFICATION_META[bDet.classification].symbol
                                          : ''}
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
                  </div>
                )}

                {rightTab === 'moments' && (
                  <div className="max-h-80 overflow-y-auto divide-y divide-black/8 dark:divide-white/8">
                    {!report ? (
                      <p className="text-xs text-neutral-500 py-6 text-center">
                        Inicia la revisión para detectar los puntos de inflexión.
                      </p>
                    ) : report.keyMoments.length === 0 ? (
                      <p className="text-xs text-neutral-500 py-6 text-center">
                        Partida muy estable: no se detectaron giros bruscos ni errores graves.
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
                            }}
                            className={`w-full text-left py-2.5 px-2 rounded-md transition-colors hover:bg-black/4 dark:hover:bg-white/4 ${
                              viewPly === km.ply ? 'bg-emerald-600/10' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono font-semibold tabular-nums">
                                {km.moveNumber}
                                {km.turn === 'w' ? '.' : '...'} {km.san}{' '}
                                <span className={meta.colorClass}>{meta.symbol}</span>
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-neutral-500">
                                {formatEval(km.evalBefore, null)} → {formatEval(km.evalAfter, null)}
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300 mt-0.5">
                              {km.label}
                            </div>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2 mt-0.5">
                              {km.summary}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {rightTab === 'summary' && (
                  <div className="space-y-3">
                    {!report ? (
                      <p className="text-xs text-neutral-500 py-6 text-center">
                        Ejecuta la revisión para ver las estadísticas comparativas.
                      </p>
                    ) : (
                      <div className="divide-y divide-black/8 dark:divide-white/8 text-xs">
                        <div className="grid grid-cols-12 pb-1.5 text-[11px] text-neutral-500">
                          <span className="col-span-6">Categoría</span>
                          <span className="col-span-3 text-right">Blancas</span>
                          <span className="col-span-3 text-right">Negras</span>
                        </div>
                        {CLASSIFICATION_ORDER.map((c) => {
                          const meta = CLASSIFICATION_META[c];
                          const wc = report.counts.w[c];
                          const bc = report.counts.b[c];
                          return (
                            <button
                              key={c}
                              onClick={() => {
                                setMoveFilter(c);
                                setRightTab('moves');
                              }}
                              className="w-full grid grid-cols-12 py-1.5 items-center hover:bg-black/4 dark:hover:bg-white/4 rounded text-left"
                            >
                              <span className="col-span-6 flex items-center gap-1.5">
                                <span className={`font-mono font-bold w-5 ${meta.colorClass}`}>
                                  {meta.symbol}
                                </span>
                                <span>{meta.label}</span>
                              </span>
                              <span className="col-span-3 text-right font-mono tabular-nums font-medium">
                                {wc}
                              </span>
                              <span className="col-span-3 text-right font-mono tabular-nums font-medium">
                                {bc}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* Below-the-Fold Full-Width Detailed Report */}
          {report && (
            <section className="space-y-6 pt-4 border-t border-black/10 dark:border-white/10">
              {/* 4-Column Performance Overview Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-neutral-500">Precisión Blancas</div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                    {report.whiteAccuracy.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
                    ~{report.whiteEloEstimate} Elo estimado
                  </div>
                </div>

                <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-neutral-500">Precisión Negras</div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                    {report.blackAccuracy.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
                    ~{report.blackEloEstimate} Elo estimado
                  </div>
                </div>

                <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-neutral-500">Pérdida media (ACPL)</div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                    {report.whiteAcpl} <span className="text-base text-neutral-400">/</span> {report.blackAcpl}
                  </div>
                  <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
                    Peor caída: -{(report.whiteMaxLoss / 100).toFixed(1)} / -{(report.blackMaxLoss / 100).toFixed(1)}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-neutral-500">Apertura y alcance</div>
                  <div className="text-base sm:text-lg font-semibold leading-snug line-clamp-1">
                    {report.openingName ?? `Tablero ${liveState.cols}×${liveState.rows}`}
                  </div>
                  <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
                    {report.openingEco ? `${report.openingEco} · ` : ''}
                    {report.moves.length} jugadas evaluadas
                  </div>
                </div>
              </div>

              {/* Matrix + Phase Breakdown 2-column split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Classification Distribution Matrix */}
                <div className="lg:col-span-7 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold">Distribución de jugadas</h2>
                    <span className="text-[11px] text-neutral-500">Pulsa una fila para filtrar</span>
                  </div>
                  <div className="space-y-2.5">
                    {CLASSIFICATION_ORDER.map((c) => {
                      const meta = CLASSIFICATION_META[c];
                      const wc = report.counts.w[c];
                      const bc = report.counts.b[c];
                      const wScale = wc / maxCountForBar;
                      const bScale = bc / maxCountForBar;
                      return (
                        <button
                          key={c}
                          onClick={() => {
                            setMoveFilter(c);
                            setRightTab('moves');
                          }}
                          className="w-full grid grid-cols-12 items-center gap-2 text-xs hover:bg-black/3 dark:hover:bg-white/4 py-1 px-1.5 rounded-md transition-colors"
                        >
                          <span className="col-span-3 sm:col-span-3 text-left flex items-center gap-1.5 min-w-0">
                            <span className={`font-mono font-bold w-5 shrink-0 ${meta.colorClass}`}>
                              {meta.symbol}
                            </span>
                            <span className="truncate">{meta.label}</span>
                          </span>
                          <div className="col-span-4 flex items-center justify-end gap-2">
                            <span className="font-mono tabular-nums font-medium w-5 text-right">{wc}</span>
                            <div className="flex-1 h-2 rounded-full bg-black/6 dark:bg-white/8 overflow-hidden flex justify-end">
                              <div
                                className="h-full w-full origin-right transition-transform duration-200"
                                style={{ backgroundColor: meta.barColor, transform: `scaleX(${wScale})` }}
                              />
                            </div>
                          </div>
                          <div className="col-span-1 text-center text-[10px] text-neutral-400">vs</div>
                          <div className="col-span-4 flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-black/6 dark:bg-white/8 overflow-hidden">
                              <div
                                className="h-full w-full origin-left transition-transform duration-200"
                                style={{ backgroundColor: meta.barColor, transform: `scaleX(${bScale})` }}
                              />
                            </div>
                            <span className="font-mono tabular-nums font-medium w-5 text-left">{bc}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Phase-by-Phase Accuracy Table */}
                <div className="lg:col-span-5 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <h2 className="font-display text-lg font-semibold">Rendimiento por fase</h2>
                    <div className="divide-y divide-black/8 dark:divide-white/8 text-xs">
                      <div className="grid grid-cols-12 pb-2 text-[11px] text-neutral-500">
                        <span className="col-span-4">Fase</span>
                        <span className="col-span-4 text-right">Blancas</span>
                        <span className="col-span-4 text-right">Negras</span>
                      </div>
                      {(['apertura', 'mediojuego', 'final'] as GamePhase[]).map((ph) => {
                        const ps = report.phases[ph];
                        const hasAny = ps.w !== null || ps.b !== null;
                        return (
                          <div key={ph} className="grid grid-cols-12 py-3 items-center gap-2">
                            <div className="col-span-4">
                              <div className="font-medium text-neutral-900 dark:text-neutral-100">
                                {PHASE_LABELS[ph]}
                              </div>
                              <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
                                {hasAny
                                  ? `jug. ${Math.ceil((ps.startPly ?? 1) / 2)}–${Math.ceil((ps.endPly ?? 1) / 2)}`
                                  : 'No alcanzada'}
                              </div>
                            </div>
                            <div className="col-span-4 text-right">
                              <div className="font-mono text-sm font-semibold tabular-nums">
                                {ps.w !== null ? `${ps.w.toFixed(1)}%` : '—'}
                              </div>
                              {ps.wCount > 0 && (
                                <div className="text-[10px] text-neutral-500 font-mono tabular-nums">
                                  {ps.wCount} jug.
                                </div>
                              )}
                            </div>
                            <div className="col-span-4 text-right">
                              <div className="font-mono text-sm font-semibold tabular-nums">
                                {ps.b !== null ? `${ps.b.toFixed(1)}%` : '—'}
                              </div>
                              {ps.bCount > 0 && (
                                <div className="text-[10px] text-neutral-500 font-mono tabular-nums">
                                  {ps.bCount} jug.
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <p className="text-[11px] text-neutral-500 leading-relaxed pt-2 border-t border-black/8 dark:border-white/8">
                    El Elo estimado es orientativo y se calcula a partir de la precisión media y la pérdida de centipeones en esta partida concreta.
                  </p>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
