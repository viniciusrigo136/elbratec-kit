-- Helpers de teste (primeiro arquivo em ordem alfabética). Schema "tests" existe só em bancos de teste/local:
-- nunca é criado por migração e não é exposto pela API (não está em [api].schemas).
begin;
create extension if not exists pgtap with schema extensions;
create schema if not exists tests;
grant usage on schema tests to authenticated;

-- Por padrão a sessão de teste já passou pelo segundo fator (aal2); use 'aal1' para testar a exigência de MFA
create or replace function tests.login(p_user uuid, p_aal text default 'aal2')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function tests.logout()
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
-- Simula upload concluído + antivírus aprovando (o worker real faz isso; aqui só para testes de banco)
create or replace function tests.upload_clean(p_attachment uuid)
returns void language plpgsql as $$
begin
  update public.attachments set upload_status = 'enviado' where id = p_attachment;
  perform jobs_api.scan_result(p_attachment, 'limpo', 'teste', null, '{}', null, null, '{}', 0,
                               (select storage_path from public.attachments where id = p_attachment));
end $$;
grant execute on all functions in schema tests to authenticated;

select plan(1);
select pass('helpers carregados');
select * from finish();
commit;
