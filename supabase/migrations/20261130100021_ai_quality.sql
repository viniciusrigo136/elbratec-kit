-- 0021 · Sugestões internas ao atendente, avaliação das respostas da IA, melhorias com validação humana e indicadores
-- (IA_E_RAG.md §10, ADR-053..055). A IA sugere; quem envia e quem altera procedimentos oficiais é sempre uma pessoa.

select pgmq.create('ai_suggest');
select pgmq.create('ai_suggest_dlq');

alter table public.ai_prompt_versions drop constraint ai_prompt_versions_key_check;
alter table public.ai_prompt_versions add constraint ai_prompt_versions_key_check check (key in (
  'atendimento', 'classificador', 'analise_evidencia', 'relatorio_triagem', 'assistente_tecnico', 'rascunho_conhecimento',
  'resumo_conversa', 'sugestao_atendente'));

-- ---------------------------------------------------------------------------
-- Sugestões ao atendente (nunca enviadas automaticamente)
-- ---------------------------------------------------------------------------
create table public.ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  ticket_id uuid references public.tickets (id) on delete set null,
  trigger_message_id uuid references public.messages (id) on delete set null,
  requested_by uuid references public.profiles (id),
  status text not null default 'gerando' check (status in (
    'gerando', 'pronta', 'usada', 'editada', 'rejeitada', 'substituida', 'erro', 'nao_configurado')),
  content jsonb,
  alerts text[] not null default '{}',
  model text,
  prompt_version_id uuid references public.ai_prompt_versions (id) on delete set null,
  error text,
  final_text text,
  rejection_reason text,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  ready_at timestamptz
);
create index ai_suggestions_conversation on public.ai_suggestions (conversation_id, created_at desc);
create index ai_suggestions_org_time on public.ai_suggestions (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Avaliação de respostas enviadas pela IA (somente inserção; reavaliar = nova linha, vale a mais recente)
-- ---------------------------------------------------------------------------
create table public.ai_response_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  message_id uuid not null references public.messages (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id),
  verdict text not null check (verdict in ('correta', 'parcialmente_correta', 'incorreta')),
  issues text[] not null default '{}' check (issues <@ array['incompleta', 'excessivamente_longa', 'pouco_humanizada',
    'tecnicamente_inadequada', 'procedimento_inseguro', 'encaminhamento_desnecessario', 'informacao_desatualizada']),
  ideal_response text,
  notes text,
  linked_documents jsonb not null default '[]'::jsonb check (jsonb_typeof(linked_documents) = 'array'),
  created_at timestamptz not null default now(),
  check (verdict = 'correta' or nullif(trim(coalesce(ideal_response, notes, '')), '') is not null)
);
create index ai_response_reviews_message on public.ai_response_reviews (message_id, created_at desc);
create trigger append_only before update or delete on public.ai_response_reviews for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Melhorias propostas a partir das avaliações: só valem depois de aprovadas por quem tem alçada
-- ---------------------------------------------------------------------------
create table public.ai_improvements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  review_id uuid references public.ai_response_reviews (id) on delete set null,
  kind text not null check (kind in ('correcao_resposta', 'nova_orientacao', 'alteracao_prompt', 'atualizacao_procedimento', 'nova_solucao')),
  title text not null check (length(trim(title)) >= 3),
  content text not null check (length(trim(content)) >= 5),
  target jsonb not null default '{}'::jsonb,
  status text not null default 'proposta' check (status in ('proposta', 'aprovada', 'rejeitada', 'aplicada')),
  proposed_by uuid not null references public.profiles (id),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text,
  knowledge_article_id uuid references public.knowledge_articles (id) on delete set null,
  applied_ref text,
  created_at timestamptz not null default now()
);
create index ai_improvements_org_status on public.ai_improvements (organization_id, status, created_at desc);
create trigger audit after insert or update on public.ai_improvements for each row execute function private.tg_audit();

alter table public.ai_suggestions enable row level security;
alter table public.ai_response_reviews enable row level security;
alter table public.ai_improvements enable row level security;
alter table public.ai_suggestions force row level security;
alter table public.ai_response_reviews force row level security;
alter table public.ai_improvements force row level security;

-- Sugestões: só a equipe que lê a conversa (o cliente nunca vê)
create policy ai_suggestions_select on public.ai_suggestions for select to authenticated
  using (private.has_permission(organization_id, 'conversation.read'));
create policy ai_response_reviews_select on public.ai_response_reviews for select to authenticated
  using (private.has_permission(organization_id, 'ai.review') or private.has_permission(organization_id, 'ai.config'));
create policy ai_improvements_select on public.ai_improvements for select to authenticated
  using (private.has_permission(organization_id, 'ai.review') or private.has_permission(organization_id, 'ai.config')
         or private.has_permission(organization_id, 'checklist.edit') or private.has_permission(organization_id, 'knowledge.write'));
revoke insert, update, delete on public.ai_suggestions, public.ai_response_reviews, public.ai_improvements from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Geração: mensagem do cliente com atendimento humano, conversa assumida ou pedido do atendente
-- ---------------------------------------------------------------------------
create or replace function private.ai_suggestion_enqueue(p_conversation uuid, p_message uuid, p_requested_by uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v uuid;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then return null; end if;
  -- Só a sugestão mais recente fica em aberto
  update public.ai_suggestions set status = 'substituida' where conversation_id = c.id and status in ('gerando', 'pronta');
  insert into public.ai_suggestions (organization_id, conversation_id, ticket_id, trigger_message_id, requested_by)
  values (c.organization_id, c.id, c.current_ticket_id, p_message, p_requested_by) returning id into v;
  perform pgmq.send('ai_suggest', jsonb_build_object('suggestion_id', v));
  return v;
end $$;

create or replace function private.tg_message_suggest()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  if new.direction = 'in' and new.author_kind = 'customer' then
    select * into c from public.conversations where id = new.conversation_id;
    if c.control_mode = 'human' and not c.risk_flag then
      perform private.ai_suggestion_enqueue(c.id, new.id, null);
    end if;
  end if;
  return null;
end $$;
create trigger ai_suggest after insert on public.messages for each row execute function private.tg_message_suggest();

create or replace function private.tg_conversation_suggest_on_takeover()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.control_mode = 'human' and old.control_mode = 'ai' and not new.risk_flag then
    perform private.ai_suggestion_enqueue(new.id,
      (select m.id from public.messages m where m.conversation_id = new.id and m.direction = 'in' order by m.created_at desc limit 1), null);
  end if;
  return null;
end $$;
create trigger ai_suggest_takeover after update of control_mode on public.conversations
  for each row execute function private.tg_conversation_suggest_on_takeover();

create or replace function public.ai_suggestion_request(p_conversation uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'conversation.reply');
  return private.ai_suggestion_enqueue(c.id,
    (select m.id from public.messages m where m.conversation_id = c.id and m.direction = 'in' order by m.created_at desc limit 1),
    (select auth.uid()));
end $$;

-- Usar (depois de enviar: o banco compara com o texto sugerido) ou rejeitar (motivo obrigatório)
create or replace function public.ai_suggestion_decide(p_suggestion uuid, p_action text, p_final_text text default null, p_reason text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare s public.ai_suggestions; v_status text; v_sug text;
begin
  select * into s from public.ai_suggestions where id = p_suggestion for update;
  if s.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(s.organization_id, 'conversation.reply');
  if s.status not in ('pronta') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_action = 'usar' then
    if nullif(trim(p_final_text), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
    v_sug := s.content ->> 'resposta_sugerida';
    v_status := case when regexp_replace(trim(coalesce(v_sug, '')), '\s+', ' ', 'g') = regexp_replace(trim(p_final_text), '\s+', ' ', 'g')
                     then 'usada' else 'editada' end;
  elsif p_action = 'rejeitar' then
    if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
    v_status := 'rejeitada';
  else
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.ai_suggestions set status = v_status, final_text = nullif(trim(p_final_text), ''), rejection_reason = nullif(trim(p_reason), ''),
         decided_by = (select auth.uid()), decided_at = now()
   where id = s.id;
  return v_status;
end $$;

-- ---------------------------------------------------------------------------
-- ai_api: geração da sugestão (role ai_worker; sem nenhuma ferramenta que aja no atendimento)
-- ---------------------------------------------------------------------------
create or replace function ai_api.suggest_read(p_vt int default 180, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.read_ct, r.message from pgmq.read('ai_suggest', p_vt, p_qty) r;
$$;

create or replace function ai_api.suggest_finish(p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_ok then
    perform pgmq.archive('ai_suggest', p_msg);
  elsif p_dead then
    select message into v_msg from pgmq.q_ai_suggest where msg_id = p_msg;
    perform pgmq.send('ai_suggest_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete('ai_suggest', p_msg);
  end if;
end $$;

-- Contexto completo para a sugestão: o atendente já é da equipe, então vai o contexto do protocolo além do da conversa
create or replace function ai_api.suggestion_context(p_suggestion uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.ai_suggestions; v_prompt jsonb; v_model jsonb;
begin
  select * into s from public.ai_suggestions where id = p_suggestion;
  if s.id is null then return null; end if;
  select jsonb_build_object('id', id, 'versao', version, 'conteudo', content) into v_prompt
    from public.ai_prompt_versions where organization_id = s.organization_id and key = 'sugestao_atendente' and status = 'ativo';
  select jsonb_build_object('provider', provider, 'model', model, 'params', params) into v_model
    from public.ai_model_configs where organization_id = s.organization_id and purpose = 'atendimento' and active;
  return jsonb_build_object(
    'suggestion_id', s.id, 'status', s.status, 'conversation_id', s.conversation_id,
    'conversa', ai_api.context(s.conversation_id),
    'diagnostico', (select jsonb_build_object('categoria', d.category, 'resumo', d.summary, 'hipoteses', d.hypotheses, 'preliminar', d.preliminary)
                      from public.diagnoses d where d.ticket_id = s.ticket_id order by d.revision desc limit 1),
    'prompt', v_prompt, 'modelo', v_model);
end $$;

create or replace function ai_api.suggestion_save(p_suggestion uuid, p_status text, p_content jsonb, p_alerts text[], p_model text,
                                                  p_prompt_version uuid, p_error text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('pronta', 'erro', 'nao_configurado') then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  -- Se o atendente pediu outra nesse meio tempo, esta não sobrescreve
  update public.ai_suggestions set status = p_status, content = p_content, alerts = coalesce(p_alerts, '{}'), model = p_model,
         prompt_version_id = p_prompt_version, error = left(p_error, 500), ready_at = now()
   where id = p_suggestion and status = 'gerando';
end $$;

revoke all on function ai_api.suggest_read(int, int), ai_api.suggest_finish(bigint, boolean, text, boolean),
  ai_api.suggestion_context(uuid), ai_api.suggestion_save(uuid, text, jsonb, text[], text, uuid, text) from public, anon, authenticated;
grant execute on function ai_api.suggest_read(int, int), ai_api.suggest_finish(bigint, boolean, text, boolean),
  ai_api.suggestion_context(uuid), ai_api.suggestion_save(uuid, text, jsonb, text[], text, uuid, text) to ai_worker;

-- ---------------------------------------------------------------------------
-- Avaliação e melhorias
-- ---------------------------------------------------------------------------
create or replace function public.ai_response_review(p_message uuid, p_verdict text, p_issues text[], p_ideal text, p_notes text,
                                                     p_documents jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare m public.messages; v uuid;
begin
  select * into m from public.messages where id = p_message;
  if m.id is null or m.author_kind <> 'ai' or m.direction <> 'out' then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(m.organization_id, 'ai.review');
  if p_verdict <> 'correta' and nullif(trim(coalesce(p_ideal, '') || coalesce(p_notes, '')), '') is null then
    raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001';
  end if;
  insert into public.ai_response_reviews (organization_id, message_id, conversation_id, reviewer_id, verdict, issues, ideal_response, notes, linked_documents)
  values (m.organization_id, m.id, m.conversation_id, (select auth.uid()), p_verdict, coalesce(p_issues, '{}'),
          nullif(trim(p_ideal), ''), nullif(trim(p_notes), ''), coalesce(p_documents, '[]'::jsonb))
  returning id into v;
  -- Procedimento inseguro avisa quem responde pela IA
  if 'procedimento_inseguro' = any (coalesce(p_issues, '{}')) then
    perform private.notify_roles(m.organization_id, 'ai.config', 'ia_qualidade', 'Resposta da IA com procedimento inseguro',
      left(m.body, 160), '/configuracoes/ia/avaliacoes');
  end if;
  return v;
end $$;

create or replace function public.ai_improvement_propose(p_org uuid, p_review uuid, p_kind text, p_title text, p_content text,
                                                         p_target jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.require_permission(p_org, 'ai.review');
  if p_review is not null and not exists (select 1 from public.ai_response_reviews where id = p_review and organization_id = p_org) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.ai_improvements (organization_id, review_id, kind, title, content, target, proposed_by)
  values (p_org, p_review, p_kind, trim(p_title), trim(p_content), coalesce(p_target, '{}'::jsonb), (select auth.uid()))
  returning id into v;
  return v;
end $$;

-- Aprovar: correções, orientações e soluções viram ARTIGO EM RASCUNHO na base (publicar continua com knowledge.publish);
-- alteração de prompt e de procedimento ficam aprovadas para quem edita prompt/checklist aplicar com nova versão.
create or replace function public.ai_improvement_decide(p_improvement uuid, p_approve boolean, p_note text, p_audience text default 'tecnico')
returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.ai_improvements; v_article uuid; v_slug text;
begin
  select * into i from public.ai_improvements where id = p_improvement for update;
  if i.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(i.organization_id, 'ai.review');
  if i.status <> 'proposta' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if nullif(trim(p_note), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if p_audience not in ('publico', 'cliente', 'tecnico', 'interno') then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if p_approve and i.kind in ('correcao_resposta', 'nova_orientacao', 'nova_solucao') then
    v_slug := left(regexp_replace(lower(private.f_unaccent(i.title)), '[^a-z0-9]+', '-', 'g'), 60) || '-' || left(i.id::text, 6);
    insert into public.knowledge_articles (organization_id, slug, kind, audience, status, current_version, created_by)
    values (i.organization_id, trim(both '-' from v_slug),
            case i.kind when 'nova_solucao' then 'caso_resolvido' when 'nova_orientacao' then 'procedimento' else 'faq' end,
            p_audience, 'rascunho', 1, (select auth.uid()))
    returning id into v_article;
    insert into public.knowledge_versions (organization_id, article_id, version, title, body_md, structured, change_note, author_id)
    values (i.organization_id, v_article, 1, i.title, i.content,
            jsonb_build_object('origem', 'avaliacao_ia', 'melhoria_id', i.id, 'tipo', i.kind),
            'Criado a partir da avaliação de resposta da IA (aguarda revisão e publicação)', (select auth.uid()));
  end if;
  update public.ai_improvements set status = case when p_approve then 'aprovada' else 'rejeitada' end, decided_by = (select auth.uid()),
         decided_at = now(), decision_note = trim(p_note), knowledge_article_id = v_article
   where id = i.id;
  return v_article;
end $$;

-- Quem aplica a alteração (nova versão de prompt/checklist ou publicação do artigo) registra a referência
create or replace function public.ai_improvement_mark_applied(p_improvement uuid, p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.ai_improvements;
begin
  select * into i from public.ai_improvements where id = p_improvement for update;
  if i.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(i.organization_id, case i.kind when 'alteracao_prompt' then 'ai.config'
    when 'atualizacao_procedimento' then 'checklist.edit' else 'knowledge.write' end);
  if i.status <> 'aprovada' or nullif(trim(p_ref), '') is null then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.ai_improvements set status = 'aplicada', applied_ref = trim(p_ref) where id = i.id;
end $$;

-- ---------------------------------------------------------------------------
-- Indicadores de qualidade (período informado)
-- ---------------------------------------------------------------------------
create or replace function public.ai_quality_metrics(p_org uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (private.has_permission(p_org, 'ai.review') or private.has_permission(p_org, 'ai.config') or private.has_permission(p_org, 'report.read')) then
    raise exception 'ELB_FORBIDDEN' using errcode = 'P0001';
  end if;
  with ai_msgs as (
    select m.id, m.conversation_id from public.messages m
     where m.organization_id = p_org and m.author_kind = 'ai' and m.direction = 'out' and m.status <> 'cancelled'
       and m.created_at >= p_from and m.created_at < p_to),
  last_review as (
    select distinct on (r.message_id) r.message_id, r.verdict, r.issues from public.ai_response_reviews r
     where r.message_id in (select id from ai_msgs) order by r.message_id, r.created_at desc),
  ai_convs as (select distinct conversation_id from ai_msgs),
  handed as (
    select distinct e.conversation_id from public.conversation_control_events e
     where e.conversation_id in (select conversation_id from ai_convs) and e.to_mode = 'human' and e.at >= p_from and e.at < p_to),
  ai_tickets as (
    select distinct c.current_ticket_id as id, c.id as conversation_id from public.conversations c
     where c.id in (select conversation_id from ai_convs) and c.current_ticket_id is not null),
  resolved as (
    select t.id, at.conversation_id from public.tickets t join ai_tickets at on at.id = t.id
     where t.status in ('resolvido', 'encerrado')),
  autonomous as (
    select r.id from resolved r
     where not exists (select 1 from public.messages m where m.conversation_id = r.conversation_id and m.author_kind = 'human' and not m.is_internal_note)
       and r.conversation_id not in (select conversation_id from handed)),
  sugg as (
    select status from public.ai_suggestions where organization_id = p_org and created_at >= p_from and created_at < p_to),
  searches as (
    select lower(trim(tc.input ->> 'consulta')) as q, count(*) as n
      from public.ai_tool_calls tc join public.ai_runs ru on ru.id = tc.run_id
     where ru.organization_id = p_org and ru.created_at >= p_from and ru.created_at < p_to
       and tc.tool = 'buscar_base_tecnica' and coalesce(jsonb_array_length(case jsonb_typeof(tc.output) when 'array' then tc.output else '[]'::jsonb end), 0) = 0
     group by 1 order by 2 desc limit 15),
  problems as (
    select d.name as setor, coalesce(dg.category, 'sem_diagnostico') as categoria, count(distinct t.id) as n
      from public.tickets t join public.departments d on d.id = t.department_id
      left join lateral (select x.category from public.diagnoses x where x.ticket_id = t.id order by x.revision desc limit 1) dg on true
     where t.organization_id = p_org and t.created_at >= p_from and t.created_at < p_to
     group by 1, 2 having count(distinct t.id) >= 2 order by 3 desc limit 10),
  failing_steps as (
    select cv.definition ->> 'code' as checklist, cr.item_code as item, count(*) as n
      from public.checklist_results cr join public.checklist_runs ru on ru.id = cr.run_id
      join public.checklist_versions cv on cv.id = ru.version_id
     where ru.organization_id = p_org and cr.result = 'reprovado' and cr.recorded_at >= p_from and cr.recorded_at < p_to
     group by 1, 2 order by 3 desc limit 10),
  issue_counts as (
    select i as problema, count(*) as n from last_review, unnest(issues) i group by 1 order by 2 desc)
  select jsonb_build_object(
    'periodo', jsonb_build_object('de', p_from, 'ate', p_to),
    'respostas_ia', (select count(*) from ai_msgs),
    'avaliadas', (select count(*) from last_review),
    'corretas', (select count(*) from last_review where verdict = 'correta'),
    'parcialmente_corretas', (select count(*) from last_review where verdict = 'parcialmente_correta'),
    'incorretas', (select count(*) from last_review where verdict = 'incorreta'),
    'conversas_com_ia', (select count(*) from ai_convs),
    'transferidas_para_humano', (select count(*) from handed),
    'protocolos_resolvidos_com_ia', (select count(*) from resolved),
    'resolvidos_sem_humano', (select count(*) from autonomous),
    'sugestoes', (select count(*) from sugg),
    'sugestoes_aceitas', (select count(*) from sugg where status in ('usada', 'editada')),
    'sugestoes_editadas', (select count(*) from sugg where status = 'editada'),
    'sugestoes_rejeitadas', (select count(*) from sugg where status = 'rejeitada'),
    'problemas_por_tipo', coalesce((select jsonb_agg(jsonb_build_object('problema', problema, 'n', n)) from issue_counts), '[]'::jsonb),
    'problemas_recorrentes', coalesce((select jsonb_agg(jsonb_build_object('setor', setor, 'categoria', categoria, 'n', n)) from problems), '[]'::jsonb),
    'passos_que_mais_falham', coalesce((select jsonb_agg(jsonb_build_object('checklist', checklist, 'item', item, 'n', n)) from failing_steps), '[]'::jsonb),
    'assuntos_sem_conhecimento', coalesce((select jsonb_agg(jsonb_build_object('consulta', q, 'n', n)) from searches), '[]'::jsonb),
    'melhorias_pendentes', (select count(*) from public.ai_improvements where organization_id = p_org and status = 'proposta'))
  into v;
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.ai_suggestion_request(uuid)', 'public.ai_suggestion_decide(uuid, text, text, text)',
    'public.ai_response_review(uuid, text, text[], text, text, jsonb)', 'public.ai_improvement_propose(uuid, uuid, text, text, text, jsonb)',
    'public.ai_improvement_decide(uuid, boolean, text, text)', 'public.ai_improvement_mark_applied(uuid, text)',
    'public.ai_quality_metrics(uuid, timestamptz, timestamptz)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
