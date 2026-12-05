-- 0030 · MFA configurável por organização (ADR-076). Decisão do responsável pelo projeto em 05/12/2026: desligar a
-- exigência de verificação em duas etapas na organização real. O padrão continua SEGURO (exigir = ligado) para toda
-- organização nova; desligar/religar é feito por quem tem security.manage, com motivo, e fica nos eventos de segurança.
-- Com a exigência desligada: nenhum papel precisa de aal2 e operações sensíveis não pedem o segundo fator.
-- O cadastro voluntário do autenticador continua disponível (Conta → Segurança).

alter table public.security_settings add column mfa_enforced boolean not null default true;

-- Papéis obrigatórios fixos só valem enquanto a exigência estiver ligada
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.security_settings'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%mfa_required_roles%'
  loop
    execute format('alter table public.security_settings drop constraint %I', c);
  end loop;
end $$;
alter table public.security_settings add constraint security_settings_mfa_roles_check
  check (not mfa_enforced or mfa_required_roles @> '{admin,gestor,responsavel_tecnico}');

create or replace function private.mfa_enforced(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.mfa_enforced from public.security_settings s where s.organization_id = p_org), true);
$$;
revoke execute on function private.mfa_enforced(uuid) from public, anon;
grant execute on function private.mfa_enforced(uuid) to authenticated;

create or replace function private.mfa_required(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.mfa_enforced(p_org) and exists (
    select 1 from public.memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id
    where m.profile_id = (select auth.uid()) and m.organization_id = p_org and m.active
      and r.code = any (private.mfa_required_roles(p_org)));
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
  if private.current_aal() <> 'aal2'
     and (private.mfa_required(p_org) or (private.mfa_enforced(p_org) and private.is_sensitive_permission(p_code))) then
    raise exception 'ELB_MFA_REQUIRED' using errcode = 'P0001', detail = p_code;
  end if;
end $$;

-- Reprocessar DLQ seguia exigindo aal2 por conta própria: passa a seguir a configuração da organização
create or replace function public.ops_dlq_requeue(p_org uuid, p_queue text, p_limit int default 50)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  perform private.require_permission(p_org, 'integration.manage');
  if private.mfa_enforced(p_org) and private.current_aal() <> 'aal2' then
    raise exception 'ELB_MFA_REQUIRED' using errcode = 'P0001';
  end if;
  if not (p_queue = any (private.ops_queues())) or p_limit not between 1 and 500 then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  for r in execute format('select msg_id, message from pgmq.%I order by msg_id limit $1', 'q_' || p_queue || '_dlq') using p_limit loop
    perform pgmq.send(p_queue, r.message - 'error');
    perform pgmq.delete(p_queue || '_dlq', r.msg_id);
    n := n + 1;
  end loop;
  perform private.security_log((select auth.uid()), 'operacao_dlq', 'app',
                               jsonb_build_object('fila', p_queue, 'reprocessadas', n), p_org, null, null);
  return n;
end $$;

create or replace function public.my_security_status(p_org uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'aal', private.current_aal(),
    'mfa_obrigatorio', coalesce(private.mfa_required(p_org), false),
    'mfa_exigido_na_organizacao', private.mfa_enforced(p_org),
    'fatores_verificados', (select count(*) from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified'),
    'recuperacao_pendente', exists (select 1 from public.mfa_recovery_requests r
                                    where r.target_profile_id = (select auth.uid()) and r.status = 'pendente' and r.expires_at > now()));
$$;

-- Ligar/desligar a exigência. Desligar pede motivo (fica registrado); religar vale imediatamente para todos.
create or replace function public.security_mfa_enforcement_set(p_org uuid, p_enforced boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'security.manage');
  if not p_enforced and length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001';
  end if;
  insert into public.security_settings (organization_id, mfa_enforced, updated_by)
  values (p_org, p_enforced, (select auth.uid()))
  on conflict (organization_id) do update
    set mfa_enforced = excluded.mfa_enforced,
        mfa_required_roles = case when excluded.mfa_enforced
                                  then (select array(select distinct unnest(public.security_settings.mfa_required_roles
                                                     || '{admin,gestor,responsavel_tecnico}'::text[]) order by 1))
                                  else public.security_settings.mfa_required_roles end,
        updated_by = excluded.updated_by, updated_at = now();
  perform private.security_log((select auth.uid()), 'politica_alterada', 'app',
    jsonb_build_object('mfa_exigido', p_enforced, 'motivo', nullif(trim(p_reason), '')), p_org);
end $$;

revoke all on function public.security_mfa_enforcement_set(uuid, boolean, text) from public, anon;
grant execute on function public.security_mfa_enforcement_set(uuid, boolean, text) to authenticated;
revoke all on function public.my_security_status(uuid) from public, anon;
grant execute on function public.my_security_status(uuid) to authenticated;
