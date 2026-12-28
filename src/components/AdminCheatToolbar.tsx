import React, { useState } from 'react';
import type { AdminSecretPerks, Color, GameState, PieceType } from '../chess/types.ts';
import { soundEngine } from '../chess/sounds.ts';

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
  onToast: (msg: string) => void;
}

export const AdminCheatToolbar: React.FC<AdminCheatToolbarProps> = ({
  adminToken,
  perks,
  gameState,
  laserAiming,
  onToggleLaser,
  onZaWarudo,
  onBribeReferee,
  onSummonPieceSelect,
  summoningPiece,
  onFlipTable,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [showSummonMenu, setShowSummonMenu] = useState(false);

  // Only render if admin is authenticated
  if (!adminToken) return null;

  // Check if at least one fun/active cheat is enabled in perks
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
    perks.rivalPanic;

  if (!hasAnyCheat) return null;

  return (
    <div className="relative z-30 mb-2">
      <div className="bg-white/70 dark:bg-[#1a1d21]/70 border border-black/8 dark:border-white/8 rounded-xl p-1.5 px-3 backdrop-blur-sm shadow-sm transition-all flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400 select-none">
          <span className="text-[11px] font-mono tracking-tight">Zoom / Visor</span>
        </div>

        <div className="flex items-center gap-2">
          {!collapsed && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Laser Sniper Button */}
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

              {/* Za Warudo */}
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

              {/* Bribe Referee */}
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

              {/* Reinforcements */}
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

              {/* Flip table */}
              <button
                type="button"
                onClick={onFlipTable}
                className="px-2 py-1 rounded text-[11px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                title="Reiniciar diseño"
              >
                Reset
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="text-[10px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 px-1 py-0.5"
          >
            {collapsed ? '⚙️' : '▲'}
          </button>
        </div>
      </div>
    </div>
  );
};
