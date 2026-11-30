import { useState, type FormEvent, type ReactNode } from 'react';
import { CircleCheck, CircleDashed, PenLine, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Panel, FormError, Loading } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useAttachments } from '@/features/protocolos/queries';
import {
  CONTRACT,
  COVERAGE,
  COVERAGE_KINDS,
  DECISION_KIND,
  OS_STATUS,
  OS_TYPE,
  RELATIONSHIP,
  REVIEW_CONCLUSION,
  RMA_NEXT,
  RMA_STATUS,
  VISIT_STATUS,
  brl,
  decisionPermission,
} from './model';
import {
  useDecisions,
  useTechnicalReviews,
  useTechnicians,
  useTicketAssistance,
  useTicketClaims,
  useWarrantyActions,
  type Decision,
} from './queries';

/** Garantia e assistência do protocolo: solicitação, parecer, decisões (com comunicação) e OS/visitas/RMA. */
export function TicketGarantia({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  return (
    <>
      {can('warranty.read') ? <WarrantyPanel ticketId={ticketId} open={open} /> : null}
      <ReviewPanel ticketId={ticketId} open={open} />
      <DecisionsPanel ticketId={ticketId} open={open} />
      <AssistancePanel ticketId={ticketId} open={open} />
    </>
  );
}

function Badge({ children, tone }: { children: ReactNode; tone: 'ok' | 'warn' | 'bad' | 'muted' }) {
  return (
    <span
      className={cn(
        'rounded-[4px] border px-1.5 text-xs font-semibold',
        tone === 'ok' && 'border-brand text-brand',
        tone === 'warn' && 'border-attention text-attention',
        tone === 'bad' && 'border-critical text-critical',
        tone === 'muted' && 'border-line text-muted',
      )}
    >
      {children}
    </span>
  );
}

const coverageTone = (s: string) =>
  s === 'coberta'
    ? 'ok'
    : s === 'nao_coberta'
      ? 'bad'
      : s === 'cancelada'
        ? 'muted'
        : ('warn' as const);

// ---------------------------------------------------------------------------
// Garantia
// ---------------------------------------------------------------------------
function WarrantyPanel({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  const claims = useTicketClaims(ticketId);
  const actions = useWarrantyActions(ticketId);
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const current = claims.data?.[0];
  const isOpen = current && ['em_analise', 'pendente_info'].includes(current.coverage_status);

  const datesForm = (
    onSubmit: (v: {
      purchase: string | null;
      install: string | null;
      relationship: string;
    }) => Promise<unknown>,
  ) => (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError(null);
        try {
          await onSubmit({
            purchase: String(f.get('purchase') || '') || null,
            install: String(f.get('install') || '') || null,
            relationship: String(f.get('relationship')),
          });
          setEditing(false);
        } catch (err) {
          setError(err);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          name="purchase"
          type="date"
          label="Data da compra"
          defaultValue={current?.purchase_date ?? ''}
        />
        <TextField
          name="install"
          type="date"
          label="Data da instalação"
          defaultValue={current?.install_date ?? ''}
        />
        <SelectField
          name="relationship"
          label="Relação de consumo"
          defaultValue={current?.consumer_relationship ?? 'a_definir'}
        >
          {Object.entries(RELATIONSHIP).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
      </div>
      <FormError error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">
          {current && isOpen ? 'Salvar dados' : 'Abrir solicitação de garantia'}
        </Button>
        <Button type="button" variant="quiet" onClick={() => setEditing(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );

  return (
    <Panel
      title="Garantia"
      actions={
        open && can('ticket.write') && !isOpen && !editing ? (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            <ShieldCheck aria-hidden="true" className="size-4" /> Solicitar garantia
          </Button>
        ) : null
      }
    >
      {claims.isLoading ? <Loading /> : null}
      {!current && !editing && !claims.isLoading ? (
        <p className="text-sm text-muted">Nenhuma solicitação de garantia neste protocolo.</p>
      ) : null}
      {current ? (
        <div className="flex flex-col gap-3 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone={coverageTone(current.coverage_status)}>
              {COVERAGE[current.coverage_status]}
            </Badge>
            <span className="text-muted">
              Reclamação em {formatDateTime(current.claimed_at)} ·{' '}
              {RELATIONSHIP[current.consumer_relationship]}
            </span>
          </p>
          <p className={cn(current.contract_status === 'fora_do_prazo' && 'font-semibold')}>
            {CONTRACT[current.contract_status]}
            {current.contract_until
              ? ` (até ${new Date(current.contract_until + 'T12:00:00').toLocaleDateString('pt-BR')}, ${current.policy?.name ?? ''})`
              : ''}
          </p>
          {isOpen ? (
            <div>
              <p className="text-xs font-semibold text-muted">
                Pendências (informativas: não geram negativa automática)
              </p>
              <ul className="mt-1 flex flex-col gap-1">
                {current.pending_items.map((i) => (
                  <li key={i.code} className="flex items-center gap-2">
                    {i.resolved ? (
                      <CircleCheck aria-hidden="true" className="size-4 text-brand" />
                    ) : (
                      <CircleDashed aria-hidden="true" className="size-4 text-attention" />
                    )}
                    <span className={cn(i.resolved && 'text-muted')}>{i.label}</span>
                    <span className="sr-only">{i.resolved ? 'ok' : 'pendente'}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {current.cancel_reason ? (
            <p className="text-muted">Cancelada: {current.cancel_reason}</p>
          ) : null}
          {isOpen && open ? (
            <div className="flex flex-wrap gap-2">
              {can('ticket.write') && !editing ? (
                <Button size="sm" onClick={() => setEditing(true)}>
                  Editar dados
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="quiet"
                disabled={actions.refreshClaim.isPending}
                onClick={() => actions.refreshClaim.mutate(current.id)}
              >
                Reavaliar pendências
              </Button>
              {can('warranty.decide') ? (
                <Button size="sm" variant="quiet" onClick={() => setCancelling(true)}>
                  Cancelar solicitação
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {editing
        ? datesForm((v) =>
            current && isOpen
              ? actions.updateClaim.mutateAsync({ claim: current.id, ...v })
              : actions.openClaim.mutateAsync(v),
          )
        : null}
      {cancelling && current ? (
        <ReasonDialog
          title="Cancelar a solicitação de garantia"
          label="Motivo"
          confirmLabel="Cancelar solicitação"
          onConfirm={(reason) => actions.cancelClaim.mutateAsync({ claim: current.id, reason })}
          onClose={() => setCancelling(false)}
        />
      ) : null}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Parecer técnico (assinado, imutável)
// ---------------------------------------------------------------------------
function ReviewPanel({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  const reviews = useTechnicalReviews(ticketId);
  const files = useAttachments(ticketId);
  const actions = useWarrantyActions(ticketId);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [showAll, setShowAll] = useState(false);
  const list = reviews.data ?? [];
  const shown = showAll ? list : list.slice(0, 1);
  const clean = (files.data ?? []).filter((f) => f.scan_status === 'limpo');

  return (
    <Panel
      title="Parecer técnico"
      actions={
        open && can('review.sign') && !writing ? (
          <Button size="sm" variant="secondary" onClick={() => setWriting(true)}>
            <PenLine aria-hidden="true" className="size-4" />{' '}
            {list.length ? 'Nova revisão' : 'Assinar parecer'}
          </Button>
        ) : null
      }
    >
      {list.length === 0 && !writing ? (
        <p className="text-sm text-muted">Nenhum parecer assinado.</p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {shown.map((r) => (
          <li key={r.id} className="rounded-control border border-line p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <strong>{REVIEW_CONCLUSION[r.conclusion] ?? r.conclusion}</strong>
              {r.supersedes_id ? <Badge tone="muted">substitui a revisão anterior</Badge> : null}
              <span className="tabular ml-auto text-xs text-muted">
                Revisão {r.revision} · {r.author?.full_name} · assinado em{' '}
                {formatDateTime(r.signed_at)}
              </span>
            </p>
            <p className="mt-1 whitespace-pre-wrap">{r.justification}</p>
            <p className="mt-1 text-xs">Próxima ação: {r.next_action}</p>
            {r.evidence_ids.length ? (
              <p className="mt-1 text-xs text-muted">
                {r.evidence_ids.length} evidência(s) vinculada(s)
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {list.length > 1 ? (
        <Button size="sm" variant="quiet" className="mt-2" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Mostrar só a revisão vigente' : `Ver as ${list.length} revisões`}
        </Button>
      ) : null}
      {writing ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setError(null);
            try {
              await actions.signReview.mutateAsync({
                conclusion: String(f.get('conclusion')),
                justification: String(f.get('justification')),
                next: String(f.get('next')),
                evidence: f.getAll('evidence').map(String),
              });
              setWriting(false);
            } catch (err) {
              setError(err);
            }
          }}
        >
          <SelectField name="conclusion" label="Conclusão" required defaultValue="">
            <option value="" disabled>
              Escolha
            </option>
            {Object.entries(REVIEW_CONCLUSION).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
          <TextAreaField
            name="justification"
            label="Justificativa técnica"
            hint="Mínimo de 20 caracteres. Instalação ou dano externo exigem evidência vinculada."
            required
            minLength={20}
            rows={4}
          />
          <TextField name="next" label="Próxima ação" required />
          {clean.length ? (
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend className="mb-1 text-sm font-medium">
                Evidências (arquivos verificados)
              </legend>
              {clean.map((a) => (
                <label key={a.id} className="flex items-center gap-2">
                  <input type="checkbox" name="evidence" value={a.id} className="size-4" />
                  {a.file_name}
                </label>
              ))}
            </fieldset>
          ) : null}
          <p className="text-xs text-muted">
            O parecer assinado não pode ser alterado: correções viram nova revisão.
          </p>
          <FormError error={error} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={actions.signReview.isPending}>
              Assinar parecer
            </Button>
            <Button type="button" variant="quiet" onClick={() => setWriting(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Decisões com alçada + comunicação ao cliente
// ---------------------------------------------------------------------------
function DecisionsPanel({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  const decisions = useDecisions(ticketId);
  const actions = useWarrantyActions(ticketId);
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState('');
  const [error, setError] = useState<unknown>(null);
  const allowedKinds = Object.keys(DECISION_KIND).filter((k) => can(decisionPermission(k)));

  return (
    <Panel
      title="Decisões"
      actions={
        open && allowedKinds.length && !writing ? (
          <Button size="sm" variant="secondary" onClick={() => setWriting(true)}>
            Registrar decisão
          </Button>
        ) : null
      }
    >
      {decisions.data?.length === 0 && !writing ? (
        <p className="text-sm text-muted">Nenhuma decisão registrada.</p>
      ) : null}
      {writing ? (
        <form
          className="mb-4 flex flex-col gap-3"
          onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setError(null);
            try {
              await actions.decide.mutateAsync({
                kind,
                justification: String(f.get('justification')),
                value: Number(String(f.get('value') || '0').replace(',', '.')),
              });
              setWriting(false);
              setKind('');
            } catch (err) {
              setError(err);
            }
          }}
        >
          <SelectField
            name="kind"
            label="Decisão"
            required
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="" disabled>
              Escolha
            </option>
            {allowedKinds.map((k) => (
              <option key={k} value={k}>
                {DECISION_KIND[k]}
              </option>
            ))}
          </SelectField>
          {COVERAGE_KINDS.has(kind) ? (
            <p className="text-xs text-muted">
              Decisão de cobertura: usa o parecer técnico vigente e a solicitação de garantia
              aberta.
            </p>
          ) : null}
          <TextField
            name="value"
            label="Valor (R$)"
            inputMode="decimal"
            defaultValue="0"
            hint="Custo autorizado. O banco recusa valores acima da sua alçada."
          />
          <TextAreaField
            name="justification"
            label="Justificativa"
            required
            minLength={10}
            rows={3}
          />
          <FormError error={error} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={!kind || actions.decide.isPending}>
              Registrar decisão
            </Button>
            <Button type="button" variant="quiet" onClick={() => setWriting(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
      <ul className="flex flex-col gap-3">
        {decisions.data?.map((d) => (
          <DecisionItem key={d.id} d={d} ticketId={ticketId} />
        ))}
      </ul>
    </Panel>
  );
}

function DecisionItem({ d, ticketId }: { d: Decision; ticketId: string }) {
  const { can } = useOrg();
  const actions = useWarrantyActions(ticketId);
  const msg = d.decision_messages;
  const [text, setText] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const editable = msg && ['rascunho', 'gerando'].includes(msg.status) && can('conversation.reply');

  return (
    <li className="rounded-control border border-line p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <strong>{DECISION_KIND[d.kind] ?? d.kind}</strong>
        {Number(d.value_brl) > 0 ? <span className="tabular">{brl(d.value_brl)}</span> : null}
        <span className="tabular ml-auto text-xs text-muted">
          {d.author?.full_name} · {formatDateTime(d.decided_at)}
          {d.limit_brl !== null ? ` · alçada ${brl(d.limit_brl)}` : ''}
        </span>
      </p>
      <p className="mt-1">{d.justification}</p>
      {msg ? (
        <div className="mt-3 rounded-control bg-sunken p-3">
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
            Comunicação ao cliente
            {msg.status === 'gerando' ? <span role="status">(a IA está redigindo…)</span> : null}
            {msg.status === 'rascunho' ? (
              <Badge tone="warn">
                {msg.source === 'ia' ? 'Rascunho da IA' : 'Rascunho padrão'}
              </Badge>
            ) : null}
            {msg.status === 'enviada' ? (
              <Badge tone="ok">Enviada{msg.edited ? ' (editada)' : ''}</Badge>
            ) : null}
            {msg.status === 'descartada' ? <Badge tone="muted">Descartada</Badge> : null}
          </p>
          {msg.alerts?.length ? (
            <p role="note" className="mt-1 flex items-start gap-1.5 text-xs">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 text-attention" />{' '}
              Revise: {msg.alerts.join('; ')}
            </p>
          ) : null}
          {msg.status === 'rascunho' && msg.error && msg.source === 'modelo' ? (
            <p className="mt-1 text-xs text-muted">{msg.error}</p>
          ) : null}
          {editable ? (
            <>
              <TextAreaField
                label="Texto (revise antes de enviar)"
                wrapperClassName="mt-2"
                rows={4}
                value={text ?? msg.draft}
                onChange={(e) => setText(e.target.value)}
              />
              <FormError error={error} />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={actions.sendMessage.isPending}
                  onClick={() => {
                    setError(null);
                    actions.sendMessage
                      .mutateAsync({ draft: msg.id, text: text ?? msg.draft })
                      .catch(setError);
                  }}
                >
                  Enviar ao cliente
                </Button>
                <Button size="sm" variant="quiet" onClick={() => setDiscarding(true)}>
                  Descartar
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted">
                Ao enviar, você assume a conversa se ela estiver com a IA.
              </p>
            </>
          ) : (
            <p className="mt-1 whitespace-pre-wrap">{msg.final_text ?? msg.draft}</p>
          )}
        </div>
      ) : null}
      {discarding && msg ? (
        <ReasonDialog
          title="Descartar a comunicação"
          label="Motivo"
          confirmLabel="Descartar"
          onConfirm={(reason) => actions.discardMessage.mutateAsync({ draft: msg.id, reason })}
          onClose={() => setDiscarding(false)}
        />
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------------------
// OS, visitas e RMA
// ---------------------------------------------------------------------------
const OS_KINDS = [
  'visita',
  'reparar',
  'substituir_componente',
  'substituir_equipamento',
  'aprovar_garantia',
  'garantia_parcial',
];
const RMA_KINDS = [
  'retorno',
  'reparar',
  'substituir_componente',
  'substituir_equipamento',
  'aprovar_garantia',
  'garantia_parcial',
  'fabricante',
];

function toIso(local: string) {
  return new Date(local).toISOString();
}

function AssistancePanel({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  const data = useTicketAssistance(ticketId);
  const decisions = useDecisions(ticketId);
  const technicians = useTechnicians();
  const files = useAttachments(ticketId);
  const actions = useWarrantyActions(ticketId);
  const [form, setForm] = useState<'os' | 'rma' | { visit: string } | { rma: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const osDecisions = (decisions.data ?? []).filter((d) => OS_KINDS.includes(d.kind));
  const rmaDecisions = (decisions.data ?? []).filter((d) => RMA_KINDS.includes(d.kind));
  const orders = data.data?.orders ?? [];
  const rmas = data.data?.rmas ?? [];
  const clean = (files.data ?? []).filter((f) => f.scan_status === 'limpo');
  const submit =
    (fn: (f: FormData) => Promise<unknown>) => async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setError(null);
      try {
        await fn(new FormData(e.currentTarget));
        setForm(null);
      } catch (err) {
        setError(err);
      }
    };

  if (!orders.length && !rmas.length && !osDecisions.length && !rmaDecisions.length) return null;

  return (
    <Panel
      title="Assistência"
      actions={
        open && form === null ? (
          <div className="flex gap-2">
            {can('visit.manage') && osDecisions.length ? (
              <Button size="sm" variant="secondary" onClick={() => setForm('os')}>
                Abrir OS
              </Button>
            ) : null}
            {can('rma.manage') && can('repair.authorize') && rmaDecisions.length ? (
              <Button size="sm" variant="secondary" onClick={() => setForm('rma')}>
                Abrir RMA
              </Button>
            ) : null}
          </div>
        ) : null
      }
    >
      {form === 'os' ? (
        <form
          className="mb-4 flex flex-col gap-3"
          onSubmit={submit((f) =>
            actions.openOrder.mutateAsync({
              decision: String(f.get('decision')),
              type: String(f.get('type')),
              description: String(f.get('description')),
            }),
          )}
        >
          <SelectField name="decision" label="Decisão que autoriza" required>
            {osDecisions.map((d) => (
              <option key={d.id} value={d.id}>
                {DECISION_KIND[d.kind]} — {formatDateTime(d.decided_at)}
              </option>
            ))}
          </SelectField>
          <SelectField name="type" label="Tipo">
            {Object.entries(OS_TYPE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
          <TextAreaField name="description" label="O que fazer" required rows={3} />
          <FormError error={error} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary">
              Abrir ordem de serviço
            </Button>
            <Button type="button" variant="quiet" onClick={() => setForm(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
      {form === 'rma' ? (
        <form
          className="mb-4 flex flex-col gap-3"
          onSubmit={submit((f) =>
            actions.openRma.mutateAsync({
              decision: String(f.get('decision')),
              modalidade: String(f.get('modalidade')),
              cost: Number(String(f.get('cost') || '0').replace(',', '.')),
            }),
          )}
        >
          <SelectField name="decision" label="Decisão que autoriza" required>
            {rmaDecisions.map((d) => (
              <option key={d.id} value={d.id}>
                {DECISION_KIND[d.kind]} — {formatDateTime(d.decided_at)}
              </option>
            ))}
          </SelectField>
          <SelectField name="modalidade" label="Logística">
            <option value="coleta">Coleta no cliente</option>
            <option value="envio_cliente">Envio pelo cliente</option>
            <option value="entrega_tecnico">Retirada pelo técnico</option>
          </SelectField>
          <TextField
            name="cost"
            label="Custo de frete (R$)"
            inputMode="decimal"
            defaultValue="0"
            hint="Acima de zero exige autorização de despesas e alçada."
          />
          <FormError error={error} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary">
              Autorizar RMA
            </Button>
            <Button type="button" variant="quiet" onClick={() => setForm(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}

      {orders.length === 0 && rmas.length === 0 && form === null ? (
        <p className="text-sm text-muted">
          Sem ordem de serviço ou RMA. Abra a partir de uma decisão.
        </p>
      ) : null}

      <ul className="flex flex-col gap-3 text-sm">
        {orders.map((o) => (
          <li key={o.id} className="rounded-control border border-line p-3">
            <p className="flex flex-wrap items-center gap-2">
              <strong className="tabular">{o.number}</strong>
              <span>{OS_TYPE[o.type]}</span>
              <Badge
                tone={o.status === 'concluida' ? 'ok' : o.status === 'cancelada' ? 'muted' : 'warn'}
              >
                {OS_STATUS[o.status]}
              </Badge>
            </p>
            <p className="mt-1">{o.description}</p>
            {o.service_visits?.map((v) => (
              <p key={v.id} className="mt-1 text-xs">
                Visita {(VISIT_STATUS[v.status] ?? v.status).toLowerCase()}:{' '}
                {formatDateTime(v.scheduled_start)} · {v.technician?.profile?.full_name} · exige{' '}
                {v.required_qualifications.join(', ') || '—'}
              </p>
            ))}
            {open && can('visit.manage') && !['concluida', 'cancelada'].includes(o.status) ? (
              typeof form === 'object' && form && 'visit' in form && form.visit === o.id ? (
                <form
                  className="mt-3 flex flex-col gap-3"
                  onSubmit={submit((f) =>
                    actions.schedule.mutateAsync({
                      order: o.id,
                      technician: String(f.get('technician')),
                      start: toIso(String(f.get('start'))),
                      end: toIso(String(f.get('end'))),
                      extra: String(f.get('extra') ?? '')
                        .split(',')
                        .map((x) => x.trim().toUpperCase())
                        .filter(Boolean),
                    }),
                  )}
                >
                  <SelectField name="technician" label="Técnico" required>
                    {technicians.data?.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.profile?.full_name} (
                        {Object.keys(t.qualifications).join(', ') || 'sem qualificações'})
                      </option>
                    ))}
                  </SelectField>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextField name="start" type="datetime-local" label="Início" required />
                    <TextField name="end" type="datetime-local" label="Fim" required />
                  </div>
                  <TextField
                    name="extra"
                    label="Qualificações adicionais"
                    hint="Ex.: NR10-SEP, NR35. NR10 já é exigida para equipamento elétrico."
                  />
                  <FormError error={error} />
                  <div className="flex gap-2">
                    <Button type="submit" variant="primary">
                      Agendar visita
                    </Button>
                    <Button type="button" variant="quiet" onClick={() => setForm(null)}>
                      Cancelar
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setForm({ visit: o.id })}>
                    Agendar visita
                  </Button>
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() =>
                      actions.closeOrder
                        .mutateAsync({ order: o.id, status: 'concluida' })
                        .catch(setError)
                    }
                  >
                    Concluir OS
                  </Button>
                </div>
              )
            ) : null}
          </li>
        ))}
        {rmas.map((r) => (
          <li key={r.id} className="rounded-control border border-line p-3">
            <p className="flex flex-wrap items-center gap-2">
              <strong className="tabular">{r.rma_number}</strong>
              <Badge
                tone={r.status === 'concluido' ? 'ok' : r.status === 'cancelado' ? 'muted' : 'warn'}
              >
                {RMA_STATUS[r.status]}
              </Badge>
              {r.tracking_code ? (
                <span className="text-xs text-muted">Rastreio {r.tracking_code}</span>
              ) : null}
              {Number(r.logistics_cost_brl) > 0 ? (
                <span className="tabular text-xs">Frete {brl(r.logistics_cost_brl)}</span>
              ) : null}
            </p>
            <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
              {[...(r.rma_events ?? [])]
                .sort((a, b) => a.id - b.id)
                .map((e) => (
                  <li key={e.id}>
                    {RMA_STATUS[e.to_status]} {formatDateTime(e.occurred_at)}
                    {e.note ? ` — ${e.note}` : ''}
                  </li>
                ))}
            </ol>
            {open && can('rma.manage') && RMA_NEXT[r.status] ? (
              typeof form === 'object' && form && 'rma' in form && form.rma === r.id ? (
                <form
                  className="mt-3 flex flex-col gap-3"
                  onSubmit={submit((f) =>
                    actions.advanceRma.mutateAsync({
                      rma: r.id,
                      to: String(f.get('to')),
                      note: String(f.get('note') ?? ''),
                      tracking: String(f.get('tracking') ?? ''),
                      photos: f.getAll('photo').map(String),
                      acceptedBy: String(f.get('accepted') ?? ''),
                    }),
                  )}
                >
                  <SelectField name="to" label="Próxima etapa">
                    {(RMA_NEXT[r.status] ?? []).map((s) => (
                      <option key={s} value={s}>
                        {RMA_STATUS[s]}
                      </option>
                    ))}
                  </SelectField>
                  <TextField name="tracking" label="Código de rastreio" />
                  {r.status === 'em_transito' ? (
                    <fieldset className="flex flex-col gap-1">
                      <legend className="mb-1 font-medium">
                        Fotos do recebimento (obrigatórias)
                      </legend>
                      {clean.length === 0 ? (
                        <p className="text-xs text-muted">Envie as fotos em Arquivos primeiro.</p>
                      ) : null}
                      {clean.map((a) => (
                        <label key={a.id} className="flex items-center gap-2">
                          <input type="checkbox" name="photo" value={a.id} className="size-4" />
                          {a.file_name}
                        </label>
                      ))}
                    </fieldset>
                  ) : null}
                  {r.status === 'devolucao' ? (
                    <TextField name="accepted" label="Aceite do cliente (nome)" required />
                  ) : null}
                  <TextField name="note" label="Observação" />
                  <FormError error={error} />
                  <div className="flex gap-2">
                    <Button type="submit" variant="primary">
                      Registrar etapa
                    </Button>
                    <Button type="button" variant="quiet" onClick={() => setForm(null)}>
                      Cancelar
                    </Button>
                  </div>
                </form>
              ) : (
                <Button size="sm" className="mt-2" onClick={() => setForm({ rma: r.id })}>
                  Avançar etapa
                </Button>
              )
            ) : null}
          </li>
        ))}
      </ul>
      {form === null ? <FormError error={error} /> : null}
    </Panel>
  );
}
