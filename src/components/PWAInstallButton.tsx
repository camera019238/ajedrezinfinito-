import { Download, X } from 'lucide-react';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        title="Instalar Ajedrez Infinito"
      >
        <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
        <span className="hidden sm:inline">Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          title="Instalar en iPhone o iPad"
        >
          <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span className="hidden sm:inline">Instalar</span>
        </button>

        {showIOSGuide &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 overflow-y-auto"
              onClick={() => setShowIOSGuide(false)}
            >
              <div
                className="my-auto w-full max-w-sm rounded-xl bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 p-5 shadow-2xl space-y-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Instalar en iPhone / iPad</h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                    aria-label="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                  1. Pulsa el botón <strong>Compartir</strong> en Safari.<br />
                  2. Baja y elige <strong>Añadir a pantalla de inicio</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-full min-h-[38px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
                >
                  Entendido
                </button>
              </div>
            </div>,
            document.body,
          )}
      </>
    );
  }

  return null;
};
