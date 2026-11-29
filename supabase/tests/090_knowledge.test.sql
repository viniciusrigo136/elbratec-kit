begin;
select plan(7);

-- Artigo próprio do teste (independe do estado do banco)
select tests.login('10000000-0000-4000-8000-000000000003'); -- responsável técnica
create temporary table _art as
select * from public.knowledge_save('00000000-0000-4000-8000-000000000001', 'Artigo de teste pgTAP',
  'Procedimento de teste: verifique o gateway e o DNS.', null, 'artigo-teste-pgtap');
grant select on _art to authenticated;
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000005'); -- atendente
select is((select count(*)::int from public.knowledge_articles where id = (select article_id from _art)), 0, 'rascunho não aparece para quem não edita');
select throws_ok(
  $$ select public.knowledge_publish((select article_id from _art), 1) $$,
  'P0001', null, 'atendente não publica artigo'
);
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.knowledge_publish((select article_id from _art), 1) $$, 'responsável técnica publica a versão 1');
select is(
  (select version from public.knowledge_save('00000000-0000-4000-8000-000000000001', 'Artigo de teste pgTAP revisado',
     'Texto revisado sem os termos originais.', (select article_id from _art))),
  2, 'edição cria nova versão sem alterar a publicada'
);
select throws_ok(
  $$ update public.knowledge_versions set body_md = 'x' where article_id = (select article_id from _art) $$,
  '42501', null, 'versões não podem ser alteradas pela API'
);
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000005');
select is(
  (select doc_version from public.search_knowledge('00000000-0000-4000-8000-000000000001', 'gateway DNS')
    where parent_id = (select article_id from _art) limit 1),
  1, 'busca devolve a versão PUBLICADA (1), não o rascunho (2)'
);
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000006'); -- cliente
select is((select count(*)::int from public.knowledge_articles where audience = 'tecnico'), 0, 'cliente não vê artigo de público técnico');
select tests.logout();

select * from finish();
rollback;
