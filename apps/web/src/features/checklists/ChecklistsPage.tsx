import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ClipboardList } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/EmptyState';
import { useOrg } from '@/lib/org';
import { cn } from '@/lib/cn';
import { useChecklistMutations, useChecklistTemplates } from './queries';

const STATUS = {
  aprovado: { label: 'Aprovada', className: 'border-brand text-brand' },
  rascunho: { label: 'Rascunho', className: 'border-attention text-attention' },
  obsoleto: { label: 'Obsoleta', className: 'border-line text-muted' },
} as const;

/** Checklists versionados: o que está aprovado roda; rascunho espera revisão técnica. */
export function ChecklistsPage() {
  const { can } = useOrg();
  const templates = useChecklistTemplates();
  const [creating, setCreating] = useState(false);

  return (
    <Page>
      <PageHeader
        title="Checklists"
        description="Roteiros de diagnóstico versionados. Só versões aprovadas por um responsável técnico são usadas no atendimento; execuções antigas continuam na versão em que começaram."
        actions={
          can('checklist.edit') ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              Novo checklist
            </Button>
          ) : null
        }
      />
      {templates.isLoading ? <Loading /> : null}
      {templates.error ? (
        <ErrorState error={templates.error} onRetry={() => templates.refetch()} />
      ) : null}
      {templates.data?.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Nenhum checklist cadastrado">
          <p>Crie o primeiro roteiro ou carregue os modelos iniciais da especificação.</p>
        </EmptyState>
      ) : null}
      {templates.data?.length ? (
        <div className="mt-6 overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Código</th>
                <th>Nome</th>
                <th>Família</th>
                <th>Em uso</th>
                <th>Última versão</th>
              </tr>
            </thead>
            <tbody>
              {templates.data.map((t) => {
                const versions = [...(t.checklist_versions ?? [])].sort(
                  (a, b) => b.version - a.version,
                );
                const approved = versions.find((v) => v.status === 'aprovado');
                const last = versions[0];
                return (
                  <tr key={t.id}>
                    <td>
                      <Link
                        to="/checklists/$templateId"
                        params={{ templateId: t.id }}
                        className="tabular font-semibold text-brand underline-offset-4 hover:underline"
                      >
                        {t.code}
                      </Link>
                    </td>
                    <td>{t.name}</td>
                    <td className="text-muted">{t.family.join(', ').toUpperCase() || '—'}</td>
                    <td>
                      {approved ? (
                        `Versão ${approved.version}`
                      ) : (
                        <span className="text-attention">Nenhuma aprovada</span>
                      )}
                    </td>
                    <td>
                      {last ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="tabular">v{last.version}</span>
                          <span
                            className={cn(
                              'rounded-[4px] border px-1.5 text-xs',
                              STATUS[last.status as keyof typeof STATUS]?.className,
                            )}
                          >
                            {STATUS[last.status as keyof typeof STATUS]?.label ?? last.status}
                          </span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {creating ? <CreateDialog onClose={() => setCreating(false)} /> : null}
    </Page>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const { create } = useChecklistMutations();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Novo checklist"
      description="Depois de criar, escreva a primeira versão; ela fica em rascunho até a aprovação técnica."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const list = (k: string) =>
            String(f.get(k) ?? '')
              .split(',')
              .map((x) => x.trim().toLowerCase())
              .filter(Boolean);
          setError(null);
          try {
            const id = await create.mutateAsync({
              code: String(f.get('code')),
              name: String(f.get('name')),
              family: list('family'),
              symptoms: list('symptoms'),
            });
            onClose();
            void navigate({ to: '/checklists/$templateId', params: { templateId: id } });
          } catch (err) {
            setError(err);
          }
        }}
      >
        <TextField
          name="code"
          label="Código"
          required
          pattern="[A-Za-z0-9][A-Za-z0-9-]{2,40}"
          hint="Ex.: ECO-AC-NAO-CONECTA (letras, números e hífen)"
        />
        <TextField name="name" label="Nome" required minLength={3} maxLength={120} />
        <TextField name="family" label="Famílias" hint="Separadas por vírgula: ac, dc, split" />
        <TextField
          name="symptoms"
          label="Sintomas"
          hint="Separados por vírgula: offline, nao_inicia"
        />
        <FormError error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={create.isPending}>
            Criar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
