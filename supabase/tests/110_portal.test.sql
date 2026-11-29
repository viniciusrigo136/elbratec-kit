begin;
select plan(5);

select tests.login('10000000-0000-4000-8000-000000000006'); -- cliente A
create temporary table _p as select public.portal_send_message('Olá, quero saber do meu protocolo') as r;
grant select on _p to authenticated;
select ok(((select r from _p) ->> 'conversation_id') is not null, 'cliente escreve pelo portal');
select is((select count(*)::int from public.conversations where id = ((select r from _p) ->> 'conversation_id')::uuid), 1, 'cliente vê a própria conversa');
select is((select identity_level from public.conversations where id = ((select r from _p) ->> 'conversation_id')::uuid), 2, 'portal autenticado = identidade nível 2');
select tests.logout();

-- Nota interna da equipe
select tests.login('10000000-0000-4000-8000-000000000005');
select public.conversation_add_note(((select r from _p) ->> 'conversation_id')::uuid, 'Nota interna de teste');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000006');
select is((select count(*)::int from public.messages where conversation_id = ((select r from _p) ->> 'conversation_id')::uuid and is_internal_note), 0,
  'cliente não vê notas internas');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000007'); -- cliente B
select is((select count(*)::int from public.conversations where id = ((select r from _p) ->> 'conversation_id')::uuid), 0, 'cliente B não vê conversa do cliente A');
select tests.logout();

select * from finish();
rollback;
