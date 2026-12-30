import {
  Check,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  Microscope,
  RefreshCw,
  RotateCcw,
  Scissors,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { parseFen } from '../chess/engine.ts';
import {
  DEFAULT_QUIZ_STATS,
  QUIZ_CATEGORY_OPTIONS,
  generateQuiz,
} from '../chess/quizzes.ts';
import type {
  QuizCategory,
  QuizDifficulty,
  QuizQuestion,
  QuizStats,
} from '../chess/quizzes.ts';
import { soundEngine } from '../chess/sounds.ts';
import type { VisualSettings } from '../chess/types.ts';
import { BOARD_THEMES } from '../chess/types.ts';
import { ChessPiece } from './ChessPiece.tsx';
import { TrophySvg } from './SymbolIcons.tsx';

const STORAGE_QUIZ_KEY = 'ajedrez_infinito_quizzes_v1';

interface SavedQuizSession {
  category: QuizCategory;
  difficulty: QuizDifficulty;
  count: number;
  questions: QuizQuestion[];
  currentIndex: number;
  selectedOption: number | null;
  answers: { questionId: string; chosen: number; correct: boolean; hintsUsed: number }[];
  hintsShown: number; // 0, 1, or 2
  eliminatedIndices: number[];
  finished: boolean;
  stats: QuizStats;
}

function loadSavedQuizSession(): SavedQuizSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_QUIZ_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedQuizSession>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      category: parsed.category || 'mix',
      difficulty: parsed.difficulty || 'all',
      count: typeof parsed.count === 'number' ? parsed.count : 8,
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      currentIndex: typeof parsed.currentIndex === 'number' ? parsed.currentIndex : 0,
      selectedOption: typeof parsed.selectedOption === 'number' ? parsed.selectedOption : null,
      answers: Array.isArray(parsed.answers) ? parsed.answers : [],
      hintsShown: typeof parsed.hintsShown === 'number' ? parsed.hintsShown : 0,
      eliminatedIndices: Array.isArray(parsed.eliminatedIndices) ? parsed.eliminatedIndices : [],
      finished: Boolean(parsed.finished),
      stats: { ...DEFAULT_QUIZ_STATS, ...(parsed.stats || {}) },
    };
  } catch {
    return null;
  }
}

interface QuizGeneratorViewProps {
  settings: VisualSettings;
  onClose?: () => void;
  onOpenFenOnBoard?: (fen: string) => void;
}

const MiniQuizBoard: React.FC<{
  fen: string;
  highlightSquares?: string[];
  settings: VisualSettings;
}> = ({ fen, highlightSquares = [], settings }) => {
  const parsed = useMemo(() => {
    try {
      return parseFen(fen, 8, 8);
    } catch {
      return null;
    }
  }, [fen]);

  const theme = useMemo(() => {
    if (settings.boardTheme === 'custom') {
      return { light: settings.customLightSquare, dark: settings.customDarkSquare };
    }
    const found = BOARD_THEMES[settings.boardTheme] ?? BOARD_THEMES.emerald;
    return { light: found.light, dark: found.dark };
  }, [settings.boardTheme, settings.customLightSquare, settings.customDarkSquare]);

  if (!parsed) return null;
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const hlSet = new Set(highlightSquares.map((s) => s.toLowerCase()));

  return (
    <div className="w-full max-w-[230px] sm:max-w-[250px] mx-auto aspect-square rounded-lg overflow-hidden border border-black/15 dark:border-white/15 shadow-sm grid grid-cols-8 grid-rows-8 shrink-0">
      {parsed.board.map((row, r) =>
        row.map((piece, c) => {
          const isLight = (r + c) % 2 === 0;
          const sq = `${files[c]}${8 - r}`;
          const isHl = hlSet.has(sq);
          return (
            <div
              key={sq}
              className="relative flex items-center justify-center"
              style={{
                backgroundColor: isLight ? theme.light : theme.dark,
              }}
            >
              {isHl && (
                <div className="absolute inset-0 bg-amber-400/50 ring-2 ring-inset ring-amber-500 pointer-events-none" />
              )}
              {piece && (
                <div className="w-[84%] h-[84%] relative z-10 pointer-events-none">
                  <ChessPiece type={piece.type} color={piece.color} pieceSet={settings.pieceSet} />
                </div>
              )}
              {r === 7 && (
                <span className="absolute bottom-[1px] right-[2px] text-[7px] font-mono leading-none opacity-65 pointer-events-none select-none text-neutral-900">
                  {files[c]}
                </span>
              )}
              {c === 0 && (
                <span className="absolute top-[1px] left-[2px] text-[7px] font-mono leading-none opacity-65 pointer-events-none select-none text-neutral-900">
                  {8 - r}
                </span>
              )}
            </div>
          );
        }),
      )}
    </div>
  );
};

export const QuizGeneratorView: React.FC<QuizGeneratorViewProps> = ({
  settings,
  onClose,
  onOpenFenOnBoard,
}) => {
  const initial = useMemo(() => loadSavedQuizSession(), []);
  const [category, setCategory] = useState<QuizCategory>(initial?.category ?? 'mix');
  const [difficulty, setDifficulty] = useState<QuizDifficulty>(initial?.difficulty ?? 'all');
  const [count, setCount] = useState<number>(initial?.count ?? 8);
  const [questions, setQuestions] = useState<QuizQuestion[]>(initial?.questions ?? []);
  const [currentIndex, setCurrentIndex] = useState<number>(initial?.currentIndex ?? 0);
  const [selectedOption, setSelectedOption] = useState<number | null>(initial?.selectedOption ?? null);
  const [answers, setAnswers] = useState<
    { questionId: string; chosen: number; correct: boolean; hintsUsed: number }[]
  >(initial?.answers ?? []);
  const [hintsShown, setHintsShown] = useState<number>(initial?.hintsShown ?? 0);
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>(initial?.eliminatedIndices ?? []);
  const [finished, setFinished] = useState<boolean>(initial?.finished ?? false);
  const [stats, setStats] = useState<QuizStats>(initial?.stats ?? DEFAULT_QUIZ_STATS);

  useEffect(() => {
    try {
      const payload: SavedQuizSession = {
        category,
        difficulty,
        count,
        questions,
        currentIndex,
        selectedOption,
        answers,
        hintsShown,
        eliminatedIndices,
        finished,
        stats,
      };
      localStorage.setItem(STORAGE_QUIZ_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [category, difficulty, count, questions, currentIndex, selectedOption, answers, hintsShown, eliminatedIndices, finished, stats]);

  const currentQuestion = questions[currentIndex] ?? null;
  const inSession = questions.length > 0 && !finished && Boolean(currentQuestion);

  const startNewQuiz = (
    overrideCat = category,
    overrideDiff = difficulty,
    overrideCount = count,
    customList?: QuizQuestion[],
  ) => {
    const nextQuestions = customList ?? generateQuiz(overrideCat, overrideDiff, overrideCount);
    setQuestions(nextQuestions);
    setCurrentIndex(0);
    setSelectedOption(null);
    setAnswers([]);
    setHintsShown(0);
    setEliminatedIndices([]);
    setFinished(false);
    if (settings.soundEnabled) soundEngine.play('gameStart', settings.soundPack, settings.soundVolume);
  };

  const handleRevealHint = () => {
    if (!currentQuestion || selectedOption !== null || hintsShown >= 2) return;
    setHintsShown((h) => h + 1);
    setStats((prev) => ({ ...prev, hintsUsed: prev.hintsUsed + 1 }));
    if (settings.soundEnabled) soundEngine.play('move', settings.soundPack, settings.soundVolume * 0.7);
  };

  const handleEliminateTwo = () => {
    if (!currentQuestion || selectedOption !== null || eliminatedIndices.length > 0) return;
    const wrong = currentQuestion.options
      .map((_, i) => i)
      .filter((i) => i !== currentQuestion.correctIndex);
    const shuffledWrong = [...wrong].sort(() => Math.random() - 0.5).slice(0, 2);
    setEliminatedIndices(shuffledWrong);
    setStats((prev) => ({ ...prev, hintsUsed: prev.hintsUsed + 1 }));
    if (settings.soundEnabled) soundEngine.play('capture', settings.soundPack, settings.soundVolume * 0.6);
  };

  const handleAnswer = (optIdx: number) => {
    if (!currentQuestion || selectedOption !== null || eliminatedIndices.includes(optIdx)) return;
    const isCorrect = optIdx === currentQuestion.correctIndex;
    setSelectedOption(optIdx);
    const usedThis = hintsShown + (eliminatedIndices.length > 0 ? 1 : 0);
    setAnswers((prev) => [
      ...prev,
      { questionId: currentQuestion.id, chosen: optIdx, correct: isCorrect, hintsUsed: usedThis },
    ]);
    setStats((prev) => {
      const nextStreak = isCorrect ? prev.currentStreak + 1 : 0;
      return {
        ...prev,
        totalAnswered: prev.totalAnswered + 1,
        totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
        currentStreak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
      };
    });
    if (settings.soundEnabled) {
      soundEngine.play(isCorrect ? 'castle' : 'check', settings.soundPack, settings.soundVolume);
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      const correctCount = answers.filter((a) => a.correct).length;
      const pct = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
      setStats((prev) => ({
        ...prev,
        completedQuizzes: prev.completedQuizzes + 1,
        bestScorePct: Math.max(prev.bestScorePct, pct),
      }));
      setFinished(true);
      if (settings.soundEnabled) soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
      return;
    }
    setCurrentIndex((i) => i + 1);
    setSelectedOption(null);
    setHintsShown(0);
    setEliminatedIndices([]);
  };

  const handleRetryMissed = () => {
    const missedIds = new Set(answers.filter((a) => !a.correct).map((a) => a.questionId));
    const missedQuestions = questions.filter((q) => missedIds.has(q.id));
    if (missedQuestions.length === 0) {
      startNewQuiz();
      return;
    }
    startNewQuiz(category, difficulty, missedQuestions.length, missedQuestions);
  };

  const correctSoFar = answers.filter((a) => a.correct).length;
  const totalAccuracyPct =
    stats.totalAnswered > 0 ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;

  return (
    <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-2xl shadow-xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-black/8 dark:border-white/8 bg-black/[0.015] dark:bg-white/[0.02]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <HelpCircle className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold leading-tight truncate">
              Generador de Quizzes con Pistas
            </h2>
            <p className="text-[11px] text-neutral-500 truncate">
              {stats.completedQuizzes} completados · {totalAccuracyPct}% acierto · Mejor racha {stats.bestStreak}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
        {/* SETUP / GENERATOR PANEL */}
        {!inSession && !finished && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                Categoría
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QUIZ_CATEGORY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCategory(opt.id)}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                      category === opt.id
                        ? 'border-emerald-600 bg-emerald-600/12 text-emerald-900 dark:text-emerald-200'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  Dificultad
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Todas' },
                      { id: 'Fácil', label: 'Fácil' },
                      { id: 'Media', label: 'Media' },
                      { id: 'Difícil', label: 'Difícil' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficulty(d.id)}
                      className={`px-2 py-2 rounded-lg border text-[11px] font-medium transition-colors ${
                        difficulty === d.id
                          ? 'border-emerald-600 bg-emerald-600/12 text-emerald-900 dark:text-emerald-200'
                          : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  Número de preguntas
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 8, 10, 15].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={`px-2 py-2 rounded-lg border text-xs font-mono font-semibold transition-colors ${
                        count === n
                          ? 'border-emerald-600 bg-emerald-600/12 text-emerald-900 dark:text-emerald-200'
                          : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => startNewQuiz()}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                Generar nuevo quiz
              </button>
              {stats.totalAnswered > 0 && (
                <button
                  type="button"
                  onClick={() => setStats(DEFAULT_QUIZ_STATS)}
                  className="min-h-[44px] px-3 rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs text-neutral-600 dark:text-neutral-400 flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reiniciar récords
                </button>
              )}
            </div>
          </div>
        )}

        {/* ACTIVE QUIZ SESSION */}
        {inSession && currentQuestion && (
          <div className="space-y-4">
            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-neutral-500">
                <span>
                  Pregunta {currentIndex + 1} de {questions.length} · {currentQuestion.categoryLabel} · {currentQuestion.difficulty}
                </span>
                <span className="font-mono tabular-nums">
                  {correctSoFar}/{answers.length} correctas · Racha {stats.currentStreak}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${((currentIndex + (selectedOption !== null ? 1 : 0)) / questions.length) * 100}%` }}
                />
              </div>
            </div>

            {/* Question Layout */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {currentQuestion.fen && (
                <div className="md:col-span-5 space-y-2 flex flex-col items-center">
                  <MiniQuizBoard
                    fen={currentQuestion.fen}
                    highlightSquares={currentQuestion.highlightSquares}
                    settings={settings}
                  />
                  {onOpenFenOnBoard && currentQuestion.category !== 'coordinates' && (
                    <button
                      type="button"
                      onClick={() => onOpenFenOnBoard(currentQuestion.fen!)}
                      className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                    >
                      <Microscope className="w-3 h-3" />
                      Ver en el tablero grande
                    </button>
                  )}
                </div>
              )}

              <div className={`${currentQuestion.fen ? 'md:col-span-7' : 'md:col-span-12'} space-y-3`}>
                <p className="text-sm sm:text-base font-semibold leading-snug text-neutral-900 dark:text-neutral-100">
                  {currentQuestion.prompt}
                </p>

                {/* Hint & Lifeline Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedOption !== null || hintsShown >= 2}
                    onClick={handleRevealHint}
                    className="px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-45 text-amber-800 dark:text-amber-300 text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    {hintsShown === 0 ? 'Pista 1' : hintsShown === 1 ? 'Pista 2' : 'Pistas vistas'}
                  </button>

                  <button
                    type="button"
                    disabled={selectedOption !== null || eliminatedIndices.length > 0}
                    onClick={handleEliminateTwo}
                    className="px-2.5 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 disabled:opacity-45 text-sky-800 dark:text-sky-300 text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    50/50
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuestions([])}
                    className="ml-auto px-2 py-1.5 rounded-lg text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-white inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Configurar
                  </button>
                </div>

                {/* Revealed Hints */}
                {hintsShown > 0 && (
                  <div className="space-y-1.5">
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                      <strong>Pista 1:</strong> {currentQuestion.hints[0]}
                    </div>
                    {hintsShown >= 2 && (
                      <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs text-amber-950 dark:text-amber-100 leading-relaxed">
                        <strong>Pista 2:</strong> {currentQuestion.hints[1]}
                      </div>
                    )}
                  </div>
                )}

                {/* Answer Options */}
                <div className="grid grid-cols-1 gap-2">
                  {currentQuestion.options.map((opt, idx) => {
                    const eliminated = eliminatedIndices.includes(idx);
                    const isChosen = selectedOption === idx;
                    const isCorrect = idx === currentQuestion.correctIndex;
                    const showResult = selectedOption !== null;

                    let styleClass =
                      'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-neutral-800 dark:text-neutral-200';
                    if (eliminated && !showResult) {
                      styleClass = 'border-black/5 dark:border-white/5 opacity-35 line-through cursor-not-allowed';
                    } else if (showResult) {
                      if (isCorrect) {
                        styleClass = 'border-emerald-600 bg-emerald-600/15 text-emerald-900 dark:text-emerald-200 font-semibold';
                      } else if (isChosen) {
                        styleClass = 'border-red-500 bg-red-500/15 text-red-900 dark:text-red-200';
                      } else {
                        styleClass = 'border-black/8 dark:border-white/8 opacity-55';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={showResult || eliminated}
                        onClick={() => handleAnswer(idx)}
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors flex items-center justify-between gap-2 ${styleClass}`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] opacity-60 shrink-0">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          <span className="leading-snug">{opt}</span>
                        </span>
                        {showResult && isCorrect && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                        {showResult && isChosen && !isCorrect && <X className="w-4 h-4 text-red-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation & Next Button */}
                {selectedOption !== null && (
                  <div className="space-y-3 pt-1">
                    <div
                      className={`p-3 rounded-xl border text-xs leading-relaxed ${
                        selectedOption === currentQuestion.correctIndex
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-100'
                          : 'bg-red-500/10 border-red-500/30 text-red-950 dark:text-red-100'
                      }`}
                    >
                      <div className="font-semibold mb-0.5">
                        {selectedOption === currentQuestion.correctIndex ? '¡Correcto!' : 'No era esa'}
                      </div>
                      <p>{currentQuestion.explanation}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      {currentIndex + 1 >= questions.length ? 'Ver resultado' : 'Siguiente pregunta'}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* FINISHED SUMMARY */}
        {finished && (
          <div className="space-y-5">
            <div className="text-center space-y-2 py-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <TrophySvg className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold">
                Resultado: {correctSoFar}/{questions.length} (
                {questions.length > 0 ? Math.round((correctSoFar / questions.length) * 100) : 0}%)
              </h3>
              <p className="text-xs text-neutral-500">
                Pistas usadas en este quiz: {answers.reduce((acc, a) => acc + a.hintsUsed, 0)} · Mejor racha histórica: {stats.bestStreak}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => startNewQuiz()}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Nuevo quiz
              </button>
              {answers.some((a) => !a.correct) && (
                <button
                  type="button"
                  onClick={handleRetryMissed}
                  className="min-h-[40px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Repasar fallos ({answers.filter((a) => !a.correct).length})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setQuestions([]);
                  setFinished(false);
                }}
                className="min-h-[40px] px-4 rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium"
              >
                Cambiar ajustes
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-black/8 dark:border-white/8">
              <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                Repaso de respuestas
              </div>
              <div className="space-y-2">
                {questions.map((q, i) => {
                  const ans = answers[i];
                  return (
                    <div
                      key={q.id}
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        ans?.correct
                          ? 'border-emerald-500/25 bg-emerald-500/5'
                          : 'border-red-500/25 bg-red-500/5'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">
                          {i + 1}. {q.prompt}
                        </span>
                        {ans?.correct ? (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <X className="w-4 h-4 text-red-600 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-600 dark:text-neutral-400">
                        Respuesta correcta: <strong>{q.options[q.correctIndex]}</strong>
                        {!ans?.correct && ans && (
                          <> · Elegiste: <span className="text-red-700 dark:text-red-400">{q.options[ans.chosen]}</span></>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-500">{q.explanation}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
