# Arquitetura

## 1. Visão geral

```mermaid
flowchart LR
  subgraph Canais
    WA[WhatsApp Cloud API]
    WEB[Portal web interno]
    PC[Portal do cliente /portal]
  end
  subgraph Supabase
    EF[Edge Functions<br/>webhooks, signed URLs, endpoints leves]
    PG[(PostgreSQL<br/>RLS · pgvector · pgmq · pg_cron)]
    AUTH[Auth]
    ST[Storage privado]
    RT[Realtime]
  end
  subgraph Worker[Worker Node em container]
    Q1[ai.inbound<br/>orquestrador]
    Q2[media.process<br/>AV, transcrição, quadros]
    Q3[docs.ingest<br/>extração, chunks, embeddings]
    Q4[outbox.dispatch]
    Q5[reports.render<br/>PDF]
    Q6[automations / sla.tick]
  end
  IA[Provedores de IA<br/>texto · visão · embeddings · transcrição]
  WA -->|POST assinado| EF --> PG
  WEB & PC --> AUTH
  WEB & PC -->|PostgREST + RLS / RPC| PG
  PG -->|pgmq| Worker
  Worker --> IA
  Worker --> ST
  Worker -->|Graph API| WA
  PG --> RT --> WEB
```

### Por que essa divisão

- **Edge Functions** têm limite de tempo de execução; servem apenas para receber webhooks (verificar assinatura → gravar `webhook_events` → enfileirar → responder 200 rápido), emitir signed URLs e endpoints curtos.
- **Worker em container** (Node 22) executa tudo que é longo/pesado: chamadas de IA com ferramentas, PDFs, OCR, ffmpeg, ClamAV, geração de PDF (Playwright/Chromium). Escala horizontal por número de consumidores.
- **pgmq (Supabase Queues)** como fila persistente: visibilidade com timeout, re-tentativas, `read_ct` para limite de tentativas, fila `*_dlq` para falhas definitivas, reprocessamento manual pela UI (`/configuracoes/jobs`). A tabela `jobs` guarda o espelho de negócio (idempotency_key, status, erro, vínculos) para exibição e auditoria.
- **pg_cron** dispara ticks: SLA/escalonamento (1 min), lembretes, manutenção prevista (diário), retenção LGPD (diário), varredura de jobs presos.
- **Realtime** atualiza a central de atendimento e fila de decisões.

## 2. Stack e versões (fixar em `package.json`)

| Camada          | Escolha                                                                           | Justificativa                                    |
| --------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ |
| Monorepo        | pnpm workspaces + Turborepo                                                       | Builds/teste por pacote                          |
| Web             | React 18/19 + Vite + TS strict                                                    | Requisito; ecossistema maduro                    |
| UI              | Tailwind + shadcn/ui (Radix) + lucide                                             | Acessível, temável, claro/escuro                 |
| Estado servidor | TanStack Query; roteamento TanStack Router (ou React Router)                      | Cache, invalidação por Realtime                  |
| Formulários     | react-hook-form + zod                                                             | Validação compartilhada                          |
| Tabelas         | TanStack Table                                                                    | Filtros/paginação server-side                    |
| Worker          | Node 22 + `postgres` (porsager) + `@supabase/supabase-js`                         | Conexão direta com roles dedicados               |
| PDF (leitura)   | `unpdf`/pdf.js; OCR via modelo de visão ou Tesseract quando necessário            | Preserva páginas                                 |
| PDF (geração)   | HTML + Playwright `page.pdf()`                                                    | Identidade visual fiel                           |
| Mídia           | ffmpeg (quadros/áudio), ClamAV (antivírus), `sharp` (miniaturas, remoção de EXIF) |                                                  |
| Testes          | Vitest, pgTAP (`supabase test db`), Playwright E2E                                |                                                  |
| Observabilidade | Sentry (web/worker), logs JSON estruturados, métricas em `ai_runs`/`jobs`         |                                                  |
| CI/CD           | GitHub Actions                                                                    | lint/typecheck/test/db test; deploy por ambiente |

## 3. Estrutura de pastas

```
apps/web/src/
  app/            rotas e layouts (interno e /portal)
  features/       atendimentos, protocolos, clientes, equipamentos, garantias, ...
  components/     design system (ui/), layout, data-table
  lib/            supabase client (publishable key), auth, i18n pt-BR, formatadores
apps/worker/src/
  queues/         um consumidor por fila
  ai/             orquestrador, ferramentas (tool gateway), guardrails
  media/ docs/ reports/ outbox/ automations/
  db/             pools por role (ai_worker, job_worker)
packages/brand/   identidade visual centralizada (tokens.css + dados da marca)
packages/shared/  vocabulário de domínio, protocolo, telefone, zod, regras puras testáveis
packages/ai/      provider adapters (LLM, vision, embeddings, STT) — criado na Fase 2
packages/db-types/ tipos gerados do Supabase
supabase/functions/
  whatsapp-webhook/   GET verify + POST assinado
  signed-url/         emite URL temporária após checagem de permissão
  portal-otp/         verificação de identidade do cliente
  _shared/            cors, verificação HMAC, logger sem segredos
```

## 3.1 Configurável pelo administrador, sem alterar código

Tudo o que muda com a operação fica no banco, versionado e com telas de edição protegidas por permissão:

| O quê                                                             | Onde                                                                | Tela                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------ |
| Fluxos e checklists (itens, regras, versões)                      | `checklist_templates/versions/items/rules`                          | `/checklists`                  |
| POP e parâmetros por família/firmware                             | `checklist_versions`, `pop_parameters`                              | `/checklists`                  |
| Documentos e base de conhecimento                                 | `documents`, `knowledge_*`                                          | `/documentos`, `/conhecimento` |
| Prompts da IA e modelos                                           | `ai_prompt_versions`, `ai_model_configs` (ativação exige avaliação) | `/configuracoes/ia`            |
| Regras de atendimento: termos de risco, triagem, setores, limites | configurações versionadas, `departments`                            | `/configuracoes`               |
| SLA, calendário, feriados, alçadas                                | `sla_policies`, `business_calendars`, `approval_limits`             | `/configuracoes`               |
| Automações                                                        | `automation_rules`                                                  | `/automacoes`                  |
| Papéis e permissões                                               | `roles`, `role_permissions`                                         | `/usuarios`                    |

Regras de segurança (RLS, proibições à IA, prazos legais) **não** são configuráveis pela interface: ficam em migrações revisadas.

## 4. Segurança de execução da IA (melhoria sobre a especificação)

O worker **não** usa `service_role` para executar ferramentas da IA. Ele conecta com o role Postgres `ai_worker`, que:

- não tem privilégio em tabelas, só `EXECUTE` em funções do schema `ai_api` (ex.: `ai_api.get_ticket_context`, `ai_api.register_checklist_result`, `ai_api.request_evidence`, `ai_api.search_knowledge`, `ai_api.escalate_ticket`, `ai_api.queue_reply`);
- cada função recebe o `conversation_id`/`ticket_id` do contexto do job (não do modelo) e valida escopo;
- **não existe** função `ai_api` para decidir garantia, autorizar reparo/despesa, alterar permissões, publicar conhecimento ou emitir comando OCPP.

Assim, mesmo uma injeção de prompt bem-sucedida não consegue executar ação proibida: a fronteira é o banco. `job_worker` (ingestão de documentos, mídia, PDF) tem privilégios limitados às tabelas que processa.

## 5. Ambientes

| Ambiente    | Supabase                                          | Web             | Worker                           | Dados                             |
| ----------- | ------------------------------------------------- | --------------- | -------------------------------- | --------------------------------- |
| Local       | `supabase start`                                  | Vite            | `pnpm worker:dev`                | `seed.sql` demonstração           |
| Homologação | projeto `elbratec-posvenda-hml` (sa-east-1)       | preview/hml     | container hml                    | demonstração + casos anonimizados |
| Produção    | projeto `elbratec-posvenda-prd` (sa-east-1), PITR | domínio oficial | container prd (região São Paulo) | reais                             |

Região São Paulo (sa-east-1) reduz latência e simplifica a análise LGPD (transferência internacional continua existindo para provedores de IA — ver `PERMISSOES_E_SEGURANCA.md`).

Hospedagem sugerida (decisão pendente D-08): web em Vercel/Cloudflare Pages/Netlify; worker em Fly.io (região `gru`), Railway ou Render com Docker. Qualquer opção funciona com a arquitetura.

## 6. Fluxo de uma mensagem WhatsApp

1. `whatsapp-webhook` valida `X-Hub-Signature-256` (HMAC SHA-256 com App Secret, comparação em tempo constante, corpo bruto).
2. `INSERT INTO webhook_events(provider, external_id, payload) ON CONFLICT DO NOTHING`. Se conflito → 200 e fim (deduplicação).
3. Enfileira `inbound.process` com `webhook_event_id`. Responde 200.
4. Worker: normaliza telefone (E.164), localiza/cria `customer_contacts` e `conversations`, grava `messages` (único por `provider_message_id`), baixa mídia → Storage privado → `attachments` (status `quarentena` até antivírus).
5. **Pré-filtro de risco determinístico** (antes de qualquer outra coisa). Se risco → `ticket` prioridade `critica`, notificação imediata, resposta de segurança padrão aprovada.
6. Se `control_mode='ai'` → job `ai.inbound` (com `control_version` atual). Se `human` → só notifica o atendente e gera sugestão interna.
7. Orquestrador executa ferramentas `ai_api.*`; resposta final vai ao `outbox` (nunca envio direto).
8. `outbox.dispatch`: `SELECT ... FOR UPDATE` da conversa; se mensagem é de autor IA e `control_mode<>'ai'` ou `control_version` mudou → `cancelada`. Senão envia, grava `provider_message_id`, atualiza status por webhook de status (sent/delivered/read/failed).

## 7. Decisões de arquitetura registradas

Ver `DECISOES_E_PENDENCIAS.md` (ADR-001 a ADR-015).
