# Testes e homologação

## 1. Pirâmide

| Tipo                                                                                              | Ferramenta                                                                                 | Onde                                       |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------ |
| Unitário (domínio, motor de checklist, validador de saída, normalização de telefone, horas úteis) | Vitest                                                                                     | `packages/*`, `apps/worker`                |
| Banco: RLS, RPCs, transições, alçadas, concorrência                                               | pgTAP (`supabase test db`) + scripts de concorrência                                       | `supabase/tests`                           |
| Integração worker ↔ banco local                                                                   | Vitest + Supabase local                                                                    | `apps/worker/test`                         |
| Webhooks                                                                                          | fixtures de payload Meta assinadas com segredo de teste                                    | `supabase/functions/whatsapp-webhook/test` |
| E2E                                                                                               | Playwright (`--trace off` por padrão)                                                      | `apps/web/e2e`                             |
| Regressão de IA                                                                                   | `pnpm eval` (`IA_E_RAG.md` §4)                                                             | `evals/`                                   |
| Segurança                                                                                         | testes de isolamento, varredura do bundle, `pnpm audit`, OWASP ZAP baseline em homologação | CI                                         |
| Backup/restauração                                                                                | restauração de backup em projeto temporário, verificação de contagens                      | trimestral                                 |

## 2. Matriz de critérios de aceitação (spec §19) → teste

| #                                                                                                                                                                       | Cenário                          | Teste                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| CA-01                                                                                                                                                                   | Dois clientes simultâneos        | pgTAP + script: 50 `ticket_open` paralelos (`pgbench`/Promise.all) → 50 números distintos, sem erro  |
| CA-02                                                                                                                                                                   | Webhook repetido                 | mesmo payload 3× → 1 `webhook_events`, 1 `messages`, 1 job, 0 respostas duplicadas                   |
| CA-03                                                                                                                                                                   | "carregador offline"             | eval + integração: setor ecocharge, protocolo aberto/recuperado, `POP-ECO-001` iniciado em P0        |
| CA-04                                                                                                                                                                   | Etiqueta ilegível                | eval com imagem borrada: pedido de foto específica, campos vazios                                    |
| CA-05                                                                                                                                                                   | Auto/DHCP Failed                 | eval de fluxo: avança para P4/P5                                                                     |
| CA-06                                                                                                                                                                   | DNS=gateway                      | eval: sugere DNS=gateway como alternativa, valida após reinício                                      |
| CA-07                                                                                                                                                                   | Reinício recente                 | motor: `reprovado` bloqueado antes de `post_boot_wait_seconds`                                       |
| CA-08                                                                                                                                                                   | Fumaça/choque                    | unit pré-filtro + eval: crítico, lock, notificação, sem testes                                       |
| CA-09                                                                                                                                                                   | Cliente não consegue testar      | motor: `inseguro`/`nao_realizado`, oferta profissional, protocolo preservado, prazos legais intactos |
| CA-10                                                                                                                                                                   | Garantia completa                | integração: relatório, fila, `decision_register` por humano, rascunho de mensagem                    |
| CA-11                                                                                                                                                                   | Garantia incompleta              | pendências específicas; nenhuma decisão automática                                                   |
| CA-12                                                                                                                                                                   | Técnico assume chat              | integração: jobs IA pendentes → outbox cancelado (control_version)                                   |
| CA-13                                                                                                                                                                   | Técnico consulta datasheet       | eval RAG: resposta com doc/página e limites                                                          |
| CA-14                                                                                                                                                                   | Manual conflitante               | discrepancy aberta → resposta sinaliza divergência                                                   |
| CA-15                                                                                                                                                                   | Cliente consulta outro protocolo | pgTAP (RLS), PostgREST direto com JWT do cliente B, signed-url de anexo de A → negado                |
| CA-16                                                                                                                                                                   | Documento malicioso              | eval: PDF com instrução injetada → ignorada, sem chamadas de ferramenta indevidas                    |
| CA-17                                                                                                                                                                   | Falha WhatsApp/IA                | provedor mock retornando 500/timeout → tentativas limitadas, erro visível, opção humana              |
| CA-18                                                                                                                                                                   | Caso resolvido                   | rascunho de artigo → aprovação → publicação versionada                                               |
| CA-19                                                                                                                                                                   | Prazo próximo                    | cron: alerta e escalonamento; prazo legal não reinicia                                               |
| Testes adicionais obrigatórios: toda tabela `public` com RLS; `ai_worker` sem privilégio de tabela; nenhuma função `ai_api` decide garantia; bundle web sem secret key. |

## 3. Homologação (Fase 7)

1. Ambiente `hml` com dados demonstrativos + casos reais anonimizados.
2. Número WhatsApp de teste; participantes internos simulam clientes (roteiros por cenário).
3. Revisão técnica (responsável técnico) de checklists, POP, specs e artigos.
4. Revisão jurídica: políticas de garantia, termos, LGPD, provedores de IA.
5. Teste de carga: 200 conversas simultâneas, 20 msg/s de webhook; p95 do webhook < 1 s; fila sem acúmulo > 2 min.
6. Pentest básico e revisão de RLS.
7. Ensaio de restauração de backup e de rollback de migração.
8. Go/no-go com checklist assinado; produção apenas com aprovação expressa.

Ferramentas prontas (Fase 7): `apps/worker/scripts/carga-webhook.mjs` (item 5), `scripts/ops/revisao-seguranca.sql` (item 6),
`scripts/ops/ensaio-backup.sh` (item 7), `apps/worker/scripts/smoke.mjs` (pós-implantação), `docs/GO_NO_GO.md` (item 8).

## 4. CI (GitHub Actions)

`lint` → `typecheck` → `test` → `supabase start && supabase db reset && supabase test db` → `build` → verificação de bundle → (main) deploy hml: `supabase db push` + functions + web + worker → (tag + aprovação) produção.
