import { useMemo, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot } from 'lucide-react';
import { Page, PageHeader, Panel, Loading, ErrorState, FormError } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';

export const VERDICT: Record<string, string> = {
  correta: 'Correta',
  parcialmente_correta: 'Parcialmente correta',
  incorreta: 'Incorreta',
};
export const ISSUES: Record<string, string> = {
  incompleta: 'Incompleta',
  excessivamente_longa: 'Excessivamente longa',
  pouco_humanizada: 'Pouco humanizada',
  tecnicamente_inadequada: 'Tecnicamente inadequada',
  procedimento_inseguro: 'Procedimento inseguro',
  encaminhamento_desnecessario: 'Encaminhamento desnecessário',
  informacao_desatualizada: 'Informação desatualizada',
};
const IMPROVEMENT: Record<string, string> = {
  correcao_resposta: 'Corrigir a resposta (vira artigo de orientação)',
  nova_orientacao: 'Criar nova orientação',
  alteracao_prompt: 'Sugerir alteração no prompt',
  atualizacao_procedimento: 'Atualizar um procedimento (checklist)',
  nova_solucao: 'Registrar nova solução técnica',
};

type Filter = 'pendentes' | 'avaliadas' | 'problemas';

/** Avaliação das respostas enviadas pela IA e melhorias com validação humana. */
export function AvaliacoesPage() {
  const [tab, setTab] = useState<'respostas' | 'melhorias'>('respostas');
  return (
    <Page>
      <Link
        to="/configuracoes/ia"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Configurações da IA
      </Link>
      <PageHeader
        title="Avaliação das respostas da IA"
        description="Classifique o que a assistente respondeu, registre a resposta ideal e proponha melhorias. Nada muda nos procedimentos oficiais sem aprovação de uma pessoa."
      />
      <div role="tablist" aria-label="Seções" className="mt-4 flex gap-1 border-b border-line">
        {(
          [
            ['respostas', 'Respostas'],
            ['melhorias', 'Melhorias propostas'],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            role="tab"
            aria-selected={tab === v}
            onClick={() => setTab(v)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm',
              tab === v ? 'border-brand font-semibold' : 'border-transparent text-muted',
            )}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="mt-4">{tab === 'respostas' ? <ResponsesTab /> : <ImprovementsTab />}</div>
    </Page>
  );
}

function useAiMessages() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['ai-messages-review', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('messages')
        .select(
          'id, conversation_id, body, status, created_at, conversations(display_name, channel)',
        )
        .eq('organization_id', orgId)
        .eq('author_kind', 'ai')
        .eq('direction', 'out')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      const ids = (data ?? []).map((m) => m.id);
      const reviews = ids.length
        ? await db()
            .from('ai_response_reviews')
            .select(
              'id, message_id, verdict, issues, ideal_response, notes, linked_documents, created_at, reviewer:profiles(full_name)',
            )
            .in('message_id', ids)
            .order('created_at', { ascending: false })
        : { data: [], error: null };
      if (reviews.error) throw reviews.error;
      return (data ?? []).map((m) => ({
        ...m,
        reviews: (reviews.data ?? []).filter((r) => r.message_id === m.id),
      }));
    },
  });
}

function ResponsesTab() {
  const list = useAiMessages();
  const [filter, setFilter] = useState<Filter>('pendentes');
  const [selected, setSelected] = useState<string | null>(null);
  const visible = useMemo(
    () =>
      (list.data ?? []).filter((m) =>
        filter === 'pendentes'
          ? m.reviews.length === 0
          : filter === 'avaliadas'
            ? m.reviews.length > 0
            : m.reviews[0] && m.reviews[0].verdict !== 'correta',
      ),
    [list.data, filter],
  );
  const current = (list.data ?? []).find((m) => m.id === selected);

  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-2">
        <div role="radiogroup" aria-label="Filtro" className="flex gap-1">
          {(
            [
              ['pendentes', 'Sem avaliação'],
              ['avaliadas', 'Avaliadas'],
              ['problemas', 'Com problema'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              role="radio"
              aria-checked={filter === v}
              onClick={() => setFilter(v)}
              className={cn(
                'h-8 rounded-control px-3 text-sm',
                filter === v ? 'bg-ink text-surface' : 'text-muted hover:bg-sunken',
              )}
            >
              {l}
            </button>
          ))}
        </div>
        {visible.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma resposta neste filtro.</p>
        ) : null}
        <ul className="flex max-h-[70vh] flex-col overflow-y-auto rounded-panel border border-line">
          {visible.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setSelected(m.id)}
                aria-current={selected === m.id ? 'true' : undefined}
                className={cn(
                  'flex w-full flex-col gap-1 border-b border-line px-3 py-2 text-left text-sm',
                  selected === m.id ? 'bg-sunken' : 'hover:bg-sunken/60',
                )}
              >
                <span className="flex items-center gap-2 text-xs text-muted">
                  <Bot aria-hidden="true" className="size-3.5" />{' '}
                  {m.conversations?.display_name ?? 'Cliente'} · {formatDateTime(m.created_at)}
                  {m.reviews[0] ? (
                    <span className="ml-auto font-medium text-ink">
                      {VERDICT[m.reviews[0].verdict]}
                    </span>
                  ) : null}
                </span>
                <span className="line-clamp-2">{m.body}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {current ? (
        <ReviewPanel key={current.id} message={current} />
      ) : (
        <p className="text-sm text-muted">Escolha uma resposta para avaliar.</p>
      )}
    </div>
  );
}

type AiMessage = NonNullable<ReturnType<typeof useAiMessages>['data']>[number];

function ReviewPanel({ message }: { message: AiMessage }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [verdict, setVerdict] = useState<string>('correta');
  const [issues, setIssues] = useState<string[]>([]);
  const [docs, setDocs] = useState<string[]>([]);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const before = useQuery({
    queryKey: ['review-context', message.id],
    queryFn: async () => {
      const { data, error } = await db()
        .from('messages')
        .select('id, author_kind, body, created_at')
        .eq('conversation_id', message.conversation_id)
        .eq('is_internal_note', false)
        .lte('created_at', message.created_at)
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw error;
      return (data ?? []).reverse();
    },
  });
  const documents = useQuery({
    queryKey: ['review-docs', orgId],
    queryFn: async () => {
      const [d, k] = await Promise.all([
        db()
          .from('documents')
          .select('id, title')
          .eq('organization_id', orgId)
          .order('title')
          .limit(200),
        db()
          .from('knowledge_articles')
          .select('id, slug, status')
          .eq('organization_id', orgId)
          .order('slug')
          .limit(200),
      ]);
      if (d.error) throw d.error;
      if (k.error) throw k.error;
      return [
        ...(d.data ?? []).map((x) => ({
          key: `documento:${x.id}`,
          label: `Documento: ${x.title}`,
        })),
        ...(k.data ?? []).map((x) => ({
          key: `artigo:${x.id}`,
          label: `Artigo: ${x.slug}${x.status !== 'publicado' ? ' (não publicado)' : ''}`,
        })),
      ];
    },
  });
  const save = useMutation({
    mutationFn: async (v: { ideal: string; notes: string }) => {
      const linked = docs.map((k) => {
        const [tipo, id] = k.split(':');
        return { tipo, id, titulo: documents.data?.find((d) => d.key === k)?.label };
      });
      const { data, error } = await db().rpc('ai_response_review', {
        p_message: message.id,
        p_verdict: verdict,
        p_issues: issues,
        p_ideal: v.ideal,
        p_notes: v.notes,
        p_documents: linked as never,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      setReviewId(id);
      void qc.invalidateQueries({ queryKey: ['ai-messages-review', orgId] });
    },
  });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Panel title="Conversa">
        <ol className="flex flex-col gap-2 text-sm">
          {(before.data ?? []).map((m) => (
            <li
              key={m.id}
              className={cn(
                'rounded-control px-3 py-2',
                m.id === message.id ? 'border-2 border-brand bg-brand-tint' : 'bg-sunken',
              )}
            >
              <span className="text-xs text-muted">
                {m.author_kind === 'customer'
                  ? 'Cliente'
                  : m.author_kind === 'ai'
                    ? 'Assistente virtual'
                    : m.author_kind === 'human'
                      ? 'Equipe'
                      : 'Sistema'}{' '}
                · {formatDateTime(m.created_at)}
              </span>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </li>
          ))}
        </ol>
      </Panel>
      {message.reviews.length ? (
        <Panel title="Avaliações anteriores">
          <ul className="flex flex-col gap-2 text-sm">
            {message.reviews.map((r) => (
              <li key={r.id} className="rounded-control border border-line p-2">
                <strong>{VERDICT[r.verdict]}</strong>
                {r.issues?.length ? (
                  <span className="text-muted">
                    {' '}
                    · {r.issues.map((i) => ISSUES[i] ?? i).join(', ')}
                  </span>
                ) : null}
                <span className="block text-xs text-muted">
                  {r.reviewer?.full_name} · {formatDateTime(r.created_at)}
                </span>
                {r.ideal_response ? <p className="mt-1">Ideal: {r.ideal_response}</p> : null}
                {r.notes ? <p className="text-muted">Obs.: {r.notes}</p> : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <Panel title="Avaliar esta resposta">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              ideal: String(f.get('ideal') ?? ''),
              notes: String(f.get('notes') ?? ''),
            });
          }}
        >
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Classificação</legend>
            <div className="flex flex-wrap gap-3">
              {Object.entries(VERDICT).map(([k, l]) => (
                <label key={k} className="inline-flex items-center gap-1.5 text-sm">
                  <input
                    type="radio"
                    name="verdict"
                    value={k}
                    checked={verdict === k}
                    onChange={() => setVerdict(k)}
                  />{' '}
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Problemas encontrados</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {Object.entries(ISSUES).map(([k, l]) => (
                <label key={k} className="inline-flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={issues.includes(k)}
                    onChange={(e) =>
                      setIssues((x) => (e.target.checked ? [...x, k] : x.filter((y) => y !== k)))
                    }
                  />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          <TextAreaField
            name="ideal"
            label="Resposta ideal (correção)"
            rows={3}
            hint="Obrigatória (ou a observação) quando não estiver correta."
          />
          <TextAreaField name="notes" label="Observações" rows={2} />
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Documentos técnicos relacionados</legend>
            <div className="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-control border border-line p-2 text-sm">
              {(documents.data ?? []).length === 0 ? (
                <span className="text-muted">Nenhum documento cadastrado.</span>
              ) : null}
              {(documents.data ?? []).map((d) => (
                <label key={d.key} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={docs.includes(d.key)}
                    onChange={(e) =>
                      setDocs((x) =>
                        e.target.checked ? [...x, d.key] : x.filter((y) => y !== d.key),
                      )
                    }
                  />
                  {d.label}
                </label>
              ))}
            </div>
          </fieldset>
          <FormError error={save.error} />
          <Button type="submit" variant="primary" className="self-start" disabled={save.isPending}>
            Salvar avaliação
          </Button>
        </form>
        {reviewId ? <ProposeForm reviewId={reviewId} /> : null}
      </Panel>
    </div>
  );
}

function ProposeForm({ reviewId }: { reviewId: string }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [kind, setKind] = useState('correcao_resposta');
  const [done, setDone] = useState(0);
  const templates = useQuery({
    queryKey: ['checklist-templates-min', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('checklist_templates')
        .select('id, code, name')
        .eq('organization_id', orgId)
        .order('code');
      if (error) throw error;
      return data ?? [];
    },
  });
  const propose = useMutation({
    mutationFn: async (v: { title: string; content: string; target: Record<string, unknown> }) => {
      const { error } = await db().rpc('ai_improvement_propose', {
        p_org: orgId,
        p_review: reviewId,
        p_kind: kind,
        p_title: v.title,
        p_content: v.content,
        p_target: v.target as never,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setDone((n) => n + 1);
      void qc.invalidateQueries({ queryKey: ['ai-improvements', orgId] });
    },
  });
  return (
    <form
      className="mt-4 flex flex-col gap-3 border-t border-line pt-4"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const target =
          kind === 'atualizacao_procedimento'
            ? { checklist_template_id: String(f.get('template') ?? '') }
            : kind === 'alteracao_prompt'
              ? { prompt_key: 'atendimento' }
              : {};
        propose.mutate({
          title: String(f.get('title')),
          content: String(f.get('content')),
          target,
        });
        e.currentTarget.reset();
      }}
    >
      <p className="text-sm font-medium">
        Propor melhoria a partir desta avaliação{' '}
        {done ? <span className="text-brand">({done} proposta(s) registrada(s))</span> : null}
      </p>
      <SelectField label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)}>
        {Object.entries(IMPROVEMENT).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </SelectField>
      {kind === 'atualizacao_procedimento' ? (
        <SelectField name="template" label="Checklist" required defaultValue="">
          <option value="" disabled>
            Escolha
          </option>
          {(templates.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.code} — {t.name}
            </option>
          ))}
        </SelectField>
      ) : null}
      <TextField name="title" label="Título" required minLength={3} />
      <TextAreaField
        name="content"
        label="Conteúdo (orientação, solução, texto proposto)"
        required
        minLength={5}
        rows={4}
      />
      <FormError error={propose.error} />
      <Button type="submit" variant="secondary" className="self-start" disabled={propose.isPending}>
        Registrar proposta
      </Button>
    </form>
  );
}

function ImprovementsTab() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['ai-improvements', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('ai_improvements')
        .select(
          'id, kind, title, content, status, decision_note, created_at, decided_at, knowledge_article_id, applied_ref, target, proposer:profiles!ai_improvements_proposed_by_fkey(full_name), decider:profiles!ai_improvements_decided_by_fkey(full_name)',
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [error, setError] = useState<unknown>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['ai-improvements', orgId] });

  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorState error={list.error} />;
  return (
    <div className="flex flex-col gap-3">
      <FormError error={error} />
      {list.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma melhoria proposta.</p>
      ) : null}
      {(list.data ?? []).map((i) => (
        <article key={i.id} className="rounded-panel border border-line p-4 text-sm">
          <header className="flex flex-wrap items-center gap-2">
            <strong>{i.title}</strong>
            <span className="text-muted">{IMPROVEMENT[i.kind] ?? i.kind}</span>
            <span
              className={cn(
                'ml-auto rounded-[4px] border px-1.5 text-xs',
                i.status === 'proposta'
                  ? 'border-attention text-attention'
                  : i.status === 'rejeitada'
                    ? 'border-line text-muted'
                    : 'border-brand text-brand',
              )}
            >
              {i.status === 'proposta'
                ? 'Aguardando aprovação'
                : i.status === 'aprovada'
                  ? 'Aprovada'
                  : i.status === 'aplicada'
                    ? 'Aplicada'
                    : 'Rejeitada'}
            </span>
          </header>
          <p className="mt-2 whitespace-pre-wrap">{i.content}</p>
          <p className="mt-1 text-xs text-muted">
            Proposta por {i.proposer?.full_name} em {formatDateTime(i.created_at)}
            {i.decider ? ` · decidida por ${i.decider.full_name}: ${i.decision_note}` : ''}
            {i.applied_ref ? ` · aplicada: ${i.applied_ref}` : ''}
          </p>
          {i.knowledge_article_id ? (
            <Link
              to="/conhecimento/$articleId"
              params={{ articleId: i.knowledge_article_id }}
              className="mt-1 inline-block text-xs font-semibold text-brand underline-offset-4 hover:underline"
            >
              Abrir artigo em rascunho para revisar e publicar
            </Link>
          ) : null}
          {i.status === 'proposta' && can('ai.review') ? (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const approve =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'aprovar';
                setError(null);
                const { error: err } = await db().rpc('ai_improvement_decide', {
                  p_improvement: i.id,
                  p_approve: approve,
                  p_note: String(f.get('note')),
                  p_audience: String(f.get('audience') ?? 'tecnico'),
                });
                if (err) return setError(err);
                void refresh();
              }}
            >
              {['correcao_resposta', 'nova_orientacao', 'nova_solucao'].includes(i.kind) ? (
                <SelectField
                  name="audience"
                  label="Público do artigo"
                  defaultValue="tecnico"
                  wrapperClassName="min-w-40"
                >
                  <option value="cliente">Clientes (a IA pode usar)</option>
                  <option value="tecnico">Técnicos</option>
                  <option value="interno">Interno</option>
                </SelectField>
              ) : null}
              <TextField name="note" label="Parecer" required wrapperClassName="min-w-60 flex-1" />
              <Button type="submit" variant="primary" value="aprovar">
                Aprovar
              </Button>
              <Button type="submit" variant="quiet" value="rejeitar">
                Rejeitar
              </Button>
            </form>
          ) : null}
          {i.status === 'aprovada' && !i.knowledge_article_id ? (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                setError(null);
                const { error: err } = await db().rpc('ai_improvement_mark_applied', {
                  p_improvement: i.id,
                  p_ref: String(new FormData(e.currentTarget).get('ref')),
                });
                if (err) return setError(err);
                void refresh();
              }}
            >
              <TextField
                name="ref"
                label="Onde foi aplicada"
                hint="Ex.: prompt atendimento v2; POP-ECO-001 v3"
                required
                wrapperClassName="min-w-60 flex-1"
              />
              <Button type="submit" variant="secondary">
                Marcar como aplicada
              </Button>
            </form>
          ) : null}
        </article>
      ))}
    </div>
  );
}
