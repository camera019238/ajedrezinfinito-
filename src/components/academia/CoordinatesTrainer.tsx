import { Crosshair, Eye, EyeOff, Flame, Play, RotateCcw, Trophy } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { soundEngine } from '../../chess/sounds.ts';
import type { VisualSettings } from '../../chess/types.ts';
import { BOARD_THEMES } from '../../chess/types.ts';

export const STORAGE_COORD_BEST_KEY = 'ajedrez_infinito_coord_best_v1';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function randomSquare(): { file: number; rank: number; name: string } {
  const file = Math.floor(Math.random() * 8);
  const rank = Math.floor(Math.random() * 8); // 0 = rank 1, 7 = rank 8
  return { file, rank, name: `${FILES[file]}${rank + 1}` };
}

function loadBest(): number {
  try {
    const val = Number(localStorage.getItem(STORAGE_COORD_BEST_KEY) ?? '0');
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

interface CoordinatesTrainerProps {
  settings: VisualSettings;
  onBestChange?: (best: number) => void;
}

export const CoordinatesTrainer: React.FC<CoordinatesTrainerProps> = ({
  settings,
  onBestChange,
}) => {
  const [duration, setDuration] = useState<30 | 60 | 0>(30); // 0 = free
  const [sideMode, setSideMode] = useState<'w' | 'b' | 'both'>('w');
  const [showLabels, setShowLabels] = useState(false);

  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(30);
  const [flipped, setFlipped] = useState(false);

  const [target, setTarget] = useState(() => randomSquare());
  const [score, setScore] = useState(0);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState<number>(() => loadBest());
  const [flash, setFlash] = useState<{ file: number; rank: number; ok: boolean } | null>(null);

  const theme =
    settings.boardTheme === 'custom'
      ? { light: settings.customLightSquare, dark: settings.customDarkSquare }
      : (BOARD_THEMES[settings.boardTheme] ?? BOARD_THEMES.emerald);

  const pickNextSide = useCallback((): boolean => {
    if (sideMode === 'w') return false;
    if (sideMode === 'b') return true;
    return Math.random() < 0.5;
  }, [sideMode]);

  const startSession = () => {
    setScore(0);
    setHits(0);
    setMisses(0);
    setStreak(0);
    setFlash(null);
    setFinished(false);
    setTimeLeft(duration);
    setFlipped(pickNextSide());
    setTarget(randomSquare());
    setRunning(true);
    if (settings.soundEnabled) {
      soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
    }
  };

  useEffect(() => {
    if (!running || duration === 0) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          if (settings.soundEnabled) {
            soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
          }
          return 0;
        }
        if (prev <= 6 && settings.soundEnabled) {
          soundEngine.play('tick', settings.soundPack, settings.soundVolume * 0.6);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, duration, settings.soundEnabled, settings.soundPack, settings.soundVolume]);

  useEffect(() => {
    if (finished && score > best) {
      setBest(score);
      try {
        localStorage.setItem(STORAGE_COORD_BEST_KEY, String(score));
      } catch {
        // ignore storage errors
      }
      onBestChange?.(score);
    }
  }, [finished, score, best, onBestChange]);

  const handleSquareTap = (file: number, rank: number) => {
    if (!running) return;
    const ok = file === target.file && rank === target.rank;
    setFlash({ file, rank, ok });
    window.setTimeout(() => setFlash(null), 260);

    if (ok) {
      const nextStreak = streak + 1;
      const bonus = nextStreak >= 5 ? 2 : 1;
      setStreak(nextStreak);
      setHits((h) => h + 1);
      setScore((s) => {
        const next = s + bonus;
        if (duration === 0 && next > best) {
          setBest(next);
          try {
            localStorage.setItem(STORAGE_COORD_BEST_KEY, String(next));
          } catch {
            // ignore
          }
          onBestChange?.(next);
        }
        return next;
      });
      if (settings.soundEnabled) {
        soundEngine.play('move', settings.soundPack, settings.soundVolume);
      }
      setTarget(randomSquare());
      if (sideMode === 'both') setFlipped(Math.random() < 0.5);
    } else {
      setStreak(0);
      setMisses((m) => m + 1);
      if (settings.soundEnabled) {
        soundEngine.play('illegal', settings.soundPack, settings.soundVolume * 0.7);
      }
    }
  };

  const accuracy = hits + misses > 0 ? Math.round((hits / (hits + misses)) * 100) : 100;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Board */}
      <div className="lg:col-span-7">
        <div className="relative rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-2.5 shadow-sm max-w-[540px] mx-auto">
          <div className="grid grid-cols-8 aspect-square w-full rounded-xl overflow-hidden select-none">
            {Array.from({ length: 8 }).map((_, dr) =>
              Array.from({ length: 8 }).map((__, dc) => {
                const rank = flipped ? dr : 7 - dr;
                const file = flipped ? 7 - dc : dc;
                const isLight = (file + rank) % 2 === 1;
                const isFlashed = flash && flash.file === file && flash.rank === rank;

                return (
                  <button
                    key={`${dr}-${dc}`}
                    type="button"
                    onClick={() => handleSquareTap(file, rank)}
                    aria-label={`${FILES[file]}${rank + 1}`}
                    style={{
                      backgroundColor: isFlashed
                        ? flash.ok
                          ? '#10b981'
                          : '#e11d48'
                        : isLight
                          ? theme.light
                          : theme.dark,
                    }}
                    className={`relative w-full h-full flex items-center justify-center transition-transform active:scale-95 ${
                      running ? 'cursor-pointer hover:brightness-105' : 'cursor-default'
                    }`}
                  >
                    {showLabels && dr === 7 && (
                      <span
                        className="absolute bottom-0.5 right-1 text-[10px] font-bold opacity-65 pointer-events-none"
                        style={{ color: isLight ? theme.dark : theme.light }}
                      >
                        {FILES[file]}
                      </span>
                    )}
                    {showLabels && dc === 0 && (
                      <span
                        className="absolute top-0.5 left-1 text-[10px] font-bold opacity-65 pointer-events-none"
                        style={{ color: isLight ? theme.dark : theme.light }}
                      >
                        {rank + 1}
                      </span>
                    )}
                  </button>
                );
              }),
            )}
          </div>

          {running && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="px-6 py-3 rounded-2xl bg-neutral-950/75 backdrop-blur-sm text-white shadow-xl border border-white/15 text-center">
                <div className="text-[10px] uppercase tracking-widest text-white/70 font-medium">
                  Encuentra
                </div>
                <div className="font-display text-5xl font-bold tracking-tight leading-none mt-0.5">
                  {target.name}
                </div>
              </div>
            </div>
          )}

          {!running && (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-950/45 backdrop-blur-[2px] p-4">
              <div className="rounded-2xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 shadow-2xl p-6 text-center max-w-xs w-full space-y-4">
                {finished ? (
                  <>
                    <div className="w-12 h-12 rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-neutral-900 dark:text-white">
                        {score} puntos
                      </h3>
                      <p className="text-xs text-neutral-500 mt-1">
                        {hits} aciertos · {misses} fallos · {accuracy}% precisión
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                      <Crosshair className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">
                        Visión de coordenadas
                      </h3>
                      <p className="text-xs text-neutral-500 mt-1">
                        Pulsa cada casilla lo más rápido posible. Con racha de 5+ ganas puntos dobles.
                      </p>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={startSession}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors shadow-sm"
                >
                  {finished ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{finished ? 'Repetir reto' : 'Empezar ahora'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Controls & live stats */}
      <div className="lg:col-span-5 space-y-4 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-5 shadow-sm">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
            <div className="text-2xl font-bold tabular-nums text-neutral-900 dark:text-white">
              {score}
            </div>
            <div className="text-[11px] text-neutral-500">Puntos</div>
          </div>
          <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
            <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {duration === 0 ? '∞' : `${timeLeft}s`}
            </div>
            <div className="text-[11px] text-neutral-500">Tiempo</div>
          </div>
          <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
            <div className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-white inline-flex items-center gap-1 justify-center">
              <Flame className={`w-4 h-4 ${streak >= 5 ? 'text-amber-500' : 'text-neutral-400'}`} />
              {streak}
            </div>
            <div className="text-[11px] text-neutral-500">Racha {streak >= 5 ? '(x2)' : ''}</div>
          </div>
          <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
            <div className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">
              {best}
            </div>
            <div className="text-[11px] text-neutral-500">Récord personal</div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Modalidad
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {([30, 60, 0] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                disabled={running}
                onClick={() => {
                  setDuration(sec);
                  setTimeLeft(sec);
                }}
                className={`py-2 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                  duration === sec
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {sec === 0 ? 'Libre' : `${sec} seg`}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Perspectiva
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'w' as const, label: 'Blancas' },
              { id: 'b' as const, label: 'Negras' },
              { id: 'both' as const, label: 'Alternar' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={running}
                onClick={() => {
                  setSideMode(opt.id);
                  setFlipped(opt.id === 'b');
                }}
                className={`py-2 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                  sideMode === opt.id
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium transition-colors"
        >
          <span className="flex items-center gap-2">
            {showLabels ? <Eye className="w-4 h-4 text-emerald-600" /> : <EyeOff className="w-4 h-4 text-neutral-400" />}
            Mostrar letras y números
          </span>
          <span className="text-[11px] font-semibold text-neutral-500">
            {showLabels ? 'Sí' : 'Ocultas'}
          </span>
        </button>

        {running && (
          <div className="space-y-2 pt-1">
            <div className="text-xs text-neutral-500 flex items-center justify-between">
              <span>Precisión actual</span>
              <span className="font-semibold tabular-nums">{accuracy}%</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setFinished(true);
              }}
              className="w-full py-2.5 rounded-xl border border-rose-500/35 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 text-xs font-semibold transition-colors"
            >
              Terminar sesión
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
