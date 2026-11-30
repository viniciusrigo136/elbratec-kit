import { z } from 'zod';
import type { Sql } from 'postgres';
import {
  generateDecisionDraft,
  isRetryableLlmError,
  type DecisionDraftContext,
  type LlmClient,
} from '@elbratec/ai';
import type { Logger } from '../logger';

export const DecisionDraftPayload = z.object({ decision_id: z.string().uuid() });

type Ctx = DecisionDraftContext & {
  decision_id: string;
  status_rascunho: string;
  modelo: { model: string; params: { effort?: string; fallbacks?: string | null } } | null;
};

/**
 * Redige a comunicação de uma decisão humana. Sem IA configurada o rascunho do modelo padrão fica disponível
 * (nunca "pronto" por ter IA); em qualquer caso o envio é de uma pessoa (public.decision_message_send).
 */
export async function handleDecisionDraft(
  sql: Sql,
  llm: LlmClient | null,
  payload: unknown,
  logger: Logger,
) {
  const { decision_id } = DecisionDraftPayload.parse(payload);
  const [row] = await sql<
    { c: Ctx | null }[]
  >`select ai_api.decision_draft_context(${decision_id}) as c`;
  const c = row?.c;
  if (!c || c.status_rascunho !== 'gerando') return;
  const save = (
    text: string | null,
    alerts: string[],
    model: string | null,
    error: string | null,
  ) =>
    sql`select ai_api.decision_draft_save(${decision_id}, ${text}, ${alerts}, ${model}, ${error})`;
  if (!llm || !c.modelo) {
    await save(
      null,
      [],
      null,
      llm ? 'modelo não configurado' : 'IA não configurada: rascunho padrão',
    );
    return;
  }
  try {
    const r = await generateDecisionDraft({
      llm,
      config: {
        model: c.modelo.model,
        maxTokens: 2000,
        effort: (c.modelo.params.effort ?? 'medium') as 'medium',
        fallbacks:
          c.modelo.params.fallbacks === undefined || c.modelo.params.fallbacks === 'default'
            ? 'default'
            : null,
      },
      context: c,
    });
    await save(r.text, r.alerts, r.model, null);
    logger.info('rascunho de decisão pronto', { decision_id, alertas: r.alerts.length });
  } catch (e) {
    if (isRetryableLlmError(e)) throw e;
    await save(null, [], c.modelo.model, String((e as Error).message).slice(0, 300));
  }
}
