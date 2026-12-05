begin;
select plan(17);

create temp table _e as select id, organization_id from public.equipment where serial_number = 'DEMO-AC-0001234';
create temp table _tech as select id from public.technicians where profile_id = '10000000-0000-4000-8000-000000000004';
grant select on _e, _tech to authenticated;

-- Técnico sem NR10 vigente não comissiona equipamento elétrico
update public.technicians set qualifications = '{"NR10":"2020-01-01"}' where id = (select id from _tech);
select tests.login('10000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.commissioning_start((select id from _e), (select id from _tech)) $$, 'P0001', 'ELB_TECHNICIAN_NOT_QUALIFIED',
  'NR10 vencida bloqueia o comissionamento');
select tests.logout();
update public.technicians set qualifications = jsonb_build_object('NR10', to_char(now() + interval '1 year', 'YYYY-MM-DD')) where id = (select id from _tech);

select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.commissioning_start((select id from _e), (select id from _tech)) $$, 'P0001', 'ELB_FORBIDDEN',
  'atendente não comissiona');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000004');
create temp table _c as select public.commissioning_start((select id from _e), (select id from _tech), '{"endereco":"Rua Demo, 100"}') as id;
grant select on _c to authenticated;
select throws_ok($$ select public.commissioning_start((select id from _e), (select id from _tech)) $$, 'P0001', 'ELB_ALREADY_PROCESSING',
  'um comissionamento aberto por equipamento');
select tests.logout();
create temp table _t as select ticket_id as id from public.commissionings where id = (select id from _c);
grant select on _t to authenticated;
select is((select classification || '/' || coalesce(assigned_to::text, '') from public.tickets where id = (select id from _t)),
  'COM/10000000-0000-4000-8000-000000000004', 'protocolo COM aberto e atribuído ao técnico');
select is((select count(*)::int from public.commissioning_items where commissioning_id = (select id from _c) and result = 'pendente'), 18,
  'itens mínimos nascem pendentes (nada aprovado por omissão)');

-- ---------- Itens ----------
select tests.login('10000000-0000-4000-8000-000000000004');
create temp table _a as select * from public.attachment_register((select id from _t), 'etiqueta.jpg', 'image/jpeg', 2000, 'interno', 'etiqueta');
grant select on _a to authenticated;
select tests.logout();
select tests.upload_clean((select attachment_id from _a));

select tests.login('10000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.commissioning_record_item((select id from _c), 'etiqueta', 'aprovado') $$, 'P0001', 'ELB_EVIDENCE_REQUIRED',
  'item com evidência obrigatória não é aprovado sem foto');
select throws_ok(format('select public.commissioning_record_item(%L, %L, %L, null, null, %L)', (select id from _c), 'tensao', 'aprovado',
                        array[(select attachment_id from _a)]),
  'P0001', 'ELB_VALUE_REQUIRED', 'medição aprovada exige o valor medido');
select lives_ok(format('select public.commissioning_record_item(%L, %L, %L, null, %L, %L)', (select id from _c), 'etiqueta', 'aprovado',
                       'DEMO-AC-0001234', array[(select attachment_id from _a)]),
  'etiqueta aprovada com foto verificada');
select throws_ok($$ select public.commissioning_record_item((select id from _c), 'torque', 'nao_aplicavel') $$, 'P0001', 'ELB_REASON_REQUIRED',
  '"não aplicável" exige justificativa');
select public.commissioning_record_item((select id from _c), 'torque', 'nao_aplicavel', null, null, '{}', 'Bornes com mola, sem torque especificado');
create temp table _rep as select public.commissioning_complete((select id from _c), '2.3.1', 'CP-DEMO-1', current_date) as id;
grant select on _rep to authenticated;
select tests.logout();

select is((select status || '/' || result from public.commissionings where id = (select id from _c)), 'concluido/com_pendencias',
  'itens pendentes → concluído COM PENDÊNCIAS');
select is((select firmware_version || '/' || ocpp_charge_point_id from public.equipment where id = (select id from _e)), '2.3.1/CP-DEMO-1',
  'comissionamento atualiza firmware e OCPP ID do equipamento');
select ok(exists (select 1 from pgmq.q_reports where message ->> 'report_id' = (select id::text from _rep))
          and (select kind || '/' || preliminary::text from public.reports where id = (select id from _rep)) = 'comissionamento/false',
  'relatório de comissionamento pedido ao gerador de PDF');

-- ---------- Aceite rastreável ----------
select tests.login('10000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.commissioning_accept((select id from _c), true, 'Maria Cliente', '***.456.789-**') $$, 'P0001', 'ELB_REPORT_NOT_READY',
  'aceite só depois do PDF gerado (com hash)');
select tests.logout();
select jobs_api.report_done((select id from _rep), 'org/x/com.pdf', true, null, repeat('a', 64));
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.9, 10.0.0.1","user-agent":"Tablet do técnico"}', true);
select tests.login('10000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.commissioning_accept((select id from _c), true, 'Maria Cliente', '123.456.789-09') $$, 'P0001', 'ELB_DOCUMENT_PARTIAL',
  'documento completo é recusado (só parcial, LGPD)');
select lives_ok($$ select public.commissioning_accept((select id from _c), true, 'Maria Cliente', '***.789-09') $$, 'aceite registrado');
select tests.logout();
select is((select status || '|' || accepted_ip || '|' || accepted_user_agent || '|' || accepted_report_sha256 from public.commissionings where id = (select id from _c)),
  'aceito|203.0.113.9|Tablet do técnico|' || repeat('a', 64), 'aceite guarda IP, dispositivo e o hash do relatório aceito');
select ok(not exists (select 1 from public.reports r join public.commissionings c on c.report_id = r.id
                       where c.id = (select id from _c) and r.sha256 is distinct from c.accepted_report_sha256),
  'hash do aceite confere com o do relatório');

select * from finish();
rollback;
