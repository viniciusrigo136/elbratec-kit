-- Dados de DEMONSTRAÇÃO para ambiente LOCAL (supabase db reset). NUNCA executar em produção.
-- Pessoas, documentos, telefones e séries são fictícios. Senha de todos os usuários: Elbratec@demo1
-- Papéis, permissões e transições de status NÃO estão aqui: são dados de sistema (migrações).

begin;

-- ---------------------------------------------------------------------------
-- Organização e setores
-- ---------------------------------------------------------------------------
insert into public.organizations (id, name, slug, is_demo)
values ('00000000-0000-4000-8000-000000000001', 'Elbratec DEMO', 'elbratec-demo', true);

insert into public.departments (organization_id, code, name, sort_order) values
  ('00000000-0000-4000-8000-000000000001', 'ecocharge', 'EcoCharge', 1),
  ('00000000-0000-4000-8000-000000000001', 'solar', 'Energia Solar', 2),
  ('00000000-0000-4000-8000-000000000001', 'bess', 'BESS e armazenamento', 3),
  ('00000000-0000-4000-8000-000000000001', 'projetos', 'Projetos e instalações', 4),
  ('00000000-0000-4000-8000-000000000001', 'laudos', 'Laudos técnicos', 5),
  ('00000000-0000-4000-8000-000000000001', 'medicoes', 'Análises e medições', 6),
  ('00000000-0000-4000-8000-000000000001', 'suporte_tecnico', 'Suporte a técnicos', 7),
  ('00000000-0000-4000-8000-000000000001', 'outros', 'Outros assuntos', 8);

-- ---------------------------------------------------------------------------
-- Calendário padrão (HIPÓTESE editável, D-04): seg–sex 08:00–18:00, corte 16:00,
-- feriados nacionais 2026–2027 + carnaval e Corpus Christi (pontos facultativos, revisar)
-- ---------------------------------------------------------------------------
insert into public.business_calendars (organization_id, name, work_hours, cutoff_time, holidays, is_default)
values ('00000000-0000-4000-8000-000000000001', 'Padrão São Paulo',
  '{"1":["08:00","18:00"],"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"]}',
  '16:00',
  array['2026-01-01','2026-02-16','2026-02-17','2026-04-03','2026-04-21','2026-05-01','2026-06-04','2026-09-07',
        '2026-10-12','2026-11-02','2026-11-15','2026-11-20','2026-12-25',
        '2027-01-01','2027-02-08','2027-02-09','2027-03-26','2027-04-21','2027-05-01','2027-05-27','2027-09-07',
        '2027-10-12','2027-11-02','2027-11-15','2027-11-20','2027-12-25']::date[],
  true);

-- Metas internas iniciais (spec §10; HIPÓTESE editável, sujeita a aprovação da empresa)
insert into public.sla_policies (organization_id, priority, milestones) values
  ('00000000-0000-4000-8000-000000000001', 'critica',
   '[{"code":"analise_humana","label":"Análise humana (crítico)","minutes":30,"business":false},
     {"code":"decisao_mesmo_dia","label":"Decisão do próximo passo","same_business_day":true}]'),
  ('00000000-0000-4000-8000-000000000001', 'alta',
   '[{"code":"analise_humana","label":"Análise humana","minutes":120,"business":true},
     {"code":"decisao_mesmo_dia","label":"Decisão do próximo passo","same_business_day":true}]'),
  ('00000000-0000-4000-8000-000000000001', 'normal',
   '[{"code":"analise_humana","label":"Análise humana","minutes":120,"business":true},
     {"code":"decisao_mesmo_dia","label":"Decisão do próximo passo","same_business_day":true}]'),
  ('00000000-0000-4000-8000-000000000001', 'baixa',
   '[{"code":"analise_humana","label":"Análise humana","minutes":120,"business":true},
     {"code":"decisao_mesmo_dia","label":"Decisão do próximo passo","same_business_day":true}]');

-- ---------------------------------------------------------------------------
-- Usuários de teste (um por papel) + dois usuários de portal (clientes diferentes)
-- ---------------------------------------------------------------------------
create temporary table demo_users (id uuid, email text, full_name text, kind text, role_code text) on commit drop;
insert into demo_users values
  ('10000000-0000-4000-8000-000000000001', 'admin@demo.elbratec.local', 'Ana Prado', 'staff', 'admin'),
  ('10000000-0000-4000-8000-000000000002', 'gestor@demo.elbratec.local', 'Gabriel Nunes', 'staff', 'gestor'),
  ('10000000-0000-4000-8000-000000000003', 'tecnica@demo.elbratec.local', 'Juliana Reis', 'staff', 'responsavel_tecnico'),
  ('10000000-0000-4000-8000-000000000004', 'tecnico@demo.elbratec.local', 'Tiago Moura', 'technician', 'tecnico'),
  ('10000000-0000-4000-8000-000000000005', 'atendente@demo.elbratec.local', 'Carlos Lima', 'staff', 'atendente'),
  ('10000000-0000-4000-8000-000000000006', 'cliente.a@demo.elbratec.local', 'Marina Duarte', 'customer', null),
  ('10000000-0000-4000-8000-000000000007', 'cliente.b@demo.elbratec.local', 'Rogério Antunes', 'customer', null);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, email_change, email_change_token_new, recovery_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('Elbratec@demo1', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}',
       jsonb_build_object('full_name', u.full_name, 'kind', u.kind), now(), now(), '', '', '', ''
from demo_users u;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from demo_users u;

insert into public.memberships (id, profile_id, organization_id)
select ('20000000-0000-4000-8000-00000000000' || right(u.id::text, 1))::uuid, u.id, '00000000-0000-4000-8000-000000000001'
from demo_users u where u.role_code is not null;

insert into public.membership_roles (membership_id, role_id)
select m.id, r.id
from demo_users u
join public.memberships m on m.profile_id = u.id
join public.roles r on r.code = u.role_code;

-- Atendente atua em EcoCharge e Solar (escopo ticket.read.department)
insert into public.membership_departments (membership_id, department_id)
select '20000000-0000-4000-8000-000000000005', d.id from public.departments d
where d.organization_id = '00000000-0000-4000-8000-000000000001' and d.code in ('ecocharge', 'solar');

-- Alçadas de exemplo (HIPÓTESE, D-04): zeradas até a empresa definir; decisões exigem responsável técnico
insert into public.approval_limits (organization_id, role_id, scope, max_value_brl)
select '00000000-0000-4000-8000-000000000001', r.id, s.scope, 0
from public.roles r cross join (values ('warranty'), ('repair'), ('expense'), ('replacement')) s(scope)
where r.code in ('gestor', 'responsavel_tecnico');

-- ---------------------------------------------------------------------------
-- Ações executadas "como" a administradora (para passar pelas RPCs e regras reais)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- Catálogo (potências não preenchidas: só com documento aprovado — RN-61)
insert into public.manufacturers (id, organization_id, name) values
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Hardhitter'),
  ('30000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Fabricante de inversor DEMO');

insert into public.product_models (id, organization_id, manufacturer_id, department_id, family, code, commercial_name, connector_types, status)
select v.id::uuid, '00000000-0000-4000-8000-000000000001', v.man::uuid, d.id, v.family, v.code, v.name, v.conn, v.status
from (values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'ecocharge', 'ac', 'ACU6X', 'EcoCharge AC (ACU6X)', array['Tipo 2'], 'ativo'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'ecocharge', 'dc', 'DC-60-80', 'EcoCharge DC 60/80 kW', array['CCS2'], 'em_validacao'),
  ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', 'ecocharge', 'split', 'SPLIT-480', 'EcoCharge Split 480 kW', array['CCS2'], 'em_validacao'),
  ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000002', 'solar', 'inversor', 'INV-DEMO', 'Inversor solar (demonstração)', array[]::text[], 'ativo')
) v(id, man, dept, family, code, name, conn, status)
join public.departments d on d.organization_id = '00000000-0000-4000-8000-000000000001' and d.code = v.dept;

-- Clientes via RPC (hash de documento). Documentos fictícios com tamanho válido.
select public.customer_create('00000000-0000-4000-8000-000000000001', 'pj', 'Condomínio Parque das Águas',
  '11.222.333/0001-81', null, 'Joinville', 'SC', 'Residencial', 'Marina Duarte', '+5547999992210', 'marina@exemplo.invalid');
select public.customer_create('00000000-0000-4000-8000-000000000001', 'pj', 'Posto Rota Sul Ltda',
  '44.555.666/0001-99', 'Posto Rota Sul', 'Curitiba', 'PR', 'Eletroposto', 'Rogério Antunes', '+5541988887766', null);
select public.customer_create('00000000-0000-4000-8000-000000000001', 'pf', 'Helena Prado',
  '123.456.789-09', null, 'Florianópolis', 'SC', null, 'Helena Prado', '+5548977776655', null);

-- Equipamentos e titularidade
insert into public.equipment (id, organization_id, model_id, serial_number, firmware_version, ocpp_charge_point_id, installed_at, site_address, created_by)
values
  ('50000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
   'DEMO-AC-0001234', null, 'PQAGUAS-01', '2026-08-12', '{"cidade":"Joinville","uf":"SC"}', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002',
   'DEMO-DC-0000077', 'DEMO-1.0', 'ROTASUL-DC-01', '2026-05-20', '{"cidade":"Curitiba","uf":"PR"}', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003',
   'DEMO-SPL-0000005', null, null, '2026-10-01', '{"cidade":"Curitiba","uf":"PR"}', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000004',
   'DEMO-INV-0042', null, null, '2025-12-03', '{"cidade":"Florianópolis","uf":"SC"}', '10000000-0000-4000-8000-000000000001');
-- Split: dispenser vinculado ao gabinete
insert into public.equipment (id, organization_id, model_id, serial_number, parent_equipment_id, component_role, created_by)
values ('50000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003',
        'DEMO-SPL-0000005-D1', '50000000-0000-4000-8000-000000000003', 'dispenser', '10000000-0000-4000-8000-000000000001');
update public.equipment set component_role = 'gabinete' where id = '50000000-0000-4000-8000-000000000003';

select public.equipment_assign(e.id, c.id, 'Venda (demonstração)')
from (values
  ('50000000-0000-4000-8000-000000000001'::uuid, 'Condomínio Parque das Águas'),
  ('50000000-0000-4000-8000-000000000002'::uuid, 'Posto Rota Sul Ltda'),
  ('50000000-0000-4000-8000-000000000003'::uuid, 'Posto Rota Sul Ltda'),
  ('50000000-0000-4000-8000-000000000005'::uuid, 'Posto Rota Sul Ltda'),
  ('50000000-0000-4000-8000-000000000004'::uuid, 'Helena Prado')
) v(eid, cname)
join public.equipment e on e.id = v.eid
join public.customers c on c.legal_name = v.cname;

-- Acesso ao portal: cada usuário-cliente vê só o próprio cadastro
insert into public.customer_memberships (profile_id, customer_id)
select '10000000-0000-4000-8000-000000000006', id from public.customers where legal_name = 'Condomínio Parque das Águas';
insert into public.customer_memberships (profile_id, customer_id)
select '10000000-0000-4000-8000-000000000007', id from public.customers where legal_name = 'Posto Rota Sul Ltda';

-- Protocolos pelas RPCs reais (número gerado pelo banco)
select public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP',
  'Carregador AC aparece offline na plataforma',
  'Cliente relata que o carregador aparece offline desde a noite anterior. Fisicamente sem danos.',
  'normal', c.id, cc.id, '50000000-0000-4000-8000-000000000001', 'telefone', now() - interval '40 minutes')
from public.customers c join public.customer_contacts cc on cc.customer_id = c.id
where c.legal_name = 'Condomínio Parque das Águas';

select public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP',
  'Cheiro de queimado no carregador DC',
  'Operador relatou cheiro de queimado durante recarga. Orientado a interromper o uso e desligar o disjuntor se acessível.',
  'critica', c.id, cc.id, '50000000-0000-4000-8000-000000000002', 'telefone', now() - interval '15 minutes')
from public.customers c join public.customer_contacts cc on cc.customer_id = c.id
where c.legal_name = 'Posto Rota Sul Ltda';

select public.ticket_open('00000000-0000-4000-8000-000000000001', 'solar', 'SUP',
  'Inversor aparece offline no aplicativo',
  'Cliente informa que o app mostra o inversor offline. Ainda não se sabe se há geração.',
  'normal', c.id, cc.id, '50000000-0000-4000-8000-000000000004', 'email', now() - interval '2 hours')
from public.customers c join public.customer_contacts cc on cc.customer_id = c.id
where c.legal_name = 'Helena Prado';

select public.ticket_open('00000000-0000-4000-8000-000000000001', 'bess', 'INF',
  'Dúvida sobre BESS para demanda contratada', 'Interessada em entender se BESS ajuda na demanda contratada.',
  'baixa', null, null, null, 'interno', now() - interval '1 day');

-- Andamento de um protocolo e atribuição
select public.ticket_change_status(t.id, 'aguardando_parecer_tecnico', null)
from public.tickets t where t.title = 'Cheiro de queimado no carregador DC';
select public.ticket_assign(t.id, '10000000-0000-4000-8000-000000000003', 'Risco elétrico: responsável técnica')
from public.tickets t where t.title = 'Cheiro de queimado no carregador DC';
select public.ticket_change_status(t.id, 'aguardando_evidencias', null)
from public.tickets t where t.title = 'Inversor aparece offline no aplicativo';
select public.ticket_add_note(t.id, 'Pedir foto do display do inversor para confirmar se há geração (RN-72).')
from public.tickets t where t.title = 'Inversor aparece offline no aplicativo';

select set_config('request.jwt.claims', '', true);

commit;
