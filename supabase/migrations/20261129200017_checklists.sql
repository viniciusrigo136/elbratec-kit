-- 0017 · Checklists versionados e motor de regras determinístico (CHECKLISTS_AC.md §1, POP_ECO_001_REDE_OCPP.md)
-- A definição aprovada é congelada (jsonb imutável); a execução referencia a versão; o motor roda NO BANCO.
-- A IA só usa versões aprovadas e só registra itens que o cliente pode executar.

-- Eventos de checklist no histórico do protocolo
alter table public.ticket_events drop constraint ticket_events_type_check;
alter table public.ticket_events add constraint ticket_events_type_check check (type in (
  'aberto', 'status', 'prioridade', 'atribuicao', 'classificacao', 'setor', 'vinculo', 'nota', 'anexo', 'edicao', 'risco', 'prazo',
  'checklist', 'evidencia', 'diagnostico', 'relatorio'));

-- ---------------------------------------------------------------------------
-- Catálogo de tipos de evidência (spec §12.1) — global, somente leitura pela API
-- ---------------------------------------------------------------------------
create table public.evidence_types (
  code text primary key check (code ~ '^[a-z_]{3,40}$'),
  name text not null,
  provided_by text[] not null,
  professional_only boolean not null default false,
  guidance text
);
insert into public.evidence_types (code, name, provided_by, professional_only, guidance) values
  ('foto_geral', 'Foto geral do equipamento instalado', '{cliente}', false, 'De frente, mostrando o equipamento inteiro e o entorno próximo.'),
  ('etiqueta', 'Etiqueta com modelo e número de série', '{cliente}', false, 'De perto, com boa luz, sem reflexo e com todos os caracteres legíveis.'),
  ('display_led', 'Display, LEDs ou código de erro', '{cliente}', false, 'Com a mensagem ou os LEDs visíveis no momento do problema.'),
  ('cabo_conector', 'Cabo e conector externos', '{cliente}', false, 'Sem desconectar nada que esteja energizado; só a parte externa.'),
  ('entorno_ventilacao', 'Entorno e ventilação', '{cliente}', false, 'Mostrando o espaço ao redor e as aberturas de ventilação.'),
  ('quadro_fechado', 'Quadro fechado / proteções acessíveis', '{cliente}', false, 'Sem abrir o quadro nem remover tampas.'),
  ('tela_app', 'Tela do aplicativo', '{cliente}', false, 'Sem senhas ou tokens visíveis.'),
  ('status_ocpp', 'Status OCPP / painel da plataforma', '{cliente,ti}', false, 'Sem credenciais visíveis.'),
  ('parametros_rede', 'Parâmetros de rede com credenciais ocultas', '{cliente,ti}', false, 'Oculte senhas antes de enviar.'),
  ('tela_veiculo', 'Tela do veículo', '{cliente}', false, null),
  ('video_ocorrencia', 'Vídeo da ocorrência (somente se seguro)', '{cliente}', false, 'Só grave se for seguro; nunca durante risco elétrico.'),
  ('nota_fiscal', 'Nota fiscal ou comprovante', '{cliente}', false, null),
  ('comissionamento', 'Relatório de comissionamento', '{cliente,tecnico}', false, null),
  ('diagrama', 'Diagrama elétrico', '{tecnico}', true, null),
  ('logs', 'Logs do equipamento ou da plataforma', '{tecnico,ti}', true, null),
  ('historico_manutencao', 'Histórico de manutenção', '{tecnico}', true, null),
  ('foto_interna', 'Fotos internas (somente profissional autorizado)', '{tecnico}', true, null),
  ('medicao', 'Medições (somente profissional autorizado)', '{tecnico}', true, null);
alter table public.evidence_types enable row level security;
create policy evidence_types_select on public.evidence_types for select to authenticated using (true);
revoke insert, update, delete on public.evidence_types from authenticated;

-- ---------------------------------------------------------------------------
-- Templates, versões (definição congelada), execuções e resultados
-- ---------------------------------------------------------------------------
create table public.checklist_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{2,40}$'),
  name text not null,
  family text[] not null default '{}',
  symptom_tags text[] not null default '{}',
  active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.checklist_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid not null references public.checklist_templates (id) on delete cascade,
  version int not null check (version > 0),
  status text not null default 'rascunho' check (status in ('rascunho', 'aprovado', 'obsoleto')),
  definition jsonb not null,
  change_note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  unique (template_id, version)
);
create unique index checklist_versions_one_approved on public.checklist_versions (template_id) where status = 'aprovado';

create table public.checklist_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  equipment_id uuid references public.equipment (id) on delete set null,
  version_id uuid not null references public.checklist_versions (id) on delete restrict,
  parent_run_id uuid references public.checklist_runs (id) on delete set null,
  status text not null default 'em_andamento' check (status in (
    'em_andamento', 'aguardando_evidencia', 'aguardando_profissional', 'aguardando_subchecklist', 'encaminhado', 'concluido', 'cancelado')),
  current_item_code text,
  facts jsonb not null default '{}'::jsonb,
  outcome text check (outcome in ('resolvido', 'nao_resolvido')),
  resolution text,
  started_by_kind text not null check (started_by_kind in ('human', 'ai', 'system')),
  started_by uuid references public.profiles (id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  updated_at timestamptz not null default now()
);
create index checklist_runs_ticket on public.checklist_runs (ticket_id, started_at desc);
create unique index checklist_runs_one_active on public.checklist_runs (ticket_id, version_id)
  where status not in ('concluido', 'cancelado', 'encaminhado');

create table public.checklist_results (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  run_id uuid not null references public.checklist_runs (id) on delete cascade,
  item_code text not null,
  result text not null check (result in ('aprovado', 'reprovado', 'pendente', 'nao_realizado', 'nao_aplicavel', 'evidencia_insuficiente', 'inseguro')),
  measured_value numeric,
  unit text,
  instrument text,
  facts jsonb not null default '{}'::jsonb,
  executor_kind text not null check (executor_kind in ('human', 'ai', 'customer', 'system')),
  executor_id uuid references public.profiles (id),
  observation text,
  attachment_ids uuid[] not null default '{}',
  action text not null,
  next_item_code text,
  recorded_at timestamptz not null default now()
);
create index checklist_results_run on public.checklist_results (run_id, id);
create trigger append_only before update or delete on public.checklist_results for each row execute function private.tg_append_only();

-- Pendências de evidência (RN-40/41): o que falta, por quê, de qual item
create table public.evidence_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  run_id uuid references public.checklist_runs (id) on delete set null,
  item_code text,
  evidence_type text not null references public.evidence_types (code),
  reason text not null,
  status text not null default 'aberta' check (status in ('aberta', 'atendida', 'cancelada')),
  requested_by_kind text not null check (requested_by_kind in ('human', 'ai', 'system')),
  requested_by uuid references public.profiles (id),
  fulfilled_attachment_id uuid references public.attachments (id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index evidence_requests_ticket on public.evidence_requests (ticket_id) where status = 'aberta';

create trigger set_updated_at before update on public.checklist_runs for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.checklist_templates for each row execute function private.tg_audit();
create trigger audit after insert or update on public.checklist_versions for each row execute function private.tg_audit();

-- Definição congelada: nunca muda depois de criada; só o status avança
create or replace function private.tg_checklist_version_frozen()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.definition is distinct from old.definition or new.version <> old.version or new.template_id <> old.template_id then
    raise exception 'ELB_APPEND_ONLY' using errcode = 'P0001';
  end if;
  if old.status = 'obsoleto' and new.status <> 'obsoleto' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger frozen before update on public.checklist_versions for each row execute function private.tg_checklist_version_frozen();
create trigger no_delete before delete on public.checklist_versions for each row execute function private.tg_append_only();

alter table public.checklist_templates enable row level security;
alter table public.checklist_versions enable row level security;
alter table public.checklist_runs enable row level security;
alter table public.checklist_results enable row level security;
alter table public.evidence_requests enable row level security;
alter table public.checklist_templates force row level security;
alter table public.checklist_versions force row level security;
alter table public.checklist_runs force row level security;
alter table public.checklist_results force row level security;
alter table public.evidence_requests force row level security;

create policy checklist_templates_select on public.checklist_templates for select to authenticated
  using (private.has_permission(organization_id, 'checklist.run') or private.has_permission(organization_id, 'checklist.edit'));
create policy checklist_versions_select on public.checklist_versions for select to authenticated
  using (private.has_permission(organization_id, 'checklist.run') or private.has_permission(organization_id, 'checklist.edit'));
create policy checklist_runs_select on public.checklist_runs for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy checklist_results_select on public.checklist_results for select to authenticated
  using (exists (select 1 from public.checklist_runs r where r.id = run_id and private.staff_can_see_ticket_id(r.ticket_id)));
-- Cliente vê as pendências de evidência dos próprios protocolos (portal)
create policy evidence_requests_select on public.evidence_requests for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id)
         or exists (select 1 from public.tickets t where t.id = ticket_id and t.customer_id is not null and private.is_customer_of(t.customer_id)));

revoke insert, update, delete on public.checklist_templates, public.checklist_versions, public.checklist_runs,
  public.checklist_results, public.evidence_requests from authenticated;

-- ---------------------------------------------------------------------------
-- Validação estrutural da definição (o construtor também valida com zod)
-- ---------------------------------------------------------------------------
create or replace function private.checklist_validate(p_def jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  v_item jsonb; v_rule jsonb; v_codes text[] := '{}'; v_code text; v_ex text; v_action text; v_pre jsonb;
  v_actions constant text[] := array['goto', 'request_evidence', 'escalate', 'escalate_critical', 'offer_professional', 'complete', 'start_checklist'];
  v_executors constant text[] := array['cliente', 'tecnico', 'tecnico_especializado', 'ti'];
  v_results constant text[] := array['aprovado', 'reprovado', 'pendente', 'nao_realizado', 'nao_aplicavel', 'evidencia_insuficiente', 'inseguro'];
begin
  if jsonb_typeof(p_def) <> 'object' or jsonb_typeof(p_def -> 'items') <> 'array' or jsonb_array_length(p_def -> 'items') = 0 then
    raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'a definição precisa de uma lista de itens';
  end if;
  if p_def ? 'parameters' and jsonb_typeof(p_def -> 'parameters') <> 'object' then
    raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'parameters deve ser um objeto';
  end if;
  for v_item in select * from jsonb_array_elements(p_def -> 'items') loop
    v_code := v_item ->> 'code';
    if v_code is null or v_code !~ '^[A-Z0-9][A-Z0-9-]{0,19}$' then
      raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'código de item inválido: ' || coalesce(v_code, '(vazio)');
    end if;
    if v_code = any (v_codes) then
      raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'código de item repetido: ' || v_code;
    end if;
    v_codes := v_codes || v_code;
    if coalesce(trim(v_item ->> 'title'), '') = '' then
      raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'item sem título: ' || v_code;
    end if;
    if jsonb_typeof(v_item -> 'authorized_executor') <> 'array' or jsonb_array_length(v_item -> 'authorized_executor') = 0 then
      raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'item sem executor autorizado: ' || v_code;
    end if;
    for v_ex in select jsonb_array_elements_text(v_item -> 'authorized_executor') loop
      if not v_ex = any (v_executors) then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'executor desconhecido em ' || v_code || ': ' || v_ex;
      end if;
    end loop;
    for v_pre in select * from jsonb_array_elements(coalesce(v_item -> 'preconditions', '[]'::jsonb)) loop
      if v_pre ->> 'type' <> 'wait_after_fact' or v_pre ->> 'fact' is null
         or not (coalesce(p_def -> 'parameters', '{}'::jsonb) ? (v_pre ->> 'param')) then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'pré-condição inválida em ' || v_code;
      end if;
    end loop;
    for v_rule in select * from jsonb_array_elements(coalesce(v_item -> 'advance_rules', '[]'::jsonb)) loop
      v_action := v_rule ->> 'action';
      if not v_action = any (v_actions) then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'ação desconhecida em ' || v_code || ': ' || coalesce(v_action, '(vazia)');
      end if;
      if v_rule -> 'when' ? 'result' and exists (
           select 1 from jsonb_array_elements_text(case jsonb_typeof(v_rule -> 'when' -> 'result') when 'array' then v_rule -> 'when' -> 'result'
                                                    else jsonb_build_array(v_rule -> 'when' -> 'result') end) r(x)
           where not r.x = any (v_results)) then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'resultado desconhecido em regra de ' || v_code;
      end if;
      if v_rule -> 'when' ? 'attempts_gte_param' and not (coalesce(p_def -> 'parameters', '{}'::jsonb) ? (v_rule -> 'when' ->> 'attempts_gte_param')) then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'parâmetro inexistente em regra de ' || v_code;
      end if;
      if v_action = 'request_evidence' and not exists (select 1 from public.evidence_types e where e.code = v_rule ->> 'evidence') then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'tipo de evidência desconhecido em ' || v_code;
      end if;
      if v_action = 'start_checklist' and coalesce(v_rule ->> 'checklist', '') = '' then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'start_checklist sem código em ' || v_code;
      end if;
      if v_action = 'complete' and coalesce(v_rule ->> 'outcome', '') not in ('resolvido', 'nao_resolvido') then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'complete precisa de outcome resolvido|nao_resolvido em ' || v_code;
      end if;
    end loop;
  end loop;
  -- Destinos de goto existem
  for v_item in select * from jsonb_array_elements(p_def -> 'items') loop
    for v_rule in select * from jsonb_array_elements(coalesce(v_item -> 'advance_rules', '[]'::jsonb)) loop
      if v_rule ->> 'action' = 'goto' and not (v_rule ->> 'goto') = any (v_codes) then
        raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001',
          detail = 'destino inexistente em ' || (v_item ->> 'code') || ': ' || coalesce(v_rule ->> 'goto', '(vazio)');
      end if;
    end loop;
  end loop;
  if p_def ? 'start' and not (p_def ->> 'start') = any (v_codes) then
    raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001', detail = 'item inicial inexistente';
  end if;
end $$;

-- Esta função consulta evidence_types; não é imutável de fato
alter function private.checklist_validate(jsonb) stable;

create or replace function private.checklist_item(p_def jsonb, p_code text)
returns jsonb language sql immutable set search_path = '' as $$
  select i from jsonb_array_elements(p_def -> 'items') i where i ->> 'code' = p_code limit 1;
$$;

create or replace function private.checklist_param(p_def jsonb, p_name text)
returns numeric language sql immutable set search_path = '' as $$
  select nullif(p_def -> 'parameters' -> p_name ->> 'value', '')::numeric;
$$;

-- ---------------------------------------------------------------------------
-- Edição e aprovação (sem código: o construtor grava novas versões)
-- ---------------------------------------------------------------------------
create or replace function public.checklist_template_create(p_org uuid, p_code text, p_name text, p_family text[], p_symptoms text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.require_permission(p_org, 'checklist.edit');
  insert into public.checklist_templates (organization_id, code, name, family, symptom_tags, created_by)
  values (p_org, upper(trim(p_code)), trim(p_name), coalesce(p_family, '{}'), coalesce(p_symptoms, '{}'), (select auth.uid()))
  returning id into v;
  return v;
end $$;

create or replace function public.checklist_save_version(p_template uuid, p_definition jsonb, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare t public.checklist_templates; v int;
begin
  select * into t from public.checklist_templates where id = p_template;
  if t.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'checklist.edit');
  if nullif(trim(p_note), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  perform private.checklist_validate(p_definition);
  select coalesce(max(version), 0) + 1 into v from public.checklist_versions where template_id = t.id;
  insert into public.checklist_versions (organization_id, template_id, version, definition, change_note, created_by)
  values (t.organization_id, t.id, v, p_definition || jsonb_build_object('code', t.code, 'version', v), trim(p_note), (select auth.uid()));
  return v;
end $$;

-- Aprovar exige checklist.approve; a versão aprovada anterior vira obsoleta (execuções antigas continuam na versão delas)
create or replace function public.checklist_approve(p_version uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.checklist_versions;
begin
  select * into v from public.checklist_versions where id = p_version for update;
  if v.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(v.organization_id, 'checklist.approve');
  if v.status <> 'rascunho' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.checklist_versions set status = 'obsoleto' where template_id = v.template_id and status = 'aprovado';
  update public.checklist_versions set status = 'aprovado', approved_by = (select auth.uid()), approved_at = now() where id = v.id;
end $$;

-- ---------------------------------------------------------------------------
-- Motor
-- ---------------------------------------------------------------------------
-- Passo atual em forma consumível (equipe ou IA): o que fazer, quem pode, o que comprovar
create or replace function private.checklist_step(p_run uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r public.checklist_runs; v public.checklist_versions; i jsonb;
begin
  select * into r from public.checklist_runs where id = p_run;
  if r.id is null then return null; end if;
  select * into v from public.checklist_versions where id = r.version_id;
  i := private.checklist_item(v.definition, r.current_item_code);
  return jsonb_build_object(
    'run_id', r.id, 'checklist', v.definition ->> 'code', 'versao', v.version, 'status', r.status,
    'item', r.current_item_code, 'titulo', i ->> 'title', 'objetivo', i ->> 'objective',
    'instrucao_cliente', i -> 'instruction_by_audience' ->> 'cliente',
    'instrucao_tecnico', i -> 'instruction_by_audience' ->> 'tecnico',
    'executores', i -> 'authorized_executor',
    'cliente_pode_executar', coalesce(i -> 'authorized_executor' ? 'cliente', false),
    'evidencias', coalesce(i -> 'required_evidence', '[]'::jsonb),
    'resultado_esperado', i ->> 'expected_result',
    'fatos', r.facts,
    'parametros', coalesce(v.definition -> 'parameters', '{}'::jsonb));
end $$;

create or replace function private.checklist_when_matches(p_when jsonb, p_result text, p_run public.checklist_runs, p_item text, p_def jsonb,
                                                          p_actor text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare k text; val jsonb; v_cnt int;
begin
  if p_when is null or p_when = '{}'::jsonb then return true; end if;
  for k, val in select * from jsonb_each(p_when) loop
    case k
      when 'result' then
        if jsonb_typeof(val) = 'array' then
          if not val ? p_result then return false; end if;
        elsif val #>> '{}' <> p_result then return false;
        end if;
      when 'facts' then
        -- igualdade de fatos registrados na execução (texto)
        if exists (select 1 from jsonb_each(val) f where (p_run.facts ->> f.key) is distinct from (f.value #>> '{}')) then return false; end if;
      when 'item_result' then
        -- {"P5": "aprovado"} ou {"P5": "*"} (qualquer resultado já registrado)
        if exists (
          select 1 from jsonb_each_text(val) ir
          where not exists (select 1 from public.checklist_results cr where cr.run_id = p_run.id and cr.item_code = ir.key
                              and (ir.value = '*' or cr.result = ir.value))) then
          return false;
        end if;
      when 'attempts_gte_param' then
        select count(*) into v_cnt from public.checklist_results cr where cr.run_id = p_run.id and cr.item_code = p_item;
        -- conta a tentativa sendo registrada agora
        if v_cnt + 1 < coalesce(private.checklist_param(p_def, val #>> '{}'), 2147483647) then return false; end if;
      when 'actor_kind' then
        -- quem registra: human (equipe), ai (assistente em nome do cliente), system
        if jsonb_typeof(val) = 'array' then
          if not val ? p_actor then return false; end if;
        elsif val #>> '{}' <> p_actor then return false;
        end if;
      when 'risk' then
        if coalesce((p_run.facts ->> 'risco')::boolean, false) is distinct from (val #>> '{}')::boolean then return false; end if;
      else
        return false; -- condição desconhecida nunca casa (falha segura)
    end case;
  end loop;
  return true;
end $$;

create or replace function private.checklist_start_internal(p_ticket uuid, p_code text, p_actor_kind text, p_parent uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v public.checklist_versions; v_run uuid; v_first text;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if t.status in ('resolvido', 'encerrado') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  select cv.* into v from public.checklist_versions cv join public.checklist_templates ct on ct.id = cv.template_id
   where ct.organization_id = t.organization_id and ct.code = upper(p_code) and ct.active and cv.status = 'aprovado';
  if v.id is null then raise exception 'ELB_NO_APPROVED_CHECKLIST' using errcode = 'P0001'; end if;
  -- Mesma versão já em andamento neste protocolo: retoma
  select id into v_run from public.checklist_runs
   where ticket_id = t.id and version_id = v.id and status not in ('concluido', 'cancelado', 'encaminhado');
  if v_run is not null then return v_run; end if;
  v_first := coalesce(v.definition ->> 'start', v.definition -> 'items' -> 0 ->> 'code');
  insert into public.checklist_runs (organization_id, ticket_id, equipment_id, version_id, parent_run_id, current_item_code,
                                     started_by_kind, started_by)
  values (t.organization_id, t.id, t.equipment_id, v.id, p_parent, v_first, p_actor_kind,
          case when p_actor_kind = 'human' then (select auth.uid()) end)
  returning id into v_run;
  perform set_config('elb.actor_kind', p_actor_kind, true);
  perform private.ticket_event(t, 'checklist', null, (v.definition ->> 'code') || ' v' || v.version, 'Checklist iniciado',
    jsonb_build_object('run_id', v_run, 'item', v_first));
  return v_run;
end $$;

-- Registro de resultado + decisão do próximo passo. Toda a lógica de avanço vive aqui.
create or replace function private.checklist_record_internal(
  p_run uuid, p_item text, p_result text, p_value numeric, p_observation text, p_facts jsonb, p_attachments uuid[], p_actor_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.checklist_runs; v public.checklist_versions; t public.tickets; i jsonb; pre jsonb; rule jsonb;
  v_facts jsonb := '{}'::jsonb; k text; val jsonb; v_fact_at timestamptz; v_wait numeric; v_remaining int;
  v_action text; v_next text; v_evidence text; v_child uuid; v_out jsonb := '{}'::jsonb; v_status text;
begin
  select * into r from public.checklist_runs where id = p_run for update;
  if r.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status in ('concluido', 'cancelado', 'encaminhado', 'aguardando_subchecklist') then
    raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001';
  end if;
  select * into v from public.checklist_versions where id = r.version_id;
  select * into t from public.tickets where id = r.ticket_id;
  if p_item is distinct from r.current_item_code then raise exception 'ELB_NOT_CURRENT_ITEM' using errcode = 'P0001'; end if;
  i := private.checklist_item(v.definition, p_item);
  if p_result not in ('aprovado', 'reprovado', 'pendente', 'nao_realizado', 'nao_aplicavel', 'evidencia_insuficiente', 'inseguro') then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- Executor: a IA (em nome do cliente) só registra itens que o cliente pode executar
  if p_actor_kind = 'ai' and not coalesce(i -> 'authorized_executor' ? 'cliente', false) then
    raise exception 'ELB_EXECUTOR_NOT_ALLOWED' using errcode = 'P0001';
  end if;

  -- Fatos: o servidor define o horário ("agora"); nunca confia em horário informado
  for k, val in select * from jsonb_each(coalesce(p_facts, '{}'::jsonb)) loop
    if k !~ '^[a-z_]{2,40}$' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
    v_facts := v_facts || jsonb_build_object(k, case when k like '%\_em' escape '\' then to_jsonb(now()) else val end);
  end loop;
  r.facts := r.facts || v_facts;

  -- Pré-condições (CA-07: não declarar resultado antes da espera após reinício)
  for pre in select * from jsonb_array_elements(coalesce(i -> 'preconditions', '[]'::jsonb)) loop
    if pre ->> 'type' = 'wait_after_fact'
       and (pre -> 'for_results' is null or pre -> 'for_results' ? p_result) then
      v_fact_at := (r.facts ->> (pre ->> 'fact'))::timestamptz;
      v_wait := private.checklist_param(v.definition, pre ->> 'param');
      if v_fact_at is null then
        raise exception 'ELB_PRECONDITION' using errcode = 'P0001', detail = 'registre primeiro: ' || (pre ->> 'fact');
      end if;
      v_remaining := ceil(extract(epoch from (v_fact_at + make_interval(secs => v_wait)) - now()))::int;
      if v_remaining > 0 then
        raise exception 'ELB_PRECONDITION' using errcode = 'P0001', detail = 'aguarde mais ' || v_remaining || ' s após o reinício';
      end if;
    end if;
  end loop;

  -- Regras do item: a primeira que casa decide
  for rule in select * from jsonb_array_elements(coalesce(i -> 'advance_rules', '[]'::jsonb)) loop
    if private.checklist_when_matches(rule -> 'when', p_result, r, p_item, v.definition, p_actor_kind) then
      v_action := rule ->> 'action';
      v_next := rule ->> 'goto';
      v_evidence := rule ->> 'evidence';
      v_out := rule;
      exit;
    end if;
  end loop;
  -- Sem regra: padrão seguro
  if v_action is null then
    v_action := case
      when coalesce((r.facts ->> 'risco')::boolean, false) then 'escalate_critical'
      when p_result in ('inseguro', 'nao_realizado') then 'offer_professional'
      when p_result = 'evidencia_insuficiente' then 'request_evidence'
      when p_result = 'pendente' then 'wait'
      else 'escalate' end;
    v_evidence := i -> 'required_evidence' -> 0 ->> 'type';
    if v_action = 'request_evidence' and v_evidence is null then v_action := 'escalate'; end if;
  end if;

  insert into public.checklist_results (organization_id, run_id, item_code, result, measured_value, unit, facts, executor_kind, executor_id,
                                        observation, attachment_ids, action, next_item_code)
  values (r.organization_id, r.id, p_item, p_result, p_value, i -> 'measurement' ->> 'unit', v_facts,
          case p_actor_kind when 'ai' then 'ai' when 'customer' then 'customer' when 'system' then 'system' else 'human' end,
          case when p_actor_kind = 'human' then (select auth.uid()) end,
          nullif(left(trim(p_observation), 2000), ''), coalesce(p_attachments, '{}'), v_action, v_next);

  perform set_config('elb.actor_kind', case when p_actor_kind = 'customer' then 'customer' else p_actor_kind end, true);
  v_status := 'em_andamento';
  case v_action
    when 'goto' then
      update public.checklist_runs set current_item_code = v_next, facts = r.facts, status = 'em_andamento' where id = r.id;
    when 'wait' then
      update public.checklist_runs set facts = r.facts where id = r.id;
    when 'request_evidence' then
      v_status := 'aguardando_evidencia';
      update public.checklist_runs set facts = r.facts, status = v_status where id = r.id;
      insert into public.evidence_requests (organization_id, ticket_id, run_id, item_code, evidence_type, reason, requested_by_kind)
      values (r.organization_id, r.ticket_id, r.id, p_item, v_evidence,
              coalesce(v_out ->> 'reason', 'Necessário para o item ' || p_item || ': ' || (i ->> 'title')),
              case when p_actor_kind = 'human' then 'human' when p_actor_kind = 'ai' then 'ai' else 'system' end);
      perform private.ticket_event(t, 'evidencia', null, v_evidence, 'Evidência solicitada (' || p_item || ')', jsonb_build_object('run_id', r.id));
    when 'offer_professional' then
      -- CA-09: protocolo preservado, prazos intactos; o motor só muda o estado da execução
      v_status := 'aguardando_profissional';
      update public.checklist_runs set facts = r.facts, status = v_status where id = r.id;
      perform private.ticket_event(t, 'checklist', null, p_item,
        'Cliente não pôde executar com segurança: oferecer análise profissional', jsonb_build_object('run_id', r.id, 'result', p_result));
      perform private.notify_roles(r.organization_id, 'checklist.run', 'atendimento_humano', 'Análise profissional necessária',
        t.protocol_number || ': item ' || p_item, '/protocolos/' || t.id);
    when 'escalate' then
      v_status := 'encaminhado';
      update public.checklist_runs set facts = r.facts, status = v_status, finished_at = now() where id = r.id;
      perform private.ticket_event(t, 'checklist', null, p_item, 'Encaminhado para análise humana', jsonb_build_object('run_id', r.id));
      perform private.notify_roles(r.organization_id, 'checklist.run', 'atendimento_humano', 'Checklist encaminhado',
        t.protocol_number || ': item ' || p_item, '/protocolos/' || t.id);
    when 'escalate_critical' then
      v_status := 'encaminhado';
      update public.checklist_runs set facts = r.facts || '{"risco": true}', status = v_status, finished_at = now() where id = r.id;
      update public.tickets set priority = 'critica', priority_locked = true,
             risk_flags = (select array(select distinct unnest(risk_flags || array['checklist'])))
       where id = t.id;
      perform private.ticket_event(t, 'risco', null, 'checklist', 'Risco no item ' || p_item, jsonb_build_object('run_id', r.id));
      perform private.ticket_apply_sla(t.id);
      perform private.notify_roles(r.organization_id, 'ticket.priority.unlock', 'risco', 'Risco identificado no checklist',
        t.protocol_number || ': item ' || p_item, '/protocolos/' || t.id);
    when 'complete' then
      v_status := 'concluido';
      update public.checklist_runs set facts = r.facts, status = v_status, finished_at = now(), current_item_code = null,
             outcome = v_out ->> 'outcome', resolution = coalesce(v_out ->> 'resolution', p_observation) where id = r.id;
      perform private.ticket_event(t, 'checklist', null, v_out ->> 'outcome',
        'Checklist concluído: ' || coalesce(v_out ->> 'resolution', ''), jsonb_build_object('run_id', r.id));
      -- Subchecklist (ex.: POP-ECO-001 dentro do AC-05): devolve o resultado ao item do checklist pai
      if r.parent_run_id is not null then
        update public.checklist_runs set status = 'em_andamento' where id = r.parent_run_id and status = 'aguardando_subchecklist';
        perform private.checklist_record_internal(r.parent_run_id,
          (select current_item_code from public.checklist_runs where id = r.parent_run_id),
          case when v_out ->> 'outcome' = 'resolvido' then 'aprovado' else 'reprovado' end, null,
          (v.definition ->> 'code') || ': ' || coalesce(v_out ->> 'resolution', v_out ->> 'outcome'), '{}'::jsonb, '{}', 'system');
      end if;
    when 'start_checklist' then
      v_status := 'aguardando_subchecklist';
      update public.checklist_runs set facts = r.facts, status = v_status where id = r.id;
      v_child := private.checklist_start_internal(r.ticket_id, v_out ->> 'checklist', p_actor_kind, r.id);
    else
      raise exception 'ELB_INVALID_DEFINITION' using errcode = 'P0001';
  end case;

  return jsonb_build_object('ok', true, 'acao', v_action, 'proximo_item', v_next, 'status', v_status,
                            'evidencia_solicitada', case when v_action = 'request_evidence' then v_evidence end,
                            'subchecklist_run_id', v_child,
                            'passo', private.checklist_step(coalesce(v_child, r.id)));
end $$;

create or replace function private.checklist_set_facts(p_run uuid, p_facts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text; val jsonb; v jsonb := '{}'::jsonb;
begin
  for k, val in select * from jsonb_each(coalesce(p_facts, '{}'::jsonb)) loop
    if k !~ '^[a-z_]{2,40}$' then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
    v := v || jsonb_build_object(k, case when k like '%\_em' escape '\' then to_jsonb(now()) else val end);
  end loop;
  update public.checklist_runs set facts = facts || v where id = p_run and status not in ('concluido', 'cancelado', 'encaminhado');
  if not found then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  return private.checklist_step(p_run);
end $$;

-- ---------------------------------------------------------------------------
-- RPCs da equipe
-- ---------------------------------------------------------------------------
create or replace function private.require_run_access(p_run uuid)
returns public.checklist_runs language plpgsql stable security definer set search_path = '' as $$
declare r public.checklist_runs;
begin
  select * into r from public.checklist_runs where id = p_run;
  if r.id is null or not private.staff_can_see_ticket_id(r.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(r.organization_id, 'checklist.run');
  return r;
end $$;

create or replace function public.checklist_start(p_ticket uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'checklist.run');
  v := private.checklist_start_internal(t.id, p_code, 'human');
  return private.checklist_step(v);
end $$;

create or replace function public.checklist_record(p_run uuid, p_item text, p_result text, p_value numeric default null,
                                                   p_observation text default null, p_facts jsonb default '{}'::jsonb,
                                                   p_attachments uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_run_access(p_run);
  return private.checklist_record_internal(p_run, p_item, p_result, p_value, p_observation, p_facts, p_attachments, 'human');
end $$;

create or replace function public.checklist_set_facts(p_run uuid, p_facts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_run_access(p_run);
  return private.checklist_set_facts(p_run, p_facts);
end $$;

-- Técnico retoma uma execução aguardando profissional/evidência (o histórico continua)
create or replace function public.checklist_resume(p_run uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.checklist_runs;
begin
  r := private.require_run_access(p_run);
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if r.status not in ('aguardando_profissional', 'aguardando_evidencia') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.checklist_runs set status = 'em_andamento' where id = r.id;
  perform private.ticket_event((select t from public.tickets t where t.id = r.ticket_id), 'checklist', r.status, 'em_andamento', trim(p_reason),
    jsonb_build_object('run_id', r.id));
  return private.checklist_step(r.id);
end $$;

create or replace function public.checklist_cancel(p_run uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.checklist_runs;
begin
  r := private.require_run_access(p_run);
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if r.status in ('concluido', 'cancelado') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.checklist_runs set status = 'cancelado', finished_at = now() where id = r.id;
  update public.evidence_requests set status = 'cancelada', closed_at = now() where run_id = r.id and status = 'aberta';
  perform private.ticket_event((select t from public.tickets t where t.id = r.ticket_id), 'checklist', r.status, 'cancelado', trim(p_reason),
    jsonb_build_object('run_id', r.id));
end $$;

-- Pendência de evidência criada pela equipe, ou atendida com um anexo do protocolo
create or replace function public.evidence_request_create(p_ticket uuid, p_type text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'ticket.write');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.evidence_requests (organization_id, ticket_id, evidence_type, reason, requested_by_kind, requested_by)
  values (t.organization_id, t.id, p_type, trim(p_reason), 'human', (select auth.uid())) returning id into v;
  perform private.ticket_event(t, 'evidencia', null, p_type, trim(p_reason), '{}'::jsonb);
  return v;
end $$;

create or replace function public.evidence_request_close(p_request uuid, p_attachment uuid, p_cancel boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.evidence_requests;
begin
  select * into e from public.evidence_requests where id = p_request for update;
  if e.id is null or not private.staff_can_see_ticket_id(e.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(e.organization_id, 'ticket.write');
  if e.status <> 'aberta' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if not p_cancel and not exists (select 1 from public.attachments a where a.id = p_attachment and a.ticket_id = e.ticket_id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.evidence_requests set status = case when p_cancel then 'cancelada' else 'atendida' end,
         fulfilled_attachment_id = case when p_cancel then null else p_attachment end, closed_at = now() where id = e.id;
  -- Execução que só esperava esta evidência volta a andar
  if e.run_id is not null and not exists (select 1 from public.evidence_requests x where x.run_id = e.run_id and x.status = 'aberta') then
    update public.checklist_runs set status = 'em_andamento' where id = e.run_id and status = 'aguardando_evidencia';
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.checklist_template_create(uuid, text, text, text[], text[])', 'public.checklist_save_version(uuid, jsonb, text)',
    'public.checklist_approve(uuid)', 'public.checklist_start(uuid, text)',
    'public.checklist_record(uuid, text, text, numeric, text, jsonb, uuid[])', 'public.checklist_set_facts(uuid, jsonb)',
    'public.checklist_resume(uuid, text)', 'public.checklist_cancel(uuid, text)',
    'public.evidence_request_create(uuid, text, text)', 'public.evidence_request_close(uuid, uuid, boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- ai_api: a IA conduz checklists APROVADOS, um passo por vez, só com itens do cliente
-- ---------------------------------------------------------------------------
create or replace function private.ai_run_of_conversation(p_conversation uuid, p_run uuid)
returns public.checklist_runs language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations; r public.checklist_runs;
begin
  c := private.ai_conversation(p_conversation);
  select * into r from public.checklist_runs where id = p_run and ticket_id = c.current_ticket_id;
  if r.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  return r;
end $$;

create or replace function ai_api.checklist_start(p_conversation uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; v uuid;
begin
  c := private.ai_conversation(p_conversation);
  if c.current_ticket_id is null then return jsonb_build_object('ok', false, 'erro', 'abra ou retome o protocolo antes'); end if;
  begin
    v := private.checklist_start_internal(c.current_ticket_id, p_code, 'ai');
  exception when others then
    return jsonb_build_object('ok', false, 'erro', case when sqlerrm = 'ELB_NO_APPROVED_CHECKLIST'
      then 'checklist sem versão aprovada: encaminhe para a equipe' else sqlerrm end);
  end;
  return jsonb_build_object('ok', true, 'passo', private.checklist_step(v));
end $$;

create or replace function ai_api.checklist_current(p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations;
begin
  c := private.ai_conversation(p_conversation);
  return coalesce((
    select jsonb_agg(private.checklist_step(r.id) order by r.started_at desc)
      from public.checklist_runs r
     where r.ticket_id = c.current_ticket_id and r.status in ('em_andamento', 'aguardando_evidencia', 'aguardando_profissional')), '[]'::jsonb);
end $$;

create or replace function ai_api.checklist_record(p_conversation uuid, p_run uuid, p_item text, p_result text, p_observation text,
                                                   p_facts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.checklist_runs; v_detail text;
begin
  r := private.ai_run_of_conversation(p_conversation, p_run);
  begin
    return private.checklist_record_internal(r.id, p_item, p_result, null, p_observation, p_facts, '{}', 'ai');
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    return jsonb_build_object('ok', false, 'erro', sqlerrm, 'detalhe', nullif(v_detail, ''), 'passo', private.checklist_step(r.id));
  end;
end $$;

create or replace function ai_api.checklist_set_facts(p_conversation uuid, p_run uuid, p_facts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.checklist_runs;
begin
  r := private.ai_run_of_conversation(p_conversation, p_run);
  return jsonb_build_object('ok', true, 'passo', private.checklist_set_facts(r.id, p_facts));
end $$;

create or replace function ai_api.request_evidence(p_conversation uuid, p_type text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.conversations; t public.tickets; et public.evidence_types; v uuid;
begin
  c := private.ai_conversation(p_conversation);
  if c.current_ticket_id is null then return jsonb_build_object('ok', false, 'erro', 'abra ou retome o protocolo antes'); end if;
  select * into et from public.evidence_types where code = p_type;
  if et.code is null then return jsonb_build_object('ok', false, 'erro', 'tipo de evidência desconhecido'); end if;
  -- RN-44 / segurança: evidências de profissional nunca são pedidas ao cliente
  if et.professional_only then return jsonb_build_object('ok', false, 'erro', 'somente profissional autorizado: ofereça análise profissional'); end if;
  select * into t from public.tickets where id = c.current_ticket_id;
  select id into v from public.evidence_requests where ticket_id = t.id and evidence_type = p_type and status = 'aberta';
  if v is null then
    insert into public.evidence_requests (organization_id, ticket_id, evidence_type, reason, requested_by_kind)
    values (t.organization_id, t.id, p_type, left(coalesce(nullif(trim(p_reason), ''), et.name), 500), 'ai') returning id into v;
    perform set_config('elb.actor_kind', 'ai', true);
    perform private.ticket_event(t, 'evidencia', null, p_type, left(p_reason, 300), '{}'::jsonb);
  end if;
  return jsonb_build_object('ok', true, 'pendencia', v, 'orientacao', et.guidance);
end $$;

revoke all on function ai_api.checklist_start(uuid, text), ai_api.checklist_current(uuid),
  ai_api.checklist_record(uuid, uuid, text, text, text, jsonb), ai_api.checklist_set_facts(uuid, uuid, jsonb),
  ai_api.request_evidence(uuid, text, text) from public, anon, authenticated;
grant execute on function ai_api.checklist_start(uuid, text), ai_api.checklist_current(uuid),
  ai_api.checklist_record(uuid, uuid, text, text, text, jsonb), ai_api.checklist_set_facts(uuid, uuid, jsonb),
  ai_api.request_evidence(uuid, text, text) to ai_worker;
