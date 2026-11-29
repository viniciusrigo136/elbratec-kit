import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, BookOpenText, Bot, FileText, Search } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, Panel } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Markdown } from '@/components/ui/Markdown';
import { db, useOrg } from '@/lib/org';
import { cn } from '@/lib/cn';
import { FAMILY_LABEL, useModels } from '@/features/produtos/queries';

interface Ask {
  query: string;
  family: string;
  model: string;
  unapproved: boolean;
}

/**
 * Assistente técnico (spec §11.2). Recupera trechos aprovados com fonte e página, sob RLS.
 * A redação da resposta por IA depende do provedor (D-03): enquanto não houver, o estado aparece como
 * "não configurado" e o técnico trabalha com as fontes — nunca com texto inventado.
 */
export function AssistentePage() {
  const { orgId, can } = useOrg();
  const models = useModels();
  const [form, setForm] = useState<Ask>({ query: '', family: '', model: '', unapproved: false });
  const [ask, setAsk] = useState<Ask | null>(null);
  const curator = can('document.upload') || can('document.approve');

  const results = useQuery({
    queryKey: ['assistant', orgId, ask],
    enabled: Boolean(ask?.query),
    queryFn: async () => {
      const { data, error } = await db().rpc('search_knowledge', {
        p_org: orgId,
        p_query: ask!.query,
        p_family: ask!.family || undefined,
        p_model: ask!.model || undefined,
        p_include_unapproved: ask!.unapproved,
        p_limit: 8,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  const discrepancies = useQuery({
    queryKey: ['assistant-disc', orgId, ask?.model, ask?.family],
    enabled: Boolean(ask?.query && (ask.model || ask.family)),
    queryFn: async () => {
      const { data, error } = await db().rpc('model_open_discrepancies', {
        p_org: orgId,
        p_model: ask!.model || undefined,
        p_family: ask!.family || undefined,
      });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function openSource(versionId: string, page: number | null) {
    const { data: v } = await db()
      .from('document_versions')
      .select('storage_path')
      .eq('id', versionId)
      .maybeSingle();
    if (!v) return;
    const { data } = await db().storage.from('documents').createSignedUrl(v.storage_path, 300);
    if (data) window.open(`${data.signedUrl}${page ? `#page=${page}` : ''}`, '_blank', 'noopener');
  }

  return (
    <Page>
      <PageHeader
        title="Assistente técnico"
        description="Pergunte sobre instalação, proteções, rede, OCPP, códigos de erro e manutenção. Cada resposta mostra de onde veio."
      />
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (form.query.trim().length >= 2) setAsk({ ...form, query: form.query.trim() });
        }}
        className="flex flex-col gap-3"
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Pergunta ou código
          <span className="flex gap-2">
            <input
              value={form.query}
              onChange={(e) => setForm((f) => ({ ...f, query: e.target.value }))}
              placeholder="Ex.: E-07, DNS igual ao gateway, disjuntor recomendado"
              className="h-12 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-base font-normal placeholder:text-faint"
            />
            <Button variant="primary" size="lg" type="submit">
              <Search aria-hidden="true" className="size-4" /> Consultar
            </Button>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            Família
            <select
              value={form.family}
              onChange={(e) => setForm((f) => ({ ...f, family: e.target.value }))}
              className="h-9 rounded-control border border-line-strong bg-surface px-2"
            >
              <option value="">Todas</option>
              {Object.entries(FAMILY_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Modelo
            <select
              value={form.model}
              onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
              className="h-9 max-w-64 rounded-control border border-line-strong bg-surface px-2"
            >
              <option value="">Qualquer</option>
              {models.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.commercial_name}
                </option>
              ))}
            </select>
          </label>
          {curator ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-[var(--brand)]"
                checked={form.unapproved}
                onChange={(e) => setForm((f) => ({ ...f, unapproved: e.target.checked }))}
              />
              Incluir conteúdo ainda não aprovado (curadoria)
            </label>
          ) : null}
        </div>
      </form>

      {!ask ? (
        <p className="max-w-prose text-sm text-muted">
          As respostas usam apenas documentos aprovados e artigos publicados, filtrados pelo seu
          perfil. Recomendação do fabricante não substitui o dimensionamento do projeto, que depende
          da instalação e do responsável técnico.
        </p>
      ) : null}

      {ask ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            {discrepancies.data && discrepancies.data.length > 0 ? (
              <div
                role="alert"
                className="rounded-control border border-attention bg-attention-tint p-4 text-sm"
              >
                <p className="flex items-center gap-2 font-semibold">
                  <AlertTriangle aria-hidden="true" className="size-4 text-attention" /> Há
                  divergências abertas na documentação deste modelo
                </p>
                <ul className="mt-2 list-disc pl-5">
                  {discrepancies.data.map((d) => (
                    <li key={d.id}>
                      {d.document_title} v{d.doc_version}
                      {d.page ? `, p. ${d.page}` : ''}: {d.description}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  Não use valores afetados sem validação do responsável técnico.
                </p>
              </div>
            ) : null}
            {results.isLoading ? <Loading label="Consultando a base técnica…" /> : null}
            {results.error ? <ErrorState error={results.error} /> : null}
            {results.data?.length === 0 ? (
              <Panel>
                <p className="font-semibold">Não há informação validada sobre isso na base.</p>
                <p className="mt-1 text-sm text-muted">
                  Não complete a lacuna com suposição: encaminhe ao responsável técnico ou envie o
                  documento que trata do assunto.
                </p>
              </Panel>
            ) : null}
            <ol className="flex flex-col gap-3" aria-label="Fontes encontradas">
              {results.data?.map((r, i) => (
                <li key={`${r.source_id}-${i}`} className="rounded-panel border border-line p-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    {r.source_kind === 'documento' ? (
                      <FileText
                        aria-hidden="true"
                        className="size-4 shrink-0 self-center text-muted"
                      />
                    ) : (
                      <BookOpenText
                        aria-hidden="true"
                        className="size-4 shrink-0 self-center text-muted"
                      />
                    )}
                    {r.source_kind === 'documento' ? (
                      <Link
                        to="/documentos/$documentId"
                        params={{ documentId: r.parent_id }}
                        className="font-semibold hover:underline"
                      >
                        {r.title}
                      </Link>
                    ) : (
                      <Link
                        to="/conhecimento/$articleId"
                        params={{ articleId: r.parent_id }}
                        className="font-semibold hover:underline"
                      >
                        {r.title}
                      </Link>
                    )}
                    <span className="tabular text-xs text-muted">
                      {r.source_kind === 'documento'
                        ? `v${r.doc_version}, ${r.page_from === r.page_to ? `p. ${r.page_from}` : `p. ${r.page_from}–${r.page_to}`}`
                        : `artigo, versão ${r.doc_version}`}
                    </span>
                    {!r.approved ? (
                      <span className="rounded-[4px] border border-attention px-1.5 text-xs font-semibold text-attention">
                        Não aprovado
                      </span>
                    ) : null}
                    {r.open_discrepancies > 0 ? (
                      <span className="rounded-[4px] border border-attention px-1.5 text-xs text-attention">
                        {r.open_discrepancies} divergência(s)
                      </span>
                    ) : null}
                  </div>
                  {r.section_path?.length ? (
                    <p className="mt-1 text-xs text-muted">{r.section_path.join(' > ')}</p>
                  ) : null}
                  {/* Trecho em linha única: sem títulos nem blocos, só o texto com os termos destacados */}
                  <Markdown
                    source={r.excerpt
                      .replace(/^#{1,6}\s+/gm, '')
                      .replace(/```/g, '')
                      .replace(/\s*\n+\s*/g, ' ')}
                    className="mt-2 text-[15px] leading-relaxed"
                  />
                  {r.source_kind === 'documento' ? (
                    <Button
                      size="sm"
                      variant="quiet"
                      className="mt-2 px-0"
                      onClick={() => openSource(r.source_id, r.page_from)}
                    >
                      Abrir o PDF nesta página
                    </Button>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
          <Panel title="Resposta redigida por IA">
            <div className="flex items-start gap-3 text-sm">
              <Bot aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0 text-muted')} />
              <div>
                <p className="font-semibold">Não configurada</p>
                <p className="mt-1 text-muted">
                  O provedor de IA ainda não foi definido (pendência D-03). Até lá, o assistente
                  mostra apenas os trechos oficiais ao lado, com documento e página. Quando a IA for
                  ligada, a resposta será montada somente a partir dessas fontes, citando cada uma.
                </p>
              </div>
            </div>
          </Panel>
        </div>
      ) : null}
    </Page>
  );
}
