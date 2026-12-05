begin;
select plan(10);

-- Padrão seguro: exigência ligada
select ok((select mfa_enforced from public.security_settings where organization_id = '00000000-0000-4000-8000-000000000001'),
  'organização nasce exigindo MFA');
select tests.login('10000000-0000-4000-8000-000000000001', 'aal1');
select is(cardinality(public.my_permissions('00000000-0000-4000-8000-000000000001')), 0, 'com exigência: admin sem segundo fator não tem permissão');
select tests.logout();

-- Só quem administra segurança muda, e desligar pede motivo
select tests.login('10000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.security_mfa_enforcement_set('00000000-0000-4000-8000-000000000001', false, 'motivo qualquer longo') $$,
  'P0001', 'ELB_FORBIDDEN', 'atendente não muda a exigência de MFA');
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.security_mfa_enforcement_set('00000000-0000-4000-8000-000000000001', false, 'curto') $$,
  'P0001', 'ELB_REASON_REQUIRED', 'desligar exige motivo');
select lives_ok($$ select public.security_mfa_enforcement_set('00000000-0000-4000-8000-000000000001', false, 'Decisão do responsável pelo projeto') $$,
  'administradora desliga a exigência');
select tests.logout();
select ok(exists (select 1 from public.security_events where event_type = 'politica_alterada' and detail ->> 'mfa_exigido' = 'false'),
  'mudança fica nos eventos de segurança');

-- Desligada: admin com só senha tem permissões, faz operação sensível e reprocessa DLQ
select tests.login('10000000-0000-4000-8000-000000000001', 'aal1');
select ok(cardinality(public.my_permissions('00000000-0000-4000-8000-000000000001')) > 40, 'sem exigência: admin com só senha tem as permissões');
select lives_ok($$ select public.ops_dlq_requeue('00000000-0000-4000-8000-000000000001', 'reports', 1) $$,
  'operação sensível sem segundo fator');
select is(((public.my_security_status('00000000-0000-4000-8000-000000000001')) ->> 'mfa_obrigatorio')::boolean, false,
  'a tela não exige o autenticador');
select tests.logout();

-- Religar restaura a proteção imediatamente
select tests.login('10000000-0000-4000-8000-000000000001');
select public.security_mfa_enforcement_set('00000000-0000-4000-8000-000000000001', true, null);
select tests.logout();
select tests.login('10000000-0000-4000-8000-000000000001', 'aal1');
select is(cardinality(public.my_permissions('00000000-0000-4000-8000-000000000001')), 0, 'religada: volta a exigir o segundo fator');
select tests.logout();

select * from finish();
rollback;
