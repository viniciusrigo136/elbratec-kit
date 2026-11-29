-- 0012 · Base de conhecimento (artigos versionados, casos de campo) e busca técnica híbrida
-- (spec §11.2; RN-60..63; docs/IA_E_RAG.md §6)

create table public.knowledge_articles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  slug text not null check (slug ~ '^[a-z0-9-]{3,80}$'),
  kind text not null default 'procedimento' check (kind in ('procedimento', 'pop', 'caso_resolvido', 'faq')),
  department_id uuid references public.departments (id) on delete restrict,
  family text check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  model_ids uuid[] not null default '{}',
  audience text not null default 'tecnico' check (audience in ('publico', 'cliente', 'tecnico', 'interno', 'restrito')),
  status text not null default 'rascunho' check (status in ('rascunho', 'publicado', 'despublicado')),
  current_version int not null default 0,
  published_version int,
  published_by uuid references public.profiles (id),
  published_at timestamptz,
  unpublished_reason text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug),
  check (status <> 'publicado' or published_version is not null)
);

-- Versões são imutáveis: cada edição cria uma nova
create table public.knowledge_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  article_id uuid not null references public.knowledge_articles (id) on delete cascade,
  version int not null check (version > 0),
  title text not null,
  body_md text not null,
  -- Estrutura da spec §11.2: sintomas, contexto, testes, resultados, causa, solucao, limitacoes, fontes, responsavel
  structured jsonb not null default '{}'::jsonb,
  -- [{ "document_version_id": uuid, "page": int, "note": text }]
  sources jsonb not null default '[]'::jsonb,
  change_note text,
  author_id uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  content_tsv tsvector generated always as (
    to_tsvector('portuguese', private.f_unaccent(coalesce(title, '') || ' ' || coalesce(body_md, '')))
  ) stored,
  unique (article_id, version)
);
create index knowledge_versions_tsv on public.knowledge_versions using gin (content_tsv);
create trigger append_only before update or delete on public.knowledge_versions
  for each row execute function private.tg_append_only();

-- Casos de campo: experiência real, desidentificada; "aplicabilidade a confirmar" até validação (RN-63)
create table public.field_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid references public.tickets (id) on delete set null,
  model_id uuid references public.product_models (id) on delete set null,
  family text check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  firmware text,
  occurred_on date,
  title text not null,
  summary text not null,
  hypothesis text,
  outcome text,
  applicability text not null default 'a_confirmar' check (applicability in ('a_confirmar', 'confirmada', 'descartada')),
  deidentified boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.knowledge_articles for each row execute function private.tg_set_updated_at();
create trigger set_updated_at before update on public.field_cases for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.knowledge_articles for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.field_cases for each row execute function private.tg_audit();

create or replace function private.is_knowledge_editor(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_permission(p_org, 'knowledge.write') or private.has_permission(p_org, 'knowledge.publish');
$$;
grant execute on function private.is_knowledge_editor(uuid) to authenticated;

alter table public.knowledge_articles enable row level security;
alter table public.knowledge_versions enable row level security;
alter table public.field_cases enable row level security;
alter table public.knowledge_articles force row level security;
alter table public.knowledge_versions force row level security;
alter table public.field_cases force row level security;

create policy knowledge_articles_select on public.knowledge_articles for select to authenticated
  using (private.is_knowledge_editor(organization_id)
         or (status = 'publicado' and private.can_read_audience(organization_id, audience)));
create policy knowledge_versions_select on public.knowledge_versions for select to authenticated
  using (exists (
    select 1 from public.knowledge_articles a where a.id = article_id
      and (private.is_knowledge_editor(a.organization_id)
           or (a.status = 'publicado' and a.published_version = knowledge_versions.version
               and private.can_read_audience(a.organization_id, a.audience)))
  ));
create policy field_cases_select on public.field_cases for select to authenticated
  using (private.has_permission(organization_id, 'document.read.tecnico') or private.is_knowledge_editor(organization_id));
create policy field_cases_insert on public.field_cases for insert to authenticated
  with check (private.has_permission(organization_id, 'knowledge.write'));
create policy field_cases_update on public.field_cases for update to authenticated
  using (private.has_permission(organization_id, 'knowledge.write'))
  with check (private.has_permission(organization_id, 'knowledge.write'));

revoke insert, update, delete on public.knowledge_articles, public.knowledge_versions from authenticated;
revoke delete on public.field_cases from authenticated;

-- ---------------------------------------------------------------------------
-- RPCs de conhecimento
-- ---------------------------------------------------------------------------
create or replace function public.knowledge_save(
  p_org uuid,
  p_title text,
  p_body_md text,
  p_article uuid default null,
  p_slug text default null,
  p_kind text default 'procedimento',
  p_audience text default 'tecnico',
  p_department uuid default null,
  p_family text default null,
  p_model_ids uuid[] default '{}',
  p_structured jsonb default '{}'::jsonb,
  p_sources jsonb default '[]'::jsonb,
  p_change_note text default null
)
returns table (article_id uuid, version int)
language plpgsql security definer set search_path = '' as $$
declare v_article uuid := p_article; v_version int;
begin
  perform private.require_permission(p_org, 'knowledge.write');
  if nullif(trim(p_title), '') is null or nullif(trim(p_body_md), '') is null then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_sources) <> 'array' or jsonb_typeof(p_structured) <> 'object' then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if v_article is null then
    insert into public.knowledge_articles (organization_id, slug, kind, department_id, family, model_ids, audience, created_by)
    values (p_org,
            coalesce(nullif(p_slug, ''), left(regexp_replace(lower(private.f_unaccent(p_title)), '[^a-z0-9]+', '-', 'g'), 60)
              || '-' || substr(md5(random()::text), 1, 6)),
            p_kind, p_department, p_family, coalesce(p_model_ids, '{}'), p_audience, (select auth.uid()))
    returning id into v_article;
  else
    update public.knowledge_articles
       set kind = p_kind, department_id = p_department, family = p_family, model_ids = coalesce(p_model_ids, '{}'),
           audience = p_audience
     where id = v_article and organization_id = p_org;
    if not found then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  end if;
  select current_version + 1 into v_version from public.knowledge_articles where id = v_article for update;
  insert into public.knowledge_versions (organization_id, article_id, version, title, body_md, structured, sources, change_note, author_id)
  values (p_org, v_article, v_version, trim(p_title), p_body_md, p_structured, p_sources, nullif(trim(p_change_note), ''), (select auth.uid()));
  update public.knowledge_articles set current_version = v_version where id = v_article;
  return query select v_article, v_version;
end $$;

create or replace function public.knowledge_publish(p_article uuid, p_version int)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.knowledge_articles;
begin
  select * into a from public.knowledge_articles where id = p_article for update;
  if a.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(a.organization_id, 'knowledge.publish');
  if not exists (select 1 from public.knowledge_versions where article_id = p_article and version = p_version) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.knowledge_articles
     set status = 'publicado', published_version = p_version, published_by = (select auth.uid()), published_at = now(),
         unpublished_reason = null
   where id = p_article;
end $$;

create or replace function public.knowledge_unpublish(p_article uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.knowledge_articles;
begin
  select * into a from public.knowledge_articles where id = p_article for update;
  if a.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(a.organization_id, 'knowledge.publish');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.knowledge_articles set status = 'despublicado', unpublished_reason = trim(p_reason) where id = p_article;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.knowledge_save(uuid, text, text, uuid, text, text, text, uuid, text, uuid[], jsonb, jsonb, text)',
    'public.knowledge_publish(uuid, int)',
    'public.knowledge_unpublish(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Busca técnica híbrida (SECURITY INVOKER: RLS decide o que cada pessoa recupera)
-- Fusão por ranking recíproco (RRF) de: texto em português, trigramas (códigos exatos) e vetor (se houver).
-- Filtra por organização, aprovação e modelo/família ANTES de ranquear.
-- ---------------------------------------------------------------------------
create or replace function public.search_knowledge(
  p_org uuid,
  p_query text,
  p_family text default null,
  p_model uuid default null,
  p_include_unapproved boolean default false,
  p_query_embedding extensions.vector default null,
  p_limit int default 8
)
returns table (
  source_kind text, source_id uuid, parent_id uuid, title text, doc_version int, page_from int, page_to int,
  section_path text[], excerpt text, score double precision, approved boolean, open_discrepancies int, audience text
)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select websearch_to_tsquery('portuguese', private.f_unaccent(p_query)) as tsq, p_query as raw,
           (select family from public.product_models where id = p_model) as model_family
  ),
  doc_candidates as (
    select c.id, c.version_id, c.content, c.content_tsv, c.embedding, c.page_from, c.page_to, c.section_path,
           d.id as document_id, d.title, v.version, v.approval_status, d.audience
    from public.document_chunks c
    join public.document_versions v on v.id = c.version_id
    join public.documents d on d.id = v.document_id, q
    where c.organization_id = p_org and d.archived_at is null
      and (p_include_unapproved or v.approval_status = 'aprovado')
      and v.approval_status not in ('reprovado', 'obsoleto')
      and (p_family is null or d.family = p_family or d.family is null)
      and (p_model is null
           or exists (select 1 from public.document_models dm where dm.document_id = d.id and dm.model_id = p_model)
           or (not exists (select 1 from public.document_models dm where dm.document_id = d.id)
               and (d.family is null or d.family = q.model_family)))
  ),
  lex as (
    select dc.id, row_number() over (order by ts_rank_cd(dc.content_tsv, q.tsq) desc) as r
    from doc_candidates dc, q where dc.content_tsv @@ q.tsq
    order by r limit 50
  ),
  tri as (
    select dc.id, row_number() over (order by extensions.word_similarity(q.raw, dc.content) desc) as r
    from doc_candidates dc, q
    where length(q.raw) >= 3 and extensions.word_similarity(q.raw, dc.content) >= 0.5
    order by r limit 50
  ),
  vec as (
    select dc.id, row_number() over (order by dc.embedding operator(extensions.<=>) p_query_embedding) as r
    from doc_candidates dc
    where p_query_embedding is not null and dc.embedding is not null
    order by r limit 50
  ),
  fused as (
    select id, sum(1.0 / (60 + r)) as score from (
      select id, r from lex union all select id, r from tri union all select id, r from vec
    ) x group by id
  ),
  doc_hits as (
    select 'documento'::text as source_kind, dc.version_id as source_id, dc.document_id as parent_id, dc.title,
           dc.version as doc_version, dc.page_from, dc.page_to, dc.section_path,
           ts_headline('portuguese', dc.content, q.tsq,
             'StartSel=«,StopSel=»,MaxWords=60,MinWords=25,MaxFragments=2,FragmentDelimiter= … ') as excerpt,
           f.score::double precision, dc.approval_status = 'aprovado' as approved,
           (select count(*)::int from public.document_discrepancies dd where dd.version_id = dc.version_id and dd.status <> 'resolvida') as open_discrepancies,
           dc.audience
    from fused f join doc_candidates dc on dc.id = f.id, q
  ),
  art_hits as (
    select 'artigo'::text, kv.id, a.id, kv.title, kv.version, null::int, null::int, '{}'::text[],
           ts_headline('portuguese', kv.body_md, q.tsq,
             'StartSel=«,StopSel=»,MaxWords=60,MinWords=25,MaxFragments=2,FragmentDelimiter= … '),
           (1.0 / (60 + row_number() over (order by ts_rank_cd(kv.content_tsv, q.tsq) desc)))::double precision,
           (a.status = 'publicado' and a.published_version = kv.version), 0, a.audience
    from public.knowledge_versions kv join public.knowledge_articles a on a.id = kv.article_id, q
    where a.organization_id = p_org and kv.content_tsv @@ q.tsq
      and (case when p_include_unapproved then kv.version = a.current_version
                else a.status = 'publicado' and kv.version = a.published_version end)
      and (p_family is null or a.family = p_family or a.family is null)
      and (p_model is null or p_model = any (a.model_ids) or cardinality(a.model_ids) = 0)
  )
  select * from (select * from doc_hits union all select * from art_hits) all_hits
  order by score desc
  limit least(greatest(p_limit, 1), 20);
$$;
revoke execute on function public.search_knowledge(uuid, text, text, uuid, boolean, extensions.vector, int) from public, anon;
grant execute on function public.search_knowledge(uuid, text, text, uuid, boolean, extensions.vector, int) to authenticated;

-- Divergências abertas por modelo (o assistente avisa antes de afirmar dados)
create or replace function public.model_open_discrepancies(p_org uuid, p_model uuid default null, p_family text default null)
returns table (id uuid, document_title text, doc_version int, field text, description text, page int)
language sql stable security invoker set search_path = '' as $$
  select dd.id, d.title, v.version, dd.field, dd.description, dd.page
  from public.document_discrepancies dd
  join public.document_versions v on v.id = dd.version_id
  join public.documents d on d.id = v.document_id
  where dd.organization_id = p_org and dd.status <> 'resolvida' and d.archived_at is null
    and (p_model is null or dd.model_id = p_model
         or exists (select 1 from public.document_models dm where dm.document_id = d.id and dm.model_id = p_model))
    and (p_family is null or d.family = p_family)
  order by dd.created_at desc;
$$;
revoke execute on function public.model_open_discrepancies(uuid, uuid, text) from public, anon;
grant execute on function public.model_open_discrepancies(uuid, uuid, text) to authenticated;
