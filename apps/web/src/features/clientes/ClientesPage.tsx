import { useDeferredValue, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Building2, Plus } from 'lucide-react';
import { normalizeBrPhone } from '@elbratec/shared';
import { Page, PageHeader, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextField } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/EmptyState';
import { db, useOrg } from '@/lib/org';

export function ClientesPage() {
  const { orgId, can } = useOrg();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const deferred = useDeferredValue(query.trim());
  const list = useQuery({
    queryKey: ['customers', orgId, deferred],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = db()
        .from('customers')
        .select(
          'id, type, legal_name, trade_name, city, state, document_last4, equipment:equipment!equipment_current_customer_id_fkey(count), tickets(count)',
        )
        .eq('organization_id', orgId)
        .is('archived_at', null);
      if (deferred) {
        const safe = deferred.replace(/[,()%]/g, ' ');
        q = q.or(`legal_name.ilike.%${safe}%,trade_name.ilike.%${safe}%,city.ilike.%${safe}%`);
      }
      const { data, error } = await q.order('legal_name').limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Clientes"
        description="Pessoas e empresas atendidas, com contatos, equipamentos e protocolos."
        actions={
          can('customer.write') ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" className="size-4" /> Novo cliente
            </Button>
          ) : null
        }
      />
      <label className="max-w-md">
        <span className="sr-only">Buscar cliente</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nome, nome fantasia ou cidade"
          className="h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm placeholder:text-faint"
        />
      </label>
      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : null}
      {list.data?.length === 0 ? (
        <EmptyState icon={Building2} title="Nenhum cliente encontrado">
          <p>
            {query
              ? 'Tente outro termo de busca.'
              : 'Cadastre o primeiro cliente para vincular equipamentos e protocolos.'}
          </p>
        </EmptyState>
      ) : null}
      {list.data && list.data.length > 0 ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Cliente</th>
                <th scope="col">Tipo</th>
                <th scope="col">Documento</th>
                <th scope="col">Cidade</th>
                <th scope="col" className="text-right">
                  Equipamentos
                </th>
                <th scope="col" className="text-right">
                  Protocolos
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id} className="hover:bg-sunken/60">
                  <td>
                    <Link
                      to="/clientes/$customerId"
                      params={{ customerId: c.id }}
                      className="font-medium hover:underline"
                    >
                      {c.legal_name}
                    </Link>
                    {c.trade_name ? (
                      <span className="block text-xs text-muted">{c.trade_name}</span>
                    ) : null}
                  </td>
                  <td className="text-muted">{c.type === 'pj' ? 'Empresa' : 'Pessoa física'}</td>
                  <td className="tabular text-muted">
                    {c.document_last4 ? `final ${c.document_last4}` : 'Não informado'}
                  </td>
                  <td className="text-muted">{[c.city, c.state].filter(Boolean).join('/')}</td>
                  <td className="tabular text-right">{c.equipment?.[0]?.count ?? 0}</td>
                  <td className="tabular text-right">{c.tickets?.[0]?.count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <NewCustomerDialog open={creating} onOpenChange={setCreating} />
    </Page>
  );
}

function NewCustomerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [type, setType] = useState<'pj' | 'pf'>('pj');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: async (f: FormData) => {
      const rawPhone = String(f.get('phone') ?? '').trim();
      const phone = rawPhone ? normalizeBrPhone(rawPhone) : null;
      if (rawPhone && !phone) {
        setPhoneError('Telefone inválido. Use DDD e número, por exemplo (47) 99999-1234.');
        throw new Error('telefone');
      }
      setPhoneError(null);
      const { data, error } = await db().rpc('customer_create', {
        p_org: orgId,
        p_type: type,
        p_legal_name: String(f.get('legal_name')),
        p_document: (f.get('document') as string) || undefined,
        p_trade_name: (f.get('trade_name') as string) || undefined,
        p_city: (f.get('city') as string) || undefined,
        p_state: (f.get('state') as string) || undefined,
        p_contact_name: (f.get('contact') as string) || undefined,
        p_contact_phone: phone ?? undefined,
        p_contact_email: (f.get('email') as string) || undefined,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: async (id) => {
      await qc.invalidateQueries({ queryKey: ['customers'] });
      onOpenChange(false);
      navigate({ to: '/clientes/$customerId', params: { customerId: id } });
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Novo cliente"
      width="lg"
      description="O documento é guardado de forma protegida: o sistema mantém só os 4 últimos dígitos e um código para busca."
    >
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          create.mutate(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-4"
      >
        {create.error && (create.error as Error).message !== 'telefone' ? (
          <FormError error={create.error} />
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Tipo"
            value={type}
            onChange={(e) => setType(e.target.value as 'pj' | 'pf')}
          >
            <option value="pj">Empresa (CNPJ)</option>
            <option value="pf">Pessoa física (CPF)</option>
          </SelectField>
          <TextField
            name="document"
            label={type === 'pj' ? 'CNPJ' : 'CPF'}
            inputMode="numeric"
            hint="Opcional."
          />
          <TextField
            name="legal_name"
            label={type === 'pj' ? 'Razão social' : 'Nome completo'}
            required
            minLength={2}
            wrapperClassName="sm:col-span-2"
          />
          {type === 'pj' ? (
            <TextField name="trade_name" label="Nome fantasia" wrapperClassName="sm:col-span-2" />
          ) : null}
          <TextField name="city" label="Cidade" />
          <TextField name="state" label="UF" maxLength={2} className="uppercase" />
        </div>
        <fieldset className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <legend className="pb-2 text-sm font-semibold">Contato principal</legend>
          <TextField name="contact" label="Nome" wrapperClassName="sm:col-span-2" />
          <TextField name="phone" label="Telefone/WhatsApp" inputMode="tel" error={phoneError} />
          <TextField name="email" type="email" label="E-mail" />
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={create.isPending}>
            Cadastrar cliente
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
