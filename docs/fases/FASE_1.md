# Fase 1 — Fundação (concluída em 29/11/2026)

Fluxo manual funcional, com persistência real no Supabase: cadastrar cliente → cadastrar equipamento e vincular titular → abrir protocolo (número gerado pelo banco) → anexar arquivo privado → mudar status, prioridade e responsável → anotar → encerrar. Tudo auditado.

## Banco (supabase/migrations)

| Migração                   | Conteúdo                                                                                                                                                                                                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0001 `extensions_schemas`  | pgcrypto, citext, pg_trgm, unaccent; schemas `private`, `ai_api`, `jobs_api`; roles `ai_worker` e `job_worker` sem senha e sem acesso a tabelas                                                                                                                                                     |
| 0002 `org_identity_rbac`   | organizações, setores, perfis (criados por trigger no cadastro do Auth), papéis, permissões, vínculos, setores do membro, alçadas; helpers `has_permission`, `is_member`; RPCs de membros                                                                                                           |
| 0003 `audit`               | `private.audit_events` por trigger; leitura só por `audit_list` com `audit.read`; hash de documento nunca entra                                                                                                                                                                                     |
| 0004 `customers`           | clientes (documento só como hash HMAC + 4 últimos dígitos), contatos (telefone E.164 único por organização), acesso do portal, consentimentos; `customer_create`                                                                                                                                    |
| 0005 `catalog`             | fabricantes, modelos (potência só quando validada), especificações versionadas com aprovação por `spec.approve`                                                                                                                                                                                     |
| 0006 `equipment`           | equipamentos (Split pai/filhos, ID OCPP único), titularidade com histórico (`equipment_assign`), histórico de firmware automático, documentos de venda                                                                                                                                              |
| 0007 `tickets`             | contador atômico de protocolo, 20 status, máquina de estados (tabela), protocolos, eventos imutáveis, atribuições, relações; RPCs `ticket_open`, `ticket_change_status`, `ticket_set_priority`, `ticket_assign`, `ticket_update_details`, `ticket_add_note`, `ticket_link`; escrita direta revogada |
| 0008 `sla_calendar`        | calendário útil, políticas de SLA versionadas, prazos internos e legais (legal não pausa nem muda de data), cálculo em horas úteis e "mesmo dia útil" com corte; contagem a partir da primeira manifestação                                                                                         |
| 0009 `storage_attachments` | buckets privados `evidence`, `documents`, `reports`, `quarantine` e público `branding`; anexos com caminho definido pelo servidor; políticas de Storage por permissão de protocolo                                                                                                                  |
| 0010 `rbac_catalog_search` | 55 permissões, 6 papéis com a matriz de `PERMISSOES_E_SEGURANCA.md`, busca global, resumo do painel, diretório da equipe                                                                                                                                                                            |

## Telas

Painel (números reais, "Decisões de hoje", críticos em aberto) · Protocolos (lista com filtros e paginação no servidor; detalhe com linha do tempo em barramento a partir dos eventos, prazos, cliente, equipamento, anexos; mudança de status só com as transições permitidas ao perfil; prioridade com trava de crítico; atribuição; anotação) · Novo protocolo (preserva data da primeira manifestação) · Clientes (lista, cadastro, detalhe, contatos) · Equipamentos (lista, cadastro, detalhe com histórico, troca de titular, conjunto Split) · Produtos e modelos · Usuários e permissões (papéis, setores, ativar/desativar, convite) · Configurações (setores, calendário e feriados, metas de SLA versionadas) · Auditoria · Busca global no banco (Ctrl K).

## Evidências (saída real em 29/11/2026)

```
supabase test db                Files=8, Tests=42 — Result: PASS
protocolo-concorrente.mjs 50    {"total":50,"ok":50,"unicos":50,"erros":0}  (duas sessões em paralelo, via API)
pnpm lint / typecheck / test    verdes (shared 12, web 8, worker 4 testes)
pnpm build                      Bundle verificado: nenhum segredo de servidor encontrado.
E2E_SUPABASE=1 pnpm e2e         15 passed, 5 skipped (desktop e celular)
```

Capturas em `docs/fases/capturas/fase1/`.

## Critérios de aceitação

| Critério                                                            | Resultado                                                                                                 |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| CA-01 protocolos únicos sob concorrência                            | **Atendido** (pgTAP + 50 aberturas simultâneas pela API)                                                  |
| CA-15 cliente não acessa protocolo/arquivo de outro (API e Storage) | **Atendido** no banco (pgTAP: tabela, eventos, cadastro e objeto do Storage). Portal do cliente na Fase 3 |
| RLS em todas as tabelas                                             | **Atendido** (teste falha se alguma tabela de `public` estiver sem RLS)                                   |
| Transição inválida rejeitada                                        | **Atendido**                                                                                              |
| Auditoria registra alterações com autor                             | **Atendido**                                                                                              |
| Upload privado com link temporário                                  | **Atendido** (link de 5 minutos; caminho controlado pelo servidor)                                        |
| Fluxo manual completo                                               | **Atendido** (E2E e roteiro no navegador)                                                                 |

## O que NÃO foi verificado aqui (e por quê)

- **Função de convite `invite-user`**: código pronto e ligado à tela, mas **não executou neste ambiente**. O runtime de Edge Functions da sessão não confia no certificado do proxy de rede e não baixa dependências. Validar na máquina de desenvolvimento ou em homologação: `pnpm exec supabase functions serve` e convidar pela tela de usuários. Para e-mails de convite, configure SMTP no Supabase.
- **Antivírus de anexos**: entra na Fase 4. Até lá os arquivos aparecem como "Ainda não verificado por antivírus".

## Hipóteses registradas (editáveis em Configurações)

- Calendário seg–sex 08:00–18:00, corte 16:00, feriados nacionais 2026–2027 incluindo carnaval e Corpus Christi (pontos facultativos: revisar).
- Metas: análise humana em 120 min úteis (crítico: 30 min corridos); decisão no mesmo dia útil. A meta de "resposta inicial imediata" entra com a IA na Fase 3.
- Alçadas zeradas para gestor e responsável técnico até a empresa definir valores.

## Como rodar localmente

```bash
pnpm install
pnpm db:start        # Docker precisa estar aberto
pnpm db:reset        # migrações + dados de demonstração
pnpm env:local       # cria .env.local com URL e chave PÚBLICA locais
pnpm dev             # http://localhost:5173
```

Usuários de demonstração (senha `Elbratec@demo1`): admin@, gestor@, tecnica@, tecnico@, atendente@, cliente.a@ e cliente.b@demo.elbratec.local.
