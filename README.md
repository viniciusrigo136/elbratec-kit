# Central Inteligente de Pós-Venda Elbratec

Plataforma de pós-venda do Grupo Elbratec (Elbratec EcoCharge, Solar, BESS e serviços elétricos): atendimento multicanal com IA, protocolos, evidências, checklists de diagnóstico, garantias, RMA, comissionamento, manutenção e base de conhecimento com RAG.

> **Estado atual:** Fase 0 concluída (estrutura, design system, layout, login, central de atendimento como componentes). Próxima: Fase 1, Fundação. Relatório em [`docs/fases/FASE_0.md`](docs/fases/FASE_0.md); prompts das próximas fases em [`PROMPTS_CLAUDE_CODE.md`](PROMPTS_CLAUDE_CODE.md).

## Stack

- **Backend:** Supabase (PostgreSQL 15+, Auth, Storage, Realtime, Edge Functions, pgvector, pgmq, pg_cron, pg_net).
- **Web:** React + TypeScript + Vite + Tailwind + shadcn/ui (Radix) + TanStack Query/Router.
- **Worker:** Node.js 22 + TypeScript (container), consome filas pgmq: IA, mídia, documentos, outbox, PDF.
- **IA:** camada de provedores configurável (texto, visão, embeddings, transcrição).
- **WhatsApp:** WhatsApp Business Cloud API (Meta) via adaptador.

## Estrutura

```
apps/web/                 Sistema web (equipe interna + portal do cliente /portal)
apps/worker/              Worker de filas (IA, mídia, documentos, outbox, relatórios)
packages/brand/           Identidade visual centralizada (cores, fontes, logo)
packages/shared/          Vocabulário de domínio, protocolo, telefone
packages/db-types/        Tipos gerados do Supabase
packages/ai/              Adaptadores de provedores de IA (Fase 2)
supabase/migrations/      Migrações SQL versionadas
supabase/functions/       Edge Functions (webhooks, signed URLs, endpoints leves)
supabase/tests/           Testes pgTAP (RLS, RPCs, concorrência)
supabase/seed.sql         Dados de DEMONSTRAÇÃO (nunca em produção)
docs/                     Documentação de referência
prompts/                  Prompts versionados de referência (fonte para ai_prompt_versions)
evals/                    Casos de avaliação de regressão da IA
material-original/        Especificação original (somente leitura)
```

## Primeiros passos (local)

Pré-requisitos: Node 22, pnpm 9 (`corepack enable`), Docker (para o Supabase local). O Supabase CLI vem como dependência do projeto (`pnpm exec supabase`).

```bash
pnpm install
cp .env.example .env.local
pnpm exec supabase start
pnpm exec supabase db reset
pnpm gen:types
pnpm dev            # http://localhost:5173 (vitrine de design em /design)
```

Configuração de ambientes (dev/homologação/produção), Supabase e WhatsApp: `docs/INTEGRACOES.md` e `docs/TESTES_E_HOMOLOGACAO.md`.
