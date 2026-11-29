-- 0004 · Clientes, contatos, acesso ao portal e consentimentos (spec §6, LGPD §17)

-- Segredo para hash de documentos (CPF/CNPJ). Gerado no banco, nunca exposto pela API.
create table private.app_secrets (
  key text primary key,
  value text not null
);
insert into private.app_secrets (key, value)
values ('document_pepper', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict do nothing;

-- Documento: guardamos só hash (para busca) e os 4 últimos dígitos (fator de identidade nível 1).
create or replace function private.document_hash(p_document text)
returns text language sql stable security definer set search_path = '' as $$
  select encode(
    extensions.hmac(
      regexp_replace(coalesce(p_document, ''), '\D', '', 'g'),
      (select value from private.app_secrets where key = 'document_pepper'),
      'sha256'
    ),
    'hex'
  );
$$;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  type text not null check (type in ('pf', 'pj')),
  legal_name text not null check (length(trim(legal_name)) > 1),
  trade_name text,
  document_last4 text check (document_last4 ~ '^[0-9]{4}$'),
  document_hash text,
  -- Relação de consumo (CDC) decidida pelo jurídico quando PJ (GARANTIAS_E_SLA.md §3)
  consumer_relationship text not null default 'a_definir'
    check (consumer_relationship in ('consumidor', 'nao_consumidor', 'a_definir')),
  segment text,
  city text,
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  notes text,
  archived_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_doc_unique on public.customers (organization_id, document_hash)
  where document_hash is not null and archived_at is null;
create index customers_org_idx on public.customers (organization_id) where archived_at is null;
create index customers_name_trgm on public.customers using gin (legal_name extensions.gin_trgm_ops);

create table public.customer_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  customer_id uuid not null references public.customers (id) on delete cascade,
  name text not null,
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email extensions.citext,
  role text,
  is_primary boolean not null default false,
  whatsapp_opt_in_at timestamptz,
  whatsapp_opt_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Telefone normalizado único por organização (identificação do WhatsApp)
create unique index customer_contacts_phone_unique on public.customer_contacts (organization_id, phone_e164)
  where phone_e164 is not null;
create index customer_contacts_customer_idx on public.customer_contacts (customer_id);

-- Acesso de um usuário do portal aos dados de um cliente
create table public.customer_memberships (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  access_level text not null default 'leitura' check (access_level in ('leitura', 'gestor')),
  created_at timestamptz not null default now(),
  primary key (profile_id, customer_id)
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  contact_id uuid not null references public.customer_contacts (id) on delete cascade,
  purpose text not null check (purpose in ('atendimento_whatsapp', 'notificacoes', 'pesquisa_satisfacao', 'marketing')),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  evidence jsonb not null default '{}'::jsonb
);

create trigger set_updated_at before update on public.customers for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.customer_contacts for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.customers for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.customer_contacts for each row execute function private.tg_audit();

-- Usuário do portal vinculado ao cliente?
create or replace function private.is_customer_of(p_customer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.customer_memberships cm
    where cm.customer_id = p_customer and cm.profile_id = (select auth.uid())
  );
$$;
grant execute on function private.is_customer_of(uuid) to authenticated;

alter table public.customers enable row level security;
alter table public.customer_contacts enable row level security;
alter table public.customer_memberships enable row level security;
alter table public.consents enable row level security;
alter table public.customers force row level security;
alter table public.customer_contacts force row level security;
alter table public.customer_memberships force row level security;
alter table public.consents force row level security;

create policy customers_select on public.customers for select to authenticated
  using (private.has_permission(organization_id, 'customer.read') or private.is_customer_of(id));
create policy customers_update on public.customers for update to authenticated
  using (private.has_permission(organization_id, 'customer.write'))
  with check (private.has_permission(organization_id, 'customer.write'));

create policy contacts_select on public.customer_contacts for select to authenticated
  using (private.has_permission(organization_id, 'customer.read') or private.is_customer_of(customer_id));
create policy contacts_insert on public.customer_contacts for insert to authenticated
  with check (
    private.has_permission(organization_id, 'customer.write')
    and exists (select 1 from public.customers c where c.id = customer_id and c.organization_id = customer_contacts.organization_id)
  );
create policy contacts_update on public.customer_contacts for update to authenticated
  using (private.has_permission(organization_id, 'customer.write'))
  with check (private.has_permission(organization_id, 'customer.write'));

create policy customer_memberships_select on public.customer_memberships for select to authenticated
  using (
    profile_id = (select auth.uid())
    or exists (select 1 from public.customers c where c.id = customer_id and private.has_permission(c.organization_id, 'user.manage'))
  );
create policy consents_select on public.consents for select to authenticated
  using (private.has_permission(organization_id, 'customer.read'));

-- Clientes são criados por RPC (hash do documento); colunas sensíveis não são editáveis direto.
revoke insert, delete on public.customers from authenticated;
revoke update on public.customers from authenticated;
grant update (legal_name, trade_name, consumer_relationship, segment, city, state, notes, archived_at)
  on public.customers to authenticated;
revoke delete on public.customer_contacts from authenticated;
revoke insert, update, delete on public.customer_memberships, public.consents from authenticated;

create or replace function public.customer_create(
  p_org uuid,
  p_type text,
  p_legal_name text,
  p_document text default null,
  p_trade_name text default null,
  p_city text default null,
  p_state text default null,
  p_segment text default null,
  p_contact_name text default null,
  p_contact_phone text default null,
  p_contact_email text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_digits text := regexp_replace(coalesce(p_document, ''), '\D', '', 'g');
begin
  perform private.require_permission(p_org, 'customer.write');
  if v_digits <> '' and not (
    (p_type = 'pf' and length(v_digits) = 11) or (p_type = 'pj' and length(v_digits) = 14)
  ) then
    raise exception 'ELB_INVALID_DOCUMENT' using errcode = 'P0001';
  end if;
  if v_digits <> '' and exists (
    select 1 from public.customers
    where organization_id = p_org and document_hash = private.document_hash(v_digits) and archived_at is null
  ) then
    raise exception 'ELB_DUPLICATE_CUSTOMER' using errcode = 'P0001';
  end if;

  insert into public.customers (organization_id, type, legal_name, trade_name, document_last4, document_hash,
                                city, state, segment, created_by)
  values (p_org, p_type, trim(p_legal_name), nullif(trim(p_trade_name), ''),
          case when v_digits <> '' then right(v_digits, 4) end,
          case when v_digits <> '' then private.document_hash(v_digits) end,
          nullif(trim(p_city), ''), nullif(upper(trim(p_state)), ''), nullif(trim(p_segment), ''),
          (select auth.uid()))
  returning id into v_id;

  if nullif(trim(p_contact_name), '') is not null then
    insert into public.customer_contacts (organization_id, customer_id, name, phone_e164, email, is_primary)
    values (p_org, v_id, trim(p_contact_name), nullif(p_contact_phone, ''), nullif(p_contact_email, ''), true);
  end if;
  return v_id;
end $$;
revoke execute on function public.customer_create(uuid, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.customer_create(uuid, text, text, text, text, text, text, text, text, text, text) to authenticated;

-- Busca por documento sem expor o hash: retorna o id se existir
create or replace function public.customer_find_by_document(p_org uuid, p_document text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'customer.read');
  return (select id from public.customers
          where organization_id = p_org and document_hash = private.document_hash(p_document) and archived_at is null
          limit 1);
end $$;
revoke execute on function public.customer_find_by_document(uuid, text) from public, anon;
grant execute on function public.customer_find_by_document(uuid, text) to authenticated;
