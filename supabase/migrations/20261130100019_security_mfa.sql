-- 0019 · Autenticação multifator (TOTP do Supabase Auth) imposta no BACKEND, eventos de segurança,
-- bloqueio por tentativas e recuperação de acesso com aprovação de outra pessoa (PERMISSOES_E_SEGURANCA.md §4, ADR-047..049).
--
-- Regras:
--  * Papéis com MFA obrigatório (admin, gestor, responsavel_tecnico — sempre; outros por configuração):
--    sem sessão aal2, NENHUMA permissão vale (RLS e RPCs negam). A interface leva à inscrição/verificação.
--  * Operações sensíveis (usuários, papéis, integrações, IA, prompts, garantia, reparo, despesas, aprovações,
--    publicação, segurança) exigem aal2 para qualquer pessoa.
--  * Clientes: MFA opcional (o portal oferece; nada é exigido).

insert into public.permissions (code, description) values
  ('security.manage', 'Gerenciar segurança (MFA, recuperação de acesso, políticas de arquivos)'),
  ('ai.review', 'Avaliar respostas da IA e aprovar melhorias')
on conflict (code) do nothing;
insert into public.role_permissions (role_id, permission_code)
select r.id, p.code from public.roles r cross join (values ('security.manage'), ('ai.review')) p(code) where r.code = 'admin'
on conflict do nothing;
insert into public.role_permissions (role_id, permission_code)
select r.id, 'ai.review' from public.roles r where r.code in ('gestor', 'responsavel_tecnico')
on conflict do nothing;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'risco', 'atendimento_humano', 'falha_envio', 'ia_indisponivel', 'atribuicao', 'seguranca', 'ameaca', 'ia_qualidade'));

-- ---------------------------------------------------------------------------
-- Configuração por organização
-- ---------------------------------------------------------------------------
create table public.security_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  mfa_required_roles text[] not null default '{admin,gestor,responsavel_tecnico}',
  lockout_threshold int not null default 5 check (lockout_threshold between 3 and 20),
  lockout_minutes int not null default 15 check (lockout_minutes between 5 and 1440),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  -- Os três papéis obrigatórios nunca saem da lista
  check (mfa_required_roles @> '{admin,gestor,responsavel_tecnico}')
);
create trigger audit after insert or update on public.security_settings for each row execute function private.tg_audit();

-- ---------------------------------------------------------------------------
-- Eventos de segurança (somente inserção)
-- ---------------------------------------------------------------------------
create table public.security_events (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete set null,
  profile_id uuid references public.profiles (id) on delete set null,
  event_type text not null check (event_type in (
    'login', 'login_falha', 'login_bloqueado', 'logout', 'senha_alterada', 'recuperacao_senha_solicitada',
    'mfa_inscricao_iniciada', 'mfa_inscrito', 'mfa_verificado', 'mfa_falha', 'mfa_bloqueado', 'mfa_fator_removido',
    'acesso_negado_mfa', 'recuperacao_mfa_solicitada', 'recuperacao_mfa_aprovada', 'recuperacao_mfa_rejeitada',
    'recuperacao_mfa_executada', 'politica_alterada', 'arquivo_ameaca')),
  source text not null check (source in ('auth_hook', 'auth_audit', 'app', 'sistema', 'worker')),
  ip inet,
  detail jsonb not null default '{}'::jsonb,
  external_id text,
  created_at timestamptz not null default now()
);
create unique index security_events_external on public.security_events (source, external_id) where external_id is not null;
create index security_events_org_time on public.security_events (organization_id, created_at desc);
create index security_events_profile_time on public.security_events (profile_id, event_type, created_at desc);
create trigger append_only before update or delete on public.security_events for each row execute function private.tg_append_only();

create table public.security_sync_state (
  key text primary key,
  last_created_at timestamptz not null default 'epoch'
);
insert into public.security_sync_state (key) values ('auth_audit');

-- ---------------------------------------------------------------------------
-- Recuperação de acesso MFA (perdeu o celular): pedido + aprovação de outra pessoa
-- ---------------------------------------------------------------------------
create table public.mfa_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  target_profile_id uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null references public.profiles (id),
  self_request boolean not null,
  reason text not null check (length(trim(reason)) >= 5),
  status text not null default 'pendente' check (status in ('pendente', 'executada', 'rejeitada', 'expirada')),
  decided_by uuid references public.profiles (id),
  verification_method text,
  decided_reason text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  -- quem decide nunca é o alvo nem quem pediu
  check (decided_by is null or (decided_by <> target_profile_id and decided_by <> requested_by))
);
create unique index mfa_recovery_one_pending on public.mfa_recovery_requests (target_profile_id) where status = 'pendente';
create trigger audit after insert or update on public.mfa_recovery_requests for each row execute function private.tg_audit();

alter table public.security_settings enable row level security;
alter table public.security_events enable row level security;
alter table public.security_sync_state enable row level security;
alter table public.mfa_recovery_requests enable row level security;
alter table public.security_settings force row level security;
alter table public.security_events force row level security;
alter table public.mfa_recovery_requests force row level security;

-- ---------------------------------------------------------------------------
-- Núcleo: nível de autenticação e permissões
-- ---------------------------------------------------------------------------
create or replace function private.current_aal()
returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1');
$$;

create or replace function private.mfa_required_roles(p_org uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce((select s.mfa_required_roles from public.security_settings s where s.organization_id = p_org),
                  '{admin,gestor,responsavel_tecnico}');
$$;

-- O usuário logado tem, nesta organização, algum papel que exige MFA?
create or replace function private.mfa_required(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id
    where m.profile_id = (select auth.uid()) and m.organization_id = p_org and m.active
      and r.code = any (private.mfa_required_roles(p_org)));
$$;

create or replace function private.is_sensitive_permission(p_code text)
returns boolean language sql immutable set search_path = '' as $$
  select p_code = any (array[
    'org.manage', 'user.manage', 'role.manage', 'department.manage', 'integration.manage', 'ai.config', 'prompt.publish',
    'automation.manage', 'security.manage', 'customer.pii.read', 'spec.approve', 'ticket.priority.unlock',
    'checklist.approve', 'review.sign', 'warranty.decide', 'repair.authorize', 'expense.authorize', 'document.approve',
    'knowledge.publish', 'sla.manage', 'ai.review']);
$$;

-- Permissão do papel, sem considerar MFA (usado para explicar a recusa)
create or replace function private.has_permission_base(p_org uuid, p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.role_permissions rp on rp.role_id = mr.role_id
    where m.profile_id = (select auth.uid())
      and m.organization_id = p_org
      and m.active
      and rp.permission_code = p_code
  );
$$;

-- Usada por TODA política RLS e RPC: papel obrigado a MFA sem aal2 não tem permissão nenhuma
create or replace function private.has_permission(p_org uuid, p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_permission_base(p_org, p_code)
     and (private.current_aal() = 'aal2' or not private.mfa_required(p_org));
$$;

create or replace function private.require_permission(p_org uuid, p_code text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'ELB_FORBIDDEN' using errcode = 'P0001', detail = p_code;
  end if;
  if not private.has_permission_base(p_org, p_code) then
    raise exception 'ELB_FORBIDDEN' using errcode = 'P0001', detail = p_code;
  end if;
  if private.current_aal() <> 'aal2' and (private.mfa_required(p_org) or private.is_sensitive_permission(p_code)) then
    raise exception 'ELB_MFA_REQUIRED' using errcode = 'P0001', detail = p_code;
  end if;
end $$;

-- A interface recebe a lista vazia enquanto o MFA obrigatório não estiver satisfeito
create or replace function public.my_permissions(p_org uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case when private.current_aal() <> 'aal2' and private.mfa_required(p_org) then '{}'::text[]
  else (select coalesce(array_agg(distinct rp.permission_code order by rp.permission_code), '{}')
          from public.memberships m
          join public.membership_roles mr on mr.membership_id = m.id
          join public.role_permissions rp on rp.role_id = mr.role_id
         where m.profile_id = (select auth.uid()) and m.organization_id = p_org and m.active) end;
$$;

create or replace function public.my_security_status(p_org uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'aal', private.current_aal(),
    'mfa_obrigatorio', coalesce(private.mfa_required(p_org), false),
    'fatores_verificados', (select count(*) from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified'),
    'recuperacao_pendente', exists (select 1 from public.mfa_recovery_requests r
                                    where r.target_profile_id = (select auth.uid()) and r.status = 'pendente' and r.expires_at > now()));
$$;

grant execute on function private.current_aal() to authenticated;
grant execute on function private.mfa_required(uuid) to authenticated;
grant execute on function private.has_permission_base(uuid, text) to authenticated;
revoke execute on function public.my_security_status(uuid) from public, anon;
grant execute on function public.my_security_status(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Políticas de leitura
-- ---------------------------------------------------------------------------
create policy security_settings_select on public.security_settings for select to authenticated
  using (private.is_member(organization_id));
create policy security_events_select on public.security_events for select to authenticated
  using (profile_id = (select auth.uid())
         or (organization_id is not null and (private.has_permission(organization_id, 'security.manage')
                                              or private.has_permission(organization_id, 'audit.read'))));
create policy mfa_recovery_select on public.mfa_recovery_requests for select to authenticated
  using (target_profile_id = (select auth.uid()) or requested_by = (select auth.uid())
         or private.has_permission(organization_id, 'user.manage'));
revoke insert, update, delete on public.security_settings, public.security_events, public.security_sync_state,
  public.mfa_recovery_requests from authenticated, anon;
revoke all on public.security_sync_state from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Registro de eventos
-- ---------------------------------------------------------------------------
create or replace function private.first_org_of(p_profile uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select organization_id from public.memberships where profile_id = p_profile and active order by created_at limit 1;
$$;

create or replace function private.security_log(p_profile uuid, p_type text, p_source text, p_detail jsonb default '{}'::jsonb,
                                                p_org uuid default null, p_external text default null, p_ip inet default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.security_events (organization_id, profile_id, event_type, source, detail, external_id, ip)
  select coalesce(p_org, private.first_org_of(p_profile)), p, p_type, p_source, coalesce(p_detail, '{}'::jsonb), p_external, p_ip
    from (select p_profile as p) x
   where p_profile is null or exists (select 1 from public.profiles where id = p_profile)
  on conflict (source, external_id) where external_id is not null do nothing;
$$;

-- Eventos informados pela própria interface sobre a própria sessão (lista fechada)
create or replace function public.security_event_log(p_type text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  if p_type not in ('mfa_inscrito', 'mfa_fator_removido', 'acesso_negado_mfa', 'logout') then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  perform private.security_log((select auth.uid()), p_type, 'app', jsonb_strip_nulls(jsonb_build_object('info', left(p_detail ->> 'info', 200))));
end $$;
revoke execute on function public.security_event_log(text, jsonb) from public, anon;
grant execute on function public.security_event_log(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Ganchos do Supabase Auth: registram tentativas e bloqueiam após N falhas (ADR-048)
-- ---------------------------------------------------------------------------
create or replace function private.recent_failures(p_profile uuid, p_types text[], p_minutes int)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.security_events
   where profile_id = p_profile and event_type = any (p_types) and created_at > now() - make_interval(mins => p_minutes)
     and created_at > coalesce((select max(created_at) from public.security_events
                                 where profile_id = p_profile and event_type = any (array['login', 'mfa_verificado'])), 'epoch');
$$;

create or replace function public.hook_password_verification_attempt(event jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (event ->> 'user_id')::uuid; v_org uuid; s public.security_settings; v_fail int;
begin
  v_org := private.first_org_of(v_user);
  select * into s from public.security_settings where organization_id = v_org;
  v_fail := private.recent_failures(v_user, '{login_falha}', coalesce(s.lockout_minutes, 15));
  if v_fail >= coalesce(s.lockout_threshold, 5) then
    perform private.security_log(v_user, 'login_bloqueado', 'auth_hook', jsonb_build_object('falhas', v_fail), v_org);
    return jsonb_build_object('decision', 'reject', 'should_logout_user', true,
      'message', 'Acesso bloqueado temporariamente por excesso de tentativas. Tente mais tarde ou fale com o administrador.');
  end if;
  if not coalesce((event ->> 'valid')::boolean, false) then
    perform private.security_log(v_user, 'login_falha', 'auth_hook', '{}'::jsonb, v_org);
  end if;
  return jsonb_build_object('decision', 'continue');
end $$;

create or replace function public.hook_mfa_verification_attempt(event jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (event ->> 'user_id')::uuid; v_org uuid; s public.security_settings; v_fail int;
begin
  v_org := private.first_org_of(v_user);
  select * into s from public.security_settings where organization_id = v_org;
  v_fail := private.recent_failures(v_user, '{mfa_falha}', coalesce(s.lockout_minutes, 15));
  if v_fail >= coalesce(s.lockout_threshold, 5) then
    perform private.security_log(v_user, 'mfa_bloqueado', 'auth_hook', jsonb_build_object('falhas', v_fail), v_org);
    return jsonb_build_object('decision', 'reject', 'should_logout_user', true,
      'message', 'Código bloqueado por excesso de tentativas. Aguarde ou peça recuperação de acesso.');
  end if;
  perform private.security_log(v_user, case when coalesce((event ->> 'valid')::boolean, false) then 'mfa_verificado' else 'mfa_falha' end,
                               'auth_hook', jsonb_build_object('fator', event ->> 'factor_type'), v_org);
  return jsonb_build_object('decision', 'continue');
end $$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_password_verification_attempt(jsonb), public.hook_mfa_verification_attempt(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_password_verification_attempt(jsonb), public.hook_mfa_verification_attempt(jsonb)
  from public, anon, authenticated;

-- Copia o log de auditoria do Supabase Auth (logins, inscrição/remoção de fatores, senha) para security_events
create or replace function jobs_api.security_audit_sync(p_limit int default 500)
returns int language plpgsql security definer set search_path = '' as $$
declare v_since timestamptz; v_n int := 0; r record; v_type text;
begin
  select last_created_at into v_since from public.security_sync_state where key = 'auth_audit' for update;
  for r in select a.id, a.created_at, a.ip_address, a.payload from auth.audit_log_entries a
            where a.created_at > v_since order by a.created_at limit p_limit loop
    v_type := case r.payload ->> 'action'
      when 'login' then 'login' when 'logout' then 'logout'
      when 'factor_in_progress' then 'mfa_inscricao_iniciada'
      when 'factor_unenrolled' then 'mfa_fator_removido' when 'factor_deleted' then 'mfa_fator_removido'
      when 'user_updated_password' then 'senha_alterada'
      when 'user_recovery_requested' then 'recuperacao_senha_solicitada'
      else null end;
    if v_type is not null then
      perform private.security_log(nullif(r.payload ->> 'actor_id', '')::uuid, v_type, 'auth_audit',
        jsonb_strip_nulls(jsonb_build_object('metodo', r.payload -> 'traits' ->> 'provider')), null, r.id::text,
        nullif(r.ip_address, '')::inet);
      v_n := v_n + 1;
    end if;
    v_since := r.created_at;
  end loop;
  update public.security_sync_state set last_created_at = v_since where key = 'auth_audit';
  return v_n;
end $$;
revoke all on function jobs_api.security_audit_sync(int) from public, anon, authenticated;
grant execute on function jobs_api.security_audit_sync(int) to job_worker;

-- ---------------------------------------------------------------------------
-- Configuração de MFA por papel (admin)
-- ---------------------------------------------------------------------------
create or replace function public.security_settings_update(p_org uuid, p_roles text[], p_threshold int, p_minutes int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'security.manage');
  if exists (select 1 from unnest(p_roles) r where r not in (select code from public.roles where code <> 'cliente')) then
    raise exception 'ELB_INVALID_ROLE' using errcode = 'P0001';
  end if;
  insert into public.security_settings (organization_id, mfa_required_roles, lockout_threshold, lockout_minutes, updated_by)
  values (p_org, (select array(select distinct unnest(p_roles || '{admin,gestor,responsavel_tecnico}'::text[]) order by 1)),
          p_threshold, p_minutes, (select auth.uid()))
  on conflict (organization_id) do update
    set mfa_required_roles = excluded.mfa_required_roles, lockout_threshold = excluded.lockout_threshold,
        lockout_minutes = excluded.lockout_minutes, updated_by = excluded.updated_by, updated_at = now();
  perform private.security_log((select auth.uid()), 'politica_alterada', 'app',
    jsonb_build_object('papeis_mfa', p_roles, 'bloqueio', p_threshold, 'minutos', p_minutes), p_org);
end $$;

-- ---------------------------------------------------------------------------
-- Recuperação de acesso
-- ---------------------------------------------------------------------------
-- O próprio usuário (mesmo só com senha, aal1) pede a recuperação; outra pessoa com user.manage aprova
create or replace function public.mfa_recovery_request_self(p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; v_org uuid := private.first_org_of((select auth.uid()));
begin
  if (select auth.uid()) is null or v_org is null then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  update public.mfa_recovery_requests set status = 'expirada' where target_profile_id = (select auth.uid()) and status = 'pendente' and expires_at <= now();
  insert into public.mfa_recovery_requests (organization_id, target_profile_id, requested_by, self_request, reason)
  values (v_org, (select auth.uid()), (select auth.uid()), true, trim(p_reason)) returning id into v;
  perform private.security_log((select auth.uid()), 'recuperacao_mfa_solicitada', 'app', jsonb_build_object('pedido', v), v_org);
  perform private.notify_roles(v_org, 'user.manage', 'seguranca', 'Pedido de recuperação de acesso',
    'Um usuário perdeu o autenticador e pediu recuperação. Confirme a identidade antes de aprovar.', '/usuarios?aba=seguranca');
  return v;
exception when unique_violation then
  raise exception 'ELB_ALREADY_PROCESSING' using errcode = 'P0001';
end $$;

-- Um administrador abre o pedido em nome de alguém (ex.: atendimento presencial); outro aprova
create or replace function public.mfa_recovery_request(p_org uuid, p_target uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.require_permission(p_org, 'user.manage');
  if p_target = (select auth.uid()) then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.memberships where organization_id = p_org and profile_id = p_target) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.mfa_recovery_requests (organization_id, target_profile_id, requested_by, self_request, reason)
  values (p_org, p_target, (select auth.uid()), false, trim(p_reason)) returning id into v;
  perform private.security_log(p_target, 'recuperacao_mfa_solicitada', 'app', jsonb_build_object('pedido', v, 'por', (select auth.uid())), p_org);
  return v;
exception when unique_violation then
  raise exception 'ELB_ALREADY_PROCESSING' using errcode = 'P0001';
end $$;

-- Decisão: exige user.manage com aal2, pessoa diferente do alvo e de quem pediu, e registro de como a identidade foi confirmada.
-- Aprovar remove os fatores e encerra as sessões do alvo: no próximo acesso ele cadastra um novo autenticador.
create or replace function public.mfa_recovery_decide(p_request uuid, p_approve boolean, p_verification text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.mfa_recovery_requests;
begin
  select * into q from public.mfa_recovery_requests where id = p_request for update;
  if q.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(q.organization_id, 'user.manage');
  if q.status <> 'pendente' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if q.expires_at <= now() then
    update public.mfa_recovery_requests set status = 'expirada' where id = q.id;
    raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001';
  end if;
  if (select auth.uid()) in (q.target_profile_id, q.requested_by) then raise exception 'ELB_SECOND_PERSON_REQUIRED' using errcode = 'P0001'; end if;
  if nullif(trim(p_reason), '') is null or (p_approve and length(trim(coalesce(p_verification, ''))) < 5) then
    raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001';
  end if;
  update public.mfa_recovery_requests
     set status = case when p_approve then 'executada' else 'rejeitada' end, decided_by = (select auth.uid()),
         verification_method = nullif(trim(p_verification), ''), decided_reason = trim(p_reason), decided_at = now()
   where id = q.id;
  if p_approve then
    delete from auth.mfa_factors where user_id = q.target_profile_id;
    delete from auth.sessions where user_id = q.target_profile_id;
    perform private.security_log(q.target_profile_id, 'recuperacao_mfa_executada', 'app',
      jsonb_build_object('pedido', q.id, 'aprovado_por', (select auth.uid()), 'verificacao', trim(p_verification)), q.organization_id);
  else
    perform private.security_log(q.target_profile_id, 'recuperacao_mfa_rejeitada', 'app',
      jsonb_build_object('pedido', q.id, 'por', (select auth.uid())), q.organization_id);
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.security_settings_update(uuid, text[], int, int)', 'public.mfa_recovery_request_self(text)',
    'public.mfa_recovery_request(uuid, uuid, text)', 'public.mfa_recovery_decide(uuid, boolean, text, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Organização existente recebe a política padrão
insert into public.security_settings (organization_id) select id from public.organizations on conflict do nothing;

-- Situação de MFA por membro (para quem administra usuários)
create or replace function public.security_members_status(p_org uuid)
returns table (profile_id uuid, full_name text, email text, roles text[], mfa_obrigatorio boolean, fatores int,
               ultimo_acesso timestamptz, ultimo_bloqueio timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'user.manage');
  return query
  select p.id, p.full_name, u.email::text,
         array_agg(distinct r.code order by r.code),
         bool_or(r.code = any (private.mfa_required_roles(p_org))),
         (select count(*)::int from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         u.last_sign_in_at,
         (select max(e.created_at) from public.security_events e where e.profile_id = p.id
            and e.event_type in ('login_bloqueado', 'mfa_bloqueado'))
    from public.memberships m
    join public.profiles p on p.id = m.profile_id
    join auth.users u on u.id = p.id
    left join public.membership_roles mr on mr.membership_id = m.id
    left join public.roles r on r.id = mr.role_id
   where m.organization_id = p_org and m.active
   group by p.id, p.full_name, u.email, u.last_sign_in_at
   order by p.full_name;
end $$;
revoke execute on function public.security_members_status(uuid) from public, anon;
grant execute on function public.security_members_status(uuid) to authenticated;
