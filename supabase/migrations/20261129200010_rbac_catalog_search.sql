-- 0010 · Catálogo de permissões e papéis do sistema (matriz em PERMISSOES_E_SEGURANCA.md §3),
--        busca global e resumo do painel.

insert into public.permissions (code, description) values
  ('org.manage', 'Gerenciar organização'),
  ('user.manage', 'Gerenciar usuários, papéis e setores dos membros'),
  ('role.manage', 'Gerenciar papéis'),
  ('department.manage', 'Gerenciar setores'),
  ('integration.manage', 'Gerenciar integrações'),
  ('ai.config', 'Configurar IA'),
  ('prompt.publish', 'Publicar versões de prompt'),
  ('automation.manage', 'Gerenciar automações'),
  ('audit.read', 'Ler auditoria'),
  ('customer.read', 'Ler clientes'),
  ('customer.write', 'Cadastrar e editar clientes'),
  ('customer.pii.read', 'Ler dados pessoais protegidos (documentos de venda)'),
  ('catalog.read', 'Ler catálogo de produtos'),
  ('catalog.write', 'Editar catálogo de produtos'),
  ('spec.approve', 'Aprovar especificações técnicas'),
  ('equipment.read', 'Ler equipamentos'),
  ('equipment.write', 'Cadastrar e editar equipamentos'),
  ('ticket.read', 'Ler todos os protocolos da organização'),
  ('ticket.read.department', 'Ler protocolos dos próprios setores'),
  ('ticket.read.assigned', 'Ler protocolos atribuídos a si'),
  ('ticket.write', 'Abrir protocolos, anotar e anexar'),
  ('ticket.assign', 'Atribuir protocolos'),
  ('ticket.status', 'Mudar status e prioridade de protocolos'),
  ('ticket.priority.unlock', 'Rebaixar prioridade crítica travada'),
  ('ticket.close', 'Encerrar protocolos'),
  ('conversation.read', 'Ler conversas'),
  ('conversation.reply', 'Responder conversas'),
  ('conversation.takeover', 'Assumir conversas'),
  ('conversation.return_ai', 'Devolver conversa à IA'),
  ('evidence.read', 'Ler evidências'),
  ('evidence.read.restricted', 'Ler evidências restritas'),
  ('evidence.confirm', 'Confirmar análise de evidência'),
  ('checklist.run', 'Executar checklists'),
  ('checklist.edit', 'Editar checklists'),
  ('checklist.approve', 'Aprovar checklists'),
  ('diagnosis.write', 'Registrar diagnóstico'),
  ('review.sign', 'Assinar parecer técnico'),
  ('warranty.read', 'Ler garantias'),
  ('warranty.decide', 'Decidir garantia (com alçada)'),
  ('repair.authorize', 'Autorizar reparo (com alçada)'),
  ('rma.manage', 'Gerenciar RMA'),
  ('visit.manage', 'Gerenciar visitas'),
  ('expense.authorize', 'Autorizar despesas (com alçada)'),
  ('document.read.tecnico', 'Ler documentos técnicos'),
  ('document.read.interno', 'Ler documentos internos'),
  ('document.read.restrito', 'Ler documentos restritos'),
  ('document.upload', 'Enviar documentos'),
  ('document.approve', 'Aprovar documentos'),
  ('knowledge.write', 'Escrever artigos'),
  ('knowledge.publish', 'Publicar artigos'),
  ('commissioning.write', 'Registrar comissionamentos'),
  ('maintenance.write', 'Registrar manutenções'),
  ('report.read', 'Ler relatórios'),
  ('report.export', 'Exportar relatórios'),
  ('sla.manage', 'Gerenciar SLA e calendário');

insert into public.roles (code, name, description) values
  ('admin', 'Administrador geral', 'Setores, usuários, integrações, permissões, documentos, IA, regras e auditoria'),
  ('gestor', 'Gestor de pós-venda', 'Distribui chamados, acompanha SLA e supervisiona o atendimento'),
  ('responsavel_tecnico', 'Responsável técnico', 'Analisa evidências, valida diagnósticos e emite pareceres'),
  ('tecnico', 'Técnico/instalador autorizado', 'Chamados atribuídos, checklists, comissionamentos e assistente técnico'),
  ('atendente', 'Atendente', 'Assume conversas, consulta dados e encaminha solicitações'),
  ('cliente', 'Cliente/operador', 'Somente os próprios equipamentos e protocolos');

with m(role_code, perms) as (values
  ('admin', array(select code from public.permissions)),
  ('gestor', array['audit.read','customer.read','customer.write','customer.pii.read','catalog.read','equipment.read',
    'equipment.write','ticket.read','ticket.write','ticket.assign','ticket.status','ticket.priority.unlock','ticket.close',
    'conversation.read','conversation.reply','conversation.takeover','conversation.return_ai','evidence.read',
    'evidence.read.restricted','checklist.run','warranty.read','warranty.decide','repair.authorize','rma.manage',
    'visit.manage','expense.authorize','document.read.tecnico','document.read.interno','document.upload','knowledge.write',
    'report.read','report.export','sla.manage','automation.manage']),
  ('responsavel_tecnico', array['customer.read','catalog.read','catalog.write','spec.approve','equipment.read',
    'equipment.write','ticket.read','ticket.write','ticket.assign','ticket.status','ticket.priority.unlock','ticket.close',
    'conversation.read','conversation.reply','conversation.takeover','conversation.return_ai','evidence.read',
    'evidence.read.restricted','evidence.confirm','checklist.run','checklist.edit','checklist.approve','diagnosis.write',
    'review.sign','warranty.read','warranty.decide','repair.authorize','rma.manage','visit.manage',
    'document.read.tecnico','document.read.interno','document.read.restrito','document.upload','document.approve',
    'knowledge.write','knowledge.publish','commissioning.write','maintenance.write','report.read']),
  ('tecnico', array['catalog.read','equipment.read','ticket.read.assigned','ticket.write','ticket.status',
    'conversation.read','conversation.reply','conversation.takeover','evidence.read','evidence.read.restricted',
    'checklist.run','diagnosis.write','document.read.tecnico','commissioning.write','maintenance.write']),
  ('atendente', array['customer.read','customer.write','catalog.read','equipment.read','ticket.read.department',
    'ticket.write','ticket.status','conversation.read','conversation.reply','conversation.takeover','evidence.read',
    'checklist.run','document.read.tecnico']),
  ('cliente', array[]::text[])
)
insert into public.role_permissions (role_id, permission_code)
select r.id, unnest(m.perms) from m join public.roles r on r.code = m.role_code;

-- ---------------------------------------------------------------------------
-- Busca global (Ctrl K): SECURITY INVOKER → RLS decide o que cada pessoa encontra
-- ---------------------------------------------------------------------------
create or replace function public.search_global(p_org uuid, p_query text, p_limit int default 8)
returns table (kind text, id uuid, title text, subtitle text, rank real)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select trim(p_query) as raw,
           upper(trim(p_query)) as up,
           regexp_replace(p_query, '\D', '', 'g') as digits
  )
  (select 'protocolo'::text, t.id, t.protocol_number, t.title,
          case when t.protocol_number = q.up then 1.0::real else extensions.similarity(t.title, q.raw) end
     from public.tickets t, q
    where t.organization_id = p_org and length(q.raw) >= 3
      and (t.protocol_number like q.up || '%' or t.title operator(extensions.%) q.raw)
    order by 5 desc limit p_limit)
  union all
  (select 'cliente', c.id, c.legal_name, coalesce(c.trade_name, c.city), extensions.similarity(c.legal_name, q.raw)
     from public.customers c, q
    where c.organization_id = p_org and c.archived_at is null and length(q.raw) >= 3
      and (c.legal_name operator(extensions.%) q.raw or c.legal_name ilike '%' || q.raw || '%'
           or c.trade_name ilike '%' || q.raw || '%')
    order by 5 desc limit p_limit)
  union all
  (select 'equipamento', e.id, e.serial_number, pm.commercial_name,
          case when upper(e.serial_number) = q.up then 1.0::real else extensions.similarity(e.serial_number, q.raw) end
     from public.equipment e join public.product_models pm on pm.id = e.model_id, q
    where e.organization_id = p_org and length(q.raw) >= 3
      and (upper(e.serial_number) like '%' || q.up || '%' or e.ocpp_charge_point_id ilike '%' || q.raw || '%')
    order by 5 desc limit p_limit)
  union all
  (select 'contato', cc.id, cc.name, cc.phone_e164, 0.9::real
     from public.customer_contacts cc, q
    where cc.organization_id = p_org and length(q.digits) >= 8
      and cc.phone_e164 like '%' || q.digits || '%'
    limit p_limit);
$$;
revoke execute on function public.search_global(uuid, text, int) from public, anon;
grant execute on function public.search_global(uuid, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Resumo do painel (SECURITY INVOKER: números respeitam o que a pessoa pode ver)
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_summary(p_org uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with t as (select * from public.tickets where organization_id = p_org),
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object(
    'abertos', (select count(*) from t join public.ticket_statuses s on s.code = t.status where not s.is_final),
    'novos_hoje', (select count(*) from t, today where (t.created_at at time zone 'America/Sao_Paulo')::date = today.d),
    'encerrados_hoje', (select count(*) from t, today where t.closed_at is not null
                          and (t.closed_at at time zone 'America/Sao_Paulo')::date = today.d),
    'criticos_abertos', (select count(*) from t join public.ticket_statuses s on s.code = t.status
                          where not s.is_final and t.priority = 'critica'),
    'aguardando_cliente', (select count(*) from t join public.ticket_statuses s on s.code = t.status where s.waits_customer),
    'atrasados', (select count(distinct d.ticket_id) from public.ticket_deadlines d join t on t.id = d.ticket_id
                   where d.met_at is null and d.due_at < now()),
    'decisoes_hoje', (select count(*) from public.ticket_deadlines d join t on t.id = d.ticket_id, today
                       where d.milestone = 'decisao_mesmo_dia' and d.met_at is null
                         and (d.due_at at time zone 'America/Sao_Paulo')::date <= today.d),
    'por_prioridade', (select coalesce(jsonb_object_agg(priority, n), '{}'::jsonb) from (
                         select t.priority, count(*) n from t join public.ticket_statuses s on s.code = t.status
                         where not s.is_final group by t.priority) x),
    'por_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
                     select t.status, count(*) n from t group by t.status) y)
  );
$$;
revoke execute on function public.dashboard_summary(uuid) from public, anon;
grant execute on function public.dashboard_summary(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Diretório da equipe: nome e papéis de membros ativos (para atribuição), sem dados de contato
-- ---------------------------------------------------------------------------
create or replace function public.org_staff_directory(p_org uuid)
returns table (profile_id uuid, full_name text, role_codes text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_org) then raise exception 'ELB_FORBIDDEN' using errcode = 'P0001'; end if;
  return query
    select p.id, p.full_name, coalesce(array_agg(r.code order by r.code) filter (where r.code is not null), '{}')
    from public.memberships m
    join public.profiles p on p.id = m.profile_id
    left join public.membership_roles mr on mr.membership_id = m.id
    left join public.roles r on r.id = mr.role_id
    where m.organization_id = p_org and m.active
    group by p.id, p.full_name
    order by p.full_name;
end $$;
revoke execute on function public.org_staff_directory(uuid) from public, anon;
grant execute on function public.org_staff_directory(uuid) to authenticated;
