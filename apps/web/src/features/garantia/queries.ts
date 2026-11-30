import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/lib/org';

export interface PendingItem {
  code: string;
  label: string;
  resolved: boolean;
}

export function useTicketClaims(ticketId: string) {
  return useQuery({
    queryKey: ['claims', ticketId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('warranty_claims')
        .select(
          'id, coverage_status, pending_items, purchase_date, install_date, consumer_relationship, contract_status, contract_until, claimed_at, decided_at, cancel_reason, created_at, policy:warranty_policies!warranty_claims_policy_id_fkey(name, version, duration_months)',
        )
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((c) => ({
        ...c,
        pending_items: (c.pending_items ?? []) as unknown as PendingItem[],
      }));
    },
  });
}
export type Claim = NonNullable<ReturnType<typeof useTicketClaims>['data']>[number];

export function useTechnicalReviews(ticketId: string) {
  return useQuery({
    queryKey: ['technical-reviews', ticketId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('technical_reviews')
        .select(
          'id, revision, supersedes_id, conclusion, justification, next_action, evidence_ids, signed_at, aal, author:profiles(full_name)',
        )
        .eq('ticket_id', ticketId)
        .order('revision', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDecisions(ticketId: string) {
  return useQuery({
    queryKey: ['decisions', ticketId],
    refetchInterval: (q) =>
      q.state.data?.some((d) => d.decision_messages?.status === 'gerando') ? 3000 : false,
    queryFn: async () => {
      const { data, error } = await db()
        .from('decisions')
        .select(
          'id, kind, scope, value_brl, limit_brl, justification, decided_at, technical_review_id, author:profiles(full_name), decision_messages(id, status, source, draft, alerts, error, final_text, edited, handled_at)',
        )
        .eq('ticket_id', ticketId)
        .order('decided_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((d) => ({
        ...d,
        decision_messages: Array.isArray(d.decision_messages)
          ? (d.decision_messages[0] ?? null)
          : d.decision_messages,
      }));
    },
  });
}
export type Decision = NonNullable<ReturnType<typeof useDecisions>['data']>[number];

export function useTicketAssistance(ticketId: string) {
  return useQuery({
    queryKey: ['assistance', ticketId],
    queryFn: async () => {
      const [os, rma] = await Promise.all([
        db()
          .from('service_orders')
          .select(
            'id, number, type, status, description, created_at, decision_id, service_visits(id, status, scheduled_start, scheduled_end, outcome, report, required_qualifications, technician:technicians(id, profile:profiles(full_name)))',
          )
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: false }),
        db()
          .from('rma_cases')
          .select(
            'id, rma_number, status, tracking_code, logistics_cost_brl, accepted_by_name, created_at, rma_events(id, from_status, to_status, note, occurred_at, actor:profiles(full_name))',
          )
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: false }),
      ]);
      if (os.error) throw os.error;
      if (rma.error) throw rma.error;
      return { orders: os.data ?? [], rmas: rma.data ?? [] };
    },
  });
}

export function useTechnicians(onlyActive = true) {
  return useQuery({
    queryKey: ['technicians', onlyActive],
    queryFn: async () => {
      let q = db()
        .from('technicians')
        .select(
          'id, profile_id, qualifications, regions, specialties, active, notes, profile:profiles(full_name)',
        )
        .order('created_at');
      if (onlyActive) q = q.eq('active', true);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map((t) => ({
        ...t,
        qualifications: (t.qualifications ?? {}) as Record<string, string>,
      }));
    },
  });
}
export type Technician = NonNullable<ReturnType<typeof useTechnicians>['data']>[number];

/** Todas as ações da Fase 5 no protocolo; cada uma chama uma RPC que valida permissão, MFA e alçada no banco. */
export function useWarrantyActions(ticketId: string) {
  const qc = useQueryClient();
  const settle = () =>
    Promise.all(
      [
        ['claims', ticketId],
        ['technical-reviews', ticketId],
        ['decisions', ticketId],
        ['assistance', ticketId],
        ['ticket', ticketId],
        ['ticket-deadlines', ticketId],
        ['ticket-events', ticketId],
      ].map((queryKey) => qc.invalidateQueries({ queryKey })),
    );
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db().rpc(fn as never, args as never);
    if (error) throw error;
    return data as unknown;
  };
  const useM = <A>(fn: (a: A) => Promise<unknown>) =>
    useMutation({ mutationFn: fn, onSettled: settle });
  return {
    openClaim: useM(
      (a: { purchase: string | null; install: string | null; relationship: string }) =>
        rpc('warranty_claim_open', {
          p_ticket: ticketId,
          p_purchase_date: a.purchase,
          p_install_date: a.install,
          p_relationship: a.relationship,
        }),
    ),
    updateClaim: useM(
      (a: {
        claim: string;
        purchase: string | null;
        install: string | null;
        relationship: string;
      }) =>
        rpc('warranty_claim_update', {
          p_claim: a.claim,
          p_purchase_date: a.purchase,
          p_install_date: a.install,
          p_relationship: a.relationship,
        }),
    ),
    refreshClaim: useM((claim: string) => rpc('warranty_claim_refresh', { p_claim: claim })),
    cancelClaim: useM((a: { claim: string; reason: string }) =>
      rpc('warranty_claim_cancel', { p_claim: a.claim, p_reason: a.reason }),
    ),
    signReview: useM(
      (a: { conclusion: string; justification: string; next: string; evidence: string[] }) =>
        rpc('technical_review_sign', {
          p_ticket: ticketId,
          p_conclusion: a.conclusion,
          p_justification: a.justification,
          p_next_action: a.next,
          p_evidence: a.evidence,
        }),
    ),
    decide: useM((a: { kind: string; justification: string; value: number }) =>
      rpc('decision_register', {
        p_ticket: ticketId,
        p_kind: a.kind,
        p_justification: a.justification,
        p_value_brl: a.value,
      }),
    ),
    sendMessage: useM((a: { draft: string; text: string }) =>
      rpc('decision_message_send', { p_draft: a.draft, p_text: a.text }),
    ),
    discardMessage: useM((a: { draft: string; reason: string }) =>
      rpc('decision_message_discard', { p_draft: a.draft, p_reason: a.reason }),
    ),
    legalMet: useM((a: { deadline: string; reason: string }) =>
      rpc('legal_deadline_mark_met', { p_deadline: a.deadline, p_reason: a.reason }),
    ),
    openOrder: useM((a: { decision: string; type: string; description: string }) =>
      rpc('service_order_open', {
        p_ticket: ticketId,
        p_decision: a.decision,
        p_type: a.type,
        p_description: a.description,
      }),
    ),
    closeOrder: useM((a: { order: string; status: string; reason?: string }) =>
      rpc('service_order_close', {
        p_order: a.order,
        p_status: a.status,
        p_reason: a.reason ?? null,
      }),
    ),
    schedule: useM(
      (a: { order: string; technician: string; start: string; end: string; extra: string[] }) =>
        rpc('visit_schedule', {
          p_order: a.order,
          p_technician: a.technician,
          p_start: a.start,
          p_end: a.end,
          p_extra_qualifications: a.extra,
        }),
    ),
    openRma: useM((a: { decision: string; cost: number; modalidade: string }) =>
      rpc('rma_open', {
        p_ticket: ticketId,
        p_decision: a.decision,
        p_logistics: { modalidade: a.modalidade },
        p_logistics_cost: a.cost,
      }),
    ),
    advanceRma: useM(
      (a: {
        rma: string;
        to: string;
        note?: string;
        photos?: string[];
        tracking?: string;
        acceptedBy?: string;
      }) =>
        rpc('rma_advance', {
          p_rma: a.rma,
          p_to: a.to,
          p_note: a.note ?? null,
          p_photos: a.photos ?? [],
          p_tracking: a.tracking ?? null,
          p_accepted_by: a.acceptedBy ?? null,
        }),
    ),
  };
}

/** Visitas: técnico registra presença e relatório (RPCs aceitam o próprio técnico ou quem gerencia visitas). */
export function useVisitActions() {
  const qc = useQueryClient();
  const settle = () => qc.invalidateQueries({ queryKey: ['visits'] });
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await db().rpc(fn as never, args as never);
    if (error) throw error;
  };
  return {
    checkIn: useMutation({
      mutationFn: (visit: string) => rpc('visit_check_in', { p_visit: visit, p_location: null }),
      onSettled: settle,
    }),
    checkOut: useMutation({
      mutationFn: (a: { visit: string; report: string; outcome: string }) =>
        rpc('visit_check_out', { p_visit: a.visit, p_report: a.report, p_outcome: a.outcome }),
      onSettled: settle,
    }),
    cancel: useMutation({
      mutationFn: (a: { visit: string; status: string; reason: string }) =>
        rpc('visit_cancel', { p_visit: a.visit, p_status: a.status, p_reason: a.reason }),
      onSettled: settle,
    }),
  };
}
