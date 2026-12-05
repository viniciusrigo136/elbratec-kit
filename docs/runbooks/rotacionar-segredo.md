# Runbook: rotacionar segredo

**Quando:** rotina (sugestão: a cada 90 dias), saída de pessoa com acesso, suspeita de vazamento (imediato).

| Segredo                                              | Onde fica                                  | Como rotacionar                                                                                 | Depois                                 |
| ---------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------- |
| Senha `ai_worker` / `job_worker`                     | Banco (role) + `hml.env`/cofre do servidor | `alter role ai_worker password '<nova>';` no SQL editor; atualizar `DATABASE_URL_*` no servidor | reiniciar o worker; smoke test         |
| `SUPABASE_SECRET_KEY` (só Storage do worker)         | Supabase → API keys + servidor             | criar nova chave secreta, atualizar o servidor, revogar a antiga                                | reiniciar o worker                     |
| `WHATSAPP_ACCESS_TOKEN`                              | Meta Business + servidor                   | gerar token do usuário de sistema; atualizar o servidor                                         | testar envio pelo número de TESTE      |
| `WHATSAPP_APP_SECRET` / `VERIFY_TOKEN`               | Meta App + secrets da Edge Function        | redefinir no app da Meta e em Edge Functions → Secrets                                          | refazer a verificação do webhook (GET) |
| Chaves de IA (`ANTHROPIC_API_KEY`, embeddings)       | Console do provedor + servidor             | criar nova, atualizar, revogar a antiga                                                         | Integrações deve voltar a "ativa"      |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` (CI) | GitHub → Environments                      | gerar novos e substituir nos dois ambientes                                                     | próxima implantação usa os novos       |
| Senha do banco (postgres)                            | Supabase → Database                        | redefinir; atualizar o secret do CI                                                             | —                                      |

Regras: nunca colar segredo em chat, ticket ou log; nunca em `apps/web`; registrar a rotação (data, quem, motivo) no registro de operações.
