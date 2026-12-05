begin;
select plan(19);

-- Equipamento DC da demonstração (instalado em 2026-05-20, firmware DEMO-1.0)
create temp table _e as select id, model_id, organization_id from public.equipment where serial_number = 'DEMO-DC-0000077';
grant select on _e to authenticated;

-- ---------- Peças e compatibilidade ----------
select tests.login('10000000-0000-4000-8000-000000000003'); -- responsável técnica (catalog.write)
create temp table _p as select public.part_save((select organization_id from _e), 'MOD-POT-30', 'Módulo de potência 30 kW', 'dc') as id;
create temp table _p2 as select public.part_save((select organization_id from _e), 'FILTRO-AR', 'Filtro de ar', 'dc') as id;
grant select on _p, _p2 to authenticated;
select lives_ok($$ select public.part_compatibility_set((select id from _p), (select model_id from _e), true, '1.0', '2.9', 'Manual DC p. 40') $$,
  'compatibilidade cadastrada com faixa de firmware');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente
select throws_ok($$ select public.part_save((select organization_id from _e), 'X-1', 'Peça', 'dc') $$, 'P0001', 'ELB_FORBIDDEN',
  'atendente não altera o catálogo de peças');
select throws_ok($$ select public.part_replacement_register((select id from _e), (select id from _p), 'Troca') $$, 'P0001', 'ELB_FORBIDDEN',
  'atendente não registra troca de peça');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.part_replacement_register((select id from _e), (select id from _p2), 'Troca') $$, 'P0001', 'ELB_PART_INCOMPATIBLE',
  'peça sem compatibilidade com o modelo é recusada');
select ok(private.version_cmp('1.10.0', '1.9.3') = 1 and private.version_cmp('DEMO-1.0', '1.0') = 0, 'comparação de versões de firmware');
create temp table _r as select public.part_replacement_register((select id from _e), (select id from _p), 'Módulo queimado', null, null, 'L-2026-07', 'SN-A', 'SN-B', 1800) as id;
grant select on _r to authenticated;
select tests.logout();
select is((select lot || '/' || cost_brl::int from public.part_replacements where id = (select id from _r)), 'L-2026-07/1800', 'troca registrada com lote e custo');
select throws_ok($$ update public.part_replacements set cost_brl = 0 where id = (select id from _r) $$, 'P0001', 'ELB_APPEND_ONLY',
  'histórico de trocas é imutável');

-- ---------- Plano de manutenção baseado em documento ----------
-- Documento técnico aprovado (fonte da periodicidade)
insert into public.documents (id, organization_id, title, doc_type, family) values
  ('70000000-0000-4000-8000-000000000001', (select organization_id from _e), 'Manual de O&M DC', 'om', 'dc');
insert into public.document_versions (id, organization_id, document_id, version, file_name, mime_type, size_bytes, sha256, storage_path,
                                      processing_status, approval_status, approved_by)
values ('70000000-0000-4000-8000-000000000011', (select organization_id from _e), '70000000-0000-4000-8000-000000000001', 1, 'om.pdf',
        'application/pdf', 1000, repeat('b', 64), 'x/om.pdf', 'indexado', 'aprovado', '10000000-0000-4000-8000-000000000003');
insert into public.documents (id, organization_id, title, doc_type, family) values
  ('70000000-0000-4000-8000-000000000002', (select organization_id from _e), 'Rascunho de manual', 'om', 'dc');
insert into public.document_versions (id, organization_id, document_id, version, file_name, mime_type, size_bytes, sha256, storage_path)
values ('70000000-0000-4000-8000-000000000012', (select organization_id from _e), '70000000-0000-4000-8000-000000000002', 1, 'r.pdf',
        'application/pdf', 1000, repeat('c', 64), 'x/r.pdf');

select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _pl as select
  public.maintenance_plan_save((select organization_id from _e), 'PM-DC', 'Preventiva DC', (select model_id from _e), null,
    '[{"code":"limpeza","title":"Limpeza e filtros"},{"code":"conectores","title":"Conectores e cabos"}]', null, null, null) as sem_periodo,
  public.maintenance_plan_save((select organization_id from _e), 'PM-DC2', 'Preventiva DC (doc não aprovado)', (select model_id from _e), null,
    '[{"code":"limpeza","title":"Limpeza"}]', 180, '70000000-0000-4000-8000-000000000012', 12) as doc_rascunho,
  public.maintenance_plan_save((select organization_id from _e), 'PM-DC3', 'Preventiva DC semestral', (select model_id from _e), null,
    '[{"code":"limpeza","title":"Limpeza e filtros"},{"code":"conectores","title":"Conectores e cabos"}]', 180, '70000000-0000-4000-8000-000000000011', 31) as ok;
grant select on _pl to authenticated;
select throws_ok($$ select public.maintenance_plan_approve((select sem_periodo from _pl)) $$, 'P0001', 'ELB_PERIODICITY_REQUIRES_DOCUMENT',
  'sem periodicidade documentada o plano não é aprovado');
select throws_ok($$ select public.maintenance_plan_approve((select doc_rascunho from _pl)) $$, 'P0001', 'ELB_PERIODICITY_REQUIRES_DOCUMENT',
  'documento de origem precisa estar aprovado');
select is(public.maintenance_plan_approve((select ok from _pl)), 1, 'plano aprovado agenda o equipamento instalado');
select tests.logout();
select is((select due_on from public.maintenance_schedule where plan_id = (select ok from _pl)), date '2026-05-20' + 180,
  'próxima manutenção = instalação + periodicidade do documento');
select is((select count(*)::int from public.maintenance_schedule where plan_id = (select sem_periodo from _pl)), 0,
  'plano em rascunho não gera agenda');

-- ---------- Avisos: prevista (D-15) e ATRASADA ----------
select jobs_api.maintenance_tick((date '2026-05-20' + 180 - 10)::timestamptz + interval '12 hours');
select ok((select notified_at is not null and status = 'prevista' from public.maintenance_schedule where plan_id = (select ok from _pl)),
  'aviso de manutenção prevista dentro da antecedência do plano');
select jobs_api.maintenance_tick((date '2026-05-20' + 182)::timestamptz + interval '12 hours');
select is((select status from public.maintenance_schedule where plan_id = (select ok from _pl)), 'atrasada', 'vencida vira atrasada');
select ok(exists (select 1 from public.notifications where type = 'manutencao' and title like 'Manutenção ATRASADA%'
                    and recipient_id = '10000000-0000-4000-8000-000000000003'), 'manutenção atrasada notifica a equipe');
select jobs_api.maintenance_tick((date '2026-05-20' + 183)::timestamptz + interval '12 hours');
select is((select count(*)::int from public.notifications where type = 'manutencao' and title like 'Manutenção ATRASADA%'
             and recipient_id = '10000000-0000-4000-8000-000000000003'), 1, 'aviso de atraso não se repete');

-- ---------- Registro da manutenção ----------
select tests.login('10000000-0000-4000-8000-000000000004'); -- técnico de campo
select throws_ok($$ select public.maintenance_record_register((select id from _e), (select ok from _pl), '[{"code":"limpeza","result":"feito"}]', 'ok') $$,
  'P0001', 'ELB_TASKS_INCOMPLETE', 'tarefa do plano sem resultado não vale como feita');
create temp table _m as select public.maintenance_record_register((select id from _e), (select ok from _pl),
  '[{"code":"limpeza","result":"feito"},{"code":"conectores","result":"feito"}]', 'Filtros limpos', now(),
  jsonb_build_array(jsonb_build_object('part_id', (select id from _p), 'reason', 'Desgaste', 'lot', 'L-2026-07'))) as id;
grant select on _m to authenticated;
select tests.logout();
select ok((select status = 'realizada' and record_id = (select id from _m) from public.maintenance_schedule
            where plan_id = (select ok from _pl) and due_on = date '2026-05-20' + 180),
  'registro fecha a ocorrência e liga as peças trocadas');
select ok(exists (select 1 from public.maintenance_schedule where plan_id = (select ok from _pl) and status = 'prevista'
                    and due_on = (now() at time zone 'America/Sao_Paulo')::date + 180)
          and exists (select 1 from public.part_replacements where maintenance_record_id = (select id from _m)),
  'próxima ocorrência calculada a partir da manutenção realizada');

select * from finish();
rollback;
