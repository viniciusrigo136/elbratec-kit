import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { Priority } from '@elbratec/shared';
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
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import {
  COVERAGE,
  CONTRACT,
  OS_STATUS,
  OS_TYPE,
  RMA_STATUS,
  VISIT_OUTCOME,
  VISIT_STATUS,
  brl,
} from './model';
import { useStaffDirectory } from '@/features/protocolos/queries';
import { useTechnicians, useVisitActions } from './queries';

function Stat({ label, value, base }: { label: string; value: string | number; base?: string }) {
  return (
    <div className="rounded-panel border border-line p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold">{value}</p>
      {base ? <p className="mt-1 text-xs text-muted">{base}</p> : null}
    </div>
  );
}

function TicketLink({ id, number }: { id: string; number: string }) {
  return (
    <Link to="/protocolos/$ticketId" params={{ ticketId: id }} className="rounded-plate">
      <Plate value={number} label="Protocolo" size="sm" />
    </Link>
  );
}

// ---------------------------------------------------------------------------
// /assistencia — Decisões de hoje + SLA + OS abertas
// ---------------------------------------------------------------------------
export function AssistenciaPage() {
  const { orgId } = useOrg();
  const today = useQuery({
    queryKey: ['decisions-today', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db().rpc('decisions_today', { p_org: orgId });
      if (error) throw error;
      return data ?? [];
    },
  });
  const sla = useQuery({
    queryKey: ['sla-overview', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db().rpc('sla_overview', { p_org: orgId });
      if (error) throw error;
      return data as unknown as {
        internos_abertos: number;
        internos_violados: number;
        legais_abertos: number;
        legais_violados: number;
        decisoes_mesmo_dia_30d: { base: number; no_prazo: number };
      };
    },
  });
  const orders = useQuery({
    queryKey: ['service-orders', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('service_orders')
        .select('id, number, type, status, created_at, tickets(id, protocol_number, title)')
        .eq('organization_id', orgId)
        .in('status', ['aberta', 'agendada', 'em_execucao'])
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
  const s = sla.data;
  const sameDay = s?.decisoes_mesmo_dia_30d;

  return (
    <Page>
      <PageHeader
        title="Assistência técnica"
        description="Decisões que vencem hoje, prazos e ordens de serviço em andamento."
      />
      {s ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Prazos internos vencidos"
            value={s.internos_violados}
            base={`de ${s.internos_abertos} abertos`}
          />
          <Stat
            label="Prazos legais vencidos"
            value={s.legais_violados}
            base={`de ${s.legais_abertos} abertos`}
          />
          <Stat
            label="Decisões de hoje"
            value={today.data?.length ?? '—'}
            base="marco de decisão até o corte de hoje"
          />
          <Stat
            label="Decisão no mesmo dia útil (30 dias)"
            value={sameDay?.base ? `${Math.round((sameDay.no_prazo / sameDay.base) * 100)}%` : '—'}
            base={
              sameDay?.base
                ? `${sameDay.no_prazo} de ${sameDay.base} marcos`
                : 'sem marcos no período'
            }
          />
        </div>
      ) : null}

      <Panel title="Decisões de hoje">
        {today.isLoading ? <Loading /> : null}
        {today.error ? <ErrorState error={today.error} onRetry={() => today.refetch()} /> : null}
        {today.data?.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma decisão vencendo hoje.</p>
        ) : null}
        {today.data?.length ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>Protocolo</th>
                  <th>Assunto</th>
                  <th>Prioridade</th>
                  <th>Responsável</th>
                  <th>Garantia</th>
                  <th className="text-right">Prazo</th>
                </tr>
              </thead>
              <tbody>
                {today.data.map((r) => {
                  const late = r.breached || new Date(r.due_at).getTime() < Date.now();
                  return (
                    <tr key={r.ticket_id}>
                      <td>
                        <TicketLink id={r.ticket_id} number={r.protocol_number} />
                      </td>
                      <td>
                        {r.title}
                        <div className="mt-1">
                          <StatusLabel status={r.status} />
                        </div>
                      </td>
                      <td>
                        <PriorityMark priority={r.priority as Priority} />
                      </td>
                      <td>{r.assignee_name ?? 'ninguém'}</td>
                      <td>
                        {r.claim_status ? COVERAGE[r.claim_status] : '—'}
                        {r.claim_status && !r.has_review ? (
                          <p className="text-xs text-muted">sem parecer</p>
                        ) : null}
                      </td>
                      <td
                        className={cn('tabular text-right', late && 'font-semibold text-critical')}
                      >
                        {late ? 'Vencido ' : 'Até '}
                        {formatDateTime(r.due_at)}
                        <p className="text-xs font-normal text-muted">
                          {Math.min(r.pct, 100)}% do prazo
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      <Panel title="Ordens de serviço em andamento">
        {orders.data?.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma OS em andamento.</p>
        ) : null}
        <ul className="flex flex-col gap-2 text-sm">
          {orders.data?.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3">
              <strong className="tabular">{o.number}</strong>
              <span>{OS_TYPE[o.type]}</span>
              <span className="text-muted">{OS_STATUS[o.status]}</span>
              {o.tickets ? (
                <TicketLink id={o.tickets.id} number={o.tickets.protocol_number} />
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// /garantias
// ---------------------------------------------------------------------------
export function GarantiasPage() {
  const { orgId } = useOrg();
  const [status, setStatus] = useState('abertas');
  const claims = useQuery({
    queryKey: ['claims-list', orgId, status],
    queryFn: async () => {
      let q = db()
        .from('warranty_claims')
        .select(
          'id, coverage_status, contract_status, pending_items, claimed_at, decided_at, tickets(id, protocol_number, title, priority)',
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      q =
        status === 'abertas'
          ? q.in('coverage_status', ['em_analise', 'pendente_info'])
          : q.eq('coverage_status', status);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <Page>
      <PageHeader
        title="Garantias"
        description="Solicitações e cobertura. Pendências são informativas e nunca geram negativa automática; a decisão é sempre de uma pessoa com alçada."
      />
      <SelectField
        label="Situação"
        wrapperClassName="max-w-xs"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="abertas">Em aberto</option>
        {Object.entries(COVERAGE).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      {claims.isLoading ? <Loading /> : null}
      {claims.error ? <ErrorState error={claims.error} onRetry={() => claims.refetch()} /> : null}
      {claims.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma solicitação nesta situação.</p>
      ) : null}
      {claims.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Protocolo</th>
                <th>Assunto</th>
                <th>Cobertura</th>
                <th>Pendências</th>
                <th>Contratual</th>
                <th className="text-right">Reclamação</th>
              </tr>
            </thead>
            <tbody>
              {claims.data.map((c) => {
                const pend = ((c.pending_items ?? []) as unknown as { resolved: boolean }[]).filter(
                  (i) => !i.resolved,
                ).length;
                return (
                  <tr key={c.id}>
                    <td>
                      {c.tickets ? (
                        <TicketLink id={c.tickets.id} number={c.tickets.protocol_number} />
                      ) : null}
                    </td>
                    <td>{c.tickets?.title}</td>
                    <td>{COVERAGE[c.coverage_status]}</td>
                    <td className="tabular">{pend || '—'}</td>
                    <td className="text-xs">{CONTRACT[c.contract_status]}</td>
                    <td className="tabular text-right">{formatDateTime(c.claimed_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// /visitas — agenda; o técnico vê as suas e registra presença e relatório
// ---------------------------------------------------------------------------
export function VisitasPage() {
  const { orgId } = useOrg();
  const [past, setPast] = useState(false);
  const actions = useVisitActions();
  const [closing, setClosing] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const visits = useQuery({
    queryKey: ['visits', orgId, past],
    queryFn: async () => {
      let q = db()
        .from('service_visits')
        .select(
          'id, status, scheduled_start, scheduled_end, outcome, report, required_qualifications, checkin_at, checkout_at, technician:technicians(profile:profiles(full_name)), service_orders(number, type, description), tickets(id, protocol_number, title)',
        )
        .eq('organization_id', orgId)
        .order('scheduled_start', { ascending: !past })
        .limit(100);
      q = past
        ? q.in('status', ['concluida', 'nao_realizada', 'cancelada'])
        : q.in('status', ['agendada', 'em_andamento']);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Visitas"
        description="Agenda de visitas técnicas. Só técnicos com qualificação vigente (ex.: NR10) são agendados."
        actions={
          <Button variant="quiet" onClick={() => setPast((v) => !v)}>
            {past ? 'Ver próximas' : 'Ver realizadas'}
          </Button>
        }
      />
      <FormError error={error} />
      {visits.isLoading ? <Loading /> : null}
      {visits.error ? <ErrorState error={visits.error} onRetry={() => visits.refetch()} /> : null}
      {visits.data?.length === 0 ? <p className="text-sm text-muted">Nenhuma visita.</p> : null}
      <ul className="flex flex-col gap-3">
        {visits.data?.map((v) => (
          <li key={v.id} className="rounded-panel border border-line p-4 text-sm">
            <p className="flex flex-wrap items-center gap-3">
              <strong className="tabular">{formatDateTime(v.scheduled_start)}</strong>
              <span className="text-muted">até {formatDateTime(v.scheduled_end)}</span>
              <span>{VISIT_STATUS[v.status]}</span>
              {v.tickets ? (
                <TicketLink id={v.tickets.id} number={v.tickets.protocol_number} />
              ) : null}
            </p>
            <p className="mt-1">
              {v.service_orders?.number} · {OS_TYPE[v.service_orders?.type ?? ''] ?? ''} ·{' '}
              {v.technician?.profile?.full_name} · exige{' '}
              {v.required_qualifications.join(', ') || '—'}
            </p>
            <p className="mt-1 text-muted">{v.service_orders?.description}</p>
            {v.report ? (
              <p className="mt-2 rounded-control bg-sunken px-3 py-2">
                <strong>{VISIT_OUTCOME[v.outcome ?? ''] ?? ''}:</strong> {v.report}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-2">
              {v.status === 'agendada' ? (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => actions.checkIn.mutateAsync(v.id).catch(setError)}
                >
                  Registrar chegada
                </Button>
              ) : null}
              {v.status === 'em_andamento' && closing !== v.id ? (
                <Button size="sm" variant="primary" onClick={() => setClosing(v.id)}>
                  Registrar saída e relatório
                </Button>
              ) : null}
              {['agendada', 'em_andamento'].includes(v.status) ? (
                <Button size="sm" variant="quiet" onClick={() => setCancelling(v.id)}>
                  Não realizada / cancelar
                </Button>
              ) : null}
            </div>
            {closing === v.id ? (
              <form
                className="mt-3 flex flex-col gap-3"
                onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  setError(null);
                  try {
                    await actions.checkOut.mutateAsync({
                      visit: v.id,
                      report: String(f.get('report')),
                      outcome: String(f.get('outcome')),
                    });
                    setClosing(null);
                  } catch (err) {
                    setError(err);
                  }
                }}
              >
                <SelectField name="outcome" label="Resultado">
                  {Object.entries(VISIT_OUTCOME).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </SelectField>
                <TextAreaField
                  name="report"
                  label="Relatório da visita"
                  required
                  minLength={20}
                  rows={4}
                />
                <div className="flex gap-2">
                  <Button type="submit" variant="primary">
                    Concluir visita
                  </Button>
                  <Button type="button" variant="quiet" onClick={() => setClosing(null)}>
                    Cancelar
                  </Button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {cancelling ? (
        <ReasonDialog
          title="Visita não realizada"
          label="Motivo"
          confirmLabel="Registrar"
          onConfirm={(reason) =>
            actions.cancel.mutateAsync({ visit: cancelling, status: 'nao_realizada', reason })
          }
          onClose={() => setCancelling(null)}
        />
      ) : null}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// /rma
// ---------------------------------------------------------------------------
export function RmaPage() {
  const { orgId } = useOrg();
  const rmas = useQuery({
    queryKey: ['rma-list', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('rma_cases')
        .select(
          'id, rma_number, status, tracking_code, logistics_cost_brl, created_at, updated_at, tickets(id, protocol_number, title)',
        )
        .eq('organization_id', orgId)
        .order('updated_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <Page>
      <PageHeader
        title="RMA"
        description="Retornos autorizados por decisão registrada. As etapas são avançadas no protocolo; o recebimento exige fotos."
      />
      {rmas.isLoading ? <Loading /> : null}
      {rmas.error ? <ErrorState error={rmas.error} onRetry={() => rmas.refetch()} /> : null}
      {rmas.data?.length === 0 ? <p className="text-sm text-muted">Nenhum RMA.</p> : null}
      {rmas.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>RMA</th>
                <th>Protocolo</th>
                <th>Etapa</th>
                <th>Rastreio</th>
                <th className="text-right">Frete</th>
                <th className="text-right">Atualizado</th>
              </tr>
            </thead>
            <tbody>
              {rmas.data.map((r) => (
                <tr key={r.id}>
                  <td className="tabular font-semibold">{r.rma_number}</td>
                  <td>
                    {r.tickets ? (
                      <TicketLink id={r.tickets.id} number={r.tickets.protocol_number} />
                    ) : null}
                  </td>
                  <td>{RMA_STATUS[r.status]}</td>
                  <td>{r.tracking_code ?? '—'}</td>
                  <td className="tabular text-right">{brl(r.logistics_cost_brl)}</td>
                  <td className="tabular text-right">{formatDateTime(r.updated_at)}</td>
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
// /tecnicos
// ---------------------------------------------------------------------------
export function TecnicosPage() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const techs = useTechnicians(false);
  const staff = useStaffDirectory();
  const [editing, setEditing] = useState<string | 'novo' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: async (a: {
      profile: string;
      qualifications: Record<string, string>;
      regions: string[];
      specialties: string[];
      active: boolean;
      notes: string;
    }) => {
      const { error } = await db().rpc('technician_save', {
        p_org: orgId,
        p_profile: a.profile,
        p_qualifications: a.qualifications,
        p_regions: a.regions,
        p_specialties: a.specialties,
        p_active: a.active,
        p_notes: a.notes,
      });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['technicians'] }),
  });
  const today = new Date().toISOString().slice(0, 10);
  const current = techs.data?.find((t) => t.id === editing);

  return (
    <Page>
      <PageHeader
        title="Técnicos"
        description="Qualificações com validade (NR10, NR10-SEP, NR35…), regiões e especialidades. Qualificação vencida impede o agendamento."
        actions={
          can('visit.manage') && editing === null ? (
            <Button variant="primary" onClick={() => setEditing('novo')}>
              Cadastrar técnico
            </Button>
          ) : null
        }
      />
      {techs.isLoading ? <Loading /> : null}
      {techs.error ? <ErrorState error={techs.error} onRetry={() => techs.refetch()} /> : null}
      {editing !== null ? (
        <Panel title={current ? `Editar ${current.profile?.full_name}` : 'Novo técnico'}>
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setError(null);
              const qualifications: Record<string, string> = {};
              for (const line of String(f.get('qualifications') ?? '').split('\n')) {
                const [code, date] = line.split(/[:=]/).map((x) => x?.trim());
                if (code && date) qualifications[code.toUpperCase()] = date;
              }
              const list = (k: string) =>
                String(f.get(k) ?? '')
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean);
              try {
                await save.mutateAsync({
                  profile: current?.profile_id ?? String(f.get('profile')),
                  qualifications,
                  regions: list('regions').map((x) => x.toUpperCase()),
                  specialties: list('specialties').map((x) => x.toLowerCase()),
                  active: f.get('active') === 'on',
                  notes: String(f.get('notes') ?? ''),
                });
                setEditing(null);
              } catch (err) {
                setError(err);
              }
            }}
          >
            {!current ? (
              <SelectField name="profile" label="Pessoa" required defaultValue="">
                <option value="" disabled>
                  Escolha um membro da equipe
                </option>
                {staff.data?.map((p) => (
                  <option key={p.profile_id} value={p.profile_id}>
                    {p.full_name}
                  </option>
                ))}
              </SelectField>
            ) : null}
            <TextAreaField
              name="qualifications"
              label="Qualificações e validade"
              hint="Uma por linha: NR10: 2027-05-01"
              rows={3}
              defaultValue={Object.entries(current?.qualifications ?? {})
                .map(([k, v]) => `${k}: ${v}`)
                .join('\n')}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                name="regions"
                label="Regiões (UF)"
                hint="Separe por vírgula"
                defaultValue={current?.regions.join(', ')}
              />
              <TextField
                name="specialties"
                label="Especialidades"
                hint="ac, dc, split, inversor, bess, outro"
                defaultValue={current?.specialties.join(', ')}
              />
            </div>
            <TextField name="notes" label="Observações" defaultValue={current?.notes ?? ''} />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="active"
                defaultChecked={current?.active ?? true}
                className="size-4"
              />{' '}
              Ativo
            </label>
            <FormError error={error} />
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={save.isPending}>
                Salvar
              </Button>
              <Button type="button" variant="quiet" onClick={() => setEditing(null)}>
                Cancelar
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}
      {techs.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhum técnico cadastrado.</p>
      ) : null}
      {techs.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Técnico</th>
                <th>Qualificações</th>
                <th>Regiões</th>
                <th>Especialidades</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {techs.data.map((t) => (
                <tr key={t.id} className={cn(!t.active && 'text-muted')}>
                  <td>
                    {t.profile?.full_name}
                    {!t.active ? ' (inativo)' : ''}
                  </td>
                  <td>
                    <ul>
                      {Object.entries(t.qualifications).map(([k, v]) => (
                        <li
                          key={k}
                          className={cn('tabular', v < today && 'font-semibold text-critical')}
                        >
                          {k}: {new Date(v + 'T12:00:00').toLocaleDateString('pt-BR')}
                          {v < today ? ' (vencida)' : ''}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td>{t.regions.join(', ') || '—'}</td>
                  <td>{t.specialties.join(', ').toUpperCase() || '—'}</td>
                  <td className="text-right">
                    {can('visit.manage') ? (
                      <Button size="sm" variant="quiet" onClick={() => setEditing(t.id)}>
                        Editar
                      </Button>
                    ) : null}
                  </td>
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
// /automacoes
// ---------------------------------------------------------------------------
const AUTOMATION_HELP: Record<string, string> = {
  lembrete_pendencia:
    'Envia ao cliente um lembrete quando há evidência pedida e nenhuma mensagem há X horas. Só sai em conversa atendida pela IA; com pessoa no atendimento, fica registrado como ignorado.',
  escalonamento_critico:
    'Escalona protocolos críticos sem nenhuma ação humana depois de X minutos, seguindo a cadeia de escalonamento do setor.',
};

export function AutomacoesPage() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{
    id: string;
    active: boolean;
    params: Record<string, unknown>;
  } | null>(null);
  const rules = useQuery({
    queryKey: ['automation-rules', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('automation_rules')
        .select(
          'id, code, name, kind, params, active, max_runs_per_ticket, min_interval_minutes, paused_reason, updated_at',
        )
        .eq('organization_id', orgId)
        .order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
  const runs = useQuery({
    queryKey: ['automation-runs', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('automation_runs')
        .select(
          'id, status, result, created_at, automation_rules(name), tickets(id, protocol_number)',
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
  const update = useMutation({
    mutationFn: async (a: {
      id: string;
      active: boolean;
      params: Record<string, unknown>;
      reason: string;
    }) => {
      const { error } = await db().rpc('automation_rule_update', {
        p_rule: a.id,
        p_active: a.active,
        p_params: a.params as never,
        p_max_runs: null as never,
        p_min_interval: null as never,
        p_reason: a.reason,
      });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['automation-rules'] }),
  });

  return (
    <Page>
      <PageHeader
        title="Automações"
        description="Regras com histórico, pausa e limites por protocolo. Toda alteração pede motivo e fica auditada."
      />
      {rules.isLoading ? <Loading /> : null}
      {rules.error ? <ErrorState error={rules.error} onRetry={() => rules.refetch()} /> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {rules.data?.map((r) => {
          const p = (r.params ?? {}) as Record<string, unknown>;
          return (
            <Panel key={r.id} title={r.name}>
              <p className="text-sm text-muted">{AUTOMATION_HELP[r.kind]}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <dt className="text-muted">Situação</dt>
                <dd className={cn('font-semibold', !r.active && 'text-attention')}>
                  {r.active ? 'Ativa' : `Pausada${r.paused_reason ? ` (${r.paused_reason})` : ''}`}
                </dd>
                {r.kind === 'lembrete_pendencia' ? (
                  <>
                    <dt className="text-muted">Sem resposta há</dt>
                    <dd className="tabular">{String(p.horas_sem_resposta)} h</dd>
                  </>
                ) : (
                  <>
                    <dt className="text-muted">Sem ação humana há</dt>
                    <dd className="tabular">{String(p.minutos_sem_acao)} min</dd>
                  </>
                )}
                <dt className="text-muted">Limite por protocolo</dt>
                <dd className="tabular">
                  {r.max_runs_per_ticket} execuções, intervalo mínimo {r.min_interval_minutes} min
                </dd>
              </dl>
              {r.kind === 'lembrete_pendencia' ? (
                <p className="mt-2 rounded-control bg-sunken px-3 py-2 text-sm">
                  {String(p.mensagem)}
                </p>
              ) : null}
              {can('automation.manage') ? (
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    variant={r.active ? 'secondary' : 'primary'}
                    onClick={() => setEditing({ id: r.id, active: !r.active, params: p })}
                  >
                    {r.active ? 'Pausar' : 'Ativar'}
                  </Button>
                </div>
              ) : null}
            </Panel>
          );
        })}
      </div>

      <Panel title="Execuções recentes">
        {runs.data?.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma execução ainda.</p>
        ) : null}
        {runs.data?.length ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Regra</th>
                  <th>Protocolo</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                {runs.data.map((x) => (
                  <tr key={x.id}>
                    <td className="tabular">{formatDateTime(x.created_at)}</td>
                    <td>{x.automation_rules?.name}</td>
                    <td>
                      {x.tickets ? (
                        <TicketLink id={x.tickets.id} number={x.tickets.protocol_number} />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {x.status === 'executada'
                        ? 'Executada'
                        : x.status === 'ignorada'
                          ? 'Ignorada'
                          : 'Falha'}
                      {(x.result as { motivo?: string })?.motivo ? (
                        <span className="text-xs text-muted">
                          {' '}
                          — {(x.result as { motivo?: string }).motivo}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      {editing ? (
        <ReasonDialog
          title={editing.active ? 'Ativar automação' : 'Pausar automação'}
          description={
            editing.active
              ? 'A regra passa a agir sozinha dentro dos limites configurados.'
              : 'Nenhuma nova execução acontece até reativar.'
          }
          label="Motivo"
          confirmLabel={editing.active ? 'Ativar' : 'Pausar'}
          onConfirm={(reason) => update.mutateAsync({ ...editing, reason })}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Page>
  );
}
