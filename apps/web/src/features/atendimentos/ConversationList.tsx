import { memo, useDeferredValue, useMemo, useState } from 'react';
import * as m from 'motion/react-m';
import { Bot, Globe, MessageCircle, Search, UserRound } from 'lucide-react';
import { PRIORITY_RANK, STATUSES_WAITING_CUSTOMER, TICKET_STATUS_LABEL } from '@elbratec/shared';
import { cn } from '@/lib/cn';
import { formatListTime } from '@/lib/format';
import { PRIORITY_EDGE } from '@/components/ui/PriorityMark';
import type { ConversationSummary } from './types';

export type ConversationFilter = 'todas' | 'humano' | 'ia' | 'criticas';

const FILTERS: { value: ConversationFilter; label: string }[] = [
  { value: 'todas', label: 'Todas' },
  { value: 'humano', label: 'Com humano' },
  { value: 'ia', label: 'Com IA' },
  { value: 'criticas', label: 'Críticas' },
];

function matches(c: ConversationSummary, filter: ConversationFilter, q: string) {
  if (filter === 'humano' && c.controlMode !== 'human') return false;
  if (filter === 'ia' && c.controlMode !== 'ai') return false;
  if (filter === 'criticas' && c.priority !== 'critica') return false;
  if (!q) return true;
  const hay = `${c.contactName} ${c.organizationName ?? ''} ${c.protocol ?? ''}`.toLowerCase();
  return hay.includes(q);
}

interface Props {
  conversations: ConversationSummary[];
  selectedId?: string;
  onSelect: (id: string) => void;
  now?: Date;
}

export function ConversationList({ conversations, selectedId, onSelect, now }: Props) {
  const [filter, setFilter] = useState<ConversationFilter>('todas');
  const [query, setQuery] = useState('');
  // Mantém a digitação fluida mesmo com centenas de conversas (rerender-use-deferred-value)
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const visible = useMemo(
    () =>
      conversations
        .filter((c) => matches(c, filter, deferredQuery))
        // Crítica primeiro; depois mais recente. toSorted não muta a lista recebida.
        .toSorted(
          (a, b) =>
            PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
            b.lastAt.localeCompare(a.lastAt),
        ),
    [conversations, filter, deferredQuery],
  );

  return (
    <section aria-label="Conversas" className="flex min-h-0 flex-col">
      <div className="flex flex-col gap-3 border-b border-line p-3">
        <div className="flex items-baseline justify-between px-1">
          <h1 className="text-lg font-semibold">Conversas</h1>
          <span className="tabular text-xs text-muted">{visible.length} abertas</span>
        </div>
        <label className="relative">
          <span className="sr-only">Filtrar por nome ou protocolo</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome ou protocolo"
            className="h-10 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-faint"
          />
        </label>
        <div role="radiogroup" aria-label="Filtro" className="flex gap-1 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                'h-8 shrink-0 rounded-control px-3 text-sm',
                filter === f.value
                  ? 'bg-ink text-surface'
                  : 'text-muted hover:bg-sunken hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="p-6 text-sm text-muted">Nenhuma conversa neste filtro.</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {visible.map((c) => (
            <ConversationRow
              key={c.id}
              c={c}
              selected={c.id === selectedId}
              onSelect={onSelect}
              now={now}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

const ConversationRow = memo(function ConversationRow({
  c,
  selected,
  onSelect,
  now,
}: {
  c: ConversationSummary;
  selected: boolean;
  onSelect: (id: string) => void;
  now?: Date;
}) {
  const waiting = STATUSES_WAITING_CUSTOMER.has(c.status);
  const ChannelIcon = c.channel === 'whatsapp' ? MessageCircle : Globe;
  return (
    // layout: reordenação animada quando a prioridade muda (resposta a evento, não decoração)
    <m.li
      layout="position"
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="cv-auto"
    >
      <button
        type="button"
        onClick={() => onSelect(c.id)}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex w-full flex-col gap-1 border-b border-l-[3px] border-b-line px-3 py-3 text-left',
          PRIORITY_EDGE[c.priority],
          selected ? 'bg-sunken' : 'hover:bg-sunken/60',
        )}
      >
        <span className="flex items-center gap-2">
          <ChannelIcon
            aria-label={c.channel === 'whatsapp' ? 'WhatsApp' : 'Portal'}
            className="size-3.5 shrink-0 text-faint"
          />
          <span className="truncate text-sm font-semibold">{c.contactName}</span>
          <span className="tabular ml-auto shrink-0 text-xs text-faint">
            {formatListTime(c.lastAt, now)}
          </span>
        </span>
        {c.organizationName ? (
          <span className="truncate text-xs text-muted">{c.organizationName}</span>
        ) : null}
        <span className="line-clamp-2 text-sm text-muted">{c.lastMessage}</span>
        <span className="mt-1 flex items-center gap-2 text-xs">
          {c.controlMode === 'human' ? (
            <span className="inline-flex min-w-0 max-w-[45%] items-center gap-1 font-medium text-ink">
              <UserRound aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{c.controlOwner ?? 'Humano'}</span>
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1 text-muted">
              <Bot aria-hidden="true" className="size-3.5" /> IA
            </span>
          )}
          <span
            className={cn(
              'truncate',
              c.priority === 'critica'
                ? 'font-semibold text-critical'
                : waiting
                  ? 'text-attention'
                  : 'text-faint',
            )}
          >
            {c.priority === 'critica' ? 'Risco elétrico' : TICKET_STATUS_LABEL[c.status]}
          </span>
          {c.unread > 0 ? (
            <span className="tabular ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-on-brand">
              <span className="sr-only">Não lidas: </span>
              {c.unread}
            </span>
          ) : null}
        </span>
      </button>
    </m.li>
  );
});
