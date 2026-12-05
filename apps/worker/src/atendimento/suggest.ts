import { z } from 'zod';
import type { Sql } from 'postgres';
import {
  generateSuggestion,
  isRetryableLlmError,
  type ConversationContext,
  type KnowledgeSource,
  type LlmClient,
} from '@elbratec/ai';
import type { Logger } from '../logger';

export const SuggestPayload = z.object({ suggestion_id: z.string().uuid() });

interface SuggestionCtx {
  suggestion_id: string;
  status: string;
  conversation_id: string;
  conversa: ConversationContext & { organization_id: string };
  diagnostico: unknown;
  prompt: { id: string; versao: number; conteudo: string } | null;
  modelo: {
    provider: string;
    model: string;
    params: { effort?: string; fallbacks?: string | null };
  } | null;
}

/**
 * Sugestão interna ao atendente. Só LÊ (contexto e base técnica aprovada) e grava a sugestão:
 * nenhuma mensagem sai para o cliente e nenhuma ferramenta que altera o atendimento é chamada.
 */
export async function handleSuggestion(
  sql: Sql,
  llm: LlmClient | null,
  payload: unknown,
  logger: Logger,
) {
  const { suggestion_id } = SuggestPayload.parse(payload);
  const [row] = await sql<
    { c: SuggestionCtx | null }[]
  >`select ai_api.suggestion_context(${suggestion_id}) as c`;
  const c = row?.c;
  if (!c || c.status !== 'gerando') return; // substituída ou já resolvida
  const save = (
    status: string,
    content: unknown,
    alerts: string[],
    model: string | null,
    error: string | null,
  ) =>
    sql`select ai_api.suggestion_save(${suggestion_id}, ${status}, ${content === null ? null : sql.json(content as never)}, ${alerts},
                                      ${model}, ${c.prompt?.id ?? null}, ${error})`;
  if (!llm || !c.prompt || !c.modelo) {
    const motivo = !llm
      ? 'IA não configurada'
      : !c.prompt
        ? 'prompt de sugestão não ativo'
        : 'modelo não configurado';
    await save('nao_configurado', null, [], null, motivo);
    return;
  }
  const lastCustomer =
    [...c.conversa.mensagens].reverse().find((m) => m.autor === 'customer')?.texto ?? '';
  const sources =
    lastCustomer.trim().length > 2
      ? ((
          await sql<
            { r: KnowledgeSource[] }[]
          >`select ai_api.search_knowledge(${c.conversation_id}, ${lastCustomer.slice(0, 300)}, ${null}) as r`
        )[0]?.r ?? [])
      : [];
  try {
    const r = await generateSuggestion({
      llm,
      config: {
        model: c.modelo.model,
        maxTokens: 8000,
        effort: (c.modelo.params.effort ?? 'medium') as 'medium',
        fallbacks:
          c.modelo.params.fallbacks === undefined || c.modelo.params.fallbacks === 'default'
            ? 'default'
            : null,
      },
      systemPrompt: c.prompt.conteudo,
      context: c.conversa,
      sources,
      diagnosis: c.diagnostico,
    });
    await save('pronta', r.suggestion, r.alerts, r.model, null);
    logger.info('sugestão pronta', { suggestion_id, alertas: r.alerts.length });
  } catch (e) {
    if (isRetryableLlmError(e)) throw e;
    await save('erro', null, [], c.modelo.model, String((e as Error).message).slice(0, 300));
  }
}
