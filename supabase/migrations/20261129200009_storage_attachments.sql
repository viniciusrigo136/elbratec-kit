-- 0009 · Storage privado e anexos (spec §6.1, §17; BANCO_DE_DADOS.md §6)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('evidence', 'evidence', false, 52428800,
   array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf', 'video/mp4', 'video/quicktime',
         'audio/ogg', 'audio/mpeg', 'audio/mp4', 'text/plain', 'text/csv']),
  ('documents', 'documents', false, 104857600, array['application/pdf', 'image/jpeg', 'image/png',
   'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv']),
  ('reports', 'reports', false, 52428800, array['application/pdf']),
  ('quarantine', 'quarantine', false, 104857600, null),
  ('branding', 'branding', true, 2097152, array['image/svg+xml', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid references public.tickets (id) on delete restrict,
  equipment_id uuid references public.equipment (id) on delete restrict,
  message_id uuid,
  bucket text not null default 'evidence' check (bucket in ('evidence', 'documents', 'reports', 'quarantine')),
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  source text not null check (source in ('whatsapp', 'portal', 'tecnico', 'sistema', 'interno')),
  visibility text not null default 'interno' check (visibility in ('cliente', 'interno', 'restrito')),
  upload_status text not null default 'pendente' check (upload_status in ('pendente', 'enviado', 'falhou')),
  -- Antivírus entra na Fase 4 (worker media_process); até lá o arquivo é marcado como não verificado
  scan_status text not null default 'nao_verificado'
    check (scan_status in ('nao_verificado', 'quarentena', 'limpo', 'infectado', 'erro')),
  contains_sensitive boolean not null default false,
  evidence_type text,
  checklist_item_code text,
  description text,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (bucket, storage_path),
  check (ticket_id is not null or equipment_id is not null)
);
create index attachments_ticket_idx on public.attachments (ticket_id);
create index attachments_equipment_idx on public.attachments (equipment_id);

create trigger audit after insert or update or delete on public.attachments for each row execute function private.tg_audit();

alter table public.attachments enable row level security;
alter table public.attachments force row level security;

create or replace function private.can_see_attachment(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attachments a
    left join public.tickets t on t.id = a.ticket_id
    left join public.equipment e on e.id = a.equipment_id
    where a.bucket = p_bucket and a.storage_path = p_path and a.upload_status <> 'falhou'
      and a.scan_status <> 'infectado'
      and (
        -- equipe: quem vê o protocolo (ou o equipamento) vê o anexo; restrito exige permissão extra
        ((a.ticket_id is not null and private.staff_can_see_ticket(t.organization_id, t.department_id, t.assigned_to, t.id))
          or (a.ticket_id is null and private.has_permission(a.organization_id, 'equipment.read')))
          and (a.visibility <> 'restrito' or private.has_permission(a.organization_id, 'evidence.read.restricted'))
        -- cliente: só anexos marcados como visíveis ao cliente, do próprio protocolo/equipamento
        or (a.visibility = 'cliente' and (
              (t.customer_id is not null and private.is_customer_of(t.customer_id))
              or (e.current_customer_id is not null and private.is_customer_of(e.current_customer_id))))
      )
  );
$$;
grant execute on function private.can_see_attachment(text, text) to authenticated;

create policy attachments_select on public.attachments for select to authenticated
  using (private.can_see_attachment(bucket, storage_path));
revoke insert, update, delete on public.attachments from authenticated;

-- Registro do anexo ANTES do upload: define caminho controlado pelo servidor ({org}/{ticket}/{id})
create or replace function public.attachment_register(
  p_ticket uuid,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_visibility text default 'interno',
  p_evidence_type text default null,
  p_description text default null
)
returns table (attachment_id uuid, bucket text, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_id uuid := gen_random_uuid();
  v_ext text := lower(substring(p_file_name from '\.([A-Za-z0-9]{1,8})$'));
  v_path text;
begin
  select * into v_ticket from public.tickets where id = p_ticket;
  if v_ticket.id is null or not private.staff_can_see_ticket(v_ticket.organization_id, v_ticket.department_id, v_ticket.assigned_to, v_ticket.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform private.require_permission(v_ticket.organization_id, 'ticket.write');
  if p_visibility = 'restrito' then
    perform private.require_permission(v_ticket.organization_id, 'evidence.read.restricted');
  end if;
  if not exists (select 1 from storage.buckets b where b.id = 'evidence'
                 and (b.allowed_mime_types is null or p_mime_type = any (b.allowed_mime_types))) then
    raise exception 'ELB_FILE_TYPE_NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_size_bytes <= 0 or p_size_bytes > 52428800 then
    raise exception 'ELB_FILE_TOO_LARGE' using errcode = 'P0001';
  end if;

  v_path := v_ticket.organization_id || '/' || v_ticket.id || '/' || v_id || coalesce('.' || v_ext, '');
  insert into public.attachments (id, organization_id, ticket_id, equipment_id, bucket, storage_path, file_name, mime_type,
                                  size_bytes, source, visibility, evidence_type, description, uploaded_by)
  values (v_id, v_ticket.organization_id, v_ticket.id, v_ticket.equipment_id, 'evidence', v_path,
          left(p_file_name, 200), p_mime_type, p_size_bytes, 'interno', p_visibility,
          nullif(trim(p_evidence_type), ''), nullif(trim(p_description), ''), (select auth.uid()));
  return query select v_id, 'evidence'::text, v_path;
end $$;

-- Confirmação após o upload (ou registro de falha)
create or replace function public.attachment_confirm(p_attachment uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_att public.attachments; v_ticket public.tickets;
begin
  select * into v_att from public.attachments where id = p_attachment for update;
  if v_att.id is null or v_att.uploaded_by is distinct from (select auth.uid()) or v_att.upload_status <> 'pendente' then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_ok and not exists (select 1 from storage.objects o where o.bucket_id = v_att.bucket and o.name = v_att.storage_path) then
    raise exception 'ELB_UPLOAD_MISSING' using errcode = 'P0001';
  end if;
  update public.attachments set upload_status = case when p_ok then 'enviado' else 'falhou' end where id = p_attachment;
  if p_ok and v_att.ticket_id is not null then
    select * into v_ticket from public.tickets where id = v_att.ticket_id;
    perform private.ticket_event(v_ticket, 'anexo', null, v_att.file_name, null,
      jsonb_build_object('attachment_id', v_att.id, 'visibility', v_att.visibility));
  end if;
end $$;

revoke execute on function public.attachment_register(uuid, text, text, bigint, text, text, text) from public, anon;
revoke execute on function public.attachment_confirm(uuid, boolean) from public, anon;
grant execute on function public.attachment_register(uuid, text, text, bigint, text, text, text) to authenticated;
grant execute on function public.attachment_confirm(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Políticas de Storage (storage.objects já tem RLS habilitado pelo Supabase)
-- ---------------------------------------------------------------------------
-- Leitura (e signed URL) só para quem pode ver o anexo registrado
create policy elb_evidence_select on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and private.can_see_attachment(bucket_id, name));

-- Upload só no caminho exato de um anexo pendente registrado pelo próprio usuário
create policy elb_evidence_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and exists (
      select 1 from public.attachments a
      where a.bucket = 'evidence' and a.storage_path = name
        and a.upload_status = 'pendente' and a.uploaded_by = (select auth.uid())
    )
  );
-- Sem update/delete de evidências pela API (preservação de prova)

create policy elb_branding_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'branding');
