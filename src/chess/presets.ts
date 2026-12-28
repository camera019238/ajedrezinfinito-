import type { PresetConfig } from './types.ts';

export const BOARD_PRESETS: PresetConfig[] = [
  {
    id: 'standard',
    name: 'Clásico 8×8',
    subtitle: 'Reglas oficiales FIDE',
    rows: 8,
    cols: 8,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    description: 'El ajedrez estándar con enroque, captura al paso y coronación.',
  },
  {
    id: 'fischer960',
    name: 'Ajedrez 960',
    subtitle: '8×8 · Posición aleatoria',
    rows: 8,
    cols: 8,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    description: 'Primera fila sorteada respetando alfiles opuestos y rey entre torres.',
  },
  {
    id: 'gardner',
    name: 'Mini Gardner 5×5',
    subtitle: '5×5 · Rápido y táctico',
    rows: 5,
    cols: 5,
    fen: 'rnbqk/ppppp/5/PPPPP/RNBQK w - - 0 1',
    description: 'Tablero compacto ideal para partidas ultrarrápidas en móvil.',
  },
  {
    id: 'losalamos',
    name: 'Los Álamos 6×6',
    subtitle: '6×6 · Sin alfiles',
    rows: 6,
    cols: 6,
    fen: 'rnqknr/pppppp/6/6/PPPPPP/RNQKNR w - - 0 1',
    description: 'Variante histórica creada en 1956 para los primeros motores de ajedrez.',
  },
  {
    id: 'capablanca',
    name: 'Capablanca 10×8',
    subtitle: '10×8 · Con Arzobispo y Canciller',
    rows: 8,
    cols: 10,
    fen: 'rnabqkbcnr/pppppppppp/10/10/10/10/PPPPPPPPPP/RNABQKBCNR w KQkq - 0 1',
    description: 'Propuesta del campeón mundial con Arzobispo (A+C) y Canciller (T+C).',
  },
  {
    id: 'grand10',
    name: 'Gran Ajedrez 10×10',
    subtitle: '10×10 · Batalla épica',
    rows: 10,
    cols: 10,
    fen: 'r8r/1nbqakbcn1/pppppppppp/10/10/10/10/PPPPPPPPPP/1NBQAKBCN1/R8R w - - 0 1',
    description: 'Escala masiva con espacio profundo para maniobras y finales complejos.',
  },
  {
    id: 'horde',
    name: 'Horda de Peones',
    subtitle: '8×8 · Asimétrico',
    rows: 8,
    cols: 8,
    fen: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1',
    description: 'Blancas cuentan con 36 peones frente al ejército clásico de negras.',
  },
  {
    id: 'endgame_lab',
    name: 'Laboratorio de Final',
    subtitle: '8×8 · Rey y Peones',
    rows: 8,
    cols: 8,
    fen: '8/3k4/8/3PK3/8/8/8/8 w - - 0 1',
    description: 'Final clásico de oposición para practicar con el análisis infinito.',
  },
];

export function generateChess960Fen(): string {
  const rank: (string | null)[] = Array(8).fill(null);

  // Bishops on opposite colors
  const evenSquares = [0, 2, 4, 6];
  const oddSquares = [1, 3, 5, 7];
  rank[evenSquares[Math.floor(Math.random() * 4)]] = 'b';
  rank[oddSquares[Math.floor(Math.random() * 4)]] = 'b';

  const empty = () => rank.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);

  // Queen
  const qPool = empty();
  rank[qPool[Math.floor(Math.random() * qPool.length)]] = 'q';

  // Knights
  for (let n = 0; n < 2; n++) {
    const nPool = empty();
    rank[nPool[Math.floor(Math.random() * nPool.length)]] = 'n';
  }

  // Rooks and King in order R - K - R
  const rem = empty();
  rank[rem[0]] = 'r';
  rank[rem[1]] = 'k';
  rank[rem[2]] = 'r';

  const blackRank = rank.join('');
  const whiteRank = blackRank.toUpperCase();
  return `${blackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRank} w KQkq - 0 1`;
}

export interface BotLevel {
  id: string;
  name: string;
  elo: number;
  depth: number;
  randomness: number;
  blunderChance: number;
  multiPv: number;
  useQuiescence: boolean;
  delayMs: number;
  maxNodes: number;
  maxMs: number;
}

export const BOT_LEVELS: BotLevel[] = [
  {
    id: 'novice',
    name: 'Novato',
    elo: 250,
    depth: 0,
    randomness: 900,
    blunderChance: 0.62,
    multiPv: 24,
    useQuiescence: false,
    delayMs: 360,
    maxNodes: 800,
    maxMs: 40,
  },
  {
    id: 'starter',
    name: 'Iniciante',
    elo: 450,
    depth: 1,
    randomness: 560,
    blunderChance: 0.36,
    multiPv: 18,
    useQuiescence: false,
    delayMs: 400,
    maxNodes: 1500,
    maxMs: 55,
  },
  {
    id: 'beginner',
    name: 'Principiante',
    elo: 700,
    depth: 1,
    randomness: 320,
    blunderChance: 0.2,
    multiPv: 12,
    useQuiescence: false,
    delayMs: 450,
    maxNodes: 2500,
    maxMs: 70,
  },
  {
    id: 'casual',
    name: 'Aficionado',
    elo: 1000,
    depth: 1,
    randomness: 165,
    blunderChance: 0.09,
    multiPv: 8,
    useQuiescence: true,
    delayMs: 500,
    maxNodes: 5000,
    maxMs: 110,
  },
  {
    id: 'intermediate',
    name: 'Intermedio',
    elo: 1350,
    depth: 2,
    randomness: 75,
    blunderChance: 0.02,
    multiPv: 5,
    useQuiescence: true,
    delayMs: 560,
    maxNodes: 10000,
    maxMs: 150,
  },
  {
    id: 'advanced',
    name: 'Avanzado',
    elo: 1750,
    depth: 2,
    randomness: 20,
    blunderChance: 0,
    multiPv: 3,
    useQuiescence: true,
    delayMs: 620,
    maxNodes: 18000,
    maxMs: 240,
  },
  {
    id: 'master',
    name: 'Maestro',
    elo: 2150,
    depth: 3,
    randomness: 4,
    blunderChance: 0,
    multiPv: 2,
    useQuiescence: true,
    delayMs: 700,
    maxNodes: 35000,
    maxMs: 420,
  },
];

