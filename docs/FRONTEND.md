# Padrões de frontend (apps/web)

Stack aprovada (Q4): Vite 7 + React 19 + TypeScript strict, Tailwind CSS 4 lendo os tokens de `packages/brand`, Radix UI para acessibilidade, TanStack Router e TanStack Query, Motion para animações funcionais, Supabase como backend.

## 1. Estrutura

```
apps/web/src/
  app/            router.tsx, providers.tsx, modules.ts (mapa único de módulos), layout/
  components/ui/  componentes do design system
  features/       um diretório por domínio (auth, atendimentos, portal, modules, design-preview)
  lib/            env (zod), supabase (chave pública), format (fuso São Paulo), theme
  styles/app.css  Tailwind + tokens
  test/           configuração de testes
```

- **Novas telas** entram em `features/<dominio>/` e substituem a `ModulePage` da rota correspondente em `app/router.tsx`.
- **Menu, busca global e rotas** saem de `app/modules.ts`. Um módulo novo é declarado ali uma única vez.
- **Modelos de visão** (`features/*/types.ts`) isolam os componentes da origem dos dados. Os hooks de dados (TanStack Query + Supabase) preenchem esses modelos.
- **Dados de demonstração** só em `features/design-preview/`, com rota bloqueada em produção (`VITE_APP_ENV=production`).

## 2. Desempenho (regras da Vercel aplicadas a SPA)

| Regra                  | Como aplicamos                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Eliminar cascatas      | Consultas independentes em paralelo; `defaultPreload: 'intent'` no router faz prefetch ao passar o mouse ou focar um link          |
| Sem barrel imports     | Importar de caminhos diretos; nada de `index.ts` reexportando bibliotecas grandes                                                  |
| Carregar sob demanda   | Telas pesadas e a vitrine via `lazy()`; recursos do Motion via `LazyMotion` assíncrono                                             |
| Pacotes de bibliotecas | `react`, `supabase`, `tanstack`, `ui` em chunks próprios (cache entre deploys)                                                     |
| Re-renderizações       | `useDeferredValue` em buscas; estado derivado no render; `memo` em linhas de lista; nunca componente definido dentro de componente |
| Listas longas          | `.cv-auto` (`content-visibility: auto`); virtualização quando passar de centenas de itens                                          |
| Sem flash de tema      | Script inline em `index.html` aplica o tema antes da pintura                                                                       |
| Dados do servidor      | TanStack Query (cache, deduplicação, `staleTime` 30s); invalidação por Realtime a partir da Fase 3                                 |

## 3. Animação (Motion)

- `LazyMotion` (recursos carregados sob demanda, `strict`) + componentes `m.*` de `motion/react-m`. Importar de `motion/react`, nunca de `framer-motion`.
- `MotionConfig reducedMotion="user"` + CSS `prefers-reduced-motion` respeitam a preferência do sistema.
- **Animamos somente** respostas a ações e mudanças de estado: troca do controle da conversa (IA ↔ humano), mensagem nova entrando, reordenação da fila quando a prioridade muda (`layout`).
- **Único movimento chamativo:** o ícone do alerta de risco elétrico, uma vez.
- Sem fade-in de página, sem hover animado em listas. Só `transform` e `opacity`; durações de 180–220ms, molas com stiffness 300–400.

## 4. Acessibilidade

Navegação completa por teclado, foco visível (`--focus`), link "Pular para o conteúdo", rótulos em pt-BR, `role="status"` e `role="alert"` para mudanças de estado, plaquetas com nome acessível completo, contraste AA, alvos de 48px em telas de campo e portal.

## 5. Segurança no navegador

Só a chave **publicável** do Supabase chega ao navegador (`VITE_*`). O build falha se encontrar valores de segredos no bundle (`scripts/check-bundle-secrets.mjs`). Toda autorização é imposta por RLS; o frontend nunca decide permissões sozinho.

## 6. Testes

- Unitários e componentes: Vitest + Testing Library (`*.test.tsx`).
- Ponta a ponta: Playwright em `apps/web/e2e`, projetos desktop (1440×900) e celular (Pixel 7). Rodar com `pnpm e2e -- --trace off`.
