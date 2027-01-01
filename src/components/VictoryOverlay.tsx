import {
  Check,
  Copy,
  Crown,
  Flame,
  RotateCcw,
  Scale,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { soundEngine } from '../chess/sounds.ts';
import type { Color, GameStatus, SoundPackId } from '../chess/types.ts';

export interface VictoryOverlayProps {
  status: GameStatus;
  winner: Color | null;
  viewerColor: Color | 'both';
  movesCount: number;
  materialAdvantage?: number;
  winStreak?: number;
  opponentLabel?: string;
  soundEnabled?: boolean;
  soundPack?: SoundPackId;
  soundVolume?: number;
  pgn?: string;
  onRematch: () => void;
  onReview?: () => void;
  onClose: () => void;
}

interface ConfettiPiece {
  id: number;
  leftPct: number;
  topPct: number;
  tx: number;
  ty: number;
  rot: number;
  delayMs: number;
  durMs: number;
  color: string;
  w: number;
  h: number;
  rounded: boolean;
}

const CONFETTI_COLORS = [
  '#10b981', // emerald
  '#34d399', // light emerald
  '#f59e0b', // gold/amber
  '#fbbf24', // bright gold
  '#f8fafc', // ivory
  '#38bdf8', // sky
  '#fb7185', // coral
];

function buildConfetti(seed: number, isVictory: boolean): ConfettiPiece[] {
  const count = isVictory ? 44 : 18;
  const pieces: ConfettiPiece[] = [];
  const rand = (n: number) => {
    const x = Math.sin(seed * 9301 + n * 49297) * 233280;
    return x - Math.floor(x);
  };
  for (let i = 0; i < count; i++) {
    const side = i % 3; // 0 = left cannon, 1 = right cannon, 2 = top shower
    let leftPct = 50;
    let topPct = 42;
    let tx = 0;
    let ty = 0;

    if (side === 0) {
      leftPct = 4 + rand(i * 3 + 1) * 14;
      topPct = 56 + rand(i * 3 + 2) * 22;
      tx = 90 + rand(i * 5 + 3) * 240;
      ty = -(120 + rand(i * 5 + 4) * 230) + 180;
    } else if (side === 1) {
      leftPct = 82 + rand(i * 3 + 1) * 14;
      topPct = 56 + rand(i * 3 + 2) * 22;
      tx = -(90 + rand(i * 5 + 3) * 240);
      ty = -(120 + rand(i * 5 + 4) * 230) + 180;
    } else {
      leftPct = 10 + rand(i * 3 + 1) * 80;
      topPct = -4 + rand(i * 3 + 2) * 10;
      tx = (rand(i * 5 + 3) - 0.5) * 140;
      ty = 340 + rand(i * 5 + 4) * 260;
    }

    const rounded = rand(i * 7 + 1) > 0.65;
    pieces.push({
      id: i,
      leftPct,
      topPct,
      tx: Math.round(tx),
      ty: Math.round(ty),
      rot: Math.round((rand(i * 7 + 2) - 0.5) * 1080),
      delayMs: Math.round(rand(i * 7 + 3) * 320),
      durMs: Math.round(1350 + rand(i * 7 + 4) * 950),
      color: isVictory
        ? CONFETTI_COLORS[i % CONFETTI_COLORS.length]
        : i % 2 === 0
          ? '#94a3b8'
          : '#d6d3d1',
      w: rounded ? 7 : 8 + Math.round(rand(i * 11) * 5),
      h: rounded ? 7 : 4 + Math.round(rand(i * 11 + 1) * 3),
      rounded,
    });
  }
  return pieces;
}

function getReasonLabel(status: GameStatus): string {
  switch (status) {
    case 'checkmate':
      return 'Jaque mate';
    case 'resigned':
      return 'Abandono';
    case 'timeout':
      return 'Tiempo agotado';
    case 'stalemate':
      return 'Rey ahogado';
    case 'draw_repetition':
      return 'Triple repetición';
    case 'draw_50':
      return 'Regla de 50 jugadas';
    case 'draw_insufficient':
      return 'Material insuficiente';
    case 'draw_agreed':
      return 'Tablas acordadas';
    default:
      return 'Fin de partida';
  }
}

export const VictoryOverlay: React.FC<VictoryOverlayProps> = ({
  status,
  winner,
  viewerColor,
  movesCount,
  materialAdvantage,
  winStreak = 0,
  opponentLabel,
  soundEnabled = true,
  soundPack = 'wood',
  soundVolume = 0.7,
  pgn,
  onRematch,
  onReview,
  onClose,
}) => {
  const [burstSeed, setBurstSeed] = useState(1);
  const [copied, setCopied] = useState(false);

  const isDraw =
    status === 'stalemate' ||
    status === 'draw_50' ||
    status === 'draw_repetition' ||
    status === 'draw_insufficient' ||
    status === 'draw_agreed';

  const isPlayerWin = !isDraw && winner !== null && (viewerColor === 'both' || viewerColor === winner);
  const isPlayerLoss = !isDraw && winner !== null && viewerColor !== 'both' && viewerColor !== winner;

  const confettiPieces = useMemo(
    () => (isPlayerWin || isDraw ? buildConfetti(burstSeed, isPlayerWin) : []),
    [burstSeed, isPlayerWin, isDraw],
  );

  const title = isDraw
    ? 'Tablas'
    : viewerColor === 'both'
      ? `¡Ganan ${winner === 'w' ? 'Blancas' : 'Negras'}!`
      : isPlayerWin
        ? '¡Victoria!'
        : 'Derrota';

  const scoreText = isDraw ? '1/2 – 1/2' : winner === 'w' ? '1 – 0' : '0 – 1';
  const reasonLabel = getReasonLabel(status);

  const handleReplayBurst = () => {
    setBurstSeed((s) => s + 1);
    if (soundEnabled && isPlayerWin) {
      soundEngine.play('victoryFanfare', soundPack, soundVolume);
    }
  };

  const handleCopyPgn = async () => {
    if (!pgn) return;
    try {
      await navigator.clipboard.writeText(pgn);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted iframes
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 dark:bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      {/* Confetti Cannons & Shower */}
      {(isPlayerWin || isDraw) && (
        <div key={burstSeed} className="fixed inset-0 pointer-events-none overflow-hidden z-40">
          {confettiPieces.map((p) => (
            <span
              key={p.id}
              className={`absolute anim-victory-confetti ${p.rounded ? 'rounded-full' : 'rounded-[2px]'}`}
              style={{
                left: `${p.leftPct}%`,
                top: `${p.topPct}%`,
                width: `${p.w}px`,
                height: `${p.h}px`,
                backgroundColor: p.color,
                animationDelay: `${p.delayMs}ms`,
                animationDuration: `${p.durMs}ms`,
                ['--tx' as string]: `${p.tx}px`,
                ['--ty' as string]: `${p.ty}px`,
                ['--rot' as string]: `${p.rot}deg`,
              }}
            />
          ))}
        </div>
      )}

      {/* Celebratory Result Card */}
      <div
        className={`relative z-50 w-full max-w-sm rounded-2xl border shadow-2xl overflow-hidden anim-victory-card ${
          isPlayerWin
            ? 'bg-white dark:bg-[#171b1f] border-emerald-500/40 shadow-emerald-950/25'
            : isDraw
              ? 'bg-white dark:bg-[#171b1f] border-amber-500/30 shadow-black/30'
              : 'bg-white dark:bg-[#171b1f] border-red-500/30 shadow-black/35'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Banner + Shimmer */}
        <div
          className={`relative px-6 pt-7 pb-5 text-center overflow-hidden ${
            isPlayerWin
              ? 'bg-gradient-to-b from-emerald-500/18 via-amber-400/10 to-transparent'
              : isDraw
                ? 'bg-gradient-to-b from-neutral-500/15 via-amber-400/5 to-transparent'
                : 'bg-gradient-to-b from-red-500/14 to-transparent'
          }`}
        >
          {isPlayerWin && (
            <div className="pointer-events-none absolute inset-0 anim-victory-shimmer bg-gradient-to-r from-transparent via-white/30 dark:via-white/10 to-transparent" />
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-black/8 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Emblem + Shockwave */}
          <div className="relative mx-auto w-16 h-16 flex items-center justify-center mb-3">
            {isPlayerWin && (
              <>
                <span
                  key={`sw1-${burstSeed}`}
                  className="absolute inset-0 rounded-full border-2 border-amber-400/80 anim-victory-shockwave pointer-events-none"
                />
                <span
                  key={`sw2-${burstSeed}`}
                  className="absolute inset-0 rounded-full border-2 border-emerald-400/70 anim-victory-shockwave pointer-events-none"
                  style={{ animationDelay: '180ms' }}
                />
              </>
            )}
            <div
              className={`relative w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg ${
                isPlayerWin
                  ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 text-amber-200 ring-4 ring-amber-300/40 anim-victory-crown'
                  : isDraw
                    ? 'bg-gradient-to-br from-neutral-500 to-neutral-700 text-white ring-4 ring-neutral-400/25'
                    : 'bg-gradient-to-br from-red-500 to-red-700 text-white ring-4 ring-red-400/25'
              }`}
            >
              {isPlayerWin ? (
                status === 'checkmate' ? (
                  <Crown className="w-8 h-8 drop-shadow" strokeWidth={2.2} />
                ) : (
                  <Trophy className="w-8 h-8 drop-shadow" strokeWidth={2.2} />
                )
              ) : isDraw ? (
                <Scale className="w-8 h-8" strokeWidth={2} />
              ) : (
                <Swords className="w-7 h-7" strokeWidth={2} />
              )}
            </div>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 dark:text-white">
              {title}
            </h2>
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
              {reasonLabel}
              {opponentLabel ? ` · ${opponentLabel}` : ''}
            </p>
          </div>
        </div>

        {/* Stats Row */}
        <div className="px-6 pb-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-black/[0.035] dark:bg-white/[0.05] px-2 py-2.5">
              <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Resultado</div>
              <div className="font-mono text-sm font-bold tabular-nums text-neutral-900 dark:text-white mt-0.5">
                {scoreText}
              </div>
            </div>
            <div className="rounded-xl bg-black/[0.035] dark:bg-white/[0.05] px-2 py-2.5">
              <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Jugadas</div>
              <div className="font-mono text-sm font-bold tabular-nums text-neutral-900 dark:text-white mt-0.5">
                {Math.max(1, Math.ceil(movesCount / 2))}
              </div>
            </div>
            <div className="rounded-xl bg-black/[0.035] dark:bg-white/[0.05] px-2 py-2.5">
              {isPlayerWin && winStreak >= 1 ? (
                <>
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 flex items-center justify-center gap-0.5">
                    <Flame className="w-3 h-3" /> Racha
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-amber-700 dark:text-amber-300 mt-0.5">
                    {winStreak}
                  </div>
                </>
              ) : typeof materialAdvantage === 'number' && materialAdvantage !== 0 ? (
                <>
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Balance</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-neutral-900 dark:text-white mt-0.5">
                    {materialAdvantage > 0 ? `+${materialAdvantage}` : materialAdvantage}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Modo</div>
                  <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-200 mt-1">
                    {isPlayerLoss ? 'Revancha' : isDraw ? 'Igualado' : 'Clásico'}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={onRematch}
              className={`w-full min-h-[42px] px-4 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98] shadow-sm ${
                isPlayerWin
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-neutral-900 hover:bg-neutral-800 dark:bg-emerald-700 dark:hover:bg-emerald-600'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              Revancha
            </button>

            <div className="flex items-center gap-2">
              {onReview && (
                <button
                  type="button"
                  onClick={onReview}
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  Revisar partida
                </button>
              )}
              {pgn && (
                <button
                  type="button"
                  onClick={() => void handleCopyPgn()}
                  className="min-h-[38px] px-3 rounded-xl border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                  title="Copiar PGN"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>PGN</span>
                    </>
                  )}
                </button>
              )}
              {isPlayerWin && (
                <button
                  type="button"
                  onClick={handleReplayBurst}
                  className="min-h-[38px] px-3 rounded-xl border border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 text-xs font-medium flex items-center justify-center gap-1 transition-colors"
                  title="Repetir celebración"
                >
                  <Crown className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-1.5 text-[11px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors"
            >
              Ver tablero final
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
