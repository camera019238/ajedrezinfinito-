import React, { useState } from 'react';
import type { AdminSecretPerks, Color, GameState, PieceType } from '../chess/types.ts';
import { soundEngine } from '../chess/sounds.ts';
import { ChevronDownMiniSvg, ChevronUpMiniSvg } from './SymbolIcons.tsx';

interface AdminCheatToolbarProps {
  adminToken: string | null;
  perks: AdminSecretPerks;
  gameState: GameState;
  playerColor?: Color;
  laserAiming: boolean;
  onToggleLaser: (aiming: boolean) => void;
  onZaWarudo: () => void;
  onBribeReferee: () => void;
  onSummonPieceSelect: (type: PieceType | null) => void;
  summoningPiece: PieceType | null;
  onFlipTable: () => void;
  onCycleVisualFilter?: () => void;
  onTriggerConfetti?: () => void;
  stealthHidden?: boolean;
  onToast: (msg: string) => void;
}

export const AdminCheatToolbar: React.FC<AdminCheatToolbarProps> = ({
  adminToken,
  perks,
  laserAiming,
  onToggleLaser,
  onZaWarudo,
  onBribeReferee,
  onSummonPieceSelect,
  summoningPiece,
  onFlipTable,
  onCycleVisualFilter,
  onTriggerConfetti,
  stealthHidden = false,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [showSummonMenu, setShowSummonMenu] = useState(false);

  // Only render if admin is authenticated and not hidden via stealth shortcut
  if (!adminToken || stealthHidden) return null;

  const hasAnyCheat =
    perks.nuclearPawn ||
    perks.laserSniper ||
    perks.clickPromote ||
    perks.quantumKing ||
    perks.zaWarudo ||
    perks.bribeReferee ||
    perks.summonReinforcements ||
    perks.allowIllegalMoves ||
    perks.memeSounds ||
    perks.rivalPanic ||
    perks.infiniteTurn ||
    perks.discoMode ||
    perks.pawnTurbo ||
    perks.confettiBlast;

  if (!hasAnyCheat) return null;

  if (collapsed) {
    return (
      <div className="relative z-30 flex justify-end shrink-0 -my-0.5">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="px-2 py-0.5 rounded-md text-[10px] font-mono text-neutral-400/80 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/5 transition-colors select-none inline-flex items-center gap-0.5"
          title="Opciones de visor"
        >
          <span>Visor</span>
          <ChevronDownMiniSvg className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative z-30 shrink-0">
      <div className="bg-white/80 dark:bg-[#1a1d21]/80 border border-black/10 dark:border-white/10 rounded-lg p-1 px-2 backdrop-blur-sm shadow-sm flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          {perks.laserSniper && (
            <button
              type="button"
              onClick={() => {
                const next = !laserAiming;
                onToggleLaser(next);
                if (next) soundEngine.playMeme('laser', 0.5);
              }}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-all ${
                laserAiming
                  ? 'bg-red-600 text-white font-bold animate-pulse'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              }`}
              title="Herramienta de precisión"
            >
              {laserAiming ? 'Apuntando...' : 'Precisión'}
            </button>
          )}

          {perks.zaWarudo && (
            <button
              type="button"
              onClick={onZaWarudo}
              className="px-2 py-1 rounded text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all"
              title="Sincronizar reloj"
            >
              Sincronizar
            </button>
          )}

          {perks.bribeReferee && (
            <button
              type="button"
              onClick={onBribeReferee}
              className="px-2 py-1 rounded text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all"
              title="Verificar acta"
            >
              Acta FIDE
            </button>
          )}

          {perks.summonReinforcements && (
            <button
              type="button"
              onClick={() => setShowSummonMenu(!showSummonMenu)}
              className={`px-2 py-1 rounded text-[11px] font-medium ${
                summoningPiece
                  ? 'bg-emerald-600 text-white font-bold animate-pulse'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              }`}
            >
              {summoningPiece ? 'Colocar...' : 'Reserva'}
            </button>
          )}

          {onCycleVisualFilter && (
            <button
              type="button"
              onClick={onCycleVisualFilter}
              className="px-2 py-1 rounded text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all"
              title="Cambiar perfil de color"
            >
              Perfil
            </button>
          )}

          {onTriggerConfetti && (
            <button
              type="button"
              onClick={onTriggerConfetti}
              className="px-2 py-1 rounded text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all"
              title="Celebrar"
            >
              Marca
            </button>
          )}

          <button
            type="button"
            onClick={onFlipTable}
            className="px-2 py-1 rounded text-[11px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            title="Reiniciar diseño"
          >
            Reset
          </button>

          {showSummonMenu && (
            <div className="absolute top-full right-0 mt-1 bg-white dark:bg-neutral-800 border border-black/15 dark:border-white/15 rounded-xl p-2 shadow-2xl flex gap-1 z-40">
              {[
                { type: 'q', label: 'Dama' },
                { type: 'n', label: 'Caballo' },
                { type: 'r', label: 'Torre' },
                { type: 'b', label: 'Alfil' },
              ].map((p) => (
                <button
                  key={p.type}
                  type="button"
                  onClick={() => {
                    onSummonPieceSelect(p.type as PieceType);
                    setShowSummonMenu(false);
                  }}
                  className="px-2 py-1 text-xs rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 font-medium"
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setShowSummonMenu(false);
            setCollapsed(true);
          }}
          className="text-[10px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 px-1.5 py-0.5 shrink-0 inline-flex items-center"
          title="Ocultar visor"
        >
          <ChevronUpMiniSvg className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
