-- 0002 · Organizações, setores, perfis e RBAC (docs/PERMISSOES_E_SEGURANCA.md)

-- ---------------------------------------------------------------------------
-- Organizações e setores
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,64}$'),
  cnpj text,
  settings jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.organizations.is_demo is 'Dados de demonstração (seed). Nunca true em produção.';

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null check (code ~ '^[a-z_]{2,40}$'),
  name text not null,
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- ---------------------------------------------------------------------------
-- Perfis (1:1 com auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email extensions.citext,
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  kind text not null default 'staff' check (kind in ('staff', 'customer', 'technician')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.tg_handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, kind)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'kind', ''), 'staff')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.tg_handle_new_user();

-- ---------------------------------------------------------------------------
-- Papéis e permissões (catálogo global; vínculo por organização)
-- ---------------------------------------------------------------------------
create table public.permissions (
  code text primary key check (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  description text not null
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]{2,40}$'),
  name text not null,
  description text not null default '',
  is_system boolean not null default true
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  active boolean not null default true,
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, organization_id)
);

create table public.membership_roles (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  primary key (membership_id, role_id)
);

-- Setores em que o membro atua (escopo de ticket.read.department)
create table public.membership_departments (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  department_id uuid not null references public.departments (id) on delete cascade,
  primary key (membership_id, department_id)
);

-- Alçadas de decisão por papel ou pessoa (spec §5)
create table public.approval_limits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  role_id uuid references public.roles (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  department_id uuid references public.departments (id) on delete cascade,
  scope text not null check (scope in ('warranty', 'repair', 'expense', 'replacement')),
  max_value_brl numeric(14, 2) not null check (max_value_brl >= 0),
  created_at timestamptz not null default now(),
  check ((role_id is null) <> (profile_id is null))
);

create index memberships_profile_idx on public.memberships (profile_id) where active;
create index memberships_org_idx on public.memberships (organization_id);
create index membership_roles_role_idx on public.membership_roles (role_id);
create index departments_org_idx on public.departments (organization_id);

create trigger set_updated_at before update on public.organizations for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.departments for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.profiles for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.memberships for each row execute function private.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Helpers de autorização (usados por RLS e RPCs)
-- ---------------------------------------------------------------------------
create or replace function private.has_permission(p_org uuid, p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.role_permissions rp on rp.role_id = mr.role_id
    where m.profile_id = (select auth.uid())
      and m.organization_id = p_org
      and m.active
      and rp.permission_code = p_code
  );
$$;

create or replace function private.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.profile_id = (select auth.uid()) and m.organization_id = p_org and m.active
  );
$$;

create or replace function private.my_org_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.memberships m
  where m.profile_id = (select auth.uid()) and m.active;
$$;

-- Falha padronizada para RPCs (mapeada para pt-BR no frontend)
create or replace function private.require_permission(p_org uuid, p_code text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.has_permission(p_org, p_code) then
    raise exception 'ELB_FORBIDDEN' using errcode = 'P0001', detail = p_code;
  end if;
end $$;

grant usage on schema private to authenticated;
grant execute on function private.has_permission(uuid, text) to authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.my_org_ids() to authenticated;

-- Permissões efetivas do usuário logado (para a interface esconder o que não pode fazer)
create or replace function public.my_permissions(p_org uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct rp.permission_code order by rp.permission_code), '{}')
  from public.memberships m
  join public.membership_roles mr on mr.membership_id = m.id
  join public.role_permissions rp on rp.role_id = mr.role_id
  where m.profile_id = (select auth.uid()) and m.organization_id = p_org and m.active;
$$;
grant execute on function public.my_permissions(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_roles enable row level security;
alter table public.membership_departments enable row level security;
alter table public.approval_limits enable row level security;

alter table public.organizations force row level security;
alter table public.departments force row level security;
alter table public.profiles force row level security;
alter table public.memberships force row level security;
alter table public.membership_roles force row level security;
alter table public.membership_departments force row level security;
alter table public.approval_limits force row level security;

create policy organizations_select on public.organizations for select to authenticated
  using (private.is_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (private.has_permission(id, 'org.manage')) with check (private.has_permission(id, 'org.manage'));

create policy departments_select on public.departments for select to authenticated
  using (private.is_member(organization_id));
create policy departments_insert on public.departments for insert to authenticated
  with check (private.has_permission(organization_id, 'department.manage'));
create policy departments_update on public.departments for update to authenticated
  using (private.has_permission(organization_id, 'department.manage'))
  with check (private.has_permission(organization_id, 'department.manage'));

-- Perfil: o próprio, ou colegas de uma organização em comum
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.memberships m
      where m.profile_id = profiles.id and m.organization_id in (select private.my_org_ids())
    )
  );
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated;
grant update (full_name, phone_e164) on public.profiles to authenticated;

create policy permissions_select on public.permissions for select to authenticated using (true);
create policy roles_select on public.roles for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

create policy memberships_select on public.memberships for select to authenticated
  using (profile_id = (select auth.uid()) or private.has_permission(organization_id, 'user.manage'));
create policy membership_roles_select on public.membership_roles for select to authenticated
  using (exists (
    select 1 from public.memberships m where m.id = membership_id
      and (m.profile_id = (select auth.uid()) or private.has_permission(m.organization_id, 'user.manage'))
  ));
create policy membership_departments_select on public.membership_departments for select to authenticated
  using (exists (
    select 1 from public.memberships m where m.id = membership_id
      and (m.profile_id = (select auth.uid()) or private.has_permission(m.organization_id, 'user.manage'))
  ));
create policy approval_limits_select on public.approval_limits for select to authenticated
  using (private.is_member(organization_id));

-- Catálogos e vínculos só mudam por RPC/migração
revoke insert, update, delete on public.permissions, public.roles, public.role_permissions from authenticated;
revoke insert, update, delete on public.memberships, public.membership_roles, public.membership_departments from authenticated;
revoke insert, update, delete on public.approval_limits from authenticated;

-- ---------------------------------------------------------------------------
-- RPCs de administração de membros
-- ---------------------------------------------------------------------------
create or replace function public.member_set_roles(p_membership uuid, p_role_codes text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.memberships where id = p_membership;
  if v_org is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v_org, 'user.manage');
  if exists (select 1 from unnest(p_role_codes) c where c not in (select code from public.roles)) then
    raise exception 'ELB_INVALID_ROLE' using errcode = 'P0001';
  end if;
  -- Ninguém remove o próprio papel de administrador (evita organização sem administrador)
  if exists (select 1 from public.memberships where id = p_membership and profile_id = (select auth.uid()))
     and not ('admin' = any (p_role_codes))
     and exists (
       select 1 from public.membership_roles mr join public.roles r on r.id = mr.role_id
       where mr.membership_id = p_membership and r.code = 'admin'
     ) then
    raise exception 'ELB_CANNOT_REMOVE_OWN_ADMIN' using errcode = 'P0001';
  end if;
  delete from public.membership_roles where membership_id = p_membership;
  insert into public.membership_roles (membership_id, role_id)
  select p_membership, r.id from public.roles r where r.code = any (p_role_codes);
end $$;

create or replace function public.member_set_departments(p_membership uuid, p_department_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.memberships where id = p_membership;
  if v_org is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v_org, 'user.manage');
  if exists (select 1 from unnest(p_department_ids) d
             where d not in (select id from public.departments where organization_id = v_org)) then
    raise exception 'ELB_INVALID_DEPARTMENT' using errcode = 'P0001';
  end if;
  delete from public.membership_departments where membership_id = p_membership;
  insert into public.membership_departments (membership_id, department_id)
  select p_membership, unnest(p_department_ids);
end $$;

create or replace function public.member_set_active(p_membership uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_profile uuid;
begin
  select organization_id, profile_id into v_org, v_profile from public.memberships where id = p_membership;
  if v_org is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v_org, 'user.manage');
  if v_profile = (select auth.uid()) and not p_active then
    raise exception 'ELB_CANNOT_DEACTIVATE_SELF' using errcode = 'P0001';
  end if;
  update public.memberships set active = p_active where id = p_membership;
end $$;

revoke execute on function public.member_set_roles(uuid, text[]) from public, anon;
revoke execute on function public.member_set_departments(uuid, uuid[]) from public, anon;
revoke execute on function public.member_set_active(uuid, boolean) from public, anon;
grant execute on function public.member_set_roles(uuid, text[]) to authenticated;
grant execute on function public.member_set_departments(uuid, uuid[]) to authenticated;
grant execute on function public.member_set_active(uuid, boolean) to authenticated;
