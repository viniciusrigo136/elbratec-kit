-- 0020 · Antivírus e quarentena de anexos (ADR-050..052)
-- Todo arquivo recebido (portal, equipe, WhatsApp) entra no bucket privado `quarantine`, que ninguém lê pela API.
-- O worker confere formato real, tamanho, estrutura de PDF e antivírus (ClamAV). Só arquivo LIMPO vai para `evidence`
-- e só então pode ser aberto, baixado ou analisado pela IA. Ameaça: bloqueado, registrado e administradores avisados.

select pgmq.create('file_scan');
select pgmq.create('file_scan_dlq');

alter table public.attachments drop constraint attachments_scan_status_check;
alter table public.attachments add constraint attachments_scan_status_check
  check (scan_status in ('nao_verificado', 'quarentena', 'limpo', 'infectado', 'suspeito', 'erro'));

alter table public.integrations drop constraint integrations_kind_check;
alter table public.integrations add constraint integrations_kind_check
  check (kind in ('whatsapp', 'ai_text', 'ai_embeddings', 'ai_vision', 'ai_transcription', 'ocpp', 'worker', 'antivirus'));

-- ---------------------------------------------------------------------------
-- Política de formatos e tamanhos (configurável por organização)
-- ---------------------------------------------------------------------------
create table public.upload_policies (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  category text not null check (category in ('imagem', 'pdf', 'video', 'audio', 'texto')),
  mime_types text[] not null,
  max_bytes bigint not null check (max_bytes between 1024 and 104857600),
  enabled boolean not null default true,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (organization_id, category)
);
create trigger audit after insert or update on public.upload_policies for each row execute function private.tg_audit();

create or replace function private.default_upload_policies(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.upload_policies (organization_id, category, mime_types, max_bytes) values
    (p_org, 'imagem', '{image/jpeg,image/png,image/webp,image/heic}', 15728640),
    (p_org, 'pdf', '{application/pdf}', 31457280),
    (p_org, 'video', '{video/mp4,video/quicktime}', 52428800),
    (p_org, 'audio', '{audio/ogg,audio/mpeg,audio/mp4,audio/aac}', 16777216),
    (p_org, 'texto', '{text/plain,text/csv}', 2097152)
  on conflict do nothing;
$$;
select private.default_upload_policies(id) from public.organizations;

-- Arquivo permitido? Devolve a categoria ou recusa com o motivo
create or replace function private.check_upload_policy(p_org uuid, p_mime text, p_size bigint)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v public.upload_policies;
begin
  select * into v from public.upload_policies where organization_id = p_org and enabled and p_mime = any (mime_types);
  if v.category is null then raise exception 'ELB_FILE_TYPE_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p_size <= 0 or p_size > v.max_bytes then
    raise exception 'ELB_FILE_TOO_LARGE' using errcode = 'P0001', detail = (v.max_bytes / 1048576)::text;
  end if;
  return v.category;
end $$;

create or replace function public.upload_policy_update(p_org uuid, p_category text, p_max_mb int, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'security.manage');
  if p_max_mb not between 1 and 100 then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  update public.upload_policies set max_bytes = p_max_mb::bigint * 1048576, enabled = p_enabled,
         updated_by = (select auth.uid()), updated_at = now()
   where organization_id = p_org and category = p_category;
  if not found then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.security_log((select auth.uid()), 'politica_alterada', 'app',
    jsonb_build_object('arquivos', p_category, 'max_mb', p_max_mb, 'ativo', p_enabled), p_org);
end $$;
revoke execute on function public.upload_policy_update(uuid, text, int, boolean) from public, anon;
grant execute on function public.upload_policy_update(uuid, text, int, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Resultado de cada verificação (somente inserção)
-- ---------------------------------------------------------------------------
create table public.file_scans (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  attachment_id uuid not null references public.attachments (id) on delete cascade,
  verdict text not null check (verdict in ('limpo', 'infectado', 'suspeito', 'erro')),
  engine text not null,
  engine_version text,
  threats text[] not null default '{}',
  real_mime text,
  size_bytes bigint,
  sha256 text,
  checks jsonb not null default '{}'::jsonb,
  duration_ms int,
  created_at timestamptz not null default now()
);
create index file_scans_attachment on public.file_scans (attachment_id, created_at desc);
create trigger append_only before update or delete on public.file_scans for each row execute function private.tg_append_only();

alter table public.upload_policies enable row level security;
alter table public.file_scans enable row level security;
alter table public.upload_policies force row level security;
alter table public.file_scans force row level security;
create policy upload_policies_select on public.upload_policies for select to authenticated using (private.is_member(organization_id));
create policy file_scans_select on public.file_scans for select to authenticated
  using (private.has_permission(organization_id, 'security.manage') or private.has_permission(organization_id, 'audit.read')
         or exists (select 1 from public.attachments a where a.id = attachment_id
                    and private.staff_can_see_ticket_id(a.ticket_id)));
revoke insert, update, delete on public.upload_policies, public.file_scans from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Visibilidade: a equipe vê o REGISTRO (para saber que há arquivo em análise ou bloqueado);
-- o cliente só vê arquivo limpo. O ARQUIVO em si só é legível no bucket `evidence` (após limpo).
-- ---------------------------------------------------------------------------
create or replace function private.can_see_attachment(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attachments a
    left join public.tickets t on t.id = a.ticket_id
    left join public.equipment e on e.id = a.equipment_id
    where a.bucket = p_bucket and a.storage_path = p_path and a.upload_status <> 'falhou'
      and (
        ((a.ticket_id is not null and private.staff_can_see_ticket(t.organization_id, t.department_id, t.assigned_to, t.id))
          or (a.ticket_id is null and a.equipment_id is not null and private.has_permission(a.organization_id, 'equipment.read'))
          or (a.ticket_id is null and a.conversation_id is not null and private.has_permission(a.organization_id, 'conversation.read')))
          and (a.visibility <> 'restrito' or private.has_permission(a.organization_id, 'evidence.read.restricted'))
        or (a.visibility = 'cliente' and a.scan_status = 'limpo' and (
              (t.customer_id is not null and private.is_customer_of(t.customer_id))
              or (e.current_customer_id is not null and private.is_customer_of(e.current_customer_id))))
      )
  );
$$;

-- Envio para a quarentena: só no caminho exato registrado pelo próprio usuário
-- Checagem no servidor: o cliente não enxerga o registro em quarentena (RLS), mas pode enviar o arquivo que ele mesmo registrou
create or replace function private.can_upload_quarantine(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attachments a
                  where a.bucket = 'quarantine' and a.storage_path = p_path and a.upload_status = 'pendente'
                    and a.uploaded_by = (select auth.uid()));
$$;
grant execute on function private.can_upload_quarantine(text) to authenticated;
create policy elb_quarantine_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'quarantine' and private.can_upload_quarantine(name));
-- (sem política de leitura no bucket quarantine: ninguém baixa arquivo não verificado pela API)

-- ---------------------------------------------------------------------------
-- Registro de anexos passa a apontar para a quarentena e a respeitar a política
-- ---------------------------------------------------------------------------
create or replace function public.attachment_register(
  p_ticket uuid, p_file_name text, p_mime_type text, p_size_bytes bigint,
  p_visibility text default 'interno', p_evidence_type text default null, p_description text default null)
returns table (attachment_id uuid, bucket text, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets; v_id uuid := gen_random_uuid(); v_ext text := lower(substring(p_file_name from '\.([A-Za-z0-9]{1,8})$')); v_path text;
begin
  select * into v_ticket from public.tickets where id = p_ticket;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.write');
  if p_visibility = 'restrito' then perform private.require_permission(v_ticket.organization_id, 'evidence.read.restricted'); end if;
  perform private.check_upload_policy(v_ticket.organization_id, p_mime_type, p_size_bytes);
  v_path := v_ticket.organization_id || '/' || v_ticket.id || '/' || v_id || coalesce('.' || v_ext, '');
  insert into public.attachments (id, organization_id, ticket_id, equipment_id, bucket, storage_path, file_name, mime_type,
                                  size_bytes, source, visibility, evidence_type, description, uploaded_by, scan_status)
  values (v_id, v_ticket.organization_id, v_ticket.id, v_ticket.equipment_id, 'quarantine', v_path, left(p_file_name, 200), p_mime_type,
          p_size_bytes, 'interno', p_visibility, nullif(trim(p_evidence_type), ''), nullif(trim(p_description), ''), (select auth.uid()), 'quarentena');
  return query select v_id, 'quarantine'::text, v_path;
end $$;

create or replace function public.portal_attachment_register(
  p_ticket uuid, p_file_name text, p_mime_type text, p_size_bytes bigint, p_description text default null)
returns table (attachment_id uuid, bucket text, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets; v_id uuid := gen_random_uuid(); v_ext text := lower(substring(p_file_name from '\.([A-Za-z0-9]{1,8})$')); v_path text;
begin
  select * into v_ticket from public.tickets where id = p_ticket;
  if v_ticket.id is null or v_ticket.customer_id is null or not private.is_customer_of(v_ticket.customer_id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_ticket.status = 'encerrado' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  perform private.check_upload_policy(v_ticket.organization_id, p_mime_type, p_size_bytes);
  if (select count(*) from public.attachments a where a.ticket_id = v_ticket.id and a.source = 'portal'
        and a.created_at > now() - interval '1 day') >= 30 then
    raise exception 'ELB_RATE_LIMIT' using errcode = 'P0001';
  end if;
  v_path := v_ticket.organization_id || '/' || v_ticket.id || '/' || v_id || coalesce('.' || v_ext, '');
  insert into public.attachments (id, organization_id, ticket_id, equipment_id, bucket, storage_path, file_name, mime_type,
                                  size_bytes, source, visibility, description, uploaded_by, scan_status)
  values (v_id, v_ticket.organization_id, v_ticket.id, v_ticket.equipment_id, 'quarantine', v_path, left(p_file_name, 200), p_mime_type,
          p_size_bytes, 'portal', 'cliente', nullif(left(trim(p_description), 500), ''), (select auth.uid()), 'quarentena');
  return query select v_id, 'quarantine'::text, v_path;
end $$;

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
  -- Formato fora da política: registra o motivo na mensagem e não baixa
  perform private.check_upload_policy(c.organization_id, p_mime, p_size);
  v_ext := lower(substring(p_file_name from '\.([A-Za-z0-9]{1,8})$'));
  v_path := c.organization_id || '/' || coalesce(c.current_ticket_id::text, 'conversa-' || c.id) || '/' || v || coalesce('.' || v_ext, '');
  insert into public.attachments (id, organization_id, ticket_id, conversation_id, message_id, bucket, storage_path, file_name, mime_type,
                                  size_bytes, sha256, source, visibility, upload_status, scan_status)
  values (v, c.organization_id, c.current_ticket_id, c.id, m.id, 'quarantine', v_path, left(p_file_name, 200), p_mime, p_size, p_sha256,
          'whatsapp', 'interno', 'pendente', 'quarentena');
  update public.messages set attachment_id = v where id = m.id;
  return query select v, 'quarantine'::text, v_path;
end $$;

-- Upload concluído: arquivo em quarentena → fila do antivírus; arquivo já limpo → fila de análise
create or replace function private.tg_attachment_enqueue_analysis()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.upload_status = 'enviado' and (tg_op = 'INSERT' or old.upload_status is distinct from 'enviado') then
    if new.bucket = 'quarantine' then
      perform pgmq.send('file_scan', jsonb_build_object('attachment_id', new.id));
    elsif new.bucket = 'evidence' and new.scan_status = 'limpo' and new.analysis_status = 'nao_analisado' then
      perform pgmq.send('media_process', jsonb_build_object('attachment_id', new.id));
      update public.attachments set analysis_status = 'na_fila' where id = new.id;
    end if;
  end if;
  return null;
end $$;

-- A IA só recebe arquivo limpo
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
  where a.id = p_attachment and a.upload_status = 'enviado' and a.scan_status = 'limpo' and a.bucket = 'evidence';
$$;

-- ---------------------------------------------------------------------------
-- jobs_api do antivírus
-- ---------------------------------------------------------------------------
create or replace function jobs_api.queue_read(p_queue text, p_vt int default 120, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if p_queue not in ('docs_ingest', 'inbound', 'reports', 'file_scan') then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  return query select r.msg_id, r.read_ct, r.message from pgmq.read(p_queue, p_vt, p_qty) r;
end $$;

create or replace function jobs_api.queue_finish(p_queue text, p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_queue not in ('docs_ingest', 'inbound', 'ai_inbound', 'reports', 'file_scan') then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  if p_ok then
    perform pgmq.archive(p_queue, p_msg);
  elsif p_dead then
    execute format('select message from pgmq.%I where msg_id = $1', 'q_' || p_queue) into v_msg using p_msg;
    perform pgmq.send(p_queue || '_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete(p_queue, p_msg);
  end if;
end $$;

create or replace function jobs_api.scan_target(p_attachment uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'organization_id', a.organization_id, 'bucket', a.bucket, 'path', a.storage_path,
    'mime', a.mime_type, 'tamanho', a.size_bytes, 'status', a.scan_status, 'upload', a.upload_status,
    'politica', (select jsonb_object_agg(p.category, jsonb_build_object('mimes', p.mime_types, 'max', p.max_bytes, 'ativo', p.enabled))
                   from public.upload_policies p where p.organization_id = a.organization_id))
  from public.attachments a where a.id = p_attachment;
$$;

-- Grava o veredito. Limpo: o worker JÁ copiou o arquivo para `evidence` em p_clean_path; aqui o registro passa a apontar para lá.
create or replace function jobs_api.scan_result(p_attachment uuid, p_verdict text, p_engine text, p_engine_version text,
                                                p_threats text[], p_real_mime text, p_sha256 text, p_checks jsonb, p_duration int,
                                                p_clean_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.attachments; t public.tickets;
begin
  select * into a from public.attachments where id = p_attachment for update;
  if a.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.file_scans (organization_id, attachment_id, verdict, engine, engine_version, threats, real_mime, size_bytes, sha256, checks, duration_ms)
  values (a.organization_id, a.id, p_verdict, p_engine, p_engine_version, coalesce(p_threats, '{}'), p_real_mime, a.size_bytes, p_sha256,
          coalesce(p_checks, '{}'::jsonb), p_duration);
  if a.bucket <> 'quarantine' then return; end if; -- já resolvido (reentrega da fila)
  if a.ticket_id is not null then select * into t from public.tickets where id = a.ticket_id; end if;

  if p_verdict = 'limpo' then
    update public.attachments set bucket = 'evidence', storage_path = p_clean_path, scan_status = 'limpo', sha256 = coalesce(p_sha256, sha256),
           analysis_status = 'na_fila', analysis_error = null
     where id = a.id;
    perform pgmq.send('media_process', jsonb_build_object('attachment_id', a.id));
  elsif p_verdict in ('infectado', 'suspeito') then
    update public.attachments set scan_status = p_verdict, analysis_status = 'nao_suportado',
           analysis_error = 'Bloqueado pelo antivírus: ' || array_to_string(coalesce(p_threats, '{}'), ', '), sha256 = coalesce(p_sha256, sha256)
     where id = a.id;
    perform private.security_log(a.uploaded_by, 'arquivo_ameaca', 'worker',
      jsonb_build_object('anexo', a.id, 'arquivo', a.file_name, 'ameacas', p_threats, 'origem', a.source), a.organization_id);
    perform private.notify_roles(a.organization_id, 'security.manage', 'ameaca', 'Arquivo bloqueado pelo antivírus',
      a.file_name || ' (' || a.source || '): ' || array_to_string(coalesce(p_threats, '{}'), ', '),
      case when t.id is not null then '/protocolos/' || t.id else '/usuarios/seguranca' end);
    if t.id is not null then
      perform set_config('elb.actor_kind', 'system', true);
      perform private.ticket_event(t, 'evidencia', null, 'bloqueado', 'Arquivo bloqueado pelo antivírus: ' || a.file_name,
        jsonb_build_object('attachment_id', a.id));
    end if;
  else
    update public.attachments set scan_status = 'erro', analysis_error = left(array_to_string(coalesce(p_threats, '{}'), ', '), 300)
     where id = a.id;
  end if;
end $$;

-- Antivírus indisponível ou não configurado: o arquivo continua retido, com o motivo visível
create or replace function jobs_api.scan_pending(p_attachment uuid, p_reason text)
returns void language sql security definer set search_path = '' as $$
  update public.attachments set analysis_error = left(p_reason, 300)
   where id = p_attachment and bucket = 'quarantine' and scan_status = 'quarentena';
$$;

-- Ao configurar o antivírus, reenfileira o que ficou retido
create or replace function jobs_api.scan_requeue_pending()
returns int language plpgsql security definer set search_path = '' as $$
declare v int := 0; r record;
begin
  for r in select id from public.attachments where bucket = 'quarantine' and scan_status = 'quarentena' and upload_status = 'enviado'
             and analysis_error is not null loop
    perform pgmq.send('file_scan', jsonb_build_object('attachment_id', r.id));
    update public.attachments set analysis_error = null where id = r.id;
    v := v + 1;
  end loop;
  return v;
end $$;

revoke all on function jobs_api.scan_target(uuid), jobs_api.scan_result(uuid, text, text, text, text[], text, text, jsonb, int, text),
  jobs_api.scan_pending(uuid, text), jobs_api.scan_requeue_pending(), jobs_api.queue_read(text, int, int),
  jobs_api.queue_finish(text, bigint, boolean, text, boolean) from public, anon, authenticated;
grant execute on function jobs_api.scan_target(uuid), jobs_api.scan_result(uuid, text, text, text, text[], text, text, jsonb, int, text),
  jobs_api.scan_pending(uuid, text), jobs_api.scan_requeue_pending(), jobs_api.queue_read(text, int, int),
  jobs_api.queue_finish(text, bigint, boolean, text, boolean) to job_worker;

-- Organização nova nasce com a política de segurança e de arquivos padrão
create or replace function private.tg_organization_security_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.security_settings (organization_id) values (new.id) on conflict do nothing;
  perform private.default_upload_policies(new.id);
  return null;
end $$;
create trigger security_defaults after insert on public.organizations
  for each row execute function private.tg_organization_security_defaults();
