import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, Download, RefreshCw, Upload } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, Panel, FormError } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { FAMILY_LABEL, type Family } from '@/features/produtos/queries';
import {
  APPROVAL_LABEL,
  AUDIENCE_LABEL,
  DOC_TYPE_LABEL,
  EMBEDDING_LABEL,
  IN_PROGRESS,
  PROCESSING_LABEL,
} from './labels';
import { UploadDialog } from './DocumentosPage';
import { ReasonDialog } from '@/components/ui/ReasonDialog';

export function DocumentoDetailPage() {
  const { documentId } = useParams({ strict: false }) as { documentId: string };
  const { can } = useOrg();
  const qc = useQueryClient();
  const [newVersion, setNewVersion] = useState(false);
  const [review, setReview] = useState<{ id: string; version: number } | null>(null);
  const [addingDisc, setAddingDisc] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [resolving, setResolving] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['document', documentId],
    refetchInterval: (query) =>
      query.state.data?.document_versions.some((v) => IN_PROGRESS.has(v.processing_status))
        ? 3000
        : false,
    queryFn: async () => {
      const { data, error } = await db()
        .from('documents')
        .select(
          '*, departments(name), document_models(product_models(id, commercial_name)), document_versions(id, version, file_name, size_bytes, page_count, pages_without_text, processing_status, processing_error, embedding_status, approval_status, approval_note, approved_at, created_at, storage_path, firmware_range, approver:profiles!document_versions_approved_by_fkey(full_name), document_discrepancies(id, field, found_value, expected_value, page, description, origin, status, resolution, created_at), document_chunks(count))',
        )
        .eq('id', documentId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['document', documentId] }),
      qc.invalidateQueries({ queryKey: ['documents'] }),
    ]);

  async function reprocess(id: string) {
    setActionError(null);
    const { error } = await db().rpc('document_version_reprocess', { p_version: id });
    if (error) setActionError(error);
    await invalidate();
  }
  async function download(path: string, name: string) {
    const { data, error } = await db()
      .storage.from('documents')
      .createSignedUrl(path, 300, { download: name });
    if (error || !data) return setActionError(error);
    window.location.assign(data.signedUrl);
  }
  async function resolve(id: string, resolution: string) {
    const { error } = await db().rpc('document_discrepancy_resolve', {
      p_id: id,
      p_resolution: resolution,
    });
    if (error) throw error;
    await invalidate();
  }

  if (q.isLoading)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (q.error)
    return (
      <Page>
        <ErrorState error={q.error} />
      </Page>
    );
  const d = q.data;
  if (!d)
    return (
      <Page>
        <h1 className="text-2xl font-semibold">Documento não encontrado</h1>
        <p className="text-muted">Ele não existe ou ainda não foi aprovado para o seu perfil.</p>
      </Page>
    );
  const versions = d.document_versions.toSorted((a, b) => b.version - a.version);

  return (
    <Page>
      <Link
        to="/documentos"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Documentos
      </Link>
      <PageHeader
        title={d.title}
        description={[
          DOC_TYPE_LABEL[d.doc_type as keyof typeof DOC_TYPE_LABEL],
          d.family ? FAMILY_LABEL[d.family as Family] : null,
          d.power_range,
          `público: ${AUDIENCE_LABEL[d.audience as keyof typeof AUDIENCE_LABEL].toLowerCase()}`,
        ]
          .filter(Boolean)
          .join(', ')}
        actions={
          can('document.upload') ? (
            <Button onClick={() => setNewVersion(true)}>
              <Upload aria-hidden="true" className="size-4" /> Nova versão
            </Button>
          ) : null
        }
      />
      {d.document_models.length ? (
        <p className="text-sm text-muted">
          Modelos cobertos:{' '}
          {d.document_models.map((m) => m.product_models?.commercial_name).join(', ')}
        </p>
      ) : null}
      <FormError error={actionError} />

      {versions.map((v) => {
        const open = v.document_discrepancies.filter((x) => x.status !== 'resolvida');
        return (
          <Panel
            key={v.id}
            title={`Versão ${v.version}`}
            actions={
              <span
                className={cn(
                  'text-sm font-medium',
                  v.approval_status === 'aprovado' ? 'text-brand' : 'text-muted',
                )}
              >
                {APPROVAL_LABEL[v.approval_status as keyof typeof APPROVAL_LABEL]}
              </span>
            }
          >
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <dl className="grid grid-cols-[150px_1fr] gap-y-1.5 text-sm">
                <dt className="text-muted">Arquivo</dt>
                <dd className="break-all">{v.file_name}</dd>
                <dt className="text-muted">Enviado em</dt>
                <dd className="tabular">{formatDateTime(v.created_at)}</dd>
                <dt className="text-muted">Processamento</dt>
                <dd
                  className={cn(
                    v.processing_status === 'erro'
                      ? 'text-critical'
                      : IN_PROGRESS.has(v.processing_status)
                        ? 'text-attention'
                        : '',
                  )}
                >
                  {PROCESSING_LABEL[v.processing_status as keyof typeof PROCESSING_LABEL]}
                  {IN_PROGRESS.has(v.processing_status) ? '…' : ''}
                  {v.processing_error ? (
                    <span className="block text-xs">{v.processing_error}</span>
                  ) : null}
                </dd>
                <dt className="text-muted">Páginas</dt>
                <dd className="tabular">
                  {v.page_count ?? '–'}
                  {v.pages_without_text ? (
                    <span className="block text-xs text-attention">
                      {v.pages_without_text} sem texto (imagem): leitura por OCR pendente
                    </span>
                  ) : null}
                </dd>
                <dt className="text-muted">Trechos indexados</dt>
                <dd className="tabular">{v.document_chunks?.[0]?.count ?? 0}</dd>
                <dt className="text-muted">Busca semântica</dt>
                <dd className="text-muted">
                  {EMBEDDING_LABEL[v.embedding_status as keyof typeof EMBEDDING_LABEL]}
                </dd>
                {v.firmware_range ? (
                  <>
                    <dt className="text-muted">Firmware</dt>
                    <dd>{v.firmware_range}</dd>
                  </>
                ) : null}
                {v.approval_status === 'aprovado' ? (
                  <>
                    <dt className="text-muted">Aprovado por</dt>
                    <dd>
                      {v.approver?.full_name} em {formatDateTime(v.approved_at!)}
                    </dd>
                  </>
                ) : null}
                {v.approval_note ? (
                  <>
                    <dt className="text-muted">Observação</dt>
                    <dd>{v.approval_note}</dd>
                  </>
                ) : null}
              </dl>
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold">Divergências</h3>
                {v.document_discrepancies.length === 0 ? (
                  <p className="text-sm text-muted">Nenhuma registrada.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {v.document_discrepancies.map((x) => (
                      <li
                        key={x.id}
                        className={cn(
                          'rounded-control border p-3 text-sm',
                          x.status === 'resolvida'
                            ? 'border-line'
                            : 'border-attention bg-attention-tint',
                        )}
                      >
                        <p className="flex items-start gap-2">
                          {x.status !== 'resolvida' ? (
                            <AlertTriangle
                              aria-hidden="true"
                              className="mt-0.5 size-4 shrink-0 text-attention"
                            />
                          ) : null}
                          <span>
                            {x.description}
                            {x.page ? <span className="text-muted"> (p. {x.page})</span> : null}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          {x.origin === 'automatica'
                            ? 'Detectada automaticamente'
                            : 'Registrada pela equipe'}
                          {x.status === 'resolvida' ? `. Resolvida: ${x.resolution}` : ''}
                        </p>
                        {x.status !== 'resolvida' && can('document.approve') ? (
                          <Button size="sm" className="mt-2" onClick={() => setResolving(x.id)}>
                            Marcar como resolvida
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
                {open.length ? (
                  <p className="text-xs text-muted">
                    Com divergência aberta, a versão não pode ser aprovada e o assistente avisa
                    antes de citar dados.
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              <Button size="sm" onClick={() => download(v.storage_path, v.file_name)}>
                <Download aria-hidden="true" className="size-4" /> Baixar original
              </Button>
              {can('document.upload') && !IN_PROGRESS.has(v.processing_status) ? (
                <Button size="sm" onClick={() => reprocess(v.id)}>
                  <RefreshCw aria-hidden="true" className="size-4" /> Reprocessar
                </Button>
              ) : null}
              <Button size="sm" onClick={() => setAddingDisc(v.id)}>
                <AlertTriangle aria-hidden="true" className="size-4" /> Registrar divergência
              </Button>
              {can('document.approve') ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={v.processing_status !== 'indexado'}
                  onClick={() => setReview({ id: v.id, version: v.version })}
                >
                  Revisar versão
                </Button>
              ) : null}
            </div>
          </Panel>
        );
      })}

      <UploadDialog open={newVersion} onOpenChange={setNewVersion} documentId={d.id} />
      {review ? (
        <ReviewDialog
          versionId={review.id}
          version={review.version}
          onClose={() => setReview(null)}
          onDone={invalidate}
        />
      ) : null}
      {resolving ? (
        <ReasonDialog
          title="Resolver divergência"
          label="Como foi resolvida"
          confirmLabel="Marcar como resolvida"
          description="Ex.: fabricante confirmou por escrito quais modelos o documento cobre."
          onConfirm={(r) => resolve(resolving, r)}
          onClose={() => setResolving(null)}
        />
      ) : null}
      {addingDisc ? (
        <DiscrepancyDialog
          versionId={addingDisc}
          onClose={() => setAddingDisc(null)}
          onDone={invalidate}
        />
      ) : null}
    </Page>
  );
}

function ReviewDialog({
  versionId,
  version,
  onClose,
  onDone,
}: {
  versionId: string;
  version: number;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [decision, setDecision] = useState('aprovado');
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db().rpc('document_version_review', {
        p_version: versionId,
        p_decision: decision,
        p_note: note || undefined,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await onDone();
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={`Revisar versão ${version}`}
      description="Aprovar libera os trechos para consulta conforme o público do documento. Confira páginas, modelos e divergências antes."
    >
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          save.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={save.error} />
        <SelectField label="Decisão" value={decision} onChange={(e) => setDecision(e.target.value)}>
          <option value="aprovado">Aprovar para consulta</option>
          <option value="reprovado">Reprovar</option>
          <option value="obsoleto">Marcar como obsoleta</option>
        </SelectField>
        <TextAreaField
          label="Observação"
          required={decision !== 'aprovado'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          hint={
            decision !== 'aprovado' ? 'Obrigatória para reprovar ou tornar obsoleta.' : 'Opcional.'
          }
        />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={save.isPending || (decision !== 'aprovado' && !note.trim())}
          >
            Registrar decisão
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DiscrepancyDialog({
  versionId,
  onClose,
  onDone,
}: {
  versionId: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const { error } = await db().rpc('document_discrepancy_create', {
        p_version: versionId,
        p_field: String(f.get('field')),
        p_description: String(f.get('description')),
        p_found: (f.get('found') as string) || undefined,
        p_expected: (f.get('expected') as string) || undefined,
        p_page: f.get('page') ? Number(f.get('page')) : undefined,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await onDone();
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Registrar divergência"
      description="Não concilie: registre o que está diferente. Uma versão aprovada volta para revisão."
    >
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <FormError error={save.error} />
        </div>
        <TextField
          name="field"
          label="Dado divergente"
          required
          placeholder="Ex.: bitola do cabo"
          wrapperClassName="sm:col-span-2"
        />
        <TextField name="found" label="Valor no documento" />
        <TextField name="expected" label="Valor esperado/outra fonte" />
        <TextField name="page" type="number" min={1} label="Página" />
        <TextAreaField
          name="description"
          label="Descrição"
          required
          wrapperClassName="sm:col-span-2"
        />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={save.isPending}>
            Registrar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
