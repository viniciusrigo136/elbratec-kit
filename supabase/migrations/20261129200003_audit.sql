-- 0003 · Trilha de auditoria (spec §6.1, §17). Escrita por trigger; leitura só por RPC com audit.read.

create table private.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid,
  actor_id uuid,
  actor_kind text not null default 'human' check (actor_kind in ('human', 'ai', 'system', 'customer')),
  action text not null check (action in ('insert', 'update', 'delete')),
  entity text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create index audit_events_entity_idx on private.audit_events (entity, entity_id, at desc);
create index audit_events_org_at_idx on private.audit_events (organization_id, at desc);

-- Campos que nunca entram na auditoria (minimização LGPD)
create or replace function private.audit_strip(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select p - 'document_hash' - 'embedding' - 'content_tsv';
$$;

create or replace function private.tg_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then private.audit_strip(to_jsonb(old)) end;
  v_after jsonb := case when tg_op in ('INSERT', 'UPDATE') then private.audit_strip(to_jsonb(new)) end;
  v_row jsonb := coalesce(v_after, v_before);
  v_actor_kind text := coalesce(nullif(current_setting('elb.actor_kind', true), ''), 'human');
begin
  if tg_op = 'UPDATE' and v_before = v_after then
    return new;
  end if;
  insert into private.audit_events (organization_id, actor_id, actor_kind, action, entity, entity_id, before, after)
  values (
    nullif(v_row ->> 'organization_id', '')::uuid,
    (select auth.uid()),
    case when (select auth.uid()) is null and v_actor_kind = 'human' then 'system' else v_actor_kind end,
    lower(tg_op),
    tg_table_name,
    nullif(v_row ->> 'id', '')::uuid,
    v_before,
    v_after
  );
  return coalesce(new, old);
end $$;

-- Leitura paginada (mais recentes primeiro)
create or replace function public.audit_list(
  p_org uuid,
  p_entity text default null,
  p_entity_id uuid default null,
  p_before_id bigint default null,
  p_limit int default 50
)
returns table (
  id bigint, actor_id uuid, actor_name text, actor_kind text, action text,
  entity text, entity_id uuid, before jsonb, after jsonb, at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission(p_org, 'audit.read');
  return query
    select a.id, a.actor_id, p.full_name, a.actor_kind, a.action, a.entity, a.entity_id, a.before, a.after, a.at
    from private.audit_events a
    left join public.profiles p on p.id = a.actor_id
    where a.organization_id = p_org
      and (p_entity is null or a.entity = p_entity)
      and (p_entity_id is null or a.entity_id = p_entity_id)
      and (p_before_id is null or a.id < p_before_id)
    order by a.id desc
    limit least(greatest(p_limit, 1), 200);
end $$;
revoke execute on function public.audit_list(uuid, text, uuid, bigint, int) from public, anon;
grant execute on function public.audit_list(uuid, text, uuid, bigint, int) to authenticated;

create trigger audit after insert or update or delete on public.organizations for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.departments for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.memberships for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.approval_limits for each row execute function private.tg_audit();
