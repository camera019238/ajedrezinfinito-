import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Ignore SW registration errors in sandboxed/http contexts
      },
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const r of regs) {
          void r.unregister();
        }
      })
      .catch(() => {});
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en la interfaz.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary capturó un error:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetData = () => {
    try {
      localStorage.removeItem('ajedrez_infinito_settings_v1');
      localStorage.removeItem('ajedrez_infinito_games_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#f6f5f2] dark:bg-[#121417] text-[#141619] dark:text-[#f2f4f7]">
          <div className="max-w-md w-full bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-6 space-y-4 text-center">
            <h1 className="text-xl font-semibold">Se produjo un error inesperado</h1>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 break-words">
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={this.handleReload}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
              >
                Recargar aplicación
              </button>
              <button
                onClick={this.handleResetData}
                className="px-4 py-2 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium"
              >
                Restablecer datos
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
