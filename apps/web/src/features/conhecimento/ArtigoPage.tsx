import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, Panel, FormError } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Markdown } from '@/components/ui/Markdown';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { FAMILY_LABEL } from '@/features/produtos/queries';
import { AUDIENCE_LABEL } from '@/features/documentos/labels';
import { ARTICLE_STATUS, KIND_LABEL } from './ConhecimentoPage';
import { ReasonDialog } from '@/components/ui/ReasonDialog';

/** Estrutura da spec §11.2 */
const STRUCTURE = [
  ['sintomas', 'Sintomas'],
  ['contexto', 'Contexto'],
  ['testes', 'Testes realizados'],
  ['resultados', 'Resultados'],
  ['causa', 'Causa (confirmada ou suspeita)'],
  ['solucao', 'Solução'],
  ['limitacoes', 'Limitações e aplicabilidade'],
  ['responsavel', 'Responsável técnico'],
] as const;

interface Source {
  document_version_id: string;
  page: number | null;
  note: string;
}

function useArticle(id: string | undefined) {
  return useQuery({
    queryKey: ['article', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await db()
        .from('knowledge_articles')
        .select(
          '*, knowledge_versions(id, version, title, body_md, structured, sources, change_note, created_at, author:profiles!knowledge_versions_author_id_fkey(full_name))',
        )
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

function useSourceOptions() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['source-options', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('document_versions')
        .select('id, version, approval_status, documents!inner(title, organization_id)')
        .eq('documents.organization_id', orgId)
        .eq('processing_status', 'indexado')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function ArtigoPage() {
  const params = useParams({ strict: false }) as { articleId?: string };
  const isNew = !params.articleId;
  const { can } = useOrg();
  const article = useArticle(params.articleId);
  const [editing, setEditing] = useState(isNew);
  const [selected, setSelected] = useState<number | null>(null);
  const sources = useSourceOptions();
  const sourceName = useMemo(
    () => new Map((sources.data ?? []).map((s) => [s.id, `${s.documents.title}, v${s.version}`])),
    [sources.data],
  );

  if (!isNew && article.isLoading)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (article.error)
    return (
      <Page>
        <ErrorState error={article.error} />
      </Page>
    );
  if (!isNew && !article.data)
    return (
      <Page>
        <h1 className="text-2xl font-semibold">Artigo não encontrado</h1>
      </Page>
    );
  const a = article.data;
  const versions = (a?.knowledge_versions ?? []).toSorted((x, y) => y.version - x.version);
  const shownVersion =
    selected ?? (can('knowledge.write') ? a?.current_version : a?.published_version) ?? null;
  const v = versions.find((x) => x.version === shownVersion);

  if (editing) {
    return (
      <ArticleEditor
        article={a ?? null}
        base={versions[0] ?? null}
        onDone={() => setEditing(false)}
      />
    );
  }

  const structured = (v?.structured ?? {}) as Record<string, string>;
  const srcs = (v?.sources ?? []) as unknown as Source[];

  return (
    <Page>
      <Link
        to="/conhecimento"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Base de conhecimento
      </Link>
      <PageHeader
        title={v?.title ?? ''}
        description={[
          KIND_LABEL[a!.kind as keyof typeof KIND_LABEL],
          a!.family ? FAMILY_LABEL[a!.family as keyof typeof FAMILY_LABEL] : 'Geral',
          `público: ${AUDIENCE_LABEL[a!.audience as keyof typeof AUDIENCE_LABEL].toLowerCase()}`,
        ].join(', ')}
        actions={
          can('knowledge.write') ? (
            <Button onClick={() => setEditing(true)}>Editar (nova versão)</Button>
          ) : null
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          {v && v.version !== a!.published_version ? (
            <p className="rounded-control border border-attention bg-attention-tint px-3 py-2 text-sm">
              Você está vendo a versão {v.version}, que <strong>não está publicada</strong>. Ela não
              alimenta o assistente nem o atendimento.
            </p>
          ) : null}
          <Panel>
            <Markdown source={v?.body_md ?? ''} />
          </Panel>
          {STRUCTURE.some(([k]) => structured[k]) ? (
            <Panel title="Registro estruturado">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[200px_1fr]">
                {STRUCTURE.filter(([k]) => structured[k]).map(([k, label]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{label}</dt>
                    <dd className="whitespace-pre-wrap">{structured[k]}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ) : null}
          <Panel title="Fontes">
            {srcs.length === 0 ? (
              <p className="text-sm text-muted">
                Sem fontes documentais vinculadas. Artigos com dados técnicos devem citar documento
                e página.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {srcs.map((s, i) => (
                  <li key={i}>
                    {sourceName.get(s.document_version_id) ?? 'Documento fora do seu acesso'}
                    {s.page ? `, p. ${s.page}` : ''}
                    {s.note ? `: ${s.note}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <ArticleSidebar
          article={a!}
          versions={versions}
          shown={shownVersion}
          onSelect={setSelected}
        />
      </div>
    </Page>
  );
}

type ArticleRow = NonNullable<ReturnType<typeof useArticle>['data']>;
type VersionRow = ArticleRow['knowledge_versions'][number];

function ArticleSidebar({
  article,
  versions,
  shown,
  onSelect,
}: {
  article: ArticleRow;
  versions: VersionRow[];
  shown: number | null;
  onSelect: (v: number) => void;
}) {
  const { can } = useOrg();
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [unpublishing, setUnpublishing] = useState(false);
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['article', article.id] }),
      qc.invalidateQueries({ queryKey: ['articles'] }),
    ]);
  async function publish(version: number) {
    setError(null);
    const { error: e } = await db().rpc('knowledge_publish', {
      p_article: article.id,
      p_version: version,
    });
    if (e) setError(e);
    await invalidate();
  }
  async function unpublish(reason: string) {
    const { error: e } = await db().rpc('knowledge_unpublish', {
      p_article: article.id,
      p_reason: reason,
    });
    if (e) throw e;
    await invalidate();
  }
  return (
    <div className="flex flex-col gap-6">
      <Panel title="Publicação">
        <FormError error={error} />
        <p className={cn('text-sm', article.status === 'publicado' ? 'text-brand' : 'text-muted')}>
          {ARTICLE_STATUS[article.status as keyof typeof ARTICLE_STATUS]}
          {article.status === 'publicado' ? `: versão ${article.published_version}` : ''}
        </p>
        {article.published_at ? (
          <p className="tabular mt-1 text-xs text-muted">
            em {formatDateTime(article.published_at)}
          </p>
        ) : null}
        {article.unpublished_reason ? (
          <p className="mt-1 text-xs text-muted">Motivo: {article.unpublished_reason}</p>
        ) : null}
        {can('knowledge.publish') ? (
          <div className="mt-3 flex flex-col gap-2">
            {shown && shown !== article.published_version ? (
              <Button variant="primary" onClick={() => publish(shown)}>
                Publicar versão {shown}
              </Button>
            ) : null}
            {article.status === 'publicado' ? (
              <Button variant="quiet" onClick={() => setUnpublishing(true)}>
                Despublicar
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted">
            Publicação exige validação de quem tem permissão de publicar.
          </p>
        )}
      </Panel>
      {unpublishing ? (
        <ReasonDialog
          title="Despublicar artigo"
          label="Motivo"
          confirmLabel="Despublicar"
          description="O artigo deixa de alimentar o assistente e o atendimento. As versões continuam guardadas."
          onConfirm={unpublish}
          onClose={() => setUnpublishing(false)}
        />
      ) : null}
      <Panel title="Versões">
        <ul className="flex flex-col">
          {versions.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => onSelect(v.version)}
                aria-current={v.version === shown ? 'true' : undefined}
                className={cn(
                  'flex w-full flex-col rounded-control px-2 py-2 text-left text-sm',
                  v.version === shown ? 'bg-sunken' : 'hover:bg-sunken/60',
                )}
              >
                <span className="font-medium">
                  Versão {v.version}
                  {v.version === article.published_version ? (
                    <span className="text-brand"> (publicada)</span>
                  ) : null}
                </span>
                <span className="tabular text-xs text-muted">
                  {formatDateTime(v.created_at)}, {v.author?.full_name ?? ''}
                </span>
                {v.change_note ? <span className="text-xs text-muted">{v.change_note}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function ArticleEditor({
  article,
  base,
  onDone,
}: {
  article: ArticleRow | null;
  base: VersionRow | null;
  onDone: () => void;
}) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const sources = useSourceOptions();
  const [body, setBody] = useState(base?.body_md ?? '');
  const [preview, setPreview] = useState(false);
  const [srcs, setSrcs] = useState<Source[]>(((base?.sources ?? []) as unknown as Source[]) ?? []);
  const structured = (base?.structured ?? {}) as Record<string, string>;

  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const st: Record<string, string> = {};
      for (const [k] of STRUCTURE) {
        const val = String(f.get(`st_${k}`) ?? '').trim();
        if (val) st[k] = val;
      }
      const { data, error } = await db().rpc('knowledge_save', {
        p_org: orgId,
        p_article: article?.id,
        p_title: String(f.get('title')),
        p_body_md: body,
        p_kind: String(f.get('kind')),
        p_audience: String(f.get('audience')),
        p_family: (f.get('family') as string) || undefined,
        p_structured: st,
        p_sources: srcs.filter((s) => s.document_version_id) as never,
        p_change_note: (f.get('change_note') as string) || undefined,
      });
      if (error) throw error;
      return data?.[0];
    },
    onSuccess: async (row) => {
      await qc.invalidateQueries({ queryKey: ['articles'] });
      if (!row) return;
      await qc.invalidateQueries({ queryKey: ['article', row.article_id] });
      if (!article)
        navigate({ to: '/conhecimento/$articleId', params: { articleId: row.article_id } });
      else onDone();
    },
  });

  return (
    <Page className="max-w-4xl">
      <PageHeader
        title={article ? 'Editar artigo' : 'Novo artigo'}
        description="Salvar cria uma nova versão. A versão publicada continua valendo até alguém com permissão publicar a nova."
      />
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-5"
      >
        <FormError error={save.error} />
        <TextField name="title" label="Título" required defaultValue={base?.title ?? ''} />
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField name="kind" label="Tipo" defaultValue={article?.kind ?? 'procedimento'}>
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </SelectField>
          <SelectField
            name="audience"
            label="Público"
            defaultValue={article?.audience ?? 'tecnico'}
          >
            {Object.entries(AUDIENCE_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </SelectField>
          <SelectField name="family" label="Família" defaultValue={article?.family ?? ''}>
            <option value="">Geral</option>
            {Object.entries(FAMILY_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              Conteúdo <span className="text-muted">(obrigatório)</span>
            </span>
            <Button size="sm" variant="quiet" onClick={() => setPreview((p) => !p)}>
              {preview ? 'Editar texto' : 'Ver prévia'}
            </Button>
          </div>
          {preview ? (
            <div className="rounded-control border border-line p-4">
              <Markdown source={body} />
            </div>
          ) : (
            <textarea
              aria-label="Conteúdo"
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={18}
              className="tabular w-full rounded-control border border-line-strong bg-surface p-3 text-[15px] leading-relaxed"
            />
          )}
          <p className="text-xs text-muted">
            Formatação simples: ## título, - lista, **negrito**, `código` e blocos ``` para
            comandos.
          </p>
        </div>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold">Registro estruturado (spec §11.2)</legend>
          {STRUCTURE.map(([k, label]) => (
            <TextAreaField
              key={k}
              name={`st_${k}`}
              label={label}
              defaultValue={structured[k] ?? ''}
              className="min-h-16"
            />
          ))}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">Fontes documentais</legend>
          {srcs.map((s, i) => (
            <div
              key={i}
              className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_90px_minmax(0,1fr)_auto] sm:items-end"
            >
              <SelectField
                label="Documento"
                value={s.document_version_id}
                onChange={(e) =>
                  setSrcs((l) =>
                    l.map((x, j) => (j === i ? { ...x, document_version_id: e.target.value } : x)),
                  )
                }
              >
                <option value="">Escolha</option>
                {sources.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.documents.title}, v{o.version}
                    {o.approval_status !== 'aprovado' ? ' (não aprovado)' : ''}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Página"
                type="number"
                min={1}
                value={s.page ?? ''}
                onChange={(e) =>
                  setSrcs((l) =>
                    l.map((x, j) =>
                      j === i ? { ...x, page: e.target.value ? Number(e.target.value) : null } : x,
                    ),
                  )
                }
              />
              <TextField
                label="Nota"
                value={s.note}
                onChange={(e) =>
                  setSrcs((l) => l.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))
                }
              />
              <Button
                variant="quiet"
                aria-label="Remover fonte"
                onClick={() => setSrcs((l) => l.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            size="sm"
            className="self-start"
            onClick={() =>
              setSrcs((l) => [...l, { document_version_id: '', page: null, note: '' }])
            }
          >
            <Plus aria-hidden="true" className="size-4" /> Adicionar fonte
          </Button>
        </fieldset>
        <TextField name="change_note" label="O que mudou nesta versão" />
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button
            variant="quiet"
            onClick={() => (article ? onDone() : navigate({ to: '/conhecimento' }))}
          >
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={save.isPending || !body.trim()}>
            {save.isPending ? 'Salvando…' : 'Salvar nova versão'}
          </Button>
        </div>
      </form>
    </Page>
  );
}
