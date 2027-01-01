import {
  Clock,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../../chess/sounds.ts';
import type { VisualSettings } from '../../chess/types.ts';

interface ClockPreset {
  id: string;
  label: string;
  whiteSec: number;
  blackSec: number;
  incSec: number;
}

const PRESETS: ClockPreset[] = [
  { id: 'bullet1', label: '1 + 0', whiteSec: 60, blackSec: 60, incSec: 0 },
  { id: 'blitz3_2', label: '3 + 2', whiteSec: 180, blackSec: 180, incSec: 2 },
  { id: 'blitz5', label: '5 + 0', whiteSec: 300, blackSec: 300, incSec: 0 },
  { id: 'rapid10', label: '10 + 0', whiteSec: 600, blackSec: 600, incSec: 0 },
  { id: 'rapid15_10', label: '15 + 10', whiteSec: 900, blackSec: 900, incSec: 10 },
  { id: 'armageddon', label: '5 vs 4', whiteSec: 300, blackSec: 240, incSec: 0 },
];

function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface StandaloneClockProps {
  settings: VisualSettings;
}

export const StandaloneClock: React.FC<StandaloneClockProps> = ({ settings }) => {
  const [presetId, setPresetId] = useState<string>('blitz5');
  const [whiteMs, setWhiteMs] = useState(300_000);
  const [blackMs, setBlackMs] = useState(300_000);
  const [incMs, setIncMs] = useState(0);
  const [active, setActive] = useState<'w' | 'b' | null>(null);
  const [paused, setPaused] = useState(false);
  const [flag, setFlag] = useState<'w' | 'b' | null>(null);
  const [wMoves, setWMoves] = useState(0);
  const [bMoves, setBMoves] = useState(0);
  const [rotateTop, setRotateTop] = useState(true);
  const [muted, setMuted] = useState(false);

  const lastTickRef = useRef<number>(0);

  const applyPreset = (p: ClockPreset) => {
    setPresetId(p.id);
    setWhiteMs(p.whiteSec * 1000);
    setBlackMs(p.blackSec * 1000);
    setIncMs(p.incSec * 1000);
    setActive(null);
    setPaused(false);
    setFlag(null);
    setWMoves(0);
    setBMoves(0);
  };

  const resetClock = () => {
    const p = PRESETS.find((x) => x.id === presetId) ?? PRESETS[2];
    applyPreset(p);
  };

  useEffect(() => {
    if (!active || paused || flag) return;
    lastTickRef.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - lastTickRef.current;
      lastTickRef.current = now;
      if (active === 'w') {
        setWhiteMs((prev) => {
          const next = prev - dt;
          if (next <= 0) {
            setFlag('w');
            setActive(null);
            if (!muted && settings.soundEnabled) {
              soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
            }
            return 0;
          }
          return next;
        });
      } else {
        setBlackMs((prev) => {
          const next = prev - dt;
          if (next <= 0) {
            setFlag('b');
            setActive(null);
            if (!muted && settings.soundEnabled) {
              soundEngine.play('gameEnd', settings.soundPack, settings.soundVolume);
            }
            return 0;
          }
          return next;
        });
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [active, paused, flag, muted, settings.soundEnabled, settings.soundPack, settings.soundVolume]);

  const handlePress = (side: 'w' | 'b') => {
    if (flag) return;
    if (paused) return;
    if (!active) {
      // Starting the match: tapping White starts Black, tapping Black starts White
      setActive(side === 'w' ? 'b' : 'w');
      lastTickRef.current = performance.now();
      if (!muted && settings.soundEnabled) {
        soundEngine.play('move', settings.soundPack, settings.soundVolume);
      }
      return;
    }
    if (active !== side) return;
    if (side === 'w') {
      setWhiteMs((m) => m + incMs);
      setWMoves((n) => n + 1);
      setActive('b');
    } else {
      setBlackMs((m) => m + incMs);
      setBMoves((n) => n + 1);
      setActive('w');
    }
    lastTickRef.current = performance.now();
    if (!muted && settings.soundEnabled) {
      soundEngine.play('move', settings.soundPack, settings.soundVolume);
    }
  };

  const blackLow = blackMs < 10_000 && blackMs > 0;
  const whiteLow = whiteMs < 10_000 && whiteMs > 0;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Preset bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                presetId === p.id
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-[#1a1d21] border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setRotateTop((r) => !r)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            rotateTop
              ? 'border-emerald-600/40 bg-emerald-700/10 text-emerald-800 dark:text-emerald-300'
              : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1d21]'
          }`}
          title="Girar reloj superior 180° para jugar frente a frente"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>180° arriba</span>
        </button>
      </div>

      {/* Physical Split Clock */}
      <div className="rounded-3xl overflow-hidden border border-black/15 dark:border-white/15 bg-neutral-900 shadow-xl select-none">
        {/* Top (Black) */}
        <button
          type="button"
          onClick={() => handlePress('b')}
          className={`w-full min-h-[185px] sm:min-h-[210px] p-6 flex flex-col items-center justify-center transition-all ${
            flag === 'b'
              ? 'bg-rose-700 text-white'
              : active === 'b' && !paused
                ? blackLow
                  ? 'bg-rose-600 text-white'
                  : 'bg-emerald-700 text-white'
                : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700/90'
          }`}
        >
          <div
            className={`flex flex-col items-center gap-1 ${rotateTop ? 'rotate-180' : ''}`}
          >
            <span className="text-xs uppercase tracking-widest opacity-80 font-semibold">
              Negras · {bMoves} jugadas
            </span>
            <span className="font-mono text-6xl sm:text-7xl font-bold tabular-nums tracking-tight">
              {formatClock(blackMs)}
            </span>
            <span className="text-[11px] opacity-75">
              {flag === 'b'
                ? 'Bandera caída'
                : active === 'b' && !paused
                  ? 'Pulsa para pasar turno'
                  : !active && !flag
                    ? 'Pulsa para empezar'
                    : 'En espera'}
            </span>
          </div>
        </button>

        {/* Center control strip */}
        <div className="bg-neutral-950 px-4 py-2.5 flex items-center justify-between gap-2 border-y border-white/10">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
            <Clock className="w-3.5 h-3.5" />
            <span>{incMs > 0 ? `+${incMs / 1000}s Fischer` : 'Muerte súbita'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              disabled={!active || Boolean(flag)}
              className="w-10 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white flex items-center justify-center transition-colors"
              aria-label={paused ? 'Reanudar' : 'Pausar'}
            >
              {paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={resetClock}
              className="w-10 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              aria-label="Reiniciar reloj"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="w-10 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Bottom (White) */}
        <button
          type="button"
          onClick={() => handlePress('w')}
          className={`w-full min-h-[185px] sm:min-h-[210px] p-6 flex flex-col items-center justify-center transition-all ${
            flag === 'w'
              ? 'bg-rose-700 text-white'
              : active === 'w' && !paused
                ? whiteLow
                  ? 'bg-rose-600 text-white'
                  : 'bg-emerald-700 text-white'
                : 'bg-[#f4f1ea] text-neutral-800 hover:bg-[#ebe6da]'
          }`}
        >
          <span className="text-xs uppercase tracking-widest opacity-80 font-semibold">
            Blancas · {wMoves} jugadas
          </span>
          <span className="font-mono text-6xl sm:text-7xl font-bold tabular-nums tracking-tight mt-1">
            {formatClock(whiteMs)}
          </span>
          <span className="text-[11px] opacity-75 mt-1">
            {flag === 'w'
              ? 'Bandera caída'
              : active === 'w' && !paused
                ? 'Pulsa para pasar turno'
                : !active && !flag
                  ? 'Pulsa para empezar'
                  : 'En espera'}
          </span>
        </button>
      </div>
    </div>
  );
};
