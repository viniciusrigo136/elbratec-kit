-- 0024 · SLA completo: alertas 50/80/100 %, violação e escalonamento pela cadeia do setor, prazos legais com alertas em
-- dias (sem pausa, sem reinício), fila "Decisões de hoje" e automações com histórico, pausa e limites
-- (GARANTIAS_E_SLA.md §5). O relógio é o worker chamando jobs_api.sla_tick() a cada minuto.

alter table public.departments add column escalation_chain uuid[] not null default '{}';

alter table public.ticket_deadlines add column alerted_levels int[] not null default '{}';
alter table public.ticket_deadlines add column escalated_to uuid references public.profiles (id);
alter table public.ticket_deadlines add column escalated_at timestamptz;

-- O guarda de prazo legal (0008) continua valendo: datas e pausa imutáveis; só alertas/violação/cumprimento mudam.

-- ---------------------------------------------------------------------------
-- Automações
-- ---------------------------------------------------------------------------
create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null,
  name text not null,
  kind text not null check (kind in ('lembrete_pendencia', 'escalonamento_critico')),
  -- lembrete_pendencia: {"horas_sem_resposta":24,"mensagem":"..."}; escalonamento_critico: {"minutos_sem_acao":15}
  params jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  active boolean not null default false,
  max_runs_per_ticket int not null default 3 check (max_runs_per_ticket between 1 and 20),
  min_interval_minutes int not null default 1440 check (min_interval_minutes >= 5),
  paused_reason text,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.automation_runs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  rule_id uuid not null references public.automation_rules (id) on delete restrict,
  ticket_id uuid references public.tickets (id) on delete set null,
  idempotency_key text not null unique,
  status text not null check (status in ('executada', 'ignorada', 'falha')),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index automation_runs_rule_time on public.automation_runs (rule_id, created_at desc);
create index automation_runs_ticket on public.automation_runs (ticket_id, rule_id, created_at desc);
create trigger append_only before update or delete on public.automation_runs for each row execute function private.tg_append_only();

create trigger set_updated_at before update on public.automation_rules for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.automation_rules for each row execute function private.tg_audit();

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_rules force row level security;
alter table public.automation_runs force row level security;
create policy automation_rules_select on public.automation_rules for select to authenticated
  using (private.has_permission(organization_id, 'automation.manage') or private.has_permission(organization_id, 'sla.manage'));
create policy automation_runs_select on public.automation_runs for select to authenticated
  using (private.has_permission(organization_id, 'automation.manage') or private.has_permission(organization_id, 'sla.manage'));
revoke insert, update, delete on public.automation_rules, public.automation_runs from authenticated;

create or replace function private.default_automation_rules(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  -- Nascem pausadas: enviar lembrete ao cliente é decisão do gestor
  insert into public.automation_rules (organization_id, code, name, kind, params, active, max_runs_per_ticket, min_interval_minutes, paused_reason)
  values
    (p_org, 'lembrete_pendencia', 'Lembrete de pendência ao cliente', 'lembrete_pendencia',
     jsonb_build_object('horas_sem_resposta', 24,
       'mensagem', 'Olá! Ainda precisamos das informações pedidas para continuar o atendimento do seu protocolo. Se tiver alguma dificuldade, é só responder por aqui.'),
     false, 3, 1440, 'Aguardando aprovação do gestor'),
    (p_org, 'escalonamento_critico', 'Escalonamento de caso crítico sem ação', 'escalonamento_critico',
     jsonb_build_object('minutos_sem_acao', 15), true, 3, 15, null)
  on conflict (organization_id, code) do nothing;
$$;

select private.default_automation_rules(id) from public.organizations;

create or replace function private.tg_org_automation_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.default_automation_rules(new.id);
  return new;
end $$;
create trigger automation_defaults after insert on public.organizations for each row execute function private.tg_org_automation_defaults();

create or replace function public.automation_rule_update(p_rule uuid, p_active boolean, p_params jsonb, p_max_runs int,
                                                         p_min_interval int, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.automation_rules;
begin
  select * into r from public.automation_rules where id = p_rule for update;
  if r.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(r.organization_id, 'automation.manage');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_params, r.params)) <> 'object' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if r.kind = 'lembrete_pendencia' and (
       nullif(trim(coalesce(p_params, r.params) ->> 'mensagem'), '') is null
       or coalesce((coalesce(p_params, r.params) ->> 'horas_sem_resposta')::int, 0) < 1) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  if r.kind = 'escalonamento_critico' and coalesce((coalesce(p_params, r.params) ->> 'minutos_sem_acao')::int, 0) < 1 then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.automation_rules
     set active = coalesce(p_active, active), params = coalesce(p_params, params),
         max_runs_per_ticket = coalesce(p_max_runs, max_runs_per_ticket), min_interval_minutes = coalesce(p_min_interval, min_interval_minutes),
         paused_reason = case when coalesce(p_active, active) then null else trim(p_reason) end,
         updated_by = (select auth.uid())
   where id = r.id;
end $$;

create or replace function public.department_set_escalation(p_department uuid, p_chain uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare d public.departments;
begin
  select * into d from public.departments where id = p_department;
  if d.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(d.organization_id, 'sla.manage');
  if exists (select 1 from unnest(coalesce(p_chain, '{}')) p
              where not exists (select 1 from public.memberships m where m.organization_id = d.organization_id and m.profile_id = p and m.active)) then
    raise exception 'ELB_INVALID_ASSIGNEE' using errcode = 'P0001';
  end if;
  update public.departments set escalation_chain = coalesce(p_chain, '{}') where id = d.id;
end $$;

-- ---------------------------------------------------------------------------
-- Relógio do SLA
-- ---------------------------------------------------------------------------
-- Próxima pessoa da cadeia (pula quem já recebeu); sem cadeia → quem atribui protocolos no setor
create or replace function private.escalation_target(p_ticket public.tickets, p_after uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select c.p from public.departments d, unnest(d.escalation_chain) with ordinality c (p, ord)
      where d.id = p_ticket.department_id
        and c.p is distinct from p_ticket.assigned_to
        and (p_after is null or c.ord > (select c2.ord from unnest(d.escalation_chain) with ordinality c2 (p, ord) where c2.p = p_after))
      order by c.ord limit 1),
    null);
$$;

create or replace function private.deadline_notify(p_ticket public.tickets, p_recipient uuid, p_type text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is not null then
    insert into public.notifications (organization_id, recipient_id, type, title, body, link)
    values (p_ticket.organization_id, p_recipient, p_type, p_title, p_body, '/protocolos/' || p_ticket.id);
  else
    perform private.notify_roles(p_ticket.organization_id, 'ticket.assign', p_type, p_title, p_body, '/protocolos/' || p_ticket.id);
  end if;
end $$;

create or replace function jobs_api.sla_tick(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d record; t public.tickets; r public.automation_rules;
  v_pct numeric; v_level int; v_days_left int; v_alert_days int[]; v_target uuid;
  n_alerts int := 0; n_breaches int := 0; n_escalations int := 0; n_legal int := 0; n_auto int := 0;
  v_key text; v_conv record; v_runs int; v_last timestamptz; v_msg uuid;
begin
  perform set_config('elb.actor_kind', 'system', true);

  -- 1) Metas internas: 50 % / 80 % / 100 %
  for d in
    select dl.* from public.ticket_deadlines dl join public.tickets tk on tk.id = dl.ticket_id
     where dl.kind = 'interno' and dl.met_at is null and dl.breached_at is null and not dl.paused
       and tk.status not in ('resolvido', 'encerrado') and dl.due_at > dl.starts_at
     for update of dl skip locked
  loop
    select * into t from public.tickets where id = d.ticket_id;
    v_pct := extract(epoch from (p_now - d.starts_at)) / nullif(extract(epoch from (d.due_at - d.starts_at)), 0) * 100;
    v_level := case when v_pct >= 100 then 100 when v_pct >= 80 then 80 when v_pct >= 50 then 50 else 0 end;
    continue when v_level = 0 or v_level = any (d.alerted_levels);
    if v_level < 100 then
      update public.ticket_deadlines set alerted_levels = alerted_levels || v_level where id = d.id;
      perform private.deadline_notify(t, t.assigned_to, 'prazo', format('%s: %s%% do prazo "%s"', t.protocol_number, v_level, d.label),
        'Vence em ' || to_char(d.due_at at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'));
      n_alerts := n_alerts + 1;
    else
      v_target := private.escalation_target(t, null);
      update public.ticket_deadlines set alerted_levels = alerted_levels || 100, breached_at = p_now,
             escalated_to = v_target, escalated_at = case when v_target is null then null else p_now end
       where id = d.id;
      perform private.ticket_event(t, 'escalonamento', d.milestone, 'violado', 'Prazo interno vencido',
                                   jsonb_build_object('deadline_id', d.id, 'escalado_para', v_target));
      perform private.deadline_notify(t, t.assigned_to, 'prazo', format('%s: prazo "%s" vencido', t.protocol_number, d.label), t.title);
      perform private.deadline_notify(t, v_target, 'escalonamento', format('Escalonado para você: %s', t.protocol_number),
                                      format('Prazo "%s" vencido', d.label));
      n_breaches := n_breaches + 1;
      if v_target is not null then n_escalations := n_escalations + 1; end if;
    end if;
  end loop;

  -- 2) Prazos legais: alertas por dias restantes (política legal aprovada ou 10/5/2), violação registrada. Nunca pausados.
  for d in
    select dl.* from public.ticket_deadlines dl
     where dl.kind = 'legal' and dl.met_at is null and dl.breached_at is null
     for update of dl skip locked
  loop
    select * into t from public.tickets where id = d.ticket_id;
    select coalesce(array(select jsonb_array_elements_text(wp.conditions -> 'alertas_dias')::int), '{10,5,2}') into v_alert_days
      from public.warranty_claims c join public.warranty_policies wp on wp.id = c.legal_policy_id
     where c.ticket_id = d.ticket_id order by c.created_at desc limit 1;
    v_alert_days := coalesce(v_alert_days, '{10,5,2}');
    v_days_left := ceil(extract(epoch from (d.due_at - p_now)) / 86400)::int;
    if p_now >= d.due_at then
      update public.ticket_deadlines set breached_at = p_now, alerted_levels = alerted_levels || 0 where id = d.id;
      perform private.ticket_event(t, 'escalonamento', d.milestone, 'violado', 'Prazo legal vencido', jsonb_build_object('deadline_id', d.id, 'kind', 'legal'));
      perform private.notify_roles(t.organization_id, 'warranty.decide', 'prazo', 'Prazo LEGAL vencido: ' || t.protocol_number, d.label,
                                   '/protocolos/' || t.id);
      n_legal := n_legal + 1;
    else
      select min(a) into v_level from unnest(v_alert_days) a where v_days_left <= a and not (a = any (d.alerted_levels));
      if v_level is not null then
        update public.ticket_deadlines set alerted_levels = alerted_levels || array(select a from unnest(v_alert_days) a where a >= v_level)
         where id = d.id;
        perform private.notify_roles(t.organization_id, 'warranty.decide', 'prazo',
          format('Prazo legal: %s dia(s) — %s', greatest(v_days_left, 0), t.protocol_number), d.label, '/protocolos/' || t.id);
        n_legal := n_legal + 1;
      end if;
    end if;
  end loop;

  -- 3) Automações ativas (com limite por protocolo, intervalo mínimo e chave idempotente)
  for r in select * from public.automation_rules where active loop
    if r.kind = 'escalonamento_critico' then
      for t in
        select tk.* from public.tickets tk
         where tk.organization_id = r.organization_id and tk.priority = 'critica' and tk.status not in ('resolvido', 'encerrado')
           and tk.created_at <= p_now - make_interval(mins => (r.params ->> 'minutos_sem_acao')::int)
           -- "ação" = qualquer evento humano no protocolo depois da abertura
           and not exists (select 1 from public.ticket_events e where e.ticket_id = tk.id and e.actor_kind = 'human' and e.type <> 'aberto')
      loop
        select count(*), max(created_at) into v_runs, v_last from public.automation_runs
         where rule_id = r.id and ticket_id = t.id and status = 'executada';
        continue when v_runs >= r.max_runs_per_ticket or (v_last is not null and v_last > p_now - make_interval(mins => r.min_interval_minutes));
        v_target := private.escalation_target(t, (select (result ->> 'escalado_para')::uuid from public.automation_runs
                                                   where rule_id = r.id and ticket_id = t.id and status = 'executada' order by created_at desc limit 1));
        v_key := format('%s:%s:%s', r.id, t.id, v_runs + 1);
        insert into public.automation_runs (organization_id, rule_id, ticket_id, idempotency_key, status, result, created_at)
        values (r.organization_id, r.id, t.id, v_key, 'executada', jsonb_build_object('escalado_para', v_target), p_now)
        on conflict (idempotency_key) do nothing;
        if found then
          perform private.ticket_event(t, 'automacao', null, r.code, 'Crítico sem ação humana', jsonb_build_object('escalado_para', v_target));
          perform private.deadline_notify(t, v_target, 'escalonamento', 'CRÍTICO sem ação: ' || t.protocol_number, t.title);
          n_auto := n_auto + 1;
        end if;
      end loop;
    elsif r.kind = 'lembrete_pendencia' then
      for v_conv in
        select tk.id as ticket_id, c.id as conversation_id, c.control_mode
          from public.tickets tk
          join public.ticket_statuses s on s.code = tk.status and s.waits_customer
          join public.conversations c on c.current_ticket_id = tk.id
         where tk.organization_id = r.organization_id
           and exists (select 1 from public.evidence_requests er where er.ticket_id = tk.id and er.status = 'aberta')
           and not exists (select 1 from public.messages m where m.conversation_id = c.id and m.direction = 'in'
                             and m.created_at > p_now - make_interval(hours => (r.params ->> 'horas_sem_resposta')::int))
           and not exists (select 1 from public.messages m where m.conversation_id = c.id
                             and m.created_at > p_now - make_interval(hours => (r.params ->> 'horas_sem_resposta')::int))
      loop
        select * into t from public.tickets where id = v_conv.ticket_id;
        select count(*), max(created_at) into v_runs, v_last from public.automation_runs
         where rule_id = r.id and ticket_id = t.id and status = 'executada';
        continue when v_runs >= r.max_runs_per_ticket or (v_last is not null and v_last > p_now - make_interval(mins => r.min_interval_minutes));
        v_key := format('%s:%s:%s', r.id, t.id, v_runs + 1);
        -- Conversa com pessoa: o lembrete não sai (quem atende decide); fica registrado como ignorado
        if v_conv.control_mode <> 'ai' then
          insert into public.automation_runs (organization_id, rule_id, ticket_id, idempotency_key, status, result, created_at)
          values (r.organization_id, r.id, t.id, v_key || ':humano', 'ignorada', jsonb_build_object('motivo', 'conversa sob atendimento humano'), p_now)
          on conflict (idempotency_key) do nothing;
          continue;
        end if;
        insert into public.automation_runs (organization_id, rule_id, ticket_id, idempotency_key, status, result, created_at)
        values (r.organization_id, r.id, t.id, v_key, 'executada', '{}'::jsonb, p_now)
        on conflict (idempotency_key) do nothing;
        if found then
          v_msg := private.enqueue_outbound(v_conv.conversation_id, 'system', r.params ->> 'mensagem');
          perform private.ticket_event(t, 'automacao', null, r.code, 'Lembrete de pendência enviado', jsonb_build_object('message_id', v_msg));
          n_auto := n_auto + 1;
        end if;
      end loop;
    end if;
  end loop;

  perform set_config('elb.actor_kind', '', true); -- não vaza "system" para o resto da transação
  return jsonb_build_object('alertas', n_alerts, 'violacoes', n_breaches, 'escalonamentos', n_escalations, 'legais', n_legal, 'automacoes', n_auto);
end $$;
revoke all on function jobs_api.sla_tick(timestamptz) from public, anon, authenticated;
grant execute on function jobs_api.sla_tick(timestamptz) to job_worker;
revoke all on function private.escalation_target(public.tickets, uuid), private.deadline_notify(public.tickets, uuid, text, text, text),
  private.default_automation_rules(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fila "Decisões de hoje": marco decisao_mesmo_dia aberto vencendo até o fim do dia (ou já vencido)
-- ---------------------------------------------------------------------------
create or replace function public.decisions_today(p_org uuid)
returns table (
  ticket_id uuid, protocol_number text, title text, priority text, status text, department text, assigned_to uuid, assignee_name text,
  due_at timestamptz, pct numeric, breached boolean, escalated_to uuid, claim_status text, has_review boolean
) language sql stable security definer set search_path = '' as $$
  select t.id, t.protocol_number, t.title, t.priority, t.status, dp.name, t.assigned_to, p.full_name,
         dl.due_at,
         round(least(greatest(extract(epoch from (now() - dl.starts_at)) / nullif(extract(epoch from (dl.due_at - dl.starts_at)), 0) * 100, 0), 999), 0),
         dl.breached_at is not null, dl.escalated_to,
         (select c.coverage_status from public.warranty_claims c where c.ticket_id = t.id order by c.created_at desc limit 1),
         exists (select 1 from public.technical_reviews r where r.ticket_id = t.id)
    from public.ticket_deadlines dl
    join public.tickets t on t.id = dl.ticket_id
    join public.departments dp on dp.id = t.department_id
    left join public.profiles p on p.id = t.assigned_to
   where dl.organization_id = p_org and dl.kind = 'interno' and dl.milestone = 'decisao_mesmo_dia' and dl.met_at is null
     and t.status not in ('resolvido', 'encerrado')
     and (dl.due_at at time zone 'America/Sao_Paulo')::date <= (now() at time zone 'America/Sao_Paulo')::date
     and private.is_member(p_org) and private.staff_can_see_ticket_id(t.id)
   order by case t.priority when 'critica' then 0 when 'alta' then 1 when 'normal' then 2 else 3 end, dl.due_at;
$$;

-- Painel de SLA: prazos abertos e violados no período (internos e legais separados)
create or replace function public.sla_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'ticket.read');
  return jsonb_build_object(
    'internos_abertos', (select count(*) from public.ticket_deadlines dl join public.tickets t on t.id = dl.ticket_id
                          where dl.organization_id = p_org and dl.kind = 'interno' and dl.met_at is null and t.status not in ('resolvido', 'encerrado')),
    'internos_violados', (select count(*) from public.ticket_deadlines dl join public.tickets t on t.id = dl.ticket_id
                           where dl.organization_id = p_org and dl.kind = 'interno' and dl.met_at is null and dl.breached_at is not null
                             and t.status not in ('resolvido', 'encerrado')),
    'legais_abertos', (select count(*) from public.ticket_deadlines where organization_id = p_org and kind = 'legal' and met_at is null),
    'legais_violados', (select count(*) from public.ticket_deadlines where organization_id = p_org and kind = 'legal' and met_at is null and breached_at is not null),
    'decisoes_mesmo_dia_30d', (select jsonb_build_object(
        'base', count(*), 'no_prazo', count(*) filter (where met_at is not null and met_at <= due_at))
        from public.ticket_deadlines where organization_id = p_org and milestone = 'decisao_mesmo_dia' and created_at > now() - interval '30 days'));
end $$;

revoke all on function public.automation_rule_update(uuid, boolean, jsonb, int, int, text), public.department_set_escalation(uuid, uuid[]),
  public.decisions_today(uuid), public.sla_overview(uuid) from public, anon;
grant execute on function public.automation_rule_update(uuid, boolean, jsonb, int, int, text), public.department_set_escalation(uuid, uuid[]),
  public.decisions_today(uuid), public.sla_overview(uuid) to authenticated;
