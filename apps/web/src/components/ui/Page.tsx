import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/cn';

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn('mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-8', className)}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {meta ? <div className="mb-2">{meta}</div> : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? <p className="mt-1 max-w-prose text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <p role="status" className="py-8 text-sm text-muted">
      {label}
    </p>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-control border border-critical bg-critical-tint p-4 text-sm"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-critical" />
      <div>
        <p>{errorMessage(error)}</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 font-semibold text-ink underline underline-offset-4"
          >
            Tentar de novo
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Formulário com erro de envio no topo e ações no rodapé */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p
      role="alert"
      className="rounded-control border border-critical bg-critical-tint px-3 py-2 text-sm"
    >
      {errorMessage(error)}
    </p>
  );
}

export function Panel({
  title,
  children,
  actions,
  className,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-panel border border-line', className)}>
      {title ? (
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          {actions}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

export const tableClass =
  'w-full border-collapse text-sm [&_th]:border-b [&_th]:border-line [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-3 [&_td]:align-top';
