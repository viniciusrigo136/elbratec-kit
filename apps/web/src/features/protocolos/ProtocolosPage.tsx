import { useDeferredValue, useState, useTransition } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Plus, ScrollText } from 'lucide-react';
import { PRIORITY_LABEL, PRIORITIES, type Priority } from '@elbratec/shared';
import { Page, PageHeader, Loading, ErrorState, tableClass } from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark, PRIORITY_EDGE } from '@/components/ui/PriorityMark';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useOrg } from '@/lib/org';
import { formatListTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { PAGE_SIZE, useDepartments, useTickets, type TicketScope } from './queries';

const SCOPES: { value: TicketScope; label: string }[] = [
  { value: 'abertos', label: 'Abertos' },
  { value: 'aguardando_cliente', label: 'Aguardando cliente' },
  { value: 'finalizados', label: 'Resolvidos e encerrados' },
  { value: 'todos', label: 'Todos' },
];

export function ProtocolosPage() {
  const { can } = useOrg();
  const search = useSearch({ strict: false }) as { q?: string };
  const navigate = useNavigate();
  const [scope, setScope] = useState<TicketScope>('abertos');
  const [priority, setPriority] = useState('');
  const [department, setDepartment] = useState('');
  const [query, setQuery] = useState(search.q ?? '');
  const [page, setPage] = useState(0);
  const [, startTransition] = useTransition();
  const deferredQuery = useDeferredValue(query);
  const departments = useDepartments();
  const tickets = useTickets({
    scope,
    priority: priority || undefined,
    department: department || undefined,
    q: deferredQuery,
    page,
  });

  const total = tickets.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const setFilter = (fn: () => void) =>
    startTransition(() => {
      fn();
      setPage(0);
    });

  return (
    <Page>
      <PageHeader
        title="Protocolos"
        description="Ocorrências registradas, do primeiro contato ao encerramento."
        actions={
          can('ticket.write') ? (
            <Button variant="primary" onClick={() => navigate({ to: '/protocolos/novo' })}>
              <Plus aria-hidden="true" className="size-4" /> Novo protocolo
            </Button>
          ) : null
        }
      />

      <div className="flex flex-col gap-3">
        <div role="radiogroup" aria-label="Situação" className="flex flex-wrap gap-1">
          {SCOPES.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={scope === s.value}
              onClick={() => setFilter(() => setScope(s.value))}
              className={cn(
                'h-9 rounded-control px-3 text-sm',
                scope === s.value
                  ? 'bg-ink text-surface'
                  : 'text-muted hover:bg-sunken hover:text-ink',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="flex flex-col gap-1 text-sm">
            <span className="sr-only">Buscar por protocolo ou título</span>
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Protocolo ou título"
              className="h-10 rounded-control border border-line-strong bg-surface px-3 text-sm placeholder:text-faint"
            />
          </label>
          <label className="text-sm">
            <span className="sr-only">Prioridade</span>
            <select
              value={priority}
              onChange={(e) => setFilter(() => setPriority(e.target.value))}
              className="h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm"
            >
              <option value="">Todas as prioridades</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="sr-only">Setor</span>
            <select
              value={department}
              onChange={(e) => setFilter(() => setDepartment(e.target.value))}
              className="h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm"
            >
              <option value="">Todos os setores</option>
              {departments.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {tickets.isLoading ? <Loading /> : null}
      {tickets.error ? (
        <ErrorState error={tickets.error} onRetry={() => tickets.refetch()} />
      ) : null}
      {tickets.data && tickets.data.rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="Nenhum protocolo encontrado">
          <p>Ajuste os filtros acima{can('ticket.write') ? ' ou abra um novo protocolo' : ''}.</p>
        </EmptyState>
      ) : null}

      {tickets.data && tickets.data.rows.length > 0 ? (
        <>
          {/* Computador: tabela. Celular: lista empilhada. */}
          <div className="hidden overflow-x-auto md:block">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">Protocolo</th>
                  <th scope="col">Assunto</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Setor</th>
                  <th scope="col">Prioridade</th>
                  <th scope="col">Status</th>
                  <th scope="col">Responsável</th>
                  <th scope="col" className="text-right">
                    Atualizado
                  </th>
                </tr>
              </thead>
              <tbody>
                {tickets.data.rows.map((t) => (
                  <tr
                    key={t.id}
                    className={cn(
                      'border-l-[3px] hover:bg-sunken/60',
                      PRIORITY_EDGE[t.priority as Priority],
                    )}
                  >
                    <td>
                      <Link
                        to="/protocolos/$ticketId"
                        params={{ ticketId: t.id }}
                        className="inline-block rounded-plate"
                      >
                        <Plate value={t.protocol_number} label="Protocolo" size="sm" />
                      </Link>
                    </td>
                    <td className="max-w-80">
                      <Link
                        to="/protocolos/$ticketId"
                        params={{ ticketId: t.id }}
                        className="font-medium hover:underline"
                      >
                        {t.title}
                      </Link>
                    </td>
                    <td className="text-muted">
                      {t.customers?.legal_name ?? 'Sem cliente vinculado'}
                    </td>
                    <td className="text-muted">{t.departments?.name}</td>
                    <td>
                      <PriorityMark priority={t.priority as Priority} />
                    </td>
                    <td>
                      <StatusLabel status={t.status} />
                    </td>
                    <td className="text-muted">{t.assigned?.full_name ?? 'Ninguém'}</td>
                    <td className="tabular text-right text-muted">
                      {formatListTime(t.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col md:hidden">
            {tickets.data.rows.map((t) => (
              <li
                key={t.id}
                className={cn(
                  'border-b border-l-[3px] border-b-line',
                  PRIORITY_EDGE[t.priority as Priority],
                )}
              >
                <Link
                  to="/protocolos/$ticketId"
                  params={{ ticketId: t.id }}
                  className="flex flex-col gap-1.5 px-3 py-3"
                >
                  <span className="flex items-center justify-between gap-2">
                    <Plate value={t.protocol_number} label="Protocolo" size="sm" />
                    <span className="tabular text-xs text-faint">
                      {formatListTime(t.updated_at)}
                    </span>
                  </span>
                  <span className="font-medium">{t.title}</span>
                  <span className="text-sm text-muted">
                    {t.customers?.legal_name ?? 'Sem cliente vinculado'}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <PriorityMark priority={t.priority as Priority} />
                    <StatusLabel status={t.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <nav aria-label="Paginação" className="flex items-center justify-between text-sm">
            <span className="tabular text-muted">
              {total} protocolos, página {page + 1} de {pages}
            </span>
            <span className="flex gap-2">
              <Button size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <Button size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Próxima
              </Button>
            </span>
          </nav>
        </>
      ) : null}
    </Page>
  );
}
