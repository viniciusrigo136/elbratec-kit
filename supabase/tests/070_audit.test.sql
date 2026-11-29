begin;
select plan(3);

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente: customer.write, sem audit.read
update public.customers set notes = 'atualizado no teste' where legal_name = 'Helena Prado';
select throws_ok(
  $$ select * from public.audit_list('00000000-0000-4000-8000-000000000001') $$,
  'P0001', 'ELB_FORBIDDEN', 'sem audit.read não lê auditoria'
);
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000001'); -- admin
select ok(
  exists (select 1 from public.audit_list('00000000-0000-4000-8000-000000000001', 'customers')
          where action = 'update' and after ->> 'notes' = 'atualizado no teste'
            and actor_id = '10000000-0000-4000-8000-000000000005'),
  'alteração de cliente registrada com autor'
);
select ok(
  not exists (select 1 from public.audit_list('00000000-0000-4000-8000-000000000001', 'customers')
              where after ? 'document_hash'),
  'hash de documento não entra na auditoria'
);
select * from finish();
rollback;
