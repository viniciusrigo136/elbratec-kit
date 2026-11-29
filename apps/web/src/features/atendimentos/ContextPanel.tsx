import type { ReactNode } from 'react';
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  FileImage,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import {
  CHECKLIST_RESULT_LABEL,
  CLASSIFICATION_LABEL,
  DEPARTMENT_LABEL,
  TICKET_STATUS_LABEL,
  type ChecklistResult,
} from '@elbratec/shared';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark } from '@/components/ui/PriorityMark';
import { Busbar } from '@/components/ui/Busbar';
import { cn } from '@/lib/cn';
import { formatDateTime, formatTime } from '@/lib/format';
import type { ConversationDetail } from './types';

function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0 lg:px-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_1fr] gap-2 py-1 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

const RESULT_ICON: Record<ChecklistResult, { icon: typeof CircleCheck; className: string }> = {
  aprovado: { icon: CircleCheck, className: 'text-brand' },
  reprovado: { icon: CircleX, className: 'text-critical' },
  pendente: { icon: CircleDashed, className: 'text-attention' },
  nao_realizado: { icon: CircleMinus, className: 'text-muted' },
  nao_aplicavel: { icon: CircleMinus, className: 'text-faint' },
  evidencia_insuficiente: { icon: TriangleAlert, className: 'text-attention' },
  inseguro: { icon: ShieldAlert, className: 'text-critical' },
};

const IDENTITY_TEXT = [
  'Nível 0: só telefone',
  'Nível 1: fator conferido',
  'Nível 2: verificado no portal',
] as const;
const LEGIBILITY_TEXT = { legivel: 'Legível', parcial: 'Parcial', ilegivel: 'Ilegível' } as const;
const CONFIDENCE_TEXT = {
  baixa: 'Confiança baixa',
  media: 'Confiança média',
  alta: 'Confiança alta',
} as const;

export function ContextPanel({
  detail,
  actions,
}: {
  detail: ConversationDetail;
  /** Ações reais da central (abrir protocolo, vincular cliente…). Sem elas, a seção mostra só a regra de alçada. */
  actions?: ReactNode;
}) {
  const { ticket, equipment, checklist, diagnosis } = detail;
  return (
    <aside aria-label="Contexto do atendimento" className="min-h-0 overflow-y-auto">
      {ticket ? (
        <Section title="Protocolo">
          <Plate value={ticket.protocol} label="Protocolo" size="lg" />
          <dl className="mt-3">
            <Field label="Status">{TICKET_STATUS_LABEL[ticket.status]}</Field>
            <Field label="Prioridade">
              <PriorityMark priority={ticket.priority} />
            </Field>
            <Field label="Classificação">
              {CLASSIFICATION_LABEL[ticket.classification]},{' '}
              {DEPARTMENT_LABEL[detail.summary.department]}
            </Field>
            <Field label="Manifestação">
              <span className="tabular">{formatDateTime(ticket.firstManifestationAt)}</span>
            </Field>
          </dl>
          {ticket.deadlines.length ? (
            <ul className="mt-3 flex flex-col gap-1.5">
              {ticket.deadlines.map((d) => (
                <li
                  key={d.label}
                  className="flex items-center justify-between rounded-control bg-sunken px-3 py-2 text-sm"
                >
                  <span>
                    {d.label}
                    {d.kind === 'legal' ? (
                      <span className="ml-1 text-xs text-muted">(prazo legal)</span>
                    ) : null}
                  </span>
                  <span className="tabular font-semibold">até {formatTime(d.dueAt)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>
      ) : null}

      {ticket ? (
        <Section title="Linha do tempo">
          {detail.timeline.length ? (
            <Busbar events={detail.timeline} label="Linha do tempo do protocolo" />
          ) : (
            <p className="text-sm text-muted">Carregando o histórico do protocolo.</p>
          )}
        </Section>
      ) : (
        <Section title="Protocolo">
          <p className="text-sm text-muted">
            Esta conversa ainda não tem protocolo. A assistente abre um quando o assunto fica claro,
            ou a equipe pode abrir agora em Ações.
          </p>
        </Section>
      )}

      <Section title="Cliente">
        <dl>
          {detail.customer ? (
            <>
              <Field label="Nome">{detail.customer.name}</Field>
              <Field label="Tipo">
                {detail.customer.kind === 'pj' ? 'Pessoa jurídica' : 'Pessoa física'}
              </Field>
              <Field label="Cidade">{detail.customer.city}</Field>
            </>
          ) : (
            <Field label="Cadastro">Não vinculado a um cliente</Field>
          )}
          <Field label="Contato">
            <span className="tabular">{detail.phoneMasked}</span>
          </Field>
          <Field label="Identidade">{IDENTITY_TEXT[detail.identityLevel]}</Field>
        </dl>
      </Section>

      {equipment ? (
        <Section title="Equipamento">
          <Plate value={equipment.serial} label="Número de série" size="sm" />
          <dl className="mt-3">
            <Field label="Modelo">{equipment.model}</Field>
            <Field label="Firmware">{equipment.firmware ?? 'Não informado'}</Field>
            {equipment.ocppId ? (
              <Field label="ID OCPP">
                <span className="tabular">{equipment.ocppId}</span>
              </Field>
            ) : null}
            {equipment.installedAt ? (
              <Field label="Instalação">
                <span className="tabular">
                  {formatDateTime(equipment.installedAt).slice(0, 10)}
                </span>
              </Field>
            ) : null}
          </dl>
        </Section>
      ) : null}

      {checklist ? (
        <Section
          title="Checklist"
          aside={
            <span className="text-xs text-muted">
              {checklist.code}, versão {checklist.version}
            </span>
          }
        >
          <p className="mb-2 text-sm text-muted">{checklist.title}</p>
          <ol className="flex flex-col">
            {checklist.steps.map((s) => {
              const r = s.result ? RESULT_ICON[s.result] : null;
              const Icon = r?.icon ?? CircleDashed;
              return (
                <li
                  key={s.code}
                  className={cn(
                    'flex items-center gap-2.5 rounded-control px-2 py-1.5 text-sm',
                    s.current && 'bg-brand-tint font-semibold',
                  )}
                  aria-current={s.current ? 'step' : undefined}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      'size-4 shrink-0',
                      r?.className ?? (s.current ? 'text-brand' : 'text-line-strong'),
                    )}
                  />
                  <span className="tabular w-6 shrink-0 text-xs text-muted">{s.code}</span>
                  <span className={cn('flex-1', !s.result && !s.current && 'text-muted')}>
                    {s.title}
                  </span>
                  <span className="text-xs text-muted">
                    {s.result ? CHECKLIST_RESULT_LABEL[s.result] : s.current ? 'Em andamento' : ''}
                  </span>
                </li>
              );
            })}
          </ol>
        </Section>
      ) : null}

      <Section
        title="Evidências"
        aside={
          <span className="tabular text-xs text-muted">{detail.evidence.length} arquivos</span>
        }
      >
        {detail.evidence.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma evidência analisada nesta conversa.</p>
        ) : null}
        <ul className="grid grid-cols-2 gap-2">
          {detail.evidence.map((ev) => (
            <li key={ev.id}>
              <button
                type="button"
                className="flex h-full w-full flex-col gap-2 rounded-control border border-line p-2.5 text-left hover:border-line-strong"
              >
                <span className="flex aspect-[4/3] w-full items-center justify-center rounded-[4px] bg-sunken">
                  <FileImage aria-hidden="true" className="size-6 text-faint" strokeWidth={1.5} />
                </span>
                <span className="text-sm leading-snug">{ev.label}</span>
                <span
                  className={cn(
                    'text-xs',
                    ev.legibility === 'legivel' ? 'text-muted' : 'text-attention',
                  )}
                >
                  {ev.legibility ? LEGIBILITY_TEXT[ev.legibility] : 'Sem análise'}
                  {ev.note ? `. ${ev.note}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Section>

      {diagnosis ? (
        <Section
          title={diagnosis.byAi === false ? 'Diagnóstico da equipe' : 'Diagnóstico da IA'}
          aside={
            diagnosis.preliminary === false ? (
              <span className="rounded-[4px] border border-brand px-1.5 text-xs font-semibold text-brand">
                Revisado
              </span>
            ) : (
              <span className="rounded-[4px] border border-attention px-1.5 text-xs font-semibold text-attention">
                Preliminar
              </span>
            )
          }
        >
          <p className="text-sm">{diagnosis.summary}</p>
          <ul className="mt-3 flex flex-col gap-3">
            {diagnosis.hypotheses.map((h) => (
              <li key={h.text} className="rounded-control border border-line p-3 text-sm">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{h.text}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {CONFIDENCE_TEXT[h.confidence]}
                  </span>
                </p>
                {h.favor.length ? (
                  <ul className="mt-2 text-muted">
                    {h.favor.map((f) => (
                      <li key={f} className="before:mr-1.5 before:text-brand before:content-['+']">
                        {f}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {h.against.length ? (
                  <ul className="mt-1 text-muted">
                    {h.against.map((f) => (
                      <li
                        key={f}
                        className="before:mr-1.5 before:text-critical before:content-['−']"
                      >
                        {f}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Ações">
        {actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
        <p className="mt-3 text-xs text-muted">
          Decisões de garantia e autorizações de reparo são feitas por pessoas com alçada, no painel
          técnico.
        </p>
      </Section>
    </aside>
  );
}
