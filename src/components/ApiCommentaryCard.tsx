import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquareText,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import React from 'react';

export interface ApiCommentaryData {
  headline: string;
  comment: string;
  plan: string;
  tone: 'positive' | 'warning' | 'neutral' | 'critical';
}

interface ApiCommentaryCardProps {
  commentary: ApiCommentaryData | null;
  loading: boolean;
  error: string | null;
  fromKv?: boolean;
  onRetry?: () => void;
  compact?: boolean;
}

const TONE_STYLES: Record<
  ApiCommentaryData['tone'],
  { border: string; bg: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  positive: {
    border: 'border-emerald-600/25 dark:border-emerald-500/30',
    bg: 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08]',
    iconColor: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-amber-600/25 dark:border-amber-500/30',
    bg: 'bg-amber-500/[0.07] dark:bg-amber-500/[0.09]',
    iconColor: 'text-amber-700 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  critical: {
    border: 'border-red-600/25 dark:border-red-500/30',
    bg: 'bg-red-500/[0.06] dark:bg-red-500/[0.09]',
    iconColor: 'text-red-700 dark:text-red-400',
    Icon: ShieldAlert,
  },
  neutral: {
    border: 'border-sky-600/20 dark:border-sky-500/25',
    bg: 'bg-sky-500/[0.05] dark:bg-sky-500/[0.08]',
    iconColor: 'text-sky-700 dark:text-sky-400',
    Icon: MessageSquareText,
  },
};

export const ApiCommentaryCard: React.FC<ApiCommentaryCardProps> = ({
  commentary,
  loading,
  error,
  fromKv = false,
  onRetry,
  compact = false,
}) => {
  if (!loading && !error && !commentary) return null;

  if (loading) {
    return (
      <div className="rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] px-3 py-2.5 flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 dark:text-emerald-400 shrink-0" />
        <span>Generando comentario de la API...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-500/30 bg-red-500/[0.07] px-3 py-2 flex items-start justify-between gap-2 text-[11px] text-red-800 dark:text-red-300">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="leading-snug">{error}</span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/70 dark:bg-black/20 border border-red-500/30 hover:bg-white dark:hover:bg-black/35 text-[10px] font-medium transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            Reintentar
          </button>
        )}
      </div>
    );
  }

  if (!commentary) return null;
  const style = TONE_STYLES[commentary.tone] ?? TONE_STYLES.neutral;
  const Icon = style.Icon;

  return (
    <div className={`rounded-lg border ${style.border} ${style.bg} ${compact ? 'px-2.5 py-2' : 'px-3 py-2.5'} space-y-1.5`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Icon className={`w-3.5 h-3.5 shrink-0 ${style.iconColor}`} />
          <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
            {commentary.headline}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {fromKv && (
            <span className="text-[9px] font-mono uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              KV
            </span>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              title="Regenerar comentario"
              aria-label="Regenerar comentario"
              className="p-0.5 rounded text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-200">
        {commentary.comment}
      </p>
      {commentary.plan && (
        <p className="text-[11px] leading-snug text-neutral-600 dark:text-neutral-300 pt-0.5 border-t border-black/5 dark:border-white/5">
          <strong className="font-semibold text-neutral-800 dark:text-neutral-100">Plan: </strong>
          {commentary.plan}
        </p>
      )}
    </div>
  );
};
