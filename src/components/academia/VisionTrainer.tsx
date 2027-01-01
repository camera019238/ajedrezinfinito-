import { Brain, Check, Flame, Play, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { soundEngine } from '../../chess/sounds.ts';
import type { Piece, PieceType, VisualSettings } from '../../chess/types.ts';
import { BOARD_THEMES } from '../../chess/types.ts';
import { ChessPiece } from '../ChessPiece.tsx';

export const STORAGE_COLOR_BEST_KEY = 'ajedrez_infinito_color_best_v1';
export const STORAGE_MEMORY_BEST_KEY = 'ajedrez_infinito_memory_best_v1';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

interface MemPiece {
  file: number;
  rank: number; // 0=1..7=8
  piece: Piece;
}

function generateMemoryPosition(count: number): MemPiece[] {
  const pool: Piece[] = [
    { type: 'k', color: 'w' },
    { type: 'k', color: 'b' },
    { type: 'q', color: 'w' },
    { type: 'r', color: 'b' },
    { type: 'n', color: 'w' },
    { type: 'b', color: 'b' },
    { type: 'p', color: 'w' },
    { type: 'p', color: 'b' },
    { type: 'r', color: 'w' },
  ];
  const used = new Set<string>();
  const result: MemPiece[] = [];
  for (let i = 0; i < Math.min(count, pool.length); i++) {
    let f = 0;
    let r = 0;
    let attempts = 0;
    do {
      f = Math.floor(Math.random() * 8);
      r = pool[i].type === 'p' ? 1 + Math.floor(Math.random() * 6) : Math.floor(Math.random() * 8);
      attempts++;
    } while (used.has(`${f}-${r}`) && attempts < 40);
    used.add(`${f}-${r}`);
    result.push({ file: f, rank: r, piece: pool[i] });
  }
  return result;
}

function loadNumber(key: string): number {
  try {
    const n = Number(localStorage.getItem(key) ?? '0');
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

interface VisionTrainerProps {
  settings: VisualSettings;
}

export const VisionTrainer: React.FC<VisionTrainerProps> = ({ settings }) => {
  const [subMode, setSubMode] = useState<'color' | 'memory'>('color');
  const theme =
    settings.boardTheme === 'custom'
      ? { light: settings.customLightSquare, dark: settings.customDarkSquare }
      : (BOARD_THEMES[settings.boardTheme] ?? BOARD_THEMES.emerald);

  // --- Square color drill ---
  const [sq, setSq] = useState(() => ({
    file: Math.floor(Math.random() * 8),
    rank: Math.floor(Math.random() * 8),
  }));
  const [colorRunning, setColorRunning] = useState(false);
  const [colorDone, setColorDone] = useState(false);
  const [colorTime, setColorTime] = useState(30);
  const [colorScore, setColorScore] = useState(0);
  const [colorStreak, setColorStreak] = useState(0);
  const [colorBest, setColorBest] = useState(() => loadNumber(STORAGE_COLOR_BEST_KEY));
  const [lastColorResult, setLastColorResult] = useState<{
    name: string;
    ok: boolean;
    wasLight: boolean;
  } | null>(null);

  useEffect(() => {
    if (!colorRunning) return;
    const id = window.setInterval(() => {
      setColorTime((t) => {
        if (t <= 1) {
          setColorRunning(false);
          setColorDone(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [colorRunning]);

  useEffect(() => {
    if (colorDone && colorScore > colorBest) {
      setColorBest(colorScore);
      try {
        localStorage.setItem(STORAGE_COLOR_BEST_KEY, String(colorScore));
      } catch {
        // ignore
      }
    }
  }, [colorDone, colorScore, colorBest]);

  const startColorDrill = () => {
    setColorScore(0);
    setColorStreak(0);
    setColorTime(30);
    setColorDone(false);
    setLastColorResult(null);
    setSq({ file: Math.floor(Math.random() * 8), rank: Math.floor(Math.random() * 8) });
    setColorRunning(true);
  };

  const answerColor = (guessedLight: boolean) => {
    if (!colorRunning) return;
    const actualLight = (sq.file + sq.rank) % 2 === 1;
    const ok = guessedLight === actualLight;
    setLastColorResult({
      name: `${FILES[sq.file]}${sq.rank + 1}`,
      ok,
      wasLight: actualLight,
    });
    if (ok) {
      setColorScore((s) => s + 1);
      setColorStreak((st) => st + 1);
      if (settings.soundEnabled) soundEngine.play('move', settings.soundPack, settings.soundVolume);
    } else {
      setColorStreak(0);
      if (settings.soundEnabled) soundEngine.play('illegal', settings.soundPack, settings.soundVolume * 0.7);
    }
    setSq({ file: Math.floor(Math.random() * 8), rank: Math.floor(Math.random() * 8) });
  };

  // --- Visual Memory Drill ---
  const [memDiff, setMemDiff] = useState<'easy' | 'club' | 'master'>('easy');
  const memConfig =
    memDiff === 'easy'
      ? { count: 4, secs: 5, label: 'Principiante (4 piezas)' }
      : memDiff === 'club'
        ? { count: 6, secs: 6, label: 'Club (6 piezas)' }
        : { count: 8, secs: 7, label: 'Maestro (8 piezas)' };

  const [memPhase, setMemPhase] = useState<'idle' | 'study' | 'recall' | 'result'>('idle');
  const [memPieces, setMemPieces] = useState<MemPiece[]>([]);
  const [memCountdown, setMemCountdown] = useState(5);
  const [memRecallIndex, setMemRecallIndex] = useState(0);
  const [memAnswers, setMemAnswers] = useState<{ file: number; rank: number; correct: boolean }[]>([]);
  const [memBest, setMemBest] = useState(() => loadNumber(STORAGE_MEMORY_BEST_KEY));

  useEffect(() => {
    if (memPhase !== 'study') return;
    const id = window.setInterval(() => {
      setMemCountdown((c) => {
        if (c <= 1) {
          setMemPhase('recall');
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [memPhase]);

  const startMemory = () => {
    const pieces = generateMemoryPosition(memConfig.count);
    setMemPieces(pieces);
    setMemAnswers([]);
    setMemRecallIndex(0);
    setMemCountdown(memConfig.secs);
    setMemPhase('study');
  };

  const handleRecallTap = (file: number, rank: number) => {
    if (memPhase !== 'recall') return;
    const current = memPieces[memRecallIndex];
    if (!current) return;
    const correct = file === current.file && rank === current.rank;
    const nextAnswers = [...memAnswers, { file, rank, correct }];
    setMemAnswers(nextAnswers);
    if (settings.soundEnabled) {
      soundEngine.play(
        correct ? 'move' : 'illegal',
        settings.soundPack,
        settings.soundVolume * (correct ? 1 : 0.7),
      );
    }
    if (memRecallIndex + 1 >= memPieces.length) {
      setMemPhase('result');
      const hits = nextAnswers.filter((a) => a.correct).length;
      const pct = Math.round((hits / memPieces.length) * 100);
      if (pct > memBest) {
        setMemBest(pct);
        try {
          localStorage.setItem(STORAGE_MEMORY_BEST_KEY, String(pct));
        } catch {
          // ignore
        }
      }
      if (pct === 100 && settings.soundEnabled) {
        soundEngine.play('victoryFanfare', settings.soundPack, settings.soundVolume);
      }
    } else {
      setMemRecallIndex((i) => i + 1);
    }
  };

  const currentPromptPiece = memPieces[memRecallIndex]?.piece;
  const pieceLabelEs: Record<PieceType, string> = {
    k: 'Rey',
    q: 'Dama',
    r: 'Torre',
    b: 'Alfil',
    n: 'Caballo',
    p: 'Peón',
    a: 'Arzobispo',
    c: 'Canciller',
  };

  const memHits = memAnswers.filter((a) => a.correct).length;

  return (
    <div className="space-y-5">
      {/* Sub-mode switcher */}
      <div className="inline-flex rounded-xl p-1 bg-black/5 dark:bg-white/5 border border-black/8 dark:border-white/8">
        <button
          type="button"
          onClick={() => setSubMode('color')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            subMode === 'color'
              ? 'bg-white dark:bg-[#1a1d21] text-neutral-900 dark:text-white shadow-sm'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Color de casillas
        </button>
        <button
          type="button"
          onClick={() => setSubMode('memory')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            subMode === 'memory'
              ? 'bg-white dark:bg-[#1a1d21] text-neutral-900 dark:text-white shadow-sm'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          Memoria visual
        </button>
      </div>

      {subMode === 'color' ? (
        <div className="max-w-xl mx-auto rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-6 sm:p-8 shadow-sm text-center space-y-6">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-2.5">
              <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white">
                {colorScore}
              </div>
              <div className="text-[11px] text-neutral-500">Aciertos</div>
            </div>
            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-2.5">
              <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {colorTime}s
              </div>
              <div className="text-[11px] text-neutral-500">Tiempo</div>
            </div>
            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-2.5">
              <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white inline-flex items-center gap-1 justify-center">
                <Trophy className="w-4 h-4 text-amber-500" />
                {colorBest}
              </div>
              <div className="text-[11px] text-neutral-500">Récord</div>
            </div>
          </div>

          {colorRunning ? (
            <>
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-widest text-neutral-500 font-semibold">
                  ¿De qué color es esta casilla?
                </div>
                <div className="font-display text-6xl font-bold tracking-tight text-neutral-900 dark:text-white py-2">
                  {FILES[sq.file]}
                  {sq.rank + 1}
                </div>
                {colorStreak >= 3 && (
                  <div className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <Flame className="w-3.5 h-3.5" /> Racha de {colorStreak}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => answerColor(true)}
                  className="py-5 rounded-2xl border-2 border-black/15 dark:border-white/20 bg-[#f1e5cd] hover:brightness-95 text-neutral-900 font-semibold text-base transition-transform active:scale-95 shadow-sm"
                >
                  Clara
                </button>
                <button
                  type="button"
                  onClick={() => answerColor(false)}
                  className="py-5 rounded-2xl border-2 border-black/20 dark:border-white/20 bg-[#4b6043] hover:brightness-110 text-white font-semibold text-base transition-transform active:scale-95 shadow-sm"
                >
                  Oscura
                </button>
              </div>

              {lastColorResult && (
                <div
                  className={`text-xs font-medium ${
                    lastColorResult.ok
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {lastColorResult.ok ? 'Correcto' : 'Incorrecto'}: {lastColorResult.name} es{' '}
                  {lastColorResult.wasLight ? 'clara' : 'oscura'}.
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4 py-3">
              <p className="text-sm text-neutral-600 dark:text-neutral-300 max-w-sm mx-auto">
                {colorDone
                  ? `¡Tiempo agotado! Conseguiste ${colorScore} aciertos en 30 segundos.`
                  : 'Domina la geometría del tablero identificando si cada casilla es clara u oscura sin mirar.'}
              </p>
              <button
                type="button"
                onClick={startColorDrill}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors shadow-sm"
              >
                {colorDone ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{colorDone ? 'Jugar otra vez' : 'Iniciar sprint (30s)'}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7">
            <div className="relative rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-2.5 shadow-sm max-w-[540px] mx-auto">
              <div className="grid grid-cols-8 aspect-square w-full rounded-xl overflow-hidden select-none">
                {Array.from({ length: 8 }).map((_, dr) =>
                  Array.from({ length: 8 }).map((__, dc) => {
                    const rank = 7 - dr;
                    const file = dc;
                    const isLight = (file + rank) % 2 === 1;
                    const memPiece =
                      memPhase === 'study' || memPhase === 'result'
                        ? memPieces.find((p) => p.file === file && p.rank === rank)
                        : undefined;
                    const answerIdx = memAnswers.findIndex(
                      (a) => a.file === file && a.rank === rank,
                    );
                    const placedAnswer = answerIdx >= 0 ? memAnswers[answerIdx] : null;
                    const placedPiece = placedAnswer ? memPieces[answerIdx]?.piece : null;

                    return (
                      <button
                        key={`${dr}-${dc}`}
                        type="button"
                        onClick={() => handleRecallTap(file, rank)}
                        style={{
                          backgroundColor:
                            memPhase === 'result' && memPiece
                              ? isLight
                                ? '#bbf7d0'
                                : '#15803d'
                              : isLight
                                ? theme.light
                                : theme.dark,
                        }}
                        className={`relative w-full h-full flex items-center justify-center ${
                          memPhase === 'recall' ? 'cursor-pointer hover:brightness-105' : 'cursor-default'
                        }`}
                      >
                        {memPiece && (
                          <div className="w-[82%] h-[82%]">
                            <ChessPiece
                              type={memPiece.piece.type}
                              color={memPiece.piece.color}
                              pieceSet={settings.pieceSet}
                            />
                          </div>
                        )}
                        {memPhase === 'recall' && placedPiece && (
                          <div className="w-[78%] h-[78%] opacity-75">
                            <ChessPiece
                              type={placedPiece.type}
                              color={placedPiece.color}
                              pieceSet={settings.pieceSet}
                            />
                          </div>
                        )}
                        {memPhase === 'result' && placedAnswer && !placedAnswer.correct && (
                          <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                            ×
                          </span>
                        )}
                        {memPhase === 'result' && placedAnswer && placedAnswer.correct && (
                          <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  }),
                )}
              </div>

              {memPhase === 'study' && (
                <div className="pointer-events-none absolute top-4 right-4 px-3 py-1.5 rounded-full bg-neutral-950/80 text-white text-xs font-bold tabular-nums shadow-lg">
                  Memoriza · {memCountdown}s
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-5 space-y-4 shadow-sm">
            <div className="space-y-1">
              <h3 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">
                Memoria visual
              </h3>
              <p className="text-xs text-neutral-500">
                Estudia la posición unos segundos y después coloca cada pieza exactamente donde estaba.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
                <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white">
                  {memBest}%
                </div>
                <div className="text-[11px] text-neutral-500">Mejor precisión</div>
              </div>
              <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
                <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {memPhase === 'recall'
                    ? `${memRecallIndex}/${memPieces.length}`
                    : memPhase === 'result'
                      ? `${memHits}/${memPieces.length}`
                      : memConfig.count}
                </div>
                <div className="text-[11px] text-neutral-500">Piezas</div>
              </div>
            </div>

            {memPhase === 'recall' && currentPromptPiece && (
              <div className="rounded-xl border border-emerald-600/35 bg-emerald-700/[0.08] p-4 flex items-center gap-3">
                <div className="w-12 h-12 shrink-0">
                  <ChessPiece
                    type={currentPromptPiece.type}
                    color={currentPromptPiece.color}
                    pieceSet={settings.pieceSet}
                  />
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-emerald-800 dark:text-emerald-300">
                    ¿Dónde estaba?
                  </div>
                  <div className="text-base font-semibold text-neutral-900 dark:text-white">
                    {pieceLabelEs[currentPromptPiece.type]}{' '}
                    {currentPromptPiece.color === 'w' ? 'blanco/a' : 'negro/a'}
                  </div>
                </div>
              </div>
            )}

            {memPhase === 'result' && (
              <div className="rounded-xl border border-emerald-600/30 bg-emerald-500/10 p-3.5 text-sm font-medium text-emerald-900 dark:text-emerald-200">
                Recordaste {memHits} de {memPieces.length} piezas (
                {Math.round((memHits / memPieces.length) * 100)}%). En verde ves la ubicación exacta.
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Dificultad
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {(['easy', 'club', 'master'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={memPhase === 'study' || memPhase === 'recall'}
                    onClick={() => setMemDiff(d)}
                    className={`px-3 py-2 rounded-lg text-left text-xs font-semibold border transition-colors disabled:opacity-50 ${
                      memDiff === d
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {d === 'easy'
                      ? 'Principiante · 4 piezas · 5s'
                      : d === 'club'
                        ? 'Club · 6 piezas · 6s'
                        : 'Maestro · 8 piezas · 7s'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={startMemory}
              disabled={memPhase === 'study'}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors shadow-sm"
            >
              {memPhase === 'result' ? (
                <RotateCcw className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              <span>
                {memPhase === 'study'
                  ? `Observa (${memCountdown}s)...`
                  : memPhase === 'result'
                    ? 'Nuevo reto'
                    : 'Empezar memoria visual'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
