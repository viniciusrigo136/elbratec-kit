begin;
select plan(7);

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente

select ok(
  (select protocol_number from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP',
    'Teste de formato', '', 'normal')) ~ '^ELB-[0-9]{8}-[0-9]{6}$',
  'protocolo no formato ELB-AAAAMMDD-NNNNNN'
);

select is(
  (select count(distinct protocol_number)::int from public.tickets),
  (select count(*)::int from public.tickets),
  'números de protocolo são únicos'
);

select is(
  (select type from public.ticket_events e join public.tickets t on t.id = e.ticket_id
    where t.title = 'Teste de formato' order by e.id limit 1),
  'aberto',
  'abertura registra evento'
);

-- Primeira manifestação preservada (não é a hora de abertura)
select public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Manifestação antiga', '', 'normal',
  null, null, null, 'telefone', '2026-11-28 10:00:00-03');
select is(
  (select first_manifestation_at from public.tickets where title = 'Manifestação antiga'),
  '2026-11-28 10:00:00-03'::timestamptz,
  'primeira manifestação do cliente é preservada'
);

select throws_ok(
  $$ select public.ticket_open('00000000-0000-4000-8000-000000000001', 'inexistente', 'SUP', 'x x x') $$,
  'P0001', 'ELB_INVALID_DEPARTMENT', 'setor inválido é rejeitado'
);

-- Equipamento de outro cliente não pode ser vinculado
select throws_ok(
  $$ select public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Mistura indevida', '', 'normal',
       (select id from public.customers where legal_name = 'Helena Prado'), null,
       '50000000-0000-4000-8000-000000000001') $$,
  'P0001', 'ELB_EQUIPMENT_CUSTOMER_MISMATCH', 'equipamento precisa pertencer ao cliente'
);

select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000007'); -- cliente B
select throws_ok(
  $$ select public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Abrir pelo cliente A', '', 'normal',
       (select '00000000-0000-0000-0000-000000000000'::uuid), null, null, 'portal') $$,
  'P0001', 'ELB_FORBIDDEN', 'cliente não abre protocolo para outro cadastro'
);

select * from finish();
rollback;
