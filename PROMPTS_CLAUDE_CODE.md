# Prompts para iniciar e conduzir o desenvolvimento no Claude Code

Como usar:

1. Crie um repositório Git (ex.: `elbratec-pos-venda`) com **todo o conteúdo deste kit** na raiz e faça o primeiro commit.
2. Se tiver os manuais/datasheets, coloque-os em `material-original/manuais/` (o kit atual **não** contém esses arquivos).
3. Abra o Claude Code na raiz do repositório e envie os prompts abaixo **um por fase**, na ordem. Só avance após revisar o relatório da fase.
4. Use modo plano (`/plan` ou Shift+Tab) no início de cada fase para revisar o plano antes da execução.

---

## Prompt 0 — Inspeção e preparação (CONCLUÍDO em 29/11/2026, ver docs/fases/FASE_0.md)

```
Leia integralmente CLAUDE.md, README.md, todos os arquivos em docs/, prompts/ e material-original/.
Liste os arquivos de material-original/ que existem de fato (não presuma que os manuais foram anexados).

Depois, execute a Fase 0 de docs/ROADMAP.md:
- monorepo pnpm + Turborepo com apps/web (React+TS+Vite+Tailwind+shadcn/ui), apps/worker (Node 22+TS), packages/shared, packages/ai, packages/db-types;
- supabase init (sem criar tabelas ainda), ESLint, Prettier, Vitest, Playwright, scripts do CLAUDE.md;
- layout base: sidebar com as rotas de docs/PRODUTO.md §5 (páginas vazias com estado "em construção" claro), topo com busca global (placeholder), tema claro/escuro, tokens de cor provisórios em CSS variables (verde institucional provisório, sem criar logomarca), textos em pt-BR;
- GitHub Actions: lint, typecheck, test, build.

Antes de codificar, apresente o plano em etapas. Ao final, rode lint/typecheck/test/build e mostre a saída real.
Crie docs/fases/FASE_0.md com o que foi feito, evidências e pendências. Atualize "Fase atual" no ROADMAP.
```

## Prompt 1 — Fundação (CONCLUÍDO em 29/11/2026, ver docs/fases/FASE_1.md)

Antes de começar: leia docs/fases/FASE_0.md, docs/DESIGN_SYSTEM.md e docs/FRONTEND.md. Reaproveite o layout, os componentes de `apps/web/src/components/ui`, o mapa `app/modules.ts` e o vocabulário de `@elbratec/shared` (o banco deve usar os mesmos códigos de status, prioridade e classificação, com teste de paridade).

```
Execute a Fase 1 de docs/ROADMAP.md seguindo docs/BANCO_DE_DADOS.md (migrações 0001–0009),
docs/REGRAS_DE_NEGOCIO.md e docs/PERMISSOES_E_SEGURANCA.md.

Requisitos não negociáveis:
- Uma migração por tema (supabase migration new). RLS enable+force em todas as tabelas de public.
- private.fn_next_protocol atômica (ver §4.1), ticket_open transacional, ticket_change_status validando ticket_status_transitions (seed completo da máquina de estados em REGRAS §2), revoke de update direto em status/priority/protocol_number.
- Helpers private.has_permission, private.can_see_ticket, private.is_customer_of. Funções SECURITY DEFINER com set search_path = ''.
- Roles ai_worker e job_worker criados sem senha na migração (senha configurada fora do repo); ai_worker sem privilégio de tabela.
- Auditoria por trigger em private.audit_events.
- Buckets privados evidence, documents, reports, quarantine; branding público; políticas de Storage baseadas em attachments + can_see_ticket.
- seed.sql com dados claramente fictícios (organização "Elbratec DEMO"), papéis e permissões da matriz, setores, transições, calendário padrão (D-04), usuários de teste para cada papel e 2 clientes distintos.
- Testes pgTAP: CA-01 (concorrência de protocolo — inclua também um script de 50 chamadas paralelas), CA-15 via API (cliente B não lê ticket/anexo de A), transição inválida, todas as tabelas com RLS, ai_worker sem privilégios.
- Frontend: auth (convite, login, MFA para papéis sensíveis), /dashboard com contagens reais, /protocolos (lista server-side com filtros, detalhe com linha do tempo, mudar status via RPC, upload via signed URL), /clientes, /produtos, /equipamentos (histórico por série, Split pai/filhos), /usuarios, /configuracoes (setores, calendário), /auditoria, busca global por protocolo/série/telefone.
- Tipos gerados com supabase gen types; zod nas bordas; mensagens de erro ELB_* mapeadas em pt-BR.

Trabalhe incrementalmente: migração → teste pgTAP → tela. Rode supabase db reset e supabase test db a cada etapa.
Ao final: mostre a saída real de todos os testes, verifique cada critério de aceitação da Fase 1 e escreva docs/fases/FASE_1.md.
Registre novas decisões em docs/DECISOES_E_PENDENCIAS.md e atualize docs/BANCO_DE_DADOS.md com as colunas finais.
Não aplique nada em projeto Supabase remoto.
```

## Prompt 2 — Conhecimento (CONCLUÍDO em 29/11/2026, ver docs/fases/FASE_2.md)

Antes de começar: leia docs/fases/FASE_1.md. Reaproveite helpers de permissão (`private.has_permission`), auditoria (`private.tg_audit`), padrão de anexos/Storage e o padrão "escrita só por RPC".

```
Execute a Fase 2 de docs/ROADMAP.md conforme docs/IA_E_RAG.md §5–6, docs/BANCO_DE_DADOS.md (0010–0011) e docs/CHECKLISTS_DC_SPLIT.md §2–3.

- packages/ai: interfaces LlmProvider, VisionProvider, EmbeddingProvider, TranscriptionProvider; implementações reais configuráveis por ai_model_configs e Mock* somente para testes.
- Worker docs_ingest idempotente por etapa (hash, extração por página, OCR só quando necessário, chunking com seção/página, embeddings, specs candidatas em rascunho, document_discrepancies).
- search_chunks híbrida (HNSW + tsvector português/unaccent + pg_trgm, RRF) respeitando RLS/audience; ai_api.search_knowledge.
- /documentos (upload privado, metadados completos, versões, status, aprovação, divergências), /conhecimento (artigos versionados, publicar/despublicar), /assistente-tecnico (chat com citações documento/versão/página, filtros por modelo, sinalização de divergência).
- Se existirem manuais em material-original/manuais/, cadastre-os com metadados e as divergências DV-01..DV-04; não publique nada como aprovado.
- Sem chave de provedor configurada, a UI mostra "IA não configurada" e o pipeline pausa em estado visível — nunca simule sucesso.
Testes: CA-13, CA-14, CA-16 (PDF com instrução maliciosa), duplicidade por hash, isolamento de audience.
Relatório em docs/fases/FASE_2.md.
```

## Prompt 3 — Atendimento e WhatsApp (PRÓXIMO)

Antes de começar: leia docs/fases/FASE_2.md. Reaproveite o padrão de fila (pgmq + `jobs` + schema de funções por role), `search_knowledge` (ferramenta `ai_api.search_knowledge` deve chamá-la sob o público do solicitante) e `packages/ai`.

```
Execute a Fase 3 de docs/ROADMAP.md conforme docs/ARQUITETURA.md §6, docs/INTEGRACOES.md §1, §3–5, docs/IA_E_RAG.md §1–4, docs/REGRAS_DE_NEGOCIO.md §3–5 e prompts/atendimento.v1.md.

- Edge Function whatsapp-webhook (GET verify, POST com HMAC sobre corpo bruto, webhook_events único, enfileirar, 200 rápido).
- Filas pgmq (inbound, ai_inbound, media_process, outbox) com DLQ, backoff e tela /configuracoes/jobs para reprocessamento.
- Adaptador MetaCloudProvider; janela de 24h; templates; opt-out; status de entrega; rate limit.
- Pré-filtro de risco determinístico (lista versionada) antes de qualquer LLM; prioridade travada.
- Conversas com control_mode/control_version; conversation_take_over/return_to_ai; dispatcher do outbox revalidando com FOR UPDATE.
- Orquestrador com ferramentas ai_api.* executadas pelo role ai_worker; validador pós-geração; registro em ai_runs/ai_tool_calls; orçamento de custo.
- Identidade níveis 0–2 e portal-otp.
- /atendimentos (3 painéis, abas no celular, Realtime, notas internas, sugestões da IA), /portal do cliente, /integracoes (status real), /configuracoes/ia (prompts versionados + execução de evals).
- evals/: casos para todos os critérios da §19 aplicáveis + injeções; comando pnpm eval.
Testes: CA-02, CA-03, CA-08, CA-12 (com jobs pendentes), CA-15 (portal+storage), CA-17.
Não envie mensagens a números reais; o status WhatsApp só fica "ativa" quando eu configurar as credenciais de homologação.
Relatório em docs/fases/FASE_3.md, incluindo o passo a passo que eu devo seguir no Meta Business para conectar o número de homologação.
```

## Prompt 4 — Diagnóstico

```
Execute a Fase 4 de docs/ROADMAP.md conforme docs/CHECKLISTS_AC.md, docs/CHECKLISTS_DC_SPLIT.md e docs/POP_ECO_001_REDE_OCPP.md.

- Esquema JSON da definição + validação zod; construtor /checklists com versões (rascunho/aprovado/obsoleto), aprovação por checklist.approve, diff entre versões.
- Motor determinístico (pré-condições, regras de avanço, condições de parada, executor autorizado, limites PENDENTE ⇒ julgamento humano); execução congela a versão.
- Templates seed (rascunho): ECO-AC-*, ECO-DC-*, ECO-SPLIT-*, POP-ECO-001 com parâmetros por família/firmware.
- media_process: ClamAV, MIME real, remoção de EXIF, transcrição de áudio, quadros de vídeo, análise de evidência estruturada (IA_E_RAG §7), detecção de credenciais em prints.
- Diagnóstico preliminar e relatório de triagem PDF (HTML + Playwright), marcado PRELIMINAR, versionado.
Testes: CA-04, CA-05, CA-06, CA-07, CA-09; versão nova não altera execução antiga; POP apresentado passo a passo.
Relatório em docs/fases/FASE_4.md.
```

## Prompt 5 — Garantias e assistência

```
Execute a Fase 5 de docs/ROADMAP.md conforme docs/GARANTIAS_E_SLA.md e docs/REGRAS_DE_NEGOCIO.md §7.

- warranty_policies versionadas (legal/contratual; contratual pendente bloqueia ativação), warranty_claims com pending_items informativos.
- technical_reviews imutáveis com revisões; decisions com alçada (approval_limits) e MFA recente para decisões de garantia.
- ticket_deadlines internos e legais (CHECK legal não pausa), função de horas úteis com feriados, pg_cron de SLA, fila "Decisões de hoje", escalonamento a substitutos.
- /garantias, /assistencia, /rma, /visitas, ordens de serviço, /tecnicos (qualificações com validade), automações (/automacoes) com histórico, pausa, cancelamento, idempotência e limites de lembretes.
- IA prepara rascunho de comunicação da decisão; envio por humano.
Testes: CA-10, CA-11, CA-19; teste que prova que ai_worker não consegue registrar decisão nem autorizar RMA.
Relatório em docs/fases/FASE_5.md.
```

## Prompt 6 — Equipamentos, manutenção e indicadores

```
Execute a Fase 6 de docs/ROADMAP.md conforme docs/COMISSIONAMENTO_E_MANUTENCAO.md e docs/GARANTIAS_E_SLA.md §6.

- /comissionamentos com checklists COM-AC/COM-DC/COM-SPLIT, aceite digital rastreável (hash do relatório) e PDF.
- /manutencoes: planos aprovados, agenda por pg_cron, notificações de prevista/atrasada, registros e peças.
- /pecas com compatibilidade por modelo/firmware e histórico de trocas.
- Dashboard e /relatorios com os indicadores definidos (denominadores explícitos, sem contar transferência/abandono como resolução), CSAT, recorrência por modelo/série/lote/firmware/região; exportação.
- Ciclo caso resolvido → rascunho de artigo desidentificado → revisão → publicação versionada (CA-18).
Inclua consultas SQL de conferência para cada indicador e testes que comparem com o dashboard.
Relatório em docs/fases/FASE_6.md.
```

## Prompt 7 — Homologação

```
Execute a Fase 7 conforme docs/TESTES_E_HOMOLOGACAO.md §3–4.
- Pipeline de deploy para homologação (supabase db push, functions, web, worker) com GitHub Environments; produção somente com aprovação manual.
- Teste de carga, baseline de segurança, verificação de RLS completa, ensaio de backup/restauração documentado.
- Runbooks em docs/runbooks/: incidente, reprocessar DLQ, rotação de segredos, restauração, rollback de migração, desativação emergencial da IA (control_mode global "paused").
- Checklist de go/no-go em docs/fases/GO_NO_GO.md com todas as pendências de docs/DECISOES_E_PENDENCIAS.md e seu estado.
Não publique em produção. Liste exatamente o que preciso aprovar/fornecer para o go-live.
```

---

## Prompts de apoio (usar a qualquer momento)

**Revisão de segurança de uma fase**

```
Revise as mudanças da fase atual com foco em: RLS e Storage (tente acessar dados de outro cliente/organização), funções SECURITY DEFINER sem checagem de permissão ou sem search_path, segredos no frontend ou em logs, webhooks sem verificação, ferramentas da IA com escopo excessivo, prompt injection. Corrija o que encontrar com testes que provem a correção.
```

**Ingestão de novos manuais**

```
Novos arquivos foram adicionados em material-original/manuais/. Liste-os, cadastre metadados (setor, fabricante, família, modelo, potência, versão, idioma, tipo, audience), rode a ingestão, gere specs candidatas e divergências. Não aprove nada; produza uma lista para revisão do responsável técnico com páginas de origem.
```

**Retomada após pausa**

```
Leia CLAUDE.md, docs/ROADMAP.md e o último docs/fases/FASE_N.md. Rode os testes, informe o estado real e continue a fase atual do ponto onde parou.
```
