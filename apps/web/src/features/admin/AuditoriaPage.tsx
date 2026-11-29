import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Page, PageHeader, Loading, ErrorState, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';

const ENTITIES = [
  ['', 'Tudo'],
  ['tickets', 'Protocolos'],
  ['customers', 'Clientes'],
  ['customer_contacts', 'Contatos'],
  ['equipment', 'Equipamentos'],
  ['equipment_assignments', 'Titularidade'],
  ['attachments', 'Anexos'],
  ['product_models', 'Modelos'],
  ['memberships', 'Acessos'],
  ['departments', 'Setores'],
  ['business_calendars', 'Calendário'],
  ['sla_policies', 'Metas de SLA'],
] as const;
const ACTION = { insert: 'Criação', update: 'Alteração', delete: 'Exclusão' } as const;
const ACTOR = { human: '', ai: 'IA', system: 'Sistema', customer: 'Cliente' } as const;

function changed(before: unknown, after: unknown): string {
  if (!before || !after) return '';
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  return Object.keys(a)
    .filter((k) => k !== 'updated_at' && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .join(', ');
}

export function AuditoriaPage() {
  const { orgId, can } = useOrg();
  const [entity, setEntity] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['audit', orgId, entity],
    enabled: can('audit.read'),
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await db().rpc('audit_list', {
        p_org: orgId,
        p_entity: entity || undefined,
        p_before_id: pageParam ?? undefined,
        p_limit: 50,
      });
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last) => (last.length === 50 ? last[last.length - 1]!.id : null),
  });
  if (!can('audit.read'))
    return (
      <Page>
        <PageHeader title="Auditoria" description="Seu perfil não tem acesso à auditoria." />
      </Page>
    );
  const rows = q.data?.pages.flat() ?? [];
  return (
    <Page>
      <PageHeader
        title="Auditoria"
        description="Quem alterou o quê e quando. Registros não podem ser editados."
      />
      <label className="max-w-xs text-sm">
        <span className="sr-only">Tipo de registro</span>
        <select
          value={entity}
          onChange={(e) => setEntity(e.target.value)}
          className="h-10 w-full rounded-control border border-line-strong bg-surface px-3"
        >
          {ENTITIES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {q.isLoading ? <Loading /> : null}
      {q.error ? <ErrorState error={q.error} /> : null}
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col">Quando</th>
              <th scope="col">Quem</th>
              <th scope="col">Ação</th>
              <th scope="col">Registro</th>
              <th scope="col">Campos alterados</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="tabular whitespace-nowrap text-muted">{formatDateTime(r.at)}</td>
                <td>
                  {r.actor_kind === 'human'
                    ? r.actor_name || 'Usuário'
                    : ACTOR[r.actor_kind as keyof typeof ACTOR]}
                </td>
                <td>{ACTION[r.action as keyof typeof ACTION]}</td>
                <td className="text-muted">
                  {ENTITIES.find(([v]) => v === r.entity)?.[1] ?? r.entity}
                </td>
                <td className="text-muted">
                  {r.action === 'update' ? changed(r.before, r.after) : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {q.hasNextPage ? (
        <Button
          onClick={() => q.fetchNextPage()}
          disabled={q.isFetchingNextPage}
          className="self-start"
        >
          Carregar mais
        </Button>
      ) : null}
    </Page>
  );
}
