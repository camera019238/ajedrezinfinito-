import {
  Activity,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { soundEngine } from '../chess/sounds.ts';
import type { AdminSecretPerks, SecretHintDepth, SecretHintStyle, VisualSettings } from '../chess/types.ts';
import { DEFAULT_ADMIN_PERKS } from '../chess/types.ts';
import { apiUrl, isJsonResponse } from '../utils/serverUrl.ts';
import type { WsPacketLog } from './MultiplayerView.tsx';

interface AdminDashboardViewProps {
  settings: VisualSettings;
  wsPackets: WsPacketLog[];
  currentFen: string;
  token: string | null;
  onTokenChange: (token: string | null) => void;
  secretPerks: AdminSecretPerks;
  onSecretPerksChange: (perks: AdminSecretPerks) => void;
  onInjectFen: (fen: string) => void;
  onSettingsChange: (next: Partial<VisualSettings>) => void;
  onClearPackets: () => void;
}

interface AuthStatus {
  envConfigured: boolean;
  encryptionEnvConfigured: boolean;
  needsFirstRunClaim: boolean;
  claimed: boolean;
}

interface AdminOverview {
  server: {
    uptimeSec: number;
    nodeVersion: string;
    memoryRssMb: number;
    memoryHeapMb: number;
    connectedSockets: number;
    peakConnections: number;
    activeRooms: number;
    totalGamesCreated: number;
    totalMovesProcessed: number;
  };
  security: {
    cipher: string;
    kdf: string;
    envPasswordSet: boolean;
    encryptionKeySet: boolean;
    storeEncryptedExists: boolean;
    activeAdminSessions: number;
  };
  config: {
    maintenanceMode: boolean;
    allowPublicRooms: boolean;
    allowChat: boolean;
    maxBoardDimension: number;
    defaultAnimationMs: number;
    announcement: string;
  };
  secretPerks?: AdminSecretPerks;
  rooms: {
    id: string;
    name: string;
    rows: number;
    cols: number;
    whiteName: string | null;
    blackName: string | null;
    spectatorCount: number;
    status: string;
    movesCount: number;
  }[];
  auditLogs: {
    id: string;
    timestamp: number;
    action: string;
    detail: string;
    ip: string;
  }[];
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  settings,
  wsPackets,
  currentFen,
  token,
  onTokenChange,
  secretPerks,
  onSecretPerksChange,
  onInjectFen,
  onSettingsChange,
  onClearPackets,
}) => {
  // Bearer token held strictly in React state memory (never localStorage/sessionStorage)
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [tab, setTab] = useState<'overview' | 'rooms' | 'devtools' | 'audit' | 'private'>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [broadcastText, setBroadcastText] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [fenDraft, setFenDraft] = useState(currentFen);
  const [encCheckResult, setEncCheckResult] = useState<{
    ok: boolean;
    algorithm: string;
    ivLengthBytes: number;
    tagLengthBytes: number;
    ciphertextPreview: string;
  } | null>(null);

  useEffect(() => {
    setFenDraft(currentFen);
  }, [currentFen]);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/status'));
      if (res.ok && isJsonResponse(res)) {
        setAuthStatus((await res.json()) as AuthStatus);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  const fetchOverview = useCallback(async (tok: string) => {
    try {
      const res = await fetch(apiUrl('/api/admin/overview'), {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401) {
        onTokenChange(null);
        onSecretPerksChange(DEFAULT_ADMIN_PERKS);
        setOverview(null);
        return;
      }
      if (res.ok && isJsonResponse(res)) {
        const data = (await res.json()) as AdminOverview;
        setOverview(data);
        if (data.secretPerks) onSecretPerksChange(data.secretPerks);
      }
    } catch {
      // Ignore transient network errors during background polling
    }
  }, [onTokenChange, onSecretPerksChange]);

  useEffect(() => {
    if (!token) return;
    fetchOverview(token);
    const id = setInterval(() => fetchOverview(token), 5000);
    return () => clearInterval(id);
  }, [token, fetchOverview]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput.length < 8) {
      setAuthError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (passwordInput !== confirmInput) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/admin/claim'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      if (!isJsonResponse(res)) {
        setAuthError('No hay servidor Node activo en este alojamiento estático.');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'No se pudo configurar la contraseña.');
      } else {
        onTokenChange(data.token);
        setPasswordInput('');
        setConfirmInput('');
        fetchAuthStatus();
      }
    } catch {
      setAuthError('Sin conexión con el servidor de administración.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/admin/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      if (!isJsonResponse(res)) {
        setAuthError('No hay servidor Node activo en este alojamiento estático.');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Contraseña incorrecta.');
      } else {
        onTokenChange(data.token);
        setPasswordInput('');
      }
    } catch {
      setAuthError('Sin conexión con el servidor de administración.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch(apiUrl('/api/admin/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    onTokenChange(null);
    onSecretPerksChange(DEFAULT_ADMIN_PERKS);
    setOverview(null);
    setTab('overview');
  };

  const updateSecretPerks = async (patch: Partial<AdminSecretPerks>) => {
    if (!token) return;
    const optimistic: AdminSecretPerks = { ...secretPerks, ...patch };
    onSecretPerksChange(optimistic);
    const res = await fetch(apiUrl('/api/admin/secret-perks'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    if (res.ok && isJsonResponse(res)) {
      const data = (await res.json()) as { secretPerks: AdminSecretPerks };
      if (data.secretPerks) onSecretPerksChange(data.secretPerks);
      setStatusNote('Preferencias privadas guardadas y cifradas.');
      setTimeout(() => setStatusNote(null), 2000);
    }
  };

  const updateConfig = async (patch: Partial<AdminOverview['config']>) => {
    if (!token) return;
    const res = await fetch(apiUrl('/api/admin/config'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setStatusNote('Configuración guardada y cifrada en el servidor.');
      fetchOverview(token);
      setTimeout(() => setStatusNote(null), 2600);
    }
  };

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !broadcastText.trim()) return;
    const res = await fetch(apiUrl('/api/admin/broadcast'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message: broadcastText.trim() }),
    });
    if (res.ok) {
      setBroadcastText('');
      setStatusNote('Anuncio enviado a todos los clientes conectados.');
      fetchOverview(token);
      setTimeout(() => setStatusNote(null), 2600);
    }
  };

  const closeRoom = async (roomId: string) => {
    if (!token) return;
    await fetch(apiUrl(`/api/admin/rooms/${encodeURIComponent(roomId)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    fetchOverview(token);
  };

  const runEncryptionCheck = async () => {
    if (!token) return;
    const res = await fetch(apiUrl('/api/admin/devtools/encryption-check'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ sample: `Verificación ${new Date().toISOString()}` }),
    });
    if (res.ok && isJsonResponse(res)) {
      setEncCheckResult(await res.json());
      fetchOverview(token);
    }
  };

  const clearEmptyRooms = async () => {
    if (!token) return;
    const res = await fetch(apiUrl('/api/admin/devtools/clear-empty-rooms'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok && isJsonResponse(res)) {
      const data = await res.json();
      setStatusNote(`${data.removed} salas vacías eliminadas.`);
      fetchOverview(token);
      setTimeout(() => setStatusNote(null), 2400);
    }
  };

  // Unauthenticated view: First-run claim OR password login
  if (!token) {
    const isClaim = authStatus?.needsFirstRunClaim === true;
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-lg bg-emerald-700/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              {isClaim ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <h2 className="text-xl font-semibold tracking-tight pt-1">
              {isClaim ? 'Configurar acceso de administrador' : 'Panel de administración y DevTools'}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {isClaim
                ? 'La variable ADMIN_PASSWORD aún no está definida en el entorno. Establece una contraseña inicial segura: se cifrará con AES-256-GCM y scrypt en el servidor.'
                : 'Área protegida por contraseña verificada en el servidor con comparación en tiempo constante y cifrado AES-256-GCM.'}
            </p>
          </div>

          <form onSubmit={isClaim ? handleClaim : handleLogin} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-neutral-600 dark:text-neutral-400">
              {isClaim ? 'Nueva contraseña (mín. 8 caracteres)' : 'Contraseña de administrador'}
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                required
                autoComplete={isClaim ? 'new-password' : 'current-password'}
                className="w-full px-3 py-2.5 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </label>

            {isClaim && (
              <label className="block space-y-1 text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Confirmar contraseña
                <input
                  type="password"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="w-full px-3 py-2.5 text-sm text-neutral-900 dark:text-white rounded-lg border border-black/15 dark:border-white/15 bg-transparent focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                />
              </label>
            )}

            {authError && (
              <p className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-lg">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >
              {loading
                ? 'Verificando…'
                : isClaim
                  ? 'Guardar contraseña cifrada y entrar'
                  : 'Desbloquear panel'}
            </button>
          </form>

          <div className="pt-3 border-t border-black/8 dark:border-white/8 text-[11px] text-neutral-500 space-y-1">
            <div className="flex justify-between">
              <span>ADMIN_PASSWORD en entorno</span>
              <span className="font-mono">{authStatus?.envConfigured ? 'Definida' : 'No definida'}</span>
            </div>
            <div className="flex justify-between">
              <span>ENCRYPTION_KEY en entorno</span>
              <span className="font-mono">
                {authStatus?.encryptionEnvConfigured ? 'Definida' : 'Clave efímera en memoria'}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Administración y DevTools</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Sesión autenticada en memoria · Cifrado AES-256-GCM activo
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchOverview(token)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
          <button
            onClick={handleLogout}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-medium flex items-center gap-1.5 hover:bg-red-500/10"
          >
            <LogOut className="w-3.5 h-3.5" /> Bloquear
          </button>
        </div>
      </div>

      {statusNote && (
        <div className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-600/12 border border-emerald-600/25 px-3.5 py-2 rounded-lg">
          {statusNote}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-black/5 dark:bg-white/5 rounded-lg overflow-x-auto">
        {(
          [
            { id: 'overview', label: 'Resumen', Icon: Activity },
            { id: 'rooms', label: 'Salas y control', Icon: Radio },
            { id: 'devtools', label: 'DevTools', Icon: Terminal },
            { id: 'audit', label: 'Auditoría', Icon: ShieldCheck },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
        <button
          onClick={() => setTab('private')}
          className={`ml-auto min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            tab === 'private'
              ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-white shadow-sm'
              : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
          }`}
          title="Comodines privados"
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Privado</span>
        </button>
      </div>

      {/* Overview */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Conexiones activas', value: overview.server.connectedSockets },
              { label: 'Salas en curso', value: overview.server.activeRooms },
              { label: 'Partidas creadas', value: overview.server.totalGamesCreated },
              { label: 'Jugadas validadas', value: overview.server.totalMovesProcessed },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-4"
              >
                <div className="text-xs text-neutral-500 dark:text-neutral-400">{kpi.label}</div>
                <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-2.5 text-xs">
              <h3 className="text-sm font-semibold mb-2">Estado del servidor</h3>
              <div className="flex justify-between py-1 border-b border-black/6 dark:border-white/6">
                <span className="text-neutral-500">Tiempo activo</span>
                <span className="font-mono tabular-nums">{overview.server.uptimeSec}s</span>
              </div>
              <div className="flex justify-between py-1 border-b border-black/6 dark:border-white/6">
                <span className="text-neutral-500">Memoria RSS / Heap</span>
                <span className="font-mono tabular-nums">
                  {overview.server.memoryRssMb} / {overview.server.memoryHeapMb} MB
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-black/6 dark:border-white/6">
                <span className="text-neutral-500">Pico de conexiones</span>
                <span className="font-mono tabular-nums">{overview.server.peakConnections}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-neutral-500">Entorno Node.js</span>
                <span className="font-mono">{overview.server.nodeVersion}</span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-2.5 text-xs">
              <h3 className="text-sm font-semibold mb-2">Cifrado y seguridad</h3>
              <div className="flex justify-between py-1 border-b border-black/6 dark:border-white/6">
                <span className="text-neutral-500">Cifrado en reposo</span>
                <span className="font-mono">{overview.security.cipher}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-black/6 dark:border-white/6">
                <span className="text-neutral-500">Derivación de clave</span>
                <span className="font-mono">{overview.security.kdf}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-black/6 dark:border-white/6">
                <span className="text-neutral-500">ADMIN_PASSWORD (.env)</span>
                <span className="font-mono">
                  {overview.security.envPasswordSet ? 'Configurada' : 'Reclamo inicial'}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-neutral-500">Sesiones admin activas</span>
                <span className="font-mono tabular-nums">{overview.security.activeAdminSessions}</span>
              </div>
            </div>
          </div>

          {/* Section 2: Absurd & Hilarious Powers ("Gilipolleces de Admin") */}
          <div className="bg-white dark:bg-[#1a1d21] border border-amber-500/25 dark:border-amber-400/25 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2 text-amber-700 dark:text-amber-300">
                  <span>💥</span>
                  <span>Poderes Absurdos & Destrucción ("Gilipolleces de Admin")</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Trucos descarados y divertidos para reventar partidas contra el bot o amigos con humor.
                </p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold border border-amber-500/30">
                100% Troll
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {/* Nuclear Pawn */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-orange-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-orange-700 dark:text-orange-400">
                    <span>💣</span>
                    <span>Peón Nuclear (C4 Táctico)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Al capturar con peón desata una onda expansiva 3x3 que vaporiza todas las piezas enemigas adyacentes con temblor de pantalla y explosión 808.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.nuclearPawn}
                  onChange={(e) => updateSecretPerks({ nuclearPawn: e.target.checked })}
                  className="accent-orange-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Laser Sniper */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-red-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-red-700 dark:text-red-400">
                    <span>🎯</span>
                    <span>Francotirador Láser Orbital</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Habilita la mira telescópica (o pulsa Shift/Alt+Clic) sobre cualquier pieza rival para aniquilarla en el acto con un rayo caído del cielo.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.laserSniper}
                  onChange={(e) => updateSecretPerks({ laserSniper: e.target.checked })}
                  className="accent-red-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Click Promote / Divine Alchemy */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-yellow-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-yellow-800 dark:text-yellow-400">
                    <span>👑</span>
                    <span>Alquimia Divina (Clic Derecho = Dama)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Haz clic derecho sobre cualquier pieza propia para transformarla al instante en Dama (o ciclar a Canciller y Arzobispo).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.clickPromote}
                  onChange={(e) => updateSecretPerks({ clickPromote: e.target.checked })}
                  className="accent-yellow-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Quantum King */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-purple-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-purple-700 dark:text-purple-400">
                    <span>🌀</span>
                    <span>Rey Cuántico (Teletransporte)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Tu rey rompe la física: puede teletransportarse a cualquier casilla vacía del tablero sin importar la distancia ni los jaques.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.quantumKing}
                  onChange={(e) => updateSecretPerks({ quantumKing: e.target.checked })}
                  className="accent-purple-600 w-4 h-4 shrink-0"
                />
              </label>
            </div>
          </div>

          {/* Section 3: Psychological Warfare & Cosmic Chaos */}
          <div className="bg-white dark:bg-[#1a1d21] border border-purple-500/25 dark:border-purple-400/25 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2 text-purple-700 dark:text-purple-300">
                  <span>🎭</span>
                  <span>Guerra Psicológica & Caos Cósmico</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Efectos absurdos de audio, sobornos, parálisis temporal y bocadillos de pánico del oponente.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {/* Za Warudo */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-amber-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <span>⏳</span>
                    <span>Za Warudo (Parálisis Temporal)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Habilita el botón de congelar el tiempo del reloj y aturdir al rival (+45 segundos de reloj para ti).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.zaWarudo}
                  onChange={(e) => updateSecretPerks({ zaWarudo: e.target.checked })}
                  className="accent-amber-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Bribe Referee */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-emerald-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <span>⚖️</span>
                    <span>Soborno a la FIDE (Victoria Legal)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Botón de victoria instantánea por descalificación reglamentaria del rival con acta oficial cómica.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.bribeReferee}
                  onChange={(e) => updateSecretPerks({ bribeReferee: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Meme Sound Effects */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-pink-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-pink-700 dark:text-pink-400">
                    <span>📯</span>
                    <span>Efectos de Sonido Meme MLG</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Reemplaza sonidos con bocinas de aire MLG (Airhorn), "¡BONK!" en capturas, sub-bass 808 en piezas mayores y fanfarrias.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.memeSounds}
                  onChange={(e) => updateSecretPerks({ memeSounds: e.target.checked })}
                  className="accent-pink-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Rival Panic Bubbles */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-blue-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                    <span>💭</span>
                    <span>Bocadillos de Pánico del Rival</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Muestra pensamientos histéricos y quejas hilarantes que flotan en tiempo real sobre el rey del oponente.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.rivalPanic}
                  onChange={(e) => updateSecretPerks({ rivalPanic: e.target.checked })}
                  className="accent-blue-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Reinforcements */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-teal-500/40 cursor-pointer transition-colors md:col-span-2">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-teal-700 dark:text-teal-400">
                    <span>🪂</span>
                    <span>Despliegue Aéreo de Refuerzos</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Habilita el botón de soltar un caballo, dama, torre, canciller o arzobispo paracaidista en cualquier casilla libre de tu retaguardia.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.summonReinforcements}
                  onChange={(e) => updateSecretPerks({ summonReinforcements: e.target.checked })}
                  className="accent-teal-600 w-4 h-4 shrink-0"
                />
              </label>
            </div>

            {/* Audio Meme Sound Tester */}
            <div className="pt-3 border-t border-black/8 dark:border-white/8 space-y-2">
              <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
                <span>🔊</span>
                <span>Probar efectos de sonido sintetizados:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'airhorn', label: '📯 Bocina MLG' },
                  { id: 'bonk', label: '🔨 ¡BONK!' },
                  { id: 'boom', label: '💥 808 Boom' },
                  { id: 'laser', label: '⚡ Láser Zap' },
                  { id: 'teleport', label: '🌀 Teletransporte' },
                  { id: 'magic', label: '✨ Alquimia' },
                  { id: 'victory', label: '🎺 Fanfarria' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => soundEngine.playMeme(s.id as any, 0.85)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-black/10 dark:border-white/10 transition-colors shadow-sm active:scale-95"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rooms & System Control */}
      {tab === 'rooms' && overview && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold">Reglas globales en tiempo real</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center justify-between p-3 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <span>Modo mantenimiento</span>
                <input
                  type="checkbox"
                  checked={overview.config.maintenanceMode}
                  onChange={(e) => updateConfig({ maintenanceMode: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <span>Permitir salas públicas</span>
                <input
                  type="checkbox"
                  checked={overview.config.allowPublicRooms}
                  onChange={(e) => updateConfig({ allowPublicRooms: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <span>Permitir chat en salas</span>
                <input
                  type="checkbox"
                  checked={overview.config.allowChat}
                  onChange={(e) => updateConfig({ allowChat: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2">
                <span>Dimensión máxima del tablero:</span>
                <input
                  type="number"
                  min={4}
                  max={12}
                  value={overview.config.maxBoardDimension}
                  onChange={(e) => updateConfig({ maxBoardDimension: Number(e.target.value) })}
                  className="w-16 px-2 py-1 rounded border border-black/15 dark:border-white/15 bg-transparent font-mono"
                />
              </label>
            </div>

            <form onSubmit={sendBroadcast} className="flex gap-2">
              <input
                type="text"
                value={broadcastText}
                onChange={(e) => setBroadcastText(e.target.value)}
                placeholder="Enviar anuncio global en tiempo real a todos los usuarios…"
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap"
              >
                Emitir anuncio
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Salas multijugador activas</h3>
              <button
                onClick={clearEmptyRooms}
                className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Limpiar vacías
              </button>
            </div>
            {overview.rooms.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4">No hay salas activas actualmente.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-neutral-500 border-b border-black/10 dark:border-white/10">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Código</th>
                      <th className="py-2 pr-3 font-medium">Tablero</th>
                      <th className="py-2 pr-3 font-medium">Jugadores</th>
                      <th className="py-2 pr-3 font-medium">Jugadas</th>
                      <th className="py-2 pr-3 font-medium">Estado</th>
                      <th className="py-2 font-medium text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/6 dark:divide-white/6">
                    {overview.rooms.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 font-mono font-semibold">{r.id}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">
                          {r.cols}×{r.rows}
                        </td>
                        <td className="py-2 pr-3">
                          {r.whiteName || 'Libre'} vs {r.blackName || 'Libre'}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{r.movesCount}</td>
                        <td className="py-2 pr-3">{r.status}</td>
                        <td className="py-2 text-right">
                          <button
                            onClick={() => closeRoom(r.id)}
                            className="text-red-600 dark:text-red-400 hover:underline"
                          >
                            Cerrar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DevTools */}
      {tab === 'devtools' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* FEN Injector */}
          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold">Inspector e inyector de posición (FEN)</h3>
            <textarea
              value={fenDraft}
              onChange={(e) => setFenDraft(e.target.value)}
              rows={3}
              className="w-full p-2.5 text-xs font-mono rounded-lg border border-black/15 dark:border-white/15 bg-transparent"
            />
            <div className="flex gap-2">
              <button
                onClick={() => onInjectFen(fenDraft)}
                className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
              >
                Inyectar en tablero activo
              </button>
              <button
                onClick={() => setFenDraft(currentFen)}
                className="px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 text-xs font-medium"
              >
                Leer posición actual
              </button>
            </div>
          </div>

          {/* Encryption Round-trip Verifier */}
          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold">Prueba de cifrado AES-256-GCM</h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Cifra y descifra una carga de prueba en el servidor verificando IV, etiqueta de autenticación e integridad.
            </p>
            <button
              onClick={runEncryptionCheck}
              className="px-3.5 py-2 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium"
            >
              Ejecutar verificación
            </button>
            {encCheckResult && (
              <div className="p-3 rounded-lg bg-black/4 dark:bg-white/4 font-mono text-[11px] space-y-1">
                <div>Estado: {encCheckResult.ok ? 'CORRECTO' : 'FALLO'}</div>
                <div>Algoritmo: {encCheckResult.algorithm}</div>
                <div>
                  IV: {encCheckResult.ivLengthBytes} bytes · Tag: {encCheckResult.tagLengthBytes} bytes
                </div>
                <div className="truncate">Cifrado: {encCheckResult.ciphertextPreview}</div>
              </div>
            )}
          </div>

          {/* Audio & Animation Diagnostics */}
          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold">Depurador de audio y animaciones</h3>
            <div className="flex flex-wrap gap-1.5">
              {(['move', 'capture', 'castle', 'check', 'promote', 'gameStart', 'gameEnd', 'illegal'] as const).map(
                (ev) => (
                  <button
                    key={ev}
                    onClick={() => soundEngine.play(ev, settings.soundPack, settings.soundVolume)}
                    className="px-2.5 py-1.5 rounded border border-black/15 dark:border-white/15 text-xs font-mono hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    {ev}
                  </button>
                ),
              )}
            </div>
            <label className="flex items-center gap-3 text-xs pt-2">
              <span className="text-neutral-500">Animación:</span>
              <input
                type="range"
                min={0}
                max={600}
                step={20}
                value={settings.animationMs}
                onChange={(e) => onSettingsChange({ animationMs: Number(e.target.value) })}
                className="flex-1 accent-emerald-600"
              />
              <span className="font-mono tabular-nums">{settings.animationMs}ms</span>
            </label>
          </div>

          {/* WebSocket Packet Inspector */}
          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Monitor de paquetes WebSocket</h3>
              <button
                onClick={onClearPackets}
                className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              >
                Limpiar
              </button>
            </div>
            <div className="h-44 overflow-y-auto rounded-lg bg-black/4 dark:bg-black/30 p-2.5 font-mono text-[11px] space-y-1">
              {wsPackets.length === 0 ? (
                <div className="text-neutral-500">Sin tráfico registrado todavía.</div>
              ) : (
                wsPackets.slice(0, 40).map((p) => (
                  <div key={p.id} className="truncate">
                    <span className={p.dir === 'in' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                      {p.dir === 'in' ? '←' : '→'} {p.type}
                    </span>{' '}
                    <span className="text-neutral-500">{p.preview}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audit Logs */}
      {tab === 'audit' && overview && (
        <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">Registro de auditoría del servidor</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-neutral-500 border-b border-black/10 dark:border-white/10">
                <tr>
                  <th className="py-2 pr-3 font-medium">Hora</th>
                  <th className="py-2 pr-3 font-medium">Evento</th>
                  <th className="py-2 pr-3 font-medium">Detalle</th>
                  <th className="py-2 font-medium">Origen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6">
                {overview.auditLogs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap text-neutral-500">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">{entry.action}</td>
                    <td className="py-2 pr-3">{entry.detail}</td>
                    <td className="py-2 font-mono text-neutral-500">{entry.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Secret Private Perks Tab (Only rendered after password auth) */}
      {tab === 'private' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#1a1d21] border border-black/10 dark:border-white/10 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Comodines privados y guía discreto</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Solo activos mientras tu sesión de administrador esté abierta y guardados cifrados con AES-256-GCM.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <div>
                  <div className="font-medium">Bot guía secreto</div>
                  <div className="text-[11px] text-neutral-500">
                    Marca discretamente la mejor casilla de origen y destino en tu turno.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.secretGuideEnabled}
                  onChange={(e) => updateSecretPerks({ secretGuideEnabled: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <div>
                  <div className="font-medium">Desbloquear análisis en vivo</div>
                  <div className="text-[11px] text-neutral-500">
                    Permite ver motor, libro y barra de ventaja antes del final de la partida.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.unlockLiveAnalysis}
                  onChange={(e) => updateSecretPerks({ unlockLiveAnalysis: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <div>
                  <div className="font-medium">Comodín de deshacer</div>
                  <div className="text-[11px] text-neutral-500">
                    Habilita retroceder jugadas incluso en mitad de una partida contra el bot.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.extraUndoEnabled}
                  onChange={(e) => updateSecretPerks({ extraUndoEnabled: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <div>
                  <div className="font-medium">Mini evaluación oculta</div>
                  <div className="text-[11px] text-neutral-500">
                    Muestra un número tenue casi invisible en el borde inferior del tablero.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.subtleEvalCorner}
                  onChange={(e) => updateSecretPerks({ subtleEvalCorner: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer md:col-span-2">
                <div>
                  <div className="font-medium">Movimientos libres / ilegales</div>
                  <div className="text-[11px] text-neutral-500">
                    Permite saltar las reglas en local y contra el bot: mover cualquier pieza a cualquier casilla, ignorar jaques o mover piezas rivales (arrastrar para capturar incluso propias).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.allowIllegalMoves}
                  onChange={(e) => updateSecretPerks({ allowIllegalMoves: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-black/8 dark:border-white/8 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="font-medium">Estilo de señal discreta</div>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'dot', label: 'Punto' },
                      { id: 'corner', label: 'Esquina' },
                      { id: 'tint', label: 'Tinte' },
                    ] as { id: SecretHintStyle; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateSecretPerks({ hintStyle: opt.id })}
                      className={`flex-1 py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                        secretPerks.hintStyle === opt.id
                          ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300'
                          : 'border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-medium">Discreción / visibilidad</div>
                <div className="flex gap-1.5">
                  {([1, 2, 3] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => updateSecretPerks({ hintIntensity: lvl })}
                      className={`flex-1 py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                        secretPerks.hintIntensity === lvl
                          ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300'
                          : 'border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {lvl === 1 ? 'Mínima' : lvl === 2 ? 'Suave' : 'Media'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-medium">Fuerza del bot guía</div>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'fast', label: 'Rápido' },
                      { id: 'std', label: 'Estándar' },
                      { id: 'strong', label: 'Fuerte' },
                    ] as { id: SecretHintDepth; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateSecretPerks({ hintDepth: opt.id })}
                      className={`flex-1 py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                        secretPerks.hintDepth === opt.id
                          ? 'border-emerald-600 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300'
                          : 'border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Subtle Visual Preview */}
            <div className="pt-3 border-t border-black/8 dark:border-white/8 flex items-center gap-4">
              <div className="text-xs text-neutral-500">Vista previa (destino):</div>
              <div className="flex rounded overflow-hidden border border-black/15 dark:border-white/15">
                {[true, false].map((isLight) => {
                  const op = secretPerks.hintIntensity === 1 ? 0.22 : secretPerks.hintIntensity === 2 ? 0.4 : 0.62;
                  const tone = isLight ? '#1f2937' : '#f8fafc';
                  return (
                    <div
                      key={String(isLight)}
                      className="relative w-10 h-10"
                      style={{ backgroundColor: isLight ? '#EEEED2' : '#769656' }}
                    >
                      {secretPerks.hintStyle === 'tint' && (
                        <div
                          className="absolute inset-0"
                          style={{ backgroundColor: '#10b981', opacity: op * 0.42 }}
                        />
                      )}
                      {secretPerks.hintStyle === 'corner' && (
                        <div
                          className="absolute top-0 right-0"
                          style={{
                            width: 0,
                            height: 0,
                            borderTop: `${secretPerks.hintIntensity === 1 ? 6 : secretPerks.hintIntensity === 2 ? 8 : 10}px solid ${tone}`,
                            borderLeft: `${secretPerks.hintIntensity === 1 ? 6 : secretPerks.hintIntensity === 2 ? 8 : 10}px solid transparent`,
                            opacity: op,
                          }}
                        />
                      )}
                      {secretPerks.hintStyle === 'dot' && (
                        <div
                          className="absolute bottom-1 left-1 rounded-full"
                          style={{
                            width: secretPerks.hintIntensity === 1 ? 4 : secretPerks.hintIntensity === 2 ? 5 : 6,
                            height: secretPerks.hintIntensity === 1 ? 4 : secretPerks.hintIntensity === 2 ? 5 : 6,
                            backgroundColor: tone,
                            opacity: op,
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 2: Absurd & Hilarious Powers ("Gilipolleces de Admin") */}
          <div className="bg-white dark:bg-[#1a1d21] border border-amber-500/25 dark:border-amber-400/25 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2 text-amber-700 dark:text-amber-300">
                  <span>💥</span>
                  <span>Poderes Absurdos & Destrucción ("Gilipolleces de Admin")</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Trucos descarados y divertidos para reventar partidas contra el bot o amigos con humor.
                </p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold border border-amber-500/30">
                100% Troll
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {/* Nuclear Pawn */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-orange-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-orange-700 dark:text-orange-400">
                    <span>💣</span>
                    <span>Peón Nuclear (C4 Táctico)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Al capturar con peón desata una onda expansiva 3x3 que vaporiza todas las piezas enemigas adyacentes con temblor de pantalla y explosión 808.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.nuclearPawn}
                  onChange={(e) => updateSecretPerks({ nuclearPawn: e.target.checked })}
                  className="accent-orange-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Laser Sniper */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-red-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-red-700 dark:text-red-400">
                    <span>🎯</span>
                    <span>Francotirador Láser Orbital</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Habilita la mira telescópica (o pulsa Shift/Alt+Clic) sobre cualquier pieza rival para aniquilarla en el acto con un rayo caído del cielo.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.laserSniper}
                  onChange={(e) => updateSecretPerks({ laserSniper: e.target.checked })}
                  className="accent-red-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Click Promote / Divine Alchemy */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-yellow-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-yellow-800 dark:text-yellow-400">
                    <span>👑</span>
                    <span>Alquimia Divina (Clic Derecho = Dama)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Haz clic derecho sobre cualquier pieza propia para transformarla al instante en Dama (o ciclar a Canciller y Arzobispo).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.clickPromote}
                  onChange={(e) => updateSecretPerks({ clickPromote: e.target.checked })}
                  className="accent-yellow-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Quantum King */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-purple-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-purple-700 dark:text-purple-400">
                    <span>🌀</span>
                    <span>Rey Cuántico (Teletransporte)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Tu rey rompe la física: puede teletransportarse a cualquier casilla vacía del tablero sin importar la distancia ni los jaques.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.quantumKing}
                  onChange={(e) => updateSecretPerks({ quantumKing: e.target.checked })}
                  className="accent-purple-600 w-4 h-4 shrink-0"
                />
              </label>
            </div>
          </div>

          {/* Section 3: Psychological Warfare & Cosmic Chaos */}
          <div className="bg-white dark:bg-[#1a1d21] border border-purple-500/25 dark:border-purple-400/25 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2 text-purple-700 dark:text-purple-300">
                  <span>🎭</span>
                  <span>Guerra Psicológica & Caos Cósmico</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Efectos absurdos de audio, sobornos, parálisis temporal y bocadillos de pánico del oponente.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {/* Za Warudo */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-amber-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <span>⏳</span>
                    <span>Za Warudo (Parálisis Temporal)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Habilita el botón de congelar el tiempo del reloj y aturdir al rival (+45 segundos de reloj para ti).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.zaWarudo}
                  onChange={(e) => updateSecretPerks({ zaWarudo: e.target.checked })}
                  className="accent-amber-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Bribe Referee */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-emerald-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <span>⚖️</span>
                    <span>Soborno a la FIDE (Victoria Legal)</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Botón de victoria instantánea por descalificación reglamentaria del rival con acta oficial cómica.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.bribeReferee}
                  onChange={(e) => updateSecretPerks({ bribeReferee: e.target.checked })}
                  className="accent-emerald-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Meme Sound Effects */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-pink-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-pink-700 dark:text-pink-400">
                    <span>📯</span>
                    <span>Efectos de Sonido Meme MLG</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Reemplaza sonidos con bocinas de aire MLG (Airhorn), "¡BONK!" en capturas, sub-bass 808 en piezas mayores y fanfarrias.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.memeSounds}
                  onChange={(e) => updateSecretPerks({ memeSounds: e.target.checked })}
                  className="accent-pink-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Rival Panic Bubbles */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-blue-500/40 cursor-pointer transition-colors">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                    <span>💭</span>
                    <span>Bocadillos de Pánico del Rival</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Muestra pensamientos histéricos y quejas hilarantes que flotan en tiempo real sobre el rey del oponente.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.rivalPanic}
                  onChange={(e) => updateSecretPerks({ rivalPanic: e.target.checked })}
                  className="accent-blue-600 w-4 h-4 shrink-0"
                />
              </label>

              {/* Reinforcements */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-teal-500/40 cursor-pointer transition-colors md:col-span-2">
                <div>
                  <div className="font-semibold flex items-center gap-1.5 text-teal-700 dark:text-teal-400">
                    <span>🪂</span>
                    <span>Despliegue Aéreo de Refuerzos</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Habilita el botón de soltar un caballo, dama, torre, canciller o arzobispo paracaidista en cualquier casilla libre de tu retaguardia.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={secretPerks.summonReinforcements}
                  onChange={(e) => updateSecretPerks({ summonReinforcements: e.target.checked })}
                  className="accent-teal-600 w-4 h-4 shrink-0"
                />
              </label>
            </div>

            {/* Audio Meme Sound Tester */}
            <div className="pt-3 border-t border-black/8 dark:border-white/8 space-y-2">
              <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
                <span>🔊</span>
                <span>Probar efectos de sonido sintetizados:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'airhorn', label: '📯 Bocina MLG' },
                  { id: 'bonk', label: '🔨 ¡BONK!' },
                  { id: 'boom', label: '💥 808 Boom' },
                  { id: 'laser', label: '⚡ Láser Zap' },
                  { id: 'teleport', label: '🌀 Teletransporte' },
                  { id: 'magic', label: '✨ Alquimia' },
                  { id: 'victory', label: '🎺 Fanfarria' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => soundEngine.playMeme(s.id as any, 0.85)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-black/10 dark:border-white/10 transition-colors shadow-sm active:scale-95"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
