import {
  boardToPositionKey,
  cloneStateWithoutHistory,
  formatMoveSan,
  getLegalMoves,
  isKingInCheck,
  makeMoveFast,
  undoMoveFast,
} from './engine.ts';
import type {
  AnalysisLine,
  AnalysisSnapshot,
  GameState,
  Move,
  MoveClassification,
  PieceType,
} from './types.ts';
import { PIECE_VALUES } from './types.ts';

const MATE_SCORE = 100000;

export function evaluatePosition(state: GameState): number {
  const { board, rows, cols } = state;
  let score = 0;

  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;
  const maxDist = Math.max(1, Math.hypot(centerR, centerC));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (!p) continue;

      const baseVal = PIECE_VALUES[p.type];
      const distCenter = Math.hypot(r - centerR, c - centerC) / maxDist; // 0 center .. 1 corner
      const centralBonus = (1 - distCenter);

      let pst = 0;
      if (p.type === 'p') {
        const advancement = p.color === 'w' ? (rows - 1 - r) / (rows - 1) : r / (rows - 1);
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
        // Keep king slightly safer near back rank when plenty of pieces remain
        const backDist = p.color === 'w' ? (rows - 1 - r) / (rows - 1) : r / (rows - 1);
        pst = -backDist * 28;
      }

      const total = baseVal + pst;
      score += p.color === 'w' ? total : -total;
    }
  }

  // Slight tempo bonus for side to move
  score += state.turn === 'w' ? 8 : -8;
  return Math.round(score);
}

function scoreMoveOrder(move: Move): number {
  let s = 0;
  if (move.captured) {
    s += 1000 + PIECE_VALUES[move.captured.type] * 10 - PIECE_VALUES[move.piece.type];
  }
  if (move.promotion) {
    s += 900 + PIECE_VALUES[move.promotion];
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
  private maxNodesPerSlice = 60000;

  abort() {
    this.aborted = true;
  }

  resetTT() {
    this.tt.clear();
  }

  private quiescence(state: GameState, alpha: number, beta: number, qDepth: number): number {
    this.nodes++;
    if (qDepth <= 0 || this.aborted) {
      const e = evaluatePosition(state);
      return state.turn === 'w' ? e : -e;
    }

    const standPatRaw = evaluatePosition(state);
    const standPat = state.turn === 'w' ? standPatRaw : -standPatRaw;

    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;

    const moves = getLegalMoves(state).filter((m) => m.captured || m.promotion);
    moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

    for (const m of moves) {
      const undo = makeMoveFast(state, m);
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
    if (this.aborted || (this.nodes % 1024 === 0 && this.nodes > this.maxNodesPerSlice)) {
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
      return { score: this.quiescence(state, alpha, beta, 2), pv: [] };
    }

    // Order moves: TT move first, then captures/promotions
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

    for (const m of legal) {
      const undo = makeMoveFast(state, m);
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

    if (this.tt.size > 40000) this.tt.clear();
    let flag: TTEntry['flag'] = 'EXACT';
    if (bestScore <= alphaOrig) flag = 'UPPER';
    else if (bestScore >= beta) flag = 'LOWER';

    this.tt.set(key, { depth, score: bestScore, flag, bestMove });
    return { score: bestScore, pv: bestPv };
  }

  public analyzeDepth(
    sourceState: GameState,
    depth: number,
    multiPv = 3,
    maxNodes = 45000,
  ): AnalysisSnapshot {
    this.aborted = false;
    this.maxNodesPerSlice = maxNodes;
    if (this.startTime === 0) this.startTime = performance.now();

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

    // Order root moves
    legal.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

    for (const m of legal) {
      const undo = makeMoveFast(state, m);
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

      if (this.nodes > this.maxNodesPerSlice) break;
    }

    candidates.sort((a, b) =>
      sourceState.turn === 'w' ? b.scoreWhite - a.scoreWhite : a.scoreWhite - b.scoreWhite,
    );

    const top = candidates.slice(0, multiPv);
    const lines: AnalysisLine[] = top.map((c) => {
      const pvSan: string[] = [];
      const sim = cloneStateWithoutHistory(sourceState);
      for (const pm of c.pv.slice(0, 8)) {
        try {
          pvSan.push(formatMoveSan(sim, pm));
          makeMoveFast(sim, pm);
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
      isRunning: true,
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
  ): { move: Move; evalCp: number } | null {
    this.startSession();
    const snap = this.analyzeDepth(sourceState, depth, 6, depth >= 4 ? 75000 : 30000);
    if (!snap.lines.length) return null;

    if (randomness <= 0 || snap.lines.length === 1) {
      return { move: snap.lines[0].pv[0], evalCp: snap.lines[0].score };
    }

    const bestScore = snap.lines[0].score;
    const acceptable = snap.lines.filter((line) => {
      const diff =
        sourceState.turn === 'w' ? bestScore - line.score : line.score - bestScore;
      return diff <= randomness;
    });
    const chosen = acceptable[Math.floor(Math.random() * acceptable.length)] ?? snap.lines[0];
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

export function classifyMoveLoss(cpLoss: number, isBest: boolean): MoveClassification {
  if (isBest && cpLoss <= 5) return 'brillante';
  if (cpLoss <= 25) return 'excelente';
  if (cpLoss <= 65) return 'buena';
  if (cpLoss <= 130) return 'imprecision';
  if (cpLoss <= 260) return 'error';
  return 'grave';
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { label: string; symbol: string; colorClass: string }
> = {
  brillante: {
    label: 'Brillante',
    symbol: '!!',
    colorClass: 'text-teal-600 dark:text-teal-400',
  },
  excelente: {
    label: 'Excelente',
    symbol: '!',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
  },
  buena: {
    label: 'Buena',
    symbol: '·',
    colorClass: 'text-slate-600 dark:text-slate-400',
  },
  imprecision: {
    label: 'Imprecisión',
    symbol: '?!',
    colorClass: 'text-amber-600 dark:text-amber-400',
  },
  error: {
    label: 'Error',
    symbol: '?',
    colorClass: 'text-orange-600 dark:text-orange-400',
  },
  grave: {
    label: 'Grave',
    symbol: '??',
    colorClass: 'text-red-600 dark:text-red-400',
  },
};

export function quickAnalyzeMoveSeries(
  initialState: GameState,
  historyMoves: Move[],
): { evals: number[]; classifications: MoveClassification[]; whiteAccuracy: number; blackAccuracy: number } {
  const engine = new AnalysisEngine();
  const sim = cloneStateWithoutHistory(initialState);
  const evals: number[] = [];
  const classifications: MoveClassification[] = [];
  let wAccSum = 0;
  let wCount = 0;
  let bAccSum = 0;
  let bCount = 0;

  const startEval = evaluatePosition(sim);
  evals.push(startEval);

  for (const m of historyMoves) {
    const turn = sim.turn;
    engine.startSession();
    const beforeSnap = engine.analyzeDepth(sim, 2, 1, 14000);
    const bestScore = beforeSnap.evalCp;
    const isBest =
      beforeSnap.bestMove !== null &&
      beforeSnap.bestMove.from.r === m.from.r &&
      beforeSnap.bestMove.from.c === m.from.c &&
      beforeSnap.bestMove.to.r === m.to.r &&
      beforeSnap.bestMove.to.c === m.to.c;

    makeMoveFast(sim, m);
    engine.startSession();
    const afterSnap = engine.analyzeDepth(sim, 1, 1, 8000);
    const afterEval = afterSnap.evalCp;
    evals.push(afterEval);

    const cpLoss = Math.max(0, turn === 'w' ? bestScore - afterEval : afterEval - bestScore);
    const cls = classifyMoveLoss(cpLoss, isBest);
    classifications.push(cls);

    // Chess.com-like accuracy curve
    const moveAcc = Math.max(10, Math.min(100, 103.1668 * Math.exp(-0.004354 * cpLoss) - 3.1669));
    if (turn === 'w') {
      wAccSum += moveAcc;
      wCount++;
    } else {
      bAccSum += moveAcc;
      bCount++;
    }
  }

  return {
    evals,
    classifications,
    whiteAccuracy: wCount ? Math.round((wAccSum / wCount) * 10) / 10 : 100,
    blackAccuracy: bCount ? Math.round((bAccSum / bCount) * 10) / 10 : 100,
  };
}
