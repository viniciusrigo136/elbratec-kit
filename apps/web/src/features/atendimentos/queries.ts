import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ControlMode, Department, Priority, TicketStatus } from '@elbratec/shared';
import { db, useOrg } from '@/lib/org';
import { supabase } from '@/lib/supabase';
import type { ChatMessage, ConversationSummary } from './types';

/**
 * Central de atendimento sobre o banco real (sempre sob RLS).
 * Atualização: Realtime do Supabase invalida as consultas; um intervalo curto cobre
 * o caso de o Realtime estar indisponível (a tela nunca fica parada sem aviso).
 */
const POLL_MS = 15_000;

const SUMMARY_SELECT =
  'id, channel, external_ref, display_name, control_mode, control_version, control_owner_id, risk_flag, needs_human, identity_level, unread_count, last_message_at, last_message_preview, window_expires_at, created_at, customer_id, current_ticket_id, owner:profiles!conversations_control_owner_id_fkey(full_name), customers(legal_name, trade_name), ticket:tickets!conversations_current_ticket_id_fkey(id, protocol_number, status, priority, departments(code))';

type SummaryRow = NonNullable<Awaited<ReturnType<typeof fetchConversations>>>[number];

async function fetchConversations(orgId: string) {
  const { data, error } = await db()
    .from('conversations')
    .select(SUMMARY_SELECT)
    .eq('organization_id', orgId)
    .eq('status', 'aberta')
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export function maskPhone(ref: string, channel: string): string {
  if (channel === 'portal') return 'Portal do cliente (sessão verificada)';
  const digits = ref.replace(/\D/g, '');
  if (digits.length < 8) return ref;
  return `+${digits.slice(0, 2)} ${digits.slice(2, 4)} •••••-${digits.slice(-4)}`;
}

export function toSummary(r: SummaryRow): ConversationSummary {
  const ticket = r.ticket;
  return {
    id: r.id,
    contactName: r.display_name || maskPhone(r.external_ref, r.channel),
    organizationName: r.customers?.trade_name || r.customers?.legal_name || undefined,
    channel: r.channel as ConversationSummary['channel'],
    lastMessage: r.last_message_preview ?? '',
    lastAt: r.last_message_at ?? r.created_at,
    unread: r.unread_count,
    priority: (ticket?.priority ?? 'normal') as Priority,
    status: (ticket?.status ?? 'novo') as TicketStatus,
    controlMode: r.control_mode as ControlMode,
    controlOwner: r.owner?.full_name ?? undefined,
    protocol: ticket?.protocol_number ?? undefined,
    department: (ticket?.departments?.code ?? 'outros') as Department,
    riskFlag: r.risk_flag,
  };
}

/** Assina mudanças da organização e invalida as consultas da central. */
function useCentralRealtime(orgId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`central-${orgId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversations',
          filter: `organization_id=eq.${orgId}`,
        },
        () => void qc.invalidateQueries({ queryKey: ['conversations', orgId] }),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `organization_id=eq.${orgId}` },
        (payload) => {
          const conv = (payload.new as { conversation_id?: string } | null)?.conversation_id;
          if (conv) void qc.invalidateQueries({ queryKey: ['conversation-messages', conv] });
        },
      )
      .subscribe();
    return () => void supabase?.removeChannel(channel);
  }, [orgId, qc]);
}

export function useConversations() {
  const { orgId } = useOrg();
  useCentralRealtime(orgId);
  return useQuery({
    queryKey: ['conversations', orgId],
    queryFn: () => fetchConversations(orgId),
    refetchInterval: POLL_MS,
  });
}

export type ConversationRow = SummaryRow;

export function useConversationMessages(conversationId: string | undefined) {
  return useQuery({
    queryKey: ['conversation-messages', conversationId],
    enabled: Boolean(conversationId),
    refetchInterval: POLL_MS,
    queryFn: async () => {
      const { data, error } = await db()
        .from('messages')
        .select(
          'id, direction, author_kind, type, body, status, error, is_internal_note, risk_categories, created_at, author:profiles(full_name)',
        )
        .eq('conversation_id', conversationId!)
        .order('created_at', { ascending: true })
        .limit(500);
      if (error) throw error;
      return (data ?? []).map((m): ChatMessage => ({
        id: m.id,
        author: m.author_kind as ChatMessage['author'],
        authorName: m.author?.full_name ?? undefined,
        body: m.body,
        at: m.created_at,
        internal: m.is_internal_note,
        delivery:
          m.direction === 'in' || m.is_internal_note
            ? undefined
            : m.status === 'queued'
              ? 'queued'
              : m.status === 'cancelled'
                ? 'failed'
                : (m.status as ChatMessage['delivery']),
        error:
          m.status === 'cancelled'
            ? 'Cancelada: o controle da conversa mudou antes do envio'
            : (m.error ?? undefined),
        mediaType: m.type === 'text' ? undefined : m.type,
      }));
    },
  });
}

/** Contexto do protocolo vinculado (cliente, equipamento, prazos). */
export function useConversationTicket(ticketId: string | null | undefined) {
  return useQuery({
    queryKey: ['conversation-ticket', ticketId],
    enabled: Boolean(ticketId),
    queryFn: async () => {
      const [t, d] = await Promise.all([
        db()
          .from('tickets')
          .select(
            'id, protocol_number, status, priority, classification, first_manifestation_at, customers(legal_name, trade_name, type, city, state), equipment(serial_number, firmware_version, ocpp_charge_point_id, installed_at, product_models(commercial_name, family))',
          )
          .eq('id', ticketId!)
          .maybeSingle(),
        db()
          .from('ticket_deadlines')
          .select('id, kind, label, due_at, met_at')
          .eq('ticket_id', ticketId!)
          .is('met_at', null)
          .order('due_at'),
      ]);
      if (t.error) throw t.error;
      if (d.error) throw d.error;
      return { ticket: t.data, deadlines: d.data ?? [] };
    },
  });
}

export function useCustomerBrief(customerId: string | null | undefined) {
  return useQuery({
    queryKey: ['customer-brief', customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const { data, error } = await db()
        .from('customers')
        .select('legal_name, trade_name, type, city, state')
        .eq('id', customerId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

function useConversationMutation<TVars>(
  fn: (vars: TVars) => Promise<unknown>,
  conversationId: string | undefined,
) {
  const qc = useQueryClient();
  const { orgId } = useOrg();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['conversations', orgId] });
      void qc.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
      void qc.invalidateQueries({ queryKey: ['conversation-ticket'] });
    },
  });
}

async function rpc(name: string, args: Record<string, unknown>) {
  // Nomes e argumentos das RPCs vêm do schema gerado; o cast mantém a chamada genérica aqui.
  const { data, error } = await db().rpc(name as never, args as never);
  if (error) throw error;
  return data;
}

export function useConversationActions(conversationId: string | undefined) {
  const id = conversationId ?? '';
  return {
    takeOver: useConversationMutation(
      () => rpc('conversation_take_over', { p_conversation: id }),
      conversationId,
    ),
    returnToAi: useConversationMutation(
      (reason: string) =>
        rpc('conversation_return_to_ai', { p_conversation: id, p_reason: reason }),
      conversationId,
    ),
    send: useConversationMutation(
      (body: string) => rpc('conversation_send_human', { p_conversation: id, p_body: body }),
      conversationId,
    ),
    note: useConversationMutation(
      (body: string) => rpc('conversation_add_note', { p_conversation: id, p_body: body }),
      conversationId,
    ),
    markRead: useConversationMutation(
      () => rpc('conversation_mark_read', { p_conversation: id }),
      conversationId,
    ),
    openTicket: useConversationMutation(
      (v: { department: string; classification: string; title: string; priority: string }) =>
        rpc('conversation_open_ticket', {
          p_conversation: id,
          p_department: v.department,
          p_classification: v.classification,
          p_title: v.title,
          p_priority: v.priority,
        }),
      conversationId,
    ),
    link: useConversationMutation(
      (v: { customerId: string; ticketId?: string }) =>
        rpc('conversation_link', {
          p_conversation: id,
          p_customer: v.customerId,
          p_ticket: v.ticketId ?? null,
        }),
      conversationId,
    ),
  };
}
