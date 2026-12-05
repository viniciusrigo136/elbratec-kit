# Runbook: reprocessar DLQ (fila de itens com falha)

Cada fila do worker tem uma DLQ (`<fila>_dlq`). Um item vai para lá depois de esgotar as tentativas, com o erro anexado.

1. **Ver o que há:** Integrações → Filas do worker (contagens). Para ler os erros (operador com acesso ao banco):
   ```sql
   select msg_id, enqueued_at, message ->> 'error' as erro from pgmq.q_<fila>_dlq order by msg_id limit 20;
   ```
2. **Corrigir a causa** antes de reprocessar (ex.: chave de IA inválida, ClamAV fora, arquivo corrompido). Reprocessar sem corrigir só devolve o item à DLQ.
3. **Reprocessar:** botão "Reprocessar" na linha da fila (até 50 itens por vez). Exige `integration.manage` **com MFA** e fica registrado nos eventos de segurança (`operacao_dlq`). O item volta à fila original sem o campo de erro.
4. Acompanhar a fila esvaziar e a DLQ não voltar a crescer.
5. Item que não deve ser reprocessado (ex.: mensagem de teste): removê-lo pelo SQL editor, registrando o motivo no registro do incidente:
   ```sql
   select pgmq.delete('<fila>_dlq', <msg_id>);
   ```
