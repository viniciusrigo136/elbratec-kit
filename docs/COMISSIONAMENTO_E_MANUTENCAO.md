# Comissionamento e manutenção

## 1. Comissionamento

Registro por número de série (`commissionings`) com checklist específico por família (`COM-AC`, `COM-DC`, `COM-SPLIT`) extraído do manual correspondente (DC 320: inspeção p.7, energização p.8, rede p.14, plataforma p.17, informações p.19 — conferir).

Itens mínimos: cliente, local, técnico (qualificação válida), data; fotos antes/depois; etiqueta; instalação e proteções; condutores; tensão; aterramento; torque (quando aplicável, valor do manual aprovado); vedação; fixação/base; ventilação; firmware; internet; OCPP; conectores; teste de recarga; potência e estabilidade; checklist de segurança; aceite.

Regras:

- Item sem evidência = `pendente`, nunca aprovado por omissão.
- Aceite digital rastreável: nome, documento parcial, data/hora, IP/dispositivo ou confirmação por WhatsApp com identidade nível ≥ 2; hash do relatório gravado no aceite.
- Relatório PDF com identidade Elbratec, versão e hash.
- Ausência de comissionamento registrado **não** implica perda automática de garantia.
- Comissionamento cria/atualiza `equipment` (firmware, OCPP ID, data de instalação) e agenda manutenção conforme plano aprovado.

## 2. Manutenção

- `maintenance_plans` por modelo e versão, com tarefas (limpeza, cabos, conectores, ventilação, filtros, temperatura, alarmes, proteções, verificações elétricas, atualizações autorizadas), periodicidade **baseada em documento** e aprovação. Sem periodicidade aprovada → plano em rascunho, sem agendamento automático.
- `maintenance_schedule` gerado por pg_cron; notificações de prevista (D-15, configurável) e atrasada; template WhatsApp `lembrete_manutencao` para contatos com opt-in.
- `maintenance_records` com checklist executado, peças (`part_replacements`) e anexos.
- Indicadores: manutenções em dia/atrasadas, falhas pós-manutenção, peças mais trocadas por modelo/lote.

## 3. Implementação (Fase 6)

- **Comissionamento** (`/comissionamentos`): `commissioning_start` (técnico com NR10 vigente para equipamento elétrico) abre um protocolo COM atribuído ao técnico e cria os 18 itens mínimos como pendentes. `commissioning_record_item` exige foto verificada nos itens marcados e valor medido nas medições; "não aplicável" exige justificativa. `commissioning_complete` calcula aprovado/com pendências, atualiza firmware, OCPP ID e data de instalação, agenda manutenção e pede o PDF. O worker gera o PDF e grava o SHA-256. `commissioning_accept` registra o aceite ou a recusa com documento parcial, IP, dispositivo e o hash.
- **Manutenção** (`/manutencoes`): plano em rascunho até ter periodicidade e documento aprovado (`spec.approve` aprova). A aprovação agenda os equipamentos ativos do modelo. O worker avisa a equipe na antecedência do plano (padrão 15 dias) e quando atrasa (uma vez cada). `maintenance_record_register` exige resultado para todas as tarefas, fecha a ocorrência, grava peças e calcula a próxima.
- **Peças** (`/pecas`): catálogo, compatibilidade por modelo/firmware, trocas com lote, séries e custo.
- **Lembrete ao cliente**: pendente de modelo aprovado pela Meta (D-24).
