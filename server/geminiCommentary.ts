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

const COMMENTARY_MODEL = 'gemini-helium';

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
    'Eres un entrenador de ajedrez en español para la app Ajedrez Infinito.',
    'Tu tarea es dar comentarios claros, directos, instructivos y precisos sobre la posición o jugada proporcionada.',
    'No inventes jugadas que contradigan el FEN ni la evaluación del motor.',
    'Si el tablero no es 8x8, ten en cuenta sus dimensiones.',
    'Responde siempre sin emojis y con lenguaje natural, breve y útil:',
    '- headline: título muy breve (3 a 6 palabras).',
    '- comment: explicación clara de 2 a 3 frases sobre lo que está pasando en el tablero o por qué la jugada funciona o falla.',
    '- plan: 1 sola frase concreta con la idea o plan recomendado.',
    '- tone: "positive" si la jugada/posición es favorable o brillante, "warning" si hay imprecisión o riesgo, "critical" si hay error grave o táctica decisiva, o "neutral" si está igualada.',
  ].join('\n');

  let rawText = '';
  try {
    const interaction = await ai.interactions.create({
      model: COMMENTARY_MODEL,
      input: buildUserPrompt(input),
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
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
      },
    });
    rawText = (interaction.output_text ?? '').trim();
  } catch (err) {
    throw mapUpstreamError(err);
  }

  if (!rawText) {
    throw new CommentaryError('La API no devolvió ningún comentario.', 502, 'EMPTY_RESPONSE');
  }

  let parsed: Partial<ChessCommentaryResult>;
  try {
    parsed = JSON.parse(rawText) as Partial<ChessCommentaryResult>;
  } catch {
    throw new CommentaryError('La respuesta del servicio no tuvo un formato válido.', 502, 'INVALID_JSON');
  }

  const allowedTones = new Set(['positive', 'warning', 'neutral', 'critical']);
  const tone =
    typeof parsed.tone === 'string' && allowedTones.has(parsed.tone)
      ? (parsed.tone as ChessCommentaryResult['tone'])
      : 'neutral';

  const commentary: ChessCommentaryResult = {
    headline: sanitizeString(parsed.headline, 90) || 'Análisis de la posición',
    comment: sanitizeString(parsed.comment, 520) || 'Revisa las líneas recomendadas por el motor.',
    plan: sanitizeString(parsed.plan, 240) || 'Prioriza la actividad de tus piezas y la seguridad del rey.',
    tone,
  };

  return {
    model: COMMENTARY_MODEL,
    source: 'gemini-api',
    commentary,
  };
}
