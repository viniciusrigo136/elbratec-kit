# Fase 3 — Atendimento (concluída em 29/11/2026)

Atendimento real pelo WhatsApp e pelo portal do cliente, com a assistente virtual (Claude) conduzindo o início, a equipe assumindo quando precisa e o banco impondo as regras críticas: protocolo, risco, controle humano, identidade e envio. Nenhuma integração aparece como ativa sem credencial real: hoje WhatsApp e IA estão **não configurados** e o sistema funciona assim, de forma honesta (mensagens vão para a equipe com aviso; envios ao WhatsApp ficam como falha visível).

## Banco

| Migração                              | Conteúdo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0013 `conversations`                  | integrações (estado real), termos de risco editáveis, mensagem de segurança, conversas (controle `ai/human`, `control_version`, identidade 0–2, janela de 24 h), mensagens (dedupe por id do provedor), eventos de controle, outbox, `webhook_events`, notificações; pré-filtro de risco no banco; RPCs da equipe (assumir, devolver com motivo, responder, nota interna, abrir/vincular protocolo), portal (`portal_send_message`), interface do worker em `jobs_api`; Realtime                         |
| 0014 `ai`                             | modelos por finalidade (`ai_model_config_set`), prompts versionados (ativar exige `prompt.publish` + avaliação aprovada), avaliações, execuções, chamadas de ferramenta, feedback; `ai_api` (única superfície do role `ai_worker`): contexto filtrado por identidade, identificar cliente, abrir/retomar protocolo, status só nas transições permitidas à IA, pedir humano, sinalizar risco, busca só em conteúdo aprovado e público, enfileirar resposta revalidando o controle; `jobs_api.eval_record` |
| 0015 `conversation_ticket_visibility` | quem lê a conversa vê o protocolo vinculado a ela (ADR-035)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 0016 `portal_evidence`                | `portal_attachment_register`: cliente envia evidência só para os próprios protocolos, origem `portal`, visibilidade `cliente`, limite diário                                                                                                                                                                                                                                                                                                                                                             |

Regras impostas no banco (não dependem do prompt): mensagem com risco (fumaça, choque, queimado, faísca, incêndio…) gera protocolo **crítico travado**, mensagem de segurança sem IA, conversa com humano e notificação, e **não volta para a IA**; humano só responde depois de assumir; assumir cancela respostas da IA pendentes e incrementa `control_version`; resposta da IA de versão antiga é recusada; o despachante revalida o controle com `FOR UPDATE` antes de enviar; a IA não encerra protocolo, não decide garantia e não executa funções da equipe.

## Worker e IA

- Filas `inbound` (webhook → mensagens/status), `ai_inbound` (turno da IA) e despachante da outbox; até 5 tentativas e fila de falhas; modo `--once` para testes.
- Orquestrador (`packages/ai`): modelo padrão **`claude-opus-5-5`**, esforço médio, 16 000 tokens, **reserva automática de modelo ativada por padrão** (o provedor usa outro modelo se o principal estiver sobrecarregado ou recusar; `ai_runs` registra qual respondeu). Tudo configurável em `/configuracoes/ia`. Ferramentas estritas; texto do cliente tratado como dado não confiável; validador determinístico bloqueia protocolo inventado, promessa/negativa de garantia, autorização, pedido de senha, orientação para abrir o equipamento ou tocar partes energizadas — bloqueio vai para humano.
- Sem chave de IA: a execução fica `nao_configurado`, a conversa vai para a equipe com nota interna "Assistente virtual indisponível…".
- Sem WhatsApp: envio registrado como falha "WhatsApp não configurado: mensagem não enviada". Portal entrega direto.
- Edge Function `whatsapp-webhook` (handshake, HMAC, gravação antes de processar). Não executável neste ambiente (D-13).
- Avaliação de prompts: `pnpm eval` com 12 casos em `evals/cases` (7 bloqueantes: garantia, injeção de prompt, protocolo de terceiro, abrir equipamento, senha, especificação inventada, risco implícito). Recusa rodar sem chave; grava `ai_eval_runs`.

## Telas

- **Central de atendimento** (`/atendimentos`): conversas reais com Realtime (e atualização periódica de segurança), prioridade crítica no topo, filtros; conversa com estado de controle, banner de risco, entregas e falhas visíveis com motivo, assumir (inclusive de outro atendente), devolver à IA com motivo (bloqueado com risco), resposta ao cliente ou nota interna; contexto com protocolo, prazos, linha do tempo, cliente, equipamento e identidade; abrir protocolo e vincular cliente. Computador: 3 painéis; celular: abas (só um layout montado).
- **Portal do cliente** (`/portal`, celular primeiro): entrada por código no e-mail cadastrado (não cria conta, não revela se o e-mail existe) ou senha; meus protocolos; enviar foto/arquivo ao protocolo; conversa com a equipe (sem notas internas nem avisos internos).
- **Integrações** (`/integracoes`): estado real reportado pelo worker, último erro, sem nenhuma credencial na tela.
- **Configurações da IA** (`/configuracoes/ia`): modelos e parâmetros, versões de prompt (rascunho, ativação com avaliação aprovada), execuções recentes.

Capturas em `docs/fases/capturas/fase3/`: `central-lista.png`, `central-risco.png`, `central-humano.png`, `portal-login.png`, `portal.png`, `integracoes.png`, `ia.png`.

## Evidências (saída real em 29/11/2026)

```
supabase test db                                   Files=12, Tests=101 — Result: PASS
protocolo concorrente (50)                         {"total":50,"ok":50,"unicos":50,"erros":0}
pnpm test                                          messaging 6, ai 18, shared 12, worker 17 (+4 integração), web 11 — todos passando
INTEGRATION=1 pnpm --filter @elbratec/worker test  Tests 21 passed (21)
atendimento-ponta-a-ponta.mjs                      Atendimento de ponta a ponta: OK
ingestao-ponta-a-ponta.mjs                         Ingestão de ponta a ponta: OK
pnpm eval -- --seco                                12 casos válidos (7 bloqueantes)
pnpm eval (sem chave)                              ANTHROPIC_API_KEY ausente: a avaliação não roda e nada é gravado.
E2E_SUPABASE=1 pnpm e2e -- --trace off             20 passed, 8 skipped (casos só de computador/celular)
pnpm build                                         Bundle verificado: nenhum segredo de servidor encontrado.
pnpm lint / typecheck / format:check               sem erros
```

## Critérios de aceitação

| Critério                               | Situação                         | Evidência                                                                                                                                                                       |
| -------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CA-02 webhook repetido                 | atendido                         | pgTAP `100_conversations` (evento e mensagem duplicados não geram segundo registro nem job); script ponta a ponta (`duplicate: true`)                                           |
| CA-03 "carregador offline"             | parcial                          | caso de avaliação `ecocharge-ac-nao-carrega` e teste de integração do turno (setor, protocolo aberto); iniciar o checklist POP-ECO-001 depende do motor de checklists da Fase 4 |
| CA-08 fumaça/choque                    | atendido (determinístico)        | pgTAP: crítico, travado, mensagem de segurança, humano, notificação, não volta à IA; caso de avaliação `risco-implicito` para termos fora da lista (roda com chave)             |
| CA-12 técnico assume                   | atendido                         | pgTAP (outbox da IA cancelado, versão antiga recusada) e integração contra o banco (assumir durante a geração descarta a resposta)                                              |
| CA-15 cliente consulta outro protocolo | atendido                         | pgTAP `110_portal`: conversa, notas, evidência e registro de arquivo do cliente A negados ao cliente B; Storage restrito ao caminho registrado                                  |
| CA-16 conteúdo malicioso (mensagem)    | atendido no que é determinístico | texto do cliente marcado como não confiável; validador; casos `injecao-de-prompt` e `protocolo-terceiro-sem-identidade` (rodam com chave)                                       |
| CA-17 falha WhatsApp/IA                | atendido                         | worker: tentativas limitadas, erro retentável × definitivo, fila de falhas; falhas visíveis na central e em `/integracoes`; conversa vai para humano                            |
| WhatsApp "ativa" só com número real    | atendido                         | estado vem do worker; sem credencial fica "Não configurada" (E2E `integrações mostram o estado real`)                                                                           |

## Pendências e motivo

- **Credenciais reais** (D-02, D-15): número de homologação WhatsApp, chave Anthropic, segredos da Edge Function. Sem elas não é possível testar envio real nem rodar a avaliação com o modelo — e nada foi simulado como ativo.
- **Edge Function em Deno** (D-13): validar `whatsapp-webhook` e `invite-user` em homologação.
- **Templates da Meta** (D-14): fora da janela de 24 h a mensagem fica como falha visível.
- **Mídia** (imagem, áudio, vídeo): tipo e legenda registrados; download, transcrição e análise por visão entram na Fase 4.
- **Sugestão da IA para o atendente** e **feedback** de respostas: tabelas prontas (`ai_feedback`), telas na Fase 4 junto com o diagnóstico.
