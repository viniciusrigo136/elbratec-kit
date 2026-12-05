-- 0026 · Manutenção: planos por modelo/família com periodicidade BASEADA EM DOCUMENTO aprovado, agenda gerada pelo banco,
-- avisos de prevista e atrasada (worker), registros com tarefas e peças (COMISSIONAMENTO_E_MANUTENCAO.md §2).
-- Sem periodicidade aprovada → plano em rascunho e nenhum agendamento automático.

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'risco', 'atendimento_humano', 'falha_envio', 'ia_indisponivel', 'atribuicao', 'seguranca', 'ameaca', 'ia_qualidade',
  'garantia', 'decisao', 'prazo', 'escalonamento', 'visita', 'rma', 'automacao', 'manutencao', 'comissionamento'));

create table public.maintenance_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  version int not null default 1,
  name text not null,
  model_id uuid references public.product_models (id) on delete restrict,
  family text check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  -- [{"code":"limpeza","title":"Limpeza externa e das entradas de ar"}]
  tasks jsonb not null check (jsonb_typeof(tasks) = 'array' and jsonb_array_length(tasks) > 0),
  periodicity_days int check (periodicity_days is null or periodicity_days between 7 and 1825),
  source_document_version_id uuid references public.document_versions (id) on delete restrict,
  source_page int,
  notify_days_before int not null default 15 check (notify_days_before between 0 and 90),
  status text not null default 'rascunho' check (status in ('rascunho', 'aprovado', 'obsoleto')),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (organization_id, code, version),
  check ((model_id is null) <> (family is null)),
  -- Plano aprovado sempre tem periodicidade e documento de origem
  check (status <> 'aprovado' or (periodicity_days is not null and source_document_version_id is not null))
);
create unique index maintenance_plans_one_approved on public.maintenance_plans (organization_id, code) where status = 'aprovado';

create table public.maintenance_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid not null references public.equipment (id) on delete restrict,
  plan_id uuid references public.maintenance_plans (id) on delete restrict,
  schedule_id uuid,
  ticket_id uuid references public.tickets (id) on delete restrict,
  technician_id uuid references public.technicians (id) on delete restrict,
  performed_at timestamptz not null,
  -- [{"code":"limpeza","result":"feito|nao_feito|nao_aplicavel","note":""}]
  tasks jsonb not null default '[]'::jsonb check (jsonb_typeof(tasks) = 'array'),
  notes text,
  recorded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
create index maintenance_records_equipment on public.maintenance_records (equipment_id, performed_at desc);
create trigger append_only before update or delete on public.maintenance_records for each row execute function private.tg_append_only();

create table public.maintenance_schedule (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid not null references public.equipment (id) on delete restrict,
  plan_id uuid not null references public.maintenance_plans (id) on delete restrict,
  due_on date not null,
  status text not null default 'prevista' check (status in ('prevista', 'atrasada', 'realizada', 'cancelada')),
  notified_at timestamptz,
  overdue_notified_at timestamptz,
  record_id uuid references public.maintenance_records (id) on delete restrict,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (equipment_id, plan_id, due_on)
);
create unique index maintenance_schedule_one_open on public.maintenance_schedule (equipment_id, plan_id) where status in ('prevista', 'atrasada');
create index maintenance_schedule_org_due on public.maintenance_schedule (organization_id, status, due_on);

alter table public.maintenance_records add constraint maintenance_records_schedule_fk foreign key (schedule_id)
  references public.maintenance_schedule (id) on delete restrict;
alter table public.part_replacements add constraint part_replacements_record_fk foreign key (maintenance_record_id)
  references public.maintenance_records (id) on delete restrict;

create trigger set_updated_at before update on public.maintenance_schedule for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.maintenance_plans for each row execute function private.tg_audit();
create trigger audit after insert or update on public.maintenance_schedule for each row execute function private.tg_audit();
create trigger audit after insert on public.maintenance_records for each row execute function private.tg_audit();

alter table public.maintenance_plans enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.maintenance_schedule enable row level security;
alter table public.maintenance_plans force row level security;
alter table public.maintenance_records force row level security;
alter table public.maintenance_schedule force row level security;
create policy maintenance_plans_select on public.maintenance_plans for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read'));
create policy maintenance_records_select on public.maintenance_records for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read'));
create policy maintenance_schedule_select on public.maintenance_schedule for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read'));
revoke insert, update, delete on public.maintenance_plans, public.maintenance_records, public.maintenance_schedule from authenticated;

-- ---------------------------------------------------------------------------
-- Agenda: uma ocorrência aberta por equipamento e plano; base = última manutenção ou instalação
-- ---------------------------------------------------------------------------
create or replace function private.maintenance_refresh(p_equipment uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare e public.equipment; v_family text; p public.maintenance_plans; v_base date; n int := 0;
begin
  select * into e from public.equipment where id = p_equipment;
  if e.id is null or e.status <> 'ativo' then return 0; end if;
  select family into v_family from public.product_models where id = e.model_id;
  for p in
    select mp.* from public.maintenance_plans mp
     where mp.organization_id = e.organization_id and mp.status = 'aprovado'
       and (mp.model_id = e.model_id or (mp.model_id is null and mp.family = v_family))
       -- plano do modelo prevalece sobre o da família com o mesmo código
  loop
    continue when exists (select 1 from public.maintenance_schedule s where s.equipment_id = e.id and s.plan_id = p.id and s.status in ('prevista', 'atrasada'));
    select coalesce((select max(performed_at at time zone 'America/Sao_Paulo')::date from public.maintenance_records r
                      where r.equipment_id = e.id and r.plan_id in (select id from public.maintenance_plans where code = p.code and organization_id = p.organization_id)),
                    e.installed_at) into v_base;
    continue when v_base is null;
    insert into public.maintenance_schedule (organization_id, equipment_id, plan_id, due_on)
    values (e.organization_id, e.id, p.id, v_base + p.periodicity_days)
    on conflict (equipment_id, plan_id, due_on) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.maintenance_plan_save(
  p_org uuid, p_code text, p_name text, p_model uuid, p_family text, p_tasks jsonb, p_periodicity_days int,
  p_source_document_version uuid, p_source_page int, p_notify_days int default 15
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; v_version int;
begin
  perform private.require_permission(p_org, 'maintenance.write');
  if nullif(trim(p_name), '') is null or jsonb_typeof(p_tasks) <> 'array' or jsonb_array_length(p_tasks) = 0
     or exists (select 1 from jsonb_array_elements(p_tasks) t where nullif(trim(t ->> 'code'), '') is null or nullif(trim(t ->> 'title'), '') is null) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_source_document_version is not null and not exists (
       select 1 from public.document_versions dv where dv.id = p_source_document_version and dv.organization_id = p_org) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  select coalesce(max(version), 0) + 1 into v_version from public.maintenance_plans where organization_id = p_org and code = upper(trim(p_code));
  insert into public.maintenance_plans (organization_id, code, version, name, model_id, family, tasks, periodicity_days,
                                        source_document_version_id, source_page, notify_days_before, created_by)
  values (p_org, upper(trim(p_code)), v_version, trim(p_name), p_model, case when p_model is null then p_family end, p_tasks,
          p_periodicity_days, p_source_document_version, p_source_page, coalesce(p_notify_days, 15), (select auth.uid()))
  returning id into v;
  return v;
end $$;

-- Aprovação: periodicidade só com documento técnico APROVADO como fonte (não se inventa intervalo)
create or replace function public.maintenance_plan_approve(p_plan uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare p public.maintenance_plans; v_family text; n int := 0; e uuid;
begin
  select * into p from public.maintenance_plans where id = p_plan for update;
  if p.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(p.organization_id, 'spec.approve');
  if p.status <> 'rascunho' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p.periodicity_days is null or p.source_document_version_id is null
     or not exists (select 1 from public.document_versions where id = p.source_document_version_id and approval_status = 'aprovado') then
    raise exception 'ELB_PERIODICITY_REQUIRES_DOCUMENT' using errcode = 'P0001';
  end if;
  -- Versão anterior obsoleta: ocorrências abertas dela são canceladas e recriadas pela nova
  update public.maintenance_schedule set status = 'cancelada', cancel_reason = 'Plano substituído pela versão ' || p.version
   where plan_id in (select id from public.maintenance_plans where organization_id = p.organization_id and code = p.code and status = 'aprovado')
     and status in ('prevista', 'atrasada');
  update public.maintenance_plans set status = 'obsoleto'
   where organization_id = p.organization_id and code = p.code and status = 'aprovado';
  update public.maintenance_plans set status = 'aprovado', approved_by = (select auth.uid()), approved_at = now() where id = p.id;
  select family into v_family from public.product_models where id = p.model_id;
  for e in
    select eq.id from public.equipment eq join public.product_models pm on pm.id = eq.model_id
     where eq.organization_id = p.organization_id and eq.status = 'ativo'
       and (eq.model_id = p.model_id or (p.model_id is null and pm.family = p.family))
  loop
    n := n + private.maintenance_refresh(e);
  end loop;
  return n;
end $$;

-- Registro da manutenção: fecha a ocorrência, grava peças trocadas e gera a próxima data
create or replace function public.maintenance_record_register(
  p_equipment uuid, p_plan uuid, p_tasks jsonb, p_notes text, p_performed_at timestamptz default now(),
  p_parts jsonb default '[]'::jsonb, p_ticket uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.equipment; p public.maintenance_plans; v uuid; v_sched uuid; v_tech uuid; pt jsonb;
begin
  select * into e from public.equipment where id = p_equipment;
  if e.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(e.organization_id, 'maintenance.write');
  select * into p from public.maintenance_plans where id = p_plan and organization_id = e.organization_id;
  if p_plan is not null and p.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_tasks, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_parts, '[]'::jsonb)) <> 'array'
     or p_performed_at > now() + interval '5 minutes'
     or exists (select 1 from jsonb_array_elements(coalesce(p_tasks, '[]'::jsonb)) t
                 where t ->> 'result' not in ('feito', 'nao_feito', 'nao_aplicavel')) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- Tarefa do plano sem resultado não vale como feita
  if p.id is not null and exists (
       select 1 from jsonb_array_elements(p.tasks) t
        where not exists (select 1 from jsonb_array_elements(coalesce(p_tasks, '[]'::jsonb)) r where r ->> 'code' = t ->> 'code')) then
    raise exception 'ELB_TASKS_INCOMPLETE' using errcode = 'P0001';
  end if;
  select id into v_tech from public.technicians where profile_id = (select auth.uid()) and organization_id = e.organization_id and active;
  select id into v_sched from public.maintenance_schedule
   where equipment_id = e.id and status in ('prevista', 'atrasada')
     and plan_id in (select id from public.maintenance_plans where organization_id = e.organization_id and code = p.code)
   order by due_on limit 1;
  insert into public.maintenance_records (organization_id, equipment_id, plan_id, schedule_id, ticket_id, technician_id, performed_at,
                                          tasks, notes, recorded_by)
  values (e.organization_id, e.id, p.id, v_sched, p_ticket, v_tech, p_performed_at, coalesce(p_tasks, '[]'::jsonb),
          nullif(trim(p_notes), ''), (select auth.uid()))
  returning id into v;
  if v_sched is not null then
    update public.maintenance_schedule set status = 'realizada', record_id = v where id = v_sched;
  end if;
  for pt in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) loop
    perform private.part_replacement_insert(e.id, (pt ->> 'part_id')::uuid, coalesce(pt ->> 'reason', 'Manutenção preventiva'), p_ticket,
                                            null, v, pt ->> 'lot', pt ->> 'serial_removed', pt ->> 'serial_installed',
                                            coalesce((pt ->> 'cost_brl')::numeric, 0));
  end loop;
  perform private.maintenance_refresh(e.id);
  return v;
end $$;

create or replace function public.maintenance_cancel(p_schedule uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.maintenance_schedule;
begin
  select * into s from public.maintenance_schedule where id = p_schedule for update;
  if s.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(s.organization_id, 'maintenance.write');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if s.status not in ('prevista', 'atrasada') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.maintenance_schedule set status = 'cancelada', cancel_reason = trim(p_reason) where id = s.id;
end $$;

-- ---------------------------------------------------------------------------
-- Relógio da manutenção (worker): aviso de prevista (D-N do plano) e de atrasada, uma vez cada
-- ---------------------------------------------------------------------------
create or replace function jobs_api.maintenance_tick(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s record; v_today date := (p_now at time zone 'America/Sao_Paulo')::date; n_due int := 0; n_late int := 0;
begin
  for s in
    select ms.*, mp.name as plan_name, mp.notify_days_before, e.serial_number
      from public.maintenance_schedule ms
      join public.maintenance_plans mp on mp.id = ms.plan_id
      join public.equipment e on e.id = ms.equipment_id
     where ms.status in ('prevista', 'atrasada')
     for update of ms skip locked
  loop
    if s.due_on < v_today then
      if s.status = 'prevista' then
        update public.maintenance_schedule set status = 'atrasada' where id = s.id;
      end if;
      if s.overdue_notified_at is null then
        update public.maintenance_schedule set overdue_notified_at = p_now where id = s.id;
        perform private.notify_roles(s.organization_id, 'maintenance.write', 'manutencao',
          'Manutenção ATRASADA: série ' || s.serial_number, s.plan_name || ' — prevista para ' || to_char(s.due_on, 'DD/MM/YYYY'),
          '/equipamentos/' || s.equipment_id);
        n_late := n_late + 1;
      end if;
    elsif s.notified_at is null and s.due_on - s.notify_days_before <= v_today then
      update public.maintenance_schedule set notified_at = p_now where id = s.id;
      perform private.notify_roles(s.organization_id, 'maintenance.write', 'manutencao',
        'Manutenção prevista: série ' || s.serial_number, s.plan_name || ' — ' || to_char(s.due_on, 'DD/MM/YYYY'),
        '/equipamentos/' || s.equipment_id);
      n_due := n_due + 1;
    end if;
  end loop;
  return jsonb_build_object('previstas_avisadas', n_due, 'atrasadas_avisadas', n_late);
end $$;
revoke all on function jobs_api.maintenance_tick(timestamptz) from public, anon, authenticated;
grant execute on function jobs_api.maintenance_tick(timestamptz) to job_worker;

revoke all on function public.maintenance_plan_save(uuid, text, text, uuid, text, jsonb, int, uuid, int, int),
  public.maintenance_plan_approve(uuid), public.maintenance_record_register(uuid, uuid, jsonb, text, timestamptz, jsonb, uuid),
  public.maintenance_cancel(uuid, text) from public, anon;
grant execute on function public.maintenance_plan_save(uuid, text, text, uuid, text, jsonb, int, uuid, int, int),
  public.maintenance_plan_approve(uuid), public.maintenance_record_register(uuid, uuid, jsonb, text, timestamptz, jsonb, uuid),
  public.maintenance_cancel(uuid, text) to authenticated;
revoke all on function private.maintenance_refresh(uuid) from public, anon, authenticated;
