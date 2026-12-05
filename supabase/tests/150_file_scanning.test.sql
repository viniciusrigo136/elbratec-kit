begin;
select plan(17);

create temp table _t as select id from public.tickets where protocol_number like 'ELB-%-000001';
grant select on _t to authenticated;

-- ---------- Política de formatos e tamanhos ----------
select tests.login('10000000-0000-4000-8000-000000000001');
select throws_ok($$ select * from public.attachment_register((select id from _t), 'programa.exe', 'application/x-msdownload', 1000) $$,
  'P0001', 'ELB_FILE_TYPE_NOT_ALLOWED', 'executável recusado já no registro');
select throws_ok($$ select * from public.attachment_register((select id from _t), 'foto.jpg', 'image/jpeg', 20 * 1048576) $$,
  'P0001', 'ELB_FILE_TOO_LARGE', 'imagem acima do limite (15 MB) recusada');
select lives_ok($$ select public.upload_policy_update('00000000-0000-4000-8000-000000000001', 'imagem', 25, true) $$,
  'administrador ajusta o limite de imagens');
select lives_ok($$ select * from public.attachment_register((select id from _t), 'foto.jpg', 'image/jpeg', 20 * 1048576) $$,
  'novo limite vale imediatamente');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.upload_policy_update('00000000-0000-4000-8000-000000000001', 'video', 100, true) $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não altera a política de arquivos');
select tests.logout();

-- ---------- Tudo entra em quarentena ----------
select tests.login('10000000-0000-4000-8000-000000000001');
create temp table _a as select * from public.attachment_register((select id from _t), 'etiqueta.png', 'image/png', 2000, 'cliente', 'etiqueta');
create temp table _b as select * from public.attachment_register((select id from _t), 'virus.pdf', 'application/pdf', 3000, 'cliente');
grant select on _a, _b to authenticated;
select tests.logout();
select is((select bucket || '/' || scan_status from public.attachments where id = (select attachment_id from _a)), 'quarantine/quarentena',
  'arquivo registrado vai para a quarentena');
insert into storage.objects (bucket_id, name, owner_id) select bucket, storage_path, '10000000-0000-4000-8000-000000000001' from _a;
update public.attachments set upload_status = 'enviado' where id in ((select attachment_id from _a), (select attachment_id from _b));
select ok(exists (select 1 from pgmq.q_file_scan where message ->> 'attachment_id' = (select attachment_id::text from _a)),
  'upload concluído → fila do antivírus (não a da IA)');
select ok(not exists (select 1 from pgmq.q_media_process where message ->> 'attachment_id' = (select attachment_id::text from _a)),
  'IA não recebe arquivo não verificado');
select is(ai_api.attachment_for_analysis((select attachment_id from _a)), null, 'análise por IA recusa arquivo em quarentena');

select tests.login('10000000-0000-4000-8000-000000000001');
select is((select count(*)::int from storage.objects where bucket_id = 'quarantine'), 0, 'ninguém lê a quarentena pela API, nem administrador');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000006'); -- cliente A, dono do protocolo
select is((select count(*)::int from public.attachments where id = (select attachment_id from _a)), 0, 'cliente não vê arquivo ainda não verificado');
select tests.logout();

-- Cliente envia para a quarentena o arquivo que ele mesmo registrou (mesmo sem enxergar o registro)
select tests.login('10000000-0000-4000-8000-000000000006');
create temp table _pc as select * from public.portal_attachment_register((select id from _t), 'foto.png', 'image/png', 100);
grant select on _pc to authenticated;
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id) select 'quarantine', storage_path, '10000000-0000-4000-8000-000000000006' from _pc $$,
  'cliente envia o próprio arquivo para a quarentena');
select tests.logout();

-- ---------- Ameaça ----------
select jobs_api.scan_result((select attachment_id from _b), 'infectado', 'clamav', '1.4', '{Pdf.Exploit.Teste}', 'application/pdf', null, '{}', 12);
select is((select scan_status || '/' || bucket from public.attachments where id = (select attachment_id from _b)), 'infectado/quarantine',
  'arquivo infectado fica retido na quarentena');
select ok(exists (select 1 from public.notifications where type = 'ameaca' and recipient_id = '10000000-0000-4000-8000-000000000001'),
  'administrador notificado da ameaça');
select ok(exists (select 1 from public.security_events where event_type = 'arquivo_ameaca' and detail ->> 'anexo' = (select attachment_id::text from _b)),
  'ameaça registrada nos eventos de segurança');

-- ---------- Limpo ----------
select jobs_api.scan_result((select attachment_id from _a), 'limpo', 'clamav', '1.4', '{}', 'image/png', repeat('a', 64), '{"formato":"ok"}', 9,
                            (select storage_path from _a));
select is((select bucket || '/' || scan_status || '/' || analysis_status from public.attachments where id = (select attachment_id from _a)),
  'evidence/limpo/na_fila', 'limpo: arquivo liberado e enviado para análise');
select is((select count(*)::int from public.file_scans where attachment_id in ((select attachment_id from _a), (select attachment_id from _b))), 2,
  'resultado de cada verificação registrado');

select * from finish();
rollback;
