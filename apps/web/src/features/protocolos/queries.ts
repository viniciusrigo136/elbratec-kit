import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db, useOrg } from '@/lib/org';

export const PAGE_SIZE = 25;

export type TicketScope = 'abertos' | 'aguardando_cliente' | 'finalizados' | 'todos';

export interface TicketFilters {
  scope: TicketScope;
  priority?: string;
  department?: string;
  q?: string;
  page: number;
}

const FINAL = ['resolvido', 'encerrado'];
const WAITING = [
  'aguardando_identificacao',
  'aguardando_evidencias',
  'aguardando_teste_cliente',
  'aguardando_confirmacao',
];

export function useTickets(f: TicketFilters) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['tickets', orgId, f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = db()
        .from('tickets')
        .select(
          'id, protocol_number, title, status, priority, priority_locked, classification, updated_at, created_at, customers(legal_name), departments(name, code), assigned:profiles!tickets_assigned_to_fkey(full_name)',
          { count: 'exact' },
        )
        .eq('organization_id', orgId);
      if (f.scope === 'abertos') q = q.not('status', 'in', `(${FINAL.join(',')})`);
      if (f.scope === 'finalizados') q = q.in('status', FINAL);
      if (f.scope === 'aguardando_cliente') q = q.in('status', WAITING);
      if (f.priority) q = q.eq('priority', f.priority);
      if (f.department) q = q.eq('department_id', f.department);
      const term = f.q?.trim();
      if (term) {
        const safe = term.replace(/[,()%]/g, ' ');
        q = q.or(`protocol_number.ilike.%${safe}%,title.ilike.%${safe}%`);
      }
      const from = f.page * PAGE_SIZE;
      const { data, error, count } = await q
        .order('priority_locked', { ascending: false })
        .order('updated_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: data ?? [], count: count ?? 0 };
    },
  });
}

export function useTicket(id: string) {
  return useQuery({
    queryKey: ['ticket', id],
    queryFn: async () => {
      const { data, error } = await db()
        .from('tickets')
        .select(
          '*, customers(id, legal_name, trade_name, city, state), customer_contacts(id, name, phone_e164, email), equipment(id, serial_number, firmware_version, ocpp_charge_point_id, product_models(commercial_name, family)), departments(id, name, code), assigned:profiles!tickets_assigned_to_fkey(id, full_name)',
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useTicketEvents(id: string) {
  return useQuery({
    queryKey: ['ticket-events', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await db()
        .from('ticket_events')
        .select(
          'id, type, actor_kind, from_value, to_value, reason, payload, occurred_at, actor:profiles(full_name)',
        )
        .eq('ticket_id', id)
        .order('id', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useTicketDeadlines(id: string) {
  return useQuery({
    queryKey: ['ticket-deadlines', id],
    queryFn: async () => {
      const { data, error } = await db()
        .from('ticket_deadlines')
        .select('id, kind, milestone, label, due_at, met_at')
        .eq('ticket_id', id)
        .order('due_at');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useTransitions(fromStatus: string | undefined) {
  return useQuery({
    queryKey: ['transitions', fromStatus],
    enabled: Boolean(fromStatus),
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await db()
        .from('ticket_status_transitions')
        .select('to_status, permission_code, requires_reason, allowed_actor_kinds')
        .eq('from_status', fromStatus!)
        .contains('allowed_actor_kinds', ['human']);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAttachments(ticketId: string) {
  return useQuery({
    queryKey: ['attachments', ticketId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('attachments')
        .select(
          'id, file_name, mime_type, size_bytes, visibility, scan_status, analysis_error, upload_status, created_at, bucket, storage_path, description, uploader:profiles(full_name)',
        )
        .eq('ticket_id', ticketId)
        .eq('upload_status', 'enviado')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useStaffDirectory() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['staff-directory', orgId],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db().rpc('org_staff_directory', { p_org: orgId });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDepartments() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['departments', orgId],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('departments')
        .select('id, code, name, active, sort_order')
        .eq('organization_id', orgId)
        .order('sort_order');
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Invalida tudo que um protocolo alimenta depois de uma ação */
export function useTicketInvalidation(id: string) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['ticket', id] }),
      qc.invalidateQueries({ queryKey: ['ticket-events', id] }),
      qc.invalidateQueries({ queryKey: ['ticket-deadlines', id] }),
      qc.invalidateQueries({ queryKey: ['attachments', id] }),
      qc.invalidateQueries({ queryKey: ['tickets'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
}

export function useTicketAction<TArgs>(
  id: string,
  fn: (args: TArgs) => PromiseLike<{ error: unknown }>,
) {
  const invalidate = useTicketInvalidation(id);
  return useMutation({
    mutationFn: async (args: TArgs) => {
      const { error } = await fn(args);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
