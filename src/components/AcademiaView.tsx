import {
  BookOpen,
  Brain,
  Clock,
  Crosshair,
  Target,
  Trophy,
} from 'lucide-react';
import React, { useState } from 'react';
import type { GameState, VisualSettings } from '../chess/types.ts';
import { AchievementsPanel } from './academia/AchievementsPanel.tsx';
import { CoordinatesTrainer } from './academia/CoordinatesTrainer.tsx';
import { EndgameLab } from './academia/EndgameLab.tsx';
import { OpeningsExplorer } from './academia/OpeningsExplorer.tsx';
import { StandaloneClock } from './academia/StandaloneClock.tsx';
import { VisionTrainer } from './academia/VisionTrainer.tsx';

export type AcademiaSection =
  | 'openings'
  | 'endgames'
  | 'coordinates'
  | 'vision'
  | 'clock'
  | 'achievements';

interface AcademiaViewProps {
  settings: VisualSettings;
  winStreak: number;
  solvedPuzzlesCount: number;
  savedGamesCount: number;
  initialSection?: AcademiaSection;
  onPracticePosition: (state: GameState, label: string) => void;
  onAnalyzePosition: (state: GameState, label: string) => void;
}

const SECTIONS: {
  id: AcademiaSection;
  label: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'openings',
    label: 'Aperturas',
    subtitle: '14 aperturas clásicas con planes y trampas',
    Icon: BookOpen,
  },
  {
    id: 'endgames',
    label: 'Finales',
    subtitle: 'Estudios jugables contra el motor',
    Icon: Target,
  },
  {
    id: 'coordinates',
    label: 'Coordenadas',
    subtitle: 'Velocidad y visión ciega del tablero',
    Icon: Crosshair,
  },
  {
    id: 'vision',
    label: 'Visión',
    subtitle: 'Color de casillas y memoria visual',
    Icon: Brain,
  },
  {
    id: 'clock',
    label: 'Reloj de mesa',
    subtitle: 'Reloj físico dividido para tablero real',
    Icon: Clock,
  },
  {
    id: 'achievements',
    label: 'Logros',
    subtitle: 'Progreso, récords y medallas locales',
    Icon: Trophy,
  },
];

export const AcademiaView: React.FC<AcademiaViewProps> = ({
  settings,
  winStreak,
  solvedPuzzlesCount,
  savedGamesCount,
  initialSection = 'openings',
  onPracticePosition,
  onAnalyzePosition,
}) => {
  const [section, setSection] = useState<AcademiaSection>(initialSection);
  const currentMeta = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  return (
    <div className="max-w-6xl mx-auto w-full py-2 sm:py-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Academia de ajedrez
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            {currentMeta.label}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
            {currentMeta.subtitle}
          </p>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {SECTIONS.map(({ id, label, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border transition-all ${
                active
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                  : 'bg-white dark:bg-[#1a1d21] border-black/10 dark:border-white/10 text-neutral-700 dark:text-neutral-300 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tool */}
      <div className="min-h-[420px]">
        {section === 'openings' && (
          <OpeningsExplorer
            settings={settings}
            onPracticePosition={onPracticePosition}
            onAnalyzePosition={onAnalyzePosition}
          />
        )}
        {section === 'endgames' && (
          <EndgameLab
            settings={settings}
            onAnalyzePosition={onAnalyzePosition}
          />
        )}
        {section === 'coordinates' && <CoordinatesTrainer settings={settings} />}
        {section === 'vision' && <VisionTrainer settings={settings} />}
        {section === 'clock' && <StandaloneClock settings={settings} />}
        {section === 'achievements' && (
          <AchievementsPanel
            winStreak={winStreak}
            solvedPuzzlesCount={solvedPuzzlesCount}
            savedGamesCount={savedGamesCount}
          />
        )}
      </div>
    </div>
  );
};
