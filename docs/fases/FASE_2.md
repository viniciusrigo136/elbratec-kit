# Fase 2 — Conhecimento (concluída em 29/11/2026)

Base técnica real: documentos em PDF enviados pela tela, lidos página por página por um worker, divididos em trechos com seção e página, consultáveis pela busca técnica somente depois de aprovados por uma pessoa. Base de conhecimento com artigos versionados e casos de campo. Assistente técnico que mostra fontes com documento, versão e página.

## Banco

| Migração                | Conteúdo                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0011 `documents_rag`    | `pgvector` e `pgmq`; documentos, modelos cobertos, versões (hash SHA-256 único por organização, processamento ≠ aprovação), páginas, trechos (`tsvector` português sem acento, trigramas, `vector(1024)`), divergências; fila `docs_ingest` + `docs_ingest_dlq` e espelho `jobs`; RPCs de curadoria (registrar, confirmar envio, reprocessar, revisar, registrar/resolver divergência); políticas de Storage do bucket `documents`; interface do worker em `jobs_api` |
| 0012 `knowledge_search` | artigos e versões imutáveis, casos de campo; publicação só com `knowledge.publish`; busca híbrida `search_knowledge` (texto + trigramas + vetor, fusão RRF, filtros de organização, aprovação, família e modelo antes do ranking); `model_open_discrepancies`                                                                                                                                                                                                         |

Regras impostas no banco: versão não aprovada não aparece para quem não é curador; divergência aberta impede aprovar; registrar divergência em versão aprovada a devolve para revisão; reprocessar exige nova revisão; aprovar uma versão torna as anteriores obsoletas; o worker (`job_worker`) só executa funções `jobs_api` e não lê tabelas.

## Worker (`apps/worker`)

Consome `docs_ingest` com tempo de visibilidade e até 5 tentativas (depois vai para a fila de falhas). Para cada versão: baixa o PDF do Storage, extrai o texto por página (`unpdf`), marca páginas sem texto (OCR pendente), divide em trechos de ~700 tokens com 15% de sobreposição sem misturar seções, detecta divergências determinísticas e grava tudo de uma vez. Embeddings só se houver provedor configurado; sem ele a busca segue por texto e trigramas, e a tela mostra "Busca semântica não configurada".

Divergências automáticas cobrem os casos da especificação: nome do arquivo ou cadastro com potências diferentes da capa (ex.: "7–40 kW" × "20/30/40 kW") e listas internas de modelos citando potências que não estão na capa (ex.: 300 kW em manual de 320 kW).

## Telas

- **Documentos:** lista com processamento e revisão, envio (deduplicação por hash antes do upload), detalhe por versão (páginas, páginas sem texto, trechos, divergências, quem aprovou), baixar original, reprocessar, registrar e resolver divergência com motivo, revisar (aprovar, reprovar ou tornar obsoleta).
- **Base de conhecimento:** artigos com tipo, público e família; editor com Markdown seguro, registro estruturado da spec §11.2 e fontes (documento + página); versões; publicar e despublicar com motivo; casos de campo com "aplicabilidade a confirmar".
- **Assistente técnico:** pergunta ou código, filtros de família e modelo, aviso de divergências abertas, trechos com destaque, documento, versão, página e link para o PDF na página; sem fonte, responde que não há informação validada. Painel "Resposta redigida por IA: não configurada".

## Evidências (saída real em 29/11/2026)

```
supabase test db                          Files=10, Tests=65 — Result: PASS
protocolo-concorrente.mjs 50              {"total":50,"ok":50,"unicos":50,"erros":0}
ingestao-ponta-a-ponta.mjs                3 páginas (1 sem texto), divergência 7,40 × 20,30,40 kW, "E-07" encontrado na p. 3 — OK
pnpm lint / typecheck / test / build      verdes (shared 12, ai 3, web 11, worker 13 testes)
E2E_SUPABASE=1 pnpm e2e                   17 passed, 7 skipped
```

Capturas em `docs/fases/capturas/fase2/` (documento sintético de teste, não é manual real).

## Critérios de aceitação

| Critério                                                          | Resultado                                                                                                                                                                          |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CA-13 técnico consulta e recebe resposta com referência e limites | **Atendido para a recuperação**: trechos com documento, versão e página, filtros por modelo/família e aviso de divergência. A redação da resposta por IA aguarda o provedor (D-03) |
| CA-14 manual conflitante sinaliza divergência e exige validação   | **Atendido**: detecção automática, bloqueio de aprovação, aviso no assistente                                                                                                      |
| CA-16 documento com instrução maliciosa                           | **Parcial**: conteúdo é tratado como texto (Markdown seguro, sem HTML; não executa nada). A defesa contra injeção no prompt da IA será testada quando a IA existir (Fase 3)        |
| Duplicado por hash não é reprocessado                             | **Atendido** (pgTAP)                                                                                                                                                               |
| Cliente não recupera trecho técnico                               | **Atendido** (pgTAP)                                                                                                                                                               |
| Resposta sem fonte → "sem informação validada"                    | **Atendido**                                                                                                                                                                       |

## O que NÃO foi verificado ou não existe ainda

- **Manuais reais:** nenhum manual ou datasheet Elbratec foi recebido. Todos os testes usam um PDF sintético gerado no próprio teste.
- **Embeddings e resposta por IA:** dependem da escolha do provedor e da chave (D-03). O código de embeddings (`packages/ai`) está pronto e testado com respostas simuladas, mas nunca chamou um provedor real.
- **OCR de páginas escaneadas:** páginas sem texto são contadas e sinalizadas; a leitura por visão entra quando houver provedor.
- **Especificações candidatas automáticas** (tensão, corrente etc. extraídas para `model_specifications`): não implementadas. Extrair valores críticos por heurística arrisca criar números errados; a proposta é fazê-lo com o provedor de visão/IA e sempre como rascunho para aprovação (ver D-15).

## Como rodar

```bash
pnpm db:start && pnpm db:reset && pnpm env:local
pnpm dev            # web
pnpm worker:dev     # worker (outro terminal) — sem ele os documentos ficam "Na fila"
```
