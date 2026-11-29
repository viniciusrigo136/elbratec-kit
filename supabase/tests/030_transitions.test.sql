begin;
select plan(9);

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente (EcoCharge e Solar)

select throws_ok(
  $$ select public.ticket_change_status((select id from public.tickets where protocol_number = 'ELB-20261129-000001'), 'em_reparo') $$,
  'P0001', 'ELB_INVALID_TRANSITION', 'transição fora da máquina de estados é rejeitada'
);

select lives_ok(
  $$ select public.ticket_change_status((select id from public.tickets where protocol_number = 'ELB-20261129-000001'), 'aguardando_evidencias') $$,
  'transição válida é aceita'
);

select is(
  (select status from public.tickets where protocol_number = 'ELB-20261129-000001'),
  'aguardando_evidencias', 'status atualizado'
);

select is(
  (select to_value from public.ticket_events e join public.tickets t on t.id = e.ticket_id
    where t.protocol_number = 'ELB-20261129-000001' and e.type = 'status' order by e.id desc limit 1),
  'aguardando_evidencias', 'mudança de status gera evento'
);

-- Encerrar exige ticket.close (atendente não tem)
select throws_ok(
  $$ select public.ticket_change_status((select id from public.tickets where protocol_number = 'ELB-20261129-000001'), 'encerrado', 'teste') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não encerra protocolo'
);

-- Prioridade crítica travada: atendente não rebaixa
select throws_ok(
  $$ select public.ticket_set_priority((select id from public.tickets where protocol_number = 'ELB-20261129-000002'), 'normal', 'teste') $$,
  'P0001', null, 'atendente não rebaixa prioridade crítica travada'
);

select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003'); -- responsável técnica

select throws_ok(
  $$ select public.ticket_set_priority((select id from public.tickets where protocol_number = 'ELB-20261129-000002'), 'alta', '') $$,
  'P0001', 'ELB_REASON_REQUIRED', 'mudança de prioridade exige motivo'
);

select lives_ok(
  $$ select public.ticket_set_priority((select id from public.tickets where protocol_number = 'ELB-20261129-000002'), 'alta', 'Falso positivo confirmado por foto e ligação') $$,
  'responsável técnica com ticket.priority.unlock rebaixa com motivo'
);

select throws_ok(
  $$ update public.ticket_events set reason = 'adulterado' where id = (select min(id) from public.ticket_events) $$,
  '42501', null, 'histórico de eventos não pode ser alterado pela API'
);

select * from finish();
rollback;
