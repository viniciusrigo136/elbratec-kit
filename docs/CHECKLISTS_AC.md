# Checklists — motor comum e checklist inicial AC

> **Status do conteúdo:** estrutura inicial da especificação. Valores aceitáveis, torques, limites e instruções específicas devem ser extraídos dos manuais AC e aprovados (`checklist.approve`). Os manuais AC recebidos até agora (usuário Hardhitter Home e OCPP) **não foram anexados a este kit**; o manual de instalação AC não foi identificado no lote (D-06).

## 1. Esquema da definição de checklist (`checklist_versions.definition`)

```json
{
  "code": "ECO-AC-NAO-INICIA",
  "version": 1,
  "family": ["ac"],
  "applies_to": { "models": ["*"], "firmware": null },
  "symptoms": ["nao_inicia"],
  "items": [
    {
      "code": "AC-01",
      "title": "Identificação",
      "objective": "Confirmar família, modelo, potência e série antes de orientar",
      "instruction_by_audience": { "cliente": "Envie uma foto da etiqueta...", "tecnico": "..." },
      "authorized_executor": ["cliente", "tecnico"],
      "instruments": [],
      "preconditions": [],
      "required_evidence": [{ "type": "etiqueta", "min": 1 }],
      "measurement": null,
      "doc_ref": { "document_version_id": null, "page": null },
      "expected_result": "Modelo e série legíveis e compatíveis com o cadastro",
      "advance_rules": [
        { "when": { "result": "aprovado" }, "goto": "AC-02" },
        {
          "when": { "result": "evidencia_insuficiente" },
          "action": "request_evidence",
          "evidence": "etiqueta"
        }
      ],
      "stop_conditions": [{ "when": { "risk": true }, "action": "escalate_critical" }],
      "applicability": null
    }
  ]
}
```

Medições: `"measurement": { "quantity": "tensao_fase_neutro", "unit": "V", "limits": { "min": null, "max": null, "source": "PENDENTE" } }` — limites `null` com `source: PENDENTE` impedem avaliação automática (resultado fica para julgamento humano).

### Regras do motor (implementadas em SQL/TS determinístico)

- `when` suporta: `result`, `value_lt/gt/between` (só com limites aprovados), `item_result(code)`, `equipment.family`, `equipment.connectivity`, `actor_kind`, `risk`.
- Ações: `goto`, `request_evidence`, `escalate`, `escalate_critical`, `offer_professional`, `complete(resolution)`, `start_checklist(code)` (ex.: POP-ECO-001).
- Pré-condições bloqueiam o registro de resultado se não satisfeitas (erro `ELB_PRECONDITION`).
- Item cujo executor não corresponde ao perfil do solicitante → não é oferecido; IA oferece análise profissional.
- Resultados válidos: `aprovado · reprovado · pendente · nao_realizado · nao_aplicavel · evidencia_insuficiente · inseguro`.
- A execução referencia a versão congelada; nova versão não altera execuções anteriores.
- Não repetir item com resultado final já registrado no mesmo run (salvo pedido explícito de técnico).

### Estado implementado (Fase 4)

Motor em `supabase/migrations/20261129200017_checklists.sql` (`private.checklist_record_internal`). Condições `when` suportadas: `result`, `facts` (igualdade), `item_result` (`"*"` = já executado), `attempts_gte_param`, `actor_kind`, `risk`; condição desconhecida nunca casa. Ações: as da lista acima. Sem regra que case: `inseguro`/`nao_realizado` → profissional; `evidencia_insuficiente` → pendência da primeira evidência do item; `pendente` → aguarda; demais → encaminhar. Só o item atual pode ser registrado (`ELB_NOT_CURRENT_ITEM`); laços de repetição são explícitos na definição (ex.: P5 → P3). A IA (`ai_api`) só registra itens com executor `cliente` (`ELB_EXECUTOR_NOT_ALLOWED`). Fatos terminados em `_em` recebem o horário do servidor. `value_lt/gt/between` ainda não existe: com limites `PENDENTE` não há avaliação automática (ADR-042). Conteúdo inicial: `checklists/definicoes.mjs` (gerar com `node scripts/build-checklist-seed.mjs`).

## 2. Checklist inicial AC

| Código | Teste                   | Executor              | Método/evidência e decisão                                                                     |
| ------ | ----------------------- | --------------------- | ---------------------------------------------------------------------------------------------- |
| AC-01  | Identificação           | Cliente               | Etiqueta e série; confirmar família e potência antes de orientar                               |
| AC-02  | Inspeção externa        | Cliente               | Foto geral, cabo/conector e LED/display; dano perigoso → parar (escalate_critical)             |
| AC-03  | Contexto do veículo     | Cliente               | Marca, modelo, ano, sintomas, agendamento e autenticação                                       |
| AC-04  | Configuração            | Cliente autorizado    | Print de Bluetooth/app, modo de recarga e corrente; **não aumentar corrente acima do projeto** |
| AC-05  | Internet/OCPP           | Cliente ou TI         | `start_checklist(POP-ECO-001)` conforme perfil e recursos do modelo                            |
| AC-06  | Teste de recarga        | Cliente               | Tentativa normal; vídeo apenas se seguro; outro veículo compatível quando disponível           |
| AC-07  | Alimentação e proteções | Técnico               | Tensão, configuração, disjuntor, DR, DPS e condutores conforme manual e projeto                |
| AC-08  | PE e conexões           | Técnico               | Continuidade, aterramento e conexões conforme procedimento aprovado                            |
| AC-09  | Funcionamento sob carga | Técnico               | Corrente por fase, tensão, queda de tensão, potência, estabilidade                             |
| AC-10  | CP/PP e contatora       | Técnico especializado | Analisador compatível, registros, critérios específicos                                        |
| AC-11  | Segurança/isolamento    | Técnico especializado | Ensaios autorizados; **não aplicar megômetro indiscriminadamente em eletrônica**               |
| AC-12  | Validação final         | Técnico ou cliente    | Resultado documentado e confirmação de funcionamento                                           |

## 3. Seleção por sintoma (AC e DC)

| Sintoma                                 | Sequência inicial                                                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Não liga                                | Etiqueta → display/LED → histórico → quadro externamente → análise técnica de alimentação/proteções/fontes  |
| Não inicia recarga                      | Conector/veículo → autenticação/agendamento → erro → tentativa segura → diagnóstico CP/PP ou CCS2           |
| Potência reduzida                       | Modelo/SoC → capacidade do veículo → BMS → limitação/DLM/compartilhamento → temperatura/módulos/alimentação |
| Interrompe recarga                      | Duração e potência → erro → logs → veículo/temperatura → alimentação e proteções                            |
| Offline/internet/OCPP                   | POP-ECO-001                                                                                                 |
| DR/disjuntor desarma                    | Suspender uso → histórico → avaliação profissional; não repetir religamentos                                |
| Fumaça, choque, queimado, dano perigoso | Interromper uso com segurança; encaminhar imediatamente; não aguardar fotos nem repetir recarga             |

## 3.1 Catálogo de tipos de evidência (spec §12.1) — `evidence_types`

Solicitar **somente** o pertinente ao sintoma/item corrente.

| Código                     | Evidência                                                       | Quem fornece    |
| -------------------------- | --------------------------------------------------------------- | --------------- |
| `foto_geral`               | Foto geral do equipamento instalado                             | cliente         |
| `etiqueta`                 | Etiqueta legível com modelo/série                               | cliente         |
| `display_led`              | Display, LEDs ou código de erro                                 | cliente         |
| `cabo_conector`            | Cabo e conector externos                                        | cliente         |
| `entorno_ventilacao`       | Entorno e ventilação                                            | cliente         |
| `quadro_fechado`           | Quadro fechado / proteções acessíveis (sem abrir)               | cliente         |
| `tela_app`                 | Tela do aplicativo                                              | cliente         |
| `status_ocpp`              | Status OCPP / painel da plataforma                              | cliente/TI      |
| `parametros_rede`          | Parâmetros de rede **com credenciais ocultas**                  | cliente/TI      |
| `tela_veiculo`             | Tela do veículo                                                 | cliente         |
| `video_ocorrencia`         | Vídeo da ocorrência, **somente se seguro**                      | cliente         |
| `nota_fiscal`              | NF/comprovante (quando relevante)                               | cliente         |
| `comissionamento`          | Relatório de comissionamento                                    | cliente/técnico |
| `diagrama`                 | Diagrama elétrico                                               | técnico         |
| `logs`                     | Logs do equipamento/plataforma                                  | técnico/TI      |
| `historico_manutencao`     | Histórico de manutenção                                         | técnico         |
| `foto_interna` / `medicao` | Fotos internas e medições — **somente profissional autorizado** | técnico         |

## 4. Templates a criar no seed (versão 1, status `rascunho`)

`ECO-AC-NAO-LIGA`, `ECO-AC-NAO-INICIA`, `ECO-AC-POTENCIA`, `ECO-AC-INTERROMPE`, `ECO-AC-DR-DESARMA`, `POP-ECO-001`. Status `rascunho` até aprovação do responsável técnico (exceto POP-ECO-001, também rascunho até revisão).
