import React, { useMemo, useRef, useState } from 'react';
import { FILES, findKing, getLegalMoves, isKingInCheck } from '../chess/engine.ts';
import type {
  Arrow,
  Color,
  Coord,
  GameState,
  Move,
  Piece,
  PieceType,
  VisualSettings,
} from '../chess/types.ts';
import { BOARD_THEMES } from '../chess/types.ts';
import { ChessPiece } from './ChessPiece.tsx';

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
}) => {
  const { rows, cols, board, turn } = state;
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [selected, setSelected] = useState<Coord | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<Coord | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [hoverCoord, setHoverCoord] = useState<Coord | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Coord;
    to: Coord;
    color: Color;
  } | null>(null);
  const [rightDragStart, setRightDragStart] = useState<Coord | null>(null);
  const [highlights, setHighlights] = useState<Record<string, string>>({});
  const [captureBurstKey, setCaptureBurstKey] = useState<string | null>(null);
  const prevHistoryLenRef = useRef(state.history.length);

  // Trigger capture burst when a capture happens
  React.useEffect(() => {
    if (state.history.length > prevHistoryLenRef.current) {
      const last = state.history[state.history.length - 1];
      if (last?.move.captured && settings.showCaptureBurst) {
        const key = `${last.move.to.r}-${last.move.to.c}-${state.history.length}`;
        setCaptureBurstKey(key);
        const timer = setTimeout(() => setCaptureBurstKey(null), settings.animationMs + 220);
        prevHistoryLenRef.current = state.history.length;
        return () => clearTimeout(timer);
      }
    }
    prevHistoryLenRef.current = state.history.length;
  }, [state.history, settings.showCaptureBurst, settings.animationMs]);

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
    return BOARD_THEMES[settings.boardTheme];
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

  const tryExecuteMove = (from: Coord, to: Coord) => {
    const candidates = allLegal.filter(
      (m) => m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c,
    );
    if (!candidates.length) return false;
    const isPromo = candidates.some((m) => Boolean(m.promotion));
    if (isPromo && !settings.autoQueen) {
      setPendingPromotion({ from, to, color: turn });
      setSelected(null);
      return true;
    }
    onMove?.(from, to, isPromo ? 'q' : undefined);
    setSelected(null);
    return true;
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
    if (e.button === 2 || drawMode) {
      e.preventDefault();
      setRightDragStart(coord);
      return;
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

    const piece = board[coord.r][coord.c];
    const canPickPiece =
      piece &&
      piece.color === turn &&
      (allowedColor === 'both' || allowedColor === piece.color);

    if (selected) {
      if (selected.r === coord.r && selected.c === coord.c) {
        setSelected(null);
        return;
      }
      const moved = tryExecuteMove(selected, coord);
      if (moved) return;
    }

    if (canPickPiece) {
      setSelected(coord);
      setDraggingFrom(coord);
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect) {
        setDragPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } else {
      setSelected(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingFrom && boardRef.current) {
      const rect = boardRef.current.getBoundingClientRect();
      setDragPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      setHoverCoord(clientToCoord(e.clientX, e.clientY));
    } else if (editorMode && e.buttons === 1) {
      const coord = clientToCoord(e.clientX, e.clientY);
      if (coord) onEditorSquareClick?.(coord);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (rightDragStart) {
      const endCoord = clientToCoord(e.clientX, e.clientY);
      if (endCoord) toggleArrow(rightDragStart, endCoord);
      setRightDragStart(null);
      return;
    }

    if (draggingFrom) {
      const dropCoord = clientToCoord(e.clientX, e.clientY);
      if (dropCoord && (dropCoord.r !== draggingFrom.r || dropCoord.c !== draggingFrom.c)) {
        tryExecuteMove(draggingFrom, dropCoord);
      }
      setDraggingFrom(null);
      setDragPos(null);
      setHoverCoord(null);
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

  const draggedPiece = draggingFrom ? board[draggingFrom.r][draggingFrom.c] : null;
  const aspectRatio = `${cols} / ${rows}`;

  return (
    <div className="flex items-stretch gap-2 w-full select-none touch-none">
      {/* Evaluation Bar */}
      {settings.showEvalBar && !editorMode && (
        <div
          className="relative w-3.5 sm:w-4.5 rounded-sm overflow-hidden shrink-0 border border-black/15 dark:border-white/15 bg-neutral-900"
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
        className="relative flex-1 min-w-0 p-1.5 sm:p-2 shadow-[0_10px_30px_rgba(0,0,0,0.16)] transition-colors duration-200"
        style={{
          backgroundColor: theme.frame,
          borderRadius: `${settings.boardRadius}px`,
          ['--chess-anim-ms' as string]: `${settings.animationMs}ms`,
        }}
      >
        <div
          ref={boardRef}
          className="relative w-full overflow-hidden"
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
            setDragPos(null);
            setHoverCoord(null);
            setRightDragStart(null);
          }}
        >
          {visualRows.map((r, vrIdx) =>
            visualCols.map((c, vcIdx) => {
              const isLight = (r + c) % 2 === 0;
              const piece = board[r][c];
              const isSelected = selected?.r === r && selected?.c === c;
              const isLastFrom =
                settings.showLastMove &&
                effectiveLastMove?.from.r === r &&
                effectiveLastMove?.from.c === c;
              const isLastTo =
                settings.showLastMove &&
                effectiveLastMove?.to.r === r &&
                effectiveLastMove?.to.c === c;
              const isChecked = checkedKing?.r === r && checkedKing?.c === c;
              const isLegalTarget =
                settings.showLegalMoves &&
                selectedMoves.some((m) => m.to.r === r && m.to.c === c);
              const isHover = hoverCoord?.r === r && hoverCoord?.c === c && draggingFrom !== null;
              const highlightColor = highlights[`${r}-${c}`];
              const isBeingDragged = draggingFrom?.r === r && draggingFrom?.c === c;
              const showBurst =
                captureBurstKey !== null &&
                effectiveLastMove?.to.r === r &&
                effectiveLastMove?.to.c === c;

              const fileLabel = vrIdx === rows - 1 ? FILES[c] : null;
              const rankLabel = vcIdx === 0 ? String(rows - r) : null;

              return (
                <div
                  key={`${r}-${c}`}
                  className={`relative flex items-center justify-center ${
                    isChecked ? 'anim-check-pulse' : ''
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
                    <div className="absolute inset-0 pointer-events-none ring-2 ring-inset ring-white/80" />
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
                  {piece && !isBeingDragged && (
                    <div
                      className="relative z-10 w-[86%] h-[86%] pointer-events-none transition-transform"
                      style={{
                        transitionDuration: `${settings.animationMs}ms`,
                        transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                    >
                      <ChessPiece type={piece.type} color={piece.color} pieceSet={settings.pieceSet} />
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
                </div>
              );
            }),
          )}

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
                    <polygon points="0 0, 4.2 2.1, 0 4.2" fill={arrow.color} fillOpacity="0.82" />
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
                    strokeOpacity="0.78"
                    strokeWidth={Math.max(1.2, 16 / Math.max(rows, cols))}
                    strokeLinecap="round"
                    markerEnd={`url(#arrow-head-${idx})`}
                  />
                );
              })}
            </svg>
          )}

          {/* Dragging Floating Piece */}
          {draggedPiece && dragPos && boardRef.current && (
            <div
              className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2"
              style={{
                left: boardRef.current.getBoundingClientRect().left + dragPos.x,
                top: boardRef.current.getBoundingClientRect().top + dragPos.y,
                width: `${(boardRef.current.getBoundingClientRect().width / cols) * 1.1}px`,
                height: `${(boardRef.current.getBoundingClientRect().height / rows) * 1.1}px`,
              }}
            >
              <ChessPiece
                type={draggedPiece.type}
                color={draggedPiece.color}
                pieceSet={settings.pieceSet}
              />
            </div>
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
        </div>
      </div>

      {/* Silent unused var guard for editorBrush visual hint */}
      {editorMode && editorBrush === 'erase' && null}
    </div>
  );
};
