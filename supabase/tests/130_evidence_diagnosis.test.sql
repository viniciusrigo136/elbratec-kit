begin;
select plan(24);

select tests.login('10000000-0000-4000-8000-000000000001');
create temp table _t as
  select (select ticket_id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Teste evidências')) as id;
grant select on _t to authenticated;
create temp table _a as select * from public.attachment_register((select id from _t), 'etiqueta.jpg', 'image/jpeg', 1000, 'interno', 'etiqueta');
grant select on _a to authenticated;
select tests.logout();
-- upload concluído (o arquivo real não importa aqui)
update public.attachments set upload_status = 'enviado' where id = (select attachment_id from _a);

select is((select analysis_status from public.attachments where id = (select attachment_id from _a)), 'na_fila', 'arquivo enviado entra na fila de análise');
select ok(exists (select 1 from pgmq.q_media_process where message ->> 'attachment_id' = (select attachment_id::text from _a)), 'job de mídia enfileirado');

-- ---------- CA-04: etiqueta ilegível ----------
select ai_api.save_evidence_review((select attachment_id from _a),
  '{"legibilidade":"ilegivel","tipo_evidencia":"etiqueta","campos_extraidos":{"serie":"ABC123"},"confianca":"baixa",
    "pedido_complemento":"Foto de perto, sem reflexo, com a série inteira visível"}', 'teste');
select is((select extracted_fields from public.evidence_reviews where attachment_id = (select attachment_id from _a)), '{}'::jsonb,
  'CA-04: análise ilegível não guarda campo inferido (série descartada)');
select is((select reason from public.evidence_requests where ticket_id = (select id from _t) and evidence_type = 'etiqueta' and status = 'aberta'),
  'Foto de perto, sem reflexo, com a série inteira visível', 'CA-04: pedido de foto específica registrado como pendência');
select throws_ok($$ insert into public.evidence_reviews (organization_id, attachment_id, reviewer_kind, legibility, extracted_fields, confidence)
                     values ('00000000-0000-4000-8000-000000000001', (select attachment_id from _a), 'ai', 'ilegivel', '{"modelo":"X"}', 'baixa') $$,
  '23514', null, 'o banco recusa campos extraídos em evidência ilegível');
select throws_ok($$ update public.evidence_reviews set legibility = 'legivel' where attachment_id = (select attachment_id from _a) $$,
  'P0001', 'ELB_APPEND_ONLY', 'análise é imutável');

-- Nova foto legível atende a pendência
select tests.login('10000000-0000-4000-8000-000000000001');
create temp table _a2 as select * from public.attachment_register((select id from _t), 'etiqueta2.jpg', 'image/jpeg', 1000, 'interno', 'etiqueta');
grant select on _a2 to authenticated;
select tests.logout();
update public.attachments set upload_status = 'enviado' where id = (select attachment_id from _a2);
select ai_api.save_evidence_review((select attachment_id from _a2),
  '{"legibilidade":"legivel","tipo_evidencia":"etiqueta","campos_extraidos":{"serie":"SN-OUTRA"},"confianca":"alta","compativel_com_cadastro":false,
    "divergencias":["série diferente do cadastro"]}', 'teste');
select is((select status from public.evidence_requests where ticket_id = (select id from _t) and evidence_type = 'etiqueta'), 'atendida',
  'etiqueta legível atende a pendência');
select ok(exists (select 1 from public.ticket_events where ticket_id = (select id from _t) and to_value = 'divergencia_cadastro'),
  'RN-43: divergência com o cadastro registrada no histórico');

-- Credencial visível → restrito; risco visível → crítico
select tests.login('10000000-0000-4000-8000-000000000001');
create temp table _a3 as select * from public.attachment_register((select id from _t), 'app.png', 'image/png', 1000, 'cliente', 'tela_app');
grant select on _a3 to authenticated;
select tests.logout();
update public.attachments set upload_status = 'enviado' where id = (select attachment_id from _a3);
select ai_api.save_evidence_review((select attachment_id from _a3),
  '{"legibilidade":"legivel","tipo_evidencia":"tela_app","contem_credencial":true,"riscos_visiveis":["marcas de queimado no conector"],"confianca":"media"}', 'teste');
select is((select visibility || '/' || contains_sensitive from public.attachments where id = (select attachment_id from _a3)), 'restrito/true',
  'RN-37: print com senha vira restrito e sensível');
select is((select priority || '/' || priority_locked from public.tickets where id = (select id from _t)), 'critica/true',
  'risco visível em evidência → prioridade crítica travada');

-- Confirmação humana é nova análise; atendente não confirma
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok(format('select public.evidence_review_confirm(%L, %L, %L, %L, false)', (select attachment_id from _a2), 'legivel', 'etiqueta', '{}'),
  'P0001', 'ELB_FORBIDDEN', 'atendente não confirma análise de evidência');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003');
select lives_ok(format('select public.evidence_review_confirm(%L, %L, %L, %L, false, %L)', (select attachment_id from _a2), 'legivel', 'etiqueta',
  '{"serie":"SN-OUTRA"}', 'Conferido'), 'responsável técnico confirma a análise');
select is((select count(*)::int from public.evidence_reviews where attachment_id = (select attachment_id from _a2)), 2, 'IA e pessoa ficam no histórico');
select tests.logout();

-- ---------- Diagnóstico ----------
create temp table _cv as select (jobs_api.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548900002222', 'Teste diag',
  'text', 'oi', 'meta', 'wamid.diag.teste', now()) ->> 'conversation_id')::uuid as id;
update public.conversations set current_ticket_id = (select id from _t) where id = (select id from _cv);
select is((ai_api.save_diagnosis_draft((select id from _cv), 'rede_ocpp', 'Provável falha de DHCP no carregador',
  '[{"hipotese":"DHCP do firmware","favor":["Auto Failed"],"contra":[],"confianca":"media"}]', 'Seguir P4', 'teste') ->> 'preliminar')::boolean, true,
  'RN-50: diagnóstico da IA é sempre preliminar');
select is(ai_api.save_diagnosis_draft((select id from _cv), 'defeito_confirmado', 'x defeito', '[]', null, 'teste') ->> 'ok', 'false',
  'IA não registra defeito confirmado');
select throws_ok($$ insert into public.diagnoses (organization_id, ticket_id, revision, category, summary, author_kind, preliminary)
                     values ('00000000-0000-4000-8000-000000000001', (select id from _t), 99, 'configuracao', 'resumo final', 'ai', false) $$,
  '23514', null, 'o banco recusa diagnóstico da IA não preliminar');
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok(format('select public.diagnosis_save(%L, %L, %L, %L, %L)', (select id from _t), 'configuracao', 'resumo', '[]', 'x'),
  'P0001', 'ELB_FORBIDDEN', 'atendente não registra diagnóstico');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003');
select lives_ok(format('select public.diagnosis_save(%L, %L, %L, %L, %L, false)', (select id from _t), 'rede_ocpp', 'Confirmado DHCP',
  '[{"hipotese":"DHCP","favor":["notebook ok"],"contra":[],"confianca":"alta"}]', 'Orientar IP manual'), 'responsável técnico registra diagnóstico');
select is((select max(revision) from public.diagnoses where ticket_id = (select id from _t)), 2, 'revisões numeradas (nunca sobrescreve)');
select tests.logout();

-- ---------- Relatório de triagem ----------
select tests.login('10000000-0000-4000-8000-000000000005');
create temp table _r as select public.report_request((select id from _t)) as id;
grant select on _r to authenticated;
select is((select (data ->> 'preliminar')::boolean and data -> 'protocolo' ->> 'numero' is not null from public.reports where id = (select id from _r)), true,
  'relatório nasce de dados estruturados e marcado PRELIMINAR');
select throws_ok(format('select public.report_request(%L)', (select id from _t)), 'P0001', 'ELB_ALREADY_PROCESSING', 'um relatório por vez');
select tests.logout();
select jobs_api.report_done((select id from _r), 'org/x/triagem-v1.pdf', true);
select tests.login('10000000-0000-4000-8000-000000000007');
select is((select count(*)::int from public.reports), 0, 'cliente não vê relatório interno');
select tests.logout();

-- ---------- Limites da IA ----------
select ok(not has_function_privilege('ai_worker', 'public.diagnosis_save(uuid, text, text, jsonb, text, boolean)', 'execute')
       and not has_function_privilege('ai_worker', 'public.evidence_review_confirm(uuid, text, text, jsonb, boolean, text)', 'execute')
       and not has_function_privilege('ai_worker', 'public.checklist_approve(uuid)', 'execute'),
  'ai_worker não confirma análise, não registra diagnóstico humano, não aprova checklist');

-- ---------- Mídia do WhatsApp antes do protocolo ----------
create temp table _cv2 as select (jobs_api.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548900003333', 'Sem protocolo',
  'image', '', 'meta', 'wamid.media.teste', now()) ->> 'conversation_id')::uuid as id;
create temp table _m as select * from jobs_api.inbound_media_register(
  (select id from public.messages where provider_message_id = 'wamid.media.teste'), 'foto.jpg', 'image/jpeg', 2000, null);
update public.conversations set current_ticket_id = (select id from _t) where id = (select id from _cv2);
select is((select ticket_id from public.attachments where id = (select attachment_id from _m)), (select id from _t),
  'mídia recebida antes do protocolo passa a pertencer a ele quando é vinculado');

select * from finish();
rollback;
