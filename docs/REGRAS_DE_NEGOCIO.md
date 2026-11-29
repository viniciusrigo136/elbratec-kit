# Regras de negócio

Cada regra tem código (RN-xx) para referência em testes e código.

## 1. Protocolos

- **RN-01** Toda ocorrência recebe protocolo `ELB-AAAAMMDD-NNNNNN` gerado no banco (`fn_next_protocol`) na abertura. A IA nunca gera nem "promete" número antes da confirmação do backend.
- **RN-02** Classificação (`SUP|GAR|INS|MAN|RMA|COM|INF`), setor e categoria podem mudar; o número nunca muda. Cada mudança gera `ticket_event`.
- **RN-03** Primeira manifestação: `first_manifestation_at` = horário da primeira mensagem do cliente sobre a ocorrência (não o horário da abertura). Imutável.
- **RN-04** Abrir protocolo o quanto antes: assim que houver intenção de suporte/garantia/falha — mesmo sem identificação completa (status `aguardando_identificacao`).
- **RN-05** Continuidade: mesma ocorrência (mesmo equipamento + mesmo sintoma, protocolo não encerrado, ou encerrado há ≤ N dias configurável) → reutiliza ou reabre (`reaberto`). Falha nova → novo protocolo com `ticket_relations.kind='nova_falha'`. Ambiguidade (mais de um protocolo aberto do contato) → IA pergunta ao cliente listando os protocolos dele (apenas número + resumo curto, após identidade nível ≥ 1).
- **RN-06** RMA, OS e visitas têm número próprio e sempre vinculados ao protocolo de origem.

## 2. Máquina de estados do protocolo

Status operacionais (o resultado da garantia fica em `warranty_claims.coverage_status`, nunca no status):

`novo · em_atendimento_ia · atendimento_humano · aguardando_identificacao · aguardando_evidencias · aguardando_teste_cliente · aguardando_teste_tecnico · evidencias_em_analise · aguardando_parecer_tecnico · em_analise_garantia · aguardando_visita · aguardando_peca · aguardando_retorno · em_reparo · em_substituicao · em_teste_final · aguardando_confirmacao · resolvido · encerrado · reaberto`

```mermaid
stateDiagram-v2
  [*] --> novo
  novo --> em_atendimento_ia
  novo --> atendimento_humano
  novo --> aguardando_parecer_tecnico: risco crítico
  em_atendimento_ia --> aguardando_identificacao
  em_atendimento_ia --> aguardando_evidencias
  em_atendimento_ia --> aguardando_teste_cliente
  em_atendimento_ia --> evidencias_em_analise
  em_atendimento_ia --> aguardando_parecer_tecnico
  em_atendimento_ia --> atendimento_humano
  em_atendimento_ia --> aguardando_confirmacao
  aguardando_identificacao --> em_atendimento_ia
  aguardando_evidencias --> evidencias_em_analise
  aguardando_teste_cliente --> evidencias_em_analise
  evidencias_em_analise --> em_atendimento_ia
  evidencias_em_analise --> aguardando_parecer_tecnico
  aguardando_parecer_tecnico --> aguardando_teste_tecnico
  aguardando_parecer_tecnico --> em_analise_garantia
  aguardando_parecer_tecnico --> aguardando_visita
  aguardando_parecer_tecnico --> aguardando_retorno
  aguardando_parecer_tecnico --> aguardando_confirmacao
  aguardando_parecer_tecnico --> aguardando_evidencias: complemento fundamentado
  em_analise_garantia --> aguardando_visita
  em_analise_garantia --> aguardando_retorno
  em_analise_garantia --> aguardando_peca
  em_analise_garantia --> aguardando_confirmacao
  aguardando_visita --> em_reparo
  aguardando_visita --> aguardando_teste_tecnico
  aguardando_retorno --> em_reparo
  aguardando_peca --> em_reparo
  em_reparo --> em_substituicao
  em_reparo --> em_teste_final
  em_substituicao --> em_teste_final
  em_teste_final --> aguardando_confirmacao
  aguardando_confirmacao --> resolvido: cliente confirma
  aguardando_confirmacao --> em_atendimento_ia: não resolveu
  resolvido --> encerrado
  resolvido --> reaberto
  encerrado --> reaberto
  reaberto --> em_atendimento_ia
  reaberto --> atendimento_humano
  atendimento_humano --> em_atendimento_ia: retorno explícito à IA
```

Regras adicionais:

- **RN-10** `atendimento_humano` pode ser alcançado de qualquer status não final (tabela de transições gera essas linhas).
- **RN-11** A IA (actor_kind `ai`) só executa transições marcadas `allowed_actor_kinds @> '{ai}'`: nunca para `resolvido` sem confirmação registrada do cliente, nunca para `encerrado`, nunca a partir de `em_analise_garantia`.
- **RN-12** `resolvido → encerrado` automático após X dias sem retorno (configurável), somente se houve confirmação do cliente ou parecer humano de encerramento. Pendência do cliente **não** encerra automaticamente (RN-41).
- **RN-13** Toda transição exige `reason` quando `requires_reason`. Transições geram `ticket_events` e podem disparar automações.

## 3. Prioridade e risco

- **RN-20** Pré-filtro determinístico em toda mensagem de entrada (texto, transcrição de áudio, OCR de imagem), antes de cadastro: padrões normalizados (sem acento, minúsculas) como `fumaca|fumaça`, `fogo`, `incendio`, `chama`, `choque`, `levei choque`, `queimad`, `cheiro de queimado`, `derreteu|derretido`, `faisca|faísca`, `estalo`, `isolamento`, `cabo descascado`, `agua dentro`, `alagad`. Lista editável em configuração versionada.
- **RN-21** Classificador de risco por IA complementa o pré-filtro. **Qualquer** um positivo → prioridade `critica`, `priority_locked=true`, notificação imediata ao responsável técnico + gestor + plantão, resposta de segurança aprovada (interromper o uso com segurança, desligar o disjuntor apenas se acessível e seguro, afastar pessoas, não tocar em partes danificadas, acionar bombeiros 193 em caso de fogo), **sem** solicitar novos testes de recarga ou fotos.
- **RN-22** Falso positivo só pode ser desmarcado por humano com `ticket.priority.unlock` e motivo.
- **RN-23** Alta: estação comercial indisponível, falha recorrente relevante (≥ 2 ocorrências em 30 dias no mesmo equipamento, configurável). Normal: falha/configuração sem risco. Baixa: dúvida informativa/preventiva.
- **RN-24** DR/disjuntor desarmando → orientar suspender uso, não repetir religamentos, avaliação profissional (prioridade mínima alta).

## 4. Atendimento e controle da conversa

- **RN-30** `control_mode`: `ai` (IA responde), `human` (só humanos enviam; IA gera sugestões internas), `paused` (ninguém automático; ex.: fora de janela ou opt-out).
- **RN-31** Assumir conversa incrementa `control_version`; todo item de outbox de autor `ai` com versão anterior é cancelado no dispatch. Testado por cenário "técnico assume com jobs pendentes".
- **RN-32** Retorno à IA só por ação explícita de humano com permissão `conversation.return_ai`, registrada em `conversation_control_events`.
- **RN-33** Mensagem do cliente "quero falar com atendente" (ou opção 9) → `human` imediato na fila do setor; fora do horário, informar horário de retorno e manter protocolo.
- **RN-34** Triagem: se intenção clara, seguir direto; caso contrário, menu de setores (texto da especificação §9) — preferir mensagem interativa (lista) quando disponível.
- **RN-35** Uma pergunta por vez; não repetir cumprimentos; não despejar procedimentos completos (POP é executado passo a passo).

## 5. Identidade e divulgação de dados (melhoria)

| Nível | Como se obtém                                                                                                                           | O que libera                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 0     | Somente telefone                                                                                                                        | Informações públicas, abrir protocolo, orientação geral e de segurança                |
| 1     | Telefone cadastrado + 1 fator de conhecimento (número de série do equipamento **ou** últimos 4 dígitos do CPF/CNPJ **ou** número da NF) | Status dos próprios protocolos, dados do próprio equipamento, pendências              |
| 2     | Login no portal ou OTP (código enviado ao e-mail/telefone cadastrado, uso único, 10 min)                                                | Documentos do cliente (NF, relatórios), alteração de dados cadastrais, aceite digital |

- **RN-36** Nível expira em 24 h (configurável) por conversa. Nunca revelar a terceiros a existência de cadastro/protocolos com nível 0.
- **RN-37** Nunca solicitar senhas (Wi-Fi, app, plataforma OCPP) pelo chat. Prints com senha visível → marcar `contains_sensitive`, restringir original, gerar versão mascarada quando possível e orientar o cliente.

## 6. Evidências

- **RN-40** Solicitar somente evidências pertinentes ao sintoma/checklist corrente.
- **RN-41** Falta de evidência gera pendência específica (o que falta e por quê) e oferta de análise profissional; nunca negativa automática, nunca encerramento automático, nunca suspensão de prazos legais.
- **RN-42** Etiqueta ilegível → pedir nova foto específica (enquadramento, luz, sem reflexo); nunca inferir série/modelo.
- **RN-43** Divergência entre foto e cadastro (modelo/série) → registrar, perguntar ao cliente, não sobrescrever cadastro sem confirmação humana.
- **RN-44** Aterramento, proteções e defeitos internos nunca são aprovados apenas por foto.

## 7. Diagnóstico, parecer e decisão

- **RN-50** Diagnóstico da IA é sempre `preliminary=true` e rotulado "preliminar" em tela e PDF.
- **RN-51** Parecer técnico e decisões são imutáveis; correção = nova revisão (`supersedes_id`).
- **RN-52** Decisão exige: autor humano, permissão do tipo de decisão, alçada (`approval_limits`) quando houver valor, justificativa, evidências referenciadas.
- **RN-53** A comunicação da decisão ao cliente é preparada pela IA como rascunho e enviada por humano (ou automaticamente após aprovação explícita do humano no mesmo ato).

## 8. Conhecimento

- **RN-60** Documento `indexado` ≠ `aprovado`. Para clientes, apenas trechos de versões aprovadas e `audience` compatível.
- **RN-61** Valor técnico crítico (tensão, corrente, disjuntor, bitola, torque, limites de ensaio) só é afirmado se vier de `model_specifications` aprovada ou de trecho aprovado com citação; havendo `document_discrepancies` aberta para o campo, a resposta deve sinalizar a divergência e encaminhar.
- **RN-62** Caso resolvido → rascunho de artigo (estrutura da §11.2 da especificação), desidentificado; publicação só após validação humana; despublicação e versionamento suportados.
- **RN-63** Casos isolados não viram regra universal: artigos de campo marcados "experiência de campo — aplicabilidade a confirmar" até validação em mais casos ou pelo fabricante.

## 9. Triagem e regras por setor (spec §9)

- **RN-70** Sem intenção clara, usar o menu de `prompts/triagem.v1.md` (texto original da especificação). Intenção clara → seguir direto, sem menu. Risco é verificado na primeira mensagem, antes de cadastro ou protocolo (RN-20).
- **RN-71 EcoCharge:** escopo de assuntos conforme spec §9 (instalação, configuração, Hardhitter Home, Bluetooth, Wi-Fi, Ethernet, 4G, OCPP, RFID, autenticação, não liga, não inicia, interrompe, potência reduzida, compartilhamento, DLM, erros, firmware, manutenção, garantia, manuais, datasheets, orçamento, humano). Checklists por sintoma em `CHECKLISTS_AC.md` §3.
- **RN-72 Solar:** marcas WEG, Solis, DEYE e outras cadastradas. **Inversor offline não significa que deixou de gerar**: a IA deve separar falha de monitoramento (datalogger/Wi-Fi/app) de falha de geração e pedir evidência de geração (display do inversor, medidor) antes de concluir. Consultar documentação da marca e modelo; sem documento aprovado → encaminhar.
- **RN-73 BESS:** dimensionamento definitivo (autonomia, backup, peak shaving, demanda) depende dos dados da instalação e de validação profissional; a IA só dá orientação geral e coleta dados. **Nunca** orientar leigos a intervir em baterias ou sistemas energizados.
- **RN-74 Projetos, instalações, laudos, medições, concessionárias, homologações, vistorias, subestações, aumento de carga:** coletar dados pertinentes (formulário por tipo de serviço, configurável) e encaminhar ao setor. **Não inventar prazos nem aprovações de concessionárias.**
- **RN-75** Orçamentos (qualquer setor): classificação `COM`, coleta de dados e encaminhamento; IA não informa preços que não estejam em tabela aprovada.

## 10. Ações proibidas à IA (impostas pelo banco)

Aprovar/negar garantia; autorizar reparo, coleta, despesa, substituição; mudar permissões; publicar documento/artigo; emitir comando OCPP; enviar mensagem durante `control_mode<>'ai'`; revelar dados acima do nível de identidade; gerar número de protocolo.
