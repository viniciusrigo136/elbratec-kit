# Checklists — DC integrado e Split

Usa o mesmo esquema/motor de `CHECKLISTS_AC.md` §1. **Valores e instruções específicos pendentes de extração dos manuais e aprovação.**

## 1. Checklist inicial DC/Split

| Código                                                                                           | Teste                      | Executor              | Método/evidência e decisão                                                                          |
| ------------------------------------------------------------------------------------------------ | -------------------------- | --------------------- | --------------------------------------------------------------------------------------------------- |
| DC-01                                                                                            | Identificação              | Operador              | Modelo, série, firmware; **Split: vincular gabinete e dispenser** (`equipment.parent_equipment_id`) |
| DC-02                                                                                            | Inspeção externa           | Operador              | Fotos de tela, cabos CCS2, conectores e ventilação; risco → parada                                  |
| DC-03                                                                                            | Alarmes e sessões          | Operador              | Código, data/hora, conector afetado, histórico e registros                                          |
| DC-04                                                                                            | Autorização e veículo      | Operador              | RFID/app/OCPP, marca/modelo, % bateria, potência exibida                                            |
| DC-05                                                                                            | Alimentação CA             | Técnico               | Tensões entre fases, correntes, qualidade de energia, proteções conforme projeto                    |
| DC-06                                                                                            | Aterramento/infraestrutura | Técnico               | PE, condutores, conexões, ventilação, instalação; critérios do manual                               |
| DC-07                                                                                            | Potência e BMS             | Técnico autorizado    | Logs de tensão/corrente solicitadas × entregues, limites, compartilhamento, DLM                     |
| DC-08                                                                                            | Comunicação                | Técnico autorizado    | Rede/OCPP, DTU/TIU, CAN/PLC/CCS2, registros do fabricante                                           |
| DC-09                                                                                            | Módulos e fontes           | Técnico especializado | Diagnóstico autorizado de módulos, fontes e alarmes                                                 |
| DC-10                                                                                            | Refrigeração               | Técnico autorizado    | Temperaturas, ventiladores, filtros                                                                 |
| DC-11                                                                                            | Proteções internas         | Técnico especializado | IMD, contatores, pré-carga, intertravamentos segundo procedimento validado                          |
| DC-12                                                                                            | Teste final sob carga      | Técnico especializado | Potência, duração, estabilidade, temperatura; **sem contornar proteções**                           |
| Em carregadores pesados/DC, nunca orientar cliente a movimentar o equipamento ou abrir gabinete. |

## 2. Acervo identificado na especificação (arquivos NÃO recebidos neste kit)

| Família                  | Documentos                                                           | Referências de navegação (conferir nos originais)                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC                       | Manual usuário Hardhitter Home; manual configurações/parâmetros OCPP | OCPP: modos p.8, servidor p.9, Smart Recognition p.10, redes p.11, reinicialização p.12                                                                                             |
| DC 20/30/40 kW           | Instalação e usuário                                                 | checklist de instalação p.22                                                                                                                                                        |
| DC 60/80 kW              | Instalação e usuário                                                 | checklist p.20                                                                                                                                                                      |
| DC 120/180/240 kW        | Instalação e usuário                                                 | checklist p.23                                                                                                                                                                      |
| DC 320 kW                | Instalação/construção, comissionamento, O&M                          | O&M: inspeção p.12, problemas frequentes p.15, diagnóstico p.19, garantia/reparo p.27; comissionamento: inspeção p.7, energização p.8, rede p.14, plataforma p.17, informações p.19 |
| Split 480 kW             | Instalação + nota técnica BR de cabos/conectores                     | checklist p.35                                                                                                                                                                      |
| Split 240/480/720/960 kW | O&M                                                                  | mesmas seções do O&M 320                                                                                                                                                            |
| Solar e BESS             | a adicionar                                                          | —                                                                                                                                                                                   |

## 3. Divergências conhecidas — cadastrar em `document_discrepancies` na ingestão

| ID                                                                                                                         | Documento                 | Divergência                                      | Ação                                                   |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------ | ------------------------------------------------------ |
| DV-01                                                                                                                      | Arquivos "7–40 kW"        | Capa indica DC 20/30/40 kW                       | Validar com fabricante qual faixa o documento cobre    |
| DV-02                                                                                                                      | Documentos 120–240 kW     | Capa apresenta 180 kW                            | Confirmar aplicabilidade a 120 e 240 kW                |
| DV-03                                                                                                                      | Manuais capa 320 kW       | Listas internas citam 300 kW e outros modelos    | Confirmar modelos cobertos e valores por modelo        |
| DV-04                                                                                                                      | Nota técnica Split 480 kW | Inconsistências de cabos e terminais sinalizadas | Bloquear publicação de bitolas/terminais até validação |
| Enquanto abertas: dados afetados não são afirmados a clientes; ao técnico, exibidos com aviso de divergência e referência. |

## 4. Templates DC a criar (rascunho)

`ECO-DC-NAO-LIGA`, `ECO-DC-NAO-INICIA`, `ECO-DC-POTENCIA`, `ECO-DC-INTERROMPE`, `ECO-DC-ALARME`, `ECO-SPLIT-*` (variações com gabinete/dispenser).
