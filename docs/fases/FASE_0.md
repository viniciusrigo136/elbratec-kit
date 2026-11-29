# Fase 0 — Preparação (concluída em 29/11/2026)

## Decisões aprovadas pelo cliente (rodada Q1–Q8)

| #   | Decisão                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Construir a Fase 0 de verdade, com estrutura definitiva, e apresentar capturas para aprovação                                               |
| Q2  | Tema claro, navegação lateral verde, plaquetas para protocolo e série, linha do tempo em barramento; manter tema escuro                     |
| Q3  | Verde provisório `#127A4E` e nome Elbratec; identidade centralizada em `packages/brand`                                                     |
| Q4  | Vite + React + TypeScript; Supabase como banco e backend                                                                                    |
| Q5  | Animações só quando funcionais                                                                                                              |
| Q6  | Central de atendimento como primeira tela de referência                                                                                     |
| Q7  | Equipe interna no navegador do computador; clientes, técnicos e instaladores no navegador do celular; somente web, sem app nativo e sem PWA |
| Q8  | Repositório privado no GitHub; nenhuma credencial no código                                                                                 |

## Entregue

- Monorepo pnpm + Turborepo: `apps/web`, `apps/worker`, `packages/brand`, `packages/shared`, `packages/db-types`.
- `supabase/` inicializado (`config.toml` com cadastro aberto desligado, MFA TOTP ligado, URLs locais na porta 5173), `seed.sql` sem dados de negócio.
- **packages/brand:** tokens de cor, tipo, raio e movimento em temas claro e escuro; dados da marca para PDF/e-mail; lugar único para trocar logo e cores.
- **packages/shared:** vocabulário de domínio (20 status, prioridades, classificações, setores, modos de controle, resultados de checklist), validação/segmentação de protocolo, normalização e máscara de telefone.
- **apps/web:**
  - layout com navegação lateral verde (gaveta no celular), barra superior, busca global (Ctrl K) que reconhece protocolos e telefones, tema claro/escuro/sistema sem flash;
  - login com Supabase Auth (aviso claro quando não configurado) e proteção das rotas internas;
  - todas as rotas da especificação; módulos ainda não construídos mostram o que fazem e em que fase chegam;
  - **central de atendimento** completa como componentes (lista, chat, contexto; abas no celular), usada na vitrine `/design/atendimentos` com dados de demonstração. A rota real `/atendimentos` mostra o estado vazio verdadeiro até a Fase 3;
  - componentes `Plate`, `Busbar`, `PriorityMark`, `Button`, `EmptyState`; guia vivo em `/design`;
  - verificação no build que impede segredos no bundle.
- **apps/worker:** configuração validada, logger JSON que remove segredos e mascara telefones, contrato de consumidor de fila (pgmq) e registro de filas vazio.
- CI no GitHub Actions: formatação, lint, tipos, testes, build e E2E.
- Documentação nova: `docs/DESIGN_SYSTEM.md`, `docs/FRONTEND.md`; atualizadas: `ARQUITETURA.md`, `ROADMAP.md`, `DECISOES_E_PENDENCIAS.md`, `CLAUDE.md`, `README.md`.

## Evidências (saída real em 29/11/2026)

```
pnpm lint       Tasks: 4 successful, 4 total
pnpm typecheck  Tasks: 5 successful, 5 total
pnpm test       Tasks: 3 successful (shared 12 testes, web 6 testes, worker 4 testes)
pnpm build      Tasks: 2 successful; "Bundle verificado: nenhum segredo de servidor encontrado."
pnpm e2e        10 passed, 2 skipped (desktop 1440×900 e celular Pixel 7)
```

Capturas em `docs/fases/capturas/`: central (claro, escuro, conversa assumida), celular (chat e contexto), login e design system.

## Critérios de aceitação da Fase 0

| Critério                                   | Resultado                                                                                                                                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint typecheck test build` funcionam | Atendido                                                                                                                                                                                                 |
| `supabase start` funciona                  | **Não verificado neste ambiente**: o Docker não está em execução no container da sessão. `supabase init` concluído e CLI instalado (2.122.1). Verificar na máquina de desenvolvimento ou no CI da Fase 1 |
| CI verde                                   | Workflow criado; resultado visível após o primeiro push no GitHub                                                                                                                                        |
| Página de login renderiza                  | Atendido (captura `login.png`, teste E2E)                                                                                                                                                                |

## Pendências e observações

- Logomarca oficial e verde definitivo (D-08). Trocar em `packages/brand`.
- `packages/ai` (adaptadores de IA) será criado na Fase 2, quando houver a primeira implementação real; a pasta não foi criada vazia para não manter código provisório.
- Painel (`/dashboard`) e demais módulos da Fase 1 dependem das migrações; a rota já existe.
- O script de E2E usa `vite preview`; rode `pnpm build` antes de `pnpm e2e` localmente.
