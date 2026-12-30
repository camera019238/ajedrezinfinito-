import {
  boardToPositionKey,
  cloneStateWithoutHistory,
  formatMoveSan,
  getLegalMoves,
  isInBounds,
  isKingInCheck,
  makeMoveFast,
  stateToFen,
  undoMoveFast,
} from './engine.ts';
import type {
  AnalysisLine,
  AnalysisSnapshot,
  GamePhase,
  GameReviewReport,
  GameState,
  Move,
  MoveClassification,
  ReviewDepth,
  ReviewKeyMoment,
  ReviewMoveDetail,
  ReviewPhaseStats,
} from './types.ts';
import { PIECE_NAMES_ES, PIECE_VALUES } from './types.ts';

const MATE_SCORE = 100000;
const MAX_TT_SIZE = 12000;

export function evaluatePosition(state: GameState): number {
  const { board, rows, cols } = state;
  let score = 0;

  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;
  const maxDist = Math.max(1, Math.hypot(centerR, centerC));

  for (let r = 0; r < rows; r++) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < cols; c++) {
      const p = row[c];
      if (!p) continue;

      const baseVal = PIECE_VALUES[p.type] ?? 0;
      const distCenter = Math.hypot(r - centerR, c - centerC) / maxDist;
      const centralBonus = 1 - distCenter;

      let pst = 0;
      if (p.type === 'p') {
        const advancement = p.color === 'w' ? (rows - 1 - r) / Math.max(1, rows - 1) : r / Math.max(1, rows - 1);
        pst = advancement * 42 + centralBonus * 14;
      } else if (p.type === 'n') {
        pst = centralBonus * 45 - 12;
      } else if (p.type === 'b') {
        pst = centralBonus * 26;
      } else if (p.type === 'r') {
        const seventh = p.color === 'w' ? r === 1 : r === rows - 2;
        pst = (seventh ? 22 : 0) + centralBonus * 8;
      } else if (p.type === 'q' || p.type === 'a' || p.type === 'c') {
        pst = centralBonus * 22;
      } else if (p.type === 'k') {
        const backDist = p.color === 'w' ? (rows - 1 - r) / Math.max(1, rows - 1) : r / Math.max(1, rows - 1);
        pst = -backDist * 28;
      }

      const total = baseVal + pst;
      score += p.color === 'w' ? total : -total;
    }
  }

  score += state.turn === 'w' ? 8 : -8;
  return Math.round(score);
}

function scoreMoveOrder(move: Move): number {
  let s = 0;
  if (move.captured) {
    s += 1000 + (PIECE_VALUES[move.captured.type] ?? 0) * 10 - (PIECE_VALUES[move.piece.type] ?? 0);
  }
  if (move.promotion) {
    s += 900 + (PIECE_VALUES[move.promotion] ?? 0);
  }
  if (move.isCastling) {
    s += 120;
  }
  return s;
}

interface TTEntry {
  depth: number;
  score: number;
  flag: 'EXACT' | 'LOWER' | 'UPPER';
  bestMove?: Move;
}

export class AnalysisEngine {
  private tt = new Map<string, TTEntry>();
  private nodes = 0;
  private aborted = false;
  private startTime = 0;
  private sliceDeadline = Infinity;
  private maxNodesPerSlice = 18000;
  private useQuiescence = true;

  abort() {
    this.aborted = true;
  }

  resetTT() {
    this.tt.clear();
  }

  private shouldStop(): boolean {
    if (this.aborted) return true;
    if (this.nodes > this.maxNodesPerSlice) return true;
    if ((this.nodes & 63) === 0 && performance.now() > this.sliceDeadline) return true;
    return false;
  }

  private quiescence(state: GameState, alpha: number, beta: number, qDepth: number): number {
    this.nodes++;
    if (qDepth <= 0 || this.shouldStop()) {
      const e = evaluatePosition(state);
      return state.turn === 'w' ? e : -e;
    }

    const standPatRaw = evaluatePosition(state);
    const standPat = state.turn === 'w' ? standPatRaw : -standPatRaw;

    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;

    const moves = getLegalMoves(state).filter((m) => m.captured || m.promotion);
    moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

    for (let i = 0; i < moves.length; i++) {
      if (this.shouldStop()) break;
      const m = moves[i];
      const undo = makeMoveFast(state, m);
      if (!undo.applied) continue;
      const val = -this.quiescence(state, -beta, -alpha, qDepth - 1);
      undoMoveFast(state, m, undo);

      if (val >= beta) return beta;
      if (val > alpha) alpha = val;
    }
    return alpha;
  }

  private negamax(
    state: GameState,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): { score: number; pv: Move[] } {
    this.nodes++;
    if (this.shouldStop()) {
      const e = evaluatePosition(state);
      return { score: state.turn === 'w' ? e : -e, pv: [] };
    }

    const alphaOrig = alpha;
    const key = boardToPositionKey(state);
    const ttEntry = this.tt.get(key);
    if (ttEntry && ttEntry.depth >= depth) {
      if (ttEntry.flag === 'EXACT') {
        return { score: ttEntry.score, pv: ttEntry.bestMove ? [ttEntry.bestMove] : [] };
      } else if (ttEntry.flag === 'LOWER' && ttEntry.score > alpha) {
        alpha = ttEntry.score;
      } else if (ttEntry.flag === 'UPPER' && ttEntry.score < beta) {
        beta = ttEntry.score;
      }
      if (alpha >= beta) {
        return { score: ttEntry.score, pv: ttEntry.bestMove ? [ttEntry.bestMove] : [] };
      }
    }

    const legal = getLegalMoves(state);
    if (legal.length === 0) {
      if (isKingInCheck(state, state.turn)) {
        return { score: -MATE_SCORE + ply, pv: [] };
      }
      return { score: 0, pv: [] };
    }

    if (depth <= 0) {
      if (!this.useQuiescence) {
        const e = evaluatePosition(state);
        return { score: state.turn === 'w' ? e : -e, pv: [] };
      }
      return { score: this.quiescence(state, alpha, beta, 2), pv: [] };
    }

    legal.sort((a, b) => {
      const aTT =
        ttEntry?.bestMove &&
        a.from.r === ttEntry.bestMove.from.r &&
        a.from.c === ttEntry.bestMove.from.c &&
        a.to.r === ttEntry.bestMove.to.r &&
        a.to.c === ttEntry.bestMove.to.c
          ? 100000
          : 0;
      const bTT =
        ttEntry?.bestMove &&
        b.from.r === ttEntry.bestMove.from.r &&
        b.from.c === ttEntry.bestMove.from.c &&
        b.to.r === ttEntry.bestMove.to.r &&
        b.to.c === ttEntry.bestMove.to.c
          ? 100000
          : 0;
      return bTT + scoreMoveOrder(b) - (aTT + scoreMoveOrder(a));
    });

    let bestScore = -Infinity;
    let bestPv: Move[] = [];
    let bestMove: Move | undefined;

    for (let i = 0; i < legal.length; i++) {
      if (this.shouldStop()) break;
      const m = legal[i];
      const undo = makeMoveFast(state, m);
      if (!undo.applied) continue;
      const child = this.negamax(state, depth - 1, -beta, -alpha, ply + 1);
      undoMoveFast(state, m, undo);

      const val = -child.score;
      if (val > bestScore) {
        bestScore = val;
        bestMove = m;
        bestPv = [m, ...child.pv];
      }
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (!Number.isFinite(bestScore)) {
      const e = evaluatePosition(state);
      return { score: state.turn === 'w' ? e : -e, pv: [] };
    }

    if (!this.shouldStop()) {
      if (this.tt.size > MAX_TT_SIZE) this.tt.clear();
      let flag: TTEntry['flag'] = 'EXACT';
      if (bestScore <= alphaOrig) flag = 'UPPER';
      else if (bestScore >= beta) flag = 'LOWER';
      this.tt.set(key, { depth, score: bestScore, flag, bestMove });
    }

    return { score: bestScore, pv: bestPv };
  }

  public analyzeDepth(
    sourceState: GameState,
    depth: number,
    multiPv = 3,
    maxNodes = 14000,
    maxMs = 95,
  ): AnalysisSnapshot {
    this.aborted = false;
    this.maxNodesPerSlice = maxNodes;
    const now = performance.now();
    if (this.startTime === 0) this.startTime = now;
    this.sliceDeadline = now + maxMs;

    const state = cloneStateWithoutHistory(sourceState);
    const legal = getLegalMoves(state);
    const candidates: { move: Move; scoreWhite: number; pv: Move[]; mate: number | null }[] = [];

    if (legal.length === 0) {
      const inCheck = isKingInCheck(state, state.turn);
      const score = inCheck ? (state.turn === 'w' ? -MATE_SCORE : MATE_SCORE) : 0;
      return {
        depth,
        nodes: this.nodes,
        nps: 0,
        elapsedMs: Math.max(1, Math.round(performance.now() - this.startTime)),
        lines: [],
        bestMove: null,
        evalCp: score,
        mate: inCheck ? 0 : null,
        isRunning: false,
      };
    }

    legal.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const undo = makeMoveFast(state, m);
      if (!undo.applied) continue;
      const res = this.negamax(state, Math.max(0, depth - 1), -Infinity, Infinity, 1);
      undoMoveFast(state, m, undo);

      const scoreSideToMove = -res.score;
      const scoreWhite = sourceState.turn === 'w' ? scoreSideToMove : -scoreSideToMove;
      let mate: number | null = null;
      if (Math.abs(scoreWhite) > MATE_SCORE - 500) {
        const plies = MATE_SCORE - Math.abs(scoreWhite);
        const movesToMate = Math.ceil(plies / 2);
        mate = scoreWhite > 0 ? movesToMate : -movesToMate;
      }

      candidates.push({
        move: m,
        scoreWhite,
        pv: [m, ...res.pv],
        mate,
      });

      if (this.shouldStop()) break;
    }

    candidates.sort((a, b) =>
      sourceState.turn === 'w' ? b.scoreWhite - a.scoreWhite : a.scoreWhite - b.scoreWhite,
    );

    const top = candidates.slice(0, multiPv);
    const lines: AnalysisLine[] = top.map((c) => {
      const pvSan: string[] = [];
      const sim = cloneStateWithoutHistory(sourceState);
      for (const pm of c.pv.slice(0, 7)) {
        if (
          !isInBounds(pm.from.r, pm.from.c, sim.rows, sim.cols) ||
          !isInBounds(pm.to.r, pm.to.c, sim.rows, sim.cols)
        ) {
          break;
        }
        const sqPiece = sim.board[pm.from.r]?.[pm.from.c];
        if (!sqPiece || sqPiece.color !== sim.turn) break;
        try {
          pvSan.push(formatMoveSan(sim, pm));
          const u = makeMoveFast(sim, pm);
          if (!u.applied) break;
        } catch {
          break;
        }
      }
      return {
        pv: c.pv,
        pvSan,
        score: c.scoreWhite,
        mate: c.mate,
        depth,
      };
    });

    const elapsedMs = Math.max(1, Math.round(performance.now() - this.startTime));
    const nps = Math.round((this.nodes / elapsedMs) * 1000);
    const best = lines[0];

    return {
      depth,
      nodes: this.nodes,
      nps,
      elapsedMs,
      lines,
      bestMove: best?.pv[0] ?? null,
      evalCp: best?.score ?? 0,
      mate: best?.mate ?? null,
      isRunning: !this.aborted,
    };
  }

  public startSession() {
    this.nodes = 0;
    this.startTime = performance.now();
    this.aborted = false;
  }

  public pickBotMove(
    sourceState: GameState,
    depth: number,
    randomness: number,
    options?: {
      blunderChance?: number;
      multiPv?: number;
      useQuiescence?: boolean;
      maxNodes?: number;
      maxMs?: number;
    },
  ): { move: Move; evalCp: number } | null {
    const legal = getLegalMoves(sourceState);
    if (!legal.length) return null;
    if (legal.length === 1) {
      return { move: legal[0], evalCp: evaluatePosition(sourceState) };
    }

    const blunderChance = options?.blunderChance ?? 0;
    const multiPv = options?.multiPv ?? 8;
    const useQuiescence = options?.useQuiescence ?? true;
    const isLarge = sourceState.rows * sourceState.cols > 64;
    const maxNodes = options?.maxNodes ?? 12000;
    const maxMs = options?.maxMs ?? 180;

    // Novice (depth 0): mostly random moves with occasional captures, very easy and fun!
    if (depth <= 0) {
      if (Math.random() < blunderChance) {
        const pick = legal[Math.floor(Math.random() * legal.length)];
        return { move: pick, evalCp: evaluatePosition(sourceState) };
      }
      const captures = legal.filter((m) => m.captured);
      if (captures.length > 0 && Math.random() < 0.65) {
        const pick = captures[Math.floor(Math.random() * captures.length)];
        return { move: pick, evalCp: evaluatePosition(sourceState) };
      }
      // Shallow 0-ply static evaluation with huge jitter
      const scored = legal.map((m) => {
        const sim = cloneStateWithoutHistory(sourceState);
        makeMoveFast(sim, m);
        const raw = evaluatePosition(sim);
        const side = sourceState.turn === 'w' ? raw : -raw;
        return { m, raw, side: side + (Math.random() - 0.5) * 450 };
      });
      scored.sort((a, b) => b.side - a.side);
      const pool = scored.slice(0, Math.min(scored.length, Math.max(6, Math.ceil(scored.length * 0.45))));
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      return { move: chosen.m, evalCp: chosen.raw };
    }

    // Intentional human-like blunder roll for easier levels (skipping mate-in-1 if obvious? No, beginners miss things!)
    if (blunderChance > 0 && Math.random() < blunderChance) {
      const sim = cloneStateWithoutHistory(sourceState);
      const scored = legal.map((m) => {
        const u = makeMoveFast(sim, m);
        const raw = u.applied ? evaluatePosition(sim) : 0;
        if (u.applied) undoMoveFast(sim, m, u);
        return {
          m,
          raw,
          side: sourceState.turn === 'w' ? raw : -raw,
        };
      });
      scored.sort((a, b) => b.side - a.side);
      // Pick from the lower-middle / mediocre slice of legal moves so it genuinely plays softer
      const startIdx = Math.min(scored.length - 1, Math.max(2, Math.floor(scored.length * 0.28)));
      const endIdx = Math.min(scored.length, Math.max(startIdx + 3, Math.floor(scored.length * 0.85)));
      const blunderPool = scored.slice(startIdx, endIdx);
      const chosen =
        blunderPool[Math.floor(Math.random() * blunderPool.length)] ??
        legal[Math.floor(Math.random() * legal.length)];
      return { move: chosen.m, evalCp: chosen.raw };
    }

    this.startSession();
    const prevQ = this.useQuiescence;
    this.useQuiescence = useQuiescence;
    const safeDepth = isLarge ? Math.min(2, depth) : Math.min(4, depth);
    let snap: AnalysisSnapshot;
    try {
      snap = this.analyzeDepth(sourceState, safeDepth, multiPv, maxNodes, maxMs);
    } finally {
      this.useQuiescence = prevQ;
    }

    if (!snap.lines.length) {
      return { move: legal[Math.floor(Math.random() * legal.length)], evalCp: evaluatePosition(sourceState) };
    }

    if (randomness <= 0 || snap.lines.length === 1) {
      return { move: snap.lines[0].pv[0], evalCp: snap.lines[0].score };
    }

    const bestScore = snap.lines[0].score;
    const acceptable = snap.lines.filter((line) => {
      const diff =
        sourceState.turn === 'w' ? bestScore - line.score : line.score - bestScore;
      return diff <= randomness;
    });

    if (acceptable.length <= 1) {
      return { move: snap.lines[0].pv[0], evalCp: snap.lines[0].score };
    }

    // Weighted random selection so games have real variety while matching level strength
    const temp = Math.max(15, randomness * 0.55);
    const weights = acceptable.map((line) => {
      const diff = Math.max(
        0,
        sourceState.turn === 'w' ? bestScore - line.score : line.score - bestScore,
      );
      return Math.exp(-diff / temp);
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * totalW;
    for (let i = 0; i < acceptable.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        return { move: acceptable[i].pv[0], evalCp: acceptable[i].score };
      }
    }
    const chosen = acceptable[acceptable.length - 1] ?? snap.lines[0];
    return { move: chosen.pv[0], evalCp: chosen.score };
  }
}

export function formatEval(evalCp: number, mate: number | null): string {
  if (mate !== null) {
    if (mate === 0) return '#';
    return `${mate > 0 ? '+' : '-'}M${Math.abs(mate)}`;
  }
  const pawns = evalCp / 100;
  const clamped = Math.max(-99.9, Math.min(99.9, pawns));
  return `${clamped > 0 ? '+' : ''}${clamped.toFixed(2)}`;
}

export function classifyMoveLoss(
  cpLoss: number,
  isBest: boolean,
  options?: {
    legalCount?: number;
    missedMate?: boolean;
    allowedMate?: boolean;
    isBook?: boolean;
    isRealSacrifice?: boolean;
    evalBeforeSide?: number;
    evalAfterSide?: number;
    gapToSecond?: number;
    leadFlipped?: boolean;
  },
): MoveClassification {
  if (options?.isBook) return 'libro';
  if (options?.legalCount === 1) return 'unica';
  if (options?.allowedMate || options?.missedMate) return 'grave';

  // Brilliant (!!): genuinely rare — best move, real tactical sacrifice leaving piece
  // capturable by lower-value enemy piece, not already crushing, clear advantage kept,
  // and clearly stronger than the second-best move.
  if (
    isBest &&
    (options?.legalCount ?? 0) >= 3 &&
    options?.isRealSacrifice &&
    (options?.evalBeforeSide ?? 0) < 450 &&
    (options?.evalAfterSide ?? 0) >= 120 &&
    (options?.gapToSecond ?? 0) >= 75
  ) {
    return 'brillante';
  }

  // Great move (!): rare — exact best move (or nearly) that is clearly the ONLY good
  // move in the position (second option >= 110 cp worse) or decisively flips the game.
  if (
    (isBest || cpLoss <= 10) &&
    ((options?.gapToSecond ?? 0) >= 110 ||
      (Boolean(options?.leadFlipped) && (options?.evalAfterSide ?? 0) >= -20))
  ) {
    return 'excelente';
  }

  if (isBest && cpLoss <= 5) return 'mejor';
  if (cpLoss <= 65) return 'buena';
  if (cpLoss <= 130) return 'imprecision';
  if (cpLoss <= 260) return 'error';
  return 'grave';
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  {
    label: string;
    symbol: string;
    colorClass: string;
    badgeBg: string;
    barColor: string;
    arrowColor: string;
    order: number;
  }
> = {
  brillante: {
    label: 'Brillante',
    symbol: '!!',
    colorClass: 'text-teal-600 dark:text-teal-400',
    badgeBg: '#0d9488',
    barColor: '#0d9488',
    arrowColor: '#0d9488',
    order: 0,
  },
  excelente: {
    label: 'Excelente',
    symbol: '!',
    colorClass: 'text-sky-600 dark:text-sky-400',
    badgeBg: '#0284c7',
    barColor: '#0ea5e9',
    arrowColor: '#0284c7',
    order: 1,
  },
  mejor: {
    label: 'Mejor',
    symbol: '★',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    badgeBg: '#047857',
    barColor: '#059669',
    arrowColor: '#059669',
    order: 2,
  },
  libro: {
    label: 'Libro',
    symbol: 'L',
    colorClass: 'text-amber-800 dark:text-amber-400',
    badgeBg: '#92400e',
    barColor: '#b45309',
    arrowColor: '#a16207',
    order: 3,
  },
  unica: {
    label: 'Única',
    symbol: '□',
    colorClass: 'text-indigo-600 dark:text-indigo-400',
    badgeBg: '#4f46e5',
    barColor: '#6366f1',
    arrowColor: '#4f46e5',
    order: 4,
  },
  buena: {
    label: 'Buena',
    symbol: '·',
    colorClass: 'text-neutral-600 dark:text-neutral-400',
    badgeBg: '#64748b',
    barColor: '#94a3b8',
    arrowColor: '#64748b',
    order: 5,
  },
  imprecision: {
    label: 'Imprecisión',
    symbol: '?!',
    colorClass: 'text-amber-600 dark:text-amber-400',
    badgeBg: '#d97706',
    barColor: '#f59e0b',
    arrowColor: '#d97706',
    order: 6,
  },
  error: {
    label: 'Error',
    symbol: '?',
    colorClass: 'text-orange-600 dark:text-orange-400',
    badgeBg: '#ea580c',
    barColor: '#f97316',
    arrowColor: '#ea580c',
    order: 7,
  },
  grave: {
    label: 'Grave',
    symbol: '??',
    colorClass: 'text-red-600 dark:text-red-400',
    badgeBg: '#dc2626',
    barColor: '#ef4444',
    arrowColor: '#dc2626',
    order: 8,
  },
};

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brillante',
  'excelente',
  'mejor',
  'libro',
  'unica',
  'buena',
  'imprecision',
  'error',
  'grave',
];

const OPENING_BOOK: { eco: string; name: string; seq: string[] }[] = [
  // Open games (1. e4 e5)
  { eco: 'C65', name: 'Española · Defensa Berlinesa', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { eco: 'C70', name: 'Española · Variante Morphy', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'] },
  { eco: 'C60', name: 'Apertura Española (Ruy López)', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'] },
  { eco: 'C60', name: 'Apertura Española (Ruy López)', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C54', name: 'Italiana · Giuoco Piano', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3'] },
  { eco: 'C53', name: 'Italiana · Giuoco Piano', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
  { eco: 'C55', name: 'Italiana · Dos Caballos', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5'] },
  { eco: 'C55', name: 'Italiana · Dos Caballos', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { eco: 'C50', name: 'Apertura Italiana', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { eco: 'C45', name: 'Apertura Escocesa', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'] },
  { eco: 'C45', name: 'Apertura Escocesa', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { eco: 'C48', name: 'Cuatro Caballos · Española', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5'] },
  { eco: 'C47', name: 'Apertura de los Cuatro Caballos', seq: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { eco: 'C42', name: 'Defensa Petrov', seq: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4'] },
  { eco: 'C42', name: 'Defensa Petrov', seq: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { eco: 'C41', name: 'Defensa Philidor', seq: ['e4', 'e5', 'Nf3', 'd6', 'd4'] },
  { eco: 'C41', name: 'Defensa Philidor', seq: ['e4', 'e5', 'Nf3', 'd6'] },
  { eco: 'C33', name: 'Gambito de Rey Aceptado', seq: ['e4', 'e5', 'f4', 'exf4'] },
  { eco: 'C30', name: 'Gambito de Rey', seq: ['e4', 'e5', 'f4'] },
  { eco: 'C25', name: 'Apertura Vienesa', seq: ['e4', 'e5', 'Nc3', 'Nf6'] },
  { eco: 'C24', name: 'Apertura del Alfil', seq: ['e4', 'e5', 'Bc4', 'Nf6'] },
  { eco: 'C20', name: 'Apertura del Alfil', seq: ['e4', 'e5', 'Bc4'] },

  // Semi-open games (1. e4)
  { eco: 'B90', name: 'Siciliana Najdorf', seq: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { eco: 'B70', name: 'Siciliana Dragón', seq: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { eco: 'B50', name: 'Siciliana Abierta', seq: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B33', name: 'Siciliana Sveshnikov', seq: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'] },
  { eco: 'B30', name: 'Siciliana Rossolimo', seq: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'B22', name: 'Siciliana Alapin', seq: ['e4', 'c5', 'c3', 'd5'] },
  { eco: 'B23', name: 'Siciliana Cerrada', seq: ['e4', 'c5', 'Nc3', 'Nc6'] },
  { eco: 'B20', name: 'Defensa Siciliana', seq: ['e4', 'c5'] },
  { eco: 'C02', name: 'Francesa · Variante del Avance', seq: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { eco: 'C01', name: 'Francesa · Variante del Cambio', seq: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5'] },
  { eco: 'C15', name: 'Francesa · Winawer', seq: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'] },
  { eco: 'C00', name: 'Defensa Francesa', seq: ['e4', 'e6', 'd4', 'd5'] },
  { eco: 'C00', name: 'Defensa Francesa', seq: ['e4', 'e6'] },
  { eco: 'B12', name: 'Caro-Kann · Variante del Avance', seq: ['e4', 'c6', 'd4', 'd5', 'e5'] },
  { eco: 'B18', name: 'Caro-Kann · Variante Clásica', seq: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },
  { eco: 'B13', name: 'Caro-Kann · Variante del Cambio', seq: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'] },
  { eco: 'B10', name: 'Defensa Caro-Kann', seq: ['e4', 'c6', 'd4', 'd5'] },
  { eco: 'B10', name: 'Defensa Caro-Kann', seq: ['e4', 'c6'] },
  { eco: 'B01', name: 'Defensa Escandinava', seq: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'] },
  { eco: 'B01', name: 'Defensa Escandinava', seq: ['e4', 'd5'] },
  { eco: 'B07', name: 'Defensa Pirc', seq: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'] },
  { eco: 'B07', name: 'Defensa Pirc', seq: ['e4', 'd6'] },
  { eco: 'B02', name: 'Defensa Alekhine', seq: ['e4', 'Nf6', 'e5', 'Nd5'] },
  { eco: 'B00', name: 'Defensa Alekhine', seq: ['e4', 'Nf6'] },

  // Queen's pawn & closed games (1. d4)
  { eco: 'D30', name: 'Gambito de Dama Declinado', seq: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'] },
  { eco: 'D20', name: 'Gambito de Dama Aceptado', seq: ['d4', 'd5', 'c4', 'dxc4'] },
  { eco: 'D10', name: 'Defensa Eslava', seq: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6'] },
  { eco: 'D06', name: 'Gambito de Dama', seq: ['d4', 'd5', 'c4'] },
  { eco: 'D02', name: 'Sistema Londres', seq: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4', 'e6', 'e3'] },
  { eco: 'D02', name: 'Sistema Londres', seq: ['d4', 'd5', 'Bf4', 'Nf6', 'e3'] },
  { eco: 'D05', name: 'Sistema Colle', seq: ['d4', 'd5', 'Nf3', 'Nf6', 'e3', 'e6', 'Bd3'] },
  { eco: 'D00', name: 'Apertura del Peón de Dama', seq: ['d4', 'd5'] },
  { eco: 'E60', name: 'Defensa India de Rey', seq: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'] },
  { eco: 'E60', name: 'Defensa India de Rey', seq: ['d4', 'Nf6', 'c4', 'g6'] },
  { eco: 'D80', name: 'Defensa Grünfeld', seq: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'] },
  { eco: 'E20', name: 'Defensa Nimzo-India', seq: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { eco: 'E12', name: 'Defensa India de Dama', seq: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { eco: 'A45', name: 'Ataque Trompowsky', seq: ['d4', 'Nf6', 'Bg5'] },
  { eco: 'A45', name: 'Defensa India', seq: ['d4', 'Nf6'] },
  { eco: 'A80', name: 'Defensa Holandesa', seq: ['d4', 'f5'] },

  // Flank openings
  { eco: 'A20', name: 'Inglesa · Variante Simétrica', seq: ['c4', 'c5', 'Nc3', 'Nc6'] },
  { eco: 'A20', name: 'Inglesa · Siciliana Invertida', seq: ['c4', 'e5', 'Nc3', 'Nf6'] },
  { eco: 'A10', name: 'Apertura Inglesa', seq: ['c4'] },
  { eco: 'A04', name: 'Apertura Réti', seq: ['Nf3', 'd5', 'c4'] },
  { eco: 'A04', name: 'Apertura Réti', seq: ['Nf3'] },
  { eco: 'A02', name: 'Apertura Bird', seq: ['f4'] },

  // Roots
  { eco: 'C20', name: 'Apertura Abierta', seq: ['e4', 'e5'] },
  { eco: 'B00', name: 'Apertura de Peón de Rey', seq: ['e4'] },
  { eco: 'A40', name: 'Apertura de Peón de Dama', seq: ['d4'] },
];

function cleanSanToken(s: string): string {
  return s.replace(/[+#!?]+$/g, '');
}

export function detectOpening(
  sanHistory: string[],
  rows: number,
  cols: number,
): { name: string | null; eco: string | null } {
  if (rows !== 8 || cols !== 8 || sanHistory.length === 0) {
    return { name: null, eco: null };
  }
  const clean = sanHistory.map(cleanSanToken);
  let best: { eco: string; name: string; seq: string[] } | null = null;
  for (const entry of OPENING_BOOK) {
    if (clean.length < entry.seq.length) continue;
    let ok = true;
    for (let i = 0; i < entry.seq.length; i++) {
      if (clean[i] !== entry.seq[i]) {
        ok = false;
        break;
      }
    }
    if (ok && (!best || entry.seq.length > best.seq.length)) {
      best = entry;
    }
  }
  return best ? { name: best.name, eco: best.eco } : { name: null, eco: null };
}

export function isOpeningBookMove(
  sanHistoryBefore: string[],
  candidateSan: string,
  rows: number,
  cols: number,
): { inBook: boolean; opening: { eco: string; name: string } | null } {
  if (rows !== 8 || cols !== 8) {
    return { inBook: false, opening: null };
  }
  const seq = [...sanHistoryBefore.map(cleanSanToken), cleanSanToken(candidateSan)];
  if (seq.length > 10) return { inBook: false, opening: null };

  let best: { eco: string; name: string; len: number } | null = null;
  for (const entry of OPENING_BOOK) {
    if (entry.seq.length < seq.length) continue;
    let matches = true;
    for (let i = 0; i < seq.length; i++) {
      if (entry.seq[i] !== seq[i]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      if (!best || entry.seq.length === seq.length || (best.len !== seq.length && entry.seq.length < best.len)) {
        best = { eco: entry.eco, name: entry.name, len: entry.seq.length };
      }
    }
  }
  return best
    ? { inBook: true, opening: { eco: best.eco, name: best.name } }
    : { inBook: false, opening: null };
}

export function getOpeningBookCandidates(
  sanHistory: string[],
  rows: number,
  cols: number,
): { san: string; openingName: string; eco: string }[] {
  if (rows !== 8 || cols !== 8 || sanHistory.length >= 10) return [];
  const clean = sanHistory.map(cleanSanToken);
  const found = new Map<string, { san: string; openingName: string; eco: string }>();
  for (const entry of OPENING_BOOK) {
    if (entry.seq.length <= clean.length) continue;
    let ok = true;
    for (let i = 0; i < clean.length; i++) {
      if (entry.seq[i] !== clean[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const nextSan = entry.seq[clean.length];
      if (!found.has(nextSan)) {
        found.set(nextSan, { san: nextSan, openingName: entry.name, eco: entry.eco });
      }
    }
  }
  return Array.from(found.values()).slice(0, 6);
}

function countNonPawnMaterial(state: GameState): number {
  let total = 0;
  for (let r = 0; r < state.rows; r++) {
    const row = state.board[r];
    if (!row) continue;
    for (let c = 0; c < state.cols; c++) {
      const p = row[c];
      if (!p || p.type === 'k' || p.type === 'p') continue;
      total += PIECE_VALUES[p.type] ?? 0;
    }
  }
  return total;
}

function computePhase(state: GameState, ply: number, initialMaterial: number): GamePhase {
  const mat = countNonPawnMaterial(state);
  const ratio = initialMaterial > 0 ? mat / initialMaterial : 1;
  if (ratio <= 0.36) return 'final';
  const openingLimit = state.rows * state.cols > 64 ? 22 : 16;
  if (ply <= openingLimit && ratio >= 0.72) return 'apertura';
  return 'mediojuego';
}

function estimateAccuracyFromLoss(cpLoss: number): number {
  return Math.max(5, Math.min(100, 103.1668 * Math.exp(-0.004354 * Math.max(0, cpLoss)) - 3.1669));
}

function estimateEloFromStats(accuracy: number, acpl: number): number {
  // Approximate chess.com-style performance estimate from accuracy & ACPL
  const byAcc = 400 + Math.pow(Math.max(0, accuracy) / 100, 1.85) * 2350;
  const byAcpl = Math.max(400, 2750 - Math.log2(Math.max(1, acpl + 10)) * 290);
  const blended = byAcc * 0.6 + byAcpl * 0.4;
  return Math.max(400, Math.min(2850, Math.round(blended / 10) * 10));
}

function buildMoveExplanation(params: {
  classification: MoveClassification;
  san: string;
  turn: 'w' | 'b';
  bestMoveSan: string | null;
  evalBefore: number;
  evalAfter: number;
  mateBefore: number | null;
  mateAfter: number | null;
  cpLoss: number;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastling: boolean;
  isPromotion: boolean;
  capturedName: string | null;
  pieceName: string;
  leadFlipped: boolean;
  missedMate: boolean;
  allowedMate: boolean;
  legalCount: number;
  openingName?: string | null;
  openingEco?: string | null;
}): { explanation: string; tip: string | null } {
  const {
    classification,
    san,
    turn,
    bestMoveSan,
    evalBefore,
    evalAfter,
    mateAfter,
    cpLoss,
    isCapture,
    isCheck,
    isCheckmate,
    isCastling,
    isPromotion,
    capturedName,
    pieceName,
    leadFlipped,
    missedMate,
    allowedMate,
    legalCount,
  } = params;

  const side = turn === 'w' ? 'Blancas' : 'Negras';
  const opp = turn === 'w' ? 'Negras' : 'Blancas';
  const evalAfterStr = formatEval(evalAfter, mateAfter);
  const lossPawns = (cpLoss / 100).toFixed(2);
  const altRef = bestMoveSan && bestMoveSan !== san ? bestMoveSan : null;

  if (isCheckmate) {
    return {
      explanation: `Jaque mate ejecutado con ${san}. ${side} cierran la partida de forma definitiva.`,
      tip: 'Excelente remate táctico.',
    };
  }

  if (legalCount === 1) {
    return {
      explanation: `${san} era la única jugada legal disponible para ${side}. La posición tras este turno queda en ${evalAfterStr}.`,
      tip: 'Al ser forzada, no afecta negativamente a la precisión.',
    };
  }

  if (allowedMate) {
    return {
      explanation: `Error crítico: ${san} permite un jaque mate forzado para ${opp}${mateAfter !== null ? ` (${formatEval(evalAfter, mateAfter)})` : ''}.`,
      tip: altRef ? `Con ${altRef} se evitaba el mate inmediato.` : 'Conviene revisar primero los jaques y amenazas de mate del rival.',
    };
  }

  if (missedMate) {
    return {
      explanation: `${san} deja escapar un jaque mate forzado que estaba disponible en la posición.`,
      tip: altRef ? `${altRef} conducía directamente al mate.` : 'Busca siempre secuencias de jaque antes de jugar una jugada tranquila.',
    };
  }

  if (classification === 'libro') {
    const label = params.openingName
      ? `${params.openingEco ? `${params.openingEco} · ` : ''}${params.openingName}`
      : 'teoría de apertura';
    return {
      explanation: `Jugada de libro (${san}). Pertenece a la línea clásica de ${label}.`,
      tip: 'Continúa desarrollando piezas y luchando por el centro antes de buscar táctica.',
    };
  }

  if (classification === 'brillante') {
    return {
      explanation: `Jugada brillante (${san}). Sacrificio táctico real que ofrece material pero mantiene o dispara tu ventaja (${evalAfterStr}).`,
      tip: 'Muy poco frecuente: aprovecha la iniciativa coordinando el ataque antes de que el rival se reorganice.',
    };
  }

  if (classification === 'excelente') {
    return {
      explanation: `Jugada clave (${san}). Era prácticamente la única continuación que conserva el control en esta posición (${evalAfterStr}).`,
      tip: 'Gran hallazgo: las demás alternativas cedían ventaja importante.',
    };
  }

  if (classification === 'mejor') {
    if (isCastling) {
      return {
        explanation: `${san} es la mejor jugada: pone a salvo al rey y conecta las torres manteniendo una valoración de ${evalAfterStr}.`,
        tip: null,
      };
    }
    if (isPromotion) {
      return {
        explanation: `${san} es la mejor continuación: la coronación transforma la posición hacia ${evalAfterStr}.`,
        tip: null,
      };
    }
    if (isCapture && capturedName) {
      return {
        explanation: `${san} es la mejor jugada del motor. Capturar el ${capturedName.toLowerCase()} mantiene el control (${evalAfterStr}).`,
        tip: null,
      };
    }
    return {
      explanation: `${san} coincide exactamente con la primera elección del motor (${evalAfterStr}).`,
      tip: null,
    };
  }

  if (classification === 'buena') {
    const extra = isCheck
      ? ' Da jaque y mantiene actividad.'
      : isCastling
        ? ' Asegura al rey.'
        : isCapture && capturedName
          ? ` Captura un ${capturedName.toLowerCase()}.`
          : '';
    return {
      explanation: `${san} es sólida y jugable.${extra} (Pérdida de ${lossPawns} peones; evaluación ${evalAfterStr}).`,
      tip: altRef ? `Una alternativa algo más precisa era ${altRef}.` : null,
    };
  }

  if (classification === 'imprecision') {
    return {
      explanation: `Imprecisión con ${pieceName.toLowerCase()}. ${san} pierde ${lossPawns} peones de valoración (de ${formatEval(evalBefore, null)} a ${evalAfterStr}).${leadFlipped ? ' Además, la iniciativa cambia de bando.' : ''}`,
      tip: altRef ? `Mejor era ${altRef}, que conservaba mayor control en la posición.` : 'Revisa la coordinación y casillas débiles antes de mover.',
    };
  }

  if (classification === 'error') {
    return {
      explanation: `Error importante: ${san} concede ${lossPawns} peones a ${opp} (de ${formatEval(evalBefore, null)} a ${evalAfterStr}).${leadFlipped ? ' Esta jugada da la vuelta a la partida.' : ''}`,
      tip: altRef ? `La línea recomendada era ${altRef}.` : 'Comprueba si alguna pieza queda atacada o mal defendida tras mover.',
    };
  }

  // grave
  return {
    explanation: `Error grave: ${san} provoca un desplome de ${lossPawns} peones (de ${formatEval(evalBefore, null)} a ${evalAfterStr}).${leadFlipped ? ' La ventaja cambia drásticamente de manos.' : ''}`,
    tip: altRef ? `La jugada correcta para sostener la posición era ${altRef}.` : 'Antes de confirmar, verifica capturas, dobles ataques y amenazas directas.',
  };
}

export function reviewSingleMoveDetailed(
  engine: AnalysisEngine,
  sim: GameState,
  move: Move,
  ply: number,
  initialMaterial: number,
  depthMode: ReviewDepth = 'standard',
  sanHistoryBefore: string[] = [],
): ReviewMoveDetail {
  const turn = sim.turn;
  const moveNumber = sim.fullMoveNumber;
  const fenBefore = stateToFen(sim);
  const legalBefore = getLegalMoves(sim);
  const legalCount = legalBefore.length;
  const isLarge = sim.rows * sim.cols > 64;

  const cfg =
    depthMode === 'fast'
      ? { beforeDepth: 1, beforeNodes: 2600, beforeMs: 22, afterDepth: 1, afterNodes: 1500, afterMs: 14 }
      : depthMode === 'deep'
        ? {
            beforeDepth: isLarge ? 2 : 3,
            beforeNodes: isLarge ? 8000 : 14000,
            beforeMs: isLarge ? 60 : 85,
            afterDepth: isLarge ? 1 : 2,
            afterNodes: isLarge ? 3000 : 6000,
            afterMs: isLarge ? 28 : 42,
          }
        : {
            beforeDepth: isLarge ? 1 : 2,
            beforeNodes: isLarge ? 4500 : 6500,
            beforeMs: isLarge ? 38 : 45,
            afterDepth: 1,
            afterNodes: 2800,
            afterMs: 24,
          };

  const san = formatMoveSan(sim, move);
  const phase = computePhase(sim, ply, initialMaterial);

  engine.startSession();
  const beforeSnap = engine.analyzeDepth(sim, cfg.beforeDepth, 2, cfg.beforeNodes, cfg.beforeMs);
  const evalBefore = beforeSnap.evalCp;
  const mateBefore = beforeSnap.mate;
  const bestMove = beforeSnap.bestMove;
  const bestLine = beforeSnap.lines[0];
  let bestMoveSan: string | null = null;
  if (bestMove) {
    try {
      bestMoveSan = formatMoveSan(sim, bestMove);
    } catch {
      bestMoveSan = null;
    }
  }
  const bestPvSan = bestLine?.pvSan ?? [];

  const isBest =
    bestMove !== null &&
    bestMove.from.r === move.from.r &&
    bestMove.from.c === move.from.c &&
    bestMove.to.r === move.to.r &&
    bestMove.to.c === move.to.c &&
    (bestMove.promotion ?? undefined) === (move.promotion ?? undefined);

  const isCapture = Boolean(move.captured);
  const isCastling = Boolean(move.isCastling);
  const isPromotion = Boolean(move.promotion);
  const pieceName = PIECE_NAMES_ES[move.piece.type] ?? 'Pieza';
  const capturedName = move.captured ? PIECE_NAMES_ES[move.captured.type] ?? 'pieza' : null;
  const movedValue = PIECE_VALUES[move.piece.type] ?? 0;
  const capturedValue = move.captured ? PIECE_VALUES[move.captured.type] ?? 0 : 0;

  makeMoveFast(sim, move);
  const fenAfter = stateToFen(sim);
  const isCheck = isKingInCheck(sim, sim.turn);
  const legalAfter = getLegalMoves(sim);
  const isCheckmate = isCheck && legalAfter.length === 0;

  engine.startSession();
  const afterSnap = engine.analyzeDepth(sim, cfg.afterDepth, 1, cfg.afterNodes, cfg.afterMs);
  const evalAfter = isCheckmate ? (turn === 'w' ? MATE_SCORE : -MATE_SCORE) : afterSnap.evalCp;
  const mateAfter = isCheckmate ? 0 : afterSnap.mate;
  const playedPvSan = afterSnap.lines[0]?.pvSan ?? [];

  const cpLoss = isCheckmate
    ? 0
    : isBest
      ? 0
      : Math.max(0, turn === 'w' ? evalBefore - evalAfter : evalAfter - evalBefore);

  const swing = evalAfter - evalBefore;
  const sideEvalAfter = turn === 'w' ? evalAfter : -evalAfter;

  const missedMate =
    !isCheckmate &&
    mateBefore !== null &&
    ((turn === 'w' && mateBefore > 0) || (turn === 'b' && mateBefore < 0)) &&
    (mateAfter === null || (turn === 'w' ? mateAfter < 0 : mateAfter > 0));

  const allowedMate =
    !isCheckmate &&
    mateAfter !== null &&
    ((turn === 'w' && mateAfter < 0) || (turn === 'b' && mateAfter > 0)) &&
    (mateBefore === null || (turn === 'w' ? mateBefore >= 0 : mateBefore <= 0));

  const leadFlipped =
    (evalBefore >= 80 && evalAfter <= -80) ||
    (evalBefore <= -80 && evalAfter >= 80);

  const bookCheck = isOpeningBookMove(sanHistoryBefore, san, sim.rows, sim.cols);
  const isBook = !isCheckmate && (bookCheck.inBook || ply <= 6);
  const sideEvalBefore = turn === 'w' ? evalBefore : -evalBefore;

  // Gap to second-best move (used to make 'excelente' (!) and 'brillante' (!!) rare and meaningful)
  const secondLine = beforeSnap.lines[1];
  const gapToSecond = secondLine
    ? Math.max(
        0,
        turn === 'w' ? evalBefore - secondLine.score : secondLine.score - evalBefore,
      )
    : 0;

  // Real sacrifice check: after our move, an enemy piece of lower value can capture the piece we moved!
  const isRealSacrifice =
    !isCheckmate &&
    !isBook &&
    movedValue >= 320 &&
    capturedValue < movedValue - 120 &&
    legalAfter.some((om) => {
      if (om.to.r !== move.to.r || om.to.c !== move.to.c) return false;
      const attackerVal = PIECE_VALUES[om.piece.type] ?? 0;
      return attackerVal > 0 && attackerVal <= movedValue - 120;
    });

  const classification = classifyMoveLoss(cpLoss, isBest, {
    legalCount,
    missedMate,
    allowedMate,
    isBook,
    isRealSacrifice,
    evalBeforeSide: sideEvalBefore,
    evalAfterSide: sideEvalAfter,
    gapToSecond,
    leadFlipped,
  });

  const accuracy =
    isBook || legalCount === 1
      ? 100
      : isCheckmate || isBest
        ? 100
        : Math.round(estimateAccuracyFromLoss(cpLoss) * 10) / 10;

  const { explanation, tip } = buildMoveExplanation({
    classification,
    san,
    turn,
    bestMoveSan,
    evalBefore,
    evalAfter,
    mateBefore,
    mateAfter,
    cpLoss,
    isCapture,
    isCheck,
    isCheckmate,
    isCastling,
    isPromotion,
    capturedName,
    pieceName,
    leadFlipped,
    missedMate,
    allowedMate,
    legalCount,
    openingName: bookCheck.opening?.name ?? null,
    openingEco: bookCheck.opening?.eco ?? null,
  });

  return {
    ply,
    moveNumber,
    turn,
    move,
    san,
    fenBefore,
    fenAfter,
    evalBefore,
    evalAfter,
    mateBefore,
    mateAfter,
    cpLoss: Math.min(9999, Math.round(cpLoss)),
    accuracy,
    swing,
    classification,
    bestMove,
    bestMoveSan,
    bestEvalCp: evalBefore,
    bestMate: mateBefore,
    bestPvSan,
    playedPvSan,
    phase,
    legalCount,
    isCapture,
    isCheck,
    isCheckmate,
    isCastling,
    isPromotion,
    leadFlipped,
    missedMate,
    allowedMate,
    openingName: bookCheck.opening?.name ?? null,
    openingEco: bookCheck.opening?.eco ?? null,
    explanation,
    tip,
  };
}

function emptyCounts(): Record<MoveClassification, number> {
  return {
    brillante: 0,
    excelente: 0,
    mejor: 0,
    libro: 0,
    unica: 0,
    buena: 0,
    imprecision: 0,
    error: 0,
    grave: 0,
  };
}

export function buildGameReviewReport(
  moves: ReviewMoveDetail[],
  initialEval: number,
  depth: ReviewDepth,
  rows: number,
  cols: number,
  completed: boolean,
): GameReviewReport {
  const counts = { w: emptyCounts(), b: emptyCounts() };
  let wAccSum = 0;
  let bAccSum = 0;
  let wLossSum = 0;
  let bLossSum = 0;
  let wCount = 0;
  let bCount = 0;
  let wMaxLoss = 0;
  let bMaxLoss = 0;

  const phaseAcc: Record<GamePhase, { wSum: number; bSum: number; wCount: number; bCount: number; startPly: number | null; endPly: number | null }> = {
    apertura: { wSum: 0, bSum: 0, wCount: 0, bCount: 0, startPly: null, endPly: null },
    mediojuego: { wSum: 0, bSum: 0, wCount: 0, bCount: 0, startPly: null, endPly: null },
    final: { wSum: 0, bSum: 0, wCount: 0, bCount: 0, startPly: null, endPly: null },
  };

  for (const m of moves) {
    counts[m.turn][m.classification]++;
    const cappedLoss = Math.min(800, m.cpLoss);
    const ph = phaseAcc[m.phase];
    if (ph.startPly === null) ph.startPly = m.ply;
    ph.endPly = m.ply;

    if (m.turn === 'w') {
      wAccSum += m.accuracy;
      wLossSum += cappedLoss;
      wCount++;
      if (m.cpLoss > wMaxLoss) wMaxLoss = m.cpLoss;
      ph.wSum += m.accuracy;
      ph.wCount++;
    } else {
      bAccSum += m.accuracy;
      bLossSum += cappedLoss;
      bCount++;
      if (m.cpLoss > bMaxLoss) bMaxLoss = m.cpLoss;
      ph.bSum += m.accuracy;
      ph.bCount++;
    }
  }

  const whiteAccuracy = wCount ? Math.round((wAccSum / wCount) * 10) / 10 : 100;
  const blackAccuracy = bCount ? Math.round((bAccSum / bCount) * 10) / 10 : 100;
  const whiteAcpl = wCount ? Math.round(wLossSum / wCount) : 0;
  const blackAcpl = bCount ? Math.round(bLossSum / bCount) : 0;

  const phases: Record<GamePhase, ReviewPhaseStats> = {
    apertura: {
      w: phaseAcc.apertura.wCount ? Math.round((phaseAcc.apertura.wSum / phaseAcc.apertura.wCount) * 10) / 10 : null,
      b: phaseAcc.apertura.bCount ? Math.round((phaseAcc.apertura.bSum / phaseAcc.apertura.bCount) * 10) / 10 : null,
      wCount: phaseAcc.apertura.wCount,
      bCount: phaseAcc.apertura.bCount,
      startPly: phaseAcc.apertura.startPly,
      endPly: phaseAcc.apertura.endPly,
    },
    mediojuego: {
      w: phaseAcc.mediojuego.wCount ? Math.round((phaseAcc.mediojuego.wSum / phaseAcc.mediojuego.wCount) * 10) / 10 : null,
      b: phaseAcc.mediojuego.bCount ? Math.round((phaseAcc.mediojuego.bSum / phaseAcc.mediojuego.bCount) * 10) / 10 : null,
      wCount: phaseAcc.mediojuego.wCount,
      bCount: phaseAcc.mediojuego.bCount,
      startPly: phaseAcc.mediojuego.startPly,
      endPly: phaseAcc.mediojuego.endPly,
    },
    final: {
      w: phaseAcc.final.wCount ? Math.round((phaseAcc.final.wSum / phaseAcc.final.wCount) * 10) / 10 : null,
      b: phaseAcc.final.bCount ? Math.round((phaseAcc.final.bSum / phaseAcc.final.bCount) * 10) / 10 : null,
      wCount: phaseAcc.final.wCount,
      bCount: phaseAcc.final.bCount,
      startPly: phaseAcc.final.startPly,
      endPly: phaseAcc.final.endPly,
    },
  };

  // Pick top turning points / key moments
  const scored = moves
    .map((m) => {
      let score = Math.abs(m.swing);
      if (m.missedMate || m.allowedMate) score += 2500;
      if (m.leadFlipped) score += 450;
      if (m.classification === 'brillante') score += 500;
      if (m.classification === 'grave') score += 320;
      if (m.isCheckmate) score += 900;
      return { m, score };
    })
    .filter(
      ({ m }) =>
        m.classification !== 'libro' &&
        (m.isCheckmate ||
          m.missedMate ||
          m.allowedMate ||
          m.leadFlipped ||
          m.classification === 'brillante' ||
          m.classification === 'grave' ||
          m.classification === 'error' ||
          Math.abs(m.swing) >= 140),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .sort((a, b) => a.m.ply - b.m.ply);

  const keyMoments: ReviewKeyMoment[] = scored.map(({ m }) => {
    let label = 'Punto de inflexión';
    if (m.isCheckmate) label = 'Jaque mate';
    else if (m.allowedMate) label = 'Mate permitido';
    else if (m.missedMate) label = 'Mate omitido';
    else if (m.classification === 'brillante') label = 'Golpe brillante';
    else if (m.leadFlipped) label = 'Cambio de ventaja';
    else if (m.classification === 'grave') label = 'Error grave';
    else if (m.classification === 'error') label = 'Error decisivo';

    return {
      ply: m.ply,
      moveNumber: m.moveNumber,
      turn: m.turn,
      san: m.san,
      classification: m.classification,
      swing: m.swing,
      evalBefore: m.evalBefore,
      evalAfter: m.evalAfter,
      label,
      summary: m.explanation,
    };
  });

  const opening = detectOpening(
    moves.map((m) => m.san),
    rows,
    cols,
  );

  return {
    depth,
    initialEval,
    moves,
    whiteAccuracy,
    blackAccuracy,
    whiteAcpl,
    blackAcpl,
    whiteEloEstimate: estimateEloFromStats(whiteAccuracy, whiteAcpl),
    blackEloEstimate: estimateEloFromStats(blackAccuracy, blackAcpl),
    whiteMaxLoss: wMaxLoss,
    blackMaxLoss: bMaxLoss,
    counts,
    phases,
    keyMoments,
    openingName: opening.name,
    openingEco: opening.eco,
    completed,
  };
}

export function selectMovesForCommentary(moves: ReviewMoveDetail[]): ReviewMoveDetail[] {
  const candidates = moves.filter((m) => m.classification !== 'libro');
  if (candidates.length === 0) return [];

  const targetCount =
    candidates.length <= 6
      ? candidates.length
      : Math.min(10, Math.max(5, Math.ceil(candidates.length * 0.28)));

  const scored = candidates.map((m) => {
    let score = Math.abs(m.swing);
    if (m.isCheckmate) score += 4000;
    if (m.allowedMate || m.missedMate) score += 3000;
    if (m.classification === 'brillante') score += 900;
    if (m.classification === 'grave') score += 850;
    if (m.leadFlipped) score += 650;
    if (m.classification === 'error') score += 500;
    if (m.classification === 'excelente') score += 320;
    if (m.classification === 'imprecision') score += 220;
    if (m.isPromotion) score += 160;
    if (m.isCheck) score += 90;
    if (m.isCastling) score += 60;
    if (m.classification === 'unica') score += 110;
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, targetCount)
    .sort((a, b) => a.m.ply - b.m.ply)
    .map(({ m }) => m);
}

export function reviewSingleMoveStep(
  engine: AnalysisEngine,
  sim: GameState,
  move: Move,
): {
  afterEval: number;
  classification: MoveClassification;
  accuracy: number;
  turn: 'w' | 'b';
} {
  const detail = reviewSingleMoveDetailed(engine, sim, move, 1, 1600, 'standard');
  return {
    afterEval: detail.evalAfter,
    classification: detail.classification,
    accuracy: detail.accuracy,
    turn: detail.turn,
  };
}

export function getInitialNonPawnMaterial(state: GameState): number {
  return countNonPawnMaterial(state);
}

export function quickAnalyzeMoveSeries(
  initialState: GameState,
  historyMoves: Move[],
): { evals: number[]; classifications: MoveClassification[]; whiteAccuracy: number; blackAccuracy: number } {
  const engine = new AnalysisEngine();
  const sim = cloneStateWithoutHistory(initialState);
  const initMat = countNonPawnMaterial(sim);
  const initEval = evaluatePosition(sim);
  const details: ReviewMoveDetail[] = [];
  const sanHistoryBefore: string[] = [];

  for (let i = 0; i < historyMoves.length; i++) {
    const detail = reviewSingleMoveDetailed(engine, sim, historyMoves[i], i + 1, initMat, 'fast', sanHistoryBefore);
    details.push(detail);
    sanHistoryBefore.push(detail.san);
  }

  const report = buildGameReviewReport(details, initEval, 'fast', initialState.rows, initialState.cols, true);
  return {
    evals: [initEval, ...details.map((d) => d.evalAfter)],
    classifications: details.map((d) => d.classification),
    whiteAccuracy: report.whiteAccuracy,
    blackAccuracy: report.blackAccuracy,
  };
}

