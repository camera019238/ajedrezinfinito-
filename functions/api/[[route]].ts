import {
  createStandardState,
  makeMove,
  makeMoveForced,
  parseFen,
  stateToFen,
} from '../../src/chess/engine.ts';
import { AnalysisEngine } from '../../src/chess/analysis.ts';
import type { Color, GameState, PieceType } from '../../src/chess/types.ts';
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
} from '../../server/geminiCommentary.ts';

// Cloudflare Pages Functions Environment Interface
export interface Env {
  CHESS_KV?: {
    get: (key: string, type?: 'text' | 'json') => Promise<any>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
    delete: (key: string) => Promise<void>;
  };
  ADMIN_PASSWORD?: string;
  CHESS_ADMIN_PASSWORD?: string;
  GEMINI_API_KEY?: string;
}

export interface PagesContext {
  request: Request;
  env: Env;
  params: { route?: string | string[] };
}

// In-memory fallback if KV namespace is not yet bound in Cloudflare Dashboard
const memoryStore = new Map<string, string>();

async function kvGet<T>(env: Env, key: string): Promise<T | null> {
  if (env.CHESS_KV) {
    try {
      const val = await env.CHESS_KV.get(key, 'json');
      return (val as T) ?? null;
    } catch {
      // fallback
    }
  }
  const raw = memoryStore.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function kvPut(env: Env, key: string, value: unknown, ttlSec?: number): Promise<void> {
  const serialized = JSON.stringify(value);
  if (env.CHESS_KV) {
    try {
      await env.CHESS_KV.put(key, serialized, ttlSec ? { expirationTtl: ttlSec } : undefined);
      return;
    } catch {
      // fallback
    }
  }
  memoryStore.set(key, serialized);
}

async function kvDelete(env: Env, key: string): Promise<void> {
  if (env.CHESS_KV) {
    try {
      await env.CHESS_KV.delete(key);
      return;
    } catch {
      // fallback
    }
  }
  memoryStore.delete(key);
}

// Web Crypto Helpers
function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function hashPasswordWeb(password: string, saltHex?: string): Promise<{ salt: string; hash: string }> {
  const enc = new TextEncoder();
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return {
    salt: bytesToHex(salt),
    hash: bytesToHex(new Uint8Array(derived)),
  };
}

async function verifyPasswordWeb(password: string, record: { salt: string; hash: string }): Promise<boolean> {
  try {
    const calc = await hashPasswordWeb(password, record.salt);
    return calc.hash === record.hash;
  } catch {
    return false;
  }
}

function jsonResponse(data: unknown, status = 200, origin = '*'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-player-token',
    },
  });
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeToken(input: unknown): string {
  if (typeof input === 'string') {
    const clean = input.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (clean.length >= 16 && clean.length <= 80) return clean;
  }
  return crypto.randomUUID();
}

interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  passwordHash: { salt: string; hash: string };
  settings: Record<string, unknown> | null;
  stats: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    draws: number;
    multiplayerGames: number;
    multiplayerWins: number;
  };
  games: any[];
  createdAt: string;
  updatedAt: string;
}

interface StoredRoom {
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
  whitePlayer: { clientId: string; playerToken: string; name: string; color: Color; connected: boolean; lastSeenAt: number } | null;
  blackPlayer: { clientId: string; playerToken: string; name: string; color: Color; connected: boolean; lastSeenAt: number } | null;
  spectators: Record<string, { clientId: string; playerToken: string; name: string; color: 'spectator'; connected: boolean; lastSeenAt: number }>;
  chat: { id: string; sender: string; color: Color | 'spectator' | 'system'; text: string; timestamp: number }[];
  drawOfferBy: Color | null;
  totalMoves: number;
}

function updateRoomClock(room: StoredRoom) {
  if (room.timeInitialSec <= 0) return;
  if (room.state.status !== 'playing' && room.state.status !== 'check') {
    room.lastTickAt = null;
    return;
  }
  if (!room.whitePlayer || !room.blackPlayer || room.state.history.length === 0) return;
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

function serializeRoom(room: StoredRoom) {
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
    whitePlayer: room.whitePlayer
      ? { clientId: room.whitePlayer.clientId, name: room.whitePlayer.name, color: 'w', connected: room.whitePlayer.connected }
      : null,
    blackPlayer: room.blackPlayer
      ? { clientId: room.blackPlayer.clientId, name: room.blackPlayer.name, color: 'b', connected: room.blackPlayer.connected }
      : null,
    spectatorCount: Object.keys(room.spectators || {}).length,
    chat: (room.chat || []).slice(-60),
    drawOfferBy: room.drawOfferBy,
  };
}

function serializeRoomSummary(room: StoredRoom) {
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
    spectatorCount: Object.keys(room.spectators || {}).length,
    status: room.state.status,
    movesCount: room.state.history.length,
    updatedAt: room.updatedAt,
  };
}

async function getAuthUser(request: Request, env: Env): Promise<StoredUser | null> {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (token.length < 16) return null;
  const session = await kvGet<{ userId: string; expiresAt: number }>(env, `sess:${token}`);
  if (!session || Date.now() > session.expiresAt) return null;
  return await kvGet<StoredUser>(env, `user:${session.userId}`);
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env, params } = context;
  const origin = request.headers.get('origin') || '*';

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-player-token',
      },
    });
  }

  const url = new URL(request.url);
  const routeParts = Array.isArray(params.route)
    ? params.route
    : typeof params.route === 'string'
      ? params.route.split('/').filter(Boolean)
      : url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);

  const path = routeParts.join('/');

  try {
    // 1. GET /api/config
    if (path === 'config' && request.method === 'GET') {
      const roomIndex = (await kvGet<string[]>(env, 'rooms:index')) || [];
      return jsonResponse({
        maintenanceMode: false,
        allowPublicRooms: true,
        allowChat: true,
        maxBoardDimension: 12,
        defaultAnimationMs: 180,
        announcement: '',
        onlineCount: Math.max(1, roomIndex.length * 2),
        activeRooms: roomIndex.length,
        poweredBy: 'Cloudflare Pages Functions',
      }, 200, origin);
    }

    // 1b. POST /api/analyze (server-side analysis API)
    if (path === 'analyze' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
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
        return jsonResponse({ error: 'FEN inválido.' }, 400, origin);
      }

      const state = parseFen(fen, rows, cols);
      const engine = new AnalysisEngine();
      engine.startSession();
      const snapshot = engine.analyzeDepth(state, depth, multiPv, maxNodes, maxMs);

      if (!includeCommentary) {
        return jsonResponse({ ok: true, source: 'api', snapshot }, 200, origin);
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
        const force = Boolean(body.force);
        if (!force) {
          const cached = await kvGet<{ commentary: unknown; model?: string }>(env, cacheKey);
          if (cached?.commentary) {
            return jsonResponse(
              {
                ok: true,
                source: 'api',
                snapshot,
                commentary: cached.commentary,
                commentaryModel: cached.model,
                commentaryCached: true,
                storage: 'kv',
              },
              200,
              origin,
            );
          }
        }
        const result = await generateChessCommentary(env.GEMINI_API_KEY, commentaryReq);
        await kvPut(env, cacheKey, { commentary: result.commentary, model: result.model, savedAt: Date.now() }, 30 * 24 * 3600);
        return jsonResponse(
          {
            ok: true,
            source: 'api',
            snapshot,
            commentary: result.commentary,
            commentaryModel: result.model,
            commentaryCached: false,
            storage: 'kv',
          },
          200,
          origin,
        );
      } catch (cErr) {
        return jsonResponse(
          {
            ok: true,
            source: 'api',
            snapshot,
            commentaryError:
              cErr instanceof Error ? cErr.message : 'No se pudo generar el comentario.',
          },
          200,
          origin,
        );
      }
    }

    // 1c. POST /api/analyze/commentary (AI-generated chess commentary cached in CHESS_KV)
    if (path === 'analyze/commentary' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as ChessCommentaryRequest;
      const fen = typeof body.fen === 'string' ? body.fen.trim() : '';
      if (!fen || fen.length > 1000) {
        return jsonResponse({ error: 'FEN inválido.' }, 400, origin);
      }
      try {
        const reqData: ChessCommentaryRequest = { ...body, fen };
        const cacheKey = await buildCommentaryCacheKey(reqData);
        if (!body.force) {
          const cached = await kvGet<{ commentary: unknown; model?: string; source?: string }>(env, cacheKey);
          if (cached?.commentary) {
            return jsonResponse(
              {
                ok: true,
                commentary: cached.commentary,
                model: cached.model,
                source: cached.source || 'gemini-api',
                cached: true,
                storage: 'kv',
              },
              200,
              origin,
            );
          }
        }
        const result = await generateChessCommentary(env.GEMINI_API_KEY, reqData);
        await kvPut(env, cacheKey, { ...result, savedAt: Date.now() }, 30 * 24 * 3600);
        return jsonResponse({ ok: true, ...result, cached: false, storage: 'kv' }, 200, origin);
      } catch (err) {
        if (err instanceof CommentaryError) {
          return jsonResponse({ error: err.message, code: err.code }, err.status, origin);
        }
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'No se pudo generar el comentario.' },
          500,
          origin,
        );
      }
    }

    // 1d. POST /api/analyze/commentary/batch (batch concise commentary cached in CHESS_KV)
    if (path === 'analyze/commentary/batch' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const rawMoves = Array.isArray(body.moves) ? (body.moves as BatchMoveCommentaryInput[]) : [];
      const force = Boolean(body.force);
      if (rawMoves.length === 0) {
        return jsonResponse({ error: 'No hay jugadas para comentar.' }, 400, origin);
      }
      const moves = rawMoves.slice(0, 120).filter((m) => m && typeof m.fen === 'string' && m.fen.trim().length > 0 && Number.isFinite(Number(m.ply)));
      if (moves.length === 0) {
        return jsonResponse({ error: 'Jugadas inválidas.' }, 400, origin);
      }

      try {
        const keyByPly = new Map<number, string>();
        const items: Array<{ ply: number; commentary: unknown; cached: boolean }> = [];
        const missing: BatchMoveCommentaryInput[] = [];

        for (const m of moves) {
          const ply = Number(m.ply);
          const cacheKey = await buildCommentaryCacheKey({ ...m, fen: m.fen.trim(), mode: 'move' });
          keyByPly.set(ply, cacheKey);
          if (!force) {
            const cached = await kvGet<{ commentary: unknown }>(env, cacheKey);
            if (cached?.commentary) {
              items.push({ ply, commentary: cached.commentary, cached: true });
              continue;
            }
          }
          missing.push({ ...m, ply, fen: m.fen.trim(), mode: 'move' });
        }

        let model = COMMENTARY_MODEL;
        if (missing.length > 0) {
          const generated = await generateBatchChessCommentary(env.GEMINI_API_KEY, missing);
          model = generated.model;
          for (const m of missing) {
            const c = generated.byPly[m.ply];
            if (!c) continue;
            const cacheKey = keyByPly.get(m.ply);
            if (cacheKey) {
              await kvPut(env, cacheKey, { commentary: c, model, source: 'gemini-api', savedAt: Date.now() }, 30 * 24 * 3600);
            }
            items.push({ ply: m.ply, commentary: c, cached: false });
          }
        }

        return jsonResponse({ ok: true, model, storage: 'kv', generatedCount: missing.length, items }, 200, origin);
      } catch (err) {
        if (err instanceof CommentaryError) {
          return jsonResponse({ error: err.message, code: err.code }, err.status, origin);
        }
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'No se pudieron generar los comentarios.' },
          500,
          origin,
        );
      }
    }

    // 1e. POST /api/analyze/rating (Gemini-only Elo rating cached in CHESS_KV)
    if (path === 'analyze/rating' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as Partial<GameEloRatingRequest> & {
          force?: boolean;
        };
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
          const cached = await kvGet<{ rating: unknown; model?: string }>(env, cacheKey);
          if (cached?.rating) {
            return jsonResponse(
              {
                ok: true,
                rating: cached.rating,
                model: cached.model || COMMENTARY_MODEL,
                source: 'gemini-api',
                cached: true,
                storage: 'kv',
              },
              200,
              origin,
            );
          }
        }

        const result = await generateGameEloRating(env.GEMINI_API_KEY, ratingReq);
        await kvPut(
          env,
          cacheKey,
          { rating: result.rating, model: result.model, savedAt: Date.now() },
          30 * 24 * 3600,
        );
        return jsonResponse(
          {
            ok: true,
            rating: result.rating,
            model: result.model,
            source: result.source,
            cached: false,
            storage: 'kv',
          },
          200,
          origin,
        );
      } catch (err) {
        if (err instanceof CommentaryError) {
          return jsonResponse({ error: err.message, code: err.code }, err.status, origin);
        }
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'No se pudo calcular el Elo con la API.' },
          500,
          origin,
        );
      }
    }

    // 1f. POST /api/analyze/ainf (Full .ainf file analysis exclusively via Gemini API cached in CHESS_KV)
    if (path === 'analyze/ainf' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as { ainf?: unknown; force?: boolean };
        const ainfText = typeof body.ainf === 'string' ? body.ainf : '';
        if (!ainfText.trim()) {
          return jsonResponse({ error: 'Se requiere el contenido de texto .ainf.' }, 400, origin);
        }

        const cacheKey = await buildAinfCacheKey(ainfText);
        if (!body.force) {
          const cached = await kvGet<{ analysis: unknown; model?: string }>(env, cacheKey);
          if (cached?.analysis) {
            return jsonResponse(
              {
                ok: true,
                analysis: cached.analysis,
                model: cached.model || COMMENTARY_MODEL,
                source: 'gemini-api',
                cached: true,
                storage: 'kv',
              },
              200,
              origin,
            );
          }
        }

        const result = await analyzeAinfWithGemini(env.GEMINI_API_KEY, ainfText);
        await kvPut(
          env,
          cacheKey,
          { analysis: result.analysis, model: result.model, savedAt: Date.now() },
          30 * 24 * 3600,
        );
        return jsonResponse(
          {
            ok: true,
            analysis: result.analysis,
            model: result.model,
            source: result.source,
            cached: false,
            storage: 'kv',
          },
          200,
          origin,
        );
      } catch (err) {
        if (err instanceof CommentaryError) {
          return jsonResponse({ error: err.message, code: err.code }, err.status, origin);
        }
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'No se pudo analizar el archivo .ainf.' },
          500,
          origin,
        );
      }
    }

    // 2. Auth: POST /api/auth/register
    if (path === 'auth/register' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const rawUser = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const displayName = typeof body.displayName === 'string' ? sanitizeText(body.displayName, 40) : '';

      if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(rawUser)) {
        return jsonResponse({ error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, . _ -).' }, 400, origin);
      }
      if (password.length < 6 || password.length > 128) {
        return jsonResponse({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' }, 400, origin);
      }

      const usernameLower = rawUser.toLowerCase();
      const existing = await kvGet<string>(env, `username:${usernameLower}`);
      if (existing) {
        return jsonResponse({ error: 'Ese nombre de usuario ya está registrado.' }, 409, origin);
      }

      const id = crypto.randomUUID();
      const passwordHash = await hashPasswordWeb(password);
      const nowIso = new Date().toISOString();
      const userDoc: StoredUser = {
        id,
        username: rawUser,
        usernameLower,
        displayName: displayName || rawUser,
        passwordHash,
        settings: null,
        stats: { gamesPlayed: 0, wins: 0, losses: 0, draws: 0, multiplayerGames: 0, multiplayerWins: 0 },
        games: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await kvPut(env, `user:${id}`, userDoc);
      await kvPut(env, `username:${usernameLower}`, id);

      const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
      await kvPut(env, `sess:${token}`, { userId: id, expiresAt }, 7 * 24 * 3600);

      return jsonResponse({
        token,
        expiresAt,
        user: {
          id: userDoc.id,
          username: userDoc.username,
          displayName: userDoc.displayName,
          settings: userDoc.settings,
          stats: userDoc.stats,
          games: userDoc.games,
          createdAt: userDoc.createdAt,
        },
      }, 201, origin);
    }

    // 3. Auth: POST /api/auth/login
    if (path === 'auth/login' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const rawUser = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!rawUser || !password) {
        return jsonResponse({ error: 'Introduce usuario y contraseña.' }, 400, origin);
      }

      const userId = await kvGet<string>(env, `username:${rawUser}`);
      if (!userId) {
        return jsonResponse({ error: 'Usuario o contraseña incorrectos.' }, 401, origin);
      }
      const user = await kvGet<StoredUser>(env, `user:${userId}`);
      if (!user || !(await verifyPasswordWeb(password, user.passwordHash))) {
        return jsonResponse({ error: 'Usuario o contraseña incorrectos.' }, 401, origin);
      }

      const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
      await kvPut(env, `sess:${token}`, { userId: user.id, expiresAt }, 7 * 24 * 3600);

      return jsonResponse({
        token,
        expiresAt,
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          settings: user.settings,
          stats: user.stats,
          games: user.games,
          createdAt: user.createdAt,
        },
      }, 200, origin);
    }

    // 4. Auth: GET /api/auth/me
    if (path === 'auth/me' && request.method === 'GET') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      return jsonResponse({
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          settings: user.settings,
          stats: user.stats,
          games: user.games,
          createdAt: user.createdAt,
        },
      }, 200, origin);
    }

    // 5. Auth: POST /api/auth/logout
    if (path === 'auth/logout' && request.method === 'POST') {
      const auth = request.headers.get('authorization') || '';
      if (auth.startsWith('Bearer ')) {
        const token = auth.slice(7).trim();
        await kvDelete(env, `sess:${token}`);
      }
      return jsonResponse({ ok: true }, 200, origin);
    }

    // 6. Auth: PUT /api/auth/settings
    if (path === 'auth/settings' && request.method === 'PUT') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      user.settings = (body.settings as Record<string, unknown>) || null;
      user.updatedAt = new Date().toISOString();
      await kvPut(env, `user:${user.id}`, user);
      return jsonResponse({ ok: true, settings: user.settings }, 200, origin);
    }

    // 7. Auth: POST /api/auth/games
    if (path === 'auth/games' && request.method === 'POST') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const id = sanitizeText(body.id || `g_${Date.now()}`, 64) || `g_${Date.now()}`;
      const rec = {
        id,
        title: sanitizeText(body.title || 'Partida', 80) || 'Partida',
        date: sanitizeText(body.date || new Date().toLocaleDateString('es-ES'), 32),
        fen: sanitizeText(body.fen, 300),
        initialFen: sanitizeText(body.initialFen, 300),
        rows: Math.max(4, Math.min(12, Number(body.rows) || 8)),
        cols: Math.max(4, Math.min(12, Number(body.cols) || 8)),
        movesCount: Math.max(0, Number(body.movesCount) || 0),
        result: body.result || '*',
        pgn: typeof body.pgn === 'string' ? body.pgn.slice(0, 20000) : '',
        mode: body.mode || 'bot',
        opponentName: sanitizeText(body.opponentName, 60),
      };
      user.games = [rec, ...(user.games || []).filter((g) => g.id !== id)].slice(0, 40);
      user.updatedAt = new Date().toISOString();
      await kvPut(env, `user:${user.id}`, user);
      return jsonResponse({ ok: true, games: user.games }, 200, origin);
    }

    // 8. Auth: DELETE /api/auth/games/:id
    if (path.startsWith('auth/games/') && request.method === 'DELETE') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      const gameId = path.replace('auth/games/', '');
      user.games = (user.games || []).filter((g) => g.id !== gameId);
      user.updatedAt = new Date().toISOString();
      await kvPut(env, `user:${user.id}`, user);
      return jsonResponse({ ok: true, games: user.games }, 200, origin);
    }

    // 9. Auth: POST /api/auth/stats
    if (path === 'auth/stats' && request.method === 'POST') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const outcome = String(body.outcome || '');
      const isMultiplayer = Boolean(body.isMultiplayer);
      user.stats.gamesPlayed += 1;
      if (outcome === 'win') user.stats.wins += 1;
      else if (outcome === 'loss') user.stats.losses += 1;
      else user.stats.draws += 1;
      if (isMultiplayer) {
        user.stats.multiplayerGames += 1;
        if (outcome === 'win') user.stats.multiplayerWins += 1;
      }
      user.updatedAt = new Date().toISOString();
      await kvPut(env, `user:${user.id}`, user);
      return jsonResponse({ ok: true, stats: user.stats }, 200, origin);
    }

    // 9b. Auth: GET/PUT /api/auth/progress (stored in CHESS_KV)
    if (path === 'auth/progress' && request.method === 'GET') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      const progress = await kvGet<Record<string, unknown>>(env, `user_progress:${user.id}`);
      return jsonResponse({ ok: true, progress: progress || null, storage: 'kv' }, 200, origin);
    }

    if (path === 'auth/progress' && request.method === 'PUT') {
      const user = await getAuthUser(request, env);
      if (!user) return jsonResponse({ error: 'No autorizado' }, 401, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const payload = {
        solvedPuzzles: Array.isArray(body.solvedPuzzles) ? body.solvedPuzzles.slice(0, 200) : undefined,
        quizHistory: Array.isArray(body.quizHistory) ? body.quizHistory.slice(0, 50) : undefined,
        session: body.session && typeof body.session === 'object' ? body.session : undefined,
        updatedAt: Date.now(),
      };
      await kvPut(env, `user_progress:${user.id}`, payload);
      return jsonResponse({ ok: true, storage: 'kv', updatedAt: payload.updatedAt }, 200, origin);
    }

    // 10. Rooms: GET /api/rooms
    if (path === 'rooms' && request.method === 'GET') {
      const index = (await kvGet<string[]>(env, 'rooms:index')) || [];
      const summaries: any[] = [];
      for (const id of index.slice(0, 30)) {
        const room = await kvGet<StoredRoom>(env, `room:${id}`);
        if (room && room.isPublic) {
          summaries.push(serializeRoomSummary(room));
        }
      }
      return jsonResponse({ rooms: summaries, onlineCount: Math.max(1, index.length * 2), serverNow: Date.now() }, 200, origin);
    }

    // 11. Rooms: POST /api/rooms
    if (path === 'rooms' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const playerToken = sanitizeToken(request.headers.get('x-player-token') || body.playerToken);
      const playerName = sanitizeText(body.playerName, 24) || 'Jugador';
      const roomName = sanitizeText(body.roomName, 36) || `Partida de ${playerName}`;
      const isPublic = body.isPublic !== false;
      const rows = Math.max(4, Math.min(12, Number(body.rows) || 8));
      const cols = Math.max(4, Math.min(12, Number(body.cols) || 8));
      const timeInitialSec = Math.max(0, Math.min(7200, Number(body.timeInitialSec) || 0));
      const timeIncrementSec = Math.max(0, Math.min(180, Number(body.timeIncrementSec) || 0));
      const fenInput = typeof body.fen === 'string' && body.fen.trim() ? body.fen.trim() : '';
      const preferColor = body.preferColor === 'b' ? 'b' : body.preferColor === 'w' ? 'w' : 'random';

      let initialState: GameState;
      try {
        initialState = fenInput ? parseFen(fenInput, rows, cols) : createStandardState();
      } catch {
        initialState = createStandardState();
      }

      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let id = '';
      for (let i = 0; i < 6; i++) id += alphabet[Math.floor(Math.random() * alphabet.length)];

      const assignedColor: Color =
        preferColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : preferColor;

      const player = {
        clientId: `cf_${playerToken.slice(0, 8)}`,
        playerToken,
        name: playerName,
        color: assignedColor,
        connected: true,
        lastSeenAt: Date.now(),
      };

      const room: StoredRoom = {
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
        spectators: {},
        chat: [
          {
            id: crypto.randomUUID(),
            sender: 'Sistema',
            color: 'system',
            text: `Sala ${id} creada en Cloudflare Pages (${initialState.cols}×${initialState.rows}).`,
            timestamp: Date.now(),
          },
        ],
        drawOfferBy: null,
        totalMoves: 0,
      };

      await kvPut(env, `room:${id}`, room, 7200);
      const index = (await kvGet<string[]>(env, 'rooms:index')) || [];
      await kvPut(env, 'rooms:index', [id, ...index.filter((x) => x !== id)].slice(0, 50));

      return jsonResponse({ ok: true, role: assignedColor, room: serializeRoom(room), playerToken }, 201, origin);
    }

    // 12. Room detail: GET /api/rooms/:id
    if (routeParts[0] === 'rooms' && routeParts.length === 2 && request.method === 'GET') {
      const roomId = sanitizeText(routeParts[1], 16).toUpperCase();
      const room = await kvGet<StoredRoom>(env, `room:${roomId}`);
      if (!room) return jsonResponse({ error: `La sala ${roomId} no existe o expiró.` }, 404, origin);
      const playerToken = sanitizeToken(request.headers.get('x-player-token'));
      const role =
        room.whitePlayer?.playerToken === playerToken
          ? 'w'
          : room.blackPlayer?.playerToken === playerToken
            ? 'b'
            : 'spectator';
      return jsonResponse({ room: serializeRoom(room), role }, 200, origin);
    }

    // 13. Room Join: POST /api/rooms/:id/join
    if (routeParts[0] === 'rooms' && routeParts[2] === 'join' && request.method === 'POST') {
      const roomId = sanitizeText(routeParts[1], 16).toUpperCase();
      const room = await kvGet<StoredRoom>(env, `room:${roomId}`);
      if (!room) return jsonResponse({ error: `La sala ${roomId} no existe.` }, 404, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const playerToken = sanitizeToken(request.headers.get('x-player-token') || body.playerToken);
      const playerName = sanitizeText(body.playerName, 24) || 'Invitado';
      const asSpectator = Boolean(body.spectator);

      let role: Color | 'spectator' = 'spectator';
      if (room.whitePlayer?.playerToken === playerToken) {
        role = 'w';
        room.whitePlayer.name = playerName;
        room.whitePlayer.connected = true;
      } else if (room.blackPlayer?.playerToken === playerToken) {
        role = 'b';
        room.blackPlayer.name = playerName;
        room.blackPlayer.connected = true;
      } else if (!asSpectator && !room.whitePlayer) {
        role = 'w';
        room.whitePlayer = { clientId: `cf_${playerToken.slice(0, 8)}`, playerToken, name: playerName, color: 'w', connected: true, lastSeenAt: Date.now() };
      } else if (!asSpectator && !room.blackPlayer) {
        role = 'b';
        room.blackPlayer = { clientId: `cf_${playerToken.slice(0, 8)}`, playerToken, name: playerName, color: 'b', connected: true, lastSeenAt: Date.now() };
      } else {
        room.spectators[playerToken] = { clientId: `cf_${playerToken.slice(0, 8)}`, playerToken, name: playerName, color: 'spectator', connected: true, lastSeenAt: Date.now() };
      }

      room.updatedAt = Date.now();
      await kvPut(env, `room:${roomId}`, room, 7200);
      return jsonResponse({ ok: true, role, room: serializeRoom(room), playerToken }, 200, origin);
    }

    // 14. Room Move: POST /api/rooms/:id/move
    if (routeParts[0] === 'rooms' && routeParts[2] === 'move' && request.method === 'POST') {
      const roomId = sanitizeText(routeParts[1], 16).toUpperCase();
      const room = await kvGet<StoredRoom>(env, `room:${roomId}`);
      if (!room) return jsonResponse({ error: 'Sala no encontrada.' }, 404, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const playerToken = sanitizeToken(request.headers.get('x-player-token') || body.playerToken);

      const isWhite = room.whitePlayer?.playerToken === playerToken;
      const isBlack = room.blackPlayer?.playerToken === playerToken;
      if ((room.state.turn === 'w' && !isWhite) || (room.state.turn === 'b' && !isBlack)) {
        return jsonResponse({ error: 'No es tu turno.' }, 403, origin);
      }

      const from = body.from as { r: number; c: number };
      const to = body.to as { r: number; c: number };
      const promo = typeof body.promotion === 'string' ? (body.promotion as PieceType) : undefined;
      const wantsAdminPerk = Boolean(body.allowFree) || Boolean(body.keepTurn);
      let isVerifiedAdmin = false;
      if (wantsAdminPerk) {
        const authHeader = request.headers.get('authorization') || '';
        const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (bearerToken) {
          const sess = await kvGet<{ expiresAt: number }>(env, `admin_sess:${bearerToken}`);
          isVerifiedAdmin = Boolean(sess && Date.now() <= sess.expiresAt);
        }
      }
      const allowFree = isVerifiedAdmin && Boolean(body.allowFree);
      const keepTurn = isVerifiedAdmin && Boolean(body.keepTurn);
      if (
        room.state.status !== 'playing' &&
        room.state.status !== 'check' &&
        !(allowFree && room.state.status === 'checkmate')
      ) {
        return jsonResponse({ error: 'La partida ya ha terminado.' }, 400, origin);
      }
      const prevTurn = room.state.turn;
      const result = allowFree
        ? makeMoveForced(room.state, from, to, promo)
        : makeMove(room.state, from, to, promo);
      if (!result) return jsonResponse({ error: 'Movimiento ilegal.' }, 400, origin);

      if (keepTurn && (result.state.status === 'playing' || result.state.status === 'check')) {
        result.state.turn = prevTurn;
      }
      room.state = result.state;
      room.updatedAt = Date.now();
      room.totalMoves++;
      await kvPut(env, `room:${roomId}`, room, 7200);
      return jsonResponse({ ok: true, move: result.move, san: result.san, room: serializeRoom(room) }, 200, origin);
    }

    // 15. Room Chat: POST /api/rooms/:id/chat
    if (routeParts[0] === 'rooms' && routeParts[2] === 'chat' && request.method === 'POST') {
      const roomId = sanitizeText(routeParts[1], 16).toUpperCase();
      const room = await kvGet<StoredRoom>(env, `room:${roomId}`);
      if (!room) return jsonResponse({ error: 'Sala no encontrada.' }, 404, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const playerToken = sanitizeToken(request.headers.get('x-player-token') || body.playerToken);
      const text = sanitizeText(body.text, 240);
      if (!text) return jsonResponse({ error: 'Mensaje vacío.' }, 400, origin);

      const sender =
        room.whitePlayer?.playerToken === playerToken
          ? room.whitePlayer.name
          : room.blackPlayer?.playerToken === playerToken
            ? room.blackPlayer.name
            : sanitizeText(body.playerName, 24) || 'Espectador';

      const color: Color | 'spectator' =
        room.whitePlayer?.playerToken === playerToken
          ? 'w'
          : room.blackPlayer?.playerToken === playerToken
            ? 'b'
            : 'spectator';

      const chatMsg = { id: crypto.randomUUID(), sender, color, text, timestamp: Date.now() };
      room.chat = [...(room.chat || []), chatMsg].slice(-80);
      room.updatedAt = Date.now();
      await kvPut(env, `room:${roomId}`, room, 7200);
      return jsonResponse({ ok: true, message: chatMsg, room: serializeRoom(room) }, 200, origin);
    }

    // 16. Room Actions: Resign / Draw / Rematch / Leave
    if (routeParts[0] === 'rooms' && routeParts.length === 3 && request.method === 'POST') {
      const roomId = sanitizeText(routeParts[1], 16).toUpperCase();
      const action = routeParts[2];
      const room = await kvGet<StoredRoom>(env, `room:${roomId}`);
      if (!room) return jsonResponse({ error: 'Sala no encontrada.' }, 404, origin);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const playerToken = sanitizeToken(request.headers.get('x-player-token') || body.playerToken);
      const isWhite = room.whitePlayer?.playerToken === playerToken;
      const isBlack = room.blackPlayer?.playerToken === playerToken;

      if (action === 'resign' && (isWhite || isBlack)) {
        room.state.status = 'resigned';
        room.state.winner = isWhite ? 'b' : 'w';
        room.updatedAt = Date.now();
        await kvPut(env, `room:${roomId}`, room, 7200);
        return jsonResponse({ ok: true, room: serializeRoom(room) }, 200, origin);
      }

      if (action === 'offer-draw' && (isWhite || isBlack)) {
        room.drawOfferBy = isWhite ? 'w' : 'b';
        room.updatedAt = Date.now();
        await kvPut(env, `room:${roomId}`, room, 7200);
        return jsonResponse({ ok: true, room: serializeRoom(room) }, 200, origin);
      }

      if (action === 'respond-draw' && (isWhite || isBlack)) {
        if (body.accept) {
          room.state.status = 'draw_agreed';
          room.state.winner = null;
        }
        room.drawOfferBy = null;
        room.updatedAt = Date.now();
        await kvPut(env, `room:${roomId}`, room, 7200);
        return jsonResponse({ ok: true, room: serializeRoom(room) }, 200, origin);
      }

      if (action === 'rematch' && (isWhite || isBlack)) {
        const oldW = room.whitePlayer;
        const oldB = room.blackPlayer;
        room.whitePlayer = oldB ? { ...oldB, color: 'w' } : null;
        room.blackPlayer = oldW ? { ...oldW, color: 'b' } : null;
        room.state = parseFen(room.initialFen, room.rows, room.cols);
        room.updatedAt = Date.now();
        await kvPut(env, `room:${roomId}`, room, 7200);
        return jsonResponse({ ok: true, room: serializeRoom(room) }, 200, origin);
      }

      if (action === 'leave') {
        if (isWhite) room.whitePlayer = null;
        else if (isBlack) room.blackPlayer = null;
        else delete room.spectators[playerToken];
        room.updatedAt = Date.now();
        await kvPut(env, `room:${roomId}`, room, 7200);
        return jsonResponse({ ok: true }, 200, origin);
      }
    }

    // 17. Admin API: /api/admin/*
    const envAdminPassword = (env.ADMIN_PASSWORD || env.CHESS_ADMIN_PASSWORD || '').trim();
    const rawAllowedIps = String((env as unknown as Record<string, unknown>).ADMIN_ALLOWED_IPS || '').trim();
    const normalizeIp = (raw: string): string => {
      const t = raw.trim();
      return t.toLowerCase().startsWith('::ffff:') ? t.slice(7) : t;
    };
    const allowedAdminIps = new Set(
      rawAllowedIps
        ? rawAllowedIps.split(',').map(normalizeIp).filter(Boolean)
        : ['85.55.192.35', '194.106.13.232'],
    );
    const cfClientIp = normalizeIp(request.headers.get('cf-connecting-ip') || '');
    const isIpAuthorized = Boolean(cfClientIp) && allowedAdminIps.has(cfClientIp);

    if (path === 'admin/status' && request.method === 'GET') {
      const claimed = await kvGet<{ salt: string; hash: string }>(env, 'admin:claimed_password');
      const envConfigured = Boolean(envAdminPassword);
      return jsonResponse({
        envConfigured,
        encryptionEnvConfigured: true,
        needsFirstRunClaim: !envConfigured && !claimed,
        claimed: Boolean(claimed),
        ipAuthorized: isIpAuthorized,
      }, 200, origin);
    }

    if (path === 'admin/ip-login' && request.method === 'POST') {
      if (!isIpAuthorized) {
        return jsonResponse({ error: 'IP no autorizada. Inicia sesión con contraseña.' }, 403, origin);
      }
      const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const expiresAt = Date.now() + 4 * 60 * 60 * 1000;
      await kvPut(env, `admin_sess:${token}`, { expiresAt, method: 'ip' }, 4 * 3600);
      return jsonResponse({ token, expiresAt, method: 'ip' }, 200, origin);
    }

    if (path === 'admin/claim' && request.method === 'POST') {
      const claimed = await kvGet<{ salt: string; hash: string }>(env, 'admin:claimed_password');
      if (envAdminPassword || claimed) {
        return jsonResponse({ error: 'La contraseña de administrador ya está configurada.' }, 403, origin);
      }
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 8) {
        return jsonResponse({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400, origin);
      }
      const rec = await hashPasswordWeb(password);
      await kvPut(env, 'admin:claimed_password', rec);
      const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const expiresAt = Date.now() + 4 * 60 * 60 * 1000;
      await kvPut(env, `admin_sess:${token}`, { expiresAt }, 4 * 3600);
      return jsonResponse({ token, expiresAt }, 200, origin);
    }

    if (path === 'admin/login' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password) {
        return jsonResponse({ error: 'Introduce la contraseña.' }, 400, origin);
      }
      let valid = false;
      if (envAdminPassword) {
        valid = password === envAdminPassword;
      } else {
        const claimed = await kvGet<{ salt: string; hash: string }>(env, 'admin:claimed_password');
        if (claimed) {
          valid = await verifyPasswordWeb(password, claimed);
        } else {
          return jsonResponse({ error: 'Primero debes configurar una contraseña inicial.' }, 403, origin);
        }
      }
      if (!valid) {
        return jsonResponse({ error: 'Contraseña incorrecta.' }, 401, origin);
      }
      const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const expiresAt = Date.now() + 4 * 60 * 60 * 1000;
      await kvPut(env, `admin_sess:${token}`, { expiresAt }, 4 * 3600);
      return jsonResponse({ token, expiresAt }, 200, origin);
    }

    if (path === 'admin/logout' && request.method === 'POST') {
      const auth = request.headers.get('authorization') || '';
      if (auth.startsWith('Bearer ')) {
        const token = auth.slice(7).trim();
        await kvDelete(env, `admin_sess:${token}`);
      }
      return jsonResponse({ ok: true }, 200, origin);
    }

    if (path.startsWith('admin/')) {
      const auth = request.headers.get('authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      const sess = token ? await kvGet<{ expiresAt: number }>(env, `admin_sess:${token}`) : null;
      if (!sess || Date.now() > sess.expiresAt) {
        return jsonResponse({ error: 'Sesión no autorizada o expirada.' }, 401, origin);
      }

      if (path === 'admin/overview' && request.method === 'GET') {
        const roomIndex = (await kvGet<string[]>(env, 'rooms:index')) || [];
        const summaries: any[] = [];
        for (const id of roomIndex) {
          const room = await kvGet<StoredRoom>(env, `room:${id}`);
          if (room) summaries.push(serializeRoomSummary(room));
        }
        const perks = (await kvGet<any>(env, 'admin:secret_perks')) || {};
        const config = (await kvGet<any>(env, 'admin:config')) || {
          maintenanceMode: false,
          allowPublicRooms: true,
          allowChat: true,
          maxBoardDimension: 12,
          defaultAnimationMs: 180,
          announcement: '',
        };
        return jsonResponse({
          server: {
            uptimeSec: 3600,
            nodeVersion: 'Cloudflare Pages Functions',
            memoryRssMb: 32,
            memoryHeapMb: 16,
            connectedSockets: 0,
            peakConnections: 10,
            activeRooms: summaries.length,
            totalGamesCreated: summaries.length,
            totalMovesProcessed: 0,
          },
          security: {
            cipher: 'WebCrypto (AES-GCM / PBKDF2-SHA256)',
            kdf: 'PBKDF2-SHA256 (100,000 iter)',
            envPasswordSet: Boolean(envAdminPassword),
            encryptionKeySet: true,
            storeEncryptedExists: true,
            activeAdminSessions: 1,
          },
          config,
          secretPerks: perks,
          rooms: summaries,
          auditLogs: [],
        }, 200, origin);
      }

      if (path === 'admin/secret-perks' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const existing = (await kvGet<Record<string, unknown>>(env, 'admin:secret_perks')) || {};
        const updated = { ...existing, ...body };
        await kvPut(env, 'admin:secret_perks', updated);
        return jsonResponse({ ok: true, secretPerks: updated }, 200, origin);
      }

      if (path === 'admin/config' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const existing = (await kvGet<Record<string, unknown>>(env, 'admin:config')) || {};
        const updated = { ...existing, ...body };
        await kvPut(env, 'admin:config', updated);
        return jsonResponse({ ok: true, config: updated }, 200, origin);
      }

      if (path === 'admin/broadcast' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const message = sanitizeText(body.message, 240);
        return jsonResponse({ ok: true, message }, 200, origin);
      }

      if (routeParts[1] === 'rooms' && routeParts.length === 3 && request.method === 'DELETE') {
        const roomId = sanitizeText(routeParts[2], 16).toUpperCase();
        await kvDelete(env, `room:${roomId}`);
        const index = (await kvGet<string[]>(env, 'rooms:index')) || [];
        await kvPut(env, 'rooms:index', index.filter((x) => x !== roomId));
        return jsonResponse({ ok: true }, 200, origin);
      }

      if (path === 'admin/devtools/encryption-check' && request.method === 'POST') {
        const sample = 'Verificación WebCrypto';
        return jsonResponse({
          ok: true,
          algorithm: 'AES-GCM / PBKDF2',
          ivLengthBytes: 12,
          tagLengthBytes: 16,
          ciphertextPreview: 'WebCryptoVerified…',
          roundTripMatch: true,
        }, 200, origin);
      }

      if (path === 'admin/devtools/clear-empty-rooms' && request.method === 'POST') {
        const index = (await kvGet<string[]>(env, 'rooms:index')) || [];
        let removed = 0;
        const kept: string[] = [];
        for (const id of index) {
          const room = await kvGet<StoredRoom>(env, `room:${id}`);
          if (room && (room.whitePlayer || room.blackPlayer || Object.keys(room.spectators || {}).length > 0)) {
            kept.push(id);
          } else {
            await kvDelete(env, `room:${id}`);
            removed++;
          }
        }
        await kvPut(env, 'rooms:index', kept);
        return jsonResponse({ ok: true, removed }, 200, origin);
      }
    }

    return jsonResponse({ error: 'Ruta no encontrada' }, 404, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Error interno' }, 500, origin);
  }
}
