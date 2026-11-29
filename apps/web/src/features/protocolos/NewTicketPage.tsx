import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  CLASSIFICATIONS,
  CLASSIFICATION_LABEL,
  PRIORITIES,
  PRIORITY_LABEL,
  type Priority,
} from '@elbratec/shared';
import { Page, PageHeader, FormError } from '@/components/ui/Page';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { db, useOrg } from '@/lib/org';
import { CustomerPicker, type PickedCustomer } from '@/features/clientes/CustomerPicker';
import { useDepartments } from './queries';

const CHANNELS = [
  ['telefone', 'Telefone'],
  ['email', 'E-mail'],
  ['interno', 'Registro interno'],
  ['whatsapp', 'WhatsApp (registro manual)'],
  ['portal', 'Portal'],
] as const;

function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function NewTicketPage() {
  const { orgId } = useOrg();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const departments = useDepartments();
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [priority, setPriority] = useState<Priority>('normal');

  const related = useQuery({
    queryKey: ['customer-related', customer?.id],
    enabled: Boolean(customer),
    queryFn: async () => {
      const [eq, ct] = await Promise.all([
        db()
          .from('equipment')
          .select('id, serial_number, product_models(commercial_name)')
          .eq('current_customer_id', customer!.id)
          .order('serial_number'),
        db()
          .from('customer_contacts')
          .select('id, name, phone_e164')
          .eq('customer_id', customer!.id)
          .order('is_primary', { ascending: false }),
      ]);
      if (eq.error) throw eq.error;
      if (ct.error) throw ct.error;
      return { equipment: eq.data ?? [], contacts: ct.data ?? [] };
    },
  });

  const create = useMutation({
    mutationFn: async (form: FormData) => {
      const manifested = String(form.get('first') || '');
      const { data, error } = await db().rpc('ticket_open', {
        p_org: orgId,
        p_department_code: String(form.get('department')),
        p_classification: String(form.get('classification')),
        p_title: String(form.get('title')),
        p_description: String(form.get('description') ?? ''),
        p_priority: priority,
        p_customer: customer?.id,
        p_contact: (form.get('contact') as string) || undefined,
        p_equipment: (form.get('equipment') as string) || undefined,
        p_channel: String(form.get('channel')),
        p_first_manifestation_at: manifested ? new Date(manifested).toISOString() : undefined,
        p_category: (form.get('category') as string) || undefined,
      });
      if (error) throw error;
      return data?.[0];
    },
    onSuccess: async (row) => {
      await qc.invalidateQueries({ queryKey: ['tickets'] });
      if (row) navigate({ to: '/protocolos/$ticketId', params: { ticketId: row.ticket_id } });
    },
  });

  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Novo protocolo"
        description="O número é gerado pelo sistema ao salvar. Registre a ocorrência mesmo sem todos os dados (RN-04)."
      />
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          create.mutate(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-5"
      >
        <FormError error={create.error} />
        <TextField
          name="title"
          label="Assunto"
          required
          minLength={3}
          placeholder="Ex.: Carregador não inicia recarga"
        />
        <TextAreaField
          name="description"
          label="Relato do cliente"
          hint="Use as palavras do cliente. Fatos, não conclusões."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="department" label="Setor" required defaultValue="">
            <option value="" disabled>
              Escolha
            </option>
            {departments.data
              ?.filter((d) => d.active)
              .map((d) => (
                <option key={d.id} value={d.code}>
                  {d.name}
                </option>
              ))}
          </SelectField>
          <SelectField name="classification" label="Classificação" required defaultValue="SUP">
            {CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>
                {CLASSIFICATION_LABEL[c]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Prioridade"
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            hint={
              priority === 'critica'
                ? 'Crítica fica travada: só quem tem permissão rebaixa, com motivo.'
                : 'Crítica: fumaça, choque, cheiro de queimado, falha de isolamento ou dano perigoso.'
            }
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </SelectField>
          <TextField name="category" label="Categoria" placeholder="Ex.: offline, não liga" />
        </div>

        <CustomerPicker value={customer} onChange={setCustomer} />
        {customer ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField name="contact" label="Contato" defaultValue="">
              <option value="">Sem contato específico</option>
              {related.data?.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="equipment"
              label="Equipamento"
              defaultValue=""
              hint={
                related.data?.equipment.length === 0
                  ? 'Este cliente não tem equipamento cadastrado.'
                  : undefined
              }
            >
              <option value="">Sem equipamento</option>
              {related.data?.equipment.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.serial_number}, {e.product_models?.commercial_name}
                </option>
              ))}
            </SelectField>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            name="channel"
            label="Canal da primeira manifestação"
            defaultValue="telefone"
          >
            {CHANNELS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </SelectField>
          <TextField
            name="first"
            type="datetime-local"
            label="Quando o cliente se manifestou"
            defaultValue={localNow()}
            max={localNow()}
            hint="Preserva a data real do primeiro contato. Os prazos contam a partir dela."
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="quiet" onClick={() => navigate({ to: '/protocolos' })}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={create.isPending}>
            {create.isPending ? 'Abrindo…' : 'Abrir protocolo'}
          </Button>
        </div>
      </form>
    </Page>
  );
}
