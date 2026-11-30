# Pacote 4.1 — Segurança e qualidade da IA (concluído em 30/11/2026)

Três itens prometidos nas Fases 1 e 4 e ainda não entregues, implementados antes da Fase 5: **MFA**, **antivírus e quarentena de anexos** e **sugestões e avaliação das respostas da IA** (com indicadores de qualidade). Tudo imposto no banco/worker, não só na tela.

## Banco

| Migração             | Conteúdo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0019 `security_mfa`  | permissões `security.manage` e `ai.review`; `security_settings` (papéis com MFA obrigatório — admin, gestor e responsável técnico fixos por CHECK —, limite de tentativas e janela de bloqueio); `security_events` (somente inserção); `mfa_recovery_requests` (dupla checagem); `private.has_permission` exige `aal2` dos papéis obrigatórios; `private.require_permission` exige `aal2` de qualquer pessoa em permissões sensíveis (`ELB_MFA_REQUIRED`); ganchos do Auth `password_verification_attempt` e `mfa_verification_attempt` (registro e bloqueio); cópia do log de auditoria do Auth (`jobs_api.security_audit_sync`); RPCs de status, política, recuperação e painel de membros |
| 0020 `file_scanning` | fila `file_scan`; bucket `quarantine` sem leitura; `upload_policies` por organização (imagem 15 MB, PDF 30 MB, vídeo 50 MB, áudio 16 MB, texto 2 MB — editáveis); `file_scans` (somente inserção); todo registro de anexo (equipe, portal, WhatsApp) vai para a quarentena; só `jobs_api.scan_result` libera para `evidence`; ameaça → retido, evento de segurança, notificação a `security.manage`, evento no protocolo; cliente e IA só veem arquivo `limpo`                                                                                                                                                                                                                               |
| 0021 `ai_quality`    | fila `ai_suggest`; prompt `sugestao_atendente`; `ai_suggestions` (geradas ao assumir, a cada mensagem do cliente sob atendimento humano — exceto risco — ou a pedido; uma em aberto por conversa); `ai_response_reviews` (somente inserção); `ai_improvements` (proposta → aprovada/rejeitada → aplicada); correções/orientações/soluções aprovadas viram artigo **em rascunho**; `ai_quality_metrics`                                                                                                                                                                                                                                                                                       |

## Worker

- `file_scan`: formato real pelos primeiros bytes, tamanho e formato pela política, conteúdo ativo em PDF, **ClamAV** (`clamd`, INSTREAM). Limpo → cópia para `evidence` e segue para a análise da IA. Sem antivírus → retido com motivo; Integrações mostra "Antivírus: não configurado".
- `security_audit`: copia logins, saídas e alterações de autenticador do log do Auth.
- `ai_suggest`: sugestão estruturada (Claude `claude-opus-5-5`), sem ferramentas de ação, documentos só das fontes aprovadas; alertas do validador; prioridade crítica nunca rebaixada.

## Telas

- **Código de verificação** (bloqueia o sistema para papéis obrigatórios até o `aal2`), **cadastro do autenticador**, **pedido de recuperação**; **Segurança da conta** (`/conta/seguranca`: autenticadores, reserva, eventos recentes).
- **Usuários → Segurança e MFA** (`/usuarios/seguranca`): papéis com MFA obrigatório, bloqueio por tentativas, recuperações pendentes (aprovar/rejeitar registrando a verificação de identidade), situação de MFA da equipe, formatos e tamanhos de arquivo, eventos de segurança.
- **Portal**: MFA opcional para o cliente; anexos mostram "em verificação"/"retido".
- **Central de atendimento**: painel "Sugestão da IA, visível só para a equipe" — usar e editar, rejeitar com motivo, nova sugestão, detalhes técnicos.
- **Configurações → IA → Avaliar respostas** (`/configuracoes/ia/avaliacoes`) e **Qualidade da IA** (`/configuracoes/ia/qualidade`): avaliação com as 10 classificações, resposta ideal, observações, documentos, propostas de melhoria, aprovação; indicadores. Melhorias aprovadas aparecem na configuração da IA e nos checklists.

Capturas em `docs/fases/capturas/fase4-1/`: `mfa-codigo.png`, `seguranca-admin.png`, `central-sugestoes.png`, `avaliacao-respostas.png`, `qualidade-ia.png`.

## Evidências (saída real em 30/11/2026, banco recriado na ordem do CI)

```
supabase test db                                   Files=17, Tests=215 — Result: PASS
  140_security_mfa (20)   sem aal2 nenhuma permissão; sensível exige aal2; bloqueio; recuperação com segunda pessoa
  150_file_scanning (17)  política; tudo em quarentena; ninguém lê a quarentena; infectado retido + notificação; limpo liberado
  160_ai_quality (21)     sugestão interna; nada enviado; usada/editada; cliente não vê; avaliação; melhoria em rascunho; ai_worker sem acesso
INTEGRATION=1 pnpm --filter @elbratec/worker test  41 passed (ClamAV real: PNG limpo liberado, EICAR retido, executável como JPEG suspeito)
pnpm test (ai)                                     25 passed
E2E_SUPABASE=1 pnpm e2e -- --trace off             29 passed, 13 skipped (casos só de computador/celular)
atendimento / ingestão de ponta a ponta            OK / OK (com MFA de demonstração)
pnpm build                                         Bundle verificado: nenhum segredo de servidor encontrado.
```

Fluxo real do Supabase Auth verificado: administrador só com senha → 0 permissões; após o código TOTP → 57; 5 senhas erradas → bloqueio com mensagem e evento registrado.

## Custos (antes de contratar)

| Item                                                   | Custo adicional                                                                                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| MFA TOTP (Supabase Auth)                               | nenhum: incluído em todos os planos                                                                                                |
| Ganchos de autenticação (bloqueio por tentativas)      | pode depender do plano do Supabase (D-19); sem eles vale o limite nativo do Supabase e os eventos seguem registrados               |
| ClamAV                                                 | sem licença (código aberto); precisa de cerca de 1 a 1,5 GB de RAM na máquina do worker para o banco de assinaturas oficial (D-20) |
| Antivírus em nuvem por API (alternativa não escolhida) | cobrança por verificação/mês e envio dos arquivos dos clientes a terceiros (LGPD)                                                  |
| Sugestões da IA                                        | consumo de tokens do provedor já configurado, uma chamada por sugestão                                                             |

## Pendente e por quê

- D-19: confirmar a disponibilidade dos ganchos de autenticação no plano Supabase escolhido (D-01).
- D-20: dimensionar a máquina do worker com ClamAV e `freshclam` (atualização de assinaturas) em homologação. Localmente e no CI o `clamd` roda com uma assinatura de teste (EICAR), sem acesso ao banco oficial.
- Vídeo e áudio passam pelo antivírus e pela checagem de formato, mas a análise de conteúdo por IA continua "não configurada" (D-17).
