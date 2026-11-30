# Garantias, assistência técnica e SLA

## 1. Separação de conceitos

| Conceito              | Onde                              | Observação                                                                              |
| --------------------- | --------------------------------- | --------------------------------------------------------------------------------------- |
| Status operacional    | `tickets.status`                  | fluxo de trabalho                                                                       |
| Cobertura de garantia | `warranty_claims.coverage_status` | `em_analise · pendente_info · coberta · parcialmente_coberta · nao_coberta · cancelada` |
| Decisão               | `decisions` (imutável)            | autor humano, alçada, justificativa                                                     |
| Metas internas        | `ticket_deadlines.kind='interno'` | podem pausar conforme política aprovada                                                 |
| Prazos legais         | `ticket_deadlines.kind='legal'`   | `CHECK (kind <> 'legal' or paused = false)`; nunca reiniciados por status               |

## 2. Abertura de garantia

1. Protocolo e primeira manifestação registrados mesmo sem documentos (RN-03/04).
2. `warranty_claim_open` calcula `pending_items` a partir da política: comprovante de compra, identificação (etiqueta), descrição, evidências do checklist do sintoma, comissionamento (quando existir).
3. Pendências são **informativas**: o caso segue para análise com o que houver; falta de foto/comissionamento/teste não gera negativa automática (spec §14). Cliente que não consegue testar → registrar `inseguro`/`nao_realizado` e oferecer análise profissional.
4. Relatório de triagem → fila `em_analise_garantia` do responsável com alçada.
5. Decisão humana (`decision_register`) → IA prepara mensagem → humano revisa/envia.

## 3. Políticas versionadas

**Os termos de garantia Hardhitter (fabricante) não são política Elbratec**: podem ser cadastrados como documento de referência, nunca como `warranty_policies` ativa sem aprovação Elbratec. Nenhuma duração contratual é inventada.

Diagnóstico preliminar usa as categorias da spec §14 e **não atribui culpa** (instalação, uso, veículo) sem evidência registrada; a categoria `dano_externo` ou `instalacao` exige evidência vinculada e confirmação humana antes de aparecer em comunicação ao cliente.

`warranty_policies` por família/modelo, vigência de venda e tipo (`legal` | `contratual`). Duração contratual **pendente** (D-05) — campo obrigatório para ativar política; sem política contratual aprovada, sistema exibe "garantia contratual: pendente de definição" e aplica somente o controle legal.

### Referências legais para validação jurídica (não são política definitiva)

- CDC art. 26: prazo para reclamar de vícios aparentes — 30 dias (não duráveis) / 90 dias (duráveis); vício oculto conta a partir da evidência do defeito; reclamação comprovada obsta a decadência até resposta negativa inequívoca.
- CDC art. 18 §1º: fornecedor tem 30 dias para sanar o vício; após isso, consumidor pode exigir substituição, restituição ou abatimento.
- CDC art. 50: garantia contratual é complementar à legal.
- Clientes PJ podem não ser consumidores finais (análise caso a caso) → campo `consumer_relationship` no cliente/venda, decidido pelo jurídico.
  Implementação: `ticket_deadlines` legais criados na abertura de garantia com marcos `prazo_saneamento_30d` (a partir da reclamação) e alertas em D-10, D-5, D-2; nenhum status pausa. Parâmetros em configuração aprovada pelo jurídico (D-05).

## 4. RMA, OS e visitas

- RMA (`RMA-AAAAMMDD-NNNNNN`) vinculado ao protocolo; requer `repair.authorize` (e `expense.authorize` se houver custo de logística). Etapas: autorizado → coleta/envio → em trânsito → recebido (fotos de recebimento obrigatórias) → diagnóstico → orçamento/garantia → reparo → teste final → devolução → aceite.
- AC: centralizar reparo quando adequado. DC alta potência: priorizar visita e reparo modular autorizado.
- Visitas: técnico qualificado (checar `qualifications` e validade — ex.: NR-10 vigente), janela, check-in/out, relatório, checklist executado.

## 5. SLA (metas internas iniciais, editáveis, sujeitas a aprovação — D-04)

| Marco                                                                                                                              | Meta                                                      | Medição                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| Resposta inicial + protocolo + pedido de evidência                                                                                 | imediato                                                  | inbound → primeira mensagem enviada                       |
| Análise de imagem / relatório após dados suficientes                                                                               | ≤ 5 min                                                   | anexo limpo → evidence_review; dados suficientes → report |
| Notificação técnica                                                                                                                | imediata                                                  | evento de escalonamento → notificação                     |
| Análise humana                                                                                                                     | ≤ 2 h úteis                                               | escalonamento → primeiro parecer/ação humana              |
| Decisão do próximo passo                                                                                                           | mesmo dia útil (horário de corte configurável, ex. 16h)   | escalonamento → decision                                  |
| Atualização de pendências                                                                                                          | cadência configurável (ex.: 24 h úteis), máx. N lembretes |                                                           |
| Crítico: notificação imediata a responsável + gestor + plantão; escalonamento para substituto se sem ack em 15 min (configurável). |

### Fila "Decisões de hoje"

Tickets com marco `decisao_mesmo_dia` vencendo hoje, ordenados por prioridade e tempo restante; alerta em 50%/80%/100% do prazo; escalonamento a substituto configurado em `departments.escalation_chain`.

### Calendário

`business_calendars`: fuso `America/Sao_Paulo`, jornada por dia da semana, feriados nacionais + estaduais/municipais configuráveis, horário de corte, plantão. Função `private.add_business_minutes(ts, minutes, calendar_id)` testada com feriados e virada de dia.

## 6. Indicadores (definições)

- **Resolvido pela IA** = tickets `resolvido` sem nenhuma mensagem humana/parecer e com confirmação explícita do cliente ÷ tickets encerrados no período. Transferências e abandonos (sem resposta do cliente por X dias) **não** contam.
- **Taxa de transferência** = tickets com `atendimento_humano` ÷ tickets abertos.
- **Decisão no mesmo dia útil** = decisões dentro do marco ÷ escalonamentos.
- **Tempo de primeira resposta** (p50/p90), **tempo até parecer**, **tempo até resolução** em horas úteis e corridas.
- **Recorrência** = tickets por equipamento/modelo/lote/firmware/região em janela móvel.
- **CSAT** = média de `customer_feedback.score` / taxa de resposta.

## 7. Implementação (Fase 5)

- **Solicitação**: `warranty_claim_open` (equipe com `ticket.write`) calcula pendências (comprovante, data de compra, identificação, descrição, evidências pedidas, instalação), avalia a política contratual aprovada mais específica (modelo > família > geral) e cria o prazo legal. Sem política contratual aprovada: "garantia contratual: pendente de definição".
- **Parecer**: `technical_review_sign` (`review.sign`, MFA) — imutável, revisões encadeadas; instalação/dano externo exigem evidência verificada vinculada. Cumpre o marco "análise humana".
- **Decisão**: `decision_register` — permissão por tipo (cobertura → `warranty.decide`; reparo/troca/visita/retorno/fabricante → `repair.authorize`), MFA, alçada por escopo (`warranty`, `repair`, `replacement`, `expense` quando há valor). Cumpre o marco "decisão no mesmo dia". Gera o rascunho da comunicação (modelo padrão + IA) para revisão humana.
- **Assistência**: OS (`OS-AAAAMMDD-NNNNNN`) e RMA (`RMA-AAAAMMDD-NNNNNN`) numerados por `fn_next_protocol`; etapas do RMA em `rma_transitions`; visitas com NR10 vigente por padrão para equipamento elétrico.
- **SLA**: worker chama `jobs_api.sla_tick()` a cada minuto; "Decisões de hoje" em `/assistencia` (RPC `decisions_today`).
- **Automações** (`/automacoes`): `escalonamento_critico` (ativa; 15 min sem ação humana) e `lembrete_pendencia` (pausada até o gestor ativar).
