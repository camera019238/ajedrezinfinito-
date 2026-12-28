import type {
  CastlingRights,
  Color,
  Coord,
  GameState,
  GameStatus,
  Move,
  Piece,
  PieceType,
} from './types.ts';

export const FILES = 'abcdefghijkl';

export function coordToAlgebraic(coord: Coord, rows: number): string {
  const file = FILES[coord.c] ?? `f${coord.c}`;
  const rank = rows - coord.r;
  return `${file}${rank}`;
}

export function algebraicToCoord(sq: string, rows: number): Coord | null {
  if (!sq || sq.length < 2) return null;
  const fileIdx = FILES.indexOf(sq[0].toLowerCase());
  const rankNum = parseInt(sq.slice(1), 10);
  if (fileIdx === -1 || Number.isNaN(rankNum)) return null;
  return { r: rows - rankNum, c: fileIdx };
}

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function createEmptyBoard(rows: number, cols: number): (Piece | null)[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
}

export function cloneBoard(board: (Piece | null)[][]): (Piece | null)[][] {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

export function isInBounds(r: number, c: number, rows: number, cols: number): boolean {
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

export function boardToPositionKey(state: Pick<GameState, 'board' | 'turn' | 'castling' | 'enPassant' | 'rows' | 'cols'>): string {
  const rowsStr = state.board
    .map((row) => {
      let empty = 0;
      let out = '';
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += empty;
            empty = 0;
          }
          out += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
        }
      }
      if (empty > 0) out += empty;
      return out;
    })
    .join('/');

  let cast = '';
  if (state.castling.wK) cast += 'K';
  if (state.castling.wQ) cast += 'Q';
  if (state.castling.bK) cast += 'k';
  if (state.castling.bQ) cast += 'q';
  if (!cast) cast = '-';

  const ep = state.enPassant ? coordToAlgebraic(state.enPassant, state.rows) : '-';
  return `${rowsStr} ${state.turn} ${cast} ${ep}`;
}

export function stateToFen(state: GameState): string {
  const base = boardToPositionKey(state);
  return `${base} ${state.halfMoveClock} ${state.fullMoveNumber}`;
}

export function parseFen(fen: string, explicitRows?: number, explicitCols?: number): GameState {
  const parts = fen.trim().split(/\s+/);
  const boardPart = parts[0] || '';
  const turn: Color = parts[1] === 'b' ? 'b' : 'w';
  const castPart = parts[2] || '-';
  const epPart = parts[3] || '-';
  const halfMoveClock = Math.max(0, parseInt(parts[4] || '0', 10) || 0);
  const fullMoveNumber = Math.max(1, parseInt(parts[5] || '1', 10) || 1);

  const rowStrings = boardPart.split('/');
  const parsedRows = rowStrings.map((rs) => {
    const row: (Piece | null)[] = [];
    let i = 0;
    while (i < rs.length) {
      const ch = rs[i];
      if (ch >= '0' && ch <= '9') {
        let numStr = ch;
        while (i + 1 < rs.length && rs[i + 1] >= '0' && rs[i + 1] <= '9') {
          i++;
          numStr += rs[i];
        }
        const count = Math.min(12, Math.max(0, parseInt(numStr, 10) || 0));
        for (let k = 0; k < count; k++) row.push(null);
      } else {
        const lower = ch.toLowerCase();
        if ('pnbrqkac'.includes(lower)) {
          row.push({
            type: lower as PieceType,
            color: ch === ch.toUpperCase() ? 'w' : 'b',
          });
        }
      }
      i++;
    }
    return row;
  });

  const inferredRows = Math.max(4, Math.min(12, explicitRows ?? parsedRows.length));
  const maxParsedCols = parsedRows.reduce((m, r) => Math.max(m, r.length), 0);
  const inferredCols = Math.max(4, Math.min(12, explicitCols ?? (maxParsedCols || 8)));

  const board = createEmptyBoard(inferredRows, inferredCols);
  for (let r = 0; r < Math.min(inferredRows, parsedRows.length); r++) {
    const srcRow = parsedRows[r];
    if (!srcRow) continue;
    for (let c = 0; c < Math.min(inferredCols, srcRow.length); c++) {
      board[r][c] = srcRow[c] ?? null;
    }
  }

  const castling: CastlingRights = {
    wK: castPart.includes('K'),
    wQ: castPart.includes('Q'),
    bK: castPart.includes('k'),
    bQ: castPart.includes('q'),
  };

  const enPassant = epPart !== '-' ? algebraicToCoord(epPart, inferredRows) : null;

  const state: GameState = {
    rows: inferredRows,
    cols: inferredCols,
    board,
    turn,
    castling,
    enPassant:
      enPassant && isInBounds(enPassant.r, enPassant.c, inferredRows, inferredCols)
        ? enPassant
        : null,
    halfMoveClock,
    fullMoveNumber,
    history: [],
    status: 'playing',
    winner: null,
    positionCounts: {},
  };

  const key = boardToPositionKey(state);
  state.positionCounts[key] = 1;
  updateGameStatus(state);
  return state;
}

export function createStandardState(): GameState {
  return parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 8, 8);
}

export function findKing(board: (Piece | null)[][], color: Color): Coord | null {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) return { r, c };
    }
  }
  return null;
}

const KNIGHT_OFFSETS: [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const BISHOP_DIRS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ROOK_DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const KING_OFFSETS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function isSquareAttacked(
  board: (Piece | null)[][],
  target: Coord,
  byColor: Color,
  rows: number,
  cols: number,
): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  const pr = target.r + pawnDir;
  for (const dc of [-1, 1]) {
    const pc = target.c + dc;
    if (isInBounds(pr, pc, rows, cols)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight / Archbishop / Chancellor jumps
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const nr = target.r + dr;
    const nc = target.c + dc;
    if (isInBounds(nr, nc, rows, cols)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && (p.type === 'n' || p.type === 'a' || p.type === 'c')) {
        return true;
      }
    }
  }

  // King attacks
  for (const [dr, dc] of KING_OFFSETS) {
    const nr = target.r + dr;
    const nc = target.c + dc;
    if (isInBounds(nr, nc, rows, cols)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'k') return true;
    }
  }

  // Diagonal sliders (Bishop, Queen, Archbishop)
  for (const [dr, dc] of BISHOP_DIRS) {
    let nr = target.r + dr;
    let nc = target.c + dc;
    while (isInBounds(nr, nc, rows, cols)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q' || p.type === 'a')) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Orthogonal sliders (Rook, Queen, Chancellor)
  for (const [dr, dc] of ROOK_DIRS) {
    let nr = target.r + dr;
    let nc = target.c + dc;
    while (isInBounds(nr, nc, rows, cols)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q' || p.type === 'c')) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function isKingInCheck(state: Pick<GameState, 'board' | 'rows' | 'cols'>, color: Color): boolean {
  const king = findKing(state.board, color);
  if (!king) return false;
  return isSquareAttacked(state.board, king, oppositeColor(color), state.rows, state.cols);
}

export function getPseudoLegalMoves(
  state: Pick<GameState, 'board' | 'turn' | 'castling' | 'enPassant' | 'rows' | 'cols'>,
  fromOnly?: Coord,
): Move[] {
  const { board, turn, castling, enPassant, rows, cols } = state;
  const moves: Move[] = [];
  const enemy = oppositeColor(turn);

  const rStart = fromOnly ? fromOnly.r : 0;
  const rEnd = fromOnly ? fromOnly.r : rows - 1;
  const cStart = fromOnly ? fromOnly.c : 0;
  const cEnd = fromOnly ? fromOnly.c : cols - 1;

  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn) continue;
      const from: Coord = { r, c };

      if (piece.type === 'p') {
        const dir = turn === 'w' ? -1 : 1;
        const promoRow = turn === 'w' ? 0 : rows - 1;
        const startRow = turn === 'w' ? rows - 2 : 1;
        const allowDouble = rows >= 6 && r === startRow;

        const r1 = r + dir;
        if (isInBounds(r1, c, rows, cols) && !board[r1][c]) {
          if (r1 === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
              moves.push({ from, to: { r: r1, c }, piece, promotion: promo });
            }
          } else {
            moves.push({ from, to: { r: r1, c }, piece });
            const r2 = r + dir * 2;
            if (allowDouble && isInBounds(r2, c, rows, cols) && !board[r2][c]) {
              moves.push({ from, to: { r: r2, c }, piece });
            }
          }
        }

        // Captures
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!isInBounds(r1, nc, rows, cols)) continue;
          const target = board[r1][nc];
          if (target && target.color === enemy) {
            if (r1 === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
                moves.push({
                  from,
                  to: { r: r1, c: nc },
                  piece,
                  captured: target,
                  promotion: promo,
                });
              }
            } else {
              moves.push({ from, to: { r: r1, c: nc }, piece, captured: target });
            }
          } else if (enPassant && enPassant.r === r1 && enPassant.c === nc) {
            const epCaptured = board[r][nc];
            if (epCaptured && epCaptured.color === enemy && epCaptured.type === 'p') {
              moves.push({
                from,
                to: { r: r1, c: nc },
                piece,
                captured: epCaptured,
                isEnPassant: true,
              });
            }
          }
        }
      } else if (piece.type === 'n' || piece.type === 'a' || piece.type === 'c') {
        for (const [dr, dc] of KNIGHT_OFFSETS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!isInBounds(nr, nc, rows, cols)) continue;
          const target = board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({ from, to: { r: nr, c: nc }, piece, captured: target ?? undefined });
          }
        }
      }

      if (piece.type === 'b' || piece.type === 'q' || piece.type === 'a') {
        for (const [dr, dc] of BISHOP_DIRS) {
          let nr = r + dr;
          let nc = c + dc;
          while (isInBounds(nr, nc, rows, cols)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from, to: { r: nr, c: nc }, piece });
            } else {
              if (target.color === enemy) {
                moves.push({ from, to: { r: nr, c: nc }, piece, captured: target });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }

      if (piece.type === 'r' || piece.type === 'q' || piece.type === 'c') {
        for (const [dr, dc] of ROOK_DIRS) {
          let nr = r + dr;
          let nc = c + dc;
          while (isInBounds(nr, nc, rows, cols)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from, to: { r: nr, c: nc }, piece });
            } else {
              if (target.color === enemy) {
                moves.push({ from, to: { r: nr, c: nc }, piece, captured: target });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }

      if (piece.type === 'k') {
        for (const [dr, dc] of KING_OFFSETS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!isInBounds(nr, nc, rows, cols)) continue;
          const target = board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({ from, to: { r: nr, c: nc }, piece, captured: target ?? undefined });
          }
        }

        // Castling (only on boards with >= 7 cols and when king is on home rank)
        const homeRow = turn === 'w' ? rows - 1 : 0;
        if (cols >= 7 && r === homeRow && !isSquareAttacked(board, from, enemy, rows, cols)) {
          const canK = turn === 'w' ? castling.wK : castling.bK;
          const canQ = turn === 'w' ? castling.wQ : castling.bQ;

          if (canK) {
            const rookCol = findCastlingRookCol(board, homeRow, c, 1, turn);
            if (rookCol !== null && c + 2 < cols) {
              let clear = true;
              for (let x = c + 1; x < rookCol; x++) {
                if (board[homeRow][x]) clear = false;
              }
              if (
                clear &&
                !isSquareAttacked(board, { r: homeRow, c: c + 1 }, enemy, rows, cols) &&
                !isSquareAttacked(board, { r: homeRow, c: c + 2 }, enemy, rows, cols)
              ) {
                moves.push({
                  from,
                  to: { r: homeRow, c: c + 2 },
                  piece,
                  isCastling: 'K',
                });
              }
            }
          }

          if (canQ) {
            const rookCol = findCastlingRookCol(board, homeRow, c, -1, turn);
            if (rookCol !== null && c - 2 >= 0) {
              let clear = true;
              for (let x = c - 1; x > rookCol; x--) {
                if (board[homeRow][x]) clear = false;
              }
              if (
                clear &&
                !isSquareAttacked(board, { r: homeRow, c: c - 1 }, enemy, rows, cols) &&
                !isSquareAttacked(board, { r: homeRow, c: c - 2 }, enemy, rows, cols)
              ) {
                moves.push({
                  from,
                  to: { r: homeRow, c: c - 2 },
                  piece,
                  isCastling: 'Q',
                });
              }
            }
          }
        }
      }
    }
  }

  return moves;
}

function findCastlingRookCol(
  board: (Piece | null)[][],
  row: number,
  kingCol: number,
  dir: 1 | -1,
  color: Color,
): number | null {
  for (let c = kingCol + dir; c >= 0 && c < board[row].length; c += dir) {
    const p = board[row][c];
    if (p) {
      if (p.type === 'r' && p.color === color) return c;
      return null;
    }
  }
  return null;
}

export function applyMoveToBoard(
  board: (Piece | null)[][],
  move: Move,
): (Piece | null)[][] {
  const next = cloneBoard(board);
  const moving: Piece = move.promotion
    ? { type: move.promotion, color: move.piece.color }
    : { ...move.piece };

  next[move.from.r][move.from.c] = null;

  if (move.isEnPassant) {
    next[move.from.r][move.to.c] = null;
  }

  if (move.isCastling) {
    const dir = move.isCastling === 'K' ? 1 : -1;
    const rookCol = findCastlingRookCol(board, move.from.r, move.from.c, dir, move.piece.color);
    if (rookCol !== null) {
      const rook = next[move.from.r][rookCol];
      next[move.from.r][rookCol] = null;
      next[move.from.r][move.to.c - dir] = rook;
    }
  }

  next[move.to.r][move.to.c] = moving;
  return next;
}

export function getLegalMoves(
  state: Pick<GameState, 'board' | 'turn' | 'castling' | 'enPassant' | 'rows' | 'cols'>,
  fromOnly?: Coord,
): Move[] {
  const pseudo = getPseudoLegalMoves(state, fromOnly);
  const { board, rows, cols, turn } = state;
  const kingCoord = findKing(board, turn);
  if (!kingCoord) return pseudo;

  const enemy = oppositeColor(turn);
  const legal: Move[] = [];

  for (let i = 0; i < pseudo.length; i++) {
    const m = pseudo[i];
    if (m.isCastling) {
      // Castling is rare; validate using cloned board
      const nextBoard = applyMoveToBoard(board, m);
      if (!isKingInCheck({ board: nextBoard, rows, cols }, turn)) {
        legal.push(m);
      }
      continue;
    }

    // Zero-allocation in-place make & restore
    const srcPiece = board[m.from.r]?.[m.from.c] ?? null;
    const dstPiece = board[m.to.r]?.[m.to.c] ?? null;
    if (!srcPiece) continue;

    let epPiece: Piece | null = null;
    if (m.isEnPassant) {
      epPiece = board[m.from.r][m.to.c];
      board[m.from.r][m.to.c] = null;
    }

    board[m.from.r][m.from.c] = null;
    board[m.to.r][m.to.c] = m.promotion ? { type: m.promotion, color: turn } : srcPiece;

    const kPos = m.piece.type === 'k' ? m.to : kingCoord;
    const inCheck = isSquareAttacked(board, kPos, enemy, rows, cols);

    // Restore board
    board[m.from.r][m.from.c] = srcPiece;
    board[m.to.r][m.to.c] = dstPiece;
    if (m.isEnPassant) {
      board[m.from.r][m.to.c] = epPiece;
    }

    if (!inCheck) legal.push(m);
  }

  return legal;
}

export function formatMoveSan(
  state: GameState,
  move: Move,
  allLegal?: Move[],
): string {
  if (move.isCastling === 'K') return addCheckSuffix(state, move, 'O-O');
  if (move.isCastling === 'Q') return addCheckSuffix(state, move, 'O-O-O');

  const dest = coordToAlgebraic(move.to, state.rows);
  let san = '';

  if (move.piece.type === 'p') {
    if (move.captured) {
      san += FILES[move.from.c] + 'x';
    }
    san += dest;
    if (move.promotion) {
      san += '=' + move.promotion.toUpperCase();
    }
  } else {
    san += move.piece.type.toUpperCase();
    const legal = allLegal ?? getLegalMoves(state);
    const ambig = legal.filter(
      (m) =>
        m.piece.type === move.piece.type &&
        m.to.r === move.to.r &&
        m.to.c === move.to.c &&
        (m.from.r !== move.from.r || m.from.c !== move.from.c),
    );
    if (ambig.length > 0) {
      const sameFile = ambig.some((m) => m.from.c === move.from.c);
      const sameRank = ambig.some((m) => m.from.r === move.from.r);
      if (!sameFile) {
        san += FILES[move.from.c];
      } else if (!sameRank) {
        san += String(state.rows - move.from.r);
      } else {
        san += coordToAlgebraic(move.from, state.rows);
      }
    }
    if (move.captured) san += 'x';
    san += dest;
  }

  return addCheckSuffix(state, move, san);
}

function addCheckSuffix(state: GameState, move: Move, baseSan: string): string {
  const next = cloneStateWithoutHistory(state);
  stepStateMutate(next, move);
  const enemy = next.turn;
  const inCheck = isKingInCheck(next, enemy);
  if (!inCheck) return baseSan;
  const enemyMoves = getLegalMoves(next);
  return baseSan + (enemyMoves.length === 0 ? '#' : '+');
}

export function cloneStateWithoutHistory(state: GameState): GameState {
  return {
    rows: state.rows,
    cols: state.cols,
    board: cloneBoard(state.board),
    turn: state.turn,
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    halfMoveClock: state.halfMoveClock,
    fullMoveNumber: state.fullMoveNumber,
    history: [],
    status: state.status,
    winner: state.winner,
    positionCounts: { ...state.positionCounts },
  };
}

export function cloneGameState(state: GameState): GameState {
  return {
    ...cloneStateWithoutHistory(state),
    history: state.history.map((h) => ({ ...h, move: { ...h.move } })),
  };
}

function stepStateMutate(state: GameState, move: Move): void {
  const prevTurn = state.turn;
  const movedPiece = move.piece;
  const isCapture = Boolean(move.captured);

  state.board = applyMoveToBoard(state.board, move);

  // Update castling rights
  if (movedPiece.type === 'k') {
    if (prevTurn === 'w') {
      state.castling.wK = false;
      state.castling.wQ = false;
    } else {
      state.castling.bK = false;
      state.castling.bQ = false;
    }
  }
  if (movedPiece.type === 'r') {
    const homeRow = prevTurn === 'w' ? state.rows - 1 : 0;
    if (move.from.r === homeRow) {
      if (move.from.c >= state.cols / 2) {
        if (prevTurn === 'w') state.castling.wK = false;
        else state.castling.bK = false;
      } else {
        if (prevTurn === 'w') state.castling.wQ = false;
        else state.castling.bQ = false;
      }
    }
  }
  if (move.captured?.type === 'r') {
    const enemyHome = prevTurn === 'w' ? 0 : state.rows - 1;
    if (move.to.r === enemyHome) {
      if (move.to.c >= state.cols / 2) {
        if (prevTurn === 'w') state.castling.bK = false;
        else state.castling.wK = false;
      } else {
        if (prevTurn === 'w') state.castling.bQ = false;
        else state.castling.wQ = false;
      }
    }
  }

  // En passant target
  if (movedPiece.type === 'p' && Math.abs(move.to.r - move.from.r) === 2) {
    state.enPassant = {
      r: (move.from.r + move.to.r) / 2,
      c: move.from.c,
    };
  } else {
    state.enPassant = null;
  }

  // Clocks
  if (movedPiece.type === 'p' || isCapture) {
    state.halfMoveClock = 0;
  } else {
    state.halfMoveClock++;
  }
  if (prevTurn === 'b') state.fullMoveNumber++;

  state.turn = oppositeColor(prevTurn);
}

export function isInsufficientMaterial(board: (Piece | null)[][]): boolean {
  const pieces: { piece: Piece; r: number; c: number }[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p) pieces.push({ piece: p, r, c });
    }
  }
  const nonKings = pieces.filter((x) => x.piece.type !== 'k');
  if (nonKings.length === 0) return true;
  if (nonKings.length === 1) {
    const t = nonKings[0].piece.type;
    return t === 'n' || t === 'b';
  }
  if (nonKings.length === 2) {
    const [a, b] = nonKings;
    if (a.piece.type === 'b' && b.piece.type === 'b' && a.piece.color !== b.piece.color) {
      return (a.r + a.c) % 2 === (b.r + b.c) % 2;
    }
  }
  return false;
}

export function updateGameStatus(state: GameState): GameStatus {
  const hasWhiteKing = findKing(state.board, 'w') !== null;
  const hasBlackKing = findKing(state.board, 'b') !== null;

  if (!hasWhiteKing && hasBlackKing) {
    state.status = 'checkmate';
    state.winner = 'b';
    return state.status;
  }
  if (!hasBlackKing && hasWhiteKing) {
    state.status = 'checkmate';
    state.winner = 'w';
    return state.status;
  }

  const legal = getLegalMoves(state);
  const inCheck = isKingInCheck(state, state.turn);

  if (legal.length === 0) {
    if (inCheck) {
      state.status = 'checkmate';
      state.winner = oppositeColor(state.turn);
    } else {
      state.status = 'stalemate';
      state.winner = null;
    }
    return state.status;
  }

  if (hasWhiteKing && hasBlackKing && isInsufficientMaterial(state.board)) {
    state.status = 'draw_insufficient';
    state.winner = null;
    return state.status;
  }

  if (state.halfMoveClock >= 100) {
    state.status = 'draw_50';
    state.winner = null;
    return state.status;
  }

  const key = boardToPositionKey(state);
  if ((state.positionCounts[key] || 0) >= 3) {
    state.status = 'draw_repetition';
    state.winner = null;
    return state.status;
  }

  state.status = inCheck ? 'check' : 'playing';
  state.winner = null;
  return state.status;
}

export function makeMove(
  state: GameState,
  from: Coord,
  to: Coord,
  promotion?: PieceType,
): { state: GameState; move: Move; san: string } | null {
  const allLegal = getLegalMoves(state);
  const match = allLegal.find(
    (m) =>
      m.from.r === from.r &&
      m.from.c === from.c &&
      m.to.r === to.r &&
      m.to.c === to.c &&
      (m.promotion ? m.promotion === (promotion || 'q') : true),
  );
  if (!match) return null;

  const san = formatMoveSan(state, match, allLegal);
  const next = cloneGameState(state);
  stepStateMutate(next, match);

  const key = boardToPositionKey(next);
  next.positionCounts[key] = (next.positionCounts[key] || 0) + 1;
  updateGameStatus(next);

  const moveWithSan: Move = { ...match, san };
  next.history.push({
    move: moveWithSan,
    san,
    fen: stateToFen(next),
    timestamp: Date.now(),
  });

  return { state: next, move: moveWithSan, san };
}

export function makeMoveForced(
  state: GameState,
  from: Coord,
  to: Coord,
  promotion?: PieceType,
): { state: GameState; move: Move; san: string } | null {
  if (from.r === to.r && from.c === to.c) return null;
  if (
    from.r < 0 ||
    from.r >= state.rows ||
    from.c < 0 ||
    from.c >= state.cols ||
    to.r < 0 ||
    to.r >= state.rows ||
    to.c < 0 ||
    to.c >= state.cols
  ) {
    return null;
  }

  // If it happens to be legal, preserve full standard chess rules (castling, en passant, SAN)
  const legalResult = makeMove(state, from, to, promotion);
  if (legalResult) return legalResult;

  const movingPiece = state.board[from.r]?.[from.c];
  if (!movingPiece) return null;

  const next = cloneGameState(state);
  const captured = next.board[to.r]?.[to.c] ?? null;
  const isPawnPromo =
    movingPiece.type === 'p' &&
    ((movingPiece.color === 'w' && to.r === 0) ||
      (movingPiece.color === 'b' && to.r === next.rows - 1));
  const promoType: PieceType | undefined = isPawnPromo ? (promotion || 'q') : undefined;

  next.board[to.r][to.c] = {
    type: promoType ?? movingPiece.type,
    color: movingPiece.color,
  };
  next.board[from.r][from.c] = null;
  next.enPassant = null;

  const wasTurn = next.turn;
  next.turn = oppositeColor(wasTurn);
  if (wasTurn === 'b') next.fullMoveNumber += 1;
  next.halfMoveClock = movingPiece.type === 'p' || captured ? 0 : next.halfMoveClock + 1;

  const key = boardToPositionKey(next);
  next.positionCounts[key] = (next.positionCounts[key] || 0) + 1;
  updateGameStatus(next);

  const piecePrefix = movingPiece.type === 'p' ? '' : movingPiece.type.toUpperCase();
  const toSq = `${FILES[to.c] ?? 'a'}${next.rows - to.r}`;
  const san = `${piecePrefix}${captured ? 'x' : ''}${toSq}${promoType ? `=${promoType.toUpperCase()}` : ''}*`;

  const moveObj: Move = {
    from,
    to,
    piece: movingPiece,
    captured: captured ?? undefined,
    promotion: promoType,
    san,
  };

  next.history.push({
    move: moveObj,
    san,
    fen: stateToFen(next),
    timestamp: Date.now(),
  });

  return { state: next, move: moveObj, san };
}

export function makeMoveFast(state: GameState, move: Move): {
  prevCastling: CastlingRights;
  prevEnPassant: Coord | null;
  prevHalfMove: number;
  prevFullMove: number;
  prevTurn: Color;
  captured: Piece | null;
  epCapturedCoord: Coord | null;
  castlingRookMove: { from: Coord; to: Coord } | null;
  applied: boolean;
} {
  const prevCastling = { ...state.castling };
  const prevEnPassant = state.enPassant ? { ...state.enPassant } : null;
  const prevHalfMove = state.halfMoveClock;
  const prevFullMove = state.fullMoveNumber;
  const prevTurn = state.turn;

  if (
    !isInBounds(move.from.r, move.from.c, state.rows, state.cols) ||
    !isInBounds(move.to.r, move.to.c, state.rows, state.cols) ||
    !state.board[move.from.r]?.[move.from.c]
  ) {
    return {
      prevCastling,
      prevEnPassant,
      prevHalfMove,
      prevFullMove,
      prevTurn,
      captured: null,
      epCapturedCoord: null,
      castlingRookMove: null,
      applied: false,
    };
  }

  const captured = state.board[move.to.r][move.to.c];
  let epCapturedCoord: Coord | null = null;
  let castlingRookMove: { from: Coord; to: Coord } | null = null;

  state.board[move.from.r][move.from.c] = null;
  if (move.isEnPassant && isInBounds(move.from.r, move.to.c, state.rows, state.cols)) {
    epCapturedCoord = { r: move.from.r, c: move.to.c };
    state.board[move.from.r][move.to.c] = null;
  }
  if (move.isCastling) {
    const dir = move.isCastling === 'K' ? 1 : -1;
    const rookCol = findCastlingRookCol(state.board, move.from.r, move.from.c, dir, move.piece.color);
    if (rookCol !== null) {
      const toCol = move.to.c - dir;
      if (isInBounds(move.from.r, toCol, state.rows, state.cols)) {
        castlingRookMove = { from: { r: move.from.r, c: rookCol }, to: { r: move.from.r, c: toCol } };
        state.board[move.from.r][toCol] = state.board[move.from.r][rookCol];
        state.board[move.from.r][rookCol] = null;
      }
    }
  }

  state.board[move.to.r][move.to.c] = move.promotion
    ? { type: move.promotion, color: move.piece.color }
    : move.piece;

  if (move.piece.type === 'k') {
    if (prevTurn === 'w') {
      state.castling.wK = false;
      state.castling.wQ = false;
    } else {
      state.castling.bK = false;
      state.castling.bQ = false;
    }
  }
  if (move.piece.type === 'p' && Math.abs(move.to.r - move.from.r) === 2) {
    state.enPassant = { r: (move.from.r + move.to.r) / 2, c: move.from.c };
  } else {
    state.enPassant = null;
  }
  state.halfMoveClock = move.piece.type === 'p' || captured || move.isEnPassant ? 0 : state.halfMoveClock + 1;
  if (prevTurn === 'b') state.fullMoveNumber++;
  state.turn = oppositeColor(prevTurn);

  return {
    prevCastling,
    prevEnPassant,
    prevHalfMove,
    prevFullMove,
    prevTurn,
    captured,
    epCapturedCoord,
    castlingRookMove,
    applied: true,
  };
}

export function undoMoveFast(
  state: GameState,
  move: Move,
  undo: ReturnType<typeof makeMoveFast>,
): void {
  if (!undo.applied) return;
  state.turn = undo.prevTurn;
  state.castling = undo.prevCastling;
  state.enPassant = undo.prevEnPassant;
  state.halfMoveClock = undo.prevHalfMove;
  state.fullMoveNumber = undo.prevFullMove;

  if (isInBounds(move.from.r, move.from.c, state.rows, state.cols)) {
    state.board[move.from.r][move.from.c] = move.piece;
  }
  if (isInBounds(move.to.r, move.to.c, state.rows, state.cols)) {
    state.board[move.to.r][move.to.c] = undo.captured;
  }

  if (undo.epCapturedCoord && isInBounds(undo.epCapturedCoord.r, undo.epCapturedCoord.c, state.rows, state.cols)) {
    state.board[undo.epCapturedCoord.r][undo.epCapturedCoord.c] = move.captured ?? {
      type: 'p',
      color: oppositeColor(move.piece.color),
    };
  }
  if (undo.castlingRookMove) {
    const { from, to } = undo.castlingRookMove;
    if (isInBounds(from.r, from.c, state.rows, state.cols) && isInBounds(to.r, to.c, state.rows, state.cols)) {
      state.board[from.r][from.c] = state.board[to.r][to.c];
      state.board[to.r][to.c] = null;
    }
  }
}

export function getCapturedPieces(state: GameState): { white: PieceType[]; black: PieceType[]; advantage: number } {
  const vals: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, a: 7, c: 8, k: 0 };
  const white: PieceType[] = [];
  const black: PieceType[] = [];
  let wMat = 0;
  let bMat = 0;

  for (const h of state.history) {
    if (h.move.captured) {
      if (h.move.piece.color === 'w') white.push(h.move.captured.type);
      else black.push(h.move.captured.type);
    }
  }
  for (const row of state.board) {
    for (const p of row) {
      if (!p) continue;
      if (p.color === 'w') wMat += vals[p.type];
      else bMat += vals[p.type];
    }
  }
  const order = (a: PieceType, b: PieceType) => vals[b] - vals[a];
  white.sort(order);
  black.sort(order);
  return { white, black, advantage: wMat - bMat };
}

export function exportPgn(state: GameState, meta?: { white?: string; black?: string; event?: string }): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  let result = '*';
  if (state.status === 'checkmate' || state.status === 'resigned' || state.status === 'timeout') {
    result = state.winner === 'w' ? '1-0' : '0-1';
  } else if (state.status.startsWith('draw') || state.status === 'stalemate') {
    result = '1/2-1/2';
  }

  const headers = [
    `[Event "${meta?.event || 'Partida en Ajedrez Infinito'}"]`,
    `[Site "Ajedrez Infinito"]`,
    `[Date "${dateStr}"]`,
    `[White "${meta?.white || 'Blancas'}"]`,
    `[Black "${meta?.black || 'Negras'}"]`,
    `[BoardSize "${state.cols}x${state.rows}"]`,
    `[Result "${result}"]`,
  ].join('\n');

  const movesText: string[] = [];
  for (let i = 0; i < state.history.length; i += 2) {
    const num = i / 2 + 1;
    const w = state.history[i]?.san ?? '';
    const b = state.history[i + 1]?.san ?? '';
    movesText.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
  }

  return `${headers}\n\n${movesText.join(' ')} ${result}`.trim();
}

export function exportAnnotatedPgn(
  state: GameState,
  annotations: { evalText?: string; symbol?: string; comment?: string }[],
  meta?: { white?: string; black?: string; event?: string; whiteAccuracy?: number; blackAccuracy?: number },
): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  let result = '*';
  if (state.status === 'checkmate' || state.status === 'resigned' || state.status === 'timeout') {
    result = state.winner === 'w' ? '1-0' : '0-1';
  } else if (state.status.startsWith('draw') || state.status === 'stalemate') {
    result = '1/2-1/2';
  }

  const headerLines = [
    `[Event "${meta?.event || 'Revisión — Ajedrez Infinito'}"]`,
    `[Site "Ajedrez Infinito"]`,
    `[Date "${dateStr}"]`,
    `[White "${meta?.white || 'Blancas'}"]`,
    `[Black "${meta?.black || 'Negras'}"]`,
    `[BoardSize "${state.cols}x${state.rows}"]`,
    `[Result "${result}"]`,
  ];
  if (typeof meta?.whiteAccuracy === 'number') headerLines.push(`[WhiteAccuracy "${meta.whiteAccuracy.toFixed(1)}"]`);
  if (typeof meta?.blackAccuracy === 'number') headerLines.push(`[BlackAccuracy "${meta.blackAccuracy.toFixed(1)}"]`);

  const parts: string[] = [];
  for (let i = 0; i < state.history.length; i += 2) {
    const num = i / 2 + 1;
    const w = state.history[i];
    const b = state.history[i + 1];
    const wAnn = annotations[i];
    const bAnn = annotations[i + 1];

    const fmt = (san: string, ann?: { evalText?: string; symbol?: string; comment?: string }) => {
      const sym = ann?.symbol && ann.symbol !== '·' ? ann.symbol : '';
      const bits: string[] = [];
      if (ann?.evalText) bits.push(`[%eval ${ann.evalText}]`);
      if (ann?.comment) bits.push(ann.comment.replace(/[{}]/g, ''));
      const comment = bits.length ? ` { ${bits.join(' ')} }` : '';
      return `${san}${sym}${comment}`;
    };

    if (w) {
      parts.push(`${num}. ${fmt(w.san, wAnn)}`);
      if (b) parts.push(fmt(b.san, bAnn));
    }
  }

  return `${headerLines.join('\n')}\n\n${parts.join(' ')} ${result}`.trim();
}

export function importPgn(pgn: string): { initialState: GameState; finalState: GameState; error?: string; meta: Record<string, string> } {
  const meta: Record<string, string> = {};
  const headerRegex = /^\s*\[(\w+)\s+"([^"]*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(pgn)) !== null) {
    meta[match[1]] = match[2];
  }

  let rows = 8;
  let cols = 8;
  if (meta.BoardSize) {
    const m = meta.BoardSize.match(/(\d+)\s*[xX×]\s*(\d+)/);
    if (m) {
      cols = Math.max(4, Math.min(12, parseInt(m[1], 10) || 8));
      rows = Math.max(4, Math.min(12, parseInt(m[2], 10) || 8));
    }
  }

  const initialFen = meta.FEN?.trim();
  const initialState = initialFen
    ? parseFen(initialFen, rows, cols)
    : createStandardState();

  // Strip headers, comments, nested variations, and NAGs
  let body = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
  body = body.replace(/\{[^}]*\}/g, ' ');
  // Remove parenthesized variations (up to 4 nesting passes)
  for (let pass = 0; pass < 4; pass++) {
    const next = body.replace(/\([^()]*\)/g, ' ');
    if (next === body) break;
    body = next;
  }
  body = body.replace(/\$\d+/g, ' ');
  body = body.replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ');
  body = body.replace(/\d+\.(\.\.)?/g, ' ');

  const tokens = body
    .split(/\s+/)
    .map((t) => t.replace(/[!?]+$/g, '').trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return { initialState, finalState: cloneGameState(initialState), meta, error: 'No se encontraron jugadas válidas en el PGN.' };
  }

  const normalizeSan = (s: string) =>
    s
      .replace(/0-0-0/g, 'O-O-O')
      .replace(/0-0/g, 'O-O')
      .replace(/[+#]+$/g, '')
      .replace(/e\.p\./gi, '');

  let current = cloneGameState(initialState);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const normTok = normalizeSan(tok);
    const legal = getLegalMoves(current);
    const matched = legal.find((m) => {
      const san = formatMoveSan(current, m);
      if (san === tok || normalizeSan(san) === normTok) return true;
      // Fallback UCI notation like e2e4 / e7e8q
      const uci =
        coordToAlgebraic(m.from, current.rows) +
        coordToAlgebraic(m.to, current.rows) +
        (m.promotion ?? '');
      return uci.toLowerCase() === tok.toLowerCase();
    });

    if (!matched) {
      return {
        initialState,
        finalState: current,
        meta,
        error: i === 0
          ? `No se pudo interpretar la jugada «${tok}».`
          : `Se cargaron ${i} jugadas; no se pudo interpretar «${tok}».`,
      };
    }

    const res = makeMove(current, matched.from, matched.to, matched.promotion);
    if (!res) break;
    current = res.state;
  }

  return { initialState, finalState: current, meta };
}

export function replaySanMoves(
  initialFen: string,
  rows: number,
  cols: number,
  movesText: string,
  statusOverride?: GameStatus,
  winnerOverride?: Color | null,
): { initialState: GameState; finalState: GameState } {
  const initialState = parseFen(initialFen, rows, cols);
  let current = cloneGameState(initialState);

  const tokens = movesText
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/[!?]+$/g, '').trim())
    .filter((t) => t.length > 0);

  const normalizeSan = (s: string) =>
    s
      .replace(/0-0-0/g, 'O-O-O')
      .replace(/0-0/g, 'O-O')
      .replace(/[+#]+$/g, '');

  for (const tok of tokens) {
    const normTok = normalizeSan(tok);
    const legal = getLegalMoves(current);
    const matched = legal.find((m) => {
      const san = formatMoveSan(current, m);
      return san === tok || normalizeSan(san) === normTok;
    });
    if (!matched) break;
    const res = makeMove(current, matched.from, matched.to, matched.promotion);
    if (!res) break;
    current = res.state;
  }

  if (statusOverride && statusOverride !== 'playing' && statusOverride !== 'check') {
    current.status = statusOverride;
    current.winner = winnerOverride ?? null;
  }

  return { initialState, finalState: current };
}


