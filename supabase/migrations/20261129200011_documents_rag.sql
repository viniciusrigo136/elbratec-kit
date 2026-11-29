-- 0011 · Documentos técnicos, versões, páginas, trechos (RAG), divergências e fila de ingestão
-- (spec §11; docs/IA_E_RAG.md §5–6; ADR-008, ADR-009, ADR-010)

create extension if not exists vector with schema extensions;
create extension if not exists pgmq;

-- unaccent não é IMMUTABLE; wrapper para coluna gerada e índices (dicionário fixo)
create or replace function private.f_unaccent(text)
returns text language sql immutable parallel safe strict set search_path = '' as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, $1);
$$;

-- ---------------------------------------------------------------------------
-- Documentos e versões
-- ---------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  title text not null check (length(trim(title)) > 2),
  department_id uuid references public.departments (id) on delete restrict,
  manufacturer_id uuid references public.manufacturers (id) on delete restrict,
  family text check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  power_range text,
  doc_type text not null check (doc_type in ('manual_usuario', 'manual_instalacao', 'datasheet', 'om', 'comissionamento',
    'nota_tecnica', 'garantia', 'codigos_falha', 'procedimento', 'planilha', 'relatorio', 'outro')),
  language text not null default 'pt-BR',
  -- Público autorizado: quem pode recuperar trechos (RLS em document_chunks)
  audience text not null default 'tecnico' check (audience in ('publico', 'cliente', 'tecnico', 'interno', 'restrito')),
  notes text,
  archived_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_org_idx on public.documents (organization_id) where archived_at is null;

create table public.document_models (
  document_id uuid not null references public.documents (id) on delete cascade,
  model_id uuid not null references public.product_models (id) on delete cascade,
  primary key (document_id, model_id)
);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  document_id uuid not null references public.documents (id) on delete cascade,
  version int not null check (version > 0),
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null unique,
  firmware_range text,
  page_count int,
  upload_status text not null default 'pendente' check (upload_status in ('pendente', 'enviado', 'falhou')),
  -- Processamento ≠ aprovação (spec §11: "diferenciar indexado de aprovado")
  processing_status text not null default 'aguardando_envio'
    check (processing_status in ('aguardando_envio', 'na_fila', 'extraindo', 'indexando', 'indexado', 'erro')),
  processing_error text,
  pages_without_text int not null default 0,
  embedding_status text not null default 'nao_configurado'
    check (embedding_status in ('nao_configurado', 'pendente', 'concluido', 'erro')),
  approval_status text not null default 'nao_revisado'
    check (approval_status in ('nao_revisado', 'aprovado', 'reprovado', 'obsoleto')),
  approval_note text,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id, version),
  check (approval_status <> 'aprovado' or (approved_by is not null and processing_status = 'indexado'))
);
-- Deduplicação por conteúdo: o mesmo arquivo não é processado duas vezes na organização
create unique index document_versions_sha_unique on public.document_versions (organization_id, sha256)
  where upload_status <> 'falhou';

create table public.document_pages (
  version_id uuid not null references public.document_versions (id) on delete cascade,
  page_number int not null check (page_number > 0),
  content text not null default '',
  has_text boolean not null,
  primary key (version_id, page_number)
);

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  version_id uuid not null references public.document_versions (id) on delete cascade,
  chunk_index int not null,
  page_from int not null,
  page_to int not null check (page_to >= page_from),
  section_path text[] not null default '{}',
  content text not null,
  content_tsv tsvector generated always as (to_tsvector('portuguese', private.f_unaccent(content))) stored,
  token_estimate int not null,
  embedding extensions.vector(1024),
  embedding_model text,
  unique (version_id, chunk_index)
);
create index document_chunks_tsv on public.document_chunks using gin (content_tsv);
create index document_chunks_trgm on public.document_chunks using gin (content extensions.gin_trgm_ops);
create index document_chunks_embedding on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops) where embedding is not null;

-- Divergências documentais: bloqueiam afirmação de dados críticos até validação (ADR-010)
create table public.document_discrepancies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  version_id uuid not null references public.document_versions (id) on delete cascade,
  model_id uuid references public.product_models (id) on delete set null,
  field text not null,
  found_value text,
  expected_value text,
  page int,
  description text not null,
  origin text not null default 'manual' check (origin in ('automatica', 'manual')),
  status text not null default 'aberta' check (status in ('aberta', 'em_validacao', 'resolvida')),
  resolution text,
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check (status <> 'resolvida' or (resolution is not null and resolved_by is not null))
);
create index document_discrepancies_open on public.document_discrepancies (organization_id) where status <> 'resolvida';

alter table public.model_specifications
  add constraint model_specifications_source_fk
  foreign key (source_document_version_id) references public.document_versions (id) on delete set null;

create trigger set_updated_at before update on public.documents for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.document_versions for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.documents for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.document_discrepancies for each row execute function private.tg_audit();

-- Auditoria de versões sem o conteúdo volumoso
create or replace function private.tg_audit_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.approval_status is not distinct from new.approval_status
     and old.upload_status is not distinct from new.upload_status then
    return new; -- mudanças de processamento não poluem a auditoria
  end if;
  insert into private.audit_events (organization_id, actor_id, actor_kind, action, entity, entity_id, before, after)
  values (new.organization_id, (select auth.uid()),
          case when (select auth.uid()) is null then 'system' else 'human' end,
          lower(tg_op), 'document_versions', new.id,
          case when tg_op = 'UPDATE' then jsonb_build_object('approval_status', old.approval_status, 'upload_status', old.upload_status) end,
          jsonb_build_object('approval_status', new.approval_status, 'upload_status', new.upload_status,
                             'version', new.version, 'file_name', new.file_name, 'approval_note', new.approval_note));
  return new;
end $$;
create trigger audit after insert or update on public.document_versions for each row execute function private.tg_audit_version();

-- ---------------------------------------------------------------------------
-- Visibilidade por público
-- ---------------------------------------------------------------------------
create or replace function private.can_read_audience(p_org uuid, p_audience text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_audience
    when 'publico' then private.is_member(p_org) or exists (
      select 1 from public.customer_memberships cm join public.customers c on c.id = cm.customer_id
      where cm.profile_id = (select auth.uid()) and c.organization_id = p_org)
    when 'cliente' then private.is_member(p_org) or exists (
      select 1 from public.customer_memberships cm join public.customers c on c.id = cm.customer_id
      where cm.profile_id = (select auth.uid()) and c.organization_id = p_org)
    when 'tecnico' then private.has_permission(p_org, 'document.read.tecnico')
      or private.has_permission(p_org, 'document.read.interno') or private.has_permission(p_org, 'document.read.restrito')
    when 'interno' then private.has_permission(p_org, 'document.read.interno') or private.has_permission(p_org, 'document.read.restrito')
    when 'restrito' then private.has_permission(p_org, 'document.read.restrito')
    else false
  end;
$$;
grant execute on function private.can_read_audience(uuid, text) to authenticated;

-- Curadoria (quem envia ou aprova) vê também versões não aprovadas
create or replace function private.is_curator(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_permission(p_org, 'document.upload') or private.has_permission(p_org, 'document.approve');
$$;
grant execute on function private.is_curator(uuid) to authenticated;

alter table public.documents enable row level security;
alter table public.document_models enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_pages enable row level security;
alter table public.document_chunks enable row level security;
alter table public.document_discrepancies enable row level security;
alter table public.documents force row level security;
alter table public.document_models force row level security;
alter table public.document_versions force row level security;
alter table public.document_pages force row level security;
alter table public.document_chunks force row level security;
alter table public.document_discrepancies force row level security;

create policy documents_select on public.documents for select to authenticated
  using (private.is_curator(organization_id) or private.can_read_audience(organization_id, audience));
create policy documents_update on public.documents for update to authenticated
  using (private.has_permission(organization_id, 'document.upload'))
  with check (private.has_permission(organization_id, 'document.upload'));

create policy document_models_select on public.document_models for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

create policy document_versions_select on public.document_versions for select to authenticated
  using (exists (
    select 1 from public.documents d where d.id = document_id
      and (private.is_curator(d.organization_id)
           or (document_versions.approval_status = 'aprovado' and private.can_read_audience(d.organization_id, d.audience)))
  ));

create policy document_pages_select on public.document_pages for select to authenticated
  using (exists (select 1 from public.document_versions v where v.id = version_id and private.is_curator(v.organization_id)));

-- Trechos: mesma regra das versões (aprovado + público autorizado, ou curadoria)
create policy document_chunks_select on public.document_chunks for select to authenticated
  using (exists (
    select 1 from public.document_versions v join public.documents d on d.id = v.document_id
    where v.id = version_id and d.archived_at is null
      and (private.is_curator(d.organization_id)
           or (v.approval_status = 'aprovado' and private.can_read_audience(d.organization_id, d.audience)))
  ));

create policy discrepancies_select on public.document_discrepancies for select to authenticated
  using (private.has_permission(organization_id, 'document.read.tecnico') or private.is_curator(organization_id)
         or private.has_permission(organization_id, 'catalog.read'));

revoke insert, update, delete on public.document_versions, public.document_pages, public.document_chunks,
  public.document_discrepancies, public.document_models from authenticated;
revoke insert, delete on public.documents from authenticated;
revoke update on public.documents from authenticated;
grant update (title, department_id, manufacturer_id, family, power_range, doc_type, language, audience, notes, archived_at)
  on public.documents to authenticated;

-- ---------------------------------------------------------------------------
-- Fila de processamento (pgmq) e espelho de negócio (jobs)
-- ---------------------------------------------------------------------------
select pgmq.create('docs_ingest');
select pgmq.create('docs_ingest_dlq');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  queue text not null,
  idempotency_key text not null unique,
  msg_id bigint,
  status text not null default 'na_fila' check (status in ('na_fila', 'processando', 'concluido', 'falhou')),
  attempts int not null default 0,
  max_attempts int not null default 5,
  payload jsonb not null,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_status_idx on public.jobs (queue, status);
create trigger set_updated_at before update on public.jobs for each row execute function private.tg_set_updated_at();
alter table public.jobs enable row level security;
alter table public.jobs force row level security;
create policy jobs_select on public.jobs for select to authenticated
  using (organization_id is not null and (private.is_curator(organization_id) or private.has_permission(organization_id, 'integration.manage')));
revoke insert, update, delete on public.jobs from authenticated;

create or replace function private.enqueue_document_version(p_version uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.document_versions; v_msg bigint; v_key text;
begin
  select * into v from public.document_versions where id = p_version;
  v_key := 'docs_ingest:' || p_version || ':' || p_reason || ':' || extract(epoch from now())::bigint;
  select pgmq.send('docs_ingest', jsonb_build_object('version_id', p_version, 'reason', p_reason)) into v_msg;
  insert into public.jobs (organization_id, queue, idempotency_key, msg_id, payload)
  values (v.organization_id, 'docs_ingest', v_key, v_msg, jsonb_build_object('version_id', p_version, 'reason', p_reason));
  update public.document_versions set processing_status = 'na_fila', processing_error = null where id = p_version;
end $$;

-- ---------------------------------------------------------------------------
-- RPCs de curadoria (frontend)
-- ---------------------------------------------------------------------------
-- Registra documento/versão ANTES do upload. Se o mesmo arquivo (sha256) já existe, devolve o existente.
create or replace function public.document_register(
  p_org uuid,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256 text,
  p_document uuid default null,
  p_title text default null,
  p_doc_type text default null,
  p_audience text default 'tecnico',
  p_family text default null,
  p_department uuid default null,
  p_manufacturer uuid default null,
  p_power_range text default null,
  p_language text default 'pt-BR',
  p_firmware_range text default null,
  p_model_ids uuid[] default '{}'
)
returns table (document_id uuid, version_id uuid, version int, storage_path text, duplicate_of uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_doc uuid := p_document;
  v_existing uuid;
  v_version int;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  perform private.require_permission(p_org, 'document.upload');
  if p_mime_type <> 'application/pdf' then raise exception 'ELB_FILE_TYPE_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p_size_bytes <= 0 or p_size_bytes > 104857600 then raise exception 'ELB_FILE_TOO_LARGE' using errcode = 'P0001'; end if;

  select dv.id into v_existing from public.document_versions dv
   where dv.organization_id = p_org and dv.sha256 = lower(p_sha256) and dv.upload_status <> 'falhou';
  if v_existing is not null then
    return query select dv.document_id, dv.id, dv.version, dv.storage_path, v_existing
      from public.document_versions dv where dv.id = v_existing;
    return;
  end if;

  if v_doc is null then
    if nullif(trim(p_title), '') is null or p_doc_type is null then
      raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
    end if;
    insert into public.documents (organization_id, title, doc_type, audience, family, department_id, manufacturer_id,
                                  power_range, language, created_by)
    values (p_org, trim(p_title), p_doc_type, p_audience, p_family, p_department, p_manufacturer,
            nullif(trim(p_power_range), ''), p_language, (select auth.uid()))
    returning id into v_doc;
    insert into public.document_models (document_id, model_id)
    select v_doc, m.id from public.product_models m where m.id = any (p_model_ids) and m.organization_id = p_org;
  elsif not exists (select 1 from public.documents where id = v_doc and organization_id = p_org) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;

  select coalesce(max(dv.version), 0) + 1 into v_version from public.document_versions dv where dv.document_id = v_doc;
  v_path := p_org || '/' || v_doc || '/v' || v_version || '-' || v_id || '.pdf';
  insert into public.document_versions (id, organization_id, document_id, version, file_name, mime_type, size_bytes,
                                        sha256, storage_path, firmware_range, uploaded_by)
  values (v_id, p_org, v_doc, v_version, left(p_file_name, 200), p_mime_type, p_size_bytes, lower(p_sha256), v_path,
          nullif(trim(p_firmware_range), ''), (select auth.uid()));
  return query select v_doc, v_id, v_version, v_path, null::uuid;
end $$;

create or replace function public.document_version_confirm(p_version uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.document_versions;
begin
  select * into v from public.document_versions where id = p_version for update;
  if v.id is null or v.uploaded_by is distinct from (select auth.uid()) or v.upload_status <> 'pendente' then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if not p_ok then
    update public.document_versions set upload_status = 'falhou' where id = p_version;
    return;
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = v.storage_path) then
    raise exception 'ELB_UPLOAD_MISSING' using errcode = 'P0001';
  end if;
  update public.document_versions set upload_status = 'enviado' where id = p_version;
  perform private.enqueue_document_version(p_version, 'upload');
end $$;

create or replace function public.document_version_reprocess(p_version uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.document_versions;
begin
  select * into v from public.document_versions where id = p_version;
  if v.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v.organization_id, 'document.upload');
  if v.upload_status <> 'enviado' then raise exception 'ELB_UPLOAD_MISSING' using errcode = 'P0001'; end if;
  if v.processing_status in ('na_fila', 'extraindo', 'indexando') then raise exception 'ELB_ALREADY_PROCESSING' using errcode = 'P0001'; end if;
  perform private.enqueue_document_version(p_version, 'reprocessamento');
end $$;

-- Aprovação humana (document.approve). Divergência aberta impede aprovar.
create or replace function public.document_version_review(p_version uuid, p_decision text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.document_versions;
begin
  select * into v from public.document_versions where id = p_version for update;
  if v.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v.organization_id, 'document.approve');
  if p_decision not in ('aprovado', 'reprovado', 'obsoleto') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_decision = 'aprovado' and v.processing_status <> 'indexado' then
    raise exception 'ELB_NOT_INDEXED' using errcode = 'P0001';
  end if;
  if p_decision = 'aprovado' and exists (
    select 1 from public.document_discrepancies where version_id = p_version and status <> 'resolvida') then
    raise exception 'ELB_OPEN_DISCREPANCY' using errcode = 'P0001';
  end if;
  if p_decision in ('reprovado', 'obsoleto') and nullif(trim(p_note), '') is null then
    raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001';
  end if;
  update public.document_versions
     set approval_status = p_decision, approval_note = nullif(trim(p_note), ''),
         approved_by = case when p_decision = 'aprovado' then (select auth.uid()) else approved_by end,
         approved_at = case when p_decision = 'aprovado' then now() else approved_at end
   where id = p_version;
  -- Nova versão aprovada torna obsoletas as anteriores do mesmo documento
  if p_decision = 'aprovado' then
    update public.document_versions set approval_status = 'obsoleto', approval_note = 'Substituída pela versão ' || v.version
     where document_id = v.document_id and id <> p_version and approval_status = 'aprovado';
  end if;
end $$;

create or replace function public.document_discrepancy_create(
  p_version uuid, p_field text, p_description text, p_found text default null, p_expected text default null,
  p_page int default null, p_model uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.document_versions; v_id uuid;
begin
  select * into v from public.document_versions where id = p_version;
  if v.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if not private.is_curator(v.organization_id) and not private.has_permission(v.organization_id, 'document.read.tecnico') then
    raise exception 'ELB_FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.document_discrepancies (organization_id, version_id, model_id, field, found_value, expected_value,
                                             page, description, origin, created_by)
  values (v.organization_id, p_version, p_model, trim(p_field), p_found, p_expected, p_page, trim(p_description), 'manual',
          (select auth.uid()))
  returning id into v_id;
  -- Divergência nova em versão aprovada: volta para revisão (não conciliar silenciosamente)
  update public.document_versions set approval_status = 'nao_revisado', approval_note = 'Divergência registrada'
   where id = p_version and approval_status = 'aprovado';
  return v_id;
end $$;

create or replace function public.document_discrepancy_resolve(p_id uuid, p_resolution text)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.document_discrepancies;
begin
  select * into d from public.document_discrepancies where id = p_id for update;
  if d.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(d.organization_id, 'document.approve');
  if nullif(trim(p_resolution), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.document_discrepancies
     set status = 'resolvida', resolution = trim(p_resolution), resolved_by = (select auth.uid()), resolved_at = now()
   where id = p_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.document_register(uuid, text, text, bigint, text, uuid, text, text, text, text, uuid, uuid, text, text, text, uuid[])',
    'public.document_version_confirm(uuid, boolean)',
    'public.document_version_reprocess(uuid)',
    'public.document_version_review(uuid, text, text)',
    'public.document_discrepancy_create(uuid, text, text, text, text, int, uuid)',
    'public.document_discrepancy_resolve(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Storage: upload só no caminho de uma versão pendente do próprio usuário; leitura por público/curadoria
create policy elb_documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and exists (
    select 1 from public.document_versions v
    where v.storage_path = name and v.upload_status = 'pendente' and v.uploaded_by = (select auth.uid())));
create policy elb_documents_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and exists (
    select 1 from public.document_versions v join public.documents d on d.id = v.document_id
    where v.storage_path = name
      and (private.is_curator(d.organization_id)
           or (v.approval_status = 'aprovado' and private.can_read_audience(d.organization_id, d.audience)))));

-- ---------------------------------------------------------------------------
-- Interface do worker (role job_worker): só estas funções, nenhuma tabela
-- ---------------------------------------------------------------------------
-- job_worker não acessa pgmq diretamente: só pelas funções abaixo

create or replace function jobs_api.docs_read(p_vt int default 120, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.read_ct, r.message from pgmq.read('docs_ingest', p_vt, p_qty) r;
$$;

create or replace function jobs_api.docs_version_info(p_version uuid)
returns table (version_id uuid, organization_id uuid, document_id uuid, bucket text, storage_path text, file_name text,
               title text, power_range text, family text, model_ids uuid[])
language sql stable security definer set search_path = '' as $$
  select v.id, v.organization_id, v.document_id, 'documents'::text, v.storage_path, v.file_name, d.title, d.power_range, d.family,
         coalesce((select array_agg(dm.model_id) from public.document_models dm where dm.document_id = d.id), '{}')
  from public.document_versions v join public.documents d on d.id = v.document_id
  where v.id = p_version and v.upload_status = 'enviado';
$$;

create or replace function jobs_api.docs_set_status(p_version uuid, p_status text, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.document_versions set processing_status = p_status, processing_error = left(p_error, 2000) where id = p_version;
$$;

-- Grava páginas e trechos de uma vez (idempotente: substitui o processamento anterior da versão)
create or replace function jobs_api.docs_save_result(p_version uuid, p_pages jsonb, p_chunks jsonb, p_discrepancies jsonb,
                                                     p_embedding_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.document_versions;
begin
  select * into v from public.document_versions where id = p_version for update;
  if v.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  delete from public.document_pages where version_id = p_version;
  delete from public.document_chunks where version_id = p_version;
  delete from public.document_discrepancies where version_id = p_version and origin = 'automatica' and status = 'aberta';

  insert into public.document_pages (version_id, page_number, content, has_text)
  select p_version, (p ->> 'page')::int, coalesce(p ->> 'content', ''), (p ->> 'has_text')::boolean
  from jsonb_array_elements(p_pages) p;

  insert into public.document_chunks (organization_id, version_id, chunk_index, page_from, page_to, section_path, content, token_estimate)
  select v.organization_id, p_version, (c ->> 'index')::int, (c ->> 'page_from')::int, (c ->> 'page_to')::int,
         coalesce(array(select jsonb_array_elements_text(c -> 'section_path')), '{}'), c ->> 'content', (c ->> 'tokens')::int
  from jsonb_array_elements(p_chunks) c;

  insert into public.document_discrepancies (organization_id, version_id, field, found_value, expected_value, page, description, origin)
  select v.organization_id, p_version, d ->> 'field', d ->> 'found', d ->> 'expected', (d ->> 'page')::int, d ->> 'description', 'automatica'
  from jsonb_array_elements(coalesce(p_discrepancies, '[]'::jsonb)) d;

  update public.document_versions
     set page_count = jsonb_array_length(p_pages),
         pages_without_text = (select count(*) from jsonb_array_elements(p_pages) p where not (p ->> 'has_text')::boolean),
         processing_status = 'indexado', processing_error = null, embedding_status = p_embedding_status,
         -- Reprocessar exige nova revisão humana (indexado ≠ aprovado)
         approval_status = case when approval_status = 'aprovado' then 'nao_revisado' else approval_status end
   where id = p_version;
end $$;

create or replace function jobs_api.docs_chunks_without_embedding(p_version uuid, p_limit int default 64)
returns table (id uuid, content text) language sql stable security definer set search_path = '' as $$
  select c.id, c.content from public.document_chunks c where c.version_id = p_version and c.embedding is null
  order by c.chunk_index limit p_limit;
$$;

create or replace function jobs_api.docs_save_embeddings(p_items jsonb, p_model text)
returns void language sql security definer set search_path = '' as $$
  update public.document_chunks c set embedding = (i ->> 'embedding')::extensions.vector, embedding_model = p_model
  from jsonb_array_elements(p_items) i where c.id = (i ->> 'id')::uuid;
$$;

create or replace function jobs_api.docs_set_embedding_status(p_version uuid, p_status text)
returns void language sql security definer set search_path = '' as $$
  update public.document_versions set embedding_status = p_status where id = p_version;
$$;

create or replace function jobs_api.job_finish(p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_ok then
    perform pgmq.archive('docs_ingest', p_msg);
    update public.jobs set status = 'concluido', finished_at = now(), last_error = null, attempts = attempts + 1
     where queue = 'docs_ingest' and msg_id = p_msg;
  elsif p_dead then
    select message into v_msg from pgmq.q_docs_ingest where msg_id = p_msg;
    perform pgmq.send('docs_ingest_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', p_error));
    perform pgmq.delete('docs_ingest', p_msg);
    update public.jobs set status = 'falhou', finished_at = now(), last_error = left(p_error, 2000), attempts = attempts + 1
     where queue = 'docs_ingest' and msg_id = p_msg;
  else
    update public.jobs set status = 'na_fila', last_error = left(p_error, 2000), attempts = attempts + 1
     where queue = 'docs_ingest' and msg_id = p_msg;
  end if;
end $$;

create or replace function jobs_api.job_started(p_msg bigint)
returns void language sql security definer set search_path = '' as $$
  update public.jobs set status = 'processando' where queue = 'docs_ingest' and msg_id = p_msg;
$$;

revoke all on all functions in schema jobs_api from public, anon, authenticated;
grant execute on all functions in schema jobs_api to job_worker;
