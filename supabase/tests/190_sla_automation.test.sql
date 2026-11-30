begin;
select plan(16);

-- Protocolo novo, crítico, do EcoCharge (cadeia: responsável técnica → gestor)
select tests.login('10000000-0000-4000-8000-000000000005');
create temp table _t as select ticket_id as id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'GAR',
  'Carregador desarmando', 'Desarma ao iniciar a carga', 'critica');
grant select on _t to authenticated;
select tests.logout();

create temp table _dl as select id, milestone, starts_at, due_at from public.ticket_deadlines where ticket_id = (select id from _t) and kind = 'interno';
grant select on _dl to authenticated;
select ok((select count(*) from _dl) >= 2, 'prazos internos aplicados na abertura');

-- ---------- CA-19: alerta e escalonamento ----------
select jobs_api.sla_tick((select starts_at + (due_at - starts_at) * 0.55 from _dl where milestone = 'analise_humana'));
select is((select alerted_levels from public.ticket_deadlines where id = (select id from _dl where milestone = 'analise_humana')), '{50}'::int[],
  'alerta em 50 % do prazo');
select jobs_api.sla_tick((select starts_at + (due_at - starts_at) * 0.55 from _dl where milestone = 'analise_humana'));
select is((select alerted_levels from public.ticket_deadlines where id = (select id from _dl where milestone = 'analise_humana')), '{50}'::int[],
  'alerta não se repete');
select jobs_api.sla_tick((select starts_at + (due_at - starts_at) * 0.85 from _dl where milestone = 'analise_humana'));
select is((select alerted_levels from public.ticket_deadlines where id = (select id from _dl where milestone = 'analise_humana')), '{50,80}'::int[],
  'alerta em 80 %');
select jobs_api.sla_tick((select due_at + interval '1 minute' from _dl where milestone = 'analise_humana'));
select ok((select breached_at is not null and escalated_to = '10000000-0000-4000-8000-000000000003'
             from public.ticket_deadlines where id = (select id from _dl where milestone = 'analise_humana')),
  'prazo vencido: violação registrada e escalonado ao primeiro da cadeia');
select ok(exists (select 1 from public.notifications where recipient_id = '10000000-0000-4000-8000-000000000003' and type = 'escalonamento'),
  'escalonado é notificado');
select ok(exists (select 1 from public.ticket_events where ticket_id = (select id from _t) and type = 'escalonamento' and actor_kind = 'system'),
  'escalonamento fica no histórico do protocolo');

-- Crítico sem ação humana: automação escalona (limite e intervalo respeitados)
select jobs_api.sla_tick(now() + interval '16 minutes');
select is((select count(*)::int from public.automation_runs where ticket_id = (select id from _t) and status = 'executada'), 1,
  'crítico sem ação humana após 15 min → um escalonamento automático');
select jobs_api.sla_tick(now() + interval '20 minutes');
select is((select count(*)::int from public.automation_runs where ticket_id = (select id from _t) and status = 'executada'), 1,
  'intervalo mínimo da automação respeitado');
select tests.login('10000000-0000-4000-8000-000000000002');
select public.automation_rule_update((select id from public.automation_rules where code = 'escalonamento_critico'), false, null, null, null, 'Teste de pausa');
select tests.logout();
select jobs_api.sla_tick(now() + interval '2 hours');
select is((select count(*)::int from public.automation_runs where ticket_id = (select id from _t)), 1, 'automação pausada não executa');
create temp table _rules as select id, code from public.automation_rules where organization_id = '00000000-0000-4000-8000-000000000001';
grant select on _rules to authenticated;
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.automation_rule_update((select id from _rules where code = 'lembrete_pendencia'), true, null, null, null, 'x') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não liga automações');
select tests.logout();
select is((select active from public.automation_rules where code = 'lembrete_pendencia'), false, 'lembrete ao cliente nasce pausado');

-- ---------- Decisões de hoje ----------
select tests.login('10000000-0000-4000-8000-000000000002');
select ok(exists (select 1 from public.decisions_today('00000000-0000-4000-8000-000000000001') where protocol_number =
            (select protocol_number from public.tickets where id = (select id from _t)))
          or (select (due_at at time zone 'America/Sao_Paulo')::date > (now() at time zone 'America/Sao_Paulo')::date
                from _dl where milestone = 'decisao_mesmo_dia'),
  'fila "Decisões de hoje" lista o protocolo quando o corte é hoje');
select tests.logout();

-- ---------- Prazo legal: alertas em dias, sem reinício por status ----------
select tests.login('10000000-0000-4000-8000-000000000005');
select public.warranty_claim_open((select id from _t), current_date - 30, null, 'consumidor');
select tests.logout();
create temp table _legal as select id, starts_at, due_at from public.ticket_deadlines where ticket_id = (select id from _t) and kind = 'legal';
select jobs_api.sla_tick((select due_at - interval '4 days' from _legal));
select is((select alerted_levels from public.ticket_deadlines where id = (select id from _legal)), '{10,5}'::int[],
  'prazo legal alertado (faltando 4 dias: alertas de 10 e 5 dias)');
select tests.login('10000000-0000-4000-8000-000000000003');
select public.ticket_change_status((select id from _t), 'aguardando_parecer_tecnico');
select public.ticket_change_status((select id from _t), 'aguardando_evidencias', 'Foto do disjuntor');
select tests.logout();
select throws_ok($$ update public.ticket_deadlines set due_at = due_at + interval '10 days' where id = (select id from _legal) $$,
  'P0001', 'ELB_LEGAL_DEADLINE_IMMUTABLE', 'prazo legal não pode ser estendido');
select ok((select d.starts_at = l.starts_at and d.due_at = l.due_at and not d.paused from public.ticket_deadlines d, _legal l where d.id = l.id),
  'mudanças de status (inclusive aguardando cliente) não pausam nem reiniciam o prazo legal');

select * from finish();
rollback;
