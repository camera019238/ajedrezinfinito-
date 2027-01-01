import { GoogleGenAI } from '@google/genai';

export async function buildCommentaryCacheKey(input: ChessCommentaryRequest): Promise<string> {
  const normalized = JSON.stringify({
    fen: (input.fen || '').trim(),
    rows: Math.max(4, Math.min(16, Number(input.rows) || 8)),
    cols: Math.max(4, Math.min(16, Number(input.cols) || 8)),
    mode: input.mode === 'move' || input.playedMoveSan ? 'move' : 'position',
    playedMoveSan: (input.playedMoveSan || '').trim(),
    lastMoveSan: (input.lastMoveSan || '').trim(),
    classification: (input.classification || '').trim(),
    bestMoveSan: (input.bestMoveSan || '').trim(),
  });
  const enc = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `commentary:${hex}`;
}

export interface ChessCommentaryRequest {
  fen: string;
  force?: boolean;
  rows?: number;
  cols?: number;
  lastMoveSan?: string;
  playedMoveSan?: string;
  bestMoveSan?: string;
  evalCp?: number | null;
  evalBefore?: number | null;
  evalAfter?: number | null;
  mate?: number | null;
  pvSan?: string[];
  openingName?: string;
  phase?: string;
  classification?: string;
  accuracy?: number | null;
  mode?: 'position' | 'move';
}

export interface ChessCommentaryResult {
  headline: string;
  comment: string;
  plan: string;
  tone: 'positive' | 'warning' | 'neutral' | 'critical';
}

export class CommentaryError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'COMMENTARY_ERROR') {
    super(message);
    this.name = 'CommentaryError';
    this.status = status;
    this.code = code;
  }
}

export const COMMENTARY_MODEL = 'gemini-3.5-flash-lite';

interface CommentaryModelSpec {
  model: string;
  thinkingLevel: 'minimal' | 'low';
}

const COMMENTARY_MODEL_CHAIN: readonly CommentaryModelSpec[] = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  { model: 'gemini-helium', thinkingLevel: 'minimal' },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'low' },
];

function shouldFallbackToNextModel(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const upper = msg.toUpperCase();
  // Never switch models for an invalid/unauthorized API key
  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED')
  ) {
    return false;
  }
  const status =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 0;
  if (status === 401 || status === 403) return false;
  if (
    status === 404 ||
    status === 429 ||
    status === 408 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('OVERLOADED') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('NOT_FOUND') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('INTERNAL') ||
    upper.includes('TIMEOUT') ||
    upper.includes('FETCH FAILED') ||
    upper.includes('NETWORK')
  ) {
    return true;
  }
  // Default to falling back on other transient/unknown upstream errors
  return status !== 400;
}

async function runJsonInteractionWithFallback<T>(
  ai: GoogleGenAI,
  params: {
    input: string;
    systemInstruction: string;
    schema: Record<string, unknown>;
    emptyMessage: string;
    invalidJsonMessage: string;
  },
): Promise<{ parsed: T; modelUsed: string }> {
  let lastError: unknown = null;

  for (let i = 0; i < COMMENTARY_MODEL_CHAIN.length; i++) {
    const spec = COMMENTARY_MODEL_CHAIN[i];
    const hasNext = i < COMMENTARY_MODEL_CHAIN.length - 1;
    try {
      const interaction = await ai.interactions.create({
        model: spec.model,
        input: params.input,
        system_instruction: params.systemInstruction,
        generation_config: { thinking_level: spec.thinkingLevel },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
      });
      const rawText = (interaction.output_text ?? '').trim();
      if (!rawText) {
        if (hasNext) continue;
        throw new CommentaryError(params.emptyMessage, 502, 'EMPTY_RESPONSE');
      }
      try {
        const parsed = JSON.parse(rawText) as T;
        return { parsed, modelUsed: spec.model };
      } catch {
        if (hasNext) continue;
        throw new CommentaryError(params.invalidJsonMessage, 502, 'INVALID_JSON');
      }
    } catch (err) {
      if (err instanceof CommentaryError) throw err;
      lastError = err;
      if (hasNext && shouldFallbackToNextModel(err)) {
        await new Promise((r) => setTimeout(r, 150 * (i + 1)));
        continue;
      }
      throw mapUpstreamError(err);
    }
  }

  throw mapUpstreamError(lastError);
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function formatEvalLabel(evalCp?: number | null, mate?: number | null): string {
  if (typeof mate === 'number' && Number.isFinite(mate) && mate !== 0) {
    return mate > 0 ? `Mate en ${mate} para blancas` : `Mate en ${Math.abs(mate)} para negras`;
  }
  if (typeof evalCp !== 'number' || !Number.isFinite(evalCp)) {
    return 'Sin evaluación exacta';
  }
  const pawns = (evalCp / 100).toFixed(2);
  if (evalCp > 15) return `+${pawns} (ventaja de blancas)`;
  if (evalCp < -15) return `${pawns} (ventaja de negras)`;
  return `${pawns} (igualado)`;
}

function isPlaceholderKey(key: string): boolean {
  const k = key.trim();
  return !k || k === 'MY_GEMINI_API_KEY' || k.startsWith('YOUR_') || k.length < 12;
}

function buildUserPrompt(req: ChessCommentaryRequest): string {
  const fen = sanitizeString(req.fen, 500);
  const rows = Math.max(4, Math.min(16, Number(req.rows) || 8));
  const cols = Math.max(4, Math.min(16, Number(req.cols) || 8));
  const turn = fen.split(/\s+/)[1] === 'b' ? 'Negras' : 'Blancas';
  const lines: string[] = [
    `Tablero: ${cols}x${rows}`,
    `FEN: ${fen}`,
    `Turno: ${turn}`,
  ];

  if (req.openingName) {
    lines.push(`Apertura: ${sanitizeString(req.openingName, 120)}`);
  }
  if (req.phase) {
    lines.push(`Fase: ${sanitizeString(req.phase, 40)}`);
  }

  if (req.mode === 'move' || req.playedMoveSan) {
    if (req.playedMoveSan) lines.push(`Jugada analizada: ${sanitizeString(req.playedMoveSan, 24)}`);
    if (req.classification) lines.push(`Clasificación del motor: ${sanitizeString(req.classification, 32)}`);
    if (typeof req.accuracy === 'number' && Number.isFinite(req.accuracy)) {
      lines.push(`Precisión estimada: ${req.accuracy.toFixed(0)}%`);
    }
    if (typeof req.evalBefore === 'number' || typeof req.evalAfter === 'number') {
      lines.push(
        `Evaluación: ${formatEvalLabel(req.evalBefore, null)} -> ${formatEvalLabel(req.evalAfter, req.mate)}`,
      );
    } else {
      lines.push(`Evaluación: ${formatEvalLabel(req.evalCp, req.mate)}`);
    }
    if (req.bestMoveSan) lines.push(`Mejor jugada del motor: ${sanitizeString(req.bestMoveSan, 24)}`);
  } else {
    if (req.lastMoveSan) lines.push(`Última jugada: ${sanitizeString(req.lastMoveSan, 24)}`);
    lines.push(`Evaluación actual: ${formatEvalLabel(req.evalCp, req.mate)}`);
  }

  if (Array.isArray(req.pvSan) && req.pvSan.length > 0) {
    const pv = req.pvSan
      .slice(0, 8)
      .map((s) => sanitizeString(s, 16))
      .filter(Boolean)
      .join(' ');
    if (pv) lines.push(`Línea principal del motor: ${pv}`);
  }

  lines.push(
    req.mode === 'move' || req.playedMoveSan
      ? 'Genera un comentario de entrenador claro y útil sobre esa jugada.'
      : 'Genera un comentario de entrenador claro y útil sobre la posición actual.',
  );

  return lines.join('\n');
}

function mapUpstreamError(err: unknown): CommentaryError {
  const msg = err instanceof Error ? err.message : String(err ?? 'Error desconocido');
  const statusMaybe =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;

  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || statusMaybe === 403) {
    return new CommentaryError(
      'La clave del servicio de comentarios no es válida o no tiene permisos. Revísala en Settings > Secrets.',
      403,
      'API_KEY_INVALID',
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || statusMaybe === 429) {
    return new CommentaryError(
      'Se alcanzó el límite temporal de solicitudes para generar comentarios. Inténtalo en unos segundos.',
      429,
      'RATE_LIMITED',
    );
  }
  if (msg.includes('NOT_FOUND') || statusMaybe === 404) {
    return new CommentaryError(
      'El modelo de comentarios configurado no está disponible en este momento.',
      404,
      'MODEL_NOT_FOUND',
    );
  }
  return new CommentaryError(
    'No se pudo generar el comentario en este momento.',
    statusMaybe >= 400 && statusMaybe < 600 ? statusMaybe : 502,
    'UPSTREAM_ERROR',
  );
}

export async function generateChessCommentary(
  apiKeyRaw: string | undefined,
  input: ChessCommentaryRequest,
): Promise<{ model: string; source: 'gemini-api'; commentary: ChessCommentaryResult }> {
  const apiKey = (apiKeyRaw || '').trim();
  if (isPlaceholderKey(apiKey)) {
    throw new CommentaryError(
      'Falta configurar la clave de API del servidor (GEMINI_API_KEY) en Settings > Secrets para generar comentarios.',
      503,
      'MISSING_API_KEY',
    );
  }

  const fen = sanitizeString(input.fen, 500);
  if (!fen) {
    throw new CommentaryError('FEN inválido para generar el comentario.', 400, 'INVALID_FEN');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction = [
    'Eres un entrenador de ajedrez en español para Ajedrez Infinito.',
    'Da comentarios MUY breves, claros y directos sin inventar jugadas.',
    'Si el tablero no es 8x8, ten en cuenta sus dimensiones.',
    'Sin emojis y estrictamente conciso:',
    '- headline: título corto (2 a 4 palabras).',
    '- comment: 1 sola frase breve (máximo 18 palabras) sobre la jugada o posición.',
    '- plan: 1 idea muy corta (máximo 12 palabras) con el siguiente paso.',
    '- tone: "positive", "warning", "critical" o "neutral".',
  ].join('\n');

  const { parsed, modelUsed } = await runJsonInteractionWithFallback<Partial<ChessCommentaryResult>>(ai, {
    input: buildUserPrompt(input),
    systemInstruction,
    schema: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        comment: { type: 'string' },
        plan: { type: 'string' },
        tone: {
          type: 'string',
          enum: ['positive', 'warning', 'neutral', 'critical'],
        },
      },
      required: ['headline', 'comment', 'plan', 'tone'],
    },
    emptyMessage: 'La API no devolvió ningún comentario.',
    invalidJsonMessage: 'La respuesta del servicio no tuvo un formato válido.',
  });

  const allowedTones = new Set(['positive', 'warning', 'neutral', 'critical']);
  const tone =
    typeof parsed.tone === 'string' && allowedTones.has(parsed.tone)
      ? (parsed.tone as ChessCommentaryResult['tone'])
      : 'neutral';

  const commentary: ChessCommentaryResult = {
    headline: sanitizeString(parsed.headline, 64) || 'Análisis breve',
    comment: sanitizeString(parsed.comment, 220) || 'Revisa la mejor línea del motor.',
    plan: sanitizeString(parsed.plan, 130) || 'Mejora la actividad de tus piezas.',
    tone,
  };

  return {
    model: modelUsed,
    source: 'gemini-api',
    commentary,
  };
}

export interface BatchMoveCommentaryInput extends ChessCommentaryRequest {
  ply: number;
}

const BATCH_CHUNK_SIZE = 8;
const BATCH_MAX_CONCURRENCY = 5;

function compactEvalShort(evalCp?: number | null, mate?: number | null): string {
  if (typeof mate === 'number' && Number.isFinite(mate) && mate !== 0) {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (typeof evalCp !== 'number' || !Number.isFinite(evalCp)) return '?';
  const pawns = (evalCp / 100).toFixed(1);
  return evalCp > 0 ? `+${pawns}` : pawns;
}

function compactFenBoardAndTurn(fen: string): string {
  const parts = sanitizeString(fen, 160).split(/\s+/);
  return parts.length >= 2 ? `${parts[0]} ${parts[1]}` : parts[0] || '';
}

export async function generateBatchChessCommentary(
  apiKeyRaw: string | undefined,
  inputs: BatchMoveCommentaryInput[],
): Promise<{ model: string; source: 'gemini-api'; byPly: Record<number, ChessCommentaryResult> }> {
  const apiKey = (apiKeyRaw || '').trim();
  if (isPlaceholderKey(apiKey)) {
    throw new CommentaryError(
      'Falta configurar la clave de API del servidor (GEMINI_API_KEY) en Settings > Secrets para generar comentarios.',
      503,
      'MISSING_API_KEY',
    );
  }

  if (!Array.isArray(inputs) || inputs.length === 0) {
    return { model: COMMENTARY_MODEL, source: 'gemini-api', byPly: {} };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction = [
    'Entrenador de ajedrez en español (Ajedrez Infinito).',
    'Devuelve 1 comentario MUY breve por cada jugada manteniendo exactamente "ply".',
    'Respeta la evaluación y mejor jugada del motor. Sin emojis.',
    '- headline: 2-4 palabras.',
    '- comment: 1 frase (máx 15 palabras).',
    '- plan: 1 idea (máx 9 palabras).',
    '- tone: "positive"|"warning"|"critical"|"neutral".',
  ].join('\n');

  const chunks: BatchMoveCommentaryInput[][] = [];
  for (let i = 0; i < inputs.length; i += BATCH_CHUNK_SIZE) {
    chunks.push(inputs.slice(i, i + BATCH_CHUNK_SIZE));
  }

  const allowedTones = new Set(['positive', 'warning', 'neutral', 'critical']);
  const byPly: Record<number, ChessCommentaryResult> = {};
  const modelsUsed = new Set<string>();

  const runChunk = async (chunk: BatchMoveCommentaryInput[]) => {
    const compactPayload = chunk.map((m) => ({
      ply: m.ply,
      san: sanitizeString(m.playedMoveSan || m.lastMoveSan || '', 18),
      c: sanitizeString(m.classification || '', 20),
      e: `${compactEvalShort(m.evalBefore, null)}->${compactEvalShort(m.evalAfter ?? m.evalCp ?? null, m.mate ?? null)}`,
      best: sanitizeString(m.bestMoveSan || '', 18),
      pv: Array.isArray(m.pvSan) ? m.pvSan.slice(0, 3).map((s) => sanitizeString(s, 12)).join(' ') : '',
      fen: compactFenBoardAndTurn(m.fen),
    }));

    const { parsed, modelUsed } = await runJsonInteractionWithFallback<{
      items?: Array<Partial<ChessCommentaryResult> & { ply?: unknown }>;
    }>(ai, {
      input: JSON.stringify(compactPayload),
      systemInstruction,
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                ply: { type: 'integer' },
                headline: { type: 'string' },
                comment: { type: 'string' },
                plan: { type: 'string' },
                tone: {
                  type: 'string',
                  enum: ['positive', 'warning', 'neutral', 'critical'],
                },
              },
              required: ['ply', 'headline', 'comment', 'plan', 'tone'],
            },
          },
        },
        required: ['items'],
      },
      emptyMessage: 'La API no devolvió comentarios para el lote.',
      invalidJsonMessage: 'La respuesta del lote no tuvo un formato válido.',
    });
    modelsUsed.add(modelUsed);

    for (const item of parsed.items ?? []) {
      const ply = Number(item.ply);
      if (!Number.isFinite(ply)) continue;
      const tone =
        typeof item.tone === 'string' && allowedTones.has(item.tone)
          ? (item.tone as ChessCommentaryResult['tone'])
          : 'neutral';
      byPly[ply] = {
        headline: sanitizeString(item.headline, 64) || 'Análisis breve',
        comment: sanitizeString(item.comment, 220) || 'Revisa la mejor línea.',
        plan: sanitizeString(item.plan, 130) || 'Mantén tus piezas activas.',
        tone,
      };
    }
  };

  let cursor = 0;
  const workerCount = Math.min(BATCH_MAX_CONCURRENCY, chunks.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < chunks.length) {
      const idx = cursor++;
      await runChunk(chunks[idx]);
    }
  });
  await Promise.all(workers);

  const modelSummary = modelsUsed.size > 0 ? Array.from(modelsUsed).join(',') : COMMENTARY_MODEL;

  return {
    model: modelSummary,
    source: 'gemini-api',
    byPly,
  };
}

export interface GameEloRatingRequest {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteAcpl: number;
  blackAcpl: number;
  whiteMaxLoss?: number;
  blackMaxLoss?: number;
  totalMoves: number;
  openingName?: string | null;
  counts?: {
    w?: Record<string, number>;
    b?: Record<string, number>;
  };
  movesSample?: string;
}

export interface GameEloRatingResult {
  whiteElo: number;
  blackElo: number;
  summary: string;
}

export async function buildRatingCacheKey(input: GameEloRatingRequest): Promise<string> {
  const normalized = JSON.stringify({
    wAcc: Math.round((Number(input.whiteAccuracy) || 0) * 10) / 10,
    bAcc: Math.round((Number(input.blackAccuracy) || 0) * 10) / 10,
    wAcpl: Math.round(Number(input.whiteAcpl) || 0),
    bAcpl: Math.round(Number(input.blackAcpl) || 0),
    wMax: Math.round(Number(input.whiteMaxLoss) || 0),
    bMax: Math.round(Number(input.blackMaxLoss) || 0),
    n: Math.max(0, Math.round(Number(input.totalMoves) || 0)),
    counts: input.counts ?? null,
    sample: (input.movesSample || '').trim().slice(0, 220),
  });
  const enc = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `rating:${hex}`;
}

export async function generateGameEloRating(
  apiKey: string | undefined,
  req: GameEloRatingRequest,
): Promise<{ rating: GameEloRatingResult; model: string; source: 'gemini-api' }> {
  if (!apiKey || isPlaceholderKey(apiKey)) {
    throw new CommentaryError(
      'Falta configurar GEMINI_API_KEY en Settings > Secrets para estimar el Elo con IA.',
      503,
      'MISSING_API_KEY',
    );
  }

  const ai = new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const compactCounts = (side?: Record<string, number>) => {
    if (!side) return 'N/D';
    return Object.entries(side)
      .filter(([, v]) => Number(v) > 0)
      .map(([k, v]) => `${k}:${v}`)
      .join(', ') || 'N/D';
  };

  const lines = [
    `Jugadas totales: ${Math.max(1, Math.round(Number(req.totalMoves) || 1))}`,
    req.openingName ? `Apertura: ${sanitizeString(req.openingName, 80)}` : null,
    `Blancas: precisión=${Number(req.whiteAccuracy || 0).toFixed(1)}%, ACPL=${Math.round(Number(req.whiteAcpl) || 0)}, pérdidaMáx=${Math.round(Number(req.whiteMaxLoss) || 0)}, tipos=[${compactCounts(req.counts?.w)}]`,
    `Negras: precisión=${Number(req.blackAccuracy || 0).toFixed(1)}%, ACPL=${Math.round(Number(req.blackAcpl) || 0)}, pérdidaMáx=${Math.round(Number(req.blackMaxLoss) || 0)}, tipos=[${compactCounts(req.counts?.b)}]`,
    req.movesSample ? `Muestra PGN: ${sanitizeString(req.movesSample, 260)}` : null,
  ].filter(Boolean);

  const systemInstruction =
    'Eres un árbitro y evaluador FIDE de ajedrez. Estima el rendimiento Elo (entre 350 y 2950, redondeado a múltiplos de 10) de Blancas y Negras según su precisión, ACPL, tipos de jugadas, errores graves y calidad de la partida. Responde SOLO en JSON válido. El campo summary debe ser una frase breve en español (máx 110 caracteres) sin emojis.';

  const { parsed, modelUsed } = await runJsonInteractionWithFallback<{
    whiteElo?: number;
    blackElo?: number;
    summary?: string;
  }>(ai, {
    input: lines.join('\n'),
    systemInstruction,
    schema: {
      type: 'object',
      properties: {
        whiteElo: { type: 'number' },
        blackElo: { type: 'number' },
        summary: { type: 'string' },
      },
      required: ['whiteElo', 'blackElo', 'summary'],
    },
    emptyMessage: 'La API no devolvió una estimación de Elo.',
    invalidJsonMessage: 'La estimación de Elo no tuvo un formato válido.',
  });

  const clampElo = (val: unknown): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(300, Math.min(3000, Math.round(n / 10) * 10));
  };

  const whiteElo = clampElo(parsed.whiteElo);
  const blackElo = clampElo(parsed.blackElo);
  if (whiteElo <= 0 || blackElo <= 0) {
    throw new CommentaryError('La API devolvió un Elo inválido.', 502, 'INVALID_RATING');
  }

  return {
    rating: {
      whiteElo,
      blackElo,
      summary: sanitizeString(parsed.summary, 140) || 'Evaluación de rendimiento generada por IA.',
    },
    model: modelUsed,
    source: 'gemini-api',
  };
}

export interface AinfMoveAnalysisItem {
  ply: number;
  classification:
    | 'brillante'
    | 'excelente'
    | 'mejor'
    | 'libro'
    | 'buena'
    | 'imprecision'
    | 'error'
    | 'grave'
    | 'unica';
  headline: string;
  comment: string;
  plan: string;
  tone: 'positive' | 'warning' | 'neutral' | 'critical';
}

export interface AinfAnalysisResult {
  whiteElo: number;
  blackElo: number;
  overallSummary: string;
  strengths: string[];
  weaknesses: string[];
  moveAnalyses: AinfMoveAnalysisItem[];
}

export async function buildAinfCacheKey(ainfText: string): Promise<string> {
  const enc = new TextEncoder().encode((ainfText || '').trim().slice(0, 60000));
  const digest = await crypto.subtle.digest('SHA-256', enc);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `ainf:${hex}`;
}

export async function analyzeAinfWithGemini(
  apiKey: string | undefined,
  ainfText: string,
): Promise<{ analysis: AinfAnalysisResult; model: string; source: 'gemini-api' }> {
  if (!apiKey || isPlaceholderKey(apiKey)) {
    throw new CommentaryError(
      'Falta configurar GEMINI_API_KEY en Settings > Secrets para analizar archivos .ainf con IA.',
      503,
      'MISSING_API_KEY',
    );
  }
  const cleaned = (ainfText || '').trim();
  if (!cleaned) {
    throw new CommentaryError('El contenido .ainf está vacío.', 400, 'EMPTY_AINF');
  }

  // Extract compact summary + moves ledger (skip verbose duplicated JSON if huge)
  const jsonIdx = cleaned.indexOf('[API_JSON]');
  const compactLedger = (jsonIdx > 0 ? cleaned.slice(0, jsonIdx) : cleaned).trim().slice(0, 18000);

  const ai = new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction =
    'Eres un entrenador Gran Maestro FIDE de ajedrez. Analizas un archivo .ainf (formato detallado de Ajedrez Infinito). Los 6 primeros medios movimientos (ply 1..6) deben clasificarse como "libro" salvo que haya jaque mate. Evalúa el rendimiento Elo REAL (350..2950, múltiplo de 10) de Blancas y Negras y analiza EXCLUSIVAMENTE las jugadas del archivo devolviendo una valoración clara y concisa en español (sin emojis). Clasificaciones válidas: brillante, excelente, mejor, libro, buena, imprecision, error, grave, unica. Responde SOLO en JSON válido.';

  const { parsed, modelUsed } = await runJsonInteractionWithFallback<{
    whiteElo?: number;
    blackElo?: number;
    overallSummary?: string;
    strengths?: string[];
    weaknesses?: string[];
    moveAnalyses?: Array<{
      ply?: number;
      classification?: string;
      headline?: string;
      comment?: string;
      plan?: string;
      tone?: string;
    }>;
  }>(ai, {
    input: compactLedger,
    systemInstruction,
    schema: {
      type: 'object',
      properties: {
        whiteElo: { type: 'number' },
        blackElo: { type: 'number' },
        overallSummary: { type: 'string' },
        strengths: { type: 'array', items: { type: 'string' } },
        weaknesses: { type: 'array', items: { type: 'string' } },
        moveAnalyses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ply: { type: 'number' },
              classification: {
                type: 'string',
                enum: [
                  'brillante',
                  'excelente',
                  'mejor',
                  'libro',
                  'buena',
                  'imprecision',
                  'error',
                  'grave',
                  'unica',
                ],
              },
              headline: { type: 'string' },
              comment: { type: 'string' },
              plan: { type: 'string' },
              tone: {
                type: 'string',
                enum: ['positive', 'warning', 'neutral', 'critical'],
              },
            },
            required: ['ply', 'classification', 'headline', 'comment', 'plan', 'tone'],
          },
        },
      },
      required: ['whiteElo', 'blackElo', 'overallSummary', 'strengths', 'weaknesses', 'moveAnalyses'],
    },
    emptyMessage: 'La API no devolvió análisis para el archivo .ainf.',
    invalidJsonMessage: 'El análisis del archivo .ainf no tuvo un formato válido.',
  });

  const allowedClasses = new Set<AinfMoveAnalysisItem['classification']>([
    'brillante',
    'excelente',
    'mejor',
    'libro',
    'buena',
    'imprecision',
    'error',
    'grave',
    'unica',
  ]);
  const allowedTones = new Set<AinfMoveAnalysisItem['tone']>([
    'positive',
    'warning',
    'neutral',
    'critical',
  ]);

  const clampElo = (val: unknown): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(300, Math.min(3000, Math.round(n / 10) * 10));
  };

  const moveAnalyses: AinfMoveAnalysisItem[] = (parsed.moveAnalyses ?? [])
    .map((m) => {
      const ply = Number(m.ply);
      if (!Number.isFinite(ply) || ply < 1) return null;
      const cls =
        typeof m.classification === 'string' &&
        allowedClasses.has(m.classification as AinfMoveAnalysisItem['classification'])
          ? (m.classification as AinfMoveAnalysisItem['classification'])
          : 'buena';
      const tone =
        typeof m.tone === 'string' && allowedTones.has(m.tone as AinfMoveAnalysisItem['tone'])
          ? (m.tone as AinfMoveAnalysisItem['tone'])
          : 'neutral';
      return {
        ply,
        classification: cls,
        headline: sanitizeString(m.headline, 64) || 'Análisis IA',
        comment: sanitizeString(m.comment, 220) || 'Revisa el plan en esta posición.',
        plan: sanitizeString(m.plan, 130) || 'Coordina tus piezas.',
        tone,
      };
    })
    .filter((x): x is AinfMoveAnalysisItem => x !== null);

  return {
    analysis: {
      whiteElo: clampElo(parsed.whiteElo) || 1200,
      blackElo: clampElo(parsed.blackElo) || 1200,
      overallSummary:
        sanitizeString(parsed.overallSummary, 320) || 'Análisis completo generado por la API de Gemini.',
      strengths: (parsed.strengths ?? [])
        .map((s) => sanitizeString(s, 120))
        .filter(Boolean)
        .slice(0, 4),
      weaknesses: (parsed.weaknesses ?? [])
        .map((s) => sanitizeString(s, 120))
        .filter(Boolean)
        .slice(0, 4),
      moveAnalyses,
    },
    model: modelUsed,
    source: 'gemini-api',
  };
}


