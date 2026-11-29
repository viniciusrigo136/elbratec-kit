begin;
select plan(5);

select is(
  (select array_agg(tablename order by tablename) from pg_tables where schemaname = 'public' and not rowsecurity),
  null,
  'toda tabela do schema public tem RLS habilitado'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
    where grantee in ('ai_worker', 'job_worker') and table_schema = 'public'),
  0,
  'roles ai_worker e job_worker não têm privilégio em tabelas de public'
);

select ok(
  not has_table_privilege('anon', 'public.tickets', 'select'),
  'anon não lê protocolos'
);

select ok(
  not has_function_privilege('authenticated', 'private.fn_next_protocol(text)', 'execute'),
  'usuário logado não gera número de protocolo diretamente'
);

select ok(
  not has_table_privilege('authenticated', 'public.tickets', 'update')
  and not has_table_privilege('authenticated', 'public.tickets', 'insert'),
  'escrita em protocolos só por RPC'
);

select * from finish();
rollback;
