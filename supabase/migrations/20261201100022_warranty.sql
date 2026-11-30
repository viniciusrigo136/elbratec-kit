-- 0022 · Garantia: políticas versionadas, solicitações (claims), pareceres técnicos assinados, decisões com alçada e
-- rascunho da comunicação ao cliente (GARANTIAS_E_SLA.md §1–3, spec §14). Decidir é sempre de uma pessoa com permissão,
-- alçada e MFA; a IA (ai_worker) só redige o rascunho da mensagem depois da decisão humana.

select pgmq.create('decision_draft');
select pgmq.create('decision_draft_dlq');

insert into public.permissions (code, description) values
  ('warranty.policy', 'Cadastrar e aprovar políticas de garantia')
on conflict (code) do nothing;
insert into public.role_permissions (role_id, permission_code)
select r.id, p.code from public.roles r
join (values ('admin', 'warranty.policy'), ('gestor', 'warranty.policy'), ('atendente', 'warranty.read')) p (role, code) on p.role = r.code
on conflict do nothing;

-- Política de garantia é decisão administrativa/jurídica: exige MFA de qualquer pessoa
create or replace function private.is_sensitive_permission(p_code text)
returns boolean language sql immutable set search_path = '' as $$
  select p_code = any (array[
    'org.manage', 'user.manage', 'role.manage', 'department.manage', 'integration.manage', 'ai.config', 'prompt.publish',
    'automation.manage', 'security.manage', 'customer.pii.read', 'spec.approve', 'ticket.priority.unlock',
    'checklist.approve', 'review.sign', 'warranty.decide', 'repair.authorize', 'expense.authorize', 'document.approve',
    'knowledge.publish', 'sla.manage', 'ai.review', 'warranty.policy']);
$$;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'risco', 'atendimento_humano', 'falha_envio', 'ia_indisponivel', 'atribuicao', 'seguranca', 'ameaca', 'ia_qualidade',
  'garantia', 'decisao', 'prazo', 'escalonamento', 'visita', 'rma', 'automacao'));

alter table public.ticket_events drop constraint ticket_events_type_check;
alter table public.ticket_events add constraint ticket_events_type_check check (type in (
  'aberto', 'status', 'prioridade', 'atribuicao', 'classificacao', 'setor', 'vinculo', 'nota', 'anexo', 'edicao', 'risco',
  'prazo', 'checklist', 'evidencia', 'diagnostico', 'relatorio', 'garantia', 'parecer', 'decisao', 'rma', 'ordem_servico',
  'visita', 'automacao', 'escalonamento'));

-- ---------------------------------------------------------------------------
-- Políticas (legal = parâmetros do controle legal; contratual = garantia Elbratec). Nada é inventado: contratual só
-- vale aprovada e com duração; termos do fabricante ficam em documentos, nunca aqui sem aprovação Elbratec.
-- ---------------------------------------------------------------------------
create table public.warranty_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null,
  version int not null default 1,
  name text not null,
  kind text not null check (kind in ('legal', 'contratual')),
  family text check (family in ('ac', 'dc', 'split', 'inversor', 'bess', 'outro')),
  model_id uuid references public.product_models (id) on delete restrict,
  duration_months int check (duration_months is null or duration_months between 1 and 240),
  -- legal: {"prazo_saneamento_dias":30,"alertas_dias":[10,5,2]}; contratual: {"exclusoes":[...],"exige_comissionamento":true}
  conditions jsonb not null default '{}'::jsonb check (jsonb_typeof(conditions) = 'object'),
  valid_from date,
  valid_to date,
  status text not null default 'rascunho' check (status in ('rascunho', 'aprovada', 'obsoleta')),
  legal_review_status text not null default 'pendente' check (legal_review_status in ('pendente', 'validada')),
  legal_reviewed_by_name text,
  notes text,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (organization_id, code, version),
  check (kind <> 'contratual' or status <> 'aprovada' or duration_months is not null),
  check (kind <> 'legal' or (family is null and model_id is null)),
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);
-- Uma versão aprovada por código; a anterior vira obsoleta
create unique index warranty_policies_one_approved on public.warranty_policies (organization_id, code) where status = 'aprovada';

-- ---------------------------------------------------------------------------
-- Solicitação de garantia: cobertura separada do status operacional do protocolo
-- ---------------------------------------------------------------------------
create table public.warranty_claims (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  equipment_id uuid references public.equipment (id) on delete restrict,
  policy_id uuid references public.warranty_policies (id) on delete restrict,
  legal_policy_id uuid references public.warranty_policies (id) on delete restrict,
  coverage_status text not null default 'em_analise' check (coverage_status in (
    'em_analise', 'pendente_info', 'coberta', 'parcialmente_coberta', 'nao_coberta', 'cancelada')),
  -- [{"code":"comprovante","label":"...","resolved":false,"detail":"..."}] — informativo, nunca motivo de negativa automática
  pending_items jsonb not null default '[]'::jsonb check (jsonb_typeof(pending_items) = 'array'),
  purchase_date date,
  install_date date,
  consumer_relationship text not null default 'a_definir' check (consumer_relationship in ('consumidor', 'nao_consumidor', 'a_definir')),
  -- Resultado do cálculo contra a política contratual aprovada (apoio à decisão, nunca decisão)
  contract_status text not null default 'sem_politica' check (contract_status in (
    'sem_politica', 'sem_data', 'dentro_do_prazo', 'fora_do_prazo')),
  contract_until date,
  claimed_at timestamptz not null,
  opened_by uuid references public.profiles (id),
  cancel_reason text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index warranty_claims_one_open on public.warranty_claims (ticket_id) where coverage_status in ('em_analise', 'pendente_info');
create index warranty_claims_org_status on public.warranty_claims (organization_id, coverage_status, created_at desc);

-- ---------------------------------------------------------------------------
-- Parecer técnico assinado (imutável; correção = nova revisão que substitui a anterior)
-- ---------------------------------------------------------------------------
create table public.technical_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  warranty_claim_id uuid references public.warranty_claims (id) on delete restrict,
  revision int not null,
  supersedes_id uuid references public.technical_reviews (id) on delete restrict,
  diagnosis_id uuid references public.diagnoses (id) on delete restrict,
  conclusion text not null check (conclusion in (
    'configuracao', 'rede_ocpp', 'instalacao', 'veiculo', 'limitacao', 'software', 'suspeita_defeito', 'defeito_confirmado',
    'desgaste', 'dano_externo', 'risco', 'inconclusivo')),
  justification text not null check (length(trim(justification)) >= 20),
  evidence_ids uuid[] not null default '{}',
  references_ jsonb not null default '[]'::jsonb check (jsonb_typeof(references_) = 'array'),
  next_action text not null,
  author_id uuid not null references public.profiles (id),
  aal text not null,
  signed_at timestamptz not null default now(),
  unique (ticket_id, revision),
  -- Culpa (instalação/dano externo) só com evidência vinculada (GARANTIAS_E_SLA.md §3)
  check (conclusion not in ('instalacao', 'dano_externo') or cardinality(evidence_ids) > 0)
);
create trigger append_only before update or delete on public.technical_reviews for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Decisões (imutáveis). Escopo de alçada derivado do tipo; valor acima da alçada é recusado no banco.
-- ---------------------------------------------------------------------------
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  warranty_claim_id uuid references public.warranty_claims (id) on delete restrict,
  technical_review_id uuid references public.technical_reviews (id) on delete restrict,
  kind text not null check (kind in (
    'orientar', 'complemento', 'visita', 'retorno', 'aprovar_garantia', 'garantia_parcial', 'reparar',
    'substituir_componente', 'substituir_equipamento', 'fabricante', 'nao_cobertura')),
  scope text check (scope in ('warranty', 'repair', 'expense', 'replacement')),
  value_brl numeric(14, 2) not null default 0 check (value_brl >= 0),
  approval_limit_id uuid references public.approval_limits (id) on delete restrict,
  limit_brl numeric(14, 2),
  justification text not null check (length(trim(justification)) >= 10),
  author_id uuid not null references public.profiles (id),
  aal text not null,
  decided_at timestamptz not null default now(),
  check (kind not in ('aprovar_garantia', 'garantia_parcial', 'nao_cobertura') or (warranty_claim_id is not null and technical_review_id is not null))
);
create index decisions_ticket on public.decisions (ticket_id, decided_at desc);
create index decisions_org_time on public.decisions (organization_id, decided_at desc);
create trigger append_only before update or delete on public.decisions for each row execute function private.tg_append_only();

-- ---------------------------------------------------------------------------
-- Rascunho da comunicação da decisão (IA redige, pessoa revisa e envia)
-- ---------------------------------------------------------------------------
create table public.decision_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  decision_id uuid not null references public.decisions (id) on delete restrict,
  ticket_id uuid not null references public.tickets (id) on delete restrict,
  status text not null default 'gerando' check (status in ('gerando', 'rascunho', 'enviada', 'descartada')),
  source text not null default 'modelo' check (source in ('modelo', 'ia')),
  draft text not null,
  alerts text[] not null default '{}',
  model text,
  error text,
  final_text text,
  edited boolean,
  message_id uuid references public.messages (id) on delete set null,
  handled_by uuid references public.profiles (id),
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (decision_id)
);

create trigger set_updated_at before update on public.warranty_claims for each row execute function private.tg_set_updated_at();
create trigger audit after insert or update or delete on public.warranty_policies for each row execute function private.tg_audit();
create trigger audit after insert or update or delete on public.warranty_claims for each row execute function private.tg_audit();
create trigger audit after insert on public.technical_reviews for each row execute function private.tg_audit();
create trigger audit after insert on public.decisions for each row execute function private.tg_audit();
create trigger audit after insert or update on public.decision_messages for each row execute function private.tg_audit();

alter table public.warranty_policies enable row level security;
alter table public.warranty_claims enable row level security;
alter table public.technical_reviews enable row level security;
alter table public.decisions enable row level security;
alter table public.decision_messages enable row level security;
alter table public.warranty_policies force row level security;
alter table public.warranty_claims force row level security;
alter table public.technical_reviews force row level security;
alter table public.decisions force row level security;
alter table public.decision_messages force row level security;

create policy warranty_policies_select on public.warranty_policies for select to authenticated
  using (private.has_permission(organization_id, 'warranty.read') or private.has_permission(organization_id, 'warranty.policy'));
create policy warranty_claims_select on public.warranty_claims for select to authenticated
  using (private.has_permission(organization_id, 'warranty.read') and private.staff_can_see_ticket_id(ticket_id));
create policy technical_reviews_select on public.technical_reviews for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy decisions_select on public.decisions for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
create policy decision_messages_select on public.decision_messages for select to authenticated
  using (private.staff_can_see_ticket_id(ticket_id));
revoke insert, update, delete on public.warranty_policies, public.warranty_claims, public.technical_reviews, public.decisions,
  public.decision_messages from authenticated;

-- ---------------------------------------------------------------------------
-- Políticas: rascunho → aprovada (nova versão substitui a anterior)
-- ---------------------------------------------------------------------------
create or replace function public.warranty_policy_save(
  p_org uuid, p_code text, p_name text, p_kind text, p_family text, p_model uuid, p_duration_months int,
  p_conditions jsonb, p_valid_from date, p_valid_to date, p_notes text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; v_version int;
begin
  perform private.require_permission(p_org, 'warranty.policy');
  if nullif(trim(p_code), '') is null or nullif(trim(p_name), '') is null then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  if p_model is not null and not exists (select 1 from public.product_models where id = p_model and organization_id = p_org) then
    raise exception 'ELB_CROSS_ORG' using errcode = 'P0001';
  end if;
  select coalesce(max(version), 0) + 1 into v_version from public.warranty_policies where organization_id = p_org and code = upper(trim(p_code));
  insert into public.warranty_policies (organization_id, code, version, name, kind, family, model_id, duration_months, conditions,
                                        valid_from, valid_to, notes, created_by)
  values (p_org, upper(trim(p_code)), v_version, trim(p_name), p_kind, p_family, p_model, p_duration_months, coalesce(p_conditions, '{}'::jsonb),
          p_valid_from, p_valid_to, nullif(trim(p_notes), ''), (select auth.uid()))
  returning id into v;
  return v;
end $$;

-- Aprovação: contratual exige duração; o nome de quem validou juridicamente fica registrado quando houver
create or replace function public.warranty_policy_approve(p_policy uuid, p_legal_reviewer text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.warranty_policies;
begin
  select * into p from public.warranty_policies where id = p_policy for update;
  if p.id is null then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(p.organization_id, 'warranty.policy');
  if p.status <> 'rascunho' then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p.kind = 'contratual' and p.duration_months is null then raise exception 'ELB_POLICY_DURATION_REQUIRED' using errcode = 'P0001'; end if;
  if p.kind = 'legal' and not ((p.conditions ->> 'prazo_saneamento_dias') ~ '^\d+$') then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001';
  end if;
  update public.warranty_policies set status = 'obsoleta'
   where organization_id = p.organization_id and code = p.code and status = 'aprovada';
  update public.warranty_policies
     set status = 'aprovada', approved_by = (select auth.uid()), approved_at = now(),
         legal_review_status = case when nullif(trim(p_legal_reviewer), '') is null then 'pendente' else 'validada' end,
         legal_reviewed_by_name = nullif(trim(p_legal_reviewer), '')
   where id = p.id;
end $$;

-- ---------------------------------------------------------------------------
-- Pendências informativas (spec §14: falta de documento nunca gera negativa automática)
-- ---------------------------------------------------------------------------
create or replace function private.warranty_pending_items(p_claim uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (select * from public.warranty_claims where id = p_claim),
       t as (select t.* from public.tickets t join c on c.ticket_id = t.id),
       items as (
    select 'comprovante' as code, 'Comprovante de compra (nota fiscal ou pedido)' as label,
           (exists (select 1 from public.sales_documents sd, c where sd.equipment_id = c.equipment_id and sd.kind in ('nf', 'comprovante', 'pedido'))
            or exists (select 1 from public.attachments a, t where a.ticket_id = t.id and a.evidence_type = 'nota_fiscal' and a.scan_status = 'limpo')) as resolved,
           1 as ord
    union all
    select 'data_compra', 'Data da compra', (select purchase_date is not null from c), 2
    union all
    select 'identificacao', 'Identificação do equipamento (etiqueta / número de série)',
           (select equipment_id is not null from c)
            and (exists (select 1 from public.attachments a, t where a.ticket_id = t.id and a.evidence_type = 'etiqueta' and a.scan_status = 'limpo')
                 or exists (select 1 from public.equipment e, c where e.id = c.equipment_id and nullif(trim(e.serial_number), '') is not null)), 3
    union all
    select 'descricao', 'Descrição do problema', (select nullif(trim(coalesce(t.description, '')), '') is not null or exists (
             select 1 from public.diagnoses d where d.ticket_id = t.id) from t), 4
    union all
    select 'evidencias', 'Evidências pedidas no checklist',
           not exists (select 1 from public.evidence_requests er, t where er.ticket_id = t.id and er.status = 'aberta'), 5
    union all
    select 'instalacao', 'Data de instalação / comissionamento', (select install_date is not null from c)
             or exists (select 1 from public.equipment e, c where e.id = c.equipment_id and e.installed_at is not null), 6
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'label', label, 'resolved', resolved) order by ord), '[]'::jsonb) from items;
$$;

-- Cálculo contratual de apoio: política aprovada mais específica (modelo > família > geral) vigente na data da compra
create or replace function private.warranty_contract_eval(p_claim uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.warranty_claims; p public.warranty_policies; v_model uuid; v_family text; v_base date; v_until date;
begin
  select * into c from public.warranty_claims where id = p_claim;
  select e.model_id, pm.family into v_model, v_family
    from public.equipment e join public.product_models pm on pm.id = e.model_id where e.id = c.equipment_id;
  select * into p from public.warranty_policies wp
   where wp.organization_id = c.organization_id and wp.kind = 'contratual' and wp.status = 'aprovada'
     and (wp.model_id = v_model or (wp.model_id is null and (wp.family = v_family or wp.family is null)))
     and (c.purchase_date is null or ((wp.valid_from is null or c.purchase_date >= wp.valid_from) and (wp.valid_to is null or c.purchase_date <= wp.valid_to)))
   order by (wp.model_id is not null) desc, (wp.family is not null) desc, wp.approved_at desc limit 1;
  v_base := coalesce(c.install_date, c.purchase_date);
  if p.id is not null and v_base is not null then
    v_until := (v_base + make_interval(months => p.duration_months))::date;
  end if;
  update public.warranty_claims
     set policy_id = p.id,
         legal_policy_id = (select id from public.warranty_policies where organization_id = c.organization_id and kind = 'legal' and status = 'aprovada'
                             order by approved_at desc limit 1),
         contract_until = v_until,
         contract_status = case when p.id is null then 'sem_politica' when v_base is null then 'sem_data'
                                when v_until >= (c.claimed_at at time zone 'America/Sao_Paulo')::date then 'dentro_do_prazo' else 'fora_do_prazo' end
   where id = c.id;
end $$;

create or replace function private.warranty_refresh(p_claim uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.warranty_contract_eval(p_claim);
  v := private.warranty_pending_items(p_claim);
  update public.warranty_claims
     set pending_items = v,
         coverage_status = case when coverage_status in ('em_analise', 'pendente_info')
                                then case when exists (select 1 from jsonb_array_elements(v) i where not (i ->> 'resolved')::boolean)
                                          then 'pendente_info' else 'em_analise' end
                                else coverage_status end
   where id = p_claim;
  return v;
end $$;

-- Prazo legal de saneamento (CDC art. 18 §1º) contado da reclamação; nenhum status pausa ou reinicia (CHECK + gatilho de 0008)
create or replace function private.warranty_legal_deadline(p_claim uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.warranty_claims; v_days int;
begin
  select * into c from public.warranty_claims where id = p_claim;
  if c.consumer_relationship = 'nao_consumidor' then return; end if;  -- PJ não consumidora: decisão jurídica registrada no claim
  select coalesce((conditions ->> 'prazo_saneamento_dias')::int, 30) into v_days
    from public.warranty_policies where id = c.legal_policy_id;
  v_days := coalesce(v_days, 30);
  insert into public.ticket_deadlines (organization_id, ticket_id, kind, milestone, label, starts_at, due_at)
  values (c.organization_id, c.ticket_id, 'legal', 'prazo_saneamento', 'Prazo legal para sanar o vício (' || v_days || ' dias)',
          c.claimed_at, c.claimed_at + make_interval(days => v_days))
  on conflict (ticket_id, kind, milestone) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Abertura da solicitação
-- ---------------------------------------------------------------------------
create or replace function public.warranty_claim_open(p_ticket uuid, p_purchase_date date default null, p_install_date date default null,
                                                      p_relationship text default 'a_definir')
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'ticket.write');
  perform private.require_permission(t.organization_id, 'warranty.read');
  if exists (select 1 from public.warranty_claims where ticket_id = t.id and coverage_status in ('em_analise', 'pendente_info')) then
    raise exception 'ELB_CLAIM_ALREADY_OPEN' using errcode = 'P0001';
  end if;
  if p_purchase_date > current_date or p_install_date > current_date then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  insert into public.warranty_claims (organization_id, ticket_id, equipment_id, purchase_date, install_date, consumer_relationship,
                                      claimed_at, opened_by)
  values (t.organization_id, t.id, t.equipment_id, p_purchase_date, p_install_date, coalesce(p_relationship, 'a_definir'),
          t.first_manifestation_at, (select auth.uid()))
  returning id into v;
  perform private.warranty_refresh(v);
  perform private.warranty_legal_deadline(v);
  perform private.ticket_event(t, 'garantia', null, 'aberta', null, jsonb_build_object('claim_id', v));
  perform private.notify_roles(t.organization_id, 'warranty.decide', 'garantia', 'Garantia em análise: ' || t.protocol_number,
                               t.title, '/protocolos/' || t.id);
  return v;
end $$;

create or replace function public.warranty_claim_update(p_claim uuid, p_purchase_date date, p_install_date date, p_relationship text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.warranty_claims; t public.tickets;
begin
  select * into c from public.warranty_claims where id = p_claim for update;
  if c.id is null or not private.staff_can_see_ticket_id(c.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'ticket.write');
  if c.coverage_status not in ('em_analise', 'pendente_info') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if p_purchase_date > current_date or p_install_date > current_date then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;
  update public.warranty_claims set purchase_date = p_purchase_date, install_date = p_install_date,
         consumer_relationship = coalesce(p_relationship, consumer_relationship),
         equipment_id = coalesce(equipment_id, (select equipment_id from public.tickets where id = c.ticket_id))
   where id = c.id;
  select * into t from public.tickets where id = c.ticket_id;
  perform private.ticket_event(t, 'garantia', null, 'dados_atualizados', null, jsonb_build_object('claim_id', c.id));
  perform private.warranty_legal_deadline(c.id);
  return private.warranty_refresh(c.id);
end $$;

create or replace function public.warranty_claim_refresh(p_claim uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.warranty_claims;
begin
  select * into c from public.warranty_claims where id = p_claim;
  if c.id is null or not private.staff_can_see_ticket_id(c.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'warranty.read');
  return private.warranty_refresh(c.id);
end $$;

create or replace function public.warranty_claim_cancel(p_claim uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.warranty_claims; t public.tickets;
begin
  select * into c from public.warranty_claims where id = p_claim for update;
  if c.id is null or not private.staff_can_see_ticket_id(c.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(c.organization_id, 'warranty.decide');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if c.coverage_status not in ('em_analise', 'pendente_info') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.warranty_claims set coverage_status = 'cancelada', cancel_reason = trim(p_reason) where id = c.id;
  select * into t from public.tickets where id = c.ticket_id;
  perform private.ticket_event(t, 'garantia', c.coverage_status, 'cancelada', p_reason, jsonb_build_object('claim_id', c.id));
end $$;

-- ---------------------------------------------------------------------------
-- Parecer técnico assinado (review.sign é sensível → exige aal2)
-- ---------------------------------------------------------------------------
create or replace function public.technical_review_sign(
  p_ticket uuid, p_conclusion text, p_justification text, p_next_action text,
  p_evidence uuid[] default '{}', p_references jsonb default '[]'::jsonb, p_claim uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v uuid; v_prev public.technical_reviews; v_diag uuid;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, 'review.sign');
  if nullif(trim(p_next_action), '') is null or length(trim(coalesce(p_justification, ''))) < 20 then
    raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if p_conclusion in ('instalacao', 'dano_externo') and cardinality(coalesce(p_evidence, '{}')) = 0 then
    raise exception 'ELB_EVIDENCE_REQUIRED' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(coalesce(p_evidence, '{}')) e
              where not exists (select 1 from public.attachments a where a.id = e and a.ticket_id = t.id and a.scan_status = 'limpo')) then
    raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001', detail = 'evidência fora do protocolo ou não liberada';
  end if;
  if p_claim is not null and not exists (select 1 from public.warranty_claims where id = p_claim and ticket_id = t.id) then
    raise exception 'ELB_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_prev from public.technical_reviews where ticket_id = t.id order by revision desc limit 1;
  select id into v_diag from public.diagnoses where ticket_id = t.id order by revision desc limit 1;
  insert into public.technical_reviews (organization_id, ticket_id, warranty_claim_id, revision, supersedes_id, diagnosis_id, conclusion,
                                        justification, evidence_ids, references_, next_action, author_id, aal)
  values (t.organization_id, t.id,
          coalesce(p_claim, (select id from public.warranty_claims where ticket_id = t.id and coverage_status in ('em_analise', 'pendente_info'))),
          coalesce(v_prev.revision, 0) + 1, v_prev.id, v_diag, p_conclusion, trim(p_justification), coalesce(p_evidence, '{}'),
          coalesce(p_references, '[]'::jsonb), trim(p_next_action), (select auth.uid()), private.current_aal())
  returning id into v;
  update public.ticket_deadlines set met_at = now()
   where ticket_id = t.id and kind = 'interno' and met_at is null and milestone = 'analise_humana';
  perform private.ticket_event(t, 'parecer', v_prev.revision::text, (coalesce(v_prev.revision, 0) + 1)::text, null,
                               jsonb_build_object('review_id', v, 'conclusao', p_conclusion));
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Decisão com alçada
-- ---------------------------------------------------------------------------
create or replace function private.decision_scope(p_kind text, p_value numeric)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('aprovar_garantia', 'garantia_parcial', 'nao_cobertura') then 'warranty'
    when p_kind in ('reparar', 'substituir_componente') then 'repair'
    when p_kind = 'substituir_equipamento' then 'replacement'
    when p_value > 0 then 'expense'
    else null end;
$$;

create or replace function private.decision_permission(p_kind text, p_value numeric)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('aprovar_garantia', 'garantia_parcial', 'nao_cobertura') then 'warranty.decide'
    when p_kind in ('reparar', 'substituir_componente', 'substituir_equipamento', 'visita', 'retorno', 'fabricante') then 'repair.authorize'
    else 'ticket.status' end;
$$;

-- Maior alçada da pessoa no escopo (individual ou por papel; do setor do protocolo ou geral)
create or replace function private.approval_limit_for(p_org uuid, p_scope text, p_department uuid)
returns table (limit_id uuid, max_value numeric) language sql stable security definer set search_path = '' as $$
  select al.id, al.max_value_brl from public.approval_limits al
   where al.organization_id = p_org and al.scope = p_scope
     and (al.department_id is null or al.department_id = p_department)
     and (al.profile_id = (select auth.uid())
          or al.role_id in (select mr.role_id from public.memberships m join public.membership_roles mr on mr.membership_id = m.id
                             where m.organization_id = p_org and m.profile_id = (select auth.uid()) and m.active))
   order by al.max_value_brl desc limit 1;
$$;

create or replace function private.decision_template(p_kind text, p_protocol text)
returns text language sql immutable set search_path = '' as $$
  select 'Olá! Sobre o protocolo ' || p_protocol || ': ' || case p_kind
    when 'aprovar_garantia' then 'a análise técnica foi concluída e o atendimento será feito em garantia. Em seguida combinamos com você os próximos passos.'
    when 'garantia_parcial' then 'a análise técnica foi concluída e parte do atendimento será coberta pela garantia. Vamos explicar o que está incluído e os próximos passos.'
    when 'nao_cobertura' then 'a análise técnica foi concluída e, neste caso, o atendimento não é coberto pela garantia. Vamos explicar o motivo e as opções disponíveis.'
    when 'visita' then 'vamos agendar uma visita técnica. Em breve entramos em contato para combinar o melhor horário.'
    when 'retorno' then 'o equipamento precisará ser enviado para análise. Vamos enviar as orientações de envio.'
    when 'reparar' then 'o reparo foi autorizado. Vamos informar o andamento por aqui.'
    when 'substituir_componente' then 'a substituição do componente foi autorizada. Vamos informar o andamento por aqui.'
    when 'substituir_equipamento' then 'a substituição do equipamento foi autorizada. Vamos informar o andamento por aqui.'
    when 'fabricante' then 'o caso foi encaminhado ao fabricante para análise. Vamos manter você informado.'
    when 'complemento' then 'precisamos de algumas informações adicionais para continuar a análise.'
    else 'seguem as orientações da nossa equipe técnica.' end;
$$;

create or replace function public.decision_register(
  p_ticket uuid, p_kind text, p_justification text, p_value_brl numeric default 0, p_review uuid default null, p_claim uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.tickets; c public.warranty_claims; r public.technical_reviews;
  v uuid; v_scope text; v_limit uuid; v_max numeric; v_coverage text;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if t.id is null or not private.staff_can_see_ticket_id(t.id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(t.organization_id, private.decision_permission(p_kind, coalesce(p_value_brl, 0)));
  if length(trim(coalesce(p_justification, ''))) < 10 then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if coalesce(p_value_brl, 0) < 0 then raise exception 'ELB_INVALID_INPUT' using errcode = 'P0001'; end if;

  if p_kind in ('aprovar_garantia', 'garantia_parcial', 'nao_cobertura') then
    select * into c from public.warranty_claims
     where ticket_id = t.id and (id = p_claim or (p_claim is null and coverage_status in ('em_analise', 'pendente_info'))) for update;
    if c.id is null or c.coverage_status not in ('em_analise', 'pendente_info') then raise exception 'ELB_NO_OPEN_CLAIM' using errcode = 'P0001'; end if;
    -- Decisão de cobertura sempre apoiada no parecer técnico assinado mais recente
    select * into r from public.technical_reviews where ticket_id = t.id and (id = p_review or p_review is null) order by revision desc limit 1;
    if r.id is null then raise exception 'ELB_REVIEW_REQUIRED' using errcode = 'P0001'; end if;
    if exists (select 1 from public.technical_reviews where supersedes_id = r.id) then raise exception 'ELB_REVIEW_SUPERSEDED' using errcode = 'P0001'; end if;
    v_coverage := case p_kind when 'aprovar_garantia' then 'coberta' when 'garantia_parcial' then 'parcialmente_coberta' else 'nao_coberta' end;
  end if;

  v_scope := private.decision_scope(p_kind, coalesce(p_value_brl, 0));
  if v_scope is not null then
    select limit_id, max_value into v_limit, v_max from private.approval_limit_for(t.organization_id, v_scope, t.department_id);
    if v_limit is null or coalesce(p_value_brl, 0) > v_max then
      raise exception 'ELB_APPROVAL_LIMIT' using errcode = 'P0001',
        detail = format('alçada %s: %s', v_scope, coalesce(v_max::text, 'nenhuma'));
    end if;
  end if;

  insert into public.decisions (organization_id, ticket_id, warranty_claim_id, technical_review_id, kind, scope, value_brl,
                                approval_limit_id, limit_brl, justification, author_id, aal)
  values (t.organization_id, t.id, c.id, r.id, p_kind, v_scope, coalesce(p_value_brl, 0), v_limit, v_max, trim(p_justification),
          (select auth.uid()), private.current_aal())
  returning id into v;

  if c.id is not null then
    update public.warranty_claims set coverage_status = v_coverage, decided_at = now() where id = c.id;
  end if;
  update public.ticket_deadlines set met_at = now()
   where ticket_id = t.id and kind = 'interno' and met_at is null and milestone in ('decisao_mesmo_dia', 'analise_humana');

  -- Rascunho imediato pelo modelo padrão; a IA refina em seguida (se configurada). Ninguém envia sem revisão humana.
  insert into public.decision_messages (organization_id, decision_id, ticket_id, status, source, draft)
  values (t.organization_id, v, t.id, 'gerando', 'modelo', private.decision_template(p_kind, t.protocol_number));
  perform pgmq.send('decision_draft', jsonb_build_object('decision_id', v));

  perform private.ticket_event(t, 'decisao', null, p_kind, p_justification,
                               jsonb_build_object('decision_id', v, 'valor', coalesce(p_value_brl, 0), 'cobertura', v_coverage));
  return v;
end $$;

-- Envio do texto revisado: a pessoa assume a conversa (se estiver com a IA) e envia; o texto final fica registrado
create or replace function public.decision_message_send(p_draft uuid, p_text text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d public.decision_messages; t public.tickets; v_conv uuid; v_mode text; v_owner uuid; v_msg uuid;
begin
  select * into d from public.decision_messages where id = p_draft for update;
  if d.id is null or not private.staff_can_see_ticket_id(d.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(d.organization_id, 'conversation.reply');
  if d.status not in ('rascunho', 'gerando') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  if nullif(trim(p_text), '') is null then raise exception 'ELB_TEXT_REQUIRED' using errcode = 'P0001'; end if;
  select * into t from public.tickets where id = d.ticket_id;
  select id, control_mode, control_owner_id into v_conv, v_mode, v_owner from public.conversations
   where current_ticket_id = d.ticket_id order by last_message_at desc nulls last limit 1;
  if v_conv is null then raise exception 'ELB_NO_CONVERSATION' using errcode = 'P0001'; end if;
  if v_mode = 'human' and v_owner is distinct from (select auth.uid()) then raise exception 'ELB_TAKE_OVER_FIRST' using errcode = 'P0001'; end if;
  if v_mode <> 'human' then
    perform private.set_control(v_conv, 'human', (select auth.uid()), 'human', 'Comunicação de decisão');
  end if;
  v_msg := private.enqueue_outbound(v_conv, 'human', trim(p_text), (select auth.uid()));
  update public.decision_messages
     set status = 'enviada', final_text = trim(p_text), message_id = v_msg, handled_by = (select auth.uid()), handled_at = now(),
         edited = regexp_replace(trim(p_text), '\s+', ' ', 'g') <> regexp_replace(trim(draft), '\s+', ' ', 'g')
   where id = d.id;
  return v_msg;
end $$;

create or replace function public.decision_message_discard(p_draft uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.decision_messages;
begin
  select * into d from public.decision_messages where id = p_draft for update;
  if d.id is null or not private.staff_can_see_ticket_id(d.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(d.organization_id, 'conversation.reply');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if d.status not in ('rascunho', 'gerando') then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.decision_messages set status = 'descartada', error = trim(p_reason), handled_by = (select auth.uid()), handled_at = now()
   where id = d.id;
end $$;

-- Prazo legal cumprido (vício sanado): só por quem decide garantia, com justificativa; datas continuam imutáveis
create or replace function public.legal_deadline_mark_met(p_deadline uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.ticket_deadlines; t public.tickets;
begin
  select * into d from public.ticket_deadlines where id = p_deadline for update;
  if d.id is null or d.kind <> 'legal' or not private.staff_can_see_ticket_id(d.ticket_id) then raise exception 'ELB_NOT_FOUND' using errcode = 'P0001'; end if;
  perform private.require_permission(d.organization_id, 'warranty.decide');
  if nullif(trim(p_reason), '') is null then raise exception 'ELB_REASON_REQUIRED' using errcode = 'P0001'; end if;
  if d.met_at is not null then raise exception 'ELB_INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.ticket_deadlines set met_at = now() where id = d.id;
  select * into t from public.tickets where id = d.ticket_id;
  perform private.ticket_event(t, 'prazo', d.milestone, 'cumprido', p_reason, jsonb_build_object('deadline_id', d.id, 'kind', 'legal'));
end $$;

-- ---------------------------------------------------------------------------
-- IA: só redige o rascunho da comunicação de uma decisão já registrada por pessoa
-- ---------------------------------------------------------------------------
create or replace function ai_api.decision_draft_read(p_vt int default 120, p_qty int default 1)
returns table (msg_id bigint, read_ct int, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.read_ct, r.message from pgmq.read('decision_draft', p_vt, p_qty) r;
$$;

create or replace function ai_api.decision_draft_finish(p_msg bigint, p_ok boolean, p_error text default null, p_dead boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg jsonb;
begin
  if p_ok then
    perform pgmq.archive('decision_draft', p_msg);
  elsif p_dead then
    select message into v_msg from pgmq.q_decision_draft where msg_id = p_msg;
    perform pgmq.send('decision_draft_dlq', coalesce(v_msg, '{}'::jsonb) || jsonb_build_object('error', left(p_error, 2000)));
    perform pgmq.delete('decision_draft', p_msg);
    -- Sem IA: o rascunho do modelo padrão fica disponível para a pessoa revisar
    update public.decision_messages set status = 'rascunho', error = left(p_error, 500)
     where decision_id = (v_msg ->> 'decision_id')::uuid and status = 'gerando';
  end if;
end $$;

-- Contexto mínimo: decisão, justificativa, parecer e protocolo. Sem dados pessoais além do primeiro nome do contato.
create or replace function ai_api.decision_draft_context(p_decision uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'decision_id', d.id, 'status_rascunho', dm.status, 'tipo', d.kind, 'justificativa', d.justification, 'valor_brl', d.value_brl,
    'protocolo', t.protocol_number, 'assunto', t.title,
    'cliente_primeiro_nome', split_part(coalesce(cc.name, ''), ' ', 1),
    'parecer', case when r.id is null then null else jsonb_build_object('conclusao', r.conclusion, 'justificativa', r.justification,
                                                                         'proxima_acao', r.next_action) end,
    'garantia', case when c.id is null then null else jsonb_build_object('cobertura', c.coverage_status) end,
    'rascunho_modelo', dm.draft,
    'modelo', (select jsonb_build_object('provider', provider, 'model', model, 'params', params) from public.ai_model_configs
                where organization_id = d.organization_id and purpose = 'atendimento' and active))
  from public.decisions d
  join public.tickets t on t.id = d.ticket_id
  join public.decision_messages dm on dm.decision_id = d.id
  left join public.customer_contacts cc on cc.id = t.contact_id
  left join public.technical_reviews r on r.id = d.technical_review_id
  left join public.warranty_claims c on c.id = d.warranty_claim_id
  where d.id = p_decision;
$$;

create or replace function ai_api.decision_draft_save(p_decision uuid, p_text text, p_alerts text[], p_model text, p_error text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.decision_messages
     set status = 'rascunho',
         source = case when nullif(trim(p_text), '') is null then source else 'ia' end,
         draft = coalesce(nullif(trim(p_text), ''), draft),
         alerts = coalesce(p_alerts, '{}'), model = p_model, error = left(p_error, 500)
   where decision_id = p_decision and status = 'gerando';
end $$;

revoke all on function ai_api.decision_draft_read(int, int), ai_api.decision_draft_finish(bigint, boolean, text, boolean),
  ai_api.decision_draft_context(uuid), ai_api.decision_draft_save(uuid, text, text[], text, text) from public, anon, authenticated;
grant execute on function ai_api.decision_draft_read(int, int), ai_api.decision_draft_finish(bigint, boolean, text, boolean),
  ai_api.decision_draft_context(uuid), ai_api.decision_draft_save(uuid, text, text[], text, text) to ai_worker;

revoke all on function public.warranty_policy_save(uuid, text, text, text, text, uuid, int, jsonb, date, date, text),
  public.warranty_policy_approve(uuid, text), public.warranty_claim_open(uuid, date, date, text),
  public.warranty_claim_update(uuid, date, date, text), public.warranty_claim_refresh(uuid), public.warranty_claim_cancel(uuid, text),
  public.technical_review_sign(uuid, text, text, text, uuid[], jsonb, uuid),
  public.decision_register(uuid, text, text, numeric, uuid, uuid), public.decision_message_send(uuid, text),
  public.decision_message_discard(uuid, text), public.legal_deadline_mark_met(uuid, text) from public, anon;
grant execute on function public.warranty_policy_save(uuid, text, text, text, text, uuid, int, jsonb, date, date, text),
  public.warranty_policy_approve(uuid, text), public.warranty_claim_open(uuid, date, date, text),
  public.warranty_claim_update(uuid, date, date, text), public.warranty_claim_refresh(uuid), public.warranty_claim_cancel(uuid, text),
  public.technical_review_sign(uuid, text, text, text, uuid[], jsonb, uuid),
  public.decision_register(uuid, text, text, numeric, uuid, uuid), public.decision_message_send(uuid, text),
  public.decision_message_discard(uuid, text), public.legal_deadline_mark_met(uuid, text) to authenticated;

revoke all on function private.warranty_pending_items(uuid), private.warranty_contract_eval(uuid), private.warranty_refresh(uuid),
  private.warranty_legal_deadline(uuid), private.approval_limit_for(uuid, text, uuid) from public, anon, authenticated;
