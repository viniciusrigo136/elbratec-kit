begin;
select plan(9);

-- Endurecimento
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') and not (c.relrowsecurity and c.relforcerowsecurity)), 0,
  'toda tabela de public com RLS habilitada E forçada');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')
              and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')), 0,
  'nenhuma função de private executável por anon');
select ok(has_function_privilege('authenticated', 'private.has_permission(uuid, text)', 'execute'),
  'políticas RLS continuam podendo chamar as funções de private');

-- Saúde das filas: só para quem administra integrações
select pgmq.send('reports_dlq', '{"report_id":"00000000-0000-0000-0000-000000000000","error":"falha simulada"}');
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select * from public.ops_queue_health('00000000-0000-4000-8000-000000000001') $$, 'P0001', 'ELB_FORBIDDEN',
  'atendente não vê a saúde das filas');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000001');
select is((select dead::int from public.ops_queue_health('00000000-0000-4000-8000-000000000001') where queue = 'reports'), 1,
  'administradora vê a DLQ de relatórios');
select tests.logout();

-- Reprocessar DLQ: MFA, fila válida, sem o campo de erro, registrado
select tests.login('10000000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select public.ops_dlq_requeue('00000000-0000-4000-8000-000000000001', 'reports') $$, 'P0001', null,
  'reprocessar exige MFA');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.ops_dlq_requeue('00000000-0000-4000-8000-000000000001', 'tabela_qualquer') $$, 'P0001', 'ELB_INVALID_INPUT',
  'só filas conhecidas');
select is(public.ops_dlq_requeue('00000000-0000-4000-8000-000000000001', 'reports', 10), 1, 'mensagem devolvida à fila');
select tests.logout();
select ok(exists (select 1 from pgmq.q_reports where message ->> 'report_id' = '00000000-0000-0000-0000-000000000000' and not message ? 'error')
          and exists (select 1 from public.security_events where event_type = 'operacao_dlq'),
  'volta sem o erro e a operação fica nos eventos de segurança');

select * from finish();
rollback;
