import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, Plus } from 'lucide-react';
import { formatBrPhone, normalizeBrPhone, type Priority } from '@elbratec/shared';
import {
  Page,
  PageHeader,
  Loading,
  ErrorState,
  Panel,
  FormError,
  tableClass,
} from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark } from '@/components/ui/PriorityMark';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';
import { formatListTime } from '@/lib/format';

const RELATION = {
  consumidor: 'Consumidor (CDC)',
  nao_consumidor: 'Não consumidor',
  a_definir: 'A definir pelo jurídico',
} as const;

export function ClienteDetailPage() {
  const { customerId } = useParams({ strict: false }) as { customerId: string };
  const { can } = useOrg();
  const [addingContact, setAddingContact] = useState(false);
  const q = useQuery({
    queryKey: ['customer', customerId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('customers')
        .select(
          '*, customer_contacts(id, name, phone_e164, email, role, is_primary), equipment:equipment!equipment_current_customer_id_fkey(id, serial_number, status, product_models(commercial_name)), tickets(id, protocol_number, title, status, priority, updated_at)',
        )
        .eq('id', customerId)
        .order('updated_at', { referencedTable: 'tickets', ascending: false })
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
  const c = q.data;
  if (!c)
    return (
      <Page>
        <h1 className="text-2xl font-semibold">Cliente não encontrado</h1>
      </Page>
    );

  return (
    <Page>
      <Link
        to="/clientes"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Clientes
      </Link>
      <PageHeader
        title={c.legal_name}
        description={[c.trade_name, [c.city, c.state].filter(Boolean).join('/')]
          .filter(Boolean)
          .join(', ')}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Protocolos">
            {c.tickets.length === 0 ? (
              <p className="text-sm text-muted">Nenhum protocolo deste cliente.</p>
            ) : (
              <ul className="flex flex-col">
                {c.tickets.map((t) => (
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
                        {formatListTime(t.updated_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Equipamentos">
            {c.equipment.length === 0 ? (
              <p className="text-sm text-muted">
                Nenhum equipamento vinculado. Vincule pela tela do equipamento.
              </p>
            ) : (
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col">Série</th>
                    <th scope="col">Modelo</th>
                    <th scope="col">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {c.equipment.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <Link to="/equipamentos/$equipmentId" params={{ equipmentId: e.id }}>
                          <Plate value={e.serial_number} label="Número de série" size="sm" />
                        </Link>
                      </td>
                      <td>{e.product_models?.commercial_name}</td>
                      <td className="text-muted">{e.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
        <div className="flex flex-col gap-6">
          <Panel title="Cadastro">
            <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-sm">
              <dt className="text-muted">Tipo</dt>
              <dd>{c.type === 'pj' ? 'Empresa' : 'Pessoa física'}</dd>
              <dt className="text-muted">Documento</dt>
              <dd className="tabular">
                {c.document_last4 ? `final ${c.document_last4}` : 'Não informado'}
              </dd>
              <dt className="text-muted">Relação</dt>
              <dd>{RELATION[c.consumer_relationship as keyof typeof RELATION]}</dd>
              {c.segment ? (
                <>
                  <dt className="text-muted">Segmento</dt>
                  <dd>{c.segment}</dd>
                </>
              ) : null}
            </dl>
          </Panel>
          <Panel
            title="Contatos"
            actions={
              can('customer.write') ? (
                <Button size="sm" variant="quiet" onClick={() => setAddingContact(true)}>
                  <Plus aria-hidden="true" className="size-4" /> Adicionar
                </Button>
              ) : null
            }
          >
            {c.customer_contacts.length === 0 ? (
              <p className="text-sm text-muted">Nenhum contato.</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {c.customer_contacts.map((ct) => (
                  <li key={ct.id}>
                    <p className="font-medium">
                      {ct.name}
                      {ct.is_primary ? (
                        <span className="text-xs font-normal text-muted"> (principal)</span>
                      ) : null}
                    </p>
                    {ct.phone_e164 ? (
                      <p className="tabular text-muted">{formatBrPhone(ct.phone_e164)}</p>
                    ) : null}
                    {ct.email ? <p className="text-muted">{ct.email}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
      <AddContactDialog
        customerId={c.id}
        orgId={c.organization_id}
        open={addingContact}
        onOpenChange={setAddingContact}
      />
    </Page>
  );
}

function AddContactDialog({
  customerId,
  orgId,
  open,
  onOpenChange,
}: {
  customerId: string;
  orgId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: async (f: FormData) => {
      const raw = String(f.get('phone') ?? '').trim();
      const phone = raw ? normalizeBrPhone(raw) : null;
      if (raw && !phone) {
        setPhoneError('Telefone inválido. Use DDD e número.');
        throw new Error('telefone');
      }
      setPhoneError(null);
      const { error } = await db()
        .from('customer_contacts')
        .insert({
          organization_id: orgId,
          customer_id: customerId,
          name: String(f.get('name')),
          phone_e164: phone,
          email: (f.get('email') as string) || null,
          role: (f.get('role') as string) || null,
        });
      if (error) throw error;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['customer', customerId] });
      onOpenChange(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Adicionar contato">
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          add.mutate(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-4"
      >
        {add.error && (add.error as Error).message !== 'telefone' ? (
          <FormError error={add.error} />
        ) : null}
        <TextField name="name" label="Nome" required />
        <TextField name="phone" label="Telefone/WhatsApp" inputMode="tel" error={phoneError} />
        <TextField name="email" type="email" label="E-mail" />
        <TextField name="role" label="Função" placeholder="Ex.: síndico, operador do posto" />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={add.isPending}>
            Adicionar contato
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
