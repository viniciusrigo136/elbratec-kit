-- 0008 · Calendário útil, políticas de SLA e prazos (GARANTIAS_E_SLA.md §5). Metas internas ≠ prazos legais.

create table public.business_calendars (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null,
  timezone text not null default 'America/Sao_Paulo',
  -- {"1": ["08:00","18:00"], ..., "5": [...]} — chaves = ISODOW (1 segunda ... 7 domingo)
  work_hours jsonb not null,
  cutoff_time time not null default '16:00',
  holidays date[] not null default '{}',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index business_calendars_default on public.business_calendars (organization_id) where is_default;

create table public.sla_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  department_id uuid references public.departments (id) on delete cascade,
  priority text not null check (priority in ('critica', 'alta', 'normal', 'baixa')),
  -- [{"code":"analise_humana","label":"Análise humana","minutes":120,"business":true},
  --  {"code":"decisao_mesmo_dia","label":"Decisão do próximo passo","same_business_day":true}]
  milestones jsonb not null,
  version int not null default 1,
  active boolean not null default true,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index sla_policies_active on public.sla_policies (organization_id, coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid), priority)
  where active;

create table public.ticket_deadlines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  kind text not null check (kind in ('interno', 'legal')),
  milestone text not null,
  label text not null,
  starts_at timestamptz not null,
  due_at timestamptz not null,
  paused boolean not null default false,
  met_at timestamptz,
  breached_at timestamptz,
  sla_policy_id uuid references public.sla_policies (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Prazo legal nunca é pausado (spec §14, ADR-007)
  check (kind <> 'legal' or paused = false),
  unique (ticket_id, kind, milestone)
);
create index ticket_deadlines_open_idx on public.ticket_deadlines (organization_id, due_at) where met_at is null;

-- Prazo legal: sem alteração de datas depois de criado (só cumprimento/violação)
create or replace function private.tg_legal_deadline_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.kind = 'legal' and (new.starts_at <> old.starts_at or new.due_at <> old.due_at or new.paused) then
    raise exception 'ELB_LEGAL_DEADLINE_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger legal_guard before update on public.ticket_deadlines
  for each row execute function private.tg_legal_deadline_guard();
create or replace function private.tg_legal_deadline_no_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.kind = 'legal' then raise exception 'ELB_LEGAL_DEADLINE_IMMUTABLE' using errcode = 'P0001'; end if;
  return old;
end $$;
create trigger legal_no_delete before delete on public.ticket_deadlines
  for each row execute function private.tg_legal_deadline_no_delete();

create trigger set_updated_at before update on public.business_calendars for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.business_calendars for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.sla_policies for each row execute function private.tg_audit();

-- ---------------------------------------------------------------------------
-- Cálculo em horas úteis
-- ---------------------------------------------------------------------------
create or replace function private.is_business_day(p_day date, p_cal public.business_calendars)
returns boolean language sql stable set search_path = '' as $$
  select not (p_day = any (p_cal.holidays))
     and jsonb_array_length(coalesce(p_cal.work_hours -> extract(isodow from p_day)::text, '[]'::jsonb)) = 2;
$$;

create or replace function private.add_business_minutes(p_start timestamptz, p_minutes int, p_calendar uuid)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  v_cal public.business_calendars;
  v_local timestamp;
  v_day date;
  v_open timestamp;
  v_close timestamp;
  v_cursor timestamp;
  v_remaining int := greatest(p_minutes, 0);
  v_available int;
  i int := 0;
begin
  select * into v_cal from public.business_calendars where id = p_calendar;
  if v_cal.id is null then raise exception 'ELB_CALENDAR_NOT_FOUND' using errcode = 'P0001'; end if;
  v_local := p_start at time zone v_cal.timezone;
  loop
    i := i + 1;
    if i > 400 then raise exception 'ELB_CALENDAR_NO_BUSINESS_DAYS' using errcode = 'P0001'; end if;
    v_day := v_local::date;
    if private.is_business_day(v_day, v_cal) then
      v_open := v_day + (v_cal.work_hours -> extract(isodow from v_day)::text ->> 0)::time;
      v_close := v_day + (v_cal.work_hours -> extract(isodow from v_day)::text ->> 1)::time;
      v_cursor := greatest(v_local, v_open);
      if v_cursor < v_close then
        v_available := floor(extract(epoch from (v_close - v_cursor)) / 60);
        if v_remaining <= v_available then
          return (v_cursor + make_interval(mins => v_remaining)) at time zone v_cal.timezone;
        end if;
        v_remaining := v_remaining - v_available;
      end if;
    end if;
    v_local := (v_day + 1)::timestamp;
  end loop;
end $$;

-- "Mesmo dia útil": corte do dia se ainda antes do horário de corte; senão, corte do próximo dia útil
create or replace function private.same_business_day_cutoff(p_start timestamptz, p_calendar uuid)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  v_cal public.business_calendars;
  v_local timestamp;
  v_day date;
  i int := 0;
begin
  select * into v_cal from public.business_calendars where id = p_calendar;
  v_local := p_start at time zone v_cal.timezone;
  v_day := v_local::date;
  if private.is_business_day(v_day, v_cal) and v_local::time < v_cal.cutoff_time then
    return (v_day + v_cal.cutoff_time) at time zone v_cal.timezone;
  end if;
  loop
    i := i + 1;
    if i > 400 then raise exception 'ELB_CALENDAR_NO_BUSINESS_DAYS' using errcode = 'P0001'; end if;
    v_day := v_day + 1;
    exit when private.is_business_day(v_day, v_cal);
  end loop;
  return (v_day + v_cal.cutoff_time) at time zone v_cal.timezone;
end $$;

-- Aplica (ou reaplica após mudança de prioridade) os prazos internos ainda não cumpridos.
-- Contagem a partir da PRIMEIRA MANIFESTAÇÃO do cliente (spec §6.1), não da abertura do protocolo.
create or replace function private.ticket_apply_sla(p_ticket uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_policy public.sla_policies;
  v_cal uuid;
  m jsonb;
  v_due timestamptz;
begin
  select * into v_ticket from public.tickets where id = p_ticket;
  select id into v_cal from public.business_calendars where organization_id = v_ticket.organization_id and is_default;
  select * into v_policy from public.sla_policies
   where organization_id = v_ticket.organization_id and priority = v_ticket.priority and active
     and (department_id = v_ticket.department_id or department_id is null)
   order by department_id nulls last limit 1;
  if v_cal is null or v_policy.id is null then
    return; -- sem calendário/política configurados: nenhum prazo interno é inventado
  end if;

  delete from public.ticket_deadlines where ticket_id = p_ticket and kind = 'interno' and met_at is null;
  for m in select * from jsonb_array_elements(v_policy.milestones) loop
    if exists (select 1 from public.ticket_deadlines where ticket_id = p_ticket and kind = 'interno' and milestone = m ->> 'code') then
      continue; -- já cumprido
    end if;
    if coalesce((m ->> 'same_business_day')::boolean, false) then
      v_due := private.same_business_day_cutoff(v_ticket.first_manifestation_at, v_cal);
    elsif coalesce((m ->> 'business')::boolean, false) then
      v_due := private.add_business_minutes(v_ticket.first_manifestation_at, (m ->> 'minutes')::int, v_cal);
    else
      v_due := v_ticket.first_manifestation_at + make_interval(mins => coalesce((m ->> 'minutes')::int, 0));
    end if;
    insert into public.ticket_deadlines (organization_id, ticket_id, kind, milestone, label, starts_at, due_at, sla_policy_id)
    values (v_ticket.organization_id, p_ticket, 'interno', m ->> 'code', coalesce(m ->> 'label', m ->> 'code'),
            v_ticket.first_manifestation_at, v_due, v_policy.id);
  end loop;
end $$;

alter table public.business_calendars enable row level security;
alter table public.sla_policies enable row level security;
alter table public.ticket_deadlines enable row level security;
alter table public.business_calendars force row level security;
alter table public.sla_policies force row level security;
alter table public.ticket_deadlines force row level security;

create policy calendars_select on public.business_calendars for select to authenticated
  using (private.is_member(organization_id));
create policy calendars_update on public.business_calendars for update to authenticated
  using (private.has_permission(organization_id, 'sla.manage'))
  with check (private.has_permission(organization_id, 'sla.manage'));
create policy calendars_insert on public.business_calendars for insert to authenticated
  with check (private.has_permission(organization_id, 'sla.manage'));

create policy sla_policies_select on public.sla_policies for select to authenticated
  using (private.is_member(organization_id));

create policy deadlines_select on public.ticket_deadlines for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));

revoke delete on public.business_calendars from authenticated;
revoke insert, update, delete on public.sla_policies, public.ticket_deadlines from authenticated;

-- Nova versão de política de SLA (a anterior é desativada; histórico preservado)
create or replace function public.sla_policy_publish(p_org uuid, p_priority text, p_milestones jsonb, p_department uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_version int;
begin
  perform private.require_permission(p_org, 'sla.manage');
  if jsonb_typeof(p_milestones) <> 'array' then raise exception 'ELB_INVALID_MILESTONES' using errcode = 'P0001'; end if;
  select coalesce(max(version), 0) + 1 into v_version from public.sla_policies
   where organization_id = p_org and priority = p_priority and department_id is not distinct from p_department;
  update public.sla_policies set active = false
   where organization_id = p_org and priority = p_priority and department_id is not distinct from p_department and active;
  insert into public.sla_policies (organization_id, department_id, priority, milestones, version, approved_by, approved_at)
  values (p_org, p_department, p_priority, p_milestones, v_version, (select auth.uid()), now())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.sla_policy_publish(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.sla_policy_publish(uuid, text, jsonb, uuid) to authenticated;
