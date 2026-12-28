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
      <div className="bg-gradient-to-r from-amber-500/15 via-rose-500/15 to-purple-600/15 border border-amber-500/30 dark:border-amber-400/30 rounded-xl p-2.5 backdrop-blur-md shadow-lg transition-all">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-ping" />
            <span className="text-xs font-bold tracking-wide uppercase bg-gradient-to-r from-amber-600 via-rose-600 to-purple-600 bg-clip-text text-transparent dark:from-amber-400 dark:via-rose-400 dark:to-purple-300">
              ⚡ Superpoderes de Admin
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/30">
              Privado
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-white px-2 py-0.5 rounded transition-colors"
          >
            {collapsed ? 'Mostrar trucos ▼' : 'Ocultar ▲'}
          </button>
        </div>

        {!collapsed && (
          <div className="mt-2.5 pt-2 border-t border-black/8 dark:border-white/10 flex flex-wrap items-center gap-2">
            {/* Laser Sniper Button */}
            {perks.laserSniper && (
              <button
                type="button"
                onClick={() => {
                  const next = !laserAiming;
                  onToggleLaser(next);
                  if (next) soundEngine.playMeme('laser', 0.5);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-sm ${
                  laserAiming
                    ? 'bg-red-600 text-white ring-2 ring-red-400 animate-pulse'
                    : 'bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30 hover:bg-red-500/25'
                }`}
                title="Haz clic aquí o pulsa Shift+Clic sobre cualquier pieza rival para aniquilarla con rayo láser"
              >
                <span>🎯</span>
                <span>{laserAiming ? '¡Apunta y dispara!' : 'Sniper Láser'}</span>
              </button>
            )}

            {/* Za Warudo / Parálisis Temporal */}
            {perks.zaWarudo && (
              <button
                type="button"
                onClick={onZaWarudo}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 hover:bg-amber-500/25 transition-all shadow-sm active:scale-95"
                title="Congela el reloj y aturde al rival forzando un error cósmico"
              >
                <span>⏳</span>
                <span>Za Warudo</span>
              </button>
            )}

            {/* Soborno a la FIDE */}
            {perks.bribeReferee && (
              <button
                type="button"
                onClick={onBribeReferee}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-purple-500/15 text-purple-800 dark:text-purple-200 border border-purple-500/30 hover:bg-purple-500/25 transition-all shadow-sm active:scale-95"
                title="Comprar a los árbitros: victoria instantánea con acta de descalificación cómica"
              >
                <span>⚖️</span>
                <span>Sobornar Árbitro</span>
              </button>
            )}

            {/* Invocación Aérea de Refuerzos */}
            {perks.summonReinforcements && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowSummonMenu(!showSummonMenu)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-sm ${
                    summoningPiece
                      ? 'bg-emerald-600 text-white ring-2 ring-emerald-400 animate-pulse'
                      : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 hover:bg-emerald-500/25'
                  }`}
                  title="Despliega una pieza paracaidista en cualquier casilla libre"
                >
                  <span>🪂</span>
                  <span>{summoningPiece ? 'Casilla destino...' : 'Refuerzos'}</span>
                </button>

                {showSummonMenu && (
                  <div className="absolute top-full left-0 mt-1 bg-white dark:bg-neutral-800 border border-black/15 dark:border-white/15 rounded-xl p-2 shadow-2xl flex gap-1 z-40">
                    {[
                      { type: 'q', label: 'Dama ♛' },
                      { type: 'n', label: 'Caballo ♞' },
                      { type: 'r', label: 'Torre ♜' },
                      { type: 'b', label: 'Alfil ♝' },
                      { type: 'c', label: 'Canciller ☩' },
                      { type: 'a', label: 'Arzobispo ☨' },
                    ].map((p) => (
                      <button
                        key={p.type}
                        type="button"
                        onClick={() => {
                          onSummonPieceSelect(p.type as PieceType);
                          setShowSummonMenu(false);
                          soundEngine.playMeme('magic', 0.6);
                        }}
                        className="px-2 py-1 text-xs rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 font-semibold whitespace-nowrap"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tirar Tablero / Furia */}
            <button
              type="button"
              onClick={onFlipTable}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors ml-auto"
              title="Volcar el tablero cómicamente"
            >
              <span>💥</span>
              <span className="hidden sm:inline">Tirar tablero</span>
            </button>

            {/* Passive Cheats Status Badges */}
            <div className="w-full flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-neutral-600 dark:text-neutral-300">
              {perks.nuclearPawn && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-500/20 font-medium">
                  💣 Peón Nuclear 3x3 Activo
                </span>
              )}
              {perks.quantumKing && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20 font-medium">
                  🌀 Rey Cuántico (Teletransporte)
                </span>
              )}
              {perks.clickPromote && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-500/10 text-yellow-800 dark:text-yellow-300 border border-yellow-500/20 font-medium">
                  👑 Clic Derecho = Dama
                </span>
              )}
              {perks.rivalPanic && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 font-medium">
                  💭 Pánico del Rival Visible
                </span>
              )}
              {perks.memeSounds && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-500/10 text-pink-700 dark:text-pink-300 border border-pink-500/20 font-medium">
                  📯 Efectos Meme MLG
                </span>
              )}
              {perks.allowIllegalMoves && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/20 font-medium">
                  🛑 Reglas Desactivadas
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
