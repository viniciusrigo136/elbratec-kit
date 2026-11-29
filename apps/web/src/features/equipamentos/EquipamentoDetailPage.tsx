import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { Priority } from '@elbratec/shared';
import { Page, PageHeader, Loading, ErrorState, Panel, FormError } from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark } from '@/components/ui/PriorityMark';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextAreaField } from '@/components/ui/Field';
import { Busbar, type BusbarEvent } from '@/components/ui/Busbar';
import { CustomerPicker, type PickedCustomer } from '@/features/clientes/CustomerPicker';
import { db, useOrg } from '@/lib/org';
import { formatDateTime, formatListTime } from '@/lib/format';

export function EquipamentoDetailPage() {
  const { equipmentId } = useParams({ strict: false }) as { equipmentId: string };
  const { can } = useOrg();
  const [assigning, setAssigning] = useState(false);
  const q = useQuery({
    queryKey: ['equipment-detail', equipmentId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('equipment')
        .select(
          '*, product_models(commercial_name, family, code, manufacturers(name)), customers:customers!equipment_current_customer_id_fkey(id, legal_name), parent:parent_equipment_id(id, serial_number), children:equipment!parent_equipment_id(id, serial_number, component_role), equipment_assignments(id, valid_from, valid_to, reason, customers(legal_name)), equipment_firmware_history(id, firmware_version, observed_at, source), tickets(id, protocol_number, title, status, priority, created_at)',
        )
        .eq('id', equipmentId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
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
  const e = q.data;
  if (!e)
    return (
      <Page>
        <h1 className="text-2xl font-semibold">Equipamento não encontrado</h1>
      </Page>
    );

  const history: BusbarEvent[] = [
    ...e.equipment_assignments.map((a) => ({
      id: `a-${a.id}`,
      title: `Titular: ${a.customers?.legal_name ?? ''}`,
      detail: a.reason,
      at: a.valid_from,
      state: 'done' as const,
    })),
    ...e.equipment_firmware_history.map((f) => ({
      id: `f-${f.id}`,
      title: `Firmware ${f.firmware_version}`,
      detail: `Registrado via ${f.source}`,
      at: f.observed_at,
      state: 'done' as const,
    })),
    ...e.tickets.map((t) => ({
      id: `t-${t.id}`,
      title: `Protocolo ${t.protocol_number}`,
      detail: t.title,
      at: t.created_at,
      state: (t.priority === 'critica' ? 'critical' : 'done') as BusbarEvent['state'],
    })),
  ].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  if (history.length)
    history[history.length - 1] = {
      ...history[history.length - 1]!,
      state: history[history.length - 1]!.state === 'critical' ? 'critical' : 'current',
    };

  return (
    <Page>
      <Link
        to="/equipamentos"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Equipamentos
      </Link>
      <PageHeader
        meta={<Plate value={e.serial_number} label="Número de série" size="lg" />}
        title={e.product_models?.commercial_name ?? 'Equipamento'}
        description={e.product_models?.manufacturers?.name}
        actions={
          can('equipment.write') ? (
            <Button variant="primary" onClick={() => setAssigning(true)}>
              {e.customers ? 'Trocar titular' : 'Vincular titular'}
            </Button>
          ) : null
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Histórico do equipamento">
            {history.length === 0 ? (
              <p className="text-sm text-muted">Sem eventos ainda.</p>
            ) : (
              <Busbar events={history} label="Histórico do equipamento" />
            )}
          </Panel>
          <Panel title="Protocolos">
            {e.tickets.length === 0 ? (
              <p className="text-sm text-muted">Nenhum protocolo para este equipamento.</p>
            ) : (
              <ul className="flex flex-col">
                {e.tickets.map((t) => (
                  <li key={t.id} className="border-b border-line py-2 last:border-b-0">
                    <Link
                      to="/protocolos/$ticketId"
                      params={{ ticketId: t.id }}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1"
                    >
                      <Plate value={t.protocol_number} label="Protocolo" size="sm" />
                      <span className="min-w-0 flex-1 font-medium hover:underline">{t.title}</span>
                      <PriorityMark priority={t.priority as Priority} />
                      <StatusLabel status={t.status} />
                      <span className="tabular text-xs text-faint">
                        {formatListTime(t.created_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="flex flex-col gap-6">
          <Panel title="Dados">
            <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-sm">
              <dt className="text-muted">Titular</dt>
              <dd>
                {e.customers ? (
                  <Link
                    to="/clientes/$customerId"
                    params={{ customerId: e.customers.id }}
                    className="hover:underline"
                  >
                    {e.customers.legal_name}
                  </Link>
                ) : (
                  'Sem titular'
                )}
              </dd>
              <dt className="text-muted">Firmware</dt>
              <dd className="tabular">{e.firmware_version ?? 'Não informado'}</dd>
              <dt className="text-muted">ID OCPP</dt>
              <dd className="tabular">{e.ocpp_charge_point_id ?? 'Não informado'}</dd>
              <dt className="text-muted">Lote</dt>
              <dd>{e.lot ?? 'Não informado'}</dd>
              <dt className="text-muted">Instalação</dt>
              <dd className="tabular">
                {e.installed_at
                  ? new Date(`${e.installed_at}T12:00:00`).toLocaleDateString('pt-BR')
                  : 'Não informada'}
              </dd>
              <dt className="text-muted">Cadastro</dt>
              <dd className="tabular">{formatDateTime(e.created_at)}</dd>
            </dl>
          </Panel>
          {e.parent || e.children.length ? (
            <Panel title="Conjunto Split">
              {e.parent ? (
                <p className="text-sm">
                  Faz parte do gabinete{' '}
                  <Link to="/equipamentos/$equipmentId" params={{ equipmentId: e.parent.id }}>
                    <Plate value={e.parent.serial_number} label="Gabinete" size="sm" />
                  </Link>
                </p>
              ) : null}
              {e.children.length ? (
                <ul className="flex flex-col gap-2 text-sm">
                  {e.children.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <Link to="/equipamentos/$equipmentId" params={{ equipmentId: c.id }}>
                        <Plate value={c.serial_number} label="Componente" size="sm" />
                      </Link>
                      <span className="text-muted">{c.component_role}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          ) : null}
        </div>
      </div>
      <AssignDialog equipmentId={e.id} open={assigning} onOpenChange={setAssigning} />
    </Page>
  );
}

function AssignDialog({
  equipmentId,
  open,
  onOpenChange,
}: {
  equipmentId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [reason, setReason] = useState('');
  const assign = useMutation({
    mutationFn: async () => {
      const { error } = await db().rpc('equipment_assign', {
        p_equipment: equipmentId,
        p_customer: customer!.id,
        p_reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['equipment-detail', equipmentId] }),
        qc.invalidateQueries({ queryKey: ['equipment'] }),
      ]);
      setCustomer(null);
      setReason('');
      onOpenChange(false);
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Titular do equipamento"
      description="O titular anterior fica no histórico. A troca não altera protocolos já abertos."
    >
      <form
        onSubmit={(ev: FormEvent) => {
          ev.preventDefault();
          assign.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={assign.error} />
        <CustomerPicker value={customer} onChange={setCustomer} label="Novo titular" />
        <TextAreaField
          label="Motivo"
          required
          value={reason}
          onChange={(ev) => setReason(ev.target.value)}
          placeholder="Ex.: venda, transferência do imóvel"
        />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={!customer || !reason.trim() || assign.isPending}
          >
            Salvar titular
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
