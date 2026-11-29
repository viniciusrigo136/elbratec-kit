-- Helpers de teste (primeiro arquivo em ordem alfabética). Schema "tests" existe só em bancos de teste/local:
-- nunca é criado por migração e não é exposto pela API (não está em [api].schemas).
begin;
create extension if not exists pgtap with schema extensions;
create schema if not exists tests;
grant usage on schema tests to authenticated;

create or replace function tests.login(p_user uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function tests.logout()
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema tests to authenticated;

select plan(1);
select pass('helpers carregados');
select * from finish();
commit;
