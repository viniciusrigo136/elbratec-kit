import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Plus } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextField } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/EmptyState';
import { db, useOrg } from '@/lib/org';
import { useDepartments } from '@/features/protocolos/queries';
import { FAMILY_LABEL, useModels, type Family } from './queries';

const STATUS = {
  ativo: 'Ativo',
  descontinuado: 'Descontinuado',
  em_validacao: 'Em validação',
} as const;

export function ProdutosPage() {
  const { can } = useOrg();
  const models = useModels();
  const [creating, setCreating] = useState(false);
  return (
    <Page>
      <PageHeader
        title="Produtos e modelos"
        description="Catálogo técnico. Potência e especificações só aparecem depois de confirmadas em documento aprovado."
        actions={
          can('catalog.write') ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" className="size-4" /> Novo modelo
            </Button>
          ) : null
        }
      />
      {models.isLoading ? <Loading /> : null}
      {models.error ? <ErrorState error={models.error} onRetry={() => models.refetch()} /> : null}
      {models.data?.length === 0 ? (
        <EmptyState icon={Boxes} title="Nenhum modelo cadastrado">
          <p>Cadastre os modelos para vincular equipamentos.</p>
        </EmptyState>
      ) : null}
      {models.data && models.data.length > 0 ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Modelo</th>
                <th scope="col">Família</th>
                <th scope="col">Fabricante</th>
                <th scope="col">Setor</th>
                <th scope="col">Potência</th>
                <th scope="col">Conectores</th>
                <th scope="col">Situação</th>
                <th scope="col" className="text-right">
                  Equipamentos
                </th>
              </tr>
            </thead>
            <tbody>
              {models.data.map((m) => (
                <tr key={m.id}>
                  <td>
                    <span className="font-medium">{m.commercial_name}</span>
                    <span className="tabular block text-xs text-muted">{m.code}</span>
                  </td>
                  <td>{FAMILY_LABEL[m.family as Family]}</td>
                  <td className="text-muted">{m.manufacturers?.name ?? 'Não informado'}</td>
                  <td className="text-muted">{m.departments?.name}</td>
                  <td className="tabular">
                    {m.power_kw ? (
                      `${m.power_kw} kW`
                    ) : (
                      <span className="text-muted">Não validada</span>
                    )}
                  </td>
                  <td className="text-muted">{m.connector_types.join(', ')}</td>
                  <td className={m.status === 'em_validacao' ? 'text-attention' : 'text-muted'}>
                    {STATUS[m.status as keyof typeof STATUS]}
                  </td>
                  <td className="tabular text-right">{m.equipment?.[0]?.count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <NewModelDialog open={creating} onOpenChange={setCreating} />
    </Page>
  );
}

function NewModelDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const departments = useDepartments();
  const manufacturers = useQuery({
    queryKey: ['manufacturers', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('manufacturers')
        .select('id, name')
        .eq('organization_id', orgId)
        .order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
  const create = useMutation({
    mutationFn: async (f: FormData) => {
      let manufacturer = (f.get('manufacturer') as string) || null;
      const newName = String(f.get('new_manufacturer') ?? '').trim();
      if (newName) {
        const { data, error } = await db()
          .from('manufacturers')
          .insert({ organization_id: orgId, name: newName })
          .select('id')
          .single();
        if (error) throw error;
        manufacturer = data.id;
      }
      const { error } = await db()
        .from('product_models')
        .insert({
          organization_id: orgId,
          manufacturer_id: manufacturer,
          department_id: (f.get('department') as string) || null,
          family: String(f.get('family')),
          code: String(f.get('code')).trim().toUpperCase(),
          commercial_name: String(f.get('name')).trim(),
          connector_types: String(f.get('connectors') ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          status: 'em_validacao',
        });
      if (error) throw error;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['models'] });
      await qc.invalidateQueries({ queryKey: ['manufacturers'] });
      onOpenChange(false);
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Novo modelo"
      width="lg"
      description="O modelo entra como 'em validação'. Potência e ficha técnica são registradas depois, com documento e página de origem."
    >
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          create.mutate(new FormData(e.currentTarget));
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <FormError error={create.error} />
        </div>
        <TextField name="name" label="Nome comercial" required wrapperClassName="sm:col-span-2" />
        <TextField name="code" label="Código do modelo" required className="uppercase" />
        <SelectField name="family" label="Família" required defaultValue="ac">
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
          name="connectors"
          label="Conectores"
          placeholder="Ex.: Tipo 2, CCS2"
          hint="Separe por vírgula."
        />
        <SelectField name="manufacturer" label="Fabricante" defaultValue="">
          <option value="">Não informado</option>
          {manufacturers.data?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </SelectField>
        <TextField name="new_manufacturer" label="Ou cadastre um fabricante novo" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={create.isPending}>
            Cadastrar modelo
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
