# Integrações, contratos de API e configuração

Princípio: cada integração é um **adaptador** com interface própria, status real em `integrations` e implementação `Mock*` usada **apenas** em testes. Sem credenciais, o status é `nao_configurada` e a UI mostra isso; nada é exibido como ativo.

## 1. WhatsApp Business Cloud API (Meta)

### 1.1 Interface

```ts
interface MessagingProvider {
  sendText(to: E164, body: string, opts?: { replyTo?: string }): Promise<{ providerMessageId: string }>;
  sendTemplate(to: E164, name: string, lang: 'pt_BR', params: TemplateParams): Promise<...>;
  sendInteractive(to: E164, payload: InteractiveList | InteractiveButtons): Promise<...>;
  sendMedia(to: E164, kind: 'image'|'document'|'audio'|'video', signedUrlOrMediaId: string, caption?: string): Promise<...>;
  downloadMedia(mediaId: string): Promise<{ bytes: Uint8Array; mime: string; sha256: string }>;
  markRead(providerMessageId: string): Promise<void>;
  parseWebhook(rawBody: string, headers: Headers): ParsedEvent[]; // mensagens e status
  verifySignature(rawBody: string, signatureHeader: string | null): boolean;
}
```

### 1.2 Regras da plataforma a respeitar (conferir documentação vigente da Meta no momento da implementação)

- Janela de atendimento de 24 h a partir da última mensagem do cliente: dentro dela, mensagens livres; fora dela, somente **templates aprovados**. `conversations.window_expires_at` é atualizado a cada inbound; o dispatcher recusa mensagem livre fora da janela e sugere template.
- Templates necessários (submeter à aprovação, categoria utilidade): `protocolo_aberto`, `atualizacao_status`, `pendencia_evidencia`, `visita_agendada`, `parecer_disponivel`, `pesquisa_satisfacao`, `lembrete_manutencao`.
- Opt-out: palavras "PARAR", "SAIR", "CANCELAR" (configurável) → `whatsapp_opt_out_at`; bloquear envios proativos; respostas a mensagens do cliente seguem permitidas conforme política.
- Mídia: baixar via Media ID com token (URLs expiram); validar tipo/tamanho; nunca repassar URL do provedor ao frontend.
- Status de entrega (`sent`, `delivered`, `read`, `failed`) atualizam `messages.status`; `failed` gera alerta visível ao atendente.
- Respeitar limites de taxa/tier do número; o dispatcher aplica rate limit por número.

### 1.3 Webhook — `supabase/functions/whatsapp-webhook`

| Método                                                       | Comportamento                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=…` | Se token confere → 200 com `challenge`; senão 403                                                                                                                                                                                                                                                                          |
| `POST`                                                       | 1) ler corpo bruto; 2) validar `X-Hub-Signature-256` (`sha256=` + HMAC(app_secret, body)); inválido → 401 e `webhook_events.signature_valid=false` (sem processar); 3) para cada mensagem/status: `insert webhook_events on conflict do nothing`; 4) `pgmq.send('inbound', {webhook_event_id})`; 5) responder 200 em < 2 s |

**Implementado (Fase 3, ADR-037):** a função grava **um** `webhook_events` por corpo recebido, com id externo `body:<sha256 do corpo>` (reentrega idêntica da Meta é descartada); cada mensagem é deduplicada depois pelo `wamid` (`messages_provider_unique`). Assinatura inválida → 401 e registro com `signature_valid=false` (não entra na fila). Sem `WHATSAPP_APP_SECRET` → 503 (a Meta reenvia; nada é aceito sem verificação). Corpo > 1 MB → 413. Logs sem conteúdo de mensagem. `verify_jwt = false` só para esta função (`supabase/config.toml`). A verificação HMAC é a mesma de `packages/messaging` (testada em Node); a execução da função em Deno **não pôde ser testada neste ambiente** (ver D-13) e deve ser validada em homologação.

### 1.4 Configuração (passo a passo para o administrador)

1. Meta Business Manager verificado; criar App (tipo Business) e adicionar produto WhatsApp.
2. Registrar número dedicado de atendimento; obter `PHONE_NUMBER_ID` e `WABA_ID`.
3. Criar usuário de sistema e **token permanente** com `whatsapp_business_messaging` e `whatsapp_business_management`.
4. `supabase secrets set WHATSAPP_ACCESS_TOKEN=… WHATSAPP_APP_SECRET=… WHATSAPP_VERIFY_TOKEN=…` (homologação e produção separados; idealmente números diferentes).
5. Configurar Callback URL `https://<projeto>.supabase.co/functions/v1/whatsapp-webhook` e assinar campo `messages`.
6. Submeter templates; registrar nomes aprovados em `/integracoes`.
7. Vincular o número à organização: `integrations(kind='whatsapp').details.phone_number_id` (o worker só aceita mensagens de números vinculados).
8. Segredos do worker (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_GRAPH_API_VERSION`) no servidor do worker. O worker reporta o estado a cada 5 minutos em `/integracoes`; só fica **Ativa** com credencial real e envio funcionando. Sem credencial, o envio é registrado como falha "WhatsApp não configurado" — nunca como enviado.
9. Mídia recebida (foto, áudio, vídeo, documento): o worker baixa pela Graph API (`downloadMetaMedia`, só segue URLs de domínios da Meta), grava no bucket privado `evidence` e enfileira a análise. Sem WhatsApp configurado não há download.
10. Fora da janela de 24 h só sai mensagem com modelo aprovado (Fase 4/5); até lá a tentativa fica registrada como falha visível na central.

## 2. Supabase — configuração

1. Criar projetos `hml` e `prd` em sa-east-1; plano com backups diários e PITR em produção.
2. `supabase link --project-ref <ref>`; `supabase db push` (somente via CI com aprovação em produção).
3. Habilitar extensões pela migração 0001; criar roles `ai_worker` e `job_worker` com senha definida fora do repositório (`alter role ... password` executado manualmente/CI secret).
4. Auth: desabilitar cadastro aberto para staff (convites); habilitar MFA; URLs de redirect por ambiente; SMTP próprio para e-mails transacionais.
5. Storage: buckets criados por migração (`storage.buckets` insert), todos privados exceto `branding`.
6. Edge Functions: `supabase functions deploy whatsapp-webhook --no-verify-jwt` (webhook externo autenticado por HMAC); demais com verificação JWT.
7. pg_cron: jobs criados por migração; conferir em `cron.job`.
8. Network restrictions / SSL enforcement no banco de produção; conexão do worker via pooler (modo transação) com usuário dedicado.

## 3. RPCs públicas (PostgREST) — contratos principais

| RPC                                                    | Entrada                                                                                                                           | Saída                          | Permissão                                    |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------- |
| `ticket_open`                                          | `{customer_id?, contact_id?, equipment_id?, department_code, classification, category?, description, first_message_id?, channel}` | `{ticket_id, protocol_number}` | `ticket.write` ou cliente vinculado (portal) |
| `ticket_change_status`                                 | `{ticket_id, to_status, reason?}`                                                                                                 | `{ok, event_id}`               | transição                                    |
| `ticket_set_priority`                                  | `{ticket_id, priority, reason}`                                                                                                   |                                | `ticket.status` / `ticket.priority.unlock`   |
| `ticket_assign`                                        | `{ticket_id, assignee_id, reason?}`                                                                                               |                                | `ticket.assign`                              |
| `ticket_link`                                          | `{ticket_id, related_id, kind}`                                                                                                   |                                | `ticket.write`                               |
| `conversation_take_over` / `conversation_return_to_ai` | `{conversation_id, reason?}`                                                                                                      | `{control_version}`            | `conversation.*`                             |
| `conversation_send_human`                              | `{conversation_id, body, attachments?}`                                                                                           | `{outbox_id}`                  | `conversation.reply`                         |
| `checklist_start`                                      | `{ticket_id, template_code}`                                                                                                      | `{run_id, version}`            | `checklist.run`                              |
| `checklist_record_result`                              | `{run_id, item_code, result, measured_value?, unit?, instrument?, attachment_ids?, observation?}`                                 | `{next_items[], stop_reason?}` | perfil do item                               |
| `review_sign`                                          | `{ticket_id, justification, evidence_ids, references, next_action, supersedes_id?}`                                               | `{review_id}`                  | `review.sign`                                |
| `decision_register`                                    | `{ticket_id, warranty_claim_id?, kind, value_brl?, justification}`                                                                | `{decision_id}`                | permissão do tipo + alçada                   |
| `warranty_claim_open`                                  | `{ticket_id}`                                                                                                                     | `{claim_id, pending_items}`    | `ticket.write`                               |
| `rma_open`                                             | `{ticket_id, ...}`                                                                                                                | `{rma_number}`                 | `rma.manage` + `repair.authorize`            |
| `document_register_version`                            | `{document_id?, metadata, storage_path, sha256}`                                                                                  | `{version_id, duplicate_of?}`  | `document.upload`                            |
| `document_approve_version`                             | `{version_id, decision, note}`                                                                                                    |                                | `document.approve`                           |
| `knowledge_publish`                                    | `{article_id, version}`                                                                                                           |                                | `knowledge.publish`                          |
| `search_chunks`                                        | ver BANCO_DE_DADOS §4.4                                                                                                           | chunks com doc/página          | RLS                                          |

Erros padronizados: `raise exception using errcode = 'P0001', message = 'ELB_<CODIGO>'`, mapeados no frontend para mensagens pt-BR (`ELB_FORBIDDEN`, `ELB_INVALID_TRANSITION`, `ELB_LIMIT_EXCEEDED`, `ELB_CONVERSATION_HUMAN_CONTROL`, ...).

## 4. Edge Functions

| Função             | Auth                 | Contrato                                                                                                                           |
| ------------------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `whatsapp-webhook` | HMAC                 | §1.3                                                                                                                               |
| `signed-url`       | JWT                  | `POST {bucket, path}` → checa permissão via RLS (consulta ao registro com o JWT do usuário) → `{url, expires_in: 300}`             |
| `signed-upload`    | JWT                  | `POST {ticket_id, filename, mime, size}` → valida → URL de upload para `quarantine` + cria `attachments(scan_status='quarentena')` |
| `portal-otp`       | público + rate limit | `POST {phone                                                                                                                       | email}`→ envia OTP;`POST {code}`→ eleva`identity_level` / sessão |
| `health`           | JWT admin            | status de integrações                                                                                                              |

**Estado (Fase 3):** `portal-otp` não é necessário — o portal usa o código por e-mail do Supabase Auth (`signInWithOtp` com `shouldCreateUser: false`); a sessão do portal equivale a identidade nível 2. `signed-upload` foi substituído pelas RPCs `attachment_register`/`portal_attachment_register` + política de Storage no caminho registrado (ADR-024). `health`: o worker grava o estado em `integrations` (`jobs_api.integration_report`).

## 5. Filas (pgmq) e payloads

| Fila                                                                                                                                                                                            | Payload                                          | Consumidor                                           | Idempotência                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------- | --------------------------------- |
| `inbound`                                                                                                                                                                                       | `{webhook_event_id}`                             | normalização, mensagem, mídia, risco                 | `webhook_events.processed_at`     |
| `ai_inbound`                                                                                                                                                                                    | `{conversation_id, message_id, control_version}` | orquestrador                                         | `ai:{message_id}`                 |
| `media_process`                                                                                                                                                                                 | `{attachment_id}`                                | AV, EXIF, transcrição, quadros, análise de evidência | `media:{attachment_id}`           |
| `docs_ingest`                                                                                                                                                                                   | `{document_version_id, step}`                    | extração → chunks → embeddings → conflitos           | `doc:{version}:{step}`            |
| `outbox`                                                                                                                                                                                        | `{outbox_id}`                                    | dispatcher                                           | `outbox.idempotency_key`          |
| `reports`                                                                                                                                                                                       | `{report_id}`                                    | PDF                                                  | `report:{id}`                     |
| `automations`                                                                                                                                                                                   | `{rule_id, entity_id, trigger_event_id}`         | motor                                                | `automation_runs.idempotency_key` |
| Política: visibilidade 60–300 s conforme fila; `max_attempts` 5 com backoff exponencial; esgotado → `*_dlq` + `jobs.status='falhou'` + alerta; reprocessamento manual em `/configuracoes/jobs`. |

## 6. Provedores de IA

```ts
interface LlmProvider { chat(req: { system: string; messages: Msg[]; tools?: ToolDef[]; maxTokens: number; temperature?: number }): Promise<LlmResult> }
interface VisionProvider { analyze(images: ImageRef[], instruction: string, schema: ZodSchema): Promise<Structured> }
interface EmbeddingProvider { embed(texts: string[], kind: 'document'|'query'): Promise<number[][]>; dimension: number; model: string }
interface TranscriptionProvider { transcribe(audio: Bytes, lang: 'pt'): Promise<{ text: string; segments?: ... }> }
```

Seleção por `ai_model_configs`, editável em `/configuracoes/ia` (modelo, esforço, limite de tokens, reserva automática; RPC `ai_model_config_set`, só chaves conhecidas, auditado).

**Implementado (Fase 3, ADR-038):** atendimento com Claude via `@anthropic-ai/sdk` (`beta.messages.create`), modelo padrão **`claude-opus-5-5`** com esforço `medium` e `max_tokens` 16000; **reserva automática de modelo do lado do servidor ativada por padrão** (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`): se o modelo principal estiver sobrecarregado ou recusar, o provedor tenta outro e `ai_runs.model` registra qual respondeu. Pode ser desligada na tela. Laço de ferramentas manual (até 6 rodadas), ferramentas `strict`, sem `tool_choice` forçado; o texto do cliente vai envolto em `<mensagem_do_cliente>` como dado não confiável; contexto do protocolo/identidade em mensagem de sistema no meio da conversa; validador determinístico antes de enviar. A tabela abaixo continua como sugestão de custo para homologação (D-03).

Recomendação inicial (validar em homologação com o conjunto de avaliação — decisão D-03):

| Uso                                                                                                                              | Sugestão                                                         | Motivo                                                        |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------- |
| Orquestrador de atendimento (tool use)                                                                                           | Claude Sonnet 5.5 (`claude-sonnet-5-5`)                          | qualidade em pt-BR, uso de ferramentas, visão no mesmo modelo |
| Classificação de intenção/risco, resumo                                                                                          | Claude Haiku 5.5 (`claude-haiku-5-5`)                            | latência e custo                                              |
| Assistente técnico em casos difíceis / revisão de relatório                                                                      | Claude Opus 5.5 (`claude-opus-5-5`) sob demanda                  | raciocínio técnico                                            |
| Visão (etiquetas, displays, prints)                                                                                              | mesmo modelo multimodal do orquestrador                          | evita pipeline extra                                          |
| Embeddings                                                                                                                       | modelo multilíngue (ex.: Voyage multilingual) com 1024 dimensões | qualidade em pt-BR + códigos                                  |
| Transcrição                                                                                                                      | Whisper/gpt-4o-transcribe ou equivalente                         | pt-BR                                                         |
| Custos e preços: medir em homologação via `ai_runs` (tokens × tabela vigente do provedor); não usar estimativas fixas no código. |

## 6.1 Antivírus (ClamAV)

- `clamd` acessível ao worker por TCP (`CLAMAV_HOST`, `CLAMAV_PORT`; padrão local `127.0.0.1:3310`). Protocolo INSTREAM: o arquivo é enviado em blocos ao `clamd` local, nunca a terceiros.
- Fila `file_scan` `{attachment_id}` → `jobs_api.scan_target` → verificação → `jobs_api.scan_result` (limpo copia para `evidence`; infectado/suspeito fica em `quarantine`). Pendentes são reenfileirados quando o antivírus volta.
- `integrations` kind `antivirus`: `ativa` só quando o `clamd` responde à versão; senão `nao_configurada`/`erro` e os arquivos ficam retidos.
- Local/CI: `bash scripts/clamav-teste.sh` (assinatura de teste EICAR). Produção: `clamd` + `freshclam` ao lado do worker (D-20).

## 7. OCPP (futuro, leitura)

Adaptador `CsmsProvider` com `getStatus(chargePointId)`, `getRecentMessages(chargePointId, since)` (BootNotification, Heartbeat, StatusNotification), `getSessions`. Implementações por CSMS parceiro via API oficial, somente leitura. Comandos remotos (Reset, ChangeConfiguration) ficam fora do MVP; se habilitados no futuro, exigem permissão específica, confirmação humana dupla e auditoria. Sem integração: o POP-ECO-001 solicita print/confirmação ao cliente.

## 8. Outras integrações previstas

E-mail transacional (SMTP/Resend) para OTP e notificações; Sentry; armazenamento de backups externos; futuramente ERP/NF para validar compra.
