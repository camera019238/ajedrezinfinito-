import {
  CheckCircle2,
  Lightbulb,
  Microscope,
  RotateCcw,
  Shield,
  Target,
  Trophy,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnalysisEngine } from '../../chess/analysis.ts';
import { ENDGAME_DRILLS, type EndgameDrill } from '../../chess/endgames.ts';
import { makeMove, parseFen } from '../../chess/engine.ts';
import { soundEngine } from '../../chess/sounds.ts';
import type { Arrow, Coord, GameState, PieceType, VisualSettings } from '../../chess/types.ts';
import { ChessBoard } from '../ChessBoard.tsx';

export const STORAGE_ENDGAMES_KEY = 'ajedrez_infinito_endgames_done_v1';

interface EndgameLabProps {
  settings: VisualSettings;
  onAnalyzePosition: (state: GameState, label: string) => void;
  onMasteryChange?: (completedIds: string[]) => void;
}

function loadMastered(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_ENDGAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const EndgameLab: React.FC<EndgameLabProps> = ({
  settings,
  onAnalyzePosition,
  onMasteryChange,
}) => {
  const [selectedId, setSelectedId] = useState<string>(ENDGAME_DRILLS[0].id);
  const [mastered, setMastered] = useState<string[]>(() => loadMastered());
  const [state, setState] = useState<GameState>(() => parseFen(ENDGAME_DRILLS[0].fen));
  const [hintArrow, setHintArrow] = useState<Arrow | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'info' | 'win' | 'fail';
    text: string;
  } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [confettiKey, setConfettiKey] = useState<number | null>(null);
  const engineRef = useRef<AnalysisEngine | null>(null);
  const botTimerRef = useRef<number | null>(null);

  if (!engineRef.current) {
    engineRef.current = new AnalysisEngine();
  }

  const drill: EndgameDrill = useMemo(
    () => ENDGAME_DRILLS.find((d) => d.id === selectedId) ?? ENDGAME_DRILLS[0],
    [selectedId],
  );

  const resetDrill = (nextDrill: EndgameDrill) => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setThinking(false);
    setHintArrow(null);
    setStatusBanner(null);
    setState(parseFen(nextDrill.fen));
  };

  useEffect(() => {
    resetDrill(drill);
    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
      }
    };
  }, [drill]);

  const markMastered = (id: string) => {
    setMastered((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(STORAGE_ENDGAMES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      onMasteryChange?.(next);
      return next;
    });
  };

  const evaluateOutcome = (next: GameState) => {
    const isFinished =
      next.status !== 'playing' && next.status !== 'check';
    if (!isFinished) return false;

    const isDraw =
      next.status === 'stalemate' ||
      next.status === 'draw_50' ||
      next.status === 'draw_repetition' ||
      next.status === 'draw_insufficient' ||
      next.status === 'draw_agreed';

    if (drill.goal === 'win') {
      if (next.winner === 'w') {
        markMastered(drill.id);
        setConfettiKey(Date.now());
        setStatusBanner({
          kind: 'win',
          text: `¡Final dominado! Lograste la victoria en ${Math.ceil(next.history.length / 2)} jugadas.`,
        });
        if (settings.soundEnabled) {
          soundEngine.play('victoryFanfare', settings.soundPack, settings.soundVolume);
        }
      } else {
        setStatusBanner({
          kind: 'fail',
          text: isDraw
            ? 'Fue tablas. Reintenta para encontrar la técnica ganadora.'
            : 'Negras se impusieron. Reintenta este estudio.',
        });
        if (settings.soundEnabled) {
          soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
        }
      }
    } else {
      if (isDraw || next.winner === 'w') {
        markMastered(drill.id);
        setConfettiKey(Date.now());
        setStatusBanner({
          kind: 'win',
          text: isDraw
            ? '¡Tablas conseguidas! Sostuviste la defensa con precisión.'
            : '¡Aún mejor: lograste ganar la posición!',
        });
        if (settings.soundEnabled) {
          soundEngine.play('victoryFanfare', settings.soundPack, settings.soundVolume);
        }
      } else {
        setStatusBanner({
          kind: 'fail',
          text: 'Las negras lograron ganar. Vuelve a intentarlo defendiendo la oposición.',
        });
      }
    }
    return true;
  };

  const handlePlayerMove = (from: Coord, to: Coord, promotion?: PieceType) => {
    if (thinking) return;
    if (state.status !== 'playing' && state.status !== 'check') return;
    if (state.turn !== 'w') return;

    const result = makeMove(state, from, to, promotion);
    if (!result) return;
    const draft = result.state;

    setHintArrow(null);
    setState(draft);

    if (settings.soundEnabled) {
      soundEngine.play(
        draft.status === 'check' || draft.status === 'checkmate'
          ? 'check'
          : result.move.captured
            ? 'capture'
            : 'move',
        settings.soundPack,
        settings.soundVolume,
      );
    }

    if (evaluateOutcome(draft)) return;

    // Bot responds as Black
    setThinking(true);
    botTimerRef.current = window.setTimeout(() => {
      const engine = engineRef.current!;
      const pick = engine.pickBotMove(draft, 3, 0.04, {
        multiPv: 1,
        useQuiescence: true,
        maxNodes: 10000,
        maxMs: 280,
      });
      if (pick) {
        const applied = makeMove(
          draft,
          pick.move.from,
          pick.move.to,
          pick.move.promotion,
        );
        if (applied) {
          const replyState = applied.state;
          setState(replyState);
          if (settings.soundEnabled) {
            soundEngine.play(
              replyState.status === 'check' || replyState.status === 'checkmate'
                ? 'check'
                : applied.move.captured
                  ? 'capture'
                  : 'move',
              settings.soundPack,
              settings.soundVolume,
            );
          }
          evaluateOutcome(replyState);
        }
      }
      setThinking(false);
    }, 280);
  };

  const handleHint = () => {
    if (thinking || state.turn !== 'w') return;
    if (state.status !== 'playing' && state.status !== 'check') return;
    const snap = engineRef.current!.analyzeDepth(state, 4, 1, 16000, 300);
    if (snap.bestMove) {
      setHintArrow({
        from: snap.bestMove.from,
        to: snap.bestMove.to,
        color: '#059669',
      });
      setStatusBanner({
        kind: 'info',
        text: 'Pista activada: sigue la flecha verde en el tablero.',
      });
    }
  };

  const whiteMoves = Math.ceil(
    state.history.filter((h) => h.move.piece.color === 'w').length,
  );
  const lastMove =
    state.history.length > 0 ? state.history[state.history.length - 1].move : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Drill catalog */}
      <div className="lg:col-span-4 space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Estudios de finales
          </span>
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {mastered.length}/{ENDGAME_DRILLS.length} dominados
          </span>
        </div>

        <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {ENDGAME_DRILLS.map((item) => {
            const done = mastered.includes(item.id);
            const active = item.id === drill.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full text-left rounded-xl p-3 border transition-all flex items-start justify-between gap-2 ${
                  active
                    ? 'bg-emerald-700/[0.08] dark:bg-emerald-500/[0.12] border-emerald-600/50 shadow-sm'
                    : 'bg-white dark:bg-[#1a1d21] border-black/10 dark:border-white/10 hover:border-emerald-600/35'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                      {item.title}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>{item.category}</span>
                    <span>·</span>
                    <span>{item.difficulty}</span>
                  </div>
                </div>
                {done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : item.goal === 'draw' ? (
                  <Shield className="w-4 h-4 text-sky-600 shrink-0 mt-0.5 opacity-75" />
                ) : (
                  <Target className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 opacity-75" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Playable board & instructions */}
      <div className="lg:col-span-8 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7">
          <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-2 shadow-sm">
            <div className="aspect-square w-full">
              <ChessBoard
                state={state}
                settings={{ ...settings, showEvalBar: false }}
                interactive={!thinking}
                allowedColor="w"
                lastMove={lastMove}
                customArrows={hintArrow ? [hintArrow] : []}
                onMove={handlePlayerMove}
                confettiKey={confettiKey}
              />
            </div>
          </div>
        </div>

        <div className="xl:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-5 space-y-4 shadow-sm">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  drill.goal === 'win'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'bg-sky-500/15 text-sky-800 dark:text-sky-300'
                }`}
              >
                {drill.goal === 'win' ? 'Objetivo: Ganar' : 'Objetivo: Tablas'}
              </span>
              {mastered.includes(drill.id) && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <Trophy className="w-3 h-3" /> Dominado
                </span>
              )}
            </div>
            <h3 className="font-display text-xl font-semibold tracking-tight text-neutral-900 dark:text-white">
              {drill.title}
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              {drill.goalLabel}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
              <div className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">
                {whiteMoves}
              </div>
              <div className="text-[11px] text-neutral-500">Tus jugadas</div>
            </div>
            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] p-3 text-center">
              <div className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">
                {drill.parMoves ? `≤ ${drill.parMoves}` : '—'}
              </div>
              <div className="text-[11px] text-neutral-500">Meta ideal</div>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-700/[0.06] dark:bg-emerald-500/[0.09] border border-emerald-700/20 p-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
            <strong className="font-semibold text-emerald-800 dark:text-emerald-300">
              Consejo:
            </strong>{' '}
            {drill.tip}
          </div>

          {statusBanner && (
            <div
              className={`rounded-xl p-3 text-xs font-medium border ${
                statusBanner.kind === 'win'
                  ? 'bg-emerald-500/15 border-emerald-600/35 text-emerald-900 dark:text-emerald-200'
                  : statusBanner.kind === 'fail'
                    ? 'bg-rose-500/15 border-rose-600/35 text-rose-900 dark:text-rose-200'
                    : 'bg-sky-500/12 border-sky-600/25 text-sky-900 dark:text-sky-200'
              }`}
            >
              {statusBanner.text}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleHint}
              disabled={thinking || state.turn !== 'w' || (state.status !== 'playing' && state.status !== 'check')}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold transition-colors"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Mostrar pista del motor</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => resetDrill(drill)}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                onClick={() => onAnalyzePosition(state, drill.title)}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-semibold transition-colors"
              >
                <Microscope className="w-3.5 h-3.5" />
                <span>Analizar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
