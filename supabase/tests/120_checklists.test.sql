begin;
select plan(32);

-- Protocolos de teste (independentes do restante do seed)
select tests.login('10000000-0000-4000-8000-000000000001');
create temp table _t as
  select (select ticket_id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Teste POP A')) as a,
         (select ticket_id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Teste POP B')) as b,
         (select ticket_id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Teste AC')) as c,
         (select ticket_id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Teste AC sub')) as d;
grant select on _t to authenticated;
select tests.logout();
-- Prazo legal no protocolo C (CA-09: o checklist não mexe em prazos legais)
insert into public.ticket_deadlines (organization_id, ticket_id, kind, milestone, label, starts_at, due_at)
values ('00000000-0000-4000-8000-000000000001', (select c from _t), 'legal', 'teste', 'Prazo legal de teste', now(), now() + interval '30 days');
create temp table _legal as select id, due_at, paused from public.ticket_deadlines where ticket_id = (select c from _t) and kind = 'legal';
create temp table _pv as select id from public.checklist_versions cv
  where template_id = (select id from public.checklist_templates where code = 'POP-ECO-001') and version = 1;
create temp table _av as select id from public.checklist_versions cv
  where template_id = (select id from public.checklist_templates where code = 'ECO-AC-NAO-INICIA') and version = 1;
grant select on _pv, _av, _legal to authenticated;

-- ---------- Versões e aprovação ----------
select tests.login('10000000-0000-4000-8000-000000000003'); -- responsável técnico
select throws_ok(format('select public.checklist_start(%L, %L)', (select a from _t), 'POP-ECO-001'), 'P0001', 'ELB_NO_APPROVED_CHECKLIST',
  'rascunho não pode ser executado');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente
select throws_ok(format('select public.checklist_approve(%L)', (select id from _pv)), 'P0001', 'ELB_FORBIDDEN', 'atendente não aprova checklist');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000003');
select lives_ok(format('select public.checklist_approve(%L)', (select id from _pv)), 'responsável técnico aprova o POP-ECO-001');
select lives_ok(format('select public.checklist_approve(%L)', (select id from _av)), 'responsável técnico aprova o checklist AC');
select throws_ok($$ select public.checklist_save_version((select id from public.checklist_templates where code = 'POP-ECO-001'),
                     '{"items":[{"code":"X1","title":"x","authorized_executor":["cliente"],"advance_rules":[{"action":"goto","goto":"NAO-EXISTE"}]}]}', 'teste') $$,
  'P0001', 'ELB_INVALID_DEFINITION', 'definição com destino inexistente é recusada');
select tests.logout();
select throws_ok(format('update public.checklist_versions set definition = %L where id = %L', '{"items":[]}', (select id from _pv)),
  'P0001', 'ELB_APPEND_ONLY', 'definição aprovada é imutável (nem o dono do banco altera)');

-- ---------- CA-05: DHCP/Auto Failed → P4 ----------
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _ra as select (public.checklist_start((select a from _t), 'pop-eco-001') ->> 'run_id')::uuid as id;
grant select on _ra to authenticated;
select is((select current_item_code from public.checklist_runs where id = (select id from _ra)), 'P0', 'POP começa em P0');
select is(public.checklist_record((select id from _ra), 'P0', 'aprovado') ->> 'proximo_item', 'P1', 'P0 aprovado → P1');
select throws_ok(format('select public.checklist_record(%L, %L, %L)', (select id from _ra), 'P0', 'aprovado'), 'P0001', 'ELB_NOT_CURRENT_ITEM',
  'não registra item que não é o atual (sem repetição)');
select is(public.checklist_record((select id from _ra), 'P1', 'reprovado') ->> 'proximo_item', 'P2', 'P1 sem solução → P2');
select is(public.checklist_record((select id from _ra), 'P2', 'reprovado', null, 'voltou para Manual', '{"dhcp":"failed"}') ->> 'proximo_item', 'P4',
  'CA-05: DHCP Failed → P4 (teste com notebook)');
select is(public.checklist_record((select id from _ra), 'P4', 'aprovado') ->> 'proximo_item', 'P5', 'notebook OK → P5 (IP manual e DNS)');
select ok((private.checklist_step((select id from _ra)) ->> 'instrucao_tecnico') like '%DNS = gateway%',
  'CA-06: instrução de P5 traz DNS = gateway como prioridade prática');
select is(public.checklist_record((select id from _ra), 'P5', 'aprovado') ->> 'proximo_item', 'P3', 'IP manual salvo → validar após reinício (P3)');

-- ---------- CA-07: reinício recente bloqueia "reprovado" ----------
select throws_ok(format('select public.checklist_record(%L, %L, %L, null, null, %L)', (select id from _ra), 'P3', 'reprovado', '{"reiniciado_em":"agora"}'),
  'P0001', 'ELB_PRECONDITION', 'CA-07: não declara falha antes da espera pós-reinício');
select is((select current_item_code from public.checklist_runs where id = (select id from _ra)), 'P3', 'continua em P3 após recusa');
select tests.logout();
-- simula o tempo passando (só no teste)
update public.checklist_runs set facts = facts || jsonb_build_object('reiniciado_em', now() - interval '5 minutes') where id = (select id from _ra);
select tests.login('10000000-0000-4000-8000-000000000003');
select is(public.checklist_record((select id from _ra), 'P3', 'reprovado') ->> 'proximo_item', 'P6',
  'depois da espera: offline após P5 → P6 (infra física)');
select tests.logout();

-- ---------- Tentativas de DHCP esgotadas ----------
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _rb as select (public.checklist_start((select b from _t), 'POP-ECO-001') ->> 'run_id')::uuid as id;
grant select on _rb to authenticated;
select public.checklist_record((select id from _rb), 'P0', 'aprovado');
select public.checklist_record((select id from _rb), 'P1', 'reprovado');
select is(public.checklist_record((select id from _rb), 'P2', 'reprovado') ->> 'proximo_item', 'P2', '1ª falha de DHCP: tenta de novo');
select is(public.checklist_record((select id from _rb), 'P2', 'reprovado') ->> 'proximo_item', 'P4', 'max_dhcp_attempts atingido → P4');
select tests.logout();

-- ---------- CA-09: cliente não consegue testar ----------
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _rc as select (public.checklist_start((select c from _t), 'ECO-AC-NAO-INICIA') ->> 'run_id')::uuid as id;
grant select on _rc to authenticated;
select is(public.checklist_record((select id from _rc), 'AC-01', 'evidencia_insuficiente') ->> 'evidencia_solicitada', 'etiqueta',
  'etiqueta ilegível → pendência específica de foto da etiqueta');
select is((select count(*)::int from public.evidence_requests where run_id = (select id from _rc) and status = 'aberta'), 1, 'pendência registrada');
select tests.logout();
update public.checklist_runs set status = 'em_andamento' where id = (select id from _rc);
select tests.login('10000000-0000-4000-8000-000000000003');
select public.checklist_record((select id from _rc), 'AC-01', 'aprovado');
select is(public.checklist_record((select id from _rc), 'AC-02', 'inseguro') ->> 'acao', 'offer_professional', 'CA-09: inseguro → oferecer profissional');
select tests.logout();
select is((select status from public.checklist_runs where id = (select id from _rc)), 'aguardando_profissional', 'execução aguarda profissional');
select is((select status from public.tickets where id = (select c from _t)), 'novo', 'protocolo preservado (status não muda)');
select ok((select d.due_at = l.due_at and not d.paused from public.ticket_deadlines d join _legal l on l.id = d.id), 'prazo legal intacto');

-- ---------- IA: só itens do cliente, só versões aprovadas ----------
select is((private.checklist_step((select id from _ra)) ->> 'cliente_pode_executar')::boolean, true, 'P6 pode ser feito pelo cliente (rede alternativa)');
select tests.login('10000000-0000-4000-8000-000000000003');
select public.checklist_record((select id from _ra), 'P6', 'reprovado'); -- → P7 (só TI/técnico)
select tests.logout();
create temp table _cv as select (jobs_api.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548900001111', 'Teste',
  'text', 'oi', 'meta', 'wamid.checklist.teste', now()) ->> 'conversation_id')::uuid as id;
update public.conversations set current_ticket_id = (select a from _t) where id = (select id from _cv);
select is((ai_api.checklist_record((select id from _cv),
                                   (select id from _ra), 'P7', 'aprovado', 'cliente disse que corrigiu', '{}') ->> 'erro'),
  'ELB_EXECUTOR_NOT_ALLOWED', 'IA não registra item que só técnico/TI executa');

-- ---------- Subchecklist: AC-05 → POP-ECO-001 → volta ao AC ----------
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _rd as select (public.checklist_start((select d from _t), 'ECO-AC-NAO-INICIA') ->> 'run_id')::uuid as id;
grant select on _rd to authenticated;
select public.checklist_record((select id from _rd), 'AC-01', 'aprovado');
select public.checklist_record((select id from _rd), 'AC-02', 'aprovado');
select public.checklist_record((select id from _rd), 'AC-03', 'aprovado');
select public.checklist_record((select id from _rd), 'AC-04', 'aprovado');
create temp table _sub as select (public.checklist_record((select id from _rd), 'AC-05', 'reprovado') ->> 'subchecklist_run_id')::uuid as id;
grant select on _sub to authenticated;
select is((select status from public.checklist_runs where id = (select id from _rd)), 'aguardando_subchecklist', 'AC-05 offline → POP-ECO-001 iniciado');
select public.checklist_record((select id from _sub), 'P0', 'aprovado');
select public.checklist_record((select id from _sub), 'P1', 'aprovado'); -- corrigido → PV
select public.checklist_record((select id from _sub), 'PV', 'aprovado'); -- resolvido
select is((select current_item_code || '/' || status from public.checklist_runs where id = (select id from _rd)), 'AC-06/em_andamento',
  'POP resolvido devolve AC-05 aprovado e o AC segue para o teste de recarga');
select tests.logout();

-- ---------- Nova versão não altera execuções antigas ----------
select tests.login('10000000-0000-4000-8000-000000000003');
create temp table _nv as select public.checklist_save_version((select id from public.checklist_templates where code = 'POP-ECO-001'),
  (select definition from public.checklist_versions where id = (select id from _pv)), 'Ajuste de texto') as v;
select public.checklist_approve((select id from public.checklist_versions
  where template_id = (select id from public.checklist_templates where code = 'POP-ECO-001') and version = (select v from _nv)));
select is((select version_id from public.checklist_runs where id = (select id from _ra)), (select id from _pv), 'execução antiga segue na versão 1');
select is((select status from public.checklist_versions where id = (select id from _pv)), 'obsoleto', 'versão anterior fica obsoleta');
select tests.logout();

-- ---------- Visibilidade ----------
select tests.login('10000000-0000-4000-8000-000000000007'); -- cliente B
select is((select count(*)::int from public.checklist_runs), 0, 'cliente não lê execuções de checklist');
select tests.logout();

select * from finish();
rollback;
