# Banco de dados — Supabase / PostgreSQL

## 1. Convenções

- Schemas: `public` (tabelas de negócio expostas via PostgREST com RLS), `private` (helpers e tabelas não expostas: contadores, segredos de configuração, auditoria bruta), `ai_api` (funções para o role `ai_worker`), `jobs_api` (funções para `job_worker`).
- PK `id uuid default gen_random_uuid()`. Toda tabela de negócio tem `organization_id uuid not null` (multiorganização desde o início: unidades do Grupo, revendas/instaladores parceiros no futuro), `created_at`, `updated_at` (trigger), `created_by`.
- Enums como `text` + `CHECK` ou tabelas de domínio quando editáveis pelo admin (categorias, setores). Enums Postgres só para valores estáveis (`actor_kind`).
- `timestamptz` sempre (UTC). Calendário útil em `business_calendars` com fuso `America/Sao_Paulo`.
- Funções `SECURITY DEFINER` sempre com `set search_path = ''` e nomes qualificados; checagem explícita `private.has_permission(...)` na primeira linha.
- Nada de `DELETE` físico em entidades de negócio: `archived_at`/`deleted_at` + retenção controlada (LGPD).
- Extensões: `pgcrypto`, `vector`, `pg_trgm`, `unaccent`, `pgmq`, `pg_cron`, `pg_net`, `pgtap` (testes), `citext`.

## 2. Diagrama relacional (núcleo)

```mermaid
erDiagram
  organizations ||--o{ departments : tem
  organizations ||--o{ memberships : tem
  profiles ||--o{ memberships : possui
  memberships }o--o{ roles : "membership_roles"
  roles }o--o{ permissions : "role_permissions"
  organizations ||--o{ customers : atende
  customers ||--o{ customer_contacts : tem
  customers ||--o{ customer_memberships : "acesso portal"
  profiles ||--o{ customer_memberships : ""
  manufacturers ||--o{ product_models : fabrica
  product_models ||--o{ model_specifications : "ficha versionada"
  product_models ||--o{ equipment : instancia
  equipment ||--o{ equipment_assignments : "titularidade/local"
  customers ||--o{ equipment_assignments : ""
  equipment ||--o{ equipment : "componentes (Split: gabinete/dispenser)"
  equipment ||--o{ sales_documents : ""
  customer_contacts ||--o{ conversations : ""
  conversations ||--o{ messages : ""
  tickets ||--o{ ticket_messages : ""
  messages ||--o{ ticket_messages : ""
  customers ||--o{ tickets : abre
  equipment ||--o{ tickets : refere
  tickets ||--o{ ticket_events : historico
  tickets ||--o{ ticket_deadlines : prazos
  tickets ||--o{ attachments : evidencias
  attachments ||--o{ evidence_reviews : analises
  tickets ||--o{ checklist_runs : executa
  checklist_versions ||--o{ checklist_runs : "versao congelada"
  checklist_runs ||--o{ checklist_results : ""
  tickets ||--o{ diagnoses : ""
  tickets ||--o{ technical_reviews : pareceres
  tickets ||--o{ warranty_claims : ""
  warranty_policies ||--o{ warranty_claims : ""
  warranty_claims ||--o{ decisions : ""
  tickets ||--o{ rma_cases : ""
  tickets ||--o{ service_orders : ""
  service_orders ||--o{ service_visits : ""
  documents ||--o{ document_versions : ""
  document_versions ||--o{ document_chunks : ""
  documents }o--o{ product_models : "document_models"
  knowledge_articles ||--o{ knowledge_versions : ""
  tickets ||--o{ field_cases : origina
```

## 3. Catálogo de tabelas (colunas essenciais)

> Lista exaustiva das entidades da especificação; Claude Code detalha colunas na migração e atualiza aqui.

**Organização e acesso:** `organizations(name, cnpj, settings jsonb)`, `departments(org, code: solar|ecocharge|bess|projetos|laudos|medicoes|suporte_tecnico|outros, name)`, `profiles(id = auth.users.id, full_name, phone_e164, kind: staff|customer|technician)`, `memberships(profile_id, organization_id, department_ids uuid[], active)`, `roles(code, name, system bool)`, `permissions(code, description)`, `role_permissions`, `membership_roles`, `approval_limits(role_id|profile_id, scope: warranty|repair|expense|replacement, max_value_brl, department_id)`.

**Técnicos:** `technicians(profile_id, qualifications text[] (ex.: NR10, NR10-SEP, NR35), qualification_expiry jsonb, regions text[], specialties text[], availability jsonb, active)`.

**Clientes:** `customers(type: pf|pj, legal_name, document_number (criptografado/mascarado), document_hash, segment)`, `customer_contacts(customer_id, name, phone_e164 unique por org, email, role, whatsapp_opt_in_at, whatsapp_opt_out_at, verified_level, verified_at)`, `customer_memberships(profile_id, customer_id, access_level)`, `consents(contact_id, purpose, granted_at, revoked_at, evidence)`.

**Produtos:** `manufacturers`, `product_models(family: ac|dc|split|inversor|bess|outro, sector, code, commercial_name, power_kw, phases, connector_types text[], status)`, `model_specifications(model_id, version, firmware_range, spec jsonb, source_document_version_id, source_page, approval_status: rascunho|em_revisao|aprovado|obsoleto, approved_by, approved_at)`, `document_discrepancies(document_version_id, model_id, field, found_value, expected_value, page, status: aberta|em_validacao|resolvida, resolution, resolved_by)` (**melhoria**: divergências como entidade bloqueante).

**Equipamentos:** `equipment(model_id, serial_number unique por org, parent_equipment_id (Split), component_role: gabinete|dispenser|modulo|null, lot, firmware_version, ocpp_charge_point_id, installed_at, site_address jsonb, geo, status)`, `equipment_assignments(equipment_id, customer_id, valid_from, valid_to, reason)` (histórico de titularidade), `equipment_firmware_history`, `sales_documents(equipment_id, customer_id, kind: nf|pedido|comprovante, number, issued_at, delivered_at, storage_path, protected bool)`.

**Atendimento:** `conversations(channel: whatsapp|portal|interno, contact_id, customer_id, status, control_mode: ai|human|paused, control_owner_id, control_version int, control_changed_at, last_inbound_at, window_expires_at, identity_level, assigned_department_id)`, `messages(conversation_id, direction: in|out, author_kind: customer|ai|human|system, author_id, type: text|image|audio|video|document|interactive|template|location|reaction|system, body, media_attachment_id, provider_message_id unique, status: received|queued|sent|delivered|read|failed|cancelled, error, reply_to_id, is_internal_note bool)`, `ticket_messages(ticket_id, message_id)`, `conversation_control_events(conversation_id, from_mode, to_mode, actor, reason)`.

**Protocolos:** `tickets(protocol_number unique, department_id, classification: SUP|GAR|INS|MAN|RMA|COM|INF, category, priority: critica|alta|normal|baixa, priority_locked bool, status, customer_id, contact_id, equipment_id, first_manifestation_at, first_manifestation_message_id, summary, risk_flags text[], assigned_to, related_ticket_id, reopened_count, resolved_at, closed_at)`, `ticket_status_transitions(from_status, to_status, permission_code, requires_reason bool, allowed_actor_kinds text[])`, `ticket_events(ticket_id, type, actor_kind, actor_id, from_value, to_value, reason, payload jsonb, occurred_at)` (append-only), `ticket_assignments(ticket_id, assignee_id, assigned_by, reason, active)`, `ticket_relations(ticket_id, related_id, kind: continuacao|nova_falha|duplicado|rma)`.

**Evidências:** `attachments(organization_id, ticket_id, message_id, equipment_id, bucket, storage_path, mime_type, size_bytes, sha256, source: whatsapp|portal|tecnico|sistema, visibility: cliente|interno|restrito, scan_status: quarentena|limpo|infectado|erro, contains_sensitive bool, evidence_type, checklist_item_code)`, `evidence_reviews(attachment_id, reviewer_kind: ai|human, legibility: legivel|parcial|ilegivel, detected_type, extracted_fields jsonb, uncertainty text, matches_registry jsonb, confidence: baixa|media|alta, confirmed_by, confirmed_at)`.

**Checklists:** `checklist_templates(code, name, family, symptom_tags text[])`, `checklist_versions(template_id, version, status: rascunho|aprovado|obsoleto, definition jsonb (snapshot imutável), approved_by, approved_at)`, `checklist_items` / `checklist_rules` (forma normalizada para edição; o `definition` congelado é a fonte de execução), `checklist_runs(ticket_id, equipment_id, checklist_version_id, status, current_item_code, started_by)`, `checklist_results(run_id, item_code, result: aprovado|reprovado|pendente|nao_realizado|nao_aplicavel|evidencia_insuficiente|inseguro, measured_value numeric, unit, instrument, executor_kind, executor_id, observation, attachment_ids uuid[], recorded_at)`.

**Diagnóstico/decisão:** `diagnoses(ticket_id, revision, category: configuracao|rede_ocpp|instalacao|veiculo|limitacao|software|suspeita_defeito|defeito_confirmado|desgaste|dano_externo|risco|inconclusivo, hypotheses jsonb [{hipotese, favor[], contra[], confianca}], author_kind, preliminary bool)`, `technical_reviews(ticket_id, revision, supersedes_id, author_id, justification, evidence_ids, references jsonb, next_action, signed_at)` (imutável), `decisions(ticket_id, warranty_claim_id, kind: orientar|complemento|visita|retorno|aprovar_garantia|reparar|substituir_componente|substituir_equipamento|fabricante|nao_cobertura, value_brl, author_id, approval_limit_id, justification, decided_at)` (imutável).

**Garantia/assistência:** `warranty_policies(model_id|family, version, kind: legal|contratual, duration_months, conditions jsonb, valid_from, valid_to, legal_review_status)`, `warranty_claims(ticket_id, equipment_id, policy_id, coverage_status: em_analise|pendente_info|coberta|parcialmente_coberta|nao_coberta|cancelada, pending_items jsonb, purchase_date, install_date)`, `rma_cases(rma_number unique, ticket_id, equipment_id, authorized_by, logistics jsonb, tracking_code, received_photos uuid[], status, costs jsonb)`, `service_orders(number unique, ticket_id, type, authorized_by, status)`, `service_visits(service_order_id, technician_id, scheduled_for, window, checkin_at, checkout_at, report)`, `parts`, `part_compatibilities(part_id, model_id, firmware_range)`, `part_replacements(equipment_id, part_id, ticket_id, lot, cost_brl, replaced_at, technician_id)`.

**Campo:** `commissionings(equipment_id, technician_id, checklist_run_id, performed_at, acceptance: pendente|aceito|recusado, accepted_by_name, accepted_at, acceptance_evidence jsonb, report_id)`, `maintenance_plans(model_id, version, tasks jsonb, periodicity_days, source_document_version_id, approval_status)`, `maintenance_records(equipment_id, plan_id, checklist_run_id, performed_at, parts uuid[])`, `maintenance_schedule(equipment_id, plan_id, due_at, status)`.

**Conhecimento:** `documents(title, sector, manufacturer_id, family, power_range, doc_type: manual_usuario|manual_instalacao|datasheet|om|comissionamento|nota_tecnica|garantia|codigos_falha|procedimento|planilha|relatorio, language, audience: publico|cliente|tecnico|interno|restrito, confidentiality, approval_status)`, `document_versions(document_id, version, sha256 unique por org, storage_path, page_count, processing_status: enviado|extraindo|indexando|indexado|erro, approval_status: nao_revisado|aprovado|reprovado|obsoleto, approved_by)`, `document_models(document_id, model_id)`, `document_chunks(document_version_id, chunk_index, page_from, page_to, section_path text[], content, content_tsv tsvector generated (portuguese + unaccent), embedding vector(N), embedding_model, token_count, audience, metadata jsonb)`, `knowledge_articles(slug, title, sector, model_ids uuid[], status: rascunho|em_revisao|publicado|despublicado, audience)`, `knowledge_versions(article_id, version, body_md, structured jsonb (sintomas, contexto, testes, resultados, causa, solucao, limitacoes, fontes), author_id, approved_by, published_at)`, `field_cases(ticket_id, model_id, firmware, summary, deidentified bool)`.

**IA:** `ai_model_configs(purpose: chat|classify|vision|embedding|transcription, provider, model, params jsonb, active)`, `ai_prompt_versions(key, version, content, status: rascunho|em_teste|ativo|arquivado, eval_run_id, activated_by)`, `ai_runs(job_id, conversation_id, ticket_id, prompt_version_id, model, input_tokens, output_tokens, cost_brl, latency_ms, outcome, error)`, `ai_tool_calls(run_id, tool, args jsonb, result jsonb, allowed bool, error)`, `ai_feedback(run_id, message_id, rating, correction, author_id)`, `ai_eval_cases`, `ai_eval_runs`.

**Integração/infra:** `integrations(kind: whatsapp|ai_text|ai_vision|embeddings|stt|ocpp, status: nao_configurada|configurada|ativa|erro|desativada, last_check_at, last_error, config jsonb sem segredos)`, `webhook_events(provider, external_id, unique(provider, external_id), signature_valid, payload, received_at, processed_at, error)`, `outbox(organization_id, conversation_id, message_id, channel, author_kind, control_version_at_enqueue, payload, idempotency_key unique, status: pendente|enviando|enviada|falhou|cancelada, attempts, next_attempt_at, last_error)`, `jobs(queue, idempotency_key unique, msg_id, status, attempts, max_attempts, payload, related_ids jsonb, last_error, dead_at)`.

**SLA/automação:** `sla_policies(priority, department_id, milestones jsonb, version, approved)`, `business_calendars(timezone, work_hours jsonb, cutoff_time, holidays date[], on_call jsonb)`, `ticket_deadlines(ticket_id, kind: interno|legal, milestone, starts_at, due_at, paused bool (sempre false se legal: CHECK), met_at, breached_at, escalated_to)`, `notifications(recipient_id, channel, type, payload, read_at)`, `automation_rules(trigger, conditions jsonb, actions jsonb, active, rate_limit)`, `automation_runs(rule_id, ticket_id, idempotency_key unique, status, result)`.

**Relatórios/auditoria:** `reports(ticket_id, kind: triagem|diagnostico|comissionamento|rma|gerencial, version, storage_path, generated_by, preliminary bool)`, `customer_feedback(ticket_id, score, comment)`, `audit_events(actor_id, actor_kind, action, entity, entity_id, before jsonb, after jsonb, ip, user_agent, at)` — em `private`, escrita por trigger, leitura só via RPC com `audit.read`.

## 4. Peças críticas (SQL de referência)

### 4.1 Número de protocolo atômico

```sql
create table private.protocol_counters (
  prefix text not null, day date not null, last_value int not null,
  primary key (prefix, day));

create function private.fn_next_protocol(p_prefix text default 'ELB')
returns text language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'America/Sao_Paulo')::date; v int;
begin
  insert into private.protocol_counters(prefix, day, last_value) values (p_prefix, v_day, 1)
  on conflict (prefix, day) do update set last_value = private.protocol_counters.last_value + 1
  returning last_value into v;
  return p_prefix || '-' || to_char(v_day,'YYYYMMDD') || '-' || lpad(v::text, 6, '0');
end $$;
```

Formato `ELB-20261129-000001`; RMA usa prefixo `RMA`, OS `OS`. `tickets.protocol_number` tem `UNIQUE` e é preenchido apenas por `public.ticket_open(...)` (RPC transacional que também cria `ticket_events`, prazos e vínculo da primeira manifestação). Teste de concorrência: 50 aberturas paralelas → 50 números distintos (ver `TESTES_E_HOMOLOGACAO.md`).

### 4.2 Mudança de status controlada

```sql
revoke update (status, priority, protocol_number) on public.tickets from authenticated;
-- public.ticket_change_status(p_ticket uuid, p_to text, p_reason text)
--  1. lock: select ... for update
--  2. valida transição em ticket_status_transitions + permissão + actor_kind
--  3. update; insert ticket_events; recalcula prazos internos (legais intocados)
```

Prioridade: `ticket_set_priority` recusa rebaixar de `critica` se `priority_locked` (definido pelo pré-filtro de risco) sem permissão `ticket.priority.unlock` e motivo.

### 4.3 Controle da conversa

```sql
-- public.conversation_take_over(p_conversation uuid)       -> control_mode='human', control_version+1
-- public.conversation_return_to_ai(p_conversation uuid, p_reason text) -> exige permissão conversation.return_ai
-- ai_api.queue_reply(p_job_ctx jsonb, p_body text) grava outbox com control_version_at_enqueue
-- jobs_api.outbox_claim(batch int): seleciona pendentes FOR UPDATE SKIP LOCKED e, para author_kind='ai',
--   cancela se conversation.control_mode <> 'ai' or control_version <> control_version_at_enqueue
```

### 4.4 Busca híbrida (RAG) com autorização

```sql
-- public.search_chunks(p_query_embedding vector, p_query_text text, p_filters jsonb, p_k int default 12)
-- SECURITY INVOKER: RLS de document_chunks filtra por audience e organização do chamador.
-- Filtros prévios: model_id/family/firmware, sector, approval_status='aprovado' (ou 'indexado' só p/ staff com flag).
-- Ranking: Reciprocal Rank Fusion entre
--   (a) embedding <=> p_query_embedding (índice HNSW, vector_cosine_ops)
--   (b) ts_rank_cd(content_tsv, websearch_to_tsquery('portuguese', unaccent(p_query_text)))
--   (c) similarity(content, p_query_text) via pg_trgm para códigos exatos (ex.: "E-07", "ACU6X", "BootNotification")
-- Para ai_worker existe ai_api.search_knowledge(ctx, query) que aplica o audience do solicitante do job.
```

Dimensão do vetor fixa por coluna. Decisão: `vector(1024)` (compatível com modelos multilíngues da família Voyage; se o provedor mudar, criar coluna/índice novo e reindexar — `embedding_model` registra o modelo usado).

## 5. RLS — helpers e padrão

```sql
private.current_profile_id()                      -- auth.uid()
private.has_permission(p_org uuid, p_code text)   -- via memberships/roles; STABLE; SECURITY DEFINER
private.is_customer_of(p_customer uuid)           -- customer_memberships
private.can_see_ticket(p_ticket uuid)             -- staff da org com ticket.read (+ departamento/atribuição para técnico) OU cliente vinculado
```

Padrão por tabela: `enable row level security` + `force row level security`; políticas separadas `select/insert/update` por público (staff, técnico atribuído, cliente). Clientes nunca leem: `audit_events`, `ai_*`, `technical_reviews` não publicados, mensagens `is_internal_note`, attachments `visibility<>'cliente'`, documentos `audience` acima de `cliente`. Envolver `auth.uid()` em `(select auth.uid())` nas políticas (desempenho).

## 6. Storage

| Bucket                                                                                                                                                                                                                                                                                                          | Público | Caminho                                   | Quem lê                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------- | ------------------------------------------------------------------------- |
| `evidence`                                                                                                                                                                                                                                                                                                      | não     | `{org}/{ticket}/{attachment_id}.{ext}`    | política consulta `attachments` + `private.can_see_ticket` e `visibility` |
| `documents`                                                                                                                                                                                                                                                                                                     | não     | `{org}/{document}/{version}/original.pdf` | por `audience` do documento                                               |
| `reports`                                                                                                                                                                                                                                                                                                       | não     | `{org}/{ticket}/{report_id}-v{n}.pdf`     | staff; cliente só relatórios marcados como publicáveis                    |
| `quarantine`                                                                                                                                                                                                                                                                                                    | não     | `{org}/{uuid}`                            | somente `job_worker`                                                      |
| `branding`                                                                                                                                                                                                                                                                                                      | sim     | logos                                     | todos                                                                     |
| Uploads do portal vão para `quarantine` via signed upload URL; o worker escaneia (ClamAV), valida MIME real (magic bytes), remove EXIF/GPS de fotos de cliente (guarda original restrito se necessário), move para `evidence`. Download sempre por signed URL de curta duração (≤ 5 min) emitida após checagem. |

## 7. Índices obrigatórios

`tickets(protocol_number)`, `tickets(organization_id, status, priority)`, `tickets(customer_id)`, `tickets(equipment_id)`, `ticket_deadlines(due_at) where met_at is null`, `equipment(organization_id, serial_number)` + trigram, `customer_contacts(organization_id, phone_e164)`, `messages(conversation_id, created_at)`, `messages(provider_message_id)`, `webhook_events(provider, external_id)`, `outbox(status, next_attempt_at)`, `document_chunks` HNSW + GIN(tsv) + GIN(trgm), `documents` GIN(metadata), `audit_events(entity, entity_id, at)`.

## 7.1 Estado implementado (Fase 1)

Migrações 0001–0010 aplicadas e testadas (ver `docs/fases/FASE_1.md`). Diferenças em relação ao plano abaixo: catálogo de permissões e papéis ficou em 0010 (dados de sistema), `document_discrepancies` foi para a Fase 2 junto com documentos, e foram acrescentados `ticket_statuses`, `membership_departments`, `memberships.invited_by` e o schema `tests` (só em bancos de teste).

## 7.2 Estado implementado (Fase 2)

Migrações 0011 (documentos, RAG, fila de ingestão) e 0012 (conhecimento e busca). Acréscimos ao plano: `document_pages` (texto por página preservado), `documents.audience` copiado na busca, `jobs` como espelho da fila, schema `jobs_api` como única interface do worker.

## 8. Plano de migrações (ordem)

| #                                                                                       | Arquivo                       | Conteúdo                                                                                                                    |
| --------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0001                                                                                    | `extensions_schemas`          | extensões, schemas `private`, `ai_api`, `jobs_api`, roles `ai_worker`/`job_worker` (senha via secret, não na migração)      |
| 0002                                                                                    | `org_identity_rbac`           | organizations, departments, profiles (trigger em auth.users), memberships, roles, permissions, approval_limits, helpers RLS |
| 0003                                                                                    | `audit`                       | audit_events + trigger genérico                                                                                             |
| 0004                                                                                    | `customers`                   | customers, contacts, memberships, consents                                                                                  |
| 0005                                                                                    | `catalog`                     | manufacturers, product_models, model_specifications, document_discrepancies                                                 |
| 0006                                                                                    | `equipment`                   | equipment, assignments, firmware history, sales_documents                                                                   |
| 0007                                                                                    | `tickets`                     | counters, tickets, transitions (seed das transições), events, assignments, relations, RPCs                                  |
| 0008                                                                                    | `sla_calendar`                | business_calendars, sla_policies, ticket_deadlines, função de horas úteis                                                   |
| 0009                                                                                    | `storage_attachments`         | buckets, attachments, evidence_reviews, políticas                                                                           |
| 0010                                                                                    | `documents_rag`               | documents, versions, chunks, search_chunks                                                                                  |
| 0011                                                                                    | `knowledge`                   | articles, versions, field_cases                                                                                             |
| 0012                                                                                    | `conversations`               | conversations, messages, ticket_messages, control RPCs                                                                      |
| 0013                                                                                    | `infra_queues`                | webhook_events, outbox, jobs, integrations, filas pgmq, cron                                                                |
| 0014                                                                                    | `ai`                          | model configs, prompt versions, runs, tool calls, feedback, evals, funções `ai_api`                                         |
| 0015                                                                                    | `checklists`                  | templates, versions, items, rules, runs, results, motor                                                                     |
| 0016                                                                                    | `diagnosis_decisions`         | diagnoses, technical_reviews, decisions                                                                                     |
| 0017                                                                                    | `warranty_rma`                | policies, claims, rma, service orders, visits                                                                               |
| 0018                                                                                    | `parts`                       | parts, compatibilities, replacements                                                                                        |
| 0019                                                                                    | `field`                       | commissionings, maintenance                                                                                                 |
| 0020                                                                                    | `reports_feedback_automation` | reports, customer_feedback, notifications, automation_*                                                                     |
| Cada migração vem com testes pgTAP correspondentes em `supabase/tests/NNNN_*.test.sql`. |

**Numeração real a partir do pacote 4.1** (a tabela acima é o plano original; prevalece `supabase/migrations/`):

| Arquivo                          | Conteúdo                                                                                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0019 `security_mfa`              | MFA (aal2) em `has_permission`/`require_permission`, eventos de segurança, bloqueio por tentativas, recuperação com segunda pessoa                                                                       |
| 0020 `file_scanning`             | quarentena, política de arquivos, `file_scans`, antivírus pelo worker                                                                                                                                    |
| 0021 `ai_quality`                | sugestões ao atendente, avaliação de respostas da IA, melhorias, indicadores                                                                                                                             |
| 0022 `warranty`                  | `warranty_policies`, `warranty_claims`, `technical_reviews` (imutável), `decisions` (imutável, alçada), `decision_messages`, prazo legal de saneamento, fila `decision_draft`                            |
| 0023 `assistance`                | `technicians` (qualificações com validade), `service_orders` (OS-…), `service_visits` (qualificação vigente, sem conflito de agenda, check-in/out), `rma_cases` (RMA-…) + `rma_events`/`rma_transitions` |
| 0025 `parts`                     | `parts`, `part_compatibilities` (modelo + faixa de firmware), `part_replacements` (imutável)                                                                                                             |
| 0026 `maintenance`               | `maintenance_plans` (aprovação exige periodicidade + documento aprovado), `maintenance_schedule`, `maintenance_records` (imutável), `jobs_api.maintenance_tick`                                          |
| 0027 `commissioning`             | `commissionings`, `commissioning_items` (evidência obrigatória por item), relatório `comissionamento` com `sha256`, aceite rastreável                                                                    |
| 0028 `feedback_indicators_cases` | `customer_feedback` (CSAT), `private.business_minutes_between`, `indicators`, `case_to_article` (+ `field_cases.article_id`)                                                                             |
| 0024 `sla_automation`            | `departments.escalation_chain`, alertas 50/80/100 % e escalonamento em `ticket_deadlines`, `automation_rules`/`automation_runs`, `jobs_api.sla_tick`, `decisions_today`, `sla_overview`                  |
