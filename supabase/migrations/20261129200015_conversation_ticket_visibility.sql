-- 0015 · Quem pode ler uma conversa aberta enxerga o protocolo vinculado a ela (ADR-035).
-- Motivo: protocolos abertos pela conversa sem setor conhecido (ex.: risco elétrico) vão para "outros";
-- o atendente com escopo por setor ficava sem ver o protocolo da conversa que está atendendo.
-- O conteúdo da conversa já é visível a quem tem conversation.read; o protocolo vinculado não amplia o que se vê.
create index if not exists conversations_current_ticket on public.conversations (current_ticket_id)
  where current_ticket_id is not null and status = 'aberta';

create or replace function private.staff_can_see_ticket(p_org uuid, p_department uuid, p_assigned uuid, p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_permission(p_org, 'ticket.read')
      or (private.has_permission(p_org, 'ticket.read.department')
          and p_department in (select private.my_department_ids(p_org)))
      or (private.has_permission(p_org, 'ticket.read.assigned')
          and (p_assigned = (select auth.uid())
               or exists (select 1 from public.ticket_assignments a
                          where a.ticket_id = p_ticket and a.active and a.assignee_id = (select auth.uid()))))
      or (private.has_permission(p_org, 'conversation.read')
          and exists (select 1 from public.conversations c
                      where c.current_ticket_id = p_ticket and c.status = 'aberta' and c.organization_id = p_org));
$$;
