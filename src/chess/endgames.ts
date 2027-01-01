export interface EndgameDrill {
  id: string;
  title: string;
  category: 'Peones' | 'Mates básicos' | 'Torres' | 'Piezas menores';
  difficulty: 'Básico' | 'Intermedio' | 'Avanzado';
  goal: 'win' | 'draw';
  goalLabel: string;
  fen: string;
  tip: string;
  parMoves?: number;
}

export const ENDGAME_DRILLS: EndgameDrill[] = [
  {
    id: 'mate_dama',
    title: 'Mate con Dama y Rey',
    category: 'Mates básicos',
    difficulty: 'Básico',
    goal: 'win',
    goalLabel: 'Consigue jaque mate con blancas',
    fen: '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1',
    tip: 'Acerca tu rey y acorrala al rey enemigo en el borde del tablero evitando el ahogado.',
    parMoves: 10,
  },
  {
    id: 'mate_torre',
    title: 'Mate con Torre y Rey',
    category: 'Mates básicos',
    difficulty: 'Básico',
    goal: 'win',
    goalLabel: 'Consigue jaque mate con blancas',
    fen: '4k3/8/8/8/8/8/R7/4K3 w - - 0 1',
    tip: 'Usa la técnica de cortar filas y pon tu rey frente al rey rival para obligarlo a retroceder.',
    parMoves: 16,
  },
  {
    id: 'oposicion_peon',
    title: 'Oposición y coronación',
    category: 'Peones',
    difficulty: 'Básico',
    goal: 'win',
    goalLabel: 'Gana coronando el peón',
    fen: '4k3/8/8/8/3PK3/8/8/8 w - - 0 1',
    tip: 'Lleva tu rey por delante del peón. Tu rey en sexta fila casi siempre garantiza la victoria.',
    parMoves: 12,
  },
  {
    id: 'regla_cuadrado',
    title: 'La regla del cuadrado',
    category: 'Peones',
    difficulty: 'Básico',
    goal: 'win',
    goalLabel: 'Corona antes de que el rey te alcance',
    fen: '8/8/8/P7/7k/8/8/4K3 w - - 0 1',
    tip: 'Avanza el peón sin dudar: si el rey negro queda fuera del cuadrado, no podrá detenerlo.',
    parMoves: 8,
  },
  {
    id: 'lucena_torre',
    title: 'Torre y peón (Construye el puente)',
    category: 'Torres',
    difficulty: 'Intermedio',
    goal: 'win',
    goalLabel: 'Corona el peón para ganar',
    fen: '3k4/3P4/8/8/8/3K4/4R3/2r5 w - - 0 1',
    tip: 'El truco de Lucena: activa la torre en la cuarta fila para cubrir los jaques rivales al salir tu rey.',
    parMoves: 12,
  },
  {
    id: 'peon_pasado_alejado',
    title: 'Peón pasado alejado',
    category: 'Peones',
    difficulty: 'Intermedio',
    goal: 'win',
    goalLabel: 'Desvía al rey rival y gana el final',
    fen: '8/5pp1/8/P7/4k3/4K3/6PP/8 w - - 0 1',
    tip: 'Usa el peón a5 como señuelo para alejar al rey negro y después devora los peones del flanco de rey.',
    parMoves: 18,
  },
  {
    id: 'mate_dos_alfiles',
    title: 'Mate con dos Alfiles',
    category: 'Piezas menores',
    difficulty: 'Avanzado',
    goal: 'win',
    goalLabel: 'Empuja al rey a una esquina y da mate',
    fen: '4k3/8/8/8/8/3BB3/4K3/8 w - - 0 1',
    tip: 'Coloca tus alfiles en diagonales paralelas para encoger el espacio disponible del rey enemigo.',
    parMoves: 20,
  },
  {
    id: 'defensa_oposicion',
    title: 'Defensa de la oposición (Tablas)',
    category: 'Peones',
    difficulty: 'Intermedio',
    goal: 'draw',
    goalLabel: 'Sostén la oposición con blancas y logra tablas',
    fen: '8/8/4k3/4p3/8/4K3/8/8 w - - 0 1',
    tip: 'Coloca tu rey frente al peón o frente al rey enemigo cuando sea posible. Bloquear el avance evita la coronación.',
  },
];
