import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { Priority } from '@elbratec/shared';
import { Page, PageHeader, Loading, ErrorState, Panel } from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark } from '@/components/ui/PriorityMark';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { db, useOrg } from '@/lib/org';
import { formatTime, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';

interface Summary {
  abertos: number;
  novos_hoje: number;
  encerrados_hoje: number;
  criticos_abertos: number;
  aguardando_cliente: number;
  atrasados: number;
  decisoes_hoje: number;
}

export function DashboardPage() {
  const { orgId, orgName, isDemo } = useOrg();
  const summary = useQuery({
    queryKey: ['dashboard', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db().rpc('dashboard_summary', { p_org: orgId });
      if (error) throw error;
      return data as unknown as Summary;
    },
  });
  // Fila "Decisões de hoje": marco de decisão vencendo até o fim de hoje, ainda não cumprido
  const decisions = useQuery({
    queryKey: ['dashboard', 'decisions', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      const { data, error } = await db()
        .from('ticket_deadlines')
        .select(
          'id, due_at, label, tickets!inner(id, protocol_number, title, priority, status, organization_id, customers(legal_name), assigned:profiles!tickets_assigned_to_fkey(full_name))',
        )
        .eq('milestone', 'decisao_mesmo_dia')
        .is('met_at', null)
        .eq('tickets.organization_id', orgId)
        .lte('due_at', end.toISOString())
        .order('due_at');
      if (error) throw error;
      return data ?? [];
    },
  });
  const critical = useQuery({
    queryKey: ['dashboard', 'critical', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('tickets')
        .select(
          'id, protocol_number, title, status, created_at, customers(legal_name), assigned:profiles!tickets_assigned_to_fkey(full_name)',
        )
        .eq('organization_id', orgId)
        .eq('priority', 'critica')
        .not('status', 'in', '(resolvido,encerrado)')
        .order('created_at');
      if (error) throw error;
      return data ?? [];
    },
  });

  const s = summary.data;
  const stats: { label: string; value: number | undefined; tone?: 'critical' | 'attention' }[] = [
    { label: 'Protocolos abertos', value: s?.abertos },
    { label: 'Novos hoje', value: s?.novos_hoje },
    {
      label: 'Decisões para hoje',
      value: s?.decisoes_hoje,
      tone: s?.decisoes_hoje ? 'attention' : undefined,
    },
    {
      label: 'Com prazo atrasado',
      value: s?.atrasados,
      tone: s?.atrasados ? 'critical' : undefined,
    },
    {
      label: 'Críticos em aberto',
      value: s?.criticos_abertos,
      tone: s?.criticos_abertos ? 'critical' : undefined,
    },
    { label: 'Aguardando cliente', value: s?.aguardando_cliente },
    { label: 'Encerrados hoje', value: s?.encerrados_hoje },
  ];
  const now = Date.now();

  return (
    <Page>
      <PageHeader
        title="Painel"
        description={`${orgName}${isDemo ? ' (dados de demonstração)' : ''}. Números do que o seu perfil pode ver, atualizados a cada minuto.`}
      />
      {summary.error ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : null}
      <dl className="grid grid-cols-2 overflow-hidden rounded-panel border border-line sm:grid-cols-4 xl:grid-cols-7">
        {stats.map((st) => (
          <div
            key={st.label}
            className="flex flex-col gap-1 border-b border-r border-line p-4 [&:nth-child(2n)]:border-r-0 sm:[&:nth-child(2n)]:border-r sm:[&:nth-child(4n)]:border-r-0 xl:border-b-0 xl:[&:nth-child(4n)]:border-r xl:last:border-r-0"
          >
            <dt className="text-sm text-muted">{st.label}</dt>
            <dd
              className={cn(
                'tabular font-display text-3xl font-semibold',
                st.tone === 'critical' && 'text-critical',
                st.tone === 'attention' && 'text-attention',
              )}
              style={{ fontStretch: '80%' }}
            >
              {st.value ?? '–'}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Decisões de hoje">
          {decisions.isLoading ? <Loading /> : null}
          {decisions.data?.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma decisão pendente para hoje.</p>
          ) : null}
          <ul className="flex flex-col">
            {decisions.data?.map((d) => {
              const late = new Date(d.due_at).getTime() < now;
              return (
                <li key={d.id} className="border-b border-line py-3 last:border-b-0">
                  <Link
                    to="/protocolos/$ticketId"
                    params={{ ticketId: d.tickets.id }}
                    className="flex flex-col gap-1"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <Plate value={d.tickets.protocol_number} label="Protocolo" size="sm" />
                      <PriorityMark priority={d.tickets.priority as Priority} />
                      <span
                        className={cn(
                          'tabular ml-auto text-sm font-semibold',
                          late && 'text-critical',
                        )}
                      >
                        {late
                          ? `Atrasada desde ${formatDateTime(d.due_at)}`
                          : `até ${formatTime(d.due_at)}`}
                      </span>
                    </span>
                    <span className="font-medium hover:underline">{d.tickets.title}</span>
                    <span className="text-sm text-muted">
                      {d.tickets.customers?.legal_name ?? 'Sem cliente'}, responsável:{' '}
                      {d.tickets.assigned?.full_name ?? 'ninguém'}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="Críticos em aberto">
          {critical.isLoading ? <Loading /> : null}
          {critical.data?.length === 0 ? (
            <p className="text-sm text-muted">Nenhum caso crítico em aberto.</p>
          ) : null}
          <ul className="flex flex-col">
            {critical.data?.map((t) => (
              <li
                key={t.id}
                className="border-b border-l-[3px] border-b-line border-l-critical py-3 pl-3 last:border-b-0"
              >
                <Link
                  to="/protocolos/$ticketId"
                  params={{ ticketId: t.id }}
                  className="flex flex-col gap-1"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <Plate value={t.protocol_number} label="Protocolo" size="sm" />
                    <StatusLabel status={t.status} />
                  </span>
                  <span className="font-medium hover:underline">{t.title}</span>
                  <span className="text-sm text-muted">
                    {t.customers?.legal_name ?? 'Sem cliente'}, responsável:{' '}
                    {t.assigned?.full_name ?? 'ninguém'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
