export type Color = 'w' | 'b';

// Standard pieces plus optional fairy pieces for custom / Capablanca boards:
// 'a' = Archbishop (Bishop + Knight), 'c' = Chancellor (Rook + Knight)
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k' | 'a' | 'c';

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface Coord {
  r: number; // 0 = top rank (highest rank number), rows-1 = bottom rank (rank 1)
  c: number; // 0 = file 'a'
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface Move {
  from: Coord;
  to: Coord;
  piece: Piece;
  captured?: Piece;
  promotion?: PieceType;
  isCastling?: 'K' | 'Q';
  isEnPassant?: boolean;
  san?: string;
}

export interface GameState {
  rows: number; // 4..12
  cols: number; // 4..12
  board: (Piece | null)[][];
  turn: Color;
  castling: CastlingRights;
  enPassant: Coord | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  history: MoveRecord[];
  status: GameStatus;
  winner: Color | null;
  positionCounts: Record<string, number>;
}

export type GameStatus =
  | 'playing'
  | 'check'
  | 'checkmate'
  | 'stalemate'
  | 'draw_50'
  | 'draw_repetition'
  | 'draw_insufficient'
  | 'draw_agreed'
  | 'resigned'
  | 'timeout';

export interface MoveRecord {
  move: Move;
  san: string;
  fen: string;
  evalBefore?: number;
  evalAfter?: number;
  classification?: MoveClassification;
  timestamp: number;
}

export type MoveClassification =
  | 'brillante'
  | 'excelente'
  | 'mejor'
  | 'libro'
  | 'buena'
  | 'imprecision'
  | 'error'
  | 'grave'
  | 'unica';

export type GamePhase = 'apertura' | 'mediojuego' | 'final';

export type ReviewDepth = 'fast' | 'standard' | 'deep';

export interface ReviewMoveDetail {
  ply: number; // 1-based half-move index
  moveNumber: number;
  turn: Color;
  move: Move;
  san: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: number;
  evalAfter: number;
  mateBefore: number | null;
  mateAfter: number | null;
  cpLoss: number;
  accuracy: number;
  swing: number; // White-perspective eval delta (after - before)
  classification: MoveClassification;
  bestMove: Move | null;
  bestMoveSan: string | null;
  bestEvalCp: number;
  bestMate: number | null;
  bestPvSan: string[];
  playedPvSan: string[];
  phase: GamePhase;
  legalCount: number;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastling: boolean;
  isPromotion: boolean;
  leadFlipped: boolean;
  missedMate: boolean;
  allowedMate: boolean;
  openingName?: string | null;
  openingEco?: string | null;
  explanation: string;
  tip: string | null;
}

export interface ReviewPhaseStats {
  w: number | null;
  b: number | null;
  wCount: number;
  bCount: number;
  startPly: number | null;
  endPly: number | null;
}

export interface ReviewKeyMoment {
  ply: number;
  moveNumber: number;
  turn: Color;
  san: string;
  classification: MoveClassification;
  swing: number;
  evalBefore: number;
  evalAfter: number;
  label: string;
  summary: string;
}

export interface GameReviewReport {
  depth: ReviewDepth;
  initialEval: number;
  moves: ReviewMoveDetail[];
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteAcpl: number;
  blackAcpl: number;
  whiteEloEstimate: number | null;
  blackEloEstimate: number | null;
  whiteMaxLoss: number;
  blackMaxLoss: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  phases: Record<GamePhase, ReviewPhaseStats>;
  keyMoments: ReviewKeyMoment[];
  openingName: string | null;
  openingEco: string | null;
  completed: boolean;
}

export interface Arrow {
  from: Coord;
  to: Coord;
  color: string;
  dashed?: boolean;
}

export interface AnalysisLine {
  pv: Move[];
  pvSan: string[];
  score: number; // centipawns from White perspective
  mate: number | null; // positive = White mates in N, negative = Black mates in N
  depth: number;
}

export interface AnalysisSnapshot {
  depth: number;
  nodes: number;
  nps: number;
  elapsedMs: number;
  lines: AnalysisLine[];
  bestMove: Move | null;
  evalCp: number;
  mate: number | null;
  isRunning: boolean;
}

export interface PresetConfig {
  id: string;
  name: string;
  subtitle: string;
  rows: number;
  cols: number;
  fen: string;
  description: string;
}

export type BoardThemeId =
  | 'walnut'
  | 'emerald'
  | 'nordic'
  | 'marble'
  | 'sandstone'
  | 'graphite'
  | 'custom';

export type PieceSetId = 'staunton' | 'neo' | 'editorial' | 'minimal';

export type SoundPackId = 'wood' | 'tournament' | 'crystal' | 'retro';

export type AnimationStyleId = 'smooth' | 'snappy' | 'arc' | 'spring' | 'fade' | 'flip' | 'none';

export const ANIMATION_STYLES: { id: AnimationStyleId; label: string; desc: string }[] = [
  { id: 'smooth', label: 'Clásico', desc: 'Deslizamiento suave y natural' },
  { id: 'snappy', label: 'Torneo', desc: 'Seco, directo y ultrarrápido' },
  { id: 'arc', label: 'Salto', desc: 'Elevación parabólica con escala' },
  { id: 'spring', label: 'Rebote', desc: 'Muelle elástico al aterrizar' },
  { id: 'fade', label: 'Portal', desc: 'Desvanecer y aparecer en destino' },
  { id: 'flip', label: 'Giro 3D', desc: 'Rotación con perspectiva al mover' },
  { id: 'none', label: 'Sin anim.', desc: 'Movimiento instantáneo' },
];

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface VisualSettings {
  themeMode: ThemeMode;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  soundPack: SoundPackId;
  soundEnabled: boolean;
  soundVolume: number; // 0..1
  customLightSquare: string;
  customDarkSquare: string;
  customFrameColor: string;
  customHighlightColor: string;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showLastMove: boolean;
  showCheckPulse: boolean;
  showCaptureBurst: boolean;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
  autoQueen: boolean;
  animationMs: number; // 0..600
  animationStyle: AnimationStyleId;
  boardRadius: number; // 0..20
  flipOnTurnLocal: boolean;
}

export interface TimeControl {
  id: string;
  label: string;
  category: 'bullet' | 'blitz' | 'rapid' | 'classical' | 'unlimited';
  initialSeconds: number;
  incrementSeconds: number;
}

export const BOARD_THEMES: Record<
  Exclude<BoardThemeId, 'custom'>,
  {
    name: string;
    light: string;
    dark: string;
    frame: string;
    highlight: string;
    coordLight: string;
    coordDark: string;
  }
> = {
  emerald: {
    name: 'Esmeralda Torneo',
    light: '#EEEED2',
    dark: '#769656',
    frame: '#2C332B',
    highlight: 'rgba(246, 246, 105, 0.58)',
    coordLight: '#769656',
    coordDark: '#EEEED2',
  },
  walnut: {
    name: 'Nogal y Arce',
    light: '#F0D9B5',
    dark: '#B58863',
    frame: '#432E1E',
    highlight: 'rgba(255, 214, 70, 0.52)',
    coordLight: '#B58863',
    coordDark: '#F0D9B5',
  },
  nordic: {
    name: 'Pizarra Nórdica',
    light: '#DEE3E6',
    dark: '#8CA2AD',
    frame: '#2D373E',
    highlight: 'rgba(116, 185, 255, 0.5)',
    coordLight: '#6F8692',
    coordDark: '#DEE3E6',
  },
  marble: {
    name: 'Mármol Oscuro',
    light: '#D8D8D4',
    dark: '#525860',
    frame: '#1E2126',
    highlight: 'rgba(46, 158, 104, 0.45)',
    coordLight: '#525860',
    coordDark: '#E5E7EB',
  },
  sandstone: {
    name: 'Arena y Ocre',
    light: '#F4EAE0',
    dark: '#A67B5B',
    frame: '#3D2F27',
    highlight: 'rgba(245, 185, 66, 0.5)',
    coordLight: '#916748',
    coordDark: '#F4EAE0',
  },
  graphite: {
    name: 'Grafito Nocturno',
    light: '#AEB4BE',
    dark: '#474D57',
    frame: '#1A1D22',
    highlight: 'rgba(56, 189, 248, 0.4)',
    coordLight: '#3B4048',
    coordDark: '#C8CDD6',
  },
};

export const TIME_CONTROLS: TimeControl[] = [
  { id: '1+0', label: '1 min', category: 'bullet', initialSeconds: 60, incrementSeconds: 0 },
  { id: '2+1', label: '2 | 1', category: 'bullet', initialSeconds: 120, incrementSeconds: 1 },
  { id: '3+0', label: '3 min', category: 'blitz', initialSeconds: 180, incrementSeconds: 0 },
  { id: '3+2', label: '3 | 2', category: 'blitz', initialSeconds: 180, incrementSeconds: 2 },
  { id: '5+0', label: '5 min', category: 'blitz', initialSeconds: 300, incrementSeconds: 0 },
  { id: '5+3', label: '5 | 3', category: 'blitz', initialSeconds: 300, incrementSeconds: 3 },
  { id: '10+0', label: '10 min', category: 'rapid', initialSeconds: 600, incrementSeconds: 0 },
  { id: '10+5', label: '10 | 5', category: 'rapid', initialSeconds: 600, incrementSeconds: 5 },
  { id: '15+10', label: '15 | 10', category: 'rapid', initialSeconds: 900, incrementSeconds: 10 },
  { id: '30+0', label: '30 min', category: 'classical', initialSeconds: 1800, incrementSeconds: 0 },
  { id: 'unlimited', label: 'Sin reloj', category: 'unlimited', initialSeconds: 0, incrementSeconds: 0 },
];

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  themeMode: 'auto',
  boardTheme: 'emerald',
  pieceSet: 'neo',
  soundPack: 'wood',
  soundEnabled: true,
  soundVolume: 0.7,
  customLightSquare: '#EEEED2',
  customDarkSquare: '#769656',
  customFrameColor: '#2C332B',
  customHighlightColor: 'rgba(246, 246, 105, 0.55)',
  showCoordinates: true,
  showLegalMoves: true,
  showLastMove: true,
  showCheckPulse: true,
  showCaptureBurst: true,
  showEvalBar: true,
  showBestMoveArrow: true,
  autoQueen: false,
  animationMs: 140,
  animationStyle: 'smooth',
  boardRadius: 10,
  flipOnTurnLocal: false,
};

export const PIECE_NAMES_ES: Record<PieceType, string> = {
  p: 'Peón',
  n: 'Caballo',
  b: 'Alfil',
  r: 'Torre',
  q: 'Dama',
  k: 'Rey',
  a: 'Arzobispo',
  c: 'Canciller',
};

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  a: 680,
  c: 820,
  k: 20000,
};

export type SecretHintStyle = 'dot' | 'corner' | 'tint';
export type SecretHintDepth = 'fast' | 'std' | 'strong';

export interface AdminSecretPerks {
  secretGuideEnabled: boolean;
  hintStyle: SecretHintStyle;
  hintIntensity: 1 | 2 | 3;
  hintDepth: SecretHintDepth;
  unlockLiveAnalysis: boolean;
  extraUndoEnabled: boolean;
  subtleEvalCorner: boolean;
  allowIllegalMoves: boolean;

  // Absurd & Hilarious Admin Cheats ("Gilipolleces de Admin")
  nuclearPawn: boolean; // Peón nuclear: al capturar desata una explosión 3x3 que vaporiza enemigos alrededor
  laserSniper: boolean; // Francotirador orbital: Alt/Shift+Click o mira para vaporizar piezas con rayo láser
  clickPromote: boolean; // Alquimia instantánea: Clic derecho sobre piezas propias las transmuta en Dama
  quantumKing: boolean; // Rey cuántico: Puede teletransportarse a cualquier casilla libre del tablero
  zaWarudo: boolean; // Za Warudo: Parálisis temporal del rival / forzar blunder cósmico inmediato
  bribeReferee: boolean; // Soborno a la FIDE: Victoria legal automática por supuestas infracciones del rival
  memeSounds: boolean; // Efectos Meme MLG: Bocinas de aire, bonks, 808 sub-bass y fanfarrias absurdas
  rivalPanic: boolean; // Bocadillos de pánico: Pensamientos ridículos flotantes sobre el rey rival
  summonReinforcements: boolean; // Despliegue aéreo: Invocación de piezas paracaidistas en casillas libres
  infiniteTurn: boolean; // Turno infinito: Puedes encadenar jugadas sin ceder el turno
  discoMode: boolean; // Modo neón/discoteca: Efectos visuales psicodélicos en el tablero
  pawnTurbo: boolean; // Peones turbo: Todo peón que muevas se convierte en Dama al instante
  confettiBlast: boolean; // Explosión de confeti al capturar o dar jaque
}

export const DEFAULT_ADMIN_PERKS: AdminSecretPerks = {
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

