-- Revisão automática de segurança do banco (Fase 7). Cada consulta deve voltar VAZIA.
-- Uso: psql "$DATABASE_URL" -X -f scripts/ops/revisao-seguranca.sql
\pset footer off
\echo '1) Tabelas em schemas expostos sem RLS habilitada e forçada'
select n.nspname || '.' || c.relname as tabela
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r', 'p') and n.nspname in ('public')
   and not (c.relrowsecurity and c.relforcerowsecurity);

\echo '2) Funções SECURITY DEFINER sem search_path fixo'
select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as funcao
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where p.prosecdef and n.nspname in ('public', 'private', 'ai_api', 'jobs_api')
   and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

\echo '3) Funções executáveis por anon (deveriam ser só as de webhook/portal público, se houver)'
select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as funcao
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'private', 'ai_api', 'jobs_api')
   and has_function_privilege('anon', p.oid, 'execute')
   and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');

\echo '4) Funções dos schemas ai_api/jobs_api executáveis por authenticated'
select n.nspname || '.' || p.proname as funcao
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('ai_api', 'jobs_api') and has_function_privilege('authenticated', p.oid, 'execute');

\echo '5) Privilégios de tabela para os roles do worker (devem usar só funções)'
select grantee, table_schema || '.' || table_name as tabela, privilege_type
  from information_schema.role_table_grants
 where grantee in ('ai_worker', 'job_worker') and table_schema = 'public';

\echo '6) ai_worker com EXECUTE em funções que decidem, aprovam ou publicam'
select p.proname as funcao
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('ai_worker', p.oid, 'execute')
   and p.proname ~ '(decide|decision_register|approve|publish|review_sign|technical_review|warranty|ticket_change_status|security_|mfa_)';

\echo '7) Buckets de Storage públicos'
select id from storage.buckets where public;

\echo '8) Tabelas de schemas expostos com privilégio de escrita para anon'
select table_schema || '.' || table_name as tabela, privilege_type
  from information_schema.role_table_grants
 where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');
