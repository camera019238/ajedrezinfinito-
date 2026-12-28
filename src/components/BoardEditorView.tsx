import { Copy, Eraser, Play, RotateCcw, Microscope, Trash2, Users } from 'lucide-react';
import React, { useState } from 'react';
import {
  boardToPositionKey,
  cloneGameState,
  createEmptyBoard,
  parseFen,
  stateToFen,
  updateGameStatus,
} from '../chess/engine.ts';
import { BOARD_PRESETS, generateChess960Fen } from '../chess/presets.ts';
import type { Coord, GameState, Piece, PieceType, VisualSettings } from '../chess/types.ts';
import { PIECE_NAMES_ES } from '../chess/types.ts';
import { ChessBoard } from './ChessBoard.tsx';
import { ChessPiece } from './ChessPiece.tsx';

interface BoardEditorViewProps {
  settings: VisualSettings;
  maxDimension?: number;
  onStartPlay: (state: GameState) => void;
  onStartAnalysis: (state: GameState) => void;
  onCreateMultiplayer: (fen: string, rows: number, cols: number) => void;
}

const PALETTE_TYPES: PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p', 'a', 'c'];

export const BoardEditorView: React.FC<BoardEditorViewProps> = ({
  settings,
  maxDimension = 12,
  onStartPlay,
  onStartAnalysis,
  onCreateMultiplayer,
}) => {
  const [editorState, setEditorState] = useState<GameState>(() =>
    parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 8, 8),
  );
  const [brush, setBrush] = useState<Piece | 'erase'>({ type: 'q', color: 'w' });
  const [fenInput, setFenInput] = useState(() => stateToFen(editorState));
  const [copied, setCopied] = useState(false);

  const syncFen = (st: GameState) => {
    setFenInput(stateToFen(st));
  };

  const applyDimensions = (newRows: number, newCols: number) => {
    const r = Math.max(4, Math.min(maxDimension, newRows));
    const c = Math.max(4, Math.min(maxDimension, newCols));
    const nextBoard = createEmptyBoard(r, c);
    for (let i = 0; i < Math.min(r, editorState.rows); i++) {
      for (let j = 0; j < Math.min(c, editorState.cols); j++) {
        nextBoard[i][j] = editorState.board[i][j];
      }
    }
    const next: GameState = {
      ...editorState,
      rows: r,
      cols: c,
      board: nextBoard,
      enPassant: null,
      history: [],
      positionCounts: {},
    };
    next.positionCounts[boardToPositionKey(next)] = 1;
    updateGameStatus(next);
    setEditorState(next);
    syncFen(next);
  };

  const handleSquareClick = (coord: Coord) => {
    if (
      coord.r < 0 ||
      coord.r >= editorState.rows ||
      coord.c < 0 ||
      coord.c >= editorState.cols
    ) {
      return;
    }
    const next = cloneGameState(editorState);
    if (!next.board[coord.r]) return;
    if (brush === 'erase') {
      next.board[coord.r][coord.c] = null;
    } else {
      next.board[coord.r][coord.c] = { ...brush };
    }
    next.enPassant = null;
    next.history = [];
    next.positionCounts = { [boardToPositionKey(next)]: 1 };
    updateGameStatus(next);
    setEditorState(next);
    syncFen(next);
  };

  const loadPreset = (presetId: string) => {
    const preset = BOARD_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const fen = presetId === 'fischer960' ? generateChess960Fen() : preset.fen;
    const st = parseFen(fen, preset.rows, preset.cols);
    setEditorState(st);
    syncFen(st);
  };

  const clearBoard = () => {
    const next: GameState = {
      ...editorState,
      board: createEmptyBoard(editorState.rows, editorState.cols),
      castling: { wK: false, wQ: false, bK: false, bQ: false },
      enPassant: null,
      history: [],
      positionCounts: {},
    };
    next.positionCounts[boardToPositionKey(next)] = 1;
    setEditorState(next);
    syncFen(next);
  };

  const handleLoadFen = () => {
    try {
      const parsed = parseFen(fenInput);
      setEditorState(parsed);
      syncFen(parsed);
    } catch {
      // Keep current state if malformed
    }
  };

  const copyFen = () => {
    navigator.clipboard?.writeText(stateToFen(editorState)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Live Editable Board */}
      <div className="lg:col-span-7 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Editor total del tablero</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {editorState.cols}×{editorState.rows} casillas · Toca o arrastra para colocar piezas
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onStartPlay(cloneGameState(editorState))}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" /> Jugar
            </button>
            <button
              onClick={() => onStartAnalysis(cloneGameState(editorState))}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Microscope className="w-3.5 h-3.5" /> Analizar
            </button>
            <button
              onClick={() =>
                onCreateMultiplayer(stateToFen(editorState), editorState.rows, editorState.cols)
              }
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" /> Sala
            </button>
          </div>
        </div>

        <div className="max-w-[600px] w-full mx-auto">
          <ChessBoard
            state={editorState}
            settings={{ ...settings, showEvalBar: false }}
            editorMode
            editorBrush={brush}
            onEditorSquareClick={handleSquareClick}
          />
        </div>
      </div>

      {/* Right: Dimensions, Piece Palette, Presets & FEN */}
      <div className="lg:col-span-5 bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-5">
        {/* Dimensiones */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Dimensiones personalizadas</h3>
          <div className="grid grid-cols-2 gap-4">
            <label className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              <div className="flex justify-between">
                <span>Columnas (ancho)</span>
                <span className="font-mono font-semibold text-neutral-900 dark:text-white tabular-nums">
                  {editorState.cols}
                </span>
              </div>
              <input
                type="range"
                min="4"
                max={maxDimension}
                value={editorState.cols}
                onChange={(e) => applyDimensions(editorState.rows, Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </label>
            <label className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              <div className="flex justify-between">
                <span>Filas (alto)</span>
                <span className="font-mono font-semibold text-neutral-900 dark:text-white tabular-nums">
                  {editorState.rows}
                </span>
              </div>
              <input
                type="range"
                min="4"
                max={maxDimension}
                value={editorState.rows}
                onChange={(e) => applyDimensions(Number(e.target.value), editorState.cols)}
                className="w-full accent-emerald-600"
              />
            </label>
          </div>
        </section>

        {/* Paleta de piezas */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Colocar piezas</h3>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setBrush('erase')}
                className={`min-h-[34px] px-2.5 py-1 text-xs rounded-md border flex items-center gap-1 transition-colors ${
                  brush === 'erase'
                    ? 'border-red-500 bg-red-500/10 text-red-700 dark:text-red-300'
                    : 'border-black/10 dark:border-white/10'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" /> Borrar
              </button>
              <button
                onClick={clearBoard}
                className="min-h-[34px] px-2.5 py-1 text-xs rounded-md border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Vaciar
              </button>
              <button
                onClick={() => loadPreset('standard')}
                className="min-h-[34px] px-2.5 py-1 text-xs rounded-md border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Inicial
              </button>
            </div>
          </div>

          {(['w', 'b'] as const).map((color) => (
            <div key={color} className="grid grid-cols-8 gap-1">
              {PALETTE_TYPES.map((type) => {
                const active =
                  brush !== 'erase' && brush.color === color && brush.type === type;
                return (
                  <button
                    key={`${color}-${type}`}
                    title={`${PIECE_NAMES_ES[type]} (${color === 'w' ? 'Blancas' : 'Negras'})`}
                    onClick={() => setBrush({ type, color })}
                    className={`aspect-square rounded-lg border flex items-center justify-center p-1 transition-colors min-h-[40px] ${
                      active
                        ? 'border-emerald-600 bg-emerald-600/15 ring-1 ring-emerald-600'
                        : 'border-black/10 dark:border-white/10 bg-[#eeece6] dark:bg-[#23272e] hover:border-black/25'
                    }`}
                  >
                    <ChessPiece type={type} color={color} pieceSet={settings.pieceSet} />
                  </button>
                );
              })}
            </div>
          ))}
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Incluye Arzobispo (A: alfil+caballo) y Canciller (C: torre+caballo) para variantes amplias.
          </p>
        </section>

        {/* Turno y enroques */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
              Turno inicial
            </span>
            <div className="flex p-0.5 rounded-lg bg-black/5 dark:bg-white/5">
              {(['w', 'b'] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    const next = { ...editorState, turn: c };
                    setEditorState(next);
                    syncFen(next);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    editorState.turn === c
                      ? 'bg-white dark:bg-[#2c313a] shadow-sm text-neutral-900 dark:text-white'
                      : 'text-neutral-500'
                  }`}
                >
                  {c === 'w' ? 'Blancas' : 'Negras'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {(
              [
                { k: 'wK', label: 'Enroque corto B' },
                { k: 'wQ', label: 'Enroque largo B' },
                { k: 'bK', label: 'Enroque corto N' },
                { k: 'bQ', label: 'Enroque largo N' },
              ] as const
            ).map(({ k, label }) => (
              <label
                key={k}
                className="flex items-center gap-2 px-2.5 py-2 rounded-md border border-black/10 dark:border-white/10 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={editorState.castling[k]}
                  onChange={(e) => {
                    const next = {
                      ...editorState,
                      castling: { ...editorState.castling, [k]: e.target.checked },
                    };
                    setEditorState(next);
                    syncFen(next);
                  }}
                  className="accent-emerald-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>

        {/* Plantillas de variantes */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Variantes y plantillas</h3>
          <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
            {BOARD_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => loadPreset(p.id)}
                className="p-2 text-left rounded-lg border border-black/10 dark:border-white/10 hover:border-emerald-600/60 hover:bg-emerald-600/5 transition-colors"
              >
                <div className="text-xs font-semibold truncate">{p.name}</div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  {p.subtitle}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* FEN extendido */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
              Notación FEN
            </h3>
            <button
              onClick={copyFen}
              className="text-xs flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <Copy className="w-3 h-3" /> {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono rounded-lg border border-black/15 dark:border-white/15 bg-transparent focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
            <button
              onClick={handleLoadFen}
              className="px-3 py-2 text-xs font-medium rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:opacity-90 whitespace-nowrap"
            >
              Cargar
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
