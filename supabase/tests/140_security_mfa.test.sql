begin;
select plan(20);

-- ---------- MFA obrigatório imposto no backend ----------
select tests.login('10000000-0000-4000-8000-000000000001', 'aal1'); -- admin só com senha
select is(public.my_permissions('00000000-0000-4000-8000-000000000001'), '{}'::text[], 'admin sem MFA: nenhuma permissão');
select is((select count(*)::int from public.customers), 0, 'admin sem MFA: RLS não devolve dados');
select throws_ok($$ select public.security_settings_update('00000000-0000-4000-8000-000000000001', '{}', 5, 15) $$,
  'P0001', 'ELB_MFA_REQUIRED', 'admin sem MFA: RPC recusa com pedido de verificação');
select is((public.my_security_status('00000000-0000-4000-8000-000000000001') ->> 'mfa_obrigatorio')::boolean, true, 'status informa MFA obrigatório');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000001', 'aal2');
select ok(cardinality(public.my_permissions('00000000-0000-4000-8000-000000000001')) > 10, 'admin com MFA verificado: permissões normais');
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000005', 'aal1'); -- atendente (MFA configurável, não obrigatório por padrão)
select ok((select count(*) from public.tickets) > 0, 'atendente sem MFA trabalha normalmente');
select tests.logout();

-- Operação sensível exige MFA para qualquer papel
insert into public.role_permissions (role_id, permission_code) select id, 'customer.pii.read' from public.roles where code = 'atendente';
select tests.login('10000000-0000-4000-8000-000000000005', 'aal1');
select throws_ok($$ select private.require_permission('00000000-0000-4000-8000-000000000001', 'customer.pii.read') $$,
  'P0001', 'ELB_MFA_REQUIRED', 'permissão sensível exige aal2 mesmo para papel sem MFA obrigatório');
select tests.logout();

-- Política: admin torna MFA obrigatório para atendentes; os 3 papéis obrigatórios não saem
select tests.login('10000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.security_settings_update('00000000-0000-4000-8000-000000000001', '{atendente}', 5, 15) $$,
  'admin altera a política de MFA');
select is((select mfa_required_roles from public.security_settings where organization_id = '00000000-0000-4000-8000-000000000001'),
  '{admin,atendente,gestor,responsavel_tecnico}'::text[], 'papéis obrigatórios continuam na lista');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000005', 'aal1');
select is((select count(*)::int from public.tickets), 0, 'atendente passa a precisar de MFA');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select public.security_settings_update('00000000-0000-4000-8000-000000000001', '{}', 5, 15) $$,
  'P0001', 'ELB_MFA_REQUIRED', 'alterar a política exige MFA');
select tests.logout();

-- ---------- Ganchos do Auth: registro e bloqueio ----------
select public.hook_password_verification_attempt('{"user_id":"10000000-0000-4000-8000-000000000004","valid":false}')
  from generate_series(1, 5);
select is(public.hook_password_verification_attempt('{"user_id":"10000000-0000-4000-8000-000000000004","valid":true}') ->> 'decision',
  'reject', '5 senhas erradas seguidas → bloqueio temporário, mesmo com a senha certa');
select is((select count(*)::int from public.security_events where profile_id = '10000000-0000-4000-8000-000000000004'
             and event_type = 'login_falha'), 5, 'cada falha registrada');
select is(public.hook_mfa_verification_attempt('{"user_id":"10000000-0000-4000-8000-000000000002","factor_type":"totp","valid":true}') ->> 'decision',
  'continue', 'código TOTP correto segue');
select ok(exists (select 1 from public.security_events where profile_id = '10000000-0000-4000-8000-000000000002' and event_type = 'mfa_verificado'),
  'verificação de MFA registrada');

-- Log de auditoria do Auth copiado sem duplicar
create temp table _aud as select gen_random_uuid() as id;
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
values ('00000000-0000-0000-0000-000000000000', (select id from _aud),
        '{"action":"login","actor_id":"10000000-0000-4000-8000-000000000005","traits":{"provider":"email"}}', now() + interval '1 second', '10.0.0.1');
select jobs_api.security_audit_sync();
select jobs_api.security_audit_sync();
select is((select count(*)::int from public.security_events where source = 'auth_audit' and external_id = (select id::text from _aud)
             and event_type = 'login' and ip = '10.0.0.1'), 1, 'login do log de auditoria copiado uma vez, com IP');

-- ---------- Recuperação de acesso ----------
select tests.login('10000000-0000-4000-8000-000000000002', 'aal1'); -- gestor perdeu o celular: entra só com senha
create temp table _req as select public.mfa_recovery_request_self('Perdi o celular com o autenticador') as id;
grant select on _req to authenticated;
select tests.logout();

select tests.login('10000000-0000-4000-8000-000000000001'); -- admin (aal2) abre pedido em nome da técnica...
create temp table _req2 as select public.mfa_recovery_request('00000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000003', 'Troca de aparelho, atendimento presencial') as id;
grant select on _req2 to authenticated;
select throws_ok(format('select public.mfa_recovery_decide(%L, true, %L, %L)', (select id from _req2), 'Documento conferido', 'ok'),
  'P0001', 'ELB_SECOND_PERSON_REQUIRED', '...mas não pode aprovar o próprio pedido (dupla checagem)');
select throws_ok(format('select public.mfa_recovery_decide(%L, true, %L, %L)', (select id from _req), '', 'ok'),
  'P0001', 'ELB_REASON_REQUIRED', 'aprovar exige registrar como a identidade foi confirmada');
select lives_ok(format('select public.mfa_recovery_decide(%L, true, %L, %L)', (select id from _req),
  'Videochamada com documento e confirmação pelo gerente', 'Identidade confirmada'), 'outra pessoa aprova a recuperação do gestor');
select tests.logout();
select is((select count(*)::int from auth.mfa_factors where user_id = '10000000-0000-4000-8000-000000000002'), 0,
  'fatores antigos removidos: no próximo acesso cadastra um novo autenticador');

select * from finish();
rollback;
