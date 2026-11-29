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
