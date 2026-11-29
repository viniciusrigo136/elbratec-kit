export const DOC_TYPE_LABEL = {
  manual_usuario: 'Manual do usuário',
  manual_instalacao: 'Manual de instalação',
  datasheet: 'Datasheet',
  om: 'Operação e manutenção',
  comissionamento: 'Comissionamento',
  nota_tecnica: 'Nota técnica',
  garantia: 'Termo de garantia',
  codigos_falha: 'Códigos de falha',
  procedimento: 'Procedimento',
  planilha: 'Planilha',
  relatorio: 'Relatório',
  outro: 'Outro',
} as const;

export const AUDIENCE_LABEL = {
  publico: 'Público',
  cliente: 'Clientes',
  tecnico: 'Técnicos',
  interno: 'Interno',
  restrito: 'Restrito',
} as const;

export const PROCESSING_LABEL = {
  aguardando_envio: 'Aguardando envio',
  na_fila: 'Na fila',
  extraindo: 'Extraindo texto',
  indexando: 'Indexando',
  indexado: 'Indexado',
  erro: 'Erro no processamento',
} as const;

export const APPROVAL_LABEL = {
  nao_revisado: 'Não revisado',
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  obsoleto: 'Obsoleto',
} as const;

export const EMBEDDING_LABEL = {
  nao_configurado: 'Busca semântica não configurada',
  pendente: 'Busca semântica em preparo',
  concluido: 'Busca semântica pronta',
  erro: 'Falha na busca semântica',
} as const;

export const IN_PROGRESS = new Set(['na_fila', 'extraindo', 'indexando']);

/** SHA-256 do arquivo no navegador: deduplicação antes do upload */
export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
