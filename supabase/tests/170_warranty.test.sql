begin;
select plan(30);

-- Protocolo crítico do EcoCharge aguardando parecer, com equipamento (seed)
create temp table _t as select id, organization_id from public.tickets where protocol_number like 'ELB-%-000002';
grant select on _t to authenticated;

-- ---------- CA-11: garantia incompleta → pendências específicas, nenhuma decisão automática ----------
select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente
create temp table _c as select public.warranty_claim_open((select id from _t)) as id;
grant select on _c to authenticated;
select throws_ok($$ select public.warranty_claim_open((select id from _t)) $$, 'P0001', 'ELB_CLAIM_ALREADY_OPEN', 'uma solicitação aberta por protocolo');
select tests.logout();

select is((select coverage_status from public.warranty_claims where id = (select id from _c)), 'pendente_info',
  'sem comprovante e sem data: pendente de informação');
select ok((select bool_and(not (i ->> 'resolved')::boolean) from public.warranty_claims c, jsonb_array_elements(c.pending_items) i
            where c.id = (select id from _c) and i ->> 'code' in ('comprovante', 'data_compra')),
  'pendências específicas: comprovante e data de compra');
select is((select count(*)::int from public.decisions where ticket_id = (select id from _t)), 0, 'nenhuma decisão automática');
select is((select contract_status from public.warranty_claims where id = (select id from _c)), 'sem_politica',
  'sem política contratual aprovada: nada é presumido');

-- Prazo legal criado a partir da reclamação, nunca pausado
select is((select count(*)::int from public.ticket_deadlines where ticket_id = (select id from _t) and kind = 'legal' and milestone = 'prazo_saneamento'), 1,
  'prazo legal de saneamento criado na abertura');
create temp table _legal as select id, starts_at, due_at from public.ticket_deadlines where ticket_id = (select id from _t) and kind = 'legal';
select is((select due_at - starts_at from _legal), interval '30 days', '30 dias corridos (CDC art. 18 §1º) sem política aprovada');

-- Completar dados: data e etiqueta → em análise
select tests.login('10000000-0000-4000-8000-000000000005');
select public.warranty_claim_update((select id from _c), current_date - 200, current_date - 190, 'consumidor');
select tests.logout();
select ok((select (i ->> 'resolved')::boolean from public.warranty_claims c, jsonb_array_elements(c.pending_items) i
            where c.id = (select id from _c) and i ->> 'code' = 'data_compra'), 'data de compra informada resolve a pendência');

-- ---------- Parecer técnico assinado ----------
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.technical_review_sign((select id from _t), 'suspeita_defeito', 'Justificativa longa o bastante aqui.', 'Reparo') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não assina parecer');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003', 'aal1');
select throws_ok($$ select public.technical_review_sign((select id from _t), 'suspeita_defeito', 'Justificativa longa o bastante aqui.', 'Reparo') $$,
  'P0001', 'ELB_NOT_FOUND', 'sem MFA a responsável técnica nem enxerga o protocolo (não assina parecer)');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.technical_review_sign((select id from _t), 'dano_externo', 'Justificativa longa o bastante aqui.', 'Orçamento') $$,
  'P0001', 'ELB_EVIDENCE_REQUIRED', 'atribuir dano externo exige evidência vinculada');
create temp table _r1 as select public.technical_review_sign((select id from _t), 'suspeita_defeito',
  'Módulo de potência não inicia após reinício e teste de rede OK.', 'Reparo em garantia') as id;
create temp table _r2 as select public.technical_review_sign((select id from _t), 'defeito_confirmado',
  'Revisão: defeito confirmado no módulo de potência após nova medição.', 'Substituir componente') as id;
grant select on _r1, _r2 to authenticated;
select tests.logout();
select is((select revision || '/' || (supersedes_id = (select id from _r1))::text from public.technical_reviews where id = (select id from _r2)),
  '2/true', 'correção do parecer é nova revisão que substitui a anterior');
select throws_ok($$ update public.technical_reviews set justification = 'alterado' where id = (select id from _r1) $$,
  'P0001', 'ELB_APPEND_ONLY', 'parecer assinado é imutável');
select ok((select met_at is not null from public.ticket_deadlines where ticket_id = (select id from _t) and milestone = 'analise_humana'),
  'parecer cumpre o marco de análise humana');

-- ---------- CA-10: decisão humana com alçada ----------
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.decision_register((select id from _t), 'aprovar_garantia', 'Defeito confirmado em garantia') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não decide garantia');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003', 'aal1');
select throws_ok($$ select public.decision_register((select id from _t), 'aprovar_garantia', 'Defeito confirmado em garantia') $$,
  'P0001', 'ELB_NOT_FOUND', 'sem MFA não há decisão de garantia');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok(format('select public.decision_register(%L, %L, %L, 0, %L)', (select id from _t), 'aprovar_garantia', 'Defeito confirmado em garantia', (select id from _r1)),
  'P0001', 'ELB_REVIEW_SUPERSEDED', 'decisão não pode se apoiar em parecer substituído');
select throws_ok($$ select public.decision_register((select id from _t), 'aprovar_garantia', 'Defeito confirmado em garantia', 8000) $$,
  'P0001', 'ELB_APPROVAL_LIMIT', 'valor acima da alçada da responsável técnica (R$ 5.000) é recusado');
create temp table _d as select public.decision_register((select id from _t), 'aprovar_garantia', 'Defeito confirmado em garantia pelo parecer rev. 2', 3200) as id;
grant select on _d to authenticated;
select tests.logout();

select is((select coverage_status from public.warranty_claims where id = (select id from _c)), 'coberta', 'decisão aprovada → cobertura registrada');
select is((select author_id::text || '/' || aal || '/' || scope || '/' || limit_brl::int from public.decisions where id = (select id from _d)),
  '10000000-0000-4000-8000-000000000003/aal2/warranty/5000', 'autor humano, MFA, escopo e alçada registrados');
select throws_ok($$ update public.decisions set value_brl = 1 where id = (select id from _d) $$, 'P0001', 'ELB_APPEND_ONLY', 'decisão é imutável');
select is((select status || '/' || source from public.decision_messages where decision_id = (select id from _d)), 'gerando/modelo',
  'rascunho da mensagem preparado (modelo padrão) enquanto a IA redige');
select ok(exists (select 1 from pgmq.q_decision_draft where message ->> 'decision_id' = (select id::text from _d)), 'pedido de redação vai para a fila da IA');
select ok(not exists (select 1 from public.outbox o join public.messages m on m.id = o.message_id
                       where m.conversation_id in (select id from public.conversations where current_ticket_id = (select id from _t))
                         and m.created_at >= now()), 'nada é enviado ao cliente sem revisão humana');

-- IA redige, mas não decide: sem EXECUTE em nenhuma função de decisão
select ai_api.decision_draft_save((select id from _d), 'Olá! A análise do seu protocolo foi concluída e o reparo será feito em garantia.', '{}', 'teste', null);
select is((select status || '/' || source from public.decision_messages where decision_id = (select id from _d)), 'rascunho/ia', 'IA grava só o rascunho');
select ok(not has_function_privilege('ai_worker', 'public.decision_register(uuid, text, text, numeric, uuid, uuid)', 'execute')
      and not has_function_privilege('ai_worker', 'public.technical_review_sign(uuid, text, text, text, uuid[], jsonb, uuid)', 'execute')
      and not has_function_privilege('ai_worker', 'public.warranty_claim_open(uuid, date, date, text)', 'execute')
      and not has_function_privilege('ai_worker', 'public.warranty_policy_approve(uuid, text)', 'execute')
      and not has_function_privilege('ai_worker', 'public.legal_deadline_mark_met(uuid, text)', 'execute'),
  'ai_worker não tem EXECUTE nas funções de garantia, parecer e decisão');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'ai_api' and (p.proname like '%decide%' or p.proname like '%decision_register%' or p.proname like '%coverage%')),
  'nenhuma função ai_api decide garantia');

-- ---------- Prazo legal intocado por mudanças de status ----------
select tests.login('10000000-0000-4000-8000-000000000003');
select public.ticket_change_status((select id from _t), 'em_analise_garantia');
select public.ticket_change_status((select id from _t), 'aguardando_evidencias', 'Foto do módulo');
select tests.logout();
select ok((select dl.starts_at = l.starts_at and dl.due_at = l.due_at and not dl.paused and dl.met_at is null
             from public.ticket_deadlines dl, _legal l where dl.id = l.id),
  'prazo legal não é pausado nem reiniciado por mudança de status (inclusive "aguardando cliente")');

-- Políticas: contratual só aprovada com duração; aprovação exige MFA
select tests.login('10000000-0000-4000-8000-000000000002', 'aal1');
select throws_ok($$ select public.warranty_policy_save((select organization_id from _t), 'GAR-AC', 'Garantia AC', 'contratual', 'ac', null, null, '{}', null, null, null) $$,
  'P0001', 'ELB_MFA_REQUIRED', 'política de garantia exige MFA');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000002');
create temp table _p as select public.warranty_policy_save((select organization_id from _t), 'GAR-AC', 'Garantia AC', 'contratual', 'ac', null, null, '{}', null, null, null) as id;
grant select on _p to authenticated;
select throws_ok($$ select public.warranty_policy_approve((select id from _p)) $$, 'P0001', 'ELB_POLICY_DURATION_REQUIRED',
  'garantia contratual sem duração não é aprovada (D-05)');
select tests.logout();

select * from finish();
rollback;
