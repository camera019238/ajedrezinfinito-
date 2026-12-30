import { Moon, Monitor, Play, Sun, Volume2, VolumeX } from 'lucide-react';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { soundEngine } from '../chess/sounds.ts';
import type { AnimationStyleId, PieceSetId, SoundPackId, ThemeMode, VisualSettings } from '../chess/types.ts';
import { ANIMATION_STYLES, BOARD_THEMES } from '../chess/types.ts';
import { ChessPiece } from './ChessPiece.tsx';

interface VisualCustomizerProps {
  settings: VisualSettings;
  onChange: (next: Partial<VisualSettings>) => void;
  onReset: () => void;
}

const PIECE_SETS: { id: PieceSetId; label: string }[] = [
  { id: 'neo', label: 'Neo' },
  { id: 'staunton', label: 'Staunton' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'minimal', label: 'Minimal' },
];

const SOUND_PACKS: { id: SoundPackId; label: string }[] = [
  { id: 'wood', label: 'Madera' },
  { id: 'tournament', label: 'Torneo' },
  { id: 'crystal', label: 'Cristal' },
  { id: 'retro', label: 'Retro' },
];

export const VisualCustomizer: React.FC<VisualCustomizerProps> = ({
  settings,
  onChange,
  onReset,
}) => {
  return (
    <div className="space-y-6">
      {/* Modo de color */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Apariencia y modo oscuro
          </h3>
          <button
            onClick={onReset}
            className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
          >
            Restablecer
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-black/5 dark:bg-white/5 rounded-lg">
          {(
            [
              { id: 'auto', label: 'Automático', Icon: Monitor },
              { id: 'light', label: 'Claro', Icon: Sun },
              { id: 'dark', label: 'Oscuro', Icon: Moon },
            ] as { id: ThemeMode; label: string; Icon: React.ComponentType<{ className?: string }> }[]
          ).map(({ id, label, Icon }) => {
            const active = settings.themeMode === id;
            return (
              <button
                key={id}
                onClick={() => onChange({ themeMode: id })}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tema del tablero */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Paleta del tablero
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {(Object.entries(BOARD_THEMES) as [keyof typeof BOARD_THEMES, (typeof BOARD_THEMES)[keyof typeof BOARD_THEMES]][]).map(
            ([id, t]) => {
              const active = settings.boardTheme === id;
              return (
                <button
                  key={id}
                  onClick={() => onChange({ boardTheme: id })}
                  className={`flex items-center gap-2.5 p-2 rounded-lg border text-left transition-colors min-h-[44px] ${
                    active
                      ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600/8'
                      : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4'
                  }`}
                >
                  <div className="grid grid-cols-2 grid-rows-2 w-7 h-7 rounded overflow-hidden shrink-0 border border-black/15">
                    <span style={{ backgroundColor: t.light }} />
                    <span style={{ backgroundColor: t.dark }} />
                    <span style={{ backgroundColor: t.dark }} />
                    <span style={{ backgroundColor: t.light }} />
                  </div>
                  <span className="text-xs font-medium truncate">{t.name}</span>
                </button>
              );
            },
          )}
        </div>

        {/* Custom color pickers */}
        <div className="pt-2 grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-xs text-neutral-600 dark:text-neutral-400">
            Casilla clara
            <input
              type="color"
              value={settings.customLightSquare}
              onChange={(e) =>
                onChange({ boardTheme: 'custom', customLightSquare: e.target.value })
              }
              className="w-full h-9 rounded cursor-pointer border border-black/10 dark:border-white/10 bg-transparent"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-neutral-600 dark:text-neutral-400">
            Casilla oscura
            <input
              type="color"
              value={settings.customDarkSquare}
              onChange={(e) =>
                onChange({ boardTheme: 'custom', customDarkSquare: e.target.value })
              }
              className="w-full h-9 rounded cursor-pointer border border-black/10 dark:border-white/10 bg-transparent"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-neutral-600 dark:text-neutral-400">
            Marco
            <input
              type="color"
              value={settings.customFrameColor}
              onChange={(e) =>
                onChange({ boardTheme: 'custom', customFrameColor: e.target.value })
              }
              className="w-full h-9 rounded cursor-pointer border border-black/10 dark:border-white/10 bg-transparent"
            />
          </label>
        </div>
      </section>

      {/* Estilo de piezas */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Estilo de piezas
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {PIECE_SETS.map((ps) => {
            const active = settings.pieceSet === ps.id;
            return (
              <button
                key={ps.id}
                onClick={() => onChange({ pieceSet: ps.id })}
                className={`flex flex-col items-center gap-1 p-2.5 rounded-lg border transition-colors ${
                  active
                    ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600/8'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4'
                }`}
              >
                <div className="flex items-center justify-center gap-0.5 h-9">
                  <ChessPiece type="n" color="w" pieceSet={ps.id} className="w-8 h-8" />
                  <ChessPiece type="q" color="b" pieceSet={ps.id} className="w-8 h-8" />
                </div>
                <span className="text-xs font-medium">{ps.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sonidos */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Sonidos sintetizados
          </h3>
          <button
            onClick={() => onChange({ soundEnabled: !settings.soundEnabled })}
            className="flex items-center gap-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-emerald-600 transition-colors"
          >
            {settings.soundEnabled ? (
              <>
                <Volume2 className="w-4 h-4" /> Activos
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4" /> Silenciados
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {SOUND_PACKS.map((sp) => {
            const active = settings.soundPack === sp.id;
            return (
              <button
                key={sp.id}
                onClick={() => {
                  onChange({ soundPack: sp.id, soundEnabled: true });
                  soundEngine.play('capture', sp.id, settings.soundVolume);
                }}
                className={`min-h-[40px] px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  active
                    ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600/8 text-emerald-700 dark:text-emerald-300'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4'
                }`}
              >
                {sp.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500 w-16">Volumen</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={settings.soundVolume}
            onChange={(e) => onChange({ soundVolume: Number(e.target.value) })}
            className="flex-1 accent-emerald-600"
          />
          <span className="text-xs font-mono tabular-nums w-9 text-right">
            {Math.round(settings.soundVolume * 100)}%
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'move', label: 'Mover' },
              { id: 'capture', label: 'Captura' },
              { id: 'castle', label: 'Enroque' },
              { id: 'check', label: 'Jaque' },
              { id: 'promote', label: 'Coronar' },
              { id: 'gameEnd', label: 'Final' },
            ] as const
          ).map((ev) => (
            <button
              key={ev.id}
              onClick={() => soundEngine.play(ev.id, settings.soundPack, settings.soundVolume)}
              className="px-2.5 py-1.5 text-xs rounded-md border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              Probar: {ev.label}
            </button>
          ))}
        </div>
      </section>

      {/* Animaciones y ayudas visuales */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Animaciones y ayudas
          </h3>
          <AnimationPreviewStrip
            styleId={settings.animationStyle || 'smooth'}
            durationMs={settings.animationMs}
            pieceSet={settings.pieceSet}
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {ANIMATION_STYLES.map((opt) => {
            const active = (settings.animationStyle || 'smooth') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChange({
                    animationStyle: opt.id,
                    ...(opt.id === 'snappy' && settings.animationMs > 120 ? { animationMs: 90 } : {}),
                    ...(opt.id !== 'none' && settings.animationMs === 0 ? { animationMs: 180 } : {}),
                  });
                }}
                className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                  active
                    ? 'border-emerald-600 bg-emerald-600/10 text-emerald-900 dark:text-emerald-200 font-semibold'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                <div>{opt.label}</div>
                <div className="text-[10px] font-normal text-neutral-500 leading-tight mt-0.5">
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>
        <div className="space-y-2.5">
          <div className="flex items-center gap-3">
            <span className="text-xs text-neutral-500 w-24">Velocidad anim.</span>
            <input
              type="range"
              min="0"
              max="550"
              step="20"
              value={settings.animationMs}
              onChange={(e) => onChange({ animationMs: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="text-xs font-mono tabular-nums w-12 text-right">
              {settings.animationMs}ms
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-neutral-500 w-24">Borde redondo</span>
            <input
              type="range"
              min="0"
              max="20"
              step="1"
              value={settings.boardRadius}
              onChange={(e) => onChange({ boardRadius: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="text-xs font-mono tabular-nums w-12 text-right">
              {settings.boardRadius}px
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {(
            [
              { key: 'showCoordinates', label: 'Mostrar coordenadas' },
              { key: 'showLegalMoves', label: 'Indicadores de jugadas' },
              { key: 'showLastMove', label: 'Resaltar último movimiento' },
              { key: 'showCheckPulse', label: 'Pulso visual de jaque' },
              { key: 'showCaptureBurst', label: 'Efecto al capturar' },
              { key: 'showEvalBar', label: 'Barra de evaluación' },
              { key: 'showBestMoveArrow', label: 'Flecha de mejor jugada' },
              { key: 'autoQueen', label: 'Coronación rápida a Dama' },
            ] as { key: keyof VisualSettings; label: string }[]
          ).map(({ key, label }) => {
            const val = Boolean(settings[key]);
            return (
              <label
                key={key}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer text-xs min-h-[42px]"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => onChange({ [key]: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4"
                />
              </label>
            );
          })}
        </div>
      </section>
    </div>
  );
};

const AnimationPreviewStrip: React.FC<{
  styleId: AnimationStyleId;
  durationMs: number;
  pieceSet: PieceSetId;
}> = ({ styleId, durationMs, pieceSet }) => {
  const [stepKey, setStepKey] = useState(0);
  const [atRight, setAtRight] = useState(false);
  const pieceRef = useRef<HTMLDivElement | null>(null);

  const playDemo = () => {
    setAtRight((r) => !r);
    setStepKey((k) => k + 1);
  };

  useLayoutEffect(() => {
    const el = pieceRef.current;
    if (!el || stepKey === 0 || typeof el.animate !== 'function' || styleId === 'none' || durationMs <= 0) {
      return;
    }
    const fromX = atRight ? 0 : 200;
    const toX = atRight ? 200 : 0;
    const midX = 100;
    let duration = Math.max(80, durationMs);
    let easing = 'cubic-bezier(0.18, 0.88, 0.25, 1)';
    let keyframes: Keyframe[] = [
      { transform: `translate3d(${fromX}%, 0, 0)` },
      { transform: `translate3d(${toX}%, 0, 0)` },
    ];

    if (styleId === 'snappy') {
      duration = Math.max(50, Math.round(durationMs * 0.65));
      easing = 'cubic-bezier(0.2, 0.95, 0.3, 1)';
    } else if (styleId === 'arc') {
      easing = 'cubic-bezier(0.25, 0.8, 0.3, 1)';
      keyframes = [
        { transform: `translate3d(${fromX}%, 0, 0) scale(1)`, offset: 0 },
        { transform: `translate3d(${midX}%, -32%, 0) scale(1.22)`, offset: 0.48 },
        { transform: `translate3d(${toX}%, 0, 0) scale(1)`, offset: 1 },
      ];
    } else if (styleId === 'spring') {
      duration = Math.max(140, Math.round(durationMs * 1.2));
      easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
      keyframes = [
        { transform: `translate3d(${fromX}%, 0, 0) scale(0.95)`, offset: 0 },
        { transform: `translate3d(${toX}%, 0, 0) scale(1.16)`, offset: 0.65 },
        { transform: `translate3d(${toX}%, 0, 0) scale(0.95)`, offset: 0.84 },
        { transform: `translate3d(${toX}%, 0, 0) scale(1)`, offset: 1 },
      ];
    } else if (styleId === 'fade') {
      easing = 'cubic-bezier(0.4, 0, 0.2, 1)';
      keyframes = [
        { transform: `translate3d(${fromX}%, 0, 0) scale(1)`, opacity: 0.95, offset: 0 },
        { transform: `translate3d(${fromX}%, 0, 0) scale(0.5)`, opacity: 0, offset: 0.42 },
        { transform: `translate3d(${toX}%, 0, 0) scale(1.2)`, opacity: 0.2, offset: 0.52 },
        { transform: `translate3d(${toX}%, 0, 0) scale(1)`, opacity: 1, offset: 1 },
      ];
    } else if (styleId === 'flip') {
      duration = Math.max(130, Math.round(durationMs * 1.15));
      easing = 'cubic-bezier(0.25, 0.85, 0.35, 1)';
      keyframes = [
        { transform: `translate3d(${fromX}%, 0, 0) perspective(240px) rotateY(0deg) scale(1)`, offset: 0 },
        { transform: `translate3d(${midX}%, -12%, 0) perspective(240px) rotateY(180deg) scale(1.18)`, offset: 0.5 },
        { transform: `translate3d(${toX}%, 0, 0) perspective(240px) rotateY(360deg) scale(1)`, offset: 1 },
      ];
    }

    const anim = el.animate(keyframes, { duration, easing, fill: 'forwards' });
    return () => {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    };
  }, [stepKey, atRight, styleId, durationMs]);

  return (
    <button
      type="button"
      onClick={playDemo}
      className="flex items-center gap-2 px-2 py-1 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
      title="Probar animación"
    >
      <div className="relative w-[66px] h-[22px] rounded overflow-hidden grid grid-cols-3 border border-black/10 dark:border-white/15">
        <div className="bg-[#EEEED2]" />
        <div className="bg-[#769656]" />
        <div className="bg-[#EEEED2]" />
        <div
          ref={pieceRef}
          className="absolute top-0 left-0 w-1/3 h-full flex items-center justify-center pointer-events-none"
          style={{ transform: `translate3d(${atRight ? 200 : 0}%, 0, 0)` }}
        >
          <div className="w-[82%] h-[82%]">
            <ChessPiece type="n" color="w" pieceSet={pieceSet} />
          </div>
        </div>
      </div>
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <Play className="w-3 h-3" />
        Probar
      </span>
    </button>
  );
};
