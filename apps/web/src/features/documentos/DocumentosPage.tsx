import { useDeferredValue, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { FileStack, Upload } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextField } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/EmptyState';
import { db, useOrg } from '@/lib/org';
import { cn } from '@/lib/cn';
import { FAMILY_LABEL, useModels, type Family } from '@/features/produtos/queries';
import { useDepartments } from '@/features/protocolos/queries';
import {
  APPROVAL_LABEL,
  AUDIENCE_LABEL,
  DOC_TYPE_LABEL,
  IN_PROGRESS,
  PROCESSING_LABEL,
  sha256Hex,
} from './labels';

export function DocumentosPage() {
  const { orgId, can } = useOrg();
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const deferred = useDeferredValue(query.trim());
  const list = useQuery({
    queryKey: ['documents', orgId, deferred],
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data?.some((d) =>
        d.document_versions.some((v) => IN_PROGRESS.has(v.processing_status)),
      )
        ? 3000
        : false,
    queryFn: async () => {
      let q = db()
        .from('documents')
        .select(
          'id, title, doc_type, family, audience, power_range, updated_at, document_versions(id, version, processing_status, approval_status, page_count)',
        )
        .eq('organization_id', orgId)
        .is('archived_at', null);
      if (deferred) q = q.ilike('title', `%${deferred.replace(/[%,()]/g, ' ')}%`);
      const { data, error } = await q.order('updated_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Documentos"
        description="Manuais, datasheets e procedimentos. Cada versão é lida página por página e só alimenta respostas depois de aprovada por uma pessoa."
        actions={
          can('document.upload') ? (
            <Button variant="primary" onClick={() => setUploading(true)}>
              <Upload aria-hidden="true" className="size-4" /> Enviar documento
            </Button>
          ) : null
        }
      />
      <label className="max-w-md">
        <span className="sr-only">Buscar por título</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Título do documento"
          className="h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm placeholder:text-faint"
        />
      </label>
      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : null}
      {list.data?.length === 0 ? (
        <EmptyState icon={FileStack} title="Nenhum documento enviado">
          <p>
            {can('document.upload')
              ? 'Envie os manuais e datasheets em PDF para formar a base técnica.'
              : 'A equipe técnica ainda não publicou documentos.'}
          </p>
        </EmptyState>
      ) : null}
      {list.data && list.data.length > 0 ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Documento</th>
                <th scope="col">Tipo</th>
                <th scope="col">Família</th>
                <th scope="col">Público</th>
                <th scope="col">Versão atual</th>
                <th scope="col">Processamento</th>
                <th scope="col">Revisão</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((d) => {
                const latest = d.document_versions.toSorted((a, b) => b.version - a.version)[0];
                return (
                  <tr key={d.id} className="hover:bg-sunken/60">
                    <td>
                      <Link
                        to="/documentos/$documentId"
                        params={{ documentId: d.id }}
                        className="font-medium hover:underline"
                      >
                        {d.title}
                      </Link>
                      {d.power_range ? (
                        <span className="block text-xs text-muted">{d.power_range}</span>
                      ) : null}
                    </td>
                    <td className="text-muted">
                      {DOC_TYPE_LABEL[d.doc_type as keyof typeof DOC_TYPE_LABEL]}
                    </td>
                    <td className="text-muted">
                      {d.family ? FAMILY_LABEL[d.family as Family] : 'Geral'}
                    </td>
                    <td className="text-muted">
                      {AUDIENCE_LABEL[d.audience as keyof typeof AUDIENCE_LABEL]}
                    </td>
                    <td className="tabular">
                      {latest ? `v${latest.version}` : '–'}
                      {latest?.page_count ? (
                        <span className="text-muted">, {latest.page_count} p.</span>
                      ) : null}
                    </td>
                    <td
                      className={cn(
                        latest?.processing_status === 'erro'
                          ? 'text-critical'
                          : IN_PROGRESS.has(latest?.processing_status ?? '')
                            ? 'text-attention'
                            : 'text-muted',
                      )}
                    >
                      {latest
                        ? PROCESSING_LABEL[
                            latest.processing_status as keyof typeof PROCESSING_LABEL
                          ]
                        : '–'}
                    </td>
                    <td
                      className={cn(
                        latest?.approval_status === 'aprovado' ? 'text-brand' : 'text-muted',
                      )}
                    >
                      {latest
                        ? APPROVAL_LABEL[latest.approval_status as keyof typeof APPROVAL_LABEL]
                        : '–'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <UploadDialog open={uploading} onOpenChange={setUploading} />
    </Page>
  );
}

/** Envio de documento novo ou de nova versão (quando documentId é informado). */
export function UploadDialog({
  open,
  onOpenChange,
  documentId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  documentId?: string;
}) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const departments = useDepartments();
  const models = useModels();
  const [file, setFile] = useState<File | null>(null);
  const [modelIds, setModelIds] = useState<string[]>([]);
  const [duplicate, setDuplicate] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: async (f: FormData) => {
      if (!file) throw new Error('ELB_INVALID_INPUT');
      if (file.type !== 'application/pdf') throw new Error('ELB_FILE_TYPE_NOT_ALLOWED');
      const sha = await sha256Hex(file);
      const { data, error } = await db().rpc('document_register', {
        p_org: orgId,
        p_file_name: file.name,
        p_mime_type: file.type,
        p_size_bytes: file.size,
        p_sha256: sha,
        p_document: documentId,
        p_title: documentId ? undefined : String(f.get('title')),
        p_doc_type: documentId ? undefined : String(f.get('doc_type')),
        p_audience: documentId ? undefined : String(f.get('audience')),
        p_family: (f.get('family') as string) || undefined,
        p_department: (f.get('department') as string) || undefined,
        p_power_range: (f.get('power_range') as string) || undefined,
        p_firmware_range: (f.get('firmware') as string) || undefined,
        p_model_ids: modelIds,
      });
      if (error) throw error;
      const row = data?.[0];
      if (!row) throw new Error('ELB_NOT_FOUND');
      if (row.duplicate_of) return { documentId: row.document_id, duplicate: true };
      const up = await db()
        .storage.from('documents')
        .upload(row.storage_path, file, { contentType: 'application/pdf', upsert: false });
      const conf = await db().rpc('document_version_confirm', {
        p_version: row.version_id,
        p_ok: !up.error,
      });
      if (up.error) throw up.error;
      if (conf.error) throw conf.error;
      return { documentId: row.document_id, duplicate: false };
    },
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ['documents'] });
      await qc.invalidateQueries({ queryKey: ['document', r.documentId] });
      if (r.duplicate) {
        setDuplicate(r.documentId);
        return;
      }
      onOpenChange(false);
      setFile(null);
      if (!documentId)
        navigate({ to: '/documentos/$documentId', params: { documentId: r.documentId } });
    },
  });

  const toggle = (id: string) =>
    setModelIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) {
          setDuplicate(null);
          upload.reset();
        }
      }}
      title={documentId ? 'Enviar nova versão' : 'Enviar documento'}
      width="lg"
      description="Somente PDF, até 100 MB. O arquivo original é preservado; o texto é extraído página por página. Nada é publicado sem aprovação."
    >
      {duplicate ? (
        <div className="flex flex-col gap-4">
          <p role="status">Este arquivo já foi enviado antes. Nenhuma cópia nova foi criada.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => onOpenChange(false)}>Fechar</Button>
            <Button
              variant="primary"
              onClick={() => {
                onOpenChange(false);
                navigate({ to: '/documentos/$documentId', params: { documentId: duplicate } });
              }}
            >
              Abrir o documento existente
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            upload.mutate(new FormData(e.currentTarget));
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <FormError error={upload.error} />
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
            Arquivo PDF <span className="text-muted">(obrigatório)</span>
            <input
              type="file"
              accept="application/pdf"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="rounded-control border border-dashed border-line-strong bg-sunken p-3 text-sm font-normal file:mr-3 file:rounded-control file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-surface"
            />
          </label>
          {!documentId ? (
            <>
              <TextField
                name="title"
                label="Título"
                required
                minLength={3}
                wrapperClassName="sm:col-span-2"
                placeholder="Ex.: Manual de instalação DC 60/80 kW"
              />
              <SelectField name="doc_type" label="Tipo" required defaultValue="manual_usuario">
                {Object.entries(DOC_TYPE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </SelectField>
              <SelectField
                name="audience"
                label="Quem pode consultar"
                defaultValue="tecnico"
                hint="Clientes só leem documentos de público Clientes ou Público."
              >
                {Object.entries(AUDIENCE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </SelectField>
              <SelectField name="family" label="Família" defaultValue="">
                <option value="">Geral</option>
                {Object.entries(FAMILY_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </SelectField>
              <SelectField name="department" label="Setor" defaultValue="">
                <option value="">Nenhum</option>
                {departments.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                name="power_range"
                label="Potências citadas"
                placeholder="Ex.: 20/30/40 kW"
                hint="Como aparece no documento. Divergências com a capa são sinalizadas."
              />
              <TextField name="firmware" label="Firmware aplicável" placeholder="Opcional" />
              {models.data?.length ? (
                <fieldset className="sm:col-span-2">
                  <legend className="mb-2 text-sm font-medium">Modelos cobertos</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {models.data.map((m) => (
                      <label key={m.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          aria-label={m.commercial_name}
                          className="size-4 accent-[var(--brand)]"
                          checked={modelIds.includes(m.id)}
                          onChange={() => toggle(m.id)}
                        />
                        {m.commercial_name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </>
          ) : (
            <TextField
              name="firmware"
              label="Firmware aplicável a esta versão"
              wrapperClassName="sm:col-span-2"
            />
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="quiet" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" disabled={!file || upload.isPending}>
              {upload.isPending ? 'Enviando…' : 'Enviar'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
