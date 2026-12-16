import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PlayCircle,
  XCircle,
} from 'lucide-react';

export function StatusLabel({ status }: { status: string }) {
  const normalized = status.toUpperCase();

  switch (normalized) {
    case 'PAID':
    case 'COMPLETED':
    case 'PUBLISHED':
    case 'PRESENT':
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#00E599] whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{formatStatusText(normalized)}</span>
        </span>
      );
    case 'PARTIALLY_PAID':
    case 'IN_PROGRESS':
    case 'DRAFT':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-[#00E599] whitespace-nowrap">
          <PlayCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{formatStatusText(normalized)}</span>
        </span>
      );
    case 'PENDING':
    case 'SCHEDULED':
    case 'UPCOMING':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>{formatStatusText(normalized)}</span>
        </span>
      );
    case 'OVERDUE':
    case 'ABSENT':
    case 'CANCELLED':
    case 'ARCHIVED':
    case 'INACTIVE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-rose-400 whitespace-nowrap">
          {normalized === 'OVERDUE' ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <XCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{formatStatusText(normalized)}</span>
        </span>
      );
    default:
      return (
        <span className="text-xs font-medium text-slate-600 dark:text-zinc-400 whitespace-nowrap">
          {formatStatusText(normalized)}
        </span>
      );
  }
}

function formatStatusText(code: string): string {
  return code
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
