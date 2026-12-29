export interface TacticalPuzzle {
  id: string;
  title: string;
  theme: 'Mate en 1' | 'Táctica';
  difficulty: 'Fácil' | 'Media' | 'Difícil';
  fen: string;
  solutionFrom: string; // algebraic e.g. 'a1'
  solutionTo: string;   // algebraic e.g. 'a8'
  hint: string;
  explanation: string;
}

export const TACTICAL_PUZZLES: TacticalPuzzle[] = [
  {
    id: 'back-rank-1',
    title: 'Mate del Pasillo',
    theme: 'Mate en 1',
    difficulty: 'Fácil',
    fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
    solutionFrom: 'a1',
    solutionTo: 'a8',
    hint: 'Aprovecha la última fila: los peones negros bloquean al rey.',
    explanation: 'Ta8# da jaque mate en la octava fila sin escapatoria para el rey negro.',
  },
  {
    id: 'queen-kiss',
    title: 'El Beso de la Dama',
    theme: 'Mate en 1',
    difficulty: 'Fácil',
    fen: '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    solutionFrom: 'f7',
    solutionTo: 'g7',
    hint: 'Tu rey protege el salto final de la dama junto al rey rival.',
    explanation: 'Dg7# es jaque mate directo protegido por el rey blanco en g6.',
  },
  {
    id: 'smothered-1',
    title: 'Mate de la Coz',
    theme: 'Mate en 1',
    difficulty: 'Media',
    fen: '6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1',
    solutionFrom: 'e5',
    solutionTo: 'f7',
    hint: 'El rey negro está encerrado por sus propias piezas en h8.',
    explanation: 'Cf7# da jaque mate ahogado: ninguna pieza negra puede capturar al caballo.',
  },
  {
    id: 'scholars-1',
    title: 'Mate del Pastor',
    theme: 'Mate en 1',
    difficulty: 'Fácil',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solutionFrom: 'h5',
    solutionTo: 'f7',
    hint: 'El punto f7 solo está defendido por el rey negro.',
    explanation: 'Dxf7# corona el ataque clásico con el apoyo del alfil en c4.',
  },
  {
    id: 'ladder-1',
    title: 'Mate de la Escalera',
    theme: 'Mate en 1',
    difficulty: 'Fácil',
    fen: '7k/R7/8/8/8/8/1R6/6K1 w - - 0 1',
    solutionFrom: 'b2',
    solutionTo: 'b8',
    hint: 'Una torre corta la séptima fila; la otra remata en la octava.',
    explanation: 'Tb8# encierra al rey negro gracias a la barrera de la torre en a7.',
  },
  {
    id: 'royal-fork',
    title: 'Horquilla Real',
    theme: 'Táctica',
    difficulty: 'Media',
    fen: 'q3k3/8/8/1N6/8/8/8/6K1 w - - 0 1',
    solutionFrom: 'b5',
    solutionTo: 'c7',
    hint: 'Busca una casilla donde tu caballo ataque al rey y a la dama a la vez.',
    explanation: 'Cc7+ hace un doble mortal al rey en e8 y a la dama en a8.',
  },
  {
    id: 'arabian-1',
    title: 'Mate Árabe',
    theme: 'Mate en 1',
    difficulty: 'Media',
    fen: '7k/1R6/5N2/8/8/8/8/6K1 w - - 0 1',
    solutionFrom: 'b7',
    solutionTo: 'h7',
    hint: 'El caballo cubre g8 y defiende la casilla clave h7.',
    explanation: 'Th7# es la clásica coordinación de torre y caballo en la esquina.',
  },
  {
    id: 'battery-g7',
    title: 'Batería Diagonal',
    theme: 'Mate en 1',
    difficulty: 'Difícil',
    fen: '5rk1/5ppp/8/8/8/2B3Q1/8/6K1 w - - 0 1',
    solutionFrom: 'g3',
    solutionTo: 'g7',
    hint: 'Tu alfil en c3 apunta directo al punto débil del enroque.',
    explanation: 'Dxg7# remata la gran diagonal apoyada por el alfil de c3.',
  },
];

export function algebraicToCoord(sq: string, rows = 8): { r: number; c: number } {
  const c = sq.charCodeAt(0) - 97;
  const rank = parseInt(sq.slice(1), 10);
  return { r: rows - rank, c };
}
