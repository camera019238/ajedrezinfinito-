import { coordToAlgebraic, stateToFen } from './engine.ts';
import type { GameReviewReport, GameState, MoveClassification, PieceType } from './types.ts';

export const AINF_VERSION = '1.0';
export const AINF_MIME = 'text/plain;charset=utf-8';

export interface AinfMoveEntry {
  ply: number;
  moveNumber: number;
  turn: 'w' | 'b';
  san: string;
  uci: string;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  castle?: 'K' | 'Q';
  enPassant?: boolean;
  isCheck?: boolean;
  isCheckmate?: boolean;
  phase?: string;
  evalBefore?: number | null;
  evalAfter?: number | null;
  mateBefore?: number | null;
  mateAfter?: number | null;
  cpLoss?: number | null;
  accuracy?: number | null;
  classification?: MoveClassification | null;
  bestMoveSan?: string | null;
  bestPvSan?: string[];
  fenBefore: string;
  fenAfter: string;
  timestamp?: number;
  deltaMs?: number | null;
  aiHeadline?: string | null;
  aiComment?: string | null;
  aiPlan?: string | null;
}

export interface AinfPayload {
  format: 'AINF';
  version: string;
  createdAt: string;
  board: { rows: number; cols: number };
  meta: {
    event: string;
    result: string;
    status: string;
    winner: 'w' | 'b' | null;
    openingEco?: string | null;
    openingName?: string | null;
    totalPlies: number;
    whiteAccuracy?: number | null;
    blackAccuracy?: number | null;
    whiteAcpl?: number | null;
    blackAcpl?: number | null;
    whiteEloAi?: number | null;
    blackEloAi?: number | null;
    eloSummaryAi?: string | null;
  };
  initialFen: string;
  finalFen: string;
  moves: AinfMoveEntry[];
}

export interface BuildAinfOptions {
  initialState: GameState;
  liveState: GameState;
  report?: GameReviewReport | null;
  aiCommentsByPly?: Record<
    number,
    { data: { headline: string; comment: string; plan: string } }
  >;
  aiRating?: { whiteElo: number; blackElo: number; summary?: string } | null;
  event?: string;
}

function formatResult(state: GameState): string {
  if (state.status === 'playing' || state.status === 'check') return '*';
  if (state.winner === 'w') return '1-0';
  if (state.winner === 'b') return '0-1';
  return '1/2-1/2';
}

function formatCp(cp?: number | null, mate?: number | null): string {
  if (typeof mate === 'number' && Number.isFinite(mate) && mate !== 0) {
    return mate > 0 ? `#${mate}` : `#-${Math.abs(mate)}`;
  }
  if (typeof cp !== 'number' || !Number.isFinite(cp)) return 'N/D';
  const val = (cp / 100).toFixed(2);
  return cp >= 0 ? `+${val}` : val;
}

export function buildAinfPayload(opts: BuildAinfOptions): AinfPayload {
  const { initialState, liveState, report, aiCommentsByPly, aiRating, event } = opts;
  const rows = liveState.rows;
  const cols = liveState.cols;
  const initialFen = stateToFen(initialState);
  const finalFen = stateToFen(liveState);

  const moves: AinfMoveEntry[] = liveState.history.map((rec, idx) => {
    const ply = idx + 1;
    const prevRec = idx > 0 ? liveState.history[idx - 1] : null;
    const detail = report?.moves[idx];
    const aiData = aiCommentsByPly?.[ply]?.data;
    const fromSq = coordToAlgebraic(rec.move.from, rows);
    const toSq = coordToAlgebraic(rec.move.to, rows);
    const uci = `${fromSq}${toSq}${rec.move.promotion ?? ''}`;
    const fenBefore = detail?.fenBefore ?? prevRec?.fen ?? initialFen;
    const fenAfter = detail?.fenAfter ?? rec.fen;
    const deltaMs =
      prevRec && rec.timestamp && prevRec.timestamp && rec.timestamp >= prevRec.timestamp
        ? rec.timestamp - prevRec.timestamp
        : null;

    return {
      ply,
      moveNumber: Math.floor(idx / 2) + 1,
      turn: rec.move.piece.color,
      san: rec.san,
      uci,
      piece: rec.move.piece.type,
      captured: rec.move.captured?.type,
      promotion: rec.move.promotion,
      castle: rec.move.isCastling,
      enPassant: rec.move.isEnPassant,
      isCheck: detail?.isCheck ?? rec.san.includes('+'),
      isCheckmate: detail?.isCheckmate ?? rec.san.includes('#'),
      phase: detail?.phase,
      evalBefore: detail?.evalBefore ?? rec.evalBefore ?? null,
      evalAfter: detail?.evalAfter ?? rec.evalAfter ?? null,
      mateBefore: detail?.mateBefore ?? null,
      mateAfter: detail?.mateAfter ?? null,
      cpLoss: detail?.cpLoss ?? null,
      accuracy: detail ? Math.round(detail.accuracy * 10) / 10 : null,
      classification: detail?.classification ?? rec.classification ?? null,
      bestMoveSan: detail?.bestMoveSan ?? null,
      bestPvSan: detail?.bestPvSan?.slice(0, 6) ?? undefined,
      fenBefore,
      fenAfter,
      timestamp: rec.timestamp,
      deltaMs,
      aiHeadline: aiData?.headline ?? null,
      aiComment: aiData?.comment ?? null,
      aiPlan: aiData?.plan ?? null,
    };
  });

  return {
    format: 'AINF',
    version: AINF_VERSION,
    createdAt: new Date().toISOString(),
    board: { rows, cols },
    meta: {
      event: event || 'Partida Ajedrez Infinito',
      result: formatResult(liveState),
      status: liveState.status,
      winner: liveState.winner,
      openingEco: report?.openingEco ?? null,
      openingName: report?.openingName ?? null,
      totalPlies: moves.length,
      whiteAccuracy: report ? Math.round(report.whiteAccuracy * 10) / 10 : null,
      blackAccuracy: report ? Math.round(report.blackAccuracy * 10) / 10 : null,
      whiteAcpl: report?.whiteAcpl ?? null,
      blackAcpl: report?.blackAcpl ?? null,
      whiteEloAi: aiRating?.whiteElo ?? null,
      blackEloAi: aiRating?.blackElo ?? null,
      eloSummaryAi: aiRating?.summary ?? null,
    },
    initialFen,
    finalFen,
    moves,
  };
}

/**
 * Generates the complete .ainf text file format: human-readable metadata,
 * detailed move-by-move ledger, and an embedded [API_JSON] block ready for Gemini API.
 */
export function exportAinf(opts: BuildAinfOptions): string {
  const payload = buildAinfPayload(opts);
  const lines: string[] = [
    `# Ajedrez Infinito - Formato Detallado para Analisis IA (.ainf)`,
    `AINF/${payload.version}`,
    ``,
    `[METADATOS]`,
    `Evento: ${payload.meta.event}`,
    `Fecha: ${payload.createdAt}`,
    `Tablero: ${payload.board.cols}x${payload.board.rows}`,
    `Resultado: ${payload.meta.result}`,
    `Estado: ${payload.meta.status}`,
    `Jugadas: ${payload.meta.totalPlies}`,
    payload.meta.openingName
      ? `Apertura: ${payload.meta.openingEco ? `${payload.meta.openingEco} ` : ''}${payload.meta.openingName}`
      : `Apertura: No identificada`,
    payload.meta.whiteAccuracy !== null
      ? `Precision_Blancas: ${payload.meta.whiteAccuracy}% (ACPL ${payload.meta.whiteAcpl ?? 'N/D'})`
      : `Precision_Blancas: N/D`,
    payload.meta.blackAccuracy !== null
      ? `Precision_Negras: ${payload.meta.blackAccuracy}% (ACPL ${payload.meta.blackAcpl ?? 'N/D'})`
      : `Precision_Negras: N/D`,
    payload.meta.whiteEloAi
      ? `Elo_IA_Blancas: ${payload.meta.whiteEloAi}`
      : `Elo_IA_Blancas: Pendiente_IA`,
    payload.meta.blackEloAi
      ? `Elo_IA_Negras: ${payload.meta.blackEloAi}`
      : `Elo_IA_Negras: Pendiente_IA`,
    payload.meta.eloSummaryAi ? `Resumen_Elo_IA: ${payload.meta.eloSummaryAi}` : null,
    `FEN_Inicial: ${payload.initialFen}`,
    `FEN_Final: ${payload.finalFen}`,
    ``,
    `[MOVIMIENTOS]`,
  ].filter((l): l is string => l !== null);

  for (const m of payload.moves) {
    const turnTag = m.turn === 'w' ? 'B' : 'N';
    const numTag = m.turn === 'w' ? `${m.moveNumber}.` : `${m.moveNumber}...`;
    const flags = [
      m.captured ? `cap:${m.captured}` : null,
      m.promotion ? `cor:${m.promotion}` : null,
      m.castle ? `enr:${m.castle}` : null,
      m.enPassant ? 'al_paso' : null,
      m.isCheckmate ? 'mate' : m.isCheck ? 'jaque' : null,
      m.phase ? `fase:${m.phase}` : null,
      typeof m.deltaMs === 'number' ? `t:${(m.deltaMs / 1000).toFixed(1)}s` : null,
    ]
      .filter(Boolean)
      .join(' ');

    lines.push(
      `#${String(m.ply).padStart(3, '0')} ${numTag} ${m.san} (${m.uci}) [${turnTag}] | eval:${formatCp(m.evalBefore, m.mateBefore)}->${formatCp(m.evalAfter, m.mateAfter)}${
        typeof m.cpLoss === 'number' ? ` | perdida:${m.cpLoss}cp` : ''
      }${m.classification ? ` | clase:${m.classification}` : ''}${
        m.bestMoveSan ? ` | mejor:${m.bestMoveSan}` : ''
      }${flags ? ` | ${flags}` : ''}`,
    );
    lines.push(`  FEN_PRE: ${m.fenBefore}`);
    lines.push(`  FEN_POS: ${m.fenAfter}`);
    if (m.bestPvSan && m.bestPvSan.length > 0) {
      lines.push(`  PV: ${m.bestPvSan.join(' ')}`);
    }
    if (m.aiHeadline || m.aiComment) {
      lines.push(
        `  IA: ${m.aiHeadline ? `${m.aiHeadline} — ` : ''}${m.aiComment ?? ''}${
          m.aiPlan ? ` | Plan: ${m.aiPlan}` : ''
        }`,
      );
    }
  }

  lines.push('');
  lines.push('[API_JSON]');
  lines.push(JSON.stringify(payload, null, 2));
  lines.push('[/API_JSON]');
  lines.push('');

  return lines.join('\n');
}

/**
 * Parses a .ainf (or .txt containing AINF format) text file back into a structured payload.
 */
export function parseAinf(rawText: string): { payload: AinfPayload | null; error?: string } {
  const text = (rawText || '').trim();
  if (!text) {
    return { payload: null, error: 'El archivo .ainf está vacío.' };
  }

  const jsonStart = text.indexOf('[API_JSON]');
  const jsonEnd = text.indexOf('[/API_JSON]');
  if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
    const jsonSlice = text.slice(jsonStart + '[API_JSON]'.length, jsonEnd).trim();
    try {
      const parsed = JSON.parse(jsonSlice) as AinfPayload;
      if (parsed && parsed.format === 'AINF' && Array.isArray(parsed.moves)) {
        return { payload: parsed };
      }
      return { payload: null, error: 'El bloque [API_JSON] no tiene una estructura AINF válida.' };
    } catch {
      return { payload: null, error: 'El bloque JSON dentro del archivo .ainf está dañado.' };
    }
  }

  // Fallback: if the user pasted raw JSON in AINF format
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as AinfPayload;
      if (parsed && parsed.format === 'AINF' && Array.isArray(parsed.moves)) {
        return { payload: parsed };
      }
    } catch {
      // fall through
    }
  }

  return {
    payload: null,
    error: 'No se encontró la cabecera [API_JSON] válida de un archivo .ainf.',
  };
}

/**
 * Helper to trigger a browser file download as .ainf or plain .txt.
 */
export function downloadAinf(
  content: string,
  extension: 'ainf' | 'txt' = 'ainf',
  baseName = `ajedrez-infinito-${Date.now()}`,
): void {
  const blob = new Blob([content], { type: AINF_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.${extension}`;
  a.click();
  URL.revokeObjectURL(url);
}
