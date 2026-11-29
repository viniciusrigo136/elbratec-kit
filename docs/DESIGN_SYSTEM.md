# Design system Elbratec

Aprovado em 29/11/2026 (rodada de decisões Q1–Q8). Guia vivo, fora de produção, em `/design`; central de referência com dados de demonstração em `/design/atendimentos`.

## 1. Princípios

1. **Linguagem do mundo elétrico.** Os números de protocolo e de série aparecem como plaquetas gravadas de quadro elétrico, e a linha do tempo do protocolo é desenhada como um barramento com bornes. Só esses dois elementos carregam a assinatura visual. O resto da interface fica sóbrio.
2. **Estrutura é informação.** Borda esquerda da conversa = prioridade. Cor âmbar = depende do cliente. Vermelho = risco elétrico. Nenhuma cor é decorativa.
3. **Denso, alinhado à esquerda, legível.** Ferramenta de trabalho para o dia todo: tabelas e listas de verdade, nada de cards repetidos.
4. **Movimento só quando responde a uma ação** (ver `FRONTEND.md` §3).
5. **Web e responsivo.** Equipe interna prioriza o navegador do computador. Clientes, técnicos e instaladores priorizam o navegador do celular, com alvos de toque de 48px (`Button size="lg"`). Sem app nativo nem PWA (ADR-017).

## 2. Identidade centralizada

Tudo o que é marca fica em `packages/brand`:

| Arquivo                         | Conteúdo                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `packages/brand/src/tokens.css` | Cores, tipografia, raios, sombras, movimento; temas claro e escuro               |
| `packages/brand/src/index.ts`   | Nome, nome do produto, caminho do logo, cores em hex (para PDF e e-mail), fontes |

**Para aplicar a logomarca oficial:** coloque os arquivos em `apps/web/public/brand/` e defina `brand.logo.light`/`brand.logo.dark`. O componente `Wordmark` passa a exibir o logo em todas as telas. **Para trocar o verde:** altere `--brand*` em `tokens.css` e `colors` em `index.ts`. Nenhum componente usa hex direto.

## 3. Cores

Base exigida pela especificação (§4): verde institucional, branco, preto e cinzas. Âmbar e vermelho são **somente estados**.

| Token                            | Claro                 | Escuro                | Uso                                        |
| -------------------------------- | --------------------- | --------------------- | ------------------------------------------ |
| `--brand`                        | `#127A4E`             | `#3FAE7A`             | Ações principais, "energizado", OK         |
| `--nav-bg`                       | `#0C5A39`             | `#06301F`             | Superfície da navegação lateral            |
| `--surface` / `--surface-sunken` | `#FFFFFF` / `#F3F5F4` | `#000000` / `#0D100F` | Fundo / áreas rebaixadas (chat, plaquetas) |
| `--line` / `--line-strong`       | `#DDE2E0` / `#C3CAC7` | `#262D2A` / `#39423E` | Divisórias / bordas de controles           |
| `--text` / `--text-muted`        | `#000000` / `#5A625F` | `#FFFFFF` / `#A7B0AC` | Texto                                      |
| `--attention`                    | `#9A6700`             | `#F0B429`             | Pendência do cliente                       |
| `--critical`                     | `#C8102E`             | `#FF5A6E`             | Risco elétrico, falha de envio             |

Contraste: branco sobre `#127A4E` ≈ 5,4:1 (AA). Textos secundários atendem AA sobre as superfícies.

## 4. Tipografia

| Família                               | Papel                                                     |
| ------------------------------------- | --------------------------------------------------------- |
| Archivo (variável, eixo de largura)   | Títulos e plaquetas; largura 72–88% para lembrar gravação |
| Atkinson Hyperlegible Next (variável) | Texto corrido e dados; distingue 0/O e 1/l/I              |

Fontes empacotadas com `@fontsource-variable` (sem CDN externo). Escala: 12, 14, 16, 18, 21, 24, 36 px. Numerais tabulares (`.tabular`) em protocolos, séries, horários e contagens. Sem caixa alta em rótulos.

## 5. Componentes base (`apps/web/src/components/ui`)

| Componente     | Uso                                                                                   |
| -------------- | ------------------------------------------------------------------------------------- |
| `Plate`        | Protocolo (`ELB`/`RMA`/`OS`) e número de série. Rótulo acessível com o valor completo |
| `Busbar`       | Linha do tempo do protocolo. Estados: `done`, `current`, `next`, `critical`           |
| `PriorityMark` | Prioridade (ponto + texto). `PRIORITY_EDGE` dá a borda esquerda das listas            |
| `Button`       | `primary`, `secondary`, `quiet`, `danger`; tamanhos `sm`, `md`, `lg` (48px)           |
| `EmptyState`   | Estado vazio que diz o que fazer em seguida                                           |

Raios: controles 6px, painéis 10px, plaquetas 3px. Sombra apenas em camadas flutuantes (menus, diálogos).

## 6. Central de atendimento (tela de referência)

- **Computador (≥1280px):** lista (340px), chat (flexível), contexto (380px).
- **Telas menores:** as três áreas em abas: Conversas, Chat, Contexto.
- **Lista:** críticas primeiro, depois por recência; filtros Todas, Com humano, Com IA, Críticas; busca por nome ou protocolo.
- **Chat:** faixa de estado de controle (IA conduzindo ou atendimento humano); mensagens do cliente, da IA (verde claro) e de humanos (preto); notas internas tracejadas; sugestão interna da IA quando um humano está no controle; campo de resposta bloqueado enquanto a IA conduz.
- **Contexto:** protocolo, prazos, linha do tempo, cliente com nível de identidade, equipamento, checklist, evidências, diagnóstico preliminar da IA e ações. Decisão de garantia não aparece aqui, só no painel técnico com alçada.

## 7. Escrita na interface

Português do Brasil, frases curtas, voz ativa. Botões dizem o que acontece ("Assumir conversa", "Devolver à IA"). Erros dizem o que houve e como resolver, sem pedir desculpas. Estados vazios convidam à próxima ação.
