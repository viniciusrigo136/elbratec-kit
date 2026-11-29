import { useDeferredValue, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Plus, PlugZap } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextField } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/EmptyState';
import { db, useOrg } from '@/lib/org';
import { FAMILY_LABEL, useModels, type Family } from '@/features/produtos/queries';

const STATUS = {
  ativo: 'Ativo',
  em_reparo: 'Em reparo',
  substituido: 'Substituído',
  desativado: 'Desativado',
} as const;

export function EquipamentosPage() {
  const { orgId, can } = useOrg();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const deferred = useDeferredValue(query.trim());
  const list = useQuery({
    queryKey: ['equipment', orgId, deferred],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = db()
        .from('equipment')
        .select(
          'id, serial_number, status, firmware_version, ocpp_charge_point_id, component_role, product_models(commercial_name, family), customers:customers!equipment_current_customer_id_fkey(legal_name)',
        )
        .eq('organization_id', orgId);
      if (deferred) {
        const safe = deferred.replace(/[,()%]/g, ' ');
        q = q.or(`serial_number.ilike.%${safe}%,ocpp_charge_point_id.ilike.%${safe}%`);
      }
      const { data, error } = await q.order('serial_number').limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Equipamentos"
        description="Cada número de série com titular, instalação, firmware e histórico de atendimentos."
        actions={
          can('equipment.write') ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" className="size-4" /> Novo equipamento
            </Button>
          ) : null
        }
      />
      <label className="max-w-md">
        <span className="sr-only">Buscar equipamento</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Número de série ou ID OCPP"
          className="h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm placeholder:text-faint"
        />
      </label>
      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : null}
      {list.data?.length === 0 ? (
        <EmptyState icon={PlugZap} title="Nenhum equipamento encontrado">
          <p>{query ? 'Tente outro número de série.' : 'Cadastre o primeiro equipamento.'}</p>
        </EmptyState>
      ) : null}
      {list.data && list.data.length > 0 ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Série</th>
                <th scope="col">Modelo</th>
                <th scope="col">Titular</th>
                <th scope="col">Firmware</th>
                <th scope="col">ID OCPP</th>
                <th scope="col">Situação</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id} className="hover:bg-sunken/60">
                  <td>
                    <Link
                      to="/equipamentos/$equipmentId"
                      params={{ equipmentId: e.id }}
                      className="inline-block rounded-plate"
                    >
                      <Plate value={e.serial_number} label="Número de série" size="sm" />
                    </Link>
                  </td>
                  <td>
                    {e.product_models?.commercial_name}
                    {e.component_role ? (
                      <span className="block text-xs text-muted">{e.component_role}</span>
                    ) : null}
                  </td>
                  <td className="text-muted">{e.customers?.legal_name ?? 'Sem titular'}</td>
                  <td className="tabular text-muted">{e.firmware_version ?? 'Não informado'}</td>
                  <td className="tabular text-muted">{e.ocpp_charge_point_id ?? ''}</td>
                  <td className="text-muted">{STATUS[e.status as keyof typeof STATUS]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <NewEquipmentDialog open={creating} onOpenChange={setCreating} />
    </Page>
  );
}

function NewEquipmentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { orgId, userId } = useOrg();
  const models = useModels();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: async (f: FormData) => {
      const { data, error } = await db()
        .from('equipment')
        .insert({
          organization_id: orgId,
          model_id: String(f.get('model')),
          serial_number: String(f.get('serial')).trim().toUpperCase(),
          firmware_version: (f.get('firmware') as string) || null,
          ocpp_charge_point_id: (f.get('ocpp') as string) || null,
          lot: (f.get('lot') as string) || null,
          installed_at: (f.get('installed') as string) || null,
          created_by: userId,
        })
        .select('id')
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      await qc.invalidateQueries({ queryKey: ['equipment'] });
      onOpenChange(false);
      navigate({ to: '/equipamentos/$equipmentId', params: { equipmentId: id } });
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Novo equipamento"
      width="lg"
      description="Depois de cadastrar, vincule o titular na tela do equipamento."
    >
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          create.mutate(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={create.error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            name="model"
            label="Modelo"
            required
            defaultValue=""
            wrapperClassName="sm:col-span-2"
          >
            <option value="" disabled>
              Escolha
            </option>
            {models.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {FAMILY_LABEL[m.family as Family]}: {m.commercial_name}
              </option>
            ))}
          </SelectField>
          <TextField
            name="serial"
            label="Número de série"
            required
            minLength={3}
            hint="Como está na etiqueta."
            className="uppercase"
          />
          <TextField name="lot" label="Lote" />
          <TextField name="firmware" label="Firmware" hint="Deixe em branco se não confirmado." />
          <TextField name="ocpp" label="ID OCPP (Charge Point ID)" />
          <TextField name="installed" type="date" label="Data de instalação" />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={create.isPending}>
            Cadastrar equipamento
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
