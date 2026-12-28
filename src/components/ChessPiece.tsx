import React from 'react';
import type { Color, PieceSetId, PieceType } from '../chess/types.ts';

interface ChessPieceProps {
  type: PieceType;
  color: Color;
  pieceSet?: PieceSetId;
  className?: string;
}

const UNICODE_GLYPHS: Record<PieceType, string> = {
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
  a: '♗',
  c: '♖',
};

const MINIMAL_LABELS: Record<PieceType, string> = {
  k: 'R',
  q: 'D',
  r: 'T',
  b: 'A',
  n: 'C',
  p: 'P',
  a: 'Z',
  c: 'L',
};

export const ChessPiece: React.FC<ChessPieceProps> = ({
  type,
  color,
  pieceSet = 'neo',
  className = 'w-full h-full',
}) => {
  const isWhite = color === 'w';
  const fill = isWhite ? '#FCFAF5' : '#1E2229';
  const fillShade = isWhite ? '#DFD8CC' : '#121418';
  const stroke = isWhite ? '#1D2025' : '#F3F4F6';
  const detailStroke = isWhite ? '#252930' : '#D1D5DB';

  if (pieceSet === 'editorial') {
    return (
      <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
        <text
          x="50"
          y="78"
          textAnchor="middle"
          fontSize={type === 'p' ? 70 : 78}
          fontFamily="Georgia, 'Times New Roman', serif"
          fill={isWhite ? '#FFFDF8' : '#191C21'}
          stroke={isWhite ? '#1A1D21' : '#E5E7EB'}
          strokeWidth={isWhite ? 3.2 : 1.8}
          paintOrder="stroke fill"
        >
          {UNICODE_GLYPHS[type]}
        </text>
        {(type === 'a' || type === 'c') && (
          <circle
            cx="75"
            cy="24"
            r="11"
            fill={isWhite ? '#157347' : '#2E9E68'}
            stroke="#fff"
            strokeWidth="2.5"
          />
        )}
      </svg>
    );
  }

  if (pieceSet === 'minimal') {
    const isRoyal = type === 'k' || type === 'q';
    return (
      <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
        {isRoyal ? (
          <rect
            x="16"
            y="16"
            width="68"
            height="68"
            rx={type === 'k' ? '14' : '34'}
            fill={fill}
            stroke={stroke}
            strokeWidth="5"
          />
        ) : type === 'p' ? (
          <circle cx="50" cy="54" r="28" fill={fill} stroke={stroke} strokeWidth="5" />
        ) : (
          <polygon
            points={
              type === 'r' || type === 'c'
                ? '22,20 78,20 78,80 22,80'
                : type === 'b' || type === 'a'
                  ? '50,14 82,78 18,78'
                  : '50,14 84,50 50,86 16,50'
            }
            fill={fill}
            stroke={stroke}
            strokeWidth="5"
            strokeLinejoin="round"
          />
        )}
        <text
          x="50"
          y={type === 'b' || type === 'a' ? 68 : type === 'p' ? 63 : 62}
          textAnchor="middle"
          fontSize="32"
          fontWeight="700"
          fontFamily="'Manrope', system-ui, sans-serif"
          fill={isWhite ? '#141619' : '#F3F4F6'}
        >
          {MINIMAL_LABELS[type]}
        </text>
      </svg>
    );
  }

  const sw = pieceSet === 'staunton' ? 3.2 : 3.8;
  const lineCap = 'round';
  const lineJoin = 'round';

  // Neo & Staunton crafted vector silhouettes
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      style={{
        filter:
          pieceSet === 'staunton'
            ? isWhite
              ? 'drop-shadow(0 2px 1.8px rgba(0,0,0,0.28))'
              : 'drop-shadow(0 2px 2px rgba(0,0,0,0.42))'
            : 'drop-shadow(0 1.5px 1px rgba(0,0,0,0.2))',
      }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`g-${color}-${type}-${pieceSet}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={fill} />
          <stop offset="100%" stopColor={fillShade} />
        </linearGradient>
      </defs>

      {type === 'p' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <path
            d="M32 82 L68 82 C68 72 60 66 56 58 L44 58 C40 66 32 72 32 82 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <rect x="26" y="80" width="48" height="7" rx="3.5" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <path d="M39 50 Q50 56 61 50" fill="none" stroke={detailStroke} strokeWidth="2.8" />
          <circle cx="50" cy="36" r="15" fill={`url(#g-${color}-${type}-${pieceSet})`} />
        </g>
      )}

      {type === 'r' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <path
            d="M27 20 L36 20 L36 28 L45 28 L45 20 L55 20 L55 28 L64 28 L64 20 L73 20 L73 36 L65 42 L67 74 L74 80 L26 80 L33 74 L35 42 L27 36 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <rect x="22" y="80" width="56" height="8" rx="3" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <line x1="35" y1="42" x2="65" y2="42" stroke={detailStroke} strokeWidth="2.4" />
          <line x1="33" y1="73" x2="67" y2="73" stroke={detailStroke} strokeWidth="2.4" />
        </g>
      )}

      {type === 'n' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <path
            d="M26 80 L74 80 C74 66 72 48 64 34 C58 24 49 18 40 16 L42 25 C34 26 27 34 24 44 C21 51 24 58 31 58 C36 58 41 53 46 51 C44 60 36 69 26 80 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <rect x="22" y="80" width="56" height="8" rx="3" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <circle cx="38" cy="37" r="2.6" fill={detailStroke} stroke="none" />
          <path d="M52 24 C59 35 63 50 64 68" fill="none" stroke={detailStroke} strokeWidth="2.4" />
        </g>
      )}

      {type === 'b' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <circle cx="50" cy="18" r="6" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <path
            d="M50 24 C63 34 68 48 60 62 L64 74 L36 74 L40 62 C32 48 37 34 50 24 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <path d="M24 81 Q50 74 76 81 L76 87 Q50 82 24 87 Z" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <line x1="50" y1="36" x2="50" y2="54" stroke={detailStroke} strokeWidth="2.8" />
          <line x1="42" y1="45" x2="58" y2="45" stroke={detailStroke} strokeWidth="2.8" />
          <line x1="39" y1="64" x2="61" y2="64" stroke={detailStroke} strokeWidth="2.4" />
        </g>
      )}

      {type === 'q' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <path
            d="M18 32 L32 54 L41 26 L50 52 L59 26 L68 54 L82 32 L72 74 L28 74 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <circle cx="17" cy="29" r="5" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <circle cx="40" cy="22" r="5" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <circle cx="60" cy="22" r="5" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <circle cx="83" cy="29" r="5" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <path d="M28 68 Q50 61 72 68" fill="none" stroke={detailStroke} strokeWidth="2.5" />
          <rect x="24" y="75" width="52" height="12" rx="4" fill={`url(#g-${color}-${type}-${pieceSet})`} />
        </g>
      )}

      {type === 'k' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <line x1="50" y1="12" x2="50" y2="30" strokeWidth="4.8" />
          <line x1="41" y1="20" x2="59" y2="20" strokeWidth="4.8" />
          <path
            d="M50 32 C61 24 78 26 80 42 C81 53 72 62 66 68 L69 75 L31 75 L34 68 C28 62 19 53 20 42 C22 26 39 24 50 32 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <line x1="50" y1="34" x2="50" y2="66" stroke={detailStroke} strokeWidth="2.5" />
          <path d="M32 67 Q50 61 68 67" fill="none" stroke={detailStroke} strokeWidth="2.5" />
          <rect x="24" y="75" width="52" height="12" rx="4" fill={`url(#g-${color}-${type}-${pieceSet})`} />
        </g>
      )}

      {/* Archbishop (Bishop + Knight) */}
      {type === 'a' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <path
            d="M27 80 L73 80 C73 62 66 44 54 28 L50 18 L43 26 C33 36 27 52 27 80 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <rect x="22" y="80" width="56" height="8" rx="3" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <path d="M40 44 L50 34 L60 44 L50 54 Z" fill={isWhite ? '#157347' : '#2E9E68'} stroke={stroke} strokeWidth="2.2" />
          <text x="50" y="72" textAnchor="middle" fontSize="14" fontWeight="700" fill={detailStroke} stroke="none">
            A
          </text>
        </g>
      )}

      {/* Chancellor (Rook + Knight) */}
      {type === 'c' && (
        <g stroke={stroke} strokeWidth={sw} strokeLinecap={lineCap} strokeLinejoin={lineJoin}>
          <path
            d="M28 20 L40 20 L40 28 L60 28 L60 20 L72 20 L72 36 L65 44 L69 75 L74 80 L26 80 L31 75 L35 44 L28 36 Z"
            fill={`url(#g-${color}-${type}-${pieceSet})`}
          />
          <rect x="22" y="80" width="56" height="8" rx="3" fill={`url(#g-${color}-${type}-${pieceSet})`} />
          <circle cx="50" cy="54" r="10" fill={isWhite ? '#157347' : '#2E9E68'} stroke={stroke} strokeWidth="2.2" />
          <text x="50" y="59" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff" stroke="none">
            C
          </text>
        </g>
      )}
    </svg>
  );
};
