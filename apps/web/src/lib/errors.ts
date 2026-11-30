/**
 * Erros padronizados do banco (raise exception 'ELB_*') → mensagens pt-BR.
 * Diz o que aconteceu e como resolver, sem pedir desculpas.
 */
const MESSAGES: Record<string, string> = {
  ELB_FORBIDDEN: 'Seu perfil não tem permissão para esta ação. Peça acesso a um administrador.',
  ELB_NOT_FOUND: 'Registro não encontrado ou fora do seu acesso.',
  ELB_INVALID_TRANSITION: 'Essa mudança de status não é permitida a partir do status atual.',
  ELB_REASON_REQUIRED: 'Informe o motivo para continuar.',
  ELB_TEXT_REQUIRED: 'Escreva o texto antes de enviar.',
  ELB_INVALID_DEPARTMENT: 'Setor inválido ou inativo.',
  ELB_INVALID_PRIORITY: 'Prioridade inválida.',
  ELB_INVALID_ASSIGNEE: 'A pessoa escolhida não é membro ativo da organização.',
  ELB_CROSS_ORG: 'Os registros escolhidos pertencem a outra organização.',
  ELB_EQUIPMENT_CUSTOMER_MISMATCH: 'O equipamento escolhido pertence a outro cliente.',
  ELB_INVALID_DOCUMENT: 'CPF deve ter 11 dígitos e CNPJ, 14.',
  ELB_DUPLICATE_CUSTOMER: 'Já existe um cliente com esse documento.',
  ELB_FILE_TYPE_NOT_ALLOWED:
    'Tipo de arquivo não aceito. Envie imagem, PDF, vídeo, áudio ou texto.',
  ELB_FILE_TOO_LARGE: 'Arquivo acima do tamanho permitido. Reduza o tamanho e tente de novo.',
  ELB_UPLOAD_MISSING: 'O arquivo não chegou ao armazenamento. Envie novamente.',
  ELB_CANNOT_REMOVE_OWN_ADMIN: 'Você não pode remover o seu próprio papel de administrador.',
  ELB_CANNOT_DEACTIVATE_SELF: 'Você não pode desativar o seu próprio acesso.',
  ELB_INVALID_ROLE: 'Papel inválido.',
  ELB_APPEND_ONLY: 'O histórico não pode ser alterado.',
  ELB_LEGAL_DEADLINE_IMMUTABLE: 'Prazos legais não podem ser alterados nem pausados.',
  ELB_INVALID_MILESTONES: 'Metas de SLA em formato inválido.',
  ELB_NOT_INDEXED: 'A versão ainda não terminou de ser processada. Aguarde o status Indexado.',
  ELB_OPEN_DISCREPANCY:
    'Há divergência aberta nesta versão. Resolva ou registre a decisão antes de aprovar.',
  ELB_ALREADY_PROCESSING: 'Esta versão já está sendo processada.',
  ELB_INVALID_STATUS: 'Situação inválida para esta ação.',
  ELB_INVALID_INPUT: 'Dados incompletos ou inválidos. Revise os campos.',
  ELB_RATE_LIMIT:
    'Limite de envios atingido por hoje. Tente novamente amanhã ou fale com a equipe.',
  ELB_TAKE_OVER_FIRST:
    'Assuma a conversa antes de responder. Só o atendente responsável escreve para o cliente.',
  ELB_RISK_NEEDS_HUMAN:
    'Conversa com relato de risco elétrico continua com a equipe. Não é possível devolver à IA.',
  ELB_EVAL_REQUIRED:
    'Esta versão ainda não tem avaliação aprovada. Rode a avaliação de regressão antes de ativar.',
  ELB_NO_APPROVED_CHECKLIST:
    'Este checklist ainda não tem versão aprovada. Um responsável técnico precisa aprovar em Checklists.',
  ELB_NOT_CURRENT_ITEM:
    'Este não é o passo atual do checklist. Atualize a tela e registre o passo indicado.',
  ELB_EXECUTOR_NOT_ALLOWED: 'Este passo só pode ser registrado por profissional autorizado.',
  ELB_PRECONDITION: 'Ainda não dá para registrar este resultado.',
  ELB_INVALID_DEFINITION: 'A definição do checklist tem um problema.',
  ELB_MFA_REQUIRED:
    'Esta ação exige a verificação em duas etapas. Confirme o código do autenticador em Minha conta > Segurança.',
  ELB_MFA_INVALID_CODE:
    'Código inválido ou vencido. Confira se o horário do celular está certo e tente de novo.',
  ELB_MFA_LOCKED:
    'Código bloqueado por excesso de tentativas. Aguarde alguns minutos ou peça recuperação de acesso.',
  ELB_SECOND_PERSON_REQUIRED: 'Por segurança, outra pessoa precisa decidir este pedido.',
  ELB_INVITE_FAILED:
    'O convite não foi enviado. Confira o e-mail e a configuração de envio de e-mails do Supabase.',
};

export function errorMessage(error: unknown): string {
  const raw =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error);
  const code = /ELB_[A-Z_]+/.exec(raw)?.[0];
  // Alguns erros trazem o detalhe do banco (ex.: quanto falta esperar, qual item está inválido)
  const details =
    typeof error === 'object' && error !== null && 'details' in error
      ? String((error as { details: unknown }).details ?? '')
      : '';
  if (
    code &&
    MESSAGES[code] &&
    details &&
    (code === 'ELB_PRECONDITION' || code === 'ELB_INVALID_DEFINITION')
  )
    return `${MESSAGES[code]} ${details.charAt(0).toUpperCase()}${details.slice(1)}.`;
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (/duplicate key/.test(raw)) return 'Já existe um registro com esses dados.';
  if (/Failed to send a request to the Edge Function|FunctionsFetchError/.test(raw))
    return 'O serviço de convites não respondeu. Verifique se a função invite-user está publicada.';
  if (/Failed to fetch|NetworkError/.test(raw))
    return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  return 'Não foi possível concluir. Tente novamente; se continuar, avise o administrador.';
}
