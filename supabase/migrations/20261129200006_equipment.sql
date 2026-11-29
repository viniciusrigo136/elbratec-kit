-- 0006 · Equipamentos, titularidade, firmware e documentos de venda (spec §6)

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  model_id uuid not null references public.product_models (id) on delete restrict,
  serial_number text not null check (length(trim(serial_number)) >= 3),
  -- Split: gabinete é pai de dispensers/módulos (DECISOES ADR melhoria 6)
  parent_equipment_id uuid references public.equipment (id) on delete restrict,
  component_role text check (component_role in ('gabinete', 'dispenser', 'modulo')),
  lot text,
  firmware_version text,
  ocpp_charge_point_id text,
  installed_at date,
  site_address jsonb not null default '{}'::jsonb,
  status text not null default 'ativo' check (status in ('ativo', 'em_reparo', 'substituido', 'desativado')),
  -- Titular atual, mantido por equipment_assign (histórico em equipment_assignments)
  current_customer_id uuid references public.customers (id) on delete restrict,
  notes text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_equipment_id is null or parent_equipment_id <> id)
);
create unique index equipment_serial_unique on public.equipment (organization_id, upper(serial_number));
create index equipment_serial_trgm on public.equipment using gin (serial_number extensions.gin_trgm_ops);
create index equipment_customer_idx on public.equipment (current_customer_id);
create index equipment_model_idx on public.equipment (model_id);
create unique index equipment_ocpp_unique on public.equipment (organization_id, ocpp_charge_point_id)
  where ocpp_charge_point_id is not null;

create table public.equipment_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid not null references public.equipment (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  reason text not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);
create unique index equipment_assignments_current on public.equipment_assignments (equipment_id) where valid_to is null;

create table public.equipment_firmware_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid not null references public.equipment (id) on delete cascade,
  firmware_version text not null,
  observed_at timestamptz not null default now(),
  source text not null default 'cadastro' check (source in ('cadastro', 'comissionamento', 'atendimento', 'ocpp')),
  recorded_by uuid references public.profiles (id)
);

create table public.sales_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid references public.equipment (id) on delete set null,
  customer_id uuid not null references public.customers (id) on delete restrict,
  kind text not null check (kind in ('nf', 'pedido', 'comprovante')),
  number text,
  issued_at date,
  delivered_at date,
  storage_path text,
  protected boolean not null default true,
  created_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.equipment for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.equipment for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.equipment_assignments for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.sales_documents for each row execute function private.tg_audit();

-- Histórico de firmware automático quando a versão muda
create or replace function private.tg_equipment_firmware()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.firmware_version is not null and new.firmware_version is distinct from old.firmware_version then
    insert into public.equipment_firmware_history (organization_id, equipment_id, firmware_version, recorded_by)
    values (new.organization_id, new.id, new.firmware_version, (select auth.uid()));
  end if;
  return new;
end $$;
create trigger firmware_history after insert or update of firmware_version on public.equipment
  for each row execute function private.tg_equipment_firmware();

-- Consistência: pai e filho na mesma organização; modelo da mesma organização
create or replace function private.tg_equipment_consistency()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.product_models m where m.id = new.model_id and m.organization_id = new.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if new.parent_equipment_id is not null and not exists (
    select 1 from public.equipment p where p.id = new.parent_equipment_id and p.organization_id = new.organization_id
  ) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger consistency before insert or update on public.equipment
  for each row execute function private.tg_equipment_consistency();

alter table public.equipment enable row level security;
alter table public.equipment_assignments enable row level security;
alter table public.equipment_firmware_history enable row level security;
alter table public.sales_documents enable row level security;
alter table public.equipment force row level security;
alter table public.equipment_assignments force row level security;
alter table public.equipment_firmware_history force row level security;
alter table public.sales_documents force row level security;

create policy equipment_select on public.equipment for select to authenticated
  using (
    private.has_permission(organization_id, 'equipment.read')
    or (current_customer_id is not null and private.is_customer_of(current_customer_id))
  );
create policy equipment_insert on public.equipment for insert to authenticated
  with check (private.has_permission(organization_id, 'equipment.write') and current_customer_id is null);
create policy equipment_update on public.equipment for update to authenticated
  using (private.has_permission(organization_id, 'equipment.write'))
  with check (private.has_permission(organization_id, 'equipment.write'));

create policy equipment_assignments_select on public.equipment_assignments for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read'));
create policy firmware_history_select on public.equipment_firmware_history for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read'));
create policy sales_documents_select on public.sales_documents for select to authenticated
  using (
    private.has_permission(organization_id, 'customer.pii.read')
    or private.is_customer_of(customer_id)
  );

-- Cliente vê o modelo dos próprios equipamentos
create policy product_models_select_customer on public.product_models for select to authenticated
  using (exists (
    select 1 from public.equipment e
    where e.model_id = product_models.id and e.current_customer_id is not null
      and private.is_customer_of(e.current_customer_id)
  ));

revoke delete on public.equipment from authenticated;
revoke update on public.equipment from authenticated;
grant update (model_id, serial_number, parent_equipment_id, component_role, lot, firmware_version,
              ocpp_charge_point_id, installed_at, site_address, status, notes)
  on public.equipment to authenticated;
revoke insert, update, delete on public.equipment_assignments, public.equipment_firmware_history from authenticated;
revoke insert, update, delete on public.sales_documents from authenticated;

-- Troca de titularidade com histórico (fecha o vínculo anterior)
create or replace function public.equipment_assign(p_equipment uuid, p_customer uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organization_id into v_org from public.equipment where id = p_equipment for update;
  if v_org is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v_org, 'equipment.write');
  if not exists (select 1 from public.customers where id = p_customer and organization_id = v_org) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;

  update public.equipment_assignments set valid_to = now()
   where equipment_id = p_equipment and valid_to is null;
  insert into public.equipment_assignments (organization_id, equipment_id, customer_id, reason, created_by)
  values (v_org, p_equipment, p_customer, trim(p_reason), (select auth.uid()))
  returning id into v_id;
  update public.equipment set current_customer_id = p_customer where id = p_equipment;
  return v_id;
end $$;
revoke execute on function public.equipment_assign(uuid, uuid, text) from public, anon;
grant execute on function public.equipment_assign(uuid, uuid, text) to authenticated;
