# Runbook: incidente

**Quando usar:** sistema fora do ar, atendimento parado, mensagens não saem, fila acumulando, suspeita de vazamento.

## 1. Primeiros 15 minutos

1. Nomear um responsável pelo incidente e abrir um registro (horário de início, sintoma, quem foi avisado).
2. **Segurança primeiro:** se houver risco a cliente (ex.: orientação errada da IA em caso de choque/fumaça), assumir as conversas afetadas na Central e **pausar a IA**: no servidor, esvaziar `ANTHROPIC_API_KEY` no `hml.env`/cofre e reiniciar o worker (`docker compose up -d worker`). Sem chave, a IA fica "não configurada" e toda conversa nova vai para atendentes (comportamento testado no CI); as sugestões internas também param. Prioridade crítica nunca é rebaixada.
3. Verificar **Integrações → Filas do worker**: último sinal do worker, fila mais antiga (> 2 min = acúmulo), DLQ.
4. Verificar o status do Supabase e do provedor de IA/WhatsApp.

## 2. Diagnóstico por sintoma

| Sintoma                                 | Onde olhar                                                   | Ação                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Worker sem sinal > 15 min               | `docker compose ps`, `docker compose logs worker --tail 200` | reiniciar o worker; se persistir, ver conexão com o banco (senha dos roles, rede)                       |
| Fila `inbound` acumulando               | logs do worker                                               | worker parado ou lento; reiniciar; conferir CPU/memória                                                 |
| Antivírus "erro" / arquivos retidos     | `docker compose logs clamav`                                 | reiniciar o ClamAV; arquivos retidos são reprocessados quando ele volta (nunca liberar sem verificação) |
| Mensagens com "falha de envio"          | Central (aviso visível), Integrações → WhatsApp              | token expirado/limite da Meta: renovar token (runbook de segredos)                                      |
| IA indisponível                         | Integrações → IA                                             | as conversas já vão para atendentes; nada a liberar                                                     |
| DLQ com itens                           | Integrações → Filas                                          | corrigir a causa e seguir o runbook "Reprocessar DLQ"                                                   |
| Suspeita de vazamento / acesso indevido | Usuários → Segurança e MFA (eventos), Auditoria              | revogar sessões/acessos, rotacionar segredos, avisar o encarregado de dados (LGPD)                      |

## 3. Encerramento

- Confirmar normalização (smoke test) e registrar causa, impacto (protocolos afetados), ações e prevenção.
- Incidente com dado pessoal: avaliar comunicação à ANPD e aos titulares com o jurídico (prazo legal).
