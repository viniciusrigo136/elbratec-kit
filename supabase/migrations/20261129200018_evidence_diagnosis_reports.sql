-- 0018 · Evidências analisadas, mídia do WhatsApp, diagnóstico preliminar e relatório de triagem
-- (IA_E_RAG.md §7–8, REGRAS_DE_NEGOCIO.md RN-37, RN-40..44, RN-50)

select pgmq.create('media_process');
select pgmq.create('media_process_dlq');
select pgmq.create('reports');
select pgmq.create('reports_dlq');

-- ---------------------------------------------------------------------------
-- Anexos: mídia recebida antes de existir protocolo fica ligada à conversa; estado da análise
-- ---------------------------------------------------------------------------
alter table public.attachments add column conversation_id uuid references public.conversations (id) on delete set null;
alter table public.attachments add column analysis_status text not null default 'nao_analisado'
  check (analysis_status in ('nao_analisado', 'na_fila', 'analisado', 'nao_configurado', 'nao_suportado', 'erro'));
alter table public.attachments add column analysis_error text;
alter table public.attachments drop constraint attachments_check;
alter table public.attachments add constraint attachments_owner_check
  check (ticket_id is not null or equipment_id is not null or conversation_id is not null);
create index attachments_conversation_idx on public.attachments (conversation_id) where conversation_id is not null;

create or replace function private.can_see_attachment(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attachments a
    left join public.tickets t on t.id = a.ticket_id
    left join public.equipment e on e.id = a.equipment_id
    where a.bucket = p_bucket and a.storage_path = p_path and a.upload_status <> 'falhou'
      and a.scan_status <> 'infectado'
      and (
        ((a.ticket_id is not null and private.staff_can_see_ticket(t.organization_id, t.department_id, t.assigned_to, t.id))
          or (a.ticket_id is null and a.equipment_id is not null and private.has_permission(a.organization_id, 'equipment.read'))
          or (a.ticket_id is null and a.conversation_id is not null and private.has_permission(a.organization_id, 'conversation.read')))
          and (a.visibility <> 'restrito' or private.has_permission(a.organization_id, 'evidence.read.restricted'))
        or (a.visibility = 'cliente' and (
              (t.customer_id is not null and private.is_customer_of(t.customer_id))
              or (e.current_customer_id is not null and private.is_customer_of(e.current_customer_id))))
      )
  );
$$;

-- Ao vincular protocolo à conversa, a mídia recebida antes passa a pertencer a ele
create or replace function private.tg_conversation_ticket_attachments()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.current_ticket_id is not null and new.current_ticket_id is distinct from old.current_ticket_id then
    update public.attachments set ticket_id = new.current_ticket_id
     where conversation_id = new.id and ticket_id is null;
  end if;
  return new;
end $$;
create trigger link_attachments after update of current_ticket_id on public.conversations
  for each row execute function private.tg_conversation_ticket_attachments();

-- Arquivo enviado (portal, equipe ou WhatsApp) → fila de análise
create or replace function private.tg_attachment_enqueue_analysis()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.bucket = 'evidence' and new.upload_status = 'enviado' and new.analysis_status = 'nao_analisado'
     and (tg_op = 'INSERT' or old.upload_status is distinct from 'enviado') then
    perform pgmq.send('media_process', jsonb_build_object('attachment_id', new.id));
    update public.attachments set analysis_status = 'na_fila' where id = new.id;
  end if;
  return null;
end $$;
create trigger enqueue_analysis after insert or update of upload_status on public.attachments
  for each row execute function private.tg_attachment_enqueue_analysis();

-- ---------------------------------------------------------------------------
-- Análises de evidência (IA ou pessoa): imutáveis; confirmação humana é uma nova análise
-- ---------------------------------------------------------------------------
create table public.evidence_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  attachment_id uuid not null references public.attachments (id) on delete cascade,
  reviewer_kind text not null check (reviewer_kind in ('ai', 'human')),
  reviewer_id uuid references public.profiles (id),
  legibility text not null check (legibility in ('legivel', 'parcial', 'ilegivel')),
  detected_type text references public.evidence_types (code),
  extracted_fields jsonb not null default '{}'::jsonb,
  uncertainties text[] not null default '{}',
  visible_risks text[] not null default '{}',
  contains_credential boolean not null default false,
  matches_registry jsonb not null default '{}'::jsonb,
  confidence text not null check (confidence in ('baixa', 'media', 'alta')),
  request_more text,
  model text,
  supersedes_id uuid references public.evidence_reviews (id),
  confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  -- CA-04 / RN-42: ilegível nunca traz campos inferidos
  check (legibility <> 'ilegivel' or extracted_fields = '{}'::jsonb),
  check (reviewer_kind = 'human' or (reviewer_id is null and not confirmed))
);
create index evidence_reviews_attachment on public.evidence_reviews (attachment_id, created_at desc);
create trigger append_only before update or delete on public.evidence_reviews for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Diagnóstico (RN-50: o da IA é sempre preliminar) — revisões imutáveis
-- ---------------------------------------------------------------------------
create table public.diagnoses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  revision int not null check (revision > 0),
  category text not null check (category in ('configuracao', 'rede_ocpp', 'instalacao', 'veiculo', 'limitacao', 'software',
    'suspeita_defeito', 'defeito_confirmado', 'desgaste', 'dano_externo', 'risco', 'inconclusivo')),
  summary text not null check (length(trim(summary)) > 3),
  hypotheses jsonb not null default '[]'::jsonb check (jsonb_typeof(hypotheses) = 'array'),
  next_step text,
  author_kind text not null check (author_kind in ('ai', 'human')),
  author_id uuid references public.profiles (id),
  preliminary boolean not null default true,
  based_on jsonb not null default '{}'::jsonb,
  model text,
  created_at timestamptz not null default now(),
  unique (ticket_id, revision),
  check (author_kind <> 'ai' or preliminary),
  -- "defeito confirmado" nunca vem da IA
  check (author_kind <> 'ai' or category <> 'defeito_confirmado')
);
create trigger append_only before update or delete on public.diagnoses for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Relatórios (triagem): dados estruturados congelados + PDF gerado pelo worker
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  kind text not null default 'triagem' check (kind in ('triagem')),
  version int not null check (version > 0),
  status text not null default 'pendente' check (status in ('pendente', 'gerado', 'falhou')),
  preliminary boolean not null default true,
  data jsonb not null,
  storage_path text,
  error text,
  requested_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  generated_at timestamptz,
  unique (ticket_id, kind, version)
);

alter table public.evidence_reviews enable row level security;
alter table public.diagnoses enable row level security;
alter table public.reports enable row level security;
alter table public.evidence_reviews force row level security;
alter table public.diagnoses force row level security;
alter table public.reports force row level security;

-- Análises e diagnósticos: só a equipe (o cliente recebe comunicação revisada, nunca o rascunho)
create policy evidence_reviews_select on public.evidence_reviews for select to authenticated
  using (exists (select 1 from public.attachments a where a.id = attachment_id and private.can_see_attachment(a.bucket, a.storage_path))
         and private.has_permission(organization_id, 'evidence.read'));
create policy diagnoses_select on public.diagnoses for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy reports_select on public.reports for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
revoke insert, update, delete on public.evidence_reviews, public.diagnoses, public.reports from authenticated;

-- Storage: PDF de relatório só para quem vê o protocolo (signed URL curta pelo cliente da API)
create policy elb_reports_select on storage.objects for select to authenticated
  using (bucket_id = 'reports' and exists (
    select 1 from public.reports r where r.storage_path = name and r.status = 'gerado' and private.staff_can_see_ticket_id(r.ticket_id)));

-- ---------------------------------------------------------------------------
-- Efeitos de uma análise (comum a IA e pessoa)
-- ---------------------------------------------------------------------------
create or replace function private.evidence_review_effects(p_review public.evidence_reviews)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.attachments; t public.tickets; v_type text;
begin
  select * into a from public.attachments where id = p_review.attachment_id;
  if a.ticket_id is not null then select * into t from public.tickets where id = a.ticket_id; end if;
  v_type := coalesce(p_review.detected_type, a.evidence_type);

  -- RN-37: credencial visível → original restrito e marcado sensível
  if p_review.contains_credential then
    update public.attachments set contains_sensitive = true, visibility = 'restrito' where id = a.id;
  end if;

  if t.id is null then return; end if;

  -- RN-42 / CA-04: ilegível → pendência específica de nova foto
  if p_review.legibility = 'ilegivel' and v_type is not null
     and not exists (select 1 from public.evidence_requests e where e.ticket_id = t.id and e.evidence_type = v_type and e.status = 'aberta') then
    insert into public.evidence_requests (organization_id, ticket_id, evidence_type, reason, requested_by_kind)
    values (t.organization_id, t.id, v_type,
            coalesce(nullif(trim(p_review.request_more), ''), 'Arquivo ilegível: enviar nova foto de perto, com boa luz e sem reflexo'),
            p_review.reviewer_kind);
    perform private.ticket_event(t, 'evidencia', null, v_type, 'Evidência ilegível: nova foto solicitada', jsonb_build_object('attachment_id', a.id));
  end if;

  -- Legível e do tipo pedido → atende a pendência aberta daquele tipo
  if p_review.legibility = 'legivel' and v_type is not null then
    update public.evidence_requests set status = 'atendida', fulfilled_attachment_id = a.id, closed_at = now()
     where ticket_id = t.id and evidence_type = v_type and status = 'aberta';
    update public.checklist_runs r set status = 'em_andamento'
     where r.ticket_id = t.id and r.status = 'aguardando_evidencia'
       and not exists (select 1 from public.evidence_requests x where x.run_id = r.id and x.status = 'aberta');
  end if;

  -- RN-43: divergência com o cadastro é registrada, nunca sobrescreve o cadastro
  if p_review.matches_registry ->> 'compativel' = 'false' then
    perform private.ticket_event(t, 'evidencia', null, 'divergencia_cadastro',
      'Divergência entre evidência e cadastro: confirmar com o cliente', jsonb_build_object('attachment_id', a.id, 'detalhe', p_review.matches_registry));
  end if;

  -- Risco visível na imagem → crítico travado e plantão avisado (a IA só eleva, nunca rebaixa)
  if cardinality(p_review.visible_risks) > 0 then
    update public.tickets set priority = 'critica', priority_locked = true,
           risk_flags = (select array(select distinct unnest(risk_flags || array['evidencia'])))
     where id = t.id;
    perform private.ticket_event(t, 'risco', null, 'evidencia', array_to_string(p_review.visible_risks, '; '),
      jsonb_build_object('attachment_id', a.id));
    perform private.ticket_apply_sla(t.id);
    perform private.notify_roles(t.organization_id, 'ticket.priority.unlock', 'risco', 'Risco visível em evidência',
      t.protocol_number || ': ' || left(array_to_string(p_review.visible_risks, '; '), 160), '/protocolos/' || t.id);
  end if;
end $$;

-- Pessoa confirma ou corrige a análise (nova linha; a da IA continua no histórico)
create or replace function public.evidence_review_confirm(
  p_attachment uuid, p_legibility text, p_detected_type text, p_fields jsonb, p_contains_credential boolean, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.attachments; v public.evidence_reviews; v_prev uuid;
begin
  select * into a from public.attachments where id = p_attachment;
  if a.id is null or not private.can_see_attachment(a.bucket, a.storage_path) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(a.organization_id, 'evidence.confirm');
  select id into v_prev from public.evidence_reviews where attachment_id = a.id order by created_at desc limit 1;
  insert into public.evidence_reviews (organization_id, attachment_id, reviewer_kind, reviewer_id, legibility, detected_type, extracted_fields,
                                       uncertainties, contains_credential, confidence, supersedes_id, confirmed)
  values (a.organization_id, a.id, 'human', (select auth.uid()), p_legibility, nullif(p_detected_type, ''),
          case when p_legibility = 'ilegivel' then '{}'::jsonb else coalesce(p_fields, '{}'::jsonb) end,
          case when nullif(trim(p_note), '') is null then '{}' else array[trim(p_note)] end,
          coalesce(p_contains_credential, false), 'alta', v_prev, true)
  returning * into v;
  update public.attachments set analysis_status = 'analisado', analysis_error = null where id = a.id;
  perform set_config('elb.actor_kind', 'human', true);
  perform private.evidence_review_effects(v);
  return v.id;
end $$;

-- ---------------------------------------------------------------------------
-- Diagnóstico pela equipe
-- ---------------------------------------------------------------------------
create or replace function private.validate_hypotheses(p jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare h jsonb;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 8 then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  for h in select * from jsonb_array_elements(p) loop
    if coalesce(trim(h ->> 'hipotese'), '') = '' or h ->> 'confianca' not in ('baixa', 'media', 'alta')
       or jsonb_typeof(coalesce(h -> 'favor', '[]')) <> 'array' or jsonb_typeof(coalesce(h -> 'contra', '[]')) <> 'array' then
      raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
    end if;
  end loop;
end $$;

create or replace function private.diagnosis_insert(p_ticket uuid, p_category text, p_summary text, p_hypotheses jsonb, p_next text,
                                                    p_author_kind text, p_preliminary boolean, p_model text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid; v_rev int;
begin
  select * into t from public.tickets where id = p_ticket for update;
  perform private.validate_hypotheses(coalesce(p_hypotheses, '[]'::jsonb));
  select coalesce(max(revision), 0) + 1 into v_rev from public.diagnoses where ticket_id = t.id;
  insert into public.diagnoses (organization_id, ticket_id, revision, category, summary, hypotheses, next_step, author_kind, author_id,
                                preliminary, based_on, model)
  values (t.organization_id, t.id, v_rev, p_category, left(trim(p_summary), 4000), coalesce(p_hypotheses, '[]'::jsonb), nullif(left(trim(p_next), 1000), ''),
          p_author_kind, case when p_author_kind = 'human' then (select auth.uid()) end,
          case when p_author_kind = 'ai' then true else coalesce(p_preliminary, true) end,
          jsonb_build_object(
            'checklist_runs', coalesce((select jsonb_agg(id) from public.checklist_runs where ticket_id = t.id), '[]'::jsonb),
            'attachments', coalesce((select jsonb_agg(id) from public.attachments where ticket_id = t.id and upload_status = 'enviado'), '[]'::jsonb)),
          p_model)
  returning id into v;
  perform set_config('elb.actor_kind', p_author_kind, true);
  perform private.ticket_event(t, 'diagnostico', null, p_category,
    case when p_author_kind = 'ai' then 'Diagnóstico preliminar da IA (revisão ' || v_rev || ')' else 'Diagnóstico da equipe (revisão ' || v_rev || ')' end,
    jsonb_build_object('diagnosis_id', v));
  return v;
end $$;

create or replace function public.diagnosis_save(p_ticket uuid, p_category text, p_summary text, p_hypotheses jsonb, p_next text,
                                                 p_preliminary boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'diagnosis.write');
  return private.diagnosis_insert(t.id, p_category, p_summary, p_hypotheses, p_next, 'human', p_preliminary, null);
end $$;

-- ---------------------------------------------------------------------------
-- Relatório de triagem: snapshot estruturado (não texto livre da IA) + fila de PDF
-- ---------------------------------------------------------------------------
create or replace function private.report_snapshot(p_ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'gerado_em', now(),
    'preliminar', true,
    'protocolo', jsonb_build_object('numero', t.protocol_number, 'assunto', t.title, 'descricao', t.description, 'status', t.status,
                                    'prioridade', t.priority, 'classificacao', t.classification, 'setor', d.name,
                                    'primeira_manifestacao', t.first_manifestation_at, 'aberto_em', t.created_at),
    'cliente', case when cu.id is null then null else jsonb_build_object('nome', coalesce(cu.trade_name, cu.legal_name), 'tipo', cu.type,
                                                                         'cidade', cu.city, 'uf', cu.state) end,
    'equipamento', case when e.id is null then null else jsonb_build_object('serie', e.serial_number, 'firmware', e.firmware_version,
                                                                            'modelo', pm.commercial_name, 'familia', pm.family,
                                                                            'ocpp_id', e.ocpp_charge_point_id) end,
    'conversa', coalesce((select jsonb_agg(jsonb_build_object('autor', m.author_kind, 'texto', left(m.body, 500), 'em', m.created_at) order by m.created_at)
                          from (select m.* from public.messages m join public.ticket_messages tm on tm.message_id = m.id
                                where tm.ticket_id = t.id and not m.is_internal_note and m.status <> 'cancelled'
                                order by m.created_at desc limit 20) m), '[]'::jsonb),
    'evidencias', coalesce((select jsonb_agg(jsonb_build_object(
                              'arquivo', a.file_name, 'tipo', coalesce(r.detected_type, a.evidence_type), 'enviado_em', a.created_at,
                              'legibilidade', r.legibility, 'campos', r.extracted_fields, 'incertezas', r.uncertainties,
                              'analise', case when r.id is null then a.analysis_status when r.reviewer_kind = 'human' then 'confirmada pela equipe' else 'IA (preliminar)' end)
                              order by a.created_at)
                            from public.attachments a
                            left join lateral (select * from public.evidence_reviews er where er.attachment_id = a.id order by er.created_at desc limit 1) r on true
                            where a.ticket_id = t.id and a.upload_status = 'enviado' and a.visibility <> 'restrito'), '[]'::jsonb),
    'testes', coalesce((select jsonb_agg(jsonb_build_object('checklist', cv.definition ->> 'code', 'versao', cv.version, 'item', cr.item_code,
                                                            'titulo', (select i ->> 'title' from jsonb_array_elements(cv.definition -> 'items') i where i ->> 'code' = cr.item_code),
                                                            'resultado', cr.result, 'valor', cr.measured_value, 'unidade', cr.unit,
                                                            'observacao', cr.observation, 'executor', cr.executor_kind, 'em', cr.recorded_at)
                                         order by cr.id)
                        from public.checklist_results cr join public.checklist_runs ru on ru.id = cr.run_id
                        join public.checklist_versions cv on cv.id = ru.version_id where ru.ticket_id = t.id), '[]'::jsonb),
    'pendencias', coalesce((select jsonb_agg(jsonb_build_object('evidencia', et.name, 'motivo', er.reason, 'desde', er.created_at))
                            from public.evidence_requests er join public.evidence_types et on et.code = er.evidence_type
                            where er.ticket_id = t.id and er.status = 'aberta'), '[]'::jsonb),
    'diagnostico', (select jsonb_build_object('revisao', dg.revision, 'categoria', dg.category, 'resumo', dg.summary, 'hipoteses', dg.hypotheses,
                                              'proximo_passo', dg.next_step, 'autor', dg.author_kind, 'preliminar', dg.preliminary, 'em', dg.created_at)
                    from public.diagnoses dg where dg.ticket_id = t.id order by dg.revision desc limit 1),
    'prazos', coalesce((select jsonb_agg(jsonb_build_object('marco', td.label, 'tipo', td.kind, 'ate', td.due_at, 'cumprido', td.met_at) order by td.due_at)
                        from public.ticket_deadlines td where td.ticket_id = t.id), '[]'::jsonb))
  from public.tickets t
  join public.departments d on d.id = t.department_id
  left join public.customers cu on cu.id = t.customer_id
  left join public.equipment e on e.id = t.equipment_id
  left join public.product_models pm on pm.id = e.model_id
  where t.id = p_ticket;
$$;

create or replace function public.report_request(p_ticket uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid; v_ver int;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'ticket.write');
  if exists (select 1 from public.reports where ticket_id = t.id and status = 'pendente') then
    raise exception 'ELB_ALREADY_PROCESSING' using errcode = 'P0001';
  end if;
  select coalesce(max(version), 0) + 1 into v_ver from public.reports where ticket_id = t.id and kind = 'triagem';
  insert into public.reports (organization_id, ticket_id, version, data, requested_by)
  values (t.organization_id, t.id, v_ver, private.report_snapshot(t.id), (select auth.uid())) returning id into v;
  perform pgmq.send('reports', jsonb_build_object('report_id', v));
  perform private.ticket_event(t, 'relatorio', null, 'triagem v' || v_ver, 'Relatório de triagem solicitado', jsonb_build_object('report_id', v));
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.evidence_review_confirm(uuid, text, text, jsonb, boolean, text)',
    'public.diagnosis_save(uuid, text, text, jsonb, text, boolean)', 'public.report_request(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- jobs_api: filas novas, mídia do WhatsApp e relatórios
-- ---------------------------------------------------------------------------
create or replace function jobs_api.queue_read(p_queue text, p_vt int default 120, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if p_queue not in ('docs_ingest', 'inbound', 'reports') then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  return query select r.msg_id, r.read_ct, r.message from pgmq.read(p_queue, p_vt, p_qty) r;
end $$;

create or replace function jobs_api.queue_finish(p_queue text, p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_queue not in ('docs_ingest', 'inbound', 'ai_inbound', 'reports') then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  if p_ok then
    perform pgmq.archive(p_queue, p_msg);
  elsif p_dead then
    execute format('select message from pgmq.%I where msg_id = $1', 'q_' || p_queue) into v_msg using p_msg;
    perform pgmq.send(p_queue || '_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete(p_queue, p_msg);
  end if;
end $$;

-- Mídia baixada do WhatsApp: registra o anexo (protocolo atual ou só a conversa) e liga à mensagem
create or replace function jobs_api.inbound_media_register(p_message uuid, p_file_name text, p_mime text, p_size bigint, p_sha256 text)
returns table (attachment_id uuid, bucket text, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare m public.messages; c public.conversations; v uuid := gen_random_uuid(); v_ext text; v_path text;
begin
  select * into m from public.messages where id = p_message;
  if m.id is null or m.direction <> 'in' then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if m.attachment_id is not null then
    return query select a.id, a.bucket, a.storage_path from public.attachments a where a.id = m.attachment_id;
    return;
  end if;
  select * into c from public.conversations where id = m.conversation_id;
  v_ext := lower(substring(p_file_name from '\.([A-Za-z0-9]{1,8})$'));
  v_path := c.organization_id || '/' || coalesce(c.current_ticket_id::text, 'conversa-' || c.id) || '/' || v || coalesce('.' || v_ext, '');
  insert into public.attachments (id, organization_id, ticket_id, conversation_id, message_id, bucket, storage_path, file_name, mime_type,
                                  size_bytes, sha256, source, visibility, upload_status)
  values (v, c.organization_id, c.current_ticket_id, c.id, m.id, 'evidence', v_path, left(p_file_name, 200), p_mime, p_size, p_sha256,
          'whatsapp', 'interno', 'pendente');
  update public.messages set attachment_id = v where id = m.id;
  return query select v, 'evidence'::text, v_path;
end $$;

create or replace function jobs_api.inbound_media_done(p_attachment uuid, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.attachments set upload_status = case when p_ok then 'enviado' else 'falhou' end,
         analysis_error = case when p_ok then null else left(p_error, 500) end
   where id = p_attachment and upload_status = 'pendente';
end $$;

create or replace function jobs_api.media_pending(p_limit int default 20)
returns table (message_id uuid, organization_id uuid, provider_media_id text, type text)
language sql stable security definer set search_path = '' as $$
  -- Mensagens de mídia recebidas cujo arquivo ainda não foi baixado (id da mídia guardado no corpo bruto do webhook)
  select m.id, m.organization_id, w.media_id, m.type
    from public.messages m
    cross join lateral (
      select e -> m.type ->> 'id' as media_id
        from public.webhook_events we, jsonb_array_elements(we.payload -> 'entry') en, jsonb_array_elements(en -> 'changes') ch,
             jsonb_array_elements(ch -> 'value' -> 'messages') e
       where we.provider = 'meta' and e ->> 'id' = m.provider_message_id limit 1) w
   where m.direction = 'in' and m.provider = 'meta' and m.type in ('image', 'audio', 'video', 'document')
     and m.attachment_id is null and w.media_id is not null
     and m.created_at > now() - interval '30 days'
   order by m.created_at limit p_limit;
$$;

create or replace function jobs_api.report_data(p_report uuid)
returns table (id uuid, organization_id uuid, ticket_id uuid, version int, status text, data jsonb)
language sql stable security definer set search_path = '' as $$
  select r.id, r.organization_id, r.ticket_id, r.version, r.status, r.data from public.reports r where r.id = p_report;
$$;

create or replace function jobs_api.report_done(p_report uuid, p_path text, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.reports set status = case when p_ok then 'gerado' else 'falhou' end,
         storage_path = case when p_ok then p_path end, error = case when p_ok then null else left(p_error, 1000) end,
         generated_at = now()
   where id = p_report and status = 'pendente';
end $$;

revoke all on function jobs_api.queue_read(text, int, int), jobs_api.queue_finish(text, bigint, boolean, text, boolean),
  jobs_api.inbound_media_register(uuid, text, text, bigint, text), jobs_api.inbound_media_done(uuid, boolean, text),
  jobs_api.media_pending(int), jobs_api.report_data(uuid), jobs_api.report_done(uuid, text, boolean, text)
  from public, anon, authenticated;
grant execute on function jobs_api.queue_read(text, int, int), jobs_api.queue_finish(text, bigint, boolean, text, boolean),
  jobs_api.inbound_media_register(uuid, text, text, bigint, text), jobs_api.inbound_media_done(uuid, boolean, text),
  jobs_api.media_pending(int), jobs_api.report_data(uuid), jobs_api.report_done(uuid, text, boolean, text)
  to job_worker;

-- ---------------------------------------------------------------------------
-- ai_api: análise de evidências (visão) e diagnóstico preliminar
-- ---------------------------------------------------------------------------
create or replace function ai_api.media_read(p_vt int default 300, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.read_ct, r.message from pgmq.read('media_process', p_vt, p_qty) r;
$$;

create or replace function ai_api.media_finish(p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_ok then
    perform pgmq.archive('media_process', p_msg);
  elsif p_dead then
    select message into v_msg from pgmq.q_media_process where msg_id = p_msg;
    perform pgmq.send('media_process_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete('media_process', p_msg);
  end if;
end $$;

-- O que a visão precisa: arquivo, tipo pedido e o cadastro para comparar (sem dados pessoais)
create or replace function ai_api.attachment_for_analysis(p_attachment uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'organization_id', a.organization_id, 'bucket', a.bucket, 'path', a.storage_path, 'mime', a.mime_type, 'tamanho', a.size_bytes,
    'tipo_pedido', coalesce(a.evidence_type,
                            (select er.evidence_type from public.evidence_requests er where er.ticket_id = a.ticket_id and er.status = 'aberta'
                             order by er.created_at desc limit 1)),
    'cadastro', case when e.id is null then null else jsonb_build_object('modelo', pm.commercial_name, 'serie', e.serial_number,
                                                                         'familia', pm.family, 'firmware', e.firmware_version) end,
    'analisado', exists (select 1 from public.evidence_reviews r where r.attachment_id = a.id),
    'modelo', (select jsonb_build_object('provider', mc.provider, 'model', mc.model, 'params', mc.params)
                 from public.ai_model_configs mc where mc.organization_id = a.organization_id and mc.purpose = 'visao' and mc.active))
  from public.attachments a
  left join public.tickets t on t.id = a.ticket_id
  left join public.equipment e on e.id = coalesce(a.equipment_id, t.equipment_id)
  left join public.product_models pm on pm.id = e.model_id
  where a.id = p_attachment and a.upload_status = 'enviado';
$$;

create or replace function ai_api.attachment_analysis_status(p_attachment uuid, p_status text, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.attachments set analysis_status = p_status, analysis_error = left(p_error, 500)
   where id = p_attachment and p_status in ('na_fila', 'nao_configurado', 'nao_suportado', 'erro');
$$;

create or replace function ai_api.save_evidence_review(p_attachment uuid, p_review jsonb, p_model text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.attachments; v public.evidence_reviews; v_leg text := p_review ->> 'legibilidade'; v_type text := p_review ->> 'tipo_evidencia';
begin
  select * into a from public.attachments where id = p_attachment and upload_status = 'enviado';
  if a.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if v_type is not null and not exists (select 1 from public.evidence_types where code = v_type) then v_type := null; end if;
  insert into public.evidence_reviews (organization_id, attachment_id, reviewer_kind, legibility, detected_type, extracted_fields, uncertainties,
                                       visible_risks, contains_credential, matches_registry, confidence, request_more, model)
  values (a.organization_id, a.id, 'ai', v_leg, v_type,
          case when v_leg = 'ilegivel' then '{}'::jsonb else coalesce(p_review -> 'campos_extraidos', '{}'::jsonb) end,
          coalesce(array(select jsonb_array_elements_text(p_review -> 'incertezas')), '{}'),
          coalesce(array(select jsonb_array_elements_text(p_review -> 'riscos_visiveis')), '{}'),
          coalesce((p_review ->> 'contem_credencial')::boolean, false),
          jsonb_build_object('compativel', p_review -> 'compativel_com_cadastro', 'detalhe', p_review -> 'divergencias'),
          coalesce(p_review ->> 'confianca', 'baixa'), left(p_review ->> 'pedido_complemento', 500), p_model)
  returning * into v;
  update public.attachments set analysis_status = 'analisado', analysis_error = null,
         evidence_type = coalesce(evidence_type, v_type) where id = a.id;
  perform set_config('elb.actor_kind', 'ai', true);
  perform private.evidence_review_effects(v);
  return v.id;
end $$;

create or replace function ai_api.save_diagnosis_draft(p_conversation uuid, p_category text, p_summary text, p_hypotheses jsonb, p_next text, p_model text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v uuid;
begin
  c := private.ai_conversation(p_conversation);
  if c.current_ticket_id is null then return jsonb_build_object('ok', false, 'erro', 'abra ou retome o protocolo antes'); end if;
  if p_category = 'defeito_confirmado' then return jsonb_build_object('ok', false, 'erro', 'defeito confirmado só por pessoa com alçada'); end if;
  begin
    v := private.diagnosis_insert(c.current_ticket_id, p_category, p_summary, p_hypotheses, p_next, 'ai', true, p_model);
  exception when others then
    return jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;
  return jsonb_build_object('ok', true, 'diagnostico', v, 'preliminar', true);
end $$;

revoke all on function ai_api.media_read(int, int), ai_api.media_finish(bigint, boolean, text, boolean),
  ai_api.attachment_for_analysis(uuid), ai_api.attachment_analysis_status(uuid, text, text),
  ai_api.save_evidence_review(uuid, jsonb, text), ai_api.save_diagnosis_draft(uuid, text, text, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function ai_api.media_read(int, int), ai_api.media_finish(bigint, boolean, text, boolean),
  ai_api.attachment_for_analysis(uuid), ai_api.attachment_analysis_status(uuid, text, text),
  ai_api.save_evidence_review(uuid, jsonb, text), ai_api.save_diagnosis_draft(uuid, text, text, jsonb, text, text)
  to ai_worker;

-- Contexto da IA ampliado (Fase 4): mesmo filtro por identidade da 0014 + checklist, pendências e análises
create or replace function ai_api.context(p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations; v_level int; v_customer jsonb; v_ticket jsonb; v_prompt jsonb; v_model jsonb; v_msgs jsonb;
        v_check jsonb := '[]'::jsonb; v_pend jsonb := '[]'::jsonb; v_avail jsonb; v_evid jsonb := '[]'::jsonb;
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
  -- Fase 4: checklist em andamento (passo atual), pendências de evidência, análises recentes e checklists aprovados
  if c.current_ticket_id is not null then
    select coalesce(jsonb_agg(private.checklist_step(r.id) order by r.started_at desc), '[]'::jsonb) into v_check
      from public.checklist_runs r
     where r.ticket_id = c.current_ticket_id and r.status in ('em_andamento', 'aguardando_evidencia', 'aguardando_profissional');
    select coalesce(jsonb_agg(jsonb_build_object('tipo', er.evidence_type, 'motivo', er.reason)), '[]'::jsonb) into v_pend
      from public.evidence_requests er where er.ticket_id = c.current_ticket_id and er.status = 'aberta';
    select coalesce(jsonb_agg(x.j), '[]'::jsonb) into v_evid from (
      select jsonb_build_object('arquivo', a.file_name, 'tipo', r.detected_type, 'legibilidade', r.legibility, 'campos', r.extracted_fields,
                                'incertezas', r.uncertainties, 'pedido_complemento', r.request_more, 'revisado_por', r.reviewer_kind) as j
        from public.attachments a
        join lateral (select * from public.evidence_reviews er where er.attachment_id = a.id order by er.created_at desc limit 1) r on true
       where a.ticket_id = c.current_ticket_id and not a.contains_sensitive
       order by a.created_at desc limit 6) x;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('codigo', ct.code, 'nome', ct.name, 'familia', ct.family, 'sintomas', ct.symptom_tags)), '[]'::jsonb)
    into v_avail
    from public.checklist_templates ct
   where ct.organization_id = c.organization_id and ct.active
     and exists (select 1 from public.checklist_versions cv where cv.template_id = ct.id and cv.status = 'aprovado');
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
    'cliente', v_customer, 'protocolo_atual', v_ticket, 'prompt', v_prompt, 'modelo', v_model, 'mensagens', v_msgs,
    'checklists_em_andamento', v_check, 'pendencias_evidencia', v_pend, 'evidencias_analisadas', v_evid, 'checklists_disponiveis', v_avail);
end $$;
