begin;
select plan(16);

-- Responsável técnica (document.upload + document.approve) registra um PDF
select tests.login('10000000-0000-4000-8000-000000000003');
create temporary table _reg as
select * from public.document_register('00000000-0000-4000-8000-000000000001', 'manual-teste.pdf', 'application/pdf', 2048,
  repeat('a', 64), null, 'Documento de teste', 'manual_usuario', 'tecnico', 'ac');
grant select on _reg to authenticated;
select ok((select duplicate_of is null and version = 1 from _reg), 'primeira versão registrada');

select is(
  (select duplicate_of from public.document_register('00000000-0000-4000-8000-000000000001', 'outro-nome.pdf', 'application/pdf', 2048,
     repeat('a', 64), null, 'Outro título', 'manual_usuario')),
  (select version_id from _reg),
  'mesmo arquivo (sha256) é reconhecido como duplicado'
);

select throws_ok(
  $$ select * from public.document_register('00000000-0000-4000-8000-000000000001', 'x.docx', 'application/msword', 10, repeat('b', 64), null, 'X X', 'outro') $$,
  'P0001', 'ELB_FILE_TYPE_NOT_ALLOWED', 'só PDF é aceito como documento técnico'
);
select tests.logout();

-- Simula upload concluído e processamento do worker (como o sistema)
update public.document_versions set upload_status = 'enviado' where id = (select version_id from _reg);
select jobs_api.docs_save_result((select version_id from _reg),
  '[{"page":1,"content":"Capa","has_text":true},{"page":2,"content":"","has_text":false}]',
  '[{"index":0,"page_from":1,"page_to":1,"section_path":["Códigos de erro"],"content":"Código de erro E-07: falha de comunicação OCPP. Verifique o DNS e o gateway da rede.","tokens":20}]',
  '[{"field":"potencia","found":"7, 40 kW","expected":"20, 30, 40 kW","page":1,"description":"Potências do nome do arquivo diferem da capa"}]',
  'nao_configurado');

select is((select processing_status from public.document_versions where id = (select version_id from _reg)), 'indexado', 'versão indexada pelo worker');
select is((select pages_without_text from public.document_versions where id = (select version_id from _reg)), 1, 'páginas sem texto contadas (OCR pendente)');

-- Atendente (document.read.tecnico) não vê versão ainda não aprovada
select tests.login('10000000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.document_chunks where version_id = (select version_id from _reg)), 0, 'trecho de versão não aprovada não aparece para quem não é curador');
select is((select count(*)::int from public.search_knowledge('00000000-0000-4000-8000-000000000001', 'E-07') where source_id = (select version_id from _reg)), 0,
  'busca não devolve conteúdo não aprovado');
select throws_ok(
  $$ select public.document_version_review((select version_id from _reg), 'aprovado') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não aprova documento'
);
select tests.logout();

-- Aprovação bloqueada por divergência aberta
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok(
  $$ select public.document_version_review((select version_id from _reg), 'aprovado') $$,
  'P0001', 'ELB_OPEN_DISCREPANCY', 'divergência aberta impede aprovar'
);
select lives_ok(
  $$ select public.document_discrepancy_resolve(
       (select id from public.document_discrepancies where version_id = (select version_id from _reg)),
       'Fabricante confirmou: documento vale para 20/30/40 kW') $$,
  'responsável técnica resolve a divergência com justificativa'
);
select lives_ok($$ select public.document_version_review((select version_id from _reg), 'aprovado') $$, 'aprovação após resolver');
select tests.logout();

-- Depois de aprovado: atendente encontra pelo código exato (trigramas) e por texto
select tests.login('10000000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.search_knowledge('00000000-0000-4000-8000-000000000001', 'E-07') where source_id = (select version_id from _reg)), 1,
  'código exato encontrado após aprovação');
select ok((select page_from = 1 and title = 'Documento de teste' from public.search_knowledge('00000000-0000-4000-8000-000000000001', 'gateway da rede') where source_id = (select version_id from _reg) limit 1),
  'resultado traz documento e página');
select tests.logout();

-- Cliente não lê documento técnico
select tests.login('10000000-0000-4000-8000-000000000006');
select is((select count(*)::int from public.document_chunks where version_id = (select version_id from _reg)), 0, 'cliente não lê trechos de documento técnico');
select tests.logout();

-- Fronteira do worker
select ok(not has_function_privilege('authenticated', 'jobs_api.docs_save_result(uuid, jsonb, jsonb, jsonb, text)', 'execute'),
  'usuário logado não executa funções do worker');
select ok(has_function_privilege('job_worker', 'jobs_api.docs_read(int, int)', 'execute'),
  'worker lê a fila apenas pela função dedicada');

select * from finish();
rollback;
