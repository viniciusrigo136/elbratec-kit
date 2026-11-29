import {
  STATUSES_WAITING_CUSTOMER,
  TICKET_STATUS_LABEL,
  type TicketStatus,
} from '@elbratec/shared';
import { cn } from '@/lib/cn';

export function StatusLabel({ status, className }: { status: string; className?: string }) {
  const s = status as TicketStatus;
  const waiting = STATUSES_WAITING_CUSTOMER.has(s);
  const final = s === 'resolvido' || s === 'encerrado';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-xs font-medium',
        waiting
          ? 'border-attention text-attention'
          : final
            ? 'border-line text-muted'
            : 'border-line-strong text-ink',
        className,
      )}
    >
      {TICKET_STATUS_LABEL[s] ?? status}
    </span>
  );
}
