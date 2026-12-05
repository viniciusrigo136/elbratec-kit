begin;
select plan(9);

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

-- ---------- Evidência pelo portal (CA-15) ----------
create temporary table _tk as
  select t.id from public.tickets t join public.customer_memberships cm on cm.customer_id = t.customer_id
   where cm.profile_id = '10000000-0000-4000-8000-000000000006' and t.status <> 'encerrado' limit 1;
grant select on _tk to authenticated;
select tests.login('10000000-0000-4000-8000-000000000006');
create temporary table _pa as select * from public.portal_attachment_register((select id from _tk), 'foto-display.jpg', 'image/jpeg', 120000, 'Display');
grant select on _pa to authenticated;
select tests.logout();
select is((select upload_status || '/' || bucket || '/' || scan_status from public.attachments where id = (select attachment_id from _pa)),
  'pendente/quarantine/quarentena', 'registro antes do upload: pendente e destinado à quarentena');
select tests.upload_clean((select attachment_id from _pa));
select tests.login('10000000-0000-4000-8000-000000000006');
select is((select source || '/' || visibility from public.attachments where id = (select attachment_id from _pa)), 'portal/cliente',
  'cliente envia evidência ao próprio protocolo (origem portal, visível a ele)');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000007');
select throws_ok(format('select * from public.portal_attachment_register(%L, %L, %L, 1000)', (select id from _tk), 'x.jpg', 'image/jpeg'),
  'P0001', 'ELB_NOT_FOUND', 'cliente B não envia arquivo ao protocolo do cliente A');
select is((select count(*)::int from public.attachments where id = (select attachment_id from _pa)), 0,
  'cliente B não vê a evidência do cliente A');
select tests.logout();

select * from finish();
rollback;
