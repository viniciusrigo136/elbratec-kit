-- 0007 · Protocolos: número atômico, máquina de estados, eventos, atribuições (RN-01..13, RN-20..24)

-- ---------------------------------------------------------------------------
-- Número de protocolo: contador por prefixo e dia (America/Sao_Paulo). Nunca MAX+1.
-- ---------------------------------------------------------------------------
create table private.protocol_counters (
  prefix text not null check (prefix in ('ELB', 'RMA', 'OS')),
  day date not null,
  last_value int not null,
  primary key (prefix, day)
);

create or replace function private.fn_next_protocol(p_prefix text default 'ELB')
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v int;
begin
  insert into private.protocol_counters as c (prefix, day, last_value) values (p_prefix, v_day, 1)
  on conflict (prefix, day) do update set last_value = c.last_value + 1
  returning last_value into v;
  if v > 999999 then raise exception 'ELB_PROTOCOL_OVERFLOW' using errcode = 'P0001'; end if;
  return p_prefix || '-' || to_char(v_day, 'YYYYMMDD') || '-' || lpad(v::text, 6, '0');
end $$;
revoke all on function private.fn_next_protocol(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Status (mesmos códigos de packages/shared/src/domain.ts — teste de paridade em supabase/tests)
-- ---------------------------------------------------------------------------
create table public.ticket_statuses (
  code text primary key,
  label text not null,
  is_final boolean not null default false,
  waits_customer boolean not null default false,
  sort_order int not null
);
insert into public.ticket_statuses (code, label, is_final, waits_customer, sort_order) values
  ('novo', 'Novo', false, false, 1),
  ('em_atendimento_ia', 'Em atendimento IA', false, false, 2),
  ('atendimento_humano', 'Atendimento humano', false, false, 3),
  ('aguardando_identificacao', 'Aguardando identificação', false, true, 4),
  ('aguardando_evidencias', 'Aguardando evidências', false, true, 5),
  ('aguardando_teste_cliente', 'Aguardando teste do cliente', false, true, 6),
  ('aguardando_teste_tecnico', 'Aguardando teste técnico', false, false, 7),
  ('evidencias_em_analise', 'Evidências em análise', false, false, 8),
  ('aguardando_parecer_tecnico', 'Aguardando parecer técnico', false, false, 9),
  ('em_analise_garantia', 'Em análise de garantia', false, false, 10),
  ('aguardando_visita', 'Aguardando visita', false, false, 11),
  ('aguardando_peca', 'Aguardando peça', false, false, 12),
  ('aguardando_retorno', 'Aguardando retorno', false, false, 13),
  ('em_reparo', 'Em reparo', false, false, 14),
  ('em_substituicao', 'Em substituição', false, false, 15),
  ('em_teste_final', 'Em teste final', false, false, 16),
  ('aguardando_confirmacao', 'Aguardando confirmação', false, true, 17),
  ('resolvido', 'Resolvido', true, false, 18),
  ('encerrado', 'Encerrado', true, false, 19),
  ('reaberto', 'Reaberto', false, false, 20);

create table public.ticket_status_transitions (
  from_status text not null references public.ticket_statuses (code),
  to_status text not null references public.ticket_statuses (code),
  permission_code text not null,
  requires_reason boolean not null default false,
  allowed_actor_kinds text[] not null default '{human}',
  primary key (from_status, to_status),
  check (from_status <> to_status)
);

-- Máquina de estados (docs/REGRAS_DE_NEGOCIO.md §2)
insert into public.ticket_status_transitions (from_status, to_status, permission_code, requires_reason, allowed_actor_kinds) values
  ('novo', 'em_atendimento_ia', 'ticket.status', false, '{human,ai,system}'),
  ('novo', 'aguardando_identificacao', 'ticket.status', false, '{human,ai}'),
  ('novo', 'aguardando_evidencias', 'ticket.status', false, '{human,ai}'),
  ('novo', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human,ai,system}'),
  ('em_atendimento_ia', 'aguardando_identificacao', 'ticket.status', false, '{human,ai}'),
  ('em_atendimento_ia', 'aguardando_evidencias', 'ticket.status', false, '{human,ai}'),
  ('em_atendimento_ia', 'aguardando_teste_cliente', 'ticket.status', false, '{human,ai}'),
  ('em_atendimento_ia', 'evidencias_em_analise', 'ticket.status', false, '{human,ai}'),
  ('em_atendimento_ia', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human,ai,system}'),
  ('em_atendimento_ia', 'aguardando_confirmacao', 'ticket.status', false, '{human,ai}'),
  ('aguardando_identificacao', 'em_atendimento_ia', 'ticket.status', false, '{human,ai}'),
  ('aguardando_identificacao', 'aguardando_evidencias', 'ticket.status', false, '{human,ai}'),
  ('aguardando_evidencias', 'evidencias_em_analise', 'ticket.status', false, '{human,ai}'),
  ('aguardando_teste_cliente', 'evidencias_em_analise', 'ticket.status', false, '{human,ai}'),
  ('evidencias_em_analise', 'em_atendimento_ia', 'ticket.status', false, '{human,ai}'),
  ('evidencias_em_analise', 'aguardando_evidencias', 'ticket.status', false, '{human,ai}'),
  ('evidencias_em_analise', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human,ai}'),
  ('aguardando_parecer_tecnico', 'aguardando_teste_tecnico', 'ticket.status', false, '{human}'),
  ('aguardando_parecer_tecnico', 'em_analise_garantia', 'ticket.status', false, '{human}'),
  ('aguardando_parecer_tecnico', 'aguardando_visita', 'ticket.status', false, '{human}'),
  ('aguardando_parecer_tecnico', 'aguardando_retorno', 'ticket.status', false, '{human}'),
  ('aguardando_parecer_tecnico', 'aguardando_confirmacao', 'ticket.status', false, '{human}'),
  ('aguardando_parecer_tecnico', 'aguardando_evidencias', 'ticket.status', true, '{human}'),
  ('aguardando_teste_tecnico', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human}'),
  ('aguardando_teste_tecnico', 'aguardando_visita', 'ticket.status', false, '{human}'),
  ('em_analise_garantia', 'aguardando_visita', 'ticket.status', false, '{human}'),
  ('em_analise_garantia', 'aguardando_retorno', 'ticket.status', false, '{human}'),
  ('em_analise_garantia', 'aguardando_peca', 'ticket.status', false, '{human}'),
  ('em_analise_garantia', 'aguardando_confirmacao', 'ticket.status', false, '{human}'),
  ('em_analise_garantia', 'aguardando_evidencias', 'ticket.status', true, '{human}'),
  ('aguardando_visita', 'em_reparo', 'ticket.status', false, '{human}'),
  ('aguardando_visita', 'aguardando_teste_tecnico', 'ticket.status', false, '{human}'),
  ('aguardando_visita', 'aguardando_peca', 'ticket.status', false, '{human}'),
  ('aguardando_retorno', 'em_reparo', 'ticket.status', false, '{human}'),
  ('aguardando_peca', 'em_reparo', 'ticket.status', false, '{human}'),
  ('aguardando_peca', 'aguardando_visita', 'ticket.status', false, '{human}'),
  ('em_reparo', 'em_substituicao', 'ticket.status', false, '{human}'),
  ('em_reparo', 'em_teste_final', 'ticket.status', false, '{human}'),
  ('em_reparo', 'aguardando_peca', 'ticket.status', false, '{human}'),
  ('em_substituicao', 'em_teste_final', 'ticket.status', false, '{human}'),
  ('em_teste_final', 'aguardando_confirmacao', 'ticket.status', false, '{human}'),
  ('em_teste_final', 'em_reparo', 'ticket.status', true, '{human}'),
  -- Resolvido só com confirmação do cliente (IA) ou por humano com motivo
  ('aguardando_confirmacao', 'resolvido', 'ticket.status', false, '{human,ai}'),
  ('aguardando_confirmacao', 'em_atendimento_ia', 'ticket.status', false, '{human,ai}'),
  ('aguardando_confirmacao', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human,ai}'),
  ('resolvido', 'encerrado', 'ticket.close', false, '{human,system}'),
  ('resolvido', 'reaberto', 'ticket.status', true, '{human,ai}'),
  ('encerrado', 'reaberto', 'ticket.status', true, '{human,ai}'),
  ('reaberto', 'em_atendimento_ia', 'ticket.status', false, '{human,ai}'),
  ('reaberto', 'atendimento_humano', 'ticket.status', false, '{human,ai,system}'),
  ('reaberto', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human,ai}'),
  ('atendimento_humano', 'em_atendimento_ia', 'conversation.return_ai', true, '{human}'),
  ('atendimento_humano', 'aguardando_identificacao', 'ticket.status', false, '{human}'),
  ('atendimento_humano', 'aguardando_evidencias', 'ticket.status', false, '{human}'),
  ('atendimento_humano', 'aguardando_teste_cliente', 'ticket.status', false, '{human}'),
  ('atendimento_humano', 'evidencias_em_analise', 'ticket.status', false, '{human}'),
  ('atendimento_humano', 'aguardando_parecer_tecnico', 'ticket.status', false, '{human}'),
  ('atendimento_humano', 'aguardando_confirmacao', 'ticket.status', false, '{human}'),
  ('atendimento_humano', 'resolvido', 'ticket.status', true, '{human}');

-- RN-10: atendimento humano a partir de qualquer status não final
insert into public.ticket_status_transitions (from_status, to_status, permission_code, requires_reason, allowed_actor_kinds)
select s.code, 'atendimento_humano', 'ticket.status', false, '{human,ai,system}'
from public.ticket_statuses s
where not s.is_final and s.code <> 'atendimento_humano'
on conflict do nothing;

-- Encerramento manual por humano com motivo (duplicado, desistência registrada etc.). Nunca automático por pendência (RN-41).
insert into public.ticket_status_transitions (from_status, to_status, permission_code, requires_reason, allowed_actor_kinds)
select s.code, 'encerrado', 'ticket.close', true, '{human}'
from public.ticket_statuses s
where not s.is_final
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Protocolos
-- ---------------------------------------------------------------------------
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  protocol_number text not null unique check (protocol_number ~ '^ELB-[0-9]{8}-[0-9]{6}$'),
  department_id uuid not null references public.departments (id) on delete restrict,
  classification text not null check (classification in ('SUP', 'GAR', 'INS', 'MAN', 'RMA', 'COM', 'INF')),
  category text,
  priority text not null default 'normal' check (priority in ('critica', 'alta', 'normal', 'baixa')),
  priority_locked boolean not null default false,
  status text not null default 'novo' references public.ticket_statuses (code),
  channel text not null check (channel in ('whatsapp', 'portal', 'interno', 'telefone', 'email')),
  title text not null check (length(trim(title)) > 2),
  description text not null default '',
  customer_id uuid references public.customers (id) on delete restrict,
  contact_id uuid references public.customer_contacts (id) on delete restrict,
  equipment_id uuid references public.equipment (id) on delete restrict,
  first_manifestation_at timestamptz not null,
  first_manifestation_message_id uuid,
  risk_flags text[] not null default '{}',
  assigned_to uuid references public.profiles (id) on delete set null,
  related_ticket_id uuid references public.tickets (id) on delete set null,
  reopened_count int not null default 0,
  resolved_at timestamptz,
  closed_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (first_manifestation_at <= created_at + interval '5 minutes')
);
create index tickets_org_status_idx on public.tickets (organization_id, status, priority);
create index tickets_customer_idx on public.tickets (customer_id);
create index tickets_equipment_idx on public.tickets (equipment_id);
create index tickets_assigned_idx on public.tickets (assigned_to) where assigned_to is not null;
create index tickets_department_idx on public.tickets (department_id);
create index tickets_created_idx on public.tickets (organization_id, created_at desc);
create index tickets_title_trgm on public.tickets using gin (title extensions.gin_trgm_ops);

create table public.ticket_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  type text not null check (type in ('aberto', 'status', 'prioridade', 'atribuicao', 'classificacao', 'setor',
                                     'vinculo', 'nota', 'anexo', 'edicao', 'risco', 'prazo')),
  actor_kind text not null default 'human' check (actor_kind in ('human', 'ai', 'system', 'customer')),
  actor_id uuid references public.profiles (id) on delete set null,
  from_value text,
  to_value text,
  reason text,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index ticket_events_ticket_idx on public.ticket_events (ticket_id, id);

create table public.ticket_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  assignee_id uuid not null references public.profiles (id) on delete restrict,
  assigned_by uuid references public.profiles (id),
  reason text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index ticket_assignments_active on public.ticket_assignments (ticket_id) where active;

create table public.ticket_relations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  related_id uuid not null references public.tickets (id) on delete cascade,
  kind text not null check (kind in ('continuacao', 'nova_falha', 'duplicado', 'rma')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (ticket_id, related_id),
  check (ticket_id <> related_id)
);

create trigger set_updated_at before update on public.tickets for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.tickets for each row execute function private.tg_audit();

-- Eventos são somente inserção (histórico imutável)
create or replace function private.tg_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'ELB_APPEND_ONLY' using errcode = 'P0001';
end $$;
create trigger append_only before update or delete on public.ticket_events
  for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Visibilidade
-- ---------------------------------------------------------------------------
create or replace function private.my_department_ids(p_org uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select md.department_id
  from public.memberships m join public.membership_departments md on md.membership_id = m.id
  where m.profile_id = (select auth.uid()) and m.organization_id = p_org and m.active;
$$;

create or replace function private.staff_can_see_ticket(p_org uuid, p_department uuid, p_assigned uuid, p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_permission(p_org, 'ticket.read')
      or (private.has_permission(p_org, 'ticket.read.department')
          and p_department in (select private.my_department_ids(p_org)))
      or (private.has_permission(p_org, 'ticket.read.assigned')
          and (p_assigned = (select auth.uid())
               or exists (select 1 from public.ticket_assignments a
                          where a.ticket_id = p_ticket and a.active and a.assignee_id = (select auth.uid()))));
$$;

create or replace function private.can_see_ticket(p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tickets t
    where t.id = p_ticket
      and (private.staff_can_see_ticket(t.organization_id, t.department_id, t.assigned_to, t.id)
           or (t.customer_id is not null and private.is_customer_of(t.customer_id)))
  );
$$;

create or replace function private.staff_can_see_ticket_id(p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tickets t
    where t.id = p_ticket and private.staff_can_see_ticket(t.organization_id, t.department_id, t.assigned_to, t.id)
  );
$$;
grant execute on function private.can_see_ticket(uuid) to authenticated;
grant execute on function private.staff_can_see_ticket_id(uuid) to authenticated;
grant execute on function private.staff_can_see_ticket(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function private.my_department_ids(uuid) to authenticated;

alter table public.ticket_statuses enable row level security;
alter table public.ticket_status_transitions enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;
alter table public.ticket_assignments enable row level security;
alter table public.ticket_relations enable row level security;
alter table public.tickets force row level security;
alter table public.ticket_events force row level security;
alter table public.ticket_assignments force row level security;
alter table public.ticket_relations force row level security;

create policy ticket_statuses_select on public.ticket_statuses for select to authenticated using (true);
create policy transitions_select on public.ticket_status_transitions for select to authenticated using (true);

create policy tickets_select on public.tickets for select to authenticated
  using (
    private.staff_can_see_ticket(organization_id, department_id, assigned_to, id)
    or (customer_id is not null and private.is_customer_of(customer_id))
  );
-- Eventos internos (motivos, notas) só para a equipe; o portal terá visão própria na Fase 3
create policy ticket_events_select on public.ticket_events for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy ticket_assignments_select on public.ticket_assignments for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy ticket_relations_select on public.ticket_relations for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));

-- Toda escrita passa por RPC (regras críticas no banco)
revoke insert, update, delete on public.tickets, public.ticket_events, public.ticket_assignments,
  public.ticket_relations, public.ticket_statuses, public.ticket_status_transitions from authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function private.ticket_event(
  p_ticket public.tickets, p_type text, p_from text, p_to text, p_reason text, p_payload jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ticket_events (organization_id, ticket_id, type, actor_kind, actor_id, from_value, to_value, reason, payload)
  values (p_ticket.organization_id, p_ticket.id, p_type,
          coalesce(nullif(current_setting('elb.actor_kind', true), ''),
                   case when (select auth.uid()) is null then 'system' else 'human' end),
          (select auth.uid()), p_from, p_to, nullif(trim(p_reason), ''), coalesce(p_payload, '{}'::jsonb));
end $$;

create or replace function public.ticket_open(
  p_org uuid,
  p_department_code text,
  p_classification text,
  p_title text,
  p_description text default '',
  p_priority text default 'normal',
  p_customer uuid default null,
  p_contact uuid default null,
  p_equipment uuid default null,
  p_channel text default 'interno',
  p_first_manifestation_at timestamptz default null,
  p_category text default null
)
returns table (ticket_id uuid, protocol_number text)
language plpgsql security definer set search_path = '' as $$
declare
  v_dept uuid;
  v_ticket public.tickets;
  v_is_staff boolean := private.has_permission(p_org, 'ticket.write');
begin
  if (select auth.uid()) is null then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  -- Cliente do portal pode abrir protocolo para o próprio cadastro (Fase 3); demais exigem ticket.write
  if not v_is_staff and not (p_channel = 'portal' and p_customer is not null and private.is_customer_of(p_customer)) then
    raise exception 'ELB_FORBIDDEN' using errcode = 'P0001', detail = 'ticket.write';
  end if;

  select id into v_dept from public.departments
   where organization_id = p_org and code = p_department_code and active;
  if v_dept is null then raise exception 'ELB_INVALID_DEPARTMENT' using errcode = 'P0001'; end if;

  if p_customer is not null and not exists (select 1 from public.customers where id = p_customer and organization_id = p_org) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if p_contact is not null and not exists (
    select 1 from public.customer_contacts where id = p_contact and organization_id = p_org
      and (p_customer is null or customer_id = p_customer)) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if p_equipment is not null and not exists (
    select 1 from public.equipment where id = p_equipment and organization_id = p_org
      and (p_customer is null or current_customer_id is null or current_customer_id = p_customer)) then
    raise exception 'ELB_EQUIPMENT_CUSTOMER_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.tickets (organization_id, protocol_number, department_id, classification, category, priority,
                              priority_locked, channel, title, description, customer_id, contact_id, equipment_id,
                              first_manifestation_at, created_by)
  values (p_org, private.fn_next_protocol('ELB'), v_dept, p_classification, nullif(trim(p_category), ''),
          p_priority, p_priority = 'critica', p_channel, trim(p_title), coalesce(p_description, ''),
          p_customer, p_contact, p_equipment,
          least(coalesce(p_first_manifestation_at, now()), now()), (select auth.uid()))
  returning * into v_ticket;

  perform private.ticket_event(v_ticket, 'aberto', null, 'novo', null,
    jsonb_build_object('protocol_number', v_ticket.protocol_number, 'channel', p_channel, 'priority', p_priority));
  perform private.ticket_apply_sla(v_ticket.id);

  return query select v_ticket.id, v_ticket.protocol_number;
end $$;

-- Marcos de SLA cumpridos por ação humana (Fase 1); IA e decisões formais refinam nas Fases 3 e 5
create or replace function private.ticket_mark_milestones(p_ticket uuid, p_to_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.ticket_deadlines set met_at = now()
   where ticket_id = p_ticket and kind = 'interno' and met_at is null
     and milestone in ('primeira_resposta', 'analise_humana');
  if p_to_status in ('aguardando_visita', 'aguardando_retorno', 'aguardando_teste_tecnico', 'em_analise_garantia',
                     'em_reparo', 'aguardando_confirmacao', 'aguardando_evidencias', 'resolvido', 'encerrado') then
    update public.ticket_deadlines set met_at = now()
     where ticket_id = p_ticket and kind = 'interno' and met_at is null and milestone = 'decisao_mesmo_dia';
  end if;
end $$;

create or replace function public.ticket_change_status(p_ticket uuid, p_to text, p_reason text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_rule public.ticket_status_transitions;
  v_actor text := coalesce(nullif(current_setting('elb.actor_kind', true), ''), 'human');
  v_event bigint;
begin
  select * into v_ticket from public.tickets where id = p_ticket for update;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_rule from public.ticket_status_transitions where from_status = v_ticket.status and to_status = p_to;
  if v_rule.from_status is null or not (v_actor = any (v_rule.allowed_actor_kinds)) then
    raise exception 'ELB_INVALID_TRANSITION' using errcode = 'P0001', detail = v_ticket.status || ' -> ' || p_to;
  end if;
  perform private.require_permission(v_ticket.organization_id, v_rule.permission_code);
  if v_rule.requires_reason and nullif(trim(p_reason), '') is null then
    raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001';
  end if;

  update public.tickets
     set status = p_to,
         resolved_at = case when p_to = 'resolvido' then now() when p_to = 'reaberto' then null else resolved_at end,
         closed_at = case when p_to = 'encerrado' then now() when p_to = 'reaberto' then null else closed_at end,
         reopened_count = reopened_count + case when p_to = 'reaberto' then 1 else 0 end
   where id = p_ticket;

  perform private.ticket_event(v_ticket, 'status', v_ticket.status, p_to, p_reason);
  select max(id) into v_event from public.ticket_events where ticket_id = p_ticket;
  if v_actor = 'human' then perform private.ticket_mark_milestones(p_ticket, p_to); end if;
  return v_event;
end $$;

create or replace function public.ticket_set_priority(p_ticket uuid, p_priority text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets;
begin
  select * into v_ticket from public.tickets where id = p_ticket for update;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_priority not in ('critica', 'alta', 'normal', 'baixa') then raise exception 'ELB_INVALID_PRIORITY' using errcode = 'P0001'; end if;
  if p_priority = v_ticket.priority then return; end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.status');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  -- RN-22: prioridade crítica travada só é rebaixada por quem tem ticket.priority.unlock
  if v_ticket.priority_locked and p_priority <> 'critica' then
    perform private.require_permission(v_ticket.organization_id, 'ticket.priority.unlock');
  end if;
  update public.tickets
     set priority = p_priority,
         priority_locked = (p_priority = 'critica')
   where id = p_ticket;
  perform private.ticket_event(v_ticket, 'prioridade', v_ticket.priority, p_priority, p_reason);
  perform private.ticket_apply_sla(p_ticket);
end $$;

create or replace function public.ticket_assign(p_ticket uuid, p_assignee uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets;
begin
  select * into v_ticket from public.tickets where id = p_ticket for update;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.assign');
  if p_assignee is not null and not exists (
    select 1 from public.memberships where profile_id = p_assignee and organization_id = v_ticket.organization_id and active) then
    raise exception 'ELB_INVALID_ASSIGNEE' using errcode = 'P0001';
  end if;
  update public.ticket_assignments set active = false where ticket_id = p_ticket and active;
  if p_assignee is not null then
    insert into public.ticket_assignments (organization_id, ticket_id, assignee_id, assigned_by, reason)
    values (v_ticket.organization_id, p_ticket, p_assignee, (select auth.uid()), nullif(trim(p_reason), ''));
  end if;
  update public.tickets set assigned_to = p_assignee where id = p_ticket;
  perform private.ticket_event(v_ticket, 'atribuicao', v_ticket.assigned_to::text, p_assignee::text, p_reason);
end $$;

-- Edição de dados descritivos e vínculos; setor e classificação geram eventos próprios (RN-02: número não muda)
create or replace function public.ticket_update_details(
  p_ticket uuid,
  p_title text default null,
  p_description text default null,
  p_category text default null,
  p_classification text default null,
  p_department_code text default null,
  p_customer uuid default null,
  p_equipment uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets; v_dept uuid;
begin
  select * into v_ticket from public.tickets where id = p_ticket for update;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.write');

  if p_department_code is not null then
    select id into v_dept from public.departments where organization_id = v_ticket.organization_id and code = p_department_code and active;
    if v_dept is null then raise exception 'ELB_INVALID_DEPARTMENT' using errcode = 'P0001'; end if;
  end if;
  if p_customer is not null and not exists (select 1 from public.customers where id = p_customer and organization_id = v_ticket.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if p_equipment is not null and not exists (select 1 from public.equipment where id = p_equipment and organization_id = v_ticket.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;

  update public.tickets set
    title = coalesce(nullif(trim(p_title), ''), title),
    description = coalesce(p_description, description),
    category = coalesce(nullif(trim(p_category), ''), category),
    classification = coalesce(p_classification, classification),
    department_id = coalesce(v_dept, department_id),
    customer_id = coalesce(p_customer, customer_id),
    equipment_id = coalesce(p_equipment, equipment_id)
  where id = p_ticket;

  if p_classification is not null and p_classification <> v_ticket.classification then
    perform private.ticket_event(v_ticket, 'classificacao', v_ticket.classification, p_classification, null);
  end if;
  if v_dept is not null and v_dept <> v_ticket.department_id then
    perform private.ticket_event(v_ticket, 'setor', v_ticket.department_id::text, v_dept::text, null);
  end if;
  if coalesce(nullif(trim(p_title), ''), v_ticket.title) <> v_ticket.title
     or (p_description is not null and p_description <> v_ticket.description)
     or (p_customer is not null and p_customer is distinct from v_ticket.customer_id)
     or (p_equipment is not null and p_equipment is distinct from v_ticket.equipment_id) then
    perform private.ticket_event(v_ticket, 'edicao', null, null, null);
  end if;
end $$;

create or replace function public.ticket_add_note(p_ticket uuid, p_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets;
begin
  select * into v_ticket from public.tickets where id = p_ticket;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.write');
  if nullif(trim(p_text), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  perform private.ticket_event(v_ticket, 'nota', null, null, trim(p_text));
  perform private.ticket_mark_milestones(p_ticket, v_ticket.status);
end $$;

create or replace function public.ticket_link(p_ticket uuid, p_related uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets;
begin
  select * into v_ticket from public.tickets where id = p_ticket;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.write');
  if not exists (select 1 from public.tickets where id = p_related and organization_id = v_ticket.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  insert into public.ticket_relations (organization_id, ticket_id, related_id, kind, created_by)
  values (v_ticket.organization_id, p_ticket, p_related, p_kind, (select auth.uid()))
  on conflict (ticket_id, related_id) do update set kind = excluded.kind;
  perform private.ticket_event(v_ticket, 'vinculo', null, p_related::text, null, jsonb_build_object('kind', p_kind));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.ticket_open(uuid, text, text, text, text, text, uuid, uuid, uuid, text, timestamptz, text)',
    'public.ticket_change_status(uuid, text, text)',
    'public.ticket_set_priority(uuid, text, text)',
    'public.ticket_assign(uuid, uuid, text)',
    'public.ticket_update_details(uuid, text, text, text, text, text, uuid, uuid)',
    'public.ticket_add_note(uuid, text)',
    'public.ticket_link(uuid, uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
