import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Page,
  PageHeader,
  Loading,
  ErrorState,
  Panel,
  FormError,
  tableClass,
} from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';

const SCHED_STATUS: Record<string, string> = {
  prevista: 'Prevista',
  atrasada: 'Atrasada',
  realizada: 'Realizada',
  cancelada: 'Cancelada',
};
const PLAN_STATUS: Record<string, string> = {
  rascunho: 'Rascunho',
  aprovado: 'Aprovado (em uso)',
  obsoleto: 'Obsoleto',
};
const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR');

interface Task {
  code: string;
  title: string;
}

function useRpc(keys: string[][]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { fn: string; args: Record<string, unknown> }) => {
      const { data, error } = await db().rpc(a.fn as never, a.args as never);
      if (error) throw error;
      return data as unknown;
    },
    onSettled: () => Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

export function ManutencoesPage() {
  const { orgId, can } = useOrg();
  const [tab, setTab] = useState<'agenda' | 'planos'>('agenda');
  const [showDone, setShowDone] = useState(false);
  const [recording, setRecording] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const rpc = useRpc([['maint-schedule'], ['maint-plans']]);

  const schedule = useQuery({
    queryKey: ['maint-schedule', orgId, showDone],
    queryFn: async () => {
      let q = db()
        .from('maintenance_schedule')
        .select(
          'id, due_on, status, notified_at, record_id, equipment_id, equipment(serial_number, product_models(commercial_name)), maintenance_plans(id, name, tasks)',
        )
        .eq('organization_id', orgId)
        .order('due_on')
        .limit(200);
      q = showDone
        ? q.in('status', ['realizada', 'cancelada'])
        : q.in('status', ['prevista', 'atrasada']);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
  const plans = useQuery({
    queryKey: ['maint-plans', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('maintenance_plans')
        .select(
          'id, code, version, name, family, status, periodicity_days, notify_days_before, source_page, tasks, approved_at, product_models(commercial_name), document_versions(file_name, version, documents(title))',
        )
        .eq('organization_id', orgId)
        .order('code')
        .order('version', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const models = useQuery({
    queryKey: ['models-min', orgId],
    enabled: creating,
    queryFn: async () => {
      const { data, error } = await db()
        .from('product_models')
        .select('id, commercial_name')
        .eq('organization_id', orgId)
        .order('commercial_name');
      if (error) throw error;
      return data ?? [];
    },
  });
  const docs = useQuery({
    queryKey: ['approved-docs', orgId],
    enabled: creating,
    queryFn: async () => {
      const { data, error } = await db()
        .from('document_versions')
        .select('id, version, file_name, documents(title)')
        .eq('organization_id', orgId)
        .eq('approval_status', 'aprovado');
      if (error) throw error;
      return data ?? [];
    },
  });
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Page>
      <PageHeader
        title="Manutenções"
        description="Planos com periodicidade tirada de documento técnico aprovado, agenda por equipamento e avisos de prevista e atrasada."
      />
      <div role="tablist" className="flex gap-2">
        <Button
          role="tab"
          aria-selected={tab === 'agenda'}
          variant={tab === 'agenda' ? 'primary' : 'quiet'}
          onClick={() => setTab('agenda')}
        >
          Agenda
        </Button>
        <Button
          role="tab"
          aria-selected={tab === 'planos'}
          variant={tab === 'planos' ? 'primary' : 'quiet'}
          onClick={() => setTab('planos')}
        >
          Planos
        </Button>
      </div>
      <FormError error={error} />

      {tab === 'agenda' ? (
        <>
          <div>
            <Button variant="quiet" onClick={() => setShowDone((v) => !v)}>
              {showDone ? 'Ver em aberto' : 'Ver realizadas e canceladas'}
            </Button>
          </div>
          {schedule.isLoading ? <Loading /> : null}
          {schedule.error ? (
            <ErrorState error={schedule.error} onRetry={() => schedule.refetch()} />
          ) : null}
          {schedule.data?.length === 0 ? (
            <p className="text-sm text-muted">
              Nenhuma manutenção {showDone ? 'realizada' : 'agendada'}. A agenda só é gerada por
              planos aprovados.
            </p>
          ) : null}
          <ul className="flex flex-col gap-3">
            {schedule.data?.map((s) => {
              const tasks = (s.maintenance_plans?.tasks ?? []) as unknown as Task[];
              const late = s.status === 'atrasada' || (s.status === 'prevista' && s.due_on < today);
              return (
                <li key={s.id} className="rounded-panel border border-line p-4 text-sm">
                  <p className="flex flex-wrap items-center gap-3">
                    <strong className={cn('tabular', late && 'text-critical')}>
                      {fmtDate(s.due_on)}
                    </strong>
                    <span className={cn(late && 'font-semibold text-critical')}>
                      {late ? 'Atrasada' : SCHED_STATUS[s.status]}
                    </span>
                    <Link
                      to="/equipamentos/$equipmentId"
                      params={{ equipmentId: s.equipment_id }}
                      className="hover:underline"
                    >
                      {s.equipment?.serial_number}
                    </Link>
                    <span className="text-muted">
                      {s.equipment?.product_models?.commercial_name}
                    </span>
                    <span className="text-muted">· {s.maintenance_plans?.name}</span>
                  </p>
                  {['prevista', 'atrasada'].includes(s.status) && can('maintenance.write') ? (
                    recording === s.id ? (
                      <form
                        className="mt-3 flex flex-col gap-3"
                        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          setError(null);
                          try {
                            await rpc.mutateAsync({
                              fn: 'maintenance_record_register',
                              args: {
                                p_equipment: s.equipment_id,
                                p_plan: s.maintenance_plans?.id,
                                p_tasks: tasks.map((t) => ({
                                  code: t.code,
                                  result: String(f.get(`t-${t.code}`)),
                                })),
                                p_notes: String(f.get('notes') ?? ''),
                              },
                            });
                            setRecording(null);
                          } catch (err) {
                            setError(err);
                          }
                        }}
                      >
                        {tasks.map((t) => (
                          <SelectField
                            key={t.code}
                            name={`t-${t.code}`}
                            label={t.title}
                            defaultValue="feito"
                          >
                            <option value="feito">Feito</option>
                            <option value="nao_feito">Não feito</option>
                            <option value="nao_aplicavel">Não aplicável</option>
                          </SelectField>
                        ))}
                        <TextAreaField name="notes" label="Observações" rows={2} />
                        <p className="text-xs text-muted">
                          Peças trocadas: registre em Peças (fica no histórico do equipamento).
                        </p>
                        <div className="flex gap-2">
                          <Button type="submit" variant="primary">
                            Registrar manutenção
                          </Button>
                          <Button type="button" variant="quiet" onClick={() => setRecording(null)}>
                            Cancelar
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="primary" onClick={() => setRecording(s.id)}>
                          Registrar manutenção
                        </Button>
                        <Button size="sm" variant="quiet" onClick={() => setCancelling(s.id)}>
                          Cancelar ocorrência
                        </Button>
                      </div>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <>
          {can('maintenance.write') && !creating ? (
            <div>
              <Button variant="primary" onClick={() => setCreating(true)}>
                Novo plano
              </Button>
            </div>
          ) : null}
          {creating ? (
            <Panel title="Novo plano de manutenção">
              <form
                className="flex flex-col gap-3"
                onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  setError(null);
                  const tasks = String(f.get('tasks') ?? '')
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean)
                    .map((title, n) => ({ code: `t${n + 1}`, title }));
                  const period = String(f.get('period') || '');
                  const doc = String(f.get('doc') || '');
                  try {
                    await rpc.mutateAsync({
                      fn: 'maintenance_plan_save',
                      args: {
                        p_org: orgId,
                        p_code: String(f.get('code')),
                        p_name: String(f.get('name')),
                        p_model: String(f.get('model')),
                        p_family: null,
                        p_tasks: tasks,
                        p_periodicity_days: period ? Number(period) : null,
                        p_source_document_version: doc || null,
                        p_source_page: Number(f.get('page')) || null,
                        p_notify_days: Number(f.get('notify') || 15),
                      },
                    });
                    setCreating(false);
                  } catch (err) {
                    setError(err);
                  }
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField name="code" label="Código" required hint="Ex.: PM-DC-60" />
                  <TextField name="name" label="Nome" required />
                </div>
                <SelectField name="model" label="Modelo" required>
                  {models.data?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.commercial_name}
                    </option>
                  ))}
                </SelectField>
                <TextAreaField
                  name="tasks"
                  label="Tarefas"
                  hint="Uma por linha"
                  required
                  rows={4}
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  <TextField
                    name="period"
                    label="Periodicidade (dias)"
                    inputMode="numeric"
                    hint="Só com documento de origem"
                  />
                  <TextField name="page" label="Página do documento" inputMode="numeric" />
                  <TextField
                    name="notify"
                    label="Avisar com antecedência (dias)"
                    defaultValue="15"
                    inputMode="numeric"
                  />
                </div>
                <SelectField
                  name="doc"
                  label="Documento técnico aprovado (fonte da periodicidade)"
                  defaultValue=""
                >
                  <option value="">Nenhum (plano fica em rascunho)</option>
                  {docs.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.documents?.title} v{d.version}
                    </option>
                  ))}
                </SelectField>
                <div className="flex gap-2">
                  <Button type="submit" variant="primary">
                    Salvar rascunho
                  </Button>
                  <Button type="button" variant="quiet" onClick={() => setCreating(false)}>
                    Cancelar
                  </Button>
                </div>
              </form>
            </Panel>
          ) : null}
          {plans.isLoading ? <Loading /> : null}
          {plans.data?.length === 0 ? (
            <p className="text-sm text-muted">Nenhum plano cadastrado.</p>
          ) : null}
          {plans.data?.length ? (
            <div className="overflow-x-auto">
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th>Plano</th>
                    <th>Modelo</th>
                    <th>Periodicidade</th>
                    <th>Fonte</th>
                    <th>Situação</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {plans.data.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className="font-medium">{p.name}</span>
                        <div className="text-xs text-muted">
                          {p.code} v{p.version} · {((p.tasks ?? []) as unknown as Task[]).length}{' '}
                          tarefa(s)
                        </div>
                      </td>
                      <td>{p.product_models?.commercial_name ?? p.family?.toUpperCase()}</td>
                      <td className="tabular">
                        {p.periodicity_days ? `${p.periodicity_days} dias` : 'pendente'}
                      </td>
                      <td className="text-xs">
                        {p.document_versions
                          ? `${p.document_versions.documents?.title} v${p.document_versions.version}${p.source_page ? `, p. ${p.source_page}` : ''}`
                          : 'sem documento'}
                      </td>
                      <td>
                        {PLAN_STATUS[p.status]}
                        {p.approved_at ? (
                          <div className="text-xs text-muted">{formatDateTime(p.approved_at)}</div>
                        ) : null}
                      </td>
                      <td className="text-right">
                        {p.status === 'rascunho' && can('spec.approve') ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              rpc
                                .mutateAsync({
                                  fn: 'maintenance_plan_approve',
                                  args: { p_plan: p.id },
                                })
                                .catch(setError)
                            }
                          >
                            Aprovar
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
      {cancelling ? (
        <ReasonDialog
          title="Cancelar ocorrência"
          label="Motivo"
          confirmLabel="Cancelar ocorrência"
          onConfirm={(reason) =>
            rpc.mutateAsync({
              fn: 'maintenance_cancel',
              args: { p_schedule: cancelling, p_reason: reason },
            })
          }
          onClose={() => setCancelling(null)}
        />
      ) : null}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------
export function PecasPage() {
  const { orgId, can } = useOrg();
  const [creating, setCreating] = useState(false);
  const [compat, setCompat] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [serial, setSerial] = useState('');
  const [error, setError] = useState<unknown>(null);
  const rpc = useRpc([['parts'], ['part-replacements']]);
  const parts = useQuery({
    queryKey: ['parts', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('parts')
        .select(
          'id, code, name, family, manufacturer_part_number, active, part_compatibilities(model_id, firmware_min, firmware_max, product_models(commercial_name))',
        )
        .eq('organization_id', orgId)
        .order('code');
      if (error) throw error;
      return data ?? [];
    },
  });
  const models = useQuery({
    queryKey: ['models-min', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('product_models')
        .select('id, commercial_name')
        .eq('organization_id', orgId)
        .order('commercial_name');
      if (error) throw error;
      return data ?? [];
    },
  });
  const replacements = useQuery({
    queryKey: ['part-replacements', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('part_replacements')
        .select(
          'id, replaced_at, lot, cost_brl, reason, parts(code, name), equipment(serial_number, lot, product_models(commercial_name)), recorder:profiles(full_name)',
        )
        .eq('organization_id', orgId)
        .order('replaced_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
  const equipment = useQuery({
    queryKey: ['equipment-search', orgId, serial],
    enabled: replacing && serial.trim().length >= 3,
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
        title="Peças"
        description="Catálogo, compatibilidade por modelo e firmware, e trocas registradas por equipamento. Troca de peça incompatível é recusada."
        actions={
          <>
            {can('catalog.write') && !creating ? (
              <Button variant="secondary" onClick={() => setCreating(true)}>
                Nova peça
              </Button>
            ) : null}
            {(can('maintenance.write') || can('visit.manage')) && !replacing ? (
              <Button variant="primary" onClick={() => setReplacing(true)}>
                Registrar troca
              </Button>
            ) : null}
          </>
        }
      />
      <FormError error={error} />
      {creating ? (
        <Panel title="Nova peça">
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setError(null);
              try {
                await rpc.mutateAsync({
                  fn: 'part_save',
                  args: {
                    p_org: orgId,
                    p_code: String(f.get('code')),
                    p_name: String(f.get('name')),
                    p_family: String(f.get('family')) || null,
                    p_mpn: String(f.get('mpn') ?? '') || null,
                  },
                });
                setCreating(false);
              } catch (err) {
                setError(err);
              }
            }}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField
                name="code"
                label="Código"
                required
                hint="Letras maiúsculas, números, - . _"
              />
              <TextField name="name" label="Nome" required wrapperClassName="sm:col-span-2" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField name="family" label="Família" defaultValue="">
                <option value="">—</option>
                {['ac', 'dc', 'split', 'inversor', 'bess', 'outro'].map((x) => (
                  <option key={x} value={x}>
                    {x.toUpperCase()}
                  </option>
                ))}
              </SelectField>
              <TextField name="mpn" label="Código do fabricante" />
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="primary">
                Salvar
              </Button>
              <Button type="button" variant="quiet" onClick={() => setCreating(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}
      {replacing ? (
        <Panel title="Registrar troca de peça">
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setError(null);
              try {
                await rpc.mutateAsync({
                  fn: 'part_replacement_register',
                  args: {
                    p_equipment: String(f.get('equipment')),
                    p_part: String(f.get('part')),
                    p_reason: String(f.get('reason')),
                    p_lot: String(f.get('lot') ?? '') || null,
                    p_serial_removed: String(f.get('removed') ?? '') || null,
                    p_serial_installed: String(f.get('installed') ?? '') || null,
                    p_cost: Number(String(f.get('cost') || '0').replace(',', '.')),
                  },
                });
                setReplacing(false);
              } catch (err) {
                setError(err);
              }
            }}
          >
            <TextField
              label="Número de série do equipamento"
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
            />
            <SelectField name="equipment" label="Equipamento" required>
              {equipment.data?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.serial_number} — {x.product_models?.commercial_name}
                </option>
              ))}
            </SelectField>
            <SelectField name="part" label="Peça" required>
              {parts.data
                ?.filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
            </SelectField>
            <TextField name="reason" label="Motivo" required />
            <div className="grid gap-3 sm:grid-cols-4">
              <TextField name="lot" label="Lote da peça" />
              <TextField name="removed" label="Série retirada" />
              <TextField name="installed" label="Série instalada" />
              <TextField name="cost" label="Custo (R$)" inputMode="decimal" defaultValue="0" />
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={!equipment.data?.length}>
                Registrar troca
              </Button>
              <Button type="button" variant="quiet" onClick={() => setReplacing(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}

      {parts.isLoading ? <Loading /> : null}
      {parts.error ? <ErrorState error={parts.error} onRetry={() => parts.refetch()} /> : null}
      {parts.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma peça cadastrada.</p>
      ) : null}
      {parts.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Peça</th>
                <th>Compatível com</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {parts.data.map((p) => (
                <tr key={p.id} className={cn(!p.active && 'text-muted')}>
                  <td>
                    <span className="tabular font-medium">{p.code}</span> — {p.name}
                    <div className="text-xs text-muted">
                      {p.family?.toUpperCase() ?? '—'}
                      {p.manufacturer_part_number ? ` · fab. ${p.manufacturer_part_number}` : ''}
                    </div>
                  </td>
                  <td>
                    {p.part_compatibilities.length === 0 ? (
                      <span className="text-xs text-attention">
                        sem compatibilidade cadastrada (não pode ser trocada)
                      </span>
                    ) : (
                      <ul className="text-xs">
                        {p.part_compatibilities.map((c) => (
                          <li key={c.model_id}>
                            {c.product_models?.commercial_name}
                            {c.firmware_min || c.firmware_max
                              ? ` (firmware ${c.firmware_min ?? '…'} a ${c.firmware_max ?? '…'})`
                              : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                    {compat === p.id ? (
                      <form
                        className="mt-2 flex flex-wrap items-end gap-2"
                        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          setError(null);
                          try {
                            await rpc.mutateAsync({
                              fn: 'part_compatibility_set',
                              args: {
                                p_part: p.id,
                                p_model: String(f.get('model')),
                                p_compatible: true,
                                p_firmware_min: String(f.get('min') ?? '') || null,
                                p_firmware_max: String(f.get('max') ?? '') || null,
                                p_source: String(f.get('source') ?? '') || null,
                              },
                            });
                            setCompat(null);
                          } catch (err) {
                            setError(err);
                          }
                        }}
                      >
                        <SelectField name="model" label="Modelo">
                          {models.data?.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.commercial_name}
                            </option>
                          ))}
                        </SelectField>
                        <TextField name="min" label="Firmware mín." />
                        <TextField name="max" label="Firmware máx." />
                        <TextField name="source" label="Fonte (doc/página)" />
                        <Button type="submit" size="sm" variant="primary">
                          Salvar
                        </Button>
                      </form>
                    ) : null}
                  </td>
                  <td className="text-right">
                    {can('catalog.write') && compat !== p.id ? (
                      <Button size="sm" variant="quiet" onClick={() => setCompat(p.id)}>
                        Compatibilidade
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Panel title="Trocas recentes">
        {replacements.data?.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma troca registrada.</p>
        ) : null}
        {replacements.data?.length ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Peça</th>
                  <th>Equipamento</th>
                  <th>Lote</th>
                  <th>Motivo</th>
                  <th className="text-right">Custo</th>
                </tr>
              </thead>
              <tbody>
                {replacements.data.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular">{formatDateTime(r.replaced_at)}</td>
                    <td>
                      {r.parts?.code} — {r.parts?.name}
                    </td>
                    <td>
                      {r.equipment?.serial_number}
                      <div className="text-xs text-muted">
                        {r.equipment?.product_models?.commercial_name}
                      </div>
                    </td>
                    <td>{r.lot ?? '—'}</td>
                    <td>{r.reason}</td>
                    <td className="tabular text-right">
                      {Number(r.cost_brl).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>
    </Page>
  );
}
