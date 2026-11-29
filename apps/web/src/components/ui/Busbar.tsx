import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';

/**
 * Linha do tempo do protocolo desenhada como BARRAMENTO: um trilho contínuo com
 * terminais (cabeça de parafuso) em cada evento. Trecho já percorrido = barra energizada
 * (verde); trecho futuro = barra tracejada. Evento de risco = terminal vermelho.
 * Elemento de assinatura da identidade visual — usar com moderação, só para histórico.
 */
export type BusbarState = 'done' | 'current' | 'next' | 'critical';

export interface BusbarEvent {
  id: string;
  title: string;
  detail?: string;
  /** ISO UTC; omitir para passos futuros. */
  at?: string;
  actor?: string;
  state: BusbarState;
}

function Terminal({ state }: { state: BusbarState }) {
  const ring =
    state === 'critical'
      ? 'var(--critical)'
      : state === 'next'
        ? 'var(--line-strong)'
        : 'var(--brand)';
  const fill = state === 'next' ? 'var(--surface)' : ring;
  const slot = state === 'next' ? 'var(--line-strong)' : 'var(--surface)';
  return (
    <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill={fill} stroke={ring} strokeWidth="1.5" />
      {/* fenda do parafuso, inclinada como nos bornes */}
      <line
        x1="6.2"
        y1="13.8"
        x2="13.8"
        y2="6.2"
        stroke={slot}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {state === 'current' ? (
        <circle
          cx="10"
          cy="10"
          r="9.6"
          fill="none"
          stroke="var(--brand)"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
      ) : null}
    </svg>
  );
}

export function Busbar({ events, label }: { events: BusbarEvent[]; label: string }) {
  return (
    <ol aria-label={label} className="relative">
      {events.map((ev, i) => {
        const isLast = i === events.length - 1;
        const nextState = events[i + 1]?.state;
        const segmentEnergized = ev.state !== 'next' && nextState !== 'next';
        return (
          <li key={ev.id} className="relative grid grid-cols-[20px_1fr] gap-x-3 pb-4 last:pb-0">
            {!isLast ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-[7px] top-5 bottom-0 w-[6px]',
                  segmentEnergized ? 'bg-brand' : 'busbar-dashed',
                )}
              />
            ) : null}
            <span className="relative z-10 pt-0.5">
              <Terminal state={ev.state} />
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  'text-sm font-semibold leading-snug',
                  ev.state === 'next' && 'font-normal text-muted',
                  ev.state === 'critical' && 'text-critical',
                )}
              >
                {ev.title}
                {ev.state === 'current' ? <span className="sr-only"> (etapa atual)</span> : null}
              </p>
              {ev.detail ? <p className="text-xs text-muted">{ev.detail}</p> : null}
              {ev.at ? (
                <p className="tabular text-xs text-faint">
                  {formatTime(ev.at)}
                  {ev.actor ? `, ${ev.actor}` : ''}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
