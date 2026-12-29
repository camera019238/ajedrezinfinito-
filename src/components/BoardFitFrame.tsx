import React, { useLayoutEffect, useRef, useState } from 'react';

interface BoardFitFrameProps {
  rows: number;
  cols: number;
  showEvalBar: boolean;
  children: React.ReactNode;
}

/**
 * Measures its flex-1 min-h-0 container and sizes the wrapped ChessBoard to the
 * largest exact pixel width that fits both height and width without clipping or
 * scrolling, supporting any N×M board dimension.
 */
export const BoardFitFrame: React.FC<BoardFitFrameProps> = ({
  rows,
  cols,
  showEvalBar,
  children,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [boxWidth, setBoxWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const recalc = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const isNarrow = rect.width < 520;
      const evalOffset = showEvalBar ? (isNarrow ? 16 : 24) : 0; // eval bar width + gap
      const framePad = isNarrow ? 6 : 14; // minimal frame border padding on phones
      const maxInnerH = Math.max(100, rect.height - framePad);
      const maxInnerW = Math.max(100, rect.width - evalOffset - framePad);
      const aspect = Math.max(0.3, cols / Math.max(1, rows));
      const innerW = Math.min(maxInnerW, maxInnerH * aspect);
      const totalW = Math.max(120, Math.floor(innerW + evalOffset + framePad));
      setBoxWidth((prev) => (prev === totalW ? prev : totalW));
    };

    recalc();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(recalc);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', recalc);
    return () => window.removeEventListener('resize', recalc);
  }, [rows, cols, showEvalBar]);

  return (
    <div
      ref={outerRef}
      className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
    >
      <div
        className="max-w-full"
        style={boxWidth ? { width: `${boxWidth}px` } : { width: '100%', maxWidth: '520px' }}
      >
        {children}
      </div>
    </div>
  );
};
