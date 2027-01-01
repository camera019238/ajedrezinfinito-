import {
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Microscope,
  Pause,
  Play,
  Search,
  Sparkles,
  Swords,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  createStandardState,
  formatMoveSan,
  getLegalMoves,
  makeMove,
  stateToFen,
} from '../../chess/engine.ts';
import {
  OPENING_CATEGORY_LABELS,
  OPENINGS_LIBRARY,
  type OpeningCategory,
  type OpeningEntry,
} from '../../chess/openings.ts';
import type { GameState, VisualSettings } from '../../chess/types.ts';
import { ChessBoard } from '../ChessBoard.tsx';

interface OpeningsExplorerProps {
  settings: VisualSettings;
  onPracticePosition: (state: GameState, label: string) => void;
  onAnalyzePosition: (state: GameState, label: string) => void;
}

export const OpeningsExplorer: React.FC<OpeningsExplorerProps> = ({
  settings,
  onPracticePosition,
  onAnalyzePosition,
}) => {
  const [category, setCategory] = useState<'todas' | OpeningCategory>('todas');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(OPENINGS_LIBRARY[0].id);
  const [ply, setPly] = useState<number>(0);
  const [playing, setPlaying] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return OPENINGS_LIBRARY.filter((op) => {
      if (category !== 'todas' && op.category !== category) return false;
      if (!q) return true;
      return (
        op.name.toLowerCase().includes(q) ||
        op.eco.toLowerCase().includes(q) ||
        op.summary.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const selected: OpeningEntry = useMemo(
    () =>
      OPENINGS_LIBRARY.find((o) => o.id === selectedId) ??
      filtered[0] ??
      OPENINGS_LIBRARY[0],
    [selectedId, filtered],
  );

  const states = useMemo(() => {
    const normalize = (s: string) =>
      s.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').replace(/[+#]+$/g, '');
    const list: GameState[] = [createStandardState()];
    let current = list[0];
    for (const sanToken of selected.moves) {
      const legal = getLegalMoves(current);
      const normTok = normalize(sanToken);
      const matched = legal.find((m) => {
        const s = formatMoveSan(current, m, legal);
        return s === sanToken || normalize(s) === normTok;
      });
      if (!matched) break;
      const res = makeMove(current, matched.from, matched.to, matched.promotion);
      if (!res) break;
      current = res.state;
      list.push(current);
    }
    return list;
  }, [selected]);

  const maxPly = states.length - 1;
  const safePly = Math.min(ply, maxPly);
  const activeState = states[safePly] ?? states[0];
  const lastMove =
    activeState.history.length > 0
      ? activeState.history[activeState.history.length - 1].move
      : null;

  useEffect(() => {
    setPly(states.length - 1);
    setPlaying(false);
  }, [selected.id, states.length]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setPly((p) => {
        if (p >= maxPly) {
          setPlaying(false);
          return p;
        }
        return p + 1;
      });
    }, 850);
    return () => window.clearInterval(id);
  }, [playing, maxPly]);

  const handleTogglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (safePly >= maxPly) setPly(0);
    setPlaying(true);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Catalog */}
      <div className="lg:col-span-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar apertura o código ECO..."
            className="w-full pl-9 pr-3 py-2.5 text-base sm:text-sm rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['todas', 'abiertas', 'semiabiertas', 'cerradas', 'flanco', 'gambitos'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                  category === cat
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white dark:bg-[#1a1d21] border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {OPENING_CATEGORY_LABELS[cat]}
              </button>
            ),
          )}
        </div>

        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-black/15 dark:border-white/15 p-6 text-center text-xs text-neutral-500">
              No se encontraron aperturas para esa búsqueda.
            </div>
          ) : (
            filtered.map((op) => {
              const isSelected = op.id === selected.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => setSelectedId(op.id)}
                  className={`w-full text-left rounded-xl p-3 border transition-all ${
                    isSelected
                      ? 'bg-emerald-700/[0.08] dark:bg-emerald-500/[0.12] border-emerald-600/50 shadow-sm'
                      : 'bg-white dark:bg-[#1a1d21] border-black/10 dark:border-white/10 hover:border-emerald-600/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                      {op.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/6 dark:bg-white/10 text-[10px] font-mono font-semibold text-neutral-700 dark:text-neutral-300 shrink-0">
                      {op.eco}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>{op.difficulty}</span>
                    <span>{op.moves.length} medias jugadas</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Board & Strategic Guide */}
      <div className="lg:col-span-8 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 space-y-3">
          <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-2 shadow-sm">
            <div className="aspect-square w-full">
              <ChessBoard
                state={activeState}
                settings={{ ...settings, showEvalBar: false }}
                interactive={false}
                lastMove={lastMove}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setPly(0);
                }}
                disabled={safePly === 0}
                className="w-9 h-9 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] flex items-center justify-center disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Inicio"
              >
                <ChevronFirst className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setPly((p) => Math.max(0, p - 1));
                }}
                disabled={safePly === 0}
                className="w-9 h-9 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] flex items-center justify-center disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
                  playing
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white dark:bg-[#1a1d21] border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                aria-label={playing ? 'Pausar' : 'Reproducir'}
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setPly((p) => Math.min(maxPly, p + 1));
                }}
                disabled={safePly >= maxPly}
                className="w-9 h-9 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] flex items-center justify-center disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setPly(maxPly);
                }}
                disabled={safePly >= maxPly}
                className="w-9 h-9 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] flex items-center justify-center disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Final"
              >
                <ChevronLast className="w-4 h-4" />
              </button>
            </div>
            <span className="text-xs font-mono text-neutral-500 tabular-nums">
              {safePly}/{maxPly}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onPracticePosition(activeState, selected.name)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors shadow-sm"
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Practicar aquí</span>
            </button>
            <button
              type="button"
              onClick={() => onAnalyzePosition(activeState, selected.name)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1a1d21] hover:bg-black/5 dark:hover:bg-white/5 text-xs font-semibold transition-colors"
            >
              <Microscope className="w-3.5 h-3.5" />
              <span>Analizar posición</span>
            </button>
          </div>
        </div>

        {/* Plans & Move list */}
        <div className="xl:col-span-6 space-y-4 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-5 shadow-sm">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 text-[11px] font-mono font-semibold">
                <BookOpen className="w-3 h-3" />
                {selected.eco}
              </span>
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {OPENING_CATEGORY_LABELS[selected.category]} · {selected.difficulty}
              </span>
            </div>
            <h3 className="font-display text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
              {selected.name}
            </h3>
            <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
              {selected.summary}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
              Línea principal (pulsa una jugada)
            </div>
            <div className="flex flex-wrap gap-1">
              {selected.moves.slice(0, maxPly).map((san, idx) => {
                const moveNum = Math.floor(idx / 2) + 1;
                const isWhite = idx % 2 === 0;
                const active = safePly === idx + 1;
                return (
                  <button
                    key={`${selected.id}-${idx}`}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setPly(idx + 1);
                    }}
                    className={`px-2 py-1 rounded-md text-xs font-mono transition-colors ${
                      active
                        ? 'bg-emerald-700 text-white font-semibold'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/10 text-neutral-800 dark:text-neutral-200'
                    }`}
                  >
                    {isWhite ? `${moveNum}.` : ''}
                    {san}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1">
            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.03] border border-black/8 dark:border-white/8 p-3 space-y-1.5">
              <div className="text-xs font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-white border border-neutral-400 shrink-0" />
                Plan de Blancas
              </div>
              <ul className="space-y-1 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed list-disc pl-4">
                {selected.whitePlan.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.03] border border-black/8 dark:border-white/8 p-3 space-y-1.5">
              <div className="text-xs font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-neutral-900 dark:bg-neutral-300 shrink-0" />
                Plan de Negras
              </div>
              <ul className="space-y-1 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed list-disc pl-4">
                {selected.blackPlan.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>

            {selected.keyTrap && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-600/25 p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong className="font-semibold">Idea clave:</strong> {selected.keyTrap}
                </span>
              </div>
            )}
          </div>

          <div className="pt-1 text-[10px] font-mono text-neutral-400 truncate" title={stateToFen(activeState)}>
            FEN: {stateToFen(activeState)}
          </div>
        </div>
      </div>
    </div>
  );
};
