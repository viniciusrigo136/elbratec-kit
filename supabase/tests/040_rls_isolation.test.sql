begin;
select plan(10);

-- Prepara um anexo do cliente A (como admin)
select tests.login('10000000-0000-4000-8000-000000000001');
create temporary table _att as
select * from public.attachment_register(
  (select id from public.tickets where protocol_number like 'ELB-%-000001'),
  'etiqueta.jpg', 'image/jpeg', 1000, 'cliente');
grant select on _att to authenticated;
select tests.logout();
-- O worker copia o arquivo limpo da quarentena para `evidence` (simulado aqui)
insert into storage.objects (bucket_id, name, owner_id) select 'evidence', storage_path, '10000000-0000-4000-8000-000000000001' from _att;
select tests.upload_clean((select attachment_id from _att));

-- Cliente B
select tests.login('10000000-0000-4000-8000-000000000007');
select is((select count(*)::int from public.tickets where protocol_number like 'ELB-%-000001'), 0,
  'cliente B não vê protocolo do cliente A');
select ok((select count(*) from public.tickets where protocol_number like 'ELB-%-000002') = 1,
  'cliente B vê o próprio protocolo');
select is((select count(*)::int from storage.objects o join _att a on a.storage_path = o.name), 0,
  'cliente B não acessa arquivo do cliente A no Storage');
select is((select count(*)::int from public.ticket_events), 0, 'cliente não lê eventos internos');
select is((select count(*)::int from public.customers where legal_name = 'Condomínio Parque das Águas'), 0,
  'cliente B não vê cadastro do cliente A');
select tests.logout();

-- Cliente A vê o arquivo marcado como visível ao cliente
select tests.login('10000000-0000-4000-8000-000000000006');
select is((select count(*)::int from storage.objects o join _att a on a.storage_path = o.name), 1,
  'cliente A acessa o próprio anexo visível ao cliente');
select tests.logout();

-- Atendente: só setores EcoCharge e Solar
select tests.login('10000000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.tickets t join public.departments d on d.id = t.department_id where d.code = 'bess'), 0,
  'atendente não vê protocolos de setores fora do seu escopo');
select ok((select count(*) from public.tickets) >= 3, 'atendente vê protocolos dos seus setores');
select tests.logout();

-- Técnico: só atribuídos
select tests.login('10000000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.tickets), 0, 'técnico sem atribuição não vê protocolos');
select tests.logout();

-- Prazo legal não pode ser pausado
select throws_ok(
  $$ insert into public.ticket_deadlines (organization_id, ticket_id, kind, milestone, label, starts_at, due_at, paused)
     values ('00000000-0000-4000-8000-000000000001', (select id from public.tickets limit 1), 'legal', 'x', 'x', now(), now() + interval '30 days', true) $$,
  '23514', null, 'prazo legal não aceita pausa'
);

select * from finish();
rollback;
