import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { VisualSettings } from '../chess/types.ts';
import { DEFAULT_VISUAL_SETTINGS } from '../chess/types.ts';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from './client.ts';

export interface UserStats {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  multiplayerGames: number;
  multiplayerWins: number;
}

export const DEFAULT_USER_STATS: UserStats = {
  gamesPlayed: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  multiplayerGames: 0,
  multiplayerWins: 0,
};

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  settings: VisualSettings;
  stats: UserStats;
}

export interface CloudSavedGame {
  id: string;
  ownerId: string;
  title: string;
  date: string;
  fen: string;
  initialFen: string;
  rows: number;
  cols: number;
  movesCount: number;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  pgn: string;
  mode: 'bot' | 'local' | 'analysis' | 'multiplayer';
  opponentName: string;
  syncedToCloud?: boolean;
}

export function sanitizeVisualSettings(input?: Partial<VisualSettings> | null): VisualSettings {
  const s = { ...DEFAULT_VISUAL_SETTINGS, ...(input ?? {}) };
  const validThemes = new Set(['walnut', 'emerald', 'nordic', 'marble', 'sandstone', 'graphite', 'custom']);
  const validPieces = new Set(['staunton', 'neo', 'editorial', 'minimal']);
  const validSounds = new Set(['wood', 'tournament', 'crystal', 'retro']);
  const validModes = new Set(['auto', 'light', 'dark']);

  return {
    themeMode: validModes.has(s.themeMode) ? s.themeMode : 'auto',
    boardTheme: validThemes.has(s.boardTheme) ? s.boardTheme : 'emerald',
    pieceSet: validPieces.has(s.pieceSet) ? s.pieceSet : 'neo',
    soundPack: validSounds.has(s.soundPack) ? s.soundPack : 'wood',
    soundEnabled: Boolean(s.soundEnabled),
    soundVolume: Math.max(0, Math.min(1, Number(s.soundVolume) || 0)),
    customLightSquare: String(s.customLightSquare || '#EEEED2').slice(0, 40),
    customDarkSquare: String(s.customDarkSquare || '#769656').slice(0, 40),
    customFrameColor: String(s.customFrameColor || '#2C332B').slice(0, 40),
    customHighlightColor: String(s.customHighlightColor || 'rgba(246, 246, 105, 0.55)').slice(0, 64),
    showCoordinates: Boolean(s.showCoordinates),
    showLegalMoves: Boolean(s.showLegalMoves),
    showLastMove: Boolean(s.showLastMove),
    showCheckPulse: Boolean(s.showCheckPulse),
    showCaptureBurst: Boolean(s.showCaptureBurst),
    showEvalBar: Boolean(s.showEvalBar),
    showBestMoveArrow: Boolean(s.showBestMoveArrow),
    autoQueen: Boolean(s.autoQueen),
    animationMs: Math.round(Math.max(0, Math.min(600, Number(s.animationMs) || 0))),
    animationStyle: (['smooth', 'snappy', 'arc', 'spring', 'fade', 'flip', 'none'] as const).includes(
      s.animationStyle as any,
    )
      ? s.animationStyle
      : 'smooth',
    boardRadius: Math.round(Math.max(0, Math.min(20, Number(s.boardRadius) || 0))),
    flipOnTurnLocal: Boolean(s.flipOnTurnLocal),
  };
}

export function sanitizeUserStats(input?: Partial<UserStats> | null): UserStats {
  const clampInt = (v: unknown) => Math.max(0, Math.min(1000000, Math.round(Number(v) || 0)));
  return {
    gamesPlayed: clampInt(input?.gamesPlayed),
    wins: clampInt(input?.wins),
    losses: clampInt(input?.losses),
    draws: clampInt(input?.draws),
    multiplayerGames: clampInt(input?.multiplayerGames),
    multiplayerWins: clampInt(input?.multiplayerWins),
  };
}

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfileDoc | null;
  cloudGames: CloudSavedGame[];
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  saveCloudSettings: (nextSettings: VisualSettings) => Promise<void>;
  saveCloudGame: (game: Omit<CloudSavedGame, 'ownerId' | 'syncedToCloud'>) => Promise<void>;
  deleteCloudGame: (gameId: string) => Promise<void>;
  recordMatchOutcome: (outcome: 'win' | 'loss' | 'draw', isMultiplayer: boolean) => Promise<void>;
  refreshCloudGames: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{
  children: React.ReactNode;
  onHydrateSettings?: (s: VisualSettings) => void;
}> = ({ children, onHydrateSettings }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [cloudGames, setCloudGames] = useState<CloudSavedGame[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserGames = useCallback(async (uid: string) => {
    const gamesPath = `users/${uid}/games`;
    try {
      const q = query(collection(db, 'users', uid, 'games'), orderBy('createdAt', 'desc'), limit(30));
      const snap = await getDocs(q);
      const list: CloudSavedGame[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          title: String(data.title || 'Partida'),
          date: String(data.date || ''),
          fen: String(data.fen || ''),
          initialFen: String(data.initialFen || ''),
          rows: Number(data.rows) || 8,
          cols: Number(data.cols) || 8,
          movesCount: Number(data.movesCount) || 0,
          result: (['1-0', '0-1', '1/2-1/2', '*'].includes(String(data.result))
            ? String(data.result)
            : '*') as CloudSavedGame['result'],
          pgn: String(data.pgn || ''),
          mode: (['bot', 'local', 'analysis', 'multiplayer'].includes(String(data.mode))
            ? String(data.mode)
            : 'bot') as CloudSavedGame['mode'],
          opponentName: String(data.opponentName || ''),
          syncedToCloud: true,
        };
      });
      setCloudGames(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, gamesPath);
    }
  }, []);

  const ensureAndLoadProfile = useCallback(
    async (firebaseUser: User) => {
      const uid = firebaseUser.uid;
      const userPath = `users/${uid}`;
      const safeName = (
        firebaseUser.displayName?.trim() ||
        firebaseUser.email?.split('@')[0] ||
        'Jugador'
      ).slice(0, 60);
      const safeEmail = (firebaseUser.email || '').slice(0, 160);
      const safePhoto = (firebaseUser.photoURL || '').slice(0, 500);

      try {
        const ref = doc(db, 'users', uid);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          const defaultSettings = sanitizeVisualSettings(DEFAULT_VISUAL_SETTINGS);
          const initialProfile: UserProfileDoc = {
            uid,
            displayName: safeName,
            email: safeEmail,
            photoURL: safePhoto,
            settings: defaultSettings,
            stats: { ...DEFAULT_USER_STATS },
          };
          await setDoc(ref, {
            ...initialProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile(initialProfile);
        } else {
          const data = snap.data();
          const hydrated: UserProfileDoc = {
            uid,
            displayName: String(data.displayName || safeName).slice(0, 60),
            email: String(data.email || safeEmail).slice(0, 160),
            photoURL: String(data.photoURL || safePhoto).slice(0, 500),
            settings: sanitizeVisualSettings(data.settings as Partial<VisualSettings>),
            stats: sanitizeUserStats(data.stats as Partial<UserStats>),
          };
          setProfile(hydrated);
          onHydrateSettings?.(hydrated.settings);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, userPath);
      }

      await loadUserGames(uid);
    },
    [loadUserGames, onHydrateSettings],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      setAuthError(null);
      if (u) {
        ensureAndLoadProfile(u).catch((err) => {
          console.error(err);
          setAuthError('No se pudo sincronizar tu perfil en la nube.');
        });
      } else {
        setProfile(null);
        setCloudGames([]);
      }
    });
    return unsub;
  }, [ensureAndLoadProfile]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      return res.user;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `Dominio no autorizado en Firebase (${host}). Añádelo en Authentication → Settings → Authorized domains.`,
        );
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError(
          'El navegador bloqueó la ventana emergente de Google. Permite ventanas emergentes e inténtalo de nuevo.',
        );
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setAuthError('Error de red al conectar con Firebase. Revisa tu conexión.');
      } else if (
        !msg.includes('popup-closed-by-user') &&
        !msg.includes('cancelled-popup-request')
      ) {
        setAuthError('No se pudo completar el inicio de sesión con Google.');
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setCloudGames([]);
  }, []);

  const saveCloudSettings = useCallback(
    async (nextSettings: VisualSettings) => {
      if (!user) return;
      const sanitized = sanitizeVisualSettings(nextSettings);
      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          settings: sanitized,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, settings: sanitized } : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    },
    [user],
  );

  const saveCloudGame = useCallback(
    async (game: Omit<CloudSavedGame, 'ownerId' | 'syncedToCloud'>) => {
      if (!user) return;
      const safeId = game.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `g_${Date.now()}`;
      const docData = {
        ownerId: user.uid,
        title: (game.title.trim() || 'Partida').slice(0, 80),
        date: (game.date.trim() || new Date().toLocaleDateString('es-ES')).slice(0, 32),
        fen: game.fen.slice(0, 300),
        initialFen: game.initialFen.slice(0, 300),
        rows: Math.max(4, Math.min(12, Math.round(game.rows))),
        cols: Math.max(4, Math.min(12, Math.round(game.cols))),
        movesCount: Math.max(0, Math.min(1000, Math.round(game.movesCount))),
        result: (['1-0', '0-1', '1/2-1/2', '*'].includes(game.result) ? game.result : '*') as CloudSavedGame['result'],
        pgn: game.pgn.slice(0, 20000),
        mode: (['bot', 'local', 'analysis', 'multiplayer'].includes(game.mode) ? game.mode : 'bot') as CloudSavedGame['mode'],
        opponentName: (game.opponentName || '').slice(0, 60),
      };

      const path = `users/${user.uid}/games/${safeId}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'games', safeId), {
          ...docData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setCloudGames((prev) => [{ id: safeId, ...docData, syncedToCloud: true }, ...prev.filter((g) => g.id !== safeId)].slice(0, 30));
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user],
  );

  const deleteCloudGame = useCallback(
    async (gameId: string) => {
      if (!user) return;
      const safeId = gameId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeId) return;
      const path = `users/${user.uid}/games/${safeId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'games', safeId));
        setCloudGames((prev) => prev.filter((g) => g.id !== safeId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user],
  );

  const recordMatchOutcome = useCallback(
    async (outcome: 'win' | 'loss' | 'draw', isMultiplayer: boolean) => {
      if (!user || !profile) return;
      const nextStats: UserStats = {
        gamesPlayed: profile.stats.gamesPlayed + 1,
        wins: profile.stats.wins + (outcome === 'win' ? 1 : 0),
        losses: profile.stats.losses + (outcome === 'loss' ? 1 : 0),
        draws: profile.stats.draws + (outcome === 'draw' ? 1 : 0),
        multiplayerGames: profile.stats.multiplayerGames + (isMultiplayer ? 1 : 0),
        multiplayerWins: profile.stats.multiplayerWins + (isMultiplayer && outcome === 'win' ? 1 : 0),
      };
      const sanitized = sanitizeUserStats(nextStats);
      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          stats: sanitized,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, stats: sanitized } : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    },
    [user, profile],
  );

  const refreshCloudGames = useCallback(async () => {
    if (!user) return;
    await loadUserGames(user.uid);
  }, [user, loadUserGames]);

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        user,
        profile,
        cloudGames,
        signingIn,
        authError,
        signInWithGoogle,
        signOutUser,
        saveCloudSettings,
        saveCloudGame,
        deleteCloudGame,
        recordMatchOutcome,
        refreshCloudGames,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase debe usarse dentro de FirebaseProvider.');
  }
  return ctx;
}
