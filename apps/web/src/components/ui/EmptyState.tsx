import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="flex max-w-prose flex-col items-start gap-3 py-10">
      <Icon aria-hidden="true" className="size-7 text-brand" strokeWidth={1.75} />
      <h2 className="text-xl font-semibold">{title}</h2>
      {children ? <div className="text-muted">{children}</div> : null}
      {action}
    </div>
  );
}
