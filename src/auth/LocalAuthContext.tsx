import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { VisualSettings } from '../chess/types.ts';
import type { CloudSavedGame, UserStats } from '../firebase/FirebaseContext.tsx';
import { sanitizeUserStats, sanitizeVisualSettings } from '../firebase/FirebaseContext.tsx';
import { apiUrl, isJsonResponse } from '../utils/serverUrl.ts';

const AUTH_TOKEN_STORAGE_KEY = 'ajedrez_infinito_auth_token_v1';

function readStoredAuthToken(): string | null {
  try {
    const t = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return t && t.trim().length >= 16 ? t.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export interface LocalAccountUser {
  id: string;
  username: string;
  displayName: string;
  settings: VisualSettings | null;
  stats: UserStats;
  games: CloudSavedGame[];
  createdAt: string;
}

interface LocalAuthContextValue {
  localUser: LocalAccountUser | null;
  localToken: string | null;
  localLoading: boolean;
  localError: string | null;
  clearLocalError: () => void;
  loginLocal: (username: string, password: string) => Promise<boolean>;
  registerLocal: (username: string, password: string, displayName?: string) => Promise<boolean>;
  logoutLocal: () => Promise<void>;
  saveLocalAccountSettings: (settings: VisualSettings) => Promise<void>;
  saveLocalAccountGame: (game: Omit<CloudSavedGame, 'ownerId' | 'syncedToCloud'>) => Promise<void>;
  deleteLocalAccountGame: (gameId: string) => Promise<void>;
  recordLocalAccountOutcome: (outcome: 'win' | 'loss' | 'draw', isMultiplayer: boolean) => Promise<void>;
  saveLocalAccountProgress: (progress: Record<string, unknown>) => Promise<void>;
  loadLocalAccountProgress: () => Promise<Record<string, unknown> | null>;
}

const LocalAuthContext = createContext<LocalAuthContextValue | null>(null);

function normalizeServerUser(raw: Record<string, unknown>): LocalAccountUser {
  const rawGames = Array.isArray(raw.games) ? (raw.games as Record<string, unknown>[]) : [];
  return {
    id: String(raw.id || ''),
    username: String(raw.username || ''),
    displayName: String(raw.displayName || raw.username || 'Jugador'),
    settings: raw.settings ? sanitizeVisualSettings(raw.settings as Partial<VisualSettings>) : null,
    stats: sanitizeUserStats(raw.stats as Partial<UserStats>),
    games: rawGames.map((g) => ({
      id: String(g.id || ''),
      ownerId: String(raw.id || ''),
      title: String(g.title || 'Partida'),
      date: String(g.date || ''),
      fen: String(g.fen || ''),
      initialFen: String(g.initialFen || ''),
      rows: Number(g.rows) || 8,
      cols: Number(g.cols) || 8,
      movesCount: Number(g.movesCount) || 0,
      result: (['1-0', '0-1', '1/2-1/2', '*'].includes(String(g.result))
        ? String(g.result)
        : '*') as CloudSavedGame['result'],
      pgn: String(g.pgn || ''),
      mode: (['bot', 'local', 'analysis', 'multiplayer'].includes(String(g.mode))
        ? String(g.mode)
        : 'bot') as CloudSavedGame['mode'],
      opponentName: String(g.opponentName || ''),
      syncedToCloud: false,
    })),
    createdAt: String(raw.createdAt || ''),
  };
}

export const LocalAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [localUser, setLocalUser] = useState<LocalAccountUser | null>(null);
  const [localToken, setLocalToken] = useState<string | null>(() => readStoredAuthToken());
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const clearLocalError = useCallback(() => setLocalError(null), []);

  // Automatically restore KV-backed session on mount when a saved token exists
  useEffect(() => {
    const initialToken = readStoredAuthToken();
    if (!initialToken) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${initialToken}` },
        });
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          writeStoredAuthToken(null);
          setLocalToken(null);
          setLocalUser(null);
          return;
        }
        if (res.ok && isJsonResponse(res)) {
          const data = (await res.json()) as { user?: Record<string, unknown> };
          if (data?.user && !cancelled) {
            setLocalToken(initialToken);
            setLocalUser(normalizeServerUser(data.user));
          }
        }
      } catch {
        // Keep token for next online attempt
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loginLocal = useCallback(async (username: string, password: string): Promise<boolean> => {
    setLocalLoading(true);
    setLocalError(null);
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const isJson = isJsonResponse(res);
      const text = await res.text();
      let data: Record<string, unknown> = {};
      if (isJson && text) {
        try {
          data = JSON.parse(text) as Record<string, unknown>;
        } catch {
          data = {};
        }
      }
      if (!isJson && (res.ok || res.status === 404 || res.status === 405)) {
        setLocalError(
          'Este dominio está en alojamiento estático sin servidor propio activo. Las partidas y ajustes se guardan igualmente en este dispositivo.',
        );
        return false;
      }
      if (!res.ok) {
        setLocalError(
          String(
            data?.error ||
              (res.status >= 500
                ? 'El servidor de sesiones está reiniciando. Inténtalo en unos segundos.'
                : `No se pudo iniciar sesión (HTTP ${res.status}).`),
          ),
        );
        return false;
      }
      const tok = String(data.token);
      writeStoredAuthToken(tok);
      setLocalToken(tok);
      setLocalUser(normalizeServerUser(data.user as Record<string, unknown>));
      return true;
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setLocalError(`Sin conexión con el servidor de sesiones${detail}.`);
      return false;
    } finally {
      setLocalLoading(false);
    }
  }, []);

  const registerLocal = useCallback(
    async (username: string, password: string, displayName?: string): Promise<boolean> => {
      setLocalLoading(true);
      setLocalError(null);
      try {
        const res = await fetch(apiUrl('/api/auth/register'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, displayName }),
        });
        const isJson = isJsonResponse(res);
        const text = await res.text();
        let data: Record<string, unknown> = {};
        if (isJson && text) {
          try {
            data = JSON.parse(text) as Record<string, unknown>;
          } catch {
            data = {};
          }
        }
        if (!isJson && (res.ok || res.status === 404 || res.status === 405)) {
          setLocalError(
            'Este dominio está en alojamiento estático sin servidor propio activo. Tus partidas locales se guardan en el navegador.',
          );
          return false;
        }
        if (!res.ok) {
          setLocalError(
            String(
              data?.error ||
                (res.status >= 500
                  ? 'El servidor de sesiones está reiniciando. Inténtalo en unos segundos.'
                  : `No se pudo crear la cuenta (HTTP ${res.status}).`),
            ),
          );
          return false;
        }
        const tok = String(data.token);
        writeStoredAuthToken(tok);
        setLocalToken(tok);
        setLocalUser(normalizeServerUser(data.user as Record<string, unknown>));
        return true;
      } catch (err) {
        const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
        setLocalError(`Sin conexión con el servidor de sesiones${detail}.`);
        return false;
      } finally {
        setLocalLoading(false);
      }
    },
    [],
  );

  const logoutLocal = useCallback(async () => {
    const tok = localToken;
    writeStoredAuthToken(null);
    setLocalToken(null);
    setLocalUser(null);
    if (!tok) return;
    try {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      });
    } catch {
      // ignore network errors on logout
    }
  }, [localToken]);

  const saveLocalAccountSettings = useCallback(
    async (settings: VisualSettings) => {
      if (!localToken) return;
      try {
        const res = await fetch(apiUrl('/api/auth/settings'), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localToken}`,
          },
          body: JSON.stringify({ settings: sanitizeVisualSettings(settings) }),
        });
        if (res.ok && isJsonResponse(res)) {
          const data = await res.json();
          setLocalUser((prev) =>
            prev
              ? {
                  ...prev,
                  settings: sanitizeVisualSettings(data.settings as Partial<VisualSettings>),
                }
              : prev,
          );
        }
      } catch {
        // ignore transient sync failures
      }
    },
    [localToken],
  );

  const saveLocalAccountGame = useCallback(
    async (game: Omit<CloudSavedGame, 'ownerId' | 'syncedToCloud'>) => {
      if (!localToken) return;
      try {
        const res = await fetch(apiUrl('/api/auth/games'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localToken}`,
          },
          body: JSON.stringify(game),
        });
        if (res.ok && isJsonResponse(res)) {
          const data = await res.json();
          if (Array.isArray(data.games)) {
            setLocalUser((prev) =>
              prev
                ? {
                    ...prev,
                    games: (data.games as Record<string, unknown>[]).map((g) => ({
                      id: String(g.id || ''),
                      ownerId: prev.id,
                      title: String(g.title || 'Partida'),
                      date: String(g.date || ''),
                      fen: String(g.fen || ''),
                      initialFen: String(g.initialFen || ''),
                      rows: Number(g.rows) || 8,
                      cols: Number(g.cols) || 8,
                      movesCount: Number(g.movesCount) || 0,
                      result: (['1-0', '0-1', '1/2-1/2', '*'].includes(String(g.result))
                        ? String(g.result)
                        : '*') as CloudSavedGame['result'],
                      pgn: String(g.pgn || ''),
                      mode: (['bot', 'local', 'analysis', 'multiplayer'].includes(String(g.mode))
                        ? String(g.mode)
                        : 'bot') as CloudSavedGame['mode'],
                      opponentName: String(g.opponentName || ''),
                      syncedToCloud: false,
                    })),
                  }
                : prev,
            );
          }
        }
      } catch {
        // ignore transient save error
      }
    },
    [localToken],
  );

  const deleteLocalAccountGame = useCallback(
    async (gameId: string) => {
      if (!localToken) return;
      try {
        const res = await fetch(apiUrl(`/api/auth/games/${encodeURIComponent(gameId)}`), {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${localToken}` },
        });
        if (res.ok) {
          setLocalUser((prev) =>
            prev ? { ...prev, games: prev.games.filter((g) => g.id !== gameId) } : prev,
          );
        }
      } catch {
        // ignore
      }
    },
    [localToken],
  );

  const recordLocalAccountOutcome = useCallback(
    async (outcome: 'win' | 'loss' | 'draw', isMultiplayer: boolean) => {
      if (!localToken) return;
      try {
        const res = await fetch(apiUrl('/api/auth/stats'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localToken}`,
          },
          body: JSON.stringify({ outcome, isMultiplayer }),
        });
        if (res.ok && isJsonResponse(res)) {
          const data = await res.json();
          if (data?.stats) {
            setLocalUser((prev) =>
              prev ? { ...prev, stats: sanitizeUserStats(data.stats as Partial<UserStats>) } : prev,
            );
          }
        }
      } catch {
        // ignore
      }
    },
    [localToken],
  );

  const saveLocalAccountProgress = useCallback(
    async (progress: Record<string, unknown>) => {
      if (!localToken) return;
      try {
        await fetch(apiUrl('/api/auth/progress'), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localToken}`,
          },
          body: JSON.stringify(progress),
        });
      } catch {
        // ignore transient sync error
      }
    },
    [localToken],
  );

  const loadLocalAccountProgress = useCallback(async (): Promise<Record<string, unknown> | null> => {
    if (!localToken) return null;
    try {
      const res = await fetch(apiUrl('/api/auth/progress'), {
        headers: { Authorization: `Bearer ${localToken}` },
      });
      if (res.ok && isJsonResponse(res)) {
        const data = (await res.json()) as { progress?: Record<string, unknown> | null };
        return data?.progress ?? null;
      }
    } catch {
      // ignore
    }
    return null;
  }, [localToken]);

  return (
    <LocalAuthContext.Provider
      value={{
        localUser,
        localToken,
        localLoading,
        localError,
        clearLocalError,
        loginLocal,
        registerLocal,
        logoutLocal,
        saveLocalAccountSettings,
        saveLocalAccountGame,
        deleteLocalAccountGame,
        recordLocalAccountOutcome,
        saveLocalAccountProgress,
        loadLocalAccountProgress,
      }}
    >
      {children}
    </LocalAuthContext.Provider>
  );
};

export function useLocalAuth(): LocalAuthContextValue {
  const ctx = useContext(LocalAuthContext);
  if (!ctx) {
    throw new Error('useLocalAuth debe usarse dentro de LocalAuthProvider.');
  }
  return ctx;
}
