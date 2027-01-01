export type OpeningCategory = 'abiertas' | 'semiabiertas' | 'cerradas' | 'flanco' | 'gambitos';

export interface OpeningEntry {
  id: string;
  eco: string;
  name: string;
  category: OpeningCategory;
  difficulty: 'Básica' | 'Intermedia' | 'Avanzada';
  popularity: number; // 1..5
  moves: string[];
  summary: string;
  whitePlan: string[];
  blackPlan: string[];
  keyTrap?: string;
}

export const OPENING_CATEGORY_LABELS: Record<'todas' | OpeningCategory, string> = {
  todas: 'Todas',
  abiertas: 'Abiertas',
  semiabiertas: 'Semiabiertas',
  cerradas: 'Cerradas',
  flanco: 'Flanco',
  gambitos: 'Gambitos',
};

export const OPENINGS_LIBRARY: OpeningEntry[] = [
  {
    id: 'italiana',
    eco: 'C50',
    name: 'Apertura Italiana',
    category: 'abiertas',
    difficulty: 'Básica',
    popularity: 5,
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O'],
    summary:
      'Desarrollo rápido y armonioso apuntando directamente al punto débil f7 mientras prepara el dominio central con d3/d4.',
    whitePlan: [
      'Consolidar el centro con c3 y d3 (o d4 en el momento oportuno).',
      'Maniobrar el caballo de b1 hacia d2-f1-g3 para atacar el flanco de rey.',
      'Mantener la presión constante sobre f7 y e5.',
    ],
    blackPlan: [
      'Completar el enroque rápido y sostener el peón de e5.',
      'Vigilar el salto de caballo a g5 o la ruptura central d4.',
      'Buscar contrajuego con ...a6, ...Ba7 y ...d5 cuando sea seguro.',
    ],
    keyTrap: 'Si negras se precipitan sin cubrir f7, ideas tácticas con Bxf7+ y Ng5 pueden decidir la partida en pocas jugadas.',
  },
  {
    id: 'espanyola',
    eco: 'C65',
    name: 'Apertura Española (Ruy López)',
    category: 'abiertas',
    difficulty: 'Intermedia',
    popularity: 5,
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O'],
    summary:
      'La apertura más clásica y estratégica del ajedrez. Blancas presionan de forma indirecta el centro atacando al defensor de e5.',
    whitePlan: [
      'Construir el centro ideal con c3 y d4 tras proteger e4 con Re1.',
      'Llevar el caballo por d2-f1-g3/e3 hacia el ataque.',
      'Aprovechar la ligera ventaja de espacio en ambos flancos.',
    ],
    blackPlan: [
      'Defender e5 con firmeza y activar el alfil por b7 o las piezas en el flanco de dama.',
      'Preparar contragolpes centrales como ...d5 o ...c5.',
      'Neutralizar la presión de la diagonal a2-g8.',
    ],
  },
  {
    id: 'escocesa',
    eco: 'C45',
    name: 'Apertura Escocesa',
    category: 'abiertas',
    difficulty: 'Básica',
    popularity: 4,
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5', 'Be3', 'Qf6', 'c3', 'Nge7'],
    summary:
      'Abre el centro desde la tercera jugada buscando iniciativa inmediata, líneas claras y ventaja de espacio.',
    whitePlan: [
      'Dominar el centro con el peón en e4 y las piezas activas.',
      'Proteger d4 con c3 y preparar Bc4 o Bb5.',
      'Explotar cualquier retraso de desarrollo rival.',
    ],
    blackPlan: [
      'Aumentar la presión sobre el caballo de d4 y el peón e4.',
      'Lograr ...d5 para igualar el centro.',
      'Cambiar piezas menores si alivia la presión.',
    ],
  },
  {
    id: 'siciliana_dragon',
    eco: 'B70',
    name: 'Defensa Siciliana (Dragón)',
    category: 'semiabiertas',
    difficulty: 'Avanzada',
    popularity: 5,
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6', 'Be3', 'Bg7', 'f3', 'O-O', 'Qd2', 'Nc6'],
    summary:
      'Una batalla de ataques opuestos: el alfil fianchetado en g7 barre la gran diagonal mientras blancas lanzan una tormenta de peones.',
    whitePlan: [
      'Enrocar largo (O-O-O) y empujar h4-h5 para abrir la columna h.',
      'Cambiar el fuerte alfil de g7 mediante Be3-Qd2-Bh6.',
      'Sacrificar en d5 o h5 si se debilita el rey negro.',
    ],
    blackPlan: [
      'Atacar el flanco de dama con ...Rc8, ...Qa5 y ...Nc4.',
      'Vigilar el clásico sacrificio de calidad ...Rxc3.',
      'Presionar el centro con ...d5 en cuanto sea tácticamente viable.',
    ],
    keyTrap: 'Omitir ...O-O o descuidar h4-h5 suele provocar ataques de mate muy rápidos por la columna h.',
  },
  {
    id: 'siciliana_najdorf',
    eco: 'B90',
    name: 'Siciliana Najdorf',
    category: 'semiabiertas',
    difficulty: 'Avanzada',
    popularity: 5,
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5', 'Nb3', 'Be6', 'f3', 'Be7'],
    summary:
      'La favorita de campeones mundiales. La profiláctica ...a6 quita b5 a las piezas blancas y prepara expansión agresiva.',
    whitePlan: [
      'Luchar por la casilla d5 con piezas ligeras y control central.',
      'Enrocar corto o largo según la estructura y avanzar f3/g4.',
      'Aprovechar la ligera debilidad de d6.',
    ],
    blackPlan: [
      'Ganar espacio con ...e5 y ...b5 y dominar la columna c.',
      'Activar la pareja de alfiles y buscar rupturas con ...d5.',
      'Crear contrajuego dinámico en el flanco de dama.',
    ],
  },
  {
    id: 'francesa',
    eco: 'C10',
    name: 'Defensa Francesa (Avance)',
    category: 'semiabiertas',
    difficulty: 'Intermedia',
    popularity: 4,
    moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6', 'a3', 'c4'],
    summary:
      'Sólida y estratégica: negras invitan a blancas a cerrar el centro para después golpear la base de la cadena en d4.',
    whitePlan: [
      'Mantener firme el centro d4-e5 con c3.',
      'Desarrollar el ataque en el flanco de rey aprovechando la ventaja de espacio.',
      'Evitar que el alfil malo de c8 encuentre actividad.',
    ],
    blackPlan: [
      'Atacar la cadena con ...c5, ...Nc6 y ...Qb6.',
      'Romper con ...f6 cuando blancas se sobreextiendan.',
      'Maniobrar el alfil de c8 hacia a6 o cambiarlo por el bueno rival.',
    ],
  },
  {
    id: 'carokann',
    eco: 'B12',
    name: 'Defensa Caro-Kann',
    category: 'semiabiertas',
    difficulty: 'Básica',
    popularity: 4,
    moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6', 'Be2', 'c5', 'Be3', 'Nc6'],
    summary:
      'Estructura extraordinariamente sólida que permite desarrollar el alfil de dama fuera de la cadena antes de jugar ...e6.',
    whitePlan: [
      'Ganar espacio en el centro y limitar el alfil de f5.',
      'Controlar las rupturas ...c5 y ...f6.',
      'Atacar el centro con c3 o c4 tras completar desarrollo.',
    ],
    blackPlan: [
      'Situar el alfil en f5 (o g4) con libertad y asegurar una estructura sana.',
      'Presionar d4 con ...c5 y ...Nc6.',
      'Transicionar a finales cómodos gracias a la estructura de peones.',
    ],
  },
  {
    id: 'escandinava',
    eco: 'B01',
    name: 'Defensa Escandinava',
    category: 'semiabiertas',
    difficulty: 'Básica',
    popularity: 3,
    moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'c6', 'Bc4', 'Bf5'],
    summary:
      'Desafía el centro desde la primera jugada para obtener una estructura sólida con el alfil de c8 muy activo.',
    whitePlan: [
      'Ganar tiempos atacando la dama con Nc3 y Bd2/Ne5.',
      'Dominar el centro con d4 y desarrollar rápidamente hacia el flanco de rey.',
      'Impedir que negras completen ...Bf5 y ...e6 sin concesiones.',
    ],
    blackPlan: [
      'Retirar la dama a una casilla segura (a5 o d6).',
      'Crear una fortaleza con ...c6, ...Bf5, ...e6 y ...Nbd7.',
      'Buscar finales donde la sólida estructura brille.',
    ],
  },
  {
    id: 'gambito_dama',
    eco: 'D30',
    name: 'Gambito de Dama Declinado',
    category: 'cerradas',
    difficulty: 'Básica',
    popularity: 5,
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'h6', 'Bh4', 'b6'],
    summary:
      'Pilar del ajedrez posicional: blancas luchan por el control central ofreciendo temporalmente el peón c.',
    whitePlan: [
      'Mantener la tensión en c4/d5 y presionar el flanco de dama.',
      'Ejecutar el ataque de minorías (a4-b4-b5) tras un cambio en d5.',
      'Dominar la columna c con las torres.',
    ],
    blackPlan: [
      'Sostener el punto fuerte d5 y completar el enroque.',
      'Liberar el alfil de c8 con ...b6/...Bb7 o ...c5.',
      'Desafiar la presión sobre el caballo de f6.',
    ],
  },
  {
    id: 'londres',
    eco: 'D02',
    name: 'Sistema Londres',
    category: 'cerradas',
    difficulty: 'Básica',
    popularity: 5,
    moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nd2', 'e6', 'Ngf3', 'Bd6', 'Bg3'],
    summary:
      'Esquema universal y muy fiable: sólido como una roca, fácil de recordar y peligroso para el rival distraído.',
    whitePlan: [
      'Montar la pirámide c3-d4-e3 con alfil activo en f4/g3.',
      'Ocupar la casilla de avanzada e5 con el caballo.',
      'Buscar ataque en el flanco de rey con Bd3 y Ne5.',
    ],
    blackPlan: [
      'Cuestionar el centro rápidamente con ...c5 y ...Qb6.',
      'Cambiar el alfil fuerte de f4 con ...Bd6 o ...Nh5.',
      'Aprovechar la ligera pasividad en el flanco de dama blanco.',
    ],
  },
  {
    id: 'india_rey',
    eco: 'E90',
    name: 'Defensa India de Rey',
    category: 'cerradas',
    difficulty: 'Avanzada',
    popularity: 4,
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5', 'O-O', 'Nc6', 'd5', 'Ne7'],
    summary:
      'Hipermoderna y explosiva: negras ceden espacio central para lanzar después un furioso ataque contra el rey blanco.',
    whitePlan: [
      'Expandirse en el flanco de dama con c5 y abrir la columna c.',
      'Controlar las rupturas ...f5 con f3 o Ne1-d3.',
      'Llegar primero al flanco de dama antes de que madure el ataque negro.',
    ],
    blackPlan: [
      'Retirar el caballo con ...Nd7/...Ne8 y lanzar ...f5-f4.',
      'Empujar ...g5-g4 con ataque total hacia el rey enemigo.',
      'Aprovechar la fuerza del alfil fianchetado en g7.',
    ],
  },
  {
    id: 'inglesa',
    eco: 'A20',
    name: 'Apertura Inglesa',
    category: 'flanco',
    difficulty: 'Intermedia',
    popularity: 4,
    moves: ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2', 'Nb6', 'Nf3', 'Nc6', 'O-O'],
    summary:
      'Flexible y sofisticada: controla d5 desde el flanco y suele transponer a esquemas favorables de Siciliana con tiempo de más.',
    whitePlan: [
      'Dominar las casillas claras con el alfil en g2.',
      'Presionar el flanco de dama con Rb1, b4 y b5.',
      'Aprovechar la estructura flexible de peones.',
    ],
    blackPlan: [
      'Ocupar el centro con ...e5 y ...d5 antes de que blancas cierren.',
      'Ubicar piezas activas en d4 o c5.',
      'Frenar la expansión de peones blancos con ...a5.',
    ],
  },
  {
    id: 'gambito_rey',
    eco: 'C30',
    name: 'Gambito de Rey',
    category: 'gambitos',
    difficulty: 'Avanzada',
    popularity: 3,
    moves: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'h4', 'g4', 'Ne5', 'Nf6', 'Bc4', 'd5', 'exd5'],
    summary:
      'Puro romanticismo ajedrecístico: sacrifica un peón en la jugada 2 para abrir la columna f y desatar un ataque fulminante.',
    whitePlan: [
      'Desarrollar velozmente hacia f7 con Bc4 y Nf3.',
      'Abrir la columna f tras el enroque corto.',
      'Mantener el rey negro en el centro todo el tiempo posible.',
    ],
    blackPlan: [
      'Evitar la codicia excesiva y contraatacar el centro con ...d5.',
      'Devolver el peón en el momento ideal para activar las piezas.',
      'Explotar la debilidad de la diagonal e1-h4.',
    ],
    keyTrap: 'Aferrarse al peón extra con jugadas lentas suele ser fatal frente al ritmo de desarrollo blanco.',
  },
  {
    id: 'gambito_dama_acep',
    eco: 'D20',
    name: 'Gambito de Dama Aceptado',
    category: 'gambitos',
    difficulty: 'Intermedia',
    popularity: 3,
    moves: ['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5', 'O-O', 'a6', 'Qe2', 'b5'],
    summary:
      'En lugar de aferrarse al peón c4, negras lo capturan para abrir el centro y golpear luego con ...c5.',
    whitePlan: [
      'Recuperar c4 rápidamente con desarrollo armonioso.',
      'Aprovechar la ventaja espacial si negras se retrasan.',
      'Dominar el centro con e4 o jugar contra el peón dama aislado.',
    ],
    blackPlan: [
      'Liberar el juego con ...c5 y ...a6/...b5.',
      'Desarrollar el alfil de dama en b7 con gran diagonal.',
      'Neutralizar la presión central antes de llegar al mediojuego.',
    ],
  },
];
