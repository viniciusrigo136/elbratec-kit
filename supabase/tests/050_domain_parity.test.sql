-- Paridade com packages/shared/src/domain.ts (TICKET_STATUSES, PRIORITIES, CLASSIFICATIONS)
begin;
select plan(3);
select is(
  (select array_agg(code order by sort_order) from public.ticket_statuses),
  array['novo','em_atendimento_ia','atendimento_humano','aguardando_identificacao','aguardando_evidencias',
        'aguardando_teste_cliente','aguardando_teste_tecnico','evidencias_em_analise','aguardando_parecer_tecnico',
        'em_analise_garantia','aguardando_visita','aguardando_peca','aguardando_retorno','em_reparo','em_substituicao',
        'em_teste_final','aguardando_confirmacao','resolvido','encerrado','reaberto'],
  'status iguais aos do pacote shared'
);
select is(
  (select array_agg(s.code order by s.code) from public.ticket_statuses s where s.waits_customer),
  array['aguardando_confirmacao','aguardando_evidencias','aguardando_identificacao','aguardando_teste_cliente'],
  'status que aguardam o cliente iguais a STATUSES_WAITING_CUSTOMER'
);
select ok(
  not exists (select 1 from public.ticket_status_transitions where from_status in ('resolvido','encerrado') and to_status not in ('encerrado','reaberto')),
  'status finais só levam a encerrado ou reaberto'
);
select * from finish();
rollback;
