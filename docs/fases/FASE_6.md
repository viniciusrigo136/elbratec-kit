# Fase 6 — Gestão de equipamentos e indicadores (concluída em 05/12/2026)

Comissionamento com evidências, relatório PDF com hash e aceite rastreável; manutenção com planos baseados em documento aprovado, agenda e avisos; peças com compatibilidade e histórico de trocas; CSAT; indicadores do §6 calculados no banco e conferidos por testes; ciclo caso resolvido → artigo (CA-18).

## Banco

| Migração                         | Conteúdo                                                                                                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0025 `parts`                     | catálogo, compatibilidade por modelo e faixa de firmware (`private.version_cmp`), trocas imutáveis; troca de peça incompatível é recusada                                                                                                                          |
| 0026 `maintenance`               | planos versionados (aprovação só com periodicidade e documento técnico aprovado), agenda calculada pelo banco, registros imutáveis com tarefas e peças, `jobs_api.maintenance_tick` (prevista e atrasada, um aviso cada)                                           |
| 0027 `commissioning`             | comissionamento por série com protocolo COM, 18 itens mínimos pendentes por padrão, evidência obrigatória, conclusão que atualiza o equipamento e agenda manutenção, relatório `comissionamento` com SHA-256, aceite com documento parcial, IP, dispositivo e hash |
| 0028 `feedback_indicators_cases` | CSAT (portal e equipe, uma vez por protocolo), horas úteis entre instantes, `indicators` (§6), `case_to_article`                                                                                                                                                   |

## Worker

- PDF de comissionamento (Chromium) com SHA-256 do arquivo gravado no relatório.
- `maintenance_tick` junto do relógio do SLA (a cada minuto).

## Telas

- **/comissionamentos** e detalhe: itens com resultado, medição e fotos verificadas; concluir; baixar PDF e ver o hash; aceite/recusa; arquivos (quarentena + antivírus).
- **/manutencoes**: agenda (prevista, atrasada, registrar, cancelar) e planos (novo, aprovar).
- **/pecas**: catálogo, compatibilidade, registrar troca, trocas recentes.
- **/relatorios**: indicadores com a base de cada taxa (IA, transferência, decisão no mesmo dia, tempos em horas corridas e úteis, CSAT, manutenção, falhas pós-manutenção), recorrência por modelo/lote/firmware/UF e peças mais trocadas.
- **Protocolo resolvido**: avaliação do cliente e "Criar artigo a partir do caso". **Portal**: avaliação de 1 a 5 depois de resolvido.

Capturas em `docs/fases/capturas/fase6/`: `comissionamento.png`, `manutencoes-planos.png`, `pecas.png`, `relatorios.png`.

## Critérios de aceite

| Critério                                       | Evidência                                                                                                                                                                                                               |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CA-18 caso resolvido → artigo                  | `220_indicators_cases`: rascunho `caso_resolvido` v1 sem dados pessoais, um por caso, publicação versionada por quem tem `knowledge.publish`                                                                            |
| Indicadores batem com consultas de conferência | `220_indicators_cases`: abertos, encerrados, resolvidos pela IA (só com confirmação do cliente e sem pessoa), transferências, CSAT, mediana da primeira resposta e recorrência comparados a consultas SQL independentes |
| Manutenção atrasada notifica                   | `200_parts_maintenance`: vira "atrasada", notifica a equipe uma única vez                                                                                                                                               |

## Evidências (saída real em 05/12/2026, banco recriado na ordem do CI)

```
supabase test db                                   Files=23, Tests=337 — Result: PASS
  200_parts_maintenance (19)  210_commissioning (17)  220_indicators_cases (20)
protocolo concorrente (50)                         {"total":50,"ok":50,"unicos":50,"erros":0}
pnpm test                                          shared 12, messaging 8, ai 29, worker 28 (+17 integração), web 12
INTEGRATION=1 pnpm --filter @elbratec/worker test  45 passed (inclui PDF real do comissionamento com hash conferido)
ingestão / atendimento de ponta a ponta            OK / OK
E2E_SUPABASE=1 pnpm e2e -- --trace off             37 passed, 17 skipped (casos só de computador/celular)
pnpm build                                         Bundle verificado: nenhum segredo de servidor encontrado.
```

## Correções feitas durante a verificação

- **Central de atendimento**: quando a IA ficava indisponível com a tela aberta, o botão "Devolver à IA" ocupava o lugar onde estava "Assumir conversa" e um clique podia cair na ação errada. Agora "Assumir" fica sempre à direita. Era a causa da falha intermitente do e2e da Fase 3.
- **E2E**: os testes que procuravam protocolos do seed na primeira página da lista agora buscam pelo título (as etapas anteriores do CI criam mais de 25 protocolos).

## Pendente e por quê

- D-24: lembrete de manutenção ao cliente pelo WhatsApp depende de modelo aprovado pela Meta e opt-in; hoje os avisos vão para a equipe.
- D-25: itens de comissionamento por família e valores de referência a conferir nos manuais (lista atual é a mínima comum).
- O plano de manutenção do seed fica em rascunho: não há manual de O&M aprovado no ambiente de demonstração.
