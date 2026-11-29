-- 0013 · Atendimento multicanal: conversas, mensagens, controle IA/humano, fila de saída (outbox),
-- webhooks, integrações, risco determinístico e notificações (spec §7–9; RN-20..37; ADR-004)

create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- Integrações: estado REAL (nunca simulado). Atualizado pelo worker e pelas funções de borda.
-- ---------------------------------------------------------------------------
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('whatsapp', 'ai_text', 'ai_embeddings', 'ai_vision', 'ai_transcription', 'ocpp', 'worker')),
  status text not null default 'nao_configurada' check (status in ('nao_configurada', 'configurada', 'ativa', 'erro', 'desativada')),
  -- Sem segredos: ex. {"phone_number_id": "...", "model": "..."}
  details jsonb not null default '{}'::jsonb,
  last_check_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  unique (organization_id, kind)
);
create unique index integrations_whatsapp_number on public.integrations ((details ->> 'phone_number_id'))
  where kind = 'whatsapp' and details ? 'phone_number_id';

-- ---------------------------------------------------------------------------
-- Termos de risco (RN-20): lista editável e versionada; o filtro roda NO BANCO, antes de qualquer IA
-- ---------------------------------------------------------------------------
create table public.risk_terms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  pattern text not null,
  category text not null check (category in ('fumaca', 'fogo', 'choque', 'queimado', 'isolamento', 'agua', 'dano', 'protecao')),
  active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (organization_id, pattern)
);

-- Texto de segurança aprovado, enviado sem IA quando há risco (versão por organização)
create table public.safety_messages (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  body text not null,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

-- Normalização: minúsculas, sem acento, espaços simples
create or replace function private.normalize_text(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(private.f_unaccent(coalesce(p, ''))), '\s+', ' ', 'g');
$$;

-- Devolve as categorias de risco encontradas (vazio = sem risco). Termos são prefixos de palavra.
create or replace function private.detect_risk(p_org uuid, p_text text)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct rt.category order by rt.category), '{}')
  from public.risk_terms rt
  where rt.organization_id = p_org and rt.active
    and private.normalize_text(p_text) ~ ('(^|[^a-z0-9])' || private.normalize_text(rt.pattern));
$$;

-- ---------------------------------------------------------------------------
-- Conversas e mensagens
-- ---------------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  channel text not null check (channel in ('whatsapp', 'portal')),
  -- WhatsApp: telefone E.164; portal: id do perfil do cliente
  external_ref text not null,
  display_name text,
  contact_id uuid references public.customer_contacts (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  status text not null default 'aberta' check (status in ('aberta', 'encerrada')),
  control_mode text not null default 'ai' check (control_mode in ('ai', 'human', 'paused')),
  control_owner_id uuid references public.profiles (id) on delete set null,
  control_version int not null default 1,
  control_changed_at timestamptz not null default now(),
  identity_level int not null default 0 check (identity_level between 0 and 2),
  identity_expires_at timestamptz,
  current_ticket_id uuid references public.tickets (id) on delete set null,
  risk_flag boolean not null default false,
  needs_human boolean not null default false,
  last_inbound_at timestamptz,
  window_expires_at timestamptz,
  last_message_at timestamptz,
  last_message_preview text,
  unread_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index conversations_open_unique on public.conversations (organization_id, channel, external_ref) where status = 'aberta';
create index conversations_org_last on public.conversations (organization_id, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  author_kind text not null check (author_kind in ('customer', 'ai', 'human', 'system')),
  author_id uuid references public.profiles (id) on delete set null,
  type text not null default 'text' check (type in ('text', 'image', 'audio', 'video', 'document', 'interactive', 'template', 'location', 'reaction', 'unsupported')),
  body text not null default '',
  attachment_id uuid references public.attachments (id) on delete set null,
  provider text,
  provider_message_id text,
  status text not null default 'received' check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'cancelled')),
  error text,
  is_internal_note boolean not null default false,
  risk_categories text[] not null default '{}',
  created_at timestamptz not null default now(),
  check (not is_internal_note or direction = 'out')
);
-- Deduplicação por id do provedor (CA-02)
create unique index messages_provider_unique on public.messages (provider, provider_message_id) where provider_message_id is not null;
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.ticket_messages (
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  primary key (ticket_id, message_id)
);

create table public.conversation_control_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  from_mode text not null,
  to_mode text not null,
  actor_kind text not null,
  actor_id uuid references public.profiles (id) on delete set null,
  reason text,
  control_version int not null,
  at timestamptz not null default now()
);

-- Fila de saída: nada é enviado direto; o dispatcher revalida o controle antes de enviar (ADR-004)
create table public.outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id uuid not null unique references public.messages (id) on delete cascade,
  channel text not null,
  author_kind text not null check (author_kind in ('ai', 'human', 'system')),
  control_version_at_enqueue int not null,
  idempotency_key text not null unique,
  status text not null default 'pendente' check (status in ('pendente', 'enviando', 'enviada', 'falhou', 'cancelada')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index outbox_pending_idx on public.outbox (next_attempt_at) where status = 'pendente';

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text not null,
  organization_id uuid references public.organizations (id) on delete set null,
  kind text not null check (kind in ('message', 'status', 'outro')),
  signature_valid boolean not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (provider, external_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('risco', 'atendimento_humano', 'falha_envio', 'ia_indisponivel', 'atribuicao')),
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc) where read_at is null;

create trigger set_updated_at before update on public.conversations for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.risk_terms for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.integrations for each row execute function private.tg_audit();
create trigger append_only before update or delete on public.conversation_control_events for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Visibilidade
-- ---------------------------------------------------------------------------
create or replace function private.can_see_conversation(p_conversation uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation
      and (private.has_permission(c.organization_id, 'conversation.read')
           or (c.channel = 'portal' and c.external_ref = (select auth.uid())::text))
  );
$$;
grant execute on function private.can_see_conversation(uuid) to authenticated;

alter table public.integrations enable row level security;
alter table public.risk_terms enable row level security;
alter table public.safety_messages enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.conversation_control_events enable row level security;
alter table public.outbox enable row level security;
alter table public.webhook_events enable row level security;
alter table public.notifications enable row level security;
alter table public.conversations force row level security;
alter table public.messages force row level security;
alter table public.outbox force row level security;
alter table public.webhook_events force row level security;
alter table public.notifications force row level security;

create policy integrations_select on public.integrations for select to authenticated
  using (private.is_member(organization_id));
create policy risk_terms_select on public.risk_terms for select to authenticated
  using (private.is_member(organization_id));
create policy risk_terms_write on public.risk_terms for insert to authenticated
  with check (private.has_permission(organization_id, 'automation.manage'));
create policy risk_terms_update on public.risk_terms for update to authenticated
  using (private.has_permission(organization_id, 'automation.manage'))
  with check (private.has_permission(organization_id, 'automation.manage'));
create policy safety_messages_select on public.safety_messages for select to authenticated
  using (private.is_member(organization_id));

create policy conversations_select on public.conversations for select to authenticated
  using (private.has_permission(organization_id, 'conversation.read')
         or (channel = 'portal' and external_ref = (select auth.uid())::text));
-- Cliente nunca vê notas internas nem mensagens canceladas
create policy messages_select on public.messages for select to authenticated
  using (
    private.has_permission(organization_id, 'conversation.read')
    or (not is_internal_note and status <> 'cancelled' and exists (
          select 1 from public.conversations c where c.id = conversation_id
            and c.channel = 'portal' and c.external_ref = (select auth.uid())::text))
  );
create policy ticket_messages_select on public.ticket_messages for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy control_events_select on public.conversation_control_events for select to authenticated
  using (private.has_permission(organization_id, 'conversation.read'));
create policy outbox_select on public.outbox for select to authenticated
  using (private.has_permission(organization_id, 'conversation.read'));
create policy webhook_events_select on public.webhook_events for select to authenticated
  using (organization_id is not null and private.has_permission(organization_id, 'integration.manage'));
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

revoke insert, update, delete on public.integrations, public.conversations, public.messages, public.ticket_messages,
  public.conversation_control_events, public.outbox, public.webhook_events, public.safety_messages from authenticated;
revoke delete on public.risk_terms from authenticated;
revoke insert, delete on public.notifications from authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Atualizações em tempo real para a central
alter publication supabase_realtime add table public.conversations, public.messages;

-- ---------------------------------------------------------------------------
-- Núcleo (private): mensagem recebida → conversa → risco → próxima etapa
-- ---------------------------------------------------------------------------
create or replace function private.notify_roles(p_org uuid, p_permission text, p_type text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (organization_id, recipient_id, type, title, body, link)
  select distinct p_org, m.profile_id, p_type, p_title, p_body, p_link
  from public.memberships m
  join public.membership_roles mr on mr.membership_id = m.id
  join public.role_permissions rp on rp.role_id = mr.role_id
  where m.organization_id = p_org and m.active and rp.permission_code = p_permission;
$$;

-- Fila de saída: cria a mensagem (queued) e o item de envio com a versão de controle do momento
create or replace function private.enqueue_outbound(
  p_conversation uuid, p_author_kind text, p_body text, p_author uuid default null, p_type text default 'text'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v_msg uuid;
begin
  select * into c from public.conversations where id = p_conversation;
  insert into public.messages (organization_id, conversation_id, direction, author_kind, author_id, type, body, status)
  values (c.organization_id, c.id, 'out', p_author_kind, p_author, p_type, p_body, 'queued')
  returning id into v_msg;
  insert into public.outbox (organization_id, conversation_id, message_id, channel, author_kind, control_version_at_enqueue, idempotency_key)
  values (c.organization_id, c.id, v_msg, c.channel, p_author_kind, c.control_version, 'msg:' || v_msg);
  update public.conversations set last_message_at = now(), last_message_preview = left(p_body, 140) where id = c.id;
  return v_msg;
end $$;

-- Abre protocolo a partir da conversa (sistema/IA), preservando a primeira manifestação
create or replace function private.conversation_open_ticket(
  p_conversation uuid, p_department text, p_classification text, p_title text, p_description text, p_priority text, p_actor_kind text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v_dept uuid; v_ticket public.tickets; v_first timestamptz; v_first_msg uuid;
begin
  select * into c from public.conversations where id = p_conversation for update;
  if c.current_ticket_id is not null and exists (
       select 1 from public.tickets t join public.ticket_statuses s on s.code = t.status
       where t.id = c.current_ticket_id and not s.is_final) then
    return c.current_ticket_id;
  end if;
  select id into v_dept from public.departments where organization_id = c.organization_id and code = p_department and active;
  if v_dept is null then
    select id into v_dept from public.departments where organization_id = c.organization_id and code = 'outros';
  end if;
  select m.created_at, m.id into v_first, v_first_msg from public.messages m
   where m.conversation_id = c.id and m.direction = 'in' order by m.created_at limit 1;
  perform set_config('elb.actor_kind', p_actor_kind, true);
  insert into public.tickets (organization_id, protocol_number, department_id, classification, priority, priority_locked, status,
                              channel, title, description, customer_id, contact_id, first_manifestation_at,
                              first_manifestation_message_id)
  values (c.organization_id, private.fn_next_protocol('ELB'), v_dept, coalesce(p_classification, 'SUP'), p_priority,
          p_priority = 'critica', 'novo', c.channel, left(coalesce(nullif(trim(p_title), ''), 'Atendimento'), 200),
          coalesce(p_description, ''), c.customer_id, c.contact_id, coalesce(v_first, now()), v_first_msg)
  returning * into v_ticket;
  perform private.ticket_event(v_ticket, 'aberto', null, 'novo', null,
    jsonb_build_object('protocol_number', v_ticket.protocol_number, 'channel', c.channel, 'priority', p_priority,
                       'conversation_id', c.id));
  insert into public.ticket_messages (ticket_id, message_id) select v_ticket.id, m.id from public.messages m where m.conversation_id = c.id
  on conflict do nothing;
  perform private.ticket_apply_sla(v_ticket.id);
  update public.conversations set current_ticket_id = v_ticket.id where id = c.id;
  return v_ticket.id;
end $$;

-- Troca de controle (sempre incrementa a versão: itens de IA enfileirados antes ficam inválidos)
create or replace function private.set_control(p_conversation uuid, p_mode text, p_owner uuid, p_actor_kind text, p_reason text)
returns int language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v int;
begin
  select * into c from public.conversations where id = p_conversation for update;
  update public.conversations
     set control_mode = p_mode, control_owner_id = p_owner, control_version = control_version + 1,
         control_changed_at = now(), needs_human = (p_mode = 'human' and p_owner is null)
   where id = p_conversation returning control_version into v;
  insert into public.conversation_control_events (organization_id, conversation_id, from_mode, to_mode, actor_kind, actor_id, reason, control_version)
  values (c.organization_id, c.id, c.control_mode, p_mode, p_actor_kind, (select auth.uid()), p_reason, v);
  -- Cancela respostas automáticas pendentes (também revalidado no envio)
  if p_mode <> 'ai' then
    update public.outbox o set status = 'cancelada', last_error = 'Controle da conversa mudou'
      where o.conversation_id = c.id and o.status = 'pendente' and o.author_kind = 'ai';
    update public.messages m set status = 'cancelled'
      where m.conversation_id = c.id and m.status = 'queued' and m.author_kind = 'ai';
  end if;
  return v;
end $$;

-- Mensagem recebida (WhatsApp já normalizado pelo worker, ou portal). Idempotente pelo id do provedor.
create or replace function private.inbound_message(
  p_org uuid, p_channel text, p_external_ref text, p_display_name text, p_type text, p_body text,
  p_provider text, p_provider_message_id text, p_sent_at timestamptz default now()
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  v_contact public.customer_contacts;
  v_msg uuid;
  v_risk text[];
  v_safety text;
  v_ticket uuid;
  v_enqueue_ai boolean := false;
begin
  if p_provider_message_id is not null and exists (
     select 1 from public.messages where provider = p_provider and provider_message_id = p_provider_message_id) then
    return jsonb_build_object('duplicate', true);
  end if;

  select * into c from public.conversations
   where organization_id = p_org and channel = p_channel and external_ref = p_external_ref and status = 'aberta' for update;
  if c.id is null then
    if p_channel = 'whatsapp' then
      select * into v_contact from public.customer_contacts where organization_id = p_org and phone_e164 = p_external_ref;
    end if;
    insert into public.conversations (organization_id, channel, external_ref, display_name, contact_id, customer_id)
    values (p_org, p_channel, p_external_ref, p_display_name, v_contact.id,
            coalesce(v_contact.customer_id,
                     case when p_channel = 'portal' then (select cm.customer_id from public.customer_memberships cm
                                                           where cm.profile_id::text = p_external_ref limit 1) end))
    returning * into c;
  end if;

  v_risk := private.detect_risk(p_org, p_body);
  insert into public.messages (organization_id, conversation_id, direction, author_kind, type, body, provider, provider_message_id,
                               status, risk_categories, created_at)
  values (p_org, c.id, 'in', 'customer', p_type, coalesce(p_body, ''), p_provider, p_provider_message_id, 'received', v_risk,
          least(coalesce(p_sent_at, now()), now()))
  returning id into v_msg;
  update public.conversations
     set last_inbound_at = now(), window_expires_at = now() + interval '24 hours', last_message_at = now(),
         last_message_preview = left(coalesce(nullif(p_body, ''), '[' || p_type || ']'), 140), unread_count = unread_count + 1,
         display_name = coalesce(display_name, p_display_name)
   where id = c.id;
  if c.current_ticket_id is not null then
    insert into public.ticket_messages (ticket_id, message_id) values (c.current_ticket_id, v_msg) on conflict do nothing;
  end if;

  -- RN-20/21: risco detectado → crítico, travado, mensagem de segurança aprovada, humanos notificados, IA sai de cena
  if cardinality(v_risk) > 0 then
    -- Setor: o do protocolo em andamento; sem protocolo, 'outros' até a equipe classificar
    v_ticket := private.conversation_open_ticket(c.id,
      coalesce((select d.code from public.tickets t join public.departments d on d.id = t.department_id where t.id = c.current_ticket_id), 'outros'),
      'SUP', 'Risco relatado pelo cliente', p_body, 'critica', 'system');
    update public.tickets set priority = 'critica', priority_locked = true,
           risk_flags = (select array(select distinct unnest(risk_flags || v_risk)))
     where id = v_ticket;
    perform private.ticket_event((select t from public.tickets t where t.id = v_ticket), 'risco', null, array_to_string(v_risk, ','),
      'Risco detectado automaticamente na mensagem do cliente', jsonb_build_object('message_id', v_msg));
    perform private.ticket_apply_sla(v_ticket);
    if not c.risk_flag then
      select body into v_safety from public.safety_messages where organization_id = p_org;
      if v_safety is not null then
        perform private.enqueue_outbound(c.id, 'system', v_safety);
      end if;
    end if;
    update public.conversations set risk_flag = true where id = c.id;
    perform private.set_control(c.id, 'human', null, 'system', 'Risco detectado: ' || array_to_string(v_risk, ', '));
    perform private.notify_roles(p_org, 'ticket.priority.unlock', 'risco', 'Risco elétrico relatado',
      left(p_body, 200), '/atendimentos?c=' || c.id);
  elsif c.control_mode = 'ai' then
    v_enqueue_ai := true;
    perform pgmq.send('ai_inbound', jsonb_build_object('conversation_id', c.id, 'message_id', v_msg,
                                                     'control_version', c.control_version));
  end if;

  return jsonb_build_object('duplicate', false, 'conversation_id', c.id, 'message_id', v_msg, 'risk', v_risk,
                            'ai_enqueued', v_enqueue_ai);
end $$;

select pgmq.create('inbound');
select pgmq.create('inbound_dlq');
select pgmq.create('ai_inbound');
select pgmq.create('ai_inbound_dlq');

-- ---------------------------------------------------------------------------
-- RPCs da equipe
-- ---------------------------------------------------------------------------
create or replace function public.conversation_take_over(p_conversation uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'conversation.takeover');
  update public.conversations set unread_count = 0 where id = c.id;
  if c.current_ticket_id is not null then
    perform set_config('elb.actor_kind', 'human', true);
    begin
      perform public.ticket_change_status(c.current_ticket_id, 'atendimento_humano', 'Atendente assumiu a conversa');
    exception when others then null; -- status atual pode não permitir; o controle da conversa é o que importa
    end;
  end if;
  return private.set_control(c.id, 'human', (select auth.uid()), 'human', 'Assumiu a conversa');
end $$;

create or replace function public.conversation_return_to_ai(p_conversation uuid, p_reason text)
returns int language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'conversation.return_ai');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  -- RN-21: conversa com risco não volta para a IA
  if c.risk_flag then raise exception 'ELB_RISK_NEEDS_HUMAN' using errcode = 'P0001'; end if;
  return private.set_control(c.id, 'ai', null, 'human', trim(p_reason));
end $$;

create or replace function public.conversation_send_human(p_conversation uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'conversation.reply');
  if nullif(trim(p_body), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  -- Humano só escreve com a conversa sob controle humano e sendo o responsável (sem respostas concorrentes)
  if c.control_mode <> 'human' or c.control_owner_id is distinct from (select auth.uid()) then
    raise exception 'ELB_TAKE_OVER_FIRST' using errcode = 'P0001';
  end if;
  return private.enqueue_outbound(c.id, 'human', trim(p_body), (select auth.uid()));
end $$;

create or replace function public.conversation_add_note(p_conversation uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v uuid;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'conversation.read');
  if nullif(trim(p_body), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.messages (organization_id, conversation_id, direction, author_kind, author_id, body, status, is_internal_note)
  values (c.organization_id, c.id, 'out', 'human', (select auth.uid()), trim(p_body), 'sent', true) returning id into v;
  return v;
end $$;

create or replace function public.conversation_mark_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_see_conversation(p_conversation) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  update public.conversations set unread_count = 0 where id = p_conversation;
end $$;

-- Abrir protocolo pela central (humano) ou vincular a um existente
create or replace function public.conversation_open_ticket(p_conversation uuid, p_department text, p_classification text, p_title text, p_priority text default 'normal')
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'ticket.write');
  return private.conversation_open_ticket(c.id, p_department, p_classification, p_title, '', p_priority, 'human');
end $$;

create or replace function public.conversation_link(p_conversation uuid, p_customer uuid, p_ticket uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation for update;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'customer.write');
  if p_customer is not null and not exists (select 1 from public.customers where id = p_customer and organization_id = c.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  if p_ticket is not null and not exists (select 1 from public.tickets where id = p_ticket and organization_id = c.organization_id) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  update public.conversations set customer_id = coalesce(p_customer, customer_id), current_ticket_id = coalesce(p_ticket, current_ticket_id)
   where id = c.id;
  if p_ticket is not null then
    insert into public.ticket_messages (ticket_id, message_id) select p_ticket, m.id from public.messages m where m.conversation_id = c.id
    on conflict do nothing;
  end if;
end $$;

-- Portal do cliente: escrever para a Elbratec (identidade nível 2 = sessão autenticada no portal)
create or replace function public.portal_send_message(p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_name text; r jsonb;
begin
  if (select auth.uid()) is null then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  if nullif(trim(p_body), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  select c.organization_id into v_org from public.customer_memberships cm join public.customers c on c.id = cm.customer_id
   where cm.profile_id = (select auth.uid()) limit 1;
  if v_org is null then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  select full_name into v_name from public.profiles where id = (select auth.uid());
  r := private.inbound_message(v_org, 'portal', (select auth.uid())::text, v_name, 'text', left(trim(p_body), 4000),
                               'portal', gen_random_uuid()::text);
  update public.conversations set identity_level = 2, identity_expires_at = now() + interval '24 hours'
   where id = (r ->> 'conversation_id')::uuid;
  return r;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.conversation_take_over(uuid)', 'public.conversation_return_to_ai(uuid, text)', 'public.conversation_send_human(uuid, text)',
    'public.conversation_add_note(uuid, text)', 'public.conversation_mark_read(uuid)',
    'public.conversation_open_ticket(uuid, text, text, text, text)', 'public.conversation_link(uuid, uuid, uuid)',
    'public.portal_send_message(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Webhook (Edge Function com chave de serviço): grava ANTES de processar e enfileira. Idempotente.
create or replace function public.webhook_ingest(p_provider text, p_external_id text, p_kind text, p_signature_valid boolean, p_payload jsonb, p_org uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.webhook_events (provider, external_id, organization_id, kind, signature_valid, payload)
  values (p_provider, p_external_id, p_org, p_kind, p_signature_valid, p_payload)
  on conflict (provider, external_id) do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('duplicate', true); end if;
  if p_signature_valid then
    perform pgmq.send('inbound', jsonb_build_object('webhook_event_id', v_id));
  end if;
  return jsonb_build_object('duplicate', false, 'id', v_id);
end $$;
revoke execute on function public.webhook_ingest(text, text, text, boolean, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.webhook_ingest(text, text, text, boolean, jsonb, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Worker (job_worker): filas genéricas, entrada normalizada e fila de saída
-- ---------------------------------------------------------------------------
create or replace function jobs_api.queue_read(p_queue text, p_vt int default 120, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if p_queue not in ('docs_ingest', 'inbound') then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  return query select r.msg_id, r.read_ct, r.message from pgmq.read(p_queue, p_vt, p_qty) r;
end $$;

create or replace function jobs_api.queue_finish(p_queue text, p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_queue not in ('docs_ingest', 'inbound', 'ai_inbound') then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  if p_ok then
    perform pgmq.archive(p_queue, p_msg);
  elsif p_dead then
    execute format('select message from pgmq.%I where msg_id = $1', 'q_' || p_queue) into v_msg using p_msg;
    perform pgmq.send(p_queue || '_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete(p_queue, p_msg);
  end if;
end $$;

create or replace function jobs_api.webhook_event(p_id uuid)
returns table (id uuid, provider text, organization_id uuid, kind text, payload jsonb, processed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select w.id, w.provider, w.organization_id, w.kind, w.payload, w.processed_at from public.webhook_events w where w.id = p_id;
$$;

create or replace function jobs_api.webhook_done(p_id uuid, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.webhook_events set processed_at = case when p_error is null then now() else processed_at end, error = p_error where id = p_id;
$$;

-- Organização dona do número de WhatsApp (phone_number_id do provedor)
create or replace function jobs_api.org_for_whatsapp_number(p_phone_number_id text)
returns uuid language sql stable security definer set search_path = '' as $$
  select organization_id from public.integrations where kind = 'whatsapp' and details ->> 'phone_number_id' = p_phone_number_id;
$$;

create or replace function jobs_api.inbound_message(
  p_org uuid, p_channel text, p_external_ref text, p_display_name text, p_type text, p_body text,
  p_provider text, p_provider_message_id text, p_sent_at timestamptz
) returns jsonb language sql security definer set search_path = '' as $$
  select private.inbound_message(p_org, p_channel, p_external_ref, p_display_name, p_type, p_body, p_provider, p_provider_message_id, p_sent_at);
$$;

-- Status de entrega do provedor (sent/delivered/read/failed)
create or replace function jobs_api.message_status(p_provider text, p_provider_message_id text, p_status text, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.messages;
begin
  update public.messages set status = p_status, error = coalesce(p_error, error)
   where provider = p_provider and provider_message_id = p_provider_message_id
     and (case status when 'read' then 4 when 'delivered' then 3 when 'sent' then 2 else 1 end)
       < (case p_status when 'read' then 4 when 'delivered' then 3 when 'sent' then 2 else 5 end)
  returning * into m;
  if p_status = 'failed' and m.id is not null then
    perform private.notify_roles(m.organization_id, 'conversation.reply', 'falha_envio', 'Mensagem não entregue', p_error,
      '/atendimentos?c=' || m.conversation_id);
  end if;
end $$;

-- Reserva itens pendentes. Revalida o controle (ADR-004): resposta automática com versão antiga é cancelada.
create or replace function jobs_api.outbox_claim(p_limit int default 10)
returns table (outbox_id uuid, message_id uuid, conversation_id uuid, organization_id uuid, channel text, to_ref text, body text,
               msg_type text, window_open boolean, attempts int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare r record;
begin
  for r in
    select o.id, o.author_kind, o.control_version_at_enqueue, c.control_mode, c.control_version
    from public.outbox o join public.conversations c on c.id = o.conversation_id
    where o.status = 'pendente' and o.next_attempt_at <= now()
    order by o.created_at
    limit p_limit
    for update of o, c skip locked
  loop
    if r.author_kind = 'ai' and (r.control_mode <> 'ai' or r.control_version <> r.control_version_at_enqueue) then
      update public.outbox set status = 'cancelada', last_error = 'Controle da conversa mudou antes do envio' where id = r.id;
      update public.messages set status = 'cancelled' where id = (select o.message_id from public.outbox o where o.id = r.id);
    else
      update public.outbox set status = 'enviando', attempts = attempts + 1 where id = r.id;
    end if;
  end loop;
  return query
    select o.id, o.message_id, o.conversation_id, o.organization_id, o.channel, c.external_ref, m.body, m.type,
           coalesce(c.window_expires_at > now(), false), o.attempts
    from public.outbox o join public.conversations c on c.id = o.conversation_id join public.messages m on m.id = o.message_id
    where o.status = 'enviando' and o.next_attempt_at <= now();
end $$;

create or replace function jobs_api.outbox_result(p_outbox uuid, p_ok boolean, p_provider text default null, p_provider_message_id text default null,
                                                  p_error text default null, p_retry boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.outbox;
begin
  select * into o from public.outbox where id = p_outbox for update;
  if p_ok then
    update public.outbox set status = 'enviada', sent_at = now(), last_error = null where id = o.id;
    update public.messages set status = case when o.channel = 'portal' then 'delivered' else 'sent' end,
           provider = coalesce(p_provider, provider), provider_message_id = coalesce(p_provider_message_id, provider_message_id)
     where id = o.message_id;
  elsif p_retry and o.attempts < 5 then
    update public.outbox set status = 'pendente', last_error = left(p_error, 1000),
           next_attempt_at = now() + make_interval(secs => 30 * power(2, o.attempts)) where id = o.id;
  else
    update public.outbox set status = 'falhou', last_error = left(p_error, 1000) where id = o.id;
    update public.messages set status = 'failed', error = left(p_error, 1000) where id = o.message_id;
    perform private.notify_roles(o.organization_id, 'conversation.reply', 'falha_envio', 'Mensagem não enviada', p_error,
      '/atendimentos?c=' || o.conversation_id);
  end if;
end $$;

-- Estado real das integrações, informado pelo worker
create or replace function jobs_api.integration_report(p_org uuid, p_kind text, p_status text, p_details jsonb, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.integrations (organization_id, kind, status, details, last_check_at, last_error, updated_at)
  values (p_org, p_kind, p_status, coalesce(p_details, '{}'::jsonb), now(), p_error, now())
  on conflict (organization_id, kind) do update
    set status = excluded.status,
        details = public.integrations.details || excluded.details,
        last_check_at = now(), last_error = excluded.last_error, updated_at = now();
$$;

create or replace function jobs_api.organizations()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.organizations;
$$;

revoke all on all functions in schema jobs_api from public, anon, authenticated;
grant execute on all functions in schema jobs_api to job_worker;
