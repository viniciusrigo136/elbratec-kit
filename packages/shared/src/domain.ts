/**
 * Vocabulário de domínio compartilhado (web, worker).
 * Espelha docs/REGRAS_DE_NEGOCIO.md. O banco (Fase 1) é a fonte de verdade das regras;
 * a migração de tickets terá teste que confere paridade com estas listas.
 */

export const TICKET_STATUSES = [
  'novo',
  'em_atendimento_ia',
  'atendimento_humano',
  'aguardando_identificacao',
  'aguardando_evidencias',
  'aguardando_teste_cliente',
  'aguardando_teste_tecnico',
  'evidencias_em_analise',
  'aguardando_parecer_tecnico',
  'em_analise_garantia',
  'aguardando_visita',
  'aguardando_peca',
  'aguardando_retorno',
  'em_reparo',
  'em_substituicao',
  'em_teste_final',
  'aguardando_confirmacao',
  'resolvido',
  'encerrado',
  'reaberto',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  novo: 'Novo',
  em_atendimento_ia: 'Em atendimento IA',
  atendimento_humano: 'Atendimento humano',
  aguardando_identificacao: 'Aguardando identificação',
  aguardando_evidencias: 'Aguardando evidências',
  aguardando_teste_cliente: 'Aguardando teste do cliente',
  aguardando_teste_tecnico: 'Aguardando teste técnico',
  evidencias_em_analise: 'Evidências em análise',
  aguardando_parecer_tecnico: 'Aguardando parecer técnico',
  em_analise_garantia: 'Em análise de garantia',
  aguardando_visita: 'Aguardando visita',
  aguardando_peca: 'Aguardando peça',
  aguardando_retorno: 'Aguardando retorno',
  em_reparo: 'Em reparo',
  em_substituicao: 'Em substituição',
  em_teste_final: 'Em teste final',
  aguardando_confirmacao: 'Aguardando confirmação',
  resolvido: 'Resolvido',
  encerrado: 'Encerrado',
  reaberto: 'Reaberto',
};

/** Status em que a próxima ação depende do cliente (pendência). */
export const STATUSES_WAITING_CUSTOMER: ReadonlySet<TicketStatus> = new Set([
  'aguardando_identificacao',
  'aguardando_evidencias',
  'aguardando_teste_cliente',
  'aguardando_confirmacao',
]);

export const FINAL_STATUSES: ReadonlySet<TicketStatus> = new Set(['resolvido', 'encerrado']);

export const PRIORITIES = ['critica', 'alta', 'normal', 'baixa'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = {
  critica: 'Crítica',
  alta: 'Alta',
  normal: 'Normal',
  baixa: 'Baixa',
};
/** Ordem de atendimento: menor = mais urgente. */
export const PRIORITY_RANK: Record<Priority, number> = { critica: 0, alta: 1, normal: 2, baixa: 3 };

export const CLASSIFICATIONS = ['SUP', 'GAR', 'INS', 'MAN', 'RMA', 'COM', 'INF'] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];
export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  SUP: 'Suporte',
  GAR: 'Garantia',
  INS: 'Instalação',
  MAN: 'Manutenção',
  RMA: 'Retorno/reparo',
  COM: 'Comercial',
  INF: 'Informações',
};

export const DEPARTMENTS = [
  'solar',
  'ecocharge',
  'bess',
  'projetos',
  'laudos',
  'medicoes',
  'suporte_tecnico',
  'outros',
] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const DEPARTMENT_LABEL: Record<Department, string> = {
  solar: 'Energia Solar',
  ecocharge: 'EcoCharge',
  bess: 'BESS e armazenamento',
  projetos: 'Projetos e instalações',
  laudos: 'Laudos técnicos',
  medicoes: 'Análises e medições',
  suporte_tecnico: 'Suporte a técnicos',
  outros: 'Outros assuntos',
};

export const CONTROL_MODES = ['ai', 'human', 'paused'] as const;
export type ControlMode = (typeof CONTROL_MODES)[number];

export const MESSAGE_AUTHORS = ['customer', 'ai', 'human', 'system'] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];

export const CHECKLIST_RESULTS = [
  'aprovado',
  'reprovado',
  'pendente',
  'nao_realizado',
  'nao_aplicavel',
  'evidencia_insuficiente',
  'inseguro',
] as const;
export type ChecklistResult = (typeof CHECKLIST_RESULTS)[number];
export const CHECKLIST_RESULT_LABEL: Record<ChecklistResult, string> = {
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  pendente: 'Pendente',
  nao_realizado: 'Não realizado',
  nao_aplicavel: 'Não aplicável',
  evidencia_insuficiente: 'Evidência insuficiente',
  inseguro: 'Não pode ser realizado com segurança',
};

export const IDENTITY_LEVELS = [0, 1, 2] as const;
export type IdentityLevel = (typeof IDENTITY_LEVELS)[number];
