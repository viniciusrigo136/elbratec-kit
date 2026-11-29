import { PRIORITY_LABEL, type Priority } from '@elbratec/shared';
import { cn } from '@/lib/cn';

/** Cor da borda esquerda por prioridade: estado encodado na estrutura, não decoração. */
export const PRIORITY_EDGE: Record<Priority, string> = {
  critica: 'border-l-critical',
  alta: 'border-l-ink',
  normal: 'border-l-line-strong',
  baixa: 'border-l-transparent',
};

export function PriorityMark({ priority, className }: { priority: Priority; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-semibold',
        priority === 'critica' ? 'text-critical' : priority === 'alta' ? 'text-ink' : 'text-muted',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full',
          priority === 'critica' && 'bg-critical',
          priority === 'alta' && 'bg-ink',
          priority === 'normal' && 'bg-line-strong',
          priority === 'baixa' && 'border border-line-strong',
        )}
      />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}
