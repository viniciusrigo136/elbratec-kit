begin;
select plan(21);

-- Conversa de teste sob atendimento humano
create temp table _c as select (jobs_api.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548911112222', 'Teste sugestão',
  'text', 'Bom dia', 'meta', 'wamid.sug.1', now()) ->> 'conversation_id')::uuid as id;
grant select on _c to authenticated;
select private.set_control((select id from _c), 'human', '10000000-0000-4000-8000-000000000005', 'human', 'teste');

-- ---------- Sugestões ----------
select ok(exists (select 1 from public.ai_suggestions where conversation_id = (select id from _c) and status = 'gerando'),
  'ao assumir, a IA prepara uma sugestão interna');
select jobs_api.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548911112222', 'Teste sugestão',
  'text', 'O carregador continua offline', 'meta', 'wamid.sug.2', now());
select is((select count(*)::int from public.ai_suggestions where conversation_id = (select id from _c) and status = 'gerando'), 1,
  'nova mensagem do cliente substitui a sugestão anterior (só uma em aberto)');
select ok(exists (select 1 from pgmq.q_ai_suggest), 'pedido de sugestão vai para a fila do worker');
select ok(not exists (select 1 from public.outbox where conversation_id = (select id from _c) and author_kind = 'ai'),
  'nada é enviado ao cliente pela IA');

create temp table _s as select id from public.ai_suggestions where conversation_id = (select id from _c) and status = 'gerando';
grant select on _s to authenticated;
select ai_api.suggestion_save((select id from _s), 'pronta', '{"resposta_sugerida":"Pode me enviar uma foto do app?"}', '{}', 'teste', null, null);
select is((select status from public.ai_suggestions where id = (select id from _s)), 'pronta', 'worker grava a sugestão pronta');

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente
select throws_ok(format('select public.ai_suggestion_decide(%L, %L, null, %L)', (select id from _s), 'rejeitar', ''),
  'P0001', 'ELB_REASON_REQUIRED', 'rejeitar exige motivo');
select is(public.ai_suggestion_decide((select id from _s), 'usar', 'Pode me enviar  uma foto do app?'), 'usada',
  'usada sem alteração (espaços não contam)');
create temp table _s2 as select public.ai_suggestion_request((select id from _c)) as id;
grant select on _s2 to authenticated;
select tests.logout();
select ai_api.suggestion_save((select id from _s2), 'pronta', '{"resposta_sugerida":"Texto A"}', '{}', 'teste', null, null);
select tests.login('10000000-0000-4000-8000-000000000005');
select is(public.ai_suggestion_decide((select id from _s2), 'usar', 'Texto A, com ajuste do atendente'), 'editada',
  'pedida pelo atendente e usada com edição');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000006'); -- cliente A
select is((select count(*)::int from public.ai_suggestions), 0, 'cliente nunca vê sugestões internas');
select tests.logout();

-- Risco: sem sugestão automática (a conversa fica com humanos e o roteiro é de segurança)
create temp table _r as select (jobs_api.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548933334444', 'Risco',
  'text', 'Está saindo fumaça do carregador', 'meta', 'wamid.sug.3', now()) ->> 'conversation_id')::uuid as id;
select is((select count(*)::int from public.ai_suggestions where conversation_id = (select id from _r)), 0, 'conversa com risco não gera sugestão automática');

-- ---------- Avaliação das respostas ----------
create temp table _m as select private.enqueue_outbound((select id from _c), 'ai', 'Reinicie o carregador e tente carregar de novo agora.') as id;
grant select on _m to authenticated;
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok(format('select public.ai_response_review(%L, %L, %L, null, null)', (select id from _m), 'incorreta', '{}'),
  'P0001', 'ELB_FORBIDDEN', 'atendente não avalia respostas da IA');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003'); -- responsável técnica
select throws_ok(format('select public.ai_response_review(%L, %L, %L, null, null)', (select id from _m), 'incorreta', '{procedimento_inseguro}'),
  'P0001', 'ELB_REASON_REQUIRED', 'incorreta exige resposta ideal ou observação');
create temp table _rv as select public.ai_response_review((select id from _m), 'incorreta', '{procedimento_inseguro,informacao_desatualizada}',
  'Antes de qualquer teste, confirme se é seguro e aguarde 90 s após religar.', 'Faltou a espera pós-reinício', '[]') as id;
grant select on _rv to authenticated;
select tests.logout();
select ok(exists (select 1 from public.notifications where type = 'ia_qualidade' and recipient_id = '10000000-0000-4000-8000-000000000001'),
  'procedimento inseguro avisa quem configura a IA');
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.ai_response_review('00000000-0000-0000-0000-000000000000', 'correta', '{}', null, null) $$,
  'P0001', 'ELB_NOT_FOUND', 'só respostas da IA podem ser avaliadas');

-- ---------- Melhorias com validação humana ----------
create temp table _i as select
  public.ai_improvement_propose('00000000-0000-4000-8000-000000000001', (select id from _rv), 'nova_orientacao',
    'Espera após reinício', 'Sempre aguardar 90 s após religar antes de concluir.') as orient,
  public.ai_improvement_propose('00000000-0000-4000-8000-000000000001', (select id from _rv), 'alteracao_prompt',
    'Reforçar espera', 'Incluir no prompt a espera pós-reinício.') as prompt;
grant select on _i to authenticated;
select ok((select status from public.ai_improvements where id = (select orient from _i)) = 'proposta', 'melhoria nasce como proposta');
create temp table _art as select public.ai_improvement_decide((select orient from _i), true, 'Validado pela equipe técnica', 'cliente') as id;
grant select on _art to authenticated;
select is((select status || '/' || audience from public.knowledge_articles where id = (select id from _art)), 'rascunho/cliente',
  'orientação aprovada vira artigo em RASCUNHO (publicação continua humana)');
select is(public.ai_improvement_decide((select prompt from _i), true, 'Aprovado', 'tecnico'), null,
  'alteração de prompt aprovada não altera o prompt sozinha');
select tests.logout();
select is((select count(*)::int from public.ai_prompt_versions where key = 'atendimento'), 1, 'nenhuma versão de prompt criada automaticamente');
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok(format('select public.ai_improvement_mark_applied(%L, %L)', (select prompt from _i), 'atendimento v2'),
  'P0001', 'ELB_FORBIDDEN', 'aplicar alteração de prompt exige quem configura a IA');
select tests.logout();

-- ---------- Indicadores ----------
select tests.login('10000000-0000-4000-8000-000000000001');
create temp table _q as select public.ai_quality_metrics('00000000-0000-4000-8000-000000000001', now() - interval '1 day', now() + interval '1 hour') as m;
grant select on _q to authenticated;
select ok(((select m from _q) ->> 'respostas_ia')::int >= 1 and ((select m from _q) ->> 'incorretas')::int >= 1
          and ((select m from _q) ->> 'sugestoes_aceitas')::int = 2 and ((select m from _q) ->> 'sugestoes_editadas')::int = 1,
  'indicadores contam respostas, avaliações e sugestões aceitas/editadas');
select tests.logout();

select ok(not has_function_privilege('ai_worker', 'public.ai_response_review(uuid, text, text[], text, text, jsonb)', 'execute')
       and not has_function_privilege('ai_worker', 'public.ai_improvement_decide(uuid, boolean, text, text)', 'execute'),
  'a IA não avalia a si mesma nem aprova melhorias');

select * from finish();
rollback;
