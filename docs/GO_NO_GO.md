# Go/no-go — entrada em produção

> Este documento é **preenchido e assinado por pessoas da Elbratec**. Itens técnicos marcados como "verificado no código"
> foram comprovados no repositório (Fase 7); os demais dependem de homologação real, decisões de negócio ou contratos.
> **Produção somente com aprovação expressa** depois de todos os itens obrigatórios marcados.

Data: ****/****/______ Versão (commit da `main`): ______________

## A. Técnico — verificado no código (repetir em homologação)

| #   | Item                                                                                    | Evidência                                                                          | Hml OK |
| --- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------ |
| A1  | CI verde na `main` (lint, tipos, testes, pgTAP, e2e, build sem segredo)                 | GitHub Actions                                                                     | [ ]    |
| A2  | Revisão automática de segurança do banco sem achados (exceto bucket público `branding`) | `scripts/ops/revisao-seguranca.sql`                                                | [ ]    |
| A3  | RLS habilitada e forçada em todas as tabelas; funções internas sem acesso anônimo       | pgTAP `230_operations`                                                             | [ ]    |
| A4  | IA sem permissão para decidir garantia, aprovar, publicar ou mudar status               | pgTAP `100`, `130`, `160`, `170`                                                   | [ ]    |
| A5  | MFA obrigatório para admin/gestor/responsável técnico, imposto no banco                 | pgTAP `140`, e2e `seguranca`                                                       | [ ]    |
| A6  | Todo arquivo passa por quarentena + antivírus antes de ser liberado                     | pgTAP `150`, worker `scan.integration`                                             | [ ]    |
| A7  | Teste de carga: 200 conversas, 20 msg/s, p95 do webhook < 1 s, fila sem acúmulo > 2 min | `carga-webhook.mjs` (local: p95 6 ms; **repetir em hml no modo webhook**)          | [ ]    |
| A8  | Ensaio de backup/restauração e de rollback por restauração                              | `scripts/ops/ensaio-backup.sh` (local OK; **repetir com o backup do projeto hml**) | [ ]    |
| A9  | Contêiner do worker sobe somente leitura, gera PDF, conecta ao ClamAV                   | `deploy/worker.Dockerfile` (local OK)                                              | [ ]    |
| A10 | ClamAV com assinaturas OFICIAIS atualizadas (freshclam) no servidor                     | Integrações → Antivírus "ativa" em hml                                             | [ ]    |
| A11 | Smoke test aprovado no ambiente                                                         | `apps/worker/scripts/smoke.mjs`                                                    | [ ]    |

## B. Homologação com pessoas (TESTES_E_HOMOLOGACAO.md §3)

| #   | Item                                                                                             | Responsável   | OK  |
| --- | ------------------------------------------------------------------------------------------------ | ------------- | --- |
| B1  | Número WhatsApp de TESTE; roteiros por cenário executados por participantes internos             | Atendimento   | [ ] |
| B2  | Checklists (POP-ECO-001, AC, DC), specs e artigos revisados e APROVADOS pelo responsável técnico | Resp. técnico | [ ] |
| B3  | Itens de comissionamento por família conferidos nos manuais (D-25)                               | Resp. técnico | [ ] |
| B4  | Plano de manutenção aprovado com manual de O&M como fonte                                        | Resp. técnico | [ ] |
| B5  | Pentest básico (OWASP ZAP baseline na URL de hml) sem achado alto/crítico aberto                 | TI / terceiro | [ ] |

## C. Decisões de negócio e contratos (bloqueiam produção)

| #   | Item                                                                                       | Ref.             | OK  |
| --- | ------------------------------------------------------------------------------------------ | ---------------- | --- |
| C1  | Plano Supabase contratado (backups, PITR, ganchos de autenticação)                         | D-01, D-19, D-27 | [ ] |
| C2  | Hospedagem do web e do worker escolhida e contratada                                       | D-26, D-20       | [ ] |
| C3  | Revisão jurídica: políticas de garantia (CDC), termos, LGPD, contrato com provedores de IA | D-05, D-22       | [ ] |
| C4  | Alçadas reais por papel/setor cadastradas                                                  | D-21             | [ ] |
| C5  | Metas de SLA, calendário e feriados aprovados                                              | D-04             | [ ] |
| C6  | Cadeia de escalonamento por setor e decisão sobre o lembrete automático ao cliente         | D-23             | [ ] |
| C7  | Modelos de mensagem do WhatsApp aprovados pela Meta (incl. lembrete de manutenção)         | D-24             | [ ] |
| C8  | Orçamento mensal de IA definido (`AI_MONTHLY_BUDGET_BRL`)                                  | —                | [ ] |
| C9  | Metas de RTO/RPO aprovadas e encarregado de dados (LGPD) nomeado                           | D-27             | [ ] |

## D. Operação pronta

| #   | Item                                                                                                    | OK  |
| --- | ------------------------------------------------------------------------------------------------------- | --- |
| D1  | Ambientes `homologacao` e `producao` no GitHub com revisores obrigatórios em produção                   | [ ] |
| D2  | Segredos cadastrados só nos cofres (GitHub Environments, Supabase, servidor) e lista de quem tem acesso | [ ] |
| D3  | Equipe leu os runbooks (`docs/runbooks/`) e sabe pausar a IA                                            | [ ] |
| D4  | Dump lógico de segurança antes da primeira implantação em produção                                      | [ ] |

## Decisão

[ ] **GO** — autorizo a implantação em produção da versão acima. [ ] **NO-GO** — motivo: ______________________

| Papel               | Nome | Assinatura | Data |
| ------------------- | ---- | ---------- | ---- |
| Diretoria           |      |            |      |
| Responsável técnico |      |            |      |
| Gestor do pós-venda |      |            |      |
| TI / segurança      |      |            |      |
