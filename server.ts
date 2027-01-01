import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createStandardState,
  makeMove,
  makeMoveForced,
  parseFen,
  stateToFen,
} from './src/chess/engine.ts';
import { AnalysisEngine } from './src/chess/analysis.ts';
import type { Color, GameState, PieceType } from './src/chess/types.ts';
import {
  COMMENTARY_MODEL,
  CommentaryError,
  analyzeAinfWithGemini,
  buildAinfCacheKey,
  buildCommentaryCacheKey,
  buildRatingCacheKey,
  generateBatchChessCommentary,
  generateChessCommentary,
  generateGameEloRating,
  type BatchMoveCommentaryInput,
  type ChessCommentaryRequest,
  type GameEloRatingRequest,
} from './server/geminiCommentary.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'admin-store.enc');

// Derive AES-256-GCM key from ENCRYPTION_KEY env var (or persisted local CSPRNG key in .data/.master.key)
const MASTER_KEY_PATH = path.resolve(DATA_DIR, '.master.key');
let cachedLocalSecret: string | null = null;

function getOrCreateLocalSecret(): string {
  if (cachedLocalSecret) return cachedLocalSecret;
  try {
    if (fs.existsSync(MASTER_KEY_PATH)) {
      const existing = fs.readFileSync(MASTER_KEY_PATH, 'utf8').trim();
      if (existing.length >= 32) {
        cachedLocalSecret = existing;
        return existing;
      }
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(MASTER_KEY_PATH, generated, { mode: 0o600 });
    cachedLocalSecret = generated;
    return generated;
  } catch {
    const ephemeral = crypto.randomBytes(32).toString('hex');
    cachedLocalSecret = ephemeral;
    return ephemeral;
  }
}

function getEncryptionKey(): Buffer {
  const secret = (process.env.ENCRYPTION_KEY || '').trim() || getOrCreateLocalSecret();
  return crypto.scryptSync(secret, 'ajedrez-infinito-kdf-salt-v1', 32);
}

interface EncryptedEnvelope {
  iv: string;
  tag: string;
  data: string;
  alg: 'aes-256-gcm';
}

function encryptJson(payload: unknown): EncryptedEnvelope {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted.toString('hex'),
    alg: 'aes-256-gcm',
  };
}

function decryptJson<T>(env: EncryptedEnvelope): T | null {
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(env.iv, 'hex');
    const tag = Buffer.from(env.tag, 'hex');
    const data = Buffer.from(env.data, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

interface PasswordHashRecord {
  salt: string;
  hash: string;
}

function hashPassword(password: string): PasswordHashRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordHash(password: string, rec: PasswordHashRecord): boolean {
  try {
    const derived = crypto.scryptSync(password, rec.salt, 64);
    const expected = Buffer.from(rec.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeEqualsString(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

interface AdminPersistedStore {
  claimedPassword?: PasswordHashRecord;
  claimedAt?: string;
  config: {
    maintenanceMode: boolean;
    allowPublicRooms: boolean;
    allowChat: boolean;
    maxBoardDimension: number;
    defaultAnimationMs: number;
    announcement: string;
  };
  secretPerks: {
    secretGuideEnabled: boolean;
    hintStyle: 'dot' | 'corner' | 'tint';
    hintIntensity: 1 | 2 | 3;
    hintDepth: 'fast' | 'std' | 'strong';
    unlockLiveAnalysis: boolean;
    extraUndoEnabled: boolean;
    subtleEvalCorner: boolean;
    allowIllegalMoves: boolean;
    nuclearPawn: boolean;
    laserSniper: boolean;
    clickPromote: boolean;
    quantumKing: boolean;
    zaWarudo: boolean;
    bribeReferee: boolean;
    memeSounds: boolean;
    rivalPanic: boolean;
    summonReinforcements: boolean;
    infiniteTurn: boolean;
    discoMode: boolean;
    pawnTurbo: boolean;
    confettiBlast: boolean;
  };
}

const DEFAULT_ADMIN_CONFIG: AdminPersistedStore['config'] = {
  maintenanceMode: false,
  allowPublicRooms: true,
  allowChat: true,
  maxBoardDimension: 12,
  defaultAnimationMs: 180,
  announcement: '',
};

const DEFAULT_SECRET_PERKS: AdminPersistedStore['secretPerks'] = {
  secretGuideEnabled: false,
  hintStyle: 'dot',
  hintIntensity: 1,
  hintDepth: 'std',
  unlockLiveAnalysis: false,
  extraUndoEnabled: false,
  subtleEvalCorner: false,
  allowIllegalMoves: false,
  nuclearPawn: false,
  laserSniper: false,
  clickPromote: false,
  quantumKing: false,
  zaWarudo: false,
  bribeReferee: false,
  memeSounds: false,
  rivalPanic: false,
  summonReinforcements: false,
  infiniteTurn: false,
  discoMode: false,
  pawnTurbo: false,
  confettiBlast: false,
};

let adminStore: AdminPersistedStore = {
  config: { ...DEFAULT_ADMIN_CONFIG },
  secretPerks: { ...DEFAULT_SECRET_PERKS },
};

function loadAdminStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const env = JSON.parse(raw) as EncryptedEnvelope;
    const parsed = decryptJson<AdminPersistedStore>(env);
    if (parsed && parsed.config) {
      adminStore = {
        ...parsed,
        config: { ...DEFAULT_ADMIN_CONFIG, ...parsed.config },
        secretPerks: { ...DEFAULT_SECRET_PERKS, ...(parsed.secretPerks || {}) },
      };
    }
  } catch {
    // If key rotated or file unreadable, keep clean defaults in memory
    adminStore = {
      config: { ...DEFAULT_ADMIN_CONFIG },
      secretPerks: { ...DEFAULT_SECRET_PERKS },
    };
  }
}

function saveAdminStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const envelope = encryptJson(adminStore);
    fs.writeFileSync(STORE_PATH, JSON.stringify(envelope, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('Error guardando almacén cifrado:', err);
  }
}

loadAdminStore();

// ==================== PERSISTENT ENCRYPTED KV STORE (.data/kv-store.enc) ====================
const KV_STORE_PATH = path.resolve(DATA_DIR, 'kv-store.enc');
interface KvEntry {
  value: unknown;
  expiresAt?: number;
}
let kvStore: Record<string, KvEntry> = {};

function loadKvStore() {
  try {
    if (!fs.existsSync(KV_STORE_PATH)) return;
    const raw = fs.readFileSync(KV_STORE_PATH, 'utf8');
    const env = JSON.parse(raw) as EncryptedEnvelope;
    const parsed = decryptJson<Record<string, KvEntry>>(env);
    if (parsed && typeof parsed === 'object') {
      const now = Date.now();
      const clean: Record<string, KvEntry> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (v && (!v.expiresAt || v.expiresAt > now)) {
          clean[k] = v;
        }
      }
      kvStore = clean;
    }
  } catch {
    kvStore = {};
  }
}

function saveKvStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const now = Date.now();
    for (const [k, v] of Object.entries(kvStore)) {
      if (!v || (v.expiresAt && v.expiresAt <= now)) {
        delete kvStore[k];
      }
    }
    const envelope = encryptJson(kvStore);
    fs.writeFileSync(KV_STORE_PATH, JSON.stringify(envelope, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('Error guardando KV cifrado:', err);
  }
}

function kvGet<T>(key: string): T | null {
  const entry = kvStore[key];
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    delete kvStore[key];
    return null;
  }
  return entry.value as T;
}

function kvPut(key: string, value: unknown, ttlSec?: number) {
  kvStore[key] = {
    value,
    expiresAt: ttlSec ? Date.now() + ttlSec * 1000 : undefined,
  };
  saveKvStore();
}

function kvDelete(key: string) {
  if (key in kvStore) {
    delete kvStore[key];
    saveKvStore();
  }
}

loadKvStore();

// Audit Log (bounded in memory)
interface AuditEntry {
  id: string;
  timestamp: number;
  action: string;
  detail: string;
  ip: string;
}
const auditLogs: AuditEntry[] = [];
function logAudit(action: string, detail: string, ip = 'server') {
  auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    action,
    detail,
    ip,
  });
  if (auditLogs.length > 200) auditLogs.length = 200;
}

// Session store (Bearer tokens stored hashed in memory)
interface SessionRecord {
  createdAt: number;
  expiresAt: number;
  ip: string;
}
const activeSessions = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(ip: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  activeSessions.set(hashToken(token), { createdAt: Date.now(), expiresAt, ip });
  return { token, expiresAt };
}

function verifyRawAdminToken(tokenRaw: unknown): boolean {
  if (typeof tokenRaw !== 'string') return false;
  const token = tokenRaw.trim();
  if (token.length < 32) return false;
  const key = hashToken(token);
  const sess = activeSessions.get(key);
  if (!sess) return false;
  if (Date.now() > sess.expiresAt) {
    activeSessions.delete(key);
    return false;
  }
  return true;
}

function verifyBearerToken(req: express.Request): boolean {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return false;
  return verifyRawAdminToken(auth.slice(7));
}

// Simple per-IP rate limiting for auth endpoints
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, max = 8, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count++;
  return true;
}

function getEnvAdminPassword(): string {
  const raw = (
    process.env.ADMIN_PASSWORD ||
    process.env.CHESS_ADMIN_PASSWORD ||
    process.env.ADMIN_SECRET ||
    ''
  ).trim();
  if (
    raw.length >= 2 &&
    ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function isEnvPasswordConfigured(): boolean {
  return Boolean(getEnvAdminPassword());
}

function getAuthState() {
  const envConfigured = isEnvPasswordConfigured();
  const claimed = Boolean(adminStore.claimedPassword);
  return {
    envConfigured,
    encryptionEnvConfigured: Boolean((process.env.ENCRYPTION_KEY || '').trim()),
    needsFirstRunClaim: !envConfigured && !claimed,
    claimed,
  };
}

// ==================== MULTIPLAYER ROOMS (SERVER-AUTHORITATIVE) ====================
interface RoomPlayer {
  clientId: string;
  playerToken: string;
  name: string;
  color: Color | 'spectator';
  connected: boolean;
  lastSeenAt: number;
}

interface ChatMessage {
  id: string;
  sender: string;
  color: Color | 'spectator' | 'system';
  text: string;
  timestamp: number;
}

interface MultiplayerRoom {
  id: string;
  name: string;
  isPublic: boolean;
  createdAt: number;
  updatedAt: number;
  initialFen: string;
  rows: number;
  cols: number;
  timeInitialSec: number;
  timeIncrementSec: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastTickAt: number | null;
  state: GameState;
  whitePlayer: RoomPlayer | null;
  blackPlayer: RoomPlayer | null;
  spectators: Map<string, RoomPlayer>;
  chat: ChatMessage[];
  drawOfferBy: Color | null;
  totalMoves: number;
}

const rooms = new Map<string, MultiplayerRoom>();
const clientSockets = new Map<
  WebSocket,
  { clientId: string; playerToken: string; roomId: string | null; name: string; isAlive: boolean }
>();
const httpActiveClients = new Map<string, number>(); // playerToken -> lastSeenAt

let serverStats = {
  startedAt: Date.now(),
  totalGamesCreated: 0,
  totalMovesProcessed: 0,
  peakConcurrentConnections: 0,
};

function getOnlineCount(): number {
  const now = Date.now();
  let httpCount = 0;
  for (const [tok, ts] of httpActiveClients.entries()) {
    if (now - ts <= 25_000) httpCount++;
    else httpActiveClients.delete(tok);
  }
  return Math.max(clientSockets.size, httpCount);
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizePlayerToken(input: unknown): string {
  if (typeof input === 'string') {
    const clean = input.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (clean.length >= 16 && clean.length <= 80) return clean;
  }
  return crypto.randomUUID();
}

function updateRoomClock(room: MultiplayerRoom) {
  if (room.timeInitialSec <= 0) return;
  if (room.state.status !== 'playing' && room.state.status !== 'check') {
    room.lastTickAt = null;
    return;
  }
  if (!room.whitePlayer || !room.blackPlayer) return;
  if (room.state.history.length === 0) {
    room.lastTickAt = null;
    return;
  }
  const now = Date.now();
  if (room.lastTickAt !== null) {
    const elapsed = now - room.lastTickAt;
    if (room.state.turn === 'w') {
      room.whiteTimeMs = Math.max(0, room.whiteTimeMs - elapsed);
      if (room.whiteTimeMs === 0) {
        room.state.status = 'timeout';
        room.state.winner = 'b';
        room.lastTickAt = null;
      }
    } else {
      room.blackTimeMs = Math.max(0, room.blackTimeMs - elapsed);
      if (room.blackTimeMs === 0) {
        room.state.status = 'timeout';
        room.state.winner = 'w';
        room.lastTickAt = null;
      }
    }
  }
  room.lastTickAt = room.state.status === 'playing' || room.state.status === 'check' ? now : null;
}

function serializeRoomPlayer(p: RoomPlayer | null) {
  if (!p) return null;
  return {
    clientId: p.clientId,
    name: p.name,
    color: p.color,
    connected: p.connected,
  };
}

function serializeRoom(room: MultiplayerRoom) {
  updateRoomClock(room);
  return {
    id: room.id,
    name: room.name,
    isPublic: room.isPublic,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    initialFen: room.initialFen,
    rows: room.rows,
    cols: room.cols,
    timeInitialSec: room.timeInitialSec,
    timeIncrementSec: room.timeIncrementSec,
    whiteTimeMs: room.whiteTimeMs,
    blackTimeMs: room.blackTimeMs,
    serverNow: Date.now(),
    state: room.state,
    fen: stateToFen(room.state),
    whitePlayer: serializeRoomPlayer(room.whitePlayer),
    blackPlayer: serializeRoomPlayer(room.blackPlayer),
    spectatorCount: room.spectators.size,
    chat: room.chat.slice(-60),
    drawOfferBy: room.drawOfferBy,
  };
}

function serializeRoomSummary(room: MultiplayerRoom) {
  updateRoomClock(room);
  return {
    id: room.id,
    name: room.name,
    isPublic: room.isPublic,
    rows: room.rows,
    cols: room.cols,
    timeInitialSec: room.timeInitialSec,
    timeIncrementSec: room.timeIncrementSec,
    whiteName: room.whitePlayer?.name ?? null,
    blackName: room.blackPlayer?.name ?? null,
    spectatorCount: room.spectators.size,
    status: room.state.status,
    movesCount: room.state.history.length,
    updatedAt: room.updatedAt,
  };
}

function safeSend(ws: WebSocket, raw: string) {
  try {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  } catch {
    // Ignore send errors on closing sockets
  }
}

function broadcastToRoom(roomId: string, payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const [ws, info] of clientSockets.entries()) {
    if (info.roomId === roomId) {
      safeSend(ws, raw);
    }
  }
}

function broadcastAll(payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const ws of clientSockets.keys()) {
    safeSend(ws, raw);
  }
}

function broadcastLobbyList() {
  const list = Array.from(rooms.values())
    .filter((r) => r.isPublic)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 30)
    .map(serializeRoomSummary);
  broadcastAll({ type: 'lobby:update', rooms: list, onlineCount: getOnlineCount() });
}

function getSeatRoleByToken(room: MultiplayerRoom, playerToken: string): Color | 'spectator' | null {
  if (room.whitePlayer?.playerToken === playerToken) return 'w';
  if (room.blackPlayer?.playerToken === playerToken) return 'b';
  if (room.spectators.has(playerToken)) return 'spectator';
  return null;
}

function getSeatPlayerName(room: MultiplayerRoom, playerToken: string, fallback = 'Jugador'): string {
  if (room.whitePlayer?.playerToken === playerToken) return room.whitePlayer.name;
  if (room.blackPlayer?.playerToken === playerToken) return room.blackPlayer.name;
  const spec = room.spectators.get(playerToken);
  return spec?.name || fallback;
}

// Express App
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

// Graceful JSON parse error handler
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Formato JSON inválido.' });
    return;
  }
  next(err);
});

// Security headers (no X-Frame-Options to preserve iframe embedding)
const ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-player-token');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

// Public health & app config endpoint (non-sensitive only)
app.get('/api/config', (_req, res) => {
  res.json({
    maintenanceMode: adminStore.config.maintenanceMode,
    allowPublicRooms: adminStore.config.allowPublicRooms,
    allowChat: adminStore.config.allowChat,
    maxBoardDimension: adminStore.config.maxBoardDimension,
    defaultAnimationMs: adminStore.config.defaultAnimationMs,
    announcement: adminStore.config.announcement,
    onlineCount: getOnlineCount(),
    activeRooms: rooms.size,
  });
});

// Server-side chess analysis API endpoint (supports custom board sizes & variants)
app.post('/api/analyze', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const fen = typeof body.fen === 'string' ? body.fen.trim() : '';
    const rows = Math.max(4, Math.min(16, Number(body.rows) || 8));
    const cols = Math.max(4, Math.min(16, Number(body.cols) || 8));
    const isLargeBoard = rows * cols > 64;
    const depth = Math.max(1, Math.min(isLargeBoard ? 4 : 6, Number(body.depth) || 2));
    const multiPv = Math.max(1, Math.min(5, Number(body.multiPv) || 3));
    const maxNodes = Math.max(1000, Math.min(35000, Number(body.maxNodes) || (isLargeBoard ? 6000 : 14000)));
    const maxMs = Math.max(20, Math.min(250, Number(body.maxMs) || (isLargeBoard ? 70 : 110)));
    const includeCommentary = Boolean(body.includeCommentary);

    if (!fen || fen.length > 1000) {
      res.status(400).json({ error: 'FEN inválido.' });
      return;
    }

    const state = parseFen(fen, rows, cols);
    const engine = new AnalysisEngine();
    engine.startSession();
    const snapshot = engine.analyzeDepth(state, depth, multiPv, maxNodes, maxMs);

    if (!includeCommentary) {
      res.json({ ok: true, source: 'api', snapshot });
      return;
    }

    const topLine = snapshot.lines[0];
    const commentaryReq: ChessCommentaryRequest = {
      fen,
      rows,
      cols,
      lastMoveSan: typeof body.lastMoveSan === 'string' ? body.lastMoveSan : undefined,
      openingName: typeof body.openingName === 'string' ? body.openingName : undefined,
      evalCp: snapshot.evalCp,
      mate: snapshot.mate,
      pvSan: topLine ? topLine.pvSan : undefined,
      mode: 'position',
    };
    try {
      const cacheKey = await buildCommentaryCacheKey(commentaryReq);
      if (!body.force) {
        const cached = kvGet<{ commentary: unknown; model?: string }>(cacheKey);
        if (cached?.commentary) {
          res.json({
            ok: true,
            source: 'api',
            snapshot,
            commentary: cached.commentary,
            commentaryModel: cached.model,
            commentaryCached: true,
            storage: 'kv',
          });
          return;
        }
      }
      const result = await generateChessCommentary(process.env.GEMINI_API_KEY, commentaryReq);
      kvPut(cacheKey, { commentary: result.commentary, model: result.model, savedAt: Date.now() }, 30 * 24 * 3600);
      res.json({
        ok: true,
        source: 'api',
        snapshot,
        commentary: result.commentary,
        commentaryModel: result.model,
        commentaryCached: false,
        storage: 'kv',
      });
    } catch (cErr) {
      res.json({
        ok: true,
        source: 'api',
        snapshot,
        commentaryError:
          cErr instanceof Error ? cErr.message : 'No se pudo generar el comentario.',
      });
    }
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo analizar la posición.',
    });
  }
});

// Server-side AI commentary endpoint for positions and reviewed moves (cached in KV)
app.post('/api/analyze/commentary', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as ChessCommentaryRequest) : { fen: '' };
    const fen = typeof body.fen === 'string' ? body.fen.trim() : '';
    if (!fen || fen.length > 1000) {
      res.status(400).json({ error: 'FEN inválido.' });
      return;
    }
    const reqData: ChessCommentaryRequest = { ...body, fen };
    const cacheKey = await buildCommentaryCacheKey(reqData);
    if (!body.force) {
      const cached = kvGet<{ commentary: unknown; model?: string; source?: string }>(cacheKey);
      if (cached?.commentary) {
        res.json({
          ok: true,
          commentary: cached.commentary,
          model: cached.model,
          source: cached.source || 'gemini-api',
          cached: true,
          storage: 'kv',
        });
        return;
      }
    }
    const result = await generateChessCommentary(process.env.GEMINI_API_KEY, reqData);
    kvPut(cacheKey, { ...result, savedAt: Date.now() }, 30 * 24 * 3600);
    res.json({ ok: true, ...result, cached: false, storage: 'kv' });
  } catch (err) {
    if (err instanceof CommentaryError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo generar el comentario.',
    });
  }
});

// Batch commentary endpoint: generates concise comments for all reviewed moves at once, caching each in KV
app.post('/api/analyze/commentary/batch', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawMoves = Array.isArray(body.moves) ? (body.moves as BatchMoveCommentaryInput[]) : [];
    const force = Boolean(body.force);
    if (rawMoves.length === 0) {
      res.status(400).json({ error: 'No hay jugadas para comentar.' });
      return;
    }

    const moves = rawMoves.slice(0, 120).filter((m) => m && typeof m.fen === 'string' && m.fen.trim().length > 0 && Number.isFinite(Number(m.ply)));
    if (moves.length === 0) {
      res.status(400).json({ error: 'Jugadas inválidas.' });
      return;
    }

    const keyByPly = new Map<number, string>();
    const items: Array<{ ply: number; commentary: unknown; cached: boolean }> = [];
    const missing: BatchMoveCommentaryInput[] = [];

    for (const m of moves) {
      const ply = Number(m.ply);
      const cacheKey = await buildCommentaryCacheKey({ ...m, fen: m.fen.trim(), mode: 'move' });
      keyByPly.set(ply, cacheKey);
      if (!force) {
        const cached = kvGet<{ commentary: unknown }>(cacheKey);
        if (cached?.commentary) {
          items.push({ ply, commentary: cached.commentary, cached: true });
          continue;
        }
      }
      missing.push({ ...m, ply, fen: m.fen.trim(), mode: 'move' });
    }

    let model = COMMENTARY_MODEL;
    if (missing.length > 0) {
      const generated = await generateBatchChessCommentary(process.env.GEMINI_API_KEY, missing);
      model = generated.model;
      for (const m of missing) {
        const c = generated.byPly[m.ply];
        if (!c) continue;
        const cacheKey = keyByPly.get(m.ply);
        if (cacheKey) {
          kvPut(cacheKey, { commentary: c, model, source: 'gemini-api', savedAt: Date.now() }, 30 * 24 * 3600);
        }
        items.push({ ply: m.ply, commentary: c, cached: false });
      }
    }

    res.json({ ok: true, model, storage: 'kv', generatedCount: missing.length, items });
  } catch (err) {
    if (err instanceof CommentaryError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudieron generar los comentarios.',
    });
  }
});

// Gemini-only Elo rating estimation endpoint (cached in KV)
app.post('/api/analyze/rating', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Partial<GameEloRatingRequest> & { force?: boolean };
    const ratingReq: GameEloRatingRequest = {
      whiteAccuracy: Number(body.whiteAccuracy) || 0,
      blackAccuracy: Number(body.blackAccuracy) || 0,
      whiteAcpl: Number(body.whiteAcpl) || 0,
      blackAcpl: Number(body.blackAcpl) || 0,
      whiteMaxLoss: Number(body.whiteMaxLoss) || 0,
      blackMaxLoss: Number(body.blackMaxLoss) || 0,
      totalMoves: Math.max(1, Number(body.totalMoves) || 1),
      openingName: typeof body.openingName === 'string' ? body.openingName : null,
      counts: body.counts && typeof body.counts === 'object' ? body.counts : undefined,
      movesSample: typeof body.movesSample === 'string' ? body.movesSample : undefined,
    };

    const cacheKey = await buildRatingCacheKey(ratingReq);
    if (!body.force) {
      const cached = kvGet<{ rating: unknown; model?: string }>(cacheKey);
      if (cached?.rating) {
        res.json({
          ok: true,
          rating: cached.rating,
          model: cached.model || COMMENTARY_MODEL,
          source: 'gemini-api',
          cached: true,
          storage: 'kv',
        });
        return;
      }
    }

    const result = await generateGameEloRating(process.env.GEMINI_API_KEY, ratingReq);
    kvPut(cacheKey, { rating: result.rating, model: result.model, savedAt: Date.now() }, 30 * 24 * 3600);
    res.json({
      ok: true,
      rating: result.rating,
      model: result.model,
      source: result.source,
      cached: false,
      storage: 'kv',
    });
  } catch (err) {
    if (err instanceof CommentaryError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo calcular el Elo con la API.',
    });
  }
});

// Full .ainf file analysis exclusively via Gemini API (cached in KV)
app.post('/api/analyze/ainf', async (req, res) => {
  try {
    const body = (req.body ?? {}) as { ainf?: unknown; force?: boolean };
    const ainfText = typeof body.ainf === 'string' ? body.ainf : '';
    if (!ainfText.trim()) {
      res.status(400).json({ error: 'Se requiere el contenido de texto .ainf.' });
      return;
    }

    const cacheKey = await buildAinfCacheKey(ainfText);
    if (!body.force) {
      const cached = kvGet<{ analysis: unknown; model?: string }>(cacheKey);
      if (cached?.analysis) {
        res.json({
          ok: true,
          analysis: cached.analysis,
          model: cached.model || COMMENTARY_MODEL,
          source: 'gemini-api',
          cached: true,
          storage: 'kv',
        });
        return;
      }
    }

    const result = await analyzeAinfWithGemini(process.env.GEMINI_API_KEY, ainfText);
    kvPut(cacheKey, { analysis: result.analysis, model: result.model, savedAt: Date.now() }, 30 * 24 * 3600);
    res.json({
      ok: true,
      analysis: result.analysis,
      model: result.model,
      source: result.source,
      cached: false,
      storage: 'kv',
    });
  } catch (err) {
    if (err instanceof CommentaryError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo analizar el archivo .ainf.',
    });
  }
});

function readHttpPlayerToken(req: express.Request): string {
  const headerTok = req.headers['x-player-token'];
  if (typeof headerTok === 'string' && headerTok.trim()) {
    return sanitizePlayerToken(headerTok);
  }
  if (req.body && typeof req.body.playerToken === 'string' && req.body.playerToken.trim()) {
    return sanitizePlayerToken(req.body.playerToken);
  }
  return crypto.randomUUID();
}

function createRoomAction(
  params: Record<string, unknown>,
  playerToken: string,
  clientId: string,
): { error?: string; status?: number; role?: Color; room?: ReturnType<typeof serializeRoom> } {
  if (adminStore.config.maintenanceMode) {
    return { error: 'El servidor está en mantenimiento.', status: 503 };
  }
  const playerName = sanitizeText(params.playerName, 24) || 'Jugador';
  const roomName = sanitizeText(params.roomName, 36) || `Partida de ${playerName}`;
  const isPublic = params.isPublic !== false && adminStore.config.allowPublicRooms;
  const rows = Math.max(4, Math.min(adminStore.config.maxBoardDimension, Number(params.rows) || 8));
  const cols = Math.max(4, Math.min(adminStore.config.maxBoardDimension, Number(params.cols) || 8));
  const timeInitialSec = Math.max(0, Math.min(7200, Number(params.timeInitialSec) || 0));
  const timeIncrementSec = Math.max(0, Math.min(180, Number(params.timeIncrementSec) || 0));
  const fenInput = typeof params.fen === 'string' && params.fen.trim().length > 0 ? params.fen.trim() : '';
  const preferColor: 'w' | 'b' | 'random' =
    params.preferColor === 'b' ? 'b' : params.preferColor === 'w' ? 'w' : 'random';

  let initialState: GameState;
  try {
    initialState = fenInput ? parseFen(fenInput, rows, cols) : createStandardState();
  } catch {
    initialState = createStandardState();
  }

  const id = generateRoomCode();
  const assignedColor: Color =
    preferColor === 'random' ? (crypto.randomInt(0, 2) === 0 ? 'w' : 'b') : preferColor;

  const player: RoomPlayer = {
    clientId,
    playerToken,
    name: playerName,
    color: assignedColor,
    connected: true,
    lastSeenAt: Date.now(),
  };

  const room: MultiplayerRoom = {
    id,
    name: roomName,
    isPublic,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    initialFen: stateToFen(initialState),
    rows: initialState.rows,
    cols: initialState.cols,
    timeInitialSec,
    timeIncrementSec,
    whiteTimeMs: timeInitialSec * 1000,
    blackTimeMs: timeInitialSec * 1000,
    lastTickAt: null,
    state: initialState,
    whitePlayer: assignedColor === 'w' ? player : null,
    blackPlayer: assignedColor === 'b' ? player : null,
    spectators: new Map(),
    chat: [
      {
        id: crypto.randomUUID(),
        sender: 'Sistema',
        color: 'system',
        text: `Sala ${id} creada (${initialState.cols}×${initialState.rows}). Comparte el código para invitar a tu oponente.`,
        timestamp: Date.now(),
      },
    ],
    drawOfferBy: null,
    totalMoves: 0,
  };

  rooms.set(id, room);
  serverStats.totalGamesCreated++;
  broadcastLobbyList();
  return { role: assignedColor, room: serializeRoom(room) };
}

function joinRoomAction(
  roomIdRaw: unknown,
  playerNameRaw: unknown,
  asSpectator: boolean,
  playerToken: string,
  clientId: string,
): { error?: string; status?: number; role?: Color | 'spectator'; room?: ReturnType<typeof serializeRoom> } {
  const roomId = sanitizeText(roomIdRaw, 16).toUpperCase();
  const room = rooms.get(roomId);
  if (!room) {
    return { error: `No se encontró la sala ${roomId}.`, status: 404 };
  }
  const playerName = sanitizeText(playerNameRaw, 24) || 'Invitado';
  const now = Date.now();

  // Reclaim existing seat if same playerToken
  const existingRole = getSeatRoleByToken(room, playerToken);
  let role: Color | 'spectator' = 'spectator';
  if (existingRole === 'w' && room.whitePlayer) {
    role = 'w';
    room.whitePlayer.clientId = clientId;
    room.whitePlayer.connected = true;
    room.whitePlayer.lastSeenAt = now;
    if (playerNameRaw) room.whitePlayer.name = playerName;
  } else if (existingRole === 'b' && room.blackPlayer) {
    role = 'b';
    room.blackPlayer.clientId = clientId;
    room.blackPlayer.connected = true;
    room.blackPlayer.lastSeenAt = now;
    if (playerNameRaw) room.blackPlayer.name = playerName;
  } else if (!asSpectator && !room.whitePlayer) {
    role = 'w';
    room.whitePlayer = { clientId, playerToken, name: playerName, color: 'w', connected: true, lastSeenAt: now };
    room.spectators.delete(playerToken);
  } else if (!asSpectator && !room.blackPlayer) {
    role = 'b';
    room.blackPlayer = { clientId, playerToken, name: playerName, color: 'b', connected: true, lastSeenAt: now };
    room.spectators.delete(playerToken);
  } else {
    room.spectators.set(playerToken, {
      clientId,
      playerToken,
      name: playerName,
      color: 'spectator',
      connected: true,
      lastSeenAt: now,
    });
  }

  room.updatedAt = now;
  if (!existingRole) {
    room.chat.push({
      id: crypto.randomUUID(),
      sender: 'Sistema',
      color: 'system',
      text:
        role === 'spectator'
          ? `${playerName} entró como espectador.`
          : `${playerName} se unió con ${role === 'w' ? 'blancas' : 'negras'}.`,
      timestamp: now,
    });
  }

  const serialized = serializeRoom(room);
  broadcastToRoom(roomId, { type: 'room:state', room: serialized });
  broadcastLobbyList();
  return { role, room: serialized };
}

function makeMoveAction(
  roomIdRaw: string,
  playerToken: string,
  from: unknown,
  to: unknown,
  promotion: unknown,
  allowFree = false,
  keepTurn = false,
): { error?: string; status?: number; move?: unknown; san?: string; room?: ReturnType<typeof serializeRoom> } {
  const room = rooms.get(roomIdRaw);
  if (!room) return { error: 'Sala no encontrada.', status: 404 };
  updateRoomClock(room);

  if (
    room.state.status !== 'playing' &&
    room.state.status !== 'check' &&
    !(allowFree && room.state.status === 'checkmate')
  ) {
    return { error: 'La partida ya ha terminado.', status: 400 };
  }

  const isWhite = room.whitePlayer?.playerToken === playerToken;
  const isBlack = room.blackPlayer?.playerToken === playerToken;
  if ((room.state.turn === 'w' && !isWhite) || (room.state.turn === 'b' && !isBlack)) {
    return { error: 'No es tu turno.', status: 403 };
  }

  const fromCoord = from as { r?: unknown; c?: unknown } | undefined;
  const toCoord = to as { r?: unknown; c?: unknown } | undefined;
  if (
    !fromCoord ||
    !toCoord ||
    typeof fromCoord.r !== 'number' ||
    typeof fromCoord.c !== 'number' ||
    typeof toCoord.r !== 'number' ||
    typeof toCoord.c !== 'number'
  ) {
    return { error: 'Coordenadas inválidas.', status: 400 };
  }

  const promoPiece = typeof promotion === 'string' ? (promotion as PieceType) : undefined;
  const result = allowFree
    ? makeMoveForced(
        room.state,
        { r: fromCoord.r, c: fromCoord.c },
        { r: toCoord.r, c: toCoord.c },
        promoPiece,
      )
    : makeMove(
        room.state,
        { r: fromCoord.r, c: fromCoord.c },
        { r: toCoord.r, c: toCoord.c },
        promoPiece,
      );
  if (!result) {
    return { error: 'Movimiento ilegal.', status: 400 };
  }

  const prevTurn = room.state.turn;
  if (room.timeInitialSec > 0 && room.timeIncrementSec > 0 && room.state.history.length > 0) {
    if (prevTurn === 'w') room.whiteTimeMs += room.timeIncrementSec * 1000;
    else room.blackTimeMs += room.timeIncrementSec * 1000;
  }
  const nextState = result.state;
  if (keepTurn && (nextState.status === 'playing' || nextState.status === 'check')) {
    nextState.turn = prevTurn;
  }
  room.state = nextState;
  room.drawOfferBy = null;
  room.updatedAt = Date.now();
  room.lastTickAt =
    room.timeInitialSec > 0 && (room.state.status === 'playing' || room.state.status === 'check')
      ? Date.now()
      : null;
  room.totalMoves++;
  serverStats.totalMovesProcessed++;

  const serialized = serializeRoom(room);
  broadcastToRoom(room.id, {
    type: 'room:move_applied',
    move: result.move,
    san: result.san,
    room: serialized,
  });
  broadcastLobbyList();
  return { move: result.move, san: result.san, room: serialized };
}

function sendChatAction(
  roomIdRaw: string,
  playerToken: string,
  textRaw: unknown,
  fallbackName = 'Jugador',
): { error?: string; status?: number; message?: ChatMessage; room?: ReturnType<typeof serializeRoom> } {
  if (!adminStore.config.allowChat) return { error: 'El chat está desactivado.', status: 403 };
  const room = rooms.get(roomIdRaw);
  if (!room) return { error: 'Sala no encontrada.', status: 404 };
  const text = sanitizeText(textRaw, 240);
  if (!text) return { error: 'Mensaje vacío.', status: 400 };

  const color: Color | 'spectator' =
    room.whitePlayer?.playerToken === playerToken
      ? 'w'
      : room.blackPlayer?.playerToken === playerToken
        ? 'b'
        : 'spectator';

  const sender = getSeatPlayerName(room, playerToken, fallbackName);
  const chatMsg: ChatMessage = {
    id: crypto.randomUUID(),
    sender,
    color,
    text,
    timestamp: Date.now(),
  };
  room.chat.push(chatMsg);
  if (room.chat.length > 100) room.chat.shift();
  room.updatedAt = Date.now();
  broadcastToRoom(room.id, { type: 'room:chat_msg', message: chatMsg });
  return { message: chatMsg, room: serializeRoom(room) };
}

function resignAction(
  roomIdRaw: string,
  playerToken: string,
): { error?: string; status?: number; room?: ReturnType<typeof serializeRoom> } {
  const room = rooms.get(roomIdRaw);
  if (!room) return { error: 'Sala no encontrada.', status: 404 };
  const isWhite = room.whitePlayer?.playerToken === playerToken;
  const isBlack = room.blackPlayer?.playerToken === playerToken;
  if (!isWhite && !isBlack) return { error: 'Solo los jugadores pueden rendirse.', status: 403 };

  room.state.status = 'resigned';
  room.state.winner = isWhite ? 'b' : 'w';
  room.lastTickAt = null;
  room.updatedAt = Date.now();
  const sender = getSeatPlayerName(room, playerToken);
  room.chat.push({
    id: crypto.randomUUID(),
    sender: 'Sistema',
    color: 'system',
    text: `${sender} se rindió.`,
    timestamp: Date.now(),
  });
  const serialized = serializeRoom(room);
  broadcastToRoom(room.id, { type: 'room:state', room: serialized });
  broadcastLobbyList();
  return { room: serialized };
}

function offerDrawAction(
  roomIdRaw: string,
  playerToken: string,
): { error?: string; status?: number; room?: ReturnType<typeof serializeRoom> } {
  const room = rooms.get(roomIdRaw);
  if (!room) return { error: 'Sala no encontrada.', status: 404 };
  const color: Color | null =
    room.whitePlayer?.playerToken === playerToken
      ? 'w'
      : room.blackPlayer?.playerToken === playerToken
        ? 'b'
        : null;
  if (!color) return { error: 'Solo los jugadores pueden ofrecer tablas.', status: 403 };
  room.drawOfferBy = color;
  room.updatedAt = Date.now();
  const serialized = serializeRoom(room);
  broadcastToRoom(room.id, { type: 'room:state', room: serialized });
  return { room: serialized };
}

function respondDrawAction(
  roomIdRaw: string,
  playerToken: string,
  accept: boolean,
): { error?: string; status?: number; room?: ReturnType<typeof serializeRoom> } {
  const room = rooms.get(roomIdRaw);
  if (!room || !room.drawOfferBy) return { error: 'No hay oferta de tablas activa.', status: 400 };
  const color: Color | null =
    room.whitePlayer?.playerToken === playerToken
      ? 'w'
      : room.blackPlayer?.playerToken === playerToken
        ? 'b'
        : null;
  if (!color || color === room.drawOfferBy) return { error: 'No puedes responder a esta oferta.', status: 403 };

  if (accept) {
    room.state.status = 'draw_agreed';
    room.state.winner = null;
    room.lastTickAt = null;
    room.chat.push({
      id: crypto.randomUUID(),
      sender: 'Sistema',
      color: 'system',
      text: 'Tablas acordadas por ambos jugadores.',
      timestamp: Date.now(),
    });
  }
  room.drawOfferBy = null;
  room.updatedAt = Date.now();
  const serialized = serializeRoom(room);
  broadcastToRoom(room.id, { type: 'room:state', room: serialized });
  broadcastLobbyList();
  return { room: serialized };
}

function rematchAction(
  roomIdRaw: string,
  playerToken: string,
): { error?: string; status?: number; room?: ReturnType<typeof serializeRoom> } {
  const room = rooms.get(roomIdRaw);
  if (!room) return { error: 'Sala no encontrada.', status: 404 };
  const isPlayer =
    room.whitePlayer?.playerToken === playerToken ||
    room.blackPlayer?.playerToken === playerToken;
  if (!isPlayer) return { error: 'Solo los jugadores pueden pedir revancha.', status: 403 };

  const oldW = room.whitePlayer;
  const oldB = room.blackPlayer;
  room.whitePlayer = oldB ? { ...oldB, color: 'w' } : null;
  room.blackPlayer = oldW ? { ...oldW, color: 'b' } : null;
  room.state = parseFen(room.initialFen, room.rows, room.cols);
  room.whiteTimeMs = room.timeInitialSec * 1000;
  room.blackTimeMs = room.timeInitialSec * 1000;
  room.lastTickAt = null;
  room.drawOfferBy = null;
  room.updatedAt = Date.now();
  room.chat.push({
    id: crypto.randomUUID(),
    sender: 'Sistema',
    color: 'system',
    text: 'Revancha iniciada. ¡Se han intercambiado los colores!',
    timestamp: Date.now(),
  });
  const serialized = serializeRoom(room);
  broadcastToRoom(room.id, { type: 'room:rematched', room: serialized });
  broadcastLobbyList();
  return { room: serialized };
}

function leaveRoomByToken(roomId: string, playerToken: string, explicitLeave: boolean) {
  const room = rooms.get(roomId);
  if (!room) return;
  const now = Date.now();

  if (!explicitLeave) {
    // Unexpected WebSocket disconnect: mark disconnected but keep seat/room alive for reconnect or HTTP fallback
    if (room.whitePlayer?.playerToken === playerToken) {
      room.whitePlayer.connected = false;
      room.whitePlayer.lastSeenAt = now;
    } else if (room.blackPlayer?.playerToken === playerToken) {
      room.blackPlayer.connected = false;
      room.blackPlayer.lastSeenAt = now;
    } else {
      room.spectators.delete(playerToken);
    }
    return;
  }

  if (room.whitePlayer?.playerToken === playerToken) room.whitePlayer = null;
  else if (room.blackPlayer?.playerToken === playerToken) room.blackPlayer = null;
  else room.spectators.delete(playerToken);

  room.updatedAt = now;
  const empty = !room.whitePlayer && !room.blackPlayer && room.spectators.size === 0;
  if (empty) {
    rooms.delete(roomId);
  } else {
    broadcastToRoom(roomId, { type: 'room:state', room: serializeRoom(room) });
  }
  broadcastLobbyList();
}

app.get('/api/rooms', (req, res) => {
  const headerTok = req.headers['x-player-token'];
  if (typeof headerTok === 'string' && headerTok.trim().length >= 16) {
    httpActiveClients.set(sanitizePlayerToken(headerTok), Date.now());
  }
  const list = Array.from(rooms.values())
    .filter((r) => r.isPublic)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(serializeRoomSummary);
  res.json({ rooms: list, onlineCount: getOnlineCount(), serverNow: Date.now() });
});

app.post('/api/rooms', (req, res) => {
  const playerToken = readHttpPlayerToken(req);
  httpActiveClients.set(playerToken, Date.now());
  const out = createRoomAction(req.body || {}, playerToken, `http_${playerToken.slice(0, 8)}`);
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.status(201).json({ ok: true, role: out.role, room: out.room, playerToken });
});

app.get('/api/rooms/:id', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const room = rooms.get(roomId);
  if (!room) {
    res.status(404).json({ error: `La sala ${roomId} no existe o expiró.` });
    return;
  }
  const headerTok = req.headers['x-player-token'];
  const playerToken =
    typeof headerTok === 'string' && headerTok.trim().length >= 16
      ? sanitizePlayerToken(headerTok)
      : '';
  if (playerToken) {
    httpActiveClients.set(playerToken, Date.now());
    if (room.whitePlayer?.playerToken === playerToken) room.whitePlayer.lastSeenAt = Date.now();
    if (room.blackPlayer?.playerToken === playerToken) room.blackPlayer.lastSeenAt = Date.now();
    const spec = room.spectators.get(playerToken);
    if (spec) spec.lastSeenAt = Date.now();
  }
  const role = playerToken ? getSeatRoleByToken(room, playerToken) || 'spectator' : 'spectator';
  res.json({ room: serializeRoom(room), role });
});

app.post('/api/rooms/:id/join', (req, res) => {
  const playerToken = readHttpPlayerToken(req);
  httpActiveClients.set(playerToken, Date.now());
  const out = joinRoomAction(
    req.params.id,
    req.body?.playerName,
    Boolean(req.body?.spectator),
    playerToken,
    `http_${playerToken.slice(0, 8)}`,
  );
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, role: out.role, room: out.room, playerToken });
});

app.post('/api/rooms/:id/leave', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  leaveRoomByToken(roomId, playerToken, true);
  res.json({ ok: true });
});

app.post('/api/rooms/:id/move', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  httpActiveClients.set(playerToken, Date.now());
  const isVerifiedAdmin = verifyBearerToken(req);
  const out = makeMoveAction(
    roomId,
    playerToken,
    req.body?.from,
    req.body?.to,
    req.body?.promotion,
    isVerifiedAdmin && Boolean(req.body?.allowFree),
    isVerifiedAdmin && Boolean(req.body?.keepTurn),
  );
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, move: out.move, san: out.san, room: out.room });
});

app.post('/api/rooms/:id/chat', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  httpActiveClients.set(playerToken, Date.now());
  const out = sendChatAction(
    roomId,
    playerToken,
    req.body?.text,
    sanitizeText(req.body?.playerName, 24) || 'Jugador',
  );
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, message: out.message, room: out.room });
});

app.post('/api/rooms/:id/resign', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  const out = resignAction(roomId, playerToken);
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, room: out.room });
});

app.post('/api/rooms/:id/offer-draw', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  const out = offerDrawAction(roomId, playerToken);
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, room: out.room });
});

app.post('/api/rooms/:id/respond-draw', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  const out = respondDrawAction(roomId, playerToken, Boolean(req.body?.accept));
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, room: out.room });
});

app.post('/api/rooms/:id/rematch', (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const playerToken = readHttpPlayerToken(req);
  const out = rematchAction(roomId, playerToken);
  if (out.error) {
    res.status(out.status || 400).json({ error: out.error });
    return;
  }
  res.json({ ok: true, room: out.room });
});

// ==================== ADMIN AUTH & PROTECTED ROUTES ====================
const DEFAULT_ADMIN_ALLOWED_IPS = ['85.55.192.35', '194.106.13.232'];

function getAllowedAdminIps(): Set<string> {
  const raw = (process.env.ADMIN_ALLOWED_IPS || '').trim();
  const list = raw
    ? raw.split(',').map((s) => normalizeClientIp(s)).filter(Boolean)
    : DEFAULT_ADMIN_ALLOWED_IPS;
  return new Set(list);
}

function normalizeClientIp(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

function getRequestClientIp(req: express.Request): string {
  return normalizeClientIp(req.ip || req.socket.remoteAddress || '');
}

function isAllowedAdminIp(ip: string): boolean {
  const normalized = normalizeClientIp(ip);
  if (!normalized) return false;
  return getAllowedAdminIps().has(normalized);
}

app.get('/api/admin/status', (req, res) => {
  const ip = getRequestClientIp(req);
  res.json({
    ...getAuthState(),
    ipAuthorized: isAllowedAdminIp(ip),
  });
});

app.post('/api/admin/ip-login', (req, res) => {
  const ip = getRequestClientIp(req);
  if (!checkRateLimit(ip || 'unknown', 8, 60_000)) {
    res.status(429).json({ error: 'Demasiados intentos de acceso. Espera un minuto.' });
    return;
  }
  if (!isAllowedAdminIp(ip)) {
    logAudit('admin:ip_login_denied', 'Acceso directo por IP rechazado (IP no autorizada).', ip || 'unknown');
    res.status(403).json({ error: 'IP no autorizada. Inicia sesión con contraseña.' });
    return;
  }
  const sess = createSession(ip);
  logAudit('admin:ip_login', 'Inicio de sesión automático por IP autorizada.', ip);
  res.json({ token: sess.token, expiresAt: sess.expiresAt, method: 'ip' });
});

app.post('/api/admin/claim', (req, res) => {
  const ip = getRequestClientIp(req) || 'unknown';
  if (!checkRateLimit(ip, 5, 60_000)) {
    res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' });
    return;
  }
  const authState = getAuthState();
  if (!authState.needsFirstRunClaim) {
    res.status(403).json({ error: 'La contraseña de administrador ya está configurada.' });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    return;
  }
  adminStore.claimedPassword = hashPassword(password);
  adminStore.claimedAt = new Date().toISOString();
  saveAdminStore();
  const sess = createSession(ip);
  logAudit('admin:claim', 'Contraseña de administrador inicial reclamada y cifrada (AES-256-GCM).', ip);
  res.json({ token: sess.token, expiresAt: sess.expiresAt });
});

app.post('/api/admin/login', (req, res) => {
  const ip = getRequestClientIp(req) || 'unknown';
  if (!checkRateLimit(ip, 8, 60_000)) {
    res.status(429).json({ error: 'Demasiados intentos de acceso. Espera un minuto.' });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password) {
    res.status(400).json({ error: 'Introduce la contraseña.' });
    return;
  }

  const envPwd = getEnvAdminPassword();
  let valid = false;
  if (envPwd) {
    valid = timingSafeEqualsString(password, envPwd);
  } else if (adminStore.claimedPassword) {
    valid = verifyPasswordHash(password, adminStore.claimedPassword);
  } else {
    res.status(403).json({ error: 'Primero debes configurar una contraseña inicial.' });
    return;
  }

  if (!valid) {
    logAudit('admin:login_failed', 'Intento de inicio de sesión fallido.', ip);
    res.status(401).json({ error: 'Contraseña incorrecta.' });
    return;
  }

  const sess = createSession(ip);
  logAudit('admin:login', 'Inicio de sesión de administrador correcto.', ip);
  res.json({ token: sess.token, expiresAt: sess.expiresAt });
});

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!verifyBearerToken(req)) {
    res.status(401).json({ error: 'Sesión no autorizada o expirada.' });
    return;
  }
  next();
}

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.slice(7).trim();
  activeSessions.delete(hashToken(token));
  logAudit('admin:logout', 'Sesión cerrada por el administrador.', req.ip || 'unknown');
  res.json({ ok: true });
});

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    server: {
      uptimeSec: Math.round((Date.now() - serverStats.startedAt) / 1000),
      nodeVersion: process.version,
      memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      memoryHeapMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      connectedSockets: clientSockets.size,
      peakConnections: serverStats.peakConcurrentConnections,
      activeRooms: rooms.size,
      totalGamesCreated: serverStats.totalGamesCreated,
      totalMovesProcessed: serverStats.totalMovesProcessed,
    },
    security: {
      cipher: 'AES-256-GCM',
      kdf: 'scrypt (timingSafeEqual)',
      envPasswordSet: isEnvPasswordConfigured(),
      encryptionKeySet: Boolean((process.env.ENCRYPTION_KEY || '').trim()),
      storeEncryptedExists: fs.existsSync(STORE_PATH),
      activeAdminSessions: activeSessions.size,
    },
    config: adminStore.config,
    secretPerks: adminStore.secretPerks,
    rooms: Array.from(rooms.values()).map(serializeRoomSummary),
    auditLogs: auditLogs.slice(0, 60),
  });
});

app.post('/api/admin/secret-perks', requireAdmin, (req, res) => {
  const body = req.body || {};
  const sp = adminStore.secretPerks;
  if (typeof body.secretGuideEnabled === 'boolean') sp.secretGuideEnabled = body.secretGuideEnabled;
  if (body.hintStyle === 'dot' || body.hintStyle === 'corner' || body.hintStyle === 'tint') {
    sp.hintStyle = body.hintStyle;
  }
  if (body.hintIntensity === 1 || body.hintIntensity === 2 || body.hintIntensity === 3) {
    sp.hintIntensity = body.hintIntensity;
  }
  if (body.hintDepth === 'fast' || body.hintDepth === 'std' || body.hintDepth === 'strong') {
    sp.hintDepth = body.hintDepth;
  }
  if (typeof body.unlockLiveAnalysis === 'boolean') sp.unlockLiveAnalysis = body.unlockLiveAnalysis;
  if (typeof body.extraUndoEnabled === 'boolean') sp.extraUndoEnabled = body.extraUndoEnabled;
  if (typeof body.subtleEvalCorner === 'boolean') sp.subtleEvalCorner = body.subtleEvalCorner;
  if (typeof body.allowIllegalMoves === 'boolean') sp.allowIllegalMoves = body.allowIllegalMoves;
  if (typeof body.nuclearPawn === 'boolean') sp.nuclearPawn = body.nuclearPawn;
  if (typeof body.laserSniper === 'boolean') sp.laserSniper = body.laserSniper;
  if (typeof body.clickPromote === 'boolean') sp.clickPromote = body.clickPromote;
  if (typeof body.quantumKing === 'boolean') sp.quantumKing = body.quantumKing;
  if (typeof body.zaWarudo === 'boolean') sp.zaWarudo = body.zaWarudo;
  if (typeof body.bribeReferee === 'boolean') sp.bribeReferee = body.bribeReferee;
  if (typeof body.memeSounds === 'boolean') sp.memeSounds = body.memeSounds;
  if (typeof body.rivalPanic === 'boolean') sp.rivalPanic = body.rivalPanic;
  if (typeof body.summonReinforcements === 'boolean') sp.summonReinforcements = body.summonReinforcements;
  if (typeof body.infiniteTurn === 'boolean') sp.infiniteTurn = body.infiniteTurn;
  if (typeof body.discoMode === 'boolean') sp.discoMode = body.discoMode;
  if (typeof body.pawnTurbo === 'boolean') sp.pawnTurbo = body.pawnTurbo;
  if (typeof body.confettiBlast === 'boolean') sp.confettiBlast = body.confettiBlast;
  saveAdminStore();
  logAudit('admin:private_update', 'Preferencias privadas actualizadas.', req.ip || 'unknown');
  res.json({ ok: true, secretPerks: adminStore.secretPerks });
});

app.post('/api/admin/config', requireAdmin, (req, res) => {
  const body = req.body || {};
  if (typeof body.maintenanceMode === 'boolean') adminStore.config.maintenanceMode = body.maintenanceMode;
  if (typeof body.allowPublicRooms === 'boolean') adminStore.config.allowPublicRooms = body.allowPublicRooms;
  if (typeof body.allowChat === 'boolean') adminStore.config.allowChat = body.allowChat;
  if (typeof body.maxBoardDimension === 'number') {
    adminStore.config.maxBoardDimension = Math.max(4, Math.min(12, Math.round(body.maxBoardDimension)));
  }
  if (typeof body.defaultAnimationMs === 'number') {
    adminStore.config.defaultAnimationMs = Math.max(0, Math.min(800, Math.round(body.defaultAnimationMs)));
  }
  if (typeof body.announcement === 'string') {
    adminStore.config.announcement = sanitizeText(body.announcement, 240);
  }
  saveAdminStore();
  logAudit('admin:config_update', 'Configuración del sistema actualizada y cifrada.', req.ip || 'unknown');
  broadcastAll({ type: 'config:update', config: adminStore.config });
  res.json({ ok: true, config: adminStore.config });
});

app.post('/api/admin/broadcast', requireAdmin, (req, res) => {
  const message = sanitizeText(req.body?.message, 240);
  if (!message) {
    res.status(400).json({ error: 'Mensaje vacío.' });
    return;
  }
  broadcastAll({
    type: 'system:announcement',
    message,
    timestamp: Date.now(),
  });
  logAudit('admin:broadcast', `Anuncio global: "${message}"`, req.ip || 'unknown');
  res.json({ ok: true });
});

app.delete('/api/admin/rooms/:id', requireAdmin, (req, res) => {
  const roomId = sanitizeText(req.params.id, 16).toUpperCase();
  const room = rooms.get(roomId);
  if (!room) {
    res.status(404).json({ error: 'Sala no encontrada.' });
    return;
  }
  broadcastToRoom(roomId, {
    type: 'room:closed',
    reason: 'La sala fue cerrada por el administrador.',
  });
  rooms.delete(roomId);
  broadcastLobbyList();
  logAudit('admin:room_close', `Sala ${roomId} cerrada manualmente.`, req.ip || 'unknown');
  res.json({ ok: true });
});

app.post('/api/admin/devtools/encryption-check', requireAdmin, (req, res) => {
  const sample = sanitizeText(req.body?.sample || 'Prueba AES-256-GCM', 200);
  const encrypted = encryptJson({ sample, ts: Date.now() });
  const decrypted = decryptJson<{ sample: string; ts: number }>(encrypted);
  logAudit('devtools:encryption_check', 'Verificación de cifrado AES-256-GCM ejecutada.', req.ip || 'unknown');
  res.json({
    ok: decrypted?.sample === sample,
    algorithm: encrypted.alg,
    ivLengthBytes: Buffer.from(encrypted.iv, 'hex').length,
    tagLengthBytes: Buffer.from(encrypted.tag, 'hex').length,
    ciphertextPreview: encrypted.data.slice(0, 32) + '…',
    roundTripMatch: decrypted?.sample === sample,
  });
});

app.post('/api/admin/devtools/clear-empty-rooms', requireAdmin, (req, res) => {
  let removed = 0;
  for (const [id, room] of rooms.entries()) {
    const anyConnected =
      Boolean(room.whitePlayer?.connected) ||
      Boolean(room.blackPlayer?.connected) ||
      room.spectators.size > 0;
    if (!anyConnected) {
      rooms.delete(id);
      removed++;
    }
  }
  broadcastLobbyList();
  logAudit('devtools:cleanup_rooms', `${removed} salas vacías eliminadas.`, req.ip || 'unknown');
  res.json({ ok: true, removed });
});

// ==================== INDEPENDENT USER AUTH & CLOUD-FREE STORAGE ====================
const USERS_STORE_PATH = path.resolve(DATA_DIR, 'users-store.enc');

interface LocalSavedGameRecord {
  id: string;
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
}

interface LocalUserStatsRecord {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  multiplayerGames: number;
  multiplayerWins: number;
}

interface LocalUserRecord {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  passwordHash: PasswordHashRecord;
  settings: Record<string, unknown> | null;
  stats: LocalUserStatsRecord;
  games: LocalSavedGameRecord[];
  createdAt: string;
  updatedAt: string;
}

interface UsersPersistedStore {
  users: LocalUserRecord[];
}

let usersStore: UsersPersistedStore = { users: [] };

function loadUsersStore() {
  try {
    if (!fs.existsSync(USERS_STORE_PATH)) return;
    const raw = fs.readFileSync(USERS_STORE_PATH, 'utf8');
    const env = JSON.parse(raw) as EncryptedEnvelope;
    const parsed = decryptJson<UsersPersistedStore>(env);
    if (parsed && Array.isArray(parsed.users)) {
      usersStore = { users: parsed.users };
    }
  } catch {
    usersStore = { users: [] };
  }
}

function saveUsersStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const envelope = encryptJson(usersStore);
    fs.writeFileSync(USERS_STORE_PATH, JSON.stringify(envelope, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('Error guardando usuarios cifrados:', err);
  }
}

loadUsersStore();

interface UserSessionRecord {
  userId: string;
  createdAt: number;
  expiresAt: number;
  ip: string;
}
const userSessions = new Map<string, UserSessionRecord>();
const USER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const userAuthAttempts = new Map<string, { count: number; resetAt: number }>();

function checkUserAuthRateLimit(ip: string, max = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = userAuthAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    userAuthAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count++;
  return true;
}

function createUserSession(userId: string, ip: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + USER_SESSION_TTL_MS;
  const key = hashToken(token);
  const record: UserSessionRecord = { userId, createdAt: Date.now(), expiresAt, ip };
  userSessions.set(key, record);
  kvPut(`sess:${key}`, record, Math.round(USER_SESSION_TTL_MS / 1000));
  return { token, expiresAt };
}

function getAuthenticatedUserId(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (token.length < 32) return null;
  const key = hashToken(token);
  let sess = userSessions.get(key) ?? null;
  if (!sess) {
    const persisted = kvGet<UserSessionRecord>(`sess:${key}`);
    if (persisted) {
      sess = persisted;
      userSessions.set(key, persisted);
    }
  }
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    userSessions.delete(key);
    kvDelete(`sess:${key}`);
    return null;
  }
  return sess.userId;
}

interface UserAuthedRequest extends express.Request {
  authUserId?: string;
}

function requireUserAuth(req: UserAuthedRequest, res: express.Response, next: express.NextFunction) {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sesión de usuario no válida o expirada.' });
    return;
  }
  req.authUserId = userId;
  next();
}

function serializePublicUser(u: LocalUserRecord) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    settings: u.settings,
    stats: u.stats,
    games: u.games,
    createdAt: u.createdAt,
  };
}

function sanitizeUserVisualSettings(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const validThemes = new Set(['walnut', 'emerald', 'nordic', 'marble', 'sandstone', 'graphite', 'custom']);
  const validPieces = new Set(['staunton', 'neo', 'editorial', 'minimal']);
  const validSounds = new Set(['wood', 'tournament', 'crystal', 'retro']);
  const validModes = new Set(['auto', 'light', 'dark']);

  const validAnimStyles = new Set(['smooth', 'snappy', 'arc', 'spring', 'fade', 'flip', 'none']);

  return {
    themeMode: validModes.has(String(obj.themeMode)) ? String(obj.themeMode) : 'auto',
    boardTheme: validThemes.has(String(obj.boardTheme)) ? String(obj.boardTheme) : 'emerald',
    pieceSet: validPieces.has(String(obj.pieceSet)) ? String(obj.pieceSet) : 'neo',
    soundPack: validSounds.has(String(obj.soundPack)) ? String(obj.soundPack) : 'wood',
    soundEnabled: Boolean(obj.soundEnabled),
    soundVolume: Math.max(0, Math.min(1, Number(obj.soundVolume) || 0)),
    customLightSquare: sanitizeText(obj.customLightSquare || '#EEEED2', 40) || '#EEEED2',
    customDarkSquare: sanitizeText(obj.customDarkSquare || '#769656', 40) || '#769656',
    customFrameColor: sanitizeText(obj.customFrameColor || '#2C332B', 40) || '#2C332B',
    customHighlightColor:
      sanitizeText(obj.customHighlightColor || 'rgba(246, 246, 105, 0.55)', 64) || 'rgba(246, 246, 105, 0.55)',
    showCoordinates: Boolean(obj.showCoordinates),
    showLegalMoves: Boolean(obj.showLegalMoves),
    showLastMove: Boolean(obj.showLastMove),
    showCheckPulse: Boolean(obj.showCheckPulse),
    showCaptureBurst: Boolean(obj.showCaptureBurst),
    showEvalBar: Boolean(obj.showEvalBar),
    showBestMoveArrow: Boolean(obj.showBestMoveArrow),
    autoQueen: Boolean(obj.autoQueen),
    animationMs: Math.round(Math.max(0, Math.min(600, Number(obj.animationMs) || 0))),
    animationStyle: validAnimStyles.has(String(obj.animationStyle)) ? String(obj.animationStyle) : 'smooth',
    boardRadius: Math.round(Math.max(0, Math.min(20, Number(obj.boardRadius) || 0))),
    flipOnTurnLocal: Boolean(obj.flipOnTurnLocal),
  };
}

app.post('/api/auth/register', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkUserAuthRateLimit(ip, 8, 60_000)) {
    res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' });
    return;
  }

  const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const rawDisplay = typeof req.body?.displayName === 'string' ? sanitizeText(req.body.displayName, 40) : '';

  if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(rawUser)) {
    res.status(400).json({ error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, . _ -).' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' });
    return;
  }

  const usernameLower = rawUser.toLowerCase();
  if (usersStore.users.some((u) => u.usernameLower === usernameLower)) {
    res.status(409).json({ error: 'Ese nombre de usuario ya está registrado.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const newUser: LocalUserRecord = {
    id: crypto.randomUUID(),
    username: rawUser,
    usernameLower,
    displayName: rawDisplay || rawUser,
    passwordHash: hashPassword(password),
    settings: null,
    stats: {
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      multiplayerGames: 0,
      multiplayerWins: 0,
    },
    games: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  usersStore.users.push(newUser);
  saveUsersStore();

  const sess = createUserSession(newUser.id, ip);
  logAudit('user:register', `Cuenta independiente creada: ${rawUser}`, ip);
  res.status(201).json({
    token: sess.token,
    expiresAt: sess.expiresAt,
    user: serializePublicUser(newUser),
  });
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkUserAuthRateLimit(ip, 12, 60_000)) {
    res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' });
    return;
  }

  const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!rawUser || !password) {
    res.status(400).json({ error: 'Introduce usuario y contraseña.' });
    return;
  }

  const found = usersStore.users.find((u) => u.usernameLower === rawUser);
  if (!found || !verifyPasswordHash(password, found.passwordHash)) {
    res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    return;
  }

  const sess = createUserSession(found.id, ip);
  res.json({
    token: sess.token,
    expiresAt: sess.expiresAt,
    user: serializePublicUser(found),
  });
});

app.post('/api/auth/logout', requireUserAuth, (req: UserAuthedRequest, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.slice(7).trim();
  if (token) {
    const key = hashToken(token);
    userSessions.delete(key);
    kvDelete(`sess:${key}`);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireUserAuth, (req: UserAuthedRequest, res) => {
  const user = usersStore.users.find((u) => u.id === req.authUserId);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  res.json({ user: serializePublicUser(user) });
});

app.put('/api/auth/settings', requireUserAuth, (req: UserAuthedRequest, res) => {
  const user = usersStore.users.find((u) => u.id === req.authUserId);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  const clean = sanitizeUserVisualSettings(req.body?.settings);
  if (!clean) {
    res.status(400).json({ error: 'Preferencias inválidas.' });
    return;
  }
  user.settings = clean;
  user.updatedAt = new Date().toISOString();
  saveUsersStore();
  res.json({ ok: true, settings: clean });
});

app.post('/api/auth/games', requireUserAuth, (req: UserAuthedRequest, res) => {
  const user = usersStore.users.find((u) => u.id === req.authUserId);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  const body = req.body || {};
  const id = sanitizeText(body.id || `g_${Date.now()}`, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `g_${Date.now()}`;
  const resultVal = ['1-0', '0-1', '1/2-1/2', '*'].includes(String(body.result))
    ? (String(body.result) as LocalSavedGameRecord['result'])
    : '*';
  const modeVal = ['bot', 'local', 'analysis', 'multiplayer'].includes(String(body.mode))
    ? (String(body.mode) as LocalSavedGameRecord['mode'])
    : 'bot';

  const record: LocalSavedGameRecord = {
    id,
    title: sanitizeText(body.title || 'Partida', 80) || 'Partida',
    date: sanitizeText(body.date || new Date().toLocaleDateString('es-ES'), 32) || new Date().toLocaleDateString('es-ES'),
    fen: sanitizeText(body.fen, 300),
    initialFen: sanitizeText(body.initialFen, 300),
    rows: Math.max(4, Math.min(12, Math.round(Number(body.rows) || 8))),
    cols: Math.max(4, Math.min(12, Math.round(Number(body.cols) || 8))),
    movesCount: Math.max(0, Math.min(1000, Math.round(Number(body.movesCount) || 0))),
    result: resultVal,
    pgn: typeof body.pgn === 'string' ? body.pgn.slice(0, 20000) : '',
    mode: modeVal,
    opponentName: sanitizeText(body.opponentName || '', 60),
  };

  if (record.fen.length < 5 || record.initialFen.length < 5) {
    res.status(400).json({ error: 'Datos de partida incompletos.' });
    return;
  }

  user.games = [record, ...user.games.filter((g) => g.id !== id)].slice(0, 40);
  user.updatedAt = new Date().toISOString();
  saveUsersStore();
  res.json({ ok: true, games: user.games });
});

app.delete('/api/auth/games/:gameId', requireUserAuth, (req: UserAuthedRequest, res) => {
  const user = usersStore.users.find((u) => u.id === req.authUserId);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  const safeId = sanitizeText(req.params.gameId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  user.games = user.games.filter((g) => g.id !== safeId);
  user.updatedAt = new Date().toISOString();
  saveUsersStore();
  res.json({ ok: true, games: user.games });
});

app.post('/api/auth/stats', requireUserAuth, (req: UserAuthedRequest, res) => {
  const user = usersStore.users.find((u) => u.id === req.authUserId);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  const outcome = String(req.body?.outcome || '');
  const isMultiplayer = Boolean(req.body?.isMultiplayer);
  if (!['win', 'loss', 'draw'].includes(outcome)) {
    res.status(400).json({ error: 'Resultado inválido.' });
    return;
  }
  user.stats.gamesPlayed += 1;
  if (outcome === 'win') user.stats.wins += 1;
  else if (outcome === 'loss') user.stats.losses += 1;
  else user.stats.draws += 1;
  if (isMultiplayer) {
    user.stats.multiplayerGames += 1;
    if (outcome === 'win') user.stats.multiplayerWins += 1;
  }
  user.updatedAt = new Date().toISOString();
  saveUsersStore();
  res.json({ ok: true, stats: user.stats });
});

app.get('/api/auth/progress', requireUserAuth, (req: UserAuthedRequest, res) => {
  const progress = kvGet<Record<string, unknown>>(`user_progress:${req.authUserId}`);
  res.json({ ok: true, progress: progress || null, storage: 'kv' });
});

app.put('/api/auth/progress', requireUserAuth, (req: UserAuthedRequest, res) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const payload = {
    solvedPuzzles: Array.isArray(body.solvedPuzzles) ? body.solvedPuzzles.slice(0, 200) : undefined,
    quizHistory: Array.isArray(body.quizHistory) ? body.quizHistory.slice(0, 50) : undefined,
    session: body.session && typeof body.session === 'object' ? body.session : undefined,
    updatedAt: Date.now(),
  };
  kvPut(`user_progress:${req.authUserId}`, payload);
  res.json({ ok: true, storage: 'kv', updatedAt: payload.updatedAt });
});

// ==================== HTTP + WEBSOCKET SERVER ====================
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  } catch {
    socket.destroy();
  }
});

wss.on('error', (err) => {
  console.error('Error en WebSocketServer:', err.message);
});

wss.on('connection', (ws) => {
  const clientId = crypto.randomUUID();
  const initialClient = {
    clientId,
    playerToken: crypto.randomUUID(),
    roomId: null as string | null,
    name: 'Jugador',
    isAlive: true,
  };
  clientSockets.set(ws, initialClient);
  if (clientSockets.size > serverStats.peakConcurrentConnections) {
    serverStats.peakConcurrentConnections = clientSockets.size;
  }

  ws.on('pong', () => {
    const c = clientSockets.get(ws);
    if (c) c.isAlive = true;
  });

  ws.on('error', () => {
    const client = clientSockets.get(ws);
    if (client) {
      if (client.roomId) leaveRoomByToken(client.roomId, client.playerToken, false);
      clientSockets.delete(ws);
    }
  });

  safeSend(
    ws,
    JSON.stringify({
      type: 'connected',
      clientId,
      onlineCount: getOnlineCount(),
      config: adminStore.config,
    }),
  );
  broadcastLobbyList();

  ws.on('message', (raw) => {
    try {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const client = clientSockets.get(ws);
      if (!client) return;
      if (typeof msg.playerToken === 'string' && msg.playerToken.trim().length >= 16) {
        client.playerToken = sanitizePlayerToken(msg.playerToken);
      }
      const type = String(msg.type || '');

      if (type === 'lobby:list') {
        const list = Array.from(rooms.values())
          .filter((r) => r.isPublic)
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map(serializeRoomSummary);
        safeSend(ws, JSON.stringify({ type: 'lobby:update', rooms: list, onlineCount: getOnlineCount() }));
        return;
      }

      if (type === 'room:reattach') {
        const roomId = sanitizeText(msg.roomId, 16).toUpperCase();
        const room = rooms.get(roomId);
        if (!room) {
          safeSend(ws, JSON.stringify({ type: 'room:closed', reason: `La sala ${roomId} ya no existe.` }));
          return;
        }
        const role = getSeatRoleByToken(room, client.playerToken);
        if (role) {
          client.roomId = roomId;
          if (role === 'w' && room.whitePlayer) {
            room.whitePlayer.clientId = client.clientId;
            room.whitePlayer.connected = true;
            room.whitePlayer.lastSeenAt = Date.now();
            client.name = room.whitePlayer.name;
          } else if (role === 'b' && room.blackPlayer) {
            room.blackPlayer.clientId = client.clientId;
            room.blackPlayer.connected = true;
            room.blackPlayer.lastSeenAt = Date.now();
            client.name = room.blackPlayer.name;
          } else {
            const spec = room.spectators.get(client.playerToken);
            if (spec) {
              spec.clientId = client.clientId;
              spec.connected = true;
              spec.lastSeenAt = Date.now();
            }
          }
          safeSend(ws, JSON.stringify({ type: 'room:joined', role, room: serializeRoom(room) }));
        } else {
          const joined = joinRoomAction(
            roomId,
            msg.playerName,
            Boolean(msg.spectator),
            client.playerToken,
            client.clientId,
          );
          if (joined.error) {
            safeSend(ws, JSON.stringify({ type: 'error', message: joined.error }));
            return;
          }
          client.roomId = roomId;
          safeSend(ws, JSON.stringify({ type: 'room:joined', role: joined.role, room: joined.room }));
        }
        return;
      }

      if (type === 'room:create') {
        if (client.roomId) {
          leaveRoomByToken(client.roomId, client.playerToken, true);
          client.roomId = null;
        }
        const out = createRoomAction(msg, client.playerToken, client.clientId);
        if (out.error || !out.room) {
          safeSend(ws, JSON.stringify({ type: 'error', message: out.error || 'No se pudo crear la sala.' }));
          return;
        }
        client.roomId = out.room.id;
        client.name = sanitizeText(msg.playerName, 24) || 'Jugador';
        safeSend(ws, JSON.stringify({ type: 'room:joined', role: out.role, room: out.room }));
        return;
      }

      if (type === 'room:join') {
        const roomId = sanitizeText(msg.roomId, 16).toUpperCase();
        if (client.roomId && client.roomId !== roomId) {
          leaveRoomByToken(client.roomId, client.playerToken, true);
          client.roomId = null;
        }
        const out = joinRoomAction(
          roomId,
          msg.playerName,
          Boolean(msg.spectator),
          client.playerToken,
          client.clientId,
        );
        if (out.error || !out.room) {
          safeSend(ws, JSON.stringify({ type: 'error', message: out.error || 'No se pudo entrar en la sala.' }));
          return;
        }
        client.roomId = out.room.id;
        client.name = sanitizeText(msg.playerName, 24) || 'Invitado';
        safeSend(ws, JSON.stringify({ type: 'room:joined', role: out.role, room: out.room }));
        return;
      }

      if (type === 'room:leave') {
        if (client.roomId) {
          leaveRoomByToken(client.roomId, client.playerToken, true);
          client.roomId = null;
        }
        return;
      }

      if (type === 'room:move') {
        if (!client.roomId) return;
        const isVerifiedAdmin = verifyRawAdminToken(msg.adminToken);
        const out = makeMoveAction(
          client.roomId,
          client.playerToken,
          msg.from,
          msg.to,
          msg.promotion,
          isVerifiedAdmin && Boolean(msg.allowFree),
          isVerifiedAdmin && Boolean(msg.keepTurn),
        );
        if (out.error) {
          safeSend(ws, JSON.stringify({ type: 'error', message: out.error }));
        }
        return;
      }

      if (type === 'room:chat') {
        if (!client.roomId) return;
        sendChatAction(client.roomId, client.playerToken, msg.text, client.name);
        return;
      }

      if (type === 'room:resign') {
        if (!client.roomId) return;
        resignAction(client.roomId, client.playerToken);
        return;
      }

      if (type === 'room:offer_draw') {
        if (!client.roomId) return;
        offerDrawAction(client.roomId, client.playerToken);
        return;
      }

      if (type === 'room:respond_draw') {
        if (!client.roomId) return;
        respondDrawAction(client.roomId, client.playerToken, Boolean(msg.accept));
        return;
      }

      if (type === 'room:rematch') {
        if (!client.roomId) return;
        rematchAction(client.roomId, client.playerToken);
        return;
      }
    } catch (err) {
      console.error('Error procesando mensaje WS:', err);
      safeSend(ws, JSON.stringify({ type: 'error', message: 'Error interno al procesar la acción.' }));
    }
  });

  ws.on('close', () => {
    const client = clientSockets.get(ws);
    if (client) {
      if (client.roomId) leaveRoomByToken(client.roomId, client.playerToken, false);
      clientSockets.delete(ws);
    }
    broadcastLobbyList();
  });
});

// Keepalive WS ping & abandoned room cleanup (15 min grace)
const wsMaintenanceTimer = setInterval(() => {
  for (const [ws, info] of clientSockets.entries()) {
    if (!info.isAlive) {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      if (info.roomId) leaveRoomByToken(info.roomId, info.playerToken, false);
      clientSockets.delete(ws);
      continue;
    }
    info.isAlive = false;
    try {
      ws.ping();
    } catch {
      // ignore
    }
  }
  const now = Date.now();
  const STALE_ROOM_MS = 15 * 60 * 1000;
  let removed = false;
  for (const [id, room] of rooms.entries()) {
    const latestActivity = Math.max(
      room.updatedAt,
      room.whitePlayer?.lastSeenAt ?? 0,
      room.blackPlayer?.lastSeenAt ?? 0,
    );
    if (now - latestActivity > STALE_ROOM_MS) {
      rooms.delete(id);
      removed = true;
    }
  }
  if (removed) broadcastLobbyList();
}, 25_000);
wsMaintenanceTimer.unref();

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  let viteAttached = false;

  if (!isProd) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : { server, path: '/__vite_hmr' },
        },
        appType: 'spa',
      });
      if (process.env.DISABLE_HMR === 'true') {
        app.use((req, res, next) => {
          if (req.path !== '/@vite/client') return next();
          delete req.headers['if-none-match'];
          const chunks: Buffer[] = [];
          const origWrite = res.write.bind(res);
          const origEnd = res.end.bind(res);
          res.write = ((chunk: unknown, ...rest: unknown[]) => {
            if (chunk) {
              chunks.push(
                Buffer.isBuffer(chunk)
                  ? chunk
                  : Buffer.from(String(chunk), typeof rest[0] === 'string' ? (rest[0] as BufferEncoding) : 'utf8'),
              );
            }
            return true;
          }) as typeof res.write;
          res.end = ((chunk?: unknown, ...rest: unknown[]) => {
            if (chunk && typeof chunk !== 'function') {
              chunks.push(
                Buffer.isBuffer(chunk)
                  ? chunk
                  : Buffer.from(String(chunk), typeof rest[0] === 'string' ? (rest[0] as BufferEncoding) : 'utf8'),
              );
            }
            const raw = Buffer.concat(chunks).toString('utf8');
            const patched = raw
              .replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR disabled in preview */',
              )
              .replace(
                'else throw new SendBeforeConnectError("send was called before connect");',
                'else return;',
              );
            const buf = Buffer.from(patched, 'utf8');
            res.removeHeader('Content-Length');
            res.removeHeader('ETag');
            res.setHeader('Content-Length', String(buf.length));
            res.write = origWrite;
            res.end = origEnd;
            return origEnd(buf);
          }) as typeof res.end;
          return next();
        });
      }
      app.use(vite.middlewares);
      viteAttached = true;
    } catch (err) {
      if (fs.existsSync(path.join(distDir, 'index.html'))) {
        console.warn('Vite dev middleware no disponible; sirviendo compilación dist/:', (err as Error)?.message);
      } else {
        throw err;
      }
    }
  }

  if (isProd || !viteAttached) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/ws') return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ajedrez Infinito activo en http://0.0.0.0:${PORT}`);
    logAudit(
      'server:start',
      `Servidor iniciado. Cifrado AES-256-GCM activo (${isEnvPasswordConfigured() ? 'ADMIN_PASSWORD por entorno' : 'Pendiente de reclamo inicial'}).`,
    );
  });
}

start();
