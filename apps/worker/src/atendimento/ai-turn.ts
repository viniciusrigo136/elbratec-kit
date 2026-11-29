import { z } from 'zod';
import type { Sql } from 'postgres';
import {
  isRetryableLlmError,
  runAssistantTurn,
  type ConversationContext,
  type LlmClient,
  type ToolExecutor,
  type ToolInput,
  type ToolName,
} from '@elbratec/ai';
import type { Logger } from '../logger';

export const AiInboundPayload = z.object({
  conversation_id: z.string().uuid(),
  message_id: z.string().uuid(),
  control_version: z.number().int(),
});

interface Ctx extends ConversationContext {
  organization_id: string;
  control_mode: string;
  control_version: number;
  prompt: { id: string; versao: number; conteudo: string } | null;
  modelo: { provider: string; model: string; params: Record<string, unknown> } | null;
}

/** Ferramentas da IA → funções ai_api (role ai_worker). A conversa vem do job, nunca do modelo. */
function dbTools(sql: Sql, conversationId: string): ToolExecutor {
  return {
    async run<N extends ToolName>(name: N, input: ToolInput<N>): Promise<unknown> {
      // Entrada já validada pelo zod no orquestrador; aqui só lemos os campos
      const f = (k: string): string => String((input as Record<string, unknown>)[k] ?? '');
      switch (name) {
        case 'buscar_base_tecnica': {
          const fam = f('familia') === 'qualquer' ? null : f('familia');
          const [r] =
            await sql`select ai_api.search_knowledge(${conversationId}, ${f('consulta')}, ${fam}) as r`;
          return r?.r;
        }
        case 'identificar_cliente':
          return (
            await sql`select ai_api.identify_customer(${conversationId}, ${f('fator')}) as r`
          )[0]?.r;
        case 'abrir_ou_retomar_protocolo':
          return (
            await sql`select ai_api.open_or_resume_ticket(${conversationId}, ${f('setor')}, ${f('classificacao')}, ${f('assunto')}, ${f('descricao')}) as r`
          )[0]?.r;
        case 'mudar_status_protocolo':
          return (
            await sql`select ai_api.set_ticket_status(${conversationId}, ${f('status')}, ${f('motivo')}) as r`
          )[0]?.r;
        case 'encaminhar_para_humano':
          return (await sql`select ai_api.request_human(${conversationId}, ${f('motivo')}) as r`)[0]
            ?.r;
        case 'sinalizar_risco':
          return (await sql`select ai_api.flag_risk(${conversationId}, ${f('motivo')}) as r`)[0]?.r;
        case 'iniciar_checklist':
          return (
            await sql`select ai_api.checklist_start(${conversationId}, ${f('codigo')}) as r`
          )[0]?.r;
        case 'registrar_resultado_checklist': {
          const i = input as ToolInput<'registrar_resultado_checklist'>;
          const fatos = Object.fromEntries(i.fatos.map((x) => [x.nome, x.valor]));
          return (
            await sql`select ai_api.checklist_record(${conversationId}, ${i.execucao}, ${i.item}, ${i.resultado}, ${i.observacao},
                                                     ${sql.json(fatos)}) as r`
          )[0]?.r;
        }
        case 'registrar_reinicio':
          return (
            await sql`select ai_api.checklist_set_facts(${conversationId}, ${f('execucao')}, ${sql.json({ reiniciado_em: 'agora' })}) as r`
          )[0]?.r;
        case 'solicitar_evidencia':
          return (
            await sql`select ai_api.request_evidence(${conversationId}, ${f('tipo')}, ${f('motivo')}) as r`
          )[0]?.r;
        case 'salvar_diagnostico_preliminar': {
          const i = input as ToolInput<'salvar_diagnostico_preliminar'>;
          return (
            await sql`select ai_api.save_diagnosis_draft(${conversationId}, ${i.categoria}, ${i.resumo}, ${sql.json(i.hipoteses)},
                                                         ${i.proximo_passo}, ${'claude'}) as r`
          )[0]?.r;
        }
        default:
          throw new Error('ferramenta desconhecida');
      }
    },
  };
}

async function logRun(
  sql: Sql,
  p: {
    conversationId: string;
    messageId: string;
    promptId: string | null;
    provider: string | null;
    model: string | null;
    input?: number;
    output?: number;
    latency: number;
    outcome: string;
    error?: string | null;
    toolCalls?: unknown[];
  },
) {
  await sql`select ai_api.log_run(${p.conversationId}, ${p.messageId}, ${p.promptId}, ${p.provider}, ${p.model}, ${p.input ?? null},
    ${p.output ?? null}, ${p.latency}, ${p.outcome}, ${p.error ?? null}, ${sql.json((p.toolCalls ?? []) as never)})`;
}

/**
 * Um turno da assistente para uma mensagem recebida. Garante: nada é enviado se a conversa mudou de dono
 * (checado antes, na fila de resposta e de novo no envio); sem IA configurada, a conversa vai para humanos.
 */
export async function handleAiTurn(
  sql: Sql,
  llm: LlmClient | null,
  payload: unknown,
  logger: Logger,
) {
  const job = AiInboundPayload.parse(payload);
  const started = Date.now();
  const [row] = await sql<{ ctx: Ctx }[]>`select ai_api.context(${job.conversation_id}) as ctx`;
  const ctx = row!.ctx;
  const base = {
    conversationId: job.conversation_id,
    messageId: job.message_id,
    promptId: ctx.prompt?.id ?? null,
  };

  if (ctx.control_mode !== 'ai' || ctx.control_version !== job.control_version) {
    await logRun(sql, {
      ...base,
      provider: null,
      model: null,
      latency: 0,
      outcome: 'descartado_controle',
    });
    return;
  }
  if (!llm || !ctx.prompt || !ctx.modelo) {
    const motivo = !llm
      ? 'provedor de IA não configurado'
      : !ctx.prompt
        ? 'nenhum prompt ativo'
        : 'modelo não configurado';
    await sql`select ai_api.unavailable(${job.conversation_id}, ${motivo})`;
    await logRun(sql, {
      ...base,
      provider: llm?.provider ?? null,
      model: null,
      latency: 0,
      outcome: 'nao_configurado',
      error: motivo,
    });
    return;
  }

  const params = ctx.modelo.params as {
    effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
    max_tokens?: number;
    max_tool_rounds?: number;
    fallbacks?: string | null;
  };
  let result;
  try {
    result = await runAssistantTurn({
      systemPrompt: ctx.prompt.conteudo,
      context: ctx,
      llm,
      tools: dbTools(sql, job.conversation_id),
      config: {
        model: ctx.modelo.model,
        maxTokens: params.max_tokens ?? 16000,
        effort: params.effort ?? 'medium',
        fallbacks:
          params.fallbacks === undefined || params.fallbacks === 'default' ? 'default' : null,
        maxToolRounds: params.max_tool_rounds ?? 6,
      },
    });
  } catch (e) {
    await logRun(sql, {
      ...base,
      provider: llm.provider,
      model: ctx.modelo.model,
      latency: Date.now() - started,
      outcome: 'erro',
      error: String(e),
    });
    if (isRetryableLlmError(e)) throw e; // a fila tenta de novo
    await sql`select ai_api.request_human(${job.conversation_id}, ${'A assistente falhou ao responder: ' + String(e).slice(0, 200)})`;
    return;
  }

  const log = {
    ...base,
    provider: llm.provider,
    model: result.model,
    input: result.usage.input,
    output: result.usage.output,
    latency: Date.now() - started,
    toolCalls: result.toolCalls,
  };
  if (result.outcome === 'respondido' && result.reply) {
    const [q] = await sql<
      { r: { enfileirada: boolean } }[]
    >`select ai_api.queue_reply(${job.conversation_id}, ${job.control_version}, ${result.reply}) as r`;
    await logRun(sql, { ...log, outcome: q?.r.enfileirada ? 'respondido' : 'descartado_controle' });
    return;
  }
  if (result.outcome !== 'encaminhado') {
    const motivo =
      result.outcome === 'bloqueado_validador'
        ? `Resposta da assistente bloqueada pela validação (${result.reasons.join('; ')})`
        : result.outcome === 'recusado'
          ? 'A assistente recusou a solicitação'
          : `Falha da assistente (${result.reasons.join('; ')})`;
    await sql`select ai_api.request_human(${job.conversation_id}, ${motivo})`;
  }
  await logRun(sql, { ...log, outcome: result.outcome, error: result.reasons.join('; ') || null });
  logger.info('turno da assistente', {
    conversation_id: job.conversation_id,
    outcome: result.outcome,
  });
}
