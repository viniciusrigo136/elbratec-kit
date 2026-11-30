-- 0023 · Assistência técnica: técnicos e qualificações, ordens de serviço, visitas, RMA (GARANTIAS_E_SLA.md §4).
-- OS e RMA só existem a partir de uma decisão humana registrada; visita só com técnico qualificado e sem conflito de agenda.

-- ---------------------------------------------------------------------------
-- Técnicos
-- ---------------------------------------------------------------------------
create table public.technicians (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  profile_id uuid not null references public.profiles (id) on delete restrict,
  -- {"NR10":"2027-05-01","NR10-SEP":"2027-05-01","NR35":"2026-12-31"} — código → validade
  qualifications jsonb not null default '{}'::jsonb check (jsonb_typeof(qualifications) = 'object'),
  regions text[] not null default '{}',
  specialties text[] not null default '{}' check (specialties <@ array['ac', 'dc', 'split', 'inversor', 'bess', 'outro']),
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, profile_id)
);

-- ---------------------------------------------------------------------------
-- Ordens de serviço
-- ---------------------------------------------------------------------------
create table public.service_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  number text not null unique,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  decision_id uuid not null references public.decisions (id) on delete restrict,
  equipment_id uuid references public.equipment (id) on delete restrict,
  type text not null check (type in ('visita_tecnica', 'reparo_local', 'substituicao', 'comissionamento', 'manutencao')),
  status text not null default 'aberta' check (status in ('aberta', 'agendada', 'em_execucao', 'concluida', 'cancelada')),
  description text not null,
  authorized_by uuid not null references public.profiles (id),
  closed_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index service_orders_ticket on public.service_orders (ticket_id);
create index service_orders_org_status on public.service_orders (organization_id, status, created_at desc);

create table public.service_visits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  service_order_id uuid not null references public.service_orders (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  technician_id uuid not null references public.technicians (id) on delete restrict,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  required_qualifications text[] not null default '{}',
  status text not null default 'agendada' check (status in ('agendada', 'em_andamento', 'concluida', 'nao_realizada', 'cancelada')),
  checkin_at timestamptz,
  checkin_location jsonb,
  checkout_at timestamptz,
  report text,
  outcome text check (outcome in ('resolvido', 'pendente', 'retorno_necessario', 'cliente_ausente')),
  checklist_run_id uuid references public.checklist_runs (id) on delete set null,
  cancel_reason text,
  scheduled_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scheduled_end > scheduled_start),
  check (status <> 'concluida' or (checkin_at is not null and checkout_at is not null and nullif(trim(report), '') is not null and outcome is not null))
);
create index service_visits_tech_time on public.service_visits (technician_id, scheduled_start) where status in ('agendada', 'em_andamento');
create index service_visits_org_time on public.service_visits (organization_id, scheduled_start);

-- ---------------------------------------------------------------------------
-- RMA (retorno de material) com etapas registradas
-- ---------------------------------------------------------------------------
create table public.rma_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  rma_number text not null unique,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  decision_id uuid not null references public.decisions (id) on delete restrict,
  equipment_id uuid references public.equipment (id) on delete restrict,
  status text not null default 'autorizado' check (status in (
    'autorizado', 'coleta', 'em_transito', 'recebido', 'diagnostico', 'orcamento', 'reparo', 'teste_final', 'devolucao', 'concluido', 'cancelado')),
  logistics jsonb not null default '{}'::jsonb check (jsonb_typeof(logistics) = 'object'),
  logistics_cost_brl numeric(14, 2) not null default 0 check (logistics_cost_brl >= 0),
  expense_limit_id uuid references public.approval_limits (id) on delete restrict,
  tracking_code text,
  received_photos uuid[] not null default '{}',
  costs jsonb not null default '[]'::jsonb check (jsonb_typeof(costs) = 'array'),
  accepted_by_name text,
  accepted_at timestamptz,
  authorized_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Recebimento sem fotos não existe (GARANTIAS_E_SLA.md §4)
  check (status in ('autorizado', 'coleta', 'em_transito', 'cancelado') or cardinality(received_photos) > 0)
);
create index rma_cases_org_status on public.rma_cases (organization_id, status, created_at desc);

create table public.rma_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  rma_id uuid not null references public.rma_cases (id) on delete restrict,
  from_status text,
  to_status text not null,
  note text,
  attachment_ids uuid[] not null default '{}',
  actor_id uuid references public.profiles (id),
  occurred_at timestamptz not null default now()
);
create index rma_events_rma on public.rma_events (rma_id, occurred_at);
create trigger append_only before update or delete on public.rma_events for each row execute function private.tg_append_only();

create table public.rma_transitions (
  from_status text not null,
  to_status text not null,
  primary key (from_status, to_status)
);
insert into public.rma_transitions values
  ('autorizado', 'coleta'), ('autorizado', 'em_transito'), ('coleta', 'em_transito'), ('em_transito', 'recebido'),
  ('recebido', 'diagnostico'), ('diagnostico', 'orcamento'), ('diagnostico', 'reparo'), ('diagnostico', 'devolucao'),
  ('orcamento', 'reparo'), ('orcamento', 'devolucao'), ('reparo', 'teste_final'), ('teste_final', 'reparo'),
  ('teste_final', 'devolucao'), ('devolucao', 'concluido'),
  ('autorizado', 'cancelado'), ('coleta', 'cancelado'), ('em_transito', 'cancelado');

create trigger set_updated_at before update on public.technicians for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.service_orders for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.service_visits for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.rma_cases for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.technicians for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.service_orders for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.service_visits for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.rma_cases for each row execute function private.tg_audit();

-- Técnico vê as próprias visitas e o protocolo delas
create or replace function private.my_technician_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.technicians where profile_id = (select auth.uid()) and active;
$$;
grant execute on function private.my_technician_ids() to authenticated;

create or replace function private.is_visit_technician(p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.service_visits v where v.ticket_id = p_ticket and v.status in ('agendada', 'em_andamento', 'concluida')
                   and v.technician_id in (select private.my_technician_ids()));
$$;
grant execute on function private.is_visit_technician(uuid) to authenticated;

alter table public.technicians enable row level security;
alter table public.service_orders enable row level security;
alter table public.service_visits enable row level security;
alter table public.rma_cases enable row level security;
alter table public.rma_events enable row level security;
alter table public.rma_transitions enable row level security;
alter table public.technicians force row level security;
alter table public.service_orders force row level security;
alter table public.service_visits force row level security;
alter table public.rma_cases force row level security;
alter table public.rma_events force row level security;
alter table public.rma_transitions force row level security;

create policy technicians_select on public.technicians for select to authenticated
  using (private.has_permission(organization_id, 'visit.manage') or profile_id = (select auth.uid()));
create policy service_orders_select on public.service_orders for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id) or private.is_visit_technician(ticket_id));
create policy service_visits_select on public.service_visits for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id) or technician_id in (select private.my_technician_ids()));
create policy rma_cases_select on public.rma_cases for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy rma_events_select on public.rma_events for select to authenticated
  using (exists (select 1 from public.rma_cases r where r.id = rma_id and private.staff_can_see_ticket_id(r.ticket_id)));
create policy rma_transitions_select on public.rma_transitions for select to authenticated using (true);
revoke insert, update, delete on public.technicians, public.service_orders, public.service_visits, public.rma_cases,
  public.rma_events, public.rma_transitions from authenticated;

-- ---------------------------------------------------------------------------
-- Cadastro de técnicos
-- ---------------------------------------------------------------------------
create or replace function public.technician_save(p_org uuid, p_profile uuid, p_qualifications jsonb, p_regions text[],
                                                  p_specialties text[], p_active boolean default true, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.require_permission(p_org, 'visit.manage');
  if not exists (select 1 from public.memberships where organization_id = p_org and profile_id = p_profile and active) then
    raise exception 'ELB_INVALID_ASSIGNEE' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_qualifications, '{}'::jsonb)) <> 'object'
     or exists (select 1 from jsonb_each_text(coalesce(p_qualifications, '{}'::jsonb)) q where q.value !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001', detail = 'qualificação: {"NR10":"AAAA-MM-DD"}';
  end if;
  insert into public.technicians (organization_id, profile_id, qualifications, regions, specialties, active, notes)
  values (p_org, p_profile, coalesce(p_qualifications, '{}'::jsonb), coalesce(p_regions, '{}'), coalesce(p_specialties, '{}'),
          coalesce(p_active, true), nullif(trim(p_notes), ''))
  on conflict (organization_id, profile_id) do update
    set qualifications = excluded.qualifications, regions = excluded.regions, specialties = excluded.specialties,
        active = excluded.active, notes = excluded.notes
  returning id into v;
  return v;
end $$;

-- Qualificações exigidas: elétricas (AC/DC/inversor/BESS) pedem NR10 vigente; o agendamento pode acrescentar outras
create or replace function private.default_visit_qualifications(p_ticket uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case when pm.family in ('ac', 'dc', 'split', 'inversor', 'bess') or pm.family is null then array['NR10'] else '{}'::text[] end
  from public.tickets t left join public.equipment e on e.id = t.equipment_id left join public.product_models pm on pm.id = e.model_id
  where t.id = p_ticket;
$$;

-- ---------------------------------------------------------------------------
-- Ordem de serviço (a partir de uma decisão humana do protocolo)
-- ---------------------------------------------------------------------------
create or replace function public.service_order_open(p_ticket uuid, p_decision uuid, p_type text, p_description text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; d public.decisions; v uuid;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'visit.manage');
  select * into d from public.decisions where id = p_decision and ticket_id = t.id;
  if d.id is null or d.kind not in ('visita', 'reparar', 'substituir_componente', 'substituir_equipamento', 'aprovar_garantia', 'garantia_parcial') then
    raise exception 'ELB_DECISION_REQUIRED' using errcode = 'P0001';
  end if;
  if nullif(trim(p_description), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.service_orders (organization_id, number, ticket_id, decision_id, equipment_id, type, description, authorized_by)
  values (t.organization_id, private.fn_next_protocol('OS'), t.id, d.id, t.equipment_id, p_type, trim(p_description), d.author_id)
  returning id into v;
  perform private.ticket_event(t, 'ordem_servico', null, 'aberta', null,
                               jsonb_build_object('service_order_id', v, 'numero', (select number from public.service_orders where id = v)));
  return v;
end $$;

create or replace function public.service_order_close(p_order uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.service_orders; t public.tickets;
begin
  select * into o from public.service_orders where id = p_order for update;
  if o.id is null or not private.staff_can_see_ticket_id(o.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(o.organization_id, 'visit.manage');
  if p_status not in ('concluida', 'cancelada') or o.status in ('concluida', 'cancelada') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_status = 'cancelada' and nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if p_status = 'concluida' and exists (select 1 from public.service_visits where service_order_id = o.id and status in ('agendada', 'em_andamento')) then
    raise exception 'ELB_OPEN_VISITS' using errcode = 'P0001';
  end if;
  update public.service_orders set status = p_status, closed_at = now(), cancel_reason = nullif(trim(p_reason), '') where id = o.id;
  select * into t from public.tickets where id = o.ticket_id;
  perform private.ticket_event(t, 'ordem_servico', o.status, p_status, p_reason, jsonb_build_object('service_order_id', o.id));
end $$;

-- ---------------------------------------------------------------------------
-- Visitas
-- ---------------------------------------------------------------------------
create or replace function public.visit_schedule(p_order uuid, p_technician uuid, p_start timestamptz, p_end timestamptz,
                                                 p_extra_qualifications text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.service_orders; tech public.technicians; t public.tickets; v uuid; v_req text[]; v_missing text[];
begin
  select * into o from public.service_orders where id = p_order for update;
  if o.id is null or not private.staff_can_see_ticket_id(o.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(o.organization_id, 'visit.manage');
  if o.status in ('concluida', 'cancelada') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_end <= p_start or p_start < now() - interval '1 hour' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  select * into tech from public.technicians where id = p_technician and organization_id = o.organization_id and active;
  if tech.id is null then raise exception 'ELB_INVALID_ASSIGNEE' using errcode = 'P0001'; end if;
  v_req := array(select distinct q from unnest(private.default_visit_qualifications(o.ticket_id) || coalesce(p_extra_qualifications, '{}')) q
                 where nullif(trim(q), '') is not null);
  -- Qualificação vigente até o fim da janela da visita
  v_missing := array(select q from unnest(v_req) q
                     where not (tech.qualifications ? q) or (tech.qualifications ->> q)::date < (p_end at time zone 'America/Sao_Paulo')::date);
  if cardinality(v_missing) > 0 then
    raise exception 'ELB_TECHNICIAN_NOT_QUALIFIED' using errcode = 'P0001', detail = array_to_string(v_missing, ', ');
  end if;
  if exists (select 1 from public.service_visits sv where sv.technician_id = tech.id and sv.status in ('agendada', 'em_andamento')
               and tstzrange(sv.scheduled_start, sv.scheduled_end) && tstzrange(p_start, p_end)) then
    raise exception 'ELB_SCHEDULE_CONFLICT' using errcode = 'P0001';
  end if;
  insert into public.service_visits (organization_id, service_order_id, ticket_id, technician_id, scheduled_start, scheduled_end,
                                     required_qualifications, scheduled_by)
  values (o.organization_id, o.id, o.ticket_id, tech.id, p_start, p_end, v_req, (select auth.uid()))
  returning id into v;
  update public.service_orders set status = 'agendada' where id = o.id and status = 'aberta';
  select * into t from public.tickets where id = o.ticket_id;
  perform private.ticket_event(t, 'visita', null, 'agendada', null,
                               jsonb_build_object('visit_id', v, 'inicio', p_start, 'fim', p_end, 'tecnico', tech.profile_id));
  insert into public.notifications (organization_id, recipient_id, type, title, body, link)
  values (o.organization_id, tech.profile_id, 'visita', 'Visita agendada: ' || t.protocol_number,
          to_char(p_start at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), '/visitas');
  return v;
end $$;

create or replace function private.visit_actor_check(p_visit public.service_visits)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_visit.technician_id in (select private.my_technician_ids()) then return; end if;
  perform private.require_permission(p_visit.organization_id, 'visit.manage');
end $$;

create or replace function public.visit_check_in(p_visit uuid, p_location jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare sv public.service_visits; t public.tickets;
begin
  select * into sv from public.service_visits where id = p_visit for update;
  if sv.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.visit_actor_check(sv);
  if sv.status <> 'agendada' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.service_visits set status = 'em_andamento', checkin_at = now(), checkin_location = p_location where id = sv.id;
  update public.service_orders set status = 'em_execucao' where id = sv.service_order_id and status in ('aberta', 'agendada');
  select * into t from public.tickets where id = sv.ticket_id;
  perform private.ticket_event(t, 'visita', 'agendada', 'em_andamento', null, jsonb_build_object('visit_id', sv.id));
end $$;

create or replace function public.visit_check_out(p_visit uuid, p_report text, p_outcome text, p_checklist_run uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare sv public.service_visits; t public.tickets;
begin
  select * into sv from public.service_visits where id = p_visit for update;
  if sv.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.visit_actor_check(sv);
  if sv.status <> 'em_andamento' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_report, ''))) < 20 then raise exception 'ELB_REPORT_REQUIRED' using errcode = 'P0001'; end if;
  if p_checklist_run is not null and not exists (select 1 from public.checklist_runs where id = p_checklist_run and ticket_id = sv.ticket_id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.service_visits set status = 'concluida', checkout_at = now(), report = trim(p_report), outcome = p_outcome,
         checklist_run_id = p_checklist_run where id = sv.id;
  select * into t from public.tickets where id = sv.ticket_id;
  perform private.ticket_event(t, 'visita', 'em_andamento', 'concluida', null,
                               jsonb_build_object('visit_id', sv.id, 'resultado', p_outcome));
  perform private.notify_roles(sv.organization_id, 'visit.manage', 'visita', 'Visita concluída: ' || t.protocol_number,
                               p_outcome, '/protocolos/' || t.id);
end $$;

create or replace function public.visit_cancel(p_visit uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare sv public.service_visits; t public.tickets;
begin
  select * into sv from public.service_visits where id = p_visit for update;
  if sv.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.visit_actor_check(sv);
  if p_status not in ('cancelada', 'nao_realizada') or sv.status not in ('agendada', 'em_andamento') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.service_visits set status = p_status, cancel_reason = trim(p_reason) where id = sv.id;
  select * into t from public.tickets where id = sv.ticket_id;
  perform private.ticket_event(t, 'visita', sv.status, p_status, p_reason, jsonb_build_object('visit_id', sv.id));
end $$;

-- ---------------------------------------------------------------------------
-- RMA
-- ---------------------------------------------------------------------------
create or replace function public.rma_open(p_ticket uuid, p_decision uuid, p_logistics jsonb default '{}'::jsonb, p_logistics_cost numeric default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; d public.decisions; v uuid; v_limit uuid; v_max numeric;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'rma.manage');
  perform private.require_permission(t.organization_id, 'repair.authorize');
  select * into d from public.decisions where id = p_decision and ticket_id = t.id;
  if d.id is null or d.kind not in ('retorno', 'reparar', 'substituir_componente', 'substituir_equipamento', 'aprovar_garantia', 'garantia_parcial', 'fabricante') then
    raise exception 'ELB_DECISION_REQUIRED' using errcode = 'P0001';
  end if;
  if coalesce(p_logistics_cost, 0) < 0 then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if coalesce(p_logistics_cost, 0) > 0 then
    perform private.require_permission(t.organization_id, 'expense.authorize');
    select limit_id, max_value into v_limit, v_max from private.approval_limit_for(t.organization_id, 'expense', t.department_id);
    if v_limit is null or p_logistics_cost > v_max then
      raise exception 'ELB_APPROVAL_LIMIT' using errcode = 'P0001', detail = format('alçada expense: %s', coalesce(v_max::text, 'nenhuma'));
    end if;
  end if;
  insert into public.rma_cases (organization_id, rma_number, ticket_id, decision_id, equipment_id, logistics, logistics_cost_brl,
                                expense_limit_id, authorized_by)
  values (t.organization_id, private.fn_next_protocol('RMA'), t.id, d.id, t.equipment_id, coalesce(p_logistics, '{}'::jsonb),
          coalesce(p_logistics_cost, 0), v_limit, (select auth.uid()))
  returning id into v;
  insert into public.rma_events (organization_id, rma_id, from_status, to_status, note, actor_id)
  values (t.organization_id, v, null, 'autorizado', null, (select auth.uid()));
  perform private.ticket_event(t, 'rma', null, 'autorizado', null,
                               jsonb_build_object('rma_id', v, 'numero', (select rma_number from public.rma_cases where id = v)));
  return v;
end $$;

create or replace function public.rma_advance(p_rma uuid, p_to text, p_note text default null, p_photos uuid[] default '{}',
                                              p_tracking text default null, p_accepted_by text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.rma_cases; t public.tickets; v_photos uuid[];
begin
  select * into r from public.rma_cases where id = p_rma for update;
  if r.id is null or not private.staff_can_see_ticket_id(r.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(r.organization_id, 'rma.manage');
  if not exists (select 1 from public.rma_transitions where from_status = r.status and to_status = p_to) then
    raise exception 'ELB_INVALID_TRANSITION' using errcode = 'P0001', detail = r.status || ' -> ' || p_to;
  end if;
  if p_to = 'cancelado' and nullif(trim(p_note), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(coalesce(p_photos, '{}')) f
              where not exists (select 1 from public.attachments a where a.id = f and a.ticket_id = r.ticket_id and a.scan_status = 'limpo')) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001', detail = 'foto fora do protocolo ou não liberada';
  end if;
  v_photos := r.received_photos;
  if p_to = 'recebido' then
    if cardinality(coalesce(p_photos, '{}')) = 0 then raise exception 'ELB_PHOTOS_REQUIRED' using errcode = 'P0001'; end if;
    v_photos := p_photos;
  end if;
  if p_to = 'concluido' and nullif(trim(p_accepted_by), '') is null then raise exception 'ELB_ACCEPTANCE_REQUIRED' using errcode = 'P0001'; end if;
  update public.rma_cases
     set status = p_to, received_photos = v_photos, tracking_code = coalesce(nullif(trim(p_tracking), ''), tracking_code),
         accepted_by_name = case when p_to = 'concluido' then trim(p_accepted_by) else accepted_by_name end,
         accepted_at = case when p_to = 'concluido' then now() else accepted_at end
   where id = r.id;
  insert into public.rma_events (organization_id, rma_id, from_status, to_status, note, attachment_ids, actor_id)
  values (r.organization_id, r.id, r.status, p_to, nullif(trim(p_note), ''), coalesce(p_photos, '{}'), (select auth.uid()));
  select * into t from public.tickets where id = r.ticket_id;
  perform private.ticket_event(t, 'rma', r.status, p_to, p_note, jsonb_build_object('rma_id', r.id));
end $$;

revoke all on function public.technician_save(uuid, uuid, jsonb, text[], text[], boolean, text),
  public.service_order_open(uuid, uuid, text, text), public.service_order_close(uuid, text, text),
  public.visit_schedule(uuid, uuid, timestamptz, timestamptz, text[]), public.visit_check_in(uuid, jsonb),
  public.visit_check_out(uuid, text, text, uuid), public.visit_cancel(uuid, text, text),
  public.rma_open(uuid, uuid, jsonb, numeric), public.rma_advance(uuid, text, text, uuid[], text, text) from public, anon;
grant execute on function public.technician_save(uuid, uuid, jsonb, text[], text[], boolean, text),
  public.service_order_open(uuid, uuid, text, text), public.service_order_close(uuid, text, text),
  public.visit_schedule(uuid, uuid, timestamptz, timestamptz, text[]), public.visit_check_in(uuid, jsonb),
  public.visit_check_out(uuid, text, text, uuid), public.visit_cancel(uuid, text, text),
  public.rma_open(uuid, uuid, jsonb, numeric), public.rma_advance(uuid, text, text, uuid[], text, text) to authenticated;
revoke all on function private.default_visit_qualifications(uuid), private.visit_actor_check(public.service_visits)
  from public, anon, authenticated;
