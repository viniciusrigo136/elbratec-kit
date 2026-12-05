-- 0027 · Comissionamento por número de série (COMISSIONAMENTO_E_MANUTENCAO.md §1): itens mínimos, evidência obrigatória
-- onde indicado (item sem evidência nunca é aprovado por omissão), conclusão que atualiza o equipamento e agenda manutenção,
-- relatório PDF com hash e aceite rastreável. Fotos usam o fluxo de anexos do protocolo COM (quarentena + antivírus).

alter table public.ticket_events drop constraint ticket_events_type_check;
alter table public.ticket_events add constraint ticket_events_type_check check (type in (
  'aberto', 'status', 'prioridade', 'atribuicao', 'classificacao', 'setor', 'vinculo', 'nota', 'anexo', 'edicao', 'risco',
  'prazo', 'checklist', 'evidencia', 'diagnostico', 'relatorio', 'garantia', 'parecer', 'decisao', 'rma', 'ordem_servico',
  'visita', 'automacao', 'escalonamento', 'comissionamento', 'caso'));

-- Relatórios: novo tipo e hash do PDF gerado (o aceite guarda o hash do relatório aceito)
alter table public.reports drop constraint reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in ('triagem', 'comissionamento'));
alter table public.reports add column sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');

drop function jobs_api.report_done(uuid, text, boolean, text);
create or replace function jobs_api.report_done(p_report uuid, p_path text, p_ok boolean, p_error text default null, p_sha256 text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.reports set status = case when p_ok then 'gerado' else 'falhou' end,
         storage_path = case when p_ok then p_path end, error = case when p_ok then null else left(p_error, 1000) end,
         sha256 = case when p_ok then p_sha256 end, generated_at = now()
   where id = p_report and status = 'pendente';
end $$;
revoke all on function jobs_api.report_done(uuid, text, boolean, text, text) from public, anon, authenticated;
grant execute on function jobs_api.report_done(uuid, text, boolean, text, text) to job_worker;

create table public.commissionings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  equipment_id uuid not null references public.equipment (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  technician_id uuid not null references public.technicians (id) on delete restrict,
  site jsonb not null default '{}'::jsonb check (jsonb_typeof(site) = 'object'),
  status text not null default 'em_andamento' check (status in ('em_andamento', 'concluido', 'aceito', 'recusado', 'cancelado')),
  result text check (result in ('aprovado', 'com_pendencias')),
  firmware text,
  ocpp_id text,
  performed_at timestamptz,
  report_id uuid references public.reports (id) on delete restrict,
  -- Aceite rastreável (nome, documento parcial, data/hora, IP/dispositivo, hash do relatório aceito)
  accepted_by_name text,
  accepted_document_partial text check (accepted_document_partial is null or accepted_document_partial ~ '^[0-9*.\-/ ]{4,20}$'),
  accepted_channel text check (accepted_channel in ('presencial', 'portal')),
  accepted_at timestamptz,
  accepted_ip text,
  accepted_user_agent text,
  accepted_report_sha256 text,
  refusal_reason text,
  cancel_reason text,
  started_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('aceito', 'recusado') or (accepted_by_name is not null and accepted_at is not null and accepted_report_sha256 is not null))
);
create unique index commissionings_one_open on public.commissionings (equipment_id) where status = 'em_andamento';
create index commissionings_org_time on public.commissionings (organization_id, created_at desc);
alter table public.reports add column commissioning_id uuid references public.commissionings (id) on delete restrict;

create table public.commissioning_items (
  commissioning_id uuid not null references public.commissionings (id) on delete cascade,
  code text not null,
  position int not null,
  title text not null,
  requires_evidence boolean not null default false,
  unit text,
  result text not null default 'pendente' check (result in ('pendente', 'aprovado', 'reprovado', 'nao_aplicavel')),
  measured_value numeric,
  value_text text,
  evidence_ids uuid[] not null default '{}',
  note text,
  recorded_by uuid references public.profiles (id),
  recorded_at timestamptz,
  primary key (commissioning_id, code),
  -- Item com evidência obrigatória não é aprovado sem foto/arquivo vinculado
  check (result <> 'aprovado' or not requires_evidence or cardinality(evidence_ids) > 0),
  check (result <> 'nao_aplicavel' or nullif(trim(note), '') is not null)
);

create trigger set_updated_at before update on public.commissionings for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update on public.commissionings for each row execute function private.tg_audit();
create trigger audit after insert or update on public.commissioning_items for each row execute function private.tg_audit();

alter table public.commissionings enable row level security;
alter table public.commissioning_items enable row level security;
alter table public.commissionings force row level security;
alter table public.commissioning_items force row level security;
create policy commissionings_select on public.commissionings for select to authenticated
  using (private.has_permission(organization_id, 'equipment.read') and private.staff_can_see_ticket_id(ticket_id));
create policy commissioning_items_select on public.commissioning_items for select to authenticated
  using (exists (select 1 from public.commissionings c where c.id = commissioning_id
                  and private.has_permission(c.organization_id, 'equipment.read') and private.staff_can_see_ticket_id(c.ticket_id)));
revoke insert, update, delete on public.commissionings, public.commissioning_items from authenticated;

-- Itens mínimos (doc §1). Valores de referência (torque, tensão) vêm do manual aprovado; aqui só se registra o medido.
create or replace function private.commissioning_template()
returns table (code text, ord int, title text, requires_evidence boolean, unit text)
language sql immutable set search_path = '' as $$
  values
    ('fotos_antes', 1, 'Fotos do local antes da instalação', true, null::text),
    ('etiqueta', 2, 'Etiqueta / número de série conferido', true, null),
    ('protecoes', 3, 'Instalação e proteções (disjuntor, DR, DPS) conforme projeto', true, null),
    ('condutores', 4, 'Condutores: bitola e terminações', true, null),
    ('tensao', 5, 'Tensão de alimentação medida', true, 'V'),
    ('aterramento', 6, 'Aterramento medido', true, 'Ω'),
    ('torque', 7, 'Torque das conexões (valor do manual aprovado)', false, 'N·m'),
    ('vedacao', 8, 'Vedação e prensa-cabos', true, null),
    ('fixacao', 9, 'Fixação / base', true, null),
    ('ventilacao', 10, 'Ventilação e afastamentos', false, null),
    ('firmware', 11, 'Firmware instalado', true, null),
    ('internet', 12, 'Conectividade de rede', false, null),
    ('ocpp', 13, 'Conexão OCPP com a plataforma', true, null),
    ('conectores', 14, 'Conectores e cabo de recarga', true, null),
    ('teste_recarga', 15, 'Teste de recarga com veículo', true, null),
    ('potencia', 16, 'Potência e estabilidade durante a recarga', true, 'kW'),
    ('seguranca', 17, 'Checklist de segurança (tampas, sinalização, área livre)', false, null),
    ('fotos_depois', 18, 'Fotos da instalação concluída', true, null);
$$;

create or replace function public.commissioning_start(p_equipment uuid, p_technician uuid, p_site jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.equipment; pm public.product_models; tech public.technicians; v uuid; v_ticket uuid; v_dept text; v_missing text[];
begin
  select * into e from public.equipment where id = p_equipment;
  if e.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(e.organization_id, 'commissioning.write');
  select * into pm from public.product_models where id = e.model_id;
  select * into tech from public.technicians where id = p_technician and organization_id = e.organization_id and active;
  if tech.id is null then raise exception 'ELB_INVALID_ASSIGNEE' using errcode = 'P0001'; end if;
  -- Equipamento elétrico: técnico com NR10 vigente hoje
  if pm.family in ('ac', 'dc', 'split', 'inversor', 'bess') then
    v_missing := array(select q from unnest(array['NR10']) q
                       where not (tech.qualifications ? q) or (tech.qualifications ->> q)::date < (now() at time zone 'America/Sao_Paulo')::date);
    if cardinality(v_missing) > 0 then
      raise exception 'ELB_TECHNICIAN_NOT_QUALIFIED' using errcode = 'P0001', detail = array_to_string(v_missing, ', ');
    end if;
  end if;
  if exists (select 1 from public.commissionings where equipment_id = e.id and status = 'em_andamento') then
    raise exception 'ELB_ALREADY_PROCESSING' using errcode = 'P0001';
  end if;
  select d.code into v_dept from public.departments d where d.id = pm.department_id;
  select ticket_id into v_ticket from public.ticket_open(e.organization_id, coalesce(v_dept, 'ecocharge'), 'COM',
    'Comissionamento ' || coalesce(pm.commercial_name, '') || ' — série ' || e.serial_number, '', 'normal',
    e.current_customer_id, null, e.id, 'interno', now());
  update public.tickets set assigned_to = tech.profile_id where id = v_ticket;
  insert into public.commissionings (organization_id, equipment_id, ticket_id, technician_id, site, started_by)
  values (e.organization_id, e.id, v_ticket, tech.id, coalesce(p_site, '{}'::jsonb), (select auth.uid()))
  returning id into v;
  insert into public.commissioning_items (commissioning_id, code, position, title, requires_evidence, unit)
  select v, t.code, t.ord, t.title, t.requires_evidence, t.unit from private.commissioning_template() t;
  perform private.ticket_event((select t from public.tickets t where t.id = v_ticket), 'comissionamento', null, 'iniciado', null,
                               jsonb_build_object('commissioning_id', v));
  return v;
end $$;

create or replace function private.commissioning_actor(c public.commissionings)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission(c.organization_id, 'commissioning.write');
  if not private.staff_can_see_ticket_id(c.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
end $$;

create or replace function public.commissioning_record_item(p_commissioning uuid, p_code text, p_result text, p_value numeric default null,
                                                            p_value_text text default null, p_evidence uuid[] default '{}', p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.commissionings; i public.commissioning_items;
begin
  select * into c from public.commissionings where id = p_commissioning for update;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.commissioning_actor(c);
  if c.status <> 'em_andamento' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  select * into i from public.commissioning_items where commissioning_id = c.id and code = p_code;
  if i.code is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(coalesce(p_evidence, '{}')) x
              where not exists (select 1 from public.attachments a where a.id = x and a.ticket_id = c.ticket_id and a.scan_status = 'limpo')) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001', detail = 'evidência fora do comissionamento ou não liberada';
  end if;
  if p_result = 'aprovado' and i.requires_evidence and cardinality(coalesce(p_evidence, '{}')) = 0 then
    raise exception 'ELB_EVIDENCE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_result = 'aprovado' and i.unit is not null and i.code <> 'torque' and p_value is null then
    raise exception 'ELB_VALUE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_result = 'nao_aplicavel' and nullif(trim(p_note), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.commissioning_items
     set result = p_result, measured_value = p_value, value_text = nullif(trim(p_value_text), ''), evidence_ids = coalesce(p_evidence, '{}'),
         note = nullif(trim(p_note), ''), recorded_by = (select auth.uid()), recorded_at = now()
   where commissioning_id = c.id and code = p_code;
end $$;

-- Conclusão: resultado calculado (pendente/reprovado → "com pendências"), equipamento atualizado, manutenção agendada, PDF pedido
create or replace function public.commissioning_complete(p_commissioning uuid, p_firmware text, p_ocpp_id text, p_installed_on date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.commissionings; t public.tickets; v_result text; v_report uuid; v_ver int;
begin
  select * into c from public.commissionings where id = p_commissioning for update;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.commissioning_actor(c);
  if c.status <> 'em_andamento' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_installed_on > current_date then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  v_result := case when exists (select 1 from public.commissioning_items where commissioning_id = c.id and result in ('pendente', 'reprovado'))
                   then 'com_pendencias' else 'aprovado' end;
  update public.commissionings
     set status = 'concluido', result = v_result, firmware = nullif(trim(p_firmware), ''), ocpp_id = nullif(trim(p_ocpp_id), ''),
         performed_at = now()
   where id = c.id;
  update public.equipment
     set firmware_version = coalesce(nullif(trim(p_firmware), ''), firmware_version),
         ocpp_charge_point_id = coalesce(nullif(trim(p_ocpp_id), ''), ocpp_charge_point_id),
         installed_at = coalesce(p_installed_on, installed_at, current_date)
   where id = c.equipment_id;
  perform private.maintenance_refresh(c.equipment_id);
  select * into t from public.tickets where id = c.ticket_id;
  select coalesce(max(version), 0) + 1 into v_ver from public.reports where ticket_id = t.id and kind = 'comissionamento';
  insert into public.reports (organization_id, ticket_id, kind, version, preliminary, data, requested_by, commissioning_id)
  values (c.organization_id, t.id, 'comissionamento', v_ver, false, private.commissioning_snapshot(c.id), (select auth.uid()), c.id)
  returning id into v_report;
  update public.commissionings set report_id = v_report where id = c.id;
  perform pgmq.send('reports', jsonb_build_object('report_id', v_report));
  perform private.ticket_event(t, 'comissionamento', 'em_andamento', 'concluido', null,
                               jsonb_build_object('commissioning_id', c.id, 'resultado', v_result, 'report_id', v_report));
  return v_report;
end $$;

-- Aceite (ou recusa) do cliente sobre o relatório gerado; IP e dispositivo vêm do cabeçalho da requisição
create or replace function public.commissioning_accept(p_commissioning uuid, p_accept boolean, p_name text, p_document_partial text,
                                                       p_channel text default 'presencial', p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.commissionings; r public.reports; t public.tickets; v_headers jsonb;
begin
  select * into c from public.commissionings where id = p_commissioning for update;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.commissioning_actor(c);
  if c.status <> 'concluido' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  select * into r from public.reports where id = c.report_id;
  if r.status <> 'gerado' or r.sha256 is null then raise exception 'ELB_REPORT_NOT_READY' using errcode = 'P0001'; end if;
  if nullif(trim(p_name), '') is null then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  -- Documento PARCIAL: no máximo 5 dígitos visíveis (LGPD)
  if p_document_partial is null or p_document_partial !~ '^[0-9*.\-/ ]{4,20}$'
     or length(regexp_replace(p_document_partial, '\D', '', 'g')) not between 3 and 5 then
    raise exception 'ELB_DOCUMENT_PARTIAL' using errcode = 'P0001';
  end if;
  if not p_accept and nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  update public.commissionings
     set status = case when p_accept then 'aceito' else 'recusado' end,
         accepted_by_name = trim(p_name), accepted_document_partial = trim(p_document_partial), accepted_channel = p_channel,
         accepted_at = now(), accepted_ip = left(split_part(coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'x-real-ip', ''), ',', 1), 64),
         accepted_user_agent = left(v_headers ->> 'user-agent', 300), accepted_report_sha256 = r.sha256,
         refusal_reason = case when p_accept then null else trim(p_reason) end
   where id = c.id;
  select * into t from public.tickets where id = c.ticket_id;
  perform private.ticket_event(t, 'comissionamento', 'concluido', case when p_accept then 'aceito' else 'recusado' end, p_reason,
                               jsonb_build_object('commissioning_id', c.id, 'sha256', r.sha256));
end $$;

create or replace function public.commissioning_cancel(p_commissioning uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.commissionings;
begin
  select * into c from public.commissionings where id = p_commissioning for update;
  if c.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.commissioning_actor(c);
  if c.status <> 'em_andamento' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.commissionings set status = 'cancelado', cancel_reason = trim(p_reason) where id = c.id;
end $$;

-- Snapshot do relatório: dados estruturados (o worker só escapa e formata)
create or replace function private.commissioning_snapshot(p_commissioning uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tipo', 'comissionamento', 'gerado_em', now(),
    'protocolo', t.protocol_number,
    'resultado', c.result,
    'cliente', case when cu.id is null then null else jsonb_build_object('nome', coalesce(cu.trade_name, cu.legal_name), 'cidade', cu.city, 'uf', cu.state) end,
    'equipamento', jsonb_build_object('modelo', pm.commercial_name, 'familia', pm.family, 'serie', e.serial_number,
                                      'firmware', coalesce(c.firmware, e.firmware_version), 'ocpp_id', coalesce(c.ocpp_id, e.ocpp_charge_point_id),
                                      'instalado_em', e.installed_at),
    'local', c.site,
    'tecnico', jsonb_build_object('nome', p.full_name, 'qualificacoes', tech.qualifications),
    'realizado_em', coalesce(c.performed_at, now()),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('titulo', i.title, 'resultado', i.result, 'valor', i.measured_value, 'unidade', i.unit,
                                                           'texto', i.value_text, 'evidencias', cardinality(i.evidence_ids), 'obs', i.note)
                                        order by i.position)
                       from public.commissioning_items i where i.commissioning_id = c.id), '[]'::jsonb))
  from public.commissionings c
  join public.tickets t on t.id = c.ticket_id
  join public.equipment e on e.id = c.equipment_id
  join public.product_models pm on pm.id = e.model_id
  join public.technicians tech on tech.id = c.technician_id
  join public.profiles p on p.id = tech.profile_id
  left join public.customers cu on cu.id = e.current_customer_id
  where c.id = p_commissioning;
$$;

revoke all on function public.commissioning_start(uuid, uuid, jsonb), public.commissioning_record_item(uuid, text, text, numeric, text, uuid[], text),
  public.commissioning_complete(uuid, text, text, date), public.commissioning_accept(uuid, boolean, text, text, text, text),
  public.commissioning_cancel(uuid, text) from public, anon;
grant execute on function public.commissioning_start(uuid, uuid, jsonb), public.commissioning_record_item(uuid, text, text, numeric, text, uuid[], text),
  public.commissioning_complete(uuid, text, text, date), public.commissioning_accept(uuid, boolean, text, text, text, text),
  public.commissioning_cancel(uuid, text) to authenticated;
revoke all on function private.commissioning_snapshot(uuid), private.commissioning_actor(public.commissionings), private.commissioning_template()
  from public, anon, authenticated;
