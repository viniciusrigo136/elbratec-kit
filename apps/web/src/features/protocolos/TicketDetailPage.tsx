import { useMemo, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, Lock } from 'lucide-react';
import {
  CLASSIFICATION_LABEL,
  PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
  type Classification,
  type Priority,
  type TicketStatus,
} from '@elbratec/shared';
import { Page, Loading, ErrorState, Panel } from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark } from '@/components/ui/PriorityMark';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { Button } from '@/components/ui/Button';
import { Busbar, type BusbarEvent } from '@/components/ui/Busbar';
import { useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useStaffDirectory, useTicket, useTicketDeadlines, useTicketEvents } from './queries';
import { AssignDialog, ChangeStatusDialog, NoteForm, PriorityDialog } from './actions';
import { Attachments } from './Attachments';

const ACTOR = { human: '', ai: 'IA', system: 'Sistema', customer: 'Cliente' } as const;
const CHANNEL = {
  whatsapp: 'WhatsApp',
  portal: 'Portal',
  interno: 'Registro interno',
  telefone: 'Telefone',
  email: 'E-mail',
} as const;

type EventRow = NonNullable<ReturnType<typeof useTicketEvents>['data']>[number];

function describe(e: EventRow, names: Map<string, string>): Pick<BusbarEvent, 'title' | 'detail'> {
  const st = (v: string | null) => (v ? (TICKET_STATUS_LABEL[v as TicketStatus] ?? v) : '');
  switch (e.type) {
    case 'aberto':
      return {
        title: 'Protocolo aberto',
        detail: [
          CHANNEL[(e.payload as { channel?: keyof typeof CHANNEL })?.channel ?? 'interno'],
          (e.payload as { priority?: string })?.priority === 'critica'
            ? 'prioridade crítica'
            : null,
        ]
          .filter(Boolean)
          .join(', '),
      };
    case 'status':
      return {
        title: st(e.to_value),
        detail: e.reason
          ? `Saiu de ${st(e.from_value)}. Motivo: ${e.reason}`
          : `Saiu de ${st(e.from_value)}`,
      };
    case 'prioridade':
      return {
        title: `Prioridade ${PRIORITY_LABEL[e.to_value as Priority]?.toLowerCase() ?? e.to_value}`,
        detail: e.reason ? `Motivo: ${e.reason}` : undefined,
      };
    case 'atribuicao':
      return {
        title: e.to_value
          ? `Atribuído a ${names.get(e.to_value) ?? 'membro da equipe'}`
          : 'Devolvido para a fila',
        detail: e.reason ?? undefined,
      };
    case 'nota':
      return { title: 'Anotação interna', detail: e.reason ?? undefined };
    case 'anexo':
      return { title: 'Arquivo anexado', detail: e.to_value ?? undefined };
    case 'classificacao':
      return {
        title: `Classificação ${CLASSIFICATION_LABEL[e.to_value as Classification] ?? e.to_value}`,
      };
    case 'setor':
      return { title: 'Setor alterado' };
    case 'vinculo':
      return { title: 'Protocolo relacionado' };
    default:
      return { title: 'Dados atualizados' };
  }
}

export function TicketDetailPage() {
  const { ticketId } = useParams({ strict: false }) as { ticketId: string };
  const { can } = useOrg();
  const ticket = useTicket(ticketId);
  const events = useTicketEvents(ticketId);
  const deadlines = useTicketDeadlines(ticketId);
  const staff = useStaffDirectory();
  const [dialog, setDialog] = useState<'status' | 'priority' | 'assign' | null>(null);

  const names = useMemo(
    () => new Map((staff.data ?? []).map((s) => [s.profile_id, s.full_name])),
    [staff.data],
  );
  const timeline = useMemo<BusbarEvent[]>(() => {
    const list = events.data ?? [];
    return list.map((e, i) => ({
      id: String(e.id),
      ...describe(e, names),
      at: e.occurred_at,
      actor:
        e.actor_kind === 'human'
          ? (e.actor?.full_name ?? undefined)
          : ACTOR[e.actor_kind as keyof typeof ACTOR],
      state:
        e.type === 'risco' ||
        (e.type === 'prioridade' && e.to_value === 'critica') ||
        (e.type === 'aberto' && (e.payload as { priority?: string })?.priority === 'critica')
          ? 'critical'
          : i === list.length - 1
            ? 'current'
            : 'done',
    }));
  }, [events.data, names]);

  if (ticket.isLoading)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (ticket.error)
    return (
      <Page>
        <ErrorState error={ticket.error} onRetry={() => ticket.refetch()} />
      </Page>
    );
  const t = ticket.data;
  if (!t) {
    return (
      <Page>
        <h1 className="text-2xl font-semibold">Protocolo não encontrado</h1>
        <p className="text-muted">Ele não existe ou está fora do seu acesso.</p>
      </Page>
    );
  }
  const now = Date.now();

  return (
    <Page>
      <Link
        to="/protocolos"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Protocolos
      </Link>

      <header className="flex flex-col gap-3">
        <Plate value={t.protocol_number} label="Protocolo" size="lg" />
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusLabel status={t.status} />
          <PriorityMark priority={t.priority as Priority} />
          {t.priority_locked ? (
            <span className="inline-flex items-center gap-1 text-xs text-critical">
              <Lock aria-hidden="true" className="size-3.5" /> Travada por risco
            </span>
          ) : null}
          <span className="text-muted">
            {CLASSIFICATION_LABEL[t.classification as Classification]}, {t.departments?.name}
          </span>
          <span className="text-muted">Responsável: {t.assigned?.full_name ?? 'ninguém'}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('ticket.status') || can('ticket.close') ? (
            <Button variant="primary" onClick={() => setDialog('status')}>
              Mudar status
            </Button>
          ) : null}
          {can('ticket.status') ? (
            <Button onClick={() => setDialog('priority')}>Prioridade</Button>
          ) : null}
          {can('ticket.assign') ? (
            <Button onClick={() => setDialog('assign')}>Atribuir</Button>
          ) : null}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Descrição">
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
              {t.description || 'Sem descrição.'}
            </p>
            <p className="tabular mt-3 text-xs text-muted">
              Primeira manifestação do cliente: {formatDateTime(t.first_manifestation_at)}, por{' '}
              {CHANNEL[t.channel as keyof typeof CHANNEL]}
            </p>
          </Panel>
          <Panel title="Linha do tempo">
            {events.isLoading ? (
              <Loading />
            ) : (
              <Busbar events={timeline} label="Histórico do protocolo" />
            )}
          </Panel>
          {can('ticket.write') ? (
            <Panel>
              <NoteForm ticketId={t.id} />
            </Panel>
          ) : null}
        </div>

        <div className="flex flex-col gap-6">
          <Panel title="Prazos internos">
            {deadlines.data?.length === 0 ? (
              <p className="text-sm text-muted">
                Sem metas de SLA configuradas para esta prioridade.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {deadlines.data?.map((d) => {
                  const late = !d.met_at && new Date(d.due_at).getTime() < now;
                  return (
                    <li
                      key={d.id}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-control px-3 py-2 text-sm',
                        late ? 'bg-critical-tint' : 'bg-sunken',
                      )}
                    >
                      <span>
                        {d.label}
                        {d.kind === 'legal' ? (
                          <span className="text-xs text-muted"> (prazo legal)</span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          'tabular text-right text-xs',
                          late
                            ? 'font-semibold text-critical'
                            : d.met_at
                              ? 'text-muted'
                              : 'font-semibold',
                        )}
                      >
                        {d.met_at
                          ? `Cumprido ${formatDateTime(d.met_at)}`
                          : `${late ? 'Atrasado desde' : 'Até'} ${formatDateTime(d.due_at)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Cliente">
            {t.customers ? (
              <dl className="flex flex-col gap-1 text-sm">
                <dt className="sr-only">Nome</dt>
                <dd>
                  <Link
                    to="/clientes/$customerId"
                    params={{ customerId: t.customers.id }}
                    className="font-medium hover:underline"
                  >
                    {t.customers.legal_name}
                  </Link>
                </dd>
                <dd className="text-muted">
                  {[t.customers.city, t.customers.state].filter(Boolean).join('/')}
                </dd>
                {t.customer_contacts ? (
                  <dd className="text-muted">Contato: {t.customer_contacts.name}</dd>
                ) : null}
              </dl>
            ) : (
              <p className="text-sm text-muted">Nenhum cliente vinculado ainda.</p>
            )}
          </Panel>
          <Panel title="Equipamento">
            {t.equipment ? (
              <div className="flex flex-col gap-2 text-sm">
                <Link
                  to="/equipamentos/$equipmentId"
                  params={{ equipmentId: t.equipment.id }}
                  className="self-start rounded-plate"
                >
                  <Plate value={t.equipment.serial_number} label="Número de série" size="sm" />
                </Link>
                <span>{t.equipment.product_models?.commercial_name}</span>
                <span className="text-muted">
                  Firmware: {t.equipment.firmware_version ?? 'não informado'}
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted">Nenhum equipamento vinculado.</p>
            )}
          </Panel>
          <Panel title="Arquivos">
            <Attachments ticketId={t.id} />
          </Panel>
        </div>
      </div>

      <ChangeStatusDialog
        ticketId={t.id}
        status={t.status}
        open={dialog === 'status'}
        onOpenChange={(v) => setDialog(v ? 'status' : null)}
      />
      <PriorityDialog
        ticketId={t.id}
        priority={t.priority as Priority}
        locked={t.priority_locked}
        open={dialog === 'priority'}
        onOpenChange={(v) => setDialog(v ? 'priority' : null)}
      />
      <AssignDialog
        ticketId={t.id}
        current={t.assigned_to}
        open={dialog === 'assign'}
        onOpenChange={(v) => setDialog(v ? 'assign' : null)}
      />
    </Page>
  );
}
