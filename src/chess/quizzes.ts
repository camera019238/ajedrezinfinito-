import { TACTICAL_PUZZLES } from './puzzles.ts';

export type QuizCategory =
  | 'mix'
  | 'tactics'
  | 'coordinates'
  | 'piece-moves'
  | 'openings'
  | 'endgames'
  | 'rules';

export type QuizDifficulty = 'all' | 'Fácil' | 'Media' | 'Difícil';

export interface QuizQuestion {
  id: string;
  category: Exclude<QuizCategory, 'mix'>;
  categoryLabel: string;
  difficulty: 'Fácil' | 'Media' | 'Difícil';
  prompt: string;
  options: string[];
  correctIndex: number;
  hints: [string, string];
  explanation: string;
  fen?: string;
  highlightSquares?: string[]; // algebraic e.g. ['d4', 'f5']
}

export interface QuizStats {
  completedQuizzes: number;
  totalAnswered: number;
  totalCorrect: number;
  currentStreak: number;
  bestStreak: number;
  bestScorePct: number;
  hintsUsed: number;
}

export const DEFAULT_QUIZ_STATS: QuizStats = {
  completedQuizzes: 0,
  totalAnswered: 0,
  totalCorrect: 0,
  currentStreak: 0,
  bestStreak: 0,
  bestScorePct: 0,
  hintsUsed: 0,
};

export const QUIZ_CATEGORY_OPTIONS: { id: QuizCategory; label: string }[] = [
  { id: 'mix', label: 'Mixto' },
  { id: 'tactics', label: 'Táctica' },
  { id: 'openings', label: 'Aperturas' },
  { id: 'coordinates', label: 'Coordenadas' },
  { id: 'piece-moves', label: 'Movimientos' },
  { id: 'endgames', label: 'Finales' },
  { id: 'rules', label: 'Reglas' },
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: T[]): T {
  return arr[randInt(0, arr.length - 1)];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sqName(fileIdx: number, rankNum: number): string {
  return `${FILES[fileIdx]}${rankNum}`;
}

function isLightSquare(fileIdx: number, rankNum: number): boolean {
  // a1 (0, 1) => 0 + 1 = 1 (odd) => dark
  return (fileIdx + rankNum) % 2 === 0;
}

function makeShuffledQuestion(
  base: Omit<QuizQuestion, 'options' | 'correctIndex'>,
  correctAnswer: string,
  wrongAnswers: string[],
): QuizQuestion {
  const uniqueWrong = Array.from(new Set(wrongAnswers.filter((w) => w !== correctAnswer))).slice(0, 3);
  const options = shuffle([correctAnswer, ...uniqueWrong]);
  return {
    ...base,
    options,
    correctIndex: options.indexOf(correctAnswer),
  };
}

// Curated opening bank (real, accurate FENs + hints)
const OPENING_BANK: {
  id: string;
  name: string;
  moves: string;
  fen: string;
  difficulty: 'Fácil' | 'Media' | 'Difícil';
  hint1: string;
  hint2: string;
  explanation: string;
  wrong: string[];
}[] = [
  {
    id: 'op-italian',
    name: 'Apertura Italiana',
    moves: '1.e4 e5 2.Cf3 Cc6 3.Ac4',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
    difficulty: 'Fácil',
    hint1: 'Es una de las aperturas clásicas más antiguas, muy directa contra f7.',
    hint2: 'Su nombre hace referencia a un país mediterráneo famoso por el ajedrez renacentista.',
    explanation: '3.Ac4 caracteriza la Apertura Italiana, presionando de inmediato la casilla f7.',
    wrong: ['Apertura Española', 'Defensa Siciliana', 'Gambito de Dama'],
  },
  {
    id: 'op-ruy',
    name: 'Apertura Española (Ruy López)',
    moves: '1.e4 e5 2.Cf3 Cc6 3.Ab5',
    fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
    difficulty: 'Fácil',
    hint1: 'El alfil blanco ataca indirectamente al defensor del peón central e5.',
    hint2: 'Lleva el nombre de un sacerdote y maestro ajedrecista español del siglo XVI.',
    explanation: '3.Ab5 define la Apertura Española o Ruy López, pilar de la teoría clásica.',
    wrong: ['Apertura Italiana', 'Apertura Escocesa', 'Defensa Petrov'],
  },
  {
    id: 'op-sicilian',
    name: 'Defensa Siciliana',
    moves: '1.e4 c5',
    fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2',
    difficulty: 'Fácil',
    hint1: 'Las negras luchan por el centro de forma asimétrica con un peón de flanco.',
    hint2: 'Es la respuesta más combativa contra 1.e4 y lleva el nombre de una isla italiana.',
    explanation: '1...c5 inicia la Defensa Siciliana, controlando la casilla d4 con el peón c.',
    wrong: ['Defensa Francesa', 'Defensa Caro-Kann', 'Defensa Escandinava'],
  },
  {
    id: 'op-french',
    name: 'Defensa Francesa',
    moves: '1.e4 e6 2.d4 d5',
    fen: 'rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq d6 0 3',
    difficulty: 'Fácil',
    hint1: 'Las negras preparan d5 con un peón corto que suele encerrar temporalmente su alfil de c8.',
    hint2: 'El peón e6 sostiene el avance d5 en la segunda jugada.',
    explanation: '1...e6 seguida de 2...d5 forma la sólida Defensa Francesa.',
    wrong: ['Defensa Caro-Kann', 'Defensa Siciliana', 'Defensa Pirc'],
  },
  {
    id: 'op-carokann',
    name: 'Defensa Caro-Kann',
    moves: '1.e4 c6 2.d4 d5',
    fen: 'rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq d6 0 3',
    difficulty: 'Media',
    hint1: 'Prepara d5 igual que la Francesa, pero deja libre la diagonal del alfil de dama.',
    hint2: 'Se inicia con el peón c avanzando solo una casilla (1...c6).',
    explanation: '1...c6 prepara 2...d5 manteniendo abierto el desarrollo del alfil en c8.',
    wrong: ['Defensa Francesa', 'Defensa Eslava', 'Defensa Siciliana'],
  },
  {
    id: 'op-qg',
    name: 'Gambito de Dama',
    moves: '1.d4 d5 2.c4',
    fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq c3 0 2',
    difficulty: 'Fácil',
    hint1: 'Las blancas ofrecen temporalmente un peón de flanco para desviar al peón negro de d5.',
    hint2: 'Si las negras capturan, el peón es fácil de recuperar y las blancas dominan el centro.',
    explanation: '2.c4 contra 1...d5 constituye el Gambito de Dama, clave en el ajedrez posicional.',
    wrong: ['Sistema Londres', 'Apertura Inglesa', 'Defensa Nimzoindia'],
  },
  {
    id: 'op-london',
    name: 'Sistema Londres',
    moves: '1.d4 d5 2.Af4',
    fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2',
    difficulty: 'Media',
    hint1: 'El alfil de casillas oscuras sale rápido antes de cerrar la cadena con e3.',
    hint2: 'Es un sistema muy popular por su estructura en pirámide y lleva el nombre de la capital inglesa.',
    explanation: '2.Af4 suele dar paso al Sistema Londres, una estructura sólida y flexible.',
    wrong: ['Gambito de Dama', 'Defensa Eslava', 'Apertura Catalana'],
  },
  {
    id: 'op-scandi',
    name: 'Defensa Escandinava',
    moves: '1.e4 d5',
    fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2',
    difficulty: 'Fácil',
    hint1: 'Desafía de inmediato al peón blanco de e4 en la mismísima primera jugada.',
    hint2: 'Tras 2.exd5 Dxd5, la dama negra suele salir pronto al tablero.',
    explanation: '1...d5 define la Defensa Escandinava, buscando simplificación rápida en el centro.',
    wrong: ['Defensa Alekhine', 'Defensa Pirc', 'Defensa Siciliana'],
  },
  {
    id: 'op-kid',
    name: 'Defensa India de Rey',
    moves: '1.d4 Cf6 2.c4 g6 3.Cc3 Ag7',
    fen: 'rnbqk2r/ppppppbp/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4',
    difficulty: 'Difícil',
    hint1: 'Las negras fianchetan su alfil oscuro para atacar el centro blanco desde la gran diagonal.',
    hint2: 'Permite a las blancas construir un centro amplio para luego golpearlo con e5 o c5.',
    explanation: 'La India de Rey es un sistema hipermoderno dinámico donde el alfil en g7 es la pieza estrella.',
    wrong: ['Defensa Grünfeld', 'Defensa Nimzoindia', 'Defensa Holandesa'],
  },
  {
    id: 'op-petrov',
    name: 'Defensa Petrov (Rusa)',
    moves: '1.e4 e5 2.Cf3 Cf6',
    fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    difficulty: 'Media',
    hint1: 'En lugar de defender e5, las negras contraatacan inmediatamente al peón blanco de e4.',
    hint2: 'También se conoce por su carácter simétrico y muy sólido en la élite.',
    explanation: '2...Cf6 define la Defensa Petrov, respondiendo al ataque con un contraataque directo.',
    wrong: ['Defensa Philidor', 'Apertura Escocesa', 'Defensa Francesa'],
  },
];

// Curated endgames & rules bank
const ENDGAME_BANK: {
  id: string;
  difficulty: 'Fácil' | 'Media' | 'Difícil';
  prompt: string;
  correct: string;
  wrong: string[];
  hint1: string;
  hint2: string;
  explanation: string;
  fen?: string;
}[] = [
  {
    id: 'eg-opp',
    difficulty: 'Media',
    prompt: 'En un final de rey y peón contra rey, ¿qué significa tener "la oposición"?',
    correct: 'Enfrentar ambos reyes separados por una casilla impar para forzar el paso del rival',
    wrong: [
      'Colocar tu rey detrás de tu propio peón en la columna lateral',
      'Avanzar el peón hasta la sexta fila antes de mover el rey',
      'Ofrecer tablas cuando los reyes están en esquinas opuestas',
    ],
    hint1: 'Depende directamente de la distancia entre los dos reyes en la misma columna o fila.',
    hint2: 'Quien logra mover primero colocando su rey frente al otro cede la obligación de apartarse al rival.',
    explanation: 'Con la oposición directa (una casilla entre ambos reyes), el bando que tiene el turno suele verse obligado a ceder el paso.',
    fen: '8/8/4k3/8/4K3/4P3/8/8 w - - 0 1',
  },
  {
    id: 'eg-square',
    difficulty: 'Media',
    prompt: '¿Para qué sirve la "regla del cuadrado" en un final de peones?',
    correct: 'Para calcular rápidamente si el rey enemigo alcanzará a un peón pasado',
    wrong: [
      'Para determinar qué color tiene una casilla sin mirar el tablero',
      'Para decidir si es posible enrocar largo o corto',
      'Para contar las jugadas de la regla de las 50 jugadas',
    ],
    hint1: 'Te ahorra contar paso a paso en finales con un peón corriendo hacia la coronación.',
    hint2: 'Imagina un cuadrado desde el peón hasta la octava fila: si el rey rival entra, lo alcanza.',
    explanation: 'La regla del cuadrado determina al instante si un rey solo puede interceptar a un peón pasado antes de coronar.',
    fen: '8/8/8/1P6/8/8/5k2/4K3 w - - 0 1',
  },
  {
    id: 'eg-wrong-bishop',
    difficulty: 'Difícil',
    prompt: 'En rey + alfil + peón de torre (columna a o h) contra rey solo, ¿cuándo es tablas aunque el peón esté cerca?',
    correct: 'Cuando el alfil es de distinto color que la casilla de coronación',
    wrong: [
      'Cuando el peón ha llegado a la cuarta fila',
      'Cuando el alfil es del mismo color que la casilla de coronación',
      'Cuando el rey defensor está en el centro del tablero',
    ],
    hint1: 'Fíjate si el alfil puede expulsar al rey defensor de la casilla de esquina.',
    hint2: 'Un alfil de casillas claras jamás podrá controlar la esquina a8 o h1 si es oscura.',
    explanation: 'Si el rey defensor alcanza la esquina de coronación y el alfil no la controla, el final es tablas teóricas.',
    fen: 'k7/8/1K6/P7/8/3B4/8/8 w - - 0 1',
  },
  {
    id: 'eg-kp-win',
    difficulty: 'Fácil',
    prompt: 'Con rey y dama contra rey solo, ¿cuál es el principal peligro que convierte la victoria en tablas?',
    correct: 'Dejar al rey enemigo sin casillas legales cuando NO está en jaque (ahogado)',
    wrong: [
      'Acercar demasiado tu propio rey al borde del tablero',
      'Superar las 20 jugadas consecutivas sin mover el rey',
      'Poner la dama en la misma columna que el rey rival',
    ],
    hint1: 'Es un error muy común cuando ya casi has arrinconado al rey adversario.',
    hint2: 'Antes de cada movimiento, comprueba que el rey rival tenga al menos una casilla o esté en jaque.',
    explanation: 'El ahogado otorga medio punto al bando en desventaja si no está en jaque y carece de jugadas legales.',
    fen: '7k/5Q2/8/8/8/8/8/6K1 w - - 0 1',
  },
  {
    id: 'eg-two-knights',
    difficulty: 'Difícil',
    prompt: 'En condiciones normales (sin peones rivales), ¿se puede forzar jaque mate con rey y dos caballos contra rey solo?',
    correct: 'No, no es posible forzar el mate contra una defensa correcta',
    wrong: [
      'Sí, siempre en menos de 15 jugadas',
      'Sí, pero únicamente si los caballos están en el centro',
      'Solo si ambos reyes están en la misma fila',
    ],
    hint1: 'Es una de las curiosidades más famosas de la teoría de finales.',
    hint2: 'Sin peones enemigos, el último paso suele provocar ahogado en vez de mate forzado.',
    explanation: 'Rey y dos caballos no pueden forzar jaque mate contra rey solo; el rival siempre puede evitarlo.',
    fen: '4k3/8/8/4N3/4N3/8/8/4K3 w - - 0 1',
  },
  {
    id: 'eg-rook-behind',
    difficulty: 'Fácil',
    prompt: 'Según el principio clásico de Tarrasch, ¿dónde deben colocarse las torres respecto a los peones pasados?',
    correct: 'Detrás de los peones pasados, ya sean propios o rivales',
    wrong: [
      'Siempre delante del peón para bloquearlo de cerca',
      'En las columnas laterales lejos de la carrera',
      'En la primera fila sin moverse durante todo el final',
    ],
    hint1: 'Es una regla de oro que maximiza el alcance de la torre.',
    hint2: 'Colocada por detrás, la torre empuja a tu peón o frena al enemigo ganando actividad cada vez que avanza.',
    explanation: 'Las torres pertenecen detrás de los peones pasados porque su actividad aumenta cuanto más avanza el peón.',
  },
];

const RULES_BANK: {
  id: string;
  difficulty: 'Fácil' | 'Media' | 'Difícil';
  prompt: string;
  correct: string;
  wrong: string[];
  hint1: string;
  hint2: string;
  explanation: string;
}[] = [
  {
    id: 'rl-castle-check',
    difficulty: 'Fácil',
    prompt: '¿Está permitido enrocar si tu rey está actualmente en jaque?',
    correct: 'No, nunca puedes usar el enroque para salir de un jaque',
    wrong: [
      'Sí, pero únicamente con el enroque corto',
      'Sí, siempre que la torre no haya sido movida antes',
      'Solo si el jaque lo da un peón',
    ],
    hint1: 'El enroque tiene restricciones estrictas de seguridad sobre las casillas que recorre el rey.',
    hint2: 'Primero debes quitarte el jaque moviendo el rey, bloqueando o capturando la pieza atacante.',
    explanation: 'No se puede enrocar estando en jaque, ni atravesando ni aterrizando en una casilla atacada.',
  },
  {
    id: 'rl-en-passant',
    difficulty: 'Media',
    prompt: '¿Cuándo caduca el derecho a realizar una captura al paso ("en passant")?',
    correct: 'Inmediatamente después del siguiente turno si no la realizas',
    wrong: [
      'Cuando se mueve el rey por primera vez',
      'Tres jugadas después de que el peón enemigo avanzara dos casillas',
      'Nunca caduca mientras ambos peones sigan en esa fila',
    ],
    hint1: 'Solo existe una ventana muy concreta para ejecutar esta captura especial.',
    hint2: 'Debe realizarse como respuesta inmediata al avance doble del peón rival.',
    explanation: 'La captura al paso solo es legal en la jugada inmediatamente posterior al avance de dos casillas del peón rival.',
  },
  {
    id: 'rl-50-move',
    difficulty: 'Media',
    prompt: '¿Qué dos acciones reinician el contador de la regla de las 50 jugadas?',
    correct: 'Mover un peón o capturar cualquier pieza',
    wrong: [
      'Dar jaque o hacer enroque',
      'Mover la dama o el rey',
      'Ofrecer tablas o perder tiempo en el reloj',
    ],
    hint1: 'Piensa en las acciones que son irreversibles en una partida de ajedrez.',
    hint2: 'Los peones no retroceden y las piezas capturadas no vuelven al tablero.',
    explanation: 'Cualquier movimiento de peón o captura reinicia el contador de 50 jugadas sin progreso irreversible.',
  },
  {
    id: 'rl-insufficient',
    difficulty: 'Fácil',
    prompt: '¿Cuál de estas combinaciones es automáticamente tablas por material insuficiente?',
    correct: 'Rey y un alfil contra rey solo',
    wrong: [
      'Rey y un peón contra rey solo',
      'Rey y una torre contra rey solo',
      'Rey y dos alfiles contra rey solo',
    ],
    hint1: 'Busca la única combinación con la que jamás se puede construir un mate en ninguna posición.',
    hint2: 'Un solo peón puede coronar, y una torre o dos alfiles sí pueden dar mate.',
    explanation: 'Rey y alfil (o rey y caballo) contra rey solo no pueden lograr jaque mate bajo ninguna circunstancia.',
  },
  {
    id: 'rl-threefold',
    difficulty: 'Difícil',
    prompt: 'Para que una posición cuente como repetida en la triple repetición, ¿qué debe ser idéntico además de las piezas?',
    correct: 'El turno de juego, los derechos de enroque y posibles capturas al paso',
    wrong: [
      'Únicamente la posición de los dos reyes',
      'El tiempo restante exacto en ambos relojes',
      'Que las tres repeticiones ocurran de forma consecutiva',
    ],
    hint1: 'No basta con que el dibujo del tablero se vea igual a simple vista.',
    hint2: 'Si en una vez podías enrocar o capturar al paso y en otra no, no es la misma posición legal.',
    explanation: 'La triple repetición exige idéntica posición de piezas, mismo jugador al turno y mismos derechos de enroque y al paso.',
  },
  {
    id: 'rl-promo',
    difficulty: 'Fácil',
    prompt: 'Cuando un peón alcanza la última fila, ¿en qué pieza NO puede coronar?',
    correct: 'En un rey ni permanecer como peón',
    wrong: [
      'En un caballo aunque ya tengas dos en el tablero',
      'En una segunda o tercera dama',
      'En una torre o un alfil',
    ],
    hint1: 'Puedes elegir cualquier pieza que no sea única ni mantenga el peón sin transformar.',
    hint2: 'En una partida solo puede existir un rey por bando.',
    explanation: 'Un peón debe coronar obligatoriamente en dama, torre, alfil o caballo, aunque ya existan piezas de ese tipo.',
  },
];

function generateCoordinateQuestion(seq: number): QuizQuestion {
  const type = seq % 3;
  if (type === 0) {
    const f = randInt(0, 7);
    const r = randInt(1, 8);
    const sq = sqName(f, r);
    const light = isLightSquare(f, r);
    const fNum = f + 1;
    return makeShuffledQuestion(
      {
        id: `coord-color-${sq}-${Date.now()}-${seq}`,
        category: 'coordinates',
        categoryLabel: 'Coordenadas',
        difficulty: r <= 2 || f <= 1 ? 'Fácil' : 'Media',
        prompt: `¿De qué color es la casilla ${sq}?`,
        hints: [
          `Recuerda que a1 es oscura: si (columna + fila) es impar es oscura, y si es par es clara.`,
          `La columna "${FILES[f]}" vale ${fNum} y la fila es ${r}: suma ${fNum} + ${r} = ${fNum + r}.`,
        ],
        explanation: `${sq} equivale a (${fNum}, ${r}). Como ${fNum} + ${r} = ${fNum + r} (${(fNum + r) % 2 === 0 ? 'par' : 'impar'}), es una casilla ${light ? 'clara' : 'oscura'}.`,
        fen: '8/8/8/8/8/8/8/8 w - - 0 1',
        highlightSquares: [sq],
      },
      light ? 'Clara (blanca)' : 'Oscura (negra)',
      [
        light ? 'Oscura (negra)' : 'Clara (blanca)',
        'Depende de si juegas con blancas o negras',
        'Cambia si giras el tablero',
      ],
    );
  }

  if (type === 1) {
    const f1 = randInt(1, 6);
    const r1 = randInt(2, 7);
    const knightOffsets = [
      [1, 2], [2, 1], [-1, 2], [-2, 1],
      [1, -2], [2, -1], [-1, -2], [-2, -1],
    ];
    const isValid = Math.random() > 0.45;
    let f2 = f1;
    let r2 = r1;
    if (isValid) {
      const choices = knightOffsets.filter(([df, dr]) => f1 + df >= 0 && f1 + df <= 7 && r1 + dr >= 1 && r1 + dr <= 8);
      const off = pick(choices);
      f2 = f1 + off[0];
      r2 = r1 + off[1];
    } else {
      const wrongOff = pick([[1, 1], [2, 0], [0, 2], [2, 2], [-1, -1], [1, 0]]);
      f2 = Math.max(0, Math.min(7, f1 + wrongOff[0]));
      r2 = Math.max(1, Math.min(8, r1 + wrongOff[1]));
      if (Math.abs(f1 - f2) === 1 && Math.abs(r1 - r2) === 2) r2 = r1;
      if (Math.abs(f1 - f2) === 2 && Math.abs(r1 - r2) === 1) f2 = f1;
    }
    const actuallyValid =
      (Math.abs(f1 - f2) === 1 && Math.abs(r1 - r2) === 2) ||
      (Math.abs(f1 - f2) === 2 && Math.abs(r1 - r2) === 1);
    const s1 = sqName(f1, r1);
    const s2 = sqName(f2, r2);
    const df = Math.abs(f1 - f2);
    const dr = Math.abs(r1 - r2);
    return makeShuffledQuestion(
      {
        id: `coord-knight-${s1}-${s2}-${seq}`,
        category: 'coordinates',
        categoryLabel: 'Coordenadas',
        difficulty: 'Media',
        prompt: `¿Puede un caballo saltar de ${s1} a ${s2} en un solo movimiento?`,
        hints: [
          'Un caballo siempre avanza 2 casillas en una dirección y 1 en la perpendicular (y cambia de color).',
          `La diferencia entre ${s1} y ${s2} es de ${df} en columnas y ${dr} en filas.`,
        ],
        explanation: `Entre ${s1} y ${s2} hay diferencia (${df}, ${dr}). ${actuallyValid ? 'Sí forma una L exacta de caballo.' : 'No forma una L válida (necesita 2 y 1).'}`,
        fen: '8/8/8/8/8/8/8/8 w - - 0 1',
        highlightSquares: [s1, s2],
      },
      actuallyValid ? 'Sí, es un salto válido' : 'No, no forma una L',
      [
        actuallyValid ? 'No, no forma una L' : 'Sí, es un salto válido',
        'Solo si hay una pieza en el camino',
        'Solo en el flanco de rey',
      ],
    );
  }

  // Diagonal check
  const f1 = randInt(0, 6);
  const r1 = randInt(1, 7);
  const sameDiag = Math.random() > 0.45;
  let f2 = f1;
  let r2 = r1;
  if (sameDiag) {
    const step = pick([1, 2, -1, -2].filter((s) => f1 + s >= 0 && f1 + s <= 7 && r1 + s >= 1 && r1 + s <= 8));
    const flip = Math.random() > 0.5 ? 1 : -1;
    if (f1 + step >= 0 && f1 + step <= 7 && r1 + step * flip >= 1 && r1 + step * flip <= 8) {
      f2 = f1 + step;
      r2 = r1 + step * flip;
    } else {
      f2 = f1 + step;
      r2 = r1 + step;
    }
  } else {
    f2 = Math.min(7, f1 + 2);
    r2 = Math.min(8, r1 + 1);
  }
  const exactDiag = f1 !== f2 && Math.abs(f1 - f2) === Math.abs(r1 - r2);
  const s1 = sqName(f1, r1);
  const s2 = sqName(f2, r2);
  return makeShuffledQuestion(
    {
      id: `coord-diag-${s1}-${s2}-${seq}`,
      category: 'coordinates',
      categoryLabel: 'Coordenadas',
      difficulty: 'Difícil',
      prompt: `¿Están ${s1} y ${s2} en la misma diagonal?`,
      hints: [
        'Dos casillas comparten diagonal si la distancia en columnas es exactamente igual a la distancia en filas.',
        `De ${FILES[f1]} a ${FILES[f2]} hay ${Math.abs(f1 - f2)} columnas; de ${r1} a ${r2} hay ${Math.abs(r1 - r2)} filas.`,
      ],
      explanation: `Diferencia horizontal = ${Math.abs(f1 - f2)} y vertical = ${Math.abs(r1 - r2)}. ${exactDiag ? 'Como coinciden, sí están en la misma diagonal.' : 'Como no coinciden, no comparten diagonal.'}`,
      fen: '8/8/8/8/8/8/8/8 w - - 0 1',
      highlightSquares: [s1, s2],
    },
    exactDiag ? 'Sí, comparten diagonal' : 'No, están en diagonales distintas',
    [
      exactDiag ? 'No, están en diagonales distintas' : 'Sí, comparten diagonal',
      'Solo si son de colores opuestos',
      'Únicamente si están en el centro',
    ],
  );
}

function generatePieceMovesQuestion(seq: number): QuizQuestion {
  const pieces = [
    {
      symbol: 'N',
      name: 'caballo',
      prompt: 'En un tablero vacío, ¿cuántas casillas puede atacar un caballo colocado en una esquina (como a1)?',
      correct: '2 casillas',
      wrong: ['3 casillas', '4 casillas', '8 casillas'],
      hint1: 'Desde una esquina muchas de las 8 direcciones en L se salen del tablero.',
      hint2: 'Desde a1 solo puede saltar a b3 y a c2.',
      explanation: 'Un caballo en esquina solo dispone de 2 saltos válidos (por ejemplo, desde a1: b3 y c2).',
      fen: '8/8/8/8/8/8/8/N7 w - - 0 1',
      difficulty: 'Fácil' as const,
      highlightSquares: ['a1'],
    },
    {
      symbol: 'N',
      name: 'caballo centro',
      prompt: 'En un tablero vacío, ¿cuántas casillas puede atacar un caballo situado en el centro (como e4)?',
      correct: '8 casillas',
      wrong: ['6 casillas', '7 casillas', '10 casillas'],
      hint1: 'Por eso los entrenadores dicen "caballo en el borde, caballo torpe".',
      hint2: 'En el centro no pierde ninguna de sus ocho posibles trayectorias en L.',
      explanation: 'Un caballo centralizado en e4 domina exactamente 8 casillas distintas.',
      fen: '8/8/8/8/4N3/8/8/8 w - - 0 1',
      difficulty: 'Fácil' as const,
      highlightSquares: ['e4'],
    },
    {
      symbol: 'R',
      name: 'torre',
      prompt: 'En un tablero vacío, ¿cuántas casillas puede alcanzar una torre sin importar en qué casilla esté?',
      correct: '14 casillas',
      wrong: ['12 casillas', '16 casillas', '15 casillas'],
      hint1: 'A diferencia del alfil y el caballo, la torre nunca pierde alcance en las esquinas.',
      hint2: 'Suma 7 casillas libres en su fila + 7 casillas libres en su columna.',
      explanation: 'Desde cualquier punto de un tablero 8×8 vacío, una torre controla siempre 7 + 7 = 14 casillas.',
      fen: '8/8/8/3R4/8/8/8/8 w - - 0 1',
      difficulty: 'Media' as const,
      highlightSquares: ['d5'],
    },
    {
      symbol: 'B',
      name: 'alfil',
      prompt: 'En un tablero vacío, ¿cuántas casillas puede alcanzar un alfil desde una esquina (como h1)?',
      correct: '7 casillas',
      wrong: ['8 casillas', '13 casillas', '6 casillas'],
      hint1: 'En una esquina solo tiene acceso a una gran diagonal.',
      hint2: 'Cuenta desde g2 hasta a8 sin incluir la propia casilla h1.',
      explanation: 'Desde una esquina, un alfil controla únicamente las 7 casillas de la gran diagonal.',
      fen: '8/8/8/8/8/8/8/7B w - - 0 1',
      difficulty: 'Fácil' as const,
      highlightSquares: ['h1'],
    },
    {
      symbol: 'Q',
      name: 'dama',
      prompt: 'En un tablero vacío, ¿cuántas casillas controla una dama ubicada en d4?',
      correct: '27 casillas',
      wrong: ['21 casillas', '24 casillas', '28 casillas'],
      hint1: 'La dama combina los movimientos de una torre y un alfil.',
      hint2: 'En d4 tiene 14 casillas de torre + 13 casillas de alfil.',
      explanation: 'En una casilla central como d4, la dama domina 14 + 13 = 27 casillas.',
      fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1',
      difficulty: 'Difícil' as const,
      highlightSquares: ['d4'],
    },
    {
      symbol: 'K',
      name: 'rey',
      prompt: '¿Cuál es el valor relativo clásico que se asigna a una torre en ajedrez?',
      correct: '5 puntos',
      wrong: ['3 puntos', '4 puntos', '9 puntos'],
      hint1: 'Vale más que un alfil o un caballo, pero bastante menos que una dama.',
      hint2: 'Equivale aproximadamente a cinco peones.',
      explanation: 'La escala clásica orientativa es: peón = 1, caballo/alfil = 3, torre = 5 y dama = 9.',
      difficulty: 'Fácil' as const,
    },
  ];
  const item = pieces[seq % pieces.length];
  return makeShuffledQuestion(
    {
      id: `pm-${item.name}-${seq}`,
      category: 'piece-moves',
      categoryLabel: 'Movimientos',
      difficulty: item.difficulty,
      prompt: item.prompt,
      hints: [item.hint1, item.hint2],
      explanation: item.explanation,
      fen: item.fen,
      highlightSquares: item.highlightSquares,
    },
    item.correct,
    item.wrong,
  );
}

function generateTacticsQuestion(puzzleIdx: number): QuizQuestion {
  const p = TACTICAL_PUZZLES[puzzleIdx % TACTICAL_PUZZLES.length];
  const correctMove = `${p.solutionFrom} → ${p.solutionTo}`;
  const candidatePool = [
    'e2 → e4', 'd2 → d4', 'g1 → f3', 'a1 → h1', 'g8 → f6', 'f7 → g8', 'c4 → f7', 'h5 → f5', 'b7 → b8', 'a7 → b7', 'e5 → d7', 'g3 → h3',
  ].filter((m) => m !== correctMove);
  return makeShuffledQuestion(
    {
      id: `tac-${p.id}-${puzzleIdx}`,
      category: 'tactics',
      categoryLabel: 'Táctica',
      difficulty: p.difficulty,
      prompt: `Juegan Blancas · "${p.title}" (${p.theme}): ¿cuál es la jugada ganadora?`,
      hints: [
        p.hint,
        `Observa con atención la pieza situada en ${p.solutionFrom}.`,
      ],
      explanation: p.explanation,
      fen: p.fen,
      highlightSquares: [p.solutionFrom],
    },
    correctMove,
    shuffle(candidatePool).slice(0, 3),
  );
}

export function generateQuiz(
  category: QuizCategory,
  difficulty: QuizDifficulty,
  count: number,
): QuizQuestion[] {
  const matchesDiff = (q: QuizQuestion) => difficulty === 'all' || q.difficulty === difficulty;
  const pool: QuizQuestion[] = [];

  const want = (cat: Exclude<QuizCategory, 'mix'>) => category === 'mix' || category === cat;

  if (want('tactics')) {
    TACTICAL_PUZZLES.forEach((_, idx) => {
      const q = generateTacticsQuestion(idx);
      if (matchesDiff(q)) pool.push(q);
    });
  }

  if (want('openings')) {
    OPENING_BANK.forEach((op) => {
      const q = makeShuffledQuestion(
        {
          id: `${op.id}-${Math.random().toString(36).slice(2, 6)}`,
          category: 'openings',
          categoryLabel: 'Aperturas',
          difficulty: op.difficulty,
          prompt: `¿Qué apertura se produce tras ${op.moves}?`,
          hints: [op.hint1, op.hint2],
          explanation: op.explanation,
          fen: op.fen,
        },
        op.name,
        op.wrong,
      );
      if (matchesDiff(q)) pool.push(q);
    });
  }

  if (want('endgames')) {
    ENDGAME_BANK.forEach((eg) => {
      const q = makeShuffledQuestion(
        {
          id: `${eg.id}-${Math.random().toString(36).slice(2, 6)}`,
          category: 'endgames',
          categoryLabel: 'Finales',
          difficulty: eg.difficulty,
          prompt: eg.prompt,
          hints: [eg.hint1, eg.hint2],
          explanation: eg.explanation,
          fen: eg.fen,
        },
        eg.correct,
        eg.wrong,
      );
      if (matchesDiff(q)) pool.push(q);
    });
  }

  if (want('rules')) {
    RULES_BANK.forEach((rl) => {
      const q = makeShuffledQuestion(
        {
          id: `${rl.id}-${Math.random().toString(36).slice(2, 6)}`,
          category: 'rules',
          categoryLabel: 'Reglas',
          difficulty: rl.difficulty,
          prompt: rl.prompt,
          hints: [rl.hint1, rl.hint2],
          explanation: rl.explanation,
        },
        rl.correct,
        rl.wrong,
      );
      if (matchesDiff(q)) pool.push(q);
    });
  }

  if (want('piece-moves')) {
    for (let i = 0; i < 6; i++) {
      const q = generatePieceMovesQuestion(i);
      if (matchesDiff(q)) pool.push(q);
    }
  }

  if (want('coordinates')) {
    const coordTarget = category === 'coordinates' ? Math.max(count, 10) : 6;
    let attempts = 0;
    let added = 0;
    while (added < coordTarget && attempts < 40) {
      const q = generateCoordinateQuestion(attempts);
      attempts++;
      if (matchesDiff(q)) {
        pool.push(q);
        added++;
      }
    }
  }

  // Fallback: if strict difficulty left too few items, fill from coordinates or same category
  let fallbackSeq = 0;
  const shuffledPool = shuffle(pool);
  while (shuffledPool.length < count && fallbackSeq < 25) {
    const extra = category === 'tactics'
      ? generateTacticsQuestion(fallbackSeq)
      : category === 'piece-moves'
        ? generatePieceMovesQuestion(fallbackSeq)
        : generateCoordinateQuestion(fallbackSeq + 100);
    if (!shuffledPool.some((x) => x.prompt === extra.prompt)) {
      shuffledPool.push(extra);
    }
    fallbackSeq++;
  }

  return shuffledPool.slice(0, count);
}
