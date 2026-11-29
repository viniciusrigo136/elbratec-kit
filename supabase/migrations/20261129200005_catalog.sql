-- 0005 · Fabricantes, modelos e especificações versionadas (spec §6, RN-61)

create table public.manufacturers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table public.product_models (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  manufacturer_id uuid references public.manufacturers (id) on delete restrict,
  department_id uuid references public.departments (id) on delete restrict,
  family text not null check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  code text not null,
  commercial_name text not null,
  -- Potência nominal só quando confirmada em documento aprovado; nulo = não validado
  power_kw numeric(10, 2) check (power_kw is null or power_kw > 0),
  connector_types text[] not null default '{}',
  status text not null default 'ativo' check (status in ('ativo', 'descontinuado', 'em_validacao')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index product_models_org_idx on public.product_models (organization_id, family);

create table public.model_specifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  model_id uuid not null references public.product_models (id) on delete cascade,
  version int not null check (version > 0),
  firmware_range text,
  spec jsonb not null default '{}'::jsonb,
  -- FK para document_versions adicionada na migração de documentos (Fase 2)
  source_document_version_id uuid,
  source_page int check (source_page is null or source_page > 0),
  approval_status text not null default 'rascunho'
    check (approval_status in ('rascunho', 'em_revisao', 'aprovado', 'obsoleto')),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (model_id, version),
  check (approval_status <> 'aprovado' or (approved_by is not null and approved_at is not null))
);

create trigger set_updated_at before update on public.product_models for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.manufacturers for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.product_models for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.model_specifications for each row execute function private.tg_audit();

alter table public.manufacturers enable row level security;
alter table public.product_models enable row level security;
alter table public.model_specifications enable row level security;
alter table public.manufacturers force row level security;
alter table public.product_models force row level security;
alter table public.model_specifications force row level security;

create policy manufacturers_select on public.manufacturers for select to authenticated
  using (private.is_member(organization_id));
create policy manufacturers_write on public.manufacturers for insert to authenticated
  with check (private.has_permission(organization_id, 'catalog.write'));

-- Modelos: equipe com catalog.read; cliente vê os modelos dos próprios equipamentos (política em 0006)
create policy product_models_select_staff on public.product_models for select to authenticated
  using (private.has_permission(organization_id, 'catalog.read'));
create policy product_models_insert on public.product_models for insert to authenticated
  with check (private.has_permission(organization_id, 'catalog.write'));
create policy product_models_update on public.product_models for update to authenticated
  using (private.has_permission(organization_id, 'catalog.write'))
  with check (private.has_permission(organization_id, 'catalog.write'));

create policy model_specifications_select on public.model_specifications for select to authenticated
  using (private.has_permission(organization_id, 'catalog.read'));
create policy model_specifications_insert on public.model_specifications for insert to authenticated
  with check (private.has_permission(organization_id, 'catalog.write') and approval_status in ('rascunho', 'em_revisao'));

revoke delete on public.manufacturers, public.product_models, public.model_specifications from authenticated;
revoke update on public.model_specifications from authenticated;

-- Aprovação de especificação: somente spec.approve; registra autor e data
create or replace function public.model_specification_set_status(p_spec uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.model_specifications where id = p_spec;
  if v_org is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_status not in ('em_revisao', 'aprovado', 'obsoleto') then
    raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_org, case when p_status = 'em_revisao' then 'catalog.write' else 'spec.approve' end);
  update public.model_specifications
     set approval_status = p_status,
         approved_by = case when p_status = 'aprovado' then (select auth.uid()) else approved_by end,
         approved_at = case when p_status = 'aprovado' then now() else approved_at end
   where id = p_spec;
end $$;
revoke execute on function public.model_specification_set_status(uuid, text) from public, anon;
grant execute on function public.model_specification_set_status(uuid, text) to authenticated;
