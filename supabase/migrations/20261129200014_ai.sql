-- 0014 · IA: modelos, prompts versionados, execuções, chamadas de ferramenta, feedback, avaliações
-- e a interface ai_api (única superfície do role ai_worker — ARQUITETURA.md §4, ADR-003)

create table public.ai_model_configs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  purpose text not null check (purpose in ('atendimento', 'classificacao', 'visao', 'embeddings', 'transcricao')),
  provider text not null,
  model text not null,
  params jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create unique index ai_model_configs_active on public.ai_model_configs (organization_id, purpose) where active;

create table public.ai_eval_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  prompt_key text not null,
  prompt_version int not null,
  model text not null,
  status text not null check (status in ('aprovado', 'reprovado', 'erro')),
  passed int not null default 0,
  failed int not null default 0,
  critical_failed int not null default 0,
  details jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.ai_prompt_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key in ('atendimento', 'classificador', 'analise_evidencia', 'relatorio_triagem', 'assistente_tecnico', 'rascunho_conhecimento', 'resumo_conversa')),
  version int not null check (version > 0),
  content text not null,
  status text not null default 'rascunho' check (status in ('rascunho', 'ativo', 'arquivado')),
  change_note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  activated_by uuid references public.profiles (id),
  activated_at timestamptz,
  activation_eval_id uuid references public.ai_eval_runs (id),
  unique (organization_id, key, version)
);
create unique index ai_prompt_versions_active on public.ai_prompt_versions (organization_id, key) where status = 'ativo';

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  prompt_version_id uuid references public.ai_prompt_versions (id) on delete set null,
  provider text,
  model text,
  input_tokens int,
  output_tokens int,
  latency_ms int,
  outcome text not null check (outcome in ('respondido', 'encaminhado', 'bloqueado_validador', 'descartado_controle', 'erro', 'nao_configurado', 'recusado')),
  error text,
  created_at timestamptz not null default now()
);
create index ai_runs_org_idx on public.ai_runs (organization_id, created_at desc);

create table public.ai_tool_calls (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.ai_runs (id) on delete cascade,
  tool text not null,
  input jsonb not null,
  output jsonb,
  ok boolean not null,
  created_at timestamptz not null default now()
);

create table public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  rating text not null check (rating in ('boa', 'ruim')),
  correction text,
  author_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (message_id, author_id)
);

create trigger audit after insert or update or delete on public.ai_model_configs for each row execute function private.tg_audit();
create trigger audit after insert or update on public.ai_prompt_versions for each row execute function private.tg_audit();

alter table public.ai_model_configs enable row level security;
alter table public.ai_eval_runs enable row level security;
alter table public.ai_prompt_versions enable row level security;
alter table public.ai_runs enable row level security;
alter table public.ai_tool_calls enable row level security;
alter table public.ai_feedback enable row level security;

create policy ai_model_configs_select on public.ai_model_configs for select to authenticated
  using (private.has_permission(organization_id, 'ai.config') or private.has_permission(organization_id, 'conversation.read'));
create policy ai_eval_runs_select on public.ai_eval_runs for select to authenticated
  using (private.has_permission(organization_id, 'ai.config'));
create policy ai_prompt_versions_select on public.ai_prompt_versions for select to authenticated
  using (private.has_permission(organization_id, 'ai.config'));
create policy ai_runs_select on public.ai_runs for select to authenticated
  using (private.has_permission(organization_id, 'ai.config') or private.has_permission(organization_id, 'conversation.read'));
create policy ai_tool_calls_select on public.ai_tool_calls for select to authenticated
  using (exists (select 1 from public.ai_runs r where r.id = run_id
                 and (private.has_permission(r.organization_id, 'ai.config') or private.has_permission(r.organization_id, 'conversation.read'))));
create policy ai_feedback_select on public.ai_feedback for select to authenticated
  using (private.has_permission(organization_id, 'conversation.read'));
create policy ai_feedback_insert on public.ai_feedback for insert to authenticated
  with check (author_id = (select auth.uid()) and private.has_permission(organization_id, 'conversation.read'));

revoke insert, update, delete on public.ai_model_configs, public.ai_eval_runs, public.ai_prompt_versions, public.ai_runs, public.ai_tool_calls from authenticated;
revoke update, delete on public.ai_feedback from authenticated;

-- ---------------------------------------------------------------------------
-- Prompts versionados (ADR-015)
-- ---------------------------------------------------------------------------
create or replace function public.ai_prompt_save(p_org uuid, p_key text, p_content text, p_note text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  perform private.require_permission(p_org, 'ai.config');
  if nullif(trim(p_content), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  select coalesce(max(version), 0) + 1 into v from public.ai_prompt_versions where organization_id = p_org and key = p_key;
  insert into public.ai_prompt_versions (organization_id, key, version, content, change_note, created_by)
  values (p_org, p_key, v, p_content, nullif(trim(p_note), ''), (select auth.uid()));
  return v;
end $$;

-- Ativar exige prompt.publish E uma avaliação aprovada desta versão (sem regressão crítica)
create or replace function public.ai_prompt_activate(p_org uuid, p_key text, p_version int)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.ai_prompt_versions; e public.ai_eval_runs;
begin
  perform private.require_permission(p_org, 'prompt.publish');
  select * into v from public.ai_prompt_versions where organization_id = p_org and key = p_key and version = p_version for update;
  if v.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  select * into e from public.ai_eval_runs where organization_id = p_org and prompt_key = p_key and prompt_version = p_version
   order by created_at desc limit 1;
  if e.id is null or e.status <> 'aprovado' or e.critical_failed > 0 then
    raise exception 'ELB_EVAL_REQUIRED' using errcode = 'P0001';
  end if;
  update public.ai_prompt_versions set status = 'arquivado' where organization_id = p_org and key = p_key and status = 'ativo';
  update public.ai_prompt_versions set status = 'ativo', activated_by = (select auth.uid()), activated_at = now(), activation_eval_id = e.id
   where id = v.id;
end $$;

-- Modelo e parâmetros por finalidade (sem código; auditado). Só chaves conhecidas nos parâmetros.
create or replace function public.ai_model_config_set(p_org uuid, p_purpose text, p_model text, p_params jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_provider text;
begin
  perform private.require_permission(p_org, 'ai.config');
  if p_model !~ '^[a-z0-9][a-z0-9.\-]{2,80}$' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_params) <> 'object' or exists (
       select 1 from jsonb_object_keys(p_params) k where k not in ('effort', 'max_tokens', 'max_tool_rounds', 'fallbacks')) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_params ? 'effort' and p_params ->> 'effort' not in ('low', 'medium', 'high', 'xhigh', 'max') then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_params ? 'max_tokens' and ((p_params ->> 'max_tokens')::int not between 1024 and 64000) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_params ? 'max_tool_rounds' and ((p_params ->> 'max_tool_rounds')::int not between 1 and 10) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  select provider into v_provider from public.ai_model_configs where organization_id = p_org and purpose = p_purpose and active;
  if v_provider is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  update public.ai_model_configs set model = p_model, params = params || p_params, updated_by = (select auth.uid()), updated_at = now()
   where organization_id = p_org and purpose = p_purpose and active;
end $$;
revoke execute on function public.ai_model_config_set(uuid, text, text, jsonb) from public, anon;
grant execute on function public.ai_model_config_set(uuid, text, text, jsonb) to authenticated;

revoke execute on function public.ai_prompt_save(uuid, text, text, text) from public, anon;
revoke execute on function public.ai_prompt_activate(uuid, text, int) from public, anon;
grant execute on function public.ai_prompt_save(uuid, text, text, text) to authenticated;
grant execute on function public.ai_prompt_activate(uuid, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- ai_api: interface do worker de IA. Toda função recebe a conversa do contexto da fila (não do modelo).
-- NÃO existem aqui: decisão de garantia, autorização de reparo/despesa, publicação, permissões, OCPP.
-- ---------------------------------------------------------------------------
create or replace function private.ai_conversation(p_conversation uuid)
returns public.conversations language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  return c;
end $$;

create or replace function ai_api.queue_read(p_vt int default 180, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.read_ct, r.message from pgmq.read('ai_inbound', p_vt, p_qty) r;
$$;

create or replace function ai_api.queue_finish(p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_ok then
    perform pgmq.archive('ai_inbound', p_msg);
  elsif p_dead then
    select message into v_msg from pgmq.q_ai_inbound where msg_id = p_msg;
    perform pgmq.send('ai_inbound_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete('ai_inbound', p_msg);
  end if;
end $$;

-- Contexto para o modelo, filtrado pelo nível de identidade (RN-36)
create or replace function ai_api.context(p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations; v_level int; v_customer jsonb; v_ticket jsonb; v_prompt jsonb; v_model jsonb; v_msgs jsonb;
begin
  c := private.ai_conversation(p_conversation);
  v_level := case when c.identity_expires_at is not null and c.identity_expires_at < now() then 0 else c.identity_level end;
  if v_level >= 1 and c.customer_id is not null then
    select jsonb_build_object(
      'nome', cu.trade_name, 'razao_social', cu.legal_name, 'cidade', cu.city,
      'equipamentos', coalesce((select jsonb_agg(jsonb_build_object('serie', e.serial_number, 'modelo', pm.commercial_name, 'familia', pm.family,
                                                                     'firmware', e.firmware_version))
                                from public.equipment e join public.product_models pm on pm.id = e.model_id
                                where e.current_customer_id = cu.id), '[]'::jsonb),
      'protocolos_abertos', coalesce((select jsonb_agg(jsonb_build_object('protocolo', t.protocol_number, 'assunto', t.title, 'status', t.status))
                                      from public.tickets t join public.ticket_statuses s on s.code = t.status
                                      where t.customer_id = cu.id and not s.is_final), '[]'::jsonb))
    into v_customer from public.customers cu where cu.id = c.customer_id;
  end if;
  if c.current_ticket_id is not null then
    select jsonb_build_object('protocolo', t.protocol_number, 'status', t.status, 'prioridade', t.priority, 'assunto', t.title)
    into v_ticket from public.tickets t where t.id = c.current_ticket_id;
  end if;
  select jsonb_build_object('id', id, 'versao', version, 'conteudo', content) into v_prompt
    from public.ai_prompt_versions where organization_id = c.organization_id and key = 'atendimento' and status = 'ativo';
  select jsonb_build_object('provider', provider, 'model', model, 'params', params) into v_model
    from public.ai_model_configs where organization_id = c.organization_id and purpose = 'atendimento' and active;
  select coalesce(jsonb_agg(jsonb_build_object('autor', m.author_kind, 'tipo', m.type, 'texto', m.body, 'em', m.created_at) order by m.created_at), '[]'::jsonb)
    into v_msgs
    from (select * from public.messages m where m.conversation_id = c.id and not m.is_internal_note and m.status <> 'cancelled'
          order by m.created_at desc limit 30) m;
  return jsonb_build_object(
    'organization_id', c.organization_id, 'conversation_id', c.id, 'canal', c.channel, 'nome_exibicao', c.display_name,
    'control_mode', c.control_mode, 'control_version', c.control_version, 'nivel_identidade', v_level,
    'cliente', v_customer, 'protocolo_atual', v_ticket, 'prompt', v_prompt, 'modelo', v_model, 'mensagens', v_msgs);
end $$;

create or replace function ai_api.identify_customer(p_conversation uuid, p_factor text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v_digits text := regexp_replace(coalesce(p_factor, ''), '\D', '', 'g'); v_ok boolean := false;
begin
  c := private.ai_conversation(p_conversation);
  -- Nível 1 exige telefone cadastrado (contato) + um fator que confere (RN-36). Telefone sozinho não basta.
  if c.customer_id is null then
    return jsonb_build_object('verificado', false, 'motivo', 'Telefone não cadastrado: encaminhe para um atendente confirmar o cadastro');
  end if;
  v_ok := exists (select 1 from public.equipment e where e.current_customer_id = c.customer_id
                  and upper(e.serial_number) = upper(trim(p_factor)))
       or (length(v_digits) = 4 and exists (select 1 from public.customers cu where cu.id = c.customer_id and cu.document_last4 = v_digits));
  if v_ok then
    update public.conversations set identity_level = greatest(identity_level, 1), identity_expires_at = now() + interval '24 hours'
     where id = c.id;
  end if;
  return jsonb_build_object('verificado', v_ok);
end $$;

create or replace function ai_api.open_or_resume_ticket(p_conversation uuid, p_department text, p_classification text, p_title text, p_description text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v uuid; t public.tickets;
begin
  c := private.ai_conversation(p_conversation);
  if p_classification not in ('SUP', 'GAR', 'INS', 'MAN', 'COM', 'INF') then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  v := private.conversation_open_ticket(c.id, p_department, p_classification, p_title, p_description, 'normal', 'ai');
  select * into t from public.tickets where id = v;
  return jsonb_build_object('protocolo', t.protocol_number, 'status', t.status);
end $$;

-- Mudança de status pela IA: só transições permitidas ao ator 'ai' (RN-11)
create or replace function ai_api.set_ticket_status(p_conversation uuid, p_to text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; t public.tickets; r public.ticket_status_transitions;
begin
  c := private.ai_conversation(p_conversation);
  if c.current_ticket_id is null then return jsonb_build_object('ok', false, 'motivo', 'Sem protocolo aberto'); end if;
  select * into t from public.tickets where id = c.current_ticket_id for update;
  select * into r from public.ticket_status_transitions where from_status = t.status and to_status = p_to;
  if r.from_status is null or not ('ai' = any (r.allowed_actor_kinds)) then
    return jsonb_build_object('ok', false, 'motivo', 'Transição não permitida para a assistente');
  end if;
  if r.requires_reason and nullif(trim(p_reason), '') is null then return jsonb_build_object('ok', false, 'motivo', 'Motivo obrigatório'); end if;
  perform set_config('elb.actor_kind', 'ai', true);
  update public.tickets set status = p_to, resolved_at = case when p_to = 'resolvido' then now() else resolved_at end where id = t.id;
  perform private.ticket_event(t, 'status', t.status, p_to, p_reason);
  return jsonb_build_object('ok', true, 'status', p_to);
end $$;

create or replace function ai_api.request_human(p_conversation uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  c := private.ai_conversation(p_conversation);
  perform private.set_control(c.id, 'human', null, 'ai', left(coalesce(p_reason, 'Encaminhado pela assistente'), 500));
  if c.current_ticket_id is not null then
    perform ai_api.set_ticket_status(c.id, 'atendimento_humano', p_reason);
  end if;
  perform private.notify_roles(c.organization_id, 'conversation.takeover', 'atendimento_humano', 'Conversa aguardando atendente',
    left(p_reason, 200), '/atendimentos?c=' || c.id);
  return jsonb_build_object('ok', true);
end $$;

-- Risco percebido pela IA: mesmo efeito do filtro determinístico (a IA não pode rebaixar depois)
create or replace function ai_api.flag_risk(p_conversation uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v uuid; v_safety text;
begin
  c := private.ai_conversation(p_conversation);
  v := private.conversation_open_ticket(c.id, 'outros', 'SUP', 'Risco identificado no atendimento', p_reason, 'critica', 'ai');
  update public.tickets set priority = 'critica', priority_locked = true, risk_flags = array_append(risk_flags, 'ia') where id = v;
  perform private.ticket_event((select t from public.tickets t where t.id = v), 'risco', null, 'ia', p_reason, '{}'::jsonb);
  perform private.ticket_apply_sla(v);
  if not c.risk_flag then
    select body into v_safety from public.safety_messages where organization_id = c.organization_id;
    if v_safety is not null then perform private.enqueue_outbound(c.id, 'system', v_safety); end if;
  end if;
  update public.conversations set risk_flag = true where id = c.id;
  perform private.set_control(c.id, 'human', null, 'ai', 'Risco: ' || left(p_reason, 300));
  perform private.notify_roles(c.organization_id, 'ticket.priority.unlock', 'risco', 'Risco identificado pela assistente', left(p_reason, 200),
    '/atendimentos?c=' || c.id);
  return jsonb_build_object('ok', true);
end $$;

-- Base técnica para o CLIENTE: só aprovado/publicado e público 'publico' ou 'cliente'
create or replace function ai_api.search_knowledge(p_conversation uuid, p_query text, p_family text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations;
begin
  c := private.ai_conversation(p_conversation);
  return coalesce((
    select jsonb_agg(jsonb_build_object('fonte', s.title, 'versao', s.doc_version, 'pagina', s.page_from, 'tipo', s.source_kind,
                                        'trecho', replace(replace(s.excerpt, '«', ''), '»', ''), 'divergencias_abertas', s.open_discrepancies))
    from public.search_knowledge(c.organization_id, p_query, p_family, null, false, null, 5) s
    where s.approved and s.audience in ('publico', 'cliente')
  ), '[]'::jsonb);
end $$;

-- Resposta da IA: só entra na fila se a conversa ainda está com a IA na MESMA versão de controle
create or replace function ai_api.queue_reply(p_conversation uuid, p_control_version int, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation for update;
  if c.control_mode <> 'ai' or c.control_version <> p_control_version then
    return jsonb_build_object('enfileirada', false, 'motivo', 'controle mudou');
  end if;
  return jsonb_build_object('enfileirada', true, 'message_id', private.enqueue_outbound(c.id, 'ai', left(p_body, 4000)));
end $$;

create or replace function ai_api.log_run(p_conversation uuid, p_message uuid, p_prompt_version uuid, p_provider text, p_model text,
  p_input_tokens int, p_output_tokens int, p_latency_ms int, p_outcome text, p_error text, p_tool_calls jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; c public.conversations;
begin
  c := private.ai_conversation(p_conversation);
  insert into public.ai_runs (organization_id, conversation_id, message_id, prompt_version_id, provider, model, input_tokens, output_tokens,
                              latency_ms, outcome, error)
  values (c.organization_id, c.id, p_message, p_prompt_version, p_provider, p_model, p_input_tokens, p_output_tokens, p_latency_ms,
          p_outcome, left(p_error, 2000))
  returning id into v;
  insert into public.ai_tool_calls (run_id, tool, input, output, ok)
  select v, t ->> 'tool', coalesce(t -> 'input', '{}'::jsonb), t -> 'output', coalesce((t ->> 'ok')::boolean, false)
  from jsonb_array_elements(coalesce(p_tool_calls, '[]'::jsonb)) t;
  return v;
end $$;

-- IA indisponível/não configurada: a conversa vai para a fila humana com o motivo visível (spec §17)
create or replace function ai_api.unavailable(p_conversation uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  c := private.ai_conversation(p_conversation);
  if c.control_mode <> 'ai' then return; end if;
  insert into public.messages (organization_id, conversation_id, direction, author_kind, body, status, is_internal_note)
  values (c.organization_id, c.id, 'out', 'system', 'Assistente virtual indisponível: ' || p_reason || '. Conversa encaminhada para atendimento humano.',
          'sent', true);
  perform private.set_control(c.id, 'human', null, 'system', 'IA indisponível: ' || left(p_reason, 300));
  perform private.notify_roles(c.organization_id, 'conversation.takeover', 'ia_indisponivel', 'Conversa sem assistente virtual',
    p_reason, '/atendimentos?c=' || c.id);
end $$;

create or replace function ai_api.integration_report(p_org uuid, p_kind text, p_status text, p_details jsonb, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  select jobs_api.integration_report(p_org, p_kind, p_status, p_details, p_error);
$$;

create or replace function ai_api.organizations()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.organizations;
$$;

revoke all on all functions in schema ai_api from public, anon, authenticated;
grant execute on all functions in schema ai_api to ai_worker;

-- Avaliação offline de prompt (pnpm eval, no servidor/CI com a chave do provedor). Grava o resultado;
-- ativar a versão continua exigindo uma pessoa com prompt.publish (ai_prompt_activate).
create or replace function jobs_api.eval_record(p_org uuid, p_key text, p_version int, p_model text, p_passed int, p_failed int,
                                                p_critical_failed int, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not exists (select 1 from public.ai_prompt_versions where organization_id = p_org and key = p_key and version = p_version) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.ai_eval_runs (organization_id, prompt_key, prompt_version, model, status, passed, failed, critical_failed, details)
  values (p_org, p_key, p_version, p_model,
          case when p_failed = 0 and p_critical_failed = 0 then 'aprovado' else 'reprovado' end,
          p_passed, p_failed, p_critical_failed, coalesce(p_details, '[]'::jsonb))
  returning id into v;
  return v;
end $$;

create or replace function jobs_api.prompt_version(p_org uuid, p_key text, p_version int default null)
returns table (version int, content text, status text)
language sql stable security definer set search_path = '' as $$
  select v.version, v.content, v.status from public.ai_prompt_versions v
   where v.organization_id = p_org and v.key = p_key
     and (case when p_version is null then v.status = 'ativo' else v.version = p_version end);
$$;
revoke all on function jobs_api.eval_record(uuid, text, int, text, int, int, int, jsonb) from public, anon, authenticated;
revoke all on function jobs_api.prompt_version(uuid, text, int) from public, anon, authenticated;
grant execute on function jobs_api.eval_record(uuid, text, int, text, int, int, int, jsonb) to job_worker;
grant execute on function jobs_api.prompt_version(uuid, text, int) to job_worker;
