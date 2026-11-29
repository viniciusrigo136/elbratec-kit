import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { BookOpenText, Plus } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, Panel, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { db, useOrg } from '@/lib/org';
import { formatListTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { FAMILY_LABEL, type Family } from '@/features/produtos/queries';
import { AUDIENCE_LABEL } from '@/features/documentos/labels';

export const KIND_LABEL = {
  procedimento: 'Procedimento',
  pop: 'POP',
  caso_resolvido: 'Caso resolvido',
  faq: 'Pergunta frequente',
} as const;
export const ARTICLE_STATUS = {
  rascunho: 'Rascunho',
  publicado: 'Publicado',
  despublicado: 'Despublicado',
} as const;
const APPLICABILITY = {
  a_confirmar: 'Aplicabilidade a confirmar',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
} as const;

export function ConhecimentoPage() {
  const { orgId, can } = useOrg();
  const navigate = useNavigate();
  const articles = useQuery({
    queryKey: ['articles', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('knowledge_articles')
        .select(
          'id, kind, family, audience, status, current_version, published_version, updated_at, knowledge_versions(version, title)',
        )
        .eq('organization_id', orgId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const cases = useQuery({
    queryKey: ['field-cases', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('field_cases')
        .select('*')
        .eq('organization_id', orgId)
        .order('occurred_on', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Base de conhecimento"
        description="Procedimentos e casos validados pela equipe técnica. Só versões publicadas alimentam o assistente e o atendimento."
        actions={
          can('knowledge.write') ? (
            <Button variant="primary" onClick={() => navigate({ to: '/conhecimento/novo' })}>
              <Plus aria-hidden="true" className="size-4" /> Novo artigo
            </Button>
          ) : null
        }
      />
      {articles.isLoading ? <Loading /> : null}
      {articles.error ? <ErrorState error={articles.error} /> : null}
      {articles.data?.length === 0 ? (
        <EmptyState icon={BookOpenText} title="Nenhum artigo publicado">
          <p>Os artigos aparecem aqui depois de validados.</p>
        </EmptyState>
      ) : null}
      {articles.data && articles.data.length > 0 ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Artigo</th>
                <th scope="col">Tipo</th>
                <th scope="col">Família</th>
                <th scope="col">Público</th>
                <th scope="col">Situação</th>
                <th scope="col" className="text-right">
                  Atualizado
                </th>
              </tr>
            </thead>
            <tbody>
              {articles.data.map((a) => {
                const title =
                  a.knowledge_versions.find(
                    (v) => v.version === (a.published_version ?? a.current_version),
                  )?.title ?? a.knowledge_versions[0]?.title;
                const pending =
                  a.published_version !== null && a.current_version > (a.published_version ?? 0);
                return (
                  <tr key={a.id}>
                    <td>
                      <Link
                        to="/conhecimento/$articleId"
                        params={{ articleId: a.id }}
                        className="font-medium hover:underline"
                      >
                        {title}
                      </Link>
                    </td>
                    <td className="text-muted">{KIND_LABEL[a.kind as keyof typeof KIND_LABEL]}</td>
                    <td className="text-muted">
                      {a.family ? FAMILY_LABEL[a.family as Family] : 'Geral'}
                    </td>
                    <td className="text-muted">
                      {AUDIENCE_LABEL[a.audience as keyof typeof AUDIENCE_LABEL]}
                    </td>
                    <td className={cn(a.status === 'publicado' ? 'text-brand' : 'text-muted')}>
                      {ARTICLE_STATUS[a.status as keyof typeof ARTICLE_STATUS]}
                      {a.status === 'publicado' ? ` v${a.published_version}` : ''}
                      {pending ? (
                        <span className="block text-xs text-attention">
                          Versão {a.current_version} aguardando publicação
                        </span>
                      ) : null}
                    </td>
                    <td className="tabular text-right text-muted">
                      {formatListTime(a.updated_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <Panel title="Casos de campo">
        <p className="mb-3 text-sm text-muted">
          Experiências reais, sem dados pessoais. Servem de pista, não de regra: só viram
          procedimento depois de confirmadas.
        </p>
        {cases.data?.length === 0 ? (
          <p className="text-sm text-muted">Nenhum caso registrado.</p>
        ) : null}
        <ul className="flex flex-col gap-4">
          {cases.data?.map((c) => (
            <li key={c.id} className="border-b border-line pb-4 last:border-b-0 last:pb-0">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold">{c.title}</span>
                <span className="tabular text-xs text-muted">
                  {c.occurred_on
                    ? new Date(`${c.occurred_on}T12:00:00`).toLocaleDateString('pt-BR')
                    : ''}
                </span>
                <span
                  className={cn(
                    'text-xs',
                    c.applicability === 'a_confirmar' ? 'text-attention' : 'text-muted',
                  )}
                >
                  {APPLICABILITY[c.applicability as keyof typeof APPLICABILITY]}
                </span>
              </p>
              <p className="mt-1 text-sm">{c.summary}</p>
              {c.outcome ? (
                <p className="mt-1 text-sm">
                  <span className="text-muted">Resultado: </span>
                  {c.outcome}
                </p>
              ) : null}
              {c.hypothesis ? (
                <p className="mt-1 text-sm">
                  <span className="text-muted">Hipótese: </span>
                  {c.hypothesis}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
    </Page>
  );
}
