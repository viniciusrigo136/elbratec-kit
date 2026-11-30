/** Rótulos pt-BR dos domínios da Fase 5 (mesmos códigos dos CHECKs do banco). */
export const COVERAGE: Record<string, string> = {
  em_analise: 'Em análise',
  pendente_info: 'Pendente de informação',
  coberta: 'Coberta',
  parcialmente_coberta: 'Parcialmente coberta',
  nao_coberta: 'Não coberta',
  cancelada: 'Cancelada',
};

export const CONTRACT: Record<string, string> = {
  sem_politica: 'Garantia contratual: pendente de definição (nenhuma política aprovada)',
  sem_data: 'Informe a data de compra ou instalação para calcular a garantia contratual',
  dentro_do_prazo: 'Dentro do prazo da garantia contratual',
  fora_do_prazo: 'Fora do prazo da garantia contratual',
};

export const RELATIONSHIP: Record<string, string> = {
  a_definir: 'A definir (jurídico)',
  consumidor: 'Consumidor (CDC)',
  nao_consumidor: 'Não consumidor (PJ, decidido pelo jurídico)',
};

export const DECISION_KIND: Record<string, string> = {
  orientar: 'Orientar o cliente',
  complemento: 'Pedir complemento',
  visita: 'Visita técnica',
  retorno: 'Retorno do equipamento (RMA)',
  aprovar_garantia: 'Aprovar garantia',
  garantia_parcial: 'Garantia parcial',
  reparar: 'Reparar',
  substituir_componente: 'Substituir componente',
  substituir_equipamento: 'Substituir equipamento',
  fabricante: 'Encaminhar ao fabricante',
  nao_cobertura: 'Não cobertura',
};

/** Tipos que mexem na cobertura: exigem parecer assinado e solicitação aberta. */
export const COVERAGE_KINDS = new Set(['aprovar_garantia', 'garantia_parcial', 'nao_cobertura']);

/** Permissão exigida por tipo (espelha private.decision_permission). */
export function decisionPermission(kind: string) {
  if (COVERAGE_KINDS.has(kind)) return 'warranty.decide';
  if (
    [
      'reparar',
      'substituir_componente',
      'substituir_equipamento',
      'visita',
      'retorno',
      'fabricante',
    ].includes(kind)
  )
    return 'repair.authorize';
  return 'ticket.status';
}

export const REVIEW_CONCLUSION: Record<string, string> = {
  configuracao: 'Configuração',
  rede_ocpp: 'Rede / OCPP',
  instalacao: 'Instalação',
  veiculo: 'Veículo',
  limitacao: 'Limitação do produto',
  software: 'Software / firmware',
  suspeita_defeito: 'Suspeita de defeito',
  defeito_confirmado: 'Defeito confirmado',
  desgaste: 'Desgaste',
  dano_externo: 'Dano externo',
  risco: 'Risco',
  inconclusivo: 'Inconclusivo',
};

export const OS_TYPE: Record<string, string> = {
  visita_tecnica: 'Visita técnica',
  reparo_local: 'Reparo no local',
  substituicao: 'Substituição',
  comissionamento: 'Comissionamento',
  manutencao: 'Manutenção',
};

export const OS_STATUS: Record<string, string> = {
  aberta: 'Aberta',
  agendada: 'Agendada',
  em_execucao: 'Em execução',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

export const VISIT_STATUS: Record<string, string> = {
  agendada: 'Agendada',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  nao_realizada: 'Não realizada',
  cancelada: 'Cancelada',
};

export const VISIT_OUTCOME: Record<string, string> = {
  resolvido: 'Resolvido',
  pendente: 'Pendente',
  retorno_necessario: 'Retorno necessário',
  cliente_ausente: 'Cliente ausente',
};

export const RMA_STATUS: Record<string, string> = {
  autorizado: 'Autorizado',
  coleta: 'Coleta',
  em_transito: 'Em trânsito',
  recebido: 'Recebido',
  diagnostico: 'Diagnóstico',
  orcamento: 'Orçamento',
  reparo: 'Reparo',
  teste_final: 'Teste final',
  devolucao: 'Devolução',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

/** Próximas etapas permitidas (espelha public.rma_transitions). */
export const RMA_NEXT: Record<string, string[]> = {
  autorizado: ['coleta', 'em_transito', 'cancelado'],
  coleta: ['em_transito', 'cancelado'],
  em_transito: ['recebido', 'cancelado'],
  recebido: ['diagnostico'],
  diagnostico: ['orcamento', 'reparo', 'devolucao'],
  orcamento: ['reparo', 'devolucao'],
  reparo: ['teste_final'],
  teste_final: ['reparo', 'devolucao'],
  devolucao: ['concluido'],
};

export const brl = (v: number | string | null | undefined) =>
  Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
