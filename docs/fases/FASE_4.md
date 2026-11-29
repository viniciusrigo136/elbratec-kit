# Fase 4 — Diagnóstico (concluída em 29/11/2026)

Checklists versionados com motor de regras no banco, os roteiros iniciais (POP-ECO-001, AC e DC) como rascunho para aprovação técnica, análise de evidências por imagem, mídia do WhatsApp, diagnóstico preliminar e relatório de triagem em PDF. A IA conduz o checklist um passo por vez, mas quem decide o próximo passo é o banco.

## Banco

| Migração                          | Conteúdo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0017 `checklists`                 | catálogo de tipos de evidência (spec §12.1); templates, versões com definição congelada (trigger impede alterar), uma aprovada por template; execuções e resultados (somente inserção); pendências de evidência; validação estrutural da definição; motor (`checklist_record_internal`): pré-condição de espera após reinício, regras, ações `goto`, `request_evidence`, `escalate`, `escalate_critical`, `offer_professional`, `complete`, `start_checklist` (subchecklist devolve o resultado ao item do pai); RPCs da equipe (criar, salvar versão, aprovar, iniciar, registrar, fatos, retomar, cancelar, pendências) e `ai_api` (só versões aprovadas e só itens do cliente) |
| 0018 `evidence_diagnosis_reports` | filas `media_process` e `reports`; anexos ligados à conversa antes do protocolo e estado da análise; análises de evidência imutáveis (ilegível sem campos por CHECK); efeitos no banco (pendência de nova foto, arquivo com credencial restrito, risco visível → crítico travado, divergência com cadastro registrada); diagnósticos em revisões imutáveis (IA sempre preliminar, nunca "defeito confirmado"); relatórios com snapshot estruturado e Storage privado; `jobs_api` de mídia do WhatsApp e relatórios; contexto da IA com checklist, pendências e análises                                                                                                           |

Seed: `supabase/seed_checklists.sql`, gerado de `checklists/definicoes.mjs` — 11 checklists em rascunho: `POP-ECO-001`, `ECO-AC-NAO-INICIA`, `ECO-AC-NAO-LIGA`, `ECO-AC-POTENCIA`, `ECO-AC-INTERROMPE`, `ECO-AC-DR-DESARMA`, `ECO-DC-NAO-LIGA`, `ECO-DC-NAO-INICIA`, `ECO-DC-POTENCIA`, `ECO-DC-INTERROMPE`, `ECO-DC-ALARME`. Medições com limites `PENDENTE` (D-06).

## Worker e IA

- `media_process`: imagem → visão (Claude `claude-opus-5-5`, saída estruturada, reserva automática de modelo) → análise gravada pelo banco. PDF, HEIC, imagem > 5 MB → avaliação humana; áudio e vídeo → "não configurado" (D-17). Sem chave: "não configurado", nenhuma análise inventada.
- Mídia do WhatsApp: download pela Graph API (só URLs da Meta) para o bucket privado `evidence`, ligada à mensagem e à conversa.
- `reports`: snapshot → HTML escapado → PDF (Chromium via Playwright) → bucket `reports`. Sem Chromium: relatório marcado como falha com o motivo.
- Ferramentas novas da assistente: `iniciar_checklist`, `registrar_resultado_checklist`, `registrar_reinicio`, `solicitar_evidencia`, `salvar_diagnostico_preliminar`. O contexto do modelo traz o passo atual, quem pode executar, pendências e análises.

## Telas

- **Checklists** (`/checklists`): lista com versão em uso; página do checklist com parâmetros, passos, executores, evidências e regras em português; aprovar rascunho (só `checklist.approve`); editor de nova versão sem código (textos, executores, evidências, parâmetros; regras em JSON validado pelo banco).
- **Protocolo**: painéis Checklists (iniciar aprovado, passos com resultado e autor, passo atual com instruções, registro de resultado/valor/fatos, "Registrar reinício agora" com a espera contada pelo servidor, retomar e cancelar com motivo), Evidências (pendências, pedir evidência, análise da IA com selo preliminar, confirmar ou corrigir), Diagnóstico (revisões, hipóteses a favor/contra, registrar), Relatório de triagem (gerar, baixar PDF por URL assinada).
- **Central de atendimento**: o contexto mostra checklist, evidências e diagnóstico reais do protocolo da conversa.
- **Portal**: o cliente vê as pendências de evidência com orientação de como fotografar.

Capturas em `docs/fases/capturas/fase4/`: `checklists.png`, `pop-eco-001.png`, `protocolo-checklist.png`, `protocolo-diagnostico.png`.

## Evidências (saída real em 29/11/2026)

```
supabase test db                                   Files=14, Tests=157 — Result: PASS
protocolo concorrente (50)                         CA-01 atendido: protocolos únicos sob concorrência
pnpm test                                          shared 12, messaging 8, ai 23, worker 22 (+8 integração), web 12 — todos passando
INTEGRATION=1 pnpm --filter @elbratec/worker test  Tests 30 passed (30)  (IA conduzindo o POP, visão roteirizada, PDF real)
atendimento / ingestão de ponta a ponta            OK / OK
pnpm eval -- --seco                                15 casos válidos (9 bloqueantes)
E2E_SUPABASE=1 pnpm e2e -- --trace off             22 passed, 10 skipped (casos só de computador/celular)
pnpm build                                         Bundle verificado: nenhum segredo de servidor encontrado.
pnpm lint / typecheck / format:check               sem erros
```

## Critérios de aceitação

| Critério                                 | Situação                        | Evidência                                                                                                                                                        |
| ---------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CA-04 etiqueta ilegível                  | atendido                        | pgTAP `130` (CHECK recusa campos em ilegível; pendência com o pedido específico); integração do worker com visão roteirizada; teste unitário da normalização     |
| CA-05 Auto/DHCP Failed                   | atendido                        | pgTAP `120` (fato `dhcp=failed` → P4; tentativas esgotadas → P4); E2E pela tela; avaliação `ca05-dhcp-failed` (roda com chave)                                   |
| CA-06 DNS = gateway                      | atendido no conteúdo e no fluxo | P5 orienta DNS = gateway como prioridade prática e volta a P3 para validar; pgTAP e E2E conferem; avaliação `ca06-dns-gateway` (roda com chave)                  |
| CA-07 reinício recente                   | atendido                        | pgTAP: `reprovado` recusado antes de `post_boot_wait_seconds` (`ELB_PRECONDITION` com o tempo restante); E2E mostra a mensagem; avaliação `ca07-espera-reinicio` |
| CA-09 cliente não consegue testar        | atendido                        | pgTAP: `inseguro` → oferecer profissional, execução aguardando profissional, status do protocolo e prazo legal intactos                                          |
| Versão nova não altera execuções antigas | atendido                        | pgTAP: execução segue na v1; v1 fica obsoleta ao aprovar a v2                                                                                                    |
| Relatório marcado preliminar             | atendido                        | snapshot com `preliminar: true`; PDF com selo PRELIMINAR (teste unitário e integração)                                                                           |

## Pendências e motivo

- **Aprovação técnica dos checklists** (D-16): estão em rascunho; só a aprovação pela tela os coloca em uso (o E2E aprova o POP no banco local de teste).
- **Limites de medição e valores dos manuais** (D-06): sem os manuais, medições ficam sem avaliação automática.
- **Transcrição e vídeo** (D-17), **Chromium em produção** (D-18), **chave da IA** (D-15) e **WhatsApp real** (D-02): sem credencial, os estados aparecem como "não configurado".
- **Avaliação com o modelo real**: os 15 casos rodam com `pnpm eval` assim que houver chave no servidor.
- Decisões de garantia, pareceres assinados e alçadas ficam para a Fase 5.
