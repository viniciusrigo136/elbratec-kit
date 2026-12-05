import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Panel, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { db, useOrg } from '@/lib/org';
import { useIntegrationStatus } from '@/features/integracoes/queries';

const CATEGORY: Record<string, string> = {
  imagem: 'Imagens',
  pdf: 'PDF',
  video: 'Vídeos',
  audio: 'Áudios',
  texto: 'Texto e CSV',
};

/** Formatos e tamanhos aceitos (portal, equipe e WhatsApp) + estado real do antivírus. */
export function UploadPolicyPanel() {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const av = useIntegrationStatus('antivirus');
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['upload-policies', orgId],
    queryFn: async () => {
      const { data, error: e } = await db()
        .from('upload_policies')
        .select('*')
        .eq('organization_id', orgId)
        .order('category');
      if (e) throw e;
      return data ?? [];
    },
  });
  const details = (av.data?.details ?? {}) as { versao?: string };

  return (
    <Panel title="Arquivos recebidos e antivírus">
      <p className="mb-3 text-sm">
        Antivírus:{' '}
        {av.data?.status === 'ativa' ? (
          <strong className="text-brand">ativo ({details.versao ?? 'ClamAV'})</strong>
        ) : av.data?.status === 'erro' ? (
          <strong className="text-critical">
            configurado, sem resposta — arquivos ficam retidos
          </strong>
        ) : (
          <strong className="text-attention">
            não configurado — arquivos ficam retidos em quarentena
          </strong>
        )}
      </p>
      <p className="mb-3 text-xs text-muted">
        Todo arquivo entra em quarentena privada. O servidor confere o formato real (não a
        extensão), o tamanho, conteúdo ativo em PDF e o antivírus. Só arquivos limpos podem ser
        abertos, baixados ou analisados pela IA.
      </p>
      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorState error={list.error} /> : null}
      {list.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Formatos</th>
                <th>Tamanho máximo (MB)</th>
                <th>Aceitar</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.category}>
                  <td className="font-medium">{CATEGORY[p.category] ?? p.category}</td>
                  <td className="text-xs text-muted">{p.mime_types.join(', ')}</td>
                  <td colSpan={3}>
                    <form
                      className="flex flex-wrap items-center gap-3"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        setError(null);
                        const { error: err } = await db().rpc('upload_policy_update', {
                          p_org: orgId,
                          p_category: p.category,
                          p_max_mb: Number(f.get('mb')),
                          p_enabled: f.get('enabled') === 'on',
                        });
                        if (err) return setError(err);
                        setSaved(p.category);
                        void qc.invalidateQueries({ queryKey: ['upload-policies', orgId] });
                      }}
                    >
                      <input
                        name="mb"
                        type="number"
                        min={1}
                        max={100}
                        aria-label={`Tamanho máximo de ${CATEGORY[p.category]} em MB`}
                        defaultValue={Math.round(p.max_bytes / 1048576)}
                        className="h-9 w-20 rounded-control border border-line-strong bg-surface px-2"
                      />
                      <label className="inline-flex items-center gap-1.5 text-sm">
                        <input type="checkbox" name="enabled" defaultChecked={p.enabled} /> Aceitar
                      </label>
                      <Button size="sm" variant="secondary" type="submit">
                        {saved === p.category ? 'Salvo' : 'Salvar'}
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <FormError error={error} />
    </Panel>
  );
}
