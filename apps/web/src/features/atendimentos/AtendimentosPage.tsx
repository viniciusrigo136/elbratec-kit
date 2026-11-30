import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { Headset } from 'lucide-react';
import {
  CLASSIFICATIONS,
  CLASSIFICATION_LABEL,
  PRIORITIES,
  PRIORITY_LABEL,
} from '@elbratec/shared';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState, FormError, Loading } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { SelectField, TextField } from '@/components/ui/Field';
import { CustomerPicker, type PickedCustomer } from '@/features/clientes/CustomerPicker';
import { useDepartments } from '@/features/protocolos/queries';
import { useTicketTimeline } from '@/features/protocolos/timeline';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { CentralAtendimento, type MobileTab } from './CentralAtendimento';
import {
  maskPhone,
  toSummary,
  useConversationActions,
  useConversationMessages,
  useConversations,
  useConversationTicket,
  useCustomerBrief,
  type ConversationRow,
} from './queries';
import type { ConversationDetail } from './types';
import { useIntegrationStatus } from '@/features/integracoes/queries';
import { useDiagnoses, useEvidenceAnalyses, useTicketRuns } from '@/features/diagnostico/queries';
import type { ChecklistResult } from '@elbratec/shared';
import { SuggestionPanel, useSuggestionActions } from './SuggestionPanel';

/** Central de atendimento sobre o banco real: WhatsApp e portal, IA e humano (ADR-004). */
export function AtendimentosPage() {
  const { userId, can } = useOrg();
  const conversations = useConversations();
  const whatsapp = useIntegrationStatus('whatsapp');
  const [selectedId, setSelectedId] = useState<string>();
  const [tab, setTab] = useState<MobileTab>('conversas');
  const [dialog, setDialog] = useState<'return' | 'ticket' | 'link' | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const rows = useMemo(() => conversations.data ?? [], [conversations.data]);
  const summaries = useMemo(() => rows.map(toSummary), [rows]);
  const row = rows.find((r) => r.id === selectedId);
  const messages = useConversationMessages(row?.id);
  const ticketCtx = useConversationTicket(row?.current_ticket_id);
  const customer = useCustomerBrief(row?.current_ticket_id ? null : row?.customer_id);
  const { timeline } = useTicketTimeline(row?.current_ticket_id ?? '');
  const runs = useTicketRuns(row?.current_ticket_id);
  const analyses = useEvidenceAnalyses(row?.current_ticket_id);
  const diagnoses = useDiagnoses(row?.current_ticket_id);
  const actions = useConversationActions(row?.id);
  const suggestionActions = useSuggestionActions(row?.id);
  // Sugestão escolhida pelo atendente: vai para o campo de resposta; ao enviar, o banco registra se foi usada ou editada
  const [draft, setDraft] = useState<{ text: string; nonce: number } | undefined>();
  const [usedSuggestion, setUsedSuggestion] = useState<string | null>(null);
  useEffect(() => {
    setDraft(undefined);
    setUsedSuggestion(null);
  }, [row?.id]);

  // Mensagens que chegaram depois de abrir a conversa recebem animação de entrada
  const seen = useRef(new Set<string>());
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    seen.current = new Set();
  }, [row?.id]);
  useEffect(() => {
    const list = messages.data ?? [];
    const first = seen.current.size === 0;
    const fresh = new Set<string>();
    for (const m of list) {
      if (!seen.current.has(m.id) && !first) fresh.add(m.id);
      seen.current.add(m.id);
    }
    if (fresh.size) setFreshIds(fresh);
  }, [messages.data]);

  // Ao abrir, zera não lidas (só a equipe; o banco confere o acesso)
  const markRead = actions.markRead;
  useEffect(() => {
    if (row?.id && row.unread_count > 0) markRead.mutate(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row?.id]);

  const detail = useMemo<ConversationDetail | undefined>(() => {
    if (!row) return undefined;
    const t = ticketCtx.data?.ticket;
    const c = t?.customers ?? customer.data;
    return {
      summary: toSummary(row),
      phoneMasked: maskPhone(row.external_ref, row.channel),
      identityLevel: row.identity_level as ConversationDetail['identityLevel'],
      windowExpiresAt: row.window_expires_at ?? undefined,
      needsHuman: row.needs_human,
      customer: c
        ? {
            name: c.trade_name || c.legal_name,
            kind: c.type as 'pf' | 'pj',
            city: [c.city, c.state].filter(Boolean).join('/') || 'Não informada',
          }
        : undefined,
      equipment: t?.equipment
        ? {
            model: t.equipment.product_models?.commercial_name ?? 'Modelo não cadastrado',
            family: t.equipment.product_models?.family ?? '',
            serial: t.equipment.serial_number,
            firmware: t.equipment.firmware_version ?? undefined,
            ocppId: t.equipment.ocpp_charge_point_id ?? undefined,
            installedAt: t.equipment.installed_at ?? undefined,
          }
        : undefined,
      ticket: t
        ? {
            protocol: t.protocol_number,
            status: t.status as never,
            priority: t.priority as never,
            classification: t.classification as never,
            firstManifestationAt: t.first_manifestation_at,
            deadlines: (ticketCtx.data?.deadlines ?? []).map((d) => ({
              label: d.label,
              dueAt: d.due_at,
              kind: d.kind === 'legal' ? 'legal' : 'interno',
            })),
          }
        : undefined,
      timeline,
      checklist: (() => {
        // Execução mais relevante: a ativa mais recente; senão a última
        const list = runs.data ?? [];
        const run =
          list.find((r) => !['concluido', 'cancelado', 'encaminhado'].includes(r.status)) ??
          list[0];
        if (!run?.definition) return undefined;
        const last = new Map(run.checklist_results.map((x) => [x.item_code, x.result]));
        return {
          code: run.definition.code ?? '',
          title: run.definition.title ?? '',
          version: run.version,
          steps: run.definition.items
            .filter((i) => last.has(i.code) || i.code === run.current_item_code)
            .map((i) => ({
              code: i.code,
              title: i.title,
              result: (i.code === run.current_item_code ? undefined : last.get(i.code)) as
                ChecklistResult | undefined,
              current: i.code === run.current_item_code,
            })),
        };
      })(),
      evidence: (analyses.data ?? []).map((a) => {
        const r = a.reviews[0];
        return {
          id: a.id,
          label: a.file_name,
          type: r?.detected_type ?? a.evidence_type ?? a.mime_type,
          legibility: r?.legibility as 'legivel' | 'parcial' | 'ilegivel' | undefined,
          note: r
            ? r.reviewer_kind === 'human'
              ? 'confirmada pela equipe'
              : 'análise da IA (preliminar)'
            : (
                {
                  nao_configurado: 'análise automática não configurada',
                  nao_suportado: 'avaliação humana',
                  na_fila: 'na fila',
                  erro: 'falha na análise',
                } as Record<string, string>
              )[a.analysis_status],
        };
      }),
      diagnosis: diagnoses.data?.[0]
        ? {
            summary: diagnoses.data[0].summary,
            hypotheses: diagnoses.data[0].hypotheses.map((h) => ({
              text: h.hipotese,
              confidence: h.confianca,
              favor: h.favor,
              against: h.contra,
            })),
            preliminary: diagnoses.data[0].preliminary,
            byAi: diagnoses.data[0].author_kind === 'ai',
          }
        : undefined,
      messages: messages.data ?? [],
    };
  }, [
    row,
    ticketCtx.data,
    customer.data,
    timeline,
    messages.data,
    runs.data,
    analyses.data,
    diagnoses.data,
  ]);

  if (conversations.isLoading) return <Loading label="Carregando conversas…" />;
  if (conversations.error)
    return <ErrorState error={conversations.error} onRetry={() => conversations.refetch()} />;

  const notConfigured = whatsapp.data && whatsapp.data.status !== 'ativa';
  const listNotice = notConfigured ? (
    <p role="note" className="border-b border-attention bg-attention-tint px-4 py-2 text-xs">
      WhatsApp {whatsapp.data?.status === 'erro' ? 'com erro' : 'não configurado'}: mensagens para o
      WhatsApp ficam registradas como falha.{' '}
      <Link to="/integracoes" className="font-semibold underline-offset-4 hover:underline">
        Ver integrações
      </Link>
    </p>
  ) : null;

  if (summaries.length === 0)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {listNotice}
        <div className="px-4 py-6 lg:px-8">
          <EmptyState
            icon={Headset}
            title="Nenhuma conversa aberta"
            action={
              <Link
                to="/integracoes"
                className="text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                Ver status das integrações
              </Link>
            }
          >
            <p>
              As conversas do WhatsApp e do portal do cliente aparecem aqui assim que chegarem. A
              lista atualiza sozinha.
            </p>
          </EmptyState>
        </div>
      </div>
    );

  const run = (p: Promise<unknown>) => {
    setActionError(null);
    p.catch(setActionError);
  };
  const isOwner = row?.control_mode === 'human' && row.control_owner_id === userId;

  const contextActions = row ? (
    <>
      {row.current_ticket_id ? (
        <Link
          to="/protocolos/$ticketId"
          params={{ ticketId: row.current_ticket_id }}
          className="inline-flex h-10 items-center justify-center rounded-control border border-line px-3 text-sm font-medium hover:border-line-strong"
        >
          Abrir protocolo completo
        </Link>
      ) : can('ticket.write') ? (
        <Button variant="secondary" onClick={() => setDialog('ticket')}>
          Abrir protocolo para esta conversa
        </Button>
      ) : null}
      {!row.customer_id && can('customer.write') ? (
        <Button variant="secondary" onClick={() => setDialog('link')}>
          Vincular a um cliente cadastrado
        </Button>
      ) : null}
    </>
  ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {actionError ? (
        <p role="alert" className="border-b border-critical bg-critical-tint px-4 py-2 text-sm">
          {errorMessage(actionError)}
        </p>
      ) : null}
      <CentralAtendimento
        conversations={summaries}
        detail={detail}
        listNotice={listNotice}
        onSelect={(id) => {
          setSelectedId(id);
          setActionError(null);
          setTab('chat');
        }}
        onTakeOver={() => run(actions.takeOver.mutateAsync(undefined))}
        onReturnToAi={() => setDialog('return')}
        controlBusy={actions.takeOver.isPending || actions.returnToAi.isPending}
        canReply={isOwner && can('conversation.reply')}
        ownedByMe={row ? isOwner : undefined}
        onSend={async (body) => {
          await actions.send.mutateAsync(body);
          if (usedSuggestion) {
            await suggestionActions.decide
              .mutateAsync({ id: usedSuggestion, action: 'usar', finalText: body })
              .catch(() => undefined);
            setUsedSuggestion(null);
          }
        }}
        draft={draft}
        suggestionPanel={
          row ? (
            <SuggestionPanel
              conversationId={row.id}
              canReply={isOwner && can('conversation.reply')}
              onUse={(id, text) => {
                setUsedSuggestion(id);
                setDraft({ text, nonce: Date.now() });
              }}
            />
          ) : undefined
        }
        onNote={(body) => actions.note.mutateAsync(body)}
        contextActions={contextActions}
        mobileTab={tab}
        onMobileTabChange={setTab}
        freshIds={freshIds}
      />

      {dialog === 'return' ? (
        <ReasonDialog
          title="Devolver a conversa para a assistente virtual"
          description="A IA volta a responder a partir da próxima mensagem do cliente. Fica registrado no histórico."
          label="Motivo"
          confirmLabel="Devolver à IA"
          onConfirm={(reason) => actions.returnToAi.mutateAsync(reason)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'ticket' && row ? (
        <OpenTicketDialog
          row={row}
          onClose={() => setDialog(null)}
          onSubmit={actions.openTicket.mutateAsync}
        />
      ) : null}
      {dialog === 'link' ? (
        <LinkCustomerDialog
          onClose={() => setDialog(null)}
          onSubmit={(c) => actions.link.mutateAsync({ customerId: c.id })}
        />
      ) : null}
    </div>
  );
}

function OpenTicketDialog({
  row,
  onClose,
  onSubmit,
}: {
  row: ConversationRow;
  onClose: () => void;
  onSubmit: (v: {
    department: string;
    classification: string;
    title: string;
    priority: string;
  }) => Promise<unknown>;
}) {
  const departments = useDepartments();
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Abrir protocolo"
      description="O número é gerado pelo banco e informado ao cliente pela equipe ou pela assistente."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setPending(true);
          setError(null);
          try {
            await onSubmit({
              department: String(f.get('department')),
              classification: String(f.get('classification')),
              title: String(f.get('title')).trim(),
              priority: String(f.get('priority')),
            });
            onClose();
          } catch (err) {
            setError(err);
          } finally {
            setPending(false);
          }
        }}
      >
        <TextField
          name="title"
          label="Assunto"
          required
          minLength={4}
          maxLength={200}
          defaultValue={row.last_message_preview?.slice(0, 120) ?? ''}
        />
        <SelectField name="department" label="Setor" required defaultValue="">
          <option value="" disabled>
            Escolha o setor
          </option>
          {(departments.data ?? []).map((d) => (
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
        <SelectField name="priority" label="Prioridade" required defaultValue="normal">
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </SelectField>
        <FormError error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={pending}>
            {pending ? 'Abrindo' : 'Abrir protocolo'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function LinkCustomerDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (c: PickedCustomer) => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<PickedCustomer | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Vincular a um cliente"
      description="Vincular não eleva o nível de identidade do contato: dados sensíveis continuam protegidos até a verificação."
    >
      <div className="flex flex-col gap-4">
        <CustomerPicker value={picked} onChange={setPicked} />
        <FormError error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!picked || pending}
            onClick={async () => {
              if (!picked) return;
              setPending(true);
              setError(null);
              try {
                await onSubmit(picked);
                onClose();
              } catch (err) {
                setError(err);
              } finally {
                setPending(false);
              }
            }}
          >
            Vincular
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
