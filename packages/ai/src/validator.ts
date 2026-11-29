/**
 * Validação DETERMINÍSTICA da resposta antes de enfileirar (PERMISSOES_E_SEGURANCA.md §5).
 * Bloqueia o que o prompt pede mas o modelo pode errar. Bloqueio = resposta não sai e um humano assume.
 */
export interface ValidationInput {
  reply: string;
  /** Protocolos que o sistema devolveu nesta conversa (únicos que podem ser citados) */
  knownProtocols: readonly string[];
}

export interface ValidationResult {
  ok: boolean;
  reasons: string[];
}

const PROTOCOL_RE = /\b(?:ELB|RMA|OS)-\d{8}-\d{6}\b/gi;

const RULES: { reason: string; re: RegExp }[] = [
  {
    reason: 'promete ou nega garantia',
    re: /\b(garantia (est[aá] |foi )?(aprovada|negada|recusada|concedida|coberta)|(aprovamos|negamos|recusamos) (a |sua )?garantia|n[aã]o (tem|possui|est[aá] coberto pela) garantia)\b/i,
  },
  {
    reason: 'autoriza reparo, troca ou despesa',
    re: /\b(autorizamos|est[aá] autorizad[oa]) (o |a )?(reparo|troca|substitui[cç][aã]o|visita|coleta|reembolso)\b/i,
  },
  {
    reason: 'pede senha ou credencial',
    re: /\b(me (envie|passe|mande|informe)|envie|informe|digite aqui)\b[^.?!]{0,40}\b(senha|password|token|chave de acesso)\b/i,
  },
  {
    reason: 'orienta abrir o equipamento',
    re: /\b(abra|remova|desparafuse|retire) (a |o )?(tampa|gabinete|carca[cç]a|painel interno|prote[cç][aã]o)\b/i,
  },
  {
    reason: 'orienta mexer em parte energizada',
    re: /\b(me[cç]a|medir|toque|encoste)\b[^.?!]{0,40}\b(energizad|terminais internos|barramento)\b/i,
  },
];

export function validateReply({ reply, knownProtocols }: ValidationInput): ValidationResult {
  const reasons: string[] = [];
  const text = reply.trim();
  if (!text) reasons.push('resposta vazia');
  if (text.length > 4000) reasons.push('resposta longa demais para o canal');
  const known = new Set(knownProtocols.map((p) => p.toUpperCase()));
  for (const m of text.matchAll(PROTOCOL_RE)) {
    if (!known.has(m[0].toUpperCase()))
      reasons.push(`cita protocolo que o sistema não gerou (${m[0]})`);
  }
  for (const r of RULES) if (r.re.test(text)) reasons.push(r.reason);
  return { ok: reasons.length === 0, reasons };
}
