import React from 'react';
import type { MoveClassification } from '../chess/types.ts';

interface IconProps {
  className?: string;
  size?: number;
}

/**
 * Custom vector badge icons for chess move classifications (replacing unicode symbols like ★, □, !!, ??).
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
          <path d="M8.2 4.5v10.2M15.8 4.5v10.2" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="8.2" cy="18.8" r="1.7" fill={fill} />
          <circle cx="15.8" cy="18.8" r="1.7" fill={fill} />
          <path d="M12 1.8l.9 1.8 1.8.9-1.8.9L12 7.2l-.9-1.8-1.8-.9 1.8-.9L12 1.8z" fill={fill} opacity="0.9" />
        </svg>
      );
    case 'excelente':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 4.2v10.4" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="12" cy="19" r="1.9" fill={fill} />
        </svg>
      );
    case 'mejor':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6-4.4-4.2 6-.8L12 3.2z"
            fill={fill}
          />
        </svg>
      );
    case 'libro':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 6.2c2.4-1.2 5.2-.9 7.5 1 2.3-1.9 5.1-2.2 7.5-1v11.6c-2.4-1.2-5.2-.9-7.5 1-2.3-1.9-5.1-2.2-7.5-1V6.2z"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M12 7.2v11.6" stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    case 'unica':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="5" y="5" width="14" height="14" rx="2.5" stroke={stroke} strokeWidth="2.4" />
          <path d="M12 8.2v7.6M8.2 12h7.6" stroke={stroke} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'buena':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M6.5 12.6l3.6 3.6 7.4-8.2" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'imprecision':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M5.8 8.3c0-2 1.6-3.3 3.6-3.3 1.9 0 3.3 1.1 3.3 2.8 0 1.3-.8 2.1-1.9 2.7-1.1.6-1.4 1.1-1.4 2.2v1"
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="9.4" cy="18.2" r="1.5" fill={fill} />
          <path d="M17.2 5.2v9.2" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="17.2" cy="18.2" r="1.5" fill={fill} />
        </svg>
      );
    case 'error':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M8.1 8.4c0-2.2 1.7-3.8 4.1-3.8 2.3 0 3.9 1.4 3.9 3.4 0 1.6-.9 2.5-2.3 3.3-1.3.8-1.8 1.4-1.8 2.7v.8"
            stroke={stroke}
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          <circle cx="12" cy="19" r="1.8" fill={fill} />
        </svg>
      );
    case 'grave':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.6 8.6c0-2 1.5-3.4 3.4-3.4 1.8 0 3.2 1.2 3.2 2.9 0 1.3-.8 2-1.9 2.7-1 .6-1.3 1.1-1.3 2.2v.9"
            stroke={stroke}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <circle cx="8" cy="18.3" r="1.5" fill={fill} />
          <path
            d="M13 8.6c0-2 1.5-3.4 3.4-3.4 1.8 0 3.2 1.2 3.2 2.9 0 1.3-.8 2-1.9 2.7-1 .6-1.3 1.1-1.3 2.2v.9"
            stroke={stroke}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <circle cx="16.4" cy="18.3" r="1.5" fill={fill} />
        </svg>
      );
  }
};

export const ChevronDownMiniSvg: React.FC<IconProps> = ({ className = 'w-3 h-3' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M6.5 9.5l5.5 5.5 5.5-5.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ChevronUpMiniSvg: React.FC<IconProps> = ({ className = 'w-3 h-3' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M6.5 14.5l5.5-5.5 5.5 5.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ExplosionSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.2l2.1 4.9 5.3-1.4-2.8 4.6 4.7 2.5-5.2 1.7.9 5.3-4.6-2.8-3.4 4.1-1.1-5.2-5.1-1.4 4.2-3.4-1.8-5.1 4.9 2.2L12 2.2z"
      fill="currentColor"
      opacity="0.22"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="2.7" fill="currentColor" />
  </svg>
);

export const BombSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="10.5" cy="14" r="6.5" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.9" />
    <path d="M14.2 8.2l2-2c1.2-1.2 3-.9 3.8.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    <path d="M19.8 4.2l.9 1.6 1.6.4-1.6.7-.9 1.5-.6-1.6-1.6-.6 1.6-.6.6-1.4z" fill="currentColor" />
    <path d="M7.5 12.2a3.3 3.3 0 012.5-2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.7" />
  </svg>
);

export const CrosshairLaserSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    <path d="M12 2.2v4M12 17.8v4M2.2 12h4M17.8 12h4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const CrownAlchemySvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4 17.5L2.8 7.6l5 4 4.2-6 4.2 6 5-4-1.2 9.9H4z"
      fill="currentColor"
      opacity="0.2"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M4.5 20.2h15" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const PortalSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 12c1.2-1.8 3.8-1.4 4.2.8.5 2.7-2 4.9-4.7 4.4-3.7-.7-5.8-4.4-4.7-7.9 1.3-4.2 6-6.2 10.1-4.6 3.5 1.4 5.4 5.1 4.6 8.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="1.7" fill="currentColor" />
  </svg>
);

export const MaskSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.5 5.5c4.5 1.2 10.5 1.2 15 0v6.7c0 4.6-3.2 8-7.5 8.8-4.3-.8-7.5-4.2-7.5-8.8V5.5z"
      fill="currentColor"
      opacity="0.16"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M8.3 10.5h2M13.7 10.5h2M9.2 15.2c1.6 1.3 4 1.3 5.6 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const HourglassSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M6.5 3.5h11M6.5 20.5h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path
      d="M8 3.5c0 4.2 4 5.8 4 8.5s-4 4.3-4 8.5h8c0-4.2-4-5.8-4-8.5s4-4.3 4-8.5H8z"
      fill="currentColor"
      opacity="0.16"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);

export const ScalesSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M12 4v16M8.5 20h7M5.5 7.5h13" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    <path d="M6 7.5L3.3 13.5h5.4L6 7.5zM18 7.5l-2.7 6h5.4L18 7.5z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

export const AirhornSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.2 13.2L15.8 7.5v9L4.2 13.2z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M6.8 14.3l1.1 4.2h2.2l-.7-3.4" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M18.6 9.2c1.2 1.7 1.2 3.9 0 5.6M20.8 7.4c2.1 2.7 2.1 6.5 0 9.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const ThoughtPanicSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.5 16.5h9.2a4.3 4.3 0 00.7-8.5 5.4 5.4 0 00-10.3-1A4.1 4.1 0 007.5 16.5z"
      fill="currentColor"
      opacity="0.18"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="8" cy="19.3" r="1.2" fill="currentColor" />
    <circle cx="5.2" cy="21" r="0.9" fill="currentColor" />
  </svg>
);

export const ParachuteSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.2 11a7.8 7.8 0 0115.6 0H4.2z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M5.8 11l6.2 7.5 6.2-7.5M12 11v7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <rect x="9.8" y="18.2" width="4.4" height="3.2" rx="0.8" fill="currentColor" />
  </svg>
);

export const InfinityTurnSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M18.2 8.2c-2.2 0-3.7 1.8-6.2 3.8-2.5 2-4 3.8-6.2 3.8a3.8 3.8 0 110-7.6c2.2 0 3.7 1.8 6.2 3.8 2.5 2 4 3.8 6.2 3.8a3.8 3.8 0 000-7.6z"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const RocketPawnSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M14.5 3.5c3.2.2 5.8 2.8 6 6-2.8 3.3-6.2 6.7-9.5 9.5l-5.5-5.5c2.8-3.3 6.2-6.7 9-10z"
      fill="currentColor"
      opacity="0.2"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="14.5" cy="9.5" r="1.7" fill="currentColor" />
    <path d="M5.5 16.5l-2 4 4-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const DiscoBallSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M12 2.5v3.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="12" cy="13" r="7.2" fill="currentColor" opacity="0.16" stroke="currentColor" strokeWidth="1.8" />
    <path d="M5.2 13h13.6M12 5.8v14.4M7.2 8.2c3 1.4 6.6 1.4 9.6 0M7.2 17.8c3-1.4 6.6-1.4 9.6 0" stroke="currentColor" strokeWidth="1.3" opacity="0.8" />
  </svg>
);

export const ConfettiSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.2 19.8L9 7.8l7.2 7.2-12 4.8z" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="17.5" cy="5.5" r="1.4" fill="currentColor" />
    <path d="M13.5 3.5l1.2 2.4M20.2 10.5l-2.3 1M19.5 15.8l-1.8-.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const SpeakerSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.5 9.2h3.8L13 5.2v13.6l-4.7-4H4.5V9.2z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M16.4 9a4.5 4.5 0 010 6M19 6.6a8 8 0 010 10.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const BonkHammerSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5.5 18.5l8.2-8.2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <rect x="11.5" y="4" width="9" height="5.5" rx="1.4" transform="rotate(45 11.5 4)" fill="currentColor" opacity="0.25" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const BoltSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M13.5 2.5L5.2 13.4h6.3L10.4 21.5l8.4-10.9h-6.3l1-8.1z" fill="currentColor" opacity="0.24" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

export const SparkleSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3z" fill="currentColor" opacity="0.24" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="19" cy="18.2" r="1.4" fill="currentColor" />
  </svg>
);

export const FanfareSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4 14.5l12.2-6.3v9.2L4 14.5z" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M16.2 8.2L20.5 6v12.8l-4.3-1.4M8.5 15.6v3.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ScrollDocumentSvg: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7 4h10.5a2 2 0 012 2v12a2 2 0 01-2 2H6.5a2 2 0 01-2-2V6.5A2.5 2.5 0 017 4z"
      fill="currentColor"
      opacity="0.16"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const TrophySvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.5 4.5h9v5.2a4.5 4.5 0 01-9 0V4.5z"
      fill="currentColor"
      opacity="0.22"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M7.5 6.5H4.8v1.2a3.2 3.2 0 003 3.2M16.5 6.5h2.7v1.2a3.2 3.2 0 01-3 3.2M12 14.2v4.3M8.5 19.5h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const PanicFaceSvg: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" fill="#fef3c7" stroke="#d97706" strokeWidth="1.9" />
    <path d="M8.2 9.4l2.1 1M15.8 9.4l-2.1 1" stroke="#92400e" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="9.2" cy="11.8" r="1" fill="#78350f" />
    <circle cx="14.8" cy="11.8" r="1" fill="#78350f" />
    <path d="M8.5 16.4c1.3-1.6 5.7-1.6 7 0" stroke="#92400e" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M18.8 6.4c.8 1.3.9 2.3.1 2.9-.8.5-1.6-.2-1.4-1.3.2-.7.8-1.2 1.3-1.6z" fill="#38bdf8" />
  </svg>
);
