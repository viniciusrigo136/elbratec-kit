-- 0025 · Peças: catálogo, compatibilidade por modelo/firmware e trocas registradas (BANCO_DE_DADOS.md, COMISSIONAMENTO_E_MANUTENCAO.md §2).
-- Troca só de peça compatível com o modelo do equipamento; histórico imutável alimenta "peças mais trocadas por modelo/lote".

create table public.parts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'),
  name text not null,
  family text check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  manufacturer_part_number text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.part_compatibilities (
  part_id uuid not null references public.parts (id) on delete cascade,
  model_id uuid not null references public.product_models (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  -- Faixa de firmware opcional (texto como no catálogo: comparação por string_to_array numérica)
  firmware_min text,
  firmware_max text,
  source_note text,
  created_at timestamptz not null default now(),
  primary key (part_id, model_id)
);

create table public.part_replacements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid not null references public.equipment (id) on delete restrict,
  part_id uuid not null references public.parts (id) on delete restrict,
  ticket_id uuid references public.tickets (id) on delete restrict,
  service_visit_id uuid references public.service_visits (id) on delete restrict,
  maintenance_record_id uuid,                     -- FK adicionada em 0027
  lot text,
  serial_removed text,
  serial_installed text,
  cost_brl numeric(14, 2) not null default 0 check (cost_brl >= 0),
  reason text not null,
  technician_id uuid references public.technicians (id) on delete restrict,
  recorded_by uuid not null references public.profiles (id),
  replaced_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index part_replacements_equipment on public.part_replacements (equipment_id, replaced_at desc);
create index part_replacements_org_time on public.part_replacements (organization_id, replaced_at desc);
create trigger append_only before update or delete on public.part_replacements for each row execute function private.tg_append_only();

create trigger set_updated_at before update on public.parts for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.parts for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.part_compatibilities for each row execute function private.tg_audit();
create trigger audit after insert on public.part_replacements for each row execute function private.tg_audit();

alter table public.parts enable row level security;
alter table public.part_compatibilities enable row level security;
alter table public.part_replacements enable row level security;
alter table public.parts force row level security;
alter table public.part_compatibilities force row level security;
alter table public.part_replacements force row level security;

create policy parts_select on public.parts for select to authenticated
  using (private.has_permission(organization_id, 'catalog.read'));
create policy part_compat_select on public.part_compatibilities for select to authenticated
  using (private.has_permission(organization_id, 'catalog.read'));
create policy part_replacements_select on public.part_replacements for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read'));
revoke insert, update, delete on public.parts, public.part_compatibilities, public.part_replacements from authenticated;

-- Comparação de versões "1.2.10" > "1.2.9" (partes não numéricas viram 0)
create or replace function private.version_cmp(a text, b text)
returns int language sql immutable set search_path = '' as $$
  select case when x < y then -1 when x > y then 1 else 0 end
  from (select array(select coalesce(nullif(regexp_replace(p, '\D', '', 'g'), ''), '0')::bigint
                       from unnest(string_to_array(coalesce(a, ''), '.')) p) as x,
               array(select coalesce(nullif(regexp_replace(p, '\D', '', 'g'), ''), '0')::bigint
                       from unnest(string_to_array(coalesce(b, ''), '.')) p) as y) s;
$$;

create or replace function private.part_compatible(p_part uuid, p_equipment uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.part_compatibilities pc join public.equipment e on e.model_id = pc.model_id
     where pc.part_id = p_part and e.id = p_equipment
       and (pc.firmware_min is null or e.firmware_version is null or private.version_cmp(e.firmware_version, pc.firmware_min) >= 0)
       and (pc.firmware_max is null or e.firmware_version is null or private.version_cmp(e.firmware_version, pc.firmware_max) <= 0));
$$;

create or replace function public.part_save(p_org uuid, p_code text, p_name text, p_family text, p_mpn text default null,
                                            p_notes text default null, p_active boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.require_permission(p_org, 'catalog.write');
  if nullif(trim(p_name), '') is null then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  insert into public.parts (organization_id, code, name, family, manufacturer_part_number, notes, active)
  values (p_org, upper(trim(p_code)), trim(p_name), p_family, nullif(trim(p_mpn), ''), nullif(trim(p_notes), ''), coalesce(p_active, true))
  on conflict (organization_id, code) do update
    set name = excluded.name, family = excluded.family, manufacturer_part_number = excluded.manufacturer_part_number,
        notes = excluded.notes, active = excluded.active
  returning id into v;
  return v;
end $$;

create or replace function public.part_compatibility_set(p_part uuid, p_model uuid, p_compatible boolean,
                                                         p_firmware_min text default null, p_firmware_max text default null,
                                                         p_source text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.parts;
begin
  select * into p from public.parts where id = p_part;
  if p.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(p.organization_id, 'catalog.write');
  if not exists (select 1 from public.product_models where id = p_model and organization_id = p.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if not p_compatible then
    delete from public.part_compatibilities where part_id = p.id and model_id = p_model;
    return;
  end if;
  insert into public.part_compatibilities (part_id, model_id, organization_id, firmware_min, firmware_max, source_note)
  values (p.id, p_model, p.organization_id, nullif(trim(p_firmware_min), ''), nullif(trim(p_firmware_max), ''), nullif(trim(p_source), ''))
  on conflict (part_id, model_id) do update
    set firmware_min = excluded.firmware_min, firmware_max = excluded.firmware_max, source_note = excluded.source_note;
end $$;

-- Registro da troca: quem gerencia visitas/manutenção ou o técnico da visita informada
create or replace function private.part_replacement_insert(
  p_equipment uuid, p_part uuid, p_reason text, p_ticket uuid, p_visit uuid, p_record uuid, p_lot text,
  p_serial_removed text, p_serial_installed text, p_cost numeric
) returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.equipment; v uuid; v_tech uuid;
begin
  select * into e from public.equipment where id = p_equipment;
  if e.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.parts where id = p_part and organization_id = e.organization_id and active) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if not private.part_compatible(p_part, e.id) then raise exception 'ELB_PART_INCOMPATIBLE' using errcode = 'P0001'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if coalesce(p_cost, 0) < 0 then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  select id into v_tech from public.technicians where profile_id = (select auth.uid()) and organization_id = e.organization_id and active;
  insert into public.part_replacements (organization_id, equipment_id, part_id, ticket_id, service_visit_id, maintenance_record_id, lot,
                                        serial_removed, serial_installed, cost_brl, reason, technician_id, recorded_by)
  values (e.organization_id, e.id, p_part, p_ticket, p_visit, p_record, nullif(trim(p_lot), ''), nullif(trim(p_serial_removed), ''),
          nullif(trim(p_serial_installed), ''), coalesce(p_cost, 0), trim(p_reason), v_tech, (select auth.uid()))
  returning id into v;
  return v;
end $$;

create or replace function public.part_replacement_register(
  p_equipment uuid, p_part uuid, p_reason text, p_ticket uuid default null, p_visit uuid default null, p_lot text default null,
  p_serial_removed text default null, p_serial_installed text default null, p_cost numeric default 0
) returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.equipment; sv public.service_visits;
begin
  select * into e from public.equipment where id = p_equipment;
  if e.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_visit is not null then
    select * into sv from public.service_visits where id = p_visit;
    if sv.id is null or sv.status not in ('em_andamento', 'concluida')
       or (select equipment_id from public.tickets where id = sv.ticket_id) is distinct from e.id then
      raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
    end if;
    if sv.technician_id not in (select private.my_technician_ids()) then
      perform private.require_permission(e.organization_id, 'visit.manage');
    end if;
  else
    if not (private.has_permission(e.organization_id, 'visit.manage') or private.has_permission(e.organization_id, 'maintenance.write')) then
      raise exception 'ELB_FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;
  if p_ticket is not null and not exists (select 1 from public.tickets where id = p_ticket and equipment_id = e.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  return private.part_replacement_insert(e.id, p_part, p_reason, coalesce(p_ticket, sv.ticket_id), p_visit, null, p_lot,
                                         p_serial_removed, p_serial_installed, p_cost);
end $$;

revoke all on function public.part_save(uuid, text, text, text, text, text, boolean),
  public.part_compatibility_set(uuid, uuid, boolean, text, text, text),
  public.part_replacement_register(uuid, uuid, text, uuid, uuid, text, text, text, numeric) from public, anon;
grant execute on function public.part_save(uuid, text, text, text, text, text, boolean),
  public.part_compatibility_set(uuid, uuid, boolean, text, text, text),
  public.part_replacement_register(uuid, uuid, text, uuid, uuid, text, text, text, numeric) to authenticated;
revoke all on function private.part_replacement_insert(uuid, uuid, text, uuid, uuid, uuid, text, text, text, numeric)
  from public, anon, authenticated;
grant execute on function private.part_compatible(uuid, uuid), private.version_cmp(text, text) to authenticated;
