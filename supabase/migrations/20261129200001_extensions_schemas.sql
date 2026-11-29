-- 0001 · Extensões, schemas e roles dedicados (docs/BANCO_DE_DADOS.md §1, ARQUITETURA.md §4)

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- private: helpers e tabelas não expostas pela API
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ai_api: única superfície do role ai_worker (Fase 3). jobs_api: role job_worker.
create schema if not exists ai_api;
create schema if not exists jobs_api;
revoke all on schema ai_api from public, anon, authenticated;
revoke all on schema jobs_api from public, anon, authenticated;

-- Roles de serviço SEM senha na migração. A senha é definida fora do repositório:
--   alter role ai_worker password '...';  (secret do ambiente)
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ai_worker') then
    create role ai_worker login noinherit nocreatedb nocreaterole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'job_worker') then
    create role job_worker login noinherit nocreatedb nocreaterole;
  end if;
end $$;

revoke all on schema public from ai_worker, job_worker;
grant usage on schema ai_api to ai_worker;
grant usage on schema jobs_api to job_worker;

-- Tabelas criadas daqui em diante em public NÃO ficam acessíveis a anon por padrão.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon, public;
alter default privileges in schema public revoke all on sequences from anon;

-- updated_at automático
create or replace function private.tg_set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
