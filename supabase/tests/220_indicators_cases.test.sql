begin;
select plan(20);

-- Período fixo de conferência e fixtures controladas
create temp table _per as select now() - interval '2 hours' as de, now() + interval '1 hour' as ate;
grant select on _per to authenticated;

create temp table _cli as select id from public.customers where legal_name = 'Condomínio Parque das Águas';
grant select on _cli to authenticated;
select tests.login('10000000-0000-4000-8000-000000000005');
create temp table _ia as select ticket_id as id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP',
  'Carregador não autoriza cartão', '', 'normal', null, null, '50000000-0000-4000-8000-000000000002', 'whatsapp', now() - interval '90 minutes');
create temp table _hu as select ticket_id as id from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP',
  'Carregador desliga sozinho', '', 'normal', (select id from _cli), null, '50000000-0000-4000-8000-000000000001', 'whatsapp', now() - interval '80 minutes');
grant select on _ia, _hu to authenticated;
select tests.logout();

-- Conversa: IA responde, pede confirmação, cliente confirma → resolvido sem pessoa
do $$
declare c uuid := gen_random_uuid(); t uuid := (select id from _ia); h uuid := (select id from _hu); m1 uuid; m2 uuid; m3 uuid; m4 uuid;
begin
  insert into public.conversations (id, organization_id, channel, external_ref, current_ticket_id)
  values (c, '00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548900000001', t);
  insert into public.messages (id, organization_id, conversation_id, direction, author_kind, body, status, created_at) values
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', c, 'in', 'customer', 'Não autoriza', 'received', now() - interval '90 minutes'),
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', c, 'out', 'ai', 'Tente aproximar o cartão no leitor.', 'sent', now() - interval '88 minutes'),
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', c, 'in', 'customer', 'Funcionou, obrigado!', 'received', now() - interval '60 minutes');
  insert into public.ticket_messages (ticket_id, message_id) select t, id from public.messages where conversation_id = c;
  insert into public.ticket_events (organization_id, ticket_id, type, actor_kind, from_value, to_value, occurred_at) values
    ('00000000-0000-4000-8000-000000000001', t, 'status', 'ai', 'em_atendimento_ia', 'aguardando_confirmacao', now() - interval '70 minutes'),
    ('00000000-0000-4000-8000-000000000001', t, 'status', 'ai', 'aguardando_confirmacao', 'resolvido', now() - interval '55 minutes');
  update public.tickets set status = 'resolvido', resolved_at = now() - interval '55 minutes' where id = t;

  -- Segundo protocolo: transferido para pessoa, que responde e resolve
  insert into public.ticket_events (organization_id, ticket_id, type, actor_kind, from_value, to_value, occurred_at) values
    ('00000000-0000-4000-8000-000000000001', h, 'status', 'ai', 'novo', 'atendimento_humano', now() - interval '79 minutes');
  insert into public.conversations (id, organization_id, channel, external_ref, current_ticket_id)
  values (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', 'whatsapp', '+5548900000002', h) returning id into c;
  insert into public.messages (organization_id, conversation_id, direction, author_kind, body, status, created_at) values
    ('00000000-0000-4000-8000-000000000001', c, 'in', 'customer', 'Desliga sozinho', 'received', now() - interval '80 minutes'),
    ('00000000-0000-4000-8000-000000000001', c, 'out', 'human', 'Vamos verificar.', 'sent', now() - interval '50 minutes');
  insert into public.ticket_messages (ticket_id, message_id) select h, id from public.messages where conversation_id = c;
  update public.tickets set status = 'resolvido', resolved_at = now() - interval '10 minutes' where id = h;
end $$;

-- ---------- CSAT ----------
select tests.login('10000000-0000-4000-8000-000000000006'); -- cliente A (dono do segundo protocolo)
select throws_ok($$ select public.portal_feedback_submit((select id from _hu), 7) $$, '23514', null, 'nota fora de 1 a 5 é recusada');
select lives_ok($$ select public.portal_feedback_submit((select id from _hu), 4, 'Atendimento rápido') $$, 'cliente avalia o protocolo resolvido');
select throws_ok($$ select public.portal_feedback_submit((select id from _hu), 5) $$, 'P0001', 'ELB_ALREADY_RATED', 'uma avaliação por protocolo');
select throws_ok($$ select public.portal_feedback_submit((select id from _ia), 5) $$, 'P0001', 'ELB_NOT_FOUND', 'cliente não avalia protocolo de outro');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000005');
select lives_ok($$ select public.feedback_register((select id from _ia), 5, 'telefone', 'Ligou para agradecer') $$, 'equipe registra avaliação por telefone');
select tests.logout();

-- ---------- Indicadores × consultas de conferência ----------
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.indicators('00000000-0000-4000-8000-000000000001', now() - interval '1 day', now()) $$, 'P0001', 'ELB_FORBIDDEN',
  'atendente não vê os indicadores gerenciais');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000002'); -- gestor
create temp table _ind as select public.indicators('00000000-0000-4000-8000-000000000001', (select de from _per), (select ate from _per)) as j;
select tests.logout();

create temp table _conf as
  select
    (select count(*) from public.tickets where organization_id = '00000000-0000-4000-8000-000000000001'
       and created_at >= (select de from _per) and created_at < (select ate from _per)) as abertos,
    (select count(*) from public.tickets where organization_id = '00000000-0000-4000-8000-000000000001' and status in ('resolvido', 'encerrado')
       and coalesce(resolved_at, closed_at) >= (select de from _per) and coalesce(resolved_at, closed_at) < (select ate from _per)) as encerrados,
    (select count(distinct ev.ticket_id) from public.ticket_events ev join public.tickets t on t.id = ev.ticket_id
      where t.organization_id = '00000000-0000-4000-8000-000000000001' and ev.type = 'status' and ev.to_value = 'atendimento_humano'
        and t.created_at >= (select de from _per) and t.created_at < (select ate from _per)) as transferidos,
    (select round(avg(f.score)::numeric, 2) from public.customer_feedback f join public.tickets t on t.id = f.ticket_id
      where t.status in ('resolvido', 'encerrado') and coalesce(t.resolved_at, t.closed_at) >= (select de from _per)
        and coalesce(t.resolved_at, t.closed_at) < (select ate from _per)) as csat,
    -- primeira resposta dos dois protocolos do período (2 min e 30 min) → mediana 16
    (select percentile_cont(0.5) within group (order by x) from (values (2.0), (30.0)) v (x)) as p50_resp;

select is(((select j from _ind) ->> 'abertos')::int, (select abertos::int from _conf), 'abertos = conferência');
select is(((select j from _ind) -> 'resolvidos_ia' ->> 'base')::int, (select encerrados::int from _conf), 'base de encerrados = conferência');
select is(((select j from _ind) -> 'resolvidos_ia' ->> 'valor')::int, 1,
  'resolvido pela IA conta só o protocolo sem pessoa e com confirmação explícita do cliente');
select is(((select j from _ind) -> 'transferencia' ->> 'valor')::int, (select transferidos::int from _conf), 'transferências = conferência');
select is(((select j from _ind) -> 'csat' ->> 'media')::numeric, (select csat from _conf), 'CSAT médio = conferência');
select is(((select j from _ind) -> 'csat' ->> 'respostas')::int, 2, 'respostas de CSAT no período');
select is(((select j from _ind) -> 'primeira_resposta_min' ->> 'p50')::numeric, (select p50_resp::numeric from _conf),
  'mediana da primeira resposta = conferência');
select is(((select j from _ind) -> 'recorrencia' -> 'modelo'),
  (select jsonb_agg(jsonb_build_object('chave', modelo, 'n', n) order by n desc, modelo) from (
     select pm.commercial_name as modelo, count(*) as n from public.tickets t
       join public.equipment e on e.id = t.equipment_id join public.product_models pm on pm.id = e.model_id
      where t.organization_id = '00000000-0000-4000-8000-000000000001' and t.classification in ('SUP', 'GAR', 'RMA')
        and t.created_at >= (select de from _per) and t.created_at < (select ate from _per)
      group by pm.commercial_name) s),
  'recorrência por modelo = conferência');

-- ---------- CA-18: caso resolvido → artigo em rascunho → publicação versionada ----------
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.case_to_article((select id from _hu)) $$, 'P0001', 'ELB_FORBIDDEN', 'atendente não cria artigo');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000003'); -- responsável técnica
create temp table _art as select public.case_to_article((select id from _hu)) as id;
grant select on _art to authenticated;
select throws_ok($$ select public.case_to_article((select id from _hu)) $$, 'P0001', 'ELB_CASE_ALREADY_EXISTS', 'um artigo por caso');
select is((select status || '/' || kind || '/' || current_version from public.knowledge_articles where id = (select id from _art)),
  'rascunho/caso_resolvido/1', 'caso vira artigo em RASCUNHO, versão 1');
select ok((select body_md not like '%Cliente A%' and body_md not like '%+5548%' from public.knowledge_versions where article_id = (select id from _art)),
  'rascunho sem dados pessoais do cliente');
select lives_ok($$ select public.knowledge_publish((select id from _art), 1) $$, 'responsável publica a versão revisada');
select tests.logout();
select is((select status || '/' || published_version from public.knowledge_articles where id = (select id from _art)), 'publicado/1',
  'publicação versionada (CA-18)');

select * from finish();
rollback;
