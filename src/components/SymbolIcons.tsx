import React from 'react';
import type { MoveClassification } from '../chess/types.ts';

interface IconProps {
  className?: string;
  size?: number;
}

/**
 * Refined dual-tone vector badges for chess move classifications with faceted depth,
 * optical balance, and crisp legibility at both badge (14px) and hero (28px+) sizes.
 */
export const ClassificationIconSvg: React.FC<{
  classification: MoveClassification;
  className?: string;
  inverted?: boolean;
}> = ({ classification, className = 'w-4 h-4', inverted = false }) => {
  const stroke = inverted ? '#ffffff' : 'currentColor';
  const fill = inverted ? '#ffffff' : 'currentColor';

  switch (classification) {
    case 'brillante':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 1.8l1.25 2.7L16 5.75l-2.75 1.25L12 9.7l-1.25-2.7L8 5.75l2.75-1.25L12 1.8z"
            fill={fill}
            opacity="0.95"
          />
          <path
            d="M6.6 6.4l2.2 0 .5 8.1-1.9 0-.8-8.1zM15.2 6.4l2.2 0-.8 8.1-1.9 0 .5-8.1z"
            fill={fill}
            stroke={stroke}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <circle cx="8.3" cy="18.6" r="1.95" fill={fill} />
          <circle cx="15.7" cy="18.6" r="1.95" fill={fill} />
          <circle cx="7.7" cy="18" r="0.55" fill={inverted ? '#06b6d4' : '#ffffff'} opacity="0.55" />
          <circle cx="15.1" cy="18" r="0.55" fill={inverted ? '#06b6d4' : '#ffffff'} opacity="0.55" />
          <path
            d="M19.8 3.2l.45.95.95.45-.95.45-.45.95-.45-.95-.95-.45.95-.45.45-.95z"
            fill={fill}
            opacity="0.72"
          />
        </svg>
      );
    case 'excelente':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.4" stroke={stroke} strokeWidth="1.2" opacity="0.22" />
          <path
            d="M10.1 4.2h3.8l-.65 9.9h-2.5L10.1 4.2z"
            fill={fill}
            stroke={stroke}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <path d="M11.35 5.4v6.8" stroke={inverted ? '#059669' : '#ffffff'} strokeWidth="0.75" strokeLinecap="round" opacity="0.4" />
          <circle cx="12" cy="18.7" r="2.15" fill={fill} />
          <circle cx="11.35" cy="18.05" r="0.6" fill={inverted ? '#059669' : '#ffffff'} opacity="0.45" />
        </svg>
      );
    case 'mejor':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 2.4l2.75 5.75 6.3.82-4.62 4.38 1.18 6.25L12 16.56l-5.61 3.04 1.18-6.25-4.62-4.38 6.3-.82L12 2.4z"
            fill={fill}
            stroke={stroke}
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <path
            d="M12 2.8v9.4l-5.1 6.7M12 12.2l6.1-2.5"
            stroke={inverted ? '#047857' : '#ffffff'}
            strokeWidth="0.75"
            strokeLinecap="round"
            opacity="0.32"
          />
          <circle cx="12" cy="11.8" r="1.45" fill={inverted ? '#ffffff' : 'currentColor'} opacity="0.45" />
        </svg>
      );
    case 'libro':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M3.4 6.1c2.7-1.35 5.7-.95 8.6 1.2 2.9-2.15 5.9-2.55 8.6-1.2v11.7c-2.7-1.35-5.7-.95-8.6 1.2-2.9-2.15-5.9-2.55-8.6-1.2V6.1z"
            fill={fill}
            opacity="0.18"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M12 7.3v11.7" stroke={stroke} strokeWidth="1.7" />
          <path d="M6.2 9.4c1.3-.3 2.5-.1 3.7.55M6.2 12.5c1.3-.3 2.5-.1 3.7.55" stroke={stroke} strokeWidth="1.25" strokeLinecap="round" opacity="0.7" />
          <path d="M17.8 9.4c-1.3-.3-2.5-.1-3.7.55M17.8 12.5c-1.3-.3-2.5-.1-3.7.55" stroke={stroke} strokeWidth="1.25" strokeLinecap="round" opacity="0.7" />
          <path d="M15.6 5.4v4.4l1.1-.85 1.1.85V5.1" fill={fill} opacity="0.85" />
        </svg>
      );
    case 'unica':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="4.2"
            y="4.2"
            width="15.6"
            height="15.6"
            rx="3.2"
            fill={fill}
            opacity="0.16"
            stroke={stroke}
            strokeWidth="2.1"
          />
          <rect
            x="7.6"
            y="7.6"
            width="8.8"
            height="8.8"
            rx="1.6"
            stroke={stroke}
            strokeWidth="1.35"
            opacity="0.72"
          />
          <path d="M12 6.8v10.4M6.8 12h10.4" stroke={stroke} strokeWidth="1.15" strokeLinecap="round" opacity="0.35" />
          <circle cx="12" cy="12" r="1.5" fill={fill} />
        </svg>
      );
    case 'buena':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.2" fill={fill} opacity="0.15" stroke={stroke} strokeWidth="1.4" />
          <path
            d="M7.2 12.3l3.35 3.45 6.45-7.4"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'imprecision':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.8 8.1c0-2.15 1.7-3.6 3.85-3.6 2.05 0 3.55 1.2 3.55 2.95 0 1.45-.85 2.25-2.05 2.9-1.15.62-1.45 1.15-1.45 2.25v.9"
            stroke={stroke}
            strokeWidth="2.35"
            strokeLinecap="round"
          />
          <circle cx="8.7" cy="18.25" r="1.75" fill={fill} />
          <path
            d="M15.8 4.4h3l-.52 9.2h-1.96L15.8 4.4z"
            fill={fill}
            stroke={stroke}
            strokeWidth="0.45"
            strokeLinejoin="round"
          />
          <circle cx="17.3" cy="18.25" r="1.75" fill={fill} />
        </svg>
      );
    case 'error':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.6" stroke={stroke} strokeWidth="1.15" opacity="0.22" />
          <path
            d="M7.8 8.1c0-2.35 1.85-4 4.35-4 2.45 0 4.15 1.48 4.15 3.6 0 1.7-.95 2.65-2.45 3.45-1.38.74-1.85 1.38-1.85 2.75v.8"
            stroke={stroke}
            strokeWidth="2.65"
            strokeLinecap="round"
          />
          <circle cx="12" cy="18.9" r="2" fill={fill} />
          <circle cx="11.35" cy="18.3" r="0.55" fill={inverted ? '#ea580c' : '#ffffff'} opacity="0.45" />
        </svg>
      );
    case 'grave':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 1.8L22 12 12 22.2 2 12 12 1.8z"
            fill={fill}
            opacity="0.14"
            stroke={stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M4.6 8.6c0-1.95 1.48-3.3 3.35-3.3 1.78 0 3.12 1.15 3.12 2.82 0 1.28-.78 1.98-1.85 2.62-.98.58-1.26 1.06-1.26 2.15v.85"
            stroke={stroke}
            strokeWidth="2.25"
            strokeLinecap="round"
          />
          <circle cx="7.96" cy="18.1" r="1.6" fill={fill} />
          <path
            d="M12.95 8.6c0-1.95 1.48-3.3 3.35-3.3 1.78 0 3.12 1.15 3.12 2.82 0 1.28-.78 1.98-1.85 2.62-.98.58-1.26 1.06-1.26 2.15v.85"
            stroke={stroke}
            strokeWidth="2.25"
            strokeLinecap="round"
          />
          <circle cx="16.3" cy="18.1" r="1.6" fill={fill} />
        </svg>
      );
  }
};

export const ChevronDownMiniSvg: React.FC<IconProps> = ({ className = 'w-3 h-3' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5.5 9l6.5 6.5L18.5 9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8.5 9l3.5 3.5L15.5 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.35" />
  </svg>
);

export const ChevronUpMiniSvg: React.FC<IconProps> = ({ className = 'w-3 h-3' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5.5 15l6.5-6.5L18.5 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8.5 15l3.5-3.5L15.5 15" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.35" />
  </svg>
);

export const ExplosionSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 1.8l2.2 5 5.4-1.5-2.9 4.7 4.9 2.6-5.3 1.7 1 5.4-4.7-2.9L9.1 21l-1.1-5.3-5.2-1.4 4.3-3.5-1.8-5.2 5 2.2L12 1.8z"
      fill="currentColor"
      opacity="0.18"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M12 6.4l1.2 2.8 3-.7-1.7 2.6 2.6 1.5-2.9.9.5 2.9-2.7-1.6-2.2 2.1-.6-2.9-2.8-.8 2.4-1.9-1-2.8 2.7 1.2L12 6.4z"
      fill="currentColor"
      opacity="0.45"
    />
    <circle cx="12" cy="12" r="2.1" fill="currentColor" />
  </svg>
);

export const BombSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="10.4" cy="14.2" r="6.7" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="10.4" cy="14.2" r="4.6" stroke="currentColor" strokeWidth="0.9" opacity="0.3" strokeDasharray="2 2" />
    <path d="M13.5 7.4l2.1 2.1-1.3 1.3-2.1-2.1 1.3-1.3z" fill="currentColor" opacity="0.55" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M15.2 7.2c1.4-1.6 3.2-1.7 4.4-.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M20.2 3.2l.85 1.85 1.85.55-1.85.65-.85 1.75-.65-1.75-1.75-.65 1.75-.55.65-1.85z" fill="currentColor" />
    <path d="M7.3 12.1a3.6 3.6 0 013.2-2.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.72" />
  </svg>
);

export const CrosshairLaserSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.5" opacity="0.38" />
    <circle cx="12" cy="12" r="5.3" stroke="currentColor" strokeWidth="1.6" />
    <path d="M12 1.8v5M12 17.2v5M1.8 12h5M17.2 12h5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M6.4 6.4l2 2M15.6 15.6l2 2M17.6 6.4l-2 2M8.4 15.6l-2 2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
    <circle cx="12" cy="12" r="1.9" fill="currentColor" />
  </svg>
);

export const CrownAlchemySvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.2 16.9L2.7 7.6l4.8 4.1L12 5.1l4.5 6.6 4.8-4.1-1.5 9.3H4.2z"
      fill="currentColor"
      opacity="0.2"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M6.4 15l1.2-3.4L12 14.3l4.4-2.7 1.2 3.4" stroke="currentColor" strokeWidth="1" opacity="0.45" strokeLinejoin="round" />
    <circle cx="2.7" cy="6.8" r="1.15" fill="currentColor" />
    <circle cx="12" cy="4.2" r="1.35" fill="currentColor" />
    <circle cx="21.3" cy="6.8" r="1.15" fill="currentColor" />
    <rect x="4.2" y="18.6" width="15.6" height="2.4" rx="1.1" fill="currentColor" opacity="0.25" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export const PortalSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <ellipse cx="12" cy="12" rx="9" ry="6.2" transform="rotate(-24 12 12)" stroke="currentColor" strokeWidth="1.3" opacity="0.35" />
    <ellipse cx="12" cy="12" rx="6.2" ry="9" transform="rotate(-24 12 12)" fill="currentColor" opacity="0.14" stroke="currentColor" strokeWidth="1.65" />
    <ellipse cx="12" cy="12" rx="3.4" ry="5.5" transform="rotate(-24 12 12)" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2.5 2" />
    <circle cx="12" cy="12" r="1.8" fill="currentColor" />
  </svg>
);

export const MaskSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.2 5.4c4.7 1.35 10.9 1.35 15.6 0v6.6c0 4.9-3.4 8.5-7.8 9.4-4.4-.9-7.8-4.5-7.8-9.4V5.4z"
      fill="currentColor"
      opacity="0.16"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M12 6.4v14.8" stroke="currentColor" strokeWidth="0.95" opacity="0.28" />
    <path d="M7.3 10.3c1-.7 2.2-.7 3.1 0M13.6 10.3c1-.7 2.2-.7 3.1 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M9.1 15.3c1.6 1.45 4.2 1.45 5.8 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const HourglassSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5.8 3.2h12.4M5.8 20.8h12.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path
      d="M7.5 3.2c0 4.6 4.5 6.2 4.5 8.8s-4.5 4.2-4.5 8.8h9c0-4.6-4.5-6.2-4.5-8.8s4.5-4.2 4.5-8.8h-9z"
      fill="currentColor"
      opacity="0.14"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M9.4 6.6h5.2c-.35 1.85-1.4 3.1-2.6 4-1.2-.9-2.25-2.15-2.6-4z" fill="currentColor" opacity="0.52" />
    <path d="M12 12v3.8M9 19.6c1-1.35 2-2.2 3-2.2s2 .85 3 2.2H9z" fill="currentColor" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ScalesSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M12 3.2v16.6M7.6 20.4h8.8M4.6 7.4h14.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <circle cx="12" cy="7.4" r="1.5" fill="currentColor" />
    <path d="M5.6 7.4L2.8 13.8h5.6L5.6 7.4zM18.4 7.4l-2.8 6.4h5.6l-2.8-6.4z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" fill="currentColor" opacity="0.16" />
    <path d="M2.8 13.8a2.8 1.5 0 005.6 0M15.6 13.8a2.8 1.5 0 005.6 0" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const AirhornSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M3.8 13.1l12.1-6v10l-12.1-4z" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M6.4 14.1l1.25 4.4h2.6l-.8-3.4" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <ellipse cx="15.9" cy="12.1" rx="1.4" ry="5" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.3" />
    <path d="M18.8 9.2c1.1 1.6 1.1 4.1 0 5.7M21.1 7.1c2 2.8 2 7.1 0 9.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const ThoughtPanicSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.3 16.4h9.6a4.35 4.35 0 00.65-8.6 5.5 5.5 0 00-10.5-.9A4.1 4.1 0 007.3 16.4z"
      fill="currentColor"
      opacity="0.16"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M12 8.2v3.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="12" cy="14" r="0.9" fill="currentColor" />
    <circle cx="7.9" cy="19.3" r="1.25" fill="currentColor" />
    <circle cx="5.2" cy="21.1" r="0.85" fill="currentColor" opacity="0.7" />
  </svg>
);

export const ParachuteSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M3.6 11a8.4 8.4 0 0116.8 0H3.6z" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M8.1 11A8.4 8.4 0 0112 2.6 8.4 8.4 0 0115.9 11" stroke="currentColor" strokeWidth="1.15" opacity="0.55" />
    <path d="M5.4 11l6.6 7.4L18.6 11M12 11v7.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <rect x="9.6" y="18.2" width="4.8" height="3.4" rx="1" fill="currentColor" opacity="0.85" />
  </svg>
);

export const InfinityTurnSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M18.2 8.1c-2.2 0-3.7 1.9-6.2 3.9-2.5 2-4 3.9-6.2 3.9a3.9 3.9 0 110-7.8c2.2 0 3.7 1.9 6.2 3.9 2.5 2 4 3.9 6.2 3.9a3.9 3.9 0 000-7.8z"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.28"
    />
    <path
      d="M18.2 8.1c-2.2 0-3.7 1.9-6.2 3.9-2.5 2-4 3.9-6.2 3.9a3.9 3.9 0 110-7.8c2.2 0 3.7 1.9 6.2 3.9 2.5 2 4 3.9 6.2 3.9a3.9 3.9 0 000-7.8z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const RocketPawnSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M14.7 3.2c3.4.2 6.1 2.9 6.1 6.1-2.8 3.5-6.3 7-9.7 9.8l-5.9-5.9c2.8-3.4 6.3-6.9 9.5-10z"
      fill="currentColor"
      opacity="0.18"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <circle cx="14.6" cy="9.4" r="1.85" fill="currentColor" opacity="0.7" />
    <path d="M9.6 18.6l-3.4.9.9-3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5.2 16.5l-2.1 4.4 4.4-2.1" fill="currentColor" opacity="0.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const DiscoBallSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M12 2.2v3.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="12" cy="13" r="7.4" fill="currentColor" opacity="0.15" stroke="currentColor" strokeWidth="1.65" />
    <path d="M4.8 13h14.4M12 5.6v14.8M6.6 8.6c3.3 1.5 7.5 1.5 10.8 0M6.6 17.4c3.3-1.5 7.5-1.5 10.8 0" stroke="currentColor" strokeWidth="1.15" opacity="0.72" />
    <path d="M9.1 6.3c-1.8 4-1.8 9.4 0 13.4M14.9 6.3c1.8 4 1.8 9.4 0 13.4" stroke="currentColor" strokeWidth="1.05" opacity="0.55" />
    <path d="M20.2 6.8l.55 1.15 1.15.55-1.15.55-.55 1.15-.55-1.15-1.15-.55 1.15-.55.55-1.15z" fill="currentColor" />
  </svg>
);

export const ConfettiSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M3.8 20.2L9.2 7.2l7.6 7.6-13 5.4z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M6.8 13l4.2 4.2M8.4 9.8l5.8 5.8" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
    <circle cx="17.8" cy="5.2" r="1.45" fill="currentColor" />
    <path d="M13.3 3.2c.6 1.5 1.2 2.4 2 2.9M20.8 10.1c-1.4.4-2.3 1-2.8 1.9M19.8 16.4l-2-.8" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
  </svg>
);

export const SpeakerSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.2 9h3.9l5.1-4.2v14.4L8.1 15H4.2V9z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M16.1 8.8a4.7 4.7 0 010 6.4M18.9 6.2a8.4 8.4 0 010 11.6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <circle cx="14.5" cy="12" r="0.8" fill="currentColor" />
  </svg>
);

export const BonkHammerSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5.2 18.8l8.4-8.4" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M5.2 18.8l8.4-8.4" stroke="currentColor" strokeWidth="1" opacity="0.4" />
    <rect x="11.2" y="3.5" width="9.6" height="6" rx="1.6" transform="rotate(45 11.2 3.5)" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.65" />
    <path d="M18.8 14.2l1.8 1.2M15.6 17.6l1.2 1.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
  </svg>
);

export const BoltSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M13.8 2L4.8 13.4h6.6L10.1 22l9.1-11.4h-6.6L13.8 2z" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M12.6 6.4L8.6 11.6h4.2l-.9 5.4" stroke="currentColor" strokeWidth="0.95" opacity="0.45" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SparkleSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M11.6 2.5l2 5.8 5.9 2-5.9 2-2 5.8-2-5.8-5.9-2 5.9-2 2-5.8z" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M11.6 6.2l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" fill="currentColor" opacity="0.55" />
    <path d="M19.2 15.8l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7.7-1.6z" fill="currentColor" />
  </svg>
);

export const FanfareSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M3.8 14.3L16.3 7.8v9.5l-12.5-3z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M16.3 8.1l4.4-2.3v13.2l-4.4-1.5" fill="currentColor" opacity="0.14" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M8.6 15.5v3.4h2.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M22.2 9.8l-.9.5M22.2 14.6l-.9-.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
  </svg>
);

export const ScrollDocumentSvg: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M6.8 3.6h10.8a2.2 2.2 0 012.2 2.2v12.4a2.2 2.2 0 01-2.2 2.2H6.4a2.2 2.2 0 01-2.2-2.2V6.2a2.6 2.6 0 012.6-2.6z"
      fill="currentColor"
      opacity="0.14"
      stroke="currentColor"
      strokeWidth="1.65"
    />
    <path d="M8.4 8.6h7.4M8.4 12h7.4M8.4 15.4h4.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <circle cx="15.8" cy="15.4" r="1.4" fill="currentColor" opacity="0.55" />
  </svg>
);

export const TrophySvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.2 3.8h9.6v5.4a4.8 4.8 0 01-9.6 0V3.8z"
      fill="currentColor"
      opacity="0.22"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M9.6 5.6v3.2a2.8 2.8 0 001 2.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.45" />
    <path d="M7.2 5.8H4.5v1.4a3.3 3.3 0 003 3.3M16.8 5.8h2.7v1.4a3.3 3.3 0 01-3 3.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M12 14v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <rect x="7.8" y="18.2" width="8.4" height="2.4" rx="1" fill="currentColor" opacity="0.28" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const PanicFaceSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9.1" fill="#fef3c7" stroke="#d97706" strokeWidth="1.75" />
    <ellipse cx="12" cy="9.2" rx="6.4" ry="3.2" fill="#ffffff" opacity="0.35" />
    <path d="M7.8 9.2l2.3 1.1M16.2 9.2l-2.3 1.1" stroke="#92400e" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="9.2" cy="12.1" r="1.15" fill="#78350f" />
    <circle cx="14.8" cy="12.1" r="1.15" fill="#78350f" />
    <path d="M8.5 16.4c1.3-1.7 5.7-1.7 7 0" stroke="#92400e" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M18.9 6.2c.9 1.4 1 2.4.15 3.1-.85.55-1.7-.2-1.5-1.35.2-.75.85-1.25 1.35-1.75z" fill="#38bdf8" stroke="#0284c7" strokeWidth="0.6" />
  </svg>
);
