-- 0029 · Fase 7: endurecimento (revisão automática scripts/ops/revisao-seguranca.sql) e ferramentas de operação.
-- Nada aqui muda regra de negócio: só fecha brechas de defesa em profundidade e dá visibilidade às filas.

-- 1) RLS também FORÇADA nas tabelas que só tinham RLS habilitada (padrão do projeto; o dono passa a obedecer às políticas)
do $$
declare t text;
begin
  foreach t in array array['permissions', 'roles', 'role_permissions', 'ticket_statuses', 'ticket_status_transitions',
    'ticket_messages', 'conversation_control_events', 'safety_messages', 'risk_terms', 'integrations', 'ai_model_configs',
    'ai_eval_runs', 'ai_runs', 'ai_tool_calls', 'ai_feedback', 'ai_prompt_versions', 'evidence_types', 'security_sync_state']
  loop
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- 2) Funções do schema private: sem EXECUTE para PUBLIC/anon (o anon nem enxerga o schema, mas fica explícito).
--    authenticated mantém EXATAMENTE o que já podia executar (as políticas RLS chamam essas funções); revogações
--    deliberadas (ex.: fn_next_protocol) continuam valendo. Funções novas de private precisam de GRANT explícito.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, has_function_privilege('authenticated', p.oid, 'execute') as auth_ok
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    if f.auth_ok then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('revoke execute on function %s from public', f.sig);
  end loop;
end $$;
alter default privileges in schema private revoke execute on functions from public;

-- my_permissions só faz sentido com sessão
revoke execute on function public.my_permissions(uuid) from public, anon;
grant execute on function public.my_permissions(uuid) to authenticated;

-- 3) Saúde das filas (só contagens; nenhuma carga útil sai daqui)
alter table public.security_events drop constraint security_events_event_type_check;
alter table public.security_events add constraint security_events_event_type_check check (event_type in (
  'login', 'login_falha', 'login_bloqueado', 'logout', 'senha_alterada', 'recuperacao_senha_solicitada', 'mfa_inscricao_iniciada',
  'mfa_inscrito', 'mfa_verificado', 'mfa_falha', 'mfa_bloqueado', 'mfa_fator_removido', 'acesso_negado_mfa', 'recuperacao_mfa_solicitada',
  'recuperacao_mfa_aprovada', 'recuperacao_mfa_rejeitada', 'recuperacao_mfa_executada', 'politica_alterada', 'arquivo_ameaca',
  'operacao_dlq'));

create or replace function private.ops_queues()
returns text[] language sql immutable set search_path = '' as $$
  select array['inbound', 'ai_inbound', 'ai_suggest', 'docs_ingest', 'file_scan', 'media_process', 'reports', 'decision_draft'];
$$;

create or replace function public.ops_queue_health(p_org uuid)
returns table (queue text, pending bigint, oldest_seconds int, dead bigint)
language plpgsql stable security definer set search_path = '' as $$
declare q text; v_pending bigint; v_oldest int; v_dead bigint;
begin
  perform private.require_permission(p_org, 'integration.manage');
  foreach q in array private.ops_queues() loop
    execute format('select count(*), extract(epoch from now() - min(enqueued_at))::int from pgmq.%I', 'q_' || q) into v_pending, v_oldest;
    execute format('select count(*) from pgmq.%I', 'q_' || q || '_dlq') into v_dead;
    queue := q; pending := v_pending; oldest_seconds := v_oldest; dead := v_dead;
    return next;
  end loop;
end $$;

-- 4) Reprocessar a DLQ (runbook): devolve à fila original sem o campo de erro e registra quem fez. Exige MFA (sensível).
create or replace function public.ops_dlq_requeue(p_org uuid, p_queue text, p_limit int default 50)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  perform private.require_permission(p_org, 'integration.manage');
  if private.current_aal() <> 'aal2' then raise exception 'ELB_MFA_REQUIRED' using errcode = 'P0001'; end if;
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

-- Última notícia do worker (batimento a cada 5 min) para o painel e o smoke test
create or replace function public.ops_worker_heartbeat(p_org uuid)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'integration.manage');
  return (select greatest(last_check_at, updated_at) from public.integrations where organization_id = p_org and kind = 'worker');
end $$;

revoke all on function public.ops_queue_health(uuid), public.ops_dlq_requeue(uuid, text, int), public.ops_worker_heartbeat(uuid) from public, anon;
grant execute on function public.ops_queue_health(uuid), public.ops_dlq_requeue(uuid, text, int), public.ops_worker_heartbeat(uuid) to authenticated;
revoke all on function private.ops_queues() from public, anon;
grant execute on function private.ops_queues() to authenticated;
