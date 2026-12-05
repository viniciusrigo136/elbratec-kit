# Fase 7 — Homologação e produção: preparação técnica (05/12/2026)

Tudo o que dá para preparar e provar **sem tocar em ambiente real** está pronto: endurecimento, ferramentas de operação,
contêiner do worker, implantação manual protegida, teste de carga, ensaio de backup/rollback, smoke test, runbooks e o
checklist de go/no-go. **Nada foi implantado**: homologação real, contratos e decisões de negócio dependem da Elbratec, e
produção só com aprovação expressa e o go/no-go assinado.

## Entregue

| Item                                     | Onde                                                                                                                                                                                                             | Verificação                                                                                                                                                                                                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Revisão automática de segurança do banco | `scripts/ops/revisao-seguranca.sql`                                                                                                                                                                              | encontrou 18 tabelas com RLS habilitada mas não forçada e funções de `private` executáveis por PUBLIC (não exploráveis: anon não acessa o schema). Corrigido na migração 0029; agora todas as listas vazias (exceto o bucket público `branding`, intencional) |
| Migração 0029 `operations_hardening`     | RLS forçada em todas as tabelas; `private` sem PUBLIC preservando as concessões existentes; `my_permissions` sem anon; `ops_queue_health`, `ops_dlq_requeue` (MFA + evento de segurança), `ops_worker_heartbeat` | pgTAP `230_operations` (9)                                                                                                                                                                                                                                    |
| Painel "Filas do worker"                 | Integrações                                                                                                                                                                                                      | último sinal do worker, fila mais antiga, DLQ, reprocessar                                                                                                                                                                                                    |
| Dependências                             | `zod` 3 → 4.6.7 (vulnerabilidade alta GHSA-mrhx-c7xc-m3w5)                                                                                                                                                       | `pnpm audit --prod`: nenhuma vulnerabilidade conhecida                                                                                                                                                                                                        |
| Contêiner do worker                      | `deploy/worker.Dockerfile`                                                                                                                                                                                       | build local; roda como usuário sem privilégio, sistema somente leitura, gera PDF real com o Chromium do Debian e conecta ao ClamAV                                                                                                                            |
| Homologação (worker + ClamAV oficial)    | `deploy/docker-compose.hml.yml`, `deploy/hml.env.example`                                                                                                                                                        | `docker compose config` válido                                                                                                                                                                                                                                |
| Implantação manual protegida             | `.github/workflows/implantar.yml`                                                                                                                                                                                | só disparo manual, só `main`, ambiente do GitHub com segredos próprios, produção com revisores + confirmação digitada; mostra `db push --dry-run` antes de aplicar; nunca aplica o seed                                                                       |
| Teste de carga                           | `apps/worker/scripts/carga-webhook.mjs`                                                                                                                                                                          | ver evidências                                                                                                                                                                                                                                                |
| Ensaio de backup e rollback              | `scripts/ops/ensaio-backup.sh`                                                                                                                                                                                   | ver evidências                                                                                                                                                                                                                                                |
| Smoke test pós-implantação               | `apps/worker/scripts/smoke.mjs`                                                                                                                                                                                  | aprovado contra o ambiente local (só leitura)                                                                                                                                                                                                                 |
| Documentação                             | `docs/IMPLANTACAO.md`, `docs/runbooks/` (incidente, reprocessar DLQ, rotacionar segredo, restaurar backup, rollback de migração), `docs/GO_NO_GO.md`                                                             | —                                                                                                                                                                                                                                                             |

## Evidências (saída real em 05/12/2026)

```
supabase test db                                   Files=24, Tests=346 — Result: PASS
protocolo concorrente (50)                         {"total":50,"ok":50,"unicos":50,"erros":0}
pnpm test                                          shared 12, messaging 8, ai 29, worker 28 (+17 integração), web 12
INTEGRATION=1 pnpm --filter @elbratec/worker test  45 passed
E2E_SUPABASE=1 pnpm e2e -- --trace off             37 passed, 17 skipped (casos só de computador/celular)
pnpm build                                         Bundle verificado: nenhum segredo de servidor encontrado.
pnpm audit --prod                                  No known vulnerabilities found

Carga (local, modo rpc: gravação do webhook + fila + worker; sem Edge Function — ver limitações)
  200 conversas, 20 msg/s, 30 s  {"enviadas":600,"erros":0,"p50_ms":4,"p95_ms":6,"p99_ms":7,"fila_restante":0,"fila_maior_espera_s":0,"mensagens_gravadas":600}
  200 conversas, 60 msg/s, 20 s  {"enviadas":1200,"erros":0,"p50_ms":3,"p95_ms":4,"p99_ms":7,"fila_restante":0,"fila_maior_espera_s":1,"mensagens_gravadas":1200}

Ensaio de backup/rollback (scripts/ops/ensaio-backup.sh)
  OK contagens idênticas às do backup
  OK migração ruim desfeita pela restauração (sem coluna nova, dados originais)
  OK RLS forçada em todas as tabelas e 119 políticas restauradas
  OK números de protocolo únicos
  (19 avisos do pg_restore, todos da extensão pg_cron, que o Supabase só cria no banco "postgres" e o projeto não usa)

Contêiner (somente leitura, /tmp em memória):  relatório de triagem "gerado" pelo Chromium da imagem; antivírus "ativa"
Smoke test local:  Auth, login + TOTP, 58 permissões, worker com sinal, 8 filas sem acúmulo, integrações com estado real
```

## Limitações deste ambiente (e onde cada item será comprovado)

- **Edge Function local**: o runtime local não baixou dependências pelo proxy deste ambiente (certificado). O teste de carga local usou o mesmo passo de banco que a função chama; o caminho completo (assinatura + função) roda em homologação com o modo padrão do script.
- **Assinaturas oficiais do ClamAV**: `database.clamav.net` não é acessível daqui; em homologação o `freshclam` do contêiner oficial baixa as assinaturas (item A10 do go/no-go).
- **Backup do projeto Supabase / PITR**: o ensaio local comprova o procedimento; repetir com o backup do projeto de homologação (A8).

## Corrigido nesta fase

- Endurecimento do banco (acima). Na primeira versão da migração, conceder todas as funções de `private` a `authenticated` desfazia revogações deliberadas (ex.: gerar número de protocolo direto); o pgTAP pegou e a versão final preserva exatamente as concessões anteriores.
- Runbook de incidente: "pausar a IA" descreve o mecanismo que existe (worker sem chave de IA → conversas para atendentes), não uma tela inexistente.

## Pendente (Elbratec) — detalhado em `docs/GO_NO_GO.md`

Homologação com pessoas e número de TESTE; revisão técnica e jurídica; D-01/D-19/D-27 plano Supabase, backups e PITR; D-26 hospedagem do web e do worker; D-20 servidor do ClamAV; D-21 alçadas; D-22 políticas de garantia; D-23 escalonamento e lembrete; D-24 modelos da Meta; D-25 itens de comissionamento; orçamento de IA; RTO/RPO e encarregado de dados.
