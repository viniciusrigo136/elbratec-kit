# Produto — Central Inteligente de Pós-Venda Elbratec

## 1. Problema

A operação de pós-venda depende dos sócios para responder dúvidas recorrentes e decidir casos técnicos. O conhecimento está em manuais, datasheets e experiência de campo dispersos. Isso impede escala nacional.

## 2. Objetivo

Uma central operacional que:

1. Atende clientes, operadores, instaladores e técnicos pelo **WhatsApp** e pelo **portal**, sem exigir conta do cliente.
2. Resolve com IA dúvidas e falhas simples com **fontes rastreáveis**.
3. Prepara casos complexos (relatório, evidências, checklist executado, hipóteses) para **decisão humana no mesmo dia útil** (meta interna).
4. Registra tudo como histórico oficial por protocolo e por número de série.
5. Transforma casos resolvidos em conhecimento validado.

## 3. Escopo por prioridade

| Prioridade | Setor                                                        | Observação                                         |
| ---------- | ------------------------------------------------------------ | -------------------------------------------------- |
| P1         | EcoCharge AC e DC/Split                                      | Manuais identificados (14 documentos); POP-ECO-001 |
| P1         | Solar (WEG, Solis, DEYE, outras)                             | Documentação a ser carregada                       |
| P2         | BESS                                                         | Arquitetura pronta; conteúdo pendente              |
| P3         | Projetos, laudos, medições, entradas de energia, subestações | Triagem, coleta de dados e encaminhamento          |

## 3.1 Plataforma

Sistema **web**, usado no navegador. Equipe interna e portal do cliente na mesma aplicação web, com layout responsivo para telas de computador e de celular. Não há app nativo nem app instalável (ADR-017). Clientes podem ser atendidos inteiramente pelo WhatsApp, sem acessar o portal.

## 4. Personas

Administrador geral · Gestor de pós-venda · Responsável técnico · Técnico/instalador autorizado · Atendente · Cliente/operador. Ver `PERMISSOES_E_SEGURANCA.md`.

## 5. Módulos e rotas

| Módulo                 | Rota                                        | Fase                      |
| ---------------------- | ------------------------------------------- | ------------------------- |
| Dashboard              | `/dashboard`                                | 1 (básico) → 6 (completo) |
| Central de atendimento | `/atendimentos`                             | 3                         |
| Protocolos             | `/protocolos`                               | 1                         |
| Clientes               | `/clientes`                                 | 1                         |
| Produtos e modelos     | `/produtos`                                 | 1                         |
| Equipamentos           | `/equipamentos`                             | 1                         |
| Documentos             | `/documentos`                               | 2                         |
| Conhecimento           | `/conhecimento`                             | 2                         |
| Assistente técnico     | `/assistente-tecnico`                       | 2                         |
| Checklists             | `/checklists`                               | 4                         |
| Garantias              | `/garantias`                                | 5                         |
| Assistência técnica    | `/assistencia`                              | 5                         |
| Visitas e RMA          | `/visitas`, `/rma`                          | 5                         |
| Técnicos e peças       | `/tecnicos`, `/pecas`                       | 5/6                       |
| Comissionamentos       | `/comissionamentos`                         | 6                         |
| Manutenções            | `/manutencoes`                              | 6                         |
| Relatórios             | `/relatorios`                               | 4 → 6                     |
| IA e automações        | `/configuracoes/ia`, `/automacoes`          | 3 → 5                     |
| Integrações            | `/integracoes`                              | 3                         |
| Administração          | `/usuarios`, `/configuracoes`, `/auditoria` | 1                         |
| Portal do cliente      | `/portal`                                   | 3                         |

Central de atendimento: 3 painéis (lista/filtros · chat com mídia · contexto com cliente, equipamento, protocolo, checklist, evidências, ações). Em celular: abas.

Painel técnico (`/assistencia/:protocolo`, spec §16): **em uma única tela** toda a conversa, dados do equipamento, checklist executado, fotos ampliáveis, relatório de triagem, documentos de referência, histórico e prazos; registro de decisão (autor, horário, justificativa) e notificação ao cliente conforme autorização. Caso crítico abre o painel sem exigir checklist completo.

## 6. Identidade visual

Verde institucional, branco, preto e cinzas; modo claro/escuro; navegação lateral; busca global (Ctrl/Cmd+K) por protocolo, série, cliente, telefone. **Logomarca e cores exatas pendentes** — usar tokens CSS (`--brand-500` etc.) com valores provisórios e um wordmark textual "Elbratec" até receber o arquivo oficial. Não criar logomarca.

## 7. Métricas de sucesso (definições em `GARANTIAS_E_SLA.md` §6)

- % de atendimentos resolvidos pela IA **com confirmação do cliente** (transferência ou abandono não contam).
- % de casos com decisão de próximo passo no mesmo dia útil.
- Tempo até primeira resposta; tempo até parecer humano; tempo até resolução.
- Recorrência por modelo/série/lote/firmware/região.
- CSAT pós-atendimento.

## 8. Fora do escopo do MVP

Servidor OCPP completo; comandos remotos a carregadores; treinamento de modelos com dados de clientes; emissão fiscal; ERP. Interfaces ficam preparadas (adaptadores).
