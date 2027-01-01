import {
  Award,
  Brain,
  CheckCircle2,
  Crosshair,
  Crown,
  Flame,
  Lock,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import React, { useMemo } from 'react';
import { ENDGAME_DRILLS } from '../../chess/endgames.ts';
import { TACTICAL_PUZZLES } from '../../chess/puzzles.ts';
import { STORAGE_COORD_BEST_KEY } from './CoordinatesTrainer.tsx';
import { STORAGE_ENDGAMES_KEY } from './EndgameLab.tsx';
import { STORAGE_COLOR_BEST_KEY, STORAGE_MEMORY_BEST_KEY } from './VisionTrainer.tsx';

interface AchievementsPanelProps {
  winStreak: number;
  solvedPuzzlesCount: number;
  savedGamesCount: number;
}

interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rarity: 'Bronce' | 'Plata' | 'Oro' | 'Platino';
  progress: number;
  goal: number;
  Icon: React.ComponentType<{ className?: string }>;
}

function readNum(key: string): number {
  try {
    const n = Number(localStorage.getItem(key) ?? '0');
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function readArrayLen(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.length : 0;
  } catch {
    return 0;
  }
}

const RARITY_STYLES: Record<
  AchievementDef['rarity'],
  { badge: string; border: string; iconBg: string }
> = {
  Bronce: {
    badge: 'bg-amber-700/12 text-amber-800 dark:text-amber-300',
    border: 'border-amber-700/30',
    iconBg: 'bg-amber-700/12 text-amber-700 dark:text-amber-400',
  },
  Plata: {
    badge: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
    border: 'border-slate-500/30',
    iconBg: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  },
  Oro: {
    badge: 'bg-yellow-500/18 text-yellow-800 dark:text-yellow-300',
    border: 'border-yellow-500/40',
    iconBg: 'bg-yellow-500/18 text-yellow-700 dark:text-yellow-300',
  },
  Platino: {
    badge: 'bg-emerald-500/18 text-emerald-800 dark:text-emerald-300',
    border: 'border-emerald-500/45',
    iconBg: 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300',
  },
};

export const AchievementsPanel: React.FC<AchievementsPanelProps> = ({
  winStreak,
  solvedPuzzlesCount,
  savedGamesCount,
}) => {
  const stats = useMemo(() => {
    const endgamesDone = readArrayLen(STORAGE_ENDGAMES_KEY);
    const coordBest = readNum(STORAGE_COORD_BEST_KEY);
    const colorBest = readNum(STORAGE_COLOR_BEST_KEY);
    const memoryBest = readNum(STORAGE_MEMORY_BEST_KEY);
    return { endgamesDone, coordBest, colorBest, memoryBest };
  }, []);

  const achievements: AchievementDef[] = useMemo(
    () => [
      {
        id: 'first_game',
        title: 'Primer paso',
        description: 'Completa y guarda tu primera partida.',
        rarity: 'Bronce',
        progress: Math.min(savedGamesCount, 1),
        goal: 1,
        Icon: Swords,
      },
      {
        id: 'collector',
        title: 'Cronista del tablero',
        description: 'Acumula 10 partidas en tu historial local.',
        rarity: 'Plata',
        progress: Math.min(savedGamesCount, 10),
        goal: 10,
        Icon: Award,
      },
      {
        id: 'streak_3',
        title: 'En racha',
        description: 'Alcanza una racha de 3 victorias seguidas.',
        rarity: 'Plata',
        progress: Math.min(winStreak, 3),
        goal: 3,
        Icon: Flame,
      },
      {
        id: 'streak_5',
        title: 'Imparable',
        description: 'Llega a 5 victorias consecutivas.',
        rarity: 'Oro',
        progress: Math.min(winStreak, 5),
        goal: 5,
        Icon: Crown,
      },
      {
        id: 'tactics_3',
        title: 'Ojo táctico',
        description: 'Resuelve 3 ejercicios de táctica.',
        rarity: 'Bronce',
        progress: Math.min(solvedPuzzlesCount, 3),
        goal: 3,
        Icon: Target,
      },
      {
        id: 'tactics_all',
        title: 'Maestro táctico',
        description: 'Resuelve todos los puzzles tácticos disponibles.',
        rarity: 'Platino',
        progress: Math.min(solvedPuzzlesCount, TACTICAL_PUZZLES.length),
        goal: TACTICAL_PUZZLES.length,
        Icon: Trophy,
      },
      {
        id: 'endgame_1',
        title: 'Técnica limpia',
        description: 'Domina tu primer estudio en el laboratorio de finales.',
        rarity: 'Bronce',
        progress: Math.min(stats.endgamesDone, 1),
        goal: 1,
        Icon: Zap,
      },
      {
        id: 'endgame_half',
        title: 'Especialista en finales',
        description: `Domina ${Math.ceil(ENDGAME_DRILLS.length / 2)} estudios de finales.`,
        rarity: 'Oro',
        progress: Math.min(stats.endgamesDone, Math.ceil(ENDGAME_DRILLS.length / 2)),
        goal: Math.ceil(ENDGAME_DRILLS.length / 2),
        Icon: Crown,
      },
      {
        id: 'coord_15',
        title: 'Brújula mental',
        description: 'Consigue 15+ puntos en Coordenadas.',
        rarity: 'Plata',
        progress: Math.min(stats.coordBest, 15),
        goal: 15,
        Icon: Crosshair,
      },
      {
        id: 'coord_30',
        title: 'Visión de rayo',
        description: 'Consigue 30+ puntos en Coordenadas.',
        rarity: 'Platino',
        progress: Math.min(stats.coordBest, 30),
        goal: 30,
        Icon: Crosshair,
      },
      {
        id: 'color_15',
        title: 'Instinto cromático',
        description: 'Acierta 15+ casillas en Color de casillas.',
        rarity: 'Plata',
        progress: Math.min(stats.colorBest, 15),
        goal: 15,
        Icon: Sparkles,
      },
      {
        id: 'memory_100',
        title: 'Memoria fotográfica',
        description: 'Consigue 100% en un reto de Memoria visual.',
        rarity: 'Oro',
        progress: Math.min(stats.memoryBest, 100),
        goal: 100,
        Icon: Brain,
      },
    ],
    [savedGamesCount, winStreak, solvedPuzzlesCount, stats],
  );

  const unlockedCount = achievements.filter((a) => a.progress >= a.goal).length;
  const pctTotal = Math.round((unlockedCount / achievements.length) * 100);

  return (
    <div className="space-y-5">
      {/* Progress hero */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Progreso personal
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            {unlockedCount} de {achievements.length} logros desbloqueados
          </h3>
          <div className="w-full max-w-md h-2.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden mt-2">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-500"
              style={{ width: `${pctTotal}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 shrink-0 text-center">
          <div>
            <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white">
              {winStreak}
            </div>
            <div className="text-[10px] text-neutral-500">Racha</div>
          </div>
          <div>
            <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white">
              {stats.endgamesDone}/{ENDGAME_DRILLS.length}
            </div>
            <div className="text-[10px] text-neutral-500">Finales</div>
          </div>
          <div>
            <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white">
              {stats.coordBest}
            </div>
            <div className="text-[10px] text-neutral-500">Coords</div>
          </div>
          <div>
            <div className="text-xl font-bold tabular-nums text-neutral-900 dark:text-white">
              {stats.memoryBest}%
            </div>
            <div className="text-[10px] text-neutral-500">Memoria</div>
          </div>
        </div>
      </div>

      {/* Achievements Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {achievements.map((ach) => {
          const unlocked = ach.progress >= ach.goal;
          const style = RARITY_STYLES[ach.rarity];
          const pct = Math.min(100, Math.round((ach.progress / Math.max(1, ach.goal)) * 100));
          const Icon = ach.Icon;
          return (
            <div
              key={ach.id}
              className={`rounded-2xl border p-4 transition-all ${
                unlocked
                  ? `bg-white dark:bg-[#1a1d21] ${style.border} shadow-sm`
                  : 'bg-white/60 dark:bg-[#1a1d21]/60 border-black/8 dark:border-white/8 opacity-80'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    unlocked ? style.iconBg : 'bg-black/6 dark:bg-white/8 text-neutral-400'
                  }`}
                >
                  {unlocked ? <Icon className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${style.badge}`}>
                    {ach.rarity}
                  </span>
                  {unlocked && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                </div>
              </div>

              <div className="mt-3 space-y-1">
                <h4 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  {ach.title}
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  {ach.description}
                </p>
              </div>

              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-neutral-500">
                  <span>
                    {ach.progress} / {ach.goal}
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      unlocked ? 'bg-emerald-600' : 'bg-neutral-400 dark:bg-neutral-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
