import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { LlmClient, LlmConfig } from './llm';
import { buildMessages, type ConversationContext } from './orchestrator';
import { validateReply } from './validator';

/**
 * Sugestão INTERNA ao atendente (nunca enviada automaticamente). Saída estruturada; o que é regra
 * (documentos só das fontes aprovadas, alertas do validador, risco sempre crítico) é aplicado aqui, não pelo modelo.
 */
const CATEGORIES = [
  'configuracao',
  'rede_ocpp',
  'instalacao',
  'veiculo',
  'limitacao',
  'software',
  'suspeita_defeito',
  'desgaste',
  'dano_externo',
  'risco',
  'inconclusivo',
] as const;
const DEPARTMENTS = [
  'ecocharge',
  'solar',
  'bess',
  'projetos',
  'laudos',
  'medicoes',
  'suporte_tecnico',
  'outros',
] as const;

export const Suggestion = z.object({
  resposta_sugerida: z.string().max(2000),
  proximas_perguntas: z.array(z.string().max(300)).max(5),
  testes_sugeridos: z
    .array(z.object({ teste: z.string().max(300), somente_tecnico: z.boolean() }))
    .max(6),
  possiveis_solucoes: z.array(z.string().max(300)).max(5),
  documentos: z
    .array(z.object({ titulo: z.string().max(200), pagina: z.number().int().nullable() }))
    .max(5),
  fotos_necessarias: z.array(z.string().max(200)).max(5),
  interpretacao_evidencias: z.string().max(1000),
  pendencias: z.array(z.string().max(300)).max(6),
  prioridade: z.object({
    nivel: z.enum(['baixa', 'normal', 'alta', 'critica']),
    motivo: z.string().max(300),
  }),
  diagnostico_preliminar: z.object({
    categoria: z.enum(CATEGORIES),
    resumo: z.string().max(600),
    confianca: z.enum(['baixa', 'media', 'alta']),
  }),
  encaminhamento: z.object({ setor: z.enum(DEPARTMENTS).nullable(), motivo: z.string().max(300) }),
});
export type Suggestion = z.infer<typeof Suggestion>;

const str = { type: 'string' };
const arr = (items: unknown) => ({ type: 'array', items });
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
export const SUGGESTION_JSON_SCHEMA = obj({
  resposta_sugerida: str,
  proximas_perguntas: arr(str),
  testes_sugeridos: arr(obj({ teste: str, somente_tecnico: { type: 'boolean' } })),
  possiveis_solucoes: arr(str),
  documentos: arr(obj({ titulo: str, pagina: { type: ['integer', 'null'] } })),
  fotos_necessarias: arr(str),
  interpretacao_evidencias: str,
  pendencias: arr(str),
  prioridade: obj({
    nivel: { type: 'string', enum: ['baixa', 'normal', 'alta', 'critica'] },
    motivo: str,
  }),
  diagnostico_preliminar: obj({
    categoria: { type: 'string', enum: [...CATEGORIES] },
    resumo: str,
    confianca: { type: 'string', enum: ['baixa', 'media', 'alta'] },
  }),
  encaminhamento: obj({
    setor: { type: ['string', 'null'], enum: [...DEPARTMENTS, null] },
    motivo: str,
  }),
}) as Record<string, unknown>;

export interface KnowledgeSource {
  fonte: string;
  versao: number | null;
  pagina: number | null;
  trecho: string;
  divergencias_abertas?: number;
}

export interface SuggestionInput {
  llm: LlmClient;
  config: LlmConfig;
  systemPrompt: string;
  context: ConversationContext;
  sources: KnowledgeSource[];
  diagnosis?: unknown;
}

export interface SuggestionResult {
  suggestion: Suggestion;
  alerts: string[];
  model: string;
  usage: { input: number; output: number };
}

/** Regras deterministas sobre a sugestão do modelo. */
export function normalizeSuggestion(
  s: Suggestion,
  ctx: ConversationContext,
  sources: KnowledgeSource[],
): { suggestion: Suggestion; alerts: string[] } {
  const alerts: string[] = [];
  const titles = new Set(sources.map((x) => x.fonte.trim().toLowerCase()));
  const documentos = s.documentos.filter((d) => titles.has(d.titulo.trim().toLowerCase()));
  if (documentos.length < s.documentos.length)
    alerts.push('documento citado fora das fontes aprovadas foi removido');
  const known = [
    ctx.protocolo_atual?.protocolo,
    ...((ctx.cliente?.protocolos_abertos as { protocolo: string }[]) ?? []).map((p) => p.protocolo),
  ].filter(Boolean) as string[];
  const v = validateReply({ reply: s.resposta_sugerida || '.', knownProtocols: known });
  if (!v.ok) alerts.push(...v.reasons.map((r) => `resposta sugerida: ${r}`));
  // Prioridade crítica do protocolo nunca é sugerida para baixo
  const prioridade =
    ctx.protocolo_atual?.prioridade === 'critica'
      ? { nivel: 'critica' as const, motivo: s.prioridade.motivo || 'protocolo com risco' }
      : s.prioridade;
  return { suggestion: { ...s, documentos, prioridade }, alerts };
}

function sourcesText(sources: KnowledgeSource[]) {
  if (!sources.length) return 'Nenhuma fonte aprovada encontrada para esta conversa.';
  return sources
    .map(
      (s, i) =>
        `[${i + 1}] ${s.fonte}${s.versao ? ` v${s.versao}` : ''}${s.pagina ? `, p. ${s.pagina}` : ''}${s.divergencias_abertas ? ' (DIVERGÊNCIA ABERTA: não afirmar valores)' : ''}\n${s.trecho}`,
    )
    .join('\n\n');
}

export async function generateSuggestion(input: SuggestionInput): Promise<SuggestionResult> {
  const messages: Anthropic.Beta.BetaMessageParam[] = buildMessages(input.context);
  messages.push({
    role: 'system',
    content:
      `Gere a sugestão para o ATENDENTE (uso interno).\n<fontes>\n${sourcesText(input.sources)}\n</fontes>\n` +
      (input.diagnosis
        ? `Diagnóstico registrado no protocolo: ${JSON.stringify(input.diagnosis)}\n`
        : ''),
  });
  const res = await input.llm.create(
    { system: input.systemPrompt, messages, tools: [], outputSchema: SUGGESTION_JSON_SCHEMA },
    input.config,
  );
  if (res.stop_reason === 'refusal') throw new Error('sugestão recusada pelo provedor');
  const text =
    res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '';
  const parsed = Suggestion.parse(JSON.parse(text));
  const { suggestion, alerts } = normalizeSuggestion(parsed, input.context, input.sources);
  return {
    suggestion,
    alerts,
    model: res.model,
    usage: { input: res.usage.input_tokens, output: res.usage.output_tokens },
  };
}
