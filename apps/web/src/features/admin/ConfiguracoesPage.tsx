import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PRIORITIES, PRIORITY_LABEL, type Priority } from '@elbratec/shared';
import { Page, PageHeader, Loading, Panel, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';
import { useDepartments } from '@/features/protocolos/queries';

const DAYS = [
  ['1', 'Segunda'],
  ['2', 'Terça'],
  ['3', 'Quarta'],
  ['4', 'Quinta'],
  ['5', 'Sexta'],
  ['6', 'Sábado'],
  ['7', 'Domingo'],
] as const;

export function ConfiguracoesPage() {
  return (
    <Page>
      <PageHeader
        title="Configurações"
        description="Setores, calendário de dias úteis e metas internas de atendimento. Alterações ficam na auditoria."
      />
      <Departamentos />
      <Calendario />
      <Metas />
    </Page>
  );
}

function Departamentos() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const departments = useDepartments();
  const editable = can('department.manage');
  const save = useMutation({
    mutationFn: async (args: { id?: string; name?: string; active?: boolean; code?: string }) => {
      const res = args.id
        ? await db()
            .from('departments')
            .update({
              ...(args.name ? { name: args.name } : {}),
              ...(args.active !== undefined ? { active: args.active } : {}),
            })
            .eq('id', args.id)
        : await db().from('departments').insert({
            organization_id: orgId,
            code: args.code!,
            name: args.name!,
            sort_order: 100,
          });
      if (res.error) throw res.error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['departments', orgId] }),
  });
  return (
    <Panel title="Setores">
      <FormError error={save.error} />
      <table className={tableClass}>
        <thead>
          <tr>
            <th scope="col">Setor</th>
            <th scope="col">Código</th>
            <th scope="col">Situação</th>
            {editable ? (
              <th scope="col">
                <span className="sr-only">Ações</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {departments.data?.map((d) => (
            <tr key={d.id}>
              <td>{d.name}</td>
              <td className="tabular text-muted">{d.code}</td>
              <td className={d.active ? '' : 'text-muted'}>{d.active ? 'Ativo' : 'Inativo'}</td>
              {editable ? (
                <td className="text-right">
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() => save.mutate({ id: d.id, active: !d.active })}
                  >
                    {d.active ? 'Desativar' : 'Ativar'}
                  </Button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {editable ? (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({ name: String(f.get('name')), code: String(f.get('code')) });
            e.currentTarget.reset();
          }}
        >
          <TextField name="name" label="Novo setor" required />
          <TextField
            name="code"
            label="Código"
            required
            pattern="[a-z_]{2,40}"
            hint="Minúsculas e _, ex.: subestacoes"
          />
          <Button type="submit">Adicionar setor</Button>
        </form>
      ) : null}
    </Panel>
  );
}

function Calendario() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const cal = useQuery({
    queryKey: ['calendar', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('business_calendars')
        .select('*')
        .eq('organization_id', orgId)
        .eq('is_default', true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const hours: Record<string, [string, string]> = {};
      for (const [k] of DAYS) {
        const open = String(f.get(`open-${k}`) ?? '');
        const close = String(f.get(`close-${k}`) ?? '');
        if (open && close) hours[k] = [open, close];
      }
      const holidays = String(f.get('holidays') ?? '')
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
      const { error } = await db()
        .from('business_calendars')
        .update({ work_hours: hours, cutoff_time: String(f.get('cutoff')), holidays })
        .eq('id', cal.data!.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['calendar', orgId] }),
  });
  if (cal.isLoading) return <Loading />;
  if (!cal.data)
    return (
      <Panel title="Calendário">
        <p className="text-sm text-muted">
          Nenhum calendário padrão configurado. Sem ele, nenhum prazo interno é calculado.
        </p>
      </Panel>
    );
  const hours = cal.data.work_hours as Record<string, [string, string]>;
  const editable = can('sla.manage');
  return (
    <Panel title="Calendário de dias úteis">
      <form
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={save.error} />
        {save.isSuccess ? (
          <p role="status" className="text-sm text-brand">
            Calendário salvo. Vale para os próximos cálculos de prazo.
          </p>
        ) : null}
        <fieldset disabled={!editable} className="grid gap-2">
          <legend className="mb-1 text-sm font-semibold">Jornada (fuso {cal.data.timezone})</legend>
          {DAYS.map(([k, label]) => (
            <div key={k} className="grid grid-cols-[96px_1fr_1fr] items-center gap-2 text-sm">
              <span>{label}</span>
              <label>
                <span className="sr-only">Abertura {label}</span>
                <input
                  type="time"
                  name={`open-${k}`}
                  defaultValue={hours[k]?.[0] ?? ''}
                  className="h-10 w-full rounded-control border border-line-strong bg-surface px-2"
                />
              </label>
              <label>
                <span className="sr-only">Fechamento {label}</span>
                <input
                  type="time"
                  name={`close-${k}`}
                  defaultValue={hours[k]?.[1] ?? ''}
                  className="h-10 w-full rounded-control border border-line-strong bg-surface px-2"
                />
              </label>
            </div>
          ))}
          <p className="text-xs text-muted">Deixe em branco os dias sem expediente.</p>
        </fieldset>
        <TextField
          name="cutoff"
          type="time"
          label="Horário de corte da decisão no mesmo dia"
          defaultValue={cal.data.cutoff_time.slice(0, 5)}
          disabled={!editable}
          hint="Casos que chegam depois deste horário têm decisão até o corte do próximo dia útil."
        />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Feriados
          <textarea
            name="holidays"
            disabled={!editable}
            defaultValue={cal.data.holidays.join('\n')}
            rows={6}
            className="tabular rounded-control border border-line-strong bg-surface px-3 py-2 font-normal"
          />
          <span className="text-xs font-normal text-muted">
            Uma data por linha no formato AAAA-MM-DD. Inclua feriados estaduais e municipais das
            unidades.
          </span>
        </label>
        {editable ? (
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={save.isPending}>
              Salvar calendário
            </Button>
          </div>
        ) : null}
      </form>
    </Panel>
  );
}

interface Milestone {
  code: string;
  label: string;
  minutes?: number;
  business?: boolean;
  same_business_day?: boolean;
}

function Metas() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const policies = useQuery({
    queryKey: ['sla-policies', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('sla_policies')
        .select('id, priority, milestones, version, approved_at, department_id')
        .eq('organization_id', orgId)
        .eq('active', true)
        .is('department_id', null);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [draft, setDraft] = useState<Record<string, number>>({});
  const publish = useMutation({
    mutationFn: async (p: { priority: Priority; milestones: Milestone[] }) => {
      const { error } = await db().rpc('sla_policy_publish', {
        p_org: orgId,
        p_priority: p.priority,
        p_milestones: p.milestones as never,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sla-policies', orgId] }),
  });
  const editable = can('sla.manage');
  return (
    <Panel title="Metas internas de atendimento">
      <p className="mb-3 text-sm text-muted">
        Metas internas são diferentes de prazos legais: prazos legais nunca são pausados nem
        alterados por aqui. Cada alteração cria uma nova versão.
      </p>
      <FormError error={publish.error} />
      <table className={tableClass}>
        <thead>
          <tr>
            <th scope="col">Prioridade</th>
            <th scope="col">Análise humana</th>
            <th scope="col">Decisão do próximo passo</th>
            <th scope="col">Versão</th>
            {editable ? (
              <th scope="col">
                <span className="sr-only">Ações</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {PRIORITIES.map((pr) => {
            const p = policies.data?.find((x) => x.priority === pr);
            const ms = (p?.milestones ?? []) as unknown as Milestone[];
            const analise = ms.find((m) => m.code === 'analise_humana');
            const value = draft[pr] ?? analise?.minutes ?? 120;
            return (
              <tr key={pr}>
                <td>{PRIORITY_LABEL[pr]}</td>
                <td>
                  {editable ? (
                    <label className="inline-flex items-center gap-2">
                      <span className="sr-only">
                        Minutos para análise humana, prioridade {PRIORITY_LABEL[pr]}
                      </span>
                      <input
                        type="number"
                        min={5}
                        step={5}
                        value={value}
                        onChange={(e) => setDraft((d) => ({ ...d, [pr]: Number(e.target.value) }))}
                        className="tabular h-9 w-24 rounded-control border border-line-strong bg-surface px-2"
                      />
                      <span className="text-muted">
                        min {analise?.business === false ? 'corridos' : 'úteis'}
                      </span>
                    </label>
                  ) : (
                    <span className="tabular">
                      {analise
                        ? `${analise.minutes} min ${analise.business === false ? 'corridos' : 'úteis'}`
                        : 'Sem meta'}
                    </span>
                  )}
                </td>
                <td className="text-muted">
                  {ms.some((m) => m.same_business_day)
                    ? 'Mesmo dia útil (até o corte)'
                    : 'Sem meta'}
                </td>
                <td className="tabular text-muted">{p ? `v${p.version}` : 'Nenhuma'}</td>
                {editable ? (
                  <td className="text-right">
                    <Button
                      size="sm"
                      disabled={publish.isPending || draft[pr] === undefined}
                      onClick={() =>
                        publish.mutate({
                          priority: pr,
                          milestones: [
                            {
                              code: 'analise_humana',
                              label:
                                pr === 'critica' ? 'Análise humana (crítico)' : 'Análise humana',
                              minutes: value,
                              business: pr !== 'critica',
                            },
                            {
                              code: 'decisao_mesmo_dia',
                              label: 'Decisão do próximo passo',
                              same_business_day: true,
                            },
                          ],
                        })
                      }
                    >
                      Publicar
                    </Button>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
