begin;
select plan(22);

-- ---------- CA-02: webhook repetido ----------
select public.webhook_ingest('meta', 'wamid.TESTE1', 'message', true, '{"x":1}');
select is((public.webhook_ingest('meta', 'wamid.TESTE1', 'message', true, '{"x":1}') ->> 'duplicate')::boolean, true, 'webhook repetido é reconhecido');
select is((select count(*)::int from public.webhook_events where external_id = 'wamid.TESTE1'), 1, 'webhook repetido grava um único evento');

create temporary table _r1 as select private.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5547999992210', 'Marina',
  'text', 'Bom dia, o carregador está offline', 'meta', 'wamid.M1') as r;
select is((private.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5547999992210', 'Marina',
  'text', 'Bom dia, o carregador está offline', 'meta', 'wamid.M1') ->> 'duplicate')::boolean, true, 'mesma mensagem do provedor não é duplicada');
select is((select count(*)::int from public.messages where provider_message_id = 'wamid.M1'), 1, 'uma única mensagem persistida');
select ok(((select r from _r1) ->> 'ai_enqueued')::boolean, 'mensagem sem risco vai para a IA');
select ok((select customer_id is not null from public.conversations where id = ((select r from _r1) ->> 'conversation_id')::uuid),
  'telefone cadastrado vincula a conversa ao cliente');

-- ---------- Risco (RN-20/21) ----------
create temporary table _r2 as select private.inbound_message('00000000-0000-4000-8000-000000000001', 'whatsapp', '+5541988887766', 'Rogério',
  'text', 'O carregador está soltando FUMAÇA e com cheiro de queimado', 'meta', 'wamid.R1') as r;
select ok(not ((select r from _r2) ->> 'ai_enqueued')::boolean, 'mensagem com risco NÃO vai para a IA');
select is((select control_mode from public.conversations where id = ((select r from _r2) ->> 'conversation_id')::uuid), 'human',
  'risco passa a conversa para atendimento humano');
select ok((select t.priority = 'critica' and t.priority_locked from public.conversations c join public.tickets t on t.id = c.current_ticket_id
           where c.id = ((select r from _r2) ->> 'conversation_id')::uuid), 'risco abre protocolo crítico e travado');
select is((select count(*)::int from public.outbox o where o.conversation_id = ((select r from _r2) ->> 'conversation_id')::uuid and o.author_kind = 'system'), 1,
  'mensagem de segurança aprovada enfileirada sem IA');
select ok(exists (select 1 from public.notifications where type = 'risco'), 'responsáveis notificados');

-- ---------- CA-12: humano assume com resposta da IA pendente ----------
create temporary table _c as select ((select r from _r1) ->> 'conversation_id')::uuid as id,
  (select control_version from public.conversations where id = ((select r from _r1) ->> 'conversation_id')::uuid) as v;
select ok((ai_api.queue_reply((select id from _c), (select v from _c), 'Resposta automática') ->> 'enfileirada')::boolean, 'IA enfileira resposta com a versão atual');
grant select on _c, _r1, _r2 to authenticated;
select tests.login('10000000-0000-4000-8000-000000000005');
select lives_ok($$ select public.conversation_take_over((select id from _c)) $$, 'atendente assume a conversa');
select tests.logout();
select is((select status from public.outbox where conversation_id = (select id from _c) and author_kind = 'ai'), 'cancelada',
  'resposta automática pendente é cancelada ao assumir');
select is((ai_api.queue_reply((select id from _c), (select v from _c), 'Resposta atrasada') ->> 'enfileirada')::boolean, false,
  'IA com versão antiga não consegue enfileirar depois');
select is((select count(*)::int from jobs_api.outbox_claim(50) where conversation_id = (select id from _c)), 0,
  'nada automático é reservado para envio nessa conversa');

-- Humano só escreve depois de assumir; conversa com risco não volta para a IA
select tests.login('10000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.conversation_send_human((select id from _c), 'oi') $$, 'P0001', 'ELB_TAKE_OVER_FIRST',
  'outro atendente precisa assumir antes de escrever');
select throws_ok(format('select public.conversation_return_to_ai(%L, %L)', ((select r from _r2) ->> 'conversation_id'), 'teste'), 'P0001', 'ELB_RISK_NEEDS_HUMAN',
  'conversa com risco não volta para a IA');
select tests.logout();

-- ---------- Limites da IA ----------
select ok(not has_function_privilege('ai_worker', 'public.ticket_change_status(uuid, text, text)', 'execute')
       and not has_function_privilege('ai_worker', 'public.document_version_review(uuid, text, text)', 'execute')
       and not has_function_privilege('ai_worker', 'public.knowledge_publish(uuid, int)', 'execute'),
  'ai_worker não executa ações de equipe (status livre, aprovação, publicação)');
select is((ai_api.set_ticket_status(((select r from _r2) ->> 'conversation_id')::uuid, 'encerrado') ->> 'ok')::boolean, false,
  'IA não encerra protocolo');
select is((ai_api.identify_customer(((select r from _r1) ->> 'conversation_id')::uuid, 'SERIE-ERRADA') ->> 'verificado')::boolean, false,
  'fator de identidade errado não eleva o nível');

-- ---------- Prompt só ativa com avaliação ----------
select tests.login('10000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.ai_prompt_activate('00000000-0000-4000-8000-000000000001', 'atendimento',
                     public.ai_prompt_save('00000000-0000-4000-8000-000000000001', 'atendimento', 'novo texto')) $$,
  'P0001', 'ELB_EVAL_REQUIRED', 'nova versão de prompt exige avaliação aprovada');
select tests.logout();

select * from finish();
rollback;
