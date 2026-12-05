# Fase 5 — Garantias e assistência (concluída em 30/11/2026)

Garantia com políticas versionadas, solicitação com pendências informativas, parecer técnico assinado, decisões com alçada e MFA, comunicação ao cliente redigida pela IA e enviada por uma pessoa, ordens de serviço, visitas com técnico qualificado, RMA com etapas, SLA com alertas e escalonamento, fila "Decisões de hoje" e automações com histórico, pausa e limites.

## Banco

| Migração              | Conteúdo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0022 `warranty`       | `warranty_policies` (legal/contratual, versão, aprovação; contratual só com duração), `warranty_claims` (cobertura separada do status, pendências calculadas, avaliação contratual de apoio), `technical_reviews` (imutável, revisões encadeadas, instalação/dano externo exigem evidência), `decisions` (imutável, permissão por tipo, alçada por escopo, MFA registrado), `decision_messages` (rascunho → enviada/descartada), prazo legal de saneamento (30 dias corridos, sem pausa), fila `decision_draft` só para redação |
| 0023 `assistance`     | `technicians` (qualificações com validade), `service_orders` (`OS-…`, só com decisão), `service_visits` (NR10 vigente para elétricos, sem conflito de agenda, check-in/out com relatório), `rma_cases` (`RMA-…`, etapas por tabela de transições, recebimento com fotos verificadas, frete com alçada de despesas)                                                                                                                                                                                                              |
| 0024 `sla_automation` | cadeia de escalonamento por setor; alertas 50/80/100 %, violação e escalonamento; prazos legais alertados em 10/5/2 dias; `automation_rules`/`automation_runs` (imutável, idempotente, limite e intervalo); `decisions_today`; `sla_overview`                                                                                                                                                                                                                                                                                   |

## Worker

- `sla`: `jobs_api.sla_tick()` a cada minuto (idempotente; testado com tempo simulado).
- `decision_draft`: redige a comunicação da decisão (Claude, saída estruturada, sem ferramentas) com checagem determinística (não contradizer a decisão, protocolo correto, sem valor inventado). Sem IA: fica o rascunho padrão, com o motivo.

## Telas

- **Protocolo**: painéis Garantia (abrir, dados, pendências, situação contratual, cancelar), Parecer técnico (assinar, revisões), Decisões (registrar com valor e justificativa; comunicação: revisar, enviar, descartar), Assistência (abrir OS/RMA a partir de decisão, agendar visita, avançar etapas do RMA); prazo legal com "Marcar cumprido".
- **/assistencia**: indicadores de prazo, Decisões de hoje, OS em andamento. **/garantias**, **/visitas** (o técnico registra chegada, saída e relatório), **/rma**, **/tecnicos**, **/automacoes**.

Capturas em `docs/fases/capturas/fase5/`: `garantia.png`, `decisoes.png`, `assistencia.png`, `tecnicos.png`, `automacoes.png`.

## Critérios de aceite

| Critério                        | Evidência                                                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| CA-10 garantia completa         | `170_warranty`: parecer → decisão humana com alçada → cobertura → rascunho da mensagem na fila, nada enviado; e2e `fase5.spec.ts`               |
| CA-11 garantia incompleta       | `170_warranty`: pendências específicas (comprovante, data), nenhuma decisão automática                                                          |
| CA-19 prazo próximo             | `190_sla_automation`: alertas 50/80 %, violação + escalonamento ao primeiro da cadeia, histórico; prazo legal alertado e intocado               |
| IA não decide garantia          | `170_warranty`: `ai_worker` sem EXECUTE em decisão/parecer/abertura/política/prazo legal; nenhuma função `ai_api` decide                        |
| Prazo legal intocado por status | `170_warranty` e `190_sla_automation`: mudanças de status (inclusive "aguardando cliente") não pausam nem reiniciam; alteração de data recusada |

## Evidências (saída real em 30/11/2026, banco recriado na ordem do CI)

```
supabase test db                                   Files=20, Tests=281 — Result: PASS
  170_warranty (30)  180_assistance (20)  190_sla_automation (16)
protocolo concorrente (50)                         {"total":50,"ok":50,"unicos":50,"erros":0}
pnpm test                                          shared 12, messaging 8, ai 29, worker 27 (+16 integração), web 12
INTEGRATION=1 pnpm --filter @elbratec/worker test  43 passed (inclui rascunho de decisão com IA roteirizada e sem IA)
ingestão / atendimento de ponta a ponta            OK / OK
E2E_SUPABASE=1 pnpm e2e -- --trace off             33 passed, 15 skipped (casos só de computador/celular)
pnpm build                                         Bundle verificado: nenhum segredo de servidor encontrado.
```

Um bug encontrado pelos testes e corrigido: `sla_tick` deixava a transação marcada como "sistema" para as ações seguintes.

## Pendente e por quê

- D-21: alçadas reais (o seed usa valores de demonstração).
- D-22: política legal (CDC) em rascunho até validação jurídica; sem política contratual (duração a definir, D-05).
- D-23: cadeia de escalonamento por setor e ativação do lembrete automático ao cliente (nasce pausado).
- Peças e trocas de componente (`parts`, `part_replacements`) ficam para a Fase 6 junto com `/pecas`.
