import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Clock,
  Crosshair,
  GraduationCap,
  Lightbulb,
  Microscope,
  Play,
  Plus,
  Shield,
  SlidersHorizontal,
  Swords,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import React from 'react';
import { TACTICAL_PUZZLES } from '../chess/puzzles.ts';
import { FirebaseAccountButton } from './FirebaseAccountButton.tsx';

export type MainMenuDestination =
  | 'play'
  | 'academia'
  | 'review'
  | 'analysis'
  | 'customize'
  | 'multiplayer'
  | 'admin';

export type MainMenuAcademiaSection =
  | 'openings'
  | 'endgames'
  | 'coordinates'
  | 'vision'
  | 'clock'
  | 'achievements';

interface MainMenuViewProps {
  hasActiveGame: boolean;
  activeMovesCount: number;
  activeTurn: 'w' | 'b';
  activeModeLabel: string;
  activeBoardDims: string;
  solvedPuzzlesCount: number;
  savedGamesCount: number;
  canUseLiveAnalysis: boolean;
  onSelectDestination: (tab: MainMenuDestination) => void;
  onOpenAcademiaSection?: (section: MainMenuAcademiaSection) => void;
  onContinueGame: () => void;
  onNewGame: () => void;
  onOpenQuiz: () => void;
}

interface MenuCardDef {
  id: MainMenuDestination;
  title: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  iconBgClass: string;
  note?: string;
}

export const MainMenuView: React.FC<MainMenuViewProps> = ({
  hasActiveGame,
  activeMovesCount,
  activeTurn,
  activeModeLabel,
  activeBoardDims,
  solvedPuzzlesCount,
  savedGamesCount,
  canUseLiveAnalysis,
  onSelectDestination,
  onOpenAcademiaSection,
  onContinueGame,
  onNewGame,
  onOpenQuiz,
}) => {
  const menuItems: MenuCardDef[] = [
    {
      id: 'play',
      title: 'Jugar',
      description: 'Contra el motor o dos jugadores en este dispositivo, con reloj y táctica.',
      Icon: Swords,
      accentClass: 'group-hover:border-emerald-600/50 dark:group-hover:border-emerald-500/50',
      iconBgClass: 'bg-emerald-700/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
    },
    {
      id: 'multiplayer',
      title: 'En vivo',
      description: 'Crea o únete a salas multijugador en tiempo real con reglas y tamaños libres.',
      Icon: Users,
      accentClass: 'group-hover:border-sky-600/50 dark:group-hover:border-sky-500/50',
      iconBgClass: 'bg-sky-700/10 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
    },
    {
      id: 'analysis',
      title: 'Análisis',
      description: 'Evaluación con el motor en servidor, variantes recomendadas y flechas.',
      Icon: Microscope,
      accentClass: 'group-hover:border-indigo-600/50 dark:group-hover:border-indigo-500/50',
      iconBgClass: 'bg-indigo-700/10 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400',
      note: !canUseLiveAnalysis && hasActiveGame ? 'Disponible al terminar la partida' : undefined,
    },
    {
      id: 'review',
      title: 'Revisión',
      description: 'Informe de precisión, errores graves, aperturas y mejores jugadas.',
      Icon: ClipboardCheck,
      accentClass: 'group-hover:border-amber-600/50 dark:group-hover:border-amber-500/50',
      iconBgClass: 'bg-amber-700/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
    },
    {
      id: 'customize',
      title: 'Personalizar',
      description: 'Temas del tablero, estilo de piezas, animaciones y editor de posiciones.',
      Icon: SlidersHorizontal,
      accentClass: 'group-hover:border-violet-600/50 dark:group-hover:border-violet-500/50',
      iconBgClass: 'bg-violet-700/10 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
    },
    {
      id: 'academia',
      title: 'Academia',
      description: 'Aperturas, finales contra motor, coordenadas, memoria visual, reloj de mesa y logros.',
      Icon: GraduationCap,
      accentClass: 'group-hover:border-teal-600/50 dark:group-hover:border-teal-500/50',
      iconBgClass: 'bg-teal-700/10 text-teal-700 dark:bg-teal-500/15 dark:text-teal-400',
    },
    {
      id: 'admin',
      title: 'Admin',
      description: 'Panel de administración cifrado y herramientas avanzadas de la sala.',
      Icon: Shield,
      accentClass: 'group-hover:border-neutral-500/50 dark:group-hover:border-neutral-400/40',
      iconBgClass: 'bg-neutral-900/8 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
    },
  ];

  const turnLabel = activeTurn === 'w' ? 'Turno de blancas' : 'Turno de negras';
  const moveText =
    activeMovesCount === 1 ? '1 jugada' : `${activeMovesCount} jugadas`;

  return (
    <div className="max-w-5xl mx-auto w-full py-2 sm:py-6 space-y-5 sm:space-y-7">
      {/* Hero Banner */}
      <section className="relative rounded-2xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 p-5 sm:p-8 shadow-sm">
        {/* Subtle decorative chessboard corner motif */}
        <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 overflow-hidden rounded-2xl">
          <svg
            viewBox="0 0 160 160"
            className="absolute -right-4 -top-4 w-40 h-40 sm:w-52 sm:h-52 text-emerald-900/[0.05] dark:text-emerald-300/[0.05]"
          >
            {Array.from({ length: 4 }).map((_, r) =>
              Array.from({ length: 4 }).map((__, c) =>
                (r + c) % 2 === 0 ? (
                  <rect key={`${r}-${c}`} x={c * 40} y={r * 40} width="40" height="40" fill="currentColor" />
                ) : null,
              ),
            )}
          </svg>
        </div>

        <div className="relative z-10 flex flex-col gap-5 sm:gap-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl space-y-1.5 min-w-0">
              <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-900 dark:text-white">
                Menú principal
              </h1>
              <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400">
                Elige a dónde quieres ir. Todo tu progreso, ajustes y partidas se guardan automáticamente en este dispositivo.
              </p>
            </div>
            <div className="shrink-0">
              <FirebaseAccountButton prominent />
            </div>
          </div>

          {hasActiveGame ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-xl bg-emerald-700/[0.06] dark:bg-emerald-500/[0.09] border border-emerald-700/20 dark:border-emerald-500/25 p-4">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                  Partida en curso
                </div>
                <div className="text-sm font-medium text-neutral-900 dark:text-white truncate">
                  {activeModeLabel} · {activeBoardDims} · {moveText}
                </div>
                <div className="text-xs text-neutral-600 dark:text-neutral-400">
                  {turnLabel}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onContinueGame}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors shadow-sm"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Continuar partida</span>
                </button>
                <button
                  type="button"
                  onClick={onNewGame}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#23272e] border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-neutral-800 dark:text-neutral-200 text-sm font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onNewGame}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors shadow-sm"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Nueva partida</span>
              </button>
              <button
                type="button"
                onClick={onOpenQuiz}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-neutral-800 dark:text-neutral-200 text-sm font-medium transition-colors"
              >
                <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Quiz con pistas</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Navigation Grid (moved from bottom tabs) */}
      <section aria-label="Secciones principales" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {menuItems.map(({ id, title, description, Icon, accentClass, iconBgClass, note }) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelectDestination(id)}
            className={`group text-left rounded-2xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 p-4 sm:p-5 transition-all duration-150 hover:shadow-md active:scale-[0.99] flex flex-col justify-between gap-3 ${accentClass}`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBgClass}`}>
                  <Icon className="w-5 h-5" />
                </span>
                <ArrowRight className="w-4 h-4 text-neutral-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-neutral-700 dark:group-hover:text-neutral-200" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-white">
                  {title}
                </h2>
                <p className="text-xs sm:text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {description}
                </p>
              </div>
            </div>
            {note && (
              <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {note}
              </div>
            )}
          </button>
        ))}
      </section>

      {/* Quick Academia Tools Strip */}
      <section className="rounded-2xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Acceso rápido a la Academia
          </div>
          <button
            type="button"
            onClick={() => onSelectDestination('academia')}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
          >
            Ver todo <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            { id: 'openings' as const, label: 'Aperturas', Icon: BookOpen },
            { id: 'endgames' as const, label: 'Finales', Icon: Target },
            { id: 'coordinates' as const, label: 'Coordenadas', Icon: Crosshair },
            { id: 'clock' as const, label: 'Reloj físico', Icon: Clock },
            { id: 'achievements' as const, label: 'Logros', Icon: Trophy },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() =>
                onOpenAcademiaSection
                  ? onOpenAcademiaSection(id)
                  : onSelectDestination('academia')
              }
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] hover:bg-emerald-700/10 hover:text-emerald-800 dark:hover:text-emerald-300 border border-black/6 dark:border-white/8 text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors"
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Secondary Actions & Local Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={onOpenQuiz}
          className="sm:col-span-2 group flex items-center justify-between gap-4 rounded-xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 hover:border-amber-600/40 dark:hover:border-amber-500/40 px-4 py-3.5 text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Lightbulb className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                Generador de quizzes con pistas
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 truncate">
                Entrena aperturas, táctica, finales y reglas paso a paso.
              </div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-neutral-400 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-neutral-700 dark:group-hover:text-neutral-200" />
        </button>

        <div className="rounded-xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 px-4 py-3.5 flex items-center justify-around gap-3">
          <div className="text-center">
            <div className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-white leading-tight">
              {solvedPuzzlesCount}/{TACTICAL_PUZZLES.length}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Táctica
            </div>
          </div>
          <div className="h-7 w-px bg-black/10 dark:bg-white/10" />
          <div className="text-center">
            <div className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-white leading-tight">
              {savedGamesCount}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Guardadas
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
