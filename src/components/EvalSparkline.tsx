import React from 'react';

interface EvalSparklineProps {
  evals: number[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  compact?: boolean;
}

export const EvalSparkline: React.FC<EvalSparklineProps> = ({
  evals,
  activePly,
  onSelectPly,
  compact = false,
}) => {
  if (evals.length < 2) {
    return (
      <div
        className={`${compact ? 'h-12' : 'h-20'} flex items-center justify-center text-[11px] text-neutral-500 dark:text-neutral-400 border border-black/8 dark:border-white/8 rounded-lg px-2 text-center`}
      >
        Pulsa «Revisar partida» para ver la curva de ventaja.
      </div>
    );
  }

  const w = 320;
  const h = compact ? 52 : 80;
  const midY = h / 2;

  const mapY = (cp: number) => {
    const norm = Math.tanh(cp / 450); // -1..1
    return midY - norm * (h * 0.44);
  };

  const pts = evals.map((cp, i) => {
    const x = (i / Math.max(1, evals.length - 1)) * w;
    const y = mapY(cp);
    return { x, y, i };
  });

  const linePath = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${w} ${midY} L 0 ${midY} Z`;
  const activePt = pts[Math.min(pts.length - 1, Math.max(0, activePly))];

  return (
    <div className="relative w-full border border-black/10 dark:border-white/10 rounded-lg overflow-hidden bg-neutral-900/90">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className={`w-full ${compact ? 'h-12' : 'h-20'} block cursor-pointer`}
        preserveAspectRatio="none"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          onSelectPly(Math.round(frac * (evals.length - 1)));
        }}
      >
        <path d={areaPath} fill="#f4f3ef" fillOpacity="0.88" />
        <line x1="0" y1={midY} x2={w} y2={midY} stroke="#157347" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="3 2" />
        <path d={linePath} fill="none" stroke="#2e9e68" strokeWidth="1.8" />
        {activePt && (
          <>
            <line
              x1={activePt.x}
              y1="0"
              x2={activePt.x}
              y2={h}
              stroke="#eab308"
              strokeWidth="1.2"
              strokeOpacity="0.8"
            />
            <circle cx={activePt.x} cy={activePt.y} r="3" fill="#eab308" />
          </>
        )}
      </svg>
    </div>
  );
};
