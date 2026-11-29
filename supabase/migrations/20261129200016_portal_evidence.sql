-- 0016 · Portal: o cliente envia evidências (fotos, vídeos, documentos) para os PRÓPRIOS protocolos.
-- Caminho controlado pelo servidor; visibilidade 'cliente' (ele vê o que enviou); origem 'portal'.
-- O upload continua passando pela política elb_evidence_insert (só no caminho registrado por ele).
create or replace function public.portal_attachment_register(
  p_ticket uuid,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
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
  if v_ticket.id is null or v_ticket.customer_id is null or not private.is_customer_of(v_ticket.customer_id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_ticket.status = 'encerrado' then
    raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.buckets b where b.id = 'evidence'
                 and (b.allowed_mime_types is null or p_mime_type = any (b.allowed_mime_types))) then
    raise exception 'ELB_FILE_TYPE_NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_size_bytes <= 0 or p_size_bytes > 52428800 then
    raise exception 'ELB_FILE_TOO_LARGE' using errcode = 'P0001';
  end if;
  -- Limite de abuso: até 30 envios por protocolo por dia pelo portal
  if (select count(*) from public.attachments a where a.ticket_id = v_ticket.id and a.source = 'portal'
        and a.created_at > now() - interval '1 day') >= 30 then
    raise exception 'ELB_RATE_LIMIT' using errcode = 'P0001';
  end if;

  v_path := v_ticket.organization_id || '/' || v_ticket.id || '/' || v_id || coalesce('.' || v_ext, '');
  insert into public.attachments (id, organization_id, ticket_id, equipment_id, bucket, storage_path, file_name, mime_type,
                                  size_bytes, source, visibility, description, uploaded_by)
  values (v_id, v_ticket.organization_id, v_ticket.id, v_ticket.equipment_id, 'evidence', v_path,
          left(p_file_name, 200), p_mime_type, p_size_bytes, 'portal', 'cliente',
          nullif(left(trim(p_description), 500), ''), (select auth.uid()));
  return query select v_id, 'evidence'::text, v_path;
end $$;

revoke execute on function public.portal_attachment_register(uuid, text, text, bigint, text) from public, anon;
grant execute on function public.portal_attachment_register(uuid, text, text, bigint, text) to authenticated;
