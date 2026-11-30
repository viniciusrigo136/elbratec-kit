begin;
select plan(20);

create temp table _t as select id, organization_id from public.tickets where protocol_number like 'ELB-%-000002';
grant select on _t to authenticated;
create temp table _tech as select id from public.technicians where profile_id = '10000000-0000-4000-8000-000000000004';
grant select on _tech to authenticated;

-- Decisões humanas que autorizam OS/RMA
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _dv as select public.decision_register((select id from _t), 'visita', 'Visita para medir o módulo de potência', 450) as id;
create temp table _do as select public.decision_register((select id from _t), 'orientar', 'Orientado a manter desligado até a visita') as id;
grant select on _dv, _do to authenticated;
select tests.logout();

-- ---------- Ordem de serviço ----------
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.service_order_open((select id from _t), (select id from _dv), 'visita_tecnica', 'Medir') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não abre OS');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.service_order_open((select id from _t), (select id from _do), 'visita_tecnica', 'Medir') $$,
  'P0001', 'ELB_DECISION_REQUIRED', 'OS só a partir de decisão que autoriza intervenção');
create temp table _os as select public.service_order_open((select id from _t), (select id from _dv), 'visita_tecnica', 'Medir tensões e trocar módulo se necessário') as id;
grant select on _os to authenticated;
select ok((select number like 'OS-%-0000__' from public.service_orders where id = (select id from _os)), 'OS numerada pelo banco (OS-AAAAMMDD-NNNNNN)');

-- ---------- Visitas: qualificação vigente e agenda ----------
select throws_ok(format('select public.visit_schedule(%L, %L, %L, %L, %L)', (select id from _os), (select id from _tech),
                        now() + interval '2 days', now() + interval '2 days 2 hours', '{NR10-SEP}'),
  'P0001', 'ELB_TECHNICIAN_NOT_QUALIFIED', 'técnico sem NR10-SEP não é agendado quando exigido');
select throws_ok(format('select public.visit_schedule(%L, %L, %L, %L)', (select id from _os), (select id from _tech),
                        now() + interval '400 days', now() + interval '400 days 2 hours'),
  'P0001', 'ELB_TECHNICIAN_NOT_QUALIFIED', 'NR10 vencida na data da visita bloqueia o agendamento');
create temp table _v as select public.visit_schedule((select id from _os), (select id from _tech), now() + interval '1 day', now() + interval '1 day 3 hours') as id;
grant select on _v to authenticated;
select is((select required_qualifications from public.service_visits where id = (select id from _v)), '{NR10}'::text[],
  'equipamento elétrico exige NR10 por padrão');
select throws_ok(format('select public.visit_schedule(%L, %L, %L, %L)', (select id from _os), (select id from _tech),
                        now() + interval '1 day 1 hour', now() + interval '1 day 4 hours'),
  'P0001', 'ELB_SCHEDULE_CONFLICT', 'conflito de agenda do técnico');
select tests.logout();
select ok(exists (select 1 from public.notifications where recipient_id = '10000000-0000-4000-8000-000000000004' and type = 'visita'),
  'técnico notificado da visita');

-- Técnico vê só a própria visita e faz check-in/out
select tests.login('10000000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.service_visits), 1, 'técnico vê a visita atribuída');
select throws_ok($$ select public.visit_check_out((select id from _v), 'Relatório completo da visita.', 'resolvido') $$,
  'P0001', 'ELB_INVALID_STATUS', 'sem check-in não há check-out');
select lives_ok($$ select public.visit_check_in((select id from _v), '{"lat":-27.6,"lng":-48.5}') $$, 'check-in pelo técnico');
select throws_ok($$ select public.visit_check_out((select id from _v), 'curto', 'resolvido') $$,
  'P0001', 'ELB_REPORT_REQUIRED', 'check-out exige relatório');
select lives_ok($$ select public.visit_check_out((select id from _v), 'Módulo de potência substituído, carga testada a 22 kW.', 'resolvido') $$,
  'check-out com relatório');
select tests.logout();
select is((select status || '/' || outcome from public.service_visits where id = (select id from _v)), 'concluida/resolvido', 'visita concluída');

-- ---------- RMA ----------
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _dr as select public.decision_register((select id from _t), 'retorno', 'Retorno do carregador para bancada') as id;
grant select on _dr to authenticated;
select throws_ok(format('select public.rma_open(%L, %L, %L, %s)', (select id from _t), (select id from _dr), '{}', 1500),
  'P0001', 'ELB_FORBIDDEN', 'responsável técnica sem expense.authorize não aprova frete');
create temp table _rma as select public.rma_open((select id from _t), (select id from _dr), '{"modalidade":"coleta"}') as id;
grant select on _rma to authenticated;
select ok((select rma_number like 'RMA-%' from public.rma_cases where id = (select id from _rma)), 'RMA numerado pelo banco');
select throws_ok($$ select public.rma_advance((select id from _rma), 'recebido') $$, 'P0001', 'ELB_INVALID_TRANSITION', 'etapas em ordem');
select public.rma_advance((select id from _rma), 'em_transito', null, '{}', 'BR123');
select throws_ok($$ select public.rma_advance((select id from _rma), 'recebido') $$, 'P0001', 'ELB_PHOTOS_REQUIRED', 'recebimento exige fotos');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000002'); -- gestor: frete dentro da alçada de despesas
create temp table _dr2 as select public.decision_register((select id from _t), 'retorno', 'Segundo retorno para análise do fabricante') as id;
grant select on _dr2 to authenticated;
select throws_ok(format('select public.rma_open(%L, %L, %L, %s)', (select id from _t), (select id from _dr2), '{}', 9000),
  'P0001', 'ELB_APPROVAL_LIMIT', 'frete acima da alçada de despesas recusado');
select tests.logout();

select is((select count(*)::int from public.rma_events where rma_id = (select id from _rma)), 2, 'histórico de etapas do RMA');

select * from finish();
rollback;
