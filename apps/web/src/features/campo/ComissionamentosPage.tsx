import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, CircleCheck, CircleDashed, CircleMinus, CircleX, FileDown } from 'lucide-react';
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
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Attachments } from '@/features/protocolos/Attachments';
import { useAttachments } from '@/features/protocolos/queries';
import { useTechnicians } from '@/features/garantia/queries';

export const COM_STATUS: Record<string, string> = {
  em_andamento: 'Em andamento',
  concluido: 'Concluído (aguardando aceite)',
  aceito: 'Aceito pelo cliente',
  recusado: 'Recusado pelo cliente',
  cancelado: 'Cancelado',
};
const RESULT: Record<string, string> = {
  pendente: 'Pendente',
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  nao_aplicavel: 'Não aplicável',
};
const ICON = {
  pendente: { icon: CircleDashed, cls: 'text-attention' },
  aprovado: { icon: CircleCheck, cls: 'text-brand' },
  reprovado: { icon: CircleX, cls: 'text-critical' },
  nao_aplicavel: { icon: CircleMinus, cls: 'text-muted' },
} as const;

// ---------------------------------------------------------------------------
// Lista + novo
// ---------------------------------------------------------------------------
export function ComissionamentosPage() {
  const { orgId, can } = useOrg();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [serial, setSerial] = useState('');
  const [error, setError] = useState<unknown>(null);
  const techs = useTechnicians();
  const list = useQuery({
    queryKey: ['commissionings', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('commissionings')
        .select(
          'id, status, result, created_at, performed_at, equipment(serial_number, product_models(commercial_name)), technician:technicians(profile:profiles(full_name))',
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  const equipment = useQuery({
    queryKey: ['equipment-search', orgId, serial],
    enabled: creating && serial.trim().length >= 3,
    queryFn: async () => {
      const { data, error } = await db()
        .from('equipment')
        .select('id, serial_number, product_models(commercial_name)')
        .eq('organization_id', orgId)
        .ilike('serial_number', `%${serial.trim()}%`)
        .limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Comissionamentos"
        description="Registro por número de série com itens mínimos, fotos verificadas, relatório PDF com hash e aceite do cliente."
        actions={
          can('commissioning.write') && !creating ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              Novo comissionamento
            </Button>
          ) : null
        }
      />
      {creating ? (
        <Panel title="Novo comissionamento">
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setError(null);
              const { data, error: err } = await db().rpc('commissioning_start', {
                p_equipment: String(f.get('equipment')),
                p_technician: String(f.get('technician')),
                p_site: { endereco: String(f.get('endereco') ?? '') },
              });
              if (err) return setError(err);
              void navigate({
                to: '/comissionamentos/$commissioningId',
                params: { commissioningId: data as string },
              });
            }}
          >
            <TextField
              label="Número de série"
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
              hint="Digite ao menos 3 caracteres para buscar"
            />
            <SelectField name="equipment" label="Equipamento" required>
              {equipment.data?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.serial_number} — {x.product_models?.commercial_name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="technician"
              label="Técnico (NR10 vigente para equipamento elétrico)"
              required
            >
              {techs.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.profile?.full_name}
                </option>
              ))}
            </SelectField>
            <TextField name="endereco" label="Local da instalação" />
            <FormError error={error} />
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={!equipment.data?.length}>
                Iniciar
              </Button>
              <Button type="button" variant="quiet" onClick={() => setCreating(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}
      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : null}
      {list.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhum comissionamento registrado.</p>
      ) : null}
      {list.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Equipamento</th>
                <th>Técnico</th>
                <th>Situação</th>
                <th className="text-right">Início</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link
                      to="/comissionamentos/$commissioningId"
                      params={{ commissioningId: c.id }}
                      className="font-medium hover:underline"
                    >
                      {c.equipment?.serial_number}
                    </Link>
                    <div className="text-xs text-muted">
                      {c.equipment?.product_models?.commercial_name}
                    </div>
                  </td>
                  <td>{c.technician?.profile?.full_name}</td>
                  <td>
                    {COM_STATUS[c.status]}
                    {c.result === 'com_pendencias' ? (
                      <div className="text-xs text-attention">com pendências</div>
                    ) : null}
                  </td>
                  <td className="tabular text-right">{formatDateTime(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Detalhe: itens, conclusão, relatório e aceite
// ---------------------------------------------------------------------------
export function ComissionamentoDetailPage() {
  const { commissioningId } = useParams({ strict: false }) as { commissioningId: string };
  const { can } = useOrg();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState(false);
  const c = useQuery({
    queryKey: ['commissioning', commissioningId],
    refetchInterval: (q) => (q.state.data?.reports?.status === 'pendente' ? 3000 : false),
    queryFn: async () => {
      const { data, error } = await db()
        .from('commissionings')
        .select(
          '*, equipment(serial_number, firmware_version, ocpp_charge_point_id, product_models(commercial_name)), technician:technicians(profile:profiles(full_name)), tickets(protocol_number), reports:reports!commissionings_report_id_fkey(status, storage_path, sha256, error), commissioning_items(*)',
        )
        .eq('id', commissioningId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const files = useAttachments(c.data?.ticket_id ?? '');
  const clean = (files.data ?? []).filter((f) => f.scan_status === 'limpo');
  const refresh = () => qc.invalidateQueries({ queryKey: ['commissioning', commissioningId] });
  const rpc = useMutation({
    mutationFn: async (a: { fn: string; args: Record<string, unknown> }) => {
      const { error } = await db().rpc(a.fn as never, a.args as never);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  if (c.isLoading)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (c.error || !c.data)
    return (
      <Page>
        <ErrorState error={c.error ?? new Error('ELB_NOT_FOUND')} />
      </Page>
    );
  const d = c.data;
  const items = [...(d.commissioning_items ?? [])].sort((a, b) => a.position - b.position);
  const open = d.status === 'em_andamento' && can('commissioning.write');
  const pending = items.filter((i) => i.result === 'pendente' || i.result === 'reprovado').length;

  async function download() {
    if (!d.reports?.storage_path) return;
    const { data, error: e } = await db()
      .storage.from('reports')
      .createSignedUrl(d.reports.storage_path, 60);
    if (e || !data) return setError(e ?? new Error('ELB_NOT_FOUND'));
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  return (
    <Page>
      <Link
        to="/comissionamentos"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Comissionamentos
      </Link>
      <header className="flex flex-col gap-2">
        <Plate value={d.equipment?.serial_number ?? ''} label="Número de série" size="lg" />
        <h1 className="text-2xl font-semibold">
          Comissionamento — {d.equipment?.product_models?.commercial_name}
        </h1>
        <p className="text-sm text-muted">
          {COM_STATUS[d.status]} · técnico {d.technician?.profile?.full_name} · protocolo{' '}
          {d.tickets?.protocol_number} · {pending} item(ns) pendente(s)
        </p>
      </header>
      <FormError error={error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Itens verificados">
          <ul className="flex flex-col divide-y divide-line">
            {items.map((i) => {
              const ic = ICON[i.result as keyof typeof ICON] ?? ICON.pendente;
              return (
                <li key={i.code} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <ic.icon aria-hidden="true" className={cn('size-4', ic.cls)} />
                    <span className="font-medium">{i.title}</span>
                    {i.requires_evidence ? (
                      <span className="text-xs text-muted">(foto obrigatória)</span>
                    ) : null}
                    <span className="ml-auto text-xs">
                      {RESULT[i.result]}
                      {i.measured_value != null ? ` · ${i.measured_value} ${i.unit ?? ''}` : ''}
                      {i.value_text ? ` · ${i.value_text}` : ''}
                      {i.evidence_ids.length ? ` · ${i.evidence_ids.length} foto(s)` : ''}
                    </span>
                    {open && editing !== i.code ? (
                      <Button size="sm" variant="quiet" onClick={() => setEditing(i.code)}>
                        Registrar
                      </Button>
                    ) : null}
                  </div>
                  {i.note ? <p className="mt-1 text-xs text-muted">{i.note}</p> : null}
                  {editing === i.code ? (
                    <form
                      className="mt-2 flex flex-col gap-2 rounded-control bg-sunken p-3"
                      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        setError(null);
                        const v = String(f.get('value') ?? '').replace(',', '.');
                        try {
                          await rpc.mutateAsync({
                            fn: 'commissioning_record_item',
                            args: {
                              p_commissioning: d.id,
                              p_code: i.code,
                              p_result: String(f.get('result')),
                              p_value: v ? Number(v) : null,
                              p_value_text: String(f.get('text') ?? '') || null,
                              p_evidence: f.getAll('evidence').map(String),
                              p_note: String(f.get('note') ?? '') || null,
                            },
                          });
                          setEditing(null);
                        } catch (err) {
                          setError(err);
                        }
                      }}
                    >
                      <SelectField name="result" label="Resultado" defaultValue={i.result}>
                        {Object.entries(RESULT).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </SelectField>
                      {i.unit ? (
                        <TextField
                          name="value"
                          label={`Valor medido (${i.unit})`}
                          inputMode="decimal"
                        />
                      ) : (
                        <TextField name="text" label="Valor / identificação (opcional)" />
                      )}
                      <fieldset className="flex flex-col gap-1">
                        <legend className="mb-1 font-medium">Fotos verificadas</legend>
                        {clean.length === 0 ? (
                          <p className="text-xs text-muted">
                            Envie as fotos em "Arquivos do comissionamento".
                          </p>
                        ) : null}
                        {clean.map((a) => (
                          <label key={a.id} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              name="evidence"
                              value={a.id}
                              className="size-4"
                            />
                            {a.file_name}
                          </label>
                        ))}
                      </fieldset>
                      <TextField
                        name="note"
                        label="Observação"
                        hint='Obrigatória para "não aplicável"'
                      />
                      <div className="flex gap-2">
                        <Button type="submit" size="sm" variant="primary">
                          Salvar item
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="quiet"
                          onClick={() => setEditing(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Panel>

        <div className="flex flex-col gap-6">
          {open ? (
            <Panel title="Concluir">
              <form
                className="flex flex-col gap-3"
                onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  setError(null);
                  await rpc
                    .mutateAsync({
                      fn: 'commissioning_complete',
                      args: {
                        p_commissioning: d.id,
                        p_firmware: String(f.get('firmware') ?? ''),
                        p_ocpp_id: String(f.get('ocpp') ?? ''),
                        p_installed_on: String(f.get('installed') || '') || null,
                      },
                    })
                    .catch(setError);
                }}
              >
                <TextField
                  name="firmware"
                  label="Firmware instalado"
                  defaultValue={d.equipment?.firmware_version ?? ''}
                />
                <TextField
                  name="ocpp"
                  label="OCPP ID"
                  defaultValue={d.equipment?.ocpp_charge_point_id ?? ''}
                />
                <TextField name="installed" type="date" label="Data da instalação" />
                {pending ? (
                  <p className="text-xs text-attention">
                    {pending} item(ns) pendente(s) ou reprovado(s): o relatório sai "com
                    pendências".
                  </p>
                ) : null}
                <Button type="submit" variant="primary">
                  Concluir e gerar relatório
                </Button>
                <Button type="button" variant="quiet" onClick={() => setCancelling(true)}>
                  Cancelar comissionamento
                </Button>
              </form>
            </Panel>
          ) : null}
          {d.report_id ? (
            <Panel title="Relatório">
              {d.reports?.status === 'pendente' ? (
                <p role="status" className="text-sm text-muted">
                  Gerando PDF…
                </p>
              ) : null}
              {d.reports?.status === 'falhou' ? (
                <p className="text-sm text-critical">Falhou: {d.reports.error}</p>
              ) : null}
              {d.reports?.status === 'gerado' ? (
                <div className="flex flex-col gap-2 text-sm">
                  <Button variant="secondary" onClick={() => void download()}>
                    <FileDown aria-hidden="true" className="size-4" /> Baixar PDF
                  </Button>
                  <p className="break-all text-xs text-muted">SHA-256: {d.reports.sha256}</p>
                </div>
              ) : null}
            </Panel>
          ) : null}
          {d.status === 'concluido' &&
          d.reports?.status === 'gerado' &&
          can('commissioning.write') ? (
            <AcceptPanel id={d.id} onDone={refresh} />
          ) : null}
          {['aceito', 'recusado'].includes(d.status) ? (
            <Panel title={d.status === 'aceito' ? 'Aceite do cliente' : 'Recusa do cliente'}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted">Nome</dt>
                <dd>{d.accepted_by_name}</dd>
                <dt className="text-muted">Documento</dt>
                <dd>{d.accepted_document_partial}</dd>
                <dt className="text-muted">Quando</dt>
                <dd>{d.accepted_at ? formatDateTime(d.accepted_at) : ''}</dd>
                <dt className="text-muted">IP / dispositivo</dt>
                <dd className="break-all">
                  {d.accepted_ip || '—'} · {d.accepted_user_agent || '—'}
                </dd>
                <dt className="text-muted">Hash aceito</dt>
                <dd className="break-all text-xs">{d.accepted_report_sha256}</dd>
                {d.refusal_reason ? (
                  <>
                    <dt className="text-muted">Motivo</dt>
                    <dd>{d.refusal_reason}</dd>
                  </>
                ) : null}
              </dl>
            </Panel>
          ) : null}
          <Panel title="Arquivos do comissionamento">
            <Attachments ticketId={d.ticket_id} />
          </Panel>
        </div>
      </div>
      {cancelling ? (
        <ReasonDialog
          title="Cancelar comissionamento"
          label="Motivo"
          confirmLabel="Cancelar comissionamento"
          onConfirm={(reason) =>
            rpc.mutateAsync({
              fn: 'commissioning_cancel',
              args: { p_commissioning: d.id, p_reason: reason },
            })
          }
          onClose={() => setCancelling(false)}
        />
      ) : null}
    </Page>
  );
}

function AcceptPanel({ id, onDone }: { id: string; onDone: () => void }) {
  const [error, setError] = useState<unknown>(null);
  const [accept, setAccept] = useState(true);
  return (
    <Panel title="Aceite do cliente">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError(null);
          const { error: err } = await db().rpc('commissioning_accept', {
            p_commissioning: id,
            p_accept: accept,
            p_name: String(f.get('name')),
            p_document_partial: String(f.get('doc')),
            p_channel: 'presencial',
            p_reason: String(f.get('reason') ?? '') || undefined,
          });
          if (err) return setError(err);
          onDone();
        }}
      >
        <p className="text-xs text-muted">
          O aceite registra nome, documento parcial, data/hora, IP e dispositivo, e o hash do PDF
          gerado.
        </p>
        <TextField name="name" label="Nome de quem recebe" required />
        <TextField
          name="doc"
          label="Documento (parcial)"
          hint="Ex.: ***.456.789-** — nunca o número completo"
          required
        />
        <SelectField
          label="Decisão do cliente"
          value={accept ? 's' : 'n'}
          onChange={(e) => setAccept(e.target.value === 's')}
        >
          <option value="s">Aceita a instalação</option>
          <option value="n">Recusa</option>
        </SelectField>
        {!accept ? <TextField name="reason" label="Motivo da recusa" required /> : null}
        <FormError error={error} />
        <Button type="submit" variant="primary">
          Registrar {accept ? 'aceite' : 'recusa'}
        </Button>
      </form>
    </Panel>
  );
}
