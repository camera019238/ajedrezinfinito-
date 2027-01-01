import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crown, EyeOff } from 'lucide-react';
import { createPortal } from 'react-dom';
import { FILES, findKing, getLegalMoves, isKingInCheck } from '../chess/engine.ts';
import type {
  AnimationStyleId,
  Arrow,
  Color,
  Coord,
  GameState,
  Move,
  MoveClassification,
  Piece,
  PieceSetId,
  PieceType,
  SecretHintStyle,
  VisualSettings,
} from '../chess/types.ts';
import { BOARD_THEMES } from '../chess/types.ts';
import { ChessPiece } from './ChessPiece.tsx';
import { ClassificationIconSvg, PanicFaceSvg } from './SymbolIcons.tsx';

interface SlidingGhostProps {
  piece: Piece;
  fromDr: number;
  fromDc: number;
  toDr: number;
  toDc: number;
  rows: number;
  cols: number;
  durationMs: number;
  styleId: AnimationStyleId;
  pieceSet: PieceSetId;
}

const SlidingGhost: React.FC<SlidingGhostProps> = ({
  piece,
  fromDr,
  fromDc,
  toDr,
  toDc,
  rows,
  cols,
  durationMs,
  styleId,
  pieceSet,
}) => {
  const elRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el || typeof el.animate !== 'function' || styleId === 'none') return;
    const fromX = fromDc * 100;
    const fromY = fromDr * 100;
    const toX = toDc * 100;
    const toY = toDr * 100;
    const midX = (fromX + toX) / 2;
    const midY = (fromY + toY) / 2;

    let keyframes: Keyframe[];
    let easing = 'cubic-bezier(0.18, 0.88, 0.25, 1)';
    let duration = Math.max(40, durationMs);

    switch (styleId) {
      case 'snappy':
        duration = Math.max(35, Math.round(durationMs * 0.65));
        easing = 'cubic-bezier(0.2, 0.95, 0.3, 1)';
        keyframes = [
          { transform: `translate3d(${fromX}%, ${fromY}%, 0)` },
          { transform: `translate3d(${toX}%, ${toY}%, 0)` },
        ];
        break;
      case 'arc':
        easing = 'cubic-bezier(0.25, 0.8, 0.3, 1)';
        keyframes = [
          { transform: `translate3d(${fromX}%, ${fromY}%, 0) scale(1)`, offset: 0 },
          { transform: `translate3d(${midX}%, ${midY - 26}%, 0) scale(1.22)`, offset: 0.48 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) scale(1)`, offset: 1 },
        ];
        break;
      case 'spring':
        duration = Math.max(120, Math.round(durationMs * 1.2));
        easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
        keyframes = [
          { transform: `translate3d(${fromX}%, ${fromY}%, 0) scale(0.95)`, offset: 0 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) scale(1.14)`, offset: 0.65 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) scale(0.96)`, offset: 0.84 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) scale(1)`, offset: 1 },
        ];
        break;
      case 'fade':
        easing = 'cubic-bezier(0.4, 0, 0.2, 1)';
        keyframes = [
          { transform: `translate3d(${fromX}%, ${fromY}%, 0) scale(1)`, opacity: 0.95, offset: 0 },
          { transform: `translate3d(${fromX}%, ${fromY}%, 0) scale(0.55)`, opacity: 0, offset: 0.42 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) scale(1.18)`, opacity: 0.2, offset: 0.52 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) scale(1)`, opacity: 1, offset: 1 },
        ];
        break;
      case 'flip':
        duration = Math.max(110, Math.round(durationMs * 1.15));
        easing = 'cubic-bezier(0.25, 0.85, 0.35, 1)';
        keyframes = [
          { transform: `translate3d(${fromX}%, ${fromY}%, 0) perspective(360px) rotateY(0deg) scale(1)`, offset: 0 },
          { transform: `translate3d(${midX}%, ${midY - 10}%, 0) perspective(360px) rotateY(180deg) scale(1.16)`, offset: 0.5 },
          { transform: `translate3d(${toX}%, ${toY}%, 0) perspective(360px) rotateY(360deg) scale(1)`, offset: 1 },
        ];
        break;
      case 'smooth':
      default:
        keyframes = [
          { transform: `translate3d(${fromX}%, ${fromY}%, 0)` },
          { transform: `translate3d(${toX}%, ${toY}%, 0)` },
        ];
        break;
    }

    const anim = el.animate(keyframes, {
      duration,
      easing,
      fill: 'forwards',
    });
    return () => {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    };
  }, [fromDr, fromDc, toDr, toDc, durationMs, styleId]);

  return (
    <div
      ref={elRef}
      className="absolute top-0 left-0 pointer-events-none z-25 flex items-center justify-center will-change-transform"
      style={{
        width: `${100 / cols}%`,
        height: `${100 / rows}%`,
        transform: `translate3d(${toDc * 100}%, ${toDr * 100}%, 0)`,
      }}
    >
      <div className="w-[86%] h-[86%]">
        <ChessPiece type={piece.type} color={piece.color} pieceSet={pieceSet} />
      </div>
    </div>
  );
};

interface ChessBoardProps {
  state: GameState;
  settings: VisualSettings;
  flipped?: boolean;
  interactive?: boolean;
  allowedColor?: Color | 'both' | 'none';
  bestMove?: Move | null;
  lastMove?: Move | null;
  customArrows?: Arrow[];
  onMove?: (from: Coord, to: Coord, promotion?: PieceType) => void;
  onArrowsChange?: (arrows: Arrow[]) => void;
  editorMode?: boolean;
  editorBrush?: Piece | 'erase';
  onEditorSquareClick?: (coord: Coord) => void;
  drawMode?: boolean;
  evalCp?: number;
  evalMate?: number | null;
  moveBadge?: { coord: Coord; symbol: string; bg: string; title?: string; classification?: MoveClassification } | null;
  secretHint?: {
    from: Coord;
    to: Coord;
    style: SecretHintStyle;
    intensity: 1 | 2 | 3;
  } | null;
  secretEvalText?: string | null;
  allowIllegalMoves?: boolean;
  nuclearBlast?: { at: Coord; key: number } | null;
  laserBeam?: { at: Coord; key: number } | null;
  laserMode?: boolean;
  laserSniperActive?: boolean;
  onLaserClick?: (coord: Coord) => void;
  quantumKingActive?: boolean;
  clickPromoteActive?: boolean;
  onTransmutePiece?: (coord: Coord) => void;
  rivalPanicText?: string | null;
  boardShakeKey?: number;
  summoningPiece?: PieceType | null;
  onSummonDrop?: (coord: Coord) => void;
  hiddenSquareKeys?: string[];
  cloakedSquareKeys?: string[];
  secretFilter?: 'none' | 'matrix' | 'disco' | 'retro';
  confettiKey?: number | null;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  state,
  settings,
  flipped = false,
  interactive = true,
  allowedColor = 'both',
  bestMove = null,
  lastMove = null,
  customArrows = [],
  onMove,
  onArrowsChange,
  editorMode = false,
  editorBrush = 'erase',
  onEditorSquareClick,
  drawMode = false,
  evalCp = 0,
  evalMate = null,
  moveBadge = null,
  secretHint = null,
  secretEvalText = null,
  allowIllegalMoves = false,
  nuclearBlast = null,
  laserBeam = null,
  laserMode = false,
  laserSniperActive = false,
  onLaserClick,
  quantumKingActive = false,
  clickPromoteActive = false,
  onTransmutePiece,
  rivalPanicText = null,
  boardShakeKey = 0,
  summoningPiece = null,
  onSummonDrop,
  hiddenSquareKeys = [],
  cloakedSquareKeys = [],
  secretFilter = 'none',
  confettiKey = null,
}) => {
  const { rows, cols, board, turn } = state;
  const hiddenSquareSet = useMemo(() => new Set(hiddenSquareKeys), [hiddenSquareKeys]);
  const cloakedSquareSet = useMemo(() => new Set(cloakedSquareKeys), [cloakedSquareKeys]);
  const isDrawResult =
    state.status === 'stalemate' ||
    state.status === 'draw_50' ||
    state.status === 'draw_repetition' ||
    state.status === 'draw_insufficient' ||
    state.status === 'draw_agreed';
  const showCheckmateKingBadges = state.status === 'checkmate' && !allowIllegalMoves;
  const checkmateWinnerColor: Color | null =
    state.status === 'checkmate'
      ? (state.winner ?? (state.turn === 'w' ? 'b' : 'w'))
      : null;
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [selected, setSelected] = useState<Coord | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<Coord | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [dragBoardSize, setDragBoardSize] = useState<{ width: number; height: number } | null>(null);
  const [hoverCoord, setHoverCoord] = useState<Coord | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Coord;
    to: Coord;
    color: Color;
  } | null>(null);
  const [rightDragStart, setRightDragStart] = useState<Coord | null>(null);
  const [highlights, setHighlights] = useState<Record<string, string>>({});
  const [captureBurstKey, setCaptureBurstKey] = useState<string | null>(null);
  const [slidingPieces, setSlidingPieces] = useState<
    {
      id: string;
      piece: Piece;
      from: Coord;
      to: Coord;
    }[]
  >([]);
  const [fadingCapture, setFadingCapture] = useState<{
    id: string;
    piece: Piece;
    at: Coord;
  } | null>(null);

  const prevHistoryLenRef = useRef(state.history.length);
  const prevBoardRef = useRef<(Piece | null)[][]>(state.board);
  const prevDimsRef = useRef({ rows, cols });
  const lastDraggedMoveKeyRef = useRef<string | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const dragStartClientRef = useRef<{ x: number; y: number } | null>(null);
  const dragPointerTypeRef = useRef<string>('mouse');
  const hasDraggedRef = useRef(false);
  const lastDragHoverRef = useRef<Coord | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragPointRef = useRef<{ x: number; y: number } | null>(null);
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset transient selection/drag state if dimensions or editor mode change
  React.useEffect(() => {
    setSelected(null);
    setDraggingFrom(null);
    setIsDragActive(false);
    hasDraggedRef.current = false;
    lastDragHoverRef.current = null;
    setDragBoardSize(null);
    setHoverCoord(null);
    setPendingPromotion(null);
    setRightDragStart(null);
    setHighlights({});
    setSlidingPieces([]);
    setFadingCapture(null);
    prevBoardRef.current = state.board;
    prevDimsRef.current = { rows, cols };
  }, [rows, cols, editorMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup timers on unmount
  React.useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) cancelAnimationFrame(dragRafRef.current);
      if (slideTimerRef.current !== null) clearTimeout(slideTimerRef.current);
    };
  }, []);

  const getDragTargetPoint = (clientX: number, clientY: number) => {
    const isTouch = dragPointerTypeRef.current === 'touch';
    const scale = isTouch ? 1.18 : 1.12;
    return { x: clientX, y: clientY, scale };
  };

  // Position ghost immediately once an actual drag becomes active before first paint
  useLayoutEffect(() => {
    if (!isDragActive) return;
    const ghost = dragGhostRef.current;
    const raw = pendingDragPointRef.current ?? dragStartClientRef.current;
    if (ghost && raw) {
      const target = getDragTargetPoint(raw.x, raw.y);
      ghost.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) translate(-50%, -50%) scale(${target.scale})`;
      const nextHover = clientToCoord(target.x, target.y);
      lastDragHoverRef.current = nextHover;
      setHoverCoord(nextHover);
    }
  }, [isDragActive, dragBoardSize, rows]); // eslint-disable-line react-hooks/exhaustive-deps

  // Global safety cleanup so a dragged piece can never get stuck floating
  React.useEffect(() => {
    if (!draggingFrom && !rightDragStart) return;
    const clearDrag = () => {
      setDraggingFrom(null);
      setIsDragActive(false);
      hasDraggedRef.current = false;
      lastDragHoverRef.current = null;
      setDragBoardSize(null);
      setHoverCoord(null);
      setRightDragStart(null);
      dragStartClientRef.current = null;
      pendingDragPointRef.current = null;
    };
    window.addEventListener('blur', clearDrag);
    window.addEventListener('pointercancel', clearDrag);
    return () => {
      window.removeEventListener('blur', clearDrag);
      window.removeEventListener('pointercancel', clearDrag);
    };
  }, [draggingFrom, rightDragStart]);

  // Instant GPU Web Animations API sliding (zero rAF hesitation!)
  useLayoutEffect(() => {
    const prevLen = prevHistoryLenRef.current;
    const prevBoard = prevBoardRef.current;
    const sameDims = prevDimsRef.current.rows === rows && prevDimsRef.current.cols === cols;
    const currLen = state.history.length;

    prevHistoryLenRef.current = currLen;
    prevBoardRef.current = state.board;
    prevDimsRef.current = { rows, cols };

    if (editorMode || !sameDims) return;

    const animMs = settings.animationMs;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const lastEntry = currLen > 0 ? state.history[currLen - 1] : null;

    if (currLen > prevLen && lastEntry?.move.captured && settings.showCaptureBurst) {
      const key = `${lastEntry.move.to.r}-${lastEntry.move.to.c}-${currLen}`;
      setCaptureBurstKey(key);
      setTimeout(() => {
        setCaptureBurstKey((prev) => (prev === key ? null : prev));
      }, Math.max(160, animMs + 200));
    }

    const animStyle: AnimationStyleId = settings.animationStyle || 'smooth';
    if (animMs <= 0 || animStyle === 'none' || prefersReduced) {
      setSlidingPieces([]);
      setFadingCapture(null);
      return;
    }

    const anims: { id: string; piece: Piece; from: Coord; to: Coord }[] = [];
    let fadeCap: { id: string; piece: Piece; at: Coord } | null = null;
    const stamp = `${currLen}-${Date.now()}`;

    if (currLen === prevLen + 1 && lastEntry) {
      const m = lastEntry.move;
      const moveKey = `${m.from.r},${m.from.c}->${m.to.r},${m.to.c}`;
      const wasDragged = lastDraggedMoveKeyRef.current === moveKey;
      lastDraggedMoveKeyRef.current = null;

      const destPiece =
        state.board[m.to.r]?.[m.to.c] ??
        (m.promotion ? { type: m.promotion, color: m.piece.color } : m.piece);

      if (!wasDragged) {
        anims.push({
          id: `main-${stamp}`,
          piece: destPiece,
          from: m.from,
          to: m.to,
        });
      }

      if (m.captured) {
        const capAt = m.isEnPassant ? { r: m.from.r, c: m.to.c } : m.to;
        fadeCap = {
          id: `cap-${stamp}`,
          piece: m.captured,
          at: capAt,
        };
      }

      if (m.isCastling) {
        const rowNow = state.board[m.from.r];
        const rowPrev = prevBoard[m.from.r];
        if (rowNow && rowPrev) {
          let rookFromCol = -1;
          let rookToCol = -1;
          for (let c = 0; c < cols; c++) {
            const pPrev = rowPrev[c];
            const pNow = rowNow[c];
            if (pPrev?.type === 'r' && pPrev.color === m.piece.color && (!pNow || pNow.type !== 'r' || pNow.color !== m.piece.color)) {
              rookFromCol = c;
            }
            if (pNow?.type === 'r' && pNow.color === m.piece.color && (!pPrev || pPrev.type !== 'r' || pPrev.color !== m.piece.color)) {
              rookToCol = c;
            }
          }
          if (rookFromCol >= 0 && rookToCol >= 0) {
            anims.push({
              id: `rook-${stamp}`,
              piece: { type: 'r', color: m.piece.color },
              from: { r: m.from.r, c: rookFromCol },
              to: { r: m.from.r, c: rookToCol },
            });
          }
        }
      }
    } else if (currLen !== prevLen) {
      const removed: { piece: Piece; coord: Coord }[] = [];
      const added: { piece: Piece; coord: Coord }[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const pOld = prevBoard[r]?.[c] ?? null;
          const pNew = state.board[r]?.[c] ?? null;
          if (pOld && (!pNew || pOld.type !== pNew.type || pOld.color !== pNew.color)) {
            removed.push({ piece: pOld, coord: { r, c } });
          }
          if (pNew && (!pOld || pOld.type !== pNew.type || pOld.color !== pNew.color)) {
            added.push({ piece: pNew, coord: { r, c } });
          }
        }
      }
      if (added.length <= 2 && removed.length <= 2) {
        const used = new Set<number>();
        added.forEach((a, aIdx) => {
          const matchIdx = removed.findIndex(
            (rem, rIdx) => !used.has(rIdx) && rem.piece.color === a.piece.color && rem.piece.type === a.piece.type,
          );
          if (matchIdx >= 0) {
            used.add(matchIdx);
            anims.push({
              id: `step-${aIdx}-${stamp}`,
              piece: a.piece,
              from: removed[matchIdx].coord,
              to: a.coord,
            });
          }
        });
      }
    }

    if (anims.length === 0 && !fadeCap) return;

    if (slideTimerRef.current !== null) clearTimeout(slideTimerRef.current);

    setFadingCapture(fadeCap);
    setSlidingPieces(anims);

    slideTimerRef.current = setTimeout(() => {
      setSlidingPieces([]);
      setFadingCapture(null);
    }, Math.round(animMs * (settings.animationStyle === 'spring' || settings.animationStyle === 'flip' ? 1.25 : 1)) + 30);
  }, [
    state.board,
    state.history,
    rows,
    cols,
    editorMode,
    settings.animationMs,
    settings.animationStyle,
    settings.showCaptureBurst,
  ]);

  const theme = useMemo(() => {
    if (settings.boardTheme === 'custom') {
      return {
        light: settings.customLightSquare,
        dark: settings.customDarkSquare,
        frame: settings.customFrameColor,
        highlight: settings.customHighlightColor,
        coordLight: settings.customDarkSquare,
        coordDark: settings.customLightSquare,
      };
    }
    return BOARD_THEMES[settings.boardTheme] ?? BOARD_THEMES.emerald;
  }, [settings]);

  const allLegal = useMemo(() => {
    if (editorMode || !interactive) return [];
    if (allowedColor === 'none') return [];
    if (allowedColor !== 'both' && allowedColor !== turn) return [];
    return getLegalMoves(state);
  }, [state, editorMode, interactive, allowedColor, turn]);

  const selectedMoves = useMemo(() => {
    if (!selected) return [];
    return allLegal.filter((m) => m.from.r === selected.r && m.from.c === selected.c);
  }, [allLegal, selected]);

  const checkedKing = useMemo(() => {
    if (!settings.showCheckPulse) return null;
    if (isKingInCheck(state, turn)) {
      return findKing(board, turn);
    }
    return null;
  }, [state, board, turn, settings.showCheckPulse]);

  const effectiveLastMove = lastMove ?? (state.history.length ? state.history[state.history.length - 1].move : null);

  const clientToCoord = (clientX: number, clientY: number): Coord | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
    const dc = Math.floor((x / rect.width) * cols);
    const dr = Math.floor((y / rect.height) * rows);
    return {
      r: flipped ? rows - 1 - dr : dr,
      c: flipped ? cols - 1 - dc : dc,
    };
  };

  const coordToCenterPct = (coord: Coord): { x: number; y: number } => {
    const dr = flipped ? rows - 1 - coord.r : coord.r;
    const dc = flipped ? cols - 1 - coord.c : coord.c;
    return {
      x: ((dc + 0.5) / cols) * 100,
      y: ((dr + 0.5) / rows) * 100,
    };
  };

  const tryExecuteMove = (from: Coord, to: Coord, fromDrag = false) => {
    const candidates = allLegal.filter(
      (m) => m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c,
    );
    if (candidates.length > 0) {
      const isPromo = candidates.some((m) => Boolean(m.promotion));
      if (isPromo && !settings.autoQueen) {
        setPendingPromotion({ from, to, color: turn });
        setSelected(null);
        return true;
      }
      onMove?.(from, to, isPromo ? 'q' : undefined);
      setSelected(null);
      return true;
    }

    if (quantumKingActive) {
      const movingPiece = board[from.r]?.[from.c];
      if (movingPiece && movingPiece.type === 'k' && !board[to.r]?.[to.c]) {
        onMove?.(from, to);
        setSelected(null);
        return true;
      }
    }

    if (allowIllegalMoves && (from.r !== to.r || from.c !== to.c)) {
      const movingPiece = board[from.r]?.[from.c];
      const targetPiece = board[to.r]?.[to.c];
      if (!movingPiece) return false;
      // On click (not drag), clicking another friendly piece re-selects it instead of capturing it
      if (!fromDrag && targetPiece && targetPiece.color === movingPiece.color) {
        return false;
      }
      const isPawnPromo =
        movingPiece.type === 'p' &&
        ((movingPiece.color === 'w' && to.r === 0) ||
          (movingPiece.color === 'b' && to.r === rows - 1));
      if (isPawnPromo && !settings.autoQueen) {
        setPendingPromotion({ from, to, color: movingPiece.color });
        setSelected(null);
        return true;
      }
      onMove?.(from, to, isPawnPromo ? 'q' : undefined);
      setSelected(null);
      return true;
    }

    return false;
  };

  const toggleArrow = (from: Coord, to: Coord) => {
    if (!onArrowsChange) return;
    if (from.r === to.r && from.c === to.c) {
      const k = `${from.r}-${from.c}`;
      setHighlights((prev) => {
        const next = { ...prev };
        if (next[k]) delete next[k];
        else next[k] = 'rgba(234, 88, 12, 0.48)';
        return next;
      });
      return;
    }
    const existingIdx = customArrows.findIndex(
      (a) => a.from.r === from.r && a.from.c === from.c && a.to.r === to.r && a.to.c === to.c,
    );
    if (existingIdx >= 0) {
      onArrowsChange(customArrows.filter((_, i) => i !== existingIdx));
    } else {
      onArrowsChange([...customArrows, { from, to, color: '#ea580c' }]);
    }
  };

  const handlePointerDown = (e: React.PointerEvent, coord: Coord) => {
    if (coord.r < 0 || coord.r >= board.length || coord.c < 0 || coord.c >= (board[coord.r]?.length ?? 0)) {
      return;
    }

    if (e.button === 2 || drawMode) {
      e.preventDefault();
      setRightDragStart(coord);
      return;
    }

    if (laserMode || (laserSniperActive && (e.altKey || e.shiftKey))) {
      e.preventDefault();
      onLaserClick?.(coord);
      return;
    }

    if (summoningPiece) {
      e.preventDefault();
      if (!board[coord.r]?.[coord.c]) {
        onSummonDrop?.(coord);
        return;
      }
    }

    if (editorMode) {
      e.preventDefault();
      onEditorSquareClick?.(coord);
      return;
    }

    if (!interactive) return;

    // Clear right-click annotations on normal click
    if (Object.keys(highlights).length > 0) setHighlights({});
    if (customArrows.length > 0 && onArrowsChange) onArrowsChange([]);

    const isHiddenPiece = hiddenSquareSet.has(`${coord.r},${coord.c}`);
    const piece = isHiddenPiece ? null : (board[coord.r]?.[coord.c] ?? null);
    const canPickPiece = allowIllegalMoves
      ? Boolean(piece)
      : piece &&
        piece.color === turn &&
        (allowedColor === 'both' || allowedColor === piece.color);

    if (selected) {
      if (selected.r === coord.r && selected.c === coord.c) {
        setSelected(null);
        return;
      }
      const moved = tryExecuteMove(selected, coord, false);
      if (moved) return;
    }

    if (canPickPiece) {
      setSelected(coord);
      setDraggingFrom(coord);
      setIsDragActive(false);
      hasDraggedRef.current = false;
      dragPointerTypeRef.current = e.pointerType || 'mouse';
      dragStartClientRef.current = { x: e.clientX, y: e.clientY };
      pendingDragPointRef.current = { x: e.clientX, y: e.clientY };
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        setDragBoardSize({ width: rect.width, height: rect.height });
      }
      try {
        boardRef.current?.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture errors on touch devices
      }
    } else {
      setSelected(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingFrom) {
      pendingDragPointRef.current = { x: e.clientX, y: e.clientY };
      if (!hasDraggedRef.current) {
        const start = dragStartClientRef.current;
        if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) {
          return;
        }
        hasDraggedRef.current = true;
        setIsDragActive(true);
      }
      const target = getDragTargetPoint(e.clientX, e.clientY);
      const ghost = dragGhostRef.current;
      if (ghost) {
        ghost.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) translate(-50%, -50%) scale(${target.scale})`;
      }
      if (dragRafRef.current === null) {
        dragRafRef.current = requestAnimationFrame(() => {
          dragRafRef.current = null;
          const pt = pendingDragPointRef.current;
          if (pt) {
            const nextHover = clientToCoord(pt.x, pt.y);
            lastDragHoverRef.current = nextHover;
            setHoverCoord((prev) =>
              prev?.r === nextHover?.r && prev?.c === nextHover?.c ? prev : nextHover,
            );
          }
        });
      }
    } else if (editorMode && e.buttons === 1) {
      const coord = clientToCoord(e.clientX, e.clientY);
      if (coord) onEditorSquareClick?.(coord);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    try {
      if (boardRef.current?.hasPointerCapture?.(e.pointerId)) {
        boardRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }

    if (rightDragStart) {
      const endCoord = clientToCoord(e.clientX, e.clientY);
      if (endCoord) {
        if (
          clickPromoteActive &&
          onTransmutePiece &&
          endCoord.r === rightDragStart.r &&
          endCoord.c === rightDragStart.c &&
          board[endCoord.r]?.[endCoord.c]
        ) {
          onTransmutePiece(endCoord);
        } else {
          toggleArrow(rightDragStart, endCoord);
        }
      }
      setRightDragStart(null);
      return;
    }

    if (draggingFrom) {
      const didDrag = hasDraggedRef.current;
      if (didDrag) {
        const dropCoord = clientToCoord(e.clientX, e.clientY);
        if (dropCoord && (dropCoord.r !== draggingFrom.r || dropCoord.c !== draggingFrom.c)) {
          lastDraggedMoveKeyRef.current = `${draggingFrom.r},${draggingFrom.c}->${dropCoord.r},${dropCoord.c}`;
          const moved = tryExecuteMove(draggingFrom, dropCoord, true);
          if (!moved) {
            lastDraggedMoveKeyRef.current = null;
          }
        }
      }
      setDraggingFrom(null);
      setIsDragActive(false);
      hasDraggedRef.current = false;
      lastDragHoverRef.current = null;
      setDragBoardSize(null);
      setHoverCoord(null);
      dragStartClientRef.current = null;
      pendingDragPointRef.current = null;
    }
  };

  // Evaluation bar height percentage (White advantage)
  const whiteEvalPct = useMemo(() => {
    if (evalMate !== null) {
      return evalMate > 0 ? 100 : evalMate < 0 ? 0 : 50;
    }
    // Smooth sigmoid mapping centipawns -> 2..98%
    const winProb = 50 + 50 * Math.tanh(evalCp / 450);
    return Math.max(3, Math.min(97, winProb));
  }, [evalCp, evalMate]);

  const visualRows = useMemo(() => {
    const arr = Array.from({ length: rows }, (_, i) => i);
    return flipped ? arr.reverse() : arr;
  }, [rows, flipped]);

  const visualCols = useMemo(() => {
    const arr = Array.from({ length: cols }, (_, i) => i);
    return flipped ? arr.reverse() : arr;
  }, [cols, flipped]);

  const allArrows: Arrow[] = useMemo(() => {
    const list: Arrow[] = [...customArrows];
    if (settings.showBestMoveArrow && bestMove && !editorMode) {
      list.push({ from: bestMove.from, to: bestMove.to, color: '#157347' });
    }
    return list;
  }, [customArrows, bestMove, settings.showBestMoveArrow, editorMode]);

  const draggedPiece =
    draggingFrom &&
    draggingFrom.r >= 0 &&
    draggingFrom.r < board.length &&
    draggingFrom.c >= 0 &&
    draggingFrom.c < (board[draggingFrom.r]?.length ?? 0)
      ? board[draggingFrom.r][draggingFrom.c]
      : null;
  const aspectRatio = `${cols} / ${rows}`;

  return (
    <div className="flex items-stretch gap-1 sm:gap-2 w-full select-none touch-none">
      {/* Evaluation Bar */}
      {settings.showEvalBar && !editorMode && (
        <div
          className="relative w-2.5 sm:w-4 rounded-sm overflow-hidden shrink-0 border border-black/15 dark:border-white/15 bg-neutral-900"
          title="Evaluación del motor"
          aria-label="Barra de evaluación"
        >
          <div
            className="absolute left-0 right-0 bg-[#f4f3ef] transition-all duration-300 ease-out"
            style={{
              height: `${whiteEvalPct}%`,
              bottom: flipped ? undefined : 0,
              top: flipped ? 0 : undefined,
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-px bg-emerald-600/50" />
        </div>
      )}

      {/* Board Frame */}
      <div
        className={`relative flex-1 min-w-0 p-0.5 sm:p-2 shadow-[0_10px_30px_rgba(0,0,0,0.16)] transition-all duration-200 ${
          boardShakeKey ? 'anim-board-shake' : ''
        } ${
          secretFilter === 'matrix'
            ? 'board-secret-matrix'
            : secretFilter === 'disco'
              ? 'board-secret-disco'
              : secretFilter === 'retro'
                ? 'board-secret-retro'
                : ''
        }`}
        style={{
          backgroundColor: theme.frame,
          borderRadius: `${settings.boardRadius}px`,
          ['--chess-anim-ms' as string]: `${settings.animationMs}ms`,
        }}
      >
        <div
          ref={boardRef}
          className={`relative w-full overflow-hidden ${
            laserMode ? 'cursor-crosshair' : summoningPiece ? 'cursor-copy' : ''
          }`}
          style={{
            aspectRatio,
            borderRadius: `${Math.max(0, settings.boardRadius - 5)}px`,
            display: 'grid',
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
          onContextMenu={(e) => e.preventDefault()}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            setDraggingFrom(null);
            setDragBoardSize(null);
            setHoverCoord(null);
            setRightDragStart(null);
            dragStartClientRef.current = null;
          }}
        >
          {visualRows.map((r, vrIdx) =>
            visualCols.map((c, vcIdx) => {
              const isLight = (r + c) % 2 === 0;
              const sqKey = `${r},${c}`;
              const isHiddenPiece = hiddenSquareSet.has(sqKey);
              const isCloakedPiece = !isHiddenPiece && cloakedSquareSet.has(sqKey);
              const piece = isHiddenPiece ? null : (board[r]?.[c] ?? null);
              const isSelected = selected?.r === r && selected?.c === c;
              const isLastFrom =
                settings.showLastMove &&
                !hiddenSquareSet.has(`${effectiveLastMove?.from.r},${effectiveLastMove?.from.c}`) &&
                effectiveLastMove?.from.r === r &&
                effectiveLastMove?.from.c === c;
              const isLastTo =
                settings.showLastMove &&
                !hiddenSquareSet.has(`${effectiveLastMove?.to.r},${effectiveLastMove?.to.c}`) &&
                effectiveLastMove?.to.r === r &&
                effectiveLastMove?.to.c === c;
              const isChecked = checkedKing?.r === r && checkedKing?.c === c && !showCheckmateKingBadges;
              const isLegalTarget =
                settings.showLegalMoves &&
                selectedMoves.some((m) => m.to.r === r && m.to.c === c);
              const isHover = hoverCoord?.r === r && hoverCoord?.c === c && draggingFrom !== null;
              const highlightColor = highlights[`${r}-${c}`];
              const isBeingDragged = isDragActive && draggingFrom?.r === r && draggingFrom?.c === c;
              const showBurst =
                captureBurstKey !== null &&
                effectiveLastMove?.to.r === r &&
                effectiveLastMove?.to.c === c;

              const fileLabel = vrIdx === rows - 1 ? FILES[c] : null;
              const rankLabel = vcIdx === 0 ? String(rows - r) : null;

              const isWinnerKingSquare =
                showCheckmateKingBadges &&
                checkmateWinnerColor !== null &&
                piece?.type === 'k' &&
                piece.color === checkmateWinnerColor;
              const isMatedKingSquare =
                showCheckmateKingBadges &&
                checkmateWinnerColor !== null &&
                piece?.type === 'k' &&
                piece.color !== checkmateWinnerColor;

              return (
                <div
                  key={`${r}-${c}`}
                  className={`relative flex items-center justify-center ${
                    isChecked
                      ? 'anim-check-pulse'
                      : isWinnerKingSquare
                        ? 'anim-victory-king-glow'
                        : isMatedKingSquare
                          ? 'anim-defeat-king-pulse'
                          : ''
                  } ${editorMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
                  style={{
                    backgroundColor: isLight ? theme.light : theme.dark,
                  }}
                  onPointerDown={(e) => handlePointerDown(e, { r, c })}
                  data-square={`${FILES[c]}${rows - r}`}
                >
                  {(isLastFrom || isLastTo || isSelected) && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        backgroundColor: theme.highlight,
                        opacity: isSelected ? 0.92 : 0.72,
                      }}
                    />
                  )}

                  {highlightColor && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: highlightColor }}
                    />
                  )}

                  {isHover && (
                    <div className="absolute inset-0 pointer-events-none ring-[4px] ring-inset ring-white bg-white/20 z-20" />
                  )}

                  {/* Capture burst ripple */}
                  {showBurst && (
                    <div
                      key={captureBurstKey}
                      className="absolute inset-1 rounded-full border-4 border-amber-300/90 pointer-events-none anim-capture-burst"
                    />
                  )}

                  {/* Coordinates */}
                  {settings.showCoordinates && rankLabel && (
                    <span
                      className="absolute top-0.5 left-1 text-[9px] sm:text-[10px] font-semibold leading-none pointer-events-none"
                      style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                    >
                      {rankLabel}
                    </span>
                  )}
                  {settings.showCoordinates && fileLabel && (
                    <span
                      className="absolute bottom-0.5 right-1 text-[9px] sm:text-[10px] font-semibold leading-none pointer-events-none"
                      style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                    >
                      {fileLabel}
                    </span>
                  )}

                  {/* Piece */}
                  {piece &&
                    !isBeingDragged &&
                    !slidingPieces.some((sp) => sp.to.r === r && sp.to.c === c) && (
                      <div
                        className={`relative z-10 w-[86%] h-[86%] pointer-events-none ${
                          isCloakedPiece ? 'opacity-70 ring-1 ring-dashed ring-emerald-500/80 rounded-full' : ''
                        }`}
                      >
                        <ChessPiece type={piece.type} color={piece.color} pieceSet={settings.pieceSet} />
                      </div>
                    )}

                  {/* Subtle owner indicator for reserve piece hidden from opponent until moved */}
                  {isCloakedPiece && piece && (
                    <div
                      title="Oculta para el oponente hasta que se mueva"
                      className="absolute top-0.5 left-0.5 z-30 w-[14px] h-[14px] sm:w-[16px] sm:h-[16px] rounded-full bg-neutral-900/80 text-emerald-300 flex items-center justify-center shadow pointer-events-none"
                    >
                      <EyeOff className="w-2.5 h-2.5" />
                    </div>
                  )}

                  {/* Legal Move Dot / Ring */}
                  {isLegalTarget && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                      {piece ? (
                        <div className="w-[88%] h-[88%] rounded-full border-[4px] border-black/22" />
                      ) : (
                        <div className="w-[30%] h-[30%] rounded-full bg-black/22" />
                      )}
                    </div>
                  )}

                  {/* Quantum King Move Teleportation Halo */}
                  {quantumKingActive &&
                    selected &&
                    board[selected.r]?.[selected.c]?.type === 'k' &&
                    !piece && (
                      <div className="absolute inset-1.5 rounded-full border-2 border-purple-400/80 bg-purple-500/20 animate-pulse pointer-events-none z-15 shadow-[0_0_10px_rgba(168,85,247,0.5)]" />
                    )}

                  {/* Reinforcement Summon Target */}
                  {summoningPiece && !piece && (
                    <div className="absolute inset-1 rounded-lg border-2 border-dashed border-emerald-400/75 bg-emerald-500/15 pointer-events-none z-15 flex items-center justify-center text-xs text-emerald-700 dark:text-emerald-300 font-bold">
                      +
                    </div>
                  )}

                  {/* Discreet private hint markers (no tooltip, no animation, low opacity) */}
                  {secretHint && (() => {
                    const isFrom = secretHint.from.r === r && secretHint.from.c === c;
                    const isTo = secretHint.to.r === r && secretHint.to.c === c;
                    if (!isFrom && !isTo) return null;
                    const op = secretHint.intensity === 1 ? 0.22 : secretHint.intensity === 2 ? 0.4 : 0.62;
                    const tone = isLight ? '#1f2937' : '#f8fafc';
                    if (secretHint.style === 'tint') {
                      return (
                        <div
                          className="absolute inset-0 pointer-events-none z-15"
                          style={{
                            backgroundColor: isTo ? '#10b981' : '#059669',
                            opacity: isTo ? op * 0.42 : op * 0.22,
                          }}
                        />
                      );
                    }
                    if (secretHint.style === 'corner') {
                      return isTo ? (
                        <div
                          className="absolute top-0 right-0 pointer-events-none z-25"
                          style={{
                            width: 0,
                            height: 0,
                            borderTop: `${secretHint.intensity === 1 ? 6 : secretHint.intensity === 2 ? 8 : 10}px solid ${tone}`,
                            borderLeft: `${secretHint.intensity === 1 ? 6 : secretHint.intensity === 2 ? 8 : 10}px solid transparent`,
                            opacity: op,
                          }}
                        />
                      ) : (
                        <div
                          className="absolute bottom-1 left-1 rounded-full pointer-events-none z-25"
                          style={{
                            width: 3,
                            height: 3,
                            backgroundColor: tone,
                            opacity: op * 0.85,
                          }}
                        />
                      );
                    }
                    // 'dot' default: tiny neutral micro-dot
                    return (
                      <div
                        className="absolute bottom-1 left-1 rounded-full pointer-events-none z-25"
                        style={{
                          width: isTo ? (secretHint.intensity === 1 ? 4 : secretHint.intensity === 2 ? 5 : 6) : 3,
                          height: isTo ? (secretHint.intensity === 1 ? 4 : secretHint.intensity === 2 ? 5 : 6) : 3,
                          backgroundColor: tone,
                          opacity: isTo ? op : op * 0.6,
                        }}
                      />
                    );
                  })()}

                  {/* Review Classification Corner Badge */}
                  {moveBadge && moveBadge.coord.r === r && moveBadge.coord.c === c && (
                    <div
                      title={moveBadge.title}
                      className="absolute -top-0.5 -right-0.5 z-35 min-w-[18px] h-[18px] sm:min-w-[22px] sm:h-[22px] px-0.5 rounded-full flex items-center justify-center text-[9px] sm:text-[11px] font-bold text-white shadow-md ring-2 ring-white/90 dark:ring-neutral-900 pointer-events-none"
                      style={{ backgroundColor: moveBadge.bg }}
                    >
                      {moveBadge.classification ? (
                        <ClassificationIconSvg
                          classification={moveBadge.classification}
                          className="w-3 h-3 sm:w-3.5 sm:h-3.5"
                          inverted
                        />
                      ) : (
                        moveBadge.symbol
                      )}
                    </div>
                  )}

                  {/* King End-of-Game Markers (Checkmate: green winner / red mated, hidden in illegal mode; Draw: 1/2) */}
                  {piece?.type === 'k' && (showCheckmateKingBadges || isDrawResult) && (() => {
                    const hasMoveBadgeHere = Boolean(
                      moveBadge && moveBadge.coord.r === r && moveBadge.coord.c === c,
                    );
                    const cornerPos = hasMoveBadgeHere
                      ? 'top-0 left-0'
                      : 'top-0 right-0';
                    if (showCheckmateKingBadges && checkmateWinnerColor) {
                      const isWinnerKing = piece.color === checkmateWinnerColor;
                      return (
                        <>
                          {isWinnerKing && (
                            <span
                              key={`kwave-${state.history.length}`}
                              className="absolute inset-0 rounded-full border-2 border-amber-300/90 anim-victory-shockwave pointer-events-none z-20"
                            />
                          )}
                          <div
                            title={isWinnerKing ? 'Victoria por jaque mate' : 'Jaque mate'}
                            className={`absolute ${cornerPos} z-35 w-[16px] h-[16px] sm:w-[20px] sm:h-[20px] rounded-full flex items-center justify-center text-white shadow-md ring-2 ring-white/90 dark:ring-neutral-900 pointer-events-none ${
                              isWinnerKing ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          >
                            {isWinnerKing ? (
                              <Crown className="w-2.5 h-2.5 sm:w-3 sm:h-3" strokeWidth={2.5} />
                            ) : (
                              <span className="text-[10px] sm:text-[12px] font-black leading-none">#</span>
                            )}
                          </div>
                        </>
                      );
                    }
                    return (
                      <div
                        title="Tablas"
                        className={`absolute ${cornerPos} z-35 h-[16px] sm:h-[19px] px-1 rounded-full bg-neutral-600 flex items-center justify-center text-[8px] sm:text-[9px] font-bold tracking-tight text-white shadow-md ring-2 ring-white/90 dark:ring-neutral-900 pointer-events-none`}
                      >
                        1/2
                      </div>
                    );
                  })()}
                </div>
              );
            }),
          )}

          {/* Fading Captured Piece Layer (compositor-only) */}
          {fadingCapture && (
            <div
              key={fadingCapture.id}
              className="absolute top-0 left-0 pointer-events-none z-20 flex items-center justify-center"
              style={{
                width: `${100 / cols}%`,
                height: `${100 / rows}%`,
                transform: `translate3d(${(flipped ? cols - 1 - fadingCapture.at.c : fadingCapture.at.c) * 100}%, ${(flipped ? rows - 1 - fadingCapture.at.r : fadingCapture.at.r) * 100}%, 0)`,
              }}
            >
              <div
                className={`w-[86%] h-[86%] ${
                  settings.animationStyle === 'flip'
                    ? 'anim-captured-spin'
                    : settings.animationStyle === 'spring' || settings.animationStyle === 'arc'
                      ? 'anim-captured-pop'
                      : 'anim-captured-fade'
                }`}
              >
                <ChessPiece
                  type={fadingCapture.piece.type}
                  color={fadingCapture.piece.color}
                  pieceSet={settings.pieceSet}
                />
              </div>
            </div>
          )}

          {/* Sliding Pieces Overlay Layer (Instant Web Animations API, zero lag) */}
          {slidingPieces
            .filter((sp) => !hiddenSquareSet.has(`${sp.from.r},${sp.from.c}`))
            .map((sp) => (
              <SlidingGhost
                key={sp.id}
                piece={sp.piece}
                fromDr={flipped ? rows - 1 - sp.from.r : sp.from.r}
                fromDc={flipped ? cols - 1 - sp.from.c : sp.from.c}
                toDr={flipped ? rows - 1 - sp.to.r : sp.to.r}
                toDc={flipped ? cols - 1 - sp.to.c : sp.to.c}
                rows={rows}
                cols={cols}
                durationMs={settings.animationMs}
                styleId={settings.animationStyle || 'smooth'}
                pieceSet={settings.pieceSet}
              />
            ))}

          {/* SVG Arrows Layer */}
          {allArrows.length > 0 && (
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none z-30"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <defs>
                {allArrows.map((arrow, idx) => (
                  <marker
                    key={`m-${idx}`}
                    id={`arrow-head-${idx}`}
                    markerWidth="4.2"
                    markerHeight="4.2"
                    refX="2.8"
                    refY="2.1"
                    orient="auto"
                  >
                    <polygon points="0 0, 4.2 2.1, 0 4.2" fill={arrow.color} fillOpacity="0.86" />
                  </marker>
                ))}
              </defs>
              {allArrows.map((arrow, idx) => {
                const start = coordToCenterPct(arrow.from);
                const end = coordToCenterPct(arrow.to);
                const dx = end.x - start.x;
                const dy = end.y - start.y;
                const len = Math.max(0.01, Math.hypot(dx, dy));
                const shrink = Math.min(2.6, len * 0.2);
                const x2 = end.x - (dx / len) * shrink;
                const y2 = end.y - (dy / len) * shrink;
                return (
                  <line
                    key={`a-${idx}`}
                    x1={start.x}
                    y1={start.y}
                    x2={x2}
                    y2={y2}
                    stroke={arrow.color}
                    strokeOpacity={arrow.dashed ? '0.88' : '0.78'}
                    strokeWidth={Math.max(1.2, 16 / Math.max(rows, cols))}
                    strokeDasharray={arrow.dashed ? '2.6 2.0' : undefined}
                    strokeLinecap="round"
                    markerEnd={`url(#arrow-head-${idx})`}
                  />
                );
              })}
            </svg>
          )}

          {/* Dragging Floating Piece (Portaled to body so board filters/transforms never offset fixed coords) */}
          {isDragActive && draggedPiece && dragBoardSize && typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={dragGhostRef}
                className="pointer-events-none fixed top-0 left-0 z-[9999] will-change-transform"
                style={{
                  width: `${dragBoardSize.width / Math.max(1, cols)}px`,
                  height: `${dragBoardSize.height / Math.max(1, rows)}px`,
                  filter: 'drop-shadow(0 12px 16px rgba(0,0,0,0.34))',
                }}
              >
                <ChessPiece
                  type={draggedPiece.type}
                  color={draggedPiece.color}
                  pieceSet={settings.pieceSet}
                />
              </div>,
              document.body,
            )}

          {/* Pawn Promotion Picker */}
          {pendingPromotion && (
            <div className="absolute inset-0 z-40 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4 shadow-2xl">
                <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-3 text-center">
                  Elige pieza de coronación
                </p>
                <div className="flex items-center gap-2">
                  {(['q', 'r', 'b', 'n'] as PieceType[]).map((pt) => (
                    <button
                      key={pt}
                      onClick={() => {
                        onMove?.(pendingPromotion.from, pendingPromotion.to, pt);
                        setPendingPromotion(null);
                      }}
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-emerald-600/15 dark:hover:bg-emerald-500/20 flex items-center justify-center transition-colors"
                    >
                      <ChessPiece
                        type={pt}
                        color={pendingPromotion.color}
                        pieceSet={settings.pieceSet}
                        className="w-10 h-10"
                      />
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setPendingPromotion(null)}
                  className="mt-3 w-full py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Nuclear Pawn 3x3 Blast Wave */}
          {nuclearBlast && (
            <div
              key={nuclearBlast.key}
              className="absolute z-45 pointer-events-none -translate-x-1/2 -translate-y-1/2 flex items-center justify-center animate-ping"
              style={{
                left: `${coordToCenterPct(nuclearBlast.at).x}%`,
                top: `${coordToCenterPct(nuclearBlast.at).y}%`,
                width: `${(2.8 / cols) * 100}%`,
                height: `${(2.8 / rows) * 100}%`,
              }}
            >
              <div className="w-full h-full rounded-full bg-gradient-to-r from-red-600 via-orange-500 to-yellow-300 opacity-90 blur-[2px] border-4 border-yellow-200" />
            </div>
          )}

          {/* Orbital Laser Beam */}
          {laserBeam && (
            <div
              key={laserBeam.key}
              className="absolute top-0 z-45 pointer-events-none -translate-x-1/2"
              style={{
                left: `${coordToCenterPct(laserBeam.at).x}%`,
                height: `${coordToCenterPct(laserBeam.at).y}%`,
                width: '6px',
                background: 'linear-gradient(to bottom, #ff0000, #ff4d4d, #ffffff)',
                boxShadow: '0 0 16px #ff0000, 0 0 32px #ff4d4d',
              }}
            >
              <div className="absolute bottom-0 -left-6 -right-6 h-12 rounded-full bg-red-500/80 blur-md animate-ping" />
            </div>
          )}

          {/* Rival Panic Speech Bubble */}
          {rivalPanicText && (() => {
            const oppColor = turn === 'w' ? 'b' : 'w';
            const oppKing = findKing(board, oppColor);
            if (!oppKing) return null;
            const center = coordToCenterPct(oppKing);
            return (
              <div
                className="absolute z-45 pointer-events-none -translate-x-1/2 -translate-y-full transition-all duration-300"
                style={{
                  left: `${center.x}%`,
                  top: `${Math.max(2, center.y - 6)}%`,
                }}
              >
                <div className="bg-white/95 dark:bg-neutral-900/95 border-2 border-amber-500/80 text-neutral-900 dark:text-neutral-100 text-[11px] font-black px-2.5 py-1 rounded-2xl shadow-2xl max-w-[200px] text-center leading-tight flex items-center gap-1.5 animate-bounce backdrop-blur-md">
                  <PanicFaceSvg className="w-4 h-4 shrink-0" />
                  <span>{rivalPanicText}</span>
                </div>
                <div className="w-2.5 h-2.5 bg-white/95 dark:bg-neutral-900/95 border-r-2 border-b-2 border-amber-500/80 rotate-45 mx-auto -mt-1.5" />
              </div>
            );
          })()}
          {/* Secret Confetti Celebration Layer */}
          {confettiKey && (
            <div key={confettiKey} className="absolute inset-0 z-45 pointer-events-none overflow-hidden">
              {Array.from({ length: 18 }).map((_, i) => {
                const angle = (i / 18) * Math.PI * 2;
                const dist = 55 + (i % 4) * 28;
                const colors = ['#f59e0b', '#10b981', '#ec4899', '#3b82f6', '#a855f7', '#ef4444'];
                return (
                  <span
                    key={i}
                    className="absolute top-1/2 left-1/2 w-2 h-2 rounded-xs anim-confetti-piece"
                    style={{
                      backgroundColor: colors[i % colors.length],
                      ['--cx' as string]: `${Math.round(Math.cos(angle) * dist)}px`,
                      ['--cy' as string]: `${Math.round(Math.sin(angle) * dist - 20)}px`,
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
        {secretEvalText && (
          <span
            className="absolute bottom-[1px] left-2 text-[8px] font-mono tabular-nums text-white/30 pointer-events-none select-none leading-none"
          >
            {secretEvalText}
          </span>
        )}
      </div>

      {/* Silent unused var guard for editorBrush visual hint */}
      {editorMode && editorBrush === 'erase' && null}
    </div>
  );
};
