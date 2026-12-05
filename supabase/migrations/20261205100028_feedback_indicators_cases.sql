-- 0028 · CSAT, indicadores com as definições de GARANTIAS_E_SLA.md §6 (calculados no banco, com a base de cada taxa)
-- e ciclo caso resolvido → artigo em rascunho → publicação versionada humana (CA-18).

-- ---------------------------------------------------------------------------
-- CSAT
-- ---------------------------------------------------------------------------
create table public.customer_feedback (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null unique references public.tickets (id) on delete restrict,
  score int not null check (score between 1 and 5),
  comment text check (comment is null or length(comment) <= 2000),
  channel text not null check (channel in ('portal', 'whatsapp', 'telefone', 'email')),
  respondent_id uuid references public.profiles (id),
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index customer_feedback_org_time on public.customer_feedback (organization_id, created_at desc);
create trigger append_only before update or delete on public.customer_feedback for each row execute function private.tg_append_only();
create trigger audit after insert on public.customer_feedback for each row execute function private.tg_audit();
alter table public.customer_feedback enable row level security;
alter table public.customer_feedback force row level security;
create policy customer_feedback_select on public.customer_feedback for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id) or respondent_id = (select auth.uid()));
revoke insert, update, delete on public.customer_feedback from authenticated;

-- Cliente avalia o próprio protocolo depois de resolvido (uma vez)
create or replace function public.portal_feedback_submit(p_ticket uuid, p_score int, p_comment text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null or t.customer_id is null or not private.is_customer_of(t.customer_id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if t.status not in ('resolvido', 'encerrado') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if exists (select 1 from public.customer_feedback where ticket_id = t.id) then raise exception 'ELB_ALREADY_RATED' using errcode = 'P0001'; end if;
  insert into public.customer_feedback (organization_id, ticket_id, score, comment, channel, respondent_id)
  values (t.organization_id, t.id, p_score, nullif(trim(p_comment), ''), 'portal', (select auth.uid()))
  returning id into v;
  return v;
end $$;

-- Equipe registra a avaliação recebida por outro canal (telefone, WhatsApp, e-mail)
create or replace function public.feedback_register(p_ticket uuid, p_score int, p_channel text, p_comment text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'ticket.write');
  if t.status not in ('resolvido', 'encerrado') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_channel = 'portal' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if exists (select 1 from public.customer_feedback where ticket_id = t.id) then raise exception 'ELB_ALREADY_RATED' using errcode = 'P0001'; end if;
  insert into public.customer_feedback (organization_id, ticket_id, score, comment, channel, recorded_by)
  values (t.organization_id, t.id, p_score, nullif(trim(p_comment), ''), p_channel, (select auth.uid()))
  returning id into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Horas úteis entre dois instantes (calendário padrão da organização)
-- ---------------------------------------------------------------------------
create or replace function private.business_minutes_between(p_start timestamptz, p_end timestamptz, p_calendar uuid)
returns int language plpgsql stable security definer set search_path = '' as $$
declare v_cal public.business_calendars; d date; v_open timestamp; v_close timestamp; a timestamp; b timestamp; total numeric := 0; i int := 0;
begin
  if p_start is null or p_end is null or p_end <= p_start then return 0; end if;
  select * into v_cal from public.business_calendars where id = p_calendar;
  if v_cal.id is null then return null; end if;
  a := p_start at time zone v_cal.timezone;
  b := p_end at time zone v_cal.timezone;
  d := a::date;
  while d <= b::date loop
    i := i + 1;
    exit when i > 800;
    if private.is_business_day(d, v_cal) then
      v_open := d + (v_cal.work_hours -> extract(isodow from d)::text ->> 0)::time;
      v_close := d + (v_cal.work_hours -> extract(isodow from d)::text ->> 1)::time;
      total := total + greatest(0, extract(epoch from (least(v_close, b) - greatest(v_open, a))) / 60);
    end if;
    d := d + 1;
  end loop;
  return floor(total)::int;
end $$;

-- ---------------------------------------------------------------------------
-- Indicadores do período [p_from, p_to). Cada taxa vem com numerador e base; nada é estimado.
-- ---------------------------------------------------------------------------
create or replace function public.indicators(p_org uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cal uuid; r jsonb;
begin
  perform private.require_permission(p_org, 'report.read');
  if p_to <= p_from or p_to - p_from > interval '400 days' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  select id into v_cal from public.business_calendars where organization_id = p_org and is_default;

  with
  abertos as (
    select t.* from public.tickets t where t.organization_id = p_org and t.created_at >= p_from and t.created_at < p_to),
  encerrados as (
    select t.* from public.tickets t
     where t.organization_id = p_org and t.status in ('resolvido', 'encerrado')
       and coalesce(t.resolved_at, t.closed_at) >= p_from and coalesce(t.resolved_at, t.closed_at) < p_to),
  -- Resolvido pela IA: sem mensagem humana, sem parecer/decisão, e confirmação explícita do cliente
  -- (mensagem do cliente depois de o protocolo entrar em "aguardando confirmação")
  ia as (
    select e.id from encerrados e
     where e.status = 'resolvido'
       and not exists (select 1 from public.ticket_messages tm join public.messages m on m.id = tm.message_id
                        where tm.ticket_id = e.id and m.direction = 'out' and m.author_kind = 'human' and not m.is_internal_note)
       and not exists (select 1 from public.technical_reviews tr where tr.ticket_id = e.id)
       and not exists (select 1 from public.decisions d where d.ticket_id = e.id)
       and exists (select 1 from public.ticket_events ev
                    join public.ticket_messages tm on tm.ticket_id = ev.ticket_id
                    join public.messages m on m.id = tm.message_id
                    where ev.ticket_id = e.id and ev.type = 'status' and ev.to_value = 'aguardando_confirmacao'
                      and m.direction = 'in' and m.author_kind = 'customer' and m.created_at > ev.occurred_at
                      and m.created_at <= coalesce(e.resolved_at, e.closed_at))),
  transferidos as (
    select a.id from abertos a
     where exists (select 1 from public.ticket_events ev where ev.ticket_id = a.id and ev.type = 'status' and ev.to_value = 'atendimento_humano')),
  primeira as (
    select a.id, a.first_manifestation_at as ini,
           (select min(m.created_at) from public.ticket_messages tm join public.messages m on m.id = tm.message_id
             where tm.ticket_id = a.id and m.direction = 'out' and not m.is_internal_note and m.status <> 'cancelled'
               and m.created_at >= a.first_manifestation_at) as fim
      from abertos a where a.channel <> 'interno'),
  parecer as (
    select a.id, a.first_manifestation_at as ini, (select min(signed_at) from public.technical_reviews tr where tr.ticket_id = a.id) as fim
      from abertos a),
  resolucao as (
    select e.id, e.first_manifestation_at as ini, coalesce(e.resolved_at, e.closed_at) as fim from encerrados e),
  marcos as (
    select dl.* from public.ticket_deadlines dl
     where dl.organization_id = p_org and dl.milestone = 'decisao_mesmo_dia' and dl.due_at >= p_from and dl.due_at < p_to),
  base_rec as (
    select a.id, pm.commercial_name as modelo, e.lot as lote, e.firmware_version as firmware, cu.state as uf
      from abertos a join public.equipment e on e.id = a.equipment_id
      join public.product_models pm on pm.id = e.model_id
      left join public.customers cu on cu.id = a.customer_id
     where a.classification in ('SUP', 'GAR', 'RMA')),
  manut_reg as (
    select r.* from public.maintenance_records r where r.organization_id = p_org and r.performed_at >= p_from and r.performed_at < p_to)
  select jsonb_build_object(
    'periodo', jsonb_build_object('de', p_from, 'ate', p_to),
    'abertos', (select count(*) from abertos),
    'encerrados', (select count(*) from encerrados),
    'resolvidos_ia', jsonb_build_object('valor', (select count(*) from ia), 'base', (select count(*) from encerrados)),
    'transferencia', jsonb_build_object('valor', (select count(*) from transferidos), 'base', (select count(*) from abertos)),
    'decisao_mesmo_dia', jsonb_build_object(
        'valor', (select count(*) from marcos where met_at is not null and met_at <= due_at), 'base', (select count(*) from marcos)),
    'primeira_resposta_min', jsonb_build_object(
        'p50', (select round(percentile_cont(0.5) within group (order by extract(epoch from fim - ini) / 60)::numeric, 1) from primeira where fim is not null),
        'p90', (select round(percentile_cont(0.9) within group (order by extract(epoch from fim - ini) / 60)::numeric, 1) from primeira where fim is not null),
        'p50_util', (select round(percentile_cont(0.5) within group (order by private.business_minutes_between(ini, fim, v_cal))::numeric, 1)
                       from primeira where fim is not null and v_cal is not null),
        'base', (select count(*) from primeira where fim is not null),
        'sem_resposta', (select count(*) from primeira where fim is null)),
    'ate_parecer_h', jsonb_build_object(
        'p50', (select round(percentile_cont(0.5) within group (order by extract(epoch from fim - ini) / 3600)::numeric, 1) from parecer where fim is not null),
        'p50_util', (select round(percentile_cont(0.5) within group (order by private.business_minutes_between(ini, fim, v_cal) / 60.0)::numeric, 1)
                       from parecer where fim is not null and v_cal is not null),
        'base', (select count(*) from parecer where fim is not null)),
    'ate_resolucao_h', jsonb_build_object(
        'p50', (select round(percentile_cont(0.5) within group (order by extract(epoch from fim - ini) / 3600)::numeric, 1) from resolucao),
        'p50_util', (select round(percentile_cont(0.5) within group (order by private.business_minutes_between(ini, fim, v_cal) / 60.0)::numeric, 1)
                       from resolucao where v_cal is not null),
        'base', (select count(*) from resolucao)),
    'csat', jsonb_build_object(
        'media', (select round(avg(f.score)::numeric, 2) from public.customer_feedback f join encerrados e on e.id = f.ticket_id),
        'respostas', (select count(*) from public.customer_feedback f join encerrados e on e.id = f.ticket_id),
        'base', (select count(*) from encerrados)),
    'recorrencia', jsonb_build_object(
        'modelo', coalesce((select jsonb_agg(x order by x -> 'n' desc, x ->> 'chave') from (
            select jsonb_build_object('chave', modelo, 'n', count(*)) as x from base_rec group by modelo order by count(*) desc, modelo limit 10) s), '[]'),
        'lote', coalesce((select jsonb_agg(x order by x -> 'n' desc, x ->> 'chave') from (
            select jsonb_build_object('chave', lote, 'n', count(*)) as x from base_rec where lote is not null group by lote order by count(*) desc, lote limit 10) s), '[]'),
        'firmware', coalesce((select jsonb_agg(x order by x -> 'n' desc, x ->> 'chave') from (
            select jsonb_build_object('chave', firmware, 'n', count(*)) as x from base_rec where firmware is not null group by firmware order by count(*) desc, firmware limit 10) s), '[]'),
        'uf', coalesce((select jsonb_agg(x order by x -> 'n' desc, x ->> 'chave') from (
            select jsonb_build_object('chave', uf, 'n', count(*)) as x from base_rec where uf is not null group by uf order by count(*) desc, uf limit 10) s), '[]')),
    'manutencao', jsonb_build_object(
        'em_dia', (select count(*) from public.maintenance_schedule where organization_id = p_org and status = 'prevista'),
        'atrasadas', (select count(*) from public.maintenance_schedule where organization_id = p_org and status = 'atrasada'),
        'realizadas', (select count(*) from manut_reg),
        -- Falha pós-manutenção: chamado de suporte/garantia no mesmo equipamento até 30 dias depois
        'falhas_pos', (select count(distinct r.id) from manut_reg r join public.tickets t on t.equipment_id = r.equipment_id
                        where t.classification in ('SUP', 'GAR') and t.created_at > r.performed_at and t.created_at <= r.performed_at + interval '30 days')),
    'pecas_mais_trocadas', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('peca', p.code || ' — ' || p.name, 'modelo', pm.commercial_name, 'lote', e.lot, 'n', count(*)) as x
          from public.part_replacements pr
          join public.parts p on p.id = pr.part_id
          join public.equipment e on e.id = pr.equipment_id
          join public.product_models pm on pm.id = e.model_id
         where pr.organization_id = p_org and pr.replaced_at >= p_from and pr.replaced_at < p_to
         group by p.code, p.name, pm.commercial_name, e.lot order by count(*) desc, p.code limit 10) s), '[]'))
  into r;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- CA-18: caso resolvido → artigo (rascunho) → publicação humana versionada
-- ---------------------------------------------------------------------------
alter table public.field_cases add column article_id uuid references public.knowledge_articles (id) on delete set null;
create unique index field_cases_ticket on public.field_cases (ticket_id) where ticket_id is not null;

-- Rascunho sem dados do cliente: só modelo, firmware, sintomas (assunto), testes, causa, solução e limitações
create or replace function public.case_to_article(p_ticket uuid, p_title text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.tickets; pm public.product_models; e public.equipment; rv public.technical_reviews; dg public.diagnoses;
  v_case uuid; v_article uuid; v_title text; v_body text; v_tests text; v_solution text; v_structured jsonb;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'knowledge.write');
  if t.status not in ('resolvido', 'encerrado') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if exists (select 1 from public.field_cases where ticket_id = t.id and article_id is not null) then
    raise exception 'ELB_CASE_ALREADY_EXISTS' using errcode = 'P0001';
  end if;
  select * into e from public.equipment where id = t.equipment_id;
  select * into pm from public.product_models where id = e.model_id;
  select * into rv from public.technical_reviews where ticket_id = t.id order by revision desc limit 1;
  select * into dg from public.diagnoses where ticket_id = t.id order by revision desc limit 1;
  select string_agg(format('- %s: %s%s', cr.item_code, cr.result, coalesce(' (' || cr.measured_value || coalesce(' ' || cr.unit, '') || ')', '')), E'\n'
                    order by cr.recorded_at)
    into v_tests from public.checklist_results cr join public.checklist_runs ru on ru.id = cr.run_id where ru.ticket_id = t.id;
  select string_agg(format('- %s: %s', d.kind, d.justification), E'\n' order by d.decided_at) into v_solution
    from public.decisions d where d.ticket_id = t.id;
  v_title := coalesce(nullif(trim(p_title), ''), 'Caso resolvido: ' || t.title || coalesce(' (' || pm.commercial_name || ')', ''));
  v_structured := jsonb_build_object(
    'sintomas', t.title, 'contexto', jsonb_build_object('modelo', pm.commercial_name, 'familia', pm.family, 'firmware', e.firmware_version),
    'testes', coalesce(v_tests, ''), 'causa', coalesce(rv.justification, dg.summary, ''),
    'solucao', coalesce(v_solution, rv.next_action, ''), 'limitacoes', 'Validar a aplicabilidade a outros equipamentos antes de usar.',
    'origem', jsonb_build_object('protocolo', t.protocol_number));
  v_body := format(E'## Sintomas\n%s\n\n## Contexto\nModelo: %s · firmware: %s\n\n## Testes realizados\n%s\n\n## Causa\n%s\n\n## Solução\n%s\n\n## Limitações\nCaso real anonimizado (protocolo %s). Validar a aplicabilidade antes de orientar outros clientes.',
    t.title, coalesce(pm.commercial_name, '—'), coalesce(e.firmware_version, '—'), coalesce(v_tests, 'Sem checklist registrado.'),
    coalesce(rv.conclusion || ': ' || rv.justification, dg.summary, 'A preencher pela equipe técnica.'),
    coalesce(v_solution, rv.next_action, 'A preencher pela equipe técnica.'), t.protocol_number);
  select ks.article_id into v_article from public.knowledge_save(
    t.organization_id, v_title, v_body, null, null, 'caso_resolvido', 'tecnico', t.department_id, pm.family,
    case when pm.id is null then '{}'::uuid[] else array[pm.id] end, v_structured, '[]'::jsonb, 'Criado a partir do protocolo ' || t.protocol_number) ks;
  insert into public.field_cases (organization_id, ticket_id, model_id, family, firmware, occurred_on, title, summary, hypothesis, outcome,
                                  applicability, deidentified, created_by, article_id)
  values (t.organization_id, t.id, pm.id, pm.family, e.firmware_version, (t.first_manifestation_at at time zone 'America/Sao_Paulo')::date,
          v_title, coalesce(dg.summary, t.title), rv.conclusion, coalesce(v_solution, rv.next_action), 'a_confirmar', true,
          (select auth.uid()), v_article)
  on conflict (ticket_id) where ticket_id is not null do update set article_id = excluded.article_id
  returning id into v_case;
  perform private.ticket_event(t, 'caso', null, 'artigo_rascunho', null, jsonb_build_object('article_id', v_article, 'field_case_id', v_case));
  return v_article;
end $$;

revoke all on function public.portal_feedback_submit(uuid, int, text), public.feedback_register(uuid, int, text, text),
  public.indicators(uuid, timestamptz, timestamptz), public.case_to_article(uuid, text) from public, anon;
grant execute on function public.portal_feedback_submit(uuid, int, text), public.feedback_register(uuid, int, text, text),
  public.indicators(uuid, timestamptz, timestamptz), public.case_to_article(uuid, text) to authenticated;
revoke all on function private.business_minutes_between(timestamptz, timestamptz, uuid) from public, anon, authenticated;
