import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'teal';

const TONE_MAP: Record<Tone, string> = {
  success: 'bg-[#DCFCE7] text-[#14532D] dark:bg-[#14532D]/40 dark:text-[#86EFAC]',
  warning: 'bg-[#FEF3C7] text-[#78350F] dark:bg-[#78350F]/40 dark:text-[#FCD34D]',
  error: 'bg-[#FFDAD6] text-[#93000A] dark:bg-[#93000A]/40 dark:text-[#FFB4AB]',
  teal: 'bg-[#C5E6E1] text-[#173532] dark:bg-[#003733] dark:text-[#A3FAEF]',
  neutral: 'bg-[#EBEFED] text-[#3E4947] dark:bg-[#262B2A] dark:text-[#BDC9C6]',
};

export function StatusTag({
  label,
  tone = 'neutral',
  withIcon = false,
}: {
  label: string;
  tone?: Tone;
  withIcon?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_MAP[tone]}`}
    >
      {withIcon && tone === 'success' && <CheckCircle2 className="h-3 w-3 shrink-0" />}
      {withIcon && tone === 'warning' && <AlertTriangle className="h-3 w-3 shrink-0" />}
      {withIcon && tone === 'error' && <XCircle className="h-3 w-3 shrink-0" />}
      {withIcon && (tone === 'neutral' || tone === 'teal') && <Clock className="h-3 w-3 shrink-0" />}
      {label}
    </span>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  tone = 'default',
}: {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'default' | 'teal' | 'warning' | 'error';
}) {
  const valueColor =
    tone === 'teal'
      ? 'text-[#005C55] dark:text-[#80D5CB]'
      : tone === 'warning'
        ? 'text-[#B45309] dark:text-[#FBBF24]'
        : tone === 'error'
          ? 'text-[#BA1A1A] dark:text-[#FFB4AB]'
          : 'text-[#181C1C] dark:text-[#E0E3E1]';

  return (
    <div className="rounded-xl border border-[#D9E5E2] bg-white p-5 dark:border-[#3E4947] dark:bg-[#181C1C]">
      <div className="text-xs font-medium text-[#6E7977] dark:text-[#889391]">{label}</div>
      <div className={`mt-2 font-display text-2xl font-bold tracking-tight tabular-nums ${valueColor}`}>
        {value}
      </div>
      {subtext && (
        <div className="mt-1.5 text-xs text-[#3E4947] dark:text-[#BDC9C6]">{subtext}</div>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#BDC9C6] bg-white px-6 py-12 text-center dark:border-[#3E4947] dark:bg-[#181C1C]">
      <h3 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[#6E7977] dark:text-[#889391]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
