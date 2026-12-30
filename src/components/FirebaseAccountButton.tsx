import { Cloud, KeyRound, LogIn, LogOut, Server, Trophy, User as UserIcon, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocalAuth } from '../auth/LocalAuthContext.tsx';
import { useFirebase } from '../firebase/FirebaseContext.tsx';

interface FirebaseAccountButtonProps {
  prominent?: boolean;
}

export const FirebaseAccountButton: React.FC<FirebaseAccountButtonProps> = ({ prominent = false }) => {
  const { authReady, user, profile, signingIn, authError, signInWithGoogle, signOutUser } = useFirebase();
  const {
    localUser,
    localLoading,
    localError,
    clearLocalError,
    loginLocal,
    registerLocal,
    logoutLocal,
  } = useLocalAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [providerTab, setProviderTab] = useState<'local' | 'firebase'>('local');
  const [authAction, setAuthAction] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const activeName =
    profile?.displayName ||
    user?.displayName ||
    localUser?.displayName ||
    localUser?.username ||
    'Cuenta';
  const shortName = activeName.split(' ')[0].slice(0, 14);
  const isSignedInAny = Boolean(user || localUser);
  const activeStats = profile?.stats ?? localUser?.stats;

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok =
      authAction === 'login'
        ? await loginLocal(username, password)
        : await registerLocal(username, password, displayName);
    if (ok) {
      setPassword('');
      setModalOpen(false);
    }
  };

  return (
    <>
      {!isSignedInAny ? (
        <button
          type="button"
          onClick={() => {
            clearLocalError();
            setModalOpen(true);
          }}
          className={
            prominent
              ? 'min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-700/35 bg-emerald-700/10 hover:bg-emerald-700/15 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors'
              : 'min-h-[34px] px-2.5 py-1.5 rounded-lg border border-emerald-700/30 bg-emerald-700/[0.08] hover:bg-emerald-700/15 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors'
          }
          title="Iniciar sesión (cuenta independiente o Google Firebase)"
        >
          <LogIn className="w-3.5 h-3.5 shrink-0" />
          <span>{prominent ? 'Iniciar sesión' : 'Entrar'}</span>
        </button>
      ) : (
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-black/12 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            aria-expanded={menuOpen}
            aria-label="Cuenta"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={shortName}
                className="w-5 h-5 rounded-full object-cover shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="w-5 h-5 rounded-full bg-emerald-700 text-white text-[10px] font-semibold flex items-center justify-center shrink-0">
                {shortName.charAt(0).toUpperCase()}
              </span>
            )}
            <span className={`${prominent ? 'inline' : 'hidden sm:inline'} max-w-[96px] truncate`}>{shortName}</span>
          </button>

          {menuOpen && (
            <div className="fixed sm:absolute right-2 sm:right-0 top-13 sm:top-auto sm:mt-1.5 w-72 max-w-[calc(100vw-1rem)] rounded-xl bg-white dark:bg-[#1a1d21] border border-black/12 dark:border-white/12 shadow-xl p-3 space-y-3 z-50">
              <div className="flex items-center gap-2.5 pb-2.5 border-b border-black/8 dark:border-white/8">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={shortName}
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-emerald-700/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <UserIcon className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{activeName}</div>
                  <div className="text-[11px] text-neutral-500 truncate">
                    {user?.email || (localUser ? `@${localUser.username}` : '')}
                  </div>
                </div>
              </div>

              <div className="space-y-1 text-[11px]">
                {localUser && (
                  <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                    <span className="flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5 shrink-0" />
                      Cuenta independiente (@{localUser.username})
                    </span>
                    <button
                      onClick={() => void logoutLocal()}
                      className="text-neutral-500 hover:text-red-600 dark:hover:text-red-400"
                    >
                      Salir
                    </button>
                  </div>
                )}
                {user && (
                  <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                    <span className="flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 shrink-0" />
                      Firebase ({user.email})
                    </span>
                    <button
                      onClick={() => void signOutUser()}
                      className="text-neutral-500 hover:text-red-600 dark:hover:text-red-400"
                    >
                      Salir
                    </button>
                  </div>
                )}
              </div>

              {activeStats && (
                <div className="grid grid-cols-4 gap-1 text-center bg-black/[0.03] dark:bg-white/[0.04] rounded-lg p-2">
                  <div>
                    <div className="text-xs font-mono font-semibold tabular-nums">{activeStats.gamesPlayed}</div>
                    <div className="text-[10px] text-neutral-500">Part.</div>
                  </div>
                  <div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {activeStats.wins}
                    </div>
                    <div className="text-[10px] text-neutral-500">Vic.</div>
                  </div>
                  <div>
                    <div className="text-xs font-mono font-semibold tabular-nums">{activeStats.draws}</div>
                    <div className="text-[10px] text-neutral-500">Tab.</div>
                  </div>
                  <div>
                    <div className="text-xs font-mono font-semibold tabular-nums flex items-center justify-center gap-0.5">
                      <Trophy className="w-3 h-3 text-amber-600" />
                      {activeStats.multiplayerWins}
                    </div>
                    <div className="text-[10px] text-neutral-500">Vivo</div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                {(!localUser || !user) && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setProviderTab(!localUser ? 'local' : 'firebase');
                      setModalOpen(true);
                    }}
                    className="w-full min-h-[34px] px-3 py-1.5 rounded-lg border border-black/12 dark:border-white/12 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium"
                  >
                    {!localUser ? 'Añadir cuenta independiente' : 'Conectar también Google (Firebase)'}
                  </button>
                )}

                <button
                  onClick={() => {
                    setMenuOpen(false);
                    if (localUser) void logoutLocal();
                    if (user) void signOutUser();
                  }}
                  className="w-full min-h-[34px] px-3 py-1.5 rounded-lg border border-red-500/25 hover:bg-red-500/10 text-red-700 dark:text-red-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Unified Auth Modal: Independent Account (without Firebase) OR Google Firebase */}
      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="my-auto w-full max-w-md bg-white dark:bg-[#1a1d21] text-neutral-900 dark:text-neutral-100 border border-black/12 dark:border-white/12 rounded-2xl shadow-2xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold tracking-tight">Iniciar sesión</h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1 rounded-lg text-neutral-500 hover:bg-black/5 dark:hover:bg-white/5"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Method Selector */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5 text-xs">
                <button
                  type="button"
                  onClick={() => setProviderTab('local')}
                  className={`py-2 rounded-md font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    providerTab === 'local'
                      ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Cuenta propia
                </button>
                <button
                  type="button"
                  onClick={() => setProviderTab('firebase')}
                  className={`py-2 rounded-md font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    providerTab === 'firebase'
                      ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  Google (Firebase)
                </button>
              </div>

              {providerTab === 'local' ? (
                <form onSubmit={(e) => void handleLocalSubmit(e)} className="space-y-3">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Sesión independiente de Firebase con cifrado AES-256-GCM y almacenamiento propio en el servidor.
                  </p>

                  <div className="flex gap-1 p-0.5 rounded-lg bg-black/5 dark:bg-white/5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        clearLocalError();
                        setAuthAction('login');
                      }}
                      className={`flex-1 py-1.5 rounded-md font-medium ${
                        authAction === 'login'
                          ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-500'
                      }`}
                    >
                      Ya tengo cuenta
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearLocalError();
                        setAuthAction('register');
                      }}
                      className={`flex-1 py-1.5 rounded-md font-medium ${
                        authAction === 'register'
                          ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-500'
                      }`}
                    >
                      Crear cuenta
                    </button>
                  </div>

                  <label className="block space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    Usuario
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ej. carlos_99"
                      autoComplete="username"
                      className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
                    />
                  </label>

                  {authAction === 'register' && (
                    <label className="block space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                      Nombre visible (opcional)
                      <input
                        type="text"
                        maxLength={40}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Tu nombre"
                        className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
                      />
                    </label>
                  )}

                  <label className="block space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    Contraseña
                    <input
                      type="password"
                      required
                      minLength={6}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      autoComplete={authAction === 'login' ? 'current-password' : 'new-password'}
                      className="w-full px-3 py-2 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
                    />
                  </label>

                  {localError && (
                    <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-lg">
                      {localError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={localLoading}
                    className="w-full min-h-[42px] py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                  >
                    {localLoading
                      ? 'Procesando…'
                      : authAction === 'login'
                        ? 'Iniciar sesión'
                        : 'Registrarme y entrar'}
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Sincroniza tu perfil, partidas y salas multijugador entre dispositivos con tu cuenta de Google en Firebase.
                  </p>
                  {authError && (
                    <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-lg">
                      {authError}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!authReady || signingIn}
                    onClick={async () => {
                      const u = await signInWithGoogle();
                      if (u) setModalOpen(false);
                    }}
                    className="w-full min-h-[42px] py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    {signingIn ? 'Abriendo Google…' : 'Continuar con Google'}
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
