# Roadmap e critérios de aceitação por fase

Fase atual: **Fase 7 — Homologação e produção**: preparação técnica concluída em 05/12/2026 (`docs/fases/FASE_7.md`); aguardando homologação real, decisões de negócio e go/no-go assinado. Fases 0 a 6 concluídas (ver `docs/fases/`).

Cada fase termina com: migrações revisáveis, testes verdes, docs atualizadas, relatório da fase em `docs/fases/FASE_N.md` (o que foi entregue, evidência de testes, o que ficou pendente e por quê).

## Fase 0 — Preparação (1–2 dias)

Monorepo pnpm/Turborepo, `apps/web`, `apps/worker`, `packages/*`, Supabase CLI inicializado, ESLint/Prettier, Vitest, Playwright, CI básico, `.env.example`, design tokens provisórios, layout base (sidebar, topo, tema claro/escuro), i18n pt-BR.
**Aceite:** `pnpm lint typecheck test build` e `supabase start` funcionam; CI verde; página de login renderiza.

## Fase 1 — Fundação (MVP manual)

Migrações 0001–0009: extensões, schemas, roles, RBAC, auditoria, clientes, catálogo, equipamentos, protocolos (contador, transições, RPCs), calendário/SLA básico, Storage + anexos. Auth com convites e MFA para papéis sensíveis. Telas: `/dashboard` (contagens reais), `/protocolos` (lista, filtros, detalhe com linha do tempo, mudança de status, upload de anexos), `/clientes`, `/produtos`, `/equipamentos` (histórico por série), `/usuarios`, `/configuracoes` (setores, calendário), `/auditoria`. Busca global por protocolo/série/telefone.
**Aceite:** CA-01, CA-15 (via portal ainda não, via API direta), RLS em todas as tabelas, transição inválida rejeitada, auditoria registra alterações, upload privado com signed URL, fluxo manual completo: cadastrar cliente → equipamento → abrir protocolo → anexar → mudar status → encerrar.

## Fase 2 — Conhecimento

Migrações 0010–0011. `/documentos` (upload, metadados, versões, status de processamento, aprovação, divergências), worker `docs_ingest` (extração, OCR quando necessário, chunks, embeddings, specs candidatas, discrepâncias), `search_chunks`, `/conhecimento` (artigos versionados, publicação), `/assistente-tecnico` (chat com fontes, filtros por modelo, perfil). Cadastro dos 14 documentos quando os arquivos forem fornecidos, com DV-01..04.
**Aceite:** CA-13, CA-14, CA-16 (documento); duplicado por hash não reprocessa; cliente não recupera trecho `tecnico`; resposta sem fonte → "sem informação validada".

## Fase 3 — Atendimento

Migrações 0013–0016 (implementado; ver `docs/fases/FASE_3.md`). Webhook WhatsApp, filas, outbox, adaptador Meta, `/atendimentos` (3 painéis; no navegador do celular, em abas; Realtime), assumir/devolver conversa, notas internas, sugestões da IA, orquestrador com ferramentas `ai_api`, triagem, pré-filtro de risco, identidade níveis 0–2, `/portal` (login OTP, meus equipamentos/protocolos, envio de evidências), `/integracoes` (status real), `/configuracoes/ia` (prompts, versões, avaliação).
**Aceite:** CA-02, CA-03, CA-08, CA-12, CA-15 (portal + storage), CA-16 (mensagem), CA-17; integração WhatsApp marcada `ativa` somente com número de homologação real conectado.

## Fase 4 — Diagnóstico

Migrações 0017–0018 (implementado; ver `docs/fases/FASE_4.md`). Construtor `/checklists` (versões, aprovação), motor de regras, templates AC/DC/POP-ECO-001, análise de evidências por visão, transcrição, quadros de vídeo, diagnóstico preliminar, relatório de triagem PDF.
**Aceite:** CA-04, CA-05, CA-06, CA-07, CA-09; versão nova não altera execuções antigas; relatório marcado preliminar.

## Fase 5 — Garantias e assistência

Migrações a partir de 0022 (0019–0021 usadas pelo pacote 4.1). Políticas de garantia, claims, pareceres assinados, decisões com alçada, fila "Decisões de hoje", SLA completo com escalonamento, `/assistencia`, `/rma`, `/visitas`, OS, `/tecnicos`, automações com histórico/pausa/limites.
**Aceite:** CA-10, CA-11, CA-19; IA não consegue decidir garantia (teste de privilégio); prazo legal intocado por mudanças de status.

## Fase 6 — Gestão de equipamentos e indicadores

Migrações a partir de 0025. `/comissionamentos` (com aceite e PDF), `/manutencoes` (planos, agenda, lembretes), `/pecas`, `/relatorios` e dashboard completo (definições de `GARANTIAS_E_SLA.md` §6), CSAT, recorrência por modelo/lote/firmware/região, ciclo caso → artigo (CA-18).
**Aceite:** CA-18; indicadores batem com consultas SQL de conferência; manutenção atrasada notifica.

## Fase 7 — Homologação e produção

Ver `TESTES_E_HOMOLOGACAO.md` §3. Documentação de implantação, runbooks (incidente, reprocessar DLQ, rotacionar segredo, restaurar backup), go/no-go.
**Aceite:** checklist de go/no-go assinado; **produção somente com aprovação expressa**.

## Paralelizável

Conteúdo (extração e aprovação de specs/checklists pelos técnicos) avança em paralelo desde a Fase 2; aprovação de templates WhatsApp pela Meta deve ser solicitada no início da Fase 3; revisão jurídica de garantia deve começar já na Fase 1.
